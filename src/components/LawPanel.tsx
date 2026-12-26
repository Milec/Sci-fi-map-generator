import React from 'react';
import { crimeWord, freedomOf, LAW_KEYS, LAWS, strataOf } from '../sim/law';
import type { Empire, GalaxyData, LawKey, LawLevel } from '../types/galaxy';
import type { Edit } from './EditorPanels';
import { Shares } from './Shares';

const LAYERS = ['#f0c36a', '#519ced', '#34d399', '#a78bfa', '#94a3b8', '#b45309'];

/** Who is free, who is a citizen, who goes to school, and who is trying to change it. */
export const LawPanel: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number; edit: Edit; onRead?: (key: string) => void }> = ({ galaxy, empire, displayYear, edit, onRead }) => {
  const laws = empire.laws;
  if (!laws) return null;
  const strata = strataOf(empire), m = laws.movement;
  const leader = m?.leaderId && galaxy.figures?.find((f) => f.id === m.leaderId && f.died === null);
  const set = (key: LawKey, to: LawLevel) =>
    edit('Change a law', (g) => ({
      ...g,
      empires: g.empires.map((e) => (e.id === empire.id && e.laws
        ? { ...e, laws: { ...e.laws, level: { ...e.laws.level, [key]: to }, since: { ...e.laws.since, [key]: g.currentYear }, movement: e.laws.movement?.key === key ? undefined : e.laws.movement } }
        : e)),
    }));
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Law &amp; Society</span>
        <span className="chip" title="How free its people are, from 0 to 100">{displayYear < galaxy.currentYear ? `As of Year ${galaxy.currentYear}` : `Freedom ${freedomOf(laws)}`}</span>
      </div>
      {strata.length > 1 && <Shares title="Standing before the law" parts={strata.map((s, i) => ({ label: s.name, share: s.share, color: LAYERS[i % LAYERS.length] }))} />}
      <dl className="fact-list ways-list">
        {LAW_KEYS.map((k) => (
          <div key={k}>
            <dt>{LAWS[k].label}</dt>
            <dd>
              <select className="law-select" aria-label={`${LAWS[k].label} law`} value={laws.level[k]} onChange={(e) => set(k, Number(e.target.value) as LawLevel)}>
                {LAWS[k].of.map((l, i) => <option key={l.name} value={i}>{l.name}</option>)}
              </select>
              <span className="life-dim"> {LAWS[k].of[laws.level[k]].text}{laws.since[k] !== undefined && `, since Year ${laws.since[k]}`}.</span>
            </dd>
          </div>
        ))}
        <div><dt>Crime</dt><dd>{crimeWord(laws.crime)}</dd></div>
      </dl>
      {m && (
        <p className="sky-line">
          <strong>{m.name.charAt(0).toUpperCase() + m.name.slice(1)}</strong> has campaigned since Year {m.since} against {LAWS[m.key].complaint[laws.level[m.key]]?.toLowerCase()}
          {leader && <>, led by {onRead ? <button className="text-link" onClick={() => onRead(`person:${leader.id}`)}>{leader.name}</button> : leader.name}</>}.
          {' '}{m.strength >= 45 ? 'It is close to forcing a decision.' : m.strength >= 22 ? 'It fills squares, but not yet the streets.' : 'It is still small.'}
          {m.backer && empire.factions?.some((f) => f.name === m.backer) && ` ${m.backer} ${/s$/.test(m.backer) ? 'speak' : 'speaks'} for it in the capital.`}
          {m.tries ? ` The government has put it down ${m.tries === 1 ? 'once' : 'twice'}.` : ''}
        </p>
      )}
      {strata.length > 1 && (
        <details>
          <summary>Who is who</summary>
          <dl className="fact-list ways-list">{strata.map((s) => <div key={s.name}><dt>{s.name}</dt><dd>{s.note}.</dd></div>)}</dl>
        </details>
      )}
    </div>
  );
};
