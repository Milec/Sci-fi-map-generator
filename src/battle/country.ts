import { hashString, type PRNG } from '../sim/prng';
import type { LifeKind } from '../types/galaxy';
import { ASSETS } from './assets';
import { LANDS, lieAt, type Terrain, type Track } from './ground';
import { begin, end, endCity, INDOORS, places, platform } from './land';
import { GROWTH, nature } from './nature';
import { paced, type P, type Way } from './roads';
import { cellOf } from './scene';
import type { Scene } from './scene';
import { homeHere, urban, wallsOf, type Setting } from './setting';
import type { Site } from './site';
import { rgb, type RGB } from './tile';
import { dress } from './urban';
import { bridge } from './wonders';

/**
 * Open country, and what happens there. The land comes first: a valley, a pass, a shore. Then the way through it, then
 * the best place there is for whoever came: dry and sheltered for a camp, narrow for an ambush, level for a ship. What
 * they brought is put down in groups that belong together.
 */

export type Wild = 'wilds' | 'camp' | 'ambush' | 'nest' | 'landing' | 'battle' | 'dig' | 'graves';
/** Whose camp it is. */
export type Camper = 'survey' | 'patrol' | 'traders' | 'squatters' | 'raiders' | 'hunters' | 'lost';
export type Landform = 'valley' | 'shore' | 'pass' | 'gully' | 'hollow' | 'knolls' | 'clearing' | 'plain';
export interface Hints { who?: Camper; life?: LifeKind }

interface Ctx {
  s: Site; set: Setting; t: Terrain | null; rng: PRNG; w: number; h: number; form: Landform; ways: Way[]; rivers: Track[]; after: (() => void)[];
  /** What is taken already, as circles */ taken: { at: P; r: number }[];
  /** A tint for things that belong to somebody else */ foe: RGB; sealed: boolean; much: number; where: ((x: number, y: number) => boolean) | null;
}
type Item = string | [kind: string, more: { k?: number; tint?: RGB }];

const TAU = Math.PI * 2, far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angle = (a: P, b: P) => Math.atan2(b[1] - a[1], b[0] - a[0]), go = (a: P, dir: number, d: number): P => [a[0] + Math.cos(dir) * d, a[1] + Math.sin(dir) * d];
/** Turned so that its front points that way. */
const heading = (dir: number) => dir + Math.PI / 2;
const away = (ways: Track[], x: number, y: number) => { let d = 99; for (const k of ways) for (let i = 1; i < k.points.length; i++) { const [a, b] = [k.points[i - 1], k.points[i]], u = b[0] - a[0], v = b[1] - a[1], m = Math.max(0, Math.min(1, ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1))); d = Math.min(d, Math.hypot(x - a[0] - u * m, y - a[1] - v * m) - k.width / 2); } return d; };

// ---------------------------------------------------------------- the lie of the land

/** A line through all of these points, without corners. */
export function route(at: P[], each = 5): P[] {
  const out: P[] = [at[0]];
  for (let i = 1; i < at.length; i++) {
    const [a, b, c, d] = [at[Math.max(0, i - 2)], at[i - 1], at[i], at[Math.min(at.length - 1, i + 1)]];
    for (let k = 1; k <= each; k++) { const t = k / each, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)) as P); }
  }
  return out;
}
/** Which shapes the land can take on a world like this, for something that needs it to be one way or another. */
function formOf(rng: PRNG, t: Terrain, kind: Wild, life?: LifeKind): Landform {
  const L = LANDS[t.biome], river = L.liquid !== 'void' && L.liquid !== 'cloud' && L.wet > 0.05, wood = GROWTH[t.biome].thick > 0.5, rough = L.rough > 0.55, list: Landform[] = [];
  const add = (form: Landform, n: number) => { for (let i = 0; i < n; i++) list.push(form); };
  if (river) { add('valley', 3); add('shore', kind === 'ambush' || kind === 'battle' ? 0 : 2); }
  add('pass', kind === 'ambush' ? 2.5 : kind === 'landing' || kind === 'graves' || kind === 'battle' ? 0 : 1); add('gully', kind === 'landing' || kind === 'graves' ? 0 : rough ? 2 : 1);
  add('hollow', kind === 'camp' || kind === 'nest' ? 3 : kind === 'ambush' ? 0 : 1); add('knolls', 2); if (wood) add('clearing', kind === 'battle' ? 1 : 3); add('plain', kind === 'landing' || kind === 'battle' ? 3 : 1);
  if (kind === 'nest' && river && life === 'leviathans') return 'shore';
  return rng.pick(list);
}
/** Lays the way through and whatever it has to cross. */
function lay(c: Ctx, kind: Wild) {
  const { rng, w, h, set } = c, t = c.t!, form = c.form, flat = rng.chance(form === 'shore' ? 0.6 : w / (w + h) + 0.08), long = flat ? w : h, wide = flat ? h : w, pt = (a: number, b: number): P => (flat ? [a, b] : [b, a]);
  const road = kind === 'ambush' && !set.land!.era, width = kind === 'ambush' ? (road ? 4 : 3) : rng.range(1.7, 2.4), type: Way['kind'] = road ? 'road' : 'path', over = form === 'valley' || form === 'gully';
  const b = wide * rng.range(0.34, 0.66), sway = () => b + wide * rng.range(-0.17, 0.17), turned = rng.chance(0.5), end = (points: P[]): P[] => (turned ? [...points].reverse() : points);
  t.hills = rng.range(0.35, 0.85);
  if (form === 'shore') {
    // Open water along one side, and nobody has built a road into it
    const side = rng.chance(0.5) ? -1 : 1, edge = side < 0 ? 0 : wide, r = rng.range(9, 14), line = Array.from({ length: 7 }, (_, i): P => pt(((i - 0.5) / 5) * long, edge + side * (r * 0.12) - side * rng.range(-1.6, 1.6)));
    c.rivers.push({ kind: 'river', width: r, points: route(line, 3) });
    const u = wide / 2 - side * wide * rng.range(0.08, 0.2); c.ways.push({ kind: type, width, points: end(route([pt(-4, u + rng.range(-3, 3)), pt(long * 0.33, u + rng.range(-3, 3)), pt(long * 0.67, u + rng.range(-3, 3)), pt(long + 4, u + rng.range(-3, 3))])) });
  } else if (over) {
    // It comes to whatever is in the way head on, because that is how bridges are built
    const early = rng.chance(0.5), a = long * (early ? rng.range(0.27, 0.36) : rng.range(0.64, 0.73)), gap = form === 'gully' ? rng.range(4.5, 7) : rng.range(3, 5.2), row = Math.round(b), hold = gap * (form === 'gully' ? 0.5 : 0.62) + 1.2, line: P[] = [];
    let off = 0;
    const n = 4, half = (dir: number) => { off = 0; const out: P[] = []; for (let i = 1; i <= n; i++) { off += rng.range(-1, 1) * (wide * 0.09); out.push(pt(a + off, row + (dir * (dir < 0 ? row + 4 : wide - row + 4) * i) / n)); } return out; };
    line.push(...half(-1).reverse(), pt(a, row - 3), pt(a, row + 3), ...half(1));
    const before = early ? [pt(-4, sway())] : [pt(-4, sway()), pt(long * 0.3, sway())], after = early ? [pt(long * 0.7, sway()), pt(long + 4, sway())] : [pt(long + 4, sway())], ford = form === 'valley' && !road && (LANDS[t.biome].liquid === 'water' || LANDS[t.biome].liquid === 'ice') && rng.chance(0.45);
    if (form === 'gully') (t.drops ??= []).push({ points: route(line, 3), width: gap, ...(t.biome === 'Molten' ? { glow: rgb('#ff7a2a') } : {}) }); else c.rivers.push({ kind: 'river', width: gap, points: route(line, 3) });
    if (ford) { const x = pt(a, row); (t.fords ??= []).push({ x: x[0], y: x[1], r: 3 }); c.ways.push({ kind: type, width, points: end(route([...before, pt(a - 5, row), pt(a + 5, row), ...after])) }); c.after.push(() => c.s.mark('Ford', 'Knee deep, and slippery', x[0], x[1])); }
    else {
      const parts = [route([...before, pt(a - hold - 5, row), pt(a - hold, row)]), route([pt(a + hold, row), pt(a + hold + 5, row), ...after])].map((points) => ({ kind: type, width, points: end(points) }));
      c.ways.push(...(turned ? parts.reverse() : parts));
      const wood = !!set.land!.era || (!road && rng.chance(0.5));
      c.after.unshift(() => { bridge(c as Parameters<typeof bridge>[0], road ? row - 2 : row - 1, a, !flat, road ? 4 : 2, road ? 'Bridge' : wood ? 'Plank bridge' : 'Footbridge'); });
    }
  } else if (kind !== 'wilds' || rng.chance(0.55)) c.ways.push({ kind: type, width, points: end(route([pt(-4, sway()), pt(long * 0.33, sway()), pt(long * 0.67, sway()), pt(long + 4, sway())])) });
  t.tracks.push(...c.rivers, ...c.ways);
  if (form === 'pass') for (const side of [-1, 1]) {
    // Rock on both sides, broken here and there where somebody could climb down
    const steps = paced(c.ways[0]?.points ?? [pt(-4, b), pt(long + 4, b)], 3.2, 0), out = rng.range(7, 9.4);
    let run: P[] = [];
    const done = () => { if (run.length > 1) (t.heights ??= []).push({ points: run, width: rng.range(4.5, 7.5) }); run = []; };
    steps.forEach(({ at, dir }, i) => { if (run.length > 3 && rng.chance(0.16)) { done(); return; } const o = out + Math.sin(i * 0.9 + side) * 0.9 + rng.range(-0.8, 0.8); run.push([at[0] - dir[1] * o * side, at[1] + dir[0] * o * side]); });
    done();
  }
  if (form === 'clearing') c.much = 1.55;
  if (form === 'plain') t.hills *= 0.45;
  if (/Barren|Tomb|Molten|Shattered/.test(t.biome)) for (let i = rng.int(2, 6); i > 0; i--) t.craters.push({ x: rng.range(0, w), y: rng.range(0, h), r: rng.range(0.8, 3) });
}
/** Rocks around a place, open on one side; or a few outcrops away from everything. */
function rocks(c: Ctx, at: P | null, r: number, open = 0) {
  if (!c.t) return;
  const { rng, t } = c, high = (t.heights ??= []), dug = t.tracks.filter((k) => k.kind === 'trench');
  if (at && c.form === 'hollow') { const wide = rng.range(3.4, 4.3), n = 9; let run: P[] = []; for (let i = 0; i <= n; i++) { const p = go(at, open + TAU / 2 - wide / 2 + (wide * i) / n, r + rng.range(1.6, 3)); if (run.length > 3 && i < n - 1 && rng.chance(0.12)) { high.push({ points: run, width: rng.range(3, 4.6) }); run = []; } else run.push(p); } if (run.length > 1) high.push({ points: run, width: rng.range(3, 4.6) }); }
  for (let i = c.form === 'knolls' ? rng.int(4, 6) : c.form === 'plain' ? 1 : 2, tries = 0; i > 0 && tries < 40; tries++) {
    const p: P = [rng.range(1, c.w - 1), rng.range(1, c.h - 1)];
    if (away(c.ways, ...p) < 4.5 || away(dug, ...p) < 5 || away(c.rivers, ...p) < 2 || c.taken.some((k) => far(k.at, p) < k.r + 4.5) || (at && far(at, p) < r + 4)) continue;
    const a = rng.range(0, TAU), n = rng.int(2, 4), points: P[] = [p]; for (let k = 0; k < n; k++) points.push(go(points[k], a + rng.range(-0.7, 0.7), rng.range(1.8, 3)));
    if (points.some((q) => away(c.ways, ...q) < 3.5 || away(dug, ...q) < 4.5 || (at && far(at, q) < r + 3.2))) continue;
    high.push({ points, width: rng.range(3.5, 6.5) }); i--;
  }
}

// ---------------------------------------------------------------- finding room

const firm = (c: Ctx, x: number, y: number) => { if (!c.t) return c.s.roomAt(Math.floor(x), Math.floor(y)) === (c.s.deck?.id ?? 0); const l = lieAt(c.t, x, y); return l.deep < -0.22 && l.drop < 0.05 && l.away < -0.6 && l.crag < 0.25; };
/** The best level place this large, away from the way through but not far from it. */
function site(c: Ctx, r: number, want: (x: number, y: number) => number = () => 0, clear = 0.8, level = 0.72): P {
  let best: P = [c.w / 2, c.h / 2], least = 1e9;
  for (let i = 0; i < 170; i++) {
    const m = Math.min(r + 1, c.w / 2 - 1, c.h / 2 - 1), x = c.rng.range(m, c.w - m), y = c.rng.range(m, c.h - m), off = away(c.ways, x, y) - r - clear, wet = away(c.rivers, x, y) - r - 1.2;
    let v = Math.max(0, -off) * 3.5 + Math.max(0, off - 5) * 0.35 + Math.max(0, -wet) * 9 + want(x, y) + c.rng.range(0, 3) + c.taken.reduce((n, k) => n + Math.max(0, k.r + r + 1 - far(k.at, [x, y])) * 6, 0);
    if (v < least + 6) for (let k = 0; k < 14; k++) { const q = go([x, y], k * 2.4, r * Math.sqrt((k + 0.5) / 14)); if (c.t) { const l = lieAt(c.t, ...q); v += l.drop > 0.03 || l.away > -0.8 ? 12 : l.deep > -0.2 ? 1.6 : l.crag > 0.4 ? 1 : 0; } else if (!firm(c, ...q)) v += 9; }
    if (v < least) [least, best] = [v, [x, y]];
  }
  c.taken.push({ at: best, r });
  c.t?.flats.push([best[0], best[1], r * level, r * level]);
  return best;
}
/** A track from a place to the way through, over dry ground. */
function spur(c: Ctx, at: P, width = 1.5): P | null {
  const { t, rng } = c;
  if (!t) return null;
  const dry = (a: P, b: P) => { const n = Math.ceil(far(a, b) * 1.5); for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n, l = lieAt(t, x, y); if (l.drop > 0.03 || l.away > -0.6 || away(c.rivers, x, y) < 1) return false; } return true; };
  const edge: P[] = [[at[0], -3], [c.w + 3, at[1]], [at[0], c.h + 3], [-3, at[1]]], ends = [...c.ways.flatMap((k) => paced(k.points, 2, 0).map((q) => q.at)).filter(([x, y]) => x > 1 && y > 1 && x < c.w - 1 && y < c.h - 1).sort((a, b) => far(a, at) - far(b, at)), ...edge.sort((a, b) => far(a, at) - far(b, at))], to = ends.find((q) => dry(at, q));
  if (!to) return null;
  const a = angle(at, to), d = far(at, to), side = rng.range(-0.18, 0.18) * d, mid = go(go(at, a, d * 0.55), a + Math.PI / 2, side), points = route([go(at, a, 1.6), dry(mid, to) && dry(at, mid) ? mid : go(at, a, d * 0.55), to], 4), way: Way = { kind: 'path', width, points };
  c.ways.push(way); t.tracks.push(way);
  return to;
}
const what = (c: Ctx, kind: string) => (urban(c.set) ? INDOORS[kind] ?? kind : kind);
/** Squares that something would stand on, turned as it is; or nothing, if it cannot stand there. */
function under(c: Ctx, kind: string, x: number, y: number, turn: number, o: { gap?: number; k?: number; road?: boolean; climb?: boolean; w?: number; h?: number } = {}): Set<number> | null {
  const { s, t } = c, [a, b] = ASSETS[kind].size, k = o.k ?? 1, gap = o.gap ?? 0.15, hw = ((o.w ?? a) * k) / 2 + gap, hh = ((o.h ?? b) * k) / 2 + gap, base = s.deck?.id ?? 0, out = new Set<number>(), cos = Math.cos(turn), sin = Math.sin(turn), nx = Math.max(2, Math.ceil(hw * 3)), ny = Math.max(2, Math.ceil(hh * 3));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = -hw + (2 * hw * i) / nx, v = -hh + (2 * hh * j) / ny, p = x + u * cos - v * sin, q = y + u * sin + v * cos, e = Math.floor(p), f = Math.floor(q);
    if (!s.has(e, f)) return null;
    const m = cellOf(s, e, f);
    if (s.busy[m] || s.keep[m] || s.cells[m] !== base) return null;
    if (t) { const l = lieAt(t, p, q); if (l.deep > -0.2 || l.drop > 0.04 || l.away > -0.6 || (l.crag > 0.2 && !(o.climb && l.crag > 0.7)) || (!o.road && (l.road > 0.05 || l.path > 0.35 || l.trench > 0.12))) return null; }
    out.add(m);
  }
  return out;
}
type More = { tint?: RGB; k?: number; gap?: number; road?: boolean; climb?: boolean; w?: number; h?: number };
function put(c: Ctx, name: string, [x, y]: P, turn = 0, { gap, road, climb, w, h, ...more }: More = {}): boolean {
  const kind = what(c, name), on = under(c, c.s.look.swap?.[kind] ?? kind, x, y, turn, { gap, road, climb, k: more.k, ...(name === kind ? { w, h } : {}) });
  if (!on) return false;
  c.s.prop(kind, x, y, turn, more);
  for (const m of on) c.s.busy[m] = 1;
  return true;
}
/** Puts down things that belong end to end, or shoulder to shoulder: none of them is in the way of the next. */
function putAll(c: Ctx, list: [kind: string, at: P, turn: number, more?: More][]): boolean[] {
  const before = c.s.busy.slice(), after = before.slice(), out = list.map(([kind, at, turn, more]) => { c.s.busy.set(before); const ok = put(c, kind, at, turn, { gap: -0.12, ...more }); if (ok) c.s.busy.forEach((v, i) => { if (v) after[i] = v; }); return ok; });
  c.s.busy.set(after);
  return out;
}
/** Tries places at about this distance, and settles for the first that has room. */
function around(c: Ctx, kind: string, at: P, r0: number, r1: number, turn: (dir: number) => number = (a) => heading(a + Math.PI), more: More = {}, tries = 40): P | null {
  for (let i = 0; i < tries; i++) { const a = c.rng.range(0, TAU), p = go(at, a, c.rng.range(r0, r1)); if (put(c, kind, p, turn(a), more)) return p; }
  return null;
}
/** Free ground for a group of things, not too close to other groups. */
function nook(c: Ctx, at: P, r0: number, r1: number, r: number, want: (p: P) => number = () => 0): P | null {
  let best: P | null = null, most = 0.55;
  for (let i = 0; i < 60; i++) {
    const p = go(at, c.rng.range(0, TAU), c.rng.range(r0, r1));
    if (p[0] < 2 || p[1] < 2 || p[0] > c.w - 2 || p[1] > c.h - 2) continue;
    let n = 0;
    for (let k = 0; k < 13; k++) { const q = go(p, k * 2.4, r * Math.sqrt(k / 13)); if (under(c, 'crate', q[0], q[1], 0, { gap: 0 })) n++; }
    const v = n / 13 - want(p) + c.rng.range(0, 0.25);
    if (n > 6 && v > most) [most, best] = [v, p];
  }
  return best;
}
/** Puts things down side by side, squared up with each other, as people do who mean to find them again. */
function group(c: Ctx, at: P | null, turn: number, items: Item[], loose = 0.05, spread = 4.2): number {
  if (!at) return 0;
  const spots: P[] = [];
  for (let j = -spread; j <= spread; j += 0.5) for (let i = -spread; i <= spread; i += 0.5) if (Math.hypot(i, j) <= spread) spots.push([at[0] + i * Math.cos(turn) - j * Math.sin(turn), at[1] + i * Math.sin(turn) + j * Math.cos(turn)]);
  spots.sort((a, b) => far(a, at) - far(b, at));
  let n = 0;
  for (const item of items) { const [kind, more] = typeof item === 'string' ? [item, {}] : item, a = turn + (c.rng.chance(0.3) ? Math.PI / 2 : 0) + c.rng.range(-loose, loose); if (spots.some((p) => put(c, kind, p, a, { gap: 0.02, ...more }) || put(c, kind, p, a + Math.PI / 2, { gap: 0.02, ...more }))) n++; }
  return n;
}
/** Things with a name of their own, somewhere around a place. */
function corner(c: Ctx, at: P, r0: number, r1: number, items: Item[], name: string, note: string, o: { r?: number; turn?: number; want?: (p: P) => number; loose?: number } = {}): P | null {
  const p = nook(c, at, r0, r1, o.r ?? 1.9, o.want);
  if (!p || !group(c, p, o.turn ?? c.rng.range(-0.3, 0.3), items, o.loose)) return null;
  if (name) c.s.mark(name, note, ...p);
  return p;
}
/** Whether one place can be seen from another over the rocks between. Someone near the edge of a rock sees over it. */
export const sees = (t: Terrain | null | undefined, a: P, b: P): boolean => { if (!t) return true; const n = Math.ceil(far(a, b) * 2); let up = true; for (let k = 0; k < n - 1; k++) { const rock = lieAt(t, a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n).crag > 0.5; if (!rock) up = false; else if (!up || k > 5) return false; } return true; };
/** Somewhere to lie in wait: cover beside it, and a clear view of the target. */
function perch(c: Ctx, target: P, r0: number, r1: number, others: P[], want: (p: P) => number = () => 0): P | null {
  let best: P | null = null, most = -9;
  for (let i = 0; i < 170; i++) {
    const a = c.rng.range(0, TAU), p = go(target, a, c.rng.range(r0, r1));
    if (others.some((o) => far(o, p) < 5) || !under(c, 'sandbags', p[0], p[1], heading(a), { gap: 0.3, climb: true }) || away(c.ways, ...p) < 1.6 || !sees(c.t, p, target)) continue;
    let rock = 0;
    if (c.t) for (let k = 0; k < 8; k++) rock = Math.max(rock, lieAt(c.t, ...go(p, k * 0.785, 1.9)).crag);
    const v = Math.min(1, rock * 1.5) + want(p) + c.rng.range(0, 0.7);
    if (v > most) [most, best] = [v, p];
  }
  return best;
}
/** Makes cover there, across the line to the target. */
function cover(c: Ctx, at: P, target: P, kinds: string[]) { const a = angle(at, target), n = c.rng.int(1, 3); putAll(c, Array.from({ length: n }, (_, i) => { const o = i ? (i % 2 ? 1 : -1) * 0.85 : 0; return [c.rng.pick(kinds), go(go(at, a, -Math.abs(o) * 0.45), a + Math.PI / 2, o * 2.1), heading(a + o * 0.5), { climb: true }]; })); }
const litter = (c: Ctx, at: P, r: number, kinds: string[], n: number) => { for (let i = 0; i < n * 5 && n > 0; i++) if (put(c, c.rng.pick(kinds), go(at, c.rng.range(0, TAU), r * Math.sqrt(c.rng.next())), c.rng.range(0, TAU), { k: c.rng.range(0.65, 1.05), gap: -0.15, road: true })) n--; };
const burn = (c: Ctx, at: P, r: number) => { c.t?.scorch.push({ x: at[0], y: at[1], r }); };

// ---------------------------------------------------------------- camps

interface Crew { tents: [string, number, number]; plans: ('ring' | 'arc' | 'rows' | 'loose' | 'laager')[]; seats: string[]; fire: [string, string]; corners: [items: Item[], name: string, note: string][]; cars: [string, number, number]; posts: number; litter: string[] }
const CREWS: Record<Camper, Crew> = {
  survey: { tents: ['tent', 3, 4], plans: ['arc', 'rows', 'arc'], seats: ['bench', 'stool', 'stool'], fire: ['Campfire', 'Mugs left where people were sitting'], cars: ['rover', 1, 2], posts: 0, litter: ['pebbles'], corners: [[['workbench', 'terminal', 'crate', 'stool'], 'Sample table', 'Labels in one careful hand'], [['generator', 'barrel', 'barrel'], 'Generator', 'Runs until midnight'], [['dish', 'crate'], 'Uplink', 'One message a day, on the hour'], [['tripod', 'tripod', 'tripod'], 'Instruments', 'All pointed the same way'], [['crate', 'crate', 'barrels', 'crate'], 'Stores', 'Three weeks of everything']] },
  patrol: { tents: ['tent', 4, 7], plans: ['rows', 'rows', 'arc'], seats: ['bench', 'crate'], fire: ['Cook fire', 'Hot water at all hours'], cars: ['rover', 1, 3], posts: 3, litter: ['scrap'], corners: [[['shelter', 'terminal', 'table'], 'Command tent', 'Maps on the table, and a guard outside'], [['weaponrack', 'weaponrack', 'crate', 'crate'], 'Arms', 'Counted morning and evening'], [['crate', 'crate', 'crate', 'barrels', 'crate'], 'Quartermaster', 'Nothing leaves without a signature'], [['tank', 'barrel', 'barrel'], 'Water point', 'Boil it first']] },
  traders: { tents: ['tent', 2, 4], plans: ['laager', 'laager', 'ring'], seats: ['log', 'stool', 'stool'], fire: ['Fire', 'Prices are agreed here'], cars: ['truck', 1, 2], posts: 1, litter: ['pebbles'], corners: [[['stall', 'woodcrate', 'jar', 'jar'], 'Open stall', 'Whatever did not sell in the last town'], [['container', 'crate', 'crate'], 'Sealed freight', 'Not for sale, and not discussed'], [['woodcrate', 'barrels', 'woodcrate', 'jar'], 'Goods', 'Counted twice a day'], [['haystack', 'barrel'], 'Feed and water', 'Seen to before anyone eats']] },
  squatters: { tents: ['tent', 4, 7], plans: ['loose', 'loose', 'arc'], seats: ['log', 'crate', 'stool'], fire: ['Shared fire', 'Whoever brings fuel may sit'], cars: ['cart', 0, 1], posts: 0, litter: ['scrap', 'rubble', 'scrap'], corners: [[['scrap', 'scrap', 'hullplate', 'scrap'], 'Salvage', 'Sorted by what it might fetch'], [['netrack', 'netrack', 'bench'], 'Washing lines', 'Hung where everyone can see them'], [['tank', 'barrel', 'jar', 'jar'], 'Water', 'Somebody is always watching it'], [['hut', 'bench'], 'The first hut', 'Its owner speaks for the rest'], [['woodpile', 'woodpile', 'barrel'], 'Fuel', 'Enough for tonight']] },
  raiders: { tents: ['tent', 3, 5], plans: ['arc', 'loose', 'ring'], seats: ['crate', 'log'], fire: ['Fire', 'Kept low, so that no smoke shows'], cars: ['rover', 1, 3], posts: 2, litter: ['scrap', 'bones', 'scrap'], corners: [[['container', 'crate', 'crate', 'woodcrate', 'crate'], 'Loot', 'Seals from three different shippers'], [['weaponrack', 'crate', 'barrel'], 'Arms', 'No two alike'], [['shelter', 'barrel'], 'The chief’s tent', 'A real bed, and somebody else’s rug'], [['fence', 'fence', 'stool'], 'Prisoners', 'One rope, one stake, and no shade']] },
  hunters: { tents: ['tent', 2, 3], plans: ['arc', 'ring', 'loose'], seats: ['log', 'log'], fire: ['Fire', 'Banked, with a pot still over it'], cars: ['cart', 0, 1], posts: 1, litter: ['bones', 'pebbles'], corners: [[['netrack', 'netrack', 'netrack'], 'Drying racks', 'Hides, scraped clean'], [['bones', 'bones', 'woodcrate'], 'Butchering place', 'Flies, if this world had them'], [['woodpile', 'woodpile'], 'Firewood', 'Cut to length'], [['jar', 'jar', 'woodcrate'], 'Stores', 'Hung out of reach of whatever comes by night']] },
  lost: { tents: ['tent', 3, 4], plans: ['arc', 'ring', 'rows'], seats: ['bench', 'stool'], fire: ['Cold fire', 'Rained on more than once'], cars: ['rover', 1, 1], posts: 0, litter: ['scrap', 'crate', 'scrap', 'bones'], corners: [[['workbench', 'terminal', 'crate'], 'Sample table', 'The last entry stops in the middle of a word'], [['crate', 'crate', 'barrel'], 'Stores', 'Hardly touched'], [['generator', 'barrel'], 'Generator', 'Out of fuel, switch still on'], [['grave', 'grave'], 'Two graves', 'Dug in a hurry, by somebody who then left']] },
};
function camp(c: Ctx, who: Camper) {
  const { rng, s, t } = c, W = CREWS[who], n = rng.int(W.tents[1], W.tents[2]), r = Math.min(9, 6.4 + n * 0.35), hidden = who === 'raiders';
  // Near water but above it; honest people near the road, others well away from it
  const hub = site(c, r, (x, y) => (c.rivers.length ? Math.max(0, away(c.rivers, x, y) - r - 6) * 0.3 : 0) + (hidden ? Math.max(0, 5 - away(c.ways, x, y) + r) * 0.8 : 0)), to = spur(c, hub), open = to ? angle(hub, to) : rng.range(0, TAU);
  rocks(c, hub, r, open);
  if (c.form === 'clearing') c.where = (x, y) => far(hub, [x, y]) > r + 0.5;
  c.after.push(() => {
    const plan = rng.pick(W.plans), fire = plan === 'rows' ? go(hub, open, 1.5) : hub, cold = who === 'lost';
    put(c, cold ? 'scorch' : 'campfire', fire, 0, { road: true, gap: -0.3 }); const [named, said] = c.sealed ? ['Heater', 'Everyone sits closer to it than they need to'] : W.fire; s.mark(named, said, ...fire);
    // Seats in a ring, with a way in to the fire
    const seats = rng.int(3, 5), from = rng.range(0, TAU), kind = c.sealed ? ['crate', 'metalbench'] : W.seats;
    for (let i = 0; i < seats; i++) { const a = from + (i / seats) * TAU + rng.range(-0.15, 0.15), k = rng.pick(kind); put(c, k, go(fire, a, k === 'log' ? 1.95 : 1.75), heading(a), { gap: -0.15, k: k === 'log' ? 0.75 : 1 }); }
    for (let q = 0; q < 14; q++) { const p = go(fire, (q / 14) * TAU, 2.6), a = Math.floor(p[0]), b = Math.floor(p[1]); if (s.has(a, b)) s.keep[cellOf(s, a, b)] = 1; }
    const tent = (p: P, turn: number) => put(c, W.tents[0], p, turn + rng.range(-0.08, 0.08), { gap: 0.1 });
    let up = 0;
    if (plan === 'rows') {
      // A street of tents, square to the way in
      const back = open + Math.PI, across = back + Math.PI / 2, start = go(hub, back, 1.2), step = 3.2;
      for (let i = 0; up < n && i < 12; i++) { const row = i % 2 ? 1 : -1, along = Math.floor(i / 2) * step; if (tent(go(go(start, back, along - 0.6), across, row * 3.1), heading(across))) up++; }
    }
    if (plan === 'laager') {
      // Whatever has wheels stands around the outside
      const wall = rng.int(5, 7), ring = Math.min(r - 0.3, 7.2); for (let i = 0; i < wall; i++) { const a = open + ((i + 1) / (wall + 1)) * TAU; put(c, rng.pick(c.set.land!.era ? ['cart'] : ['container', 'truck', 'container', 'cart']), go(hub, a, ring), a + rng.range(-0.1, 0.1), { gap: 0.02 }); }
    }
    const span = plan === 'arc' ? rng.range(2.6, 3.8) : TAU * 0.84;
    for (let i = 0; up < n && i < n * 7; i++) {
      const loose = plan === 'loose' || i >= n, a = loose ? rng.range(0, TAU) : open + Math.PI - span / 2 + (n > 1 ? (span * i) / (n - 1) : span / 2), d = plan === 'laager' ? rng.range(3.8, 4.6) : loose ? rng.range(4, r) : rng.range(4.6, 5.4);
      if (tent(go(fire, a, d), loose && plan === 'loose' ? rng.range(0, TAU) : a - Math.PI / 2)) up++;
    }
    for (const [items, name, note] of rng.shuffle([...W.corners]).slice(0, rng.int(3, W.corners.length))) corner(c, hub, 3.4, r + 2.5, items, name, note, { turn: open + rng.pick([0, Math.PI / 2]) + (who === 'patrol' ? 0 : rng.range(-0.35, 0.35)), loose: who === 'squatters' || who === 'raiders' ? 0.4 : 0.05 });
    // Wheels stay by the track they came in on
    const park = to && far(hub, to) > 3 ? go(hub, open, Math.min(r + 1, far(hub, to))) : go(hub, open, r);
    for (let i = rng.int(W.cars[1], W.cars[2]), a = open + rng.range(-0.2, 0.2); i > 0; i--) around(c, W.cars[0], park, 2.2, 6.5, () => heading(a), {}, 60);
    if (who === 'survey' || who === 'patrol') { const lit = rng.int(2, 3); for (let i = 0; i < lit; i++) { const a = open + ((i + 0.5) / lit) * TAU, p = go(hub, a, r * 0.95); put(c, 'floodlight', p, heading(a + Math.PI)); } }
    // A latrine, downwind
    if (n > 3 && who !== 'lost' && !c.sealed) { const p = nook(c, go(hub, open + Math.PI * rng.pick([0.7, 1.3]), r + 2.5), 0, 4, 1); if (p) { const a = angle(hub, p); if (put(c, 'fence', go(p, a + Math.PI, 0.9), heading(a), { gap: -0.1 })) { put(c, 'stool', go(p, a, 0.5), 0, { gap: -0.1 }); s.mark('Latrine', 'Behind a screen, and downwind', ...p); } } }
    const eyes: P[] = [];
    for (let i = 0; i < W.posts; i++) { const at = perch(c, i || !to ? hub : go(to, open, 0), i ? r : 1.5, i ? r + 8 : 6, eyes, (p) => Math.min(1, far(p, hub) / (r + 5))); if (!at) continue; eyes.push(at); cover(c, at, go(at, angle(hub, at), 5), who === 'patrol' ? ['sandbags'] : c.sealed ? ['crate', 'sandbags'] : ['log', 'woodcrate', 'sandbags']); s.mark(['Sentry', 'Lookout', 'Second lookout'][i], i ? 'Sees anyone long before they see the camp' : 'Relieved every four hours', ...at); }
    if (who === 'lost') { litter(c, hub, r, ['scrap', 'blood', 'blood', 'scorch'], 7); const p = nook(c, hub, 4, r + 4, 1); if (p) { s.prop('blood', ...p, 0); s.mark('Drag marks', 'They stop at the edge of the light', ...p); } }
    litter(c, hub, r, W.litter, rng.int(2, 5) + (who === 'squatters' ? 6 : 0));
    if (t?.biome && who === 'survey' && rng.chance(0.6)) corner(c, hub, r + 1, r + 6, ['orepile', 'crate', 'tripod'], 'Test pit', 'Down to bedrock, and logged by the hand’s breadth', { r: 1.4 });
  });
}

// ---------------------------------------------------------------- ambushes

function ambush(c: Ctx) {
  const { rng, s, t, set } = c, era = !!set.land!.era, main = c.ways.length > 1 ? [...c.ways].sort((a, b) => paced(b.points, 1).length - paced(a.points, 1).length)[0] : c.ways[0], bridged = c.ways.length > 1, line = main ? [...main.points] : ([[0, c.h / 2], [c.w, c.h / 2]] as P[]);
  // The way in leads to the bridge, not from it
  if (bridged && main === c.ways[1]) line.reverse();
  const all = paced(line, 0.5, 0).filter(({ at: [x, y] }) => x > 0 && y > 0 && x < c.w && y < c.h), wide = main?.width ?? 4, stop = bridged ? all.length - 9 : Math.round(all.length * rng.range(0.52, 0.64)), on = (i: number) => all[Math.max(0, Math.min(all.length - 1, Math.round(i)))], K = on(stop), across = Math.atan2(K.dir[0], -K.dir[1]);
  c.taken.push({ at: K.at, r: 5 });
  rocks(c, null, 0);
  // More to hide behind, close enough to hit something from
  if (t && c.form !== 'pass') for (const side of [-1, 1]) if (rng.chance(0.8)) { const p = go(on(stop - rng.int(0, 14)).at, across, side * (wide / 2 + rng.range(6, 9))), a = angle([0, 0], K.dir as P); if (away(c.rivers, ...p) > 2) (t.heights ??= []).push({ points: [go(p, a, -rng.range(1.5, 4)), p, go(p, a + rng.range(-0.5, 0.5), rng.range(1.5, 4))], width: rng.range(3, 4.4) }); }
  const wood = !!t && GROWTH[t.biome].thick > 0.35 && GROWTH[t.biome].tall.some((k) => /tree|conifer|palm/.test(k)), how = bridged ? 'bridge' : rng.pick(['barricade', 'mine', ...(wood ? ['tree', 'tree'] : ['mine']), ...(t && LANDS[t.biome].rough > 0.5 && !urban(set) ? ['rocks', 'rocks'] : [])]), block = on(stop + (how === 'mine' && !era ? 5 : 9));
  if (how === 'mine' && !era) { t?.craters.push({ x: block.at[0], y: block.at[1], r: 1.7, burnt: true }); burn(c, block.at, 3); }
  c.after.push(() => {
    const over = Math.atan2(block.dir[0], -block.dir[1]), row = (kind: string, n: number, each: number, more: More = {}) => { for (let i = 0; i < n; i++) put(c, kind, go(go(block.at, over, (i - (n - 1) / 2) * each), over + Math.PI / 2, rng.range(-0.35, 0.35)), over + rng.range(-0.18, 0.18), { road: true, gap: -0.2, ...more }); };
    if (how === 'tree') { row('log', 2, 2.5, { k: 1.25 }); s.prop('bush', ...go(block.at, over, 3.2), 0, { k: 1.1 }); s.mark('Felled tree', 'Cut through, and left to look like the wind did it', ...block.at); }
    else if (how === 'rocks') { for (let i = 0; i < 7; i++) put(c, rng.pick(['boulder', 'boulder', 'rubble', 'rocks']), go(go(block.at, over, rng.range(-3, 3)), over + Math.PI / 2, rng.range(-1, 1)), rng.range(0, 6), { road: true, gap: -0.2, k: rng.range(0.7, 1.15) }); s.mark('Rockfall', 'The rock above shows fresh tool marks', ...block.at); }
    else if (how === 'mine' && !era) { litter(c, block.at, 3, ['scrap', 'rubble', 'scrap'], 5); s.mark('Crater', 'A charge under the road, set off by hand', ...block.at); }
    else { row(era ? 'woodcrate' : 'barricade', Math.max(1, Math.round(wide / 2)), 2.1); s.mark(how === 'bridge' ? 'Blocked bridge' : 'Roadblock', how === 'bridge' ? 'No other way over for a day in either direction' : 'Dragged into place in a hurry', ...block.at); }
    // One behind the other, and the last ones still trying to turn
    const cars = era ? rng.pick([['cart', 'cart'], ['cart', 'cart', 'cart']]) : rng.pick([['rover', 'truck', 'truck'], ['rover', 'truck', 'rover'], ['truck', 'rover'], ['rover', 'rover', 'truck'], ['truck', 'truck'], ['rover', 'truck', 'truck', 'rover']]), stood: P[] = [];
    let i = stop;
    cars.forEach((kind, k) => {
      const long = ASSETS[kind].size[1], last = k === cars.length - 1 && k > 0;
      for (let tries = 0; tries < 12; tries++) {
        const { at, dir } = on(i - long + rng.range(-1, 1)), a = angle([0, 0], dir as P), off = last && tries < 6 ? rng.pick([-1, 1]) * (wide / 2 + rng.range(-0.4, 0.6)) : rng.range(-0.4, 0.4), p = go(at, a + Math.PI / 2, off), turn = heading(a + (last && tries < 6 ? rng.range(0.4, 0.9) * Math.sign(off) : rng.range(-0.09, 0.09)) + (!k ? rng.range(-0.18, 0.18) : 0));
        if (put(c, kind, p, turn, { road: true, gap: 0 })) { stood.push(p); break; }
        if (tries > 6) i -= 1.5;
      }
      i -= long * 2 + rng.range(3, 6);
    });
    const lead = stood[0] ?? K.at, nose = go(lead, angle([0, 0], K.dir as P), cars[0] === 'truck' ? 2.6 : 1.6);
    burn(c, nose, 2.4); if (!era || rng.chance(0.5)) s.prop(c.sealed ? 'steam' : 'fire', ...go(nose, rng.range(0, 6), 0.4), 0);
    s.mark(era ? 'Stopped carts' : 'Stopped convoy', era ? 'The first of them is not going anywhere' : 'The one in front is not going anywhere', ...lead);
    const load = stood[Math.min(1, stood.length - 1)] ?? lead;
    litter(c, load, 5, era ? ['woodcrate', 'jar', 'barrel'] : ['crate', 'crate', 'barrel', 'hullplate', 'scrap'], rng.int(4, 8));
    if (stood[1]) s.mark('Cargo', rng.pick(['Thrown off to get at what was under it', 'Whoever did this knew which crate to open', 'Hardly any of it taken']), ...stood[1]);
    // Most of them on one side, so that they do not shoot each other, and one across the front
    const posts: P[] = [], side = rng.chance(0.5) ? 1 : -1, right = (p: P) => Math.sign((p[0] - K.at[0]) * -K.dir[1] + (p[1] - K.at[1]) * K.dir[0]) * side, n = rng.int(3, 5);
    for (let k = 0; k < n; k++) { const target = k < 2 ? lead : k === 2 ? block.at : load, p = perch(c, target, 5, 12.5, posts, (q) => (k < 3 ? right(q) * 0.8 : -right(q) * 0.4)); if (!p) continue; posts.push(p); cover(c, p, target, urban(set) ? ['crate', 'barricade'] : wood ? ['log', 'sandbags', 'log'] : c.sealed || era ? ['crate', 'boulder'] : ['sandbags', 'boulder', 'sandbags']); const [name, note] = [['Firing position', 'Good cover, and a clear view of the road'], ['Second position', 'Close enough to hear them talk'], ['Cutoff', 'Covers the front, where they would try to get past'], ['Lookout', 'Whistled when the last one had gone by'], ['Rear guard', 'Shuts the road behind them']][k]; s.mark(name, note, ...go(p, angle(target, p), 0.9)); }
    // What they came in is out of sight
    let hide: P | null = null;
    for (let k = 0; k < 160 && !hide; k++) { const p: P = [rng.range(3, c.w - 3), rng.range(3, c.h - 3)]; if (far(p, K.at) > 11 && away(c.ways, ...p) > 4 && (k > 90 || !sees(t, p, K.at)) && right(p) > 0 && put(c, era ? 'cart' : 'rover', p, rng.range(0, 6), { tint: c.foe })) hide = p; }
    if (hide) { s.mark('Waiting', era ? 'Animals, tethered out of sight' : 'Engine running, facing the other way', ...hide); around(c, 'crate', hide, 2, 3.5); }
  });
}

// ---------------------------------------------------------------- landing sites

function landing(c: Ctx) {
  // Where people have not got that far themselves, whoever lands is a visitor, and lands on the grass
  const { rng, s, t, set } = c, sky = !t, first = !!set.land!.era, built = sky || (!first && rng.chance(0.85 - set.wear * 0.75)), two = built && !sky && rng.chance(0.28), hub = sky ? ([c.w / 2 + rng.range(-3, 3), c.h / 2 + rng.range(-1, 1)] as P) : site(c, 8.2, (x, y) => far([x, y], [c.w / 2, c.h / 2]) * 0.12), other = two ? site(c, 6, (x, y) => far([x, y], hub) * 0.7) : null, to = spur(c, hub, built ? 2.4 : 1.5), open = to ? angle(hub, to) : rng.range(0, TAU);
  rocks(c, hub, 8.2, open);
  if (c.form === 'clearing') c.where = (x, y) => far(hub, [x, y]) > 8.6;
  if (first) s.look.swap = { ...s.look.swap, shuttle: 'shuttle', terminal: 'terminal', tripod: 'tripod', crate: 'crate' };
  const pads: P[] = [];
  if (built) for (const at of other ? [hub, other] : [hub]) {
    const p: P = [Math.round(at[0]), Math.round(at[1])], a = rng.int(5, 6), b = rng.int(5, 6), cut = rng.int(0, 3), r = s.add({ x: p[0] - a, y: p[1] - b, w: a * 2, h: b * 2 }, { name: '', kind: 'yard', floor: rng.pick(['concrete', 'concrete', 'paving', 'metal']), open: 'none' });
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (Math.min(x, r.w - 1 - x) + Math.min(y, r.h - 1 - y) < cut) s.cells[cellOf(s, r.x + x, r.y + y)] = s.deck?.id ?? 0;
    pads.push(p);
  } else pads.push(hub);
  c.after.push(() => {
    pads.forEach((p, i) => {
      if (built) s.prop('pad', ...p, rng.pick([0, Math.PI / 4]));
      const full = !i || rng.chance(0.5), turn = built ? rng.pick([0, 1, 2, 3, 4, 5, 6, 7]) * (Math.PI / 4) : heading(open + rng.range(-0.6, 0.6)), craft = i && rng.chance(0.4) ? 'fighter' : 'shuttle';
      if (full) { s.prop(craft, ...p, turn); if (!built) burn(c, go(p, turn + Math.PI / 2, 4.2), 2.6); }
      for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (Math.hypot(x, y) < 5.2 && s.has(Math.floor(p[0] + x), Math.floor(p[1] + y))) s.busy[cellOf(s, Math.floor(p[0] + x), Math.floor(p[1] + y))] = 1;
      s.mark(!full ? 'Empty pad' : i ? 'Second craft' : 'Landed shuttle', !full ? 'Still warm' : i ? 'No name on the hull' : rng.pick(['Engines ticking as they cool', 'Hatch open, and nobody in the seat', 'Fueled, and pointed at the sky']), ...p);
      // Lights around the edge, all turned inward
      const lamps = built ? 4 : 5, from = built ? Math.PI / 4 : rng.range(0, TAU);
      for (let k = 0; k < lamps; k++) { const a = from + (k / lamps) * TAU; for (const d of built ? [7.6, 8.3, 6.9] : [5.9, 6.6, 7.4]) if (put(c, built ? 'floodlight' : 'lantern', go(p, a, d), heading(a + Math.PI), { gap: -0.1 })) break; }
      if (!built && full) { const back = go(p, turn + Math.PI / 2, 6.4); if (corner(c, back, 0, 3, ['crate', 'crate', 'crate', 'barrel', 'woodcrate'], 'Unloaded', 'Stacked where it came down the ramp', { turn, r: 1.2 })) litter(c, back, 3, ['crate', 'barrel'], 2); }
    });
    const services: [Item[], string, string][] = built
      ? [[['tank', 'tank', 'pipes', 'barrels'], 'Fuel', 'No flame within twenty paces'], [['container', 'container', 'crate', 'crate'], 'Freight', 'Waiting for somebody to sign'], [['shelter', 'terminal', 'dish'], 'Landing control', 'One chair, one lamp, one very bored voice'], [['generator', 'pipes', 'crate'], 'Power', 'For the lights'], [['bench', 'bench', 'crate', 'barrel'], 'Waiting place', 'Luggage, and nobody with it']]
      : [[['tent', 'tent', 'crate', 'barrel'], 'Ground crew', 'They were here before the shuttle was'], [['barrels', 'barrels', 'crate'], 'Fuel drums', 'Enough to get off the ground again'], [['tripod', 'terminal', 'crate'], 'Beacon', 'Switched on for an hour, then off again'], [['container', 'crate'], 'Left behind', 'Too heavy for one trip']];
    for (const [items, name, note] of rng.shuffle(services).slice(0, sky ? 5 : rng.int(3, built ? 5 : 4))) corner(c, hub, 8.6, 13.5, items, name, note, { r: 2.1, turn: built ? 0 : rng.range(0, 1.5), want: (p) => (to ? Math.max(0, far(p, to) - 14) * 0.02 : 0) });
    if (!sky) { const p = to ?? go(hub, open, 9); around(c, rng.pick(['rover', 'truck', 'rover']), p, 2.4, 7, () => heading(open + Math.PI + rng.range(-0.3, 0.3)), {}, 60); }
    if (built && !sky && set.wear < 0.6 && rng.chance(0.4)) for (const a of [open - 0.45, open + 0.45]) { const p = go(hub, a, 10.5); if (put(c, 'sandbags', p, heading(open))) s.mark('Checkpoint', 'Papers, please', ...p); }
  });
}

// ---------------------------------------------------------------- battlefields

function battle(c: Ctx) {
  const { rng, s, t, w, h } = c, plain = !!s.look.old && c.set.land!.era !== 'steam', how = rng.pick(['lines', 'lines', 'hill', 'column']), cross = c.form === 'valley' || c.form === 'gully';
  // Two sides, with whatever divides them in the middle
  const joint = cross && c.ways.length > 1 ? [c.ways[0].points.at(-1)!, c.ways[1].points[0]] : null, middle: P = joint ? [(joint[0][0] + joint[1][0]) / 2, (joint[0][1] + joint[1][1]) / 2] : t?.fords?.[0] ? [t.fords[0].x, t.fords[0].y] : [w * rng.range(0.42, 0.58), h * rng.range(0.42, 0.58)];
  const run = c.ways[0]?.points ?? [[0, h / 2], [w, h / 2]], flat = Math.abs(run.at(-1)![0] - run[0][0]) > Math.abs(run.at(-1)![1] - run[0][1]) || (cross && Math.abs((joint?.[1][0] ?? 1) - (joint?.[0][0] ?? 0)) > 1), wide = flat ? h : w, long = flat ? w : h, pt = (a: number, b: number): P => (flat ? [a, b] : [b, a]), ca = flat ? middle[0] : middle[1], names = flat ? ['West', 'East'] : ['North', 'South'];
  const lines: { side: number; at: number; points: P[] }[] = [], gapAt = (p: P) => away(c.ways, ...p) < 1.6 || (c.rivers.length > 0 && away(c.rivers, ...p) < 1.2);
  let knoll: P | null = null;
  if (t) t.hills *= 0.6;
  if (how === 'hill' && !cross) { knoll = site(c, 9, (x, y) => far([x, y], [w / 2, h / 2]) * 0.6, 0.2); if (t) { t.flats.pop(); (t.heights ??= []).push({ points: [go(knoll, 0.4, 1.6), knoll, go(knoll, 3.6, 1.8)], width: rng.range(4.6, 6) }); } }
  const dig = (points: P[], width = 1.9) => { let part: P[] = []; const done = () => { if (part.length > 1) t?.tracks.push({ kind: 'trench', width, points: part }); part = []; }; for (const p of route(points, 3)) if (gapAt(p)) done(); else part.push(p); done(); };
  if (knoll) { const n = 11, gaps = rng.int(0, 3), ring = Array.from({ length: n }, (_, i): P => go(knoll!, (i / n) * TAU + gaps, rng.range(6.2, 7.6))); lines.push({ side: 0, at: 0, points: ring }); dig(ring); }
  else if (how !== 'column' || cross) for (const side of [-1, 1]) {
    const at = Math.max(4.5, Math.min(long - 4.5, ca + side * (cross ? rng.range(6.5, 9) : rng.range(8, 11)))), points: P[] = [];
    // Never straight: a trench that is can be shot down from one end to the other
    for (let b = -3, i = 0; b < wide + 3; b += rng.range(3.4, 5), i++) points.push(pt(at + (i % 2 ? 1 : -1) * rng.range(0.6, 1.3), b));
    lines.push({ side, at, points }); dig(points);
    const back = points[rng.int(2, Math.max(2, points.length - 3))]; dig([back, pt(at + side * 4, (flat ? back[1] : back[0]) + rng.range(-2, 2)), pt(side < 0 ? -3 : long + 3, (flat ? back[1] : back[0]) + rng.range(-3, 3))], 1.5);
  }
  const front = lines.length === 2, near = (p: P) => (front ? Math.abs((flat ? p[0] : p[1]) - ca) : far(p, knoll ?? middle));
  // Most of what fell, fell between the lines
  if (t) for (let i = 0, n = plain ? 0 : rng.int(15, 24); i < n; i++) { const g = (rng.next() + rng.next() + rng.next() - 1.5) * 9, p: P = front ? pt(ca + g, rng.range(0, wide)) : go(knoll ?? middle, rng.range(0, TAU), rng.range(knoll ? 9 : 2, 18)); if (away(c.rivers, ...p) > 1 && t.tracks.every((k) => k.kind !== 'trench' || away([k], ...p) > 0.9)) t.craters.push({ x: p[0], y: p[1], r: rng.range(0.7, 2.1), burnt: rng.chance(0.55) }); }
  rocks(c, knoll ?? middle, 11);
  c.much = 0.7; c.where = (x, y) => near([x, y]) > (front ? 5.5 : 8) + rng.range(0, 4);
  c.after.push(() => {
    lines.forEach(({ side, points, at }) => {
      // Sandbags along the lip, toward whoever is coming
      const lip: Parameters<typeof putAll>[1] = [];
      for (const { at: p, dir } of paced(route(points, 3), 2.15, 1)) { if (rng.chance(0.2)) continue; const n = Math.atan2(dir[0], -dir[1]), out = side ? (Math.sign(Math.cos(n) * (flat ? 1 : 0) + Math.sin(n) * (flat ? 0 : 1)) === -side ? n : n + Math.PI) : angle(knoll!, p); lip.push([rng.chance(0.88) ? 'sandbags' : 'barricade', go(p, out, 1.65), heading(out) + rng.range(-0.12, 0.12)]); }
      putAll(c, lip);
      const mid = side ? pt(at, wide * rng.range(0.3, 0.7)) : knoll!;
      s.mark(side ? `${names[side < 0 ? 0 : 1]} line` : 'The hill', side < 0 ? plain ? 'Held until nobody was left to hold it' : 'Held to the last charge pack' : side ? 'Dug in and ranged' : 'Changed hands four times in one night', ...mid);
      const rear = (b: number): P => (side ? pt(at + side * rng.range(3, 5), b) : go(knoll!, rng.range(0, TAU), 5));
      for (const [items, name, note] of rng.shuffle<[Item[], string, string]>([[['turret', 'crate', 'crate'], 'Gun position', 'The barrel is still hot'], [['shelter', 'crate', 'terminal'], 'Dugout', 'A map, a lamp, and one boot'], [['tent', 'cot', 'cot', 'crate'], 'Aid post', 'Out of everything but water'], [['crate', 'crate', 'crate', 'weaponrack'], plain ? 'Arms' : 'Ammunition', 'Two crates left of forty']]).filter(([, name]) => !plain || name !== 'Gun position').slice(0, side ? 2 : 3)) corner(c, rear(wide * rng.range(0.15, 0.85)), 0, 5, items, side ? `${names[side < 0 ? 0 : 1]} ${name.toLowerCase()}` : name, note, { r: 1.7, want: (p) => (side && Math.sign((flat ? p[0] : p[1]) - at) !== side ? 1 : 0) });
      // Wire
      if (side) { const wire: Parameters<typeof putAll>[1] = []; for (let b = 1; b < wide - 1; b += 2.1) if (rng.chance(0.68)) wire.push(['fence', pt(at - side * (4 + Math.sin(b * 0.7 + at) * 0.35), b), heading(flat ? 0 : Math.PI / 2) + rng.range(-0.2, 0.2), { gap: -0.25 }]); putAll(c, wire); }
    });
    const wrecks: P[] = [], hulk = (p: P, a: number) => { const kind = rng.pick(['rover', 'truck', 'rover', 'crawler']); if (wrecks.some((q) => far(p, q) < 6) || !put(c, kind, p, a, { road: true, gap: 0, tint: rng.chance(0.5) ? c.foe : undefined })) return; wrecks.push(p); burn(c, p, 3); if (rng.chance(0.6)) s.prop(c.sealed ? 'steam' : 'fire', ...go(p, rng.range(0, 6), 0.7), 0); litter(c, p, 4.5, ['scrap', 'hullplate', 'scrap'], 4); };
    // Vehicles were caught on the way through, or on their way to the other line
    if (how === 'column' && !cross && c.ways[0]) for (const { at: p, dir } of paced(c.ways[0].points, 7.5, rng.range(5, 9))) hulk(p, heading(angle([0, 0], dir as P) + rng.range(-0.5, 0.5)));
    else for (let i = 0; i < 40 && wrecks.length < 3; i++) { const p: P = front ? pt(ca + rng.range(-6, 6), rng.range(4, wide - 4)) : go(knoll ?? middle, rng.range(0, TAU), rng.range(10, 15)); hulk(p, heading(knoll ? angle(p, knoll) : (flat ? 0 : Math.PI / 2) + (rng.chance(0.5) ? Math.PI : 0)) + rng.range(-0.7, 0.7)); }
    if (wrecks[0]) s.mark(plain ? 'Burning cart' : 'Burning wreck', plain ? 'It was carrying the water' : 'Cover, until it goes up', ...wrecks[0]);
    if (!lines.length) { const posts: P[] = []; for (let i = 0; i < 6; i++) { const p = perch(c, wrecks[i % Math.max(1, wrecks.length)] ?? middle, 5, 12, posts); if (p) { posts.push(p); cover(c, p, middle, ['sandbags', 'boulder', 'barricade']); if (i < 2) s.mark(i ? 'Last stand' : 'Rallying point', i ? plain ? 'Broken shafts, ankle deep' : 'Spent charges, ankle deep' : 'Where the ones who got out went first', ...p); } } }
    litter(c, knoll ?? middle, Math.min(w, h) * 0.48, plain ? ['bones', 'blood', 'crate', 'blood', 'jar'] : ['scrap', 'hullplate', 'scorch', 'blood', 'crate', 'scorch', 'blood'], rng.int(18, 26));
  });
}

// ---------------------------------------------------------------- digs

const BONE = rgb('#d8cfb8');
function excavation(c: Ctx) {
  const { rng, s, t } = c, old = !!c.set.land!.era, find = rng.pick(['grid', 'grid', 'monument', 'bones', 'tomb', ...(old ? [] : ['hulk'])]), r = find === 'grid' ? 8.4 : 7.6, hub = site(c, r, (x, y) => far([x, y], [c.w / 2, c.h / 2]) * 0.2, 0.8, 0.95), to = spur(c, hub, 1.7), open = to ? angle(hub, to) : rng.range(0, TAU), X = Math.round(hub[0]), Y = Math.round(hub[1]);
  rocks(c, hub, r, open);
  c.much = 0.8; if (c.form === 'clearing') c.where = (x, y) => far(hub, [x, y]) > r + 0.5;
  const squares: [number, number][] = [];
  if (find === 'grid') {
    // Squares with a balk left standing between them, some not opened yet
    const nx = rng.int(3, 4), ny = rng.int(2, 3), skip = rng.int(1, 3), order = rng.shuffle(Array.from({ length: nx * ny }, (_, i) => i)).slice(skip);
    for (const i of order) { const x = X + Math.round((i % nx - nx / 2) * 4) + 0, y = Y + Math.round((Math.floor(i / nx) - ny / 2) * 4); s.add({ x, y, w: 3, h: 3 }, { name: '', kind: 'yard', floor: 'soil', open: 'none' }); squares.push([x, y]); }
  } else if (find === 'monument' || find === 'tomb') {
    const w = rng.int(6, 10), h = rng.int(5, 8), room = s.add({ x: X - Math.floor(w / 2), y: Y - Math.floor(h / 2), w, h }, { name: '', kind: 'yard', floor: 'ancient', open: 'none' }), hidden = rng.int(0, 3);
    // Only part of it has been uncovered
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = hidden % 2 ? w - 1 - x : x, v = hidden > 1 ? h - 1 - y : y; if (u + v * 1.2 < rng.range(1.5, 3.4) || (Math.min(x, y, w - 1 - x, h - 1 - y) === 0 && rng.chance(0.16))) s.cells[cellOf(s, room.x + x, room.y + y)] = s.deck?.id ?? 0; }
    if (t) for (let i = rng.int(2, 3), a = rng.range(0, TAU); i > 0; i--, a += rng.range(1.6, 2.6)) t.tracks.push({ kind: 'trench', width: 1.6, points: [go(hub, a, Math.max(w, h) * 0.5), go(hub, a, r + rng.range(1, 4))] });
  } else if (t) for (const a of [open + Math.PI / 2, open - Math.PI / 2]) if (rng.chance(0.75)) t.tracks.push({ kind: 'trench', width: 1.7, points: route([go(hub, a, 4.4), go(hub, a + 0.5, 6), go(hub, a + 1.1, 5.6)], 3) });
  c.after.push(() => {
    const drop = (kind: string, x: number, y: number, turn = 0, more = {}) => { s.prop(kind, x, y, turn, more); const [a, b] = ASSETS[kind].size, q = Math.max(a, b) / 2 - 0.3; if (ASSETS[kind].cover) for (let v = -q; v <= q; v += 0.5) for (let u = -q; u <= q; u += 0.5) if (s.has(Math.floor(x + u), Math.floor(y + v))) s.busy[cellOf(s, Math.floor(x + u), Math.floor(y + v))] = 1; };
    if (find === 'grid') {
      const best = rng.pick(squares);
      for (const [x, y] of squares) { if (x === best[0] && y === best[1]) { drop(rng.pick(['sarcophagus', 'statue', 'altar']), x + 1.5, y + 1.5, rng.range(-0.3, 0.3), { k: 0.9 }); continue; } for (let i = rng.int(1, 3); i > 0; i--) s.prop(rng.pick(['jar', 'jar', 'bones', 'rubble', 'pebbles', 'brokenpillar']), x + rng.range(0.7, 2.3), y + rng.range(0.7, 2.3), rng.range(0, 6), { k: rng.range(0.5, 0.8) }); }
      s.mark('The find', rng.pick(['Found yesterday, and covered up again at night', 'Older than anyone who has come to dig it up', 'It was not in the survey']), best[0] + 1.5, best[1] + 1.5); s.mark('Excavation grid', 'Numbered pegs, and string between them', squares[0][0] + 1.5, squares[0][1] + 1.5);
    } else if (find === 'monument') { drop(rng.pick(['obelisk', 'obelisk', 'statue']), hub[0], hub[1], 0, { k: rng.range(1.2, 1.6) }); for (let i = 0, n = rng.int(3, 6), a0 = rng.range(0, 1); i < n; i++) { const p = go(hub, a0 + (i / n) * TAU, rng.range(2.6, 3.2)); drop(rng.chance(0.5) ? 'pillar' : 'brokenpillar', ...p, rng.range(0, 6)); } s.mark('The find', 'It goes down further than they have dug', ...hub); }
    else if (find === 'tomb') { drop('sarcophagus', hub[0], hub[1], rng.pick([0, Math.PI / 2]), { k: 1.15 }); for (const [a, b] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) if (s.roomAt(Math.floor(hub[0] + a), Math.floor(hub[1] + b))) drop(rng.chance(0.6) ? 'pillar' : 'brokenpillar', hub[0] + a, hub[1] + b); for (let i = 0; i < 4; i++) s.prop('jar', ...go(hub, rng.range(0, 6), rng.range(1.9, 2.6)), 0); s.mark('Burial', 'Lid moved, and not by the diggers', ...hub); }
    else if (find === 'bones') {
      // One animal, lying as it fell
      const a = open + rng.pick([1, -1]) * rng.range(1, 1.7), k = rng.range(0.62, 0.8); let p = go(hub, a + Math.PI, 5), d = a, bend = rng.range(-0.1, 0.1);
      drop('greatskull', ...go(p, d + Math.PI, 1.9 * k + 0.6), d - Math.PI / 2, { k: k * 0.8, tint: BONE }); s.mark('Skull', 'Nothing alive on this world has teeth like that', ...go(p, d + Math.PI, 2));
      for (let i = 0; i < 9; i++) { s.prop('vertebra', ...p, d - Math.PI / 2, { k: k * (i > 6 ? 0.6 : 0.8), tint: BONE }); if (i > 1 && i < 7) for (const e of [-1, 1]) if (rng.chance(0.85)) { const h = (2.4 + Math.sin(((i - 1) / 6) * Math.PI) * 1.8) * k * 1.3, n = d + (e * Math.PI) / 2; s.prop('rib', ...go(p, n, h / 2 + 0.4), n + Math.PI / 2, { h, w: 0.6, tint: BONE }); } d += bend; p = go(p, d, 1.25); }
      for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (Math.hypot(x, y) < 5 && s.has(X + x, Y + y)) s.busy[cellOf(s, X + x, Y + y)] = 1;
      s.mark('The find', 'Laid bare with brushes, one rib at a time', ...hub);
    } else { const a = open + Math.PI / 2; drop('wreckengine', ...go(hub, a, 3), a, { k: 1.1 }); drop('ringpiece', ...go(hub, a, -1), a + 1.4, { k: 0.62 }); for (let i = 0; i < 9; i++) s.prop(rng.pick(['hullplate', 'hullplate', 'scrap']), ...go(hub, rng.range(0, 6), rng.range(1.5, 5)), rng.range(0, 6)); for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, y) < 4.5 && s.has(X + x, Y + y)) s.busy[cellOf(s, X + x, Y + y)] = 1; s.mark('The find', 'A hull, from before anyone here built ships', ...hub); }
    const power: Item[] = ['generator', 'barrel', 'barrel'], sides = rng.pick([0, Math.PI / 2]);
    corner(c, hub, r - 1.5, r + 4, ['workbench', 'table', 'crate', 'jar', 'stool'], 'Finds table', 'Everything washed, drawn, and numbered', { turn: sides, r: 1.6 });
    corner(c, hub, r, r + 5, ['orepile', 'orepile', 'orepile'], 'Spoil heap', 'Sifted once, and worth sifting again', { turn: sides, r: 2, loose: 0.6 });
    corner(c, hub, r, r + 6, ['tent', 'tent', 'crate', 'barrel'], 'Diggers’ tents', 'Boots outside, in a row', { turn: open, r: 2.4 });
    if (rng.chance(0.7)) corner(c, hub, r, r + 6, ['shelter', 'crate', 'crate'], 'Locked store', 'The best of it has gone already', { turn: open, r: 1.8 });
    if (!old) corner(c, hub, r - 1, r + 5, power, 'Generator', 'Loud enough to cover footsteps', { turn: sides, r: 1.4 });
    for (let i = 0, n = rng.int(3, 4), a0 = rng.range(0, TAU); i < n; i++) { const a = a0 + (i / n) * TAU; for (const d of [r - 1.4, r - 0.6, r + 0.4]) if (put(c, 'floodlight', go(hub, a, d), heading(a + Math.PI), { gap: -0.05 })) break; }
    around(c, 'rover', to && far(to, hub) < 20 ? to : go(hub, open, r + 2), 2.2, 6.5, () => heading(open + rng.range(-0.3, 0.3)), {}, 60);
  });
}

// ---------------------------------------------------------------- graves

function graveyard(c: Ctx) {
  const { rng, s, t } = c, kind = rng.pick(['yard', 'yard', 'yard', 'war', 'cairns', 'avenue']), r = kind === 'cairns' ? 7.5 : 9, hub = site(c, r, (x, y) => far([x, y], [c.w / 2, c.h / 2]) * 0.25, 1), to = spur(c, hub, 1.8), dir = to ? angle(hub, to) : rng.range(0, TAU);
  // Laid out square to the side the path comes from
  const gate = Math.round(dir / (Math.PI / 2)) * (Math.PI / 2), deep = rng.range(6.2, 7.6), wide = rng.range(6.4, 8.8), at = (u: number, v: number): P => go(go(hub, gate, u), gate + Math.PI / 2, v), lie = heading(gate);
  if (t) { t.flats.push(Math.abs(Math.cos(gate)) > 0.5 ? [...hub, deep, wide] as [number, number, number, number] : [...hub, wide, deep] as [number, number, number, number]); const path = c.ways.at(-1); if (to && path && kind !== 'cairns') { path.points = [at(-deep * 0.35, 0), at(deep * 0.4, 0), at(deep + 1.2, 0), ...path.points.filter((p) => far(p, hub) > deep + 3)]; } }
  rocks(c, hub, Math.max(deep, wide) + 0.5, dir);
  c.where = (x, y) => { const p: P = [x, y], a = angle(hub, p) - gate, d = far(hub, p); return Math.abs(Math.cos(a) * d) > deep + 1 || Math.abs(Math.sin(a) * d) > wide + 1; };
  c.after.push(() => {
    const graves: P[] = [], plots: [string, P, number, More?][] = [], add = (p: P, turn: number, k = 1) => plots.push(['grave', p, turn, { k }]), bury = () => putAll(c, plots).forEach((ok, i) => { if (ok) graves.push(plots[i][1]); });
    if (kind === 'cairns') {
      put(c, 'obelisk', hub, 0, { k: 0.8 });
      for (let i = 0; i < 90 && plots.length < 13; i++) { const a = rng.range(0, TAU), d = rng.range(2.6, r), p = go(hub, a, d); if (plots.every(([, q]) => far(p, q) > 2.6) && under(c, 'grave', ...p, a - Math.PI / 2, { gap: 0.3 })) { for (let k = 0; k < 6; k++) s.prop(rng.pick(['rocks', 'pebbles', 'rocks']), ...go(p, (k / 6) * TAU, 0.95), rng.range(0, 6), { k: rng.range(0.5, 0.75) }); add(p, a - Math.PI / 2, 0.95); } }
      bury(); s.mark('Standing stone', 'Every grave here faces it', ...hub);
    } else {
      const strict = kind === 'war', depth = kind === 'avenue' ? 1 : rng.range(2.9, 3.3), step = strict ? 1.9 : rng.range(2, 2.6), rows = kind === 'avenue' ? [2.1, 4.6] : null, head = at(-deep + 1.9, 0), age = rng.chance(0.5) ? 1 : -1;
      // The oldest at the back, close together; the newest by the gate, with room left for more
      if (rows) { for (const v of [...rows, ...rows.map((q) => -q)]) for (let u = deep - 2; u > -deep + 3.4; u -= step) if (rng.chance(0.9)) add(at(u, v + Math.sign(v) * rng.range(-0.1, 0.1)), lie + (v > 0 ? -1 : 1) * (Math.PI / 2)); }
      else for (let u = -deep + (strict ? 3.8 : 1.8); u < deep - 1; u += depth) for (let v = -wide + 1.4; v <= wide - 1.3; v += step) { const full = strict ? 0.98 : 0.95 - ((u + deep) / (2 * deep)) * 0.45 + age * (v / wide) * 0.12; if (Math.abs(v) < 1.7 || (u < -deep + 3.6 && Math.abs(v) < 2.6) || !rng.chance(full)) continue; const j = strict ? 0 : 0.14; add([at(u, v)[0] + rng.range(-j, j), at(u, v)[1] + rng.range(-j, j)], lie + rng.range(-j, j)); }
      if (kind === 'avenue') { for (const [u, v] of [[-1.7, -2.2], [-1.7, 2.2], [1.7, -2.2], [1.7, 2.2]]) put(c, 'pillar', go(go(head, gate, u), gate + Math.PI / 2, v), 0, { gap: -0.1 }); put(c, 'sarcophagus', head, lie, { gap: 0 }); s.mark('Tomb', 'The name has been chiseled off', ...head); }
      else { put(c, strict ? 'obelisk' : rng.pick(['statue', 'statue', 'altar']), head, lie, { gap: -0.1, road: true }); s.mark('Memorial', strict ? 'One date, and more names than graves' : 'Names worn almost smooth', ...head); }
      bury();
      if (!strict) {
        // A fence all the way around, but for the gate
        const rails: Parameters<typeof putAll>[1] = [], post = (a: P, b: P) => { const n = Math.round(far(a, b) / 2), d = angle(a, b); for (let i = 0; i < n; i++) { const p = go(a, d, ((i + 0.5) * far(a, b)) / n); if (far(p, at(deep, 0)) > 1.9) rails.push(['fence', p, d, { gap: -0.05, h: 0.3 }]); } }, q = [at(deep, -wide), at(deep, wide), at(-deep, wide), at(-deep, -wide)];
        for (let i = 0; i < 4; i++) post(q[i], q[(i + 1) % 4]);
        for (const v of [-1.5, 1.5]) rails.push(['pillar', at(deep, v), 0, { gap: -0.2, k: 0.9, road: true }]);
        putAll(c, rails);
        s.mark('Gate', 'Never locked', ...at(deep, 0));
      }
    }
    // Somebody was here not long ago
    const last = [...graves].sort((a, b) => far(a, at(deep, wide)) - far(b, at(deep, wide)))[0];
    if (last) { put(c, 'orepile', go(last, gate, 2), 0, { k: 0.6, gap: -0.2 }); s.mark('Fresh grave', 'The earth has not settled', ...last); }
    for (const p of graves) if (rng.chance(0.22)) s.prop('flowers', ...go(p, gate, 0.8), rng.range(0, 6), { k: 0.6 });
    for (let i = rng.int(1, 3); i > 0; i--) around(c, 'bench', hub, 3, r, () => lie, {}, 30);
    around(c, 'lantern', at(deep, 0), 1.6, 3, () => 0, {}, 30);
    if (t && GROWTH[t.biome].tall.length) for (let i = rng.int(1, 3); i > 0; i--) { const p = at(rng.range(-deep, deep), rng.pick([-1, 1]) * wide * 0.92); if (put(c, GROWTH[t.biome].tall[0], p, rng.range(0, 6), { gap: 0.3 })) continue; }
  });
}

// ---------------------------------------------------------------- nests

const BROODS: Partial<Record<LifeKind, { bed: 'web' | 'sticks' | 'wallow' | 'roots'; clutches: number; big: string[]; about: string[]; name: [string, string] }>> = {
  herds: { bed: 'wallow', clutches: 5, big: ['ribs'], about: ['bones', 'pebbles', 'bones'], name: ['Calving ground', 'Trampled flat, and guarded from every side'] },
  icebeasts: { bed: 'wallow', clutches: 4, big: ['ribs'], about: ['bones', 'rocks'], name: ['Calving ground', 'Melted down to the rock by their warmth'] },
  predators: { bed: 'sticks', clutches: 1, big: ['ribs', 'ribs', 'greatskull'], about: ['bones', 'bones', 'blood', 'bones'], name: ['Den', 'The young are in it. The adults are not'] },
  mimics: { bed: 'web', clutches: 2, big: ['ribs'], about: ['bones', 'crate', 'scrap', 'bones'], name: ['Den', 'Something in there is calling for help, in a voice you know'] },
  forest: { bed: 'roots', clutches: 4, big: ['greattrunk'], about: ['fern', 'tendril', 'flowers', 'tendril'], name: ['Seedbed', 'Shoots as tall as a child, turning to look'] },
  leviathans: { bed: 'wallow', clutches: 4, big: ['ribs', 'ribs'], about: ['bones', 'eggs', 'pebbles'], name: ['Spawning beach', 'Buried shallow, and counted by the thousand'] },
  flyers: { bed: 'sticks', clutches: 3, big: ['ribs'], about: ['bones', 'pebbles', 'eggs'], name: ['Roost', 'Wide enough to land a shuttle in'] },
};
function nest(c: Ctx, life?: LifeKind) {
  const { rng, s, t } = c, N = (life && BROODS[life]) ?? { bed: rng.pick(['web', 'web', 'sticks'] as const), clutches: rng.int(2, 4), big: rng.pick([['ribs'], ['ribs', 'greatskull']]), about: ['eggs', 'bones', 'polyp', 'tendril', 'bones'], name: ['Brood', 'Still warm. The parent is not far'] as [string, string] }, r = 7, hub = site(c, r, (x, y) => -Math.min(9, away(c.ways, x, y) - r) * 0.9 + (life === 'leviathans' ? Math.max(0, away(c.rivers, x, y) - r - 2) : 0), 3), to = spur(c, hub, 1.3), open = to ? angle(hub, to) : rng.range(0, TAU);
  rocks(c, hub, r, open);
  const beds: P[] = [hub];
  for (let i = 0; i < 80 && beds.length < N.clutches; i++) { const p = go(hub, rng.range(0, TAU), rng.range(4.5, 9)); if (beds.every((q) => far(p, q) > 4.3) && p[0] > 3 && p[1] > 3 && p[0] < c.w - 3 && p[1] < c.h - 3 && firm(c, ...p) && away(c.ways, ...p) > 1.4) beds.push(p); }
  if (t && N.bed === 'wallow') for (const p of beds) t.tracks.push({ kind: 'path', width: rng.range(2.4, 3.6), points: [go(p, 1, 0.5), go(p, 4, 0.7), go(p, 2.5, 0.6)] });
  if (c.form === 'clearing') c.where = (x, y) => beds.every((p) => far(p, [x, y]) > 3.2);
  c.after.push(() => {
    beds.forEach((p, i) => {
      const size = i ? rng.range(0.7, 0.95) : 1.3, n = Math.round(rng.range(3, 5) * size), o = { road: true, gap: -0.2 };
      if (N.bed === 'web') s.prop('web', ...p, rng.range(0, 6), { k: size });
      if (N.bed === 'sticks') for (let k = 0, m = Math.round(9 * size); k < m; k++) { const a = (k / m) * TAU; if (Math.abs(Math.atan2(Math.sin(a - open), Math.cos(a - open))) > 0.45 && firm(c, ...go(p, a, 1.9 * size))) s.prop(t && GROWTH[t.biome].thick > 0.3 ? 'log' : 'rocks', ...go(p, a, 1.9 * size), a + Math.PI / 2 + rng.range(-0.35, 0.35), { k: 0.62 }); }
      if (N.bed === 'roots') { for (let k = 0; k < 4; k++) s.prop('tendril', ...go(p, k * 1.57 + rng.range(-0.3, 0.3), 1.5 * size), rng.range(0, 6), { k: 0.9 }); }
      for (let k = 0; k < n; k++) put(c, N.bed === 'roots' ? rng.pick(['polyp', 'eggs', 'fern']) : 'eggs', go(p, rng.range(0, TAU), k ? rng.range(0.5, 1.4) * size : 0), rng.range(0, 6), { ...o, k: rng.range(0.7, 1.2) * Math.min(1.1, size) });
    });
    s.mark(...N.name, ...hub);
    for (const kind of N.big) { const p = around(c, kind, hub, 5, 11, () => rng.range(0, TAU), { k: kind === 'greatskull' ? 0.7 : kind === 'greattrunk' ? 0.8 : rng.range(0.8, 1.1) }, 70); if (p) s.mark(kind === 'greattrunk' ? 'Mother tree' : kind === 'greatskull' ? 'Skull' : 'Remains', kind === 'greattrunk' ? 'Every shoot here is part of it' : kind === 'greatskull' ? 'Picked clean, and placed where it can be seen' : 'Something large was dragged here to be eaten', ...p); }
    litter(c, hub, 9, N.about, rng.int(9, 15));
    // Signs of it on the way in, for anyone who looks down
    if (to) litter(c, to, 4, ['bones', 'pebbles', 'bones'], 3);
    if (rng.chance(0.4) && !c.set.land!.era) corner(c, hub, 7, 13, ['crate', 'scrap', 'tent'], 'Somebody’s blind', 'A good place to watch from. The watcher is gone', { r: 1.6 });
  });
}

// ---------------------------------------------------------------- nothing in particular

function wilds(c: Ctx) {
  const { rng, s, t } = c, g = t ? GROWTH[t.biome] : null, wood = !!g && g.thick > 0.35, era = !!c.set.land!.era, r = 3.6;
  const sights: [string, string, (p: P) => boolean][] = [
    ['Standing stones', 'Somebody comes to clear the weeds away', (p) => { const n = rng.int(5, 8), a0 = rng.range(0, 6); let k = 0; for (let i = 0; i < n; i++) if (rng.chance(0.88) && put(c, rng.chance(0.75) ? 'pillar' : 'brokenpillar', go(p, a0 + (i / n) * TAU, 2.9), a0 + (i / n) * TAU, { gap: -0.05 })) k++; put(c, 'altar', p, a0); return k > 2; }],
    ['Old camp', 'A few days cold', (p) => { s.prop('scorch', ...p, 0, { k: 0.8 }); for (let i = 0; i < 3; i++) put(c, c.sealed ? 'crate' : 'log', go(p, i * 2.1 + 0.4, 1.7), i * 2.1 + 0.4 + Math.PI / 2, { k: 0.75, gap: -0.1 }); litter(c, p, 2.6, ['scrap', 'bones', 'pebbles'], 3); return true; }],
    ['Carcass', 'Whatever did this was not hungry', (p) => { if (c.sealed) return false; const ok = put(c, 'ribs', p, rng.range(0, 6)); litter(c, p, 3, ['bones', 'blood', 'bones'], 5); return ok; }],
    ['Tor', 'A good place to see from, and to be seen', (p) => { for (let i = 0; i < 9; i++) put(c, 'boulder', go(p, rng.range(0, 6), rng.range(0, 2.3)), rng.range(0, 6), { k: rng.range(0.8, 1.35), gap: -0.25 }); return true; }],
    ...(era ? [] : [['Abandoned rover', 'Keys in it. Nobody has driven it for years', (p: P) => { const ok = put(c, 'rover', p, rng.range(0, 6)); litter(c, p, 3, ['scrap', 'crate', 'hullplate'], 4); return ok; }], ['Lifepod', 'Empty, and opened from inside', (p: P) => { burn(c, p, 2.4); const ok = put(c, 'lifepod', p, rng.range(0, 6)); litter(c, p, 3, ['scrap', 'crate', 'scrap'], 3); return ok; }], ['Survey marker', 'Somebody means to come back', (p: P) => { const ok = put(c, 'mast', p, 0); put(c, 'crate', go(p, 1, 1.4), 0.3); return ok; }]] as [string, string, (p: P) => boolean][]),
    ...(wood ? [['Fallen giant', 'Hollow, and big enough to sleep in', (p: P) => { const a = rng.range(0, 6); let k = 0; for (let i = -1; i <= 1; i++) if (put(c, 'log', go(p, a, i * 2.5), a, { k: 1.3, gap: -0.25 })) k++; litter(c, p, 3, ['fern', 'bush', 'grass'], 4); return k > 1; }]] as [string, string, (p: P) => boolean][] : []),
    ...(c.sealed ? [] : [['Lonely grave', 'A name, and a date in a calendar no longer used', (p: P) => { const ok = put(c, 'grave', p, rng.range(-0.4, 0.4)); for (let i = 0; i < 5; i++) s.prop('rocks', ...go(p, i * 1.25, 1.1), 0, { k: 0.6 }); return ok; }], ['Hermit’s hut', 'Smoke from the roof', (p: P) => { const ok = put(c, 'hut', p, rng.range(0, 6)); around(c, 'woodpile', p, 2.8, 3.6); around(c, 'bench', p, 2.6, 3.6); around(c, 'jar', p, 2.4, 3.4); return ok; }]] as [string, string, (p: P) => boolean][]),
  ], n = rng.int(2, 3), picked = rng.shuffle(sights), at = Array.from({ length: n }, () => site(c, r, (x, y) => Math.max(0, 3 - Math.min(x, y, c.w - x, c.h - y) + r) * 2, 0.6));
  rocks(c, null, 0);
  if (t && at[0] && rng.chance(0.6)) spur(c, at[0], 1.2);
  c.after.push(() => { let k = 0; for (const p of at) while (k < picked.length) { const [name, note, make] = picked[k++]; if (make(p)) { s.mark(name, note, ...p); break; } } });
}

// ---------------------------------------------------------------- all of it

/** Whoever would be out here, if nobody said. */
const crewOf = (rng: PRNG, set: Setting): Camper => (set.land!.era ? rng.pick(['hunters', 'traders', 'hunters', 'patrol']) : urban(set) ? 'squatters' : homeHere(set) === 'sealed' ? rng.pick(['survey', 'survey', 'patrol', 'raiders', 'lost']) : rng.pick(['survey', 'patrol', 'traders', 'squatters', 'raiders', 'hunters']));

export function countryMap(set: Setting, kind: Wild, hints: Hints = {}): Scene {
  const city = urban(set), deep = city && kind !== 'battle' && kind !== 'graves';
  if (deep) set = { ...set, land: { ...set.land!, deep: true } };
  const size = hashString(`${set.seed}|size`), sky = /Giant/.test(set.land!.biome), w = city ? 42 : (sky ? 34 : 42) + (size % (sky ? 5 : 13)), h = city ? 30 : (sky ? 26 : 32) + ((size >>> 5) % (sky ? 4 : 9)), s = begin(set, w, h), { rng } = s, t = s.terrain ?? null;
  const c: Ctx = { s, set, t, rng, w, h, form: t ? formOf(rng, t, kind, hints.life) : 'plain', ways: [], rivers: [], after: [], taken: [], foe: rgb(rng.pick(['#8a4a34', '#6a6f3c', '#7a5a86', '#5a5148'])), sealed: homeHere(set) === 'sealed' || (!t && !city), much: 1, where: null };
  if (t) lay(c, kind);
  platform(set, s, 2, deep ? 'concrete' : 'paving');
  if (kind === 'camp') camp(c, hints.who ?? crewOf(rng, set)); else if (kind === 'ambush') ambush(c); else if (kind === 'landing') landing(c); else if (kind === 'battle') battle(c); else if (kind === 'dig') excavation(c); else if (kind === 'graves') graveyard(c); else if (kind === 'nest') nest(c, hints.life); else wilds(c);
  for (const f of c.after) f();
  nature(s, c.much, c.where ?? undefined);
  if (t) places(s);
  if (!city) return end(set, s, { walls: wallsOf(set, 'plain') });
  // An empty level held up by columns, or a square with streets leading off
  const [cx, cy] = c.taken[0]?.at ?? [w / 2, h / 2];
  if (kind === 'graves') { const lawn = s.add({ x: Math.max(4, Math.round(cx) - 10), y: Math.max(4, Math.round(cy) - 8), w: 20, h: 16 }, { name: '', kind: 'yard', floor: 'soil', open: 'none' }); for (let y = lawn.y; y < lawn.y + lawn.h; y++) for (let x = lawn.x; x < lawn.x + lawn.w; x++) if (!s.has(x, y)) continue; for (let i = 0; i < 80; i++) s.prop(rng.pick(['grass', 'flowers', 'grass', 'grass']), lawn.x + rng.range(0.4, lawn.w - 0.4), lawn.y + rng.range(0.4, lawn.h - 0.4), rng.range(0, 6), { k: rng.range(0.6, 1) }); }
  if (kind === 'battle') for (let i = 0; i < 3; i++) around(c, 'aircar', [w / 2, h / 2], 5, 14, () => rng.range(0, 6));
  if (deep) for (let y = 4; y < h - 2; y += 7) for (let x = 4; x < w - 2; x += 7) if (s.clear(x + 0.5, y + 0.5, 0.6)) s.stand(s.deck, 'pillar', x, y, 0, { k: 1.25 });
  dress(s, deep ? 'poor' : 'plain', kind === 'graves' ? 0.5 : 0.75, (x, y) => Math.abs(y - cy) > 2 && Math.hypot(x - cx, y - cy) > 5);
  if (deep) for (const x of [7, 21, 35]) s.prop('duct', x, h / 2, 0, { h });
  for (const p of s.props) p.kind = INDOORS[p.kind] ?? p.kind;
  return endCity(set, s, { walls: wallsOf(set, 'plain') }, { left: 4, right: 4, top: 4, bottom: 4 }, { rows: [[Math.round(cy) - 2, Math.round(cy) + 2]] });
}
