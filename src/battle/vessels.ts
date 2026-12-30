import { hashString } from '../sim/prng';
import type { ShipRole } from '../render/shipDesign';
import { hullWidth, shipForm, type ShipForm } from '../render/shipForm';
import { floorOf, furnish, useOf } from './furnish';
import { EDGE, type Hull, type Room, type Scene } from './scene';
import { airOf, lookOf, spaceOf, terrainOf, wallsOf, urban, type Setting } from './setting';
import { lots, tower } from './urban';
import { nature } from './nature';
import { Site, type RoomSpec } from './site';
import { baked, bar, blend, both, curved, join, poly, rect, rgb, rough, scale, type Shape } from './tile';

/** Ships, stations, and bases: hulls with rooms cut out of them. */

export type Deck = 'whole' | 'command' | 'gun' | 'crew' | 'hangar' | 'engine';
export const DECKS: Record<Deck, { label: string; note: string }> = {
  whole: { label: 'Whole ship', note: 'Every compartment of the main deck' },
  command: { label: 'Command deck', note: 'Bridge, officers, and signals' },
  gun: { label: 'Gun deck', note: 'Batteries, magazines, and damage control' },
  crew: { label: 'Crew deck', note: 'Berths, mess, and sick bay' },
  hangar: { label: 'Hangar deck', note: 'Small craft and marines' },
  engine: { label: 'Engineering deck', note: 'Reactors, drives, and life support' },
};
export const decksOf = (role: ShipRole): Deck[] => (role === 'corvettes' || role === 'freighter' ? ['whole'] : role === 'destroyers' ? ['command', 'gun', 'engine'] : ['command', 'gun', 'crew', 'hangar', 'engine']);

/** A stretch of a ship: rooms on both sides of the passage, or one across the whole beam. */
type Bay = [port: string, starboard: string] | string;
interface Fit { length: number; beam: number; nose: string; bays: Bay[]; stern: string }

const FITS: Record<string, Fit> = {
  corvettes: { length: 34, beam: 9, nose: 'Bridge', bays: [["Captain's cabin", 'Sensor station'], ['Crew berths', 'Mess'], ['Airlock', 'Armory'], ['Sick bay', 'Stores']], stern: 'Engine room' },
  freighter: { length: 44, beam: 9, nose: 'Bridge', bays: [['Crew berths', 'Galley'], 'Forward hold', 'Main hold', ['Airlock', 'Workshop']], stern: 'Engine room' },
  command: { length: 44, beam: 10, nose: 'Bridge', bays: [['Flag office', 'Signals room'], ['Chart archive', "Captain's cabin"], ['Wardroom', 'Computer core'], ['Airlock', 'Security post'], ["Officers' cabins", 'Armory']], stern: 'Reactor control' },
  gun: { length: 44, beam: 10, nose: 'Fire control room', bays: [['Forward port battery', 'Forward starboard battery'], ['Magazine', 'Torpedo room'], ['Midships port battery', 'Midships starboard battery'], ['Airlock', 'Damage control workshop'], ['Aft port battery', 'Aft starboard battery']], stern: 'Capacitor hall' },
  crew: { length: 44, beam: 10, nose: 'Observation lounge', bays: [['Port berths', 'Starboard berths'], ['Mess hall', 'Galley'], ['Infirmary', 'Laundry stores'], ['Airlock', 'Chapel'], ['Crew berths', 'Hydroponics']], stern: 'Life support' },
  hangar: { length: 44, beam: 11, nose: 'Flight control', bays: [['Pilots\' berths', 'Marine barracks'], 'Hangar', ['Airlock', 'Armory'], ['Repair workshop', 'Fuel stores']], stern: 'Launch bay hangar' },
  engine: { length: 44, beam: 10, nose: 'Engine control', bays: [['Coolant pumps, life support', 'Workshop'], 'Reactor hall', ['Airlock', 'Fuel stores'], ['Port power room', 'Starboard power room']], stern: 'Drive room, main engines' },
};

export const roomSpec = (name: string, note = ''): RoomSpec => { const kind = useOf(name); return { name, note, kind, floor: floorOf(kind) }; };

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
  const passage = 1, rooms: Room[] = [], locks: Room[] = [];
  const add = (x: number, y: number, w: number, h: number, name: string) => { if (x + w > end - 0.5) w = Math.floor(end - 0.5 - x); if (w < 2) return null; const r = s.add({ x, y, w, h }, roomSpec(name)); rooms.push(r); swell(r); return r; };
  /** Pushes the outer walls of a room out towards the hull, one step per stretch, where it is wider there. */
  const swell = (r: Room) => {
    for (const up of [true, false]) {
      if (up ? r.y >= mid : r.y + r.h <= mid) continue;
      const now = up ? mid - r.y : r.y + r.h - mid, wide = Array.from({ length: r.w }, (_, i) => Math.max(0, Math.floor(Math.min(widthAt(r.x + i), widthAt(r.x + i + 1)) - 1.05) - now));
      // Best single notch: columns i..j pushed out by d
      let best = { i: 0, j: 0, d: 0, area: 0 };
      for (let i = 0; i < r.w - 1; i++) for (let j = i + 2; j <= r.w; j++) { if (i === 1 || j === r.w - 1) continue; const d = Math.min(...wide.slice(i, j)); if (d * (j - i) > best.area) best = { i, j, d, area: d * (j - i) }; }
      if (!best.d) continue;
      for (let x = r.x + best.i; x < r.x + best.j; x++) for (let k = 1; k <= best.d; k++) { const y = up ? mid - now - k : mid + now + k - 1; if (s.has(x, y) && !s.roomAt(x, y)) s.cells[y * s.w + x] = r.id; }
      if (up) { r.y -= best.d; r.h += best.d; } else r.h += best.d;
    }
  };
  // The nose, as far forward as it is wide enough
  let x = Math.ceil(x0 + 1);
  while (widthAt(x) < 3.2) x++;
  const nose = 6, nh = Math.max(2, Math.min(4, Math.floor(least(x, x + nose) - 0.9)));
  add(x, mid - nh, nose, nh * 2, fit.nose);
  // Glass across the bow, ahead of the bridge
  const front = x - 0.12, glassed = Math.min(1.7, x - x0 - 0.75), across = (at: number) => Math.min(nh * 0.86, widthAt(at) - 0.75);
  x += nose;
  const sternAt = Math.floor(x0 + long - 1.4) - 7;
  const hall = keep < 1 ? Math.min(sternAt, Math.floor(end - 0.5)) : sternAt;
  const weights = fit.bays.map((b) => (typeof b === 'string' ? 1.7 : 1)), all = weights.reduce((a, b) => a + b, 0);
  let from = x, sum = 0;
  fit.bays.forEach((bay, i) => {
    sum += weights[i];
    const to = i === fit.bays.length - 1 ? sternAt : Math.round(x + ((sternAt - x) * sum) / all), deep = Math.max(3, Math.min(9, Math.floor(least(from, to) - 0.8)));
    if (from < end - 1) {
      if (typeof bay === 'string') add(from, mid - deep, to - from, deep * 2, bay);
      else {
        const w = Math.min(to - from, hall - from);
        if (w > 0) s.add({ x: from, y: mid - passage, w, h: passage * 2 }, { name: '', kind: 'hall', floor: 'metal', hall: true });
        bay.forEach((name, k) => {
          const lock = /airlock/i.test(name), out = deep - passage, y = k ? mid + passage : mid - deep;
          if (out < 2) return;
          if (lock) {
            // The lock itself is small, with stores for suits beside it
            const lw = 3, r = add(from, k ? mid + passage : mid - deep, Math.min(lw, to - from), out, name);
            if (r) locks.push(r);
            if (to - from - lw >= 2) add(from + lw, y, to - from - lw, out, 'Suit stores');
          } else add(from, y, to - from, out, name);
        });
      }
    }
    from = to;
  });
  if (sternAt < end - 3) { const d = Math.max(3, Math.min(6, Math.floor(least(sternAt, sternAt + 6) - 0.8))); add(sternAt, mid - d, 7, d * 2, fit.stern); }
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

const crewed = (l: Laid): [string, string][] => [['Compartments', String(l.rooms.length)]];

export function shipMap(set: Setting, role: ShipRole, deck: Deck = 'whole'): Scene {
  const look = lookOf(set), fit = FITS[deck === 'whole' ? (role === 'freighter' ? 'freighter' : 'corvettes') : deck], form = formOf(set, role), { x0, w, h } = around(form, fit.length, fit.beam);
  const s = new Site(w, h, set.seed, look), mid = h / 2;
  const l = layShip(s, x0, mid, fit.length, fit.beam, form, fit);
  s.connect(0.1);
  s.wallUp();
  furnish(s);
  dressHull(s, l, set.wear < 0.75);
  if (set.wear > 0.75) wreckage(s, 1);
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set, 'space'), hulls: [l.hull], space: spaceOf(set, hashString(set.seed), w, h), facts: [...set.facts, ...crewed(l)] });
}

/** Damage: doors torn open, debris adrift. */
function wreckage(s: Site, how: number) {
  for (const arr of [s.north, s.west]) for (let i = 0; i < arr.length; i++) { if (arr[i] === EDGE.door && s.rng.chance(0.45)) arr[i] = EDGE.gap; else if (arr[i] === EDGE.wall && s.rng.chance(0.07 * how)) arr[i] = EDGE.open; }
  for (let i = 0; i < 26; i++) { const x = s.rng.range(0.5, s.w - 0.5), y = s.rng.range(0.5, s.h - 0.5); if (!s.roomAt(Math.floor(x), Math.floor(y))) s.prop(s.rng.pick(['hullplate', 'scrap', 'scrap', 'crate', 'barrel']), x, y, s.rng.range(0, 6.28), { k: s.rng.range(0.5, 1) }); }
}

/** Two ships made fast to one another, with a boarding tube between their locks. */
export function boardingMap(set: Setting, other: Setting, role: ShipRole, theirs: ShipRole): Scene {
  const look = lookOf(set), ours = formOf(set, role), enemy = formOf(other, theirs), left = Math.max(...[ours, enemy].map((f) => Math.ceil(-f.reach.bow * 34))) + 2, w = 47 + left, h = 47, s = new Site(w, h, set.seed, look), up = 13, down = 32;
  const fit = (r: ShipRole): Fit => ({ ...(r === 'freighter' ? FITS.freighter : FITS.corvettes), length: r === 'freighter' ? 40 : 34, beam: 7.5 });
  const swap = (f: Fit, side: 0 | 1): Fit => ({ ...f, bays: f.bays.map((b) => (typeof b !== 'string' && b.some((n) => /airlock/i.test(n)) ? (side ? [b.find((n) => !/airlock/i.test(n))!, 'Airlock'] : ['Airlock', b.find((n) => !/airlock/i.test(n))!]) : b)) as Bay[] });
  const a = layShip(s, left, up, fit(role).length, 7.5, ours, swap(fit(role), 1), { folded: 1 });
  const from = a.locks[0], look2 = lookOf(other);
  // Bring the second ship alongside until the locks face each other
  const probe = new Site(w, h, `${set.seed}|b`, look2), pb = layShip(probe, left, down, fit(theirs).length, 7.5, enemy, swap(fit(theirs), 0)).locks[0];
  const shift = Math.max(-2, Math.min(w - left - fit(theirs).length - 5, from && pb ? from.x - pb.x : 0));
  const b = (() => { const was = s.look; Object.assign(s, { look: look2 }); const r = layShip(s, left + shift, down, fit(theirs).length, 7.5, enemy, swap(fit(theirs), 0), { folded: -1 }); Object.assign(s, { look: was }); return r; })();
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

/** A ship down on a planet, at the end of the furrow it plowed. */
export function crashMap(set: Setting, role: ShipRole): Scene {
  const look = lookOf({ ...set, wear: 0.95 }), small = role !== 'freighter', city = urban(set), w = 48, h = city ? 46 : 34, s = new Site(w, h, set.seed, look), { rng } = s, mid = Math.floor(h / 2) + rng.int(-2, 2), x0 = 4;
  const t = terrainOf({ ...set, land: { ...set.land!, wet: (set.land!.wet ?? 1) * 0.7 } }, hashString(set.seed));
  t.tracks.push({ points: [[x0 + 14, mid], [34, mid + rng.range(-1, 1)], [w + 4, mid + rng.range(-5, 5)]], width: 9, kind: 'trench' });
  t.flats.push([17, mid, 16, 13]);
  t.scorch.push({ x: 28, y: mid, r: 8 }, { x: 40, y: mid + 2, r: 4 }, { x: x0 + 3, y: mid - 3, r: 5 });
  const cx = rng.int(33, 40), cy = city ? mid + (mid > h / 2 ? -11 : 11) : mid > h / 2 ? rng.int(4, 6) : rng.int(h - 7, h - 5);
  t.flats.push([cx, cy, 4, 2.5]);
  s.terrain = t;
  const l = layShip(s, x0, mid, 34, 8, formOf(set, role), { ...FITS[small ? 'corvettes' : 'freighter'], length: 34 }, { keep: 0.72, down: true });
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
  if (city) for (const top of [true, false]) for (const [x, n] of lots(s, -4, w + 4, 6, 11)) for (const deep of [9, 8, 7, 6, 5, 4, 3]) {
    const y0 = top ? 0 : h - deep;
    let clear = Math.hypot(Math.max(x - cx, 0, cx - x - n), Math.max(y0 - cy, 0, cy - y0 - deep)) > 4;
    for (let y = y0; y < y0 + deep && clear; y++) for (let u = Math.max(0, x); u < Math.min(w, x + n) && clear; u++) clear = l.hull.shape.d(u, y) > 1.4 && l.hull.parts!.every((p) => p.shape.d(u, y) > 1.2) && (u < 26 || Math.abs(y - mid) > 6 + (u - 26) * 0.12);
    if (!clear) continue;
    tower(set, s, { x, y: top ? -5 : y0, w: n, h: deep + 5 });
    for (let u = Math.max(0, x); u < Math.min(w, x + n); u++) s.setEdge(u, top ? deep : y0, false, EDGE.wall);
    for (let y = y0; y < y0 + deep; y++) for (const u of [x, x + n]) if (u > 0 && u < w) s.setEdge(u, y, true, EDGE.wall);
    break;
  }
  nature(s, 1, (x, y) => !s.towers.some((q) => x > q.x - 0.5 && y > q.y - 0.5 && x < q.x + q.w + 0.5 && y < q.y + q.h + 0.5) && l.hull.shape.d(x, y) > 1.4 && l.hull.parts!.every((p) => p.shape.d(x, y) > 0.5) && Math.hypot(x - cx, y - cy) > 4.6);
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set), hulls: [l.hull], facts: set.facts });
}


export interface Works { label: string; layout: 'wheel' | 'spine'; rooms: [name: string, note: string][]; outside?: string }

/** A station in orbit or, with land under it, a base on a moon. The rooms are those of its deck plan. */
export function stationMap(set: Setting, works: Works): Scene {
  const look = lookOf(set), ground = !!set.land, [heart, ...rest] = works.rooms, style = set.style;
  const wheel = works.layout === 'wheel', side = Math.ceil(rest.length / 2);
  const w = wheel ? 50 : Math.min(60, 20 + side * 6), h = wheel ? 36 : 28 + (ground ? 4 : 0), s = new Site(w, h, set.seed, look), { rng } = s, cx = Math.floor(w / 2), cy = Math.floor(h / 2);
  const hall = (x: number, y: number, a: number, b: number) => s.add({ x, y, w: a, h: b }, { name: '', kind: 'hall', floor: 'metal', hall: true });
  const put = (x: number, y: number, a: number, b: number, [name, note]: [string, string]) => s.add({ x, y, w: a, h: b }, roomSpec(name, note));
  const shapes: Shape[] = [], docks: Room[] = [];
  if (wheel) {
    const hw = 7, hh = 4, dp = 6;
    put(cx - hw, cy - hh, hw * 2, hh * 2, heart);
    hall(cx - hw - 2, cy - hh - 2, hw * 2 + 4, 2); hall(cx - hw - 2, cy + hh, hw * 2 + 4, 2); hall(cx - hw - 2, cy - hh, 2, hh * 2); hall(cx + hw, cy - hh, 2, hh * 2);
    const x0 = cx - hw - 2, y0 = cy - hh - 2, long = hw * 2 + 4, tall = hh * 2 + 4, sides = rest.length > 11 ? 2 : 1;
    // Rooms around the ring: top and bottom first, then the ends, which leave space for the docking arms
    const ends = rest.slice(0, sides * 2 * (sides > 1 ? 2 : 2)), rows = rest.slice(ends.length), upper = Math.ceil(rows.length / 2);
    [rows.slice(0, upper), rows.slice(upper)].forEach((row, k) => row.forEach((r, i) => { const a = Math.round((i * (long + (row.length > 3 ? 8 : 0))) / row.length), b = Math.round(((i + 1) * (long + (row.length > 3 ? 8 : 0))) / row.length), off = row.length > 3 ? -4 : 0; put(x0 + off + a, k ? y0 + tall : y0 - dp, b - a, dp, r); }));
    const at = [[x0 - dp, y0], [x0 + long, y0], [x0 - dp, y0 + tall - 5], [x0 + long, y0 + tall - 5]];
    ends.slice(0, 4).forEach((r, i) => put(at[i][0], at[i][1], dp, 5, r));
    // Arms go out from the ring, each to a berth
    for (const d of [-1, 1]) { const len = dp + 3, x = d < 0 ? x0 - len : x0 + long; hall(x, cy - 1, len, 2); docks.push(s.add({ x: d < 0 ? x - 4 : x + len, y: cy - 2, w: 4, h: 4 }, roomSpec(d < 0 ? 'Port dock' : 'Starboard dock', 'Mooring clamps and pressure doors'))); }
    const m = 1.3, bw = (long + (rows.length > 6 ? 8 : 0)) / 2 + m, bh = tall / 2 + dp + m;
    shapes.push(style === 'grown' || style === 'built' || style === 'winged' ? rect(cx, cy, Math.max(bw * 2, long + dp * 2 + m * 2), tall + m * 2, 1.4) : rect(cx, cy, Math.max(bw * 2, long + dp * 2 + m * 2), tall + m * 2, 0.2), style === 'machined' || style === 'plated' || style === 'carved' ? poly([[cx - bw, cy - bh + 1], [cx - bw + 1, cy - bh], [cx + bw - 1, cy - bh], [cx + bw, cy - bh + 1], [cx + bw, cy + bh - 1], [cx + bw - 1, cy + bh], [cx - bw + 1, cy + bh], [cx - bw, cy + bh - 1]]) : rect(cx, cy, bw * 2, bh * 2, 1.6), rect(cx, cy, long + (dp + 3 + 4) * 2 + 2, 4.6, 0.5));
    for (const d of docks) shapes.push(rect(d.x + 2, d.y + 2, 6, 6, 0.7));
    const [l, r] = docks;
    if (!ground) { s.prop('shuttle', l.x + 2, cy - 7.4, Math.PI, { k: 0.95 }); s.prop('shuttle', r.x + 2, cy + 7.4, 0, { k: 0.95 }); }
  } else {
    const step = Math.floor((w - 20) / side), x0 = 12, long = side * step;
    put(4, cy - 5, 8, 10, heart);
    hall(x0, cy - 1, long, 2);
    rest.forEach((r, i) => { const up = i % 2 === 0, d = rng.int(5, 7); put(x0 + Math.floor(i / 2) * step, up ? cy - 1 - d : cy + 1, step, d, r); });
    docks.push(s.add({ x: x0 + long, y: cy - 2, w: 4, h: 4 }, roomSpec(ground ? 'Surface airlock' : 'Docking bay', ground ? 'Suits, dust brushes, and the way out' : 'Mooring clamps and pressure doors')));
    shapes.push(rect(8, cy, 10.6, 12.6, style === 'machined' ? 0.3 : 1.5), rect(x0 + long / 2 + 1, cy, long + 7, 4.6, 0.5), rect(x0 + long + 2, cy, 6, 6, 0.7));
    for (const r of s.rooms) if (!r.hall && r.x >= x0 && r.x < x0 + long) shapes.push(rect(r.x + r.w / 2, r.y + r.h / 2, r.w + 2.4, r.h + 2.4, style === 'machined' ? 0.2 : 0.9));
    if (!ground) for (let i = 0; i < Math.ceil(side / 2) * 2; i++) {
      // What the station is for hangs off the outside
      const up = i % 2 ? 1 : -1, x = x0 + (Math.floor(i / 2) + 0.5) * (long / Math.ceil(side / 2)), y = up < 0 ? 2.2 : h - 2.2, what = works.outside;
      if (!what || s.roomAt(Math.floor(x), Math.floor(y))) continue;
      s.prop('strut', x, (y + cy) / 2, 0, { h: Math.abs(y - cy) });
      s.prop(what, x, y, up > 0 ? Math.PI : 0, { k: what === 'solar' ? 1.25 : 1 });
      if (what === 'solar') s.prop(what, x + 4.2, y, 0, { k: 1.25 });
    }
    if (!ground) s.prop('shuttle', Math.min(w - 3.4, x0 + long + 8), cy, Math.PI / 2, { k: 0.8 });
  }
  s.connect(0.15);
  // The way out of the last room, whatever is beyond it
  for (const d of docks) { const e = s.shared(d.id, 0); if (e.length) s.door(d.id, 0, EDGE.door, wheel ? { x: d.x + 2, y: d === docks[0] ? d.y : d.y + 4 } : { x: d.x + 4, y: d.y + 2 }); }
  s.wallUp();
  furnish(s);
  const body = join(...shapes), organic = style === 'grown';
  const hull: Hull = { shape: baked(organic ? rough(body, 0.35, 1.6, 7) : body), colors: { plate: scale(look.metal, 0.76), trim: look.tint }, style, organic };
  for (let i = 0; i < 70; i++) { const x = rng.range(1, w - 1), y = rng.range(1, h - 1); let near = false; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (s.roomAt(Math.floor(x + a * 0.8), Math.floor(y + b * 0.8))) near = true; if (!near && hull.shape.d(x, y) < -0.7 && !s.props.some((p) => Math.hypot(p.x - x, p.y - y) < 2)) s.prop(rng.pick(works.label === 'Fortress' ? ['turret', 'turret', 'mast'] : ['hatchvent', 'mast', 'hatchvent']), x, y, y < cy ? 0 : Math.PI, { k: 0.85 }); }
  if (set.wear > 0.75) wreckage(s, 1);
  if (ground) {
    s.terrain = terrainOf(set, hashString(set.seed));
    s.terrain.flats.push([cx, cy, w / 2 - 5, h / 2 - 5], [w - 5, cy, 5, 5]);
    for (let i = 0; i < 5; i++) { const x = rng.range(2, w - 2), y = rng.chance(0.5) ? rng.range(0, 4) : rng.range(h - 4, h); s.terrain.craters.push({ x, y, r: rng.range(0.8, 2.6) }); }
    s.terrain.tracks.push({ points: [[w - 5, cy], [w + 3, cy + rng.range(-3, 3)]], width: 2, kind: 'path' });
    const free = (x: number, y: number, room = 1.6) => hull.shape.d(x, y) > room;
    const yard: [string, number][] = [['rover', 0.4], ['container', 0], ['solar', 0], ['dish', 0], ['tank', 0], ['lamppost', 0], ['lamppost', 0], ['crate', 0.3], ['barrels', 0], ['container', 1.57]];
    for (const [k, turn] of yard) for (let i = 0; i < 40; i++) { const x = rng.range(3, w - 3), y = rng.range(3, h - 3); if (free(x, y, 3) && !s.props.some((p) => Math.hypot(p.x - x, p.y - y) < 4 && !s.roomAt(Math.floor(p.x), Math.floor(p.y)))) { s.prop(k, x, y, turn); break; } }
    nature(s, 0.8, (x, y) => free(x, y) && !s.props.some((p) => Math.hypot(p.x - x, p.y - y) < 2.4));
  }
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set), hulls: [hull], space: ground ? undefined : spaceOf(set, hashString(set.seed), w, h), facts: set.facts });
}
