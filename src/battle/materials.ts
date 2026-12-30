import { cells, clamp, fbm, hash, noise, ridge, step } from './noise';
import type { Material } from './tile';

/** Surfaces of things. `m` is brightness, `t` the share of the second color, `bump` relief, `shine` gloss. */

const line = (v: number, w: number) => { const f = Math.abs(v - Math.round(v)); return f < w ? 1 - f / w : 0; };

/** Painted metal, worn to bare metal along its edges. */
export const painted: Material = (u, v, d, s, o) => {
  const n = fbm(u * 5, v * 5, s, 3), fine = noise(u * 34, v * 34, s + 3);
  const worn = Math.max(step(0.74, 0.92, n + clamp(0.09 + d * 1.6) * 2.4 + fine * 0.12), step(0.86, 0.93, fine * 0.5 + n * 0.62) * 0.8);
  o.m = 0.92 + n * 0.16 + fine * 0.05 - step(0.5, 0.75, fbm(u * 2.2, v * 7, s + 21, 3)) * 0.13;
  o.t = worn * 0.75;
  o.shine += 0.3 + worn * 0.4;
};
/** Bare metal, brushed one way. */
export const steel: Material = (u, v, _d, s, o) => {
  const g = noise(u * 3, v * 60, s), n = fbm(u * 3.2, v * 3.2, s + 5, 3);
  o.m = 0.86 + g * 0.13 + n * 0.16;
  o.t = step(0.62, 0.8, n) * 0.25;
  o.shine += 0.55 + g * 0.2;
};
/** Metal in plates, with seams and rivets. */
export const plated = (size = 0.5): Material => (u, v, d, s, o) => {
  painted(u, v, d - 0.1, s, o);
  const a = u / size, b = v / size + (Math.floor(a) & 1) * 0.5, seam = Math.max(line(a, 0.028 / size), line(b, 0.028 / size));
  const ru = Math.abs(a - Math.round(a)) * size, rv = Math.abs(b * 3 - Math.round(b * 3)) * (size / 3);
  if (Math.hypot(ru - 0.055, rv) < 0.018) { o.m *= 1.25; o.bump += 0.012; }
  o.m *= (1 - seam * 0.45) * (0.93 + hash(Math.floor(a), Math.floor(b), s) * 0.14);
  o.bump -= seam * 0.022;
};
/** Ribs, as on cooling fins, tracks, and containers. */
export const ribbed = (size = 0.16, across = false): Material => (u, v, d, s, o) => {
  painted(u, v, d, s, o);
  const w = Math.sin(((across ? v : u) / size) * Math.PI * 2);
  o.m *= 0.92 + w * 0.09;
  o.bump += w * 0.022;
};
export const hazard: Material = (u, v, d, s, o) => {
  const f = (u + v) * 3.2;
  painted(u, v, d - 0.2, s, o);
  o.t = step(0.46, 0.54, Math.abs((f - Math.floor(f)) * 2 - 1));
};
export const rubber: Material = (u, v, _d, s, o) => { o.m = 0.88 + noise(u * 28, v * 28, s) * 0.2; o.shine += 0.08; };
export const cloth: Material = (u, v, d, s, o) => {
  const w = Math.sin(u * 95) * Math.sin(v * 95), f = fbm(u * 2.6, v * 2.6, s, 3);
  o.m = 0.86 + f * 0.26 + w * 0.05;
  o.bump += (f - 0.5) * 0.06 + clamp(-d * 3) * 0.012;
};
export const wood: Material = (u, v, _d, s, o) => {
  const g = noise(u * 46 + fbm(u * 3, v * 1.2, s, 2) * 5, v * 2.4, s), k = noise(u * 9, v * 1.1, s + 4);
  o.m = 0.76 + g * 0.26 + k * 0.16;
  o.t = k * 0.35;
  o.shine += 0.1;
};
export const planks = (size = 0.2): Material => (u, v, d, s, o) => {
  const i = Math.floor(u / size), seam = line(u / size, 0.016 / size);
  wood(u, v + i * 7.7, d, s + i, o);
  o.m *= (0.88 + hash(i, 3, s) * 0.24) * (1 - seam * 0.5);
  o.bump -= seam * 0.02;
};
export const rock: Material = (u, v, _d, s, o) => {
  const c = cells(u * 2.6 + noise(u * 3, v * 3, s) * 0.8, v * 2.6 + noise(u * 3, v * 3, s + 8) * 0.8, s), n = fbm(u * 5, v * 5, s, 4);
  const crack = step(0.09, 0, c.f2 - c.f1);
  // Every facet leans its own way
  o.bump += (c.x * (c.id - 0.5) + c.y * (((c.id * 7.3) % 1) - 0.5)) * 0.3 + (n - 0.5) * 0.12 - crack * 0.05;
  o.m = (0.74 + n * 0.42 + c.id * 0.12) * (1 - crack * 0.4);
  o.t = step(0.5, 0.78, noise(u * 1.7, v * 1.7, s + 31)) * 0.55;
};
export const concrete: Material = (u, v, _d, s, o) => {
  const n = fbm(u * 2.4, v * 2.4, s, 4), pit = step(0.82, 0.92, noise(u * 24, v * 24, s + 2));
  o.m = 0.84 + n * 0.26 - pit * 0.13;
  o.bump -= pit * 0.008;
};
export const leaves = (size = 9): Material => (u, v, d, s, o) => {
  const c = cells(u * size, v * size, s, 1), big = fbm(u * 2.2, v * 2.2, s + 5, 3);
  const leaf = clamp(1 - c.f1 * 1.25);
  o.m = 0.42 + leaf * 0.46 + big * 0.4 + c.id * 0.12 - clamp(d * 5 + 0.6) * 0.18;
  o.t = c.id * 0.55 + step(0.5, 0.75, big) * 0.3;
  o.bump += leaf * 0.09 + (big - 0.5) * 0.4;
};
export const flesh: Material = (u, v, _d, s, o) => {
  const c = cells(u * 4.2, v * 4.2, s), n = fbm(u * 3, v * 3, s, 3), vein = step(0.9, 1, ridge(u * 1.6, v * 1.6, s + 11));
  o.m = 0.76 + n * 0.32 + clamp(0.5 - c.f1) * 0.22;
  o.t = vein * 0.7;
  o.bump += clamp(0.55 - c.f1) * 0.09 + vein * 0.03;
  o.shine += 0.42;
};
export const crystal: Material = (u, v, _d, s, o) => {
  const c = cells(u * 3.4, v * 3.4, s, 1), n = noise(u * 12, v * 2, s);
  o.m = 0.72 + c.id * 0.5 + n * 0.12;
  o.t = step(0.12, 0, c.f2 - c.f1) * 0.7 + c.id * 0.2;
  o.shine += 0.9;
};
export const glass: Material = (u, v, _d, s, o) => { o.m = 0.8 + noise((u + v) * 2.6, (u - v) * 0.5, s) * 0.5; o.shine += 1.1; };
export const earth: Material = (u, v, _d, s, o) => { const n = fbm(u * 4, v * 4, s, 4); o.m = 0.72 + n * 0.5; o.bump += (n - 0.5) * 0.12; o.t = noise(u * 15, v * 15, s + 5) * 0.35; };
/** Lines of light, as on a screen. */
export const screen = (kind: number): Material => (u, v, _d, s, o) => {
  const row = Math.floor(v * 26), col = Math.floor(u * 34);
  const text = kind < 0.4 ? (v * 26 - row < 0.55 && hash(col, row, s) > 0.42 && hash(row, 1, s) > 0.25 ? 1 : 0)
    : kind < 0.7 ? step(0.05, 0.02, Math.abs(v - (fbm(u * 5, 2, s, 3) - 0.5) * 0.35)) : Math.max(line(u * 7, 0.07), line(v * 7, 0.07)) * 0.5 + step(0.03, 0.01, Math.abs(Math.hypot(u, v) - 0.12));
  o.m = 0.35 + text;
};
export const rust: Material = (u, v, _d, s, o) => { const n = fbm(u * 6, v * 6, s, 4); o.m = 0.62 + n * 0.55; o.t = step(0.4, 0.7, n); o.bump += (n - 0.5) * 0.04; };
/** Tiles of stone, brick, or ceramic. */
export const tiled = (w: number, h: number, gap = 0.02): Material => (u, v, _d, s, o) => {
  const r = Math.floor(v / h), a = u / w + (r & 1) * 0.5, seam = Math.max(line(a, gap / w), line(v / h, gap / h));
  o.m = (0.84 + hash(Math.floor(a), r, s) * 0.22 + fbm(u * 5, v * 5, s, 3) * 0.12) * (1 - seam * 0.5);
  o.bump -= seam * 0.025;
};
