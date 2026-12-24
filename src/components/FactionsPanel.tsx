import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Crown } from 'lucide-react';
import { administrationOf, holderText } from '../sim/administration';
import { FACTION_KINDS } from '../sim/factions';
import { FACTION_COLORS } from '../render/lenses';
import type { Empire, GalaxyData } from '../types/galaxy';

const percent = (n: number) => (n > 0 && n < 0.01 ? '<1%' : `${Math.round(n * 100)}%`);
const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
const standing = (n: number) => (n < 25 ? 'Furious' : n < 40 ? 'Angry' : n < 55 ? 'Uneasy' : n < 72 ? 'Content' : 'Devoted');

/** The parties and movements of a nation: who follows them, who governs, and what each is angry about. */
export const FactionsPanel: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number }> = ({ galaxy, empire, displayYear }) => {
  const [open, setOpen] = useState<string | null>(null);
  const factions = [...(empire.factions ?? [])].sort((a, b) => b.support - a.support);
  if (factions.length === 0 || empire.status !== 'Active') return null;
  const divisions = administrationOf(galaxy, empire.id)?.divisions ?? [];
  const members = (id: string) =>
    divisions.filter((d) => empire.officials?.[d.id.slice(empire.id.length + 1)]?.faction === id);
  const neutral = Math.max(0, 1 - factions.reduce((n, f) => n + f.support, 0));
  const strain = Math.round(empire.factionStrain ?? 0);

  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Factions</span>
        {displayYear < galaxy.currentYear ? (
          <span className="chip">As of Year {galaxy.currentYear}</span>
        ) : (
          <span className={`chip ${strain >= 12 ? 'chip-danger' : ''}`} title="Points of stability lost to discontent among the factions">
            {strain > 0 ? `Stability −${strain}` : 'At peace'}
          </span>
        )}
      </div>
      <div className="share-bar" aria-hidden="true">
        {factions.map((f) => (
          <span key={f.id} title={`${f.name}: ${percent(f.support)}`} style={{ flexGrow: f.support, background: FACTION_COLORS[f.kind] }} />
        ))}
        <span title={`No faction: ${percent(neutral)}`} style={{ flexGrow: neutral, background: 'rgba(148, 163, 184, 0.25)' }} />
      </div>
      <ul className="faction-list">
        {factions.map((f) => {
          const shown = open === f.id;
          const info = FACTION_KINDS[f.kind];
          const officials = members(f.id);
          const banned = (f.bannedUntil ?? 0) > galaxy.currentYear;
          return (
            <li key={f.id}>
              <button type="button" className="faction-open" aria-expanded={shown} onClick={() => setOpen(shown ? null : f.id)}>
                {shown ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <span className="color-dot" style={{ background: FACTION_COLORS[f.kind] }} />
                <span>
                  <strong>{f.name}</strong> <span className="life-dim">{info.label}, {percent(f.support)} of the people</span>
                  <span className="life-chips">
                    {f.ruling && <span className="chip"><Crown size={10} color="#fbbf24" /> In power</span>}
                    {banned && <span className="chip chip-danger">Outlawed</span>}
                    <span className={`chip ${f.approval < 40 ? 'chip-danger' : ''}`} title="What it thinks of the government, from 0 to 100">
                      {standing(f.approval)} {f.approval}
                    </span>
                  </span>
                </span>
              </button>
              {shown && (
                <div className="faction-more">
                  <p className="life-dim">Wants: {info.wants.charAt(0).toLowerCase() + info.wants.slice(1)}. {f.ruling ? 'Effect' : 'If in power'}: {info.rule.charAt(0).toLowerCase() + info.rule.slice(1)}. Founded in Year {f.since}.</p>
                  {f.mood.length > 0 && (
                    <ul>
                      {f.mood.map(([why, n]) => (
                        <li key={why}><span className="faction-points">{signed(n)}</span> {why}</li>
                      ))}
                    </ul>
                  )}
                  {officials.length > 0 && <p><strong>Officials:</strong> {officials.map((d) => `${holderText(d.holder)} (${d.name})`).join(', ')}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
