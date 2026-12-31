import React, { useMemo, useState } from 'react';
import { WARSHIPS, serving, shipRank, shipsOf, winsOf, wreckPlace } from '../sim/navy';
import { shipDesign, SHIP_H, SHIP_W } from '../render/shipDesign';
import type { Empire, GalaxyData, StarSystem, Warship } from '../types/galaxy';
import { BattleButton } from './BattleButton';
import { count } from './format';

/** What a named ship looks like: the design of the yards that built it. */
export const ShipPicture: React.FC<{ galaxy: GalaxyData; ship: Warship; className?: string }> = ({ galaxy, ship, className }) => {
  const nation = galaxy.empires.find((e) => e.id === ship.builtBy);
  const art = useMemo(() => (nation ? { __html: shipDesign(galaxy, nation, ship.role).art } : null), [galaxy, nation, ship.role]);
  return art && <svg className={className} viewBox={`0 0 ${SHIP_W} ${SHIP_H}`} role="img" aria-label={`The ${ship.name}, from above`} dangerouslySetInnerHTML={art} />;
};

export const shipState = (g: GalaxyData, w: Warship): string => {
  if (w.ended) return `${w.ended.text}, Year ${w.ended.year}`;
  const f = g.fleets.find((x) => x.id === w.fleetId);
  return f ? `${f.flagshipId === w.id ? 'flagship of' : 'with'} the ${f.name.replace(/^The /, '')}` : 'in port';
};

export const ShipRow: React.FC<{ galaxy: GalaxyData; ship: Warship; onRead?: (key: string) => void }> = ({ galaxy, ship: w, onRead }) => {
  const wins = winsOf(w);
  const body = (
    <span>
      <strong>{w.name}</strong> <span className="life-dim">{shipState(galaxy, w)}</span>
      <span className="life-dim" style={{ display: 'block' }}>{WARSHIPS[w.role].label}, launched in Year {w.built}{wins ? `, ${count(wins, 'victory', 'victories')}` : ''}</span>
    </span>
  );
  return onRead ? <button className="event-row ship-line" onClick={() => onRead(`ship:${w.id}`)}>{body}</button> : <div className="event-row ship-line">{body}</div>;
};

const FIRST = 6;
/** The ships a nation is proud of, and the ones it lost. */
export const NamedShipsCard: React.FC<{ galaxy: GalaxyData; empire: Empire; onRead: (key: string) => void }> = ({ galaxy, empire, onRead }) => {
  const [all, setAll] = useState(false);
  const { now, past } = useMemo(() => ({
    now: shipsOf(galaxy, empire.id),
    past: (galaxy.warships ?? []).filter((w) => w.empireId === empire.id && !serving(w)).sort(shipRank),
  }), [galaxy, empire.id]);
  if (!now.length && !past.length) return null;
  const shown = all ? past : past.slice(0, Math.max(3, FIRST - now.length));
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Named Ships</span><span className="life-dim">{now.length} in service</span></div>
      {now.map((w) => <ShipRow key={w.id} galaxy={galaxy} ship={w} onRead={onRead} />)}
      {past.length > 0 && <div className="stat-label" style={{ marginTop: 4 }}>Remembered</div>}
      {shown.map((w) => <ShipRow key={w.id} galaxy={galaxy} ship={w} onRead={onRead} />)}
      {past.length > shown.length && <button className="btn btn-sm" onClick={() => setAll(true)}>Show all {past.length} past ships</button>}
    </div>
  );
};

/** Hulls that came to rest in a system. */
export const WrecksCard: React.FC<{ galaxy: GalaxyData; system: StarSystem }> = ({ galaxy, system }) => {
  const wrecks = (galaxy.warships ?? []).filter((w) => w.wreck?.systemId === system.id).sort(shipRank);
  if (!wrecks.length) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Wrecks</span><span className="life-dim">{wrecks.length}</span></div>
      {wrecks.slice(0, 6).map((w) => (
        <div key={w.id} className="life-row">
          <div>
            <strong>{w.name}</strong> <span className="life-dim">{WARSHIPS[w.role].label.toLowerCase()} of {galaxy.empires.find((e) => e.id === w.empireId)?.name ?? 'an unknown navy'}, {wreckPlace(galaxy, w)}</span>
            <div className="life-dim">{w.ended?.text}, Year {w.ended?.year}. {w.wreck!.found ? `Found in Year ${w.wreck!.found.year}.` : w.ended?.how === 'vanished' ? 'Nobody knows it is here.' : ''}</div>
          </div>
          <BattleButton maps={(b) => b.namedShipMaps(galaxy, w)} label={`Battle map of the wreck of the ${w.name}`}>Map</BattleButton>
        </div>
      ))}
    </div>
  );
};
