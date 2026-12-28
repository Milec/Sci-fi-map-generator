import { blend } from '../../sim/species';
import type { PRNG } from '../../sim/prng';
import { clamp, clouds, linear, mix, noise, shade, step, tint } from './grain';
import type { Head } from './parts';
import { both, ember } from './parts';
import type { Material, V3 } from './solid';
import { apply, Part, Scene, turn } from './solid';
import type { Glow } from './studio';

/** Shoulders, clothes, and the marks of office. */

export type Garb = 'crown' | 'uniform' | 'civic' | 'corporate' | 'clergy' | 'gestalt' | 'noble' | 'plain';

const GOLD: V3 = [0.78, 0.5, 0.16], IVORY: V3 = [0.68, 0.64, 0.56];
const gold: Material = { rough: 0.27, shine: 1, metal: true, bump: (x, y, z) => clouds(x * 0.5, y * 0.5, z * 0.5) * 0.45, color(p, out) { const n = noise(p[0] * 0.4, p[1] * 0.4, p[2] * 0.4), k = (0.7 + n * 0.45) * (0.45 + 0.55 * p[6]); out[0] = GOLD[0] * k; out[1] = GOLD[1] * k; out[2] = GOLD[2] * k; } };
const jewel = (color: string): Material => { const c = linear(color); return { rough: 0.07, shine: 1.9, soft: 0.8, under: c, color(p, out) { const t = clamp(p[5]); for (let i = 0; i < 3; i++) out[i] = c[i] * (0.5 + (1 - t) * 0.9) + 0.01; out[3] = 0.12; } }; };

type Paint = (p: Float64Array, out: Float64Array) => void;
/** Something sewn onto a garment: how far a point is outside it (negative within), its color, and how thick it lies. */
interface Layer { edge: (x: number, y: number) => number; color: V3; high?: number; paint?: Paint; rough?: number }
interface Weave { rough?: number; shine?: number; fold?: number; paint?: Paint; layers?: Layer[] }
/** Woven cloth that hangs in folds from the shoulders. */
function cloth(color: string | V3, { rough = 0.9, shine = 0.16, fold = 1, paint, layers = [] }: Weave = {}): Material {
  const c = typeof color === 'string' ? linear(color) : color;
  const drape = (x: number, y: number, z: number) => { const a = Math.atan2(x, -y - 28), r = Math.hypot(x, y + 28); return noise(a * 6 + 3, r * 0.018, z * 0.01) * 5.5 + noise(a * 13, r * 0.03, 4) * 1.5 + noise(x * 0.045, y * 0.045, z * 0.045) * 2.5; };
  return {
    rough, shine, soft: 0.12, under: c,
    bump(x, y, z) {
      let h = (fold ? drape(x, y, z) * fold : 0) + noise(x * 2.3, y * 2.3, z * 2.3) * 0.12;
      if (z > -22) for (const l of layers) h += (l.high ?? 1) * step(0.6, -0.6, l.edge(x, y));
      return h;
    },
    color(p, out) {
      const n = clouds(p[0] * 0.09, p[1] * 0.09, p[2] * 0.09), thread = 0.92 + noise(p[0] * 2.6, p[1] * 2.6, p[2] * 2.6) * 0.16;
      for (let i = 0; i < 3; i++) out[i] = c[i] * (0.74 + n * 0.45);
      paint?.(p, out);
      if (p[2] > -22) for (const l of layers) {
        const d = l.edge(p[0], p[1]);
        if (d > 0.5) { if ((l.high ?? 1) > 0) shade(out, 1 - 0.5 * Math.exp(-d / 2.2)); continue; }
        const t = step(0.4, -0.4, d);
        tint(out, l.color, t);
        if (l.rough) out[4] = mix(out[4], l.rough / rough, t);
        if (t > 0.5) l.paint?.(p, out);
      }
      shade(out, thread);
    },
  };
}
/** Distance to a band that runs through these points, `wide` to either side. */
const band = (points: [number, number][], wide: number | ((t: number) => number)) => (x: number, y: number) => {
  let best = 1e9;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = points[i], bx = points[i + 1][0] - ax, by = points[i + 1][1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by));
    best = Math.min(best, Math.hypot(x - ax - bx * t, y - ay - by * t) - (typeof wide === 'number' ? wide : wide((i + t) / (points.length - 1))));
  }
  return best;
};
/** The same on both sides. */
const mirror = (f: (x: number, y: number) => number) => (x: number, y: number) => f(Math.abs(x), y);
/** Within a V that opens from a low point up to the neck. */
const opening = (low: number, high: number, wide: number) => (x: number, y: number) => y < low - 4 ? 9 : (Math.abs(x) - ((y - low) / (high - low)) * wide) * 0.85;
const fur: Material = {
  rough: 0.95, shine: 0.08, soft: 0.6, under: IVORY, bump: (x, y, z) => noise(x * 0.8, y * 0.42, z * 0.8) * 1.5 + noise(x * 2, y * 1.1, z * 2) * 0.8,
  color(p, out) {
    const n = noise(p[0] * 0.9, p[1] * 0.45, p[2] * 0.9);
    for (let i = 0; i < 3; i++) out[i] = IVORY[i] * (0.75 + n * 0.45);
    // The black tail tips of ermine
    const u = p[0] / 13, v = p[1] / 14 + (Math.floor(u) & 1) * 0.5, du = (u - Math.floor(u) - 0.5) * 13, dv = (v - Math.floor(v) - 0.5) * 14;
    tint(out, [0.012, 0.011, 0.014], 1 - step(0.7, 1.15, Math.hypot(du / 1.7, dv / 4) + (n - 0.5) * 0.5));
  },
};

export interface Dressed { parts: Part[]; glows: Glow[]; }

export function dress(garb: Garb, head: Head, color: string, build: number, rng: PRNG, frame: { slope: boolean; child: boolean; width: number }): Dressed {
  const n = head.neck.r, nz = head.neck.z, half = Math.max(n + 16, (45 + build * 15) * frame.width) * (frame.child ? 0.76 : 1), top = frame.slope ? -80 : -75, parts: Part[] = [], glows: Glow[] = [];
  const main = linear(color), sum = main[0] + main[1] + main[2], deepHex = blend(color, '#0a0d16', sum > 0.9 ? 0.5 : 0.32), paleHex = blend(color, '#ffffff', 0.4);
  const torso = (m: Material, grow = 0) => {
    const b = new Part(m, false, 14), r = 13.5 + build * 4 + grow, drop = frame.slope ? 9 : 2;
    b.ball([0, -122, -8], [half * 0.94 + grow, 52, 29 + build * 6 + grow]);
    b.limb([-half * 0.8, top - 8 - drop, -15], [half * 0.8, top - 8 - drop, -15], 15 + grow, 15 + grow);
    both((s) => {
      b.limb([s * half * 0.93, top - 11 - drop, -15], [s * (half + 9), -160, -16], r, r - 1, { melt: 12 });
      b.limb([s * n * 0.55, top + 15, nz - 2], [s * half * 0.8, top - 2 - drop, -15], 8 + grow, 11 + grow, { melt: 13 });
    });
    b.limb([0, top + 11, nz], [0, top - 12, -13], n + 3 + grow, n + 9 + grow, { melt: 9 });
    return b;
  };
  const place = (b: Part) => { const scene = new Scene([b], { turn: [0, 0, 0], pivot: [0, 0, 0] }); return (x: number, y: number, up = 0): V3 => [x, y, scene.front(x, y) + up]; };
  /** A strip laid along points on the chest. */
  const strip = (part: Part, on: ReturnType<typeof place>, points: [number, number][], r: (t: number) => number, up = 0, flat = 0.4, fine = 5) => {
    const at = (t: number): V3 => { const k = Math.min(points.length - 2, Math.floor(t * (points.length - 1))), f = t * (points.length - 1) - k, [a, b] = [points[k], points[k + 1]]; return on(mix(a[0], b[0], f), mix(a[1], b[1], f), up); }, m = fine * (points.length - 1);
    for (let i = 0; i < m; i++) part.limb(at(i / m), at((i + 1) / m), r(i / m), r((i + 1) / m), { flat, melt: 1.2 });
    return part;
  };

  if (garb === 'gestalt') {
    // Nothing is worn; the body carries the links that join it to the rest
    const lit = linear(paleHex), y0 = -97, lines = (x: number, y: number) => {
      const dx = Math.abs(x), dy = y - y0, r = Math.hypot(dx, dy), a = Math.atan2(dx, dy), i = Math.round(a / 0.42), end = 26 + ((i * 7) % 5) * 7;
      const spoke = r > 13 && r < end ? Math.abs(a - i * 0.42) * r - 0.75 : 9, dot = Math.hypot(dx - Math.sin(i * 0.42) * end, dy - Math.cos(i * 0.42) * end) - 2, arc = Math.abs(r - 13) - 0.8;
      return Math.min(spoke, dot, arc);
    };
    const b = torso({ ...head.hide, color(p, out) { head.hide.color(p, out); if (p[2] > -14) { const d = lines(p[0], p[1]), t = 1 - step(-0.4, 0.5, d); shade(out, 1 - 0.4 * Math.exp(-Math.max(0, d) / 1.6)); tint(out, lit, t); out[3] = Math.max(out[3], t * 0.8); } } }), on = place(b), c = on(0, y0);
    const link = new Part({ rough: 0.3, shine: 0.9, metal: true, color(_, out) { out[0] = 0.2; out[1] = 0.21; out[2] = 0.24; } }, false).ring([0, y0, c[2] + 0.6], 8.6, 8.6, 1.9, { turn: [82, 0, 0] }), core = new Part(ember(paleHex, [0, y0, 0], 7, 0.95), false).ball([0, y0, c[2]], [7, 7, 3]);
    glows.push({ at: [0, y0, 0], r: 15, color: paleHex, power: 0.6 });
    parts.push(b, link, core);
  } else if (garb === 'crown' || garb === 'noble') {
    const royal = garb === 'crown', damask: Paint = (p, out) => { const u = Math.abs(((p[0] / 15) % 1 + 1) % 1 - 0.5) * 2, v = Math.abs((((p[1] + (Math.floor(p[0] / 15) & 1) * 9) / 18) % 1 + 1) % 1 - 0.5) * 2, d = Math.abs(Math.hypot(u - 0.5, v - 0.5) - 0.32); tint(out, [out[0] * 1.8 + 0.03, out[1] * 1.6 + 0.02, out[2] * 1.4 + 0.01], (1 - step(0.05, 0.12, d)) * 0.55); if (1 - step(0.05, 0.12, d) > 0.3) out[4] = 0.55; };
    const goldPaint: Paint = (_, out) => { out[4] = 0.5; }, edging: Layer[] = royal ? [] : [{ edge: mirror(band([[n * 0.7, top + 14], [6, top - 14], [5, -140]], 1.5)), color: GOLD, high: 0.8, paint: goldPaint }, { edge: band([[-half * 0.8, top + 12], [-half * 0.3, top - 16], [half * 0.2, -140]], 5.4), color: linear(blend(color, '#f0e8d0', 0.35)), high: 1 }, { edge: (x, y) => Math.abs(band([[-half * 0.8, top + 12], [-half * 0.3, top - 16], [half * 0.2, -140]], 4.4)(x, y)) - 0.5, color: GOLD, high: 0.3, paint: goldPaint }];
    const b = torso(cloth(royal ? blend(color, '#3a0610', 0.35) : deepHex, { rough: 0.7, shine: 0.3, paint: damask, layers: edging })), on = place(b), g = new Part(gold, false, 0.4);
    parts.push(b, g);
    if (royal) {
      const f = new Part(fur, false, 6);
      both((s) => { strip(f, on, [[s * half * 0.98, top - 2], [s * half * 0.66, top + 5], [s * half * 0.36, top - 8], [s * 9, -112]], (t) => 12.5 - t * 3, 1, 0.75, 4); f.limb([s * (n + 3), top + 13, nz - 4], [s * half * 0.6, top + 9, -20], 9, 11); });
      f.tube([0, top + 10, nz - 2], n + 6, n + 4, 3, 4, { melt: 6, turn: [12, 0, 0] });
      parts.push(f);
      const o = place(f), over = (x: number, y: number) => { const a = o(x, y)[2], c = on(x, y)[2]; return Math.max(a, c); };
      // A chain of office
      for (let i = -8; i <= 8; i++) { const t = i / 8, x = t * half * 0.52, y = -101 + t * t * 27, z = over(x, y) + 0.6; if (i % 2) g.ball([x, y, z], 1.8); else g.ring([x, y, z], 2.7, 2.7, 0.9, { turn: [78, 0, 0] }); }
      const z = over(0, -104); g.ball([0, -104.5, z + 1.5], [6, 6, 2.2]); parts.push(new Part(jewel(color), false).ball([0, -104.5, z + 3], [3.6, 3.6, 2]));
    } else {
      // A stiff open collar, edged in gold
      const col = new Part(cloth(blend(color, '#0a0d16', 0.62), { fold: 0.2, rough: 0.6 }), false);
      col.tube([0, top + 21, nz + 1], n + 5, n + 4, 9.5, 1, { flare: 0.3, turn: [-10, 0, 0] }).ball([0, top + 21, nz + n + 12], [n * 0.5, 34, 20], { cut: true, melt: 1 });
      const e = new Part(gold, false).ring([0, top + 30.5, nz - 0.6], n + 7.9, n + 6.9, 1.25, { turn: [-10, 0, 0] }).ball([0, top + 21, nz + n + 12], [n * 0.5, 34, 20], { cut: true, melt: 0.5 });
      if (!head.ruff) parts.push(col, e);
      for (let i = 0; i < 4; i++) g.ball(on(0, top - 15 - i * 8, 0.4), 1.7);
      const at = on(-half * 0.42, top - 11, 1); g.ball(at, [5.6, 5.6, 2]); parts.push(new Part(jewel(paleHex), false).ball([at[0], at[1], at[2] + 1.6], [3.3, 3.3, 1.8]));
    }
  } else if (garb === 'uniform') {
    const b = torso(cloth(deepHex, { fold: 0.5, layers: [{ edge: (x) => Math.max(-x - 1, x - 14), color: linear(deepHex), high: 0.7 }] })), on = place(b), g = new Part(gold, false, 0.3), darkC = blend(color, '#06080e', 0.78);
    const col = new Part(cloth(darkC, { fold: 0.1 }), false).tube([0, top + 17, nz + 1.5], n + 3.4, n + 3, 7.5, 1.2, { flare: 0.12, turn: [-8, 0, 0] });
    col.limb([0, top + 28, nz + n + 6], [0, top + 6, nz + n + 8], 1.6, 2.6, { cut: true, melt: 1 });
    const trim = new Part(gold, false, 0.3);
    trim.ring([0, top + 25, nz + 0.6], n + 4.6, n + 4.2, 0.8, { turn: [-8, 0, 0] }).limb([0, top + 30, nz + n + 6], [0, top + 6, nz + n + 8], 1.8, 2.8, { cut: true, melt: 0.6 });
    both((s) => {
      trim.ball(place(col)(s * (n * 0.5), top + 16, 0.3), [2.6, 2.6, 1.2]);
      const boards = new Part(cloth(darkC, { fold: 0.05 }), false);
      const c: V3 = [s * half * 0.74, top + 9.5, -11];
      boards.box(c, [half * 0.24, 1.8, 8], 1.5, { turn: [6, s * 4, s * -17] }); parts.push(boards);
      g.box([c[0] + s * 1, c[1] + 0.6, c[2] + 8], [half * 0.23, 1.1, 0.8], 0.5, { turn: [0, s * 4, s * -17] });
      for (let i = 0; i < 8; i++) { const a = -0.6 + i * 0.28, x = c[0] + s * half * 0.24, y = c[1] - half * 0.075; g.limb([x + s * 1, y, c[2] + Math.sin(a) * 9], [x + s * 5, y - 9, c[2] + Math.sin(a) * 11 + 1], 1.5, 1.1); }
      for (let i = 0; i < 3; i++) g.ball([c[0] + s * (i - 1) * 6, c[1] + 2.6 - (i - 1) * 1.6, c[2]], [1.8, 1.2, 1.8]);
      for (let i = 0; i < 4; i++) g.ball(on(s === 1 ? 10.5 : -5, top - 4 - i * 10.5, 0.3), 1.8);
    });
    // Braid from the shoulder, and rows of ribbons
    for (const [d, r] of [[0, 1.4], [5, 1.2]]) strip(g, on, [[-half * 0.66, top + 4], [-half * 0.5, top - 20 - d], [-half * 0.2, top - 15 - d], [-9, top - 3]], () => r, 0.6, 1, 4);
    const rows = rng.int(1, 3), hues = ['#b23838', '#d8b848', '#3d78b8', '#4a9460', '#e4dfd2', '#6a4a90'];
    for (let r = 0; r < rows; r++) for (let i = 0; i < 4; i++) { const h1 = linear(rng.pick(hues)), h2 = linear(rng.pick(hues)), x = half * 0.34 + i * 5.6, at = on(x, top - 14 - r * 4.6, 0.4); parts.push(new Part({ rough: 0.8, shine: 0.2, color(p, out) { const c = Math.abs(p[0] - x) < 1 ? h2 : h1; out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; } }, false).box(at, [2.6, 2, 1], 0.3)); }
    parts.push(b, g);
    if (!head.ruff) parts.push(col, trim);
  } else if (garb === 'corporate') {
    const v = -114, lapel: [number, number][] = [[n * 0.72, top + 18], [n * 0.7 + 1, top - 6], [3, v]], cutC = linear(blend(deepHex, '#14171f', 0.55)), dark = linear(blend(deepHex, '#10131a', 0.7));
    const b = torso(cloth(cutC, { fold: 0.45, shine: 0.2, paint: (p, out) => { if (Math.abs((p[0] % 5 + 5) % 5 - 2.5) < 0.2) shade(out, 1.35); }, layers: [
      { edge: opening(v, top + 14, n * 0.72), color: [0.6, 0.62, 0.66], high: -1.4 },
      // The lapels are notched halfway up
      { edge: mirror((x, y) => Math.max(band(lapel, (t) => 2.5 + Math.sin(Math.min(1, t * 1.15) * 3.1) * 7.5)(x, y), 1.1 - Math.abs(y - (top - 3) - (x - n * 0.7) * 0.5) + (x < n * 0.7 ? 9 : 0) * -1)), color: dark, high: 1.5 },
    ] })), on = place(b), shirt = new Part(cloth([0.62, 0.64, 0.68], { fold: 0 }), false, 0.8);
    both((s) => shirt.limb([s * (n * 0.8), top + 21, nz + n * 0.62], [s * 5.5, top + 8, nz + n + 5.5], 5.4, 1, { flat: 0.24, face: [s * 0.6, 0.35, 1] }));
    shirt.tube([0, top + 18, nz + 1], n + 2, n + 2, 6.5, 0.9, { flare: 0.08, turn: [-8, 0, 0] });
    const stripes = rng.int(0, 2), tieC = linear(blend(color, '#ffffff', 0.08)), tie = new Part({ rough: 0.42, shine: 0.55, bump: (x, y) => Math.sin((x + y) * 4) * 0.04, color(p, out) { const k = stripes === 1 ? (Math.sin((p[0] + p[1]) * 0.9) > 0.4 ? 0.35 : 1) : stripes === 2 ? (Math.hypot((p[0] % 4 + 4) % 4 - 2, (p[1] % 4 + 4) % 4 - 2) < 0.7 ? 2 : 0.8) : 0.9; for (let i = 0; i < 3; i++) out[i] = tieC[i] * k; } }, false, 0.8);
    const knot = on(0, top + 5, 1.6); knot[2] < nz + n + 4 && (tie.ball([0, top + 5, nz + n + 5], [4, 4.4, 3]), 0); tie.ball(knot, [4, 4.4, 3]);
    strip(tie, on, [[0, top + 1], [0, top - 20], [0, -122]], (t) => 3 + t * 4, 1, 0.34, 5);
    const pin = on(half * 0.44, top - 12, 1.4); if (!head.ruff) parts.push(shirt);
    parts.push(b, tie, new Part(ember(paleHex, pin, 2.4, 0.7), false).ball(pin, [2.2, 2.2, 1]), new Part(gold, false).box(on(0, top - 17, 3.4), [5, 0.9, 0.7], 0.4));
  } else if (garb === 'clergy') {
    const stole = mirror(band([[n + 12, top + 24], [n * 0.7 + 6, top - 8], [15, top - 22], [14, -140]], 7)), cowlC = linear(blend(color, '#0a0d16', 0.4));
    const b = torso(cloth(blend(color, '#e8e0d0', 0.12), { fold: 1.1, layers: [
      { edge: (x, y) => Math.hypot(x, (y - top - 16) * 1.05) - n - 15 - Math.sin(Math.atan2(x, -y) * 5) * 0.8, color: cowlC, high: 2 },
      { edge: stole, color: IVORY, high: 1.6, paint: (p, out) => { const u = Math.abs((p[1] % 17 + 17) % 17 - 8.5); if (u < 1 || (u > 5 && u < 5.7)) { tint(out, GOLD, 0.8); out[4] = 0.5; } } },
      { edge: (x, y) => Math.abs(stole(x, y) + 1) - 0.6, color: GOLD, high: 0.4, paint: (_, out) => { out[4] = 0.5; } },
    ] })), on = place(b), g = new Part(gold, false, 0.4), cowl = new Part(cloth(cowlC, { fold: 0.25 }), false, 4);
    if (!head.ruff) cowl.tube([0, top + 16, nz + 1.5], n + 3.5, n + 3.5, 5.5, 2, { flare: 0.15, turn: [-6, 0, 0] });
    const at = on(0, top - 22, 2); g.ring(at, 7.4, 7.4, 1.4, { turn: [84, 0, 0] }).ball(at, [2.4, 2.4, 1.6]); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.limb([at[0] + Math.cos(a) * 8.5, at[1] + Math.sin(a) * 8.5, at[2]], [at[0] + Math.cos(a) * (i % 2 ? 11 : 13.4), at[1] + Math.sin(a) * (i % 2 ? 11 : 13.4), at[2]], 1.1, 0.35); }
    for (let i = 1; i < 11; i++) both((s) => g.ball(on(s * i * 1.7, top - 13 + i * i * 0.17, 0.5), 0.9));
    parts.push(b, cowl, g);
  } else if (garb === 'civic') {
    const v = -112, sash: [number, number][] = [[half * 0.8, top + 14], [half * 0.45, top - 14], [-half * 0.12, -140]], trimC = linear(blend(color, '#ffffff', 0.22)), pale = linear(blend(color, '#f0e8d0', 0.5));
    // The robe folds over itself, with a sash across it
    const b = torso(cloth(deepHex, { fold: 0.9, layers: [
      { edge: opening(v, top + 14, n * 0.66), color: [IVORY[0] * 0.85, IVORY[1] * 0.85, IVORY[2] * 0.85], high: -1.2 },
      { edge: mirror(band([[n * 0.68, top + 16], [2, v], [2, v - 3]], 3.6)), color: trimC, high: 1 },
      { edge: band([[-3, v + 4], [half * 0.35, -145]], 3.6), color: trimC, high: 1 },
      { edge: band(sash, 8.5), color: pale, high: 1.8, paint: (p, out) => { const d = Math.abs(band(sash, 0)(p[0], p[1])); if (Math.abs(d - 5.6) < 0.7) { tint(out, linear(deepHex), 0.8); } } },
    ] })), on = place(b);
    const at = on(half * 0.42, top - 16, 1.2); parts.push(b, new Part(gold, false).ball(at, [5, 5, 1.8]).ring(at, 5, 5, 0.9, { turn: [84, 0, 0] }), new Part(jewel(color), false).ball([at[0], at[1], at[2] + 1.4], [2.4, 2.4, 1.3]));
  } else {
    const drab = blend(blend(color, '#6a6258', 0.62), '#1a1c22', 0.25), kind = rng.int(0, 2);
    const b = torso(cloth(drab, { layers: kind === 1 ? [{ edge: (x) => Math.abs(x) - 1.5, color: [0.05, 0.05, 0.055], high: -0.6 }, { edge: band([[-half * 0.8, top + 14], [-half * 0.2, top - 16], [half * 0.4, -140]], 4.4), color: linear(blend(drab, '#0c0e14', 0.5)), high: 1.6 }] : kind === 2 ? [{ edge: opening(-118, top + 14, n * 0.8), color: linear(blend(color, '#40434c', 0.45)), high: -1 }, { edge: mirror(band([[n * 0.82, top + 16], [n * 0.5 + 3, top - 14], [2, -118]], (t) => 6.5 - t * 3)), color: linear(blend(drab, '#0c0e14', 0.3)), high: 1.4 }] : [{ edge: (x) => Math.max(-x - 3, x - 13), color: linear(drab), high: 0.8 }] })), on = place(b);
    parts.push(b);
    if (kind === 0) {
      // A wound scarf
      const s = new Part(cloth(blend(color, '#8a7a64', 0.35), { fold: 1, rough: 0.92 }), false, 3); for (let i = 0; i < 3; i++) s.ring([rng.range(-1, 1), top + 15 - i * 6, nz + 2 + i], n + 4 + i * 2.6, n + 5 + i * 2.8, 5.6, { turn: [8 + rng.range(-5, 9), 0, rng.range(-7, 7)] }); strip(s, on, [[-10, top], [-13, top - 20], [-11, top - 42]], (t) => 7 - t, 1.6, 0.4, 4); parts.push(s);
    } else if (kind === 1) {
      // A work jacket with a turned-down collar and a strap
      const c = new Part(cloth(blend(drab, '#0c0e14', 0.4), { fold: 0.3 }), false, 1.5), g = new Part({ rough: 0.35, shine: 0.9, metal: true, color(_, out) { out[0] = 0.32; out[1] = 0.32; out[2] = 0.34; } }, false);
      both((s) => c.curve([s * (n * 0.5), top + 21, nz - n * 0.7], [s * (n + 12), top + 21, nz - 2], [s * (n + 6), top + 13, nz + n * 0.8], [s * 5, top - 4, nz + n + 9], (t) => 6 + Math.sin(t * 3) * 1.5, 7, { flat: 0.4, face: [s * 0.5, 0.6, 0.8], melt: 2 }));
      const at = on(-half * 0.3, top - 12, 1.6); g.box(at, [5.2, 5.2, 1], 0.6, { turn: [0, 0, -42] }).box(at, [3.2, 3.2, 3], 0.4, { cut: true, turn: [0, 0, -42] }); strip(g, on, [[0, top - 3], [0, -122]], () => 0.8, 0.3, 1, 8); parts.push(c, g);
    } else {
      // A thick rolled neck under a seamed coat
      const r = new Part(cloth(blend(color, '#40434c', 0.45), { fold: 0.2, rough: 0.95, paint: (p, out) => shade(out, 0.75 + 0.25 * Math.abs(Math.sin(Math.atan2(p[0], p[2] - nz) * 26))) }), false, 2); r.tube([0, top + 16, nz + 1.5], n + 3, n + 3, 8, 3, { turn: [-6, 0, 0] }).ring([0, top + 23, nz + 0.6], n + 4, n + 4, 3.6, { turn: [-6, 0, 0] });
      if (!head.ruff) parts.push(r);
    }
  }

  // Headwear, in the head's own frame
  const { band: band0 } = head, spin = turn([band0.tilt ?? 0, 0, 0]), up = (x: number, y: number, z: number): V3 => { const [a, b, c] = apply(spin, [x, y, z]); return [a, b + band0.y, c + band0.z]; }, tilt: V3 = [band0.tilt ?? 0, 0, 0], at0: V3 = [0, band0.y, band0.z], { rx, rz } = band0;
  if (garb === 'crown') {
    const g = new Part(gold, true, 0.5), gems = new Part(jewel('#c8283c')), stones = new Part(jewel(color)), points = 10, tall = rng.range(13, 19), style = rng.int(0, 2);
    g.tube(at0, rx + 1.2, rz + 1.2, 5, 1.2, { flare: 0.08, turn: tilt }).ring(up(0, -4.6, 0), rx + 1.6, rz + 1.6, 1.2, { turn: tilt }).ring(up(0, 4.8, 0), rx + 2.4, rz + 2.4, 1, { turn: tilt });
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2, [s, c] = [Math.sin(a), Math.cos(a)], h = tall * (i % 2 ? 0.68 : 1), e = 1.13;
      const foot = up(s * (rx + 1.8), 3, c * (rz + 1.8)), tip = up(s * (rx + 1.8) * e, 4 + h, c * (rz + 1.8) * e);
      if (style === 2) { g.limb(foot, tip, 1.7, 1.2); g.ball(tip, i % 2 ? 2 : 2.9); } else { g.limb(foot, tip, style ? 5.4 : 6.6, 0.6, { flat: 0.26, face: [s, 0.1, c] }); g.ball(tip, i % 2 ? 1.6 : 2.3); if (style && !(i % 2)) both((k) => g.ball([mix(foot[0], tip[0], 0.62) + c * k * 3.6, mix(foot[1], tip[1], 0.62), mix(foot[2], tip[2], 0.62) - s * k * 3.6], 1.7)); }
      (i % 2 ? stones : gems).ball(up(s * (rx + 2.9), 0, c * (rz + 2.9)), i % 2 ? 1.9 : 2.7);
    }
    parts.push(g, gems, stones);
  } else if (garb === 'noble') {
    const g = new Part(gold, true, 1); g.ring(at0, rx + 0.8, rz + 0.8, 1.7, { turn: tilt }); const gem = up(0, 0.5, rz + 2.2);
    g.ball(gem, [4.4, 4.8, 2.2]); both((s) => { g.limb(up(s * 5, 1, rz + 1.8), up(s * 12, 4.5, rz * 0.93 + 0.8), 1.5, 0.5).limb(up(s * 5, -0.5, rz + 1.8), up(s * 11, -3.4, rz * 0.94 + 1.2), 1.2, 0.5); });
    parts.push(g, new Part(jewel(paleHex)).ball([gem[0], gem[1], gem[2] + 1.6], [2.7, 3.1, 1.8]));
  } else if (garb === 'uniform' && !head.bare) {
    const felt = new Part(cloth(deepHex, { fold: 0.12, rough: 0.75 }), true, 5), r = head.room, brim = new Part({ rough: 0.2, shine: 0.6, color(_, out) { out[0] = 0.012; out[1] = 0.013; out[2] = 0.018; } }), g = new Part(gold, true, 0.5), strap = new Part(cloth(blend(color, '#05070c', 0.82), { fold: 0 }));
    felt.ball(up(0, r * 0.55 + 3, 0), [rx + 7.5, r * 0.62 + 3, rz + 6]).ball(up(0, r * 0.7 + 7, rz * 0.45), [rx * 0.8, r * 0.42, rz * 0.45], { melt: 9 });
    strap.tube(up(0, 1, 0), rx + 1.8, rz + 1.8, 4.6, 1.2, { turn: tilt });
    brim.ball(up(0, -5, rz * 0.62), [rx * 0.98, 2.2, rz * 0.82], { turn: [16 + (band0.tilt ?? 0), 0, 0] }).ball(up(0, -4, 0), [rx + 0.5, 12, rz + 0.5], { cut: true, melt: 0.5 });
    g.ring(up(0, -2.4, 0), rx + 3, rz + 3, 0.9, { turn: tilt }); const e = up(0, r * 0.62 + 1, rz + 5.6); g.ball(e, [4.6, 5.4, 2]); both((s) => { for (let i = 0; i < 3; i++) g.limb([e[0] + s * 3.5, e[1] - 2 + i * 2.4, e[2]], [e[0] + s * (11 - i), e[1] + i * 3.4, e[2] - 2.6], 1.4, 0.4); }); parts.push(felt, strap, brim, g, new Part(jewel(color)).ball([e[0], e[1], e[2] + 1.5], [2.3, 2.7, 1.5]));
  } else if (garb === 'clergy' && !head.bare) {
    const tall = 42 + head.room * 0.35, rows = [3, 21, 36], wide = rx + 3, deep = rz + 3, high = band0.y;
    const trim: Paint = (p, out) => { const y = p[1] - high - (p[2] - band0.z) * 0.12, near = Math.min(...rows.map((r, i) => Math.abs(y - r) - (i ? 1.5 : 3.6)), p[2] > 0 ? Math.abs(p[0]) - 1.7 : 9), t = 1 - step(-0.3, 0.4, near); shade(out, 1 - 0.35 * Math.exp(-Math.max(0, near) / 1.4)); tint(out, GOLD, t * 0.95); if (t > 0.5) out[4] = 0.42; };
    const m = new Part(cloth(blend(color, '#f4ecdc', 0.6), { fold: 0, rough: 0.75, paint: trim }), true, 4), planes: { n: V3; d: number }[] = [{ n: [0, -1, 0], d: 3 }];
    // A tall dome that comes to a point, bounded by the planes that touch it all around
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, e = Math.hypot(wide * Math.cos(a), deep * Math.sin(a)), r = (tall * tall + e * e) / (2 * e); for (let k = 0; k < 6; k++) { const t = 0.02 + (k / 5) * (Math.acos(Math.max(-1, (r - e) / r)) - 0.06), d = r + (e - r) * Math.cos(t); planes.push({ n: [Math.cos(t) * Math.cos(a), Math.sin(t), Math.cos(t) * Math.sin(a)], d }); } }
    m.hull([0, high - 1, band0.z], planes, tall * 1.25, 1.5, { turn: tilt });
    const g = new Part(gold, true, 0.5), c = place(m)(0, high + 13, 0.4); g.ring(c, 5.6, 5.6, 1.1, { turn: [76, 0, 0] }).ball(c, [2.2, 2.2, 1.4]).ball(up(0, tall + 1, 0), 3); parts.push(m, g, new Part(jewel(color)).ball([c[0], c[1], c[2] + 1.2], 1.5));
  } else if (garb === 'gestalt') {
    const lit = linear(paleHex), a0 = rng.next() * 6, y = head.bare ? 16 : head.room + 6;
    const halo = new Part({ rough: 0.4, shine: 0.6, color(p, out) { const a = (Math.atan2(p[0], p[2] - band0.z) + a0) * 3.5, seg = a / Math.PI - Math.floor(a / Math.PI); if (seg < 0.7) { for (let i = 0; i < 3; i++) out[i] = lit[i] * 1.1; out[3] = 0.9; } else { out[0] = out[1] = out[2] = 0.02; } } }); halo.ring(up(0, y, -2), rx * 1.16, rz * 1.12, 1.15, { turn: [(band0.tilt ?? 0) - 6, 0, 5] });
    parts.push(halo); glows.push({ at: up(0, y, 0), r: rx * 1.2, color: paleHex, power: 0.09 });
  }
  return { parts, glows };
}
