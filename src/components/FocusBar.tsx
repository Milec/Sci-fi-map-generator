import React from 'react';
import { ChevronRight, X } from 'lucide-react';
import { regionPath, regionsWithin, type RegionRef } from '../sim/focus';
import type { GalaxyData } from '../types/galaxy';

/** Shows which part of the galaxy the map is cut down to, and steps up and down its levels. */
export const FocusBar: React.FC<{
  galaxy: GalaxyData;
  focus: RegionRef | null;
  surroundings: boolean;
  onFocus: (ref: RegionRef | null) => void;
  onSurroundings: (show: boolean) => void;
}> = ({ galaxy, focus, surroundings, onFocus, onSurroundings }) => {
  const path = focus ? regionPath(galaxy, focus) : [];
  const inner = regionsWithin(galaxy, focus).sort((a, b) => a.name.localeCompare(b.name));
  return (
    // Until a region is chosen, phones leave this space to the map; the Atlas and the Inspector lead here too
    <nav className={`hud-pill focus-bar ${focus ? '' : 'hide-mobile'}`} aria-label="Focus">
      {focus ? (
        <button className="link-button" onClick={() => onFocus(null)}>{galaxy.name}</button>
      ) : (
        <span>Whole map</span>
      )}
      {path.map((r, i) => (
        <React.Fragment key={r.id}>
          <ChevronRight size={11} />
          {i < path.length - 1 ? (
            <button className="link-button" onClick={() => onFocus(r)}>{r.name}</button>
          ) : (
            <strong aria-current="location">{r.name}</strong>
          )}
        </React.Fragment>
      ))}
      {inner.length > 0 && (
        <>
          <ChevronRight size={11} />
          <select
            className="select hud-select"
            aria-label="Focus on a region"
            value=""
            onChange={(e) => {
              const next = inner.find((r) => r.id === e.target.value);
              if (next) onFocus(next);
            }}
          >
            <option value="">Focus on…</option>
            {inner.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </>
      )}
      {focus && (
        <>
          <label className="focus-check">
            <input type="checkbox" checked={surroundings} onChange={(e) => onSurroundings(e.target.checked)} />
            Surroundings
          </label>
          <button className="btn btn-sm btn-icon" aria-label="Show the whole map" title="Show the whole map" onClick={() => onFocus(null)}>
            <X size={12} />
          </button>
        </>
      )}
    </nav>
  );
};
