import { hashString, PRNG } from '../sim/prng';
import { ASSETS } from './assets';
import { furnish } from './furnish';
import { dropAt, front, HOMES, split, type Named, type Town } from './land';
import { moor } from './moor';
import { nature } from './nature';
import { cellOf, type Room, type Scene } from './scene';
import { airOf, wallsOf, type Setting } from './setting';
import type { Side, Site } from './site';
import { scale } from './tile';
import { CLOTH } from './town';
import { beneath, cityGround, dress, lots, NEON, panes, seal, shaft, sign, tower, type Box } from './urban';

/**
 * A quarter of a city. The land is cut up by streets, alleys, canals, and squares until only blocks are left, and
 * every block is filled with buildings that face whatever they can be reached from.
 */

/** How far it is from each side of a block across the pavement to the roadway, or null where nobody can walk. */
type Faces = [number | null, number | null, number | null, number | null];
interface Block extends Box { f: Faces }
interface Road { b: Box; flat: boolean }
interface Kind { road: number; walk: number; side: number; sideWalk: number; deep: [number, number]; lot: [number, number]; gulf: number }

const CITY: Kind = { road: 4, walk: 2, side: 3, sideWalk: 2, deep: [7, 8], lot: [6, 10], gulf: 0.35 }, GREAT: Kind = { road: 6, walk: 3, side: 4, sideWalk: 2, deep: [8, 10], lot: [7, 11], gulf: 0.75 };
const OVER = 6;

export const FLATS: Named[][] = [...HOMES.slice(1), [['Apartment lounge'], ['Private bedroom'], ['Washroom'], ['Kitchen']], [['Workshop'], ['Bunk room'], ['Washroom']]];
/** What a gap between two parts of a city is, on the ground, at sea, in the clouds, and where there is only more city below. */
const GAPS = { ground: ['Park', 'The one strip of ground nobody has built on'], sea: ['Canal', 'Deep enough for a barge, and nobody swims in it'], sky: ['Cloud gap', 'Below it there is only weather'], none: ['Chasm', 'The next level down is two hundred meters below'] } as const;
const WELLS = { ground: ['Lawn', 'Left as it was when the first ship landed'], sea: ['Harbor basin', 'Boats come right into the square'], sky: ['Cloud well', 'A railing, and nothing under it but weather'], none: ['Light well', 'A railing, and forty levels of city under it'] } as const;

/** Traffic far below a deck, or on its way past. */
export const traffic = (s: Site, b: Box, down: boolean) => {
  const at: [number, number][] = [], shut = (x: number, y: number) => s.roomAt(Math.floor(x), Math.floor(y)) > 0 || s.towers.some((t) => x > t.x - 0.3 && y > t.y - 0.3 && x < t.x + t.w + 0.3 && y < t.y + t.h + 0.3);
  for (let i = 0, n = Math.max(1, Math.round((b.w * b.h) / 70)) + s.rng.int(0, 1), tries = 0; i < n && tries < 40; tries++) {
    const x = b.x + b.w * s.rng.next(), y = b.y + b.h * s.rng.next(), [a, c] = down ? [0.8, 1.6] : [1.6, 0.8];
    if (at.some(([u, v]) => Math.hypot(u - x, v - y) < 4) || [[0, 0], [a, c], [-a, c], [a, -c], [-a, -c]].some(([p, q]) => shut(x + p, y + q))) continue;
    s.prop('aircar', x, y, (down ? 0 : Math.PI / 2) + (s.rng.chance(0.5) ? Math.PI : 0), { k: s.rng.range(0.5, 0.68) });
    at.push([x, y]); i++;
  }
};
/** A building people can go into, filling its lot. Returns the way in. */
export function shop(s: Site, b: Box, plan: Named[], side: Side): [number, number, Side] {
  const rooms = split(s, b, plan), [x, y] = front(s, rooms, side), big = rooms[0];
  s.mark(big.name, big.note, big.x + big.w / 2, big.y + big.h / 2);
  return [x, y, side];
}

// ---------------------------------------------------------------- the plan

interface Plan { roads: Road[]; gulfs: Road[]; bridges: Box[]; squares: Box[]; blocks: Block[] }

function lay(rng: PRNG, w: number, h: number, K: Kind, T: Town): Plan {
  const out: Plan = { roads: [], gulfs: [], bridges: [], squares: [], blocks: [] };
  /** A strip across a region: a street, an alley, or a gap with a walk along both sides. */
  const strip = (b: Box, flat: boolean, f: Faces, road: number, walk: number) => {
    const [a, z] = flat ? [f[3] ?? 0, f[1] ?? 0] : [f[0] ?? 0, f[2] ?? 0];
    out.roads.push({ flat, b: flat ? { x: b.x - a, y: b.y + walk, w: b.w + a + z, h: road } : { x: b.x + walk, y: b.y - a, w: road, h: b.h + a + z } });
  };
  const cut = (R: Block, depth: number) => {
    const { x, y, w: rw, h: rh, f } = R, most = K.deep[1] * 2 + 4, flatOk = f[1] !== null || f[3] !== null, tallOk = f[0] !== null || f[2] !== null, least = K.lot[0] + 1;
    if ((Math.min(rw, rh) <= most && Math.max(rw, rh) <= rng.int(24, 32)) || depth > 6) { out.blocks.push(R); return; }
    // Across the longer side, as long as the new street starts at one that is already there
    let tall = rw > rh * rng.range(0.75, 1.3);
    if (tall ? !tallOk : !flatOk) tall = !tall;
    const len = tall ? rw : rh, side = K.side + K.sideWalk * 2, gulf = rng.int(4, 7), room = (n: number) => len >= least * 2 + n && (tall ? tallOk : flatOk);
    const what = depth < 3 && room(gulf + 14) && out.gulfs.length < 2 && rng.chance(K.gulf / (1 + out.gulfs.length * 2)) ? 'gulf' : room(side + 10) && out.roads.length < 4 && rng.chance(0.62) ? 'road' : 'alley', n = what === 'gulf' ? gulf + 4 : what === 'road' ? side : rng.int(2, 3);
    if (!room(n)) { out.blocks.push(R); return; }
    const at = Math.max(least, Math.min(len - least - n, Math.round(len * rng.range(0.32, 0.68) - n / 2))), face = what === 'road' ? K.sideWalk : 0;
    const b: Box = tall ? { x: x + at, y, w: n, h: rh } : { x, y: y + at, w: rw, h: n };
    if (what === 'road') strip(b, !tall, f, K.side, K.sideWalk);
    if (what === 'gulf') {
      const g = tall ? { ...b, x: b.x + 2, w: gulf } : { ...b, y: b.y + 2, h: gulf }, long = tall ? g.h : g.w;
      out.gulfs.push({ b: g, flat: !tall });
      for (let k = 0; k < (long > 17 ? 1 : 0) + (rng.chance(0.3) ? 1 : 0); k++) { const v = rng.int(4, Math.max(4, long - 7)); out.bridges.push(tall ? { x: g.x, y: g.y + v, w: g.w, h: 2 } : { x: g.x + v, y: g.y, w: 2, h: g.h }); }
    }
    const one = [...f] as Faces, two = [...f] as Faces;
    one[tall ? 1 : 2] = face; two[tall ? 3 : 0] = face;
    cut(tall ? { x, y, w: at, h: rh, f: one } : { x, y, w: rw, h: at, f: one }, depth + 1);
    cut(tall ? { x: x + at + n, y, w: rw - at - n, h: rh, f: two } : { x, y: y + at + n, w: rw, h: rh - at - n, f: two }, depth + 1);
  };
  const X0 = -OVER, Y0 = -OVER, X1 = w + OVER, Y1 = h + OVER, g = K.road + K.walk * 2, wk = K.walk, tall = rng.chance(0.4), how = T.square ? rng.pick(['wheel', 'beside', 'astride', 'beside'] as const) : rng.pick(['line', 'line', 'line', 'cross', 'wheel'] as const);
  if (how === 'wheel') {
    // Four streets that turn around a middle, each running into the next
    const [cw, ch] = T.square ? [rng.int(16, 24), rng.int(12, 16)] : [rng.int(14, 20), rng.int(12, 15)], r = T.square ? K.side + 1 : K.side, q = K.sideWalk, n = r + q * 2;
    const c: Box = { x: rng.int(Math.round(w * 0.5 - cw * 0.5) - 5, Math.round(w * 0.5 - cw * 0.5) + 5), y: rng.int(Math.round(h * 0.5 - ch * 0.5) - 3, Math.round(h * 0.5 - ch * 0.5) + 3), w: cw, h: ch }, R = c.x + cw, B = c.y + ch, mirror = rng.chance(0.5);
    const turn = <K2 extends Box>(b: K2): K2 => (mirror ? { ...b, x: w - b.x - b.w } : b), faces = (a: Faces): Faces => (mirror ? [a[0], a[3], a[2], a[1]] : a);
    const roads: Road[] = [
      { flat: true, b: { x: X0, y: c.y - n + q, w: R - X0 + q, h: r } }, { flat: false, b: { x: R + q, y: Y0, w: r, h: B - Y0 + q } },
      { flat: true, b: { x: c.x - q, y: B + q, w: X1 - c.x + q, h: r } }, { flat: false, b: { x: c.x - n + q, y: c.y - q, w: r, h: Y1 - c.y + q } },
    ];
    out.roads.push(...roads.map((k) => ({ ...k, b: turn(k.b) })));
    if (T.square) out.squares.push(turn(c)); else out.blocks.push({ ...turn(c), f: [q, q, q, q] });
    const parts: Block[] = [
      { x: X0, y: Y0, w: R - X0, h: c.y - n - Y0, f: [null, q, q, null] }, { x: R + n, y: Y0, w: X1 - R - n, h: B - Y0, f: [null, null, q, q] },
      { x: c.x, y: B + n, w: X1 - c.x, h: Y1 - B - n, f: [q, null, null, q] }, { x: X0, y: c.y, w: c.x - n - X0, h: Y1 - c.y, f: [q, q, null, null] },
    ];
    for (const p of parts) cut({ ...turn(p), f: faces(p.f) }, 1);
    return out;
  }
  // One main street, wherever it happens to run
  const across = tall ? w : h, at = Math.round(across * (T.square ? rng.range(0.42, 0.58) : rng.range(0.32, 0.68)) - g / 2), len = tall ? h : w;
  const main: Block = { x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0, f: [null, null, null, null] };
  strip(tall ? { ...main, x: at, w: g } : { ...main, y: at, h: g }, !tall, main.f, K.road, K.walk);
  const halves: Block[] = tall ? [{ ...main, w: at - X0, f: [null, wk, null, null] }, { ...main, x: at + g, w: X1 - at - g, f: [null, null, null, wk] }] : [{ ...main, h: at - Y0, f: [null, null, wk, null] }, { ...main, y: at + g, h: Y1 - at - g, f: [wk, null, null, null] }];
  if (how === 'line') { for (const p of halves) cut(p, 1); return out; }
  if (how === 'cross') {
    const n = K.side + K.sideWalk * 2, v = Math.round(len * rng.range(0.32, 0.68) - n / 2);
    halves.forEach((p) => {
      const b = tall ? { ...p, y: v, h: n } : { ...p, x: v, w: n };
      strip(b, tall, p.f, K.side, K.sideWalk);
      const one = [...p.f] as Faces, two = [...p.f] as Faces;
      one[tall ? 2 : 1] = K.sideWalk; two[tall ? 0 : 3] = K.sideWalk;
      cut(tall ? { ...p, h: v - Y0, f: one } : { ...p, w: v - X0, f: one }, 2);
      cut(tall ? { ...p, y: v + n, h: Y1 - v - n, f: two } : { ...p, x: v + n, w: X1 - v - n, f: two }, 2);
    });
    return out;
  }
  // A square to one side of it, or on both
  const n = rng.int(18, 26), v = Math.max(8, Math.min(len - 8 - n, Math.round(len * rng.range(0.35, 0.65) - n / 2))), only = rng.int(0, 1);
  halves.forEach((p, i) => {
    if (how === 'beside' && i !== only) { cut(p, 1); return; }
    const all = tall ? p.w : p.h, d = Math.max(8, Math.min(how === 'astride' ? 9 : 13, all - OVER - 8)), first = i === 1, one = [...p.f] as Faces, two = [...p.f] as Faces, rear: Faces = [null, null, null, null];
    one[tall ? 2 : 1] = 0; two[tall ? 0 : 3] = 0; rear[tall ? (first ? 3 : 1) : first ? 0 : 2] = 0;
    out.squares.push(tall ? { x: first ? p.x : p.x + p.w - d, y: v, w: d, h: n } : { x: v, y: first ? p.y : p.y + p.h - d, w: n, h: d });
    cut(tall ? { ...p, h: v - Y0, f: one } : { ...p, w: v - X0, f: one }, 2);
    cut(tall ? { ...p, y: v + n, h: Y1 - v - n, f: two } : { ...p, x: v + n, w: X1 - v - n, f: two }, 2);
    out.blocks.push(tall ? { x: first ? p.x + d : p.x, y: v, w: p.w - d, h: n, f: rear } : { x: v, y: first ? p.y + d : p.y, w: n, h: p.h - d, f: rear });
  });
  return out;
}

// ---------------------------------------------------------------- building on it

interface Lot { b: Box; side: Side | null }
/** Fills a block with rows of lots that face its streets, and says what is left over behind them. */
function rows(s: Site, B: Block, K: Kind): { lots: Lot[]; yards: Box[] } {
  const { rng } = s, { f } = B, out: Lot[] = [], yards: Box[] = [];
  let flat = B.w >= B.h * rng.range(0.85, 1.15);
  // Lots run along a side people can walk past
  if (flat ? f[0] === null && f[2] === null && B.h >= K.lot[0] * 2 && (f[1] !== null || f[3] !== null) : f[1] === null && f[3] === null && B.w >= K.lot[0] * 2 && (f[0] !== null || f[2] !== null)) flat = !flat;
  const [a, z, e1, e2]: Side[] = flat ? [0, 2, 3, 1] : [3, 1, 0, 2], deep = flat ? B.h : B.w, from = flat ? B.x : B.y, to = from + (flat ? B.w : B.h), d = rng.int(...K.deep), base = flat ? B.y : B.x;
  const row = (at: number, dd: number, side: Side | null) => lots(s, from, to, ...K.lot).forEach(([v, n], i, all) => {
    const end = !i && f[e1] !== null ? e1 : i === all.length - 1 && f[e2] !== null ? e2 : null;
    out.push({ b: flat ? { x: v, y: base + at, w: n, h: dd } : { x: base + at, y: v, w: dd, h: n }, side: end !== null && (side === null || rng.chance(0.4)) ? end : side });
  });
  const yard = (at: number, n: number) => yards.push(flat ? { x: from, y: base + at, w: to - from, h: n } : { x: base + at, y: from, w: n, h: to - from });
  const one = f[a] !== null ? a : null, two = f[z] !== null ? z : null;
  if (deep <= K.deep[1] + 3) row(0, deep, one !== null && two !== null ? rng.pick([one, two]) : one ?? two);
  else if (deep < K.deep[1] * 2 + 9 && (one !== null) === (two !== null)) { const d1 = Math.min(d, Math.floor(deep / 2)), left = deep - d1 * 2; if (left < 2) { const m = Math.round(deep / 2); row(0, m, one); row(m, deep - m, two); } else { row(0, d1, one); yard(d1, left); row(d1 + left, d1, two); } }
  else { const near = one !== null, gap = rng.chance(0.6) ? rng.int(2, 3) : 0, rest = deep - d - gap; if (near) { row(0, d, one); if (gap) yard(d, gap); row(d + gap, rest, two); } else { row(0, rest, one); if (gap) yard(rest, gap); row(rest + gap, d, two); } }
  return { lots: out, yards };
}

/** Marks a roadway with its lanes, wherever no other crosses it. */
function pave(s: Site, k: Road, all: Road[]): Room {
  const { b, flat } = k, r = s.add(b, { name: '', kind: 'yard', floor: s.look.old ? 'stone' : 'roadway', open: 'none' });
  if (s.look.old) return r;
  const wide = flat ? b.h : b.w, from = flat ? b.x : b.y, to = from + (flat ? b.w : b.h), mid = flat ? b.y : b.x, across = (x: number, y: number, by: number) => all.some((o) => o !== k && x > o.b.x - by && y > o.b.y - by && x < o.b.x + o.b.w + by && y < o.b.y + o.b.h + by);
  const put = (a: number, c: number, w: number, more = {}) => s.prop('lane', flat ? a : c, flat ? c : a, flat ? 0 : Math.PI / 2, { w, ...more });
  if (wide > 3) for (let a = Math.floor(from / 4) * 4; a < to; a += 4) if (a > from + 1 && a < to - 1 && !across(flat ? a : mid + wide / 2, flat ? mid + wide / 2 : a, 1.4)) put(a, mid + wide / 2, 2.1);
  for (const c of [mid + 0.12, mid + wide - 0.12]) for (let a = from; a < to;) {
    const shut = (v: number) => across(flat ? v + 0.5 : c, flat ? c : v + 0.5, 0.3);
    if (shut(a)) { a++; continue; }
    let n = 1;
    while (a + n < to && n < 8 && !shut(a + n)) n++;
    put(a + n / 2, c, n + 0.06, { tint: scale(s.look.tint, 0.5) });
    a += n;
  }
  return r;
}
/** Cars and trucks, each on its own side of the road. */
function drive(s: Site, k: Road, n: number) {
  const { b, flat } = k, { rng } = s;
  for (let i = 0; i < 40 && n > 0; i++) {
    const on = rng.chance(0.5), kind = rng.chance(s.look.swap?.truck ? 0 : 0.18) ? 'truck' : 'aircar', [w, l] = ASSETS[kind].size, wide = flat ? b.h : b.w, off = on ? wide - w : 0, a = rng.int(Math.max(1, flat ? b.x : b.y), Math.max(1, Math.min(flat ? s.w : s.h, flat ? b.x + b.w : b.y + b.h) - l - 1)), box = flat ? { x: a, y: b.y + off, w: l, h: w } : { x: b.x + (wide - w - off), y: a, w, h: l };
    let free = true;
    for (let y = box.y; y < box.y + box.h && free; y++) for (let x = box.x; x < box.x + box.w && free; x++) free = s.has(x, y) && s.roomAt(x, y) > 0 && s.room(s.roomAt(x, y)).floor === (s.look.old ? 'stone' : 'roadway') && !s.busy[cellOf(s, x, y)];
    if (!free) continue;
    s.prop(kind, box.x + box.w / 2, box.y + box.h / 2, flat ? (on ? Math.PI / 2 : -Math.PI / 2) : on ? Math.PI : 0);
    for (let y = box.y - (flat ? 0 : 1); y < box.y + box.h + (flat ? 0 : 1); y++) for (let x = box.x - (flat ? 1 : 0); x < box.x + box.w + (flat ? 1 : 0); x++) if (s.has(x, y)) s.busy[cellOf(s, x, y)] = 1;
    n--;
  }
}

/** Part of a city, laid out anew every time. */
export function quarter(set: Setting, T: Town): Scene {
  const great = T.level !== 'city', K = great ? GREAT : CITY, first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(52, 62), h = first.int(40, 48), s = cityGround(set, w, h), { rng } = s, deck = s.deck!.id, base = set.land!.base ?? 'none', { era } = set.land!;
  const plan = lay(rng, w, h, K, T), garden = T.square && !T.stalls, doors: [number, number, Side][] = [], yards: Box[] = [], lost: Block[] = [], some: Lot[] = [];
  for (const k of plan.roads) pave(s, k, plan.roads);
  for (const g of plan.gulfs) shaft(s, g.b);
  for (const b of plan.bridges) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (s.has(x, y)) s.cells[cellOf(s, x, y)] = deck;
  for (const k of plan.roads) for (let y = k.b.y; y < k.b.y + k.b.h; y++) for (let x = k.b.x; x < k.b.x + k.b.w; x++) if (s.has(x, y) && !s.roomAt(x, y)) s.cells[cellOf(s, x, y)] = deck;
  const squares = plan.squares.map((b, i) => s.add(b, { name: i ? '' : garden ? 'Gardens' : 'Market square', note: garden ? 'Real soil, real leaves, and somebody paid to sweep them up' : 'Everything passes through here', kind: 'yard', floor: T.tone === 'poor' ? 'concrete' : T.tone === 'rich' ? 'marble' : 'stone', open: 'none' }));
  // One small block is left open now and then
  const spare = plan.blocks.filter((b) => b.w * b.h < 230 && b.x > 1 && b.y > 1 && b.x + b.w < w - 1 && b.y + b.h < h - 1 && b.f.filter((v) => v !== null).length > 1);
  if (spare.length && plan.blocks.length > 4 && rng.chance(0.4)) lost.push(rng.pick(spare));
  for (const b of plan.blocks) if (!lost.includes(b)) { const r = rows(s, b, K); some.push(...r.lots); yards.push(...r.yards); }
  for (const y of yards) shaft(s, y);
  // Shops first, in the lots nearest the middle; whatever nobody can walk up to is another tower
  const inside = some.filter(({ b, side }) => side !== null && b.x > 0 && b.y > 0 && b.x + b.w < w && b.y + b.h < h && Math.min(b.w, b.h) >= 5 && b.w * b.h < 190), far = new Map(inside.map((l) => [l, Math.hypot(l.b.x + l.b.w / 2 - w / 2, (l.b.y + l.b.h / 2 - h / 2) * 1.3) + rng.range(0, 14)])), open = new Set([...inside].sort((a, b) => far.get(a)! - far.get(b)!).slice(0, Math.max(6, Math.min(16, Math.round(inside.length * rng.range(0.6, 0.8)))))), queue = rng.shuffle([...T.shops]);
  for (const l of some) if (open.has(l)) doors.push(shop(s, l.b, queue.length && (doors.length < 5 || rng.chance(0.75)) ? queue.pop()! : rng.pick(FLATS), l.side!)); else tower(set, s, l.b, great ? {} : { z: rng.range(1.7, 2) });
  // Squares get an opening, a fountain, or a garden
  const wells: Box[] = [];
  squares.forEach((r) => {
    if (r.w < 15 || r.h < 11 || !rng.chance(0.6)) return;
    const a = Math.min(r.w - 8, rng.int(7, 13)), b = Math.min(r.h - 6, rng.int(5, 8)), x = r.x + Math.round((r.w - a) * rng.range(0.4, 0.6)), y = r.y + Math.round((r.h - b) / 2), c = rng.int(0, 2);
    for (let v = 0; v < b; v++) { const cut = Math.max(0, c - Math.min(v, b - 1 - v)); shaft(s, { x: x + cut, y: y + v, w: a - cut * 2, h: 1 }); }
    wells.push({ x, y, w: a, h: b });
  });
  s.connect(0); seal(s); panes(s, 0.5); furnish(s);
  if (!era) for (const [x, y, side] of doors) if (rng.chance(great ? 0.85 : 0.6)) sign(s, x, y, side);
  plan.roads.forEach((k, i) => drive(s, k, i ? rng.int(0, 2) : great ? rng.int(3, 5) : rng.int(2, 3)));
  for (const k of plan.roads) {
    const { b, flat } = k, len = flat ? w : h;
    for (const e of [-1, flat ? b.h : b.w]) for (let a = rng.int(2, 6); a < len; a += 7) {
      const [x, y] = flat ? [a, b.y + e] : [b.x + e, a], i = s.has(x, y) ? cellOf(s, x, y) : -1;
      if (i < 0 || (flat ? a < b.x || a >= b.x + b.w : a < b.y || a >= b.y + b.h) || s.cells[i] !== deck || s.keep[i] || s.busy[i]) continue;
      s.prop('lamppost', x + 0.5, y + 0.5, flat ? (e < 0 ? 0 : Math.PI) : e < 0 ? -Math.PI / 2 : Math.PI / 2); s.busy[i] = 1;
    }
  }
  squares.forEach((r, i) => {
    const well = wells.find((b) => b.x >= r.x && b.y >= r.y && b.x < r.x + r.w && b.y < r.y + r.h);
    if (!well) s.middle(r, garden ? rng.pick(['fountain', 'statue']) : rng.pick(['fountain', 'fountain', 'statue', 'holo']), 0, { tint: rng.pick(NEON) });
    const n = Math.round((r.w * r.h) / (garden ? 9 : 24)), tall = r.h > r.w;
    if (garden) { for (let y = r.y + 1; y < r.y + r.h - 2; y += 4) for (let x = r.x + 1; x < r.x + r.w - 2; x += 4) if (rng.chance(0.75)) s.stand(r, (x + y) % 8 < 4 ? 'citytree' : 'planter', x, y); }
    else if (rng.chance(0.6)) for (const e of tall ? [r.x + 1, r.x + r.w - 3] : [r.y + 1, r.y + r.h - 3]) for (let k = (tall ? r.y : r.x) + 2; k < (tall ? r.y + r.h : r.x + r.w) - 4; k += 5) { if (rng.chance(0.8)) s.stand(r, 'stall', tall ? e : k, tall ? k : e, (tall ? (e < r.x + 3 ? 1 : 3) : e < r.y + 3 ? 2 : 0) as Side, { tint: rng.pick(CLOTH) }); }
    else for (let k = 0; k < n; k++) for (let j = 0; j < 8 && !s.stand(r, 'stall', rng.int(r.x + 1, r.x + r.w - 4), rng.int(r.y + 1, r.y + r.h - 3), rng.int(0, 3) as Side, { tint: rng.pick(CLOTH) }); j++);
    s.strew(r, T.tone === 'rich' ? ['citytree', 'planter', 'bench', 'planter', 'holo', 'bench'] : ['planter', 'bench', 'crate', 'kiosk', 'barrel', 'citytree', 'bench'], garden ? n : 9);
    s.along(r, 'lamppost', 4);
    if (!i) { if (well) s.mark(WELLS[base][0], WELLS[base][1], well.x + well.w / 2, well.y + well.h / 2); s.mark(r.name, r.note, r.x + 2, r.y + r.h / 2); }
  });
  for (const b of lost) { for (const k of ['citytree', 'citytree', 'planter', 'bench', 'fountain', 'planter', 'bench', 'citytree', 'planter', 'bench', 'kiosk']) dropAt(s, k, b, 20, undefined, 0.6); s.mark('Little square', 'A bench, a tree, and whoever has nothing to do', b.x + b.w / 2, b.y + b.h / 2); }
  for (let i = 0; i < T.stalls; i++) dropAt(s, 'stall', { x: 2, y: 2, w: w - 5, h: h - 4 }, 90, undefined, 0.4);
  for (const y of yards) for (let i = 0; i < 4; i++) if (base === 'ground') dropAt(s, rng.pick(['tank', 'crate', 'barrels', 'bench']), y, 12, undefined, 0.3);
  dress(s, T.tone, great ? 1 : 0.8);
  // The gaps are filled with what belongs there
  const holes = [...plan.gulfs.map((g) => g.b), ...wells];
  if (base === 'ground') { nature(s, 1.5); for (const g of holes) for (let i = 0; i < Math.round((g.w * g.h) / 45); i++) dropAt(s, 'bench', g, 20, undefined, 0.2); }
  else if (base === 'sea') moor(s, holes.length * 2 + 1, !!era);
  else for (const g of holes) traffic(s, g, plan.gulfs.some((o) => o.b === g && !o.flat));
  const at = (b: Box): [number, number] => [Math.max(2, Math.min(w - 2, b.x + b.w / 2)), Math.max(2, Math.min(h - 2, b.y + b.h / 2))];
  if (plan.gulfs.length) { const g = plan.gulfs[0].b, [x, y] = at({ x: Math.max(0, g.x), y: Math.max(0, g.y), w: Math.min(w, g.x + g.w) - Math.max(0, g.x), h: Math.min(h, g.y + g.h) - Math.max(0, g.y) }); s.mark(GAPS[base][0], GAPS[base][1], x, y); }
  const near = plan.bridges.find((b) => b.x > 1 && b.y > 1 && b.x + b.w < w - 1 && b.y + b.h < h - 1);
  if (near) s.mark(base === 'ground' ? 'Park path' : 'Footbridge', 'Narrow, and open to the wind', ...at(near));
  // Where two roadways meet
  const joint = plan.roads.flatMap((p, i) => plan.roads.slice(i + 1).filter((q) => p.flat !== q.flat && p.b.x <= q.b.x + q.b.w && q.b.x <= p.b.x + p.b.w && p.b.y <= q.b.y + q.b.h && q.b.y <= p.b.y + p.b.h).map((q): [number, number] => { const [f, t] = p.flat ? [p.b, q.b] : [q.b, p.b]; return [t.x + t.w / 2, f.y + f.h / 2]; })).filter(([x, y]) => x > 4 && y > 4 && x < w - 4 && y < h - 4);
  if (T.crossing && joint.length) s.mark('Crossing', 'All of the ways out, and every one of them watched', ...rng.pick(joint));
  return s.finish({ title: set.title, about: set.about, facts: set.facts, air: airOf(set), walls: wallsOf(set, T.tone), ...beneath(set) });
}
