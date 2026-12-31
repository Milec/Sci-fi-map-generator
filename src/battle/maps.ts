import type { PartyShip } from '../types/galaxy';
import type { ShipRole } from '../render/shipDesign';
import { hashString } from '../sim/prng';
import type { Scene } from './scene';
import { garland } from './garland';
import { spin } from './spin';
import { reach, stage, type State } from './stage';
import { cityMap, cityWild, underCity, verticalFarm } from './metropolis';
import { farm, settlement } from './settlement';
import { urban, type Setting } from './setting';
import { stationMap, type Works as Station } from './stations';
import type { Deck } from './decks';
import { boardingMap, crashMap, shipMap } from './vessels';
import type { ShipPlan } from './own';
import { crashOwn, type Damage } from './ownCrash';
import { vaultMap } from './vaults';
import { wonderMap, type Wonder } from './wonders';
import { countryMap, type Hints, type Wild } from './country';
import { asteroidMap, caveMap, portMap, ruinMap, worksMap, type Named, type Town, type Works } from './land';

/** One battle map: where it is, and what to build there. Plain data, so that a worker can draw it. */
export type Make =
  | { kind: 'ship'; role: ShipRole; deck: Deck }
  | { kind: 'boarding'; role: ShipRole; theirs: ShipRole; other: Setting }
  | { kind: 'crash'; role: ShipRole; /** The players' own ship, in place of one that was built nearby */ own?: ShipPlan; damage?: Damage }
  | { kind: 'station'; station: Station }
  | ({ kind: 'wild'; what: Wild } & Hints)
  | { kind: 'cave'; what: 'cave' | 'nest' | 'mine' | 'hideout' }
  | { kind: 'vault'; heart: Named; guard: Named; wings: Named[] }
  | { kind: 'ruin'; rooms: Named[]; old: boolean }
  | { kind: 'works'; works: Works }
  | { kind: 'town'; town: Town }
  | { kind: 'farm'; crop: string }
  | { kind: 'port' }
  | { kind: 'wonder'; of: Wonder }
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
  /** The players' ship, which could be the one that lies here, and whether it is unless somebody says otherwise. Null if they have none. */
  ship?: { of: PartyShip; title: string; about: string; first: boolean } | null;
}

/** The same place under even light, for tabletops that do their own lighting. */
const evenly = (s: Scene): Scene => ({ ...s, lamps: [], air: { sun: { x: -0.707, y: -0.707, slope: s.air.open ? 1.02 : 1.6, color: [1, 0.98, 0.94], power: s.air.open ? 0.9 : 0.55 }, sky: s.air.open ? [0.4, 0.43, 0.48] : [0.56, 0.58, 0.62], exposure: 1.13, dark: 0 } });

function build(set: Setting, m: Make): Scene {
  if (urban(set)) {
    const city = m.kind === 'town' ? cityMap(set, m.town) : m.kind === 'farm' ? verticalFarm(set, m.crop) : m.kind === 'cave' && m.what !== 'mine' ? underCity(set, m.what) : m.kind === 'wild' ? cityWild(set, m.what) : null;
    if (city) return city;
  }
  switch (m.kind) {
    case 'ship': return shipMap(set, m.role, m.deck);
    case 'boarding': return boardingMap(set, m.other, m.role, m.theirs);
    case 'crash': return m.own ? crashOwn(set, m.own, m.damage ?? 'heavy') : crashMap(set, m.role);
    case 'station': return stationMap(set, m.station);
    case 'wild': return countryMap(set, m.what, m);
    case 'cave': return caveMap(set, m.what);
    case 'vault': return vaultMap(set, m);
    case 'ruin': return ruinMap(set, m.rooms, m.old);
    case 'works': return worksMap(set, m.works);
    case 'town': return settlement(set, m.town);
    case 'farm': return farm(set, m.crop);
    case 'port': return portMap(set);
    case 'wonder': return wonderMap(set, m.of);
    case 'rocks': return asteroidMap(set, m.what);
  }
}

/** Layouts that chance puts together, and chance can also put a river through */
const LOOSE = new Set<Make['kind']>(['town', 'farm', 'wonder', 'port', 'works', 'wild', 'ruin', 'vault', 'cave', 'station']);
/** Laid out with one side to the road, which may be any side once the map is done */
const TURNED = new Set<Make['kind']>(['port', 'works', 'ruin', 'cave', 'crash', 'rocks']);
export function sceneOf({ set, make, others }: Pick<BattleMap, 'set' | 'make' | 'others'>, state: State = 'quiet'): Scene {
  // Aboard and outside have to be joined, and a ship can be a small part of its map
  const own = make.kind === 'crash' && !!make.own, loose = own || LOOSE.has(make.kind);
  let best: Scene | null = null, least = Infinity;
  const hung = make.kind === 'town' ? make.town.cloth : undefined;
  const done = (s0: Scene, s = hung ? garland(s0, hung) : s0) => (TURNED.has(make.kind) ? spin(s, hashString(`${set.seed}|turn`) % 4) : s);
  // A place with a corner nobody can get to is laid out again
  for (let i = 0; i < (loose ? 6 : 1); i++) {
    const s = stage(build(i ? { ...set, seed: `${set.seed}^${i}` } : set, make), state, others);
    if (!loose) return done(s);
    const { lost, whole } = reach(s), bad = lost.length * 2 + (whole < (own ? 0.85 : 0.6) ? 1 - whole : 0);
    if (bad < least) [least, best] = [bad, s];
    if (!bad) break;
  }
  return done(best!);
}

/** A map with all of its choices made, ready to be painted. */
export type Drawing = Pick<BattleMap, 'set' | 'make' | 'others'> & { state: State; /** Under even light */ even?: boolean };
export const sceneFor = (d: Drawing): Scene => { const s = sceneOf(d, d.state); return d.even ? evenly(s) : s; };
