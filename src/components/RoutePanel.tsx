import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { DEFAULT_TRAVEL, formatDays, SHIP_CLASSES, travelDays, type Route } from '../sim/routing';
import type { GalaxyData, TravelSettings } from '../types/galaxy';

interface RoutePanelProps {
  galaxy: GalaxyData;
  fromId: string | null;
  route: Route | null;
  /** Set once both ends are chosen */
  toId: string | null;
  avoidDanger: boolean;
  onAvoidDanger: (on: boolean) => void;
  onSettings: (next: TravelSettings) => void;
  onClear: () => void;
}

export const RoutePanel: React.FC<RoutePanelProps> = ({
  galaxy, fromId, toId, route, avoidDanger, onAvoidDanger, onSettings, onClear,
}) => {
  const settings = galaxy.travel ?? DEFAULT_TRAVEL;
  const [editing, setEditing] = useState(false);
  const names = useMemo(() => new Map(galaxy.systems.map((s) => [s.id, s.name])), [galaxy.systems]);
  const nation = (id: string | null) => galaxy.empires.find((e) => e.id === id)?.name ?? 'Unclaimed space';
  const field = (label: string, key: keyof TravelSettings, min: number, max: number) => (
    <label className="style-row">
      <span>{label}</span>
      <input
        className="input"
        type="number"
        min={min}
        max={max}
        defaultValue={settings[key]}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value !== '' && n >= min && n <= max) onSettings({ ...settings, [key]: n });
        }}
      />
    </label>
  );

  return (
    <div className="route-panel" role="region" aria-label="Travel times">
      <div className="section-title">
        <span>Travel times</span>
        <button className="btn btn-sm btn-icon" aria-label="Clear route" onClick={onClear}>
          <X size={12} />
        </button>
      </div>
      {!fromId && <p className="life-dim">Pick the star to leave from.</p>}
      {fromId && !toId && <p>From <strong>{names.get(fromId)}</strong>. Now pick the destination.</p>}
      {toId && !route && <p className="text-warn">No hyperlanes join {names.get(fromId!)} and {names.get(toId)}.</p>}
      {route && (
        <>
          <p>
            <strong>{names.get(fromId!)}</strong> to <strong>{names.get(toId!)}</strong>
            <br />
            <span className="life-dim">
              {Math.round(route.lightYears).toLocaleString()} light-years, {route.systemIds.length - 1} jumps
            </span>
          </p>
          {route.mainRoadLy > 0 && (
            <p className="life-dim">{Math.round((route.mainRoadLy / route.lightYears) * 100)}% on hyperways and arterials</p>
          )}
          <table className="mini-table">
            <tbody>
              {SHIP_CLASSES.map((c) => (
                <tr key={c.label}>
                  <td>{c.label}</td>
                  <td>{formatDays(travelDays(route, settings, c.speed))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details>
            <summary>Crosses {route.borders.length === 1 ? '1 territory' : `${route.borders.length} territories`}</summary>
            <ol className="route-borders">
              {route.borders.map((b) => (
                <li key={b.from}>
                  {b.wild ?? nation(b.empireId)} <span className="life-dim">at {names.get(b.from)}</span>
                </li>
              ))}
            </ol>
          </details>
          {route.riskiest && route.riskiest.danger >= 3 && (
            <p className="text-warn">Most dangerous stop: {names.get(route.riskiest.systemId)}</p>
          )}
        </>
      )}
      <label className="toggle-row">
        <span>Avoid dangerous space</span>
        <input type="checkbox" checked={avoidDanger} onChange={(e) => onAvoidDanger(e.target.checked)} />
      </label>
      <button className="btn btn-sm" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
        Scale and speed
      </button>
      {editing && (
        <>
          {field('Galaxy radius (ly)', 'radiusLy', 1, 10000000)}
          {field('Speed on local lanes (ly per day)', 'lyPerDay', 0.01, 10000000)}
          {field('Hours per stop', 'hoursPerStop', 0, 10000)}
        </>
      )}
    </div>
  );
};
