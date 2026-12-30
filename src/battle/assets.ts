import { cells, fbm, hash, noise, step } from './noise';
import { cloth, concrete, crystal, earth, flesh, glass, hazard, leaves, painted, planks, plated, ribbed, rock, rubber, rust, screen, steel, tiled, wood } from './materials';
import type { Look, Prop } from './scene';
import { bar, blend, both, disc, join, minus, oval, poly, rect, rgb, ring, rough, scale, type Brush, type Fill, type Material, type RGB, type Shape } from './tile';

/** Everything that can stand on a map, seen from above. Each faces the top of the map until it is turned. */

export interface Asset {
  /** Half its largest extent, shadows aside, and its footprint in squares */
  r: number;
  size: readonly [number, number];
  /** Height people take cover behind; 0 can be walked over */
  cover: number;
  lamp?: { color: RGB | 'light' | 'tint' | /** The color the thing itself was given */ 'own'; r: number; power: number };
  draw: (b: Brush, p: Prop, l: Look, q: (i: number) => number) => void;
}

export const WARM = rgb('#ffd9a0'), BLACK = rgb('#16181c'), DARK = rgb('#2b2f36'), STEEL = rgb('#98a1aa'), WHITE = rgb('#dfe3e4'), YELLOW = rgb('#d9a520'), RED = rgb('#a93a2e'), RUST = rgb('#7a4528'), BRASS = rgb('#b98d47'), PAPER = rgb('#ddd5bd'), BONE = rgb('#d8ccae'), GLASS = rgb('#7fb4c4'), CREAM = rgb('#cfc7b4');
export const CYAN = rgb('#5fd8ff'), AMBER = rgb('#ffb443'), GREEN = rgb('#69f08a'), HOT = rgb('#ff7a22'), VIOLET = rgb('#b68aff'), RUNE = rgb('#58ffd8');
export const dim = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export const metal = (c: RGB, z: number, more: Partial<Fill> = {}): Fill => ({ color: c, z, edge: 0.05, mat: painted, second: STEEL, shine: 0.1, ...more });
export const box = (b: Brush, w: number, h: number, c: RGB, z: number, more: Partial<Fill> = {}, r = 0.05) => b.fill(rect(0, 0, w, h, r), metal(c, z, more));
const glow = (b: Brush, s: Shape, c: RGB, z: number, k = 1) => b.fill(s, { color: scale(c, 0.9), z, edge: 0.01, glow: dim(c, k) });
export const lampDot = (b: Brush, x: number, y: number, c: RGB, z: number, r = 0.03) => glow(b, disc(x, y, r), c, z);
export const bolts = (b: Brush, pts: [number, number][], z: number, r = 0.028) => { for (const [x, y] of pts) b.fill(disc(x, y, r), { color: STEEL, z, edge: r, round: true, shine: 0.7 }); };
export const corners = (w: number, h: number): [number, number][] => [[-w, -h], [w, -h], [-w, h], [w, h]];
const star = (n: number, r1: number, r2: number, q: (i: number) => number, wob = 0.15, off = 0): [number, number][] =>
  Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * Math.PI * 2 + off, r = (i % 2 ? r2 : r1) * (1 - wob + q(i + 60) * wob * 2); return [Math.cos(a) * r, Math.sin(a) * r]; });
const blob = (n: number, r: number, q: (i: number) => number, wob = 0.2): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = r * (1 - wob + q(i + 40) * wob * 2); return [Math.cos(a) * k, Math.sin(a) * k]; });

/** Round spots of uneven size. */
const spots = (u: number, v: number, n: number, s: number) => { const c = cells(u * n, v * n, s, 1); return c.id > 0.55 ? step(0.12 + c.id * 0.2, c.id * 0.2, c.f1) : 0; };

const A: Record<string, Asset> = {};
export const add = (name: string, r: number, size: [number, number], cover: number, draw: Asset['draw'], lamp?: Asset['lamp']) => { A[name] = { r, size, cover, draw, lamp }; };

/* ---------------------------------------------------------------- Plants */

add('tree', 2.2, [1, 1], 2, (b, p, l, q) => {
  const lean = q(1) * 0.3, leaf = blend(p.tint ?? l.leaf, l.leaf2, q(2) * 0.5);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28 + q(3); b.fill(bar(0, 0, Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.13, 0.03), { color: l.bark, z: 0.2, edge: 0.1, round: true, mat: wood, second: scale(l.bark, 0.6) }); }
  b.fill(disc(0, 0, 0.26), { color: l.bark, z: 1, edge: 0.05, mat: wood, second: scale(l.bark, 0.6) });
  const tuft = (x: number, y: number, r: number, z: number, i: number, c: RGB) =>
    b.fill(rough(disc(x, y, r), r * 0.2, 0.3, p.seed + i), { color: c, second: scale(blend(c, l.leaf2, 0.6), 1.3), z, edge: r, drop: r * 1.25, round: true, mat: leaves(9 + q(i) * 3) });
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.28 + q(i + 10) * 0.6; tuft(Math.cos(a) * (1 + q(i + 20) * 0.35) + lean, Math.sin(a) * (1 + q(i + 30) * 0.35), 0.48 + q(i + 40) * 0.22, 1.3 + q(i + 50) * 0.35, i, scale(leaf, 0.7 + q(i) * 0.14)); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28 + q(i + 70); tuft(Math.cos(a) * 0.62 + lean, Math.sin(a) * 0.62, 0.42 + q(i + 80) * 0.18, 1.85 + q(i + 90) * 0.35, i + 20, scale(leaf, 0.88 + q(i + 3) * 0.2)); }
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + q(i + 5) * 2; tuft(Math.cos(a) * 0.24 + lean, Math.sin(a) * 0.24, 0.42, 2.45 + q(i + 7) * 0.2, i + 40, scale(leaf, 1.12 + q(i) * 0.12)); }
});
add('conifer', 1.6, [1, 1], 2, (b, p, l, q) => {
  const leaf = scale(blend(p.tint ?? l.leaf, rgb('#23463a'), 0.45), 0.9);
  b.fill(disc(0, 0, 0.2), { color: l.bark, z: 0.8, mat: wood });
  for (let i = 0; i < 6; i++) {
    const r = 1.42 * (1 - i / 6.6), n = 11 - i;
    b.fill(rough(poly(star(n, r, r * 0.66, (j) => q(j + i * 9), 0.13, q(i) * 3), 0.05), 0.05, 0.14, p.seed + i), { color: scale(leaf, 0.72 + i * 0.09), second: scale(l.leaf2, 1.1), z: 0.75 + i * 0.36, edge: r, drop: 0.42, mat: leaves(13) });
  }
});
add('palm', 2, [1, 1], 2, (b, p, l, q) => {
  const leaf = p.tint ?? l.leaf;
  b.fill(bar(0.5, 0.35, 0, 0, 0.17, 0.12), { color: l.bark, z: 1.2, edge: 0.12, round: true, mat: ribbed(0.12, true) });
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.28 + q(i) * 0.4, r = 1.3 + q(i + 20) * 0.45, c = Math.cos(a), s = Math.sin(a), bend = (q(i + 30) - 0.5) * 0.5;
    const x = c * r - s * bend, y = s * r + c * bend, mx = c * r * 0.55, my = s * r * 0.55;
    const blade: Shape = join(bar(0, 0, mx, my, 0.07, 0.22), bar(mx, my, x, y, 0.22, 0.015));
    b.fill({ box: blade.box, d: (u, v) => blade.d(u, v) + Math.max(0, Math.sin((u * c + v * s) * 42 - Math.abs(-u * s + v * c) * 26)) * 0.05 }, { color: scale(leaf, 0.8 + q(i + 40) * 0.35), second: l.leaf2, z: 1.7 + q(i + 50) * 0.3, edge: 0.2, drop: 0.16, mat: (u, v, _d, _s, o) => { const w = Math.abs(-u * s + v * c); o.m = 0.75 + Math.min(1, w * 7) * 0.35; o.t = w < 0.018 ? 0.7 : 0; o.shine = 0.25; } });
  }
  for (let i = 0; i < 4; i++) b.fill(disc(Math.cos(i * 1.6) * 0.13, Math.sin(i * 1.6) * 0.13, 0.09), { color: rgb('#6b4a2c'), z: 2.05, edge: 0.09, round: true });
});
add('deadtree', 1.7, [1, 1], 2, (b, _p, l, q) => {
  const wd = blend(l.bark, rgb('#8d8478'), 0.55), limb = (x: number, y: number, a: number, len: number, r: number, z: number, depth: number, i: number): void => {
    const u = x + Math.cos(a) * len, v = y + Math.sin(a) * len;
    b.fill(bar(x, y, u, v, r, r * 0.6), { color: wd, second: scale(wd, 0.55), z, edge: r, round: true, mat: wood });
    if (depth) for (let k = 0; k < 2; k++) limb(u, v, a + (k ? 0.5 : -0.5) + (q(i * 3 + k) - 0.5) * 0.7, len * 0.68, r * 0.58, z + 0.12, depth - 1, i * 2 + k + 1);
  };
  for (let i = 0; i < 5; i++) limb(0, 0, (i / 5) * 6.28 + q(i) * 0.7, 0.55, 0.13, 1, 2, i + 2);
  b.fill(disc(0, 0, 0.24), { color: wd, z: 1.3, edge: 0.14, round: true, mat: wood });
});
add('fungus', 1.7, [1, 1], 1, (b, p, l, q) => {
  const cap = p.tint ?? blend(l.leaf2, rgb('#b06a7c'), 0.6);
  for (let i = 0; i < 4; i++) {
    const a = q(i) * 6.28, r = i ? 0.7 + q(i + 5) * 0.35 : 0, x = Math.cos(a) * r, y = Math.sin(a) * r, k = i ? 0.3 + q(i + 9) * 0.22 : 0.85, z = i ? 0.6 + q(i) * 0.4 : 1.5;
    b.fill(rough(disc(x, y, k), 0.05, 0.3, p.seed + i), { color: scale(cap, 0.85 + q(i + 12) * 0.3), second: scale(cap, 1.6), z, edge: k, drop: 0.45 * k + 0.15, round: true, mat: (u, v, d, s, o) => { flesh(u * 1.2, v * 1.2, d, s, o); const e = Math.hypot(u - x, v - y) / k; o.t = Math.max(o.t * 0.3, spots(u, v, 3.4, s) * 0.6); o.m *= 1.1 - e * 0.3; } });
    if (q(i + 30) > 0.5) glow(b, ring(x, y, k * 0.9, 0.018), scale(cap, 1.3), z - 0.3 * k, 0.35);
  }
});
add('cactus', 0.9, [1, 1], 1, (b, _p, l, q) => {
  const c = blend(l.leaf, rgb('#5d7f4a'), 0.6);
  const lobe = (x: number, y: number, r: number, z: number) => b.fill(disc(x, y, r), { color: c, second: BONE, z, edge: r, round: true, drop: r * 0.8, mat: (u, v, _d, _s, o) => { const a = Math.atan2(v - y, u - x), w = Math.cos(a * 11); o.m = 0.8 + w * 0.2; o.bump = w * 0.03; o.t = w > 0.93 && Math.sin(Math.hypot(u - x, v - y) * 60) > 0.4 ? 0.8 : 0; } });
  for (let i = 0; i < 3; i++) { const a = q(i) * 6.28; lobe(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.2 + q(i + 4) * 0.1, 0.8 + q(i + 8) * 0.3); }
  lobe(0, 0, 0.36, 1.4);
});
add('bush', 0.9, [1, 1], 0.6, (b, p, l, q) => {
  const c = blend(p.tint ?? l.leaf, l.leaf2, q(1) * 0.6);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28, r = i ? 0.36 : 0; b.fill(rough(disc(Math.cos(a) * r, Math.sin(a) * r, 0.34 + q(i + 3) * 0.14), 0.08, 0.2, p.seed + i), { color: scale(c, 0.85 + q(i + 9) * 0.3), second: scale(l.leaf2, 1.3), z: 0.45 + q(i + 15) * 0.25, edge: 0.34, drop: 0.3, round: true, mat: leaves(12) }); }
  if (q(30) > 0.6) for (let i = 0; i < 7; i++) b.fill(disc((q(i + 40) - 0.5) * 0.9, (q(i + 50) - 0.5) * 0.9, 0.035), { color: l.flesh, z: 0.78, edge: 0.03, round: true });
});
add('fern', 0.8, [1, 1], 0, (b, p, l, q) => {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + q(i) * 0.5, r = 0.45 + q(i + 9) * 0.28, c = Math.cos(a), s = Math.sin(a), f = bar(0, 0, c * r, s * r, 0.09, 0.01);
    b.fill({ box: f.box, d: (u, v) => f.d(u, v) + Math.max(0, Math.sin((u * c + v * s) * 70)) * 0.04 }, { color: scale(p.tint ?? l.leaf, 0.85 + q(i + 20) * 0.4), z: 0.2 + q(i + 30) * 0.15, edge: 0.08, drop: 0.08, second: l.leaf2 });
  }
});
add('grass', 0.5, [1, 1], 0, (b, p, l, q) => {
  for (let i = 0; i < 9; i++) { const a = q(i) * 6.28, r = 0.14 + q(i + 10) * 0.2, x = (q(i + 20) - 0.5) * 0.25, y = (q(i + 30) - 0.5) * 0.25; b.fill(bar(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, 0.028, 0.004), { color: scale(blend(p.tint ?? l.leaf, l.leaf2, q(i + 40)), 0.9 + q(i + 50) * 0.5), z: 0.14 + q(i + 60) * 0.12, edge: 0.03 }); }
});
add('flowers', 0.6, [1, 1], 0, (b, _p, l, q) => {
  A.grass.draw(b, { ..._p }, l, q);
  const c = q(1) > 0.5 ? l.flesh : blend(l.leaf2, WHITE, 0.7);
  for (let i = 0; i < 7; i++) { const x = (q(i + 70) - 0.5) * 0.8, y = (q(i + 80) - 0.5) * 0.8; b.fill(poly(star(5, 0.06, 0.03, q, 0.1, q(i)), 0.01), { color: c, z: 0.24, edge: 0.03 }); b.fill(disc(x, y, 0.05), { color: c, z: 0.22, edge: 0.03, round: true }); b.fill(disc(x, y, 0.016), { color: YELLOW, z: 0.26 }); }
});
add('reeds', 0.7, [1, 1], 0, (b, _p, l, q) => {
  for (let i = 0; i < 16; i++) { const x = (q(i) - 0.5) * 0.9, y = (q(i + 20) - 0.5) * 0.9, a = 0.6 + q(i + 40) * 0.7; b.fill(bar(x, y, x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 0.022, 0.005), { color: blend(l.leaf, BONE, q(i + 60) * 0.7), z: 0.5, edge: 0.02 }); if (i % 4 === 0) b.fill(bar(x, y, x + 0.09, y + 0.07, 0.035), { color: rgb('#6b4527'), z: 0.6, edge: 0.03, round: true }); }
});
add('vines', 1, [1, 1], 0, (b, p, l, q) => {
  for (let i = 0; i < 4; i++) { let x = (q(i) - 0.5) * 0.6, y = (q(i + 9) - 0.5) * 0.6, a = q(i + 18) * 6.28; for (let j = 0; j < 7; j++) { const u = x + Math.cos(a) * 0.17, v = y + Math.sin(a) * 0.17; b.fill(bar(x, y, u, v, 0.022), { color: scale(l.leaf, 0.7), z: 0.07, edge: 0.02 }); b.fill(oval(u, v, 0.07, 0.05), { color: scale(p.tint ?? l.leaf, 0.9 + q(j + i * 7) * 0.4), z: 0.1, edge: 0.04, drop: 0.04 }); x = u; y = v; a += (q(i * 9 + j) - 0.5) * 1.5; } }
});
add('polyp', 1.2, [1, 1], 1, (b, p, l, q) => {
  const c = p.tint ?? l.flesh;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28 + q(i) * 0.5, r = 0.65 + q(i + 9) * 0.35, x = Math.cos(a) * r, y = Math.sin(a) * r; b.fill(bar(0, 0, x, y, 0.17, 0.05), { color: scale(c, 0.8), second: scale(c, 1.5), z: 0.4 + q(i + 20) * 0.4, edge: 0.13, round: true, mat: flesh }); b.fill(disc(x, y, 0.075), { color: scale(c, 1.3), z: 0.85, edge: 0.07, round: true, glow: dim(scale(c, 1.2), 0.4) }); }
  b.fill(disc(0, 0, 0.36), { color: c, second: scale(c, 1.5), z: 0.95, edge: 0.3, round: true, mat: flesh });
  b.fill(disc(0, 0, 0.13), { color: DARK, z: 0.55, edge: 0.05, cut: true });
});
add('coral', 1.1, [1, 1], 0.7, (b, p, l, q) => {
  const c = p.tint ?? l.flesh, grow = (x: number, y: number, a: number, len: number, d: number, i: number): void => { const u = x + Math.cos(a) * len, v = y + Math.sin(a) * len; b.fill(bar(x, y, u, v, 0.075, 0.055), { color: scale(c, 0.9 + q(i) * 0.3), second: WHITE, z: 0.4 + d * 0.12, edge: 0.07, round: true, mat: flesh }); if (d) { grow(u, v, a - 0.45, len * 0.8, d - 1, i * 2); grow(u, v, a + 0.5, len * 0.8, d - 1, i * 2 + 1); } };
  for (let i = 0; i < 6; i++) grow(0, 0, i * 1.05 + q(i) * 0.4, 0.32, 2, i + 2);
});

/* ---------------------------------------------------------------- Rocks and other natural things */

const boulder = (b: Brush, p: Prop, l: Look, q: (i: number) => number, r: number, x = 0, y = 0, i = 0) => {
  const pts = blob(8 + Math.floor(q(i + 3) * 4), r, (j) => q(j + i * 13), 0.2).map(([a, c]) => [a + x, c * (0.75 + q(i) * 0.25) + y] as [number, number]);
  b.fill(rough(poly(pts, r * 0.08), r * 0.05, 0.25, p.seed + i), { color: p.tint ?? l.stone, second: scale(p.tint ?? l.stone, 0.72), z: r * 1.05, edge: r * 0.7, drop: r * 0.8, round: true, mat: rock });
};
add('boulder', 1.2, [1, 1], 1, (b, p, l, q) => { boulder(b, p, l, q, 0.78 + q(1) * 0.2); for (let i = 1; i < 4; i++) { const a = q(i + 5) * 6.28; boulder(b, p, l, q, 0.13 + q(i + 9) * 0.14, Math.cos(a) * 0.95, Math.sin(a) * 0.9, i); } });
add('rocks', 1, [1, 1], 0.4, (b, p, l, q) => { for (let i = 0; i < 6; i++) boulder(b, p, l, q, 0.1 + q(i + 9) * 0.24, (q(i + 20) - 0.5) * 1.3, (q(i + 30) - 0.5) * 1.3, i); });
add('pebbles', 0.8, [1, 1], 0, (b, p, l, q) => { for (let i = 0; i < 12; i++) boulder(b, p, l, q, 0.03 + q(i + 9) * 0.06, (q(i + 20) - 0.5) * 1.3, (q(i + 30) - 0.5) * 1.3, i); });
add('crystals', 1.3, [1, 1], 1, (b, p, l, q) => {
  const c = p.tint ?? l.light;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + q(i) * 0.5, r = 0.35 + q(i + 9) * 0.6, w = 0.1 + q(i + 18) * 0.11, x = Math.cos(a) * r, y = Math.sin(a) * r, nx = -Math.sin(a) * w, ny = Math.cos(a) * w, z = 0.6 + q(i + 27) * 0.8;
    const tip: [number, number] = [x * 1.25, y * 1.25];
    b.fill(poly([[-x * 0.1 + nx, -y * 0.1 + ny], [x + nx, y + ny], tip, [x, y], [0, 0]]), { color: scale(c, 1.1), z, edge: 0.06, drop: 0.12, mat: crystal, second: WHITE, glow: dim(c, 0.2) });
    b.fill(poly([[0, 0], [x, y], tip, [x - nx, y - ny], [-x * 0.1 - nx, -y * 0.1 - ny]]), { color: scale(c, 0.62), z: z - 0.05, edge: 0.06, drop: 0.12, mat: crystal, second: WHITE, glow: dim(c, 0.12) });
  }
  boulder(b, p, { ...l, stone: scale(l.stone, 0.8) }, q, 0.3);
}, { color: 'light', r: 3.4, power: 0.55 });
add('icespire', 1.2, [1, 1], 1, (b, _p, _l, q) => {
  const c = rgb('#b4dcec');
  for (let i = 0; i < 5; i++) { const x = i ? (q(i) - 0.5) * 1.3 : 0, y = i ? (q(i + 7) - 0.5) * 1.3 : 0, r = i ? 0.2 + q(i + 14) * 0.15 : 0.55; b.fill(poly(blob(6, r, (j) => q(j + i * 8), 0.2).map(([u, v]) => [u + x, v + y])), { color: c, second: WHITE, z: i ? 0.8 : 1.7, edge: r, drop: i ? 0.6 : 1.3, mat: crystal }); }
});
add('vent', 1, [1, 1], 0.4, (b, _p, l, q) => {
  b.fill(rough(disc(0, 0, 0.8), 0.12, 0.3, _p.seed), { color: scale(l.stone, 0.75), second: rgb('#b59a3c'), z: 0.55, edge: 0.6, round: true, mat: rock });
  b.fill(rough(disc(0, 0, 0.32), 0.06, 0.2, _p.seed + 1), { color: BLACK, z: 0.1, cut: true, glow: dim(HOT, 0.5 + q(1) * 0.4) });
}, { color: HOT, r: 4, power: 0.9 });
add('geyser', 1.1, [1, 1], 0, (b, _p, l) => {
  b.fill(rough(ring(0, 0, 0.62, 0.22), 0.08, 0.3, _p.seed), { color: blend(l.stone, WHITE, 0.45), second: YELLOW, z: 0.22, edge: 0.18, round: true, mat: rock });
  b.fill(disc(0, 0, 0.5), { color: rgb('#3aa0a8'), z: 0.03, cut: true, shine: 0.9, mat: (u, v, _d, _s, o) => { o.m = 0.6 + Math.hypot(u, v) * 1.1; } });
});
add('log', 1.4, [2, 1], 0.5, (b, _p, l, q) => {
  b.fill(rough(bar(-1.05, 0, 1.05, 0.1, 0.24, 0.2), 0.03, 0.2, _p.seed), { color: l.bark, second: scale(l.leaf, 0.8), z: 0.45, edge: 0.24, round: true, mat: (u, v, d, s, o) => { wood(v, u, d, s, o); o.t = q(3) > 0.4 ? hash(Math.floor(u * 9), Math.floor(v * 9), s) * 0.5 : 0; } });
  b.fill(oval(1.12, 0.1, 0.07, 0.18), { color: rgb('#b28a5a'), z: 0.42, mat: (u, v, _d, _s, o) => { o.m = 0.8 + Math.sin(Math.hypot((u - 1.12) * 2.4, v - 0.1) * 120) * 0.15; } });
  b.fill(bar(-0.3, 0, -0.55, -0.45, 0.07, 0.04), { color: l.bark, z: 0.4, edge: 0.06, round: true, mat: wood });
});
add('bones', 1.3, [2, 1], 0.2, (b, _p, _l, q) => {
  b.fill(bar(-0.9, 0, 0.55, 0.06, 0.07, 0.05), { color: BONE, z: 0.16, edge: 0.06, round: true, mat: (u, _v, _d, _s, o) => { o.m = 0.8 + Math.max(0, Math.sin(u * 48)) * 0.3; } });
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const x = -0.7 + i * 0.15, l = 0.46 - Math.abs(i - 2.5) * 0.05; if (q(i * 2 + s) > 0.82) continue; b.fill(join(bar(x, 0, x + 0.05, s * l * 0.6, 0.026), bar(x + 0.05, s * l * 0.6, x - 0.05, s * l, 0.026, 0.012)), { color: scale(BONE, 0.95), z: 0.24, edge: 0.03, round: true }); }
  b.fill(rough(oval(0.88, 0.08, 0.3, 0.2), 0.02, 0.2, _p.seed), { color: BONE, z: 0.3, edge: 0.18, round: true });
  for (const s of [-1, 1]) b.fill(disc(0.92, 0.08 + s * 0.1, 0.05), { color: BLACK, z: 0.1, cut: true });
  b.fill(bar(1.05, 0.08, 1.2, 0.08, 0.09, 0.06), { color: BONE, z: 0.22, edge: 0.06, round: true });
});
add('ribs', 3.4, [3, 5], 1, (b, _p, _l, q) => {
  b.fill(bar(0, -2.7, 0.2, 2.7, 0.24, 0.12), { color: BONE, z: 0.5, edge: 0.2, round: true, mat: (_u, v, _d, _s, o) => { o.m = 0.78 + Math.max(0, Math.sin(v * 14)) * 0.3; o.bump = Math.max(0, Math.sin(v * 14)) * 0.06; } });
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { if (q(i * 3 + s) > 0.85) continue; const y = -2.1 + i * 0.64, w = 1.5 - Math.abs(i - 2.6) * 0.2; b.fill(join(bar(0, y, s * w * 0.7, y - 0.18, 0.12, 0.1), bar(s * w * 0.7, y - 0.18, s * w, y + 0.32, 0.1, 0.035)), { color: scale(BONE, 0.92), second: scale(BONE, 0.6), z: 1.3, edge: 0.1, round: true, mat: rust }); }
});
add('eggs', 0.9, [1, 1], 0.6, (b, p, l, q) => {
  b.fill(rough(disc(0, 0, 0.75), 0.18, 0.3, p.seed), { color: scale(l.flesh, 0.5), second: scale(l.flesh, 1.2), z: 0.09, edge: 0.3, mat: flesh });
  for (let i = 0; i < 6; i++) { const a = i * 1.1 + q(i), r = i ? 0.4 : 0; b.fill(oval(Math.cos(a) * r, Math.sin(a) * r, 0.2, 0.24), { color: blend(l.flesh, BONE, 0.45), second: scale(l.flesh, 0.7), z: 0.5 + q(i + 9) * 0.15, edge: 0.2, round: true, mat: flesh, shine: 0.4, glow: dim(l.flesh, 0.1) }); }
});
add('web', 1.6, [2, 2], 0, (b, _p, l, q) => {
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + q(i) * 0.3; b.fill(bar(0, 0, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0.05, 0.012), { color: blend(l.flesh, WHITE, 0.6), z: 0.12, a: 0.85, edge: 0.04, round: true }); }
  for (let j = 1; j < 5; j++) b.fill(rough(ring(0, 0, j * 0.27, 0.014), 0.05, 0.4, _p.seed + j), { color: blend(l.flesh, WHITE, 0.6), z: 0.1, a: 0.7 });
});
add('tendril', 1.9, [2, 2], 0.6, (b, _p, l, q) => {
  for (let i = 0; i < 5; i++) { let x = 0, y = 0, a = (i / 5) * 6.28 + q(i); for (let j = 0; j < 6; j++) { const r = 0.2 * (1 - j / 6.5), u = x + Math.cos(a) * 0.3, v = y + Math.sin(a) * 0.3; b.fill(bar(x, y, u, v, r, r * 0.85), { color: l.flesh, second: scale(l.flesh, 1.5), z: 0.5 - j * 0.05, edge: r, round: true, mat: flesh }); x = u; y = v; a += (q(i * 7 + j) - 0.5) * 1.4; } }
  b.fill(disc(0, 0, 0.35), { color: scale(l.flesh, 0.8), second: l.flesh, z: 0.65, edge: 0.3, round: true, mat: flesh });
});
add('blood', 0.9, [1, 1], 0, (b, p, l, q) => { const c = p.tint ?? scale(l.flesh, 0.35); b.fill(rough(disc(0, 0, 0.36 + q(1) * 0.2), 0.22, 0.35, p.seed), { color: c, a: 0.8, shine: 0.7 }); for (let i = 0; i < 8; i++) { const a = q(i) * 6.28, r = 0.4 + q(i + 9) * 0.4; b.fill(disc(Math.cos(a) * r, Math.sin(a) * r, 0.02 + q(i + 20) * 0.04), { color: c, a: 0.8, shine: 0.7 }); } });
add('scorch', 1.4, [1, 1], 0, (b, p) => { b.fill(rough(disc(0, 0, 0.8), 0.45, 0.6, p.seed), { color: BLACK, a: 0.45 }); b.fill(rough(disc(0, 0, 0.42), 0.3, 0.4, p.seed + 2), { color: BLACK, a: 0.6 }); });

/* ---------------------------------------------------------------- Furniture */

add('crate', 0.7, [1, 1], 0.8, (b, p, l, q) => {
  const c = p.tint ?? [scale(l.metal, 0.75), rgb('#5c6b52'), rgb('#8a6a3c'), l.tint][Math.floor(q(1) * 4)], s = 0.86;
  box(b, s, s, c, 0.72, { mat: painted, edge: 0.03 });
  b.fill(minus(rect(0, 0, s - 0.02, s - 0.02, 0.04), rect(0, 0, s - 0.22, s - 0.22, 0.03)), metal(scale(c, 1.12), 0.77, { edge: 0.025 }));
  if (q(2) > 0.5) b.fill(join(bar(-0.3, -0.3, 0.3, 0.3, 0.035), bar(0.3, -0.3, -0.3, 0.3, 0.035)), metal(scale(c, 1.05), 0.76, { edge: 0.02 }));
  else { b.fill(rect(0, 0, 0.42, 0.2, 0.01), { color: PAPER, z: 0.735, mat: (u, v, _d, sd, o) => { const row = Math.floor(v * 24 + 0.31); o.m = row % 2 === 0 && hash(Math.floor(u * 30 + 0.31), row, sd) > 0.4 ? 0.35 : 0.9; } }); }
  bolts(b, corners(0.36, 0.36), 0.79);
});
add('woodcrate', 0.7, [1, 1], 0.8, (b, _p, l) => {
  b.fill(rect(0, 0, 0.88, 0.88, 0.02), { color: l.wood, second: scale(l.wood, 0.6), z: 0.68, edge: 0.02, mat: planks(0.17) });
  b.fill(minus(rect(0, 0, 0.88, 0.88, 0.02), rect(0, 0, 0.64, 0.64)), { color: scale(l.wood, 1.12), second: scale(l.wood, 0.7), z: 0.74, edge: 0.02, mat: wood });
  b.fill(bar(-0.3, -0.3, 0.3, 0.3, 0.055), { color: scale(l.wood, 1.08), second: scale(l.wood, 0.7), z: 0.73, edge: 0.02, mat: wood });
  bolts(b, corners(0.38, 0.38), 0.76, 0.018);
});
add('barrel', 0.45, [1, 1], 0.8, (b, p, l, q) => {
  const c = p.tint ?? [RUST, rgb('#3e5a6b'), rgb('#6d7a3d'), l.tint][Math.floor(q(1) * 4)];
  b.fill(disc(0, 0, 0.36), metal(c, 0.8, { edge: 0.03 }));
  b.fill(disc(0, 0, 0.3), metal(scale(c, 0.85), 0.75, { cut: true, edge: 0.02 }));
  b.fill(disc(0.14, -0.1, 0.05), { color: STEEL, z: 0.79, edge: 0.03, round: true, shine: 0.6 });
  b.fill(disc(-0.12, 0.13, 0.03), { color: DARK, z: 0.77, edge: 0.02 });
});
add('barrels', 0.95, [2, 2], 0.8, (b, p, l, q) => { const { x, y, base, k } = b, c = Math.cos(p.turn), s = Math.sin(p.turn); [[-0.38, -0.36], [0.4, -0.32], [-0.02, 0.36]].forEach(([u, v], i) => { b.at(x + (u * c - v * s) * k, y + (u * s + v * c) * k, p.turn + i, k, base, p.seed + i); A.barrel.draw(b, p, l, (j) => q(j + i * 7)); }); });
add('table', 1, [2, 1], 0.5, (b, _p, l, q) => {
  const wooden = l.old || (l.style === 'built' && q(9) > 0.4);
  if (wooden) b.fill(rect(0, 0, 1.7, 0.82, 0.05), { color: l.wood, second: scale(l.wood, 0.6), z: 0.5, edge: 0.03, mat: (u, v, d, s, o) => planks(0.2)(v, u, d, s, o) });
  else { box(b, 1.7, 0.82, scale(l.metal, 0.8), 0.5, {}, 0.12); b.fill(rect(0, 0, 1.56, 0.68, 0.08), { color: scale(l.metal, 1.05), z: 0.505, mat: steel, second: WHITE, shine: 0.3 }); }
  for (let i = 0; i < 5; i++) { const x = (q(i) - 0.5) * 1.4, y = (q(i + 9) - 0.5) * 0.5; if (q(i + 18) > 0.6) { b.fill(disc(x, y, 0.09), { color: CREAM, z: 0.54, edge: 0.03, round: true }); b.fill(disc(x, y, 0.055), { color: scale(l.flesh, 0.6), z: 0.535, cut: true }); } else if (q(i + 18) > 0.35) b.fill(disc(x, y, 0.035), { color: l.tint, z: 0.62, edge: 0.012, shine: 0.6 }); else b.fill(rect(x, y, 0.14, 0.19), { color: PAPER, z: 0.515 }); }
});
add('roundtable', 0.75, [2, 2], 0.5, (b, _p, l, q) => {
  b.fill(disc(0, 0, 0.62), { color: l.wood, second: scale(l.wood, 0.6), z: 0.5, edge: 0.04, mat: wood });
  b.fill(ring(0, 0, 0.55, 0.018), { color: BRASS, z: 0.505, shine: 0.6 });
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + q(i), r = 0.34; b.fill(disc(Math.cos(a) * r, Math.sin(a) * r, 0.05), { color: i % 2 ? CREAM : GLASS, z: 0.62, edge: 0.02, shine: 0.7 }); }
});
add('chair', 0.4, [1, 1], 0, (b, p, l) => { const c = p.tint ?? l.tint; box(b, 0.5, 0.5, scale(l.metal, 0.55), 0.24, {}, 0.1); b.fill(rect(0, -0.02, 0.4, 0.38, 0.09), { color: scale(c, 0.8), z: 0.3, edge: 0.08, round: true, mat: cloth }); b.fill(rect(0, 0.23, 0.48, 0.11, 0.05), { color: scale(c, 0.9), z: 0.6, edge: 0.05, round: true, mat: cloth }); });
add('stool', 0.3, [1, 1], 0, (b, _p, l) => { b.fill(disc(0, 0, 0.21), metal(scale(l.metal, 0.6), 0.32)); b.fill(disc(0, 0, 0.17), { color: scale(l.tint, 0.7), z: 0.37, edge: 0.08, round: true, mat: cloth }); });
add('bench', 0.85, [2, 1], 0.2, (b, _p, l) => { b.fill(rect(0, 0, 1.6, 0.36, 0.04), { color: l.wood, second: scale(l.wood, 0.6), z: 0.28, edge: 0.03, mat: (u, v, d, s, o) => planks(0.12)(v, u, d, s, o) }); for (const s of [-0.65, 0.65]) b.fill(rect(s, 0, 0.08, 0.4), metal(scale(l.metal, 0.6), 0.3)); });
add('pew', 1.1, [2, 1], 0.4, (b, _p, l) => { b.fill(rect(0, -0.05, 1.95, 0.42, 0.03), { color: l.wood, second: scale(l.wood, 0.6), z: 0.28, edge: 0.03, mat: (u, v, d, s, o) => wood(v, u, d, s, o) }); b.fill(rect(0, 0.2, 1.95, 0.1, 0.02), { color: scale(l.wood, 1.15), z: 0.55, edge: 0.03, mat: wood }); for (const s of [-0.95, 0.95]) b.fill(rect(s, 0.02, 0.09, 0.58, 0.03), { color: scale(l.wood, 0.9), z: 0.58, edge: 0.03, mat: wood }); });
add('sofa', 1.05, [2, 1], 0.4, (b, _p, l) => { const c = scale(blend(l.tint, rgb('#6a5a50'), 0.35), 0.9); b.fill(rect(0, 0, 1.85, 0.82, 0.14), { color: scale(c, 0.8), z: 0.42, edge: 0.12, round: true, mat: cloth }); for (const x of [-0.42, 0.42]) b.fill(rect(x, -0.08, 0.8, 0.52, 0.1), { color: c, z: 0.4, edge: 0.14, round: true, mat: cloth, cut: true }); b.fill(rect(0, 0.3, 1.8, 0.2, 0.09), { color: scale(c, 0.92), z: 0.65, edge: 0.09, round: true, mat: cloth }); for (const s of [-1, 1]) b.fill(rect(s * 0.86, -0.02, 0.18, 0.76, 0.08), { color: scale(c, 0.88), z: 0.55, edge: 0.08, round: true, mat: cloth }); });
add('bed', 1.1, [1, 2], 0.3, (b, _p, l, q) => {
  box(b, 0.92, 1.92, scale(l.metal, 0.6), 0.3, {}, 0.07);
  b.fill(rect(0, 0.02, 0.8, 1.76, 0.08), { color: CREAM, z: 0.42, edge: 0.1, round: true, mat: cloth });
  b.fill(rough(rect(0, 0.36, 0.86, 1.14, 0.08), 0.02, 0.2, _p.seed), { color: q(1) > 0.5 ? scale(l.tint, 0.75) : rgb('#5f6a72'), z: 0.5, edge: 0.14, round: true, mat: cloth });
  b.fill(rect((q(2) - 0.5) * 0.08, -0.66, 0.6, 0.32, 0.12), { color: WHITE, z: 0.56, edge: 0.13, round: true, mat: cloth });
  b.fill(rect(0, -0.93, 0.92, 0.08, 0.02), metal(scale(l.metal, 0.7), 0.62));
});
add('bunk', 1.1, [1, 2], 0.8, (b, _p, l, q) => {
  A.bed.draw(b, _p, l, q);
  for (const x of [-0.43, 0.43]) b.fill(rect(x, 0, 0.06, 1.9, 0.02), metal(scale(l.metal, 0.85), 0.95));
  for (const y of [-0.92, 0.92]) b.fill(rect(0, y, 0.9, 0.07, 0.02), metal(scale(l.metal, 0.85), 0.97));
  for (let i = 0; i < 3; i++) b.fill(rect(0.46, 0.2 + i * 0.2, 0.09, 0.03), metal(STEEL, 1));
});
add('desk', 0.95, [2, 1], 0.5, (b, _p, l, q) => {
  b.fill(rect(0, 0, 1.75, 0.78, 0.04), l.style === 'built' ? { color: l.wood, second: scale(l.wood, 0.6), z: 0.5, edge: 0.03, mat: (u, v, d, s, o) => wood(v, u, d, s, o) } : metal(scale(l.metal, 0.75), 0.5));
  b.fill(poly([[-0.34, -0.3], [0.34, -0.3], [0.3, -0.2], [-0.3, -0.2]]), { color: DARK, z: 0.78, glow: dim(l.light, 0.3), edge: 0.02 });
  b.fill(rect(0, 0.08, 0.5, 0.17, 0.02), { color: DARK, z: 0.53, edge: 0.01, mat: (u, v, _d, _s, o) => { o.m = Math.sin(u * 95) > -0.4 && Math.sin(v * 95) > -0.4 ? 1.8 : 0.7; } });
  for (let i = 0; i < 3; i++) b.fill(rect(0.6 + (q(i) - 0.5) * 0.2, (q(i + 4) - 0.5) * 0.35, 0.2, 0.27), { color: PAPER, z: 0.52 + i * 0.008, mat: (_u, v, _d, _s, o) => { o.m = Math.floor(v * 40) % 2 ? 0.95 : 0.72; } });
  b.fill(disc(-0.68, 0.1, 0.05), { color: l.tint, z: 0.62, edge: 0.015, shine: 0.6 });
});
add('shelf', 1.05, [2, 1], 1.1, (b, _p, l, q) => {
  if (l.old) b.fill(rect(0, 0, 1.92, 0.5, 0.02), { color: scale(l.wood, 0.7), second: scale(l.wood, 0.4), z: 1.05, edge: 0.02, mat: wood }); else box(b, 1.92, 0.5, scale(l.metal, 0.6), 1.05, { edge: 0.02 }, 0.02);
  for (let i = 0; i < 9; i++) { const w = 0.1 + q(i) * 0.09, x = -0.84 + i * 0.21, h = 0.2 + q(i + 10) * 0.18, c = [l.tint, RUST, CREAM, rgb('#4d6a78'), DARK, BRASS][Math.floor(q(i + 20) * 6)]; b.fill(rect(x, (q(i + 30) - 0.5) * 0.08, w, h, 0.02), metal(scale(c, 0.9), 1.1 + q(i + 40) * 0.18, { edge: 0.025 })); }
});
add('books', 1.05, [2, 1], 1.1, (b, _p, l, q) => {
  b.fill(rect(0, 0, 1.94, 0.46, 0.02), { color: l.wood, second: scale(l.wood, 0.6), z: 1.1, edge: 0.02, mat: (u, v, d, s, o) => wood(v, u, d, s, o) });
  let x = -0.88, i = 0;
  while (x < 0.86) { const w = 0.035 + q(i) * 0.05, c = [RED, rgb('#2f4a63'), rgb('#41583a'), BRASS, CREAM, rgb('#5b3b52')][Math.floor(q(i + 50) * 6)]; if (q(i + 90) > 0.08) b.fill(rect(x + w / 2, 0.02, w * 0.86, 0.24 + q(i + 20) * 0.08), { color: scale(c, 0.8), z: 1.14 + q(i + 30) * 0.06, edge: 0.01 }); x += w; i++; }
});
add('locker', 0.55, [1, 1], 1.1, (b, p, l) => { const c = p.tint ?? scale(l.metal, 0.75); for (const x of [-0.24, 0.24]) { b.fill(rect(x, 0, 0.45, 0.56, 0.02), metal(c, 1.15, { edge: 0.025 })); for (let i = 0; i < 3; i++) b.fill(rect(x, -0.12 + i * 0.07, 0.22, 0.022), { color: BLACK, a: 0.7 }); b.fill(rect(x + 0.12, 0.2, 0.05, 0.05), { color: STEEL, z: 1.19, shine: 0.7 }); } });
add('counter', 1.05, [2, 1], 0.6, (b, _p, l, q) => { box(b, 2, 0.62, scale(l.metal, 0.6), 0.55, { edge: 0.02 }, 0.02); b.fill(rect(0, -0.02, 1.98, 0.54, 0.02), { color: q(1) > 0.5 ? CREAM : scale(l.metal, 1.1), z: 0.6, edge: 0.02, mat: concrete, shine: 0.5 }); if (q(2) > 0.5) { b.fill(rect(-0.4, 0, 0.5, 0.34, 0.06), { color: STEEL, z: 0.45, cut: true, edge: 0.05, shine: 0.8, mat: steel }); b.fill(bar(-0.4, 0.24, -0.4, 0.06, 0.025), { color: STEEL, z: 0.78, edge: 0.02, round: true, shine: 0.9 }); } b.fill(disc(0.45, 0, 0.09), { color: scale(l.tint, 0.9), z: 0.72, edge: 0.04, round: true }); });
add('stove', 0.55, [1, 1], 0.6, (b) => { box(b, 0.94, 0.7, DARK, 0.6, {}, 0.03); for (const [x, y] of corners(0.23, 0.16)) { b.fill(ring(x, y, 0.11, 0.022), { color: BLACK, z: 0.63, edge: 0.02 }); b.fill(ring(x, y, 0.06, 0.012), { color: HOT, z: 0.62, glow: dim(HOT, 0.35) }); } b.fill(disc(0.23, -0.16, 0.13), { color: STEEL, z: 0.8, edge: 0.03, mat: steel, shine: 0.6 }); b.fill(disc(0.23, -0.16, 0.1), { color: rgb('#7c4a22'), z: 0.74, cut: true, shine: 0.5 }); });
add('barcounter', 1.1, [2, 1], 0.7, (b, _p, l, q) => { b.fill(rect(0, 0, 2, 0.7, 0.02), { color: scale(l.wood, 0.75), second: scale(l.wood, 0.4), z: 0.7, edge: 0.04, mat: (u, v, d, s, o) => { wood(v, u, d, s, o); o.shine += 0.4; } }); b.fill(rect(0, -0.31, 2, 0.05), { color: BRASS, z: 0.73, edge: 0.02, shine: 0.9, mat: steel }); for (let i = 0; i < 4; i++) { const x = -0.8 + i * 0.5 + q(i) * 0.2; b.fill(disc(x, (q(i + 5) - 0.5) * 0.3, 0.045), { color: q(i + 9) > 0.5 ? AMBER : GLASS, z: 0.84, edge: 0.015, shine: 0.9 }); } });
add('bottles', 1, [2, 1], 1, (b, _p, l, q) => { b.fill(rect(0, 0, 1.94, 0.42, 0.02), { color: scale(l.wood, 0.6), z: 1, edge: 0.02, mat: (u, v, d, s, o) => wood(v, u, d, s, o) }); for (let i = 0; i < 24; i++) { const c = [GREEN, AMBER, CYAN, RED, WHITE, VIOLET][Math.floor(q(i) * 6)]; b.fill(disc(-0.86 + (i % 12) * 0.156, i < 12 ? -0.08 : 0.08, 0.048), { color: scale(c, 0.7), z: 1.1 + q(i + 30) * 0.08, edge: 0.03, round: true, shine: 1, glow: dim(c, 0.06) }); } });
add('rug', 2, [3, 2], 0, (b, p, l) => { const w = p.w ?? 3, h = p.h ?? 2, c = p.tint ?? scale(l.tint, 0.55); b.fill(rect(0, 0, w, h, 0.03), { color: c, second: BRASS, z: 0.03, edge: 0.02, mat: (u, v, d, s, o) => { cloth(u, v, d, s, o); const e = -d, m = Math.abs(((u * 2 + v * 2 + 40) % 1) - 0.5) + Math.abs(((u * 2 - v * 2 + 40) % 1) - 0.5); o.bump = 0; o.t = (e > 0.08 && e < 0.13) || (e > 0.2 && e < 0.225) ? 0.8 : e > 0.26 && Math.abs(m - 0.5) < 0.07 ? 0.45 : 0; } }); });
add('plant', 0.6, [1, 1], 0.7, (b, p, l, q) => { b.fill(disc(0, 0, 0.3), { color: rgb('#8d8577'), z: 0.45, edge: 0.04, mat: concrete }); b.fill(disc(0, 0, 0.24), { color: rgb('#3a2c20'), z: 0.4, cut: true, mat: earth }); for (let i = 0; i < 9; i++) { const a = i * 0.7 + q(i), r = 0.25 + q(i + 9) * 0.22; b.fill(oval(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, 0.17, 0.1), { color: scale(p.tint ?? l.leaf, 0.9 + q(i + 20) * 0.5), z: 0.6 + q(i + 30) * 0.3, edge: 0.1, drop: 0.12, mat: leaves(14), second: l.leaf2 }); } });
add('statue', 0.85, [2, 2], 1.4, (b, _p, l) => { b.fill(rect(0, 0, 1.4, 1.4, 0.05), { color: l.stone, z: 0.35, edge: 0.05, mat: concrete }); b.fill(rect(0, 0, 1.1, 1.1, 0.05), { color: scale(l.stone, 1.12), z: 0.55, edge: 0.05, mat: concrete }); b.fill(rect(0, 0, 0.8, 0.34, 0.16), { color: BRASS, z: 1.5, edge: 0.16, round: true, mat: steel, shine: 0.6 }); b.fill(bar(0.32, 0, 0.42, -0.5, 0.09, 0.06), { color: BRASS, z: 1.4, edge: 0.08, round: true, mat: steel, shine: 0.6 }); b.fill(disc(0, -0.03, 0.16), { color: scale(BRASS, 1.15), z: 1.95, edge: 0.16, round: true, mat: steel, shine: 0.7 }); });
add('altar', 1.1, [2, 1], 0.8, (b, _p, l) => { b.fill(rect(0, 0, 2.1, 0.95, 0.04), { color: l.stone, z: 0.25, edge: 0.05, mat: concrete }); b.fill(rect(0, 0, 1.75, 0.7, 0.03), { color: scale(l.stone, 1.25), z: 0.7, edge: 0.04, mat: concrete, shine: 0.3 }); b.fill(rect(0, 0, 0.6, 0.72), { color: scale(l.tint, 0.8), second: BRASS, z: 0.72, mat: cloth }); b.fill(disc(0, 0, 0.17), { color: BRASS, z: 0.9, edge: 0.05, round: true, shine: 0.9, mat: steel }); for (const s of [-0.62, 0.62]) { b.fill(disc(s, 0, 0.06), { color: CREAM, z: 0.95, edge: 0.02 }); lampDot(b, s, 0, AMBER, 1, 0.035); } }, { color: AMBER, r: 4, power: 0.8 });
add('brazier', 0.5, [1, 1], 0.6, (b, p) => { b.fill(ring(0, 0, 0.33, 0.06), { color: DARK, z: 0.65, edge: 0.05, mat: steel, shine: 0.4 }); b.fill(disc(0, 0, 0.3), { color: BLACK, z: 0.5, cut: true }); b.fill(rough(disc(0, 0, 0.23), 0.08, 0.14, p.seed), { color: HOT, z: 0.62, edge: 0.14, glow: [1, 0.5, 0.12] }); b.fill(rough(disc(0, 0, 0.1), 0.05, 0.1, p.seed + 1), { color: YELLOW, z: 0.7, glow: [1, 0.85, 0.45] }); }, { color: rgb('#ff9a45'), r: 6, power: 1.6 });
add('campfire', 0.8, [1, 1], 0.2, (b, p, l, q) => { b.fill(rough(disc(0, 0, 0.5), 0.1, 0.2, p.seed), { color: BLACK, z: 0.03, a: 0.9 }); for (let i = 0; i < 10; i++) { const a = i * 0.63; boulder(b, p, l, q, 0.1 + q(i) * 0.04, Math.cos(a) * 0.52, Math.sin(a) * 0.52, i); } for (let i = 0; i < 4; i++) { const a = i * 0.8 + q(i + 20); b.fill(bar(-Math.cos(a) * 0.32, -Math.sin(a) * 0.32, Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0.055), { color: scale(l.bark, 0.6), z: 0.2 + i * 0.02, edge: 0.05, round: true, mat: wood }); } b.fill(rough(disc(0, 0, 0.24), 0.1, 0.15, p.seed), { color: HOT, z: 0.35, edge: 0.2, glow: [1, 0.48, 0.1] }); b.fill(rough(disc(0, 0, 0.1), 0.06, 0.1, p.seed + 1), { color: YELLOW, z: 0.45, glow: [1, 0.85, 0.45] }); }, { color: rgb('#ff9340'), r: 8, power: 2 });
add('tent', 1.7, [3, 3], 1, (b, p, l, q) => {
  const c = p.tint ?? (q(1) > 0.5 ? rgb('#6d6a4b') : scale(blend(l.tint, CREAM, 0.4), 0.7));
  for (const s of [-1, 1]) b.fill(poly([[0, -1.35], [s * 1.15, -1.2], [s * 1.25, 1.2], [0, 1.4]], 0.03), { color: scale(c, s > 0 ? 0.82 : 1.05), z: 1.3, edge: 1.2, drop: 1.1, mat: (u, v, d, sd, o) => { cloth(u, v, d, sd, o); o.m *= 1 - Math.max(0, Math.cos(v * 5.2)) * 0.08; o.bump += Math.cos(v * 5.2) * 0.04; } });
  b.fill(bar(0, -1.4, 0, 1.42, 0.035), { color: scale(c, 1.2), z: 1.34, edge: 0.03, round: true });
  b.fill(poly([[0, 0.95], [0.32, 1.42], [-0.32, 1.42]]), { color: BLACK, z: 0.95, a: 0.85 });
  for (const [x, y] of corners(1.45, 1.35)) { b.fill(bar(x * 0.83, y * 0.88, x, y, 0.012), { color: CREAM, z: 0.2 }); b.fill(disc(x, y, 0.035), { color: STEEL, z: 0.1 }); }
});

/* ---------------------------------------------------------------- Machines */

add('console', 0.95, [2, 1], 0.6, (b, _p, l, q) => {
  b.fill(poly([[-0.92, -0.36], [0.92, -0.36], [0.98, 0.14], [0.78, 0.34], [-0.78, 0.34], [-0.98, 0.14]], 0.02), metal(scale(l.metal, 0.62), 0.6, { edge: 0.04 }));
  b.fill(rect(0, 0.16, 1.62, 0.22, 0.03), metal(DARK, 0.56, { cut: true, edge: 0.02 }));
  for (let i = 0; i < 3; i++) { const x = -0.58 + i * 0.58, c = q(i) > 0.75 ? AMBER : l.light; b.fill(rect(x, -0.12, 0.5, 0.28, 0.03), { color: BLACK, z: 0.72, edge: 0.02 }); b.at2(x, -0.12, () => b.fill(rect(0, 0, 0.45, 0.23, 0.02), { color: scale(c, 0.5), z: 0.73, glow: dim(c, 0.34), mat: screen(q(i + 6)) })); }
  for (let i = 0; i < 22; i++) { const c = [CYAN, AMBER, GREEN, RED, WHITE][Math.floor(q(i + 20) * 5)]; b.fill(rect(-0.74 + (i % 11) * 0.148, i < 11 ? 0.11 : 0.21, 0.07, 0.05, 0.01), { color: scale(c, 0.6), z: 0.585, glow: q(i + 50) > 0.45 ? dim(c, 0.4) : undefined }); }
}, { color: 'light', r: 2.4, power: 0.4 });
add('terminal', 0.45, [1, 1], 0.7, (b, _p, l, q) => { box(b, 0.62, 0.46, scale(l.metal, 0.65), 0.7, {}, 0.05); b.fill(rect(0, -0.04, 0.46, 0.24, 0.02), { color: scale(l.light, 0.5), z: 0.74, glow: dim(l.light, 0.42), mat: screen(q(1)) }); b.fill(rect(0, 0.15, 0.42, 0.08, 0.01), { color: DARK, z: 0.72 }); }, { color: 'light', r: 2, power: 0.35 });
add('server', 0.75, [1, 1], 1.2, (b, _p, l, q) => { box(b, 0.92, 0.82, rgb('#30353d'), 1.25, { edge: 0.03 }, 0.03); for (let i = 0; i < 4; i++) { b.fill(rect(-0.3 + i * 0.2, -0.05, 0.14, 0.56, 0.01), { color: BLACK, z: 1.22, cut: true, mat: (_u, v, _d, _s, o) => { o.m = Math.sin(v * 100) > 0 ? 1.6 : 0.7; } }); for (let j = 0; j < 4; j++) if (q(i * 5 + j) > 0.4) lampDot(b, -0.3 + i * 0.2, 0.32 - j * 0.03, q(i + j * 9) > 0.8 ? AMBER : l.light, 1.3, 0.012); } }, { color: 'light', r: 1.7, power: 0.22 });
add('holotable', 1.35, [3, 3], 0.6, (b, _p, l) => {
  b.fill(disc(0, 0, 1.18), metal(scale(l.metal, 0.6), 0.55, { mat: plated(0.4) }));
  b.fill(ring(0, 0, 1.02, 0.03), { color: l.light, z: 0.58, glow: dim(l.light, 0.7) });
  b.fill(disc(0, 0, 0.94), { color: scale(l.light, 0.25), z: 0.5, cut: true, glow: dim(l.light, 0.16), shine: 1 });
  b.fill(disc(0, 0, 0.94), { color: l.light, a: 0.85, mat: (u, v, _d, s, o) => { const r = Math.hypot(u, v), a = Math.atan2(v, u); const g = Math.abs(r * 6 - Math.round(r * 6)) < 0.05 || Math.abs((a / 6.283) * 12 - Math.round((a / 6.283) * 12)) < 0.012 / Math.max(0.1, r); o.m = g ? 0.6 : 0.18 + spots(u, v, 6, s) * 1.5; }, glow: dim(l.light, 0.3) });
  b.fill(disc(0.1, 0.05, 0.24), { color: l.tint, z: 0.9, edge: 0.24, round: true, drop: 0.2, glow: dim(l.light, 0.35), a: 0.8 });
}, { color: 'light', r: 5, power: 1.1 });
add('reactor', 2.1, [4, 4], 1.4, (b, _p, l) => {
  b.fill(disc(0, 0, 1.95), metal(scale(l.metal, 0.5), 0.2, { mat: hazard, second: YELLOW }));
  b.fill(disc(0, 0, 1.68), metal(scale(l.metal, 0.6), 0.45, { mat: plated(0.5) }));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, c = Math.cos(a), s = Math.sin(a); b.fill(bar(c * 0.75, s * 0.75, c * 1.6, s * 1.6, 0.2, 0.14), metal(scale(l.metal, 0.85), 1.15, { edge: 0.12, round: true, mat: ribbed(0.12) })); b.fill(disc(c * 1.5, s * 1.5, 0.17), metal(scale(l.tint, 0.9), 1.25, { edge: 0.08, round: true })); }
  b.fill(ring(0, 0, 0.78, 0.13), metal(scale(l.metal, 1.05), 1.5, { edge: 0.1, round: true, mat: steel }));
  b.fill(disc(0, 0, 0.66), { color: l.light, z: 1, cut: true, glow: scale(l.light, 1.1), mat: (u, v, _d, _s, o) => { o.m = 1.2 - Math.hypot(u, v); } });
  b.fill(disc(0, 0, 0.32), { color: WHITE, z: 1.2, glow: [1.2, 1.2, 1.2] });
}, { color: 'light', r: 9, power: 2.6 });
add('generator', 1.2, [2, 2], 0.9, (b, p, l) => { box(b, 1.75, 1.5, p.tint ?? scale(l.tint, 0.75), 0.9, { mat: painted }, 0.08); b.fill(rect(-0.3, 0, 0.95, 1.1, 0.04), metal(DARK, 0.96, { mat: ribbed(0.11) })); b.fill(disc(0.55, -0.3, 0.27), metal(STEEL, 1.05, { edge: 0.05 })); b.fill(disc(0.55, -0.3, 0.2), { color: BLACK, z: 0.98, cut: true, mat: (u, v, _d, _s, o) => { o.m = Math.sin(Math.atan2(v + 0.3, u - 0.55) * 6) > 0 ? 2.4 : 0.8; } }); b.fill(rect(0.55, 0.36, 0.34, 0.3, 0.02), metal(DARK, 0.98)); lampDot(b, 0.47, 0.32, GREEN, 1, 0.03); lampDot(b, 0.62, 0.32, AMBER, 1, 0.03); b.fill(bar(-0.86, 0.5, -1.1, 0.5, 0.07), metal(RUST, 0.5, { edge: 0.06, round: true })); });
add('tank', 1.1, [2, 2], 1.3, (b, p, l) => { const c = p.tint ?? scale(l.metal, 0.95); b.fill(disc(0, 0, 0.94), metal(c, 1.6, { edge: 0.5, round: true, drop: 0.45, mat: plated(0.6) })); b.fill(ring(0, 0, 0.6, 0.05), metal(scale(l.tint, 0.9), 1.6, { edge: 0.04 })); b.fill(disc(0, 0, 0.2), metal(DARK, 1.74, { edge: 0.05 })); b.fill(bar(-0.12, 0, 0.12, 0, 0.025), { color: RED, z: 1.8, edge: 0.02 }); for (let i = 0; i < 6; i++) b.fill(rect(0.72, -0.25 + i * 0.1, 0.3, 0.025), metal(STEEL, 1.62)); });
add('longtank', 1.9, [2, 4], 1.2, (b, p, l) => { const c = p.tint ?? CREAM; b.fill(rect(0, 0, 1.3, 3.5, 0.62), metal(c, 1.35, { edge: 0.62, round: true, drop: 1, mat: plated(0.9) })); for (const y of [-0.95, 0.95]) b.fill(both(rect(0, y, 1.4, 0.16), rect(0, 0, 1.4, 3.6, 0.6)), metal(scale(l.tint, 0.9), 1.42, { edge: 0.5, round: true, drop: 0.9 })); b.fill(disc(0, 0, 0.17), metal(STEEL, 1.55, { edge: 0.05 })); });
add('vat', 1.05, [2, 2], 0.9, (b, p, l, q) => { const c = p.tint ?? (q(1) > 0.5 ? GREEN : AMBER); b.fill(ring(0, 0, 0.8, 0.1), metal(scale(l.metal, 0.8), 1, { edge: 0.06, mat: steel })); b.fill(disc(0, 0, 0.72), { color: scale(c, 0.55), z: 0.8, cut: true, shine: 1, glow: dim(c, 0.28), mat: (u, v, _d, s, o) => { o.m = spots(u, v, 5, s) * 0.7 + 0.9 + Math.sin(u * 9 + Math.sin(v * 7) * 2) * 0.14; o.bump = Math.sin(u * 9 + Math.sin(v * 7) * 2) * 0.015; } }); for (let i = 0; i < 4; i++) { const a = i * 1.571; b.fill(rect(Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0.16, 0.16, 0.03), metal(YELLOW, 1.06)); } }, { color: GREEN, r: 2.6, power: 0.35 });
add('pipes', 1.05, [2, 1], 0.6, (b, _p, l, q) => { for (let i = 0; i < 3; i++) { const y = -0.24 + i * 0.24, r = 0.07 + q(i) * 0.04, c = [scale(l.metal, 0.85), RUST, scale(l.tint, 0.8)][i]; b.fill(bar(-1, y, 1, y, r), metal(c, 0.4 + q(i + 4) * 0.15, { edge: r, round: true })); for (const x of [-0.6 + q(i + 8) * 0.4, 0.4 + q(i + 12) * 0.3]) b.fill(rect(x, y, 0.09, r * 2.8, 0.02), metal(scale(c, 1.2), 0.6, { edge: 0.03, round: true })); } b.fill(ring(0.1, 0, 0.13, 0.026), { color: RED, z: 0.72, edge: 0.03, round: true }); });
add('workbench', 1.05, [2, 1], 0.6, (b, _p, l, q) => { b.fill(rect(0, 0, 1.9, 0.78, 0.03), { color: scale(l.wood, 0.9), second: scale(l.wood, 0.5), z: 0.55, edge: 0.03, mat: (u, v, d, s, o) => planks(0.26)(v, u, d, s, o) }); b.fill(rect(-0.68, -0.08, 0.28, 0.38, 0.04), metal(rgb('#3d5a78'), 0.8)); b.fill(rect(-0.68, 0.16, 0.34, 0.1, 0.02), metal(STEEL, 0.76)); for (let i = 0; i < 6; i++) { const x = -0.3 + i * 0.2, a = q(i) * 3; b.fill(bar(x, (q(i + 9) - 0.5) * 0.35, x + Math.cos(a) * 0.15, (q(i + 9) - 0.5) * 0.35 + Math.sin(a) * 0.15, 0.022), { color: q(i + 20) > 0.5 ? STEEL : RED, z: 0.6, edge: 0.02, round: true, shine: 0.7 }); } b.fill(ring(0.7, 0.1, 0.12, 0.035), { color: DARK, z: 0.6, edge: 0.03, round: true }); });
add('robotarm', 1.4, [2, 2], 1.1, (b, _p, l, q) => { const a = q(1) * 6.28, x = Math.cos(a) * 0.75, y = Math.sin(a) * 0.75, a2 = a + 1 + q(2), u = x + Math.cos(a2) * 0.6, v = y + Math.sin(a2) * 0.6; b.fill(disc(0, 0, 0.52), metal(DARK, 0.35, { mat: plated(0.3) })); b.fill(disc(0, 0, 0.34), metal(YELLOW, 0.8, { edge: 0.08, round: true })); b.fill(bar(0, 0, x, y, 0.17, 0.13), metal(YELLOW, 1.15, { edge: 0.09, round: true })); b.fill(disc(x, y, 0.19), metal(DARK, 1.28, { edge: 0.1, round: true })); b.fill(bar(x, y, u, v, 0.12, 0.08), metal(scale(YELLOW, 1.05), 1.22, { edge: 0.07, round: true })); b.fill(disc(u, v, 0.1), metal(l.metal, 1.3, { edge: 0.05 })); for (const s of [-0.5, 0.5]) b.fill(bar(u, v, u + Math.cos(a2 + s) * 0.24, v + Math.sin(a2 + s) * 0.24, 0.035), metal(STEEL, 1.2, { edge: 0.03, round: true })); });
add('belt', 1.05, [2, 1], 0.5, (b, _p, l, q) => { box(b, 2.02, 0.92, scale(l.metal, 0.6), 0.45, { edge: 0.02 }, 0); b.fill(rect(0, 0, 2.02, 0.7), { color: BLACK, z: 0.5, mat: (u, v, d, s, o) => { rubber(u, v, d, s, o); const w = Math.sin(u * 25.13); o.m *= 1.2 + w * 0.3; o.bump = w * 0.02; } }); for (const s of [-0.41, 0.41]) b.fill(rect(0, s, 2.02, 0.07), metal(YELLOW, 0.56, { edge: 0.01 })); if (q(1) > 0.35) b.fill(rect((q(2) - 0.5) * 0.8, 0, 0.42, 0.42, 0.03), metal(q(3) > 0.5 ? l.tint : CREAM, 0.85)); });
add('press', 1.35, [2, 2], 1.4, (b, _p, l) => { box(b, 1.9, 1.9, scale(l.metal, 0.5), 0.5, { mat: plated(0.6) }, 0.05); b.fill(rect(0, 0, 1.2, 1.2, 0.03), metal(STEEL, 0.6, { mat: steel })); for (const [x, y] of corners(0.75, 0.75)) b.fill(disc(x, y, 0.15), metal(STEEL, 1.6, { edge: 0.08, round: true, mat: steel, shine: 0.7 })); b.fill(rect(0, 0, 1.85, 0.62, 0.05), metal(scale(l.tint, 0.85), 1.55, { edge: 0.06 })); b.fill(disc(0, 0, 0.26), metal(DARK, 1.75, { edge: 0.06 })); b.fill(rect(0, 0.26, 1.8, 0.1), { color: YELLOW, second: BLACK, z: 1.57, mat: hazard }); });
add('furnace', 1.6, [3, 3], 1.5, (b) => { b.fill(rect(0, 0, 2.7, 2.7, 0.25), { color: rgb('#6b4436'), second: BLACK, z: 1.3, edge: 0.1, mat: tiled(0.4, 0.18) }); b.fill(ring(0, 0, 0.98, 0.14), metal(DARK, 1.6, { edge: 0.08, round: true, mat: rust })); b.fill(disc(0, 0, 0.86), { color: HOT, z: 0.9, cut: true, glow: [1.15, 0.55, 0.1], mat: (u, v, _d, s, o) => { o.m = 0.6 + hash(Math.floor(u * 9), Math.floor(v * 9), s) * 0.5; } }); b.fill(rough(disc(0.05, 0, 0.5), 0.15, 0.25, 4), { color: YELLOW, z: 0.95, cut: true, glow: [1.4, 1.05, 0.4] }); b.fill(rect(0, 1.32, 0.6, 0.3, 0.03), { color: HOT, z: 0.4, cut: true, glow: [1, 0.42, 0.06] }); }, { color: rgb('#ff8a35'), r: 9, power: 2.6 });
add('crucible', 0.95, [2, 2], 0.9, (b, p) => { b.fill(ring(0, 0, 0.7, 0.1), metal(DARK, 1, { edge: 0.07, round: true, mat: rust, second: RUST })); b.fill(rough(disc(0, 0, 0.62), 0.03, 0.2, p.seed), { color: YELLOW, z: 0.85, cut: true, glow: [1.3, 0.72, 0.18] }); b.fill(rough(disc(0.15, 0.1, 0.22), 0.12, 0.2, p.seed), { color: BLACK, z: 0.87, a: 0.7 }); for (const s of [-1, 1]) b.fill(rect(s * 0.85, 0, 0.2, 0.3, 0.04), metal(DARK, 1.1)); }, { color: rgb('#ff9a3d'), r: 6, power: 1.7 });
add('drill', 1.6, [3, 3], 1.5, (b, _p, l) => { for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; b.fill(bar(0, 0, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0.14, 0.1), metal(YELLOW, 0.7, { edge: 0.08 })); b.fill(disc(Math.cos(a) * 1.45, Math.sin(a) * 1.45, 0.22), metal(DARK, 0.3)); } b.fill(disc(0, 0, 0.75), metal(scale(l.metal, 0.7), 1.3, { mat: plated(0.35) })); b.fill(disc(0, 0, 0.5), metal(STEEL, 1.6, { edge: 0.08, mat: (u, v, _d, _s, o) => { const w = Math.sin(Math.atan2(v, u) * 3 + Math.hypot(u, v) * 22); o.m = 0.75 + w * 0.25; o.bump = w * 0.05; o.shine = 0.6; } })); b.fill(disc(0, 0, 0.14), metal(DARK, 1.8)); });
add('enginecore', 1.7, [2, 4], 1.2, (b, _p, l) => { b.fill(rect(0, 0, 1.7, 3.7, 0.3), metal(scale(l.metal, 0.6), 0.9, { edge: 0.2, round: true, mat: plated(0.6) })); b.fill(rect(0, -0.2, 0.75, 2.5, 0.35), { color: l.light, z: 0.85, cut: true, glow: dim(l.light, 0.75), mat: (_u, v, _d, _s, o) => { o.m = 0.7 + Math.sin(v * 16) * 0.3; } }); for (let i = 0; i < 6; i++) b.fill(rect(0, -1.3 + i * 0.46, 1.5, 0.15, 0.04), metal(scale(l.metal, 0.95), 1.3, { edge: 0.06, round: true, mat: steel })); b.fill(rect(0, 1.45, 1.1, 0.5, 0.08), metal(scale(l.tint, 0.85), 1.25)); for (const s of [-1, 1]) b.fill(bar(s * 0.72, -1.5, s * 0.72, 1.2, 0.07), metal(BRASS, 1.12, { edge: 0.07, round: true })); }, { color: 'light', r: 5, power: 1.2 });
add('capacitor', 0.65, [1, 1], 1.2, (b, _p, l) => { box(b, 0.95, 0.95, DARK, 0.3, { mat: painted }, 0.05); b.fill(disc(0, 0, 0.38), metal(scale(l.metal, 0.9), 1.2, { edge: 0.06, mat: ribbed(0.1) })); b.fill(ring(0, 0, 0.24, 0.035), { color: l.light, z: 1.25, glow: dim(l.light, 0.8) }); b.fill(disc(0, 0, 0.12), metal(BRASS, 1.4, { edge: 0.08, round: true, shine: 0.6 })); }, { color: 'light', r: 2.6, power: 0.4 });
add('medbed', 1.1, [1, 2], 0.5, (b, _p, l, q) => { box(b, 0.9, 1.95, WHITE, 0.42, {}, 0.14); b.fill(rect(0, 0.05, 0.7, 1.7, 0.12), { color: rgb('#8fb7bd'), z: 0.52, edge: 0.12, round: true, mat: cloth }); b.fill(rect(0, -0.65, 0.5, 0.28, 0.1), { color: WHITE, z: 0.6, edge: 0.1, round: true, mat: cloth }); b.fill(bar(0.52, -0.9, 0.52, -0.2, 0.06), metal(CREAM, 1, { edge: 0.05, round: true })); b.fill(rect(0.4, -0.86, 0.34, 0.2, 0.02), { color: GREEN, z: 1.05, glow: dim(GREEN, 0.3), mat: screen(0.5) }); if (q(1) > 0.6) b.fill(rough(disc(0.05, 0.3, 0.13), 0.06, 0.2, _p.seed), { color: rgb('#6d1713'), a: 0.75 }); void l; }, { color: rgb('#bfeeff'), r: 2.4, power: 0.3 });
add('pod', 1.1, [1, 2], 0.9, (b, _p, l, q) => { box(b, 0.95, 1.95, scale(l.metal, 0.75), 0.6, { mat: plated(0.45) }, 0.2); b.fill(rect(0, 0, 0.68, 1.6, 0.3), { color: scale(l.light, 0.5), second: WHITE, z: 0.88, edge: 0.3, round: true, drop: 0.25, mat: (u, v, _d, s, o) => { const t = Math.max(Math.abs(u) - 0.13, Math.abs(v - 0.15) - 0.45), h = Math.hypot(u, v + 0.48) - 0.11; o.m = Math.min(t, h) < 0 && q(1) > 0.25 ? 0.45 : 1 + hash(Math.floor(u * 9), Math.floor(v * 9), s) * 0.15; o.shine = 1; }, glow: dim(l.light, q(1) > 0.25 ? 0.22 : 0.04) }); lampDot(b, 0.36, 0.86, q(1) > 0.25 ? GREEN : RED, 0.66, 0.03); }, { color: 'light', r: 2.2, power: 0.35 });
add('hydro', 1.1, [2, 1], 0.5, (b, p, l, q) => { box(b, 1.92, 0.82, CREAM, 0.42, { mat: painted }, 0.06); b.fill(rect(0, 0, 1.76, 0.66, 0.04), { color: rgb('#2f241a'), z: 0.36, cut: true, mat: earth }); for (let i = 0; i < 14; i++) { const x = -0.75 + (i % 7) * 0.25, y = i < 7 ? -0.16 : 0.16; b.fill(rough(disc(x, y, 0.12 + q(i) * 0.03), 0.04, 0.1, p.seed + i), { color: scale(p.tint ?? l.leaf, 1 + q(i + 20) * 0.3), second: l.leaf2, z: 0.5 + q(i + 40) * 0.12, edge: 0.12, drop: 0.12, round: true, mat: leaves(18) }); if (q(i + 60) > 0.7) b.fill(disc(x + 0.03, y, 0.035), { color: RED, z: 0.66, edge: 0.03, round: true }); } }, { color: rgb('#d9a8ff'), r: 3, power: 0.5 });
add('weaponrack', 1, [2, 1], 0.9, (b, _p, l, q) => { box(b, 1.9, 0.4, scale(l.metal, 0.55), 0.7, {}, 0.02); for (let i = 0; i < 6; i++) { if (q(i) > 0.85) continue; const x = -0.75 + i * 0.3; b.fill(join(bar(x, -0.2, x, 0.2, 0.028), rect(x + 0.03, 0.08, 0.1, 0.13, 0.01)), metal(BLACK, 0.95, { edge: 0.02, mat: steel })); b.fill(rect(x, 0.19, 0.07, 0.09, 0.01), metal(scale(l.wood, 0.7), 0.96)); } });
add('torpedo', 1.6, [1, 3], 0.6, (b, _p, l) => { box(b, 0.8, 2.7, DARK, 0.25, { mat: plated(0.4) }, 0.03); b.fill(join(bar(0, -0.95, 0, 0.95, 0.25)), metal(CREAM, 0.7, { edge: 0.25, round: true })); b.fill(both(bar(0, -0.95, 0, 0.95, 0.25), rect(0, -1.05, 1, 0.3)), metal(RED, 0.72, { edge: 0.25, round: true })); b.fill(rect(0, 0.3, 0.5, 0.07), { color: l.tint, a: 0.9 }); for (const s of [-1, 1]) b.fill(poly([[s * 0.2, 0.85], [s * 0.4, 1.2], [s * 0.2, 1.2]]), metal(DARK, 0.55)); });
add('gunbreech', 1.6, [2, 3], 1.1, (b, _p, l) => { b.fill(disc(0, 0.2, 0.92), metal(scale(l.metal, 0.5), 0.3, { mat: plated(0.4) })); box(b, 1.15, 1.35, scale(l.metal, 0.75), 1, { mat: plated(0.45) }, 0.08); b.fill(bar(0, -0.6, 0, -1.55, 0.24, 0.2), metal(DARK, 0.95, { edge: 0.2, round: true, mat: steel })); b.fill(rect(0, 0.3, 0.6, 0.5, 0.05), metal(scale(l.tint, 0.85), 1.15)); b.fill(rect(0.72, 0.4, 0.3, 0.6, 0.04), metal(BRASS, 0.6)); lampDot(b, -0.4, 0.5, AMBER, 1.06, 0.035); });
add('turret', 1.7, [2, 2], 1.2, (b, p, l) => { const c = p.tint ?? scale(l.metal, 0.8); b.fill(disc(0, 0, 1), { color: rgb('#77766f'), z: 0.3, edge: 0.08, mat: concrete }); b.fill(disc(0, 0, 0.72), metal(scale(c, 0.8), 0.8, { edge: 0.1, mat: plated(0.4) })); for (const s of [-0.17, 0.17]) { b.fill(bar(s, 0, s, -1.45, 0.075), metal(DARK, 1.1, { edge: 0.07, round: true, mat: steel })); b.fill(rect(s, -1.45, 0.19, 0.24, 0.03), metal(BLACK, 1.14)); } b.fill(poly([[-0.5, -0.4], [0.5, -0.4], [0.62, 0.3], [0.32, 0.62], [-0.32, 0.62], [-0.62, 0.3]], 0.05), metal(c, 1.25, { edge: 0.12 })); b.fill(rect(0.24, -0.1, 0.2, 0.2, 0.03), { color: GLASS, z: 1.32, shine: 1 }); lampDot(b, -0.26, -0.12, RED, 1.32, 0.04); });
add('escapehatch', 0.8, [1, 1], 0, (b, _p, l) => { b.fill(disc(0, 0, 0.46), { color: YELLOW, second: BLACK, z: 0.05, mat: hazard }); b.fill(disc(0, 0, 0.36), metal(scale(l.metal, 0.8), 0.09, { mat: plated(0.3) })); b.fill(join(bar(-0.16, 0, 0.16, 0, 0.035), bar(0, -0.16, 0, 0.16, 0.035)), metal(RED, 0.16, { edge: 0.03, round: true })); });
add('ladder', 0.55, [1, 1], 0, (b, _p, l) => { b.fill(rect(0, 0, 0.86, 0.86, 0.04), { color: YELLOW, second: BLACK, z: 0.04, mat: hazard }); b.fill(rect(0, 0, 0.66, 0.66, 0.02), { color: rgb('#07090c'), z: -0.6, cut: true }); for (const s of [-0.17, 0.17]) b.fill(rect(s, 0, 0.045, 0.68), metal(STEEL, 0.06, { edge: 0.02, round: true })); for (let i = 0; i < 5; i++) b.fill(rect(0, -0.26 + i * 0.13, 0.36, 0.035), metal(l.metal, 0.03, { edge: 0.02, round: true })); });
add('lift', 1.1, [2, 2], 0, (b, _p, l) => { b.fill(rect(0, 0, 1.92, 1.92, 0.05), { color: YELLOW, second: BLACK, z: 0.05, mat: hazard }); b.fill(rect(0, 0, 1.62, 1.62, 0.03), metal(scale(l.metal, 0.7), 0.07, { mat: plated(0.54) })); b.fill(poly([[0, -0.34], [0.26, 0], [-0.26, 0]]), { color: l.light, z: 0.08, glow: dim(l.light, 0.4) }); b.fill(poly([[0, 0.34], [0.26, 0.08], [-0.26, 0.08]]), { color: l.light, z: 0.08, glow: dim(l.light, 0.4) }); }, { color: 'light', r: 3, power: 0.4 });
add('dentalchair', 1, [1, 2], 0.6, (b, _p, l) => { b.fill(disc(0, 0.1, 0.42), metal(DARK, 0.2)); b.fill(rect(0, 0.05, 0.6, 1.5, 0.14), { color: scale(l.tint, 0.7), z: 0.5, edge: 0.13, round: true, mat: cloth }); for (const s of [-1, 1]) { b.fill(rect(s * 0.38, 0, 0.13, 0.62, 0.05), metal(STEEL, 0.62)); b.fill(ring(s * 0.38, 0.2, 0.08, 0.02), { color: BLACK, z: 0.68 }); } b.fill(rect(0, -0.6, 0.36, 0.26, 0.1), { color: scale(l.tint, 0.85), z: 0.6, edge: 0.09, round: true, mat: cloth }); b.fill(bar(0.7, -0.5, 0.15, -0.3, 0.05), metal(STEEL, 1.15, { edge: 0.05, round: true })); });
add('command', 0.7, [1, 1], 0.6, (b, _p, l) => { b.fill(disc(0, 0, 0.58), metal(scale(l.metal, 0.6), 0.14, { mat: plated(0.3) })); b.fill(ring(0, 0, 0.52, 0.018), { color: l.light, z: 0.16, glow: dim(l.light, 0.6) }); b.fill(rect(0, 0, 0.54, 0.56, 0.12), { color: scale(l.tint, 0.65), z: 0.42, edge: 0.13, round: true, mat: cloth }); b.fill(rect(0, 0.28, 0.62, 0.16, 0.07), { color: scale(l.tint, 0.8), z: 0.9, edge: 0.07, round: true, mat: cloth }); for (const s of [-1, 1]) { b.fill(rect(s * 0.34, -0.02, 0.14, 0.52, 0.04), metal(DARK, 0.58)); lampDot(b, s * 0.34, -0.16, l.light, 0.62, 0.03); } }, { color: 'light', r: 2, power: 0.3 });
add('lantern', 0.3, [1, 1], 0, (b, _p, l) => { b.fill(disc(0, 0, 0.15), metal(DARK, 0.5)); lampDot(b, 0, 0, l.light, 0.56, 0.09); }, { color: 'light', r: 6, power: 1.3 });
add('lamppost', 0.6, [1, 1], 0, (b, _p, l) => { b.fill(disc(0, 0, 0.16), metal(DARK, 0.4)); b.fill(bar(0, 0, 0, -0.42, 0.04), metal(DARK, 2, { edge: 0.03, round: true })); b.fill(rect(0, -0.44, 0.2, 0.32, 0.06), metal(DARK, 2.05)); b.fill(rect(0, -0.44, 0.12, 0.22, 0.04), { color: WHITE, z: 2.1, glow: scale(l.light, 1.1) }); }, { color: 'light', r: 8, power: 1.9 });
add('floodlight', 0.8, [1, 1], 0.4, (b) => { for (let i = 0; i < 3; i++) { const a = i * 2.09; b.fill(bar(0, 0, Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.03), metal(DARK, 0.5)); } b.fill(rect(0, -0.12, 0.7, 0.24, 0.03), metal(YELLOW, 1.3)); for (const s of [-0.17, 0.17]) b.fill(rect(s, -0.2, 0.26, 0.1, 0.02), { color: WHITE, z: 1.34, glow: [1.1, 1.1, 1] }); }, { color: rgb('#fff3d8'), r: 9, power: 2.2 });

/* ---------------------------------------------------------------- Outdoors: built things and vehicles */

const wheels = (b: Brush, xs: number[], w: number, r = 0.3) => { for (const y of xs) for (const s of [-1, 1]) { b.fill(rect(s * w, y, 0.3, r * 2, 0.08), { color: BLACK, z: 0.62, edge: 0.07, round: true, mat: ribbed(0.1, true) }); } };
add('rover', 1.9, [2, 4], 1.1, (b, p, l) => {
  const c = p.tint ?? scale(blend(l.tint, STEEL, 0.25), 0.9);
  wheels(b, [-1.05, 0, 1.05], 0.92, 0.36);
  b.fill(rect(0, 0, 1.55, 3.2, 0.22), metal(c, 0.85, { edge: 0.14, round: true }));
  b.fill(rect(0, 0.75, 1.3, 1.4, 0.08), metal(scale(c, 0.7), 0.95, { mat: ribbed(0.14, true) }));
  b.fill(rect(0, -0.35, 1.36, 1.15, 0.24), metal(scale(c, 1.08), 1.35, { edge: 0.2, round: true }));
  b.fill(poly([[-0.5, -0.98], [0.5, -0.98], [0.58, -0.66], [-0.58, -0.66]], 0.05), { color: rgb('#2c4a58'), z: 1.27, edge: 0.04, mat: glass, second: WHITE, cut: true });
  b.fill(rect(0.32, -0.2, 0.36, 0.36, 0.06), metal(DARK, 1.42)); b.fill(bar(-0.4, 0, -0.4, 0.1, 0.02), metal(DARK, 1.9));
  for (const s of [-0.55, 0.55]) { lampDot(b, s, -1.55, WHITE, 0.8, 0.08); lampDot(b, s, 1.55, RED, 0.8, 0.06); }
  b.fill(rect(0, 1.22, 0.9, 0.3, 0.04), { color: YELLOW, second: BLACK, z: 1, mat: hazard });
});
add('truck', 2.9, [3, 6], 1.3, (b, p, l) => {
  const c = p.tint ?? l.tint;
  wheels(b, [-2, -0.3, 1, 1.9], 1.05, 0.42);
  b.fill(rect(0, 0.75, 2, 3.9, 0.06), metal(scale(l.metal, 0.5), 0.8));
  b.fill(rect(0, 0.75, 1.95, 3.8, 0.05), metal(scale(c, 0.85), 1.8, { edge: 0.05, mat: ribbed(0.24, true) }));
  b.fill(minus(rect(0, 0.75, 1.95, 3.8, 0.05), rect(0, 0.75, 1.72, 3.56)), metal(scale(c, 0.7), 1.86));
  b.fill(rect(0, -1.95, 1.85, 1.6, 0.24), metal(scale(l.metal, 0.9), 1.45, { edge: 0.2, round: true }));
  b.fill(poly([[-0.7, -2.6], [0.7, -2.6], [0.8, -2.25], [-0.8, -2.25]], 0.05), { color: rgb('#24404e'), z: 1.4, cut: true, mat: glass, second: WHITE });
  for (const s of [-0.7, 0.7]) lampDot(b, s, -2.72, WHITE, 1, 0.1);
});
add('container', 2.6, [2, 5], 1.5, (b, p, l, q) => { const c = p.tint ?? [l.tint, RUST, rgb('#2f5e74'), rgb('#7b7f42'), CREAM][Math.floor(q(1) * 5)]; b.fill(rect(0, 0, 1.9, 4.9, 0.03), metal(scale(c, 0.85), 1.7, { edge: 0.04, mat: ribbed(0.2, true) })); b.fill(minus(rect(0, 0, 1.9, 4.9, 0.03), rect(0, 0, 1.7, 4.66)), metal(scale(c, 0.68), 1.75)); bolts(b, corners(0.86, 2.36), 1.8, 0.06); if (q(3) > 0.4) b.fill(rect(0, -1.4, 0.8, 0.8, 0.02), { color: CREAM, a: 0.55, mat: (u, v, _d, s, o) => { o.m = hash(Math.floor(u * 6), Math.floor(v * 6), s) > 0.5 ? 1 : 0.4; } }); });
add('pad', 4.6, [9, 9], 0, (b, _p, l) => { b.fill(disc(0, 0, 4.4), { color: rgb('#7d7f80'), z: 0.14, edge: 0.12, mat: concrete }); b.fill(ring(0, 0, 3.95, 0.09), { color: YELLOW, second: BLACK, a: 0.85, mat: hazard }); b.fill(ring(0, 0, 2.2, 0.07), { color: CREAM, a: 0.75 }); for (let i = 0; i < 4; i++) { const a = i * 1.571; b.fill(bar(Math.cos(a) * 2.2, Math.sin(a) * 2.2, Math.cos(a) * 3.6, Math.sin(a) * 3.6, 0.06), { color: CREAM, a: 0.7 }); } b.fill(rough(disc(0, 0, 1.6), 0.7, 0.9, 8), { color: BLACK, a: 0.38 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; lampDot(b, Math.cos(a) * 4.2, Math.sin(a) * 4.2, i % 2 ? l.light : AMBER, 0.2, 0.07); } }, { color: 'light', r: 6, power: 0.6 });
add('dish', 1.7, [3, 3], 1.4, (b, _p, l) => { b.fill(disc(0, 0, 0.6), { color: rgb('#80817c'), z: 0.4, mat: concrete }); b.fill(disc(0, 0, 1.45), metal(blend(l.metal, WHITE, 0.5), 1.7, { edge: 1.45, drop: -0.6, mat: (u, v, d, s, o) => { painted(u, v, d - 0.3, s, o); const a = Math.atan2(v, u) * 8 / Math.PI; if (Math.abs(a - Math.round(a)) < 0.03 / Math.hypot(u, v)) o.m *= 0.75; } })); for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.4; b.fill(bar(0, 0, Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0.03), metal(DARK, 2.4, { edge: 0.02 })); } b.fill(disc(0, 0, 0.17), metal(l.tint, 2.6, { edge: 0.12, round: true })); });
add('solar', 1.9, [3, 2], 0.7, (b, _p, l) => { b.fill(rect(0, 0, 2.86, 1.7, 0.02), metal(STEEL, 0.7, { edge: 0.02 })); b.fill(rect(0, 0, 2.74, 1.58), { color: rgb('#1d3767'), second: rgb('#5f8fd0'), z: 0.72, shine: 1, mat: (u, v, _d, s, o) => { const a = Math.abs(u * 3 - Math.round(u * 3)) < 0.03 || Math.abs(v * 3 - Math.round(v * 3)) < 0.03; o.t = a ? 0.7 : hash(Math.floor(u * 3 + 0.5), Math.floor(v * 3 + 0.5), s) * 0.18; o.m = 0.9; } }); b.fill(rect(0, 0, 0.07, 1.7), metal(l.metal, 0.76)); });
add('stall', 1.6, [3, 2], 0.8, (b, _p, l, q) => { b.fill(rect(0, 0.55, 2.7, 0.7, 0.03), { color: l.wood, second: scale(l.wood, 0.5), z: 0.6, edge: 0.03, mat: (u, v, d, s, o) => planks(0.2)(v, u, d, s, o) }); for (let i = 0; i < 16; i++) { const c = [RED, YELLOW, GREEN, rgb('#c0713a'), VIOLET, CREAM][Math.floor(q(Math.floor(i / 4)) * 6)]; b.fill(disc(-1.15 + (i % 8) * 0.33, i < 8 ? 0.45 : 0.68, 0.09 + q(i + 30) * 0.03), { color: scale(c, 0.85), z: 0.75, edge: 0.09, round: true }); } const c2 = q(9) > 0.5 ? l.tint : RED; b.fill(rect(0, -0.32, 2.9, 1.1, 0.02), { color: c2, second: CREAM, z: 1.55, edge: 0.5, drop: 0.25, mat: (u, v, d, s, o) => { cloth(u, v, d, s, o); o.t = Math.floor((u + 9) * 2.6) % 2 ? 0.9 : 0; o.bump += Math.cos(u * 16.3) * 0.02; } }); });
add('well', 0.95, [2, 2], 0.6, (b, _p, l) => { b.fill(ring(0, 0, 0.68, 0.16), { color: l.stone, second: scale(l.stone, 0.6), z: 0.6, edge: 0.06, mat: tiled(0.3, 0.16) }); b.fill(disc(0, 0, 0.54), { color: rgb('#173540'), z: -0.6, cut: true, shine: 1 }); b.fill(bar(-0.85, 0, 0.85, 0, 0.055), { color: l.wood, z: 1.3, edge: 0.05, round: true, mat: wood }); b.fill(disc(0.1, 0, 0.12), { color: l.wood, z: 1.2, edge: 0.03, mat: wood }); });
add('fountain', 1.7, [3, 3], 0.6, (b, _p, l) => { b.fill(ring(0, 0, 1.4, 0.13), { color: scale(l.stone, 1.15), z: 0.5, edge: 0.06, mat: tiled(0.5, 0.25) }); b.fill(disc(0, 0, 1.28), { color: rgb('#3f9aa6'), second: WHITE, z: 0.3, cut: true, shine: 1, mat: (u, v, _d, _s, o) => { const r = Math.hypot(u, v), w = Math.sin(r * 22); o.m = 0.85 + w * 0.12; o.bump = w * 0.02; o.t = w > 0.93 ? 0.5 : 0; } }); b.fill(disc(0, 0, 0.5), { color: scale(l.stone, 1.15), z: 0.85, edge: 0.08, mat: concrete }); b.fill(disc(0, 0, 0.4), { color: rgb('#6fc4cc'), z: 0.8, cut: true, shine: 1 }); b.fill(disc(0, 0, 0.13), { color: WHITE, z: 1.3, edge: 0.12, round: true, shine: 0.8 }); });
add('barricade', 1.1, [2, 1], 0.8, (b, _p, _l, q) => { b.fill(poly([[-0.98, -0.2], [0.98, -0.2], [0.98, 0.2], [-0.98, 0.2]], 0.03), { color: rgb('#8b8a84'), z: 0.8, edge: 0.18, drop: 0.45, mat: concrete }); b.fill(rect(0, 0, 1.9, 0.13), { color: YELLOW, second: BLACK, z: 0.82, mat: hazard, a: 0.8 }); if (q(1) > 0.5) b.fill(rough(disc(0.6, 0.15, 0.16), 0.07, 0.12, _p.seed), { color: rgb('#6a6963'), z: 0.35, cut: true, mat: concrete }); });
add('sandbags', 1.15, [2, 1], 0.6, (b, _p, _l, q) => { for (let r = 0; r < 2; r++) for (let i = 0; i < 4 - r; i++) { const x = -0.78 + i * 0.52 + r * 0.26; b.fill(rough(rect(x, (r ? 0 : i % 2 ? 0.05 : -0.05), 0.5, 0.32 - r * 0.03, 0.13), 0.02, 0.12, _p.seed + i + r * 9), { color: scale(rgb('#9c8a62'), 0.85 + q(i + r * 5) * 0.25), z: 0.3 + r * 0.26, edge: 0.14, round: true, mat: cloth }); } });
add('fence', 1.05, [2, 1], 0.4, (b, _p, l) => { for (const x of [-1, 0, 1]) b.fill(rect(x, 0, 0.11, 0.11, 0.02), { color: l.wood, z: 0.8, edge: 0.02, mat: wood }); for (const y of [-0.035, 0.035]) b.fill(rect(0, y, 2, 0.045), { color: scale(l.wood, 1.1), z: 0.6, edge: 0.01, mat: (u, v, d, s, o) => wood(v, u, d, s, o) }); });
add('crop', 0.8, [1, 1], 0, (b, p, l, q) => { b.fill(rect(0, 0, 1, 0.8, 0.1), { color: rgb('#4a3524'), z: 0.08, edge: 0.2, round: true, mat: earth, a: 0.9 }); for (let i = 0; i < 3; i++) b.fill(rough(disc(-0.33 + i * 0.33, (q(i) - 0.5) * 0.12, 0.17 + q(i + 4) * 0.05), 0.07, 0.12, p.seed + i), { color: scale(p.tint ?? l.leaf2, 0.85 + q(i + 9) * 0.35), second: scale(l.leaf, 1.2), z: 0.34 + q(i + 13) * 0.12, edge: 0.17, drop: 0.2, round: true, mat: leaves(17) }); });
add('haystack', 0.95, [2, 2], 0.8, (b, p) => { b.fill(rough(disc(0, 0, 0.8), 0.06, 0.2, p.seed), { color: rgb('#c2a050'), second: rgb('#8e6f2f'), z: 0.95, edge: 0.75, round: true, mat: (u, v, _d, s, o) => { const a = Math.atan2(v, u); o.m = 0.7 + hash(Math.floor(a * 40), Math.floor(Math.hypot(u, v) * 9), s) * 0.5; o.t = hash(Math.floor(a * 60), 3, s) * 0.5; } }); });
add('orepile', 1.2, [2, 2], 0.7, (b, p, l, q) => { b.fill(rough(disc(0, 0, 0.85), 0.14, 0.4, p.seed), { color: scale(l.stone, 0.75), z: 0.6, edge: 0.8, drop: 0.6, mat: rock, second: BLACK }); for (let i = 0; i < 18; i++) { const a = q(i) * 6.28, r = Math.sqrt(q(i + 20)) * 0.75; b.fill(poly(blob(6, 0.09 + q(i + 40) * 0.09, (j) => q(j + i), 0.25).map(([u, v]) => [u + Math.cos(a) * r, v + Math.sin(a) * r])), { color: q(i + 60) > 0.75 ? (p.tint ?? BRASS) : scale(l.stone, 0.9), z: 0.75 - r * 0.6, edge: 0.07, drop: 0.09, mat: rock, second: scale(l.stone, 0.6), shine: q(i + 60) > 0.75 ? 0.9 : 0 }); } });
add('minecart', 1, [1, 2], 0.7, (b, _p, l) => { box(b, 0.86, 1.4, RUST, 0.75, { mat: rust, second: DARK }, 0.06); b.fill(rect(0, 0, 0.7, 1.22, 0.04), { color: scale(l.stone, 0.7), z: 0.72, cut: true, mat: rock, second: BRASS }); for (const y of [-0.5, 0.5]) for (const s of [-1, 1]) b.fill(rect(s * 0.47, y, 0.09, 0.3, 0.02), metal(DARK, 0.3)); });
add('rail', 1.05, [1, 2], 0, (b, _p, l) => { for (let i = 0; i < 4; i++) b.fill(rect(0, -0.75 + i * 0.5, 0.94, 0.19, 0.02), { color: scale(l.wood, 0.65), z: 0.05, edge: 0.02, mat: (u, v, d, s, o) => wood(v, u, d, s, o) }); for (const s of [-0.3, 0.3]) b.fill(rect(s, 0, 0.07, 2.02), metal(STEEL, 0.13, { edge: 0.02, mat: steel, shine: 0.6 })); });
add('obelisk', 1.2, [2, 2], 1.8, (b, _p) => { b.fill(rect(0, 0, 1.9, 1.9, 0.04), { color: rgb('#4c5a5a'), z: 0.25, edge: 0.06, mat: concrete }); b.fill(rect(0, 0, 1.05, 1.05, 0.02), { color: rgb('#3b4747'), z: 2.3, edge: 0.52, drop: 0.9, mat: concrete, shine: 0.3 }); for (const s of [-1, 1]) { b.fill(rect(s * 0.32, 0, 0.035, 0.5), { color: RUNE, z: 2.05, glow: dim(RUNE, 0.9) }); b.fill(rect(0, s * 0.32, 0.5, 0.035), { color: RUNE, z: 2.05, glow: dim(RUNE, 0.9) }); } b.fill(rect(0, 0, 0.1, 0.1), { color: RUNE, z: 2.35, glow: RUNE }); }, { color: RUNE, r: 5, power: 1 });
add('pillar', 0.6, [1, 1], 1.5, (b, p, l) => { const c = p.tint ?? l.stone; b.fill(rect(0, 0, 0.98, 0.98, 0.03), { color: c, z: 0.2, edge: 0.05, mat: concrete }); b.fill(disc(0, 0, 0.4), { color: scale(c, 1.12), z: 1.6, edge: 0.05, mat: concrete }); b.fill(disc(0, 0, 0.3), { color: scale(c, 1.2), z: 1.66, edge: 0.04, mat: concrete }); });
add('brokenpillar', 1.3, [2, 1], 0.6, (b, p, l) => { const c = p.tint ?? l.stone; b.fill(rect(-0.7, 0, 0.95, 0.95, 0.03), { color: c, z: 0.2, edge: 0.05, mat: concrete }); b.fill(rough(disc(-0.7, 0, 0.38), 0.05, 0.15, p.seed), { color: scale(c, 1.05), z: 0.55, edge: 0.1, mat: rock, second: scale(c, 0.6) }); b.fill(rough(bar(0.05, 0.05, 1, 0.2, 0.34), 0.03, 0.2, p.seed), { color: scale(c, 1.05), z: 0.62, edge: 0.32, round: true, mat: concrete }); b.fill(rect(0.45, 0.1, 0.03, 0.64), { color: BLACK, a: 0.5 }); });
add('rubble', 1.2, [2, 2], 0.4, (b, p, l, q) => { b.fill(rough(disc(0, 0, 0.8), 0.25, 0.5, p.seed), { color: scale(l.stone, 0.8), z: 0.12, edge: 0.4, mat: earth, second: l.stone, a: 0.9 }); for (let i = 0; i < 13; i++) { const a = q(i) * 6.28, r = Math.sqrt(q(i + 20)) * 0.9, w = 0.12 + q(i + 40) * 0.24, t = q(i + 50) * 3, c = Math.cos(t), s = Math.sin(t), x = Math.cos(a) * r, y = Math.sin(a) * r, h = w * 0.6; b.fill(poly([[-w, -h], [w * 0.8, -h], [w, h * 0.7], [-w * 0.7, h]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c])), { color: scale(p.tint ?? l.stone, 0.85 + q(i + 60) * 0.35), z: 0.18 + q(i + 70) * 0.3, edge: 0.04, mat: concrete }); } });
add('sarcophagus', 1.3, [2, 3], 0.7, (b, _p, l) => { b.fill(rect(0, 0, 1.5, 2.6, 0.06), { color: scale(l.stone, 0.85), z: 0.4, edge: 0.05, mat: concrete }); b.fill(poly([[-0.4, -1.1], [0.4, -1.1], [0.58, -0.6], [0.4, 1.12], [-0.4, 1.12], [-0.58, -0.6]], 0.04), { color: rgb('#5a6a6a'), z: 0.8, edge: 0.14, mat: concrete, shine: 0.3 }); b.fill(ring(0, -0.55, 0.22, 0.025), { color: RUNE, z: 0.84, glow: dim(RUNE, 0.7) }); b.fill(rect(0, 0.3, 0.035, 1.1), { color: RUNE, z: 0.84, glow: dim(RUNE, 0.7) }); }, { color: RUNE, r: 3, power: 0.5 });
add('sentinel', 0.8, [1, 1], 1, (b) => { b.fill(poly(star(3, 0.62, 0.3, () => 0.5, 0, 0.52), 0.06), { color: rgb('#566766'), z: 0.8, edge: 0.16, mat: steel, shine: 0.4 }); b.fill(disc(0, 0, 0.3), { color: rgb('#6d807e'), z: 1.35, edge: 0.24, round: true, mat: steel, shine: 0.5 }); b.fill(disc(0, -0.12, 0.09), { color: RUNE, z: 1.4, glow: RUNE }); }, { color: RUNE, r: 3, power: 0.5 });
add('grave', 0.75, [1, 2], 0.4, (b, _p, l, q) => { b.fill(rough(rect(0, 0.25, 0.75, 1.3, 0.2), 0.05, 0.2, _p.seed), { color: rgb('#55432f'), z: 0.14, edge: 0.25, round: true, mat: earth, a: 0.8 }); b.fill(rect(0, -0.62, 0.68, 0.2, 0.06), { color: scale(l.stone, 0.9 + q(1) * 0.3), z: 0.7, edge: 0.05, mat: concrete }); });
add('buoy', 1.2, [2, 2], 0, (b, _p, l) => { b.fill(disc(0, 0, 0.62), metal(YELLOW, 0.6, { edge: 0.3, round: true, mat: plated(0.4) })); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; b.fill(bar(Math.cos(a) * 0.5, Math.sin(a) * 0.5, Math.cos(a) * 1.1, Math.sin(a) * 1.1, 0.03), metal(STEEL, 0.5)); } b.fill(disc(0, 0, 0.18), { color: l.light, z: 0.75, glow: l.light }); }, { color: 'light', r: 6, power: 1.4 });

/* ---------------------------------------------------------------- How people live elsewhere */

const thatch = (n: number) => (u: number, v: number, _d: number, s: number, o: { m: number; t: number; bump: number }) => { const a = Math.atan2(v, u), r = Math.hypot(u, v), k = hash(Math.floor(a * n), Math.floor(r * 5 + hash(Math.floor(a * n), 3, s) * 3), s); o.m = 0.72 + k * 0.42; o.t = k > 0.8 ? 0.35 : 0; o.bump = (k - 0.5) * 0.05; };
add('hut', 2.3, [4, 4], 2, (b, p, l, q) => {
  b.fill(rough(disc(0, 0, 1.95), 0.07, 0.3, p.seed), { color: rgb('#a5864c'), second: rgb('#5f4a26'), z: 2.1, edge: 1.9, drop: 1.25, mat: thatch(16) });
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + q(i) * 0.2; b.fill(bar(Math.cos(a) * 0.3, Math.sin(a) * 0.3, Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0.03), { color: l.bark, z: 1.2 + 0.05, a: 0.75 }); }
  b.fill(disc(0, 0, 0.3), { color: scale(l.bark, 1.1), z: 2.2, edge: 0.12, round: true, mat: wood }); b.fill(disc(0, 0, 0.17), { color: BLACK, z: 2.05, cut: true });
  b.fill(poly([[-0.42, 1.62], [0.42, 1.62], [0.5, 2.15], [-0.5, 2.15]], 0.04), { color: scale(l.flesh, 0.6), second: rgb('#6d5236'), z: 1.05, edge: 0.3, mat: cloth });
});
add('shelter', 1.75, [3, 3], 1.4, (b, p, l) => {
  const c = p.tint ?? blend(CREAM, l.tint, 0.18);
  b.fill(rect(0, 1.25, 0.95, 0.75, 0.12), metal(l.metal, 0.95, { edge: 0.1, mat: ribbed(0.14) })); b.fill(rect(0, 1.62, 0.6, 0.06), metal(YELLOW, 0.97)); lampDot(b, 0, 1.35, l.light, 1, 0.07);
  b.fill(disc(0, 0, 1.38), { color: scale(c, 0.6), z: 0.12, edge: 0.1, mat: rubber });
  b.fill(disc(0, 0, 1.28), { color: c, second: WHITE, z: 1.6, edge: 1.28, round: true, mat: cloth, shine: 0.25 });
  for (let i = 0; i < 4; i++) { const a = i * 0.785; b.fill(bar(-Math.cos(a) * 1.18, -Math.sin(a) * 1.18, Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0.028), { color: l.tint, a: 0.85 }); }
  b.fill(disc(0, 0, 0.24), metal(STEEL, 1.66, { edge: 0.05 }));
});
add('glassdome', 3.4, [6, 6], 1.8, (b, p, l, q) => {
  b.fill(disc(0, 0, 2.95), metal(l.metal, 0.5, { edge: 0.12, mat: plated(0.7) })); b.fill(ring(0, 0, 2.8, 0.05), { color: l.tint, z: 0.55 });
  b.fill(disc(0, 0, 2.55), { color: rgb('#3d3020'), z: 0.3, cut: true, mat: earth });
  for (let i = 0; i < 46; i++) { const a = q(i) * 6.28, r = Math.sqrt(q(i + 60)) * 2.35; b.fill(rough(disc(Math.cos(a) * r, Math.sin(a) * r, 0.2 + q(i + 120) * 0.26), 0.08, 0.16, p.seed + i), { color: scale(blend(l.leaf, l.leaf2, q(i + 180) * 0.7), 0.85 + q(i + 9) * 0.4), second: l.leaf2, z: 0.55 + q(i + 30) * 0.4, edge: 0.25, round: true, mat: leaves(12) }); }
  b.fill(rect(0, 0, 0.5, 4.9), { color: CREAM, z: 0.42, cut: true, mat: concrete });
  // Panes, with their frame and one long highlight
  b.fill(disc(0, 0, 2.55), { color: scale(GLASS, 1.15), a: 0.2, z: 1.7, edge: 2.5, round: true, shine: 1 });
  for (let i = 0; i < 6; i++) { const a = i * 0.524; b.fill(bar(-Math.cos(a) * 2.55, -Math.sin(a) * 2.55, Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0.035), { color: WHITE, z: 1.85, edge: 0.03 }); }
  for (const r of [0.85, 1.7]) b.fill(ring(0, 0, r, 0.03), { color: WHITE, z: 1.84, edge: 0.03 });
  for (const [r, w] of [[2.1, 0.09], [1.25, 0.06]]) b.fill(both(ring(0, 0, r, w), poly([[0, 0], [-4, -1.2], [-1.2, -4]])), { color: WHITE, a: 0.5 });
}, { color: rgb('#d9f0c8'), r: 6, power: 0.7 });
add('heater', 0.6, [1, 1], 0.9, (b, _p, l) => {
  b.fill(poly([[-0.34, -0.34], [0.34, -0.34], [0.34, 0.34], [-0.34, 0.34]], 0.1), metal(scale(l.metal, 0.6), 0.5, { edge: 0.08 }));
  for (let i = 0; i < 3; i++) b.fill(ring(0, 0, 0.27 - i * 0.09, 0.022), { color: HOT, z: 0.72 + i * 0.08, edge: 0.03, glow: [1, 0.4, 0.1] });
  bolts(b, corners(0.27, 0.27), 0.54);
}, { color: rgb('#ff9a55'), r: 5.5, power: 1.4 });
add('jar', 0.45, [1, 1], 0.7, (b, _p, _l, q) => { const c = blend(rgb('#a5603a'), rgb('#c79a6a'), q(1)); for (const [x, y, r] of q(2) > 0.5 ? [[0, 0, 0.36]] : [[-0.17, -0.12, 0.26], [0.2, 0.14, 0.21]]) { b.fill(disc(x, y, r), { color: c, second: scale(c, 0.6), z: 0.8, edge: r, drop: 0.55, round: true, mat: earth, shine: 0.25 }); b.fill(ring(x, y, r * 0.42, 0.035), { color: scale(c, 1.2), z: 0.86, edge: 0.03 }); b.fill(disc(x, y, r * 0.36), { color: BLACK, z: 0.6, cut: true }); b.fill(ring(x, y, r * 0.76, 0.012), { color: CREAM, a: 0.7 }); } });
add('cart', 2.1, [2, 4], 0.9, (b, _p, l, q) => {
  for (const x of [-0.82, 0.82]) { b.fill(rect(x, 0.45, 0.14, 1.35, 0.06), { color: scale(l.wood, 0.7), z: 0.95, edge: 0.05, mat: wood }); b.fill(disc(x, 0.45, 0.1), metal(DARK, 1)); }
  b.fill(rect(0, 0.45, 1.36, 2.3, 0.04), { color: l.wood, second: scale(l.wood, 0.5), z: 0.72, edge: 0.04, mat: planks(0.24) }); b.fill(rect(0, 0.45, 1.16, 2.1), { color: scale(l.wood, 0.75), z: 0.58, cut: true, mat: planks(0.24) });
  for (const x of [-0.42, 0.42]) b.fill(bar(x, -0.7, x * 0.8, -1.9, 0.045), { color: l.wood, z: 0.5, edge: 0.04, round: true, mat: wood });
  for (let i = 0; i < 7; i++) b.fill(rough(rect((q(i) - 0.5) * 0.75, -0.25 + q(i + 9) * 1.4, 0.38, 0.34, 0.12), 0.04, 0.12, i), { color: blend(CREAM, i % 3 ? rgb('#8f7446') : l.tint, 0.55), z: 0.78 + q(i + 20) * 0.15, edge: 0.12, round: true, mat: cloth });
});
add('woodpile', 1.1, [2, 1], 0.7, (b, _p, l, q) => { for (let r = 0; r < 3; r++) for (let i = 0; i < 7 - r; i++) { const x = -0.8 + i * 0.265 + r * 0.13; b.fill(bar(x, -0.36, x, 0.36 - q(i + r * 9) * 0.06, 0.12), { color: scale(l.bark, 1 + q(i + r * 7) * 0.35), second: scale(l.bark, 0.55), z: 0.24 + r * 0.2, edge: 0.12, round: true, mat: wood }); b.fill(disc(x, 0.35, 0.085), { color: rgb('#c9a56f'), z: 0.25 + r * 0.2, edge: 0.02 }); } });
add('snowbank', 1.3, [2, 1], 0.5, (b, p, _l, q) => { b.fill(rough(oval(0, 0, 1.05, 0.42), 0.12, 0.35, p.seed), { color: rgb('#e6eff5'), second: rgb('#b9cddb'), z: 0.55, edge: 0.42, round: true, mat: earth }); for (let i = 0; i < 4; i++) b.fill(rough(disc(-0.7 + i * 0.45, (q(i) - 0.5) * 0.3, 0.17), 0.05, 0.1, i), { color: WHITE, z: 0.62, edge: 0.15, round: true }); });
add('netrack', 1.15, [2, 1], 0.8, (b, _p, l, q) => {
  for (const x of [-0.88, 0.88]) for (const y of [-0.26, 0.26]) b.fill(bar(x, y, x, 0, 0.045), { color: l.bark, z: 1, edge: 0.04, round: true, mat: wood });
  b.fill(bar(-0.95, 0, 0.95, 0, 0.045), { color: l.bark, z: 1.12, edge: 0.04, round: true, mat: wood });
  const hide = q(1) > 0.55, c = hide ? rgb('#8d6a4a') : rgb('#7f8f86');
  b.fill({ box: [-0.8, -0.32, 0.8, 0.32], d: (u, v) => { const e = Math.max(Math.abs(u) - 0.76 - Math.sin(v * 9) * 0.03, Math.abs(v) - 0.27 - Math.sin(u * 7) * 0.04); return hide ? e : Math.max(e, 0.022 - Math.min(Math.abs(((u + v) * 7) % 1) / 7, Math.abs(((u - v + 9) * 7) % 1) / 7)); } }, { color: c, second: scale(c, 1.4), z: 0.96, edge: 0.2, mat: hide ? cloth : undefined });
});
add('shade', 2.1, [3, 3], 0, (b, p, l, q) => {
  const c = p.tint ?? [rgb('#c98a4b'), rgb('#b5573f'), rgb('#d8c39a'), l.tint][Math.floor(q(1) * 4)];
  for (const [x, y] of corners(1.38, 1.38)) { b.fill(disc(x, y, 0.07), { color: l.bark, z: 1.9, edge: 0.05, mat: wood }); b.fill(bar(x, y, x * 0.86, y * 0.86, 0.015), { color: CREAM, z: 1.88 }); }
  b.fill({ box: [-1.3, -1.3, 1.3, 1.3], d: (u, v) => Math.max(Math.abs(u) + v * v * 0.16, Math.abs(v) + u * u * 0.16) - 1.24 }, { color: c, second: scale(c, 1.35), z: 1.85, edge: 0.9, drop: 0.3, mat: (u, v, d, s, o) => { cloth(u, v, d, s, o); if (((u + 9) * 1.7) % 1 < 0.42) o.m *= 0.8; } });
});
add('boat', 2.7, [2, 5], 0.8, (b, p, l) => {
  const c = p.tint ?? blend(l.tint, CREAM, 0.45), hull = poly([[0, -2.45], [0.55, -1.6], [0.84, -0.4], [0.8, 1.9], [0.55, 2.3], [-0.55, 2.3], [-0.8, 1.9], [-0.84, -0.4], [-0.55, -1.6]], 0.05);
  b.fill({ box: [-1.15, -2.8, 1.15, 2.8], d: (u, v) => Math.abs(hull.d(u, v) - 0.16) - 0.05 }, { color: WHITE, a: 0.3 });
  b.fill(hull, { color: c, second: scale(c, 0.6), z: 0.62, edge: 0.12, mat: painted, shine: 0.3 });
  b.fill({ box: hull.box, d: (u, v) => hull.d(u, v) + 0.16 }, { color: l.wood, second: scale(l.wood, 0.55), z: 0.42, cut: true, mat: planks(0.2) });
  b.fill(rect(0, 0.75, 0.94, 1.05, 0.14), { color: scale(CREAM, 0.92), second: l.wood, z: 1.05, edge: 0.14, mat: planks(0.16) }); b.fill(ring(0.2, 0.95, 0.13, 0.025), metal(STEEL, 1.1)); b.fill(poly([[-0.4, 0.2], [0.4, 0.2], [0.46, 0.42], [-0.46, 0.42]]), { color: rgb('#2c4a58'), z: 1.02, mat: glass, second: WHITE, shine: 1 });
  for (const y of [-1.1, -0.45]) b.fill(rect(0, y, 1.3, 0.2, 0.03), { color: scale(l.wood, 1.15), z: 0.56, edge: 0.03, mat: wood });
  b.fill(rect(0, 2.2, 0.42, 0.34, 0.06), metal(DARK, 0.8)); b.fill(ring(-0.4, -0.75, 0.16, 0.05), { color: HOT, z: 0.6, edge: 0.04 });
});
add('canoe', 2.1, [1, 4], 0.4, (b, _p, l) => { const h = poly([[0, -1.95], [0.36, -1], [0.4, 0.8], [0, 1.95], [-0.4, 0.8], [-0.36, -1]], 0.06); b.fill(h, { color: l.bark, second: scale(l.bark, 0.6), z: 0.45, edge: 0.1, mat: wood }); b.fill({ box: h.box, d: (u, v) => h.d(u, v) + 0.12 }, { color: scale(l.bark, 0.6), z: 0.2, cut: true, mat: wood }); for (const y of [-0.6, 0.5]) b.fill(rect(0, y, 0.62, 0.14), { color: l.wood, z: 0.42, mat: wood }); b.fill(bar(0.1, -0.4, 0.3, 1.2, 0.03, 0.07), { color: l.wood, z: 0.5 }); });
add('kelp', 0.8, [1, 1], 0, (b, p, _l, q) => { for (let i = 0; i < 7; i++) { const x = (q(i) - 0.5) * 0.9, y = (q(i + 9) - 0.5) * 0.8, a = q(i + 18) * 6.28; b.fill(rough(oval(x, y, 0.12, 0.3), 0.07, 0.14, p.seed + i), { color: blend(rgb('#4f7a35'), rgb('#a39a3a'), q(i + 27)), second: rgb('#c0b85a'), z: 0.04, a: 0.85, mat: leaves(9) }); b.fill(bar(x, y, x + Math.cos(a) * 0.4, y + Math.sin(a) * 0.4, 0.03, 0.01), { color: rgb('#5e7f33'), z: 0.05, a: 0.8 }); } b.fill(disc(0, 0, 0.1), { color: HOT, z: 0.18, edge: 0.09, round: true }); });
add('turbine', 2, [3, 3], 1.5, (b, p, l, q) => {
  b.fill(disc(0, 0, 0.55), { color: rgb('#8f8f8a'), z: 0.3, edge: 0.08, mat: concrete }); b.fill(disc(0, 0, 0.2), metal(WHITE, 1.6, { edge: 0.06 }));
  const t = q(1) * 2.1; b.fill(rect(0, 0, 0.34, 1.1, 0.12), metal(WHITE, 2.1, { edge: 0.12, round: true }));
  for (let i = 0; i < 3; i++) { const a = t + i * 2.094, c = Math.cos(a), s = Math.sin(a); b.fill(poly([[c * 0.1 - s * 0.09, s * 0.1 + c * 0.09], [c * 1.9, s * 1.9], [c * 0.35 + s * 0.17, s * 0.35 - c * 0.17]], 0.02), metal(WHITE, 2.15, { edge: 0.05 })); b.fill(bar(c * 1.55, s * 1.55, c * 1.85, s * 1.85, 0.035), { color: RED, z: 2.17 }); }
  b.fill(disc(0, 0, 0.17), metal(l.tint, 2.3, { edge: 0.14, round: true })); void p;
});

/* ---------------------------------------------------------------- Craft and wreckage */

const thruster = (b: Brush, x: number, y: number, r: number, z: number, lit: RGB | null) => { b.fill(poly([[x - r * 0.7, y - r], [x + r * 0.7, y - r], [x + r, y + r * 0.8], [x - r, y + r * 0.8]]), metal(DARK, z, { edge: 0.05, mat: ribbed(0.09, true) })); b.fill(rect(x, y + r * 0.8, r * 1.5, r * 0.35, 0.03), { color: BLACK, z: z - 0.05, glow: lit ? dim(lit, 0.9) : undefined }); };
add('shuttle', 4.1, [6, 8], 1.8, (b, p, l) => {
  const c = p.tint ?? blend(l.metal, WHITE, 0.35), t = l.tint;
  for (const s of [-1, 1]) {
    thruster(b, s * 0.62, 3.2, 0.42, 1.1, l.light);
    b.fill(poly([[s * 0.9, -0.6], [s * 2.75, 1.7], [s * 2.75, 2.75], [s * 0.9, 2.45]], 0.08), metal(scale(c, 0.85), 1, { edge: 0.12, mat: plated(0.7) }));
    b.fill(poly([[s * 1.95, 0.72], [s * 2.25, 1.1], [s * 2.25, 2.6], [s * 1.95, 2.56]]), metal(t, 1.02, { edge: 0.02 }));
    b.fill(rect(s * 2.72, 2.05, 0.26, 1.7, 0.08), metal(DARK, 1.25, { edge: 0.06 }));
    lampDot(b, s * 2.72, 1.15, s > 0 ? GREEN : RED, 1.3, 0.07);
  }
  b.fill(poly([[-0.42, -3.6], [0.42, -3.6], [0.95, -2.4], [1.15, -0.4], [1.12, 2.7], [0.75, 3.1], [-0.75, 3.1], [-1.12, 2.7], [-1.15, -0.4], [-0.95, -2.4]], 0.14), metal(c, 1.6, { edge: 0.5, round: true, drop: 0.65, mat: plated(0.62) }));
  b.fill(rect(0, 0.95, 0.66, 3.3, 0.1), metal(scale(c, 0.82), 1.72, { edge: 0.08, mat: ribbed(0.3, true) }));
  b.fill(rect(0, 0.2, 2.2, 0.26), metal(t, 1.63, { edge: 0.02 }));
  b.fill(poly([[-0.34, -3.05], [0.34, -3.05], [0.62, -2.15], [-0.62, -2.15]], 0.06), { color: rgb('#1f3c4c'), second: WHITE, z: 1.66, edge: 0.08, mat: glass });
  b.fill(rect(0, -2.6, 0.05, 0.95), metal(DARK, 1.7));
  for (const s of [-1, 1]) b.fill(poly([[s * 0.72, 2], [s * 0.98, 3.4], [s * 0.72, 3.4]], 0.03), metal(t, 2.2, { edge: 0.04 }));
  b.fill(rect(0, 1.4, 0.4, 0.4, 0.05), metal(DARK, 1.8)); 
}, { color: 'light', r: 4, power: 0.5 });
add('fighter', 2.4, [4, 5], 1.2, (b, p, l) => { const c = p.tint ?? scale(l.metal, 0.9); for (const s of [-1, 1]) { b.fill(poly([[s * 0.3, -0.5], [s * 1.75, 1], [s * 1.75, 1.45], [s * 0.3, 1.3]], 0.04), metal(scale(c, 0.85), 0.75, { mat: plated(0.4) })); b.fill(bar(s * 1.72, 0.1, s * 1.72, 1.5, 0.07), metal(DARK, 0.9, { edge: 0.06, round: true })); b.fill(poly([[s * 0.9, 0.2], [s * 1.15, 0.45], [s * 1.15, 1.35], [s * 0.9, 1.32]]), metal(l.tint, 0.78)); thruster(b, s * 0.26, 1.55, 0.22, 0.85, null); } b.fill(poly([[0, -2.1], [0.3, -1], [0.45, 0.5], [0.4, 1.5], [-0.4, 1.5], [-0.45, 0.5], [-0.3, -1]], 0.05), metal(c, 1.05, { edge: 0.25, round: true, mat: plated(0.4) })); b.fill(oval(0, -0.55, 0.2, 0.52), { color: rgb('#1f3c4c'), second: WHITE, z: 1.28, edge: 0.2, round: true, mat: glass }); });
add('lifepod', 1.4, [2, 3], 1, (b, p, l) => { b.fill(rough(disc(0, 0.3, 1.15), 0.3, 0.5, p.seed), { color: BLACK, a: 0.5 }); b.fill(oval(0, 0, 0.85, 1.2), metal(CREAM, 1.1, { edge: 0.7, round: true, drop: 0.9, mat: plated(0.5) })); b.fill(both(oval(0, 0, 0.85, 1.2), rect(0, 0.35, 2, 0.24)), metal(rgb('#c4572a'), 1.12, { edge: 0.6, round: true, drop: 0.8 })); b.fill(rect(0, -0.35, 0.6, 0.62, 0.1), { color: BLACK, z: 0.7, cut: true }); b.fill(rect(0.62, -0.5, 0.5, 0.6, 0.08), metal(CREAM, 0.35)); lampDot(b, 0, 0.75, RED, 1.05, 0.06); void l; }, { color: rgb('#ff6a4a'), r: 3, power: 0.5 });
add('hullplate', 1.3, [2, 2], 0.4, (b, p, l, q) => { const c = q(1) > 0.6 ? l.tint : l.metal; b.fill(rough(poly(blob(7, 0.85, q, 0.35)), 0.07, 0.2, p.seed), metal(scale(c, 0.75), 0.18 + q(2) * 0.2, { edge: 0.05, mat: plated(0.4), second: BLACK })); b.fill(rough(disc(0.3, 0.2, 0.4), 0.2, 0.3, p.seed + 1), { color: BLACK, a: 0.5 }); for (let i = 0; i < 3; i++) { const a = q(i + 5) * 6.28; b.fill(bar(Math.cos(a) * 0.5, Math.sin(a) * 0.5, Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0.03, 0.02), metal(DARK, 0.4, { edge: 0.03, round: true })); } });
add('scrap', 0.9, [1, 1], 0.2, (b, p, l, q) => { for (let i = 0; i < 9; i++) { const x = (q(i) - 0.5) * 1.3, y = (q(i + 10) - 0.5) * 1.3, a = q(i + 20) * 6.28, r = 0.08 + q(i + 30) * 0.2; if (i % 3) b.fill(poly(blob(5, r, (j) => q(j + i * 6), 0.4).map(([u, v]) => [u + x, v + y])), metal(scale(i % 2 ? l.metal : RUST, 0.7), 0.08 + q(i + 40) * 0.14, { edge: 0.03, mat: rust, second: BLACK })); else b.fill(bar(x, y, x + Math.cos(a) * 0.4, y + Math.sin(a) * 0.4, 0.024), metal(DARK, 0.14, { edge: 0.02, round: true })); } void p; });
add('wreckengine', 1.8, [2, 3], 1.2, (b, p, l) => { b.fill(rough(disc(0, 0.6, 1.35), 0.5, 0.7, p.seed), { color: BLACK, a: 0.6 }); b.fill(rough(rect(0, -0.2, 1.35, 2.2, 0.4), 0.07, 0.3, p.seed), metal(scale(l.metal, 0.6), 1.1, { edge: 0.5, round: true, drop: 0.9, mat: plated(0.45), second: RUST })); b.fill(ring(0, 0.95, 0.55, 0.13), metal(DARK, 1, { edge: 0.08, round: true, mat: rust, second: RUST })); b.fill(disc(0, 0.95, 0.44), { color: BLACK, z: 0.4, cut: true, glow: [0.6, 0.2, 0.03], mat: (u, v, _d, _s, o) => { o.m = Math.sin(Math.atan2(v - 0.95, u) * 14) > 0 ? 2.2 : 0.7; } }); for (let i = 0; i < 4; i++) b.fill(bar(-0.4 + i * 0.27, -1.1, -0.5 + i * 0.35, -1.55, 0.035), metal(BRASS, 0.7, { edge: 0.03, round: true })); }, { color: HOT, r: 4, power: 0.8 });
add('fire', 0.9, [1, 1], 0, (b, p, _l, q) => { b.fill(rough(disc(0, 0, 0.6), 0.25, 0.3, p.seed), { color: BLACK, a: 0.75 }); for (let i = 0; i < 5; i++) { const x = (q(i) - 0.5) * 0.6, y = (q(i + 6) - 0.5) * 0.6, r = 0.17 + q(i + 12) * 0.12; b.fill(rough(disc(x, y, r), 0.1, 0.16, p.seed + i), { color: HOT, z: 0.3, edge: r, glow: [1, 0.42, 0.06], a: 0.9 }); b.fill(rough(disc(x, y, r * 0.5), 0.05, 0.1, p.seed + i + 9), { color: YELLOW, z: 0.4, glow: [1.1, 0.85, 0.35], a: 0.9 }); } }, { color: rgb('#ff8a3a'), r: 6, power: 1.5 });
add('asteroid', 3.2, [4, 4], 1.5, (b, p, l, q) => { const r = 1.9; b.fill(rough(poly(blob(11, r, q, 0.22), 0.2), 0.12, 0.6, p.seed), { color: p.tint ?? scale(l.stone, 0.95), second: scale(l.stone, 0.6), z: 1.9, edge: r * 0.95, round: true, drop: 1.7, mat: rock }); for (let i = 0; i < 6; i++) { const a = q(i + 70) * 6.28, d = q(i + 80) * 1.1, x = Math.cos(a) * d, y = Math.sin(a) * d, k = 0.16 + q(i + 90) * 0.26; b.fill(disc(x, y, k), { color: scale(l.stone, 0.62), z: 1.62 - d * 0.35, cut: true, a: 0.75, edge: k, drop: -0.16, mat: earth, second: l.stone }); } });
add('collector', 1.2, [2, 2], 1.2, (b, _p, l) => { b.fill(disc(0, 0, 0.5), metal(DARK, 0.5, { mat: plated(0.3) })); for (let i = 0; i < 6; i++) { const a = i * 1.047; b.at2(Math.cos(a) * 0.72, Math.sin(a) * 0.72, () => b.fill(disc(0, 0, 0.36), { color: rgb('#5f7c96'), z: 1.1, edge: 0.03, shine: 1, mat: glass })); } b.fill(disc(0, 0, 0.22), { color: l.light, z: 1.35, glow: dim(l.light, 0.6) }); }, { color: 'light', r: 3, power: 0.22 });

add('nozzle', 4.6, [2, 2], 1.2, (b, p, l) => {
  // The flame first: a wide halo, a tongue, and a hot core with knots along it
  const far = 4.4, area: Shape = { box: [-1.9, 0.5, 1.9, far], d: (_u, v) => (v > 0.7 ? -1 : 1) };
  const flame = (w: number, long: number, k: number, knots: number): Material => (u, v, _d, seed, o) => {
    const t = (v - 0.75) / (long - 0.75);
    if (t < 0 || t > 1) { o.m = 0; return; }
    const wide = Math.min(w, 0.78 + t * 6) * (1 - t * 0.72) * (1 + (noise(v * 2.6, u * 1.5, seed) - 0.5) * 0.22), a = Math.abs(u) / wide;
    o.m = a > 1 ? 0 : (1 - a * a) * (1 - a * a) * Math.pow(1 - t, 1.5) * k * (1 + knots * Math.cos((v - 0.75) * 8.4));
  };
  const c: RGB = [l.light[0] ** 2.2, l.light[1] ** 2.2, l.light[2] ** 2.2], hot = blend(c, [1, 1, 1], 0.55);
  b.fill(area, { color: c, glow: c, fades: true, mat: flame(1.75, 4.4, 0.42, 0) });
  b.fill(area, { color: c, glow: c, fades: true, mat: flame(1, 4.3, 1.5, 0.12) });
  b.fill(area, { color: c, glow: hot, fades: true, mat: flame(0.5, 3.3, 2.4, 0.4) });
  b.fill(poly([[-0.62, -1.1], [0.62, -1.1], [0.72, -0.2], [0.98, 0.72], [-0.98, 0.72], [-0.72, -0.2]], 0.04), metal(DARK, 1.35, { edge: 0.3, round: true, mat: ribbed(0.16, true) }));
  b.fill(rect(0, -0.95, 1.5, 0.3, 0.06), metal(scale(l.metal, 0.6), 1.42, { edge: 0.1, round: true }));
  for (const x of [-0.5, 0, 0.5]) b.fill(bar(x * 0.9, -0.8, x * 1.35, 0.5, 0.05), metal(STEEL, 1.46, { edge: 0.05, round: true, mat: steel }));
  b.fill(rect(0, 0.72, 1.94, 0.24, 0.08), metal(scale(l.metal, 0.85), 1.44, { edge: 0.09, round: true }));
  b.fill(rect(0, 0.87, 1.66, 0.12, 0.05), { color: WHITE, z: 1.3, glow: dim(blend(l.light, WHITE, 0.5), 1.4) });
}, { color: 'light', r: 6, power: 1 });
// What the outside of a ship is made of
add('shipgun', 1.9, [2, 2], 1.2, (b, p, l) => {
  const c = p.tint ?? scale(l.metal, 0.82);
  b.fill(disc(0, 0, 0.86), metal(scale(c, 0.45), 0.12, { edge: 0.08, mat: plated(0.3) }));
  b.fill(ring(0, 0, 0.72, 0.045), metal(scale(l.tint, 0.9), 0.2, { edge: 0.03 }));
  for (const s of [-0.2, 0.2]) { b.fill(bar(s, 0, s, -1.6, 0.095), metal(DARK, 0.62, { edge: 0.09, round: true, mat: steel })); b.fill(rect(s, -0.75, 0.25, 0.34, 0.04), metal(scale(c, 0.6), 0.7, { edge: 0.05 })); b.fill(rect(s, -1.6, 0.24, 0.26, 0.04), metal(BLACK, 0.68, { edge: 0.04 })); }
  b.fill(poly([[-0.36, -0.62], [0.36, -0.62], [0.62, -0.1], [0.5, 0.52], [0.26, 0.7], [-0.26, 0.7], [-0.5, 0.52], [-0.62, -0.1]], 0.03), metal(c, 0.86, { edge: 0.16, mat: plated(0.36) }));
  b.fill(poly([[-0.2, -0.4], [0.2, -0.4], [0.32, 0.1], [0.2, 0.42], [-0.2, 0.42], [-0.32, 0.1]], 0.02), metal(scale(l.tint, 0.85), 0.96, { edge: 0.06 }));
  b.fill(rect(0, -0.02, 0.2, 0.3, 0.03), metal(scale(c, 0.6), 1.04)); lampDot(b, 0, -0.46, RED, 0.94, 0.04);
});
const tipLamp = (c: RGB): Asset['draw'] => (b, _p, l) => { b.fill(disc(0, 0, 0.17), metal(scale(l.metal, 0.5), 0.14, { edge: 0.05 })); glow(b, disc(0, 0, 0.09), c, 0.24, 1.6); };
add('portlamp', 0.3, [1, 1], 0, tipLamp(rgb('#ff4038')), { color: rgb('#ff4038'), r: 2.6, power: 0.55 });
add('starlamp', 0.3, [1, 1], 0, tipLamp(rgb('#3dff86')), { color: rgb('#3dff86'), r: 2.6, power: 0.55 });
add('biolamp', 0.5, [1, 1], 0, (b, _p, l) => { b.fill(disc(0, 0, 0.26), { color: scale(l.metal, 0.6), z: 0.2, edge: 0.24, round: true, mat: flesh }); glow(b, disc(0, 0, 0.13), l.light, 0.3, 1.4); }, { color: 'light', r: 2.6, power: 0.45 });
add('heatsink', 0.8, [1, 1], 0.3, (b, _p, l) => { b.fill(rect(0, 0, 1.05, 0.72, 0.05), metal(scale(l.metal, 0.42), 0.1, { edge: 0.05 })); for (let i = 0; i < 6; i++) b.fill(rect(-0.4 + i * 0.16, 0, 0.07, 0.6, 0.02), metal(scale(l.metal, 0.75), 0.26, { edge: 0.03 })); });
add('hatchring', 0.6, [1, 1], 0.2, (b, _p, l) => { b.fill(disc(0, 0, 0.42), metal(scale(l.metal, 0.55), 0.1, { edge: 0.06 })); b.fill(ring(0, 0, 0.3, 0.035), { color: YELLOW, a: 0.85 }); b.fill(disc(0, 0, 0.22), metal(scale(l.metal, 0.85), 0.16, { edge: 0.05 })); b.fill(bar(-0.14, 0, 0.14, 0, 0.03), metal(DARK, 0.22, { edge: 0.02, round: true })); });
add('dome', 0.7, [1, 1], 0.4, (b, _p, l) => { b.fill(disc(0, 0, 0.5), metal(scale(l.metal, 0.5), 0.12, { edge: 0.06 })); b.fill(disc(0, 0, 0.36), metal(WHITE, 0.5, { edge: 0.36, round: true, drop: 0.36, mat: plated(0.24) })); });
add('spiracle', 0.7, [1, 1], 0.2, (b, _p, l) => { b.fill(oval(0, 0, 0.52, 0.34), { color: scale(blend(l.metal, l.tint, 0.35), 0.95), z: 0.2, edge: 0.26, round: true, mat: flesh, shine: 0.3 }); b.fill(oval(0, 0, 0.26, 0.12), { color: BLACK, z: 0.02, cut: true, edge: 0.08 }); });
add('spine', 0.8, [1, 1], 0.4, (b, _p, l) => { b.fill(disc(0, 0, 0.3), { color: scale(blend(l.metal, l.tint, 0.3), 0.8), z: 0.2, edge: 0.26, round: true, mat: flesh }); b.fill(bar(0, 0, 0.62, 0.1, 0.14, 0.02), { color: BONE, z: 0.75, edge: 0.13, round: true, shine: 0.4 }); });
add('coldnozzle', 1.2, [2, 2], 1.2, (b, _p, l) => { b.fill(poly([[-0.6, -1.1], [0.6, -1.1], [0.95, 0.7], [-0.95, 0.7]], 0.04), metal(DARK, 1.35, { edge: 0.25, round: true, mat: ribbed(0.16, true), second: RUST })); b.fill(rect(0, 0.75, 1.75, 0.22, 0.05), metal(scale(l.metal, 0.6), 1.4, { edge: 0.08, round: true, mat: rust, second: RUST })); });
add('strut', 2, [1, 4], 0, (b, p, l) => { const h = p.h ?? 4, c = scale(l.metal, 0.75), n = Math.max(1, Math.round(h)); for (const s of [-0.28, 0.28]) b.fill(rect(s, 0, 0.1, h), metal(c, 0.9, { edge: 0.05, round: true })); for (let i = 0; i < n; i++) { const y = -h / 2 + ((i + 0.5) * h) / n, d = h / n / 2; b.fill(bar(-0.28, y - d, 0.28, y + d, 0.035), metal(c, 0.8, { edge: 0.03, round: true })); b.fill(bar(0.28, y - d, -0.28, y + d, 0.035), metal(c, 0.82, { edge: 0.03, round: true })); } });
add('hatchvent', 0.7, [1, 1], 0.3, (b, _p, l) => { b.fill(rect(0, 0, 1, 0.8, 0.06), metal(scale(l.metal, 0.6), 0.14, { edge: 0.05 })); b.fill(rect(0, 0, 0.84, 0.62, 0.03), { color: BLACK, z: 0.08, cut: true, mat: (_u, v, _d, _s, o) => { o.m = Math.sin(v * 50) > 0 ? 2.2 : 0.7; } }); });
add('mast', 1.2, [1, 1], 0.3, (b, _p, l) => { b.fill(disc(0, 0, 0.3), metal(scale(l.metal, 0.7), 0.3, { edge: 0.1, round: true })); for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.5; b.fill(bar(0, 0, Math.cos(a), Math.sin(a), 0.035, 0.015), metal(STEEL, 0.9, { edge: 0.03, round: true })); } lampDot(b, 0, 0, RED, 0.95, 0.07); });
add('silo', 1.7, [3, 3], 1.8, (b, p, l) => { b.fill(disc(0, 0, 1.42), metal(p.tint ?? CREAM, 2.4, { edge: 1.4, drop: 0.8, mat: (u, v, d, s, o) => { painted(u, v, d, s, o); const a = (Math.atan2(v, u) * 12) / Math.PI, k = Math.abs(a - Math.round(a)) * Math.hypot(u, v); if (k < 0.12) { o.m *= 0.72 + k * 2; o.bump += 0.03; } } })); b.fill(ring(0, 0, 1.4, 0.05), metal(scale(l.tint, 0.9), 1.65)); b.fill(disc(0, 0, 0.3), metal(DARK, 2.55, { edge: 0.1, round: true })); });
add('gate', 1.2, [1, 2], 0, (b, _p, l) => { for (const y of [-0.9, 0.9]) { b.fill(rect(0, y, 0.5, 0.4, 0.05), metal(scale(l.metal, 0.7), 1.5)); lampDot(b, 0, y, l.light, 1.56, 0.08); } });

// A city without an end
const cap = (l: Look) => scale(l.metal, 0.6);
add('neon', 1.4, [1, 1], 0, (b, p, l, q) => {
  const w = p.w ?? 1.8, c = p.tint ?? l.light, c2 = q(1) > 0.5 ? c : blend(c, WHITE, 0.55);
  b.fill(rect(0, 0, w, 0.2, 0.03), metal(BLACK, 1.62));
  for (let i = 0, x = -w / 2 + 0.12; x < w / 2 - 0.12; i++) { const n = 0.1 + q(i + 9) * 0.2; if (q(i + 30) > 0.12) b.fill(rect(x + n / 2, -0.02, n * 0.86, 0.075, 0.03), { color: scale(c, 0.9), z: 1.68, edge: 0.02, glow: dim(i % 5 === 2 ? c2 : c, 1.15) }); x += n + 0.05; }
  // A second board stands out over the street
  if (q(2) > 0.35) { const x = (q(3) > 0.5 ? 1 : -1) * w * 0.36; b.fill(rect(x, 0.42, 0.13, 0.66, 0.02), metal(BLACK, 1.72)); b.fill(rect(x, 0.42, 0.06, 0.56, 0.02), { color: scale(c2, 0.9), z: 1.76, glow: dim(c2, 1.1) }); }
}, { color: 'own', r: 5.4, power: 1.35 });
add('holo', 1.4, [2, 2], 0.3, (b, p, l) => {
  const c = p.tint ?? l.light;
  b.fill(disc(0, 0, 0.92), metal(cap(l), 0.22, { edge: 0.12, mat: plated(0.4) }));
  b.fill(ring(0, 0, 0.74, 0.04), { color: scale(c, 0.9), z: 0.26, glow: dim(c, 0.9) });
  b.fill(disc(0, 0, 0.62), { color: BLACK, z: 0.24, shine: 0.7 });
  // A turning planet, drawn in lines of light
  b.fill(disc(0, 0, 1.18), { color: c, glow: dim(c, 0.62), fades: true, mat: (u, v, _d, s, o) => { const r = Math.hypot(u, v) / 1.18, z = Math.sqrt(Math.max(0, 1 - r * r)), lat = Math.abs(((Math.asin(Math.max(-1, Math.min(1, v / 1.18))) * 3.2 + 9) % 1) - 0.5) * 2, lon = Math.abs(((Math.atan2(u, z + 0.01) * 2.6 + 20 + (s % 7)) % 1) - 0.5) * 2; o.m = 0.16 + step(0.82, 1, r) * 0.9 + (lat > 0.84 || lon > 0.86 ? 0.75 : 0) + (noise(u * 3.4 + 40, v * 3.4 + 40, s) > 0.56 ? 0.34 : 0); } });
}, { color: 'own', r: 6, power: 1.05 });
add('aircar', 2.1, [2, 4], 1.1, (b, p, l, q) => {
  const c = p.tint ?? [l.tint, rgb('#c9ced4'), rgb('#31363f'), rgb('#a8432f'), rgb('#3f6f8f'), rgb('#c2a04a')][Math.floor(q(1) * 6)], long = 1.62 + q(2) * 0.2;
  for (const s of [-0.74, 0.74]) { b.fill(bar(s, -0.85, s, 1.05, 0.2, 0.25), metal(cap(l), 0.5, { edge: 0.16, round: true })); b.fill(oval(s, -0.92, 0.11, 0.16), { color: BLACK, z: 0.5 }); b.fill(rect(s, 1.25, 0.3, 0.09, 0.03), { color: rgb('#6fd4ff'), z: 0.5, glow: [0.3, 0.75, 1.1] }); }
  b.fill(poly([[-0.34, -long], [0.34, -long], [0.68, -0.9], [0.74, 0.9], [0.52, long], [-0.52, long], [-0.74, 0.9], [-0.68, -0.9]], 0.06), metal(c, 0.85, { edge: 0.3, round: true, shine: 0.45 }));
  b.fill(poly([[-0.3, -0.95], [0.3, -0.95], [0.47, -0.35], [0.45, 0.62], [0.3, 0.95], [-0.3, 0.95], [-0.45, 0.62], [-0.47, -0.35]], 0.05), { color: rgb('#1d2c38'), second: STEEL, z: 1.12, edge: 0.24, round: true, mat: glass, shine: 0.9 });
  b.fill(rect(0, 0.1, 0.94, 0.08), metal(c, 1.16, { edge: 0.04 }));
  for (const s of [-0.34, 0.34]) { b.fill(rect(s, -long + 0.05, 0.22, 0.07, 0.02), { color: WHITE, z: 0.75, glow: [1.2, 1.15, 1] }); b.fill(rect(s, long - 0.02, 0.26, 0.06, 0.02), { color: RED, z: 0.75, glow: [1, 0.12, 0.08] }); }
}, { color: rgb('#bfe6ff'), r: 3.4, power: 0.5 });
add('planter', 1.15, [2, 1], 0.6, (b, p, l, q) => {
  b.fill(rect(0, 0, 1.92, 0.86, 0.1), { color: rgb('#8c929b'), z: 0.5, edge: 0.06, mat: concrete });
  b.fill(rect(0, 0, 1.7, 0.64, 0.06), { color: rgb('#33281d'), z: 0.42, cut: true, mat: earth });
  for (let i = 0; i < 9; i++) { const x = -0.7 + (i % 5) * 0.35 + q(i) * 0.12, y = (i < 5 ? -0.14 : 0.16) + q(i + 9) * 0.06; b.fill(rough(disc(x, y, 0.2 + q(i + 18) * 0.08), 0.05, 0.12, p.seed + i), { color: scale(blend(l.leaf, l.leaf2, q(i + 27)), 0.85 + q(i + 36) * 0.4), second: l.leaf2, z: 0.75 + q(i + 45) * 0.25, edge: 0.2, round: true, drop: 0.2, mat: leaves(13) }); }
  if (q(60) > 0.45) for (let i = 0; i < 7; i++) b.fill(disc(-0.75 + q(i + 61) * 1.5, -0.25 + q(i + 71) * 0.5, 0.05), { color: [rgb('#e08a9c'), YELLOW, WHITE][i % 3], z: 1.02, edge: 0.04, round: true });
});
add('citytree', 1.5, [2, 2], 1, (b, p, l, q) => {
  b.fill(rect(0, 0, 1.7, 1.7, 0.12), { color: rgb('#8c929b'), z: 0.42, edge: 0.07, mat: concrete });
  b.fill(rect(0, 0, 1.4, 1.4, 0.06), { color: rgb('#33281d'), z: 0.34, cut: true, mat: earth });
  const k = b.k; b.k = k * 0.68; A.tree.draw(b, p, l, q); b.k = k;
});
add('dumpster', 1.15, [2, 1], 1, (b, p, _l, q) => { const c = p.tint ?? [rgb('#3f5f4c'), rgb('#4b5566'), RUST][Math.floor(q(1) * 3)]; b.fill(rect(0, 0, 1.86, 0.88, 0.05), metal(scale(c, 0.8), 0.95, { mat: ribbed(0.24) })); for (const s of [-0.46, 0.46]) b.fill(rect(s, 0.02, 0.84, 0.76, 0.04), metal(scale(c, 0.55), s > 0 && q(2) > 0.5 ? 0.75 : 1.02, { cut: true, mat: s > 0 && q(2) > 0.5 ? rust : painted, second: RUST })); if (q(3) > 0.4) b.fill(rough(oval(1.05, 0.15, 0.24, 0.2), 0.05, 0.15, p.seed), { color: BLACK, z: 0.3, edge: 0.18, round: true, shine: 0.5 }); });
add('kiosk', 0.75, [1, 1], 1.1, (b, p, l) => { const c = p.tint ?? l.light; b.fill(rect(0, -0.08, 0.86, 0.7, 0.05), metal(cap(l), 1.6)); b.fill(rect(0, -0.08, 0.62, 0.42, 0.03), metal(scale(c, 0.5), 1.66)); b.fill(rect(0, 0.32, 0.72, 0.09, 0.02), { color: scale(c, 0.9), z: 1.5, glow: dim(c, 1.1) }); }, { color: 'own', r: 3.2, power: 0.7 });
add('puddle', 1.4, [1, 1], 0, (b, p) => b.fill(rough(oval(0, 0, 1, 0.62), 0.3, 0.8, p.seed), { color: rgb('#232a36'), a: 0.62, mat: (u, v, _d, s, o) => { o.m = 0.8 + fbm(u * 2 + 30, v * 2 + 30, s, 3) * 0.5; }, shine: 1.2 }));
add('duct', 2, [1, 4], 0, (b, p, l) => { const h = p.h ?? 4, c = scale(l.metal, 0.62); b.fill(rect(-0.16, 0, 0.34, h, 0.05), metal(c, 1.95, { edge: 0.12, round: true, mat: ribbed(0.5, true) })); b.fill(rect(0.17, 0, 0.13, h, 0.04), metal(scale(RUST, 1.1), 1.86, { edge: 0.06, round: true, mat: rust, second: STEEL })); });
add('lane', 2, [2, 1], 0, (b, p, l) => { const w = p.w ?? 2, c = p.tint ?? l.light; b.fill(rect(0, 0, w, 0.11, 0.04), { color: scale(c, 0.85), glow: dim(c, 0.5) }); });
add('skylight', 1.3, [2, 2], 0.5, (b, _p, l, q) => { b.fill(rect(0, 0, 1.9, 1.9, 0.05), metal(cap(l), 0.3)); const c = q(1) > 0.4 ? WARM : l.light; for (const x of [-0.45, 0.45]) for (const y of [-0.45, 0.45]) b.fill(rect(x, y, 0.78, 0.78, 0.02), { color: scale(c, 0.6), z: 0.36, edge: 0.05, mat: glass, shine: 0.7, glow: q(x * 3 + y * 7 + 20) > 0.25 ? dim(c, 0.5) : undefined }); });
add('steam', 1.6, [1, 1], 0, (b) => { b.fill(rect(0, 0, 0.9, 0.9, 0.04), { color: DARK, second: STEEL, mat: (u, _v, _d, _s, o) => { o.m = Math.sin(u * 44) > 0 ? 1.9 : 0.4; } }); b.fill(disc(0.3, 0.3, 1.25), { color: WHITE, fades: true, glow: [0.075, 0.08, 0.09], mat: (u, v, _d, s, o) => { const r = Math.hypot(u - 0.3, v - 0.3) / 1.25; o.m = Math.max(0, 1 - r) * (0.2 + fbm(u * 1.6 + 30, v * 1.6 + 30, s, 4) * 2.2); } }); });
add('tram', 5.1, [3, 9], 1.7, (b, p, l) => {
  b.fill(rect(0, 0, 2.5, 8.9, 0.3), metal(p.tint ?? scale(blend(l.tint, CREAM, 0.35), 0.8), 1.9, { edge: 0.3, round: true, mat: plated(1.5) }));
  b.fill(rect(0, 0, 1.5, 8.2, 0.1), metal(cap(l), 2, { edge: 0.06, mat: ribbed(0.4, true) }));
  for (const y of [-2.9, 0, 2.9]) b.fill(rect(0, y, 1, 1.1, 0.05), metal(scale(l.metal, 0.85), 2.12, { mat: (_u, v, _d, _s, o) => { o.m = Math.sin(v * 40) > 0 ? 1 : 0.55; } }));
  for (const y of [-4.36, 4.36]) b.fill(rect(0, y, 1.5, 0.13, 0.04), { color: rgb('#24333f'), z: 1.75, shine: 1, cut: true });
});

export const ASSETS: Readonly<Record<string, Asset>> = A;

export function drawProp(b: Brush, p: Prop, look: Look, base: number) {
  const a = ASSETS[p.kind];
  if (!a) return;
  b.at(p.x, p.y, p.turn, p.k, base, p.seed);
  if (b.near(Math.max(a.r, Math.hypot(p.w ?? 0, p.h ?? 0) / 2) * p.k + 0.1)) a.draw(b, p, look, (i) => hash(i, 77, p.seed));
}
export const lampColor = (c: RGB | 'light' | 'tint' | 'own', l: Look): RGB => (c === 'light' || c === 'own' ? l.light : c === 'tint' ? l.tint : c);


/* ---------------------------------------------------------------- Wonders */

/** A long thing that bends: a rib, a root. It runs from the bottom of its box to the top. */
const bend = (h: number, by: number, r1: number, r2: number, n = 7): Shape => join(...Array.from({ length: n }, (_, i) => { const f = (t: number) => [Math.sin(t * Math.PI) * by, h / 2 - t * h] as const, [a, b] = f(i / n), [c, d] = f((i + 1) / n), r = (t: number) => r1 + (r2 - r1) * t; return bar(a, b, c, d, r(i / n), r((i + 1) / n)); }));
const hexagon = (x: number, y: number, r: number): [number, number][] => Array.from({ length: 6 }, (_, i) => [x + Math.cos(i * 1.0472 + 0.5236) * r, y + Math.sin(i * 1.0472 + 0.5236) * r]);
add('column', 1.6, [2, 2], 2, (b, p, l, q) => { const c = p.tint ?? l.stone, r = 0.36; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const x = (i + (j & 1) * 0.5) * r * 1.76, y = j * r * 1.53, d = Math.hypot(x, y), n = q(i * 7 + j + 40); if (d > 1.15 + n * 0.25) continue; b.fill(poly(hexagon(x, y, r), 0), { color: scale(c, 0.78 + n * 0.45), second: scale(c, 1.35), z: Math.max(0.3, 2.5 - d * 1.4 + (n - 0.5) * 0.9), edge: 0.035, mat: concrete }); } });
const AGATE: Material = (u, v, _d, s, o) => { const d = Math.hypot(u, v * 1.2) * 13 + noise(u * 5, v * 5, s) * 2.5; o.m = 0.72 + noise(d, 1, s) * 0.55; o.t = noise(d * 0.7, 4, s + 2) > 0.55 ? 0.6 : 0; o.shine += 0.6; };
add('stonetrunk', 1.9, [3, 1], 0.8, (b, p, l, q) => { const c = blend(p.tint ?? RUST, l.stone, 0.35); for (let i = 0; i < 3; i++) { if (q(i) > 0.88) continue; const x = -1.1 + i * 1.08, w = 0.9 + q(i + 4) * 0.12, y = (q(i + 8) - 0.5) * 0.25; b.fill(rough(rect(x, y, w, 0.8 - i * 0.07, 0.12), 0.03, 0.2, p.seed + i), { color: c, second: scale(c, 1.5), z: 0.75, edge: 0.34, round: true, mat: (u, v, d, s, o) => { wood(v, u, d, s, o); o.bump += noise(u * 2, v * 18, s) * 0.04; } }); b.fill(oval(x + w / 2 - 0.04, y, 0.09, 0.34 - i * 0.03), { color: scale(c, 1.35), second: CREAM, z: 0.7, mat: AGATE }); } });
add('stonestump', 0.8, [1, 1], 1.4, (b, p, l) => { const c = blend(p.tint ?? RUST, l.stone, 0.25); b.fill(rough(disc(0, 0, 0.62), 0.08, 0.3, p.seed), { color: scale(c, 0.8), second: scale(c, 1.3), z: 1.15, edge: 0.12, mat: rock }); b.fill(rough(disc(0, 0, 0.5), 0.05, 0.3, p.seed), { color: scale(c, 1.35), second: CREAM, z: 1.2, mat: AGATE }); });
const boned: Material = (u, v, d, s, o) => { const n = noise(u * 3, v * 14, s), pit = step(0.72, 0.85, noise(u * 11, v * 11, s + 2)); o.m = 0.76 + n * 0.3 - pit * 0.2 - clamp01(d * 2 + 0.3) * 0.1; o.t = noise(u * 2, v * 2, s + 7) * 0.4; o.bump += n * 0.02 - pit * 0.02; };
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
add('rib', 3, [1, 5], 1, (b, p) => { const h = p.h ?? 5; b.fill(bend(h, h * 0.22, 0.34, 0.13), { color: p.tint ?? BONE, second: rgb('#8d7a5b'), z: 1.35, edge: 0.32, round: true, mat: boned }); });
add('vertebra', 1.4, [2, 2], 1, (b, p) => { const c = p.tint ?? BONE; for (const s of [-1, 1]) b.fill(bar(s * 0.3, 0, s * 1.15, -0.2, 0.2, 0.09), { color: scale(c, 0.9), second: rgb('#8d7a5b'), z: 0.75, edge: 0.18, round: true, mat: boned }); b.fill(rect(0, 0, 1.15, 0.98, 0.28), { color: c, second: rgb('#8d7a5b'), z: 1.05, edge: 0.3, round: true, mat: boned }); b.fill(bar(0, -0.42, 0, 0.5, 0.13, 0.08), { color: scale(c, 1.06), z: 1.35, edge: 0.12, round: true, mat: boned }); });
add('greatskull', 4.4, [5, 7], 1.6, (b, p, _l, q) => {
  const c = p.tint ?? BONE, dirt = rgb('#8d7a5b'), horn = q(1);
  for (const s of [-1, 1]) { if (horn > 0.35) b.fill(join(bar(s * 1.7, 1.6, s * 2.6, 2.4, 0.42, 0.3), bar(s * 2.6, 2.4, s * 2.7, 3.7 * (0.8 + horn * 0.2), 0.3, 0.05)), { color: scale(c, 0.78), second: dirt, z: 1.5, edge: 0.4, round: true, mat: boned }); b.fill(join(bar(s * 1.5, 1.2, s * 1.35, -1.6, 0.34, 0.24), bar(s * 1.35, -1.6, s * 0.5, -3.3, 0.24, 0.16)), { color: scale(c, 0.86), second: dirt, z: 0.7, edge: 0.3, round: true, mat: boned }); }
  b.fill(rough(poly([[-1.9, 1.2], [-1.5, 2.8], [-0.5, 3.3], [0.5, 3.3], [1.5, 2.8], [1.9, 1.2], [1.25, -0.6], [0.95, -2.4], [0.35, -3.25], [-0.35, -3.25], [-0.95, -2.4], [-1.25, -0.6]], 0.15), 0.1, 0.7, p.seed), { color: c, second: dirt, z: 2, edge: 1, drop: 1.1, round: true, mat: boned });
  for (const s of [-1, 1]) { b.fill(rough(oval(s * 1.02, 0.5, 0.52, 0.72), 0.06, 0.3, p.seed + 3), { color: rgb('#2a221a'), z: 0.7, edge: 0.18, cut: true }); b.fill(oval(s * 0.28, -2.35, 0.14, 0.36), { color: rgb('#33291f'), z: 0.9, cut: true }); for (let i = 0; i < 6; i++) b.fill(poly([[s * (1.12 - i * 0.12), -0.7 - i * 0.44], [s * (1.12 - i * 0.12) + s * 0.34, -0.9 - i * 0.44], [s * (1.08 - i * 0.12), -1.02 - i * 0.44]], 0.03), { color: scale(c, 1.12), z: 1, edge: 0.07, mat: boned }); }
});
add('slab', 3.4, [2, 6], 2, (b, p) => { const w = p.w ?? 2, h = p.h ?? 6; b.fill(rough(rect(0, 0, w + 1.1, h + 1.1, 0.4), 0.2, 0.5, p.seed), { color: rgb('#1c1a1e'), a: 0.5 }); b.fill(rect(0, 0, w, h, 0.01), { color: rgb('#0b0b10'), z: 4.2, edge: 0.03, shine: 0.55 }); b.fill(rect(0, 0, w - 0.1, h - 0.1), { color: rgb('#121219'), z: 4.22, mat: (u, v, _d, s, o) => { o.m = 0.85 + noise(u * 0.7, v * 0.7, s) * 0.3; o.shine = 0.35; } }); });
add('archgate', 5.4, [2, 2], 0, (b, p, l) => {
  const c = p.tint ?? VIOLET, st = blend(l.stone, rgb('#4a5560'), 0.6);
  b.fill({ box: [-4.2, -0.7, 4.2, 0.7], d: (u, v) => span2(u / 4.2, v / 0.7) - 1 }, { color: c, fades: true, glow: dim(c, 0.55), mat: (u, v, _d, s, o) => { o.m = (1 - Math.min(1, span2(u / 4.2, v / 0.7))) * (0.5 + noise(u * 3, v * 3, s) * 0.8); } });
  for (const s of [-1, 1]) { b.fill(rect(s * 4.6, 0, 1.3, 1.9, 0.12), { color: scale(st, 0.75), second: scale(st, 1.3), z: 0.8, edge: 0.12, mat: rock }); b.fill(rect(s * 4.5, 0, 0.85, 1.2, 0.08), { color: st, second: scale(st, 1.3), z: 2.2, edge: 0.14, mat: concrete }); }
  for (let i = 0; i < 9; i++) { const x = -4 + i, z = 2.4 + Math.sin(((i + 0.5) / 9) * Math.PI) * 1.1; b.fill(rect(x, 0, 0.94, 0.72, 0.05), { color: scale(st, 1.05), second: scale(st, 0.6), z, edge: 0.08, drop: 0.35, mat: concrete }); b.fill(rect(x, 0, 0.42, 0.1), { color: c, z: z + 0.02, glow: dim(c, 0.9) }); }
}, { color: 'own', r: 6.5, power: 0.9 });
const span2 = (x: number, y: number) => Math.sqrt(x * x + y * y);
add('greatface', 5, [7, 9], 1.7, (b, p, l, q) => {
  const c = p.tint ?? l.stone, more = { second: scale(c, 0.55), mat: rock }, thin = 0.75 + q(1) * 0.35, at = (x: number, y: number, w: number, h: number, z: number, m = 1) => b.fill(rough(oval(x, y, w, h), 0.07, 0.4, p.seed + Math.round(x * 9 + y)), { color: scale(c, m), z, edge: Math.min(w, h), drop: z * 0.5, round: true, ...more });
  at(0, 0, 3.2 * thin, 4.3, 1.5, 0.92); at(0, -2.5, 2.5 * thin, 1.4, 2, 1); at(0, 2.6, 1.6 * thin, 1.2, 1.9, 1.02);
  for (const s of [-1, 1]) { at(s * 1.7 * thin, 0.9, 0.9, 1.4, 1.85, 1); b.fill(rough(oval(s * 1.25 * thin, -0.55, 0.85 * thin, 0.42), 0.05, 0.3, p.seed + 5), { color: scale(c, 0.42), z: 1, cut: true, mat: rock }); b.fill(oval(s * 1.25 * thin, -0.5, 0.6 * thin, 0.26), { color: scale(c, 0.95), z: 1.35, edge: 0.25, round: true, ...more }); b.fill(rough(bar(s * 0.45, -1.35, s * 2.2 * thin, -1.05, 0.24, 0.15), 0.05, 0.3, p.seed), { color: c, z: 2.25, edge: 0.22, round: true, ...more }); }
  b.fill(rough(poly([[-0.2, -1.4], [0.2, -1.4], [0.62, 0.9], [-0.62, 0.9]], 0.12), 0.05, 0.3, p.seed), { color: scale(c, 1.06), z: 2.5, edge: 0.5, drop: 0.8, ...more });
  b.fill(rough(oval(0, 1.75, 1.05 * thin, 0.34), 0.05, 0.3, p.seed + 1), { color: scale(c, 0.88), z: 2.1, edge: 0.3, round: true, ...more }); b.fill(bar(-0.9 * thin, 1.75, 0.9 * thin, 1.75, 0.05), { color: scale(c, 0.35), z: 1.95, cut: true });
});
const BARK: Material = (u, v, _d, s, o) => { const a = Math.atan2(v, u), r = Math.hypot(u, v), n = noise(a * 9 + r * 0.3, r * 1.1, s) * 0.6 + noise(a * 22, r * 2, s + 2) * 0.4; o.m = 0.55 + n * 0.75; o.bump += n * 0.35; o.t = noise(u * 1.3, v * 1.3, s + 6) > 0.62 ? 0.5 : 0; };
add('greattrunk', 4.6, [8, 8], 2, (b, p, l) => { b.fill(rough(disc(0, 0, 4), 0.8, 1.2, p.seed), { color: l.bark, second: l.leaf, z: 2.2, edge: 0.9, drop: 1.6, round: true, mat: BARK }); b.fill(rough(disc(0, 0, 3.05), 0.42, 1.1, p.seed), { color: rgb('#a5814f'), second: rgb('#6b4a2c'), z: 1.9, edge: 0.25, cut: true, mat: (u, v, _d, s, o) => { const r = Math.hypot(u, v) + noise(u * 0.8, v * 0.8, s) * 0.5, g = Math.sin(r * 22) * 0.5 + 0.5; o.m = 0.72 + g * 0.24 + noise(u * 8, v * 8, s) * 0.12; o.t = g < 0.2 ? 0.5 : 0; } }); });
add('root', 5, [1, 8], 1, (b, p, l) => { const h = p.h ?? 8, k = p.seed % 2 ? 1 : -1; b.fill(rough(bend(h, k * h * 0.12, 0.62, 0.16, 9), 0.08, 0.5, p.seed), { color: l.bark, second: blend(l.leaf, l.bark, 0.3), z: 0.95, edge: 0.5, round: true, mat: (u, v, d, s, o) => { wood(u, v * 0.4, d, s, o); o.bump += noise(u * 9, v * 0.8, s) * 0.08; o.t = noise(u * 1.4, v * 1.4, s + 4) > 0.55 ? 0.7 : o.t * 0.3; } }); });
add('crawler', 4.6, [5, 8], 1.4, (b, p, l) => {
  const c = p.tint ?? blend(l.metal, YELLOW, 0.5);
  for (const s of [-1, 1]) { b.fill(rect(s * 1.95, 0.2, 0.95, 6.8, 0.3), metal(DARK, 0.9, { edge: 0.2, mat: ribbed(0.34, true) })); }
  b.fill(rect(0, 0.3, 3.2, 6.2, 0.2), metal(c, 1.5, { mat: plated(1), edge: 0.12 })); b.fill(rect(0, 1.3, 2.4, 3.4, 0.08), metal(scale(c, 0.45), 0.8, { cut: true })); b.fill(rough(rect(0, 1.3, 2.2, 3.1, 0.3), 0.12, 0.4, p.seed), { color: l.stone, z: 1.35, edge: 0.6, round: true, mat: rock });
  b.fill(rect(0, -1.75, 2.6, 1.5, 0.2), metal(scale(c, 1.15), 2.1, { edge: 0.12 })); b.fill(rect(0, -2.2, 2.1, 0.45, 0.08), { color: GLASS, z: 2.15, mat: glass, shine: 0.8 });
  b.fill(rect(0, -3.6, 4.2, 0.55, 0.1), metal(STEEL, 0.8, { mat: ribbed(0.2) })); for (const s of [-1, 1]) { b.fill(bar(s * 1.2, -2.5, s * 1.4, -3.5, 0.14), metal(DARK, 1.1)); lampDot(b, s * 1.05, -2.62, WARM, 2.2, 0.1); }
}, { color: WARM, r: 5, power: 0.8 });
add('derrick', 2.2, [3, 3], 1, (b, _p, l) => { b.fill(rect(0, 0, 3, 3, 0.05), metal(scale(l.metal, 0.6), 0.2, { mat: plated(0.6) })); b.fill(disc(0, 0, 0.5), { color: BLACK, z: 0.05, cut: true }); for (const [x, y] of corners(1.3, 1.3)) { b.fill(bar(x, y, x * 0.25, y * 0.25, 0.11, 0.08), metal(YELLOW, 2.6, { edge: 0.05, drop: 0.5 })); b.fill(bar(x, y, -x, y, 0.05), metal(scale(YELLOW, 0.8), 1.3)); b.fill(bar(x, y, x, -y, 0.05), metal(scale(YELLOW, 0.8), 1.3)); } b.fill(ring(0, 0, 0.36, 0.09), metal(STEEL, 2.8)); lampDot(b, 0, -0.9, RED, 2.4, 0.07); }, { color: WARM, r: 6, power: 0.9 });
add('ringpiece', 6, [3, 9], 1.5, (b, p, l, q) => {
  const h = p.h ?? 9, c = blend(p.tint ?? l.metal, rgb('#565d66'), 0.5), by = h * 0.1, area: Shape = rough({ box: [-2.2, -h / 2 - 0.4, 2.4 + by, h / 2 + 0.4], d: (u, v) => Math.max(Math.abs(u - by * (1 - (2 * v / h) ** 2)) - 1.35, Math.abs(v) - h / 2) }, 0.35, 0.8, p.seed);
  b.fill(area, { color: c, second: RUST, z: 1.5, edge: 0.3, drop: 0.7, mat: plated(0.9), shine: 0.25 });
  for (let i = 0; i < Math.round(h / 1.6); i++) { const y = -h / 2 + 0.9 + i * 1.6, x = by * (1 - (2 * y / h) ** 2); b.fill(rect(x, y, 1.9, 0.75, 0.06), { color: scale(c, 0.3), z: 1, cut: true, mat: ribbed(0.14) }); if (q(i) > 0.6) b.fill(rect(x, y, 1.5, 0.09), { color: RUNE, z: 1.05, glow: dim(RUNE, 0.7) }); }
});
add('mirrorshard', 2.1, [3, 3], 0.8, (b, p, _l, q) => { const s = poly(star(4, 1.7, 1.15, q, 0.2)); b.fill(s, metal(DARK, 0.4, { edge: 0.05 })); b.fill({ box: s.box, d: (u, v) => s.d(u, v) + 0.09 }, { color: rgb('#9fc4dd'), second: WHITE, z: 0.45, shine: 1.2, mat: (u, v, _d, s2, o) => { o.m = 0.6 + noise((u + v) * 0.9, (u - v) * 0.3, s2) * 0.7; o.t = Math.abs(noise(u * 1.4, v * 1.4, s2 + 3) - 0.5) < 0.012 ? 1 : 0; o.shine = 1.2; } }); });
add('coldflame', 0.9, [1, 1], 0, (b, p, l, q) => { const c = p.tint ?? l.light; for (let i = 0; i < 5; i++) { const x = (q(i) - 0.5) * 0.7, y = (q(i + 6) - 0.5) * 0.7, r = 0.2 + q(i + 12) * 0.16; b.fill(rough(disc(x, y, r), 0.12, 0.16, p.seed + i), { color: c, z: 0.3, edge: r, glow: dim(c, 0.75), a: 0.75 }); b.fill(rough(disc(x, y, r * 0.45), 0.05, 0.1, p.seed + i + 9), { color: WHITE, z: 0.4, glow: blend(c, WHITE, 0.6), a: 0.9 }); } });
add('greatanchor', 5, [8, 8], 2, (b, p, l) => { const c = p.tint ?? l.light; b.fill(disc(0, 0, 4.4), metal(scale(l.metal, 0.7), 0.7, { mat: plated(1), edge: 0.25 })); b.fill(ring(0, 0, 3.4, 0.28), metal(scale(l.metal, 1.15), 1.3, { mat: ribbed(0.3) })); for (let i = 0; i < 8; i++) { const a = i * 0.7854; b.fill(bar(Math.cos(a) * 4.2, Math.sin(a) * 4.2, Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0.34, 0.2), metal(scale(l.metal, 0.95), 2.1, { edge: 0.12, drop: 0.8 })); glow(b, disc(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0.12), c, 1.4); } b.fill(disc(0, 0, 1.25), metal(DARK, 2.6, { mat: plated(0.4), edge: 0.2 })); for (let i = 0; i < 6; i++) { const a = i * 1.0472; b.fill(disc(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.26), metal(STEEL, 4, { edge: 0.1, mat: ribbed(0.1) })); } glow(b, disc(0, 0, 0.25), c, 4.1); }, { color: 'own', r: 8, power: 0.8 });
add('tripod', 0.6, [1, 1], 0, (b, p, l) => { for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; b.fill(bar(0, 0, Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.03), metal(DARK, 0.7, { drop: 0.6 })); } b.fill(rect(0, 0, 0.3, 0.42, 0.05), metal(p.tint ?? l.tint, 0.95)); b.fill(disc(0, -0.16, 0.08), { color: CYAN, z: 1, glow: dim(CYAN, 0.7) }); });
add('wisp', 0.5, [1, 1], 0, (b, p, l) => { const c = p.tint ?? l.light; b.fill(disc(0, 0, 0.42), { color: c, fades: true, glow: dim(c, 0.8), mat: (u, v, _d, _s, o) => { o.m = Math.max(0, 1 - Math.hypot(u, v) / 0.42) ** 2; } }); }, { color: 'own', r: 3, power: 0.42 });
