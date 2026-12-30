/** Noise that depends only on where it is asked for, so that a map can be painted in pieces. */

export function hash(ix: number, iy: number, s: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 15), 1597334677);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1, with features one unit across. */
export function noise(x: number, y: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

/** Several sizes of noise at once, from 0 to 1. */
export function fbm(x: number, y: number, s: number, octaves = 4): number {
  let sum = 0, amp = 0.5, all = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, s + i * 17) * amp;
    all += amp;
    amp *= 0.5;
    // Turned a little each time, so that no grid shows
    const nx = x * 1.62 + y * 1.18 + 5.3;
    y = y * 1.62 - x * 1.18 + 1.7;
    x = nx;
  }
  return sum / all;
}

/** Sharp crests where the noise crosses its middle, from 0 to 1. */
export const ridge = (x: number, y: number, s: number, octaves = 3) => 1 - Math.abs(fbm(x, y, s, octaves) * 2 - 1);

/** The nearest two of a scatter of points, and a number for the nearest. */
export const cell = { f1: 0, f2: 0, id: 0, x: 0, y: 0 };
export function cells(x: number, y: number, s: number, loose = 0.9): typeof cell {
  const ix = Math.floor(x), iy = Math.floor(y);
  let f1 = 9, f2 = 9, cx = 0, cy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const a = ix + i, b = iy + j;
    const px = a + 0.5 + (hash(a, b, s) - 0.5) * loose - x, py = b + 0.5 + (hash(a, b, s + 71) - 0.5) * loose - y;
    const d = px * px + py * py;
    if (d < f1) { f2 = f1; f1 = d; cx = a; cy = b; cell.x = px; cell.y = py; } else if (d < f2) f2 = d;
  }
  cell.f1 = Math.sqrt(f1);
  cell.f2 = Math.sqrt(f2);
  cell.id = hash(cx, cy, s + 143);
  return cell;
}

/** Length of a line, a good deal faster than Math.hypot. */
export const span = (x: number, y: number) => Math.sqrt(x * x + y * y);

/**
 * Remembers a slowly changing field at fixed places an eighth of a square apart and blends between them. The
 * places are the same for every piece of a map, so pieces still meet exactly.
 */
const FINE = 8, BLOCK = 32;
export function remembered(field: (x: number, y: number) => number): (x: number, y: number) => number {
  const blocks = new Map<number, Float64Array>();
  let lastKey = NaN, last: Float64Array = new Float64Array(0);
  const at = (i: number, j: number): number => {
    const bi = i >> 5, bj = j >> 5, key = (bi + 4096) * 8192 + bj + 4096;
    if (key !== lastKey) {
      let b = blocks.get(key);
      if (!b) blocks.set(key, (b = new Float64Array(BLOCK * BLOCK).fill(NaN)));
      last = b;
      lastKey = key;
    }
    const q = (j - bj * BLOCK) * BLOCK + i - bi * BLOCK, v = last[q];
    return v === v ? v : (last[q] = field(i / FINE, j / FINE));
  };
  return (x, y) => {
    const u = x * FINE, v = y * FINE, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  };
}

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
