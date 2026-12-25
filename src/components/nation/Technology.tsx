import React from 'react';
import { formatYear } from '../../sim/narrative';
import { describeTechnology, TECH_FIELDS, TECHNOLOGIES, type TechField } from '../../sim/technology';
import type { Empire, GalaxyData } from '../../types/galaxy';
import { count } from '../format';

const HOW = { taught: 'Learned', stolen: 'Stolen', captured: 'Captured' } as const;

export const TechnologyCard: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number }> = ({ galaxy, empire, displayYear }) => {
  const techs = (empire.technologies ?? []).filter((t) => t.year <= displayYear);
  const how = (t: (typeof techs)[number]) =>
    t.from && t.how ? ` ${HOW[t.how as keyof typeof HOW] ?? 'Captured'} from ${galaxy.empires.find((e) => e.id === t.from)?.name ?? 'an extinct nation'}.` : '';
  return (
    <div className="section-card" style={{ gap: 5 }}>
      <div className="section-title">
        <span>{count(techs.length, 'technology', 'technologies')}</span>
        <span className="chip">Tech level {empire.techLevel}</span>
      </div>
      {techs.length === 0 && <div className="life-dim">None developed yet.</div>}
      {(Object.keys(TECH_FIELDS) as TechField[]).map((field) => {
        const known = techs.filter((t) => TECHNOLOGIES[t.id]?.field === field);
        if (known.length === 0) return null;
        return (
          <details key={field} className="tech-field">
            <summary>{TECH_FIELDS[field]} <span className="life-dim">{known.length}</span></summary>
            <ul>
              {known.map((t) => (
                <li key={t.id}>
                  <strong>{TECHNOLOGIES[t.id].name}</strong> <span className="war-years">{formatYear(t.year)}</span>
                  <div className="life-dim">{describeTechnology(t.id)}.{how(t)}</div>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
};
