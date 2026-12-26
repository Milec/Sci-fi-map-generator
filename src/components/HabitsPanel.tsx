import React from 'react';
import { fashionOf, festivalsOf, habitsOf, settingOf, worksOf } from '../sim/daily';
import type { Habit } from '../sim/daily';
import type { Empire, GalaxyData, Planet } from '../types/galaxy';

const Habits: React.FC<{ habits: Habit[] }> = ({ habits }) => (
  <dl className="fact-list ways-list">
    {habits.map((h) => <div key={h.key}><dt>{h.label}</dt><dd>{h.text}{h.why && <span className="life-dim"> ({h.why.charAt(0).toLowerCase()}{h.why.slice(1)})</span>}</dd></div>)}
  </dl>
);
const FIRST = 6;

/** How the people of a nation live, what they celebrate, and what they have made. */
export const NationHabits: React.FC<{ galaxy: GalaxyData; empire: Empire; onRead?: (key: string) => void }> = ({ galaxy, empire, onRead }) => {
  const [all, setAll] = React.useState(false);
  const made = React.useMemo(() => {
    const l = galaxy.languages?.find((x) => x.id === empire.speech?.id);
    const capital = galaxy.systems.find((s) => s.id === empire.capitalSystemId)?.planets.find((p) => p.colonyEmpireId === empire.id);
    return l && { habits: habitsOf(settingOf(galaxy, l, capital, empire)), days: festivalsOf(galaxy, empire), fashion: fashionOf(galaxy, empire), works: worksOf(galaxy, empire.id) };
  }, [galaxy, empire]);
  if (!made || empire.authority === 'Gestalt') return null;
  const { habits, days, fashion, works } = made;
  return (
    <div className="section-card">
      <div className="section-title"><span>Arts &amp; Everyday Life</span></div>
      <Habits habits={habits} />
      {fashion && <p className="sky-line">The young have taken to the {fashion.what.label.toLowerCase()} of {fashion.from.name}: <span className="life-dim">{fashion.what.text.charAt(0).toLowerCase()}{fashion.what.text.slice(1)}.</span></p>}
      <details>
        <summary>Festivals ({days.length})</summary>
        <dl className="fact-list ways-list">{days.map((d) => <div key={d.name}><dt>{d.name}</dt><dd>{d.when && <strong>{d.when}. </strong>}{d.what}.</dd></div>)}</dl>
      </details>
      {works.length > 0 && (
        <details>
          <summary>Great works ({works.length})</summary>
          <ul className="plain-list">
            {(all ? works : works.slice(0, FIRST)).map(({ by, work }) => (
              <li key={work.title}><em>{work.title}</em><span className="life-dim">, {work.kind} by </span>{onRead ? <button className="text-link" onClick={() => onRead(`person:${by.id}`)}>{by.name}</button> : by.name}<span className="life-dim">, Year {work.year}</span></li>
            ))}
          </ul>
          {works.length > FIRST && <button className="btn btn-sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${works.length}`}</button>}
        </details>
      )}
    </div>
  );
};

/** How people live on one world, by the language most of them speak. */
export const WorldHabits: React.FC<{ galaxy: GalaxyData; planet: Planet }> = ({ galaxy, planet }) => {
  const habits = React.useMemo(() => {
    const l = galaxy.languages?.find((x) => x.id === planet.speech?.id);
    const most = Object.entries(planet.demographics ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0];
    return l && habitsOf({ ...settingOf(galaxy, l, planet), ...(most && { species: galaxy.species.find((s) => s.id === most) }) });
  }, [galaxy, planet]);
  const nation = galaxy.empires.find((e) => e.id === planet.colonyEmpireId);
  if (!habits || planet.populationBillions <= 0 || nation?.authority === 'Gestalt') return null;
  return (
    <div className="section-card">
      <div className="section-title"><span>Everyday Life</span></div>
      <Habits habits={habits.slice(0, 4)} />
      <details><summary>Arts and manners</summary><Habits habits={habits.slice(4)} /></details>
    </div>
  );
};
