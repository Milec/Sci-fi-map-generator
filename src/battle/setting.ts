import type { BuildStyle } from '../render/plan';
import type { PlanetBiome } from '../types/galaxy';
import { PRNG } from '../sim/prng';
import { LANDS, type Lay, type Terrain } from './ground';
import { FITTED, GROWN } from './fitted';
import { homeOf, swapsOf, type Era, type Home } from './home';
import type { Air } from './light';
import type { Look, Scene } from './scene';
import { blend, rgb, scale, type RGB } from './tile';

/** What a map is of and where, as handed over by the galaxy. Plain data, so that it can go to a background worker. */

export type Time = 'day' | 'dusk' | 'night';

/** What makes one world unlike another: its colors, its weather, and whatever lies about everywhere. */
export interface Mood {
  sea?: RGB;
  /** Light in the water, in the plants, and in the sky */
  seaGlow?: RGB;
  floraGlow?: RGB;
  aurora?: RGB;
  haze?: { color: RGB; a: number };
  /** The sun never moves from the horizon */
  dusk?: boolean;
  /** Cover over all of it, in part: snow, ash */
  covers?: { lay: Lay; color: RGB; share: number }[];
  /** Cracks opening everywhere, and how brightly they burn */
  cracks?: { color: RGB; glow: number };
  /** Things that lie about, how many to a hundred squares, and in what color */
  scatter?: [kind: string, many: number, tint?: RGB, size?: number][];
}

export interface Setting {
  seed: string;
  title: string;
  about: string;
  facts: [string, string][];
  style: BuildStyle;
  /** Colors of the nation, or of nobody in particular */
  tint: string;
  /** 0 new and rich .. 1 ruined */
  wear: number;
  time: Time;
  /** The ground, where there is any */
  land?: { biome: PlanetBiome; flora?: RGB; wet?: number; airless?: boolean; snow?: boolean; /** Built over from end to end, whatever the ground once was */ city?: boolean; /** Far below the upper levels, where no daylight comes */ deep?: boolean; /** What shows where the streets of a city stop, if not its lower levels */ base?: 'ground' | 'sea' | 'sky'; /** Built by people who have not left their world */ era?: Era; /** By people born here, whatever they build with */ native?: boolean };
  /** What makes this world unlike others of its kind, wherever on it one stands */
  mood?: Mood;
  /** The nation's shipyards: ships of one yard look alike, here and in their pictures */
  yard?: string;
  /** Color of the star */
  sun?: string;
  /** The world seen from a window */
  planet?: string;
}

const PLATE: Record<BuildStyle, string> = { grown: '#7d6a72', machined: '#76808d', carved: '#77706a', winged: '#a9b4c4', plated: '#66715f', built: '#8792a0' };
const LEAF: Partial<Record<PlanetBiome, [string, string]>> = {
  Desert: ['#7b8250', '#a79f5a'], Arid: ['#77773f', '#a8944f'], Savanna: ['#73793a', '#b09d48'], Ocean: ['#3f7d46', '#8cb35a'], Continental: ['#48732f', '#8ea34a'], Tropical: ['#2e6b36', '#7fae3f'],
  Arctic: ['#4b6a5c', '#8fa893'], Alpine: ['#3f6240', '#7d955a'], Tundra: ['#6a6b3f', '#a07c4a'], Gaia: ['#3d8a45', '#a6cc58'], Toxic: ['#6f7a2a', '#b3a83c'], Tomb: ['#6d6a4c', '#8f8660'], Relic: ['#5f7048', '#93915c'],
};

/** Whether there is any ground left to see. */
export const urban = (s: Setting): boolean => !!s.land && (s.land.biome === 'Ecumenopolis' || !!s.land.city);

/** How people live here; nothing special in a city, which is the same everywhere. */
export const homeHere = (s: Setting) => (s.land && !urban(s) ? homeOf(s.land) : null);

/** Roofs and paving, in whatever there is most of */
const LOCAL: Partial<Record<Home, [roof: RGB, slab: RGB]>> = { dry: [rgb('#c2a077'), rgb('#a08a6c')], cold: [rgb('#d3dde4'), rgb('#7f8a95')], jungle: [rgb('#6f7d5a'), rgb('#6d7468')], sea: [rgb('#b4ccd2'), rgb('#7d9096')], ruins: [rgb('#9a917c'), rgb('#7f796c')] };
const SLATE: [RGB, RGB] = [rgb('#75513f'), rgb('#8d867c')];
export const localOf = (set: Setting) => (set.land!.era ? SLATE : LOCAL[homeOf(set.land!)]);

export function lookOf(s: Setting): Look {
  const tint = rgb(s.tint), land = s.land ? LANDS[s.land.biome] : null, [a, b] = (s.land && LEAF[s.land.biome]) || ['#4d7a3a', '#93ab4e'], flora = s.land?.flora;
  const home = homeHere(s), era = s.land?.era, composite = home === 'sealed' || home === 'sky';
  const light: Record<BuildStyle, string> = { grown: '#ffb27a', machined: '#7fe0ff', carved: '#ffd08a', winged: '#bfe4ff', plated: '#a8f08a', built: '#a9dcff' };
  return {
    style: s.style, metal: rgb(PLATE[s.style]), tint: blend(tint, rgb('#8a8a8a'), 0.12), wood: rgb(composite ? '#7f8890' : home === 'cold' ? '#79583f' : '#8a5f3c'),
    leaf: flora ? blend(rgb(a), flora, 0.75) : rgb(a), leaf2: flora ? scale(blend(rgb(b), flora, 0.7), 1.25) : rgb(b), bark: rgb('#5f4a37'),
    stone: land ? blend(land.rock, rgb('#8d877c'), 0.25) : rgb('#837d76'), flesh: rgb('#a9566c'), light: rgb(era ? '#ffb469' : light[s.style]), wear: s.wear,
    slab: s.land?.base ? localOf(s)?.[1] : undefined,
    swap: home || era ? { ...swapsOf(home ?? 'open', era), ...(s.land?.airless ? { fire: 'steam' } : {}) } : { bench: 'metalbench', woodcrate: 'crate', woodpile: 'pipes', haystack: 'barrels', log: 'metalbench' }, old: !!era, dim: era === 'stone' || era === 'early',
    // Aboard, behind pressure doors, and in cities that cover their world, nobody has wood to spare; some peoples never used any
    within: era ? undefined : s.style === 'grown' ? GROWN : !s.land || composite || urban(s) ? FITTED : undefined,
  };
}

/** Light of the open sky by the hour, or of a ship under way. */
export function airOf(s: Setting, where: 'open' | 'space' | 'under' = s.land ? 'open' : 'space'): Air {
  const m = s.mood;
  if (!m || where !== 'open' || s.land!.deep) return airBy(s, where);
  // Where the sun hangs still over the horizon it is evening at every hour but night
  const a = airBy(m.dusk && s.time === 'day' ? { ...s, time: 'dusk' } : s, where), night = s.time === 'night', out: Air = { ...a };
  if (m.haze) { const k = Math.min(0.34, m.haze.a), c = m.haze.color, dim = night ? 0.22 : 0.62; out.haze = { color: [c[0] ** 2 * dim, c[1] ** 2 * dim, c[2] ** 2 * dim], a: k }; out.sun = { ...a.sun, power: a.sun.power * (1 - k * 0.7), color: blend(a.sun.color, c, k * 0.8) }; out.sky = blend(a.sky, scale(c, night ? 0.12 : 0.42), k * 0.8); }
  if (m.aurora) out.sky = blend(out.sky, scale(m.aurora, night ? 0.24 : 0.5), night ? 0.55 : 0.14);
  return out;
}
function airBy(s: Setting, where: 'open' | 'space' | 'under'): Air {
  const star = blend(rgb(s.sun ?? '#fff3dc'), [1, 0.97, 0.9], 0.55), sun = { x: -0.707, y: -0.707 };
  if (where === 'under') return { sun: { ...sun, slope: 1.6, color: [0.8, 0.86, 1], power: 0.1 }, sky: [0.115, 0.12, 0.14], exposure: 1.35, dark: 0.9 };
  if (where === 'space') return { sun: { ...sun, slope: 1.9, color: [0.86, 0.92, 1], power: 0.3 }, sky: [0.2, 0.225, 0.275], exposure: 1.25, dark: 0.6 };
  if (s.land!.deep) return { sun: { ...sun, slope: 1.4, color: [0.62, 0.72, 1], power: 0.16 }, sky: [0.105, 0.115, 0.165], exposure: 1.4, haze: { color: [0.1, 0.12, 0.2], a: 0.05 }, dark: 0.7 };
  const biome = s.land!.biome, haze: Air['haze'] = biome === 'Toxic' ? { color: [0.32, 0.33, 0.1], a: 0.13 } : biome === 'Molten' ? { color: [0.3, 0.1, 0.03], a: 0.08 } : biome === 'Tomb' ? { color: [0.3, 0.28, 0.24], a: 0.1 } : biome === 'Arctic' || biome === 'Frozen' ? { color: [0.6, 0.72, 0.85], a: 0.06 } : undefined;
  // Between towers daylight comes from straight above, and there is less of it
  if (urban(s) && s.time === 'day') return { sun: { ...sun, slope: 1, color: star, power: 0.86 }, sky: [0.25, 0.285, 0.365], exposure: 1.2, haze: { color: [0.34, 0.42, 0.56], a: 0.05 }, dark: 0, open: true };
  const bright = biome === 'Arctic' || biome === 'Frozen' ? 0.8 : biome === 'Molten' || biome === 'Toxic' ? 0.85 : 1;
  if (s.time === 'night') return { sun: { x: 0.6, y: -0.8, slope: 1.1, color: [0.55, 0.68, 1], power: 0.17 }, sky: s.land!.airless ? [0.05, 0.055, 0.08] : [0.075, 0.09, 0.15], exposure: 1.3, haze, dark: 0.8, open: true };
  if (s.time === 'dusk') return { sun: { x: -0.95, y: -0.31, slope: 0.62, color: [star[0], star[1] * 0.72, star[2] * 0.5], power: 0.8 * bright }, sky: [0.26, 0.24, 0.34], exposure: 1.15, haze, dark: 0.35, open: true };
  return { sun: { ...sun, slope: 1.02, color: star, power: 0.98 * bright }, sky: s.land!.airless ? [0.16, 0.17, 0.2] : [0.33, 0.37, 0.44].map((v) => v * bright) as unknown as RGB, exposure: 1.13, haze, dark: 0, open: true };
}

export const gleamOf = (s: Setting) => (s.time === 'night' ? 1 : s.time === 'dusk' || s.mood?.dusk ? 0.45 : 0.16);
export const terrainOf = (s: Setting, seed: number): Terrain => ({ biome: s.land!.biome, seed: seed % 9973, wet: s.land!.wet ?? 1, hills: 1, tracks: [], flats: [], craters: [], scorch: [], flora: s.land!.flora, sea: s.mood?.sea, glow: s.mood?.seaGlow, gleam: gleamOf(s), covers: s.mood?.covers ? [...s.mood.covers] : undefined, scatter: s.mood?.scatter, wisps: s.mood?.floraGlow, veins: s.mood?.cracks && cracked(s.mood.cracks, seed) });
/** A few cracks, wherever the map happens to lie among them. */
function cracked({ color, glow }: { color: RGB; glow: number }, seed: number): Terrain['veins'] {
  const rng = new PRNG(seed);
  return Array.from({ length: 3 }, (_, i) => { let [x, y] = [rng.range(-6, 30) + i * 14, -4], a = Math.PI / 2 + rng.range(-0.5, 0.5); const points: [number, number][] = []; while (y < 64 && points.length < 24) { points.push([x, y]); a = Math.PI / 2 + (a - Math.PI / 2) * 0.6 + rng.range(-0.7, 0.7); x += Math.cos(a) * 4; y += Math.sin(a) * 4; } return { points, width: rng.range(0.25, 0.5), color, glow }; });
}

export const spaceOf = (s: Setting, seed: number, w: number, h: number): NonNullable<Scene['space']> => {
  const hues = ['#3b5bd0', '#7a3fc0', '#c04f7a', '#2f9a9a', '#b8763a'], a = seed % hues.length;
  return { seed: seed % 9973, a: rgb(hues[a]), b: rgb(hues[(a + 1 + (seed % 3)) % hues.length]), planet: s.planet ? { x: seed % 2 ? w * 0.96 : w * 0.05, y: seed % 3 ? h * 1.02 : h * 0.02, r: h * 0.5, color: rgb(s.planet) } : undefined };
};

const WALLS: Record<BuildStyle, Scene['walls']> = {
  built: { color: rgb('#59626d'), cap: rgb('#a3adb8'), kind: 'metal', thick: 0.26, tall: 1.5 },
  machined: { color: rgb('#474e58'), cap: rgb('#8b96a3'), kind: 'metal', thick: 0.26, tall: 1.5 },
  winged: { color: rgb('#7b8696'), cap: rgb('#cdd7e2'), kind: 'metal', thick: 0.22, tall: 1.5 },
  plated: { color: rgb('#4a5346'), cap: rgb('#8a967f'), kind: 'metal', thick: 0.32, tall: 1.5 },
  carved: { color: rgb('#5f5a54'), cap: rgb('#a59d92'), kind: 'stone', thick: 0.36, tall: 1.5 },
  grown: { color: rgb('#6b4b58'), cap: rgb('#a8808c'), kind: 'flesh', thick: 0.36, tall: 1.5 },
};
/** Walls aboard, and walls on the ground, where cheaper things are at hand. */
export function wallsOf(s: Setting, ground: 'aboard' | 'rich' | 'plain' | 'poor' | 'ancient' = 'aboard'): Scene['walls'] {
  if (ground === 'ancient') return { color: rgb('#46534f'), cap: rgb('#7f908b'), kind: 'ancient', thick: 0.42, tall: 1.7 };
  const home = homeHere(s), w = groundWalls(s, ground);
  // Snow lies on top of whatever stands long enough in the cold
  if (home === 'cold' && ground !== 'aboard' && (s.land!.snow || s.land!.biome === 'Arctic' || s.land!.biome === 'Frozen')) return { ...w, cap: blend(w.cap, rgb('#eef4f8'), 0.85), thick: w.thick + 0.04 };
  return w;
}
function groundWalls(s: Setting, ground: 'aboard' | 'rich' | 'plain' | 'poor'): Scene['walls'] {
  if (ground === 'aboard' || s.style === 'grown' || s.style === 'carved') return WALLS[s.style];
  const home = homeHere(s), brick = s.land?.era === 'steam', of = (color: string, cap: string, kind: Scene['walls']['kind'], thick = 0.3): Scene['walls'] => ({ color: rgb(color), cap: rgb(cap), kind, thick, tall: 1.5 });
  if (home === 'sealed' || home === 'sky') return WALLS[s.style];
  if (brick) return ground === 'poor' ? of('#5e3a2e', '#8a5f4d', 'stone', 0.34) : of('#7a4a38', '#a5745c', 'stone', 0.36);
  if (home === 'dry') return ground === 'poor' ? of('#8a6243', '#b98f62', 'stone', 0.38) : ground === 'plain' ? of('#a27a50', '#d3b081', 'stone', 0.4) : of('#b59a74', '#ecdcbc', 'stone', 0.4);
  if (home === 'cold' && ground === 'plain') return of('#5f6f7c', '#a5b4bf', 'metal', 0.34);
  if (home === 'jungle' && ground !== 'rich') return of('#6a4f2e', ground === 'poor' ? '#94743f' : '#bb9a5c', 'wood', 0.24);
  if (home === 'sea' && ground !== 'rich') return ground === 'poor' ? of('#6d6a62', '#a39c8c', 'wood', 0.24) : of('#8f9ba0', '#dde4e6', 'wood', 0.26);
  if (s.land?.era && home === 'open') return of('#6f5236', '#a08058', 'wood', 0.28);
  if (home === 'ruins') return of('#69645a', ground === 'poor' ? '#8f8979' : '#b3aa96', 'stone', 0.4);
  if (ground === 'poor' && urban(s)) return { color: rgb('#45474d'), cap: rgb('#8b8078'), kind: 'metal', thick: 0.28, tall: 1.5 };
  if (ground === 'poor') return { color: rgb('#6b4c33'), cap: rgb('#9a7350'), kind: 'wood', thick: 0.24, tall: 1.4 };
  if (ground === 'rich') return { color: rgb('#8b857a'), cap: rgb('#cfc8b8'), kind: 'stone', thick: 0.34, tall: 1.6 };
  return s.style === 'built' ? { color: rgb('#77756f'), cap: rgb('#b7b4aa'), kind: 'concrete', thick: 0.3, tall: 1.5 } : WALLS[s.style];
}
