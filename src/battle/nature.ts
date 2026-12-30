import type { PlanetBiome } from '../types/galaxy';
import { fbm } from './noise';
import { scale } from './tile';
import { cellOf } from './scene';
import { lieAt } from './ground';
import type { Site } from './site';

/** What grows and lies about on each kind of world. */

interface Growth { /** Tall things, in stands */ tall: string[]; mid: string[]; low: string[]; stone: string[]; shore?: string[]; thick: number }
const G = (tall: string, mid: string, low: string, stone: string, thick: number, shore = ''): Growth => { const w = (t: string) => t.split(' ').filter(Boolean); return { tall: w(tall), mid: w(mid), low: w(low), stone: w(stone), thick, shore: w(shore) }; };

export const GROWTH: Record<PlanetBiome, Growth> = {
  Desert: G('cactus cactus deadtree', 'bush rocks', 'grass pebbles pebbles grass pebbles', 'boulder rocks rocks pebbles', 0.3, 'palm reeds'),
  Arid: G('deadtree cactus', 'bush rocks', 'grass grass pebbles', 'boulder rocks pebbles', 0.35, 'reeds palm'),
  Savanna: G('tree', 'bush bush', 'grass grass grass grass flowers', 'boulder rocks pebbles', 0.4, 'reeds reeds'),
  Ocean: G('palm palm', 'bush fern', 'grass flowers', 'rocks pebbles boulder', 0.55, 'reeds coral pebbles'),
  Continental: G('tree tree tree conifer', 'bush bush fern bush bush fern bush log', 'grass grass grass flowers grass fern', 'boulder rocks pebbles', 0.85, 'reeds reeds bush'),
  Tropical: G('tree palm palm tree', 'fern fern bush vines', 'fern vines flowers grass', 'boulder rocks', 1.35, 'reeds fern palm'),
  Arctic: G('conifer icespire', 'rocks', 'pebbles', 'boulder icespire rocks', 0.35),
  Alpine: G('conifer conifer', 'bush rocks', 'grass flowers pebbles', 'boulder boulder rocks', 0.6, 'reeds grass'),
  Tundra: G('conifer deadtree', 'bush rocks', 'grass grass flowers', 'boulder rocks pebbles', 0.4, 'reeds'),
  Gaia: G('tree tree tree palm', 'bush flowers fern', 'flowers flowers grass fern', 'boulder rocks', 1, 'reeds flowers'),
  Tomb: G('deadtree deadtree', 'rocks rubble', 'bones bones pebbles', 'boulder rubble rocks', 0.35),
  Relic: G('deadtree tree brokenpillar', 'bush rubble', 'grass grass pebbles', 'rubble brokenpillar boulder', 0.45, 'reeds'),
  Ecumenopolis: G('', 'crate hatchvent', 'pebbles', 'rubble pebbles', 0.05),
  Molten: G('', 'vent rocks', 'pebbles', 'boulder boulder rocks vent', 0),
  Toxic: G('fungus fungus deadtree', 'polyp fungus', 'vines pebbles', 'boulder rocks', 0.75, 'polyp eggs'),
  Barren: G('', 'rocks', 'pebbles', 'boulder boulder rocks pebbles', 0),
  BarrenCold: G('icespire', 'rocks', 'pebbles', 'boulder boulder rocks', 0.12),
  Frozen: G('icespire icespire crystals', 'rocks', 'pebbles', 'boulder icespire', 0.3),
  GasGiant: G('', '', '', '', 0),
  IceGiant: G('', '', '', '', 0),
  Shattered: G('crystals', 'rocks', 'pebbles', 'boulder boulder rocks crystals', 0.2),
};
const GAP: Record<string, number> = { tree: 1.9, conifer: 1.45, palm: 1.7, deadtree: 1.5, fungus: 1.4, icespire: 1.2, boulder: 1.5, crystals: 1.3, cactus: 0.9, rubble: 1.2, brokenpillar: 1.4, polyp: 1, rocks: 0.9, vent: 1, lamppost: 4, barrels: 1 };

/** Plants and stones, thick in some places and thin in others, with bare ground between. `where` keeps places clear. */
export function nature(s: Site, much = 1, where?: (x: number, y: number) => boolean) {
  const t = s.terrain;
  if (!t || t.biome === 'GasGiant' || t.biome === 'IceGiant') return;
  const g = GROWTH[t.biome], { rng } = s, seed = t.seed + 300, area = s.w * s.h, bin = new Map<number, [number, number, number][]>();
  const near = (x: number, y: number, r: number) => { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const [u, v, q] of bin.get((Math.floor(y / 4) + b) * 999 + Math.floor(x / 4) + a) ?? []) if (Math.hypot(u - x, v - y) < r + q) return true; return false; };
  const put = (kind: string, x: number, y: number, k: number) => {
    const r = (GAP[kind] ?? 0.45) * k * 0.62, key = Math.floor(y / 4) * 999 + Math.floor(x / 4);
    if (near(x, y, r) || (where && !where(x, y))) return;
    s.prop(kind, x, y, rng.range(0, 6.28), { k });
    bin.set(key, [...(bin.get(key) ?? []), [x, y, r]]);
    if (GAP[kind] && kind !== 'rocks') { const a = Math.floor(x), b = Math.floor(y); if (s.has(a, b)) s.busy[cellOf(s, a, b)] = 1; }
  };
  const wood = (x: number, y: number) => fbm(x * 0.1, y * 0.1, seed, 4);
  if (g.tall.length) for (let i = 0; i < area * 0.34 * g.thick * much; i++) {
    const x = rng.range(-0.5, s.w + 0.5), y = rng.range(-0.5, s.h + 0.5), kind = rng.pick(g.tall);
    if (wood(x, y) > 0.66 - g.thick * 0.17 + rng.next() * 0.1 && s.clear(x, y, Math.min(1.7, GAP[kind] ?? 1), 0)) put(kind, x, y, rng.range(0.78, 1.18));
  }
  if (g.stone.length) for (let i = 0; i < area * 0.045 * Math.max(0.6, much); i++) {
    const x = rng.range(0, s.w), y = rng.range(0, s.h), l = lieAt(t, x, y);
    // Stones gather at the foot of the rocks they fell from
    if ((l.crag > 0.02 && l.crag < 0.4) || rng.chance(0.25)) { const kind = rng.pick(g.stone); if (l.deep < 0 && (l.crag > 0 || s.clear(x, y, 0.8, 0)) && !s.roomAt(Math.floor(x), Math.floor(y)) && l.road < 0.05 && l.path < 0.3) put(kind, x, y, rng.range(0.6, 1.1)); }
  }
  if (g.mid.length) for (let i = 0; i < area * 0.11 * (0.35 + g.thick) * much; i++) {
    const x = rng.range(0, s.w), y = rng.range(0, s.h);
    if (wood(x, y) > 0.42 + rng.next() * 0.14 && s.clear(x, y, 0.7, 0)) put(rng.pick(g.mid), x, y, rng.range(0.65, 1.1));
  }
  if (g.low.length) for (let i = 0; i < area * 0.16 * (0.45 + g.thick) * much; i++) {
    const x = rng.range(0, s.w), y = rng.range(0, s.h);
    if (s.clear(x, y, 0.3, 0)) put(rng.pick(g.low), x, y, rng.range(0.7, 1.2));
  }
  if (g.shore?.length) for (let i = 0; i < area * 0.3; i++) {
    const x = rng.range(0, s.w), y = rng.range(0, s.h), l = lieAt(t, x, y);
    if (l.deep > -0.3 && l.deep < 0.22 && rng.chance(0.55) && !s.roomAt(Math.floor(x), Math.floor(y)) && l.road < 0.05) put(rng.pick(g.shore), x, y, rng.range(0.7, 1.05));
  }
  // What this one world has lying about, wherever one stands on it
  for (const [kind, many, tint, size = 1] of t.scatter ?? []) for (let i = 0; i < area * many * 0.01; i++) {
    const x = rng.range(0, s.w), y = rng.range(0, s.h);
    if (s.clear(x, y, 0.8, 0)) s.prop(kind, x, y, rng.range(0, 6.28), { tint: tint && scale(tint, rng.range(0.8, 1.15)), k: size * rng.range(0.6, 1.2) });
  }
  if (t.wisps) { const glow = t.gleam ?? 0.2; for (let i = 0; i < area * 0.012; i++) { const x = rng.range(0, s.w), y = rng.range(0, s.h); if (!s.roomAt(Math.floor(x), Math.floor(y))) s.prop('wisp', x, y, 0, { tint: t.wisps, k: rng.range(0.6, 1.3) }); } for (const l of s.lamps) if (l.kind === 'wisp') l.power = 0.12 + glow * 0.7; }
}
