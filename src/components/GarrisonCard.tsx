import React from 'react';
import { groundOf } from '../sim/troops';
import type { GalaxyData, Planet, SelectionTarget, StarSystem } from '../types/galaxy';
import { formatPeople } from './format';
import { ArmyRow } from './nation/Military';

/** Who holds a world, or a whole system, on the ground, and what would face anyone who landed. */
export const GarrisonCard: React.FC<{ galaxy: GalaxyData; system: StarSystem; planet?: Planet; onSelect?: (target: NonNullable<SelectionTarget>) => void }> = ({ galaxy, system, planet, onSelect }) => {
  const worlds = (planet ? [planet] : system.planets).filter((p) => p.garrison !== undefined && p.populationBillions > 0);
  if (!worlds.length) return null;
  const armies = (galaxy.armies ?? []).filter((a) => a.planetId && worlds.some((p) => p.id === a.planetId));
  const garrison = worlds.reduce((n, p) => n + p.garrison!, 0), ground = planet && planet.colonyEmpireId ? groundOf(planet, system, planet.colonyEmpireId, undefined) : null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Troops</span><span className="life-dim">{formatPeople(garrison + armies.reduce((n, a) => n + a.troops, 0))}</span></div>
      <div className="life-dim">Garrison of {formatPeople(garrison)}{armies.length === 0 && '. No field army is posted here'}.</div>
      {armies.map((a) => onSelect
        ? <ArmyRow key={a.id} galaxy={galaxy} army={a} onSelect={onSelect} />
        : <div key={a.id} className="life-row"><div><strong>{a.name}</strong> <span className="life-dim">{formatPeople(a.troops)} soldiers</span></div></div>)}
      {ground && ground.best[0] >= 1.1 && ground.best[1] && <div className="life-dim">Favors the defenders: {ground.best[1].charAt(0).toLowerCase() + ground.best[1].slice(1)}.</div>}
    </div>
  );
};
