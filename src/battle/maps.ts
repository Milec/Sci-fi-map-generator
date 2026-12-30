import type { ShipRole } from '../render/shipDesign';
import type { Scene } from './scene';
import { stage, type State } from './stage';
import { cityMap, cityWild, underCity, verticalFarm } from './metropolis';
import { farm, settlement } from './settlement';
import { urban, type Setting } from './setting';
import { boardingMap, crashMap, shipMap, stationMap, type Deck, type Works as Station } from './vessels';
import { asteroidMap, caveMap, portMap, ruinMap, vaultMap, wildMap, worksMap, type Named, type Town, type Wild, type Works } from './land';

/** One battle map: where it is, and what to build there. Plain data, so that a worker can draw it. */
export type Make =
  | { kind: 'ship'; role: ShipRole; deck: Deck }
  | { kind: 'boarding'; role: ShipRole; theirs: ShipRole; other: Setting }
  | { kind: 'crash'; role: ShipRole }
  | { kind: 'station'; station: Station }
  | { kind: 'wild'; what: Wild }
  | { kind: 'cave'; what: 'cave' | 'nest' | 'mine' | 'hideout' }
  | { kind: 'vault'; heart: Named; guard: Named; wings: Named[] }
  | { kind: 'ruin'; rooms: Named[]; old: boolean }
  | { kind: 'works'; works: Works }
  | { kind: 'town'; town: Town }
  | { kind: 'farm'; crop: string }
  | { kind: 'port' }
  | { kind: 'rocks'; what: 'mine' | 'wreck' | 'pirates' };

export interface BattleMap {
  id: string;
  /** Short name of the choice, beside the others of the same place */
  label: string;
  set: Setting;
  make: Make;
  /** Who is met here, when the map was made for a meeting */
  others?: { name: string; note: string };
  /** How the place is found */
  state?: State;
}

/** The same place under even light, for tabletops that do their own lighting. */
const evenly = (s: Scene): Scene => ({ ...s, lamps: [], air: { sun: { x: -0.707, y: -0.707, slope: s.air.open ? 1.02 : 1.6, color: [1, 0.98, 0.94], power: s.air.open ? 0.9 : 0.55 }, sky: s.air.open ? [0.4, 0.43, 0.48] : [0.56, 0.58, 0.62], exposure: 1.13, dark: 0 } });

export function sceneOf({ set, make: m, others }: Pick<BattleMap, 'set' | 'make' | 'others'>, state: State = 'quiet'): Scene {
  const scene = ((): Scene => {
    if (urban(set)) {
      const city = m.kind === 'town' ? cityMap(set, m.town) : m.kind === 'farm' ? verticalFarm(set, m.crop) : m.kind === 'cave' && m.what !== 'mine' ? underCity(set, m.what) : m.kind === 'wild' ? cityWild(set, m.what) : null;
      if (city) return city;
    }
    switch (m.kind) {
      case 'ship': return shipMap(set, m.role, m.deck);
      case 'boarding': return boardingMap(set, m.other, m.role, m.theirs);
      case 'crash': return crashMap(set, m.role);
      case 'station': return stationMap(set, m.station);
      case 'wild': return wildMap(set, m.what);
      case 'cave': return caveMap(set, m.what);
      case 'vault': return vaultMap(set, m);
      case 'ruin': return ruinMap(set, m.rooms, m.old);
      case 'works': return worksMap(set, m.works);
      case 'town': return settlement(set, m.town);
      case 'farm': return farm(set, m.crop);
      case 'port': return portMap(set);
      case 'rocks': return asteroidMap(set, m.what);
    }
  })();
  return stage(scene, state, others);
}

/** A map with all of its choices made, ready to be painted. */
export type Drawing = Pick<BattleMap, 'set' | 'make' | 'others'> & { state: State; /** Under even light */ even?: boolean };
export const sceneFor = (d: Drawing): Scene => { const s = sceneOf(d, d.state); return d.even ? evenly(s) : s; };
