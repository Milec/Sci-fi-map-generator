import { hashString } from '../sim/prng';
import { ASSETS } from './assets';
import type { FloorKind } from './floors';
import { cellOf, EDGE, northOf, type Room, type Scene, type Tower } from './scene';
import { localOf, lookOf, terrainOf, wallsOf, type Setting } from './setting';
import { Site, type Side } from './site';
import { blend, rgb, scale, type RGB } from './tile';

/**
 * Cities that cover a whole world. There is no ground: streets and squares are decks between towers, and wherever
 * a deck ends the lower city shows through, a long way down.
 */

export interface Box { x: number; y: number; w: number; h: number }

export const NEON = ['#ff4f8b', '#38d6ff', '#ffb13d', '#9a6bff', '#4dffa6', '#ff6a3d'].map(rgb);

/** A site whose whole floor is a deck that runs off the map on every side. */
export function cityGround(set: Setting, w: number, h: number, floor: FloorKind = 'paving', wear = set.wear): Site {
  const s = new Site(w, h, set.seed, lookOf({ ...set, wear }));
  const { base } = set.land!;
  s.deck = deckOver(s, floor, base === 'ground' ? 'none' : 'rail');
  if (base === 'sea') { s.terrain = terrainOf({ ...set, land: { ...set.land!, biome: 'Ocean', wet: 3.2 } }, hashString(set.seed)); s.terrain.hills = 0; }
  if (base === 'ground') s.terrain = { ...terrainOf(set, hashString(set.seed)), wet: 0.3, hills: 0 };
  return s;
}
export const deckOver = (s: Site, floor: FloorKind = 'paving', open: 'rail' | 'none' = 'rail'): Room => s.add({ x: 0, y: 0, w: s.w, h: s.h }, { name: '', kind: 'yard', floor, open });

/** Cuts an opening into the deck. */
export function shaft(s: Site, b: Box) { for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (s.has(x, y)) s.cells[cellOf(s, x, y)] = 0; }

const roofOf = (set: Setting, s: { rng: Site['rng'] }): RGB => { const c = wallsOf(set, 'plain').color, own = localOf(set), base = set.land!.base, tones = [c, scale(c, 0.72), blend(c, rgb('#7c8a9c'), 0.6), blend(c, rgb('#94785e'), 0.5), blend(c, rgb('#4a5f6e'), 0.7), blend(c, rgb('#9a9488'), 0.6)], t = s.rng.pick(tones); return base && own ? blend(t, own[0], s.rng.range(0.45, 0.8)) : t; };

/** Closes a piece of the deck off under a tower, and puts whatever such roofs carry on top. */
export function tower(set: Setting, s: Site, b: Box, more: Partial<Tower> = {}): Tower {
  const { rng } = s, t: Tower = { ...b, z: rng.range(1.75, 2.3), color: roofOf(set, s), seed: rng.int(1, 9999), lit: !set.land!.era && rng.chance(0.4) ? rng.pick([s.look.light, s.look.tint, rng.pick(NEON)]) : undefined, ...more };
  shaft(s, b);
  s.towers.push(t);
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (s.has(x, y)) s.busy[cellOf(s, x, y)] = 1;
  if (t.plain) return t;
  if (b.w >= 7 && b.h >= 7 && rng.chance(0.7)) { const w = b.w * rng.range(0.4, 0.62), h = b.h * rng.range(0.4, 0.62); t.tier = { x: b.x + 0.9 + (b.w - w - 1.8) * rng.next(), y: b.y + 0.9 + (b.h - h - 1.8) * rng.next(), w, h, glass: rng.chance(0.35) }; }
  const put: Box[] = t.tier ? [t.tier] : [], fits = (k: string, n: number) => {
    for (let i = 0; i < n * 5 && n > 0; i++) {
      const side = rng.int(0, 3), [a, c] = ASSETS[k].size, [w, h] = side % 2 ? [c, a] : [a, c];
      if (b.w < w + 1.8 || b.h < h + 1.8) return;
      const x = rng.range(b.x + 0.9, b.x + b.w - 0.9 - w), y = rng.range(b.y + 0.9, b.y + b.h - 0.9 - h);
      if (put.some((p) => x < p.x + p.w + 0.25 && p.x < x + w + 0.25 && y < p.y + p.h + 0.25 && p.y < y + h + 0.25)) continue;
      put.push({ x, y, w, h });
      s.prop(k, x + w / 2, y + h / 2, (side * Math.PI) / 2, { k: 0.92 });
      n--;
    }
  };
  const room = b.w * b.h;
  if (room > 34) fits(rng.pick(['dish', 'tank', 'solar', 'skylight', 'citytree', 'generator']), 1);
  if (room > 60) fits(rng.pick(['solar', 'skylight', 'tank']), rng.int(1, 3));
  fits('hatchvent', Math.min(4, Math.floor(room / 16))); fits('heatsink', Math.min(3, Math.floor(room / 20))); fits('pipes', room > 26 ? 1 : 0); fits('mast', rng.chance(0.4) ? 1 : 0);
  return t;
}

/** Splits a stretch into lots of about the width asked for, the last one as wide as what is left. */
export function lots(s: Site, from: number, to: number, least: number, most: number): [number, number][] {
  const out: [number, number][] = [];
  for (let x = from; x < to;) { let w = s.rng.int(least, most); if (to - x - w < least) w = to - x > most + 1 ? Math.floor((to - x) / 2) : to - x; out.push([x, w]); x += w; }
  return out;
}

/** Walls around everything closed, railings where the deck ends, and nothing where it only leaves the map. */
export function seal(s: Site) {
  const shut = new Uint8Array(s.w * s.h);
  for (const t of s.towers) for (let y = Math.max(0, t.y); y < Math.min(s.h, t.y + t.h); y++) for (let x = Math.max(0, t.x); x < Math.min(s.w, t.x + t.w); x++) shut[cellOf(s, x, y)] = 1;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) for (const [a, b, vertical] of [[x - 1, y, true], [x, y - 1, false]] as const) {
    if (!s.has(a, b)) continue;
    const one = shut[cellOf(s, x, y)], two = shut[cellOf(s, a, b)];
    if (one !== two && (one ? s.roomAt(a, b) : s.roomAt(x, y))) s.setEdge(x, y, vertical, EDGE.wall);
  }
  s.wallUp(s.terrain ? EDGE.wall : EDGE.hull);
  runOff(s);
}
/** Takes the railing away where a deck does not end but only leaves the map. */
export function runOff(s: Site) {
  const open = (x: number, y: number) => { const r = s.roomAt(x, y); return r > 0 && !!s.room(r).open; };
  for (let x = 0; x < s.w; x++) { if (open(x, 0)) s.setEdge(x, 0, false, 0); if (open(x, s.h - 1)) s.setEdge(x, s.h, false, 0); }
  for (let y = 0; y < s.h; y++) { if (open(0, y)) s.setEdge(0, y, true, 0); if (open(s.w - 1, y)) s.setEdge(s.w, y, true, 0); }
}

/** Puts glass into the walls between rooms and the open deck, away from corners and doors. */
export function panes(s: Site, chance = 0.45) {
  const out = (x: number, y: number) => { const r = s.roomAt(x, y); return r > 0 && !!s.room(r).open; }, faces: [number, number, boolean][] = [];
  const face = (x: number, y: number, v: boolean) => { const a = s.roomAt(x, y), b = v ? s.roomAt(x - 1, y) : s.roomAt(x, y - 1); return a > 0 && b > 0 && out(x, y) !== (v ? out(x - 1, y) : out(x, y - 1)); };
  for (let y = 1; y < s.h; y++) for (let x = 1; x < s.w; x++) for (const v of [true, false]) {
    const [a, b] = v ? [0, 1] : [1, 0];
    if ([-1, 0, 1].every((k) => s.has(x + a * k, y + b * k) && face(x + a * k, y + b * k, v) && s.edge(x + a * k, y + b * k, v) === EDGE.wall) && s.rng.chance(chance)) faces.push([x, y, v]);
  }
  for (const [x, y, v] of faces) s.setEdge(x, y, v, EDGE.window);
}

/** A sign over a door, in a color of its own. `side` is the side of the building it hangs on. */
export function sign(s: Site, x: number, y: number, side: Side, w = s.rng.range(1.5, 2.6)) {
  const off = 0.3, [dx, dy] = [[0, -off], [off, 0], [0, off], [-off, 0]][side];
  s.prop('neon', x + dx, y + dy, [Math.PI, -Math.PI / 2, 0, Math.PI / 2][side], { w, tint: s.rng.pick(NEON) });
}

/** What stands about on the decks of a city: greenery where somebody pays for it, and refuse where nobody does. */
export function dress(s: Site, tone: 'rich' | 'plain' | 'poor', much = 1, where: (x: number, y: number) => boolean = () => true) {
  const { rng } = s, deck = s.deck;
  if (!deck) return;
  const list = tone === 'rich' ? ['citytree', 'planter', 'planter', 'bench', 'citytree', 'kiosk', 'bench', 'holo'] : tone === 'plain' ? ['planter', 'bench', 'kiosk', 'citytree', 'crate', 'hatchvent', 'dumpster', 'barrels'] : ['dumpster', 'crate', 'barrels', 'hatchvent', 'dumpster', 'kiosk', 'scrap', 'pipes', 'barrel'];
  // Against walls first, and never in the way of a door
  const wall = (x: number, y: number) => [s.edge(x, y, true), s.edge(x + 1, y, true), s.edge(x, y, false), s.edge(x, y + 1, false)].some((e) => e === EDGE.wall || e === EDGE.window);
  for (let i = 0, n = Math.round(((s.w * s.h) / 62) * much), tries = 0; i < n && tries < n * 14; tries++) {
    const k = rng.pick(list), side = rng.int(0, 3) as Side, x = rng.int(1, s.w - 3), y = rng.int(1, s.h - 3), [a, b] = side % 2 ? [ASSETS[k].size[1], ASSETS[k].size[0]] : ASSETS[k].size;
    if (s.roomAt(x, y) !== deck.id || !where(x, y) || (rng.chance(0.75) && !wall(x, y) && !['holo', 'citytree'].includes(k))) continue;
    let free = true;
    for (let v = 0; v < b && free; v++) for (let u = 0; u < a && free; u++) free = !s.has(x + u, y + v) || !(s.keep[cellOf(s, x + u, y + v)] || s.busy[cellOf(s, x + u, y + v)]);
    if (free && s.stand(deck, k, x, y, side, k === 'kiosk' || k === 'holo' ? { tint: rng.pick(NEON) } : {})) i++;
  }
  if (tone !== 'rich') s.strew(deck, tone === 'poor' ? ['puddle', 'puddle', 'scrap', 'steam', 'pebbles', 'puddle'] : ['puddle', 'steam', 'puddle'], Math.round(((s.w * s.h) / (tone === 'poor' ? 60 : 150)) * much));
}

/** Clouds under anything that floats in them. */
export const cloudsOf = (set: Setting): NonNullable<Scene['clouds']> => { const [a, b] = set.land!.biome === 'IceGiant' ? ['#4d7fa6', '#b9e0ea'] : ['#a8683c', '#eed0a0']; return { a: rgb(a), b: rgb(b) }; };
/** What is seen past the edge of a city's streets. */
export const beneath = (set: Setting): Partial<Scene> => (set.land!.base === 'sky' ? { clouds: cloudsOf(set) } : set.land!.base ? {} : { depths: depthsOf(set) });
const depthsOf = (set: Setting): NonNullable<Scene['depths']> => { const n = hashString(set.seed); return { seed: n % 9973, haze: rgb(['#3a4f86', '#5a3f86', '#2f6a78', '#7a4a4a'][n % 4]), glow: rgb(['#ffb465', '#ff9a4f', '#7fd8ff', '#ffd08a'][(n >>> 3) % 4]) }; };

/** Sets a finished site between towers: a ring of them on every side, with the rows in `open` left as streets. */
export function surround(set: Setting, s: Scene, ring: { left?: number; right?: number; top?: number; bottom?: number }, open: { rows?: [number, number][]; columns?: [number, number][] } = {}): Scene {
  const L = ring.left ?? 0, R = ring.right ?? 0, T = ring.top ?? 0, B = ring.bottom ?? 0, w = s.w + L + R, h = s.h + T + B, around = new Site(w, h, `${set.seed}|around`, s.look), id = s.rooms.find((r) => r.open)?.id ?? 0;
  const north = new Uint8Array((w + 1) * (h + 1)), west = new Uint8Array((w + 1) * (h + 1)), inside = (x: number, y: number) => x >= L && y >= T && x < L + s.w && y < T + s.h;
  // Streets go on as they were at the edge
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = x - L, b = y - T, u = Math.max(0, Math.min(s.w - 1, a)), v = Math.max(0, Math.min(s.h - 1, b)), c = s.cells[cellOf(s, u, v)];
    const street = (open.rows ?? []).some(([p, q]) => b >= p && b < q) || (open.columns ?? []).some(([p, q]) => a >= p && a < q);
    if (inside(x, y)) around.slants[cellOf(around, x, y)] = s.slants[cellOf(s, a, b)];
    around.cells[cellOf(around, x, y)] = inside(x, y) ? c : street ? (c && s.rooms[c - 1].open ? c : id) : 0;
  }
  const strips: { box: Box; flat: boolean }[] = [];
  const cut = (spans: [number, number][], from: number, to: number) => { const out: [number, number][] = []; let x = from; for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) { if (a > x) out.push([x, a]); x = Math.max(x, b); } if (to > x) out.push([x, to]); return out; };
  const rows = cut(open.rows ?? [], -T, s.h + B), columns = cut(open.columns ?? [], 0, s.w);
  for (const [a, b] of rows) { if (L) strips.push({ box: { x: -5, y: a + T, w: L + 5, h: b - a }, flat: false }); if (R) strips.push({ box: { x: L + s.w, y: a + T, w: R + 5, h: b - a }, flat: false }); }
  for (const [a, b] of columns) { if (T) strips.push({ box: { x: a + L, y: -5, w: b - a, h: T + 5 }, flat: true }); if (B) strips.push({ box: { x: a + L, y: T + s.h, w: b - a, h: B + 5 }, flat: true }); }
  for (const { box, flat } of strips) for (const [a, n] of lots(around, flat ? box.x : box.y, flat ? box.x + box.w : box.y + box.h, 6, 11)) {
    // Corners belong to whoever comes first, and towers at the border run past it
    const b = flat ? { ...box, x: a, w: n } : { ...box, y: a, h: n };
    if (!flat && b.y <= 0) { b.y -= 5; b.h += 5; }
    if (!flat && b.y + b.h >= h) b.h += 5;
    tower(set, around, b);
  }
  for (let y = 0; y <= s.h; y++) for (let x = 0; x <= s.w; x++) { const at = (y + T) * (w + 1) + x + L, from = northOf(s, x, y), rim = (vertical: boolean) => (vertical ? x === 0 && L > 0 || x === s.w && R > 0 : y === 0 && T > 0 || y === s.h && B > 0); if (!rim(false)) north[at] = s.north[from]; if (!rim(true)) west[at] = s.west[from]; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = around.cells[cellOf(around, x, y)];
    if (x && (inside(x, y) !== inside(x - 1, y) || !inside(x, y))) { const o = around.cells[cellOf(around, x - 1, y)]; if (!c !== !o || (c !== o && !(s.rooms[c - 1].open && s.rooms[o - 1].open))) west[y * (w + 1) + x] = EDGE.wall; }
    if (y && (inside(x, y) !== inside(x, y - 1) || !inside(x, y))) { const o = around.cells[cellOf(around, x, y - 1)]; if (!c !== !o || (c !== o && !(s.rooms[c - 1].open && s.rooms[o - 1].open))) north[y * (w + 1) + x] = EDGE.wall; }
  }
  const move = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + L, y: p.y + T });
  return {
    ...s, w, h, cells: around.cells, slants: around.slants, north, west, towers: [...(s.towers ?? []).map(move), ...around.towers], props: [...s.props.map(move), ...around.props], lamps: [...s.lamps.map(move), ...around.lamps], spots: s.spots.map(move),
    rooms: s.rooms.map((r) => (r.open && (r.x === 0 || r.x + r.w === s.w || r.y === 0 || r.y + r.h === s.h) ? { ...r, x: 0, y: 0, w, h } : move(r))),
  };
}
