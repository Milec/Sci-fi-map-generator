import React, { useMemo } from 'react';
import { Church } from 'lucide-react';
import { nationCulture } from '../../sim/culture';
import { formatYear } from '../../sim/narrative';
import type { Empire, GalaxyData } from '../../types/galaxy';
import { formatPeople } from '../format';
import { PopulationPanel } from '../PopulationPanel';
import { Shares } from '../Shares';

const SHARE_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#94a3b8'];

export const PopulationCard: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number }> = ({ galaxy, empire, displayYear }) => {
  const history = useMemo(
    () => galaxy.snapshots.flatMap((s) => (s.year <= displayYear && s.empirePopulations?.[empire.id] ? [{ year: s.year, value: s.empirePopulations[empire.id] }] : [])),
    [galaxy.snapshots, displayYear, empire.id]
  );
  const p = empire.population;
  if (!p || p.total <= 0) return null;
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Population</span>
        <span className="chip">{displayYear < galaxy.currentYear ? `As of Year ${galaxy.currentYear}` : formatPeople(p.total)}</span>
      </div>
      <PopulationPanel society={p} total={p.total} history={history} />
    </div>
  );
};

/** Who lives in a nation, where its founders came from, and what its people believe. */
export const SocietyCard: React.FC<{ galaxy: GalaxyData; empire: Empire }> = ({ galaxy, empire }) => {
  const culture = useMemo(() => nationCulture(galaxy.systems, empire.id), [galaxy.systems, empire.id]);
  const ranked = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, share: n / Math.max(0.01, culture.total) }));
  const peoples = ranked(culture.species);
  const believers = ranked(culture.faiths);
  const faithOf = (id?: string | null) => galaxy.faiths?.find((f) => f.id === id);
  const state = faithOf(empire.stateFaithId);
  const sp = galaxy.species.find((s) => s.id === empire.speciesId);
  const parent = sp?.parentSpeciesId && galaxy.species.find((s) => s.id === sp.parentSpeciesId);
  const others = peoples.slice(5).reduce((n, p) => n + p.share, 0);
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title"><span>Species & Beliefs</span></div>
      {sp && (
        <div className="life-note">
          Founded by the <strong>{sp.name}</strong> ({sp.archetype}), who are {sp.traits.join(', ').toLowerCase()}.
          <div className="life-dim">
            {parent ? `Diverged from the ${parent.name} in ${formatYear(sp.emergedYear)}` : `Sapient ${formatYear(sp.emergedYear)}`}
            {sp.milestones && ` · first farms ${formatYear(sp.milestones.agriculture)}`}
            {!parent && sp.ftlYear !== null && ` · starflight ${formatYear(sp.ftlYear)}`}
          </div>
        </div>
      )}
      {peoples.length > 0 && (
        <Shares title="Species" parts={[
          ...peoples.slice(0, 5).map((p, i) => ({ label: galaxy.species.find((s) => s.id === p.id)?.name ?? 'Unknown', color: SHARE_COLORS[i], share: p.share })),
          ...(others > 0 ? [{ label: `${peoples.length - 5} others`, color: SHARE_COLORS[5], share: others }] : []),
        ]} />
      )}
      {(state || believers.length > 0) && (
        <>
          <div className="life-row">
            <Church size={13} color="#a78bfa" />
            <div>
              {state ? <span>State faith: <strong>{state.name}</strong></span> : <span>No state faith</span>}
              {state && <div className="life-dim">“{state.tenet}”</div>}
            </div>
          </div>
          {believers.length > 0 && <Shares title="Faiths" parts={[
            ...believers.slice(0, 4).map((b) => ({ label: faithOf(b.id)?.name ?? 'Unknown', color: faithOf(b.id)?.color ?? '#94a3b8', share: b.share })),
            ...[1 - believers.slice(0, 4).reduce((n, b) => n + b.share, 0)].filter((n) => n > 0.005).map((share) => ({ label: 'Other or none', color: '#475569', share })),
          ]} />}
        </>
      )}
    </div>
  );
};
