import { hashString, PRNG } from '../sim/prng';
import { ASSETS } from './assets';
import { decks, arrange } from './settlement';
import { furnish } from './furnish';
import { LANDS, lieAt, type Lay, type Terrain } from './ground';
import { begin, dropAt, end, front, windows, type Named, type Town } from './land';
import { nature } from './nature';
import { network, Plots, rawLand, type P, type Way } from './roads';
import { cellOf, EDGE, type Room, type Scene } from './scene';
import { gleamOf, homeHere, urban, wallsOf, type Setting } from './setting';
import type { Side, Site } from './site';
import { house, sizeFor } from './town';
import { blend, rgb, scale, type RGB } from './tile';

/**
 * The places a world is known for. Each kind of wonder is a set of rules for shaping the land and for what stands
 * on it, never a drawing, so that no two worlds with the same wonder look the same up close.
 */
export type Form =
  | 'pit' | 'cavern' | 'rift' | 'falls' | 'wall' | 'peak' | 'bowl' | 'isles' | 'cloudreef' | 'columns' | 'whispers' | 'crystals' | 'stonewood' | 'mirror' | 'glass' | 'slowtime' | 'dunes' | 'iron'
  | 'geysers' | 'terraces' | 'cracks' | 'firerivers' | 'underice' | 'coldfire' | 'worldtree' | 'grove' | 'mold' | 'pollen' | 'shore' | 'reef' | 'bones'
  | 'monolith' | 'gate' | 'machine' | 'faces' | 'glyphs' | 'tether' | 'maze' | 'necropolis' | 'ringfall' | 'shards' | 'mirrors' | 'storm' | 'twilight' | 'volcano' | 'drowned' | 'buried' | 'parched' | 'frozen';
/** Who is there, if anybody. */
export type Who = 'none' | 'survey' | 'works' | 'shrine' | 'guard' | 'lost' | 'relief';
export interface Wonder { form: Form; hue: RGB; name: string; note: string; who: Who }

const CAMPS: Record<Who, { plans: Named[][]; about: string[]; spot: [string, string] }> = {
  none: { plans: [], about: [], spot: ['', ''] },
  survey: { plans: [[['Field laboratory', 'Samples in rows, and one drawer locked'], ['Store']], [['Bunk room'], ['Galley']], [['Instrument control room', 'Every needle points the same way']]], about: ['tripod', 'tripod', 'tripod', 'tripod', 'dish', 'floodlight', 'floodlight', 'generator', 'crate', 'crate', 'crate', 'terminal', 'tent', 'tent', 'rover'], spot: ['Survey camp', 'They stopped sending reports some time ago'] },
  works: { plans: [[['Shift office', 'Quotas on the wall'], ['Bunkhouse bunks']], [['Machine workshop'], ['Parts store']], [['Canteen']]], about: ['truck', 'container', 'container', 'tank', 'orepile', 'orepile', 'orepile', 'barrels', 'floodlight', 'floodlight', 'silo', 'pipes', 'crate', 'drill'], spot: ['Work camp', 'Paid by the ton'] },
  shrine: { plans: [[['Shrine chapel', 'Built to face it'], ['Reliquary']], [['Pilgrim hostel bunks'], ['Kitchen']]], about: ['statue', 'brazier', 'brazier', 'brazier', 'brazier', 'bench', 'bench', 'bench', 'tent', 'tent', 'stall', 'well', 'altar'], spot: ['Pilgrims’ camp', 'Some have been here for years'] },
  guard: { plans: [[['Guard post', 'Nobody passes without a name on the list'], ['Armory']], [['Barracks'], ['Galley']]], about: ['sandbags', 'sandbags', 'sandbags', 'sandbags', 'sandbags', 'floodlight', 'floodlight', 'floodlight', 'rover', 'rover', 'barricade', 'barricade', 'container', 'generator', 'turret'], spot: ['Cordon', 'Closed to everyone, and nobody says why'] },
  lost: { plans: [[['Abandoned hut bunks', 'The door was barred from inside']]], about: ['scrap', 'scrap', 'scrap', 'bones', 'tent', 'crate', 'crate', 'hullplate', 'rover', 'barrel', 'scorch'], spot: ['Lost expedition', 'Plates still on the table'] },
  relief: { plans: [[['Relief ward', 'Every bed taken'], ['Medicine store']], [['Kitchen', 'Soup, twice a day']]], about: ['tent', 'tent', 'tent', 'tent', 'crate', 'crate', 'crate', 'crate', 'truck', 'tank', 'floodlight', 'floodlight', 'generator', 'bench', 'bench'], spot: ['Relief camp', 'More people than blankets'] },
};

interface Ctx { s: Site; set: Setting; t: Terrain; rng: PRNG; w: number; h: number; hue: RGB; gleam: number; of: Wonder; ways: Way[]; hub: P; after: (() => void)[]; where: ((x: number, y: number) => boolean) | null; much: number; ends: Partial<Scene>; busy: { at: P; r: number }[]; /** Where nobody pitches a tent */ off: ((x: number, y: number) => boolean) | null }

const TAU = Math.PI * 2;
const dry = (c: Ctx, hills = 0.35) => { c.t.wet = 0; c.t.hills *= hills; };
const away = (ways: Way[], x: number, y: number) => { let d = 99; for (const k of ways) for (let i = 1; i < k.points.length; i++) { const [a, b] = [k.points[i - 1], k.points[i]], u = b[0] - a[0], v = b[1] - a[1], m = Math.max(0, Math.min(1, ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1))); d = Math.min(d, Math.hypot(x - a[0] - u * m, y - a[1] - v * m)); } return d; };
const offWays = (c: Ctx, x: number, y: number) => away(c.ways, x, y);
/** A place for something `r` across, away from the way through and from what is there already. */
function spot(c: Ctx, r: number, far = 0.3): P {
  let best: P = [c.w / 2, c.h / 2], least = 1e9;
  for (let i = 0; i < 90; i++) {
    const x = c.rng.range(Math.min(r + 1, c.w / 2), Math.max(c.w - r - 1, c.w / 2)), y = c.rng.range(Math.min(r + 1, c.h / 2), Math.max(c.h - r - 1, c.h / 2)), near = Math.max(0, r + 2 - offWays(c, x, y)), over = c.busy.reduce((n, b) => n + Math.max(0, b.r + r + 1 - Math.hypot(x - b.at[0], y - b.at[1])), 0), v = near * 8 + over * 12 + Math.hypot(x - c.w / 2, y - c.h / 2) * far + c.rng.range(0, 3);
    if (v < least) [least, best] = [v, [x, y]];
  }
  c.busy.push({ at: best, r });
  return best;
}
/** Stands something on open ground, unless the place is taken or the way through goes there. */
function put(c: Ctx, kind: string, x: number, y: number, turn = 0, more: { tint?: RGB; k?: number; h?: number; w?: number } = {}, r = 1): boolean {
  const { s } = c;
  if (x < -2 || y < -2 || x > c.w + 2 || y > c.h + 2) return false;
  if (s.has(Math.floor(x), Math.floor(y)) && !s.clear(x, y, r)) return false;
  s.prop(kind, x, y, turn, more);
  const hold = ASSETS[kind].cover > 0 ? r : r * 0.6;
  for (let b = -Math.ceil(hold); b <= hold; b++) for (let a = -Math.ceil(hold); a <= hold; a++) if (Math.hypot(a, b) <= hold && s.has(Math.floor(x + a), Math.floor(y + b))) s.busy[cellOf(s, Math.floor(x + a), Math.floor(y + b))] = 1;
  return true;
}
/** A line that wanders from one place in a direction, for cracks, spines, and rows of anything. */
function wander(rng: PRNG, from: P, a: number, long: number, bend: number, each = 4): P[] {
  const out: P[] = [from];
  for (let d = 0, turn = rng.range(-bend, bend); d < long; d += each) { turn = turn * 0.6 + rng.range(-bend, bend) * 0.7; a += turn; const [x, y] = out[out.length - 1]; out.push([x + Math.cos(a) * each, y + Math.sin(a) * each]); }
  return out;
}
/** A line right across the map, one way or the other. */
function across(c: Ctx, flat: boolean, mid: number, sway: number): P[] {
  const long = flat ? c.w : c.h, n = Math.max(4, Math.round(long / 9)), out: P[] = [];
  let v = mid + c.rng.range(-sway, sway);
  for (let i = -1; i <= n + 1; i++) { out.push(flat ? [(i / n) * long, v] : [v, (i / n) * long]); v = mid + (v - mid) * 0.55 + c.rng.range(-sway, sway) * 0.75; }
  return out;
}
const pathTo = (points: P[], width = 2): Way => ({ kind: 'path', width, points });
/** Goes over whatever is in between, straight across, with a rail on both sides. */
export function bridge(c: Pick<Ctx, 's' | 't' | 'set' | 'rng' | 'w' | 'h' | 'after'>, x: number, mid: number, tall: boolean, wide: number, name = 'Bridge'): Room | null {
  const { s } = c, gone = (v: number) => { for (let k = 0; k < wide; k++) { const [a, b] = tall ? [x + k, v] : [v, x + k]; if (s.has(a, b)) { const l = lieAt(c.t, a + 0.5, b + 0.5); if (l.deep > -0.15 || l.drop > 0.08) return true; } } return false; };
  const m = Math.round(mid), from = Array.from({ length: 24 }, (_, i) => (i % 2 ? m - (i + 1) / 2 : m + i / 2)).find(gone);
  if (from === undefined) return null;
  // Out from the middle to firm ground on both sides, and no further
  const end = (by: number) => { let v = from; while (gone(v + by) || gone(v + by * 2)) v += by; return v; };
  let a = end(-1), z = end(1);
  a = Math.max(0, a - 1); z = Math.min((tall ? c.h : c.w) - 1, z + 1);
  const r = s.add(tall ? { x, y: a, w: wide, h: z - a + 1 } : { x: a, y: x, w: z - a + 1, h: wide }, { name, note: 'One way over, and no way off it', kind: 'bridge', floor: c.set.land!.era || name === 'Plank bridge' || c.rng.chance(0.3) ? 'wood' : 'metal', open: 'none' });
  for (let v = a; v <= z; v++) for (const e of [x, x + wide]) if (tall) s.setEdge(e, v, true, EDGE.low); else s.setEdge(v, e, false, EDGE.low);
  c.after.push(() => s.mark(name, r.note, r.x + r.w / 2, r.y + r.h / 2));
  return r;
}
/** A landing that sticks out over a drop or over water, from the side the way comes from. */
function jetty(c: Ctx, at: P, from: P, name: string, note: string, end: string, long = 4) {
  const { s } = c, dx = from[0] - at[0], dy = from[1] - at[1], flat = Math.abs(dx) > Math.abs(dy), dir = Math.sign(flat ? dx : dy) || 1, wide = 3, x = Math.round(at[0]) - 1, y = Math.round(at[1]) - 1;
  let rim = -1;
  for (let k = 0; k < 24; k++) { const [a, b] = flat ? [Math.floor(at[0]) + dir * k, y + 1] : [x + 1, Math.floor(at[1]) + dir * k]; if (!s.has(a, b)) return; const l = lieAt(c.t, a + 0.5, b + 0.5); if (l.deep < -0.2 && l.drop < 0.08) { rim = k; break; } }
  if (rim < 2) return;
  const back = Math.min(long, rim), n = back + 3, near = flat ? Math.floor(at[0]) + dir * (rim - back) : Math.floor(at[1]) + dir * (rim - back), a0 = dir > 0 ? near : near - n + 1;
  const box = flat ? { x: a0, y, w: n, h: wide } : { x, y: a0, w: wide, h: n };
  if (box.x < 0 || box.y < 0 || box.x + box.w > c.w || box.y + box.h > c.h) return;
  const r = s.add(box, { name, note, kind: 'bridge', floor: c.set.land!.era ? 'wood' : 'metal', open: 'none' });
  for (let v = 0; v < n - 2; v++) { const q = dir > 0 ? a0 + v : a0 + n - 1 - v; for (const e of [0, wide]) if (flat) s.setEdge(q, y + e, false, EDGE.low); else s.setEdge(x + e, q, true, EDGE.low); }
  for (let e = 0; e < wide; e++) { const q = dir > 0 ? a0 : a0 + n; if (flat) s.setEdge(q, y + e, true, EDGE.low); else s.setEdge(x + e, q, false, EDGE.low); }
  const tip: P = flat ? [dir > 0 ? a0 + 1 : a0 + n - 1, y + 1.5] : [x + 1.5, dir > 0 ? a0 + 1 : a0 + n - 1];
  c.after.push(() => { s.prop(end, tip[0], tip[1], flat ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : dir > 0 ? 0 : Math.PI, { k: 0.8 }); s.mark(name, note, r.x + r.w / 2, r.y + r.h / 2); });
}
const named = (c: Ctx, at: P) => c.after.push(() => c.s.mark(c.of.name, c.of.note, at[0], at[1]));
const lay = (c: Ctx, kind: Lay, color: RGB, share: number, side?: [number, number, number, number]) => (c.t.covers ??= []).push({ lay: kind, color, share, side });
/** Lines things up along a curve, thick in the middle and thinner to both sides. */
function along(c: Ctx, line: P[], n: number, spread: number, make: (x: number, y: number, t: number, off: number) => void) {
  for (let i = 0; i < n; i++) { const f = c.rng.next() * (line.length - 1), k = Math.floor(f), [a, b] = [line[k], line[k + 1]], off = (c.rng.next() + c.rng.next() - 1) * spread, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; make(a[0] + (b[0] - a[0]) * (f - k) - ((b[1] - a[1]) / l) * off, a[1] + (b[1] - a[1]) * (f - k) + ((b[0] - a[0]) / l) * off, f / (line.length - 1), Math.abs(off) / spread); }
}
const wisps = (c: Ctx, n: number, tint = c.hue) => c.after.push(() => { for (let i = 0; i < n; i++) c.s.prop('wisp', c.rng.range(1, c.w - 1), c.rng.range(1, c.h - 1), 0, { tint, k: c.rng.range(0.5, 1.3) }); for (const l of c.s.lamps) if (l.kind === 'wisp') l.power = 0.15 + c.gleam * 0.7; });
/** Splits off smaller cracks from larger ones. */
function cracks(c: Ctx, color: RGB, glow: number, wide: number, n: number) {
  const v = (c.t.veins ??= []), { rng } = c;
  for (let i = 0; i < n; i++) {
    const flat = rng.chance(0.55), main = across(c, flat, (flat ? c.h : c.w) * rng.range(0.2, 0.8), 6), w = wide * rng.range(0.6, 1.1);
    v.push({ points: main, width: w, color, glow });
    for (const p of main.slice(1, -1)) if (rng.chance(0.65)) { const b = wander(rng, p, rng.range(0, TAU), rng.range(6, 17), 0.6, 3); v.push({ points: b, width: w * 0.5, color, glow }); if (rng.chance(0.5)) v.push({ points: wander(rng, b[Math.floor(b.length / 2)], rng.range(0, TAU), rng.range(4, 8), 0.7, 2), width: w * 0.3, color, glow }); }
  }
}
/** Someone stood here for a long time and paved it. */
function plaza(c: Ctx, at: P, w: number, h: number, floor: Room['floor'] = 'ancient'): Room {
  const b = { x: Math.max(1, Math.round(at[0] - w / 2)), y: Math.max(1, Math.round(at[1] - h / 2)), w, h };
  b.x = Math.min(b.x, c.w - w - 1); b.y = Math.min(b.y, c.h - h - 1);
  c.t.flats.push([b.x + w / 2, b.y + h / 2, w / 2 + 1, h / 2 + 1]);
  const r = c.s.add(b, { name: '', kind: 'yard', floor, open: 'none' }), cut = c.rng.int(0, Math.min(3, Math.floor(Math.min(w, h) / 4)));
  // Corners are cut, and some of the paving is gone
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = Math.min(x, w - 1 - x), v = Math.min(y, h - 1 - y); if (u + v < cut || (Math.min(u, v) < 2 && c.rng.chance(0.12))) c.s.cells[cellOf(c.s, b.x + x, b.y + y)] = 0; }
  return r;
}
const ringed = (c: Ctx, at: P, r: number, n: number, make: (x: number, y: number, a: number, i: number) => void, off = c.rng.range(0, TAU)) => { for (let i = 0; i < n; i++) { const a = off + (i / n) * TAU; make(at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, a, i); } };
const inRoom = (c: Ctx, r: Room, kind: string, x: number, y: number, turn = 0, more = {}) => { const a = Math.floor(x), b = Math.floor(y); if (c.s.roomAt(a, b) !== r.id || c.s.busy[cellOf(c.s, a, b)]) return; c.s.prop(kind, x, y, turn, more); if (ASSETS[kind].cover) c.s.busy[cellOf(c.s, a, b)] = 1; };

// ---------------------------------------------------------------- the forms

const FORMS: Record<Form, (c: Ctx) => void> = {
  pit(c) {
    const r = c.rng.range(5, 8), at = spot(c, r + 2), { rng, t } = c, lobes = rng.int(1, 3), glow = c.of.form === 'cavern' ? c.hue : undefined;
    t.drops = [{ points: [at, [at[0] + 0.1, at[1]]], width: r * 1.5, glow }];
    for (let i = 0; i < lobes; i++) { const a = rng.range(0, TAU); t.drops.push({ points: [at, [at[0] + Math.cos(a) * r * 0.75, at[1] + Math.sin(a) * r * 0.75]], width: r * rng.range(0.7, 1.15), glow }); }
    if (!glow) {
      // Rivers that end here, from whichever side leaves the way in dry
      for (let k = rng.int(1, 2); k > 0; k--) {
        let best: P[] = [], most = -1;
        for (let i = 0; i < 30; i++) { const a = rng.range(0, TAU), far = wander(rng, at, a, 40, 0.3, 5).reverse(), d = Math.min(...far.map((p) => offWays(c, p[0], p[1]))); if (d > most) [most, best] = [d, far]; }
        if (LANDS[t.biome].wet > 0) t.tracks.push({ kind: 'river', width: rng.range(2.2, 3.6), points: best });
      }
    } else {
      const rim = r + 1.6;
      c.after.push(() => { for (let i = 0; i < 46; i++) { const a = rng.range(0, TAU), d = rim + rng.next() ** 2 * 8; put(c, rng.pick(['fungus', 'fungus', 'polyp', 'fern', 'vines']), at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d, a, { tint: scale(c.hue, rng.range(0.7, 1.1)), k: rng.range(0.4, 1.05) }, 0.8); } });
      wisps(c, 12);
    }
    jetty(c, at, c.hub, 'Winch landing', 'The cable goes down further than there is cable for', 'derrick', 5);
    named(c, at);
  },
  cavern(c) { FORMS.pit(c); },
  rift(c) {
    const { rng, t } = c, flat = rng.chance(0.55), long = flat ? c.w : c.h, side = flat ? c.h : c.w, mid = side * rng.range(0.38, 0.62), line = across(c, flat, mid, 4), wide = rng.range(6, 11);
    t.wet *= 0.5; t.drops = [];
    for (let i = 1; i < line.length; i++) t.drops.push({ points: [line[i - 1], line[i]], width: wide * rng.range(0.65, 1.25) });
    for (let i = rng.int(0, 2); i > 0; i--) { const p = rng.pick(line.slice(1, -1)); t.drops.push({ points: wander(rng, p, (flat ? Math.PI / 2 : 0) + (rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.5, 0.5), rng.range(8, 15), 0.3, 4), width: rng.range(2.6, 4.6) }); }
    // The way comes straight up to it, over, and on
    const spots = rng.shuffle([0.25, 0.5, 0.75]).slice(0, rng.int(1, 2)), at = spots.map((v) => Math.round(long * v + rng.range(-3, 3)));
    c.ways = at.map((v) => pathTo(flat ? [[v + rng.range(-9, 9), -3], [v + 1.5, mid - 13], [v + 1.5, mid + 13], [v + rng.range(-9, 9), c.h + 3]] : [[-3, v + rng.range(-9, 9)], [mid - 13, v + 1.5], [mid + 13, v + 1.5], [c.w + 3, v + rng.range(-9, 9)]], 2.2));
    const v = at[0], shore = rng.chance(0.5) ? -1 : 1;
    c.hub = flat ? [v + 1.5, mid + shore * 11] : [mid + shore * 11, v + 1.5];
    t.tracks.push(...c.ways);
    at.forEach((x, i) => bridge(c, x, mid, flat, 3, i ? 'Far bridge' : 'Bridge'));
    named(c, flat ? [Math.max(4, Math.min(c.w - 4, v + 12 * (v > c.w / 2 ? -1 : 1))), mid] : [mid, Math.max(4, Math.min(c.h - 4, v + 10 * (v > c.h / 2 ? -1 : 1)))]);
  },
  falls(c) {
    FORMS.rift(c);
    const { rng, t } = c, line = t.drops!.filter((d) => d.points.length === 2), wet = rng.chance(0.5) ? -1 : 1, flat = Math.abs(line[0].points[1][0] - line[0].points[0][0]) > Math.abs(line[0].points[1][1] - line[0].points[0][1]), over: P[] = [];
    for (const d of rng.shuffle([...line])) {
      const p = d.points[0], far: P = flat ? [p[0] + rng.range(-7, 7), wet < 0 ? -3 : c.h + 3] : [wet < 0 ? -3 : c.w + 3, p[1] + rng.range(-7, 7)];
      if (over.length > 4 || [0, 0.35, 0.7, 1].some((k) => offWays(c, p[0] + (far[0] - p[0]) * k, p[1] + (far[1] - p[1]) * k) < 4.5)) continue;
      t.tracks.push({ kind: 'river', width: rng.range(2, 4), points: [far, [(far[0] + p[0]) / 2 + rng.range(-2, 2), (far[1] + p[1]) / 2 + rng.range(-2, 2)], p] }); over.push(p);
    }
    c.after.push(() => { for (const p of over) for (let i = 0; i < 5; i++) c.s.prop('steam', p[0] + rng.range(-2.2, 2.2), p[1] + rng.range(-2.2, 2.2), rng.range(0, 6), { k: rng.range(0.9, 1.7) }); });
  },
  wall(c) {
    const { rng, t } = c, flat = rng.chance(0.5), mid = (flat ? c.h : c.w) * rng.range(0.35, 0.65);
    t.heights = Array.from({ length: rng.int(2, 3) }, (_, i) => ({ points: across(c, flat, mid + (i - 1) * 6, 3), width: rng.range(9, 13) }));
    const long = flat ? c.w : c.h, v = long * rng.range(0.25, 0.75), pass: P[] = flat ? [[v + rng.range(-8, 8), -3], [v, mid - 9], [v + rng.range(-3, 3), mid], [v, mid + 9], [v + rng.range(-8, 8), c.h + 3]] : [[-3, v + rng.range(-8, 8)], [mid - 9, v], [mid, v + rng.range(-3, 3)], [mid + 9, v], [c.w + 3, v + rng.range(-8, 8)]];
    c.ways = [pathTo(pass, 3.6)]; t.tracks.push(...c.ways); c.hub = pass[rng.chance(0.5) ? 1 : 3];
    named(c, pass[2]); c.after.push(() => c.s.mark('Overlook', 'Whoever holds it holds the pass', pass[2][0] + (flat ? 5 : 0), pass[2][1] + (flat ? 0 : 5)));
  },
  peak(c) {
    const { rng, t } = c, at = spot(c, 9, 0.5), turns = rng.int(2, 3);
    t.heights = [{ points: [at, [at[0] + rng.range(-2, 2), at[1] + rng.range(-2, 2)]], width: rng.range(9, 12) }];
    for (let i = 0; i < turns + 2; i++) { const a = (i / (turns + 2)) * TAU + rng.range(-0.3, 0.3); t.heights.push({ points: wander(rng, [at[0] + Math.cos(a) * 5, at[1] + Math.sin(a) * 5], a, rng.range(8, 16), 0.35, 4), width: rng.range(4, 6.5) }); }
    // A rail that throws things at the sky, up the slope
    const a = rng.range(0, TAU);
    c.after.push(() => { const [x, y] = c.hub; for (let i = 0; i < 9; i++) put(c, 'rail', x + 3 + Math.cos(a) * i * 2, y + Math.sin(a) * i * 2, a + Math.PI / 2, {}, 0.6); for (let i = 0; i < 4; i++) dropAt(c.s, rng.pick(['dish', 'mast', 'capacitor']), { x: 2, y: 2, w: c.w - 5, h: c.h - 5 }); });
    named(c, at);
  },
  bowl(c) {
    const { rng, t } = c, at: P = [c.w / 2 + rng.range(-4, 4), c.h / 2 + rng.range(-3, 3)], r = Math.min(c.w, c.h) * rng.range(0.36, 0.42), gaps = rng.int(2, 3), off = rng.range(0, TAU);
    dry(c, 0.3); t.heights = [];
    for (let i = 0; i < gaps; i++) { const pts: P[] = []; for (let k = 0; k <= 8; k++) { const a = off + ((i + 0.13 + (k / 8) * 0.74) / gaps) * TAU, q = r * rng.range(0.94, 1.08); pts.push([at[0] + Math.cos(a) * q * 1.25, at[1] + Math.sin(a) * q]); } t.heights.push({ points: pts, width: rng.range(5, 7.5) }); }
    c.ways = Array.from({ length: gaps }, (_, i) => { const a = off + (i / gaps) * TAU; return pathTo([[at[0] + Math.cos(a) * 60, at[1] + Math.sin(a) * 60], [at[0] + Math.cos(a) * r * 1.2, at[1] + Math.sin(a) * r], [at[0] + rng.range(-2, 2), at[1] + rng.range(-2, 2)]], 2); });
    t.tracks.push(...c.ways); c.hub = at;
    if (rng.chance(0.7)) t.heights.push({ points: [[at[0] + 5, at[1] - 4], [at[0] + 6, at[1] - 3]], width: 5 });
    for (let i = 0; i < 9; i++) t.craters.push({ x: rng.range(0, c.w), y: rng.range(0, c.h), r: rng.range(0.7, 2.4) });
    c.after.push(() => { for (let i = 0; i < 7; i++) dropAt(c.s, 'orepile', { x: 6, y: 6, w: c.w - 14, h: c.h - 14 }); });
    named(c, [at[0] + 4, at[1] + 4]);
  },
  isles(c) {
    const { rng, t, s } = c, n = rng.int(4, 7), sizes: [number, number][] = [[rng.int(15, 19), rng.int(12, 14)], ...Array.from({ length: n }, (): [number, number] => [rng.int(6, 13), rng.int(6, 10)])], { mods, links } = arrange(rng, c.w, c.h, sizes, 4, 2, 2, 2, 2);
    dry(c, 0.7);
    t.isles = mods.map((m) => ({ x: m.x + m.w / 2, y: m.y + m.h / 2, w: m.w / 2 + 0.8, h: m.h / 2 + 0.8 }));
    const over = (x: number, y: number) => mods.some((m) => x >= m.x && y >= m.y && x < m.x + m.w && y < m.y + m.h);
    for (const l of links) for (const p of l) {
      const b = { ...p }, mx = b.x + b.w / 2, my = b.y + b.h / 2;
      if (over(b.x - 1, my)) { b.x -= 2; b.w += 2; } if (over(b.x + b.w, my)) b.w += 2;
      if (over(mx, b.y - 1)) { b.y -= 2; b.h += 2; } if (over(mx, b.y + b.h)) b.h += 2;
      s.add(b, { name: '', kind: 'bridge', floor: c.set.land!.era || rng.chance(0.4) ? 'wood' : 'metal', open: 'rail' });
    }
    s.wallUp(EDGE.hull);
    // Rails only where there is nothing on the other side
    for (let y = 0; y <= c.h; y++) for (let x = 0; x <= c.w; x++) for (const v of [true, false]) { const e = s.edge(x, y, v); if (e !== EDGE.low) continue; const [a, b] = v ? [[x - 1, y], [x, y]] : [[x, y - 1], [x, y]], open = [a, b].find(([p, q]) => !s.roomAt(p, q)); if (open && lieAt(t, open[0] + 0.5, open[1] + 0.5).deep < 0) s.setEdge(x, y, v, 0); }
    const big = mods[0];
    c.hub = [big.x + big.w / 2, big.y + big.h / 2]; c.ways = [pathTo([[big.x + 3, c.hub[1]], [big.x + big.w - 3, c.hub[1] + rng.range(-1, 1)]], 1.6)]; t.tracks.push(...c.ways);
    const L = LANDS[t.biome];
    c.ends.clouds = { a: blend(L.low, rgb('#5a7ca8'), 0.7), b: blend(L.high, rgb('#eef4fa'), 0.75) };
    c.after.push(() => { for (const m of mods.slice(1)) if (rng.chance(0.4)) dropAt(s, rng.pick(['derrick', 'mast', 'orepile', 'crystals']), { x: m.x + 1, y: m.y + 1, w: m.w - 2, h: m.h - 2 }, 20); links.slice(0, 1).forEach(([p]) => s.mark('Chained crossing', 'It sways when the rock does', p.x + p.w / 2, p.y + p.h / 2)); });
    const last = mods[mods.length - 1];
    named(c, [last.x + last.w / 2, last.y + last.h / 2]);
  },
  cloudreef(c) {
    FORMS.isles(c);
    const { rng } = c; lay(c, 'flesh', scale(c.hue, 0.8), 1); c.much = 0;
    c.after.push(() => { for (let i = 0; i < 90; i++) put(c, rng.pick(['coral', 'polyp', 'coral', 'fungus', 'tendril']), rng.range(1, c.w - 1), rng.range(1, c.h - 1), rng.range(0, 6), { tint: blend(c.hue, rgb('#f2e2c8'), rng.range(0, 0.6)), k: rng.range(0.5, 1.3) }, 0.8); });
    wisps(c, 14);
  },
  columns(c) {
    const { rng } = c; c.t.wet *= 0.6; c.t.hills *= 0.4; lay(c, 'hex', scale(c.hue, 1.15), rng.range(0.5, 0.85));
    const lines = Array.from({ length: rng.int(2, 4) }, () => across(c, rng.chance(0.5), Math.min(c.w, c.h) * rng.range(0.1, 0.95), 6));
    c.after.push(() => { for (const l of lines) along(c, l, 42, rng.range(3, 6), (x, y, _t, off) => put(c, 'column', x, y, rng.range(0, 6), { tint: scale(c.hue, rng.range(0.9, 1.4)), k: rng.range(0.6, 1.25) * (1.15 - off * 0.4) }, 1.3)); });
    named(c, lines[0][Math.floor(lines[0].length / 2)].map((v, i) => Math.max(4, Math.min((i ? c.h : c.w) - 4, v))) as P);
  },
  whispers(c) {
    const { rng } = c, at = spot(c, 6), n = rng.int(3, 5);
    c.after.push(() => { for (let k = 1; k <= n; k++) ringed(c, at, 2 + k * 2.6, 4 + k * 3, (x, y, a) => { if (rng.chance(0.75)) put(c, rng.pick(['mast', 'column', 'mast', 'dish']), x + rng.range(-0.6, 0.6), y + rng.range(-0.6, 0.6), a, { k: rng.range(0.6, 0.95), tint: scale(c.hue, 1) }, 1); }); put(c, 'dish', at[0], at[1], rng.range(0, 6), { k: 1.3 }, 1.6); });
    wisps(c, 6); named(c, at);
  },
  crystals(c) {
    const { rng } = c, life = c.of.who !== 'works' && rng.chance(0.5), at = spot(c, 4), lines = Array.from({ length: rng.int(2, 4) }, () => wander(rng, at, rng.range(0, TAU), rng.range(16, 34), 0.5, 4)), tone = () => blend(scale(c.hue, rng.range(0.75, 1.1)), rng.chance(0.5) ? rgb('#ffffff') : [c.hue[2], c.hue[0], c.hue[1]], rng.range(0, 0.3));
    c.t.wet *= 0.7; c.t.hills *= 0.5; c.t.flats.push([at[0], at[1], 4, 4]); for (const l of lines) for (const p of l.slice(1)) c.t.flats.push([p[0], p[1], 2.2, 2.2]);
    c.off = (x, y) => Math.hypot(x - at[0], y - at[1]) < 5;
    if (life) cracks(c, c.hue, c.gleam * 0.6 + 0.12, 0.35, rng.int(1, 2));
    c.after.push(() => {
      put(c, 'crystals', at[0], at[1], rng.range(0, 6), { tint: c.hue, k: rng.range(2.3, 3.1) }, 2.6);
      for (const l of lines) along(c, l, 34, 4.5, (x, y, t, off) => { const k = (1.6 - t * 0.8) * (1.1 - off * 0.6) * rng.range(0.55, 1.1); put(c, 'crystals', x, y, rng.range(0, 6), { tint: tone(), k: Math.max(0.35, k) }, Math.max(0.6, k * 1.05)); });
      // So much light would drown everything else
      for (const l of c.s.lamps) if (l.kind === 'crystals') { l.color = c.hue; l.power = 0.12 + c.gleam * 0.4; }
    });
    named(c, at);
  },
  stonewood(c) {
    const { rng } = c, seed = c.t.seed; c.t.wet *= 0.5; c.t.hills *= 0.6;
    c.after.push(() => { const lean = rng.range(0, TAU); for (let i = 0; i < 260; i++) { const x = rng.range(0, c.w), y = rng.range(0, c.h), stand = Math.sin(x * 0.3 + seed) + Math.cos(y * 0.27 + seed * 2); if (stand < -0.3) continue; const down = rng.chance(0.45); put(c, down ? 'stonetrunk' : 'stonestump', x, y, down ? lean + rng.range(-0.35, 0.35) : 0, { tint: scale(c.hue, rng.range(0.75, 1.2)), k: down ? rng.range(0.8, 1.7) : rng.range(0.6, 1.5) }, down ? 1.6 : 1); } });
    named(c, spot(c, 3));
  },
  mirror(c) {
    const { rng } = c; dry(c, 0.12); lay(c, 'mirror', blend(c.hue, rgb('#8fb4d0'), 0.55), 1); c.much = 0.12;
    const at = spot(c, 4);
    for (let i = rng.int(2, 5); i > 0; i--) { const p = spot(c, 2.5, 0.05); c.t.pools = [...(c.t.pools ?? []), { x: p[0], y: p[1], r: rng.range(1.2, 2.8), color: rgb('#5f95b8'), rim: rgb('#f2f6f8') }]; }
    c.after.push(() => { const a = rng.range(0, TAU), n = rng.int(6, 12); for (let i = 0; i < n; i++) put(c, rng.pick(['orepile', 'orepile', 'solar']), at[0] + Math.cos(a) * (i - n / 2) * 3, at[1] + Math.sin(a) * (i - n / 2) * 3, a, { tint: rgb('#eef3f5') }, 1); });
    named(c, at);
  },
  glass(c) {
    const { rng } = c, at = spot(c, 6); dry(c, 0.35); lay(c, 'glass', scale(c.hue, 0.85), rng.range(0.6, 0.9)); c.much = 0.2;
    c.t.craters.push({ x: at[0], y: at[1], r: rng.range(3.5, 6) }); for (let i = rng.int(2, 6); i > 0; i--) c.t.craters.push({ x: rng.range(2, c.w - 2), y: rng.range(2, c.h - 2), r: rng.range(0.7, 2) });
    c.after.push(() => { const n = rng.int(14, 26); for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), d = 5 + rng.next() * 18; put(c, 'crystals', at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d, a, { tint: blend(c.hue, rgb('#dff5ec'), rng.range(0, 0.5)), k: rng.range(0.4, 1.1) }, 0.9); } for (const l of c.s.lamps) if (l.kind === 'crystals') l.power = 0.1 + c.gleam * 0.2; });
    named(c, at);
  },
  slowtime(c) {
    const { rng } = c, at = spot(c, 5), n = rng.int(4, 6); dry(c, 0.5); c.t.veins = [];
    for (let k = 1; k <= n; k++) { const r = 1.5 + k * 2.4, from = rng.range(0, TAU), long = TAU * rng.range(0.55, 1); c.t.veins.push({ points: Array.from({ length: 19 }, (_, i): P => [at[0] + Math.cos(from + (i / 18) * long) * r, at[1] + Math.sin(from + (i / 18) * long) * r]), width: 0.3, color: c.hue, glow: 0.12 + c.gleam * 0.7 }); }
    c.off = (x, y) => Math.hypot(x - at[0], y - at[1]) < 2.5 + n * 2.4;
    c.after.push(() => { put(c, 'obelisk', at[0], at[1], 0, {}, 1.2); for (let k = 1; k <= n; k++) ringed(c, at, 1.5 + k * 2.4, rng.int(2, 4), (x, y, a) => put(c, rng.pick(['tripod', 'tripod', 'pillar', 'terminal']), x, y, a, {}, 0.5)); });
    wisps(c, 10); named(c, at);
  },
  dunes(c) {
    const { rng } = c, at = spot(c, 5); dry(c, 0.4); lay(c, 'dunes', c.hue, 1); c.much = 0.3;
    c.after.push(() => { put(c, 'crawler', at[0], at[1], rng.range(0, TAU), {}, 3.6); const what = rng.pick([['hullplate', 'scrap', 'mast'], ['ribs', 'bones', 'bones'], ['brokenpillar', 'pillar', 'rubble'], ['mast', 'tank', 'container']]); for (let i = rng.int(6, 13); i > 0; i--) put(c, rng.pick(what), rng.range(2, c.w - 2), rng.range(2, c.h - 2), rng.range(0, 6), { k: rng.range(0.7, 1.1) }, 1.5); });
    named(c, at);
  },
  iron(c) {
    const { rng, t } = c, at = spot(c, 6); dry(c, 0.6); lay(c, 'cracked', c.hue, 0.95); lay(c, 'dunes', scale(c.hue, 0.8), 0.35); c.much = 0.4;
    // Cuts where the ore has been taken out, one beside the other
    const a = rng.range(0, Math.PI), n = rng.int(3, 5); for (let i = 0; i < n; i++) { const d = (i - (n - 1) / 2) * 3.4, x = at[0] - Math.sin(a) * d, y = at[1] + Math.cos(a) * d, l = rng.range(6, 11); t.tracks.push({ kind: 'trench', width: 2.4, points: [[x - Math.cos(a) * l, y - Math.sin(a) * l], [x + Math.cos(a) * l, y + Math.sin(a) * l]] }); }
    c.after.push(() => { put(c, 'crawler', at[0] + Math.cos(a) * 14, at[1] + Math.sin(a) * 14, a, {}, 3.4); for (let i = 0; i < 9; i++) dropAt(c.s, rng.pick(['orepile', 'orepile', 'drill', 'truck']), { x: 2, y: 2, w: c.w - 6, h: c.h - 6 }); });
    named(c, at);
  },
  geysers(c) {
    const { rng } = c, n = rng.int(5, 9), rim = blend(rgb('#e8dcc0'), c.hue, 0.25); c.t.pools = [];
    const mid = spot(c, 5), pools = [mid, ...Array.from({ length: n - 1 }, () => spot(c, rng.range(1.5, 3.5), 0.15))];
    pools.forEach((p, i) => c.t.pools!.push({ x: p[0], y: p[1], r: i ? rng.range(1, 2.6) : rng.range(2.6, 3.8), color: blend(rgb('#2f9aa8'), rng.chance(0.4) ? rgb('#d98c3a') : rgb('#4f86c8'), rng.range(0, 0.6)), rim }));
    c.after.push(() => { for (const p of pools) for (let i = rng.int(1, 3); i > 0; i--) { const a = rng.range(0, TAU), d = rng.range(3, 6), x = p[0] + Math.cos(a) * d, y = p[1] + Math.sin(a) * d; if (put(c, 'geyser', x, y, 0, { k: rng.range(0.7, 1.4) }, 1)) for (let k = rng.int(1, 3); k > 0; k--) c.s.prop('steam', x + k * 0.35, y + k * 0.35, rng.range(0, 6), { k: 0.8 + k * 0.4 }); } });
    named(c, mid);
  },
  terraces(c) {
    const { rng } = c, a = rng.range(0, TAU); c.t.pools = []; c.t.hills *= 0.6;
    // A slope of basins, each running over into the next
    let p = spot(c, 4, 0.2); named(c, p);
    for (let i = 0, n = rng.int(9, 15); i < n; i++) { const r = rng.range(1.1, 2.9); if (offWays(c, p[0], p[1]) > r * 1.7 + 1) c.t.pools.push({ x: p[0], y: p[1], r, color: blend(c.hue, rng.pick([rgb('#e07a2a'), rgb('#4fae7a'), rgb('#f0e060')]), rng.range(0, 0.55)), rim: blend(rgb('#e6d489'), c.hue, 0.3), glow: 0.05 + c.gleam * 0.25 }); const b = a + rng.range(-1.1, 1.1), d = r + rng.range(1.6, 2.6); p = [p[0] + Math.cos(b) * d, p[1] + Math.sin(b) * d]; if (p[0] < 2 || p[1] < 2 || p[0] > c.w - 2 || p[1] > c.h - 2) p = spot(c, 3, 0.1); }
    c.after.push(() => { for (let i = 0; i < 26; i++) put(c, rng.pick(['crystals', 'polyp', 'fungus', 'vent']), rng.range(1, c.w - 1), rng.range(1, c.h - 1), rng.range(0, 6), { tint: blend(c.hue, rgb('#f2c24a'), rng.next()), k: rng.range(0.4, 0.9) }, 0.8); for (const l of c.s.lamps) if (l.kind === 'crystals') l.power = 0.2; });
  },
  cracks(c) {
    const { rng } = c; cracks(c, c.hue, 0.45 + c.gleam * 0.6, 0.9, rng.int(2, 3));
    const p = c.t.veins![0].points, at = p[Math.floor(p.length / 2)];
    c.after.push(() => { for (let i = rng.int(4, 8); i > 0; i--) dropAt(c.s, rng.pick(['capacitor', 'mast', 'tripod', 'generator']), { x: 2, y: 2, w: c.w - 5, h: c.h - 5 }); });
    wisps(c, 7); named(c, [Math.max(3, Math.min(c.w - 3, at[0])), Math.max(3, Math.min(c.h - 3, at[1]))]);
  },
  firerivers(c) {
    const { rng, t } = c, lava = rgb('#ff7a24'); t.veins = [];
    const flat = rng.chance(0.5), main = across(c, flat, (flat ? c.h : c.w) * rng.range(0.3, 0.7), 5); t.veins.push({ points: main, width: rng.range(3, 4.4), color: lava, glow: 1.1 });
    for (let i = rng.int(2, 4); i > 0; i--) t.veins.push({ points: wander(rng, rng.pick(main.slice(1, -1)), rng.range(0, TAU), rng.range(14, 30), 0.4, 4), width: rng.range(1.7, 2.6), color: lava, glow: 1 });
    c.after.push(() => { for (const v of t.veins!) for (const p of v.points) if (rng.chance(0.5)) c.s.lamps.push({ x: p[0], y: p[1], r: 6, color: lava, power: 0.7 }); for (let i = 0; i < 8; i++) dropAt(c.s, rng.pick(['vent', 'crucible', 'pipes']), { x: 2, y: 2, w: c.w - 5, h: c.h - 5 }); });
    const m = main[Math.floor(main.length / 2)]; named(c, m);
  },
  underice(c) {
    const { rng } = c, at = spot(c, 5), deep = scale(c.hue, 0.5); lay(c, 'glass', rgb('#b4d8e8'), 0.75); c.t.hills *= 0.6;
    cracks(c, c.hue, 0.1 + c.gleam * 0.3, 0.6, rng.int(2, 3)); c.t.pools = [{ x: at[0], y: at[1], r: rng.range(3, 4.6), color: deep, rim: rgb('#e4f2f8'), glow: 0.1 }];
    for (let i = rng.int(0, 3); i > 0; i--) { const p = spot(c, 3, 0.1); c.t.pools.push({ x: p[0], y: p[1], r: rng.range(1.2, 2.4), color: deep, rim: rgb('#e4f2f8'), glow: 0.1 }); }
    jetty(c, at, c.hub, 'Dive platform', 'A line goes down, and has not moved today', 'derrick', 3);
    c.after.push(() => { for (let i = 0; i < 9; i++) put(c, 'icespire', rng.range(1, c.w - 1), rng.range(1, c.h - 1), 0, { k: rng.range(0.7, 1.4) }, 1.3); });
    named(c, at);
  },
  coldfire(c) {
    const { rng } = c, at = spot(c, 5); cracks(c, c.hue, 0.6 + c.gleam * 0.5, 0.45, 1);
    c.t.scorch.push({ x: at[0], y: at[1], r: rng.range(5, 8) }); c.t.drops = [{ points: [at, [at[0] + rng.range(-2, 2), at[1] + rng.range(-2, 2)]], width: rng.range(3, 5), glow: c.hue }];
    c.after.push(() => { for (let i = 0; i < 26; i++) { const a = rng.range(0, TAU), d = rng.next() * 3.4; c.s.prop('coldflame', at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d, a, { tint: c.hue, k: rng.range(0.7, 1.8) }); } c.s.lamps.push({ x: at[0], y: at[1], r: 13, color: c.hue, power: 1.5 }); });
    named(c, at);
  },
  worldtree(c) {
    const { rng } = c, k = rng.range(1.05, 1.4), at = spot(c, 7), n = rng.int(7, 11); c.t.wet *= 0.6; c.t.hills *= 0.4; c.much = 1.15;
    c.t.flats.push([at[0], at[1], 6, 6]);
    c.after.unshift(() => {
      put(c, 'greattrunk', at[0], at[1], rng.range(0, 6), { k }, 4.4 * k);
      ringed(c, at, 0, n, (_x, _y, a0) => { const a = a0 + rng.range(-0.2, 0.2), h = rng.range(7, 13), d = 3.1 * k + h / 2, x = at[0] + Math.cos(a) * d, y = at[1] + Math.sin(a) * d; if (offWays(c, at[0] + Math.cos(a) * (d + h / 2), at[1] + Math.sin(a) * (d + h / 2)) > 1.5 && offWays(c, x, y) > 1.8) c.s.prop('root', x, y, a + Math.PI / 2, { h, w: 1 }); });
      ringed(c, at, 4.6 * k, rng.int(4, 8), (x, y, a) => put(c, rng.pick(['fungus', 'lantern', 'altar', 'flowers']), x, y, a, { k: rng.range(0.6, 1) }, 0.6));
    });
    wisps(c, 12, rgb('#ffe9a8')); named(c, at);
  },
  grove(c) {
    const { rng } = c, at = spot(c, 4); c.much = rng.range(1.4, 1.8); c.t.hills *= 0.6;
    c.after.push(() => { ringed(c, at, rng.range(2.6, 4), rng.int(5, 9), (x, y, a) => put(c, rng.pick(['log', 'boulder', 'pillar', 'flowers']), x, y, a + Math.PI / 2, {}, 0.7)); put(c, rng.pick(['well', 'obelisk', 'campfire', 'altar', 'statue']), at[0], at[1], 0, {}, 1); });
    if (c.set.mood?.floraGlow) wisps(c, 12, c.set.mood.floraGlow);
    named(c, at);
  },
  mold(c) {
    const { rng } = c, nodes = Array.from({ length: rng.int(4, 7) }, () => spot(c, 3, 0.08)); c.much = 0.8; c.t.veins = [];
    c.off = (x, y) => nodes.some((p) => Math.hypot(p[0] - x, p[1] - y) < 4);
    // Threads run from every growth to the next
    nodes.forEach((p, i) => { for (const q of nodes.slice(i + 1)) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 24) c.t.veins!.push({ points: [p, [(p[0] + q[0]) / 2 + rng.range(-3, 3), (p[1] + q[1]) / 2 + rng.range(-3, 3)], q], width: rng.range(0.25, 0.45), color: c.hue, glow: 0.15 + c.gleam * 0.6 }); });
    c.after.push(() => nodes.forEach((p) => { put(c, 'fungus', p[0], p[1], rng.range(0, 6), { tint: scale(c.hue, 0.95), k: rng.range(1.5, 2.3) }, 2); for (let i = 0; i < 9; i++) { const a = rng.range(0, TAU), d = rng.range(2.4, 5); put(c, rng.pick(['fungus', 'polyp', 'fungus', 'tendril']), p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d, a, { tint: scale(c.hue, rng.range(0.7, 1.15)), k: rng.range(0.35, 0.8) }, 0.7); } }));
    wisps(c, 10); named(c, nodes[0]);
  },
  pollen(c) {
    const { rng } = c, lines = Array.from({ length: rng.int(3, 5) }, () => wander(rng, [rng.range(0, c.w), rng.range(0, c.h)], rng.range(0, TAU), 30, 0.5, 5));
    c.after.push(() => { for (const l of lines) along(c, l, 60, 4, (x, y) => put(c, rng.pick(['flowers', 'flowers', 'fern', 'bush']), x, y, rng.range(0, 6), { tint: blend(c.hue, rgb('#fff2d8'), rng.range(0, 0.4)), k: rng.range(0.8, 1.5) }, 0.3)); });
    wisps(c, 26); named(c, spot(c, 3));
  },
  shore(c) {
    const { rng, t } = c, L = LANDS[t.biome]; t.wet = (rng.range(0.4, 0.55) / Math.max(0.04, L.wet)); t.hills *= 0.5; t.flats.push([c.hub[0], c.hub[1], 7, 6]);
    let at: P = c.hub, best = -1;
    for (let i = 0; i < 80; i++) { const p: P = [rng.range(3, c.w - 3), rng.range(3, c.h - 3)], l = lieAt(t, p[0], p[1]).deep - Math.hypot(p[0] - c.hub[0], p[1] - c.hub[1]) * 0.05; if (l > best) [best, at] = [l, p]; }
    jetty(c, at, c.hub, 'Landing stage', 'Nets, floats, and stains that do not wash off', 'tripod', 6);
    c.after.push(() => { const water = (x: number, y: number) => lieAt(t, x, y).deep; for (let i = 0; i < 200; i++) { const x = rng.range(1, c.w - 1), y = rng.range(1, c.h - 1), d = water(x, y); if (d > 0.35 && !c.s.roomAt(Math.floor(x), Math.floor(y)) && rng.chance(0.5)) c.s.prop('kelp', x, y, rng.range(0, 6), { tint: scale(c.hue, 0.9), k: rng.range(0.7, 1.4) }); } for (let i = 0, n = 0; i < 80 && n < 2; i++) { const x = rng.range(3, c.w - 3), y = rng.range(3, c.h - 3); if ([[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => water(x + a, y + b) > 0.3 && !c.s.roomAt(Math.floor(x + a), Math.floor(y + b)))) { c.s.prop('boat', x, y, rng.range(0, 6)); n++; } } });
    named(c, at);
  },
  reef(c) {
    FORMS.shore(c);
    const { rng, t } = c; t.heights = [];
    for (let i = rng.int(6, 10); i > 0; i--) { const r = rng.range(4, 17), from = rng.range(0, TAU), long = rng.range(0.9, 2.6), o: P = [c.w / 2 + rng.range(-9, 9), c.h / 2 + rng.range(-7, 7)]; t.heights.push({ points: Array.from({ length: 9 }, (_, k): P => { const a = from + (k / 8) * long; return [o[0] + Math.cos(a) * r * 1.25, o[1] + Math.sin(a) * r]; }), width: rng.range(2.6, 4.2), color: blend(c.hue, rgb('#f4e4cc'), rng.range(0, 0.4)) }); }
    c.after.push(() => { for (let i = 0; i < 150; i++) { const x = rng.range(1, c.w - 1), y = rng.range(1, c.h - 1), l = lieAt(t, x, y); if (l.deep > -0.4 && l.crag < 0.3 && !c.s.roomAt(Math.floor(x), Math.floor(y))) c.s.prop('coral', x, y, rng.range(0, 6), { tint: blend(c.hue, rng.pick([rgb('#f2b84a'), rgb('#8f6ad0'), rgb('#f4e4cc')]), rng.range(0, 0.7)), k: rng.range(0.5, 1.3) }); } });
  },
  bones(c) {
    const { rng } = c, long = rng.range(26, 40), a = rng.range(0, TAU), start: P = [c.w / 2 - Math.cos(a) * long * 0.5, c.h / 2 - Math.sin(a) * long * 0.5], spine = wander(rng, start, a, long, 0.16, 1.55), big = rng.range(0.85, 1.2), from = Math.round(spine.length * rng.range(0.22, 0.32)), to = Math.round(spine.length * rng.range(0.68, 0.8)); c.much = 0.6; c.t.hills *= 0.4; c.t.wet *= 0.4;
    c.off = (x, y) => spine.some((p, i) => Math.hypot(p[0] - x, p[1] - y) < (i >= from && i <= to ? 7 : 2.5)) || Math.hypot(x - spine[0][0] + Math.cos(a) * 4, y - spine[0][1] + Math.sin(a) * 4) < 5;
    c.after.unshift(() => {
      const dir = (i: number) => { const p = spine[Math.max(0, i - 1)], q = spine[Math.min(spine.length - 1, i + 1)]; return Math.atan2(q[1] - p[1], q[0] - p[0]); };
      const free = (x: number, y: number) => lieAt(c.t, x, y).path < 0.15 && offWays(c, x, y) > 1.4;
      spine.forEach((p, i) => {
        const d = dir(i), taper = i < 3 ? 0.75 : i > to ? Math.max(0.3, 1 - (i - to) / (spine.length - to) * 0.8) : 1, k = taper * big;
        if (free(p[0], p[1]) && !rng.chance(0.07)) put(c, 'vertebra', p[0], p[1], d - Math.PI / 2, { k }, 0.9 * k);
        if (i < from || i > to || i % 2) return;
        const swell = Math.sin(((i - from) / (to - from)) * Math.PI);
        for (const e of [-1, 1]) { if (rng.chance(0.14)) continue; const h = (4.5 + swell * 4.5) * big, n = d + (e * Math.PI) / 2, x = p[0] + Math.cos(n) * (h / 2 + 0.6), y = p[1] + Math.sin(n) * (h / 2 + 0.6); if (free(x, y) && free(p[0] + Math.cos(n) * h, p[1] + Math.sin(n) * h)) c.s.prop('rib', x, y, n + Math.PI / 2 + rng.range(-0.12, 0.12), { h, w: 0.8, tint: scale(c.hue, rng.range(0.9, 1.05)) }); }
      });
      const d = dir(0), x = spine[0][0] - Math.cos(d) * 4 * big, y = spine[0][1] - Math.sin(d) * 4 * big; c.s.prop('greatskull', x, y, d - Math.PI / 2, { k: big, tint: c.hue }); for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (c.s.has(Math.floor(x + u), Math.floor(y + v))) c.s.busy[cellOf(c.s, Math.floor(x + u), Math.floor(y + v))] = 1;
      c.s.mark('Skull', 'A whole crew could shelter in it', Math.max(2, Math.min(c.w - 2, x)), Math.max(2, Math.min(c.h - 2, y)));
    });
    const m = spine[Math.floor((from + to) / 2)]; named(c, m);
  },
  monolith(c) {
    const { rng } = c, at = spot(c, 6), r = rng.range(5, 8); c.much = 0.6; c.where = (x, y) => Math.hypot(x - at[0], y - at[1]) > r; lay(c, 'ash', rgb('#4a4650'), 0.25);
    const cr = rng.range(0, TAU); cracks(c, rgb('#8f7ad0'), 0.05 + c.gleam * 0.35, 0.28, 1);
    c.after.unshift(() => { put(c, 'slab', at[0], at[1], cr, { w: rng.range(1.5, 2.6), h: rng.range(5, 8.5) }, 2.6); ringed(c, at, r + 0.8, rng.int(6, 13), (x, y, a) => put(c, rng.pick(['pillar', 'brokenpillar', 'bones', 'brazier', 'tripod']), x, y, a, {}, 0.7)); });
    named(c, at);
  },
  gate(c) {
    const { rng } = c, at = spot(c, 7), flat = rng.chance(0.5), r = plaza(c, at, rng.int(13, 17), rng.int(11, 14)), m: P = [r.x + r.w / 2, r.y + r.h / 2];
    c.after.unshift(() => {
      inRoom(c, r, 'archgate', m[0], m[1], flat ? 0 : Math.PI / 2, { tint: c.hue });
      for (const e of [-4.5, 4.5]) { const [x, y] = flat ? [m[0] + e, m[1]] : [m[0], m[1] + e]; for (let b = -1; b <= 0; b++) for (let a = -1; a <= 0; a++) if (c.s.has(Math.floor(x + a), Math.floor(y + b))) c.s.busy[cellOf(c.s, Math.floor(x + a), Math.floor(y + b))] = 1; }
      const n = rng.int(2, 4); for (let i = 1; i <= n; i++) for (const e of [-1, 1]) for (const d of [-1, 1]) { const u = e * 3, v = d * (1.5 + i * 1.8); inRoom(c, r, rng.pick(['pillar', 'pillar', 'brokenpillar', 'sentinel']), Math.floor(m[0] + (flat ? u : v)) + 0.5, Math.floor(m[1] + (flat ? v : u)) + 0.5); }
      for (const l of c.s.lamps) if (l.kind === 'archgate') l.power = 0.5 + c.gleam * 0.7;
      c.s.mark(c.of.name, c.of.note, m[0], m[1]);
    });
    wisps(c, 5);
  },
  machine(c) {
    const { rng, t } = c, at = spot(c, 6); t.wet *= 0.4; lay(c, 'plating', scale(blend(c.hue, rgb('#56636b'), 0.86), 0.85), rng.range(0.4, 0.62)); cracks(c, c.hue, 0.25 + c.gleam * 0.5, 0.35, rng.int(1, 2));
    if (rng.chance(0.6)) t.drops = [{ points: [at, [at[0] + rng.range(-3, 3), at[1] + rng.range(-3, 3)]], width: rng.range(4, 6), glow: c.hue }];
    c.after.push(() => { for (let i = rng.int(10, 18); i > 0; i--) dropAt(c.s, rng.pick(['capacitor', 'capacitor', 'sentinel', 'pipes', 'vent', 'reactor', 'enginecore', 'tank']), { x: 1, y: 1, w: c.w - 4, h: c.h - 4 }, 30); for (let i = 0; i < 6; i++) c.s.prop('steam', rng.range(3, c.w - 3), rng.range(3, c.h - 3), 0, { k: rng.range(0.8, 1.5) }); });
    named(c, at);
  },
  faces(c) {
    const { rng, t } = c, flat = rng.chance(0.6), v = (flat ? c.h : c.w) * (rng.chance(0.5) ? rng.range(0.12, 0.2) : rng.range(0.8, 0.88)), top = v < (flat ? c.h : c.w) / 2, n = rng.int(2, 4), long = flat ? c.w : c.h, inn = top ? 7 : -7;
    t.heights = [{ points: across(c, flat, v + (top ? -3 : 3), 1.5), width: 14 }];
    const at = Array.from({ length: n }, (_, i): P => { const u = ((i + 0.5) / n) * long + rng.range(-1.5, 1.5); return flat ? [u, v + inn] : [v + inn, u]; });
    for (const p of at) t.flats.push([p[0], p[1], 4, 4]);
    // The way runs along their feet
    const foot = v + inn * 2.1, road = Array.from({ length: 6 }, (_, i): P => { const u = (i / 5) * (long + 6) - 3, q = foot + rng.range(-1.5, 1.5) + (top ? 1 : -1); return flat ? [u, q] : [q, u]; }); c.ways = [pathTo(road, 2)]; t.tracks.push(...c.ways); c.hub = road[rng.int(2, 3)]; c.off = (x, y) => Math.abs((flat ? y : x) - v - inn) < 5.5;
    c.after.unshift(() => at.forEach((p, i) => { if (offWays(c, p[0], p[1]) > 4) { put(c, 'greatface', p[0], p[1], (flat ? (top ? 0 : Math.PI) : top ? -Math.PI / 2 : Math.PI / 2) + rng.range(-0.08, 0.08), { k: Math.min(1.1, long / n / 9.5) * rng.range(0.9, 1.1), tint: scale(c.hue, rng.range(0.9, 1.1)) }, 2); c.s.mark(i ? ['', 'Second face', 'Third face', 'Fourth face'][i] : c.of.name, i ? 'No two of them look the same way' : c.of.note, p[0], p[1]); } }));
  },
  glyphs(c) {
    const { rng } = c, pale = c.hue, v = (c.t.veins = [] as NonNullable<Terrain['veins']>), at: P = [c.w / 2 + rng.range(-4, 4), c.h / 2 + rng.range(-3, 3)], R = Math.min(c.w, c.h) * 0.4, line = (points: P[], width = 0.6) => v.push({ points, width, color: pale, glow: 0 }); dry(c, 0.1); c.much = 0.25;
    const circle = (o: P, r: number, from = 0, long = TAU): P[] => Array.from({ length: Math.max(8, Math.round(r * 3)) + 1 }, (_, i, l = Math.max(8, Math.round(r * 3))): P => [o[0] + Math.cos(from + (i / l) * long) * r, o[1] + Math.sin(from + (i / l) * long) * r]);
    // Rings, stars, and spirals, put together as whoever dug them pleased
    c.off = (x, y) => Math.hypot(x - at[0], y - at[1]) < R + 1;
    const sides = rng.int(3, 8), off = rng.range(0, TAU), skip = rng.int(1, Math.max(1, Math.floor((sides - 1) / 2))), pts = Array.from({ length: sides }, (_, i): P => [at[0] + Math.cos(off + (i / sides) * TAU) * R, at[1] + Math.sin(off + (i / sides) * TAU) * R]);
    pts.forEach((p, i) => line([p, pts[(i + skip) % sides]], 0.7));
    if (rng.chance(0.7)) line(circle(at, R), 0.7); if (rng.chance(0.6)) line(circle(at, R * rng.range(0.3, 0.6)));
    if (rng.chance(0.5)) line(Array.from({ length: 40 }, (_, i): P => { const a = off + i * 0.42, r = (i / 39) * R * 0.55; return [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r]; }));
    for (const p of pts) { if (rng.chance(0.6)) line(circle(p, rng.range(1.2, 2.6))); if (rng.chance(0.4)) { const a = Math.atan2(p[1] - at[1], p[0] - at[0]); line([p, [p[0] + Math.cos(a) * 30, p[1] + Math.sin(a) * 30]], 0.7); } }
    c.after.push(() => { for (const p of pts) if (rng.chance(0.5)) put(c, rng.pick(['obelisk', 'pillar', 'brokenpillar', 'tripod']), p[0], p[1], 0, {}, 0.9); });
    named(c, at);
  },
  tether(c) {
    const { rng } = c, at = spot(c, 9), r = plaza(c, at, rng.int(17, 21), rng.int(15, 18), 'metal'), m: P = [r.x + Math.round(r.w / 2), r.y + Math.round(r.h / 2)];
    c.after.unshift(() => {
      c.s.prop('greatanchor', m[0], m[1], rng.range(0, 1), { tint: c.hue }); for (let y = -4; y < 4; y++) for (let x = -4; x < 4; x++) if (c.s.has(m[0] + x, m[1] + y)) c.s.busy[cellOf(c.s, m[0] + x, m[1] + y)] = 1;
      c.s.strew(r, ['container', 'container', 'truck', 'crate', 'lift', 'tank', 'terminal', 'pipes'], rng.int(9, 15)); c.s.along(r, 'floodlight', 4); c.s.mark(c.of.name, c.of.note, m[0], m[1]);
    });
  },
  maze(c) {
    const { rng, s, t } = c, wide = rng.int(2, 3), nx = Math.floor(rng.range(0.55, 0.74) * c.w / wide), ny = Math.floor(rng.range(0.6, 0.76) * c.h / wide), x0 = Math.round((c.w - nx * wide) * rng.range(0.3, 0.7)), y0 = Math.round((c.h - ny * wide) * rng.range(0.3, 0.7)), at = (x: number, y: number) => y * nx + x;
    dry(c, 0.3); t.flats.push([x0 + (nx * wide) / 2, y0 + (ny * wide) / 2, (nx * wide) / 2 + 1, (ny * wide) / 2 + 1]);
    const r = s.add({ x: x0, y: y0, w: nx * wide, h: ny * wide }, { name: 'Maze', note: 'The way back is not where it was', kind: 'yard', floor: 'ancient', open: 'none' }), open = new Set<string>(), seen = new Uint8Array(nx * ny), key = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;
    // Chambers first, then corridors that wind through whatever is left
    const halls = Array.from({ length: rng.int(2, 4) }, () => { const w = rng.int(2, 3), h = rng.int(2, 3); return { x: rng.int(0, nx - w), y: rng.int(0, ny - h), w, h }; });
    for (const h of halls) for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) { if (x > h.x) open.add(key(at(x, y), at(x - 1, y))); if (y > h.y) open.add(key(at(x, y), at(x, y - 1))); }
    const near = (i: number) => { const x = i % nx, y = Math.floor(i / nx); return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => x + a >= 0 && y + b >= 0 && x + a < nx && y + b < ny).map(([a, b]) => at(x + a, y + b)); };
    const todo = [rng.int(0, nx * ny - 1)]; seen[todo[0]] = 1;
    while (todo.length) { const i = todo[todo.length - 1], next = near(i).filter((j) => !seen[j]); if (!next.length) { todo.pop(); continue; } const j = rng.pick(next); open.add(key(i, j)); seen[j] = 1; todo.push(j); }
    for (let k = Math.round(nx * ny * 0.07); k > 0; k--) { const i = rng.int(0, nx * ny - 1); open.add(key(i, rng.pick(near(i)))); }
    const doors = new Set<string>(); while (doors.size < rng.int(2, 3)) doors.add(rng.pick([`0,${rng.int(0, ny - 1)},3`, `${nx - 1},${rng.int(0, ny - 1)},1`, `${rng.int(0, nx - 1)},0,0`, `${rng.int(0, nx - 1)},${ny - 1},2`]));
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) for (let k = 0; k < wide; k++) {
      const X = x0 + x * wide, Y = y0 + y * wide;
      if (y < ny && !(x > 0 && x < nx ? open.has(key(at(x, y), at(x - 1, y))) : doors.has(x ? `${nx - 1},${y},1` : `0,${y},3`))) s.setEdge(X, Y + k, true, EDGE.wall);
      if (x < nx && !(y > 0 && y < ny ? open.has(key(at(x, y), at(x, y - 1))) : doors.has(y ? `${x},${ny - 1},2` : `${x},0,0`))) s.setEdge(X + k, Y, false, EDGE.wall);
    }
    const heart = halls[0], m: P = [x0 + (heart.x + heart.w / 2) * wide, y0 + (heart.y + heart.h / 2) * wide], gate = [...doors][0].split(',').map(Number), g: P = [x0 + (gate[0] + 0.5) * wide, y0 + (gate[1] + 0.5) * wide], [ox, oy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][gate[2]], out: P = [g[0] + ox * (wide / 2 + 3), g[1] + oy * (wide / 2 + 3)];
    c.ways = [pathTo([[g[0] + ox * wide * 0.7, g[1] + oy * wide * 0.7], out, [ox ? (ox > 0 ? c.w + 3 : -3) : out[0] + rng.range(-9, 9), oy ? (oy > 0 ? c.h + 3 : -3) : out[1] + rng.range(-9, 9)]], 1.8)]; t.tracks.push(...c.ways); c.hub = out; c.ends.walls = wallsOf(c.set, 'ancient');
    c.after.unshift(() => { inRoom(c, r, rng.pick(['obelisk', 'altar', 'statue']), m[0], m[1]); halls.slice(1).forEach((q) => { const p: P = [x0 + (q.x + q.w / 2) * wide, y0 + (q.y + q.h / 2) * wide]; inRoom(c, r, rng.pick(['sentinel', 'sarcophagus', 'brazier', 'statue']), p[0], p[1]); s.mark('Chamber', 'Something was dragged through here', p[0], p[1]); }); for (let i = rng.int(8, 16); i > 0; i--) inRoom(c, r, rng.pick(['bones', 'rubble', 'lantern', 'scrap', 'brokenpillar']), rng.range(x0 + 1, x0 + nx * wide - 1), rng.range(y0 + 1, y0 + ny * wide - 1), rng.range(0, 6), { k: 0.7 }); for (let i = 0; i < 9; i++) s.lamps.push({ x: rng.range(x0, x0 + nx * wide), y: rng.range(y0, y0 + ny * wide), r: 5, color: c.hue, power: 0.15 + c.gleam * 0.4 }); s.mark(c.of.name, c.of.note, m[0], m[1]); s.mark('Way in', 'Open, for now', g[0], g[1]); });
  },
  necropolis(c) {
    const { rng, s, t } = c, plots = new Plots(s, c.ways, c.hub, [], [], rawLand(t, lieAt)), kin: Room[][] = []; dry(c, 0.35); c.much = 0.35; c.ends.walls = wallsOf(c.set, 'ancient');
    for (let i = 0, miss = 0; kin.length < rng.int(14, 20) && miss < 8 && i < 40; i++) { const great = !i, p = great ? 11 : rng.int(4, 6), q = great ? 9 : rng.int(4, 5), b = plots.find(p, q, { back: 1.6, far: 16, gap: 2, center: great ? 0.4 : 0.04, loose: 8 }); if (!b) { miss++; continue; } const r = house(s, b, great ? [['Great tomb', 'The door was made to be shut from inside'], ['Offering room']] : [['Tomb', '']], b.side, false); r.forEach((o) => Object.assign(o, { kind: 'grave chamber', floor: 'ancient' })); front(s, r, b.side); kin.push(r); t.flats.push([b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 1, b.h / 2 + 1]); }
    c.after.unshift(() => { kin.forEach((r, i) => { s.middle(r[0], 'sarcophagus', (r[0].w > r[0].h ? 1 : 0) as Side) || s.middle(r[0], 'altar'); if (!i) { s.along(r[0], 'pillar', 6); s.along(r[1], 'brazier', 2); s.mark(c.of.name, c.of.note, r[0].x + r[0].w / 2, r[0].y + r[0].h / 2); } else if (rng.chance(0.35)) s.mark(rng.pick(['Opened tomb', 'Sealed tomb', 'Family tomb']), 'The name has been cut away', r[0].x + r[0].w / 2, r[0].y + r[0].h / 2); }); for (let i = 0; i < 60; i++) put(c, rng.pick(['grave', 'grave', 'statue', 'brokenpillar', 'brazier', 'pillar']), rng.range(1, c.w - 1), rng.range(1, c.h - 1), rng.range(-0.1, 0.1), {}, 1.1); });
  },
  ringfall(c) {
    const { rng, t } = c, at = spot(c, 7), r = rng.range(14, 24), a0 = rng.range(0, TAU), o: P = [at[0] - Math.cos(a0) * r, at[1] - Math.sin(a0) * r], n = rng.int(3, 5);
    for (let i = 0; i < n; i++) t.craters.push({ x: at[0] + rng.range(-12, 12), y: at[1] + rng.range(-9, 9), r: rng.range(1.5, 4), burnt: true }); t.wet *= 0.5; t.hills *= 0.6;
    // One arc of it, broken where it struck
    c.after.unshift(() => { for (let i = 0; i < n; i++) { const h = rng.range(6, 11), a = a0 + ((i - (n - 1) / 2) * 11.5) / r, x = o[0] + Math.cos(a) * r, y = o[1] + Math.sin(a) * r; if (offWays(c, x, y) > 4) put(c, 'ringpiece', x + rng.range(-1, 1), y + rng.range(-1, 1), a + rng.range(-0.2, 0.2), { h, w: 3 }, 2.4); } for (let i = 0; i < 30; i++) { const a = rng.range(0, TAU), d = rng.range(3, 18); put(c, rng.pick(['hullplate', 'scrap', 'wreckengine', 'hullplate', 'strut']), at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d, a, { k: rng.range(0.6, 1.1) }, 1); } });
    named(c, at);
  },
  shards(c) {
    const { rng, t } = c, n = rng.int(4, 8), drift = rng.range(0, TAU), at = Array.from({ length: n }, () => spot(c, 3.5, 0.06)); t.wet *= 0.6;
    at.forEach((p) => { const r = rng.range(2, 4.4); t.craters.push({ x: p[0], y: p[1], r, burnt: true }); t.tracks.push({ kind: 'trench', width: r * 0.8, points: [p, [p[0] + Math.cos(drift) * r * 2.4, p[1] + Math.sin(drift) * r * 2.4]] }); });
    for (let i = 0; i < 12; i++) t.craters.push({ x: rng.range(0, c.w), y: rng.range(0, c.h), r: rng.range(0.5, 1.4), burnt: rng.chance(0.5) });
    c.after.unshift(() => at.forEach((p) => { c.s.prop('asteroid', p[0], p[1], rng.range(0, 6), { k: rng.range(0.4, 0.85), tint: scale(c.hue, 0.8) }); if (rng.chance(0.4)) { c.s.prop('fire', p[0] + 1.6, p[1] + 1); c.s.prop('steam', p[0] + 1.6, p[1] + 1); } for (let i = 0; i < 4; i++) { const a = rng.range(0, TAU); put(c, 'orepile', p[0] + Math.cos(a) * 5, p[1] + Math.sin(a) * 5, a, { k: 0.7 }, 0.9); } }));
    named(c, at[0]);
  },
  mirrors(c) {
    const { rng, t } = c, at = spot(c, 6), a = rng.range(0, TAU), line = wander(rng, [at[0] - Math.cos(a) * 26, at[1] - Math.sin(a) * 26], a, 52, 0.15, 5);
    // The spot of light burns a stripe wherever it wanders
    for (const p of line) t.scorch.push({ x: p[0], y: p[1], r: rng.range(3, 4.6) }); lay(c, 'glass', rgb('#8fa894'), 0.2);
    c.after.push(() => { for (let i = rng.int(7, 12); i > 0; i--) put(c, 'mirrorshard', rng.range(2, c.w - 2), rng.range(2, c.h - 2), rng.range(0, 6), { k: rng.range(0.6, 1.4) }, 1.5); c.s.lamps.push({ x: at[0], y: at[1], r: 11, color: rgb('#fff0c0'), power: 1.6 }); });
    named(c, at);
  },
  storm(c) {
    const { rng, t } = c, at = spot(c, 5), a = rng.range(0, TAU); t.wet *= 0.7; t.hills *= 0.5; c.much = 0.75; t.flats.push([at[0], at[1], 10, 8]);
    for (let i = rng.int(5, 9); i > 0; i--) t.scorch.push({ x: rng.range(2, c.w - 2), y: rng.range(2, c.h - 2), r: rng.range(1, 2.4) });
    // Collectors in rows across the wind, and everything else lying the way it blew
    c.after.push(() => { const n = rng.int(2, 3), m = rng.int(3, 5); for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const u = (i - (m - 1) / 2) * 5, v = (j - (n - 1) / 2) * 5.5; if (rng.chance(0.85)) put(c, rng.pick(['mast', 'turbine', 'mast', 'collector']), at[0] + Math.cos(a) * u - Math.sin(a) * v, at[1] + Math.sin(a) * u + Math.cos(a) * v, a, {}, 1.4); } for (let i = 0; i < 26; i++) put(c, rng.pick(['log', 'log', 'scrap', 'hullplate']), rng.range(1, c.w - 1), rng.range(1, c.h - 1), a + rng.range(-0.25, 0.25), { k: rng.range(0.7, 1.2) }, 1); });
    named(c, at);
  },
  twilight(c) {
    const { rng } = c, a = rng.range(0, TAU), n: P = [Math.cos(a), Math.sin(a)], m: P = [c.w / 2, c.h / 2], off = 7; c.t.wet *= 0.6;
    lay(c, 'snow', rgb('#dfe9f0'), 1, [m[0] + n[0] * off, m[1] + n[1] * off, n[0], n[1]]); lay(c, 'cracked', rgb('#b0744a'), 1, [m[0] - n[0] * off, m[1] - n[1] * off, -n[0], -n[1]]);
    c.where = (x, y) => Math.abs((x - m[0]) * n[0] + (y - m[1]) * n[1]) < 10 || rng.chance(0.25);
    c.after.push(() => { for (let i = 0; i < 60; i++) { const x = rng.range(1, c.w - 1), y = rng.range(1, c.h - 1), d = (x - m[0]) * n[0] + (y - m[1]) * n[1]; if (d > 9) put(c, rng.pick(['icespire', 'boulder', 'rocks']), x, y, 0, { k: rng.range(0.6, 1.2) }, 1.2); else if (d < -9) put(c, rng.pick(['solar', 'solar', 'rocks', 'deadtree']), x, y, a + Math.PI / 2, {}, 1.4); } });
    named(c, m);
  },
  volcano(c) {
    const { rng, t } = c, at = spot(c, 8); t.wet = 0; lay(c, 'ash', rgb('#5a5552'), 0.95); t.heights = [{ points: Array.from({ length: 9 }, (_, i): P => { const a = 0.5 + (i / 8) * 5.3; return [at[0] + Math.cos(a) * 6.5, at[1] + Math.sin(a) * 6]; }), width: 5 }]; t.veins = [];
    t.pools = [{ x: at[0], y: at[1], r: rng.range(2.6, 3.6), color: rgb('#ff8a2a'), rim: rgb('#33251f'), glow: 1.1 }];
    for (let i = rng.int(1, 3); i > 0; i--) t.veins.push({ points: wander(rng, [at[0] + 3, at[1] + rng.range(-1, 1)], rng.range(-0.9, 0.9), rng.range(18, 32), 0.4, 4), width: rng.range(1.7, 2.8), color: rgb('#ff7a24'), glow: 1 });
    c.after.push(() => { c.s.lamps.push({ x: at[0], y: at[1], r: 12, color: rgb('#ff8a3a'), power: 1.5 }); for (let i = 0; i < 12; i++) dropAt(c.s, rng.pick(['vent', 'boulder', 'deadtree', 'deadtree']), { x: 1, y: 1, w: c.w - 3, h: c.h - 3 }); }); c.much = 0.3;
    named(c, at);
  },
  drowned(c) {
    const { rng, s, t } = c, plots = new Plots(s, c.ways, c.hub, [], [], rawLand(t, lieAt)), at: Room[][] = [];
    for (let i = 0; i < rng.int(6, 10); i++) { const plan = rng.pick([[c.of.form === 'buried' ? ['Buried house', 'The door only opens inward'] : ['Flooded house', 'The table floated up to the ceiling'], ['Kitchen']], [['Empty store']], [['Bunk room'], ['Workshop']]] as Named[][]), z = sizeFor(rng, plan), b = plots.find(z.p, z.q, { back: 2, far: 12, gap: 2, center: 0.08, loose: 5 }); if (!b) continue; const r = house(s, b, plan, b.side, z.wing), [dx, dy] = front(s, r, b.side), way = plots.path(dx, dy, b.side); if (way) t.tracks.push({ kind: 'path', width: 1.6, points: way }); at.push(r); }
    const ash = c.of.form === 'buried';
    t.hills *= 0.5;
    if (ash) { t.wet = 0; c.much = 0.25; lay(c, 'dunes', c.hue, 0.8); lay(c, 'ash', scale(c.hue, 0.9), 0.6); } else t.wet = 0.62 / Math.max(0.1, LANDS[t.biome].wet);
    c.after.push(() => { for (let i = 0; i < 24; i++) { const x = rng.range(1, c.w - 1), y = rng.range(1, c.h - 1); if (!s.roomAt(Math.floor(x), Math.floor(y))) s.prop(rng.pick(ash ? ['scrap', 'rubble', 'deadtree', 'bones'] : ['scrap', 'log', 'crate', 'kelp', 'barrel']), x, y, rng.range(0, 6), { k: 0.8 }); } if (at[0]) s.mark(c.of.name, c.of.note, at[0][0].x + 2, at[0][0].y + 2); });
  },
  buried(c) { FORMS.drowned(c); },
  parched(c) {
    const { rng } = c, at = spot(c, 6); dry(c, 0.6); lay(c, 'cracked', rgb('#b58f62'), 0.95); c.much = 0.3; cracks(c, rgb('#4a3423'), 0, 0.5, rng.int(1, 2));
    c.after.push(() => { put(c, 'boat', at[0], at[1], rng.range(0, 6), {}, 2.4); for (let i = 0; i < 20; i++) put(c, rng.pick(['deadtree', 'bones', 'bones', 'boat', 'ribs']), rng.range(2, c.w - 2), rng.range(2, c.h - 2), rng.range(0, 6), { k: rng.range(0.7, 1) }, 2); }); named(c, at);
  },
  frozen(c) {
    const { rng } = c, at = spot(c, 5); lay(c, 'snow', rgb('#e6eff5'), 1); lay(c, 'glass', rgb('#b4d4e4'), 0.35); c.much = 0.7;
    c.t.heights = [{ points: across(c, rng.chance(0.5), Math.min(c.w, c.h) * rng.range(0.1, 0.25), 2), width: 9, color: rgb('#b8d8e8') }];
    c.after.push(() => { for (let i = 0; i < 40; i++) put(c, rng.pick(['icespire', 'icespire', 'snowbank', 'boulder']), rng.range(1, c.w - 1), rng.range(1, c.h - 1), rng.range(0, 6), { k: rng.range(0.7, 1.6) }, 1.4); for (let i = 0; i < 3; i++) dropAt(c.s, rng.pick(['truck', 'hut', 'rover']), { x: 2, y: 2, w: c.w - 7, h: c.h - 7 }); }); named(c, at);
  },
};

const DECK: Partial<Record<Form, Named>> = { storm: ['Collector deck', 'Every mast hums a different note'], crystals: ['Sorting deck', 'Diamonds by the shovel, and nobody looks up'], cracks: ['Discharge deck', 'Nobody touches the rail'] };
/** What was built to use the wonder of a world without ground. */
function aloft(set: Setting, of: Wonder): Scene {
  const T: Town = { shops: [], crossing: false, tone: 'plain', stalls: 0 }, rng = new PRNG(hashString(`${set.seed}|crew`)), all: Named[][] = [[['Pressure control room'], ['Office']], [['Dive drone garage']], [['Crew bunks'], ['Galley']], [['Machine workshop'], ['Store']], [['Field laboratory'], ['Specimen store']], [['Reactor plant generator']]];
  const s = decks(set, T, rng.pick(['outpost', 'village'] as const), { heart: DECK[of.form] ?? ['Loading deck', 'Everything here came up on a cable'], plans: rng.shuffle(all).slice(0, rng.int(3, 6)), kelp: 0 });
  const open = s.rooms.find((r) => r.open);
  s.lamps.push(...Array.from({ length: 6 }, () => ({ x: rng.range(4, s.w - 4), y: rng.range(4, s.h - 4), r: 9, color: of.hue, power: 0.1 + gleamOf(set) * 0.6 })));
  if (open) for (let i = 0, n = 0; i < 300 && n < 14; i++) { const x = rng.int(1, s.w - 3), y = rng.int(1, s.h - 3); if ([[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [2, 0], [0, 2]].some(([a, b]) => s.cells[cellOf(s, x + a, y + b)] !== open.id || s.props.some((p) => Math.hypot(p.x - x - a, p.y - y - b) < 1.6))) continue; const kind = rng.pick(['collector', 'collector', 'capacitor', 'mast']); s.props.push({ kind, x: x + 0.5, y: y + 0.5, turn: 0, k: 1, seed: rng.int(1, 9999), tint: of.hue }); n++; }
  s.spots.unshift({ name: of.name, note: of.note, x: s.w / 2, y: s.h / 2 });
  return s;
}

/** The place a world is known for, shaped anew for every world that has one. */
export function wonderMap(set: Setting, of: Wonder): Scene {
  if ((set.land!.biome === 'GasGiant' || set.land!.biome === 'IceGiant') && of.form !== 'cloudreef') return aloft(set, of);
  const land = of.form === 'cloudreef' ? { ...set, land: { ...set.land!, biome: 'Relic' as const, airless: false } } : urban(set) ? { ...set, land: { ...set.land!, biome: 'Relic' as const, city: false, base: undefined, deep: undefined } } : set;
  const first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(46, 58), h = first.int(36, 44), s = begin(land, w, h), { rng } = s, t = s.terrain!, home = homeHere(land);
  s.sealed = home === 'sealed';
  const own = of.form === 'rift' || of.form === 'falls' || of.form === 'wall' || of.form === 'bowl' || of.form === 'maze' || of.form === 'isles' || of.form === 'faces' || of.form === 'cloudreef', net = network(rng, w, h, { planned: false, branches: rng.chance(0.3) ? 1 : 0, kind: 'path', width: rng.range(1.7, 2.4) });
  const c: Ctx = { s, set: land, t, rng, w, h, hue: of.hue, gleam: gleamOf(set), of, ways: own ? [] : net.ways, hub: net.hub, after: [], where: null, much: 0.9, ends: {}, busy: [], off: null };
  // In a city without end, the one place nobody was allowed to build on is paved all the same
  if (land !== set && of.form !== 'cloudreef') { lay(c, 'paved', rgb('#767c84'), 0.72); t.wet *= 0.4; t.hills *= 0.4; c.much = 0.4; }
  // Some ways end here; most wonders are not on the way to anywhere
  if (!own && rng.chance(0.5)) { const k = c.ways[0].points, i = k.reduce((b, p, j) => (Math.hypot(p[0] - c.hub[0], p[1] - c.hub[1]) < Math.hypot(k[b][0] - c.hub[0], k[b][1] - c.hub[1]) ? j : b), 0); if (i > 1 && c.ways.length === 1) k.splice(i + 1); }
  if (!own) t.tracks.push(...c.ways);
  FORMS[of.form](c);
  if (c.off?.(...c.hub)) { const at = c.ways.flatMap((k) => k.points.slice(1).flatMap((q, i) => [0.2, 0.4, 0.6, 0.8, 1].map((f): P => [k.points[i][0] + (q[0] - k.points[i][0]) * f, k.points[i][1] + (q[1] - k.points[i][1]) * f]))).filter(([x, y]) => x > 5 && y > 5 && x < w - 5 && y < h - 5 && !c.off!(x, y)); if (at.length) c.hub = rng.pick(at); }
  const camp = CAMPS[of.who], built: Room[][] = [], doors: [number, number, Side][] = [];
  if (camp.about.length) t.flats.push([c.hub[0], c.hub[1], 5, 4]);
  if (camp.plans.length) {
    const plots = new Plots(s, c.ways, c.hub, [], [], (x, y) => {
      const l = lieAt(t, x, y);
      return (l.drop > 0.02 || l.away > -1.2 || c.off?.(x, y) || t.pools?.some((k) => Math.hypot(x - k.x, y - k.y) < k.r * 1.8) || t.veins?.some((k) => away([{ kind: 'path', width: 1, points: k.points }], x, y) < k.width / 2 + 0.7) ? 9 : 0) + (l.deep > -0.25 ? 1 : 0) + (l.crag > 0.25 ? 1 : 0);
    });
    for (const r of s.rooms) plots.taken.push({ x: r.x, y: r.y, w: r.w, h: r.h });
    for (const b of c.busy) plots.taken.push({ x: Math.floor(b.at[0] - b.r), y: Math.floor(b.at[1] - b.r), w: Math.ceil(b.r * 2), h: Math.ceil(b.r * 2) });
    for (const plan of rng.shuffle([...camp.plans]).slice(0, rng.int(1, camp.plans.length))) {
      const z = sizeFor(rng, plan, 0.35), b = plots.find(z.p, z.q, { back: rng.range(1.3, 3), far: 11, gap: s.sealed ? 4 : 2, center: 0.15, loose: 4 });
      if (!b) continue;
      const rooms = house(s, b, plan, b.side, z.wing); built.push(rooms); doors.push([...front(s, rooms, b.side), b.side]); t.flats.push([b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 1, b.h / 2 + 1]);
    }
    for (const [x, y, side] of doors) { const p = plots.path(x, y, side); if (p) t.tracks.push({ kind: 'path', width: 1.3, points: p }); }
  }
  s.connect(0); s.wallUp(); windows(s, 0.4);
  furnish(s, (r) => !r.open && r.kind !== 'bridge' && r.kind !== 'grave chamber');
  for (const f of c.after) f();
  // Whoever is here keeps to the way in
  const box = { x: Math.max(1, Math.round(c.hub[0] - 9)), y: Math.max(1, Math.round(c.hub[1] - 7)), w: 18, h: 14 };
  box.w = Math.min(box.w, w - box.x - 1); box.h = Math.min(box.h, h - box.y - 1);
  const kept = s.keep.slice();
  if (c.off) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (c.off(x + 0.5, y + 0.5)) s.keep[cellOf(s, x, y)] = 1;
  for (const k of camp.about) dropAt(s, k, box, 40, undefined, 0.6);
  s.keep.set(kept);
  if (camp.spot[0]) s.mark(...camp.spot, c.hub[0], c.hub[1]);
  for (const r of built) s.mark(r[0].name, r[0].note, r[0].x + r[0].w / 2, r[0].y + r[0].h / 2);
  if (!built.length) s.sealed = false;
  if (c.much > 0) nature(s, c.much, c.where ?? undefined);
  return end(land, s, { walls: wallsOf(land, 'poor'), ...c.ends });
}
