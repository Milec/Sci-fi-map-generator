import type { PlanetBiome } from '../types/galaxy';
import type { FloorKind } from './floors';

/** How people live on a world, which decides what they build, how large it grows, and what stands about in it. */

export type Home = 'open' | 'dry' | 'cold' | 'jungle' | 'ruins' | /** On floats and piles */ 'sea' | /** On decks in the clouds */ 'sky' | /** Behind pressure doors */ 'sealed';
export type Level = 'outpost' | 'village' | 'town' | 'city' | 'metropolis';
/** Times before spaceflight: huts, walled towns, and the first factories */
export type Era = 'stone' | 'early' | 'steam';

export const HOME: Record<PlanetBiome, Home> = {
  Continental: 'open', Gaia: 'open', Savanna: 'open', Desert: 'dry', Arid: 'dry', Arctic: 'cold', Alpine: 'cold', Tundra: 'cold', Tropical: 'jungle', Ocean: 'sea', Relic: 'ruins', Tomb: 'ruins', GasGiant: 'sky', IceGiant: 'sky',
  Molten: 'sealed', Toxic: 'sealed', Barren: 'sealed', BarrenCold: 'sealed', Frozen: 'sealed', Shattered: 'sealed', Ecumenopolis: 'open',
};
/** Nobody needs a suit where they were born. */
export const homeOf = (land: { biome: PlanetBiome; airless?: boolean; era?: Era; native?: boolean }): Home => {
  const h = HOME[land.biome];
  if ((land.era || land.native) && h === 'sealed') return land.biome === 'Frozen' || land.biome === 'BarrenCold' ? 'cold' : 'dry';
  return land.airless && !land.native && !land.era && h !== 'sky' ? 'sealed' : h;
};

type Swap = Record<string, string>;
const TIDY: Swap = { campfire: 'heater', brazier: 'heater', tent: 'shelter', log: 'pipes', haystack: 'barrels', woodcrate: 'crate', woodpile: 'pipes' };
/** What takes the place of things that make no sense somewhere. Everything is swapped for something of the same size. */
const PLACES: Partial<Record<Home, Swap>> = {
  sealed: { ...TIDY, well: 'generator', stall: 'solar', jar: 'barrel', cart: 'rover' },
  sky: { ...TIDY, well: 'tank', jar: 'barrel', cart: 'rover' },
  sea: { haystack: 'barrels', well: 'tank' },
  dry: { barrel: 'jar', haystack: 'barrels' },
  cold: { well: 'tank' },
};
const TIMES: Record<Era, Swap> = {
  steam: { aircar: 'cart', rover: 'cart', crawler: 'cart', holo: 'statue', kiosk: 'barrel', terminal: 'barrel', console: 'desk', server: 'locker', shelter: 'tent', heater: 'brazier', robotarm: 'press', holotable: 'furnace', shuttle: 'cart', truck: 'cart', helm: 'desk', workdesk: 'desk', toilet: 'stool', basin: 'barrel', shower: 'barrel', fridge: 'locker', foodunit: 'stove', washer: 'barrel', suitrack: 'locker', podhatch: 'pipes', scrubber: 'pipes', monitor: 'barrel', cabinet: 'locker', labbench: 'workbench', solar: 'skylight', dish: 'barrels', turbine: 'barrels', container: 'cart' },
  early: {},
  stone: {},
};
TIMES.early = { ...TIMES.steam, lamppost: 'brazier', floodlight: 'brazier', crate: 'woodcrate', barrel: 'jar', barrels: 'woodpile', kiosk: 'jar', terminal: 'jar', locker: 'woodcrate', server: 'woodcrate', capacitor: 'jar', desk: 'table', console: 'table', pipes: 'woodpile', generator: 'haystack', tank: 'haystack', robotarm: 'jar', press: 'jar', dish: 'haystack', turbine: 'haystack', bunk: 'bed', medbed: 'bed', sofa: 'bench', hydro: 'planter', counter: 'woodtop', sinkunit: 'woodtop', stove: 'clayoven', foodunit: 'woodcrate', holotable: 'tent', furnace: 'tent', plant: 'jar' };
TIMES.stone = { ...TIMES.early, stove: 'campfire', counter: 'woodpile', bottles: 'woodpile', barcounter: 'log', shelf: 'netrack', books: 'netrack', bed: 'bed', table: 'log', chair: 'stool', workbench: 'log' };

export const swapsOf = (home: Home, era?: Era): Swap => {
  const out: Swap = { ...(era ? {} : PLACES[home]), ...(era ? TIMES[era] : {}) };
  // Nothing is swapped for something that is itself out of place
  for (const k of Object.keys(out)) for (let i = 0; i < 3 && out[out[k]] && out[out[k]] !== out[k]; i++) out[k] = out[out[k]];
  return out;
};

/** How large a place is, by the billions who live there. */
export const levelOf = (people: number): Level => (people >= 0.15 ? 'metropolis' : people >= 0.02 ? 'city' : people >= 0.002 ? 'town' : people >= 0.0002 ? 'village' : 'outpost');

/** What stands about around houses. */
export const ABOUT: Record<Home, string[]> = {
  open: ['woodcrate', 'barrels', 'woodpile', 'bench', 'cart', 'tank', 'crate', 'haystack'],
  dry: ['jar', 'jar', 'jar', 'shade', 'cart', 'bench', 'woodcrate', 'tank'],
  cold: ['woodpile', 'woodpile', 'snowbank', 'heater', 'tank', 'crate', 'barrels', 'generator'],
  jungle: ['jar', 'netrack', 'woodpile', 'barrels', 'bench', 'woodcrate', 'jar'],
  ruins: ['rubble', 'brokenpillar', 'woodcrate', 'pillar', 'barrels', 'cart', 'crate', 'woodpile'],
  sea: ['netrack', 'netrack', 'barrels', 'woodcrate', 'jar', 'bench', 'crate', 'tank'],
  sky: ['tank', 'hatchvent', 'crate', 'barrels', 'pipes', 'heatsink', 'generator', 'planter'],
  sealed: ['tank', 'solar', 'crate', 'generator', 'dish', 'barrels', 'container', 'rover'],
};

/** The ground under a city large enough to cover it, and what is seen past the edge of its streets. */
export function cityLand<L extends { biome: PlanetBiome; airless?: boolean; era?: Era; native?: boolean; city?: boolean; base?: 'ground' | 'sea' | 'sky' }>(land: L, level: Level): L {
  if (land.biome === 'Ecumenopolis' || land.city || (level !== 'city' && level !== 'metropolis')) return land;
  const home = homeOf(land);
  // Where there is no air a large city goes down into the rock, under a dome, and looks like any other from inside
  return { ...land, city: true, airless: false, base: home === 'sealed' ? undefined : home === 'sea' || home === 'sky' ? home : 'ground' };
}

/** What rooms are floored with before anyone casts metal by the ton. */
export const oldFloor = (f: FloorKind): FloorKind => (({ tile: 'stone', carpet: 'wood', deck: 'wood', grate: 'stone', metal: 'stone', concrete: 'stone', hazard: 'stone', padded: 'wood', glasspanel: 'stone', marble: 'brick', paving: 'brick', roadway: 'brick' }) as Partial<Record<FloorKind, FloorKind>>)[f] ?? f;
