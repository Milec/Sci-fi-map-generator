import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Factory } from 'lucide-react';
import { describeEffects } from '../sim/features';
import { DEPTHS, SPECIALTIES, SPECIALTY_KINDS, specialtyExtras, specialtyName } from '../sim/specialties';
import type { Empire, GalaxyData, Planet } from '../types/galaxy';

const rgb = (c: number[]) => `rgb(${c.join()})`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The one task a world is given over to, and what that does for its nation. */
export const SpecialtyRow: React.FC<{ planet: Planet }> = ({ planet }) => {
  const s = planet.specialty;
  if (!s) return null;
  const def = SPECIALTIES[s.kind];
  const fx = describeEffects(def.fx, DEPTHS[s.depth].by);
  const extras = specialtyExtras(s.kind, s.depth);
  return (
    <div className="life-row">
      <Factory size={14} color={rgb(def.hue)} />
      <div className="world-row">
        <strong>{specialtyName(s.kind, planet.biome)}</strong> <span className="life-dim">{DEPTHS[s.depth].word}, since Year {s.since}</span>
        <div className="life-dim">{def.what}</div>
        <div className="world-effect">{upper([fx, ...extras].join(', '))}</div>
        {s.trouble && <div className="world-trouble">{s.trouble.name} since Year {s.trouble.since}: {describeEffects(def.trouble.fx)}</div>}
      </div>
    </div>
  );
};

/** Which worlds of a nation live for a single task. */
export const SpecialtiesPanel: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number }> = ({ galaxy, empire, displayYear }) => {
  const [open, setOpen] = useState<string | null>(null);
  const { groups, settled } = useMemo(() => {
    const worlds = galaxy.systems.flatMap((s) => s.planets).filter((p) => p.colonyEmpireId === empire.id && p.populationBillions > 0);
    return {
      settled: worlds.length,
      groups: SPECIALTY_KINDS.map((kind) => ({
        kind,
        worlds: worlds.filter((p) => p.specialty?.kind === kind).sort((a, b) => b.specialty!.depth - a.specialty!.depth || b.populationBillions - a.populationBillions),
      })).filter((g) => g.worlds.length).sort((a, b) => b.worlds.length - a.worlds.length),
    };
  }, [galaxy.systems, empire.id]);
  const total = groups.reduce((n, g) => n + g.worlds.length, 0);
  if (!total || empire.status !== 'Active') return null;
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Specialized worlds</span>
        <span className="chip">{displayYear < galaxy.currentYear ? `As of Year ${galaxy.currentYear}` : `${total} of ${settled}`}</span>
      </div>
      <div className="share-bar" aria-hidden="true">
        {groups.map((g) => <span key={g.kind} title={`${SPECIALTIES[g.kind].name}: ${g.worlds.length}`} style={{ flexGrow: g.worlds.length, background: rgb(SPECIALTIES[g.kind].hue) }} />)}
        <span title={`No specialty: ${settled - total}`} style={{ flexGrow: settled - total, background: 'rgba(148, 163, 184, 0.25)' }} />
      </div>
      <div className="specialty-list">
        {groups.map(({ kind, worlds }) => {
          const def = SPECIALTIES[kind];
          const shown = open === kind;
          return (
            <div key={kind}>
              <button className="specialty-head" aria-expanded={shown} onClick={() => setOpen(shown ? null : kind)}>
                {shown ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <i style={{ background: rgb(def.hue) }} />
                <span>{def.name}{worlds.length > 1 ? 's' : ''}</span>
                <span className="life-dim">{worlds.length}</span>
              </button>
              {shown && (
                <div className="specialty-open">
                  <div className="life-dim">{def.what}</div>
                  <ul>
                    {worlds.map((p) => (
                      <li key={p.id}>
                        {p.name}{' '}
                        <span className="life-dim">
                          {DEPTHS[p.specialty!.depth].word.toLowerCase()}, since Year {p.specialty!.since}
                          {p.specialty!.trouble && <span className="world-trouble"> · {p.specialty!.trouble.name}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
