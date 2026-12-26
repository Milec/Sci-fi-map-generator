import React, { useState } from 'react';
import { Crown, GitFork, Swords } from 'lucide-react';
import { rulerRank } from '../../sim/cultures';
import { RULER_TRAIT_NOTES, rulerEpithet, rulerInYear, rulerName } from '../../sim/leaders';
import { rulerPortrait } from '../../render/likeness';
import type { Empire, GalaxyData, Ruler } from '../../types/galaxy';
import { count } from '../format';
import { houseNote, rulerNote } from '../../sim/etymology';
import { NameNote } from '../NameNote';
import { Portrait } from '../Portrait';

const reign = (r: Ruler, year: number) => `${r.accededYear}–${r.endedYear === null || r.endedYear > year ? 'now' : r.endedYear}`;

interface Props { galaxy: GalaxyData; empire: Empire; displayYear: number }

/** Whoever leads the nation in the year shown. */
export const CurrentRuler: React.FC<Props & { onRead?: (key: string) => void }> = ({ galaxy, empire, displayYear, onRead }) => {
  const ruler = rulerInYear(empire, displayYear);
  if (!ruler || ruler.accededYear > displayYear) return null;
  const family = galaxy.houses?.find((h) => h.id === ruler.houseId);
  return (
    <div className="life-row">
      <Portrait spec={rulerPortrait(galaxy, empire, ruler, displayYear)} name={ruler.name} size={72} />
      <div>
        <strong>
          <Crown size={12} color="#fbbf24" aria-hidden="true" /> {ruler.title} {ruler.endedYear !== null && ruler.endedYear <= displayYear ? rulerName(ruler) : ruler.name}
        </strong>{' '}
        {rulerRank(ruler.title) && <span className="life-dim">({rulerRank(ruler.title)})</span>}
        {ruler.house && <span> of House {ruler.house}</span>}{' '}
        {ruler.regent && ruler.regentUntil! > displayYear && <span className="life-dim">governed for by {ruler.regent}</span>}{' '}
        {ruler.formerOffice && <span className="life-dim">formerly {ruler.formerOffice}</span>}{' '}
        {ruler.faction && <span className="life-dim">for the {ruler.faction}</span>}{' '}
        <span className="war-years">{reign(ruler, displayYear)}</span>
        <NameNote note={rulerNote(galaxy, empire, ruler)} />
        {family && !ruler.name.includes(family.name) && <NameNote note={houseNote(galaxy, family)} label={`House ${family.name}`} />}
        <div className="life-chips">
          {ruler.traits.map((t) => <span key={t} className="chip" title={RULER_TRAIT_NOTES[t]}>{t}</span>)}
        </div>
        {onRead && family && (
          <button type="button" className="btn btn-sm" style={{ marginTop: 6 }} onClick={() => onRead(`house:${family.id}`)}><GitFork size={11} /> Family tree</button>
        )}
      </div>
    </div>
  );
};

/** Everyone who led the nation before. Elections fill the record with routine terms, so the reigns that mattered come first. */
export const PastRulers: React.FC<Props> = ({ galaxy, empire, displayYear }) => {
  const [all, setAll] = useState(false);
  const now = rulerInYear(empire, displayYear);
  const past = (empire.rulers ?? []).filter((r) => r.accededYear <= displayYear && r !== now).reverse();
  if (past.length === 0) return null;
  const notable = past.filter((r) => (r.endedYear! <= displayYear && rulerEpithet(r)) || r.exit === 'Overthrown' || r.exit === 'Assassinated');
  const shown = all ? past : notable.slice(0, 5);
  return (
    <div className="life-list">
      {shown.map((r) => (
        <div key={r.id}>
          <span className="war-years">{reign(r, displayYear)}</span> {r.title} {rulerName(r)}
          {r.house ? `, House ${r.house}` : ''}
          <span className="life-dim"> · {r.exit?.toLowerCase()} · {r.systemsAtStart} → {count(r.systemsAtEnd ?? 0, 'system')}</span>
          <NameNote note={rulerNote(galaxy, empire, r)} />
        </div>
      ))}
      {(past.length > shown.length || all) && (
        <button type="button" className="btn btn-sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show notable rulers only' : `Show all ${past.length} past rulers`}
        </button>
      )}
    </div>
  );
};

/** The wars it is fighting in the year shown. */
export const CurrentWars: React.FC<Props> = ({ galaxy, empire, displayYear }) => {
  const wars = (galaxy.wars ?? []).filter(
    (w) =>
      w.startYear <= displayYear &&
      (w.endYear === null || w.endYear > displayYear) &&
      [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].includes(empire.id)
  );
  if (wars.length === 0) return null;
  return (
    <div className="life-row">
      <Swords size={13} color="#f87171" aria-label="At war" />
      <div>
        {wars.map((w) => <div key={w.id}><strong>{w.name}</strong> <span className="life-dim">{w.goal} · since {w.startYear}</span></div>)}
      </div>
    </div>
  );
};
