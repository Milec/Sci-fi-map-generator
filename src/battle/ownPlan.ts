import type { PartyShip } from '../types/galaxy';
import { hashString } from '../sim/prng';
import { FINE, MOST, packBits, unpackBits, type Picture } from './own';

/** Reads a battle map that somebody made elsewhere: its grid, its walls, and where the ship ends and the background begins. */

type Walls = PartyShip['walls'];
type Lights = PartyShip['lights'];

/** A map in the Universal VTT format, with everything it says checked. */
export interface VttMap { picture: string; w: number; h: number; walls: Walls; lights: Lights }
const KINDS: [string, string][] = [['iVBOR', 'png'], ['UklGR', 'webp'], ['/9j/', 'jpeg']];
const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5;
const MANY = { walls: 1500, lights: 80 };

export function readVtt(text: string): VttMap {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text) as typeof raw; } catch { throw new Error('This file is not a Universal VTT map.'); }
  const pick = (o: unknown, k: string) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), list = (v: unknown) => (Array.isArray(v) ? v : []);
  const size = pick(raw?.resolution, 'map_size'), origin = pick(raw?.resolution, 'map_origin'), w = pick(size, 'x'), h = pick(size, 'y'), image = typeof raw?.image === 'string' ? raw.image.replace(/^data:[^,]*,/, '') : '';
  const kind = KINDS.find(([start]) => image.startsWith(start))?.[1];
  if (!real(w) || !real(h) || w < 1 || h < 1) throw new Error('This file does not say how large its map is.');
  if (!kind) throw new Error('This file has no picture in it.');
  const [ox, oy] = [pick(origin, 'x'), pick(origin, 'y')].map((v) => (real(v) ? v : 0)), at = (p: unknown): [number, number] | null => { const x = pick(p, 'x'), y = pick(p, 'y'); return real(x) && real(y) ? [x - ox, y - oy] : null; };
  const walls: Walls = [], line = (type: Walls[number]['kind'], a: [number, number] | null, b: [number, number] | null) => { if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.02 && walls.length < MANY.walls) walls.push({ kind: type, line: [...a, ...b] }); };
  // Doors first, so that a very large file never loses them
  for (const p of list(raw.portals)) { const [a, b] = list(pick(p, 'bounds')); line('door', at(a), at(b)); }
  for (const path of list(raw.line_of_sight)) list(path).forEach((p, i, all) => { if (i) line('wall', at(all[i - 1]), at(p)); });
  const lights: Lights = list(raw.lights).slice(0, MANY.lights).flatMap((l) => {
    const p = at(pick(l, 'position')), r = pick(l, 'range'), power = pick(l, 'intensity'), color = String(pick(l, 'color') ?? '').replace('#', '');
    return p ? [{ x: p[0], y: p[1], r: real(r) ? Math.max(1, Math.min(14, r)) : 5, power: real(power) ? Math.max(0.2, Math.min(1.6, power)) : 0.8, color: /^[0-9a-f]{8}$/i.test(color) ? `#${color.slice(2)}` : /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : '#ffe2b0' }] : [];
  });
  return { picture: `data:image/${kind};base64,${image}`, w, h, walls, lights };
}

/** How many squares across a picture is, from its name or from the sizes that map makers use. */
export function guessColumns(name: string, w: number, h: number): number {
  for (const [, a, b] of name.matchAll(/(\d{1,3})\s?[x×]\s?(\d{1,3})(?!\d)/gi)) if (+a >= 4 && +b >= 4 && Math.abs(+a / +b / (w / h) - 1) < 0.07) return +a;
  const even = [140, 100, 70, 200, 150, 120, 72, 128, 64, 50, 256].find((n) => w % n === 0 && h % n === 0 && w / n >= 8 && w / n <= 90);
  return Math.max(4, Math.min(90, even ? w / even : Math.round((w >= h ? 34 : (34 * w) / h))));
}

export type By = 'picture' | 'walls' | 'all';
/** Which points of a fine grid over `w` by `h` squares belong to the ship. */
export function traceShip(pic: Picture, w: number, h: number, by: By, tolerance: number, walls: Walls): Uint8Array {
  const W = w * FINE, H = h * FINE, bits = new Uint8Array(W * H);
  const flood = (n: number, m: number, open: (i: number) => boolean) => {
    const seen = new Uint8Array(n * m), queue: number[] = [], go = (i: number) => { if (!seen[i] && open(i)) { seen[i] = 1; queue.push(i); } };
    for (let x = 0; x < n; x++) { go(x); go((m - 1) * n + x); }
    for (let y = 0; y < m; y++) { go(y * n); go(y * n + n - 1); }
    for (let k = 0; k < queue.length; k++) { const i = queue[k], x = i % n; if (x) go(i - 1); if (x < n - 1) go(i + 1); if (i >= n) go(i - n); if (i < (m - 1) * n) go(i + n); }
    return seen;
  };
  if (by === 'walls') {
    const wall = new Uint8Array(W * H);
    for (const { line: [a, b, c, d] } of walls) { const n = Math.ceil(Math.hypot(c - a, d - b) * FINE * 2) + 1; for (let i = 0; i <= n; i++) { const x = Math.floor((a + ((c - a) * i) / n) * FINE), y = Math.floor((b + ((d - b) * i) / n) * FINE); for (const [u, v] of [[x, y], [x - 1, y], [x, y - 1]]) if (u >= 0 && v >= 0 && u < W && v < H) wall[v * W + u] = 1; } }
    const air = flood(W, H, (i) => !wall[i]);
    // Walls that surround nothing are not part of the ship
    for (let i = 0; i < W * H; i++) bits[i] = air[i] ? 0 : 1;
    const thin = bits.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (wall[y * W + x]) { let solid = false; for (let b = -2; b <= 2 && !solid; b++) for (let a = -2; a <= 2; a++) { const u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < W && v < H && bits[v * W + u] && !wall[v * W + u]) { solid = true; break; } } if (!solid) thin[y * W + x] = 0; }
    bits.set(thin);
  } else {
    const { w: n, h: m, data } = pic, count = n * m, clear = (i: number) => data[i * 4 + 3] < 40;
    let empty = 0;
    for (let i = 0; i < count; i++) if (clear(i)) empty++;
    let back: (i: number) => boolean = clear;
    if (by === 'picture' && tolerance > 0) {
      // The colors along the edge of the picture are the background; whatever is like them and joined to the edge is background too
      const bins = new Map<number, [n: number, r: number, g: number, b: number]>();
      let all = 0;
      const edge = (i: number) => { if (clear(i)) return; const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5), v = bins.get(k) ?? [0, 0, 0, 0]; bins.set(k, [v[0] + 1, v[1] + r, v[2] + g, v[3] + b]); all++; };
      for (let i = 0; i < count; i++) { const x = i % n, y = (i - x) / n; if (x === 0 || y === 0 || x === n - 1 || y === m - 1 || (empty && (clear(i - 1) || clear(i + 1) || clear(i - n) || clear(i + n)))) edge(i); }
      const colors = [...bins.values()].filter(([k]) => k > all * 0.02).map(([k, r, g, b]) => [r / k, g / k, b / k]), most = (tolerance * 441) ** 2;
      const like = (i: number) => clear(i) || colors.some(([r, g, b]) => (data[i * 4] - r) ** 2 + (data[i * 4 + 1] - g) ** 2 + (data[i * 4 + 2] - b) ** 2 < most), air = flood(n, m, like);
      back = (i) => !!air[i];
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.floor((x * n) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * n) / W)), y0 = Math.floor((y * m) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * m) / H));
      let on = 0, of = 0;
      for (let b = y0; b < y1; b++) for (let a = x0; a < x1; a++) { of++; if (!back(b * n + a)) on++; }
      bits[y * W + x] = on > of * 0.55 ? 1 : 0;
    }
  }
  if (by === 'all') return bits;
  // Whatever its walls surround is aboard, however much the floor looks like the background
  if (by === 'picture' && walls.length) traceShip(pic, w, h, 'walls', 0, walls).forEach((b, i) => { if (b) bits[i] = 1; });
  // Stars, specks, and labels beside the ship are not part of it
  const part = new Int32Array(W * H), sizes = [0];
  for (let i = 0; i < W * H; i++) if (bits[i] && !part[i]) {
    const id = sizes.length, queue = [i];
    part[i] = id;
    for (let k = 0; k < queue.length; k++) { const j = queue[k], x = j % W; for (const [o, ok] of [[j - 1, x > 0], [j + 1, x < W - 1], [j - W, j >= W], [j + W, j < W * (H - 1)]] as const) if (ok && bits[o] && !part[o]) { part[o] = id; queue.push(o); } }
    sizes.push(queue.length);
  }
  const most = Math.max(...sizes);
  return bits.map((b, i) => (b && sizes[part[i]] > most * 0.08 ? 1 : 0));
}

/** A dab of the brush, in squares, that makes what is under it part of the ship or not. */
export interface Dab { x: number; y: number; r: number; add: boolean }
export function touchUp(bits: Uint8Array, w: number, h: number, dabs: readonly Dab[]): Uint8Array {
  const out = bits.slice(), W = w * FINE, H = h * FINE;
  for (const { x, y, r, add } of dabs) for (let b = Math.max(0, Math.floor((y - r) * FINE)); b < Math.min(H, (y + r) * FINE); b++) for (let a = Math.max(0, Math.floor((x - r) * FINE)); a < Math.min(W, (x + r) * FINE); a++) if (Math.hypot((a + 0.5) / FINE - x, (b + 0.5) / FINE - y) < r) out[b * W + a] = add ? 1 : 0;
  return out;
}

export interface Trimmed { x: number; y: number; w: number; h: number; outline: Uint8Array; /** Share of the picture that is ship */ share: number }
/** Cuts empty rows and columns of squares away. Null if there is nothing left that could be a ship, or too much of it. */
export function trim(bits: Uint8Array, w: number, h: number): Trimmed | null {
  let x0 = w, y0 = h, x1 = 0, y1 = 0, on = 0;
  for (let y = 0; y < h * FINE; y++) for (let x = 0; x < w * FINE; x++) if (bits[y * w * FINE + x]) { const a = Math.floor(x / FINE), b = Math.floor(y / FINE); x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, a + 1); y1 = Math.max(y1, b + 1); on++; }
  const tw = x1 - x0, th = y1 - y0;
  if (on < 14 * FINE * FINE || tw < 3 || th < 3 || Math.max(tw, th) > MOST.long || Math.min(tw, th) > MOST.wide) return null;
  const outline = new Uint8Array(tw * th * FINE * FINE);
  for (let y = 0; y < th * FINE; y++) for (let x = 0; x < tw * FINE; x++) outline[y * tw * FINE + x] = bits[(y + y0 * FINE) * w * FINE + x + x0 * FINE];
  return { x: x0, y: y0, w: tw, h: th, outline, share: on / bits.length };
}

/** The end that keeps closer to the middle is taken for the bow: engines stand apart, and wings are swept back. */
export function guessBow({ w, h, outline }: Pick<Trimmed, 'w' | 'h' | 'outline'>): PartyShip['bow'] {
  const W = w * FINE, H = h * FINE, long = w >= h, n = long ? W : H, m = long ? H : W, at = (i: number, j: number) => outline[long ? j * W + i : i * W + j];
  const spread = (from: number, to: number) => { let all = 0, far = 0; for (let i = Math.floor(from * n); i < to * n; i++) for (let j = 0; j < m; j++) if (at(i, j)) { all++; far += Math.abs(j + 0.5 - m / 2); } return far / Math.max(1, all); }, first = spread(0, 0.3) <= spread(0.7, 1);
  return long ? (first ? 3 : 1) : first ? 0 : 2;
}

export const shipId = (picture: string, rest: string) => `ship-${hashString(`${picture.length}|${picture.slice(-6000)}|${rest}`).toString(36)}`;

/** A ship as it was saved in a file, or nothing if anything about it is not as it should be. */
export function readShip(v: unknown): PartyShip | undefined {
  const s = v as PartyShip | undefined, whole = (n: unknown, most: number): n is number => Number.isInteger(n) && (n as number) >= 3 && (n as number) <= most;
  if (!s || typeof s !== 'object' || typeof s.name !== 'string' || typeof s.id !== 'string' || !whole(s.w, MOST.long) || !whole(s.h, MOST.long) || Math.min(s.w, s.h) > MOST.wide || ![0, 1, 2, 3].includes(s.bow)) return undefined;
  if (typeof s.picture !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(s.picture) || typeof s.outline !== 'string' || !/^#[0-9a-f]{6}$/i.test(s.plate)) return undefined;
  try { if (packBits(unpackBits(s.outline, s.w * s.h * FINE * FINE)) !== s.outline) return undefined; } catch { return undefined; }
  const walls = (Array.isArray(s.walls) ? s.walls : []).filter((q) => ['wall', 'window', 'door'].includes(q?.kind) && Array.isArray(q.line) && q.line.length === 4 && q.line.every(real)).slice(0, MANY.walls);
  const lights = (Array.isArray(s.lights) ? s.lights : []).filter((l) => l && [l.x, l.y, l.r, l.power].every(real) && /^#[0-9a-f]{6}$/i.test(l.color)).slice(0, MANY.lights);
  return { id: s.id, name: s.name.slice(0, 80), w: s.w, h: s.h, bow: s.bow, picture: s.picture, outline: s.outline, plate: s.plate, walls, lights };
}
