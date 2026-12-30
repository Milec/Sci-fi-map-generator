import type { PlanetBiome } from '../types/galaxy';
import { cells, clamp, fbm, hash, lerp, noise, remembered, ridge, span, step } from './noise';
import type { Dab } from './floors';
import { blend, rgb, scale, type RGB } from './tile';

/** The lie of the land: worked out the same way for whoever paints it and whoever builds on it. */

export type Liquid = 'water' | 'lava' | 'acid' | 'ice' | 'void' | 'cloud';
export type Lay = 'grass' | 'sand' | 'snow' | 'rock' | 'ash' | 'mud' | 'dust' | 'moss' | 'cracked' | 'paved' | 'glass' | 'mirror' | 'hex' | 'dunes' | 'plating' | 'flesh';

export interface Land { base: Lay; second: Lay; low: RGB; mid: RGB; high: RGB; rock: RGB; liquid: Liquid; /** Share of the map that liquid tends to cover */ wet: number; rough: number; snow?: number }

const land = (base: Lay, second: Lay, colors: string, liquid: Liquid, wet: number, rough: number, snow = 0): Land => {
  const [low, mid, high, rock] = colors.split(' ').map(rgb);
  return { base, second, low, mid, high, rock, liquid, wet, rough, snow };
};

export const LANDS: Record<PlanetBiome, Land> = {
  Desert: land('sand', 'rock', '#a8794a #c99a5f #e0bb80 #93674a', 'water', 0.02, 0.5),
  Arid: land('cracked', 'sand', '#8f5f3e #b07a4e #c79a68 #7c4a35', 'water', 0.03, 0.8),
  Savanna: land('grass', 'cracked', '#8a7740 #a89150 #bfab68 #86694d', 'water', 0.07, 0.4),
  Ocean: land('sand', 'grass', '#b59b6c #d3bf90 #7d9a55 #75736a', 'water', 0.42, 0.3),
  Continental: land('grass', 'mud', '#46592f #5b7340 #7a8a50 #7b776c', 'water', 0.14, 0.4),
  Tropical: land('moss', 'mud', '#2f5230 #3f6e36 #5d8a3d #5f6253', 'water', 0.2, 0.4),
  Arctic: land('snow', 'rock', '#b9cedb #dde9ef #f4f8fa #6d7b87', 'ice', 0.2, 0.4, 0.8),
  Alpine: land('rock', 'grass', '#5b6b45 #7d8078 #a2a49c #74766f', 'water', 0.06, 1.1, 0.35),
  Tundra: land('moss', 'snow', '#5d6147 #7a7a56 #98936c #6d6a62', 'ice', 0.12, 0.5, 0.35),
  Gaia: land('grass', 'moss', '#42703f #588c4a #83ab58 #8b8f88', 'water', 0.16, 0.3),
  Tomb: land('ash', 'cracked', '#54514a #6f6a60 #8a8478 #57524b', 'acid', 0.05, 0.6),
  Relic: land('dust', 'paved', '#6b655a #857d6e #a0977f #6a675f', 'water', 0.05, 0.4),
  Ecumenopolis: land('paved', 'dust', '#666d78 #747c88 #868e9a #565a62', 'void', 0, 0.1),
  Molten: land('ash', 'cracked', '#2b2422 #3f3431 #5a4a44 #372d2b', 'lava', 0.2, 0.9),
  Toxic: land('mud', 'moss', '#4e4a25 #6e6a30 #8d8a3f #565238', 'acid', 0.18, 0.6),
  Barren: land('dust', 'rock', '#6e6660 #8b8179 #a59a90 #6c645f', 'void', 0, 0.9),
  BarrenCold: land('dust', 'rock', '#5f666f #7b848e #98a2ac #5e666f', 'ice', 0.05, 0.9),
  Frozen: land('snow', 'cracked', '#9fb9cc #c8dbe6 #e9f3f8 #65788a', 'ice', 0.28, 0.8, 0.5),
  GasGiant: land('paved', 'dust', '#6b6f78 #7d828c #9095a0 #666a73', 'cloud', 0, 0.1),
  IceGiant: land('paved', 'dust', '#647482 #778897 #8b9dab #5f6e7b', 'cloud', 0, 0.1),
  Shattered: land('dust', 'rock', '#5e5450 #7a6d67 #978a82 #5b514e', 'void', 0.3, 1.2),
};

/** The same world a few fathoms down. */
const below = new Map<PlanetBiome, Land>();
const landOf = (t: { biome: PlanetBiome; under?: boolean }): Land => {
  const l = LANDS[t.biome];
  if (!t.under) return l;
  if (!below.has(t.biome)) { const c = (m: number): RGB => [l.rock[0] * m, l.rock[1] * m, l.rock[2] * m]; below.set(t.biome, { ...l, base: l.wet > 0.05 && l.liquid !== 'ice' ? 'mud' : 'dust', second: 'cracked', low: c(0.72), mid: c(0.95), high: c(1.15), snow: 0 }); }
  return below.get(t.biome)!;
};

export interface Track { points: [number, number][]; width: number; kind: 'river' | 'path' | 'road' | 'trench' }
export interface Terrain {
  biome: PlanetBiome;
  seed: number;
  /** How much of the usual water there is, and how hilly it is */
  wet: number;
  hills: number;
  tracks: Track[];
  /** Level places kept free for building, as [x, y, half width, half height] */
  flats: [number, number, number, number][];
  craters: { x: number; y: number; r: number; burnt?: boolean }[];
  scorch: { x: number; y: number; r: number }[];
  /** Below the surface, where nothing grows and no snow falls */
  under?: boolean;
  /** Colors drawn from the world's own plants */
  flora?: RGB;
  /** Color of the water, and of the light in it */
  sea?: RGB;
  glow?: RGB;
  /** How far things that shine stand out, by the hour */
  gleam?: number;
  /** Something else lying over the ground: in patches, everywhere, or to one side of a line */
  covers?: { lay: Lay; color: RGB; share: number; side?: [x: number, y: number, nx: number, ny: number] }[];
  /** Places where the ground falls away out of sight, with whatever shines at the bottom */
  drops?: { points: [number, number][]; width: number; glow?: RGB }[];
  /** Cracks in the ground, lit from below or not */
  veins?: { points: [number, number][]; width: number; color: RGB; glow: number }[];
  /** Walls and heaps of rock where the land would not have any */
  heights?: { points: [number, number][]; width: number; color?: RGB }[];
  /** Small round waters behind rims of whatever they leave behind */
  pools?: { x: number; y: number; r: number; color: RGB; rim: RGB; glow?: number }[];
  /** What lies about everywhere on this world, how many to a hundred squares, and what drifts in its air */
  scatter?: [kind: string, many: number, tint?: RGB, size?: number][];
  wisps?: RGB;
  /** Where a point of the map lies in the land as it was laid out, once the map has been turned: x = a x + b y + c, and y = d x + e y + f */
  from?: [number, number, number, number, number, number];
  /** Where a river can be waded */
  fords?: { x: number; y: number; r: number }[];
  /** Pieces of land with nothing around them */
  isles?: { x: number; y: number; w: number; h: number }[];
}

/** The slow swells of a map's noise, which would otherwise be worked out anew for every point painted. */
const swell = (s: number) => ({
  rise: remembered((x, y) => fbm(x * 0.085 + 3, y * 0.085 + 7, s, 4)),
  crest: remembered((x, y) => fbm(x * 0.095 + 9, y * 0.095, s + 80, 4)),
  patch: remembered((x, y) => fbm(x * 0.21 + 40, y * 0.21, s + 11, 4)),
  tone: remembered((x, y) => fbm(x * 0.16, y * 0.16 + 20, s + 23, 4)),
  bendX: remembered((x, y) => noise(x * 0.35, y * 0.35, s + 61)),
  bendY: remembered((x, y) => noise(x * 0.35, y * 0.35, s + 62)),
});
// Only the last few maps are worth remembering
const swells = new Map<number, ReturnType<typeof swell>>();
let swellSeed = NaN, swellNow: ReturnType<typeof swell>;
const swellOf = (s: number) => {
  if (s === swellSeed) return swellNow;
  let f = swells.get(s);
  if (!f) { if (swells.size >= 4) swells.delete(swells.keys().next().value!); swells.set(s, (f = swell(s))); }
  swellSeed = s;
  return (swellNow = f);
};

/** Whether a line is certainly further away than this, bends and all. Most lines are, from most places. */
const boxes = new WeakMap<[number, number][], number[]>();
function beyondLine(points: [number, number][], r: number, x: number, y: number): boolean {
  let b = boxes.get(points);
  if (!b || b[4] !== points.length) {
    b = [1e9, 1e9, -1e9, -1e9, points.length];
    for (const [u, v] of points) { b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v); }
    boxes.set(points, b);
  }
  return x < b[0] - r - 1.2 || y < b[1] - r - 1.2 || x > b[2] + r + 1.2 || y > b[3] + r + 1.2;
}

/** Distance to a track's middle line, its own bends included. */
export function along(t: Track, x: number, y: number, s: number): number {
  let d = 1e18;
  const wob = t.kind === 'road' ? 0 : t.kind === 'trench' ? 0.4 : 1.1, f = swellOf(s), wx = wob ? x + (f.bendX(x, y) - 0.5) * wob * 2 : x, wy = wob ? y + (f.bendY(x, y) - 0.5) * wob * 2 : y;
  for (let i = 1; i < t.points.length; i++) {
    const p = t.points[i - 1], q = t.points[i], ax = p[0], ay = p[1], dx = q[0] - ax, dy = q[1] - ay, k = clamp(((wx - ax) * dx + (wy - ay) * dy) / (dx * dx + dy * dy || 1));
    const u = wx - ax - dx * k, v = wy - ay - dy * k, dd = u * u + v * v;
    if (dd < d) d = dd;
  }
  return Math.sqrt(d);
}

/** Depth of liquid (negative on land), height of the ground, and how rocky it is there. */
export const lie = { deep: 0, h: 0, crag: 0, road: 0, path: 0, trench: 0, flat: 0, drop: 0, sink: 0, away: 0, heap: -1, ford: 0 };
/** Distance to a line that bends the way rivers do. */
const bent = (points: [number, number][], width: number, x: number, y: number, s: number) => along({ points, width, kind: 'river' }, x, y, s);
export function lieAt(t: Terrain, x: number, y: number): typeof lie {
  const f = t.from;
  return f ? lieIn(t, x * f[0] + y * f[1] + f[2], x * f[3] + y * f[4] + f[5]) : lieIn(t, x, y);
}
function lieIn(t: Terrain, x: number, y: number): typeof lie {
  const l = landOf(t), s = t.seed;
  let flat = 0;
  for (const [cx, cy, w, h] of t.flats) {
    // Rounded and a little uneven, so that a bank never runs dead straight
    const u = Math.max(0, Math.abs(x - cx) - w), v = Math.max(0, Math.abs(y - cy) - h);
    if (u < 4.2 && v < 4.2 && u * u + v * v < 17) flat = Math.max(flat, step(3.6, 0.2, span(u, v) + noise(x * 0.45, y * 0.45, s + 71) * 1.8 - 0.5));
  }
  let river = 0, road = 0, path = 0, trench = 0;
  for (const k of t.tracks) {
    const w = k.width / 2;
    if (beyondLine(k.points, w * 2 + 2.1, x, y)) continue;
    const d = along(k, x, y, s);
    if (k.kind === 'river') river = Math.max(river, step(w * 1.9, w * 0.55, d));
    else if (k.kind === 'road') { road = Math.max(road, step(w + 0.12, w - 0.02, d)); flat = Math.max(flat, step(w + 2, w, d)); }
    else if (k.kind === 'path') { path = Math.max(path, step(w * 1.3, w * 0.4, d + (noise(x * 2, y * 2, s + 5) - 0.5) * 0.7)); flat = Math.max(flat, step(w + 1.6, w, d)); }
    else trench = Math.max(trench, step(w, w * 0.25, d));
  }
  const f = swellOf(s), e = f.rise(x, y), detail = fbm(x * 0.5, y * 0.5, s + 40, 3) - 0.5;
  const level = 0.29 + l.wet * 0.42 * t.wet;
  const deep = l.wet * t.wet > 0 ? (level - e - detail * 0.05) * 7 : -1;
  lie.deep = Math.max(deep * (1 - flat) - flat * 0.5, river > 0.5 ? (river - 0.5) * 1.6 : -9, -2);
  lie.ford = 0;
  if (t.fords && lie.deep > 0) for (const k of t.fords) { const k2 = step(k.r, k.r * 0.5, span(x - k.x, y - k.y)); if (k2 > 0) { lie.ford = Math.max(lie.ford, k2); lie.deep = lerp(lie.deep, Math.min(lie.deep, 0.07), k2); } }
  if (road > 0.3) lie.deep = Math.min(lie.deep, -0.3);
  if (trench > 0) lie.deep = lerp(lie.deep, -0.6, step(0, 0.35, trench));
  // Outcrops stand where the ridges meet, away from water and anything built
  const crag = step(0.8, 0.93, 1 - Math.abs(f.crest(x, y) * 2 - 1) + (l.rough * t.hills - 0.95) * 0.13) * (1 - flat) * (1 - path) * step(-0.05, -0.5, lie.deep) * (1 - trench);
  lie.crag = l.rough * t.hills > 0.25 ? crag : 0;
  lie.heap = -1; lie.drop = 0; lie.sink = 0; lie.away = -9;
  if (t.heights) for (let i = 0; i < t.heights.length; i++) {
    const k = t.heights[i];
    if (beyondLine(k.points, k.width * 0.62 + 0.5, x, y)) continue;
    const up = step(k.width * 0.62, k.width * 0.34, bent(k.points, k.width, x, y, s) + (noise(x * 0.9, y * 0.9, s + 41) - 0.5) * 0.9) * (1 - Math.max(path, road)) * (1 - flat * 0.999);
    if (up > lie.crag) { lie.crag = up; lie.heap = i; if (up > 0.2) lie.deep = Math.min(lie.deep, -0.3); }
  }
  if (t.pools) for (const k of t.pools) { const far = span(x - k.x, y - k.y) / k.r; if (far > 1.8) continue; const d = far + (noise(x * 1.3, y * 1.3, s + 43) - 0.5) * 0.35; if (d < 1) lie.deep = Math.max(lie.deep, (1 - d) * 1.2 + 0.05); if (d < 1.6) lie.crag = 0; }
  // Nobody wades through a river of fire
  if (t.veins) for (const k of t.veins) if (k.width > 1.6 && path < 0.4 && !beyondLine(k.points, k.width, x, y) && bent(k.points, k.width, x, y, s) < k.width * 0.36) { lie.deep = Math.max(lie.deep, 0.02); lie.crag = 0; }
  if (t.drops) {
    let into = -9;
    for (const k of t.drops) if (!beyondLine(k.points, k.width * 0.5 + 1.7, x, y)) into = Math.max(into, k.width * 0.5 - bent(k.points, k.width, x, y, s) - (noise(x * 0.7, y * 0.7, s + 44) - 0.5) * 1.4);
    lie.drop = step(-0.9, 0.9, into); lie.sink = Math.max(0, into);
    if (lie.drop > 0.02) { lie.crag *= 1 - step(0.02, 0.4, lie.drop); if (lie.drop > 0.42) lie.deep = Math.max(lie.deep, lie.drop); }
  }
  if (t.isles) {
    let d = 1e9;
    for (const k of t.isles) { const u = Math.abs(x - k.x) - k.w + 1.6, v = Math.abs(y - k.y) - k.h + 1.6; d = Math.min(d, (u > 0 && v > 0 ? Math.sqrt(u * u + v * v) : Math.max(u, v)) - 1.6); }
    lie.away = d + (noise(x * 0.8, y * 0.8, s + 45) - 0.5) * 1.1;
    if (lie.away > -0.1) { lie.deep = Math.max(0.05, lie.away); lie.crag = 0; } else if (lie.away > -1.2) lie.crag *= step(-0.4, -1.2, lie.away);
  }
  lie.h = (e - 0.5) * 0.5 * (1 - flat * 0.8) + detail * 0.12 * (1 - road) - trench * 0.8 + (trench > 0 && trench < 0.45 ? Math.sin((trench / 0.45) * Math.PI) * 0.3 : 0);
  lie.road = road; lie.path = path; lie.trench = trench; lie.flat = flat;
  return lie;
}

const put = (o: Dab, c: RGB, m: number) => { o.r = c[0] * m; o.g = c[1] * m; o.b = c[2] * m; };
const mixIn = (o: Dab, c: RGB, m: number, t: number) => { o.r += (c[0] * m - o.r) * t; o.g += (c[1] * m - o.g) * t; o.b += (c[2] * m - o.b) * t; };
const layBump = { m: 1, z: 0 };
/** How one kind of ground looks close up. */
function lay(k: Lay, x: number, y: number, s: number) {
  const o = layBump;
  switch (k) {
    case 'grass': {
      // Blades, in tufts that lean together
      const tuft = cells(x * 2.3 + noise(x * 5, y * 5, s) * 0.4, y * 2.3 + noise(x * 5, y * 5, s + 1) * 0.4, s + 9, 1);
      const lean = tuft.id * 2.2 - 1.1, c = Math.cos(lean), q = Math.sin(lean), a = tuft.x * c + tuft.y * q + tuft.id * 90, b = -tuft.x * q + tuft.y * c + tuft.id * 40;
      const n = noise(a * 9, b * 2.4, s) * 0.55 + noise(a * 17, b * 4, s + 2) * 0.45, t = clamp(0.7 - tuft.f1) * 1.3;
      o.m = 0.64 + n * 0.42 + t * 0.24; o.z = n * 0.05 + t * 0.07;
      break;
    }
    case 'moss': {
      const c = cells(x * 3.4, y * 3.4, s, 1), n = fbm(x * 6, y * 6, s, 3);
      o.m = 0.6 + n * 0.45 + clamp(0.6 - c.f1) * 0.35; o.z = clamp(0.6 - c.f1) * 0.12 + n * 0.04;
      break;
    }
    case 'sand': {
      const w = x * 0.8 + y * 2.6 + fbm(x * 0.4, y * 0.4, s, 3) * 7, r = Math.sin(w * 3.2) * 0.5 + 0.5, on = step(0.35, 0.65, noise(x * 0.16, y * 0.16, s + 4));
      o.m = 0.88 + noise(x * 38, y * 38, s) * 0.12 + r * 0.05 * on; o.z = r * r * 0.05 * on;
      break;
    }
    case 'snow': {
      const n = fbm(x * 0.9, y * 0.9, s, 4);
      o.m = 0.9 + n * 0.12 + noise(x * 40, y * 40, s) * 0.03; o.z = n * 0.24;
      break;
    }
    case 'rock': {
      const c = cells(x * 0.9 + fbm(x, y, s, 2), y * 0.9 + fbm(x, y, s + 5, 2), s), n = fbm(x * 4, y * 4, s, 4), k2 = step(0.05, 0, c.f2 - c.f1);
      o.m = (0.7 + n * 0.45 + c.id * 0.12) * (1 - k2 * 0.35); o.z = (c.x * (c.id - 0.5) + c.y * (((c.id * 9) % 1) - 0.5)) * 0.3 + n * 0.1 - k2 * 0.05;
      break;
    }
    case 'cracked': {
      const c = cells(x * 1.5 + noise(x * 3, y * 3, s) * 0.25, y * 1.5 + noise(x * 3, y * 3, s + 3) * 0.25, s), n = fbm(x * 4, y * 4, s, 3), k2 = step(0.085, 0.01, c.f2 - c.f1);
      o.m = (0.78 + n * 0.28 + c.id * 0.13) * (1 - k2 * 0.42); o.z = -k2 * 0.07 + clamp(c.f1) * 0.04;
      break;
    }
    case 'mud': {
      const n = fbm(x * 1.6, y * 1.6, s, 4);
      o.m = 0.62 + n * 0.55 + noise(x * 22, y * 22, s) * 0.08; o.z = n * 0.14;
      break;
    }
    case 'ash': {
      const n = fbm(x * 2, y * 2, s, 4), p = step(0.74, 0.86, noise(x * 9, y * 9, s + 2));
      o.m = 0.66 + n * 0.55 + p * 0.22; o.z = n * 0.12 + p * 0.03;
      break;
    }
    case 'dust': {
      const n = fbm(x * 1.4, y * 1.4, s, 4), p = cells(x * 4, y * 4, s, 1), g = p.id > 0.82 ? step(0.3, 0.1, p.f1) : 0;
      o.m = 0.76 + n * 0.36 + g * 0.18 + noise(x * 32, y * 32, s) * 0.06; o.z = n * 0.12 + g * 0.06;
      break;
    }
    case 'paved': {
      const j = Math.max(edge(x / 2, 0.012), edge(y / 2, 0.012));
      o.m = (0.78 + hash(Math.floor(x / 2), Math.floor(y / 2), s) * 0.12 + fbm(x * 3, y * 3, s, 3) * 0.2) * (1 - j * 0.5); o.z = -j * 0.02;
      break;
    }
    case 'glass': {
      // Fused sheets, cracked across, with bubbles caught in them
      const c = cells(x * 0.55 + noise(x, y, s) * 0.3, y * 0.55 + noise(x, y, s + 3) * 0.3, s), k2 = step(0.03, 0.004, c.f2 - c.f1), n = fbm(x * 0.8, y * 0.8, s + 4, 4), fine = step(0.02, 0.005, Math.abs(noise(x * 2.4, y * 2.4, s + 9) - 0.5));
      o.m = 0.62 + n * 0.62 + c.id * 0.16 + k2 * 0.5 + fine * 0.18; o.z = (c.x * (c.id - 0.5) + c.y * (((c.id * 9) % 1) - 0.5)) * 0.1 + n * 0.12 - k2 * 0.04;
      break;
    }
    case 'mirror': {
      // The sky, upside down, between low ridges of salt
      const c = cells(x * 0.62, y * 0.62, s), ridge2 = step(0.07, 0.015, c.f2 - c.f1), n = fbm(x * 0.11 + 5, y * 0.2, s + 4, 5), m = fbm(x * 0.4, y * 0.4, s + 6, 3);
      o.m = lerp(0.62 + step(0.42, 0.72, n) * 0.5, 1.12, ridge2) + (m - 0.5) * 0.08; o.z = ridge2 * 0.03;
      break;
    }
    case 'hex': {
      // Columns of stone, each broken off at a height of its own
      const u = x * 1.3, v = y * 1.126, row = Math.floor(v), pick = (r: number) => { const o = (r & 1) * 0.5, i = Math.round(u - o); return [i, r, Math.hypot(u - o - i, (v - r) * 1.155)] as const; };
      const [p, q] = [pick(row), pick(row + 1)], [a, b2] = p[2] < q[2] ? [p, q] : [q, p], side = u - (a[1] & 1) * 0.5 > a[0] ? 1 : -1, gap = Math.min(b2[2] - a[2], Math.hypot(u - (a[1] & 1) * 0.5 - a[0] - side, (v - a[1]) * 1.155) - a[2]);
      const id = hash(a[0], a[1], s), n = fbm(a[0] * 0.27, a[1] * 0.3, s + 2, 3), e = step(0.13, 0.03, gap), c = { id }, up = Math.floor((n * 0.9 + id * 0.5) * 5) / 5;
      o.m = (0.66 + up * 0.4 + c.id * 0.12 + noise(x * 9, y * 9, s) * 0.14) * (1 - e * 0.5); o.z = up * 0.42 - e * 0.06;
      break;
    }
    case 'dunes': {
      const w = x * 0.34 + y * 0.12 + fbm(x * 0.07, y * 0.07, s, 3) * 5.5, f = w - Math.floor(w), up = f < 0.72 ? step(0, 0.72, f) : 1 - step(0.72, 1, f), fine = Math.sin((x * 1.1 + y * 2.7 + fbm(x * 0.5, y * 0.5, s + 3, 2) * 6) * 3) * 0.5 + 0.5;
      o.m = 0.8 + up * 0.2 + noise(x * 36, y * 36, s) * 0.09 + fine * 0.04; o.z = up * 0.62 + fine * fine * 0.035;
      break;
    }
    case 'plating': {
      const big = 1.6, i = Math.floor(x / big), j = Math.floor(y / big), id = hash(i, j, s), cut = id > 0.55 ? 2 : 1, u = (x / big - i) * cut, v = (y / big - j) * cut, e = Math.min(u - Math.floor(u), Math.ceil(u) - u, v - Math.floor(v), Math.ceil(v) - v), k2 = step(0.05, 0.015, e / cut), id2 = hash(i * 3 + Math.floor(u), j * 3 + Math.floor(v), s + 1);
      o.m = (0.7 + id2 * 0.34 + fbm(x * 3, y * 3, s, 3) * 0.2) * (1 - k2 * 0.55); o.z = id2 * 0.14 - k2 * 0.05;
      break;
    }
    case 'flesh': {
      const c = cells(x * 1.7, y * 1.7, s, 1), n = fbm(x * 1.1, y * 1.1, s, 4), vein = step(0.9, 1, ridge(x * 0.6, y * 0.6, s + 11));
      o.m = 0.62 + n * 0.5 + clamp(0.6 - c.f1) * 0.3 + vein * 0.2; o.z = clamp(0.6 - c.f1) * 0.16 + n * 0.12 + vein * 0.05;
      break;
    }
  }
  return o;
}
const edge = (v: number, w: number) => { const f = v - Math.floor(v), e = Math.min(f, 1 - f); return e < w ? 1 - e / w : 0; };

const SNOW = rgb('#eef4f8'), BURNT = rgb('#17120f'), ROAD = rgb('#55565a'), PAINT = rgb('#d8cfae'), FOAM = rgb('#e9f2f2');
const LIQUIDS: Record<Liquid, [RGB, RGB]> = {
  water: [rgb('#3f8f96'), rgb('#123f58')], lava: [rgb('#ff8a1f'), rgb('#ffdb6b')], acid: [rgb('#9fb52e'), rgb('#50680f')], ice: [rgb('#b5d9e8'), rgb('#5c93b5')],
  void: [rgb('#000000'), rgb('#000000')], cloud: [rgb('#000000'), rgb('#000000')],
};

/** How much of a covering lies at a place. */
function coverOf(t: Terrain, i: number, x: number, y: number): number {
  const c = t.covers![i], s = t.seed, n = fbm(x * 0.12 + i * 9, y * 0.12, s + 51 + i, 4) + (noise(x * 2.2, y * 2.2, s + 52) - 0.5) * 0.06;
  return c.side ? step(-2.6, 2.6, (x - c.side[0]) * c.side[2] + (y - c.side[1]) * c.side[3] + (n - 0.5) * 22) : c.share >= 1 ? 1 : step(0.78 - c.share * 0.62, 0.84 - c.share * 0.62, n);
}

/** Height of the ground without its finer grain, for places that are only there to cast shadows. */
export function heightAt(t: Terrain, x: number, y: number): number {
  const u = t.from;
  if (u) [x, y] = [x * u[0] + y * u[1] + u[2], x * u[3] + y * u[4] + u[5]];
  const at = lieIn(t, x, y);
  let height = at.drop > 0.12 ? -at.drop * 1.6 : at.away > -0.1 ? -0.4 : at.deep > 0 ? -0.15 : at.h;
  // Rock is as tall here as where it is painted, or the low sun would show the difference
  if (at.crag > 0 && height > -0.15) height += at.crag * ((0.75 + fbm(x * 0.8, y * 0.8, t.seed + 14, 3) * 0.7) * 1.25 + lay('rock', x, y, t.seed + 13).z * 1.4);
  // Dunes are high enough to throw shadows of their own
  if (t.covers && at.deep <= 0) for (let i = 0; i < t.covers.length; i++) if (t.covers[i].lay === 'dunes') { const k = coverOf(t, i, x, y); if (k > 0) height += lay('dunes', x, y, t.seed + 53 + i).z * k * (1 - at.path) * (1 - at.road); }
  for (const c of t.craters) { const d = span(x - c.x, y - c.y) / c.r; if (d < 1.7) height += d < 1 ? (d * d - 1) * 0.27 * Math.min(1.3, c.r) + step(0.75, 1, d) * 0.22 : step(1.7, 1, d) * 0.22; }
  return height;
}

/** Paints one point of open ground. Returns false where there is nothing but space. */
export function groundAt(t: Terrain, x: number, y: number, o: Dab): boolean {
  const u = t.from;
  if (u) [x, y] = [x * u[0] + y * u[1] + u[2], x * u[3] + y * u[4] + u[5]];
  const l = landOf(t), s = t.seed, at = lieIn(t, x, y), { deep, crag, road, path, trench } = at, h = at.h;
  o.er = o.eg = o.eb = 0; o.shine = 0.04;
  if (l.liquid === 'void' && deep > 0.12 && at.drop < 0.42 && at.away < -0.1 && !t.pools) return false;
  const { drop, away, heap } = at;
  if (away > 0.75) return false;
  // The first kind of ground gives way to the second in patches
  const f = swellOf(s), patch = step(0.46, 0.62, f.patch(x, y) + (noise(x * 3, y * 3, s) - 0.5) * 0.12), tone = f.tone(x, y);
  const main = t.flora && (l.base === 'grass' || l.base === 'moss') ? t.flora : null;
  const mid = main ? blend(l.mid, main, 0.62) : l.mid, low = main ? blend(l.low, main, 0.4) : l.low, high = main ? blend(l.high, main, 0.35) : l.high;
  const a = lay(l.base, x, y, s), color = tone < 0.5 ? blend(low, mid, step(0.25, 0.5, tone)) : blend(mid, high, step(0.5, 0.76, tone));
  put(o, color, a.m);
  let z = a.z;
  if (patch > 0) {
    const b = lay(l.second, x, y, s + 5), c = l.second === 'snow' ? SNOW : l.second === 'rock' ? l.rock : l.second === 'grass' || l.second === 'moss' ? (main ?? l.high) : blend(l.low, l.rock, 0.35);
    mixIn(o, c, b.m, patch * 0.88);
    z = lerp(z, b.z, patch);
  }
  if (l.snow) {
    const n = step(1 - l.snow * 0.75, 1.02 - l.snow * 0.6, fbm(x * 0.3, y * 0.3, s + 31, 4) + 0.25 + a.z * 0.4);
    if (n > 0) { const b = lay('snow', x, y, s + 6); mixIn(o, SNOW, b.m, n); z = lerp(z, b.z + 0.07, n); }
  }
  let gloss = 0;
  if (t.covers) for (let i = 0; i < t.covers.length; i++) {
    const c = t.covers[i], k = coverOf(t, i, x, y);
    if (k <= 0) continue;
    const b = lay(c.lay, x, y, s + 53 + i), wet = c.lay === 'glass' || c.lay === 'mirror';
    mixIn(o, tone < 0.5 ? blend(scale(c.color, 0.86), c.color, tone * 2) : blend(c.color, scale(c.color, 1.14), tone * 2 - 1), b.m, k * 0.96);
    z = lerp(z, b.z, k);
    if (wet) gloss = Math.max(gloss, k * (c.lay === 'mirror' ? 0.55 : 0.95));
    if (c.lay === 'plating' && b.z < 0.02 && k > 0.8) { const g = (t.gleam ?? 0.2) * 0.8 + 0.12; o.er += 0.25 * g; o.eg += 0.85 * g; o.eb += g; }
  }
  o.shine = Math.max(o.shine, gloss);
  if (path > 0) { const b = lay('mud', x, y, s + 7); mixIn(o, blend(l.low, l.rock, 0.5), b.m * 0.95, path * 0.8); z = lerp(z, b.z * 0.4 - 0.05, path); }
  if (road > 0) {
    const n = fbm(x * 3, y * 3, s + 8, 3), wear = step(0.6, 0.75, fbm(x * 0.7, y * 0.7, s + 9, 4));
    mixIn(o, ROAD, 0.72 + n * 0.32 + noise(x * 30, y * 30, s) * 0.08, road * (1 - wear * 0.35));
    z = lerp(z, 0.03, road);
    for (const k of t.tracks) if (k.kind === 'road') {
      const d = along(k, x, y, s), [p0, p1] = [k.points[0], k.points[k.points.length - 1]], flat = Math.abs(p1[0] - p0[0]) > Math.abs(p1[1] - p0[1]), run = (flat ? x : y) * 0.5 + 50, dash = run % 1 < 0.5 ? 1 : 0;
      // No lines across a junction
      if (t.tracks.some((o2) => o2 !== k && o2.kind === 'road' && along(o2, x, y, s) < o2.width / 2 + 0.1)) continue;
      const p = Math.max(k.width > 3 ? step(0.07, 0.045, d) * dash : 0, step(0.05, 0.03, Math.abs(d - k.width / 2 + 0.28)));
      if (p > 0) mixIn(o, PAINT, 0.9, p * (0.75 - wear * 0.6) * step(0.25, 0.5, noise(x * 9, y * 9, s)));
    }
  }
  if (trench > 0) { const n = fbm(x * 4, y * 4, s + 15, 4); mixIn(o, blend(l.low, BURNT, 0.45), 0.6 + n * 0.6, trench * 0.92); z += (n - 0.5) * 0.25 * trench; }
  let height = h + z * (1 - road * 0.7);
  if (crag > 0) {
    // Rock rises in broken steps
    const b = lay('rock', x, y, s + 13), n = fbm(x * 0.8, y * 0.8, s + 14, 3), up = crag * (0.75 + n * 0.7);
    mixIn(o, (heap >= 0 && t.heights![heap].color) || l.rock, b.m * (0.85 + crag * 0.3), step(0.05, 0.35, crag));
    height += up * 1.25 + b.z * crag * 1.4;
    if (l.snow) mixIn(o, SNOW, 0.95, step(0.55, 0.8, n) * crag * l.snow);
  }
  for (const c of t.craters) {
    const d = span(x - c.x, y - c.y) / c.r + (noise(x * 1.2, y * 1.2, s + 17) - 0.5) * 0.3;
    if (d > 1.9) continue;
    height += d < 1 ? (d * d - 1) * 0.45 * Math.min(1.3, c.r) * 0.6 + step(0.75, 1, d) * 0.22 : step(1.7, 1, d) * 0.22;
    if (c.burnt) mixIn(o, BURNT, 1, step(1.6, 0.4, d) * 0.85);
    else mixIn(o, blend(l.low, l.rock, 0.5), 0.8 + fbm(x * 4, y * 4, s, 3) * 0.4, step(1.3, 0.9, d) * 0.5);
  }
  for (const c of t.scorch) {
    const d = span(x - c.x, y - c.y), k = step(1.15, 0.2, d / c.r + (fbm(x * 1.3, y * 1.3, s + 19, 4) - 0.5) * 1.1);
    if (k > 0) mixIn(o, BURNT, 0.7 + noise(x * 20, y * 20, s) * 0.6, k * 0.82);
  }
  if (t.veins) for (const k of t.veins) {
    if (beyondLine(k.points, k.width * 1.2 + 0.8, x, y)) continue;
    const d = bent(k.points, k.width, x, y, s) + (noise(x * 2.6, y * 2.6, s + 55) - 0.5) * 0.4, w = k.width / 2;
    if (d > w * 2.4 + 0.5) continue;
    const inner = step(w, w * 0.35, d) * (k.width > 1.6 ? 1 - path * 0.92 : 1), hot = k.glow * (0.65 + noise(x * 1.4, y * 1.4, s + 56) * 0.7);
    mixIn(o, k.glow ? BURNT : k.color, k.glow ? 1.2 : 1, k.glow ? step(w * 2.4 + 0.5, w * 0.6, d) * 0.62 : inner * 0.85);
    height -= step(w * 1.5, w * 0.5, d) * 0.22;
    if (hot > 0) { o.er += k.color[0] ** 2 * inner * hot; o.eg += k.color[1] ** 2 * inner * hot; o.eb += k.color[2] ** 2 * inner * hot; }
  }
  if (t.pools) for (const k of t.pools) {
    const d = span(x - k.x, y - k.y) / k.r + (noise(x * 1.3, y * 1.3, s + 43) - 0.5) * 0.35;
    if (d > 1.75) continue;
    // Terraces, each a little lower than the last
    const f = (1.75 - d) * 5, stair = Math.floor(f) + step(0.7, 1, f - Math.floor(f));
    if (d >= 1) { mixIn(o, blend(k.rim, k.color, step(1.35, 1, d) * 0.4), 0.8 + noise(x * 7, y * 7, s) * 0.3, step(1.75, 1.45, d) * 0.9); height += stair * 0.035; o.shine = Math.max(o.shine, 0.35 * step(1.5, 1, d)); continue; }
    const wave = noise(x * 4, y * 4, s + 57);
    put(o, blend(k.rim, k.color, step(1, 0.6, d)), (0.72 + wave * 0.16) * (0.75 + d * 0.4)); o.shine = 0.85; o.z = -0.08 + wave * 0.02;
    if (k.glow) { const g = k.glow * (0.4 + step(1, 0.3, d) * 0.6); o.er = k.color[0] ** 2 * g; o.eg = k.color[1] ** 2 * g; o.eb = k.color[2] ** 2 * g; }
    return true;
  }
  if (away > -0.1) {
    // The torn edge of a piece of land, and then nothing
    const b = lay('rock', x, y, s + 58), k = step(-0.1, 0.75, away);
    put(o, blend(l.rock, BURNT, 0.25 + k * 0.45), b.m * (1 - k * 0.35)); o.z = height * (1 - k) - k * 0.75 + b.z * 0.6; o.er = o.eg = o.eb = 0; o.shine = 0.04;
    return true;
  }
  if (drop > 0.12) {
    // Ledges of rock going down into the dark
    const b = lay('rock', x, y, s + 59), f = at.sink * 1.15 + noise(x * 0.6, y * 0.6, s + 60) * 1.3, ledge = Math.floor(f) + step(0.62, 1, f - Math.floor(f)), k = step(0.12, 0.42, drop), light = Math.exp(-at.sink / 1.9), deepest = 1 - light, mist = step(2.4, 5.5, at.sink) * (0.3 + fbm(x * 0.16, y * 0.2, s + 63, 4) * 0.9);
    mixIn(o, blend(blend(l.rock, l.low, 0.2), [0.2, 0.27, 0.34], deepest * 0.55), b.m * (0.13 + light * 0.85) + mist * 0.13, k); height = lerp(height, -ledge * 0.4 + b.z * (0.25 + light * 0.4), k); o.shine = 0.03; o.er *= 1 - k; o.eg *= 1 - k; o.eb *= 1 - k;
    let glow: RGB | undefined;
    for (const c of t.drops!) if (c.glow) glow = c.glow;
    if (glow) { const g = deepest * (0.12 + fbm(x * 0.5, y * 0.5, s + 61, 3) * 0.5); o.er += glow[0] ** 2 * g; o.eg += glow[1] ** 2 * g; o.eb += glow[2] ** 2 * g; }
    if (drop > 0.42) { o.z = height; return true; }
  }
  if (deep > -0.35 && l.liquid !== 'void' && !(t.veins && deep === 0.02)) {
    const [shallow, dark] = t.sea && (l.liquid === 'water') ? [blend(t.sea, [0.8, 0.86, 0.84], 0.25), scale(t.sea, 0.62)] : LIQUIDS[l.liquid];
    if (deep <= 0) {
      // Wet or heated banks
      const k = step(-0.35, 0, deep);
      if (l.liquid === 'lava') { mixIn(o, BURNT, 1, k * 0.8); o.er = k * k * 0.3; o.eg = k * k * 0.05; } else { mixIn(o, blend(l.low, dark, 0.3), 0.8, k * 0.55); o.shine = k * 0.4; }
      height -= k * 0.14;
    } else {
      const n = fbm(x * 0.9 + fbm(x * 0.6, y * 0.6, s, 2) * 2, y * 0.9, s + 27, 4), k = clamp(deep * 0.9);
      if (l.liquid === 'lava') {
        const c = cells(x * 0.8 + n, y * 0.8 + n, s + 3), crust = step(0.1, 0.34, c.f2 - c.f1) * step(0.15, 0.5, deep + n * 0.3);
        put(o, BURNT, 1.2 + n);
        const hot = 1 - crust;
        o.er = hot * (0.75 + n * 0.5); o.eg = hot * (0.2 + n * 0.32 + hot * 0.1); o.eb = hot * 0.04;
        height = -0.16 + crust * 0.12; o.shine = 0.2;
      } else {
        const wave = noise(x * 5 + n * 5, y * 5 - n * 4, s + 2);
        const seen = Math.exp(-deep * 2.6), glint = ridge(x * 1.5 + n, y * 1.5, s + 6, 2);
        const [r, g, b] = [o.r, o.g, o.b], c = blend(shallow, dark, k);
        const m = 0.86 + n * 0.24 + wave * 0.05;
        o.r = lerp(c[0] * m, r * shallow[0] * 1.5, seen); o.g = lerp(c[1] * m, g * shallow[1] * 1.5, seen); o.b = lerp(c[2] * m, b * shallow[2] * 1.5, seen);
        if (l.liquid === 'ice') {
          const q = cells(x * 0.4 + n * 0.5, y * 0.4, s + 8), crack = step(0.02, 0.004, q.f2 - q.f1);
          mixIn(o, FOAM, 1, crack * 0.6 + step(0.55, 0.8, n) * 0.35);
          height = -0.05; o.shine = 0.75;
        } else {
          mixIn(o, FOAM, 1, step(0.16, 0.02, deep + (wave - 0.5) * 0.14) * 0.45 * (l.liquid === 'water' ? 1 : 0.35) + step(0.93, 1, glint) * 0.13);
          height = -0.15 + wave * 0.028 + glint * 0.03; o.shine = 0.85;
          if (l.liquid === 'acid') { o.er = 0.05; o.eg = 0.075; }
          else if (t.glow) { const g = step(0.45, 0.85, n * 0.6 + wave * 0.5) * (0.06 + (t.gleam ?? 0.2) * 0.7) + step(0.86, 0.95, noise(x * 11, y * 11, s + 62)) * (t.gleam ?? 0.2) * 0.8; o.er = t.glow[0] ** 2 * g; o.eg = t.glow[1] ** 2 * g; o.eb = t.glow[2] ** 2 * g; }
        }
      }
    }
  }
  o.z = height;
  return true;
}
