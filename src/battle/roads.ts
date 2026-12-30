import type { PRNG } from '../sim/prng';
import { along, type Terrain, type Track } from './ground';
import { cellOf } from './scene';
import type { Side, Site } from './site';
import type { Box } from './urban';

/**
 * The ways through a settlement on open ground, and the plots along them. Roads come first, from wherever they come;
 * every house then looks for the best place that is left.
 */

export type P = [number, number];
export interface Way extends Track { kind: 'road' | 'path' }

const unit = ([x, y]: P): P => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
const IN: P[] = [[0, 1], [-1, 0], [0, -1], [1, 0]];
export const OUT: P[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** A smooth line from one point to another, leaving and arriving in the directions given. */
function curve(a: P, u: P, b: P, v: P, n: number, pull = 0.9): P[] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) * pull;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, t2 = t * t, t3 = t2 * t, p = 2 * t3 - 3 * t2 + 1, q = t3 - 2 * t2 + t, r = 3 * t2 - 2 * t3, s = t3 - t2;
    return [0, 1].map((k) => p * a[k] + q * d * u[k] + r * b[k] + s * d * v[k]) as P;
  });
}
const onEdge = (rng: PRNG, side: Side, w: number, h: number, k = rng.range(0.2, 0.8)): P => (side === 0 ? [w * k, -3] : side === 2 ? [w * k, h + 3] : side === 1 ? [w + 3, h * k] : [-3, h * k]);
/** Points along a line at even distances, with the way it runs there. */
export function paced(points: P[], every: number, from = every / 2): { at: P; dir: P }[] {
  const out: { at: P; dir: P }[] = [];
  let next = from, gone = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dir = unit([b[0] - a[0], b[1] - a[1]]);
    for (; next <= gone + len; next += every) out.push({ at: [a[0] + dir[0] * (next - gone), a[1] + dir[1] * (next - gone)], dir });
    gone += len;
  }
  return out;
}
/** The point of any of these ways that is closest. */
export const nearest = (ways: Track[], [x, y]: P): P => ways.flatMap((k) => paced(k.points, 1, 0)).reduce((a, b) => (Math.hypot(a.at[0] - x, a.at[1] - y) <= Math.hypot(b.at[0] - x, b.at[1] - y) ? a : b)).at;
const apart = (p: P, ways: Way[]) => Math.min(...ways.flatMap((k) => paced(k.points, 1.5, 0).map(({ at }) => Math.hypot(at[0] - p[0], at[1] - p[1]))));

export interface Net { ways: Way[]; /** Where the first of them is at its middle */ hub: P; /** The side the main road comes in by */ from: Side }

/** Roads laid out with a ruler, or worn in by whoever walked there first. */
export function network(rng: PRNG, w: number, h: number, o: { planned: boolean; branches: number; kind: Way['kind']; width: number; gate?: boolean }): Net {
  const hub: P = [Math.round(w * rng.range(0.34, 0.66)), Math.round(h * rng.range(0.36, 0.64))], ways: Way[] = [], side = (width: number): Pick<Way, 'kind' | 'width'> => ({ kind: o.kind, width });
  if (o.planned) {
    const tall = rng.chance(0.35), [len, across] = tall ? [h, w] : [w, h], [mid, line] = tall ? [hub[1], hub[0]] : hub, at = (a: number, b: number): P => (tall ? [b, a] : [a, b]), turned = rng.chance(0.5);
    ways.push({ ...side(o.width), points: turned ? [at(len + 3, line), at(-3, line)] : [at(-3, line), at(len + 3, line)] });
    // A second street beside the first, if there is room for houses on both sides of it
    const twin = o.branches > 0 && rng.chance(0.45) ? [line - rng.int(14, 17), line + rng.int(14, 17)].filter((v) => v > 9 && v < across - 9) : [], other = twin.length ? rng.pick(twin) : null, crossings: number[] = [];
    if (other !== null) { const stop = rng.chance(0.4) ? rng.int(Math.round(len * 0.6), len - 8) : len + 3; ways.push({ ...side(Math.max(2, o.width - 1)), points: turned ? [at(len - Math.min(len, stop) - (stop > len ? 3 : 0), other), at(len + 3, other)] : [at(-3, other), at(stop, other)] }); }
    for (let i = 0; i < o.branches; i++) {
      let v = 0, ok = false;
      for (let k = 0; k < 20 && !ok; k++) { v = i ? rng.int(9, len - 9) : mid; ok = crossings.every((c) => Math.abs(c - v) >= 13); }
      if (!ok) continue;
      crossings.push(v);
      const ends = rng.pick([[-3, across + 3], [line, across + 3], [-3, line], [line, across - rng.int(6, 10)], [rng.int(6, 10), line]]), reach = other === null || i ? ends : [Math.min(ends[0], line, other), Math.max(ends[1], line, other)];
      if (Math.abs(reach[1] - reach[0]) > 9) ways.push({ ...side(Math.max(2, o.width - rng.int(0, 1))), points: [at(v, reach[0]), at(v, reach[1])] });
    }
    return { ways, hub, from: tall ? (turned ? 2 : 0) : turned ? 1 : 3 };
  }
  const from = rng.int(0, 3) as Side, to = ((from + (rng.chance(0.55) ? 2 : rng.pick([1, 3]))) % 4) as Side, a = onEdge(rng, from, w, h), b = onEdge(rng, to, w, h), lean = rng.range(-0.55, 0.55), [dx, dy] = unit([b[0] - a[0], b[1] - a[1]]), through: P = [dx * Math.cos(lean) - dy * Math.sin(lean), dx * Math.sin(lean) + dy * Math.cos(lean)];
  // It comes in straight, so that there can be a gate across it
  const start: P[] = o.gate ? [a, [a[0] + IN[from][0] * 10, a[1] + IN[from][1] * 10]] : [a];
  ways.push({ ...side(o.width), points: [...start.slice(0, -1), ...curve(start.at(-1)!, IN[from], hub, through, 5), ...curve(hub, through, b, OUT[to], 5).slice(1)] });
  const joints: P[] = [], used = new Set([from, to]);
  for (let i = 0, tries = 0; i < o.branches && tries < 40; tries++) {
    const main = ways[tries % 3 === 2 ? rng.int(0, ways.length - 1) : 0], spots = paced(main.points, 2).filter(({ at: [x, y] }) => x > 8 && y > 8 && x < w - 8 && y < h - 8);
    if (!spots.length) break;
    const { at, dir } = !i && tries < 4 ? spots.reduce((p, q) => (Math.hypot(p.at[0] - hub[0], p.at[1] - hub[1]) <= Math.hypot(q.at[0] - hub[0], q.at[1] - hub[1]) ? p : q)) : rng.pick(spots);
    if (joints.some((j) => Math.hypot(j[0] - at[0], j[1] - at[1]) < 12)) continue;
    const s = rng.chance(0.5) ? 1 : -1, turn = rng.range(-0.35, 0.35), n: P = [-dir[1] * s, dir[0] * s], go: P = [n[0] * Math.cos(turn) - n[1] * Math.sin(turn), n[0] * Math.sin(turn) + n[1] * Math.cos(turn)];
    let points: P[];
    if (rng.chance(0.3)) { const far = rng.range(12, 19), end: P = [at[0] + go[0] * far, at[1] + go[1] * far]; if (end[0] < 5 || end[1] < 5 || end[0] > w - 5 || end[1] > h - 5) continue; points = curve(at, n, end, go, 3, 0.7); }
    else {
      const to2 = (Math.abs(go[0]) * h > Math.abs(go[1]) * w ? (go[0] > 0 ? 1 : 3) : go[1] > 0 ? 2 : 0) as Side;
      if (used.has(to2) && tries < 20) continue;
      points = curve(at, n, onEdge(rng, to2, w, h), OUT[to2], 5, 0.8); used.add(to2);
    }
    // Two roads side by side make no sense, and leave no room for anything between them
    if (paced(points, 2, 8).some(({ at: p }) => apart(p, ways) < 7)) continue;
    joints.push(at); ways.push({ ...side(Math.max(1.8, o.width - rng.range(0.4, 1.4))), points }); i++;
  }
  return { ways, hub, from };
}

/** A river past the middle of a place, but never through it. */
export function riverBy(rng: PRNG, w: number, h: number, hub: P): Track {
  const from = rng.int(0, 3) as Side, to = ((from + (rng.chance(0.7) ? 2 : 1)) % 4) as Side, a = onEdge(rng, from, w, h), b = onEdge(rng, to, w, h), [dx, dy] = unit([b[0] - a[0], b[1] - a[1]]), side = (hub[0] - a[0]) * -dy + (hub[1] - a[1]) * dx > 0 ? -1 : 1, off = rng.range(11, 15), mid: P = [hub[0] - dy * side * off, hub[1] + dx * side * off];
  return { kind: 'river', width: rng.range(2.8, 4.4), points: [...curve(a, IN[from], mid, [dx, dy], 4), ...curve(mid, [dx, dy], b, OUT[to], 4).slice(1)] };
}

// ---------------------------------------------------------------- plots

export interface Plot extends Box { side: Side }
export const hits = (a: Box, b: Box, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Everything that decides where a house can go: how far each square is from a street, and from water. */
export class Plots {
  readonly near: Float32Array;
  readonly wet: Float32Array | null = null;
  readonly bad: Float32Array;
  readonly taken: Box[] = [];

  constructor(readonly s: Site, readonly ways: Track[], readonly middle: P, rivers: Track[] = [], squares: Box[] = [], poor: (x: number, y: number) => number = () => 0) {
    const { w, h } = s, seed = s.terrain?.seed ?? 0, field = (f: (x: number, y: number) => number) => { const out = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[cellOf(s, x, y)] = f(x + 0.5, y + 0.5); return out; };
    this.near = field((x, y) => Math.min(...ways.map((k) => along(k, x, y, seed) - k.width / 2), ...squares.map((b) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) - 0.5)));
    if (rivers.length) this.wet = field((x, y) => Math.min(...rivers.map((k) => along(k, x, y, seed) - k.width)));
    this.bad = field(poor);
  }
  private rim(f: Float32Array, b: Box) { let m = 1e9; for (let x = b.x; x < b.x + b.w; x++) m = Math.min(m, f[cellOf(this.s, x, b.y)], f[cellOf(this.s, x, b.y + b.h - 1)]); for (let y = b.y; y < b.y + b.h; y++) m = Math.min(m, f[cellOf(this.s, b.x, y)], f[cellOf(this.s, b.x + b.w - 1, y)]); return m; }
  /** The best place left for a house of this size: beside a street if there is one free, and close to its neighbors. */
  find(p: number, q: number, o: { back: number; far: number; gap: number; center?: number; loose?: number }): Plot | null {
    const { s, taken, middle } = this, { w, h } = s;
    let best: Plot | null = null, least = 1e9;
    for (const [a, b] of p === q ? [[p, q]] : [[p, q], [q, p]]) for (let y = 2; y <= h - 2 - b; y++) for (let x = 2; x <= w - 2 - a; x++) {
      const box = { x, y, w: a, h: b };
      let gap = 14;
      for (const t of taken) { const g = Math.max(t.x - x - a, x - t.x - t.w, t.y - y - b, y - t.y - t.h); if (g < gap) gap = g; if (g < o.gap) break; }
      if (gap < o.gap) continue;
      const m = this.rim(this.near, box);
      if (m < Math.min(1, o.back) || m > o.far || (this.wet && this.rim(this.wet, box) < 0.8)) continue;
      const outs = OUT.map(([u, v]) => { const i = Math.floor(x + a / 2 + u * (a / 2 + 1)), j = Math.floor(y + b / 2 + v * (b / 2 + 1)); return s.has(i, j) ? this.near[cellOf(s, i, j)] : 99; }), side = outs.indexOf(Math.min(...outs)) as Side;
      // The long side goes to the street
      const bad = this.bad[cellOf(s, x, y)] + this.bad[cellOf(s, x + a - 1, y)] + this.bad[cellOf(s, x, y + b - 1)] + this.bad[cellOf(s, x + a - 1, y + b - 1)] + this.bad[cellOf(s, x + (a >> 1), y + (b >> 1))];
      if (bad >= 9) continue;
      const score = Math.abs(m - o.back) * 1.1 + gap * 0.28 + Math.hypot(x + a / 2 - middle[0], y + b / 2 - middle[1]) * (o.center ?? 0.07) + (a === b || (side % 2 ? b > a : a > b) ? 0 : 1.6) + bad * 1.5 + s.rng.next() * (o.loose ?? 1.6);
      if (score < least) [least, best] = [score, { ...box, side }];
    }
    if (best) taken.push(best);
    return best;
  }
  /** The way from a door to the nearest street, around nothing and through nobody. */
  path(x: number, y: number, side: Side): P[] | null {
    const { s } = this, a: P = [x + OUT[side][0] * 1.4, y + OUT[side][1] * 1.4], open = (b: P) => { for (let k = 0, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2); k <= n; k++) { const u = a[0] + ((b[0] - a[0]) * k) / n, v = a[1] + ((b[1] - a[1]) * k) / n, i = Math.floor(u), j = Math.floor(v); if (this.taken.some((t) => u > t.x - 0.4 && v > t.y - 0.4 && u < t.x + t.w + 0.4 && v < t.y + t.h + 0.4) || (this.wet && s.has(i, j) && this.wet[cellOf(s, i, j)] < 0)) return false; } return true; };
    const ends: [number, P][] = [];
    for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (this.near[cellOf(s, i, j)] <= 0) ends.push([Math.hypot(i + 0.5 - a[0], j + 0.5 - a[1]), [i + 0.5, j + 0.5]]);
    const end = ends.sort((p, q) => p[0] - q[0]).slice(0, 160).find(([, p]) => open(p));
    if (!end) return null;
    for (let k = 0, n = Math.ceil(end[0] * 2); k <= n; k++) { const i = Math.floor(a[0] + ((end[1][0] - a[0]) * k) / Math.max(1, n)), j = Math.floor(a[1] + ((end[1][1] - a[1]) * k) / Math.max(1, n)); if (s.has(i, j)) s.keep[cellOf(s, i, j)] = 1; }
    return [[x, y], a, end[1]];
  }
}
/** How little a square of land is worth building on as it lies. */
export const rawLand = (t: Terrain, lie: (t: Terrain, x: number, y: number) => { deep: number; crag: number }) => (x: number, y: number) => { const l = lie(t, x, y); return (l.deep > -0.25 ? 1 : 0) + (l.crag > 0.25 ? 1 : 0); };
