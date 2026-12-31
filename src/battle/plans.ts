import { floorOf, useOf } from './furnish';
import { cellOf, EDGE, type Room } from './scene';
import type { Corners, RoomSpec, Site } from './site';

/** Floor plans that are put together anew each time: passages first, and then rooms along them wherever they fit. */

export interface Box { x: number; y: number; w: number; h: number }
export type Named = [name: string, note?: string];

export const roomSpec = (name: string, note = ''): RoomSpec => { const kind = useOf(name); return { name, note, kind, floor: floorOf(kind) }; };
const HALL: RoomSpec = { name: '', kind: 'hall', floor: 'metal', hall: true };

/** How much space a room asks for along the passage and away from it, by what it is used for. */
const SIZES: Record<string, [number, number]> = {
  bazaar: [10, 8], banking: [9, 7], auction: [8, 7], inspection: [8, 6], legation: [7, 6], showroom: [7, 6], spoils: [7, 6], dealing: [6, 5],
  hangar: [10, 8], assembly: [9, 7], cargo: [8, 6], concourse: [9, 7], casino: [7, 6], smelter: [7, 7], crusher: [7, 6], power: [7, 6], reactor: [7, 7], engine: [7, 6], barracks: [7, 5], bunks: [6, 5], mess: [7, 6], hydro: [7, 5], lab: [6, 6], servers: [6, 5], archive: [6, 5],
  washroom: [4, 4], messgalley: [7, 6], hearth: [6, 5], pods: [5, 4], suits: [4, 4], lobby: [4, 4], tanks: [5, 5], life: [6, 5], laundry: [4, 4], coldstore: [4, 4], wardroom: [6, 5], council: [7, 6], gym: [7, 6],
  medbay: [6, 5], chapel: [6, 7], class: [7, 6], guns: [6, 5], collectors: [6, 5], throne: [7, 8], hallgrand: [7, 7], cell: [4, 4], cabin: [5, 4], office: [5, 4], vault: [4, 4], interrogation: [4, 4], airlock: [3, 3], dock: [4, 4], galley: [5, 4], brig: [5, 4],
};
/** The least that some of them can do their work in, both ways */
const LEAST: Record<string, number> = { reactor: 7, hangar: 7, garage: 6, smelter: 6, crusher: 5, power: 5, guns: 5, life: 5, tanks: 4, mess: 5, messgalley: 5, medbay: 4, bunks: 4, cell: 4, brig: 4, engine: 7 };
export function sizeFor(s: Site, kind: string, scale = 1): [number, number] {
  const [w, d] = SIZES[kind] ?? [5, 5], least = LEAST[kind] ?? 3;
  return [Math.max(least, Math.round(w * scale) + s.rng.int(-1, 1)), Math.max(least, Math.round(d * scale) + s.rng.int(-1, 1))];
}

const base = (s: Site) => s.deck?.id ?? 0;
/** Whether a box is empty, with `gap` squares to spare on every side but the ones that touch `to`. */
export function vacant(s: Site, b: Box, area: Box, gap = 0, to?: Set<number>): boolean {
  if (b.x < area.x || b.y < area.y || b.x + b.w > area.x + area.w || b.y + b.h > area.y + area.h) return false;
  const out = base(s);
  for (let y = b.y - gap; y < b.y + b.h + gap; y++) for (let x = b.x - gap; x < b.x + b.w + gap; x++) {
    const inside = x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h;
    if (!s.has(x, y)) { if (inside) return false; continue; }
    const c = s.roomAt(x, y);
    if (c !== out && (inside || !to?.has(c))) return false;
    if (inside && s.keep[cellOf(s, x, y)]) return false;
  }
  return true;
}

export interface Hang { along: Room[]; area: Box; /** Smallest space left between this and rooms it does not belong to */ gap?: number; cut?: Corners; /** Higher is better */ like?: (b: Box) => number }
/** Finds a place for a room beside one of the rooms given, as snug as it can. */
export function hang(s: Site, spec: RoomSpec, [w, d]: [number, number], o: Hang): Room | null {
  const { rng } = s, out = base(s), mx = o.area.x + o.area.w / 2, my = o.area.y + o.area.h / 2;
  let best: Box | null = null, top = -Infinity;
  for (const h of o.along) for (const side of [0, 1, 2, 3]) {
    const flat = side % 2 === 0, bw = flat ? w : d, bh = flat ? d : w, len = flat ? h.w : h.h, own = flat ? bw : bh, least = Math.min(2, len, own);
    for (let i = least - own; i <= len - least; i++) {
      const b: Box = { x: flat ? h.x + i : side === 1 ? h.x + h.w : h.x - bw, y: flat ? (side === 0 ? h.y - bh : h.y + h.h) : h.y + i, w: bw, h: bh };
      if (!vacant(s, b, o.area, o.gap ?? 0, o.gap ? new Set([h.id]) : undefined)) continue;
      // Snug against neighbors, and without slits that belong to nobody
      let touch = 0, slit = 0;
      const look = (x: number, y: number, a: number, c: number) => { if (!s.has(x, y)) return; if (s.roomAt(x, y) !== out) touch++; else if (s.roomAt(x + a, y + c) !== out || s.roomAt(x + a * 2, y + c * 2) !== out) slit++; };
      for (let x = b.x; x < b.x + b.w; x++) { look(x, b.y - 1, 0, -1); look(x, b.y + b.h, 0, 1); }
      for (let y = b.y; y < b.y + b.h; y++) { look(b.x - 1, y, -1, 0); look(b.x + b.w, y, 1, 0); }
      const v = (o.gap ? 0 : touch * 0.5 - slit * 0.8) - Math.hypot(b.x + b.w / 2 - mx, b.y + b.h / 2 - my) * 0.08 + rng.next() * 2.2 + (o.like?.(b) ?? 0);
      if (v > top) [top, best] = [v, b];
    }
  }
  return best ? s.add(best, o.cut ? { ...spec, cut: o.cut } : spec) : null;
}
/** The same, giving up space until it fits somewhere, and going through other rooms if it has to. */
export function squeeze(s: Site, spec: RoomSpec, size: [number, number], o: Hang, rest: Room[] = []): Room | null {
  for (const along of [o.along, rest]) if (along.length) for (const [w, d] of [size, [size[0] - 1, size[1] - 1], [LEAST[spec.kind] ?? 4, LEAST[spec.kind] ?? 4], [4, 4], [3, 4], [4, 3], [3, 3]] as [number, number][]) { const r = hang(s, spec, [Math.max(3, w), Math.max(3, d)], { ...o, along }); if (r) return r; }
  return null;
}

/** Shortens passages that lead past the last door to nowhere. */
export function trim(s: Site, halls: Room[]) {
  const out = base(s);
  for (let again = true; again;) {
    again = false;
    for (const h of halls) for (const side of [0, 1, 2, 3]) {
      if ((side % 2 ? h.w : h.h) < 3) continue;
      const line: [number, number][] = side % 2 ? Array.from({ length: h.h }, (_, i) => [side === 1 ? h.x + h.w - 1 : h.x, h.y + i]) : Array.from({ length: h.w }, (_, i) => [h.x + i, side === 2 ? h.y + h.h - 1 : h.y]);
      if (line.some(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const c = s.roomAt(x + a, y + b); return c !== h.id && c !== out; }))) continue;
      for (const [x, y] of line) s.cells[cellOf(s, x, y)] = out;
      if (side === 0) { h.y++; h.h--; } else if (side === 2) h.h--; else if (side === 1) h.w--; else { h.x++; h.w--; }
      again = true;
    }
  }
}

/** The ways passages can run through a building. */
export type Scheme = 'spine' | 'bent' | 'cross' | 'ring' | 'fork' | 'loop' | 'court';
export interface Plan { heart: Room; rooms: Room[]; halls: Room[]; court?: Room }

/**
 * Lays passages through an area after one scheme, turned and mirrored at will, puts the main room at the heart of
 * it, and hangs the others along the way.
 */
export function plan(s: Site, area: Box, scheme: Scheme, heart: RoomSpec, rooms: RoomSpec[], o: { size?: [number, number]; scale?: number; court?: RoomSpec; turn?: boolean; round?: boolean } = {}): Plan {
  const { rng } = s, turned = o.turn ?? (Math.min(area.w, area.h) > 17 && rng.chance(0.5)), W = turned ? area.h : area.w, H = turned ? area.w : area.h, mx = rng.chance(0.5), my = rng.chance(0.5), halls: Room[] = [];
  const at = (x: number, y: number, w: number, h: number): Box => { const a = mx ? W - x - w : x, b = my ? H - y - h : y; return turned ? { x: area.x + b, y: area.y + a, w: h, h: w } : { x: area.x + a, y: area.y + b, w, h }; };
  const hall = (x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) halls.push(s.add(at(x, y, w, h), { ...HALL })); };
  const [aw, ah] = o.size ?? sizeFor(s, heart.kind, 1.35), ring = scheme === 'ring', hw = Math.max(5, Math.min(aw, Math.round(W * 0.5), W - (ring ? 14 : 8))), hh = Math.max(4, Math.min(ah, ring ? H - 12 : H)), mid = Math.floor(H / 2), n = rooms.length;
  const corner = (o.round ?? rng.chance(0.3)) ? Math.max(1, Math.round(Math.min(hw, hh) * 0.27)) : 0, cut = corner ? ([corner, corner, corner, corner] as Corners) : undefined, main = (x: number, y: number, w = hw, h = hh) => s.add(at(x, y, w, h), { ...heart, cut });
  let core: Room, court: Room | undefined;
  switch (scheme) {
    case 'spine': {
      const y = Math.max(3, Math.min(H - 5, mid - 1 + rng.int(-1, 1))), inside = n > 3 && rng.chance(0.4), x = inside ? Math.round((W - hw) * rng.range(0.3, 0.6)) : 0;
      core = main(x, Math.max(0, Math.min(H - hh, y + 1 - Math.floor(hh / 2))));
      hall(0, y, x, 2); hall(x + hw, y, W - x - hw, 2);
      break;
    }
    case 'bent': {
      const y = Math.min(H - 3, Math.max(hh - 3, Math.round(H * rng.range(0.55, 0.75)))), x = Math.min(W - 3, Math.max(hw + 3, Math.round(W * rng.range(0.6, 0.8))));
      core = main(0, Math.max(0, Math.min(H - hh, y + 1 - Math.floor(hh / 2))));
      hall(hw, y, x + 2 - hw, 2); hall(x, 0, 2, y);
      break;
    }
    case 'cross': {
      const x = Math.round((W - hw) * rng.range(0.38, 0.62)), y = Math.round((H - hh) * rng.range(0.38, 0.62)), u = x + Math.floor(hw / 2) - 1, v = y + Math.floor(hh / 2) - 1, arms = rng.shuffle([0, 1, 2, 3]).slice(0, n > 5 ? 4 : 3);
      core = main(x, y);
      if (arms.includes(0)) hall(0, v, x, 2);
      if (arms.includes(1)) hall(x + hw, v, W - x - hw, 2);
      if (arms.includes(2)) hall(u, 0, 2, y);
      if (arms.includes(3)) hall(u, y + hh, 2, H - y - hh);
      break;
    }
    case 'ring': {
      const x = Math.max(5, Math.min(W - hw - 5, Math.round((W - hw) * rng.range(0.4, 0.6)))), y = Math.max(5, Math.min(H - hh - 5, Math.round((H - hh) / 2)));
      core = main(x, y);
      hall(x - 2, y - 2, hw + 4, 2); hall(x - 2, y + hh, hw + 4, 2); hall(x - 2, y, 2, hh); hall(x + hw, y, 2, hh);
      if (n > 8) { hall(0, y + Math.floor(hh / 2) - 1, x - 2, 2); hall(x + hw + 2, y + Math.floor(hh / 2) - 1, W - x - hw - 2, 2); }
      break;
    }
    case 'fork': {
      const y = Math.max(4, Math.min(H - 6, mid - 1 + rng.int(-2, 2))), a = hw + 3 + rng.int(0, 2), b = Math.min(W - 5, Math.max(a + 5, Math.round(W * rng.range(0.68, 0.84))));
      core = main(0, Math.max(0, Math.min(H - hh, y + 1 - Math.floor(hh / 2))));
      hall(hw, y, W - hw, 2); if (a + 2 < W) hall(a, 0, 2, y); hall(b, y + 2, 2, H - y - 2);
      break;
    }
    case 'loop': {
      const deep0 = Math.max(4, Math.min(8, H - 14)) + rng.int(0, 1), y = Math.max(3, Math.floor((H - deep0) / 2) - 2), z = y + 2 + deep0, x = rng.int(0, 1) + 3, e = W - 5 - rng.int(0, 1), deep = z - y - 2;
      hall(x, y, e - x + 2, 2); hall(x, z, e - x + 2, 2); hall(x, y + 2, 2, deep); hall(e, y + 2, 2, deep);
      const w = Math.min(hw, e - x - 2);
      core = main(rng.chance(0.5) ? x + 2 : e - w, y + 2, w, deep);
      break;
    }
    default: {
      const cw = Math.max(5, Math.min(9, Math.round(W * 0.3))), ch = Math.max(4, Math.min(7, H - 14)), x = Math.round((W - cw) / 2) + rng.int(-1, 1), y = Math.round((H - ch) / 2);
      court = s.add(at(x, y, cw, ch), o.court ?? { name: 'Courtyard', kind: 'yard', floor: 'soil', open: 'none' });
      hall(x - 2, y - 2, cw + 4, 2); hall(x - 2, y + ch, cw + 4, 2); hall(x - 2, y, 2, ch); hall(x + cw, y, 2, ch);
      core = squeeze(s, { ...heart, cut }, [hw, Math.min(hh, 8)], { along: halls, area })!;
    }
  }
  const out: Room[] = [];
  // Large rooms first, while there is a choice of places
  for (const { spec, size } of rooms.map((spec) => ({ spec, size: sizeFor(s, spec.kind, o.scale) })).sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1])) { const r = squeeze(s, spec, size, { along: halls, area }, [...out, core]); if (r) out.push(r); }
  trim(s, halls);
  if (court) for (const h of halls) if (s.shared(h.id, court.id).length) s.door(h.id, court.id, EDGE.gap);
  return { heart: core, rooms: out, halls, court };
}

/** Gaps between rooms that cannot be reached from outside, one list of squares for each. */
export function pockets(s: Site): [number, number][][] {
  const out = base(s), seen = new Uint8Array(s.w * s.h), found: [number, number][][] = [];
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || s.cells[i] !== out) continue;
    const g: [number, number][] = [[i % s.w, Math.floor(i / s.w)]];
    let open = false;
    seen[i] = 1;
    for (let k = 0; k < g.length; k++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = g[k][0] + a, y = g[k][1] + b; if (!s.has(x, y)) open = true; else if (!seen[cellOf(s, x, y)] && s.roomAt(x, y) === out) { seen[cellOf(s, x, y)] = 1; g.push([x, y]); } }
    if (!open) found.push(g);
  }
  return found;
}

/** The smallest box around rooms. */
export function extent(rooms: Room[]): Box { const x = Math.min(...rooms.map((r) => r.x)), y = Math.min(...rooms.map((r) => r.y)); return { x, y, w: Math.max(...rooms.map((r) => r.x + r.w)) - x, h: Math.max(...rooms.map((r) => r.y + r.h)) - y }; }

/** Cuts corners that stand out into the open, where no other room leans on them. */
export function soften(s: Site, rooms: Room[], by: number, chance = 1) {
  const out = base(s);
  for (const r of rooms) {
    if (r.cut || Math.min(r.w, r.h) < by * 2 + 3) continue;
    const free = (x: number, y: number) => s.roomAt(x, y) === out;
    const lone = (k: number) => { const right = k === 1 || k === 2, low = k > 1, x = right ? r.x + r.w - 1 : r.x, y = low ? r.y + r.h - 1 : r.y, a = right ? 1 : -1, b = low ? 1 : -1; for (let i = 0; i <= by; i++) if (!free(x - a * i, y + b) || !free(x + a, y - b * i)) return false; return free(x + a, y + b); };
    const cut = [0, 1, 2, 3].map((k) => (lone(k) && s.rng.chance(chance) ? by : 0)) as Corners;
    if (cut.some(Boolean)) s.cut(r, cut);
  }
}

/** Rooms that stand apart, each joined to the next by a tube, with a few more tubes where two of them face each other. */
export function modules(s: Site, area: Box, heart: RoomSpec, rooms: RoomSpec[], o: { scale?: number; reach?: [number, number]; corner?: number } = {}): Plan {
  const { rng } = s, [lo, hi] = o.reach ?? [2, 5], halls: Room[] = [], out: Room[] = [], corner = (w: number, h: number) => { const c = o.corner ?? rng.int(0, 2); const n = c && Math.max(0, Math.min(Math.floor((Math.min(w, h) - 3) / 2), Math.max(1, Math.round(Math.min(w, h) * (c > 1 ? 0.3 : 0.18))))); return n ? ([n, n, n, n] as Corners) : undefined; };
  const [hw, hh] = sizeFor(s, heart.kind, 1.3), cx = area.x + Math.round((area.w - hw) * rng.range(0.32, 0.68)), cy = area.y + Math.round((area.h - hh) * rng.range(0.35, 0.65));
  const core = s.add({ x: cx, y: cy, w: hw, h: hh }, { ...heart, cut: corner(hw, hh) }), all = [core], ends = new Map<number, number>();
  for (const spec of rooms) {
    let best: { tube: Box; b: Box; from: Room } | null = null, top = -Infinity;
    for (let i = 0; i < 260; i++) {
      const [w, h] = (() => { const [a, b] = sizeFor(s, spec.kind, (o.scale ?? 1) * (i > 160 ? 0.75 : 1)); return rng.chance(0.5) ? [a, b] : [b, a]; })(), from = rng.pick(all), side = rng.int(0, 3), flat = side % 2 === 1, len = rng.int(lo, hi);
      const at = flat ? from.y + Math.floor(from.h / 2) - 1 : from.x + Math.floor(from.w / 2) - 1, off = rng.int(-1, 1), away = side === 0 || side === 3;
      const tube: Box = flat ? { x: away ? from.x - len : from.x + from.w, y: at, w: len, h: 2 } : { x: at, y: away ? from.y - len : from.y + from.h, w: 2, h: len };
      const b: Box = flat ? { x: away ? tube.x - w : tube.x + len, y: at + 1 - Math.floor(h / 2) + off, w, h } : { x: at + 1 - Math.floor(w / 2) + off, y: away ? tube.y - h : tube.y + len, w, h };
      if (!vacant(s, b, area, 1) || !vacant(s, tube, area, 0)) continue;
      const v = rng.next() * 5 - (ends.get(from.id) ?? 0) * 0.8 - Math.hypot((b.x + b.w / 2 - cx - hw / 2) * (area.h / area.w), b.y + b.h / 2 - cy - hh / 2) * 0.28;
      if (v > top) [top, best] = [v, { tube, b, from }];
    }
    if (!best) continue;
    halls.push(s.add(best.tube, { ...HALL, name: '' }));
    const r = s.add(best.b, { ...spec, cut: corner(best.b.w, best.b.h) });
    ends.set(best.from.id, (ends.get(best.from.id) ?? 0) + 1);
    all.push(r); out.push(r);
  }
  // Shortcuts between modules that look at each other across a short gap
  for (const a of all) for (const b of all) {
    if (a.id === b.id || !rng.chance(0.55)) continue;
    const y0 = Math.max(a.y, b.y) + 1, y1 = Math.min(a.y + a.h, b.y + b.h) - 1, x0 = Math.max(a.x, b.x) + 1, x1 = Math.min(a.x + a.w, b.x + b.w) - 1;
    const t: Box | null = b.x > a.x + a.w && y1 - y0 >= 2 ? { x: a.x + a.w, y: Math.floor((y0 + y1) / 2) - 1, w: b.x - a.x - a.w, h: 2 } : b.y > a.y + a.h && x1 - x0 >= 2 ? { x: Math.floor((x0 + x1) / 2) - 1, y: a.y + a.h, w: 2, h: b.y - a.y - a.h } : null;
    if (t && Math.max(t.w, t.h) <= 7 && vacant(s, { x: t.x - (t.w > t.h ? 0 : 1), y: t.y - (t.w > t.h ? 1 : 0), w: t.w + (t.w > t.h ? 0 : 2), h: t.h + (t.w > t.h ? 2 : 0) }, area)) halls.push(s.add(t, { ...HALL }));
  }
  return { heart: core, rooms: out, halls };
}

/** Puts a room nobody is meant to find behind one of the others, with a door that looks like the wall. */
export function hide(s: Site, spec: RoomSpec, beside: Room[], area: Box, size: [number, number] = [4, 3], fits: (b: Box) => boolean = () => true): Room | null {
  const r = hang(s, spec, size, { along: beside.filter((b) => !b.hall), area, like: (b) => (fits(b) ? 0 : -Infinity) });
  if (!r) return null;
  const by = beside.map((b) => ({ b, n: s.shared(r.id, b.id).length })).sort((a, b) => b.n - a.n)[0];
  s.door(r.id, by.b.id, EDGE.secret);
  return r;
}
