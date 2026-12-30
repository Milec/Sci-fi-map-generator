import { FITTED, GROWN } from './fitted';
import { oldFloor } from './home';
import { fittedFloor, partners, PRIVATE, TECHNICAL } from './rooms';
import { hashString, PRNG } from '../sim/prng';
import { ASSETS, lampColor } from './assets';
import type { FloorKind } from './floors';
import { lieAt, type Terrain } from './ground';
import type { Lamp } from './light';
import { cellOf, EDGE, northOf, slanted, type Look, type Prop, type Room, type Scene, type Spot, type Tower } from './scene';
import type { RGB } from './tile';

/** A map while it is being laid out: rooms, the doors between them, and what stands where. */

export type Side = 0 | 1 | 2 | 3; // top, right, bottom, left
export const TURN = [0, Math.PI / 2, Math.PI, -Math.PI / 2] as const;
/** How much is cut off each corner of a room, clockwise from the top left */
export type Corners = [number, number, number, number];
export interface RoomSpec { cut?: Corners; front?: Side; name: string; note?: string; kind: string; floor?: FloorKind; hall?: boolean; open?: Room['open'] }
interface Box { x: number; y: number; w: number; h: number }

/** Furniture that is used from its far side, so that its back goes to the wall the other way around */
const TURNED = new Set(['sofa', 'pew', 'chair']);

export class Site {
  readonly rng: PRNG;
  readonly cells: Uint8Array;
  readonly north: Uint8Array;
  readonly west: Uint8Array;
  readonly slants: Uint8Array;
  readonly rooms: Room[] = [];
  readonly props: Prop[] = [];
  readonly lamps: Lamp[] = [];
  readonly towers: Tower[] = [];
  readonly spots: Spot[] = [];
  /** Squares something tall stands on, and squares that must stay clear */
  readonly busy: Uint8Array;
  readonly keep: Uint8Array;
  readonly doors: { x: number; y: number; vertical: boolean; a: number; b: number }[] = [];
  terrain: Terrain | null = null;
  /** The open deck everything outdoors stands on, where there is no ground */
  deck: Room | null = null;
  inside: Uint8Array | null = null;
  /** Built to hold air in, with nothing but airlocks for doors */
  sealed = false;
  /** Equipped by the crate, like a factory or a barracks, whatever houses around it look like */
  fitted = false;

  constructor(readonly w: number, readonly h: number, readonly seed: string, readonly look: Look) {
    this.rng = new PRNG(hashString(seed));
    this.cells = new Uint8Array(w * h);
    this.busy = new Uint8Array(w * h);
    this.keep = new Uint8Array(w * h);
    this.slants = new Uint8Array(w * h);
    this.north = new Uint8Array((w + 1) * (h + 1));
    this.west = new Uint8Array((w + 1) * (h + 1));
  }

  /** The part of it that lies in a box, which may reach past the edge. */
  crop(b: Box): Site {
    const n = new Site(b.w, b.h, this.seed, this.look), at = (x: number, y: number) => this.has(x + b.x, y + b.y);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (at(x, y)) for (const k of ['cells', 'slants', 'busy', 'keep'] as const) n[k][cellOf(n, x, y)] = this[k][cellOf(this, x + b.x, y + b.y)];
    for (let y = 0; y <= b.h; y++) for (let x = 0; x <= b.w; x++) { const u = x + b.x, v = y + b.y; if (u >= 0 && v >= 0 && u <= this.w && v <= this.h) for (const vertical of [true, false]) n.setEdge(x, y, vertical, this.edge(u, v, vertical)); }
    for (const r of this.rooms) n.rooms.push({ ...r, x: r.x - b.x, y: r.y - b.y });
    for (const d of this.doors) n.doors.push({ ...d, x: d.x - b.x, y: d.y - b.y });
    n.sealed = this.sealed; n.fitted = this.fitted;
    for (let i = this.rng.int(3, 40); i > 0; i--) n.rng.next();
    return n;
  }

  has(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  roomAt(x: number, y: number) { return this.has(x, y) ? this.cells[cellOf(this, x, y)] : 0; }
  room(id: number) { return this.rooms[id - 1]; }

  /** Adds a room, on whole squares. */
  add(b: Box, s: RoomSpec): Room {
    const r: Room = { id: this.rooms.length + 1, name: s.name, note: s.note ?? '', kind: s.kind, floor: s.floor ?? 'deck', x: b.x, y: b.y, w: b.w, h: b.h, hall: s.hall, open: s.open, front: s.front };
    this.rooms.push(r);
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (this.has(x, y)) this.cells[cellOf(this, x, y)] = r.id;
    if (s.cut) this.cut(r, s.cut);
    return r;
  }

  /** Cuts the corners off a room, along slanted walls. What is cut off goes back to whatever is outside. */
  cut(r: Room, by: Corners) {
    const most = Math.floor(Math.min(r.w, r.h) / 2);
    by.forEach((n, k) => {
      const c = Math.min(n, most), right = k === 1 || k === 2, low = k > 1;
      for (let j = 0; j < c; j++) for (let i = 0; i + j < c; i++) {
        const x = right ? r.x + r.w - 1 - i : r.x + i, y = low ? r.y + r.h - 1 - j : r.y + j, at = cellOf(this, x, y);
        if (!this.has(x, y) || this.cells[at] !== r.id) continue;
        if (i + j === c - 1) { this.slants[at] = k + 1; this.busy[at] = 1; } else this.cells[at] = this.deck?.id ?? 0;
      }
    });
    r.cut = by.map((n) => Math.min(n, most)) as Corners;
  }

  edge(x: number, y: number, vertical: boolean): number { return (vertical ? this.west : this.north)[northOf(this, x, y)]; }
  setEdge(x: number, y: number, vertical: boolean, e: number) { (vertical ? this.west : this.north)[northOf(this, x, y)] = e; }

  /** Puts walls wherever one room ends and another, or the outside, begins. */
  wallUp(outer: number = EDGE.hull) {
    for (let y = 0; y <= this.h; y++) for (let x = 0; x <= this.w; x++) for (const vertical of [false, true]) {
      if (vertical ? y >= this.h : x >= this.w) continue;
      if (this.edge(x, y, vertical)) continue;
      const a = this.roomAt(x, y), b = vertical ? this.roomAt(x - 1, y) : this.roomAt(x, y - 1);
      if (a === b) continue;
      // A slanted wall stands in for the edges behind it, unless another room needs them
      const [here, there] = slanted(this, x, y, vertical), none = (id: number) => !id || !!this.room(id).open;
      if ((here && (there || none(b))) || (there && none(a))) { this.setEdge(x, y, vertical, EDGE.slant); continue; }
      const ra = a ? this.room(a) : null, rb = b ? this.room(b) : null;
      const open = ra?.open && (!rb || rb.open) ? ra.open : rb?.open && (!ra || ra.open) ? rb.open : null;
      if (ra?.hall && rb?.hall) continue;
      this.setEdge(x, y, vertical, open ? (open === 'rail' && (!a || !b) ? EDGE.low : 0) : a && b ? EDGE.wall : outer);
    }
  }

  /** Edges two rooms share; 0 stands for the outside. */
  shared(a: number, b: number): { x: number; y: number; vertical: boolean }[] {
    const out: { x: number; y: number; vertical: boolean }[] = [];
    for (let y = 0; y <= this.h; y++) for (let x = 0; x <= this.w; x++) {
      const c = this.roomAt(x, y), l = this.roomAt(x - 1, y), t = this.roomAt(x, y - 1);
      if (y < this.h && ((c === a && l === b) || (c === b && l === a))) if (!slanted(this, x, y, true).some(Boolean)) out.push({ x, y, vertical: true });
      if (x < this.w && ((c === a && t === b) || (c === b && t === a))) if (!slanted(this, x, y, false).some(Boolean)) out.push({ x, y, vertical: false });
    }
    return out;
  }

  /** Opens a way between two rooms, near the middle of the wall they share. */
  door(a: number, b: number, kind: number = EDGE.door, near?: { x: number; y: number }): boolean {
    const s = this.shared(a, b);
    if (!s.length) return false;
    const mid = near ?? s[Math.floor(s.length / 2)];
    // Keep away from corners, where two doors would meet
    const best = s.map((e) => {
      const next = (d: number) => s.some((o) => o.vertical === e.vertical && (e.vertical ? o.x === e.x && o.y === e.y + d : o.y === e.y && o.x === e.x + d));
      return { e, d: Math.hypot(e.x - mid.x, e.y - mid.y) + (next(1) ? 0 : 3) + (next(-1) ? 0 : 3) + this.rng.next() * 1.5 };
    }).sort((p, q) => p.d - q.d)[0].e;
    const wide = Math.min(this.room(a)?.w ?? 9, this.room(a)?.h ?? 9, this.room(b)?.w ?? 9, this.room(b)?.h ?? 9) >= 5;
    for (const e of [best, ...(wide && kind === EDGE.door ? s.filter((o) => o.vertical === best.vertical && (best.vertical ? o.x === best.x && o.y === best.y + 1 : o.y === best.y && o.x === best.x + 1)).slice(0, 1) : [])]) {
      this.setEdge(e.x, e.y, e.vertical, kind);
      this.doors.push({ ...e, a, b });
      // Nobody puts a cupboard in front of a door
      for (let d = 0; d < 2; d++) for (const s2 of [-1 - d, d]) { const x = e.vertical ? e.x + s2 : e.x, y = e.vertical ? e.y : e.y + s2; if (this.has(x, y)) this.keep[cellOf(this, x, y)] = 1; }
    }
    return true;
  }

  linked(a: number, b: number) { return this.doors.some((d) => (d.a === a && d.b === b) || (d.a === b && d.b === a)) || (this.room(a)?.hall && this.room(b)?.hall && this.shared(a, b).length > 0) || (!!this.room(a)?.open && !!this.room(b)?.open && this.shared(a, b).length > 0); }

  /**
   * Gives every room a way in, through a hall where there is one. Rooms that work together share a door as well, and a few others do,
   * but nobody has to go through a cabin or a cell to get anywhere if it can be helped.
   */
  connect(extra = 0.18) {
    const n = this.rooms.length, touch = new Map<string, number>();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.roomAt(x, y);
      for (const [o, v] of [[this.roomAt(x - 1, y), true], [this.roomAt(x, y - 1), false]] as const) if (c && o && c !== o && !slanted(this, x, y, v).some(Boolean)) { const k = `${Math.min(c, o)}-${Math.max(c, o)}`; touch.set(k, (touch.get(k) ?? 0) + 1); }
    }
    const group = Array.from({ length: n + 1 }, (_, i) => i), find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
    const pairs = [...touch].map(([k, len]) => { const [a, b] = k.split('-').map(Number), halls = (this.room(a).hall ? 1 : 0) + (this.room(b).hall ? 1 : 0); const [p, q] = [this.room(a).kind, this.room(b).kind]; return { a, b, len, halls, own: PRIVATE.has(p) || PRIVATE.has(q), kin: !halls && partners(p, q) }; });
    for (const p of pairs) if (this.linked(p.a, p.b)) group[find(p.a)] = find(p.b);
    for (const p of pairs.sort((p, q) => q.halls - p.halls || Number(q.kin) - Number(p.kin) || Number(p.own) - Number(q.own) || q.len - p.len)) {
      if (find(p.a) === find(p.b)) { if (p.halls === 0 && p.len > 1 && !this.linked(p.a, p.b) && (p.kin ? extra > 0 : !p.own && p.len > 2 && this.rng.chance(extra))) this.door(p.a, p.b); continue; }
      if (this.door(p.a, p.b)) group[find(p.a)] = find(p.b);
    }
  }

  /** Whether every way into a room still meets every other with these squares taken. */
  private passable(r: Room, taken: Set<number>): boolean {
    // Out in the open people simply walk around, over whatever floor comes next
    const mine = (x: number, y: number) => { const o = this.roomAt(x, y); return o === r.id || (!!r.open && o > 0 && !!this.room(o).open); };
    const free = (x: number, y: number) => mine(x, y) && !this.busy[cellOf(this, x, y)] && !taken.has(cellOf(this, x, y));
    const starts: number[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (this.roomAt(x, y) !== r.id) continue;
      const way = [this.edge(x, y, true), this.edge(x + 1, y, true), this.edge(x, y, false), this.edge(x, y + 1, false)].some((e) => e === EDGE.door || e === EDGE.gap || e === EDGE.secret) || (r.hall && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const o = this.roomAt(x + a, y + b); return o && o !== r.id && this.room(o).hall; }));
      if (way) { if (!free(x, y)) return false; starts.push(cellOf(this, x, y)); }
    }
    if (starts.length < 2) return true;
    const seen = new Uint8Array(this.w * this.h), todo = [starts[0]];
    seen[starts[0]] = 1;
    while (todo.length) { const c = todo.pop()!, x = c % this.w, y = Math.floor(c / this.w); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = cellOf(this, x + a, y + b); if (this.has(x + a, y + b) && !seen[d] && free(x + a, y + b)) { seen[d] = 1; todo.push(d); } } }
    return starts.every((s) => seen[s]);
  }

  /** Share of a room's floor that something stands on. */
  crowding(r: Room): number {
    let all = 0, used = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (this.roomAt(x, y) === r.id) { all++; used += this.busy[cellOf(this, x, y)]; }
    return used / Math.max(1, all);
  }

  /** What was asked for, whatever stands there in the end */
  readonly stood = new WeakMap<Prop, string>();

  /** What stands in place of household furniture in a room: what is built in, or grown, or nothing out of the ordinary. */
  private within(r: Room): Record<string, string> | undefined {
    if (this.look.within || this.look.old) return this.look.within;
    return this.fitted || TECHNICAL.has(r.kind) ? (this.look.style === 'grown' ? GROWN : FITTED) : undefined;
  }

  prop(what: string, x: number, y: number, turn = 0, more: Partial<Prop> = {}): Prop {
    const r = this.room(this.roomAt(Math.floor(x), Math.floor(y))), inside = r && !r.open ? this.within(r) : undefined, kind = inside?.[what] ?? this.look.swap?.[what] ?? what;
    const p: Prop = { kind, x, y, turn, k: 1, seed: this.rng.int(1, 1e6), ...more };
    this.props.push(p); this.stood.set(p, what);
    const l = ASSETS[kind]?.lamp;
    if (l) this.lamps.push({ x, y, r: l.r * p.k, color: l.color === 'own' ? p.tint ?? this.look.light : lampColor(l.color, this.look), power: l.power, kind });
    return p;
  }

  /** Stands something on whole squares, if they are free and nobody is shut in by it. */
  stand(r: Room | null, kind: string, x: number, y: number, side: Side = 0, more: Partial<Prop> = {}): boolean {
    const a = ASSETS[kind], [w, h] = side % 2 ? [a.size[1], a.size[0]] : a.size, taken = new Set<number>();
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (!this.has(i, j)) return false;
      const c = cellOf(this, i, j);
      if (this.busy[c] || (a.cover > 0 && this.keep[c]) || this.cells[c] !== (r?.id ?? this.deck?.id ?? 0) || (this.inside && !this.inside[c])) return false;
      // Nothing stands through a wall
      if (i > x && this.edge(i, j, true)) return false;
      if (j > y && this.edge(i, j, false)) return false;
      taken.add(c);
    }
    if (a.cover > 0) { if (r && !this.passable(r, taken)) return false; for (const c of taken) this.busy[c] = 1; }
    this.prop(kind, x + w / 2, y + h / 2, TURN[side] + (TURNED.has(kind) ? Math.PI : 0), more);
    return true;
  }

  /** Lines things up against the walls of a room, with their backs to it. Returns how many fit. */
  along(r: Room, kind: string, n: number, sides: Side[] = [0, 1, 2, 3], more: Partial<Prop> = {}): number {
    const a = ASSETS[kind], [w, d] = a.size, at: [number, number, Side][] = [];
    for (const s of sides) {
      const len = s % 2 ? r.h : r.w;
      for (let i = 0; i + w <= len; i++) at.push(s === 0 ? [r.x + i, r.y, 0] : s === 2 ? [r.x + i, r.y + r.h - d, 2] : s === 1 ? [r.x + r.w - d, r.y + i, 1] : [r.x, r.y + i, 3]);
    }
    // Walls that step in and out have corners of their own
    if (at.length < 200) for (const s of sides) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (s === 0 ? y === r.y : s === 2 ? y === r.y + r.h - 1 : s === 1 ? x === r.x + r.w - 1 : x === r.x) continue;
      const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][s];
      let ok = true;
      for (let i = 0; i < w && ok; i++) { const [a1, b1] = s % 2 ? [x, y + i] : [x + i, y]; ok = this.roomAt(a1, b1) === r.id && this.roomAt(a1 + dx, b1 + dy) !== r.id; }
      if (ok) at.push(s === 0 ? [x, y, 0] : s === 2 ? [x, y + 1 - d, 2] : s === 1 ? [x + 1 - d, y, 1] : [x, y, 3]);
    }
    let put = 0;
    // Start somewhere, and go on beside it, so that like stands with like
    const from = this.rng.int(0, Math.max(0, at.length - 1));
    for (let i = 0; i < at.length && put < n; i++) { const [x, y, s] = at[(from + i) % at.length]; if (this.stand(r, kind, x, y, s, more)) put++; }
    return put;
  }

  /** Puts one thing as near the middle as it goes. */
  middle(r: Room, kind: string, side: Side = 0, more: Partial<Prop> = {}): boolean {
    const [w, h] = side % 2 ? [ASSETS[kind].size[1], ASSETS[kind].size[0]] : ASSETS[kind].size, cx = r.x + (r.w - w) / 2, cy = r.y + (r.h - h) / 2, at: [number, number][] = [];
    for (let y = r.y; y + h <= r.y + r.h; y++) for (let x = r.x; x + w <= r.x + r.w; x++) at.push([x, y]);
    return at.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy)).slice(0, 14).some(([x, y]) => this.stand(r, kind, x, y, side, more));
  }

  /** Fills a room with rows of one thing, with room to walk between them. */
  rows(r: Room, kind: string, gapX: number, gapY: number, side: Side = 0, margin = 1, chance = 1, more: (i: number) => Partial<Prop> = () => ({})): number {
    const [w, h] = side % 2 ? [ASSETS[kind].size[1], ASSETS[kind].size[0]] : ASSETS[kind].size;
    const nx = Math.floor((r.w - margin * 2 + gapX) / (w + gapX)), ny = Math.floor((r.h - margin * 2 + gapY) / (h + gapY));
    if (nx < 1 || ny < 1) return 0;
    const x0 = r.x + Math.floor((r.w - nx * w - (nx - 1) * gapX) / 2), y0 = r.y + Math.floor((r.h - ny * h - (ny - 1) * gapY) / 2);
    let put = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (this.rng.chance(chance) && this.stand(r, kind, x0 + i * (w + gapX), y0 + j * (h + gapY), side, more(put))) put++;
    return put;
  }

  /** Drops things wherever there is space. */
  strew(r: Room | null, kinds: string[], n: number, box: Box = r ?? { x: 0, y: 0, w: this.w, h: this.h }) {
    for (let i = 0, put = 0; i < n * 6 && put < n; i++) {
      const kind = this.rng.pick(kinds), a = ASSETS[kind];
      if (a.cover > 0) { if (this.stand(r, kind, this.rng.int(box.x, box.x + box.w - 1), this.rng.int(box.y, box.y + box.h - 1), this.rng.int(0, 3) as Side)) put++; continue; }
      const x = this.rng.range(box.x + 0.4, box.x + box.w - 0.4), y = this.rng.range(box.y + 0.4, box.y + box.h - 0.4), c = this.roomAt(Math.floor(x), Math.floor(y));
      if (c === (r?.id ?? this.deck?.id ?? 0) && !this.busy[cellOf(this, Math.floor(x), Math.floor(y))] && (!this.inside || this.inside[cellOf(this, Math.floor(x), Math.floor(y))])) { this.prop(kind, x, y, this.rng.range(0, 6.28)); put++; }
    }
  }

  /** Lamps on the ceiling. */
  light(r: Room, color: RGB, power = 0.75) {
    if (this.look.dim) { color = [1, 0.66, 0.36]; power *= 0.8; }
    const nx = Math.max(1, Math.round(r.w / 5)), ny = Math.max(1, Math.round(r.h / 5)), reach = Math.min(7.5, 2.6 + Math.max(r.w / nx, r.h / ny));
    const at = Array.from({ length: nx * ny }, (_, k) => [r.x + (((k % nx) + 0.5) * r.w) / nx, r.y + ((Math.floor(k / nx) + 0.5) * r.h) / ny]);
    // None in the corners that are cut off
    for (const [x, y] of at) if (!r.cut || this.roomAt(Math.floor(x), Math.floor(y)) === r.id) this.lamps.push({ x, y, r: reach, color, power });
  }

  /** Whether open ground here is dry, level, and free. */
  clear(x: number, y: number, r: number, id = this.deck?.id ?? 0): boolean {
    const e = Math.ceil(r);
    for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) {
      if (i * i + j * j > (r + 0.5) ** 2) continue;
      const a = Math.floor(x + i), b = Math.floor(y + j);
      if (this.has(a, b) && (this.cells[cellOf(this, a, b)] !== id || this.busy[cellOf(this, a, b)] || this.keep[cellOf(this, a, b)])) return false;
    }
    if (!this.terrain || id) return true;
    const l = lieAt(this.terrain, x, y);
    return l.deep < -0.25 && l.crag < 0.12 && l.road < 0.05 && l.path < 0.2 && l.trench < 0.1;
  }

  mark(name: string, note: string, x: number, y: number) { this.spots.push({ name, note, x, y }); }

  /** Names every room worth a name. */
  nameRooms(halls = false) { for (const r of this.rooms) if (r.name && (halls || !r.hall || r.kind === 'lobby')) this.mark(r.name, r.note, r.x + r.w / 2, r.y + r.h / 2); }

  finish(more: Pick<Scene, 'title' | 'about' | 'walls' | 'air'> & Partial<Scene>): Scene {
    for (const r of this.rooms) if (this.look.dim) r.floor = oldFloor(r.floor); else if (!r.open && this.within(r)) r.floor = fittedFloor(r.floor, this.look.style === 'grown');
    return {
      w: this.w, h: this.h, seed: hashString(this.seed) % 100000, terrain: this.terrain, hulls: [], towers: this.towers, cells: this.cells, rooms: this.rooms, north: this.north, west: this.west, slants: this.slants,
      props: this.props, lamps: this.lamps, look: this.look, spots: this.spots, facts: [], ...more,
    };
  }
}
