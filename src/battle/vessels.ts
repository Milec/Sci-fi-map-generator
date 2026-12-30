import { hashString, PRNG } from '../sim/prng';
import type { ShipRole } from '../render/shipDesign';
import { hullWidth, shipForm, type ShipForm } from '../render/shipForm';
import { furnish } from './furnish';
import { hide, roomSpec } from './plans';
import { fitOut, type Deck, type Fit } from './decks';
import { broad, needs } from './rooms';
import { EDGE, type Hull, type Room, type Scene } from './scene';
import { airOf, lookOf, spaceOf, terrainOf, wallsOf, urban, type Setting } from './setting';
import { lots, tower } from './urban';
import { nature } from './nature';
import { Site, type Corners, type Side } from './site';
import { baked, bar, blend, both, curved, join, poly, rect, rgb, rough, scale, type Shape } from './tile';

/** Ships: hulls with rooms cut out of them. */

interface Laid { hull: Hull; locks: Room[]; rooms: Room[]; long: number; half: number; form: ShipForm; /** Where a point of the form lies on the map */ at: (t: number, w: number) => [number, number] }

const formOf = (set: Setting, role: ShipRole) => shipForm(set.style, role, set.yard ?? set.seed);
/** How far wings and pods stand out on a map: less than in the picture, where no one has to walk past them. */
const SPREAD = 0.62;
/** Room for a ship and all that sticks out of it. */
function around(form: ShipForm, long: number, half: number) {
  const fore = Math.ceil(-form.reach.bow * long) + 2, side = Math.ceil(half * (1 + (form.reach.side - 1) * SPREAD)) + 2;
  return { x0: fore, w: fore + long + Math.ceil((form.reach.stern - 1) * long) + 7, h: side * 2 };
}

/** Lays out a ship lengthwise with its nose to the left. `keep` cuts it off after that share of its length. */
function layShip(s: Site, x0: number, mid: number, long: number, half: number, form: ShipForm, fit: Fit, more: { keep?: number; /** Folds wings away on the side of another ship */ folded?: -1 | 1; down?: boolean } = {}): Laid {
  const { rng } = s, style = s.look.style, raw = form.hull, wide = Math.max(...raw.map(([, w]) => w)), keep = more.keep ?? 1;
  // Fuller than on paper, so that the rooms inside are of use
  const line = raw.map(([t, w]) => [t, Math.max(w / wide, t > 0.1 && t < 0.97 ? 0.62 : t > 0.03 ? 0.42 : 0.2)] as [number, number]);
  const widthAt = (x: number) => half * hullWidth(line, (x - x0) / long);
  const least = (a: number, b: number) => { let m = 99; for (let x = a; x <= b; x += 0.25) m = Math.min(m, widthAt(x)); return m; };
  const pts: [number, number][] = [...line.map(([t, w]) => [x0 + t * long, mid - w * half] as [number, number]), ...[...line].reverse().map(([t, w]) => [x0 + t * long, mid + w * half] as [number, number])];
  let body: Shape = poly(form.curve ? curved(pts, 2) : pts, style === 'machined' ? 0.12 : 0.22);
  const end = x0 + long * keep;
  if (keep < 1) body = both(body, rough(rect(end - 60, mid, 120, 80), 1.1, 1.4, rng.int(1, 999)));
  const rooms: Room[] = [], locks: Room[] = [], own = new PRNG(fit.seed);
  const add = (x: number, y: number, w: number, h: number, name: string, cut?: Corners, front?: Side, out: 'port' | 'star' | 'both' | 'in' = 'both') => { if (x + w > end - 0.5) w = Math.floor(end - 0.5 - x); if (w < 2 || h < 2) return null; const r = s.add({ x, y, w, h }, { ...roomSpec(name), cut, front }); rooms.push(r); if (!cut && out !== 'in') swell(r, out); return r; };
  /** Pushes the outer walls of a room out towards the hull, one step per stretch, where it is wider there. */
  const swell = (r: Room, out: 'port' | 'star' | 'both') => {
    for (const up of [true, false]) {
      if (out !== 'both' && up !== (out === 'port')) continue;
      const now = up ? mid - r.y : r.y + r.h - mid, wide = Array.from({ length: r.w }, (_, i) => Math.max(0, Math.floor(Math.min(widthAt(r.x + i), widthAt(r.x + i + 1)) - 1.05) - now));
      // Best single notch: columns i..j pushed out by d
      let best = { i: 0, j: 0, d: 0, area: 0 };
      for (let i = 0; i < r.w - 1; i++) for (let j = i + 2; j <= r.w; j++) { if (i === 1 || j === r.w - 1) continue; const d = Math.min(...wide.slice(i, j)); if (d * (j - i) > best.area) best = { i, j, d, area: d * (j - i) }; }
      if (!best.d) continue;
      for (let x = r.x + best.i; x < r.x + best.j; x++) for (let k = 1; k <= best.d; k++) { const y = up ? mid - now - k : mid + now + k - 1; if (s.has(x, y) && !s.roomAt(x, y)) s.cells[y * s.w + x] = r.id; }
      if (up) { r.y -= best.d; r.h += best.d; } else r.h += best.d;
    }
  };
  // The nose, as far forward as it is wide enough, with its corners cut back along the bow
  let x = Math.ceil(x0 + 1);
  while (widthAt(x) < 2.4 || widthAt(x + 2) < 3.4) x++;
  const nose = fit.noseLong, nh = Math.max(2, Math.min(5, Math.floor(least(x + 2, x + nose) - 0.9))), bevel = nh > 2 ? Math.max(1, Math.min(2, nh - 1, Math.ceil(nh - (widthAt(x) - 0.9)))) : 0;
  add(x, mid - nh, nose, nh * 2, fit.nose, bevel ? [bevel, 0, 0, bevel] : undefined, 3);
  // Glass across the bow, ahead of the bridge
  const front = x - 0.12, glassed = Math.min(1.7, x - x0 - 0.75), across = (at: number) => Math.min(nh * 0.86 - bevel * 0.6, widthAt(at) - 0.75);
  x += nose;
  const aft = fit.sternLong, sternAt = Math.floor(x0 + long - 1.4) - aft, hall = keep < 1 ? Math.min(sternAt, Math.floor(end - 0.5)) : sternAt;
  const pass = (from: number, y: number, w: number) => { if (w > 0) s.add({ x: from, y, w, h: 2 }, { name: '', kind: 'hall', floor: 'metal', hall: true }); };
  /** Compartments one behind the other, from the passage out to the hull or as deep as told. */
  const row = (names: string[], from: number, to: number, edge: number, up: boolean, deep?: number, cross?: number): void => {
    if (cross) {
      // Compartments stop short on both sides of a passage that runs from hull to hull
      const k = Math.max(1, Math.min(names.length - 1, Math.round(names.length * cross))), at = Math.max(from + k * 3, Math.min(to - 2 - (names.length - k) * 3, Math.round(from + (to - from) * cross)));
      if (names.length > 1 && at < end - 3) {
        const out = deep ?? Math.min(8, Math.floor(least(at, at + 2) - 0.8) - (up ? mid - edge : edge - mid));
        s.add({ x: at, y: up ? edge - out : edge, w: 2, h: out }, { name: '', kind: 'hall', floor: 'metal', hall: true });
        row(names.slice(0, k), from, at, edge, up, deep); row(names.slice(k), at + 2, to, edge, up, deep);
        return;
      }
    }
    // A short hull leaves out what can best be spared
    while (names.length > 1 && (to - from) < (names.every((n) => VITAL.test(n)) ? names.length * 3 : lengthFor(names))) { const spare = [(n: string) => /shop|store|archive|class/i.test(n), (n: string) => /laundry|office|sensor|signals|brig/i.test(n), (n: string) => !VITAL.test(n), () => true].map((may) => names.findIndex(may)).find((i) => i >= 0)!; names = names.filter((_, i) => i !== spare); }
    const share = names.map((n) => (lengthFor(names) <= to - from ? needs(n) : broad(n) - 2.6) * own.range(0.9, 1.12)), sum = share.reduce((a, b) => a + b, 0);
    // Each has at least what it needs, if that can be had, and what is left over goes by use
    const base = lengthFor(names) <= to - from ? names.map(broad) : names.map(() => 3), over = to - from - base.reduce((a, b) => a + b, 0);
    let x = from, run = 0;
    names.forEach((name, i) => {
      run += base[i] + (over * share[i]) / sum;
      const to2 = i === names.length - 1 ? to : Math.max(x + 3, Math.min(to - 3 * (names.length - 1 - i), Math.round(from + run))), w = to2 - x, out = deep ?? Math.min(8, Math.floor(least(x, to2) - 0.8) - (up ? mid - edge : edge - mid));
      if (w >= 2 && out >= 2 && x < end - 1) {
        const y = up ? edge - out : edge, to = deep ? 'in' : up ? 'port' : 'star';
        if (/airlock/i.test(name)) {
          // The lock itself is small, with stores for suits beside it
          const lw = w < 5 ? w : 3, r = add(x, y, lw, out, name, undefined, up ? 0 : 2, to);
          if (r) locks.push(r);
          if (w - lw >= 2) add(x + lw, y, w - lw, out, 'Suit stores', undefined, undefined, to);
        } else add(x, y, w, out, name, undefined, /battery|gun|pods/i.test(name) ? (up ? 0 : 2) : /torpedo/i.test(name) ? 3 : undefined, to);
      }
      x = to2;
    });
  };
  /** Lays the stretches between two points along the hull. */
  const lay = (list: Fit['stretches'], x: number, stop: number) => {
    // Each gets its share of the length, and never less than its compartments need side by side
    const lengthOf = (b: Fit['stretches'][number]) => (b.full !== undefined ? 5 : Math.max(lengthFor(b.port) + 3 * Math.ceil(b.mid.length / 2), lengthFor(b.star) + 3 * Math.floor(b.mid.length / 2)) + (b.cross ? 2 : 0));
    // Where there is not enough for all of them, rooms from side to side that can be spared are the first to go
    while (list.reduce((n, b) => n + lengthOf(b), 0) > stop - x) { const i = list.findIndex((b) => b.full !== undefined && !VITAL.test(b.full) && !/hold|hangar/i.test(b.full)); if (i < 0 || list.length < 2) break; list = list.filter((_, k) => k !== i); }
    const need = list.map(lengthOf), short = new Set<number>();
    const part = (i: number) => { const rest = list.reduce((n, b, k) => n + (short.has(k) ? 0 : b.weight), 0), left = stop - x - [...short].reduce((n, k) => n + need[k], 0); return short.has(i) ? need[i] : (left * list[i].weight) / rest; };
    if (need.reduce((a, b) => a + b, 0) <= stop - x) for (let again = true; again; ) { again = false; list.forEach((_, i) => { if (!short.has(i) && part(i) < need[i]) { short.add(i); again = true; } }); }
    let from = x, sum = 0;
    list.forEach((b, i) => {
      sum += part(i);
      const to = i === list.length - 1 ? stop : Math.round(x + sum), deep = Math.max(3, Math.min(9, Math.floor(least(from, to) - 0.8))), w = Math.min(to - from, hall - from);
      if (from < end - 1 && to > from) {
        if (b.full !== undefined) add(from, mid - deep, to - from, deep * 2, b.full);
        else if (fit.twin && b.mid.length && deep >= 6 && nh > 2) {
          pass(from, mid - 4, w); pass(from, mid + 2, w);
          row(b.mid, from, to, mid - 2, false, 4); row(b.port, from, to, mid - 4, true, undefined, b.cross); row(b.star, from, to, mid + 4, false, undefined, b.cross);
        } else {
          const far = Math.max(0, Math.min(nh - 1, deep - 4)), lane = Math.max(-far, Math.min(far, fit.lane));
          pass(from, mid + lane - 1, w);
          const more = b.mid.map((n, k) => [n, k % 2] as const);
          const port = [...b.port, ...more.filter(([, k]) => !k).map(([n]) => n)], star = [...b.star, ...more.filter(([, k]) => k).map(([n]) => n)], most = to - from - (b.cross ? 2 : 0);
          for (const [full, spare] of [[port, star], [star, port]]) while (lengthFor(full) > most && lengthFor(spare) + 3 <= most) { const i = full.map((n) => !/port|starboard|airlock/i.test(n)).lastIndexOf(true); if (i < 0) break; spare.push(...full.splice(i, 1)); }
          row(port, from, to, mid + lane - 1, true, undefined, b.cross); row(star, from, to, mid + lane + 1, false, undefined, b.cross);
        }
      }
      from = to;
    });
  };
  if (fit.lobby) {
    // Lifts and ladders come up in the same place on every deck
    const at = Math.round(x0 + long * fit.lobby) - 2, deep = Math.max(3, Math.min(6, Math.floor(least(at, at + 4) - 0.8)));
    lay(fit.stretches.filter((b) => !b.after), x, at);
    s.add({ x: at, y: mid - deep, w: 4, h: deep * 2 }, { ...roomSpec('Lift lobby', 'Lift and ladder to the decks above and below'), hall: true });
    lay(fit.stretches.filter((b) => b.after), at + 4, sternAt);
  } else lay(fit.stretches, x, sternAt);
  if (sternAt < end - 3) { const d = Math.max(3, Math.min(7, Math.floor(least(sternAt, sternAt + aft - 1) - 0.8))); add(sternAt, mid - d, aft, d * 2, fit.stern, undefined, /engine|drive|hangar/i.test(fit.stern) ? 1 : undefined); }
  const plate = scale(style === 'grown' ? blend(s.look.metal, s.look.tint, 0.3) : s.look.metal, 0.62 + form.shade * 0.2);
  const at = (t: number, w: number): [number, number] => { const a = Math.abs(w), side = w < 0 ? -1 : 1, out = a <= 1 ? a : 1 + (a - 1) * (more.folded === side ? 0.16 : SPREAD); return [x0 + t * long, mid + side * out * half]; };
  const drawn = (p: [number, number][], r = 0.06) => { const q = p.map(([t, w]) => at(t, w)); return poly(q, r); }, torn = (a: Shape) => (keep < 1 ? both(a, rough(rect(end - 60, mid, 120, 80), 1.1, 1.4, rng.int(1, 999))) : a);
  const hull: Hull = {
    shape: baked(body), colors: { plate, trim: s.look.tint }, style, organic: style === 'grown',
    parts: form.parts.map((p) => {
      const q = p.points.map(([t, w]) => at(t, w)), shape = p.curve ? baked(torn(poly(curved(q, 2), 0.05))) : torn(poly(q, 0.06));
      const c = p.cargo === undefined ? blend(scale(plate, p.tone), s.look.tint, p.tint) : p.cargo ? CRATES[p.cargo - 1] : s.look.tint;
      return { shape, color: c, z: (more.down ? 0.5 : 1.55) * Math.min(1.08, 0.35 + p.level * 0.65), cargo: p.cargo !== undefined };
    }),
    livery: form.livery.map((p) => torn(drawn(p))), canopy: glassed > 0.35 && across(front - glassed) > 0.3 ? poly([[front, mid - across(front)], [front - glassed, mid - across(front - glassed) * 0.8], [front - glassed, mid + across(front - glassed) * 0.8], [front, mid + across(front)]], 0.04) : undefined,
    glows: more.down ? [] : form.glows.map((g) => join(...g.slice(1).map((b, i) => { const [u, v] = [at(...g[i]), at(...b)]; return bar(u[0], u[1], v[0], v[1], style === 'grown' ? 0.13 : 0.06); }))),
  };
  return { hull, locks, rooms, long, half, form, at };
}
const CRATES = ['#a4563c', '#4b7396', '#8c8a4a', '#5f7d62', '#9a9184'].map(rgb);

/** Engines, guns, lamps, and masts on the outside. */
function dressHull(s: Site, l: Laid, live: boolean, keep = 1) {
  const { form, at, hull } = l, body = hull.shape, taken = (x: number, y: number, r: number) => { for (let j = -r; j <= r; j += 0.5) for (let i = -r; i <= r; i += 0.5) if (s.roomAt(Math.floor(x + i), Math.floor(y + j))) return true; return false; };
  const on = (x: number, y: number) => Math.min(body.d(x, y), ...(hull.parts ?? []).map((p) => (p.cargo ? 9 : p.shape.d(x, y)))), free = (x: number, y: number, r: number) => !taken(x, y, r) && !s.props.some((p) => !s.roomAt(Math.floor(p.x), Math.floor(p.y)) && Math.hypot(p.x - x, p.y - y) < r + 0.9);
  if (keep === 1) for (const e of form.engines) { const [x, y] = at(e.x, e.y), k = Math.min(1.5, (e.r * l.half) / 1.05); if (!taken(x, y, 0.5)) s.prop(live ? 'nozzle' : 'coldnozzle', x + 0.3 * k, y, -Math.PI / 2, { k }); }
  // Guns stand where the plating is wide enough for them, as near as can be to where they were meant to
  for (const g of form.guns) {
    const [x, y] = at(g.x, g.y), k = 0.62 * g.k + 0.28, d = g.y < 0 ? -1 : 1;
    if (g.x > keep - 0.06) continue;
    for (let o = 0; o < 14; o++) { const v = y + d * o * 0.4; if (on(x, v) < -0.55 * k && free(x, v, k * 0.72)) { s.prop('shipgun', x, v, -Math.PI / 2 + d * -0.16, { k }); break; } if (on(x, v) > 0.4 && o > 2 && Math.abs(v - at(0, 0)[1]) > l.half) break; }
  }
  if (live) for (const p of form.lamps) { const [x, y] = at(p.x, p.y); if (!taken(x, y, 0.5)) s.prop(hull.organic ? 'biolamp' : p.side < 0 ? 'portlamp' : 'starlamp', x, y); }
  const box = body.box;
  for (let i = 0; i < 160; i++) {
    const x = s.rng.range(box[0], box[0] + (box[2] - box[0]) * keep), y = s.rng.range(box[1], box[3]);
    if (body.d(x, y) > -0.75 || !free(x, y, 0.75) || (hull.canopy && hull.canopy.d(x, y) < 0.7)) continue;
    s.prop(s.rng.pick(hull.organic ? ['spiracle', 'spiracle', 'spine'] : ['hatchvent', 'mast', 'hatchvent', 'heatsink', 'heatsink', 'hatchring', 'dome']), x, y, s.rng.int(0, 3) * (Math.PI / 2), { k: s.rng.range(0.75, 1) });
  }
}

const lengthFor = (names: string[]) => names.reduce((n, a) => n + broad(a), 0);
/** What a crew cannot fly without, and which is never left out for want of space while there is anything else to leave out */
const VITAL = /berths|washroom|mess|galley|sick bay|surgery|airlock|pods|life support|reactor/i;

const crewed = (l: Laid): [string, string][] => [['Compartments', String(l.rooms.length)]];

export function shipMap(set: Setting, role: ShipRole, deck: Deck = 'whole'): Scene {
  const look = lookOf(set), fit = fitOut(set, role, deck), form = formOf(set, role), { x0, w, h } = around(form, fit.length, fit.beam);
  const s = new Site(w, h, set.seed, look), mid = h / 2;
  const l = layShip(s, x0, mid, fit.length, fit.beam, form, fit);
  s.connect(0.1);
  for (const k of l.locks) s.door(k.id, 0, EDGE.door, { x: k.x + k.w / 2, y: k.front === 0 ? k.y : k.y + k.h });
  // Not on any plan: a compartment between the others and the plating
  if (fit.hidden) hide(s, roomSpec(fit.hidden, 'Not on any deck plan'), l.rooms, { x: x0, y: 0, w: fit.length, h }, [3, 2], (b) => [b.x, b.x + b.w].every((x) => [b.y, b.y + b.h].every((y) => l.hull.shape.d(x, y) < -0.7)));
  s.wallUp();
  furnish(s);
  dressHull(s, l, set.wear < 0.75);
  if (set.wear > 0.75) wreckage(s, 1);
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set, 'space'), hulls: [l.hull], space: spaceOf(set, hashString(set.seed), w, h), facts: [...set.facts, ...crewed(l)] });
}

/** Damage: doors torn open, debris adrift. */
export function wreckage(s: Site, how: number) {
  for (const arr of [s.north, s.west]) for (let i = 0; i < arr.length; i++) { if (arr[i] === EDGE.door && s.rng.chance(0.45)) arr[i] = EDGE.gap; else if (arr[i] === EDGE.wall && s.rng.chance(0.07 * how)) arr[i] = EDGE.open; }
  for (let i = 0; i < 26; i++) { const x = s.rng.range(0.5, s.w - 0.5), y = s.rng.range(0.5, s.h - 0.5); if (!s.roomAt(Math.floor(x), Math.floor(y))) s.prop(s.rng.pick(['hullplate', 'scrap', 'scrap', 'crate', 'barrel']), x, y, s.rng.range(0, 6.28), { k: s.rng.range(0.5, 1) }); }
}

/** Two ships made fast to one another, with a boarding tube between their locks. */
export function boardingMap(set: Setting, other: Setting, role: ShipRole, theirs: ShipRole): Scene {
  const look = lookOf(set), ours = formOf(set, role), enemy = formOf(other, theirs), left = Math.max(...[ours, enemy].map((f) => Math.ceil(-f.reach.bow * 34))) + 2, w = 47 + left, h = 47, s = new Site(w, h, set.seed, look), up = 13, down = 32;
  const fit = (of: Setting, r: ShipRole, lock: 'port' | 'star') => fitOut(of, r, 'whole', { length: r === 'freighter' ? 40 : 34, beam: 7.5, lock }), one = fit(set, role, 'star'), two = fit(other, theirs, 'port');
  const a = layShip(s, left, up, one.length, 7.5, ours, one, { folded: 1 });
  const from = a.locks[0], look2 = lookOf(other);
  // Bring the second ship alongside until the locks face each other
  const probe = new Site(w, h, `${set.seed}|b`, look2), pb = layShip(probe, left, down, two.length, 7.5, enemy, two).locks[0];
  const shift = Math.max(-2, Math.min(w - left - two.length - 5, from && pb ? from.x - pb.x : 0));
  const b = (() => { const was = s.look; Object.assign(s, { look: look2 }); const r = layShip(s, left + shift, down, two.length, 7.5, enemy, two, { folded: -1 }); Object.assign(s, { look: was }); return r; })();
  const to = b.locks[0];
  if (from && to) { const x = Math.max(from.x, to.x), wd = Math.max(2, Math.min(from.x + from.w, to.x + to.w) - x), y = from.y + from.h; s.add({ x, y, w: wd, h: to.y - y }, { name: 'Boarding tube', note: 'Pressurized, and the only way across', kind: 'airlock', floor: 'hazard' }); }
  s.connect(0.1);
  s.wallUp();
  furnish(s);
  dressHull(s, a, true);
  Object.assign(s, { look: look2 });
  dressHull(s, b, other.wear < 0.75);
  Object.assign(s, { look });
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set, 'space'), hulls: [a.hull, b.hull], space: spaceOf(set, hashString(set.seed), w, h), facts: set.facts });
}

/** Towers along the top and bottom of a map, each as deep as `fits` leaves room for. */
export function hemIn(set: Setting, s: Site, fits: (x: number, y: number, w: number, h: number) => boolean) {
  const { w, h } = s;
  for (const top of [true, false]) for (const [x, n] of lots(s, -4, w + 4, 6, 11)) for (const deep of [9, 8, 7, 6, 5, 4, 3]) {
    const y0 = top ? 0 : h - deep;
    if (!fits(x, y0, n, deep)) continue;
    tower(set, s, { x, y: top ? -5 : y0, w: n, h: deep + 5 });
    for (let u = Math.max(0, x); u < Math.min(w, x + n); u++) s.setEdge(u, top ? deep : y0, false, EDGE.wall);
    for (let y = y0; y < y0 + deep; y++) for (const u of [x, x + n]) if (u > 0 && u < w) s.setEdge(u, y, true, EDGE.wall);
    break;
  }
}

/** A ship down on a planet, at the end of the furrow it plowed. */
export function crashMap(set: Setting, role: ShipRole): Scene {
  const look = lookOf({ ...set, wear: 0.95 }), city = urban(set), w = 48, h = city ? 46 : 34, s = new Site(w, h, set.seed, look), { rng } = s, mid = Math.floor(h / 2) + rng.int(-2, 2), x0 = 4;
  s.fitted = true;
  const t = terrainOf({ ...set, land: { ...set.land!, wet: (set.land!.wet ?? 1) * 0.7 } }, hashString(set.seed));
  t.tracks.push({ points: [[x0 + 14, mid], [34, mid + rng.range(-1, 1)], [w + 4, mid + rng.range(-5, 5)]], width: 9, kind: 'trench' });
  t.flats.push([17, mid, 16, 13]);
  t.scorch.push({ x: 28, y: mid, r: 8 }, { x: 40, y: mid + 2, r: 4 }, { x: x0 + 3, y: mid - 3, r: 5 });
  const cx = rng.int(33, 40), cy = city ? mid + (mid > h / 2 ? -11 : 11) : mid > h / 2 ? rng.int(4, 6) : rng.int(h - 7, h - 5);
  t.flats.push([cx, cy, 4, 2.5]);
  s.terrain = t;
  const l = layShip(s, x0, mid, 34, 8, formOf(set, role), fitOut(set, role === 'freighter' ? role : 'corvettes', 'whole', { length: 34, beam: 8 }), { keep: 0.72, down: true });
  // The torn end lies open: a way leads out of the last compartment into the furrow
  let inner = w - 1, outer = x0;
  while (inner > x0 && !s.roomAt(inner, mid) && !s.roomAt(inner, mid - 1)) inner--;
  while (outer < w - 2 && (l.hull.shape.d(outer + 0.5, mid) < 0.5 || outer <= inner)) outer++;
  const breach = outer > inner + 1 ? s.add({ x: inner + 1, y: mid - 1, w: outer - inner - 1, h: 2 }, { name: '', kind: 'hall', floor: 'metal', hall: true }) : null;
  s.connect(0.3);
  s.wallUp();
  if (breach) for (const y of [mid - 1, mid]) { s.setEdge(outer, y, true, 0); if (s.roomAt(inner, y)) s.setEdge(inner + 1, y, true, EDGE.gap); }
  furnish(s, undefined, 0.95);
  for (const r of l.rooms) if (r.x + r.w >= x0 + 34 * 0.72 - 2.2) for (let y = r.y; y < r.y + r.h; y++) if (rng.chance(0.7)) s.setEdge(r.x + r.w, y, true, 0);
  for (let y = mid - 1; y <= mid; y++) for (let x = x0 + 18; x < x0 + 28; x++) if (s.edge(x, y, true) === EDGE.hull) s.setEdge(x, y, true, 0);
  wreckage(s, 1);
  s.props.splice(0, s.props.length, ...s.props.filter((p) => s.roomAt(Math.floor(p.x), Math.floor(p.y)) || l.hull.shape.d(p.x, p.y) > 0.6));
  dressHull(s, l, false, 0.72);
  // What broke off lies along the furrow
  s.prop('wreckengine', 37, mid + rng.range(-1.5, 1.5), rng.range(1, 2), { k: 1.25 });
  s.prop('wreckengine', 42.5, mid + rng.range(-4, 4), rng.range(0, 6), { k: 1.05 });
  for (let i = 0; i < 30; i++) { const x = rng.range(27, w - 1), y = mid + (rng.next() - 0.5) * (6 + (x - 27) * 0.55); s.prop(rng.pick(['hullplate', 'hullplate', 'scrap', 'scrap', 'crate', 'fire']), x, y, rng.range(0, 6.28), { k: rng.range(0.6, 1.4) }); }
  for (let i = 0; i < 4; i++) s.prop('fire', rng.range(24, 31), mid + rng.range(-4, 4), 0, { k: rng.range(0.8, 1.3) });
  // Survivors, or whoever got here first
  s.prop(city ? 'brazier' : 'campfire', cx, cy); s.prop('tent', cx + 3, cy + 0.5, rng.range(-0.4, 0.4)); s.prop('lifepod', cx - 3.4, cy + rng.range(-0.8, 0.8), rng.range(0, 6)); s.prop('crate', cx + 0.6, cy + 1.7, 0.4); s.prop(city ? 'bench' : 'log', cx - 0.3, cy - 1.6, 0.15);
  s.mark('Survivors\' camp', 'A fire, a tent, and one life pod', cx, cy);
  s.mark('Torn hull', 'The stern came off here; the way in is open', x0 + 34 * 0.72 + 0.6, mid);
  s.mark('Main engine', 'Still hot, and leaking', 37, mid);
  // In a city it came down between the towers, along a deck
  if (city) hemIn(set, s, (x, y0, n, deep) => {
    let clear = Math.hypot(Math.max(x - cx, 0, cx - x - n), Math.max(y0 - cy, 0, cy - y0 - deep)) > 4;
    for (let y = y0; y < y0 + deep && clear; y++) for (let u = Math.max(0, x); u < Math.min(w, x + n) && clear; u++) clear = l.hull.shape.d(u, y) > 1.4 && l.hull.parts!.every((p) => p.shape.d(u, y) > 1.2) && (u < 26 || Math.abs(y - mid) > 6 + (u - 26) * 0.12);
    return clear;
  });
  nature(s, 1, (x, y) => !s.towers.some((q) => x > q.x - 0.5 && y > q.y - 0.5 && x < q.x + q.w + 0.5 && y < q.y + q.h + 0.5) && l.hull.shape.d(x, y) > 1.4 && l.hull.parts!.every((p) => p.shape.d(x, y) > 0.5) && Math.hypot(x - cx, y - cy) > 4.6);
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set), hulls: [l.hull], facts: set.facts });
}
