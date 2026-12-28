import type { V3 } from './solid';

/** Noise and small repeating textures for the surfaces in portraits. */

const TABLE = new Float32Array(4096);
{
  // Fixed, so that a face never changes between visits
  let s = 0x2f6e2b1;
  for (let i = 0; i < TABLE.length; i++) { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d); s = Math.imul(s ^ (s >>> 12), 0x297a2d39) + 0x9e3779b9; s ^= s >>> 15; TABLE[i] = (s >>> 0) / 4294967296; }
}
const at = (x: number, y: number, z: number) => TABLE[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 4095];
/** 0 to 1 for a whole-numbered place. */
export const dice = at;

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth noise from 0 to 1. */
export function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = mix(mix(at(ix, iy, iz), at(ix + 1, iy, iz), fx), mix(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), fx), fy);
  const b = mix(mix(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), fx), mix(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), fx), fy);
  return mix(a, b, fz);
}
/** Noise with finer noise laid over it. */
export const clouds = (x: number, y: number, z: number) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.15;

/** Distance to the nearest and second nearest of scattered points, one to each unit square. */
const found = new Float64Array(3);
export function cells(x: number, y: number, salt = 0): Float64Array {
  const ix = Math.floor(x), iy = Math.floor(y);
  let a = 9, b = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, dx = cx + 0.15 + at(cx, cy, salt) * 0.7 - x, dy = cy + 0.15 + at(cy, salt + 5, cx) * 0.7 - y, d = dx * dx + dy * dy;
    if (d < a) { b = a; a = d; id = at(cx, cy, salt + 9); } else if (d < b) b = d;
  }
  found[0] = Math.sqrt(a); found[1] = Math.sqrt(b); found[2] = id;
  return found;
}

/** Overlapping rows of rounded tiles, as scales and feathers lie: height from 0 (edge) to 1. */
export function shingles(u: number, v: number, sharp = 1): number {
  let best = 0;
  const row = Math.floor(v);
  for (let r = row; r <= row + 1; r++) {
    // Each row hangs over the one below it
    const across = u + (r & 1) * 0.5, i = Math.floor(across), du = (across - i - 0.5) * 2, down = r - v + 0.15, tip = 1.02 - du * du * 0.55;
    if (down >= 0 && down < tip * 1.12) { const t = 1 - down / (tip * 1.12); best = Math.max(best, (1 - t) ** 0.7 * (1 - Math.abs(du) ** (4 * sharp) * 0.75) * step(0, 0.16, t)); }
  }
  return best;
}

export const linear = (hex: string): V3 => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as unknown as V3;
/** Mixes toward another color in place. */
export function tint(out: Float64Array, c: V3, t: number) {
  out[0] += (c[0] - out[0]) * t;
  out[1] += (c[1] - out[1]) * t;
  out[2] += (c[2] - out[2]) * t;
}
export const shade = (out: Float64Array, t: number) => { out[0] *= t; out[1] *= t; out[2] *= t; };
