import React, { useMemo, useState } from 'react';
import { Church, Cpu, GitFork, Hourglass, Crown, Swords, Users } from 'lucide-react';
import { nationCulture } from '../sim/culture';
import { RULER_TRAIT_NOTES, rulerEpithet, rulerInYear, rulerName } from '../sim/leaders';
import { formatYear } from '../sim/narrative';
import { rulerPortrait } from '../render/likeness';
import { count } from './format';
import { Portrait } from './Portrait';
import { describeTechnology, TECH_FIELDS, TECHNOLOGIES, type TechField } from '../sim/technology';
import { FinancePanel } from './FinancePanel';
import { FactionsPanel } from './FactionsPanel';
import { SpecialtiesPanel } from './SpecialtiesPanel';
import { PopulationPanel, type PopulationPoint } from './PopulationPanel';
import type { Empire, GalaxyData, Ruler } from '../types/galaxy';

interface NationLifeProps {
  galaxy: GalaxyData;
  empire: Empire;
  displayYear: number;
  /** Fits the narrow inspector: no list of past rulers */
  compact?: boolean;
  /** Opens a codex page, such as "house:h-3" */
  onRead?: (key: string) => void;
}

const SHARE_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#94a3b8'];

const reign = (r: Ruler, year: number) =>
  `${r.accededYear}–${r.endedYear === null || r.endedYear > year ? 'now' : r.endedYear}`;

/** Who leads a nation, who lives in it, what they believe, what they have built, and whom they fight. */
export const NationLife: React.FC<NationLifeProps> = ({ galaxy, empire, displayYear, compact, onRead }) => {
  const [showAll, setShowAll] = useState(false);
  const culture = useMemo(() => nationCulture(galaxy.systems, empire.id), [galaxy.systems, empire.id]);

  const history = useMemo<PopulationPoint[]>(
    () =>
      galaxy.snapshots.flatMap((s) =>
        s.year <= displayYear && s.empirePopulations?.[empire.id]
          ? [{ year: s.year, value: s.empirePopulations[empire.id] }]
          : []
      ),
    [galaxy.snapshots, displayYear, empire.id]
  );

  const crisis = galaxy.crises?.find((c) => c.id === empire.crisisId);
  if (crisis) {
    return (
      <div className="section-card" style={{ gap: 5 }}>
        <div className="section-title">
          <span>{crisis.kind}</span>
          <span className="chip chip-danger">{crisis.endYear === null ? 'Active crisis' : 'Defeated'}</span>
        </div>
        <p className="life-note">
          {empire.lore} {crisis.deathsBillions >= 1 ? `${Math.round(crisis.deathsBillions)} billion dead.` : ''}
          {crisis.returned && galaxy.deepTime
            ? ` This is what destroyed the ${galaxy.deepTime.precursor.name}.`
            : ''}
        </p>
      </div>
    );
  }

  const rulers = (empire.rulers ?? []).filter((r) => r.accededYear <= displayYear);
  const ruler = rulerInYear(empire, displayYear);
  const family = galaxy.houses?.find((h) => h.id === ruler?.houseId);
  const past = rulers.filter((r) => r !== ruler).reverse();
  // Elections fill the record with routine terms, so show the reigns that mattered first
  const notable = past.filter(
    (r) => (r.endedYear! <= displayYear && rulerEpithet(r)) || r.exit === 'Overthrown' || r.exit === 'Assassinated'
  );
  const shown = showAll ? past : notable.slice(0, 5);

  const techs = (empire.technologies ?? []).filter((t) => t.year <= displayYear);
  const wars = (galaxy.wars ?? []).filter(
    (w) =>
      w.startYear <= displayYear &&
      (w.endYear === null || w.endYear > displayYear) &&
      [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].includes(empire.id)
  );
  const stateFaith = galaxy.faiths?.find((f) => f.id === empire.stateFaithId);
  const people = [...culture.species.entries()].sort((a, b) => b[1] - a[1]);
  const believers = [...culture.faiths.entries()].sort((a, b) => b[1] - a[1]);
  const pct = (n: number) => Math.round((n / Math.max(0.01, culture.total)) * 100);
  if (rulers.length === 0 && techs.length === 0 && people.length === 0) return null;

  const population = empire.population;
  return (
    <>
    {population && population.total > 0 && (
      <div className="section-card" style={{ gap: 9 }}>
        <div className="section-title">
          <span>Population</span>
          <span className="chip">
            {displayYear < galaxy.currentYear ? `As of Year ${galaxy.currentYear}` : `${Math.round(population.total).toLocaleString()} billion`}
          </span>
        </div>
        <PopulationPanel society={population} total={population.total} history={compact ? undefined : history} compact={compact} />
      </div>
    )}
    <FinancePanel galaxy={galaxy} empire={empire} displayYear={displayYear} compact={compact} />
    <FactionsPanel galaxy={galaxy} empire={empire} displayYear={displayYear} />
    <SpecialtiesPanel galaxy={galaxy} empire={empire} displayYear={displayYear} />
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Rulers & Society</span>
        {(empire.unrest ?? 0) >= 1 && empire.status === 'Active' && (
          <span className={`chip ${empire.unrest! >= 20 ? 'chip-danger' : ''}`}>
            Unrest {Math.round(empire.unrest!)}
          </span>
        )}
      </div>

      {ruler && (
        <div className="life-row">
          <Portrait spec={rulerPortrait(galaxy, empire, ruler, displayYear)} name={ruler.name} size={compact ? 60 : 84} />
          <div>
            <strong>
              <Crown size={12} color="#fbbf24" aria-hidden="true" /> {ruler.title} {ruler.endedYear !== null && ruler.endedYear <= displayYear ? rulerName(ruler) : ruler.name}
            </strong>
            {ruler.house && <span> of House {ruler.house}</span>}{' '}
            {ruler.regent && ruler.regentUntil! > displayYear && <span className="life-dim">governed for by {ruler.regent}</span>}{' '}
            {ruler.formerOffice && <span className="life-dim">formerly {ruler.formerOffice}</span>}{' '}
            {ruler.faction && <span className="life-dim">for the {ruler.faction}</span>}{' '}
            <span className="war-years">{reign(ruler, displayYear)}</span>
            <div className="life-chips">
              {ruler.traits.map((t) => (
                <span key={t} className="chip" title={RULER_TRAIT_NOTES[t]}>
                  {t}
                </span>
              ))}
            </div>
            {onRead && family && (
              <button type="button" className="btn btn-sm" style={{ marginTop: 6 }} onClick={() => onRead(`house:${family.id}`)}><GitFork size={11} /> Family tree</button>
            )}
          </div>
        </div>
      )}

      {!compact && past.length > 0 && (
        <div className="life-list">
          {shown.map((r) => (
            <div key={r.id}>
              <span className="war-years">{reign(r, displayYear)}</span> {r.title} {rulerName(r)}
              {r.house ? `, House ${r.house}` : ''}
              <span className="life-dim">
                {' '}
                · {r.exit?.toLowerCase()} · {r.systemsAtStart} → {count(r.systemsAtEnd ?? 0, 'system')}
              </span>
            </div>
          ))}
          {past.length > shown.length || showAll ? (
            <button type="button" className="btn btn-sm" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Show notable rulers only' : `Show all ${past.length} past rulers`}
            </button>
          ) : null}
        </div>
      )}

      {wars.length > 0 && (
        <div className="life-row">
          <Swords size={13} color="#f87171" />
          <div>
            {wars.map((w) => (
              <div key={w.id}>
                <strong>{w.name}</strong> <span className="life-dim">{w.goal} · since {w.startYear}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {people.length > 0 && (
        <div className="life-row">
          <Users size={13} color="#34d399" />
          <div style={{ flex: 1 }}>
            <div className="share-bar" aria-hidden="true">
              {people.slice(0, 6).map(([id, n], i) => (
                <span key={id} style={{ flexGrow: n, background: SHARE_COLORS[i] }} />
              ))}
            </div>
            <div className="life-chips">
              {people.slice(0, 5).map(([id, n], i) => (
                <span key={id} className="life-key">
                  <span className="color-dot" style={{ background: SHARE_COLORS[i] }} />
                  {galaxy.species.find((s) => s.id === id)?.name ?? 'Unknown'} {pct(n) || '<1'}%
                </span>
              ))}
              {people.length > 5 && <span className="life-dim">and {people.length - 5} more</span>}
            </div>
          </div>
        </div>
      )}

      {(stateFaith || believers.length > 0) && (
        <div className="life-row">
          <Church size={13} color="#a78bfa" />
          <div>
            {stateFaith ? (
              <span>
                State faith: <strong>{stateFaith.name}</strong>
              </span>
            ) : (
              <span>No state faith</span>
            )}
            {stateFaith && !compact && <div className="life-dim">“{stateFaith.tenet}”</div>}
            <div className="life-chips">
              {believers.slice(0, 4).map(([id, n]) => {
                const f = galaxy.faiths?.find((x) => x.id === id);
                return (
                  <span key={id} className="life-key">
                    <span className="color-dot" style={{ background: f?.color }} />
                    {f?.name} {pct(n) || '<1'}%
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {empire.age && empire.age.since <= displayYear && empire.age.until > displayYear && (
        <div className="life-row">
          <Hourglass size={13} color={empire.age.kind === 'Golden' ? '#fcd34d' : '#94a3b8'} />
          <div>
            <strong>{empire.age.kind === 'Golden' ? 'Golden Age' : 'Dark Age'}</strong> <span className="war-years">since {formatYear(empire.age.since)}</span>
            <div className="life-dim">
              {empire.age.kind === 'Golden' ? 'Faster research and lower unrest.' : 'Technologies can be lost, unrest rises, and provinces may secede.'}
            </div>
          </div>
        </div>
      )}

      {techs.length > 0 && (
        <div className="life-row">
          <Cpu size={13} color="#38bdf8" />
          <div style={{ flex: 1 }}>
            <strong>{techs.length} {techs.length === 1 ? 'technology' : 'technologies'}</strong>
            {(Object.keys(TECH_FIELDS) as TechField[]).map((field) => {
              const known = techs.filter((t) => TECHNOLOGIES[t.id]?.field === field);
              if (known.length === 0) return null;
              return (
                <details key={field} className="tech-field">
                  <summary>
                    {TECH_FIELDS[field]} <span className="life-dim">{known.length}</span>
                  </summary>
                  <ul>
                    {known.map((t) => (
                      <li key={t.id}>
                        <strong>{TECHNOLOGIES[t.id].name}</strong> <span className="war-years">{formatYear(t.year)}</span>
                        <div className="life-dim">
                          {describeTechnology(t.id)}.
                          {t.from && t.how && ` ${t.how === 'taught' ? 'Learned' : t.how === 'stolen' ? 'Stolen' : 'Captured'} from ${galaxy.empires.find((e) => e.id === t.from)?.name ?? 'an extinct nation'}.`}
                        </div>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </div>
        </div>
      )}
    </div>
    </>
  );
};
