import React, { useState } from 'react';
import { ROLES } from '../sim/figures';
import { figurePortrait } from '../render/likeness';
import type { GalaxyData } from '../types/galaxy';
import { Portrait } from './Portrait';

const FIRST = 6;

/** The people of a nation who are remembered for something other than ruling it. */
export const PeoplePanel: React.FC<{ galaxy: GalaxyData; empireId: string; displayYear: number; onRead?: (key: string) => void }> = ({ galaxy, empireId, displayYear, onRead }) => {
  const [all, setAll] = useState(false);
  const known = React.useMemo(
    () => (galaxy.figures ?? []).filter((f) => f.empireId === empireId && (f.deeds[0]?.year ?? f.born) <= displayYear).sort((a, b) => b.fame - a.fame || a.born - b.born),
    [galaxy.figures, empireId, displayYear]
  );
  if (!known.length) return null;
  return (
    <div className="section-card">
      <div className="section-title"><span>Notable People</span><span className="chip">{known.length}</span></div>
      <ul className="people-list">
        {(all ? known : known.slice(0, FIRST)).map((f) => {
          const lives = f.died === null || f.died > displayYear;
          const last = f.deeds.filter((d) => d.year <= displayYear).at(-1);
          return (
            <li key={f.id}>
              <Portrait spec={figurePortrait(galaxy, f)} size={40} />
              <div>
                {onRead ? <button className="text-link" onClick={() => onRead(`person:${f.id}`)}>{f.name}</button> : <strong>{f.name}</strong>}
                <span className="life-dim"> {ROLES[f.role].label}, {f.born}–{lives ? '' : f.died}</span>
                {last && <div className="life-dim">{last.text}</div>}
              </div>
            </li>
          );
        })}
      </ul>
      {known.length > FIRST && <button className="btn btn-sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${known.length}`}</button>}
    </div>
  );
};
