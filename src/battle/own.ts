import type { PartyShip } from '../types/galaxy';
import { clamp, noise } from './noise';
import type { Line } from './outline';
import type { RGB } from './tile';

/** A ship out of somebody's own picture: its outline, how it lies on a map, and which parts of it are gone. */

/** Everything about the ship but its picture, which is too large to send along with every map */
export type ShipPlan = Omit<PartyShip, 'picture'>;
export const planOf = ({ picture: _, ...plan }: PartyShip): ShipPlan => plan;

/** x' = ax + by + c, y' = dx + ey + f */
export type Affine = [number, number, number, number, number, number];

/** Part of the ship. `from` leads from the map to the ship as it would lie with its bow to the left; from `a` to `b` along it is what this part holds. */
export interface Piece { from: Affine; a: number; b: number }
export interface OwnHull {
  plan: ShipPlan;
  seed: number;
  pieces: Piece[];
  /** Torn open, in squares of the ship */
  holes: { x: number; y: number; r: number }[];
  /** Soot and dirt, 0 to 1 */
  worn: number;
  plate: RGB;
  /** What its walls and doors are, on the map */
  lines: { kind: 'wall' | 'window' | 'door'; line: Line }[];
}

/** How high the deck stands above the ground */
export const DECK = 0.3;
/** Points of the outline to a square */
export const FINE = 6;
export const MOST = { long: 80, wide: 56 };

export const packBits = (bits: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bits.length; i += 8) { let v = 0; for (let k = 0; k < 8; k++) if (bits[i + k]) v |= 1 << k; s += String.fromCharCode(v); }
  return btoa(s);
};
export function unpackBits(text: string, n: number): Uint8Array {
  const s = atob(text), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}

/** The ship's size with its bow to the left. */
export const lying = (p: Pick<ShipPlan, 'w' | 'h' | 'bow'>) => (p.bow % 2 ? { long: p.w, wide: p.h } : { long: p.h, wide: p.w });
/** From the ship lying with its bow to the left to its picture. */
export const toPicture = ({ w, h, bow }: Pick<ShipPlan, 'w' | 'h' | 'bow'>): Affine => (bow === 3 ? [1, 0, 0, 0, 1, 0] : bow === 1 ? [-1, 0, w, 0, -1, h] : bow === 0 ? [0, -1, w, 1, 0, 0] : [0, 1, 0, -1, 0, h]);
/** And back. */
export const fromPicture = ({ w, h, bow }: Pick<ShipPlan, 'w' | 'h' | 'bow'>, x: number, y: number): [number, number] => (bow === 3 ? [x, y] : bow === 1 ? [w - x, h - y] : bow === 0 ? [y, w - x] : [h - y, x]);

/** Distances to the outline at every point of a fine grid that reaches a little past the picture: below 0 inside. */
interface Field { W: number; H: number; d: Float32Array }
const EDGE = FINE * 2, fields = new Map<string, Field>();
function fieldOf(plan: ShipPlan): Field {
  const known = fields.get(plan.id);
  if (known) return known;
  const w = plan.w * FINE, h = plan.h * FINE, bits = unpackBits(plan.outline, w * h), W = w + EDGE * 2, H = h + EDGE * 2;
  const far = (inside: number) => {
    const d = new Float32Array(W * H).fill(1e6);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = x - EDGE, b = y - EDGE, on = a >= 0 && b >= 0 && a < w && b < h ? bits[b * w + a] : 0; if (on !== inside) d[y * W + x] = 0; }
    const near = (i: number, x: number, y: number, s: number) => { for (const [a, b, k] of [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2]] as const) { const u = x + a * s, v = y + b * s; if (u >= 0 && v >= 0 && u < W && v < H) d[i] = Math.min(d[i], d[v * W + u] + k); } };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) near(y * W + x, x, y, 1);
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) near(y * W + x, x, y, -1);
    return d;
  };
  const within = far(1), out = far(0), f: Field = { W, H, d: within.map((v, i) => (v > 0 ? 0.5 - v : out[i] - 0.5) / FINE) };
  if (fields.size > 5) fields.clear();
  fields.set(plan.id, f);
  return f;
}
/** How far a point of the picture is outside the ship. */
export function outside(plan: ShipPlan, x: number, y: number): number {
  const f = fieldOf(plan), u = x * FINE + EDGE - 0.5, v = y * FINE + EDGE - 0.5, a = clamp(u, 0, f.W - 1.001), b = clamp(v, 0, f.H - 1.001), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, k = j * f.W + i;
  return (f.d[k] * (1 - p) + f.d[k + 1] * p) * (1 - q) + (f.d[k + f.W] * (1 - p) + f.d[k + f.W + 1] * p) * q + Math.hypot(u - a, v - b) / FINE;
}

export interface Spotted { /** Outside what is left of the ship */ d: number; /** Outside the ship as it was built */ hull: number; /** Above 0 where it is torn away */ torn: number; /** Place on the ship, bow to the left */ x: number; y: number; piece: number }
const found: Spotted = { d: 0, hull: 0, torn: 0, x: 0, y: 0, piece: 0 };
/** What is at a place on the map. The answer is reused, so read it before asking again. */
export function shipAt(o: OwnHull, x: number, y: number): Spotted {
  found.d = 1e9;
  const { plan } = o, p = toPicture(plan), { long, wide } = lying(plan);
  for (let i = 0; i < o.pieces.length; i++) {
    const { from: [a, b, c, d, e, f], a: a0, b: b0 } = o.pieces[i], u = a * x + b * y + c, v = d * x + e * y + f;
    if (u < -2 || v < -2 || u > long + 2 || v > wide + 2) { if (found.d === 1e9) { found.d = found.hull = Math.max(-u, -v, u - long, v - wide); found.torn = -9; found.x = u; found.y = v; found.piece = i; } continue; }
    const hull = outside(plan, p[0] * u + p[1] * v + p[2], p[3] * u + p[4] * v + p[5]);
    const jag = o.pieces.length > 1 ? (noise(v * 0.8, 3, o.seed) - 0.5) * 2 + (noise(v * 3.1, 7, o.seed) - 0.5) * 0.8 : 0;
    let torn = Math.max(a0 > 0 ? a0 + jag - u : -9, b0 < long ? u - b0 - jag : -9);
    for (const h of o.holes) { const far = Math.hypot(u - h.x, v - h.y); if (far < h.r + 4) torn = Math.max(torn, h.r + (noise(u * 1.4, v * 1.4, o.seed + 5) - 0.5) * 1.1 + (noise(u * 4, v * 4, o.seed + 6) - 0.5) * 0.35 - far); }
    const out = Math.max(hull, torn);
    if (out < found.d) { found.d = out; found.hull = hull; found.torn = torn; found.x = u; found.y = v; found.piece = i; }
  }
  return found;
}

/** The pictures themselves, by the ship they belong to, each in several sizes. */
export interface Picture { w: number; h: number; data: Uint8ClampedArray }
const pictures = new Map<string, Picture[]>();
export const hasPicture = (id: string) => pictures.has(id);
export const pictureOf = (id: string): Picture | undefined => pictures.get(id)?.[0];
export function keepPicture(id: string, picture: Picture) {
  const all = [picture];
  for (let p = picture; Math.min(p.w, p.h) > 24;) {
    const w = p.w >> 1, h = p.h >> 1, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { const i = (y * 2 * p.w + x * 2) * 4 + c; data[(y * w + x) * 4 + c] = (p.data[i] + p.data[i + 4] + p.data[i + p.w * 4] + p.data[i + p.w * 4 + 4] + 2) >> 2; }
    all.push((p = { w, h, data }));
  }
  // One ship at a time is enough, and they are large
  pictures.clear();
  pictures.set(id, all);
}
/** Reads colors of the ship at a given number of pixels to a square, by where they are with the bow to the left. */
export function painterOf(plan: ShipPlan, px: number): ((x: number, y: number, into: number[]) => void) | null {
  const all = pictures.get(plan.id);
  if (!all) return null;
  const pic = [...all].reverse().find((p) => p.w / plan.w >= px * 0.9) ?? all[0], { w, h, data } = pic, sx = w / plan.w, sy = h / plan.h, [a, b, c, d, e, f] = toPicture(plan);
  return (x, y, into) => {
    const u = clamp((a * x + b * y + c) * sx - 0.5, 0, w - 1.001), v = clamp((d * x + e * y + f) * sy - 0.5, 0, h - 1.001), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, k = (j * w + i) * 4;
    for (let n = 0; n < 3; n++) into[n] = ((data[k + n] * (1 - p) + data[k + 4 + n] * p) * (1 - q) + (data[k + w * 4 + n] * (1 - p) + data[k + w * 4 + 4 + n] * p) * q) / 255;
  };
}
