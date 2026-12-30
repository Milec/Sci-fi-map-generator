import { ASSETS } from './assets';
import { cellOf, EDGE, type Prop, type Room } from './scene';
import { TURN, type Side, type Site } from './site';

/**
 * Furnishing one room. Everything is placed as seen from its door: side 0 is the wall across from it, 1 the wall to the right,
 * 2 the one with the door, and 3 to the left. `u` runs along a wall and `v` out from it, so that one arrangement fits a room
 * whichever way it lies. A room with something to look at, such as the bow or the engines, has that for its side 0 instead.
 */

export interface Box { x: number; y: number; w: number; h: number }
type Align = 'start' | 'center' | 'end';
interface Run { align?: Align; gap?: number; /** Chairs drawn up to whatever people work at */ seat?: string | false; more?: Partial<Prop>; /** Squares left free at both ends */ inset?: number }

/** The side most people come in by: from a passage if there is one. */
export function wayIn(s: Site, r: Room): Side {
  const score = [0, 0, 0, 0];
  const count = (x: number, y: number, a: number, b: number, side: Side) => {
    const o = s.roomAt(x + a, y + b);
    if (o === r.id) return;
    const v = a !== 0, e = s.edge(v ? Math.max(x, x + a) : x, v ? y : Math.max(y, y + b), v), other = o ? s.room(o) : null;
    if (e === EDGE.door || e === EDGE.gap || (e === 0 && other?.hall && r.hall)) score[side] += other?.hall ? 3 : other ? 1 : 2;
  };
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (s.roomAt(x, y) === r.id) { count(x, y, 0, -1, 0); count(x, y, 1, 0, 1); count(x, y, 0, 1, 2); count(x, y, -1, 0, 3); }
  const best = Math.max(...score);
  return (best ? score.indexOf(best) : r.w >= r.h ? 2 : 1) as Side;
}

export class Lay {
  readonly back: Side;
  /** Length of the back wall, and distance from it to the door */
  readonly U: number;
  readonly V: number;
  readonly size: number;

  constructor(readonly s: Site, readonly r: Room, back: Side = r.front ?? (((wayIn(s, r) + 2) % 4) as Side)) {
    this.back = back;
    [this.U, this.V] = back % 2 ? [r.h, r.w] : [r.w, r.h];
    this.size = r.w * r.h;
  }

  side(k: number): Side { return ((this.back + k) % 4) as Side; }
  /** Length of a wall, and depth of the room in front of it */
  long(k: number) { return k % 2 ? this.V : this.U; }
  deep(k: number) { return k % 2 ? this.U : this.V; }

  /** A box measured from one wall, as squares on the map */
  box(k: number, u: number, v: number, w: number, h: number): Box {
    const { x, y, w: W, h: H } = this.r;
    switch (this.side(k)) {
      case 0: return { x: x + u, y: y + v, w, h };
      case 1: return { x: x + W - v - h, y: y + u, w: h, h: w };
      case 2: return { x: x + W - u - w, y: y + H - v - h, w, h };
      default: return { x: x + v, y: y + H - u - w, w: h, h: w };
    }
  }
  /** What is left of the room when so much is taken off along each wall */
  inner(...m: [back: number, right: number, door: number, left: number]): Box {
    const by = [0, 0, 0, 0]; m.forEach((n, k) => { by[this.side(k)] = n; });
    return { x: this.r.x + by[3], y: this.r.y + by[0], w: Math.max(0, this.r.w - by[1] - by[3]), h: Math.max(0, this.r.h - by[0] - by[2]) };
  }

  /** Stands something `v` squares out from wall `k`, its back to that wall or turned by `rel` quarters. */
  put(k: number, kind: string, u: number, v: number, rel = 0, more?: Partial<Prop>): boolean {
    const [a, b] = ASSETS[kind].size, p = this.box(k, u, v, rel % 2 ? b : a, rel % 2 ? a : b);
    return this.s.stand(this.r, kind, p.x, p.y, ((this.side(k) + rel) % 4) as Side, more);
  }
  private free(x: number, y: number) { const { s } = this, i = cellOf(s, x, y); return s.roomAt(x, y) === this.r.id && !s.busy[i] && !s.keep[i]; }
  /** A chair at a point measured from wall `k`, looking at that wall or turned by `rel` quarters. Nothing else is put where someone sits. */
  sit(k: number, kind: string, u: number, v: number, rel = 0): boolean {
    const p = this.box(k, u, v, 0, 0), x = Math.floor(p.x), y = Math.floor(p.y);
    if (!this.free(x, y)) return false;
    this.s.prop(kind, p.x, p.y, TURN[(this.side(k) + rel) % 4] + this.s.rng.range(-0.12, 0.12));
    this.s.keep[cellOf(this.s, x, y)] = 1;
    return true;
  }
  /** How far from a wall's line the wall really stands along some of it, where the room steps in and out */
  private wallAt(k: number, u: number, w: number): number {
    for (let v = 0; v < Math.min(5, this.deep(k)); v++) { const p = this.box(k, u, v, w, 1); let ok = true; for (let y = p.y; y < p.y + p.h && ok; y++) for (let x = p.x; x < p.x + p.w && ok; x++) ok = this.s.roomAt(x, y) === this.r.id; if (ok) return v; }
    return -1;
  }

  /** Lines things up along a wall in the order given, passing over doors. Returns how many found a place. */
  line(k: number, kinds: string[], { align = 'center', gap = 0, seat = false, more, inset = 0 }: Run = {}): number {
    if (this.s.look.old) kinds = kinds.filter((c) => c !== 'wallscreen');
    const W = this.long(k), list = align === 'end' ? [...kinds].reverse() : kinds, wide = (c: string) => ASSETS[c].size[0], all = list.reduce((n, c) => n + wide(c) + gap, -gap);
    let put = 0, u = align === 'center' ? Math.max(inset, Math.floor((W - all) / 2)) : inset;
    for (const kind of list) {
      const w = wide(kind);
      for (; u + w <= W - inset; u++) {
        const at = align === 'end' ? W - u - w : u, v = this.wallAt(k, at, w);
        if (v < 0 || (seat && !this.roomFor(k, at + w / 2, v + ASSETS[kind].size[1] + 0.4))) continue;
        if (!this.put(k, kind, at, v, 0, more)) continue;
        if (seat) this.sit(k, seat, at + w / 2, v + ASSETS[kind].size[1] + 0.32);
        put++; u += w + gap;
        break;
      }
    }
    return put;
  }
  private roomFor(k: number, u: number, v: number) { const p = this.box(k, u, v, 0, 0); return this.free(Math.floor(p.x), Math.floor(p.y)); }
  /** As many of one thing as go along a wall, or fewer */
  fill(k: number, kind: string | string[], most = 99, run: Run = {}): number {
    const list = Array.isArray(kind) ? kind : [kind], out: string[] = [], gap = run.gap ?? 0, room = this.long(k) - (run.inset ?? 0) * 2;
    for (let n = 0, i = 0; out.length < most; i++) { const c = list[i % list.length], w = ASSETS[c].size[0]; if (n + w > room) break; out.push(c); n += w + gap; }
    return this.line(k, out, run);
  }
  /** One run of units that goes round the corner when a wall is full */
  round(kinds: string[], sides: number[] = [0, 1, 3]) {
    let left = [...kinds];
    for (const k of sides) { if (!left.length) break; const fit: string[] = []; let n = 0; while (left.length && n + ASSETS[left[0]].size[0] <= this.long(k)) { n += ASSETS[left[0]].size[0]; fit.push(left.shift()!); } const done = this.line(k, fit, { align: k === 3 ? 'end' : 'start' }); left = [...fit.slice(done), ...left]; }
    return left;
  }

  /** Stands one thing as near the middle of the room, or of part of it, as it goes. */
  center(kind: string, rel = 0, b: Box = this.r, more?: Partial<Prop>): [number, number] | null {
    const side = ((this.back + rel) % 4) as Side, [p, q] = ASSETS[kind].size, w = side % 2 ? q : p, h = side % 2 ? p : q, cx = b.x + (b.w - w) / 2, cy = b.y + (b.h - h) / 2, at: [number, number][] = [];
    for (let y = b.y; y + h <= b.y + b.h; y++) for (let x = b.x; x + w <= b.x + b.w; x++) at.push([x, y]);
    const far = (a: [number, number]) => Math.hypot(a[0] - cx, a[1] - cy);
    for (const [x, y] of at.sort((a, c) => far(a) - far(c))) if (this.s.stand(this.r, kind, x, y, side, more)) return [x + w / 2, y + h / 2];
    return null;
  }

  /** Tables with people at them. Long ones stand end to end with stools down both sides; round ones have a chair on each side. */
  dine(b: Box, table = 'table', seat = 'stool', most = 99): number {
    const { s } = this, chair = (x: number, y: number, side: Side) => { const i = Math.floor(x), j = Math.floor(y); if (!this.free(i, j)) return; s.prop(seat, x, y, TURN[side] + s.rng.range(-0.12, 0.12)); s.keep[cellOf(s, i, j)] = 1; };
    const around = (x: number, y: number) => { chair(x + 1, y - 0.4, 2); chair(x + 1, y + 2.4, 0); chair(x - 0.4, y + 1, 1); chair(x + 2.4, y + 1, 3); };
    let n = 0;
    if (ASSETS[table].size[1] === 2) {
      // Close enough to share the way between them
      const nx = Math.max(1, Math.floor((b.w + 1) / 5)), ny = Math.max(1, Math.floor((b.h + 1) / 5)), px = b.w / nx, py = b.h / ny;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx && n < most; i++) {
        const x = Math.round(b.x + px * (i + 0.5) - 1), y = Math.round(b.y + py * (j + 0.5) - 1);
        const at = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].find(([p, q]) => s.stand(this.r, table, x + p, y + q));
        if (at) { n++; around(x + at[0], y + at[1]); }
      }
      for (let y = b.y; y + 2 <= b.y + b.h && !n; y++) for (let x = b.x; x + 2 <= b.x + b.w && !n; x++) if (s.stand(this.r, table, x, y)) { n++; around(x, y); }
      return n;
    }
    const flat = b.w >= b.h, long = flat ? b.w : b.h, wide = flat ? b.h : b.w;
    if (wide < 2 || long < 2) return 0;
    const rows = Math.max(1, Math.floor((wide + 1) / 4)), run = Math.max(1, Math.min(4, Math.floor((long - 1) / 2))), blocks = Math.max(1, Math.floor((long + 1) / (run * 2 + 2))), pitch = wide / rows;
    for (let j = 0; j < rows; j++) for (let k = 0; k < blocks; k++) {
      const off = Math.round(((k + 0.5) * long) / blocks - run), q = Math.round(pitch * (j + 0.5) - 0.5);
      for (let i = 0; i < run && n < most; i++) {
        const u = off + i * 2, x = flat ? b.x + u : b.x + q, y = flat ? b.y + q : b.y + u;
        if (!s.stand(this.r, table, x, y, flat ? 0 : 1)) continue;
        n++;
        for (const d of [0.5, 1.5]) if (flat) { chair(x + d, y - 0.36, 2); chair(x + d, y + 1.36, 0); } else { chair(x - 0.36, y + d, 1); chair(x + 1.36, y + d, 3); }
      }
    }
    // Where a proper table does not go, one wherever there is still space
    if (!n) {
      const at: [number, number, Side][] = [];
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) at.push([x, y, 0], [x, y, 1]);
      const far = ([x, y, t]: [number, number, Side]) => Math.hypot(x + (t ? 0.5 : 1) - b.x - b.w / 2, y + (t ? 1 : 0.5) - b.y - b.h / 2);
      for (const [x, y, t] of at.sort((p, q) => far(p) - far(q))) {
        if (!s.stand(this.r, table, x, y, t)) continue;
        n++;
        for (const d of [0.5, 1.5]) if (!t) { chair(x + d, y - 0.36, 2); chair(x + d, y + 1.36, 0); } else { chair(x - 0.36, y + d, 1); chair(x + 1.36, y + d, 3); }
        break;
      }
    }
    return n;
  }

  /** Rows of one thing across the part of the room given, in two blocks with a way from the door between them where there is space. */
  grid(kind: string, b: Box, { rel = 0, gapU = 1, gapV = 1, aisle = 1, most = 99, pick, more }: { rel?: number; gapU?: number; gapV?: number; aisle?: number; most?: number; pick?: () => string | null; more?: (i: number) => Partial<Prop> } = {}): number {
    const turned = this.back % 2 === 1, U = turned ? b.h : b.w, V = turned ? b.w : b.h, [p, q] = ASSETS[kind].size, w = rel % 2 ? q : p, h = rel % 2 ? p : q, fits = (n: number) => Math.floor((n + gapU) / (w + gapU));
    const split = aisle > 0 && fits(U) > 1, half = split ? fits(Math.floor((U - aisle) / 2)) : fits(U), ny = Math.floor((V + gapV) / (h + gapV));
    if (split && !half) return this.grid(kind, b, { rel, gapU, gapV, aisle: 0, most, pick, more });
    const wide = half * w + (half - 1) * gapU, total = split ? wide * 2 + Math.max(aisle, U - wide * 2 > aisle + 2 ? aisle : U - wide * 2) : wide, u0 = Math.floor((U - total) / 2), v0 = Math.floor((V - ny * h - (ny - 1) * gapV) / 2);
    let n = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < half * (split ? 2 : 1) && n < most; i++) {
      const u = i < half ? u0 + i * (w + gapU) : u0 + total - wide + (i - half) * (w + gapU), v = v0 + j * (h + gapV), c = pick ? pick() : kind;
      if (!c) continue;
      const side = ((this.back + rel) % 4) as Side, at = this.back === 0 ? [b.x + u, b.y + v] : this.back === 2 ? [b.x + b.w - u - w, b.y + b.h - v - h] : this.back === 1 ? [b.x + b.w - v - h, b.y + u] : [b.x + v, b.y + b.h - u - w];
      if (this.s.stand(this.r, c, at[0], at[1], side, more?.(n))) n++;
    }
    return n;
  }

  /** Puts things in the corners, farthest from the door first. */
  corners(...kinds: string[]): number {
    let n = 0;
    const left = [...kinds];
    for (const [k, end] of [[0, false], [0, true], [2, false], [2, true]] as const) {
      const kind = left[0];
      if (!kind) break;
      const [w] = ASSETS[kind].size, u = end ? this.long(k) - w : 0, v = this.wallAt(k, u, w);
      if (v >= 0 && this.put(k, kind, u, v)) { left.shift(); n++; }
    }
    return n;
  }

  /** The edge on the near side of a square, or on its left, measured from wall `k` */
  bar(k: number, u: number, v: number, left: boolean, e: number) {
    const a = this.box(k, u, v, 1, 1), b = left ? this.box(k, u - 1, v, 1, 1) : this.box(k, u, v + 1, 1, 1), { s, r } = this;
    if (s.roomAt(a.x, a.y) !== r.id || s.roomAt(b.x, b.y) !== r.id) return;
    const vertical = a.y === b.y, x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    s.setEdge(x, y, vertical, e);
    if (e === EDGE.door) { s.doors.push({ x, y, vertical, a: r.id, b: r.id }); for (const c of [a, b]) s.keep[cellOf(s, c.x, c.y)] = 1; }
  }
  /** Cells behind bars along a wall, each with a bed and what else it needs. Returns how many. */
  cells(k: number, deep = 3): number {
    const n = Math.floor(this.long(k) / 3), W = this.long(k);
    if (!n || this.deep(k) < deep + 2) return 0;
    let made = 0;
    for (let i = 0; i < n; i++) {
      const u = Math.floor((W * i) / n), end = Math.floor((W * (i + 1)) / n);
      // Not where a door already leads in, nor where the wall steps out
      let ok = true;
      for (let v = 0; v <= deep && ok; v++) for (let c = u; c < end && ok; c++) { const p = this.box(k, c, v, 1, 1); ok = this.free(p.x, p.y); }
      if (!ok) continue;
      made++;
      for (let c = u; c < end; c++) this.bar(k, c, deep - 1, false, c === u + 1 ? EDGE.door : EDGE.low);
      for (let v = 0; v < deep; v++) { if (u > 0) this.bar(k, u, v, true, EDGE.low); if (end < W) this.bar(k, end, v, true, EDGE.low); }
      this.put(k, 'bed', u, 0); this.put(k, 'toilet', end - 1, 0);
    }
    return made;
  }
}
