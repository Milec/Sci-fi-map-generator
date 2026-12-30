import { hashString, PRNG } from '../sim/prng';
import { ASSETS } from './assets';
import { furnish } from './furnish';
import type { FloorKind } from './floors';
import { LANDS, lieAt } from './ground';
import { nature } from './nature';
import { fbm } from './noise';
import type { Level } from './home';
import { cellOf, EDGE, type Hull, type Room, type Scene } from './scene';
import { airOf, homeHere, lookOf, spaceOf, terrainOf, urban, wallsOf, type Setting } from './setting';
import { Site, type Side } from './site';
import { extent, hang, plan, roomSpec, sizeFor, vacant, type Named, type Scheme } from './plans';
import { needs } from './rooms';
import { beneath, cloudsOf, deckOver, dress, panes, runOff, shaft, sign, surround, type Box } from './urban';
import { baked, blend, join, minus, rect, rgb, rough, scale, type Shape } from './tile';

/** Maps with ground under them: open country, caves and ruins, and everything people build. */

const SKY = new Set(['GasGiant', 'IceGiant']);
export type { Named };

/** A site with ground, or with a platform where the world has none. */
export function begin(set: Setting, w: number, h: number, wear = set.wear): Site {
  const s = new Site(w, h, set.seed, lookOf({ ...set, wear }));
  if (!SKY.has(set.land!.biome) && !urban(set)) s.terrain = terrainOf(set, hashString(set.seed));
  return s;
}
/** Lays the deck of a platform that hangs in the clouds. */
function platform(set: Setting, s: Site, inset = 2, floor?: FloorKind) {
  if (s.terrain) return;
  if (urban(set)) { s.deck = deckOver(s, floor); return; }
  s.deck = s.add({ x: inset, y: inset, w: s.w - inset * 2, h: s.h - inset * 2 }, { name: '', kind: 'yard', floor: 'metal', open: 'rail' });
}
/** Pressure plating over everything that has to hold air. */
export function plating(s: Site, shapes: Shape[]): Hull {
  const organic = s.look.style === 'grown', body = join(...shapes);
  return { shape: baked(organic ? rough(body, 0.3, 1.6, 7) : body), colors: { plate: scale(s.look.metal, 0.82), trim: s.look.tint }, style: s.look.style, organic };
}
type Ends = Partial<Scene> & Pick<Scene, 'walls'>;
/** Closes a site in a city, between the towers around it. */
function endCity(set: Setting, s: Site, more: Ends, ...around: Parameters<typeof surround> extends [unknown, unknown, ...infer A] ? A : never): Scene {
  s.wallUp();
  runOff(s);
  return surround(set, s.finish({ title: set.title, about: set.about, air: airOf(set), facts: set.facts, ...beneath(set), ...more }), ...around);
}
export function end(set: Setting, s: Site, more: Ends): Scene {
  const sky = !s.terrain;
  if (sky) for (let i = 0; i < 4; i++) for (const y of [s.deck!.y + 1, s.deck!.y + s.deck!.h - 1]) s.prop('mast', s.deck!.x + ((i + 0.5) * s.deck!.w) / 4, y);
  let body = sky ? rect(s.w / 2, s.h / 2, s.deck!.w + 1.4, s.deck!.h + 1.4, 0.6) : null;
  // Corners nothing stands on are left out, and the clouds show through
  if (body) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const d = s.deck!, cw = s.rng.int(6, 10), ch = s.rng.int(4, 7), x = a ? d.x + d.w - cw : d.x, y = b ? d.y + d.h - ch : d.y;
    if (s.props.some((p) => p.x > x - 1 && p.x < x + cw + 1 && p.y > y - 1 && p.y < y + ch + 1 && p.kind !== 'mast' && p.kind !== 'lamppost')) continue;
    let free = true;
    for (let j = y; j < y + ch; j++) for (let i = x; i < x + cw; i++) if (s.cells[cellOf(s, i, j)] !== d.id) free = false;
    if (!free) continue;
    for (let j = y; j < y + ch; j++) for (let i = x; i < x + cw; i++) s.cells[cellOf(s, i, j)] = 0;
    for (let j = y; j <= y + ch; j++) for (let i = x; i <= x + cw; i++) for (const v of [true, false]) s.setEdge(i, j, v, 0);
    s.props.splice(0, s.props.length, ...s.props.filter((p) => !(p.x > x && p.x < x + cw && p.y > y && p.y < y + ch)));
    body = minus(body, rect(x + cw / 2 + (a ? 0.7 : -0.7), y + ch / 2 + (b ? 0.7 : -0.7), cw + 0.1, ch + 0.1));
  }
  if (sky) s.wallUp();
  if (sky) s.props.splice(0, s.props.length, ...s.props.filter((p) => s.roomAt(Math.floor(p.x), Math.floor(p.y))));
  const hulls = s.sealed ? [plating(s, s.rooms.filter((r) => !r.open).map((r) => { const by = r.kind === 'airlock' ? 0.15 : 0.95; return rect(r.x + r.w / 2, r.y + r.h / 2, r.w + by * 2, r.h + by * 2, r.kind === 'airlock' ? 0.1 : 1.1); })), ...(body ? [{ shape: baked(body), colors: { plate: scale(s.look.metal, 0.7), trim: s.look.tint }, style: set.style, z: 0.02 }] : [])] : body ? [{ shape: baked(body), colors: { plate: scale(s.look.metal, 0.7), trim: s.look.tint }, style: set.style, z: 0.02 }] : [];
  return s.finish({ title: set.title, about: set.about, air: airOf(set), facts: set.facts, space: set.land!.biome === 'Shattered' ? spaceOf(set, hashString(set.seed), s.w, s.h) : undefined, clouds: sky ? cloudsOf(set) : undefined, hulls, ...more });
}

// ---------------------------------------------------------------- buildings

/** Splits a box into rooms, largest share first, each cut along its longer side. */
export function split(s: Site, b: Box, names: Named[], out: Room[] = []): Room[] {
  // Long before pipes, washing was done at the well
  if (s.look.old && names.length > 1) names = names.filter(([n]) => n !== 'Washroom');
  if (names.length === 1 || (Math.max(b.w, b.h) < 6)) { out.push(s.add(b, roomSpec(names[0][0], names[0][1]))); return out; }
  const half = Math.ceil(names.length / 2), all = (list: Named[]) => list.reduce((n, [name]) => n + needs(name), 0), share = (all(names.slice(0, half)) / all(names)) * s.rng.range(0.9, 1.1), flat = b.w >= b.h, len = flat ? b.w : b.h, cut = Math.max(3, Math.min(len - 3, Math.round(len * share)));
  split(s, flat ? { ...b, w: cut } : { ...b, h: cut }, names.slice(0, half), out);
  return split(s, flat ? { ...b, x: b.x + cut, w: b.w - cut } : { ...b, y: b.y + cut, h: b.h - cut }, names.slice(half), out);
}
/** Where a door on one side of a room comes out. */
const outside = (r: Room, side: Side) => (side === 0 ? { x: r.x + r.w / 2, y: r.y } : side === 2 ? { x: r.x + r.w / 2, y: r.y + r.h } : side === 1 ? { x: r.x + r.w, y: r.y + r.h / 2 } : { x: r.x, y: r.y + r.h / 2 });
/** Opens the front door on the side asked for, and returns the step outside it. */
export function front(s: Site, rooms: Room[], side: Side): [number, number] {
  const far = (r: Room) => (side === 0 ? r.y : side === 2 ? -(r.y + r.h) : side === 1 ? -(r.x + r.w) : r.x), first = rooms[0], edge = Math.min(...rooms.map(far));
  const r = far(first) === edge ? first : rooms.filter((q) => far(q) === edge).sort((a, b) => b.w * b.h - a.w * a.h)[0], at = outside(r, side), out = s.deck?.id ?? 0;
  if (s.sealed) {
    // Where there is nothing to breathe, every way in goes through an airlock
    const b = { x: side === 1 ? r.x + r.w : side === 3 ? r.x - 3 : Math.floor(at.x - 1.5), y: side === 2 ? r.y + r.h : side === 0 ? r.y - 3 : Math.floor(at.y - 1.5), w: 3, h: 3 };
    let free = b.x > 0 && b.y > 0 && b.x + 3 < s.w && b.y + 3 < s.h;
    for (let y = b.y; y < b.y + 3 && free; y++) for (let x = b.x; x < b.x + 3 && free; x++) free = s.roomAt(x, y) === out;
    if (free) {
      const lock = s.add(b, { ...roomSpec('Airlock', 'Suits on the wall, and dust on everything'), kind: 'airlock', floor: 'hazard' }), far = outside(lock, side);
      s.door(lock.id, r.id, EDGE.door, at); s.door(lock.id, out, EDGE.door, far);
      return [far.x, far.y];
    }
  }
  s.door(r.id, out, EDGE.door, at);
  const d = s.doors.filter((q) => (q.a === r.id && q.b === out) || (q.b === r.id && q.a === out)).pop();
  return d ? [d.x + (d.vertical ? 0 : 0.5), d.y + (d.vertical ? 0.5 : 0)] : [at.x, at.y];
}
/** Puts glass into outer walls, away from corners and doors. */
export function windows(s: Site, chance = 0.5) {
  if (s.sealed) return;
  if (s.deck) { panes(s, chance); return; }
  const row = s.w + 1;
  for (const [arr, step] of [[s.north, 1], [s.west, row]] as const) for (let i = step; i < arr.length - step; i++) if (arr[i] === EDGE.hull && arr[i - step] === EDGE.hull && arr[i + step] === EDGE.hull && s.rng.chance(chance)) arr[i] = EDGE.window;
  // On the ground an outer wall is built like any other
  for (const arr of [s.north, s.west]) for (let i = 0; i < arr.length; i++) if (arr[i] === EDGE.hull) arr[i] = EDGE.wall;
}

/**
 * A large building: a main hall at one end or in the middle, and rooms on both sides of the passage that leads to it.
 * One wing is often shorter than the other, or set back. Returns its rooms, main hall first.
 */
export function block(s: Site, b: Box, heart: Named, rooms: Named[]): Room[] {
  const { rng } = s, mid = rooms.length > 3 && b.w >= 22 && rng.chance(0.4), hw = Math.max(7, Math.round(b.w * (rooms.length > 5 ? 0.34 : 0.42) * rng.range(0.88, 1.08))), hx = mid ? b.x + Math.round((b.w - hw) * rng.range(0.38, 0.62)) : rng.chance(0.5) ? b.x + b.w - hw : b.x, out: Room[] = [], halls: Room[] = [];
  out.push(s.add({ x: hx, y: b.y, w: hw, h: b.h }, roomSpec(...heart)));
  const wings = [{ x: b.x, w: hx - b.x, left: true }, { x: hx + hw, w: b.x + b.w - hx - hw, left: false }].filter((k) => k.w > 3), total = wings.reduce((n, k) => n + k.w, 0), shift = rng.int(-1, 1), left = [...rooms];
  wings.forEach((k, i) => {
    const mine = left.splice(0, i === wings.length - 1 ? left.length : Math.max(1, Math.round((rooms.length * k.w) / total))), deep = Math.max(4, Math.min(b.h - 6, Math.floor((b.h - 2) / 2) + shift)), y = b.y + deep, below = b.h - deep - 2;
    // Rooms go to the two sides by turns, unless one side is cut short
    const short = mine.length > 2 && rng.chance(0.55), upper = short ? Math.ceil(mine.length * 0.6) : Math.ceil(mine.length / 2), cutTop = short && rng.chance(0.5), rows = cutTop ? [mine.slice(upper), mine.slice(0, upper)] : [mine.slice(0, upper), mine.slice(upper)];
    halls.push(s.add({ x: k.x, y, w: k.w, h: 2 }, { name: '', kind: 'hall', floor: 'metal', hall: true }));
    rows.forEach((list, top) => {
      if (!list.length) return;
      const least = list.length * 4, cut = short && (top === 0) === cutTop && k.w - 3 >= least ? Math.max(least, Math.round(k.w * rng.range(0.5, 0.75))) : k.w, full = top ? below : deep, h = full > 5 && rng.chance(0.4) ? full - rng.int(1, full > 6 ? 2 : 1) : full, x0 = k.left ? k.x + k.w - cut : k.x;
      let x = x0;
      list.forEach((r, j) => { const to = j === list.length - 1 ? x0 + cut : Math.max(x + 3, Math.round(x0 + (cut * (j + 1)) / list.length + rng.range(-0.9, 0.9))); out.push(s.add({ x, y: top ? y + 2 : y - h, w: to - x, h }, roomSpec(...r))); x = to; });
    });
  });
  out.push(...halls);
  return out;
}

export const dropAt = (s: Site, kind: string, box: Box, tries = 40, turn?: number, gap = 1): boolean => {
  for (let i = 0; i < tries; i++) {
    const side = (turn ?? s.rng.int(0, 3)) as Side, [a, b] = ASSETS[kind].size, pw = side % 2 ? b : a, ph = side % 2 ? a : b, x = s.rng.int(box.x, Math.max(box.x, box.x + box.w - pw)), y = s.rng.int(box.y, Math.max(box.y, box.y + box.h - ph));
    let ok = true;
    for (let j = 0; j < ph && ok; j++) for (let i2 = 0; i2 < pw && ok; i2++) ok = s.clear(x + i2 + 0.5, y + j + 0.5, gap * 0.5);
    if (ok && s.stand(null, kind, x, y, side)) {
      // People walk under awnings, but nothing else goes there
      if (kind === 'shade') for (let j = 0; j < ph; j++) for (let i2 = 0; i2 < pw; i2++) s.busy[cellOf(s, x + i2, y + j)] = 1;
      return true;
    }
  }
  return false;
};

// ---------------------------------------------------------------- open country

export type Wild = 'wilds' | 'camp' | 'ambush' | 'nest' | 'landing' | 'battle' | 'dig' | 'graves';

export function wildMap(set: Setting, kind: Wild): Scene {
  const city = urban(set), under = city && kind !== 'battle' && kind !== 'graves';
  if (under) set = { ...set, land: { ...set.land!, deep: true } };
  const w = 42, h = 30, s = begin(set, w, h), { rng } = s, t = s.terrain, L = LANDS[set.land!.biome], cx = rng.int(17, 25), cy = rng.int(12, 18);
  const marks: (() => void)[] = [];
  if (t) {
    if (L.liquid === 'water' && L.wet > 0.05 && rng.chance(kind === 'ambush' ? 0.25 : 0.5)) { const v = rng.chance(0.5), a = rng.range(0.15, 0.4) * (rng.chance(0.5) ? 1 : -1) + 0.5; t.tracks.push({ kind: 'river', width: rng.range(2.6, 4.6), points: v ? [[w * a, -3], [w * (a + 0.05), h * 0.5], [w * (a - 0.06), h + 3]] : [[-3, h * a], [w * 0.5, h * (a + 0.05)], [w + 3, h * (a - 0.06)]] }); }
    if (kind === 'ambush') { const a = rng.range(-3, 3); t.tracks.push({ kind: 'road', width: 4, points: [[-3, cy + a], [cx, cy], [w + 3, cy - a]] }); }
    else if (kind === 'camp' || kind === 'landing' || kind === 'dig' || kind === 'graves') { t.flats.push([cx, cy, kind === 'landing' ? 7 : kind === 'graves' ? 11 : 5, kind === 'landing' ? 6 : kind === 'graves' ? 8 : 4]); t.tracks.push({ kind: 'path', width: 1.7, points: [[cx, cy + 1], [cx + rng.range(-6, 6), cy + 9], [rng.range(6, w - 6), h + 3]] }); }
    else if (rng.chance(0.55)) t.tracks.push({ kind: 'path', width: 1.6, points: [[-3, rng.range(6, h - 6)], [w * 0.35, rng.range(9, h - 9)], [w * 0.7, rng.range(9, h - 9)], [w + 3, rng.range(6, h - 6)]] });
    if (['Barren', 'BarrenCold', 'Tomb', 'Molten', 'Shattered'].includes(t.biome) || kind === 'battle') for (let i = 0; i < (kind === 'battle' ? 13 : 6); i++) t.craters.push({ x: rng.range(0, w), y: rng.range(0, h), r: rng.range(0.8, kind === 'battle' ? 2.2 : 3), burnt: kind === 'battle' && rng.chance(0.6) });
  }
  platform(set, s, 2, under ? 'concrete' : 'paving');
  const put = (k: string, x: number, y: number, turn = 0, more = {}) => { s.prop(k, x, y, turn, more); const r = k === 'shuttle' ? 4 : k === 'truck' || k === 'rover' ? 2 : 1; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (s.has(Math.floor(x + a), Math.floor(y + b)) && Math.hypot(a, b) <= r) s.busy[cellOf(s, Math.floor(x + a), Math.floor(y + b))] = 1; };
  if (kind === 'camp') {
    put('campfire', cx, cy);
    const n = rng.int(3, 5);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + rng.range(-0.2, 0.2) + 0.5; put('tent', cx + Math.cos(a) * 5, cy + Math.sin(a) * 4.2, a + Math.PI / 2 + Math.PI / 2); }
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.2; s.prop('log', cx + Math.cos(a) * 1.9, cy + Math.sin(a) * 1.7, a + Math.PI / 2, { k: 0.8 }); }
    put('rover', cx + (rng.chance(0.5) ? 9.5 : -9.5), cy + rng.range(-3, 3), rng.range(-0.5, 0.5));
    for (const k of ['crate', 'crate', 'barrel', 'woodcrate', 'weaponrack']) dropAt(s, k, { x: cx - 5, y: cy - 4, w: 10, h: 8 }, 30, undefined, 0.5);
    marks.push(() => s.mark('Campfire', 'Seats for a dozen, and the only light for miles', cx, cy));
  } else if (kind === 'ambush') {
    put('truck', cx - 2, cy + 0.2, Math.PI / 2 + 0.12); put('rover', cx - 11, cy + 0.4, Math.PI / 2 - 0.1);
    put('barricade', cx + 6, cy - 1.2, Math.PI / 2 + 0.2); put('barricade', cx + 6.4, cy + 1.2, Math.PI / 2 - 0.15); put('log', cx + 8, cy, 1.4, { k: 1.3 });
    t?.scorch.push({ x: cx + 1, y: cy, r: 2.6 });
    s.prop('fire', cx + 0.8, cy - 0.6); for (let i = 0; i < 6; i++) s.prop(rng.pick(['crate', 'scrap', 'barrel', 'hullplate']), cx + rng.range(-5, 4), cy + rng.range(-3.4, 3.4), rng.range(0, 6), { k: 0.8 });
    for (const [x, y, a] of [[cx + 3, cy - 6, 2.9], [cx + 1, cy + 6.4, 0.2], [cx - 6, cy - 6.4, 3.3]] as const) if (s.clear(x, y, 0.4)) put('sandbags', x, y, a);
    marks.push(() => s.mark('Stopped convoy', 'The lead truck is not going anywhere', cx - 2, cy), () => s.mark('Roadblock', 'Dragged into place in a hurry', cx + 6.6, cy), () => s.mark('Firing position', 'Good cover, and a clear view of the road', cx + 3, cy - 6));
  } else if (kind === 'nest') {
    s.prop('ribs', cx - 6, cy + 1, 0.5); put('web', cx, cy); put('eggs', cx, cy, 0, { k: 1.4 });
    for (let i = 0; i < 9; i++) { const a = rng.range(0, 6.28), d = rng.range(1.6, 5); if (s.clear(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.3)) s.prop(rng.pick(['eggs', 'eggs', 'bones', 'polyp', 'tendril', 'bones']), cx + Math.cos(a) * d, cy + Math.sin(a) * d, a, { k: rng.range(0.7, 1.15) }); }
    marks.push(() => s.mark('Brood', 'Still warm. The parent is not far', cx, cy), () => s.mark('Remains', 'Something large was dragged here to be eaten', cx - 6, cy + 1));
  } else if (kind === 'landing') {
    s.add({ x: cx - 5, y: cy - 5, w: 10, h: 10 }, { name: '', kind: 'yard', floor: 'concrete', open: 'none' });
    s.prop('pad', cx, cy); put('shuttle', cx, cy, rng.pick([0, 0.4, -0.4, Math.PI]));
    for (const [a, b] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) put('floodlight', cx + a * 1.12, cy + b * 1.12, Math.atan2(-a, b) + Math.PI);
    for (const k of ['crate', 'crate', 'barrels', 'container', 'terminal']) dropAt(s, k, { x: cx - 9, y: cy - 8, w: 19, h: 17 });
    marks.push(() => s.mark('Landed shuttle', 'Engines ticking as they cool', cx, cy));
  } else if (kind === 'battle') {
    for (const side of [-1, 1]) { const x = w / 2 + side * 9; for (let i = 0; i < 9; i++) { const y = 3 + i * 3 + rng.range(-0.5, 0.5); if (rng.chance(0.78) && s.clear(x, y, 0.4)) put(rng.pick(['sandbags', 'sandbags', 'barricade']), x + rng.range(-0.6, 0.6), y, Math.PI / 2 + rng.range(-0.25, 0.25)); } }
    put('rover', w / 2 + 2, cy, 0.8); s.prop('fire', w / 2 + 2, cy); t?.scorch.push({ x: w / 2 + 2, y: cy, r: 3 });
    for (let i = 0; i < 16; i++) s.prop(rng.pick(['scrap', 'hullplate', 'scorch', 'blood', 'crate']), rng.range(2, w - 2), rng.range(2, h - 2), rng.range(0, 6), { k: rng.range(0.6, 1.1) });
    marks.push(() => s.mark('West line', 'Held to the last charge pack', w / 2 - 9, h / 2), () => s.mark('East line', 'Dug in and ranged', w / 2 + 9, h / 2), () => s.mark('Burning wreck', 'Cover, until it goes up', w / 2 + 2, cy));
  } else if (kind === 'dig') {
    s.add({ x: cx - 4, y: cy - 3, w: 8, h: 6 }, { name: '', kind: 'yard', floor: 'ancient', open: 'none' });
    s.prop('obelisk', cx, cy, 0, { k: 1.3 }); for (const [a, b] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) s.prop(rng.chance(0.6) ? 'pillar' : 'brokenpillar', cx + a, cy + b);
    for (const [a, b, r] of [[-6, -4, 1], [6, 4, 2]] as const) put('floodlight', cx + a, cy + b, r * 1.5 + 0.7);
    for (const k of ['tent', 'tent', 'crate', 'crate', 'workbench', 'generator', 'orepile', 'barrel', 'rover']) dropAt(s, k, { x: cx - 11, y: cy - 8, w: 22, h: 17 });
    marks.push(() => s.mark('The find', 'Older than anyone who has come to dig it up', cx, cy));
  } else if (kind === 'graves') {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) if (rng.chance(0.85)) { const x = cx - 7.5 + i * 3, y = cy - 6 + j * 3.2; if (Math.hypot(x - cx, y - cy) > 2 && s.clear(x, y, 0.6)) { s.prop('grave', x, y, rng.range(-0.08, 0.08)); s.keep[cellOf(s, Math.floor(x), Math.floor(y))] = 1; } }
    put('statue', cx, cy);
    for (let i = 0; i < 12; i++) s.prop(city ? 'planter' : 'fence', cx - 11 + i * 2, cy - 8.4, 0);
    marks.push(() => s.mark('Memorial', 'Names worn almost smooth', cx, cy));
  }
  nature(s, 1);
  if (t) places(s);
  if (city) {
    // An empty level held up by columns, or a square with streets leading off
    if (kind === 'graves') { const lawn = s.add({ x: cx - 10, y: cy - 8, w: 20, h: 14 }, { name: '', kind: 'yard', floor: 'soil', open: 'none' }); s.strew(lawn, ['grass', 'flowers', 'grass', 'grass'], 70); }
    if (kind === 'battle') { for (let i = 0; i < 26; i++) s.prop(rng.pick(['rubble', 'scorch', 'hullplate', 'scorch', 'scrap', 'rubble']), rng.range(3, w - 3), rng.range(3, h - 3), rng.range(0, 6), { k: rng.range(0.7, 1.5) }); for (const [x, y] of [[w * 0.3, 6], [w * 0.62, h - 7], [w * 0.72, 9]]) { put('aircar', x, y, rng.range(0, 6)); if (rng.chance(0.6)) s.prop('fire', x + 0.4, y); } }
    if (under) for (let y = 4; y < h - 2; y += 7) for (let x = 4; x < w - 2; x += 7) if (s.clear(x + 0.5, y + 0.5, 0.6)) s.stand(s.deck, 'pillar', x, y, 0, { k: 1.25 });
    dress(s, under ? 'poor' : 'plain', kind === 'graves' ? 0.5 : 0.75, (x, y) => Math.abs(y - cy) > 2 && Math.hypot(x - cx, y - cy) > 5);
    if (under) for (const x of [7, 21, 35]) s.prop('duct', x, h / 2, 0, { h });
  }
  for (const m of marks) m();
  if (city) for (const p of s.props) p.kind = INDOORS[p.kind] ?? p.kind;
  if (city) return endCity(set, s, { walls: wallsOf(set, 'plain') }, { left: 4, right: 4, top: 4, bottom: 4 }, { rows: [[cy - 2, cy + 2]] });
  return end(set, s, { walls: wallsOf(set, 'plain') });
}

/** Names what the land itself offers: high ground, a ford, dense cover. */
function places(s: Site) {
  const t = s.terrain!, best = (f: (l: ReturnType<typeof lieAt>, x: number, y: number) => number): [number, number, number] => { let m = -9, a = 0, b = 0; for (let y = 3; y < s.h - 3; y += 1.5) for (let x = 3; x < s.w - 3; x += 1.5) { const v = f(lieAt(t, x, y), x, y); if (v > m) { m = v; a = x; b = y; } } return [m, a, b]; };
  const [c, x, y] = best((l) => l.crag);
  if (c > 0.6) s.mark('High ground', 'Bare rock, hard to climb and easy to hold', x, y);
  const [d, u, v] = best((l) => l.deep), liquid = LANDS[t.biome].liquid;
  if (d > 0.8 && liquid !== 'void') s.mark(liquid === 'lava' ? 'Lava' : liquid === 'acid' ? 'Acid pool' : liquid === 'ice' ? 'Thin ice' : 'Deep water', liquid === 'lava' ? 'Hot enough to kill from a square away' : liquid === 'acid' ? 'Eats through boots, then feet' : liquid === 'ice' ? 'Holds one at a time, perhaps' : 'Over the head of anyone in armor', u, v);
  const trees = s.props.filter((p) => ['tree', 'conifer', 'palm', 'fungus'].includes(p.kind)), thick = trees.map((p) => ({ p, n: trees.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < 4).length })).sort((p, q) => q.n - p.n)[0];
  if (thick?.n > 5) s.mark('Thicket', 'Nothing can be seen from one side to the other', Math.min(s.w - 2, Math.max(2, thick.p.x)), Math.min(s.h - 2, Math.max(2, thick.p.y)));
}

// ---------------------------------------------------------------- under the ground

const rockOf = (set: Setting) => (set.land ? blend(LANDS[set.land.biome].rock, rgb('#6a625a'), 0.4) : rgb('#6a625a'));

/** Hollows out a cave: noise first, then neighbors deciding for each other, then the largest hollow kept. */
function hollow(s: Site, open: number, keep: (x: number, y: number) => boolean | null): Uint8Array {
  const { w, h, rng } = s;
  let a = new Uint8Array(w * h).map((_, i) => { const x = i % w, y = Math.floor(i / w), k = keep(x, y); return k === null ? (x > 1 && y > 1 && x < w - 2 && y < h - 2 && rng.chance(open) ? 1 : 0) : k ? 1 : 0; });
  for (let n = 0; n < 5; n++) a = a.map((v, i) => { const x = i % w, y = Math.floor(i / w), k = keep(x, y); if (k !== null) return k ? 1 : 0; let c = 0; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) if ((p || q) && s.has(x + p, y + q)) c += a[(y + q) * w + x + p]; return c > 4 || (c === 4 && v) ? 1 : 0; });
  // Pockets are joined to the main cave by the shortest way
  const label = new Int32Array(w * h), groups: number[][] = [];
  for (let i = 0; i < a.length; i++) if (a[i] && !label[i]) { const g = [i], id = groups.length + 1; label[i] = id; for (let k = 0; k < g.length; k++) for (const d of [1, -1, w, -w]) { const j = g[k] + d; if (j >= 0 && j < a.length && a[j] && !label[j] && Math.abs((j % w) - (g[k] % w)) < 2) { label[j] = id; g.push(j); } } groups.push(g); }
  groups.sort((p, q) => q.length - p.length);
  const main = groups[0] ?? [];
  for (const g of groups.slice(1)) {
    if (g.length < 7) { for (const i of g) a[i] = 0; continue; }
    let best = [1e9, 0, 0];
    for (const i of g) for (const j of main) { const d = Math.hypot((i % w) - (j % w), Math.floor(i / w) - Math.floor(j / w)); if (d < best[0]) best = [d, i, j]; }
    const [d, i, j] = best;
    for (let k = 0; k <= d * 2; k++) { const x = Math.round((i % w) + (((j % w) - (i % w)) * k) / (d * 2)), y = Math.round(Math.floor(i / w) + ((Math.floor(j / w) - Math.floor(i / w)) * k) / (d * 2)); for (const [p, q] of [[0, 0], [1, 0], [0, 1]]) if (s.has(x + p, y + q)) a[(y + q) * w + x + p] = 1; }
    main.push(...g);
  }
  return a;
}

export function caveMap(set: Setting, kind: 'cave' | 'nest' | 'mine' | 'hideout'): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(38, 48), h = first.int(28, 36), s = begin({ ...set, land: set.land ?? { biome: 'Barren' } }, w, h), { rng } = s, my = rng.int(9, h - 10), back = kind !== 'mine' && rng.chance(0.35) ? rng.int(7, h - 8) : -9;
  s.terrain ??= terrainOf({ ...set, land: { biome: 'Barren' } }, hashString(set.seed));
  const t = s.terrain, L = LANDS[t.biome];
  if (L.liquid !== 'lava') t.wet = L.wet > 0.05 ? 0.7 : 0;
  t.hills = 0;
  t.under = true;
  // Drifts of a mine: one from the way in, and others that leave it where the seam split
  const drifts: [number, number][][] = [];
  if (kind === 'mine') {
    const drift = (x: number, y: number, dir: number, steps: number) => { const line: [number, number][] = [[x, y]]; for (let i = 0; i < steps; i++) { dir += rng.range(-0.3, 0.3); const ex = Math.cos(dir) * 2, ey = Math.sin(dir) * 2; if (x + ex < 0 || x + ex > w - 5 || y + ey < 4 || y + ey > h - 4) { dir += (y + ey < 4 ? 0.7 : y + ey > h - 4 ? -0.7 : 0) * (Math.cos(dir) >= 0 ? 1 : -1); if (x + ex > w - 5 || x + ex < 5) break; continue; } x += ex; y += ey; line.push([x, y]); } return line; };
    const main = drift(0, my + 0.5, rng.range(-0.25, 0.25), rng.int(15, 23));
    drifts.push(main);
    // A side drift that would run back into another is dug somewhere else
    for (let i = 0, want = rng.int(1, 3) + 1; i < 40 && drifts.length < want; i++) {
      const k = rng.int(3, Math.max(4, main.length - 4)), [x, y] = main[Math.min(k, main.length - 2)], [u, v] = main[Math.min(k, main.length - 2) + 1], line = drift(x, y, Math.atan2(v - y, u - x) + rng.pick([-1, 1]) * rng.range(0.9, 1.4), rng.int(5, 11));
      if (line.length > 4 && line.every(([a, b], j) => j < 3 || drifts.every((l) => l.every(([c, d]) => Math.hypot(a - c, b - d) > Math.min(5, j * 1.4))))) drifts.push(line);
    }
  }
  const onDrift = (x: number, y: number) => drifts.some((l) => l.some(([a, b]) => Math.hypot(a - x - 0.5, b - y - 0.5) < 1.75));
  const inside = hollow(s, kind === 'mine' ? rng.range(0.37, 0.43) : rng.range(0.47, 0.525), (x, y) => ((x < 3 && Math.abs(y - my) < 2) || (x > w - 4 && Math.abs(y - back) < 2) || onDrift(x, y) ? true : null));
  s.inside = inside;
  const free = (x: number, y: number, r = 1) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (!s.has(x + a, y + b) || !inside[cellOf(s, x + a, y + b)] || s.busy[cellOf(s, x + a, y + b)]) return false; return lieAt(t, x + 0.5, y + 0.5).deep < -0.1; };
  const open: [number, number][] = [];
  for (let y = 2; y < h - 2; y++) for (let x = 3; x < w - 2; x++) if (free(x, y)) open.push([x, y]);
  const spot = (score: (x: number, y: number) => number, r = 1): [number, number] => open.filter(([x, y]) => free(x, y, r)).sort((a, b) => score(b[0], b[1]) - score(a[0], a[1]))[0] ?? [Math.floor(w / 2), my];
  const last = drifts[0]?.[drifts[0].length - 1], [fx, fy] = last ? spot((x, y) => -Math.hypot(x - last[0], y - last[1]), 1) : back > 0 ? spot((x, y) => Math.min(x, w - x) + Math.abs(y - my) * 0.8, 2) : spot((x, y) => x + Math.abs(y - my) * 0.5, 2);
  if (kind === 'mine') {
    for (const l of drifts) for (let i = 1; i < l.length; i++) {
      const [a, b] = l[i - 1], [c, d] = l[i], m: [number, number] = [(a + c) / 2, (b + d) / 2];
      if (l === drifts[0] || i > 1) s.prop('rail', ...m, Math.atan2(d - b, c - a) + Math.PI / 2);
      for (const [x, y] of [[a, b], m, [c, d]]) if (s.has(Math.floor(x), Math.floor(y)) && inside[cellOf(s, Math.floor(x), Math.floor(y))]) s.keep[cellOf(s, Math.floor(x), Math.floor(y))] = 1;
    }
    for (const l of drifts) { const i = rng.int(1, Math.max(1, l.length - 3)); if (l[i + 1]) s.prop('minecart', (l[i][0] + l[i + 1][0]) / 2, (l[i][1] + l[i + 1][1]) / 2, Math.atan2(l[i + 1][1] - l[i][1], l[i + 1][0] - l[i][0]) + Math.PI / 2, { k: 0.95 }); }
    drifts.slice(1).forEach((l, i) => { const [x, y] = l[l.length - 1]; if (l.length > 3) { s.mark(['Side drift', 'Old drift', 'Far drift'][i], ['A thinner seam, and fewer props', 'Boarded up, and then opened again', 'Worked out, and left as it was'][i], x, y); const at = spot((a, b) => -Math.hypot(a - x, b - y), 1); s.stand(null, rng.pick(['orepile', 'crate', 'barrels', 'workbench']), ...at); s.lamps.push({ x, y, r: 5, color: rgb('#ffc27a'), power: 0.6 }); } });
    s.stand(null, 'drill', fx - 1, fy - 1);
    for (const k of ['orepile', 'orepile', 'orepile', 'generator', 'crate', 'crate', 'barrels', 'workbench', 'locker']) { const [x, y] = rng.pick(open); s.stand(null, k, x, y, rng.int(0, 3) as Side); }
    s.mark('Working face', 'The seam runs on into the dark', fx, fy);
  } else if (kind === 'nest') {
    s.prop('web', fx + 0.5, fy + 0.5, 0, { k: 1.5 }); s.prop('eggs', fx + 0.5, fy + 0.5, 0, { k: 1.5 }); s.prop('ribs', ...spot((x, y) => -Math.abs(x - w / 2) - Math.abs(y - h / 2), 2), 0.6);
    for (let i = 0; i < 26; i++) { const [x, y] = rng.pick(open), near = Math.hypot(x - fx, y - fy) < 13; s.prop(rng.pick(near ? ['eggs', 'eggs', 'tendril', 'web', 'polyp', 'bones'] : ['bones', 'web', 'bones', 'tendril']), x + rng.next(), y + rng.next(), rng.range(0, 6.28), { k: rng.range(0.7, 1.1) }); }
    s.mark('Brood chamber', 'Everything here leads to it', fx, fy);
  } else if (kind === 'hideout') {
    s.stand(null, 'campfire', fx, fy);
    for (const [dx, dy] of [[-4, -1], [2, -3], [1, 3]]) s.stand(null, 'tent', fx + dx, fy + dy, 0);
    for (const k of ['bunk', 'bunk', 'bunk', 'table', 'weaponrack', 'weaponrack', 'crate', 'crate', 'crate', 'barrels', 'woodcrate', 'woodcrate', 'generator', 'terminal', 'container', 'lantern', 'lantern']) { const [x, y] = rng.pick(open); s.stand(null, k, x, y, rng.int(0, 3) as Side); }
    for (const d of [-1, 1]) s.stand(null, 'sandbags', 6, my + (d < 0 ? -1 : 1), 1);
    s.mark('Common fire', 'Loot, bunks, and whoever is awake', fx, fy); s.mark('Lookout', 'Sandbags facing the entrance', 7, my);
  } else {
    for (const k of ['crystals', 'crystals', 'crystals']) { const [x, y] = rng.pick(open); s.prop(k, x + 0.5, y + 0.5, rng.range(0, 6)); }
    s.prop('crystals', fx + 0.5, fy + 0.5, 0, { k: 1.4 });
    s.mark('Crystal hollow', 'The only light that comes from inside', fx, fy);
  }
  const damp = L.wet > 0.05, low = ['Molten', 'Barren', 'Arid', 'Desert', 'BarrenCold'].includes(t.biome) ? ['rocks', 'pebbles', 'boulder'] : t.biome === 'Frozen' || t.biome === 'Arctic' ? ['icespire', 'rocks', 'pebbles'] : ['rocks', 'pebbles', 'fungus', 'boulder', 'fungus'];
  for (let i = 0; i < 90; i++) { const [cx, cy] = rng.pick(open), x = cx + rng.next(), y = cy + rng.next(), k = rng.pick(low), size = rng.range(0.45, 0.85); if (!s.keep[cellOf(s, cx, cy)] && !s.props.some((p) => Math.hypot(p.x - x, p.y - y) < (ASSETS[p.kind].size[0] + ASSETS[p.kind].size[1]) * 0.3 + size)) s.prop(k, x, y, rng.range(0, 6), { k: size }); }
  const glow = kind === 'cave' ? rgb(damp ? '#7fd9c4' : '#b9a6ff') : kind === 'nest' ? rgb('#ff9c86') : rgb('#ffc27a');
  for (let i = 0; i < 9; i++) { const [x, y] = rng.pick(open); if (kind === 'mine' || kind === 'hideout') s.prop('lantern', x + 0.5, y + 0.5); else s.lamps.push({ x: x + 0.5, y: y + 0.5, r: 6, color: glow, power: 0.55 }); }
  s.lamps.push({ x: 0.5, y: my + 0.5, r: 9, color: rgb('#dbe8ff'), power: 0.9 }, { x: fx, y: fy, r: 8, color: glow, power: 0.8 });
  s.mark('Way in', 'Daylight, and the way back out', 1.6, my + 0.5);
  if (back > 0) { s.lamps.push({ x: w - 0.5, y: back + 0.5, r: 8, color: rgb('#dbe8ff'), power: 0.8 }); s.mark('Back way', 'Narrow, and not on anyone’s map', w - 1.6, back + 0.5); }
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set, 'plain'), air: airOf(set, 'under'), cave: { rock: rockOf(set), seed: t.seed, inside } });
}

/** How a building is laid out: a hall with rooms along a passage, or one of the plans that take more depth. */
type Body = 'block' | Exclude<Scheme, 'loop'>;
/** Builds it, and returns its rooms, main hall first. */
function body(s: Site, b: Box, kind: Body, heart: Named, rooms: Named[], round = false): Room[] {
  if (kind === 'block') return block(s, b, heart, rooms);
  const p = plan(s, b, kind, roomSpec(...heart), rooms.map((r) => roomSpec(...r)), { round, scale: 1.08, size: [Math.max(8, Math.round(b.w * 0.36)), Math.max(7, Math.round(b.h * 0.48))] });
  return [p.heart, ...p.rooms, ...p.halls];
}

/** A place that has come down: the rooms it had, less what time and fire took. It was one building, or a temple, or several around a square. */
export function ruinMap(set: Setting, rooms: Named[], old: boolean): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), form = first.pick(['one', 'one', 'scatter', 'scatter', old ? 'temple' : 'one'] as const), w = first.int(42, 49), h = first.int(32, 38), s = begin(set, w, h, 0.95), { rng } = s, cx = w / 2, cy = h / 2;
  platform(set, s);
  const all: Room[] = [], ways: [number, number][] = [], base = s.deck ? new Set([s.deck.id]) : undefined, city = urban(set);
  const crumble = () => { if (old) for (const r of all) r.floor = r.open ? 'stone' : r.hall ? 'stone' : rng.pick(['stone', 'marble', 'brick', 'stone'] as FloorKind[]); };
  if (form === 'one') {
    const deep = rng.int(17, 20), kind = rng.pick(['block', 'bent', 'cross', 'fork', 'spine', 'ring', 'court'] as Body[]), bh = kind === 'block' || kind === 'spine' ? rng.int(14, 17) : deep, bw = rng.int(23, 28), b = { x: Math.round((w - bw) / 2) + rng.int(-3, 3), y: Math.round((h - bh) / 2) + rng.int(-2, 1), w: bw, h: bh };
    all.push(...body(s, b, kind, rooms[0], rooms.slice(1), old && rng.chance(0.5)));
    s.connect(0.5); ways.push(front(s, all, 2)); front(s, [...all].reverse(), rng.pick([1, 3]));
  } else if (form === 'temple') {
    // A porch of pillars, the hall behind it, and rooms in pairs to the sides
    const hw = rng.int(5, 6) * 2, hh = rng.int(9, 12), x = Math.floor(cx) - hw / 2, y = Math.floor(cy) - Math.floor(hh / 2) - 2, side = rng.int(5, 6), left = rooms.slice(1);
    all.push(s.add({ x, y, w: hw, h: hh }, { ...roomSpec(...rooms[0]), cut: rng.chance(0.4) ? [3, 3, 0, 0] : undefined }));
    const wing = rng.int(5, 7), at = y + rng.int(3, hh - wing);
    for (const d of [0, 1]) { const n = left.shift(); if (n) all.push(s.add({ x: d ? x + hw : x - side, y: at, w: side, h: wing }, roomSpec(...n))); }
    const n = left.shift(); if (n) all.push(s.add({ x: x + 2, y: y - 5, w: hw - 4, h: 5 }, roomSpec(...n)));
    const porch = s.add({ x: x - 2, y: y + hh, w: hw + 4, h: rng.int(4, 5) }, { name: 'Porch', note: 'Steps, and the stumps of pillars', kind: 'yard', floor: 'stone', open: 'none' });
    all.push(porch);
    s.connect(0.4); s.door(all[0].id, porch.id, EDGE.gap, { x: x + hw / 2, y: y + hh });
    for (let px = porch.x; px < porch.x + porch.w; px += 2) for (const py of [porch.y, porch.y + porch.h - 1]) if (Math.abs(px + 0.5 - cx) > 1.6) s.stand(porch, rng.chance(0.6) ? 'pillar' : 'brokenpillar', px, py);
    ways.push([cx, porch.y + porch.h]);
  } else {
    // Buildings of their own around an open square, two of them sometimes wall to wall
    const list = [...rooms, ...(rooms.length < 6 ? ([['House'], ['Shed store']] as Named[]) : [])];
    list.forEach((n, i) => {
      const spec = roomSpec(...n), [a, b] = sizeFor(s, spec.kind, i ? 1.1 : 1.4), side = rng.chance(0.5), rw = Math.max(5, side ? a : b), rh = Math.max(5, side ? b : a), beside = i > 1 && rng.chance(0.3) ? hang(s, spec, [rw, rh], { along: all.slice(1), area: { x: 5, y: 5, w: w - 10, h: h - 10 }, gap: 2 }) : null;
      let best: Box | null = null, most = -Infinity;
      if (!beside) for (let k = 0; k < 140; k++) { const q = { x: rng.int(5, w - 5 - rw), y: rng.int(5, h - 5 - rh), w: rw, h: rh }, d = Math.hypot((q.x + rw / 2 - cx) * 0.8, q.y + rh / 2 - cy), v = -Math.abs(d - (i ? 11.5 : 7)) + rng.range(0, 3); if (v > most && vacant(s, q, { x: 5, y: 5, w: w - 10, h: h - 10 }, 3, base)) [most, best] = [v, q]; }
      const r = beside ?? (best && s.add(best, spec));
      if (!r) return;
      all.push(r);
      const dx = cx - r.x - r.w / 2, dy = cy - r.y - r.h / 2;
      ways.push(front(s, [r], Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0));
    });
  }
  crumble();
  const e = extent(all), t = s.terrain;
  if (t) {
    t.flats.push([e.x + e.w / 2, e.y + e.h / 2, e.w / 2 - 1, e.h / 2 - 1]);
    const out: [number, number] = [cx + rng.range(-9, 9), h + 3], hub: [number, number] = form === 'scatter' ? [cx, cy] : [ways[0][0], ways[0][1] + 2];
    t.tracks.push({ kind: 'path', width: 1.8, points: [form === 'scatter' ? hub : ways[0], [(hub[0] + out[0]) / 2 + rng.range(-2, 2), (hub[1] + h) / 2 + 1], out] });
    if (form === 'scatter') for (const p of ways) t.tracks.push({ kind: 'path', width: 1.2, points: [p, [(p[0] + cx) / 2 + rng.range(-1, 1), (p[1] + cy) / 2 + rng.range(-1, 1)], hub] });
  }
  s.wallUp(EDGE.wall);
  // Walls fall in stretches, and the ground takes the floor back
  const gone = (x: number, y: number) => fbm(x * 0.16, y * 0.16, hashString(set.seed) % 999, 3);
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) for (const v of [true, false]) { const e = s.edge(x, y, v); if (e === EDGE.slant) continue; if (e && (gone(x, y) > 0.55 || rng.chance(0.13))) { s.setEdge(x, y, v, 0); if (rng.chance(0.4)) s.prop(rng.pick(['rubble', 'rocks', 'rubble', 'pebbles']), x + 0.5, y + 0.3, rng.range(0, 6), { k: rng.range(0.5, 0.95) }); } else if (e === EDGE.door && rng.chance(0.75)) s.setEdge(x, y, v, EDGE.gap); }
  if (t || city) for (const r of all) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = cellOf(s, x, y); if (s.cells[i] === r.id && !s.slants[i] && !s.busy[i] && gone(x + 0.5, y + 0.5) > (city ? 0.66 : 0.6)) s.cells[i] = 0; }
  for (const r of all) { if (r.hall || r.open) continue; s.strew(r, old ? ['brokenpillar', 'rubble', 'pebbles', 'statue', 'vines', 'pillar'] : ['rubble', 'scrap', 'scorch', 'crate', 'locker', 'hullplate'], 4); if (rng.chance(0.4)) s.strew(r, ['bones', 'chair', 'table', 'pebbles'], 2); }
  if (old) s.middle(all[0], rng.pick(['altar', 'statue', 'obelisk']));
  if (form === 'scatter') { const k = old ? rng.pick(['well', 'statue', 'obelisk', 'brokenpillar']) : rng.pick(['fountain', 'well', 'barricade', 'campfire']); if (s.clear(cx, cy, 1)) s.prop(k, cx, cy); }
  nature(s, 0.9);
  if (city) dress(s, 'poor', 0.8);
  places0(s, all);
  if (city) return endCity(set, s, { walls: wallsOf(set, old ? 'rich' : 'plain') }, { left: 4, right: 4, top: 4, bottom: 3 }, { rows: [[h - 4, h - 1]], columns: [[2, 5]] });
  return end(set, s, { walls: wallsOf(set, old ? 'rich' : 'plain') });
}
const places0 = (s: Site, all: Room[]) => { for (const r of all) if (!r.hall && r.name) s.mark(r.name, r.note || 'What is left of it', r.x + r.w / 2, r.y + r.h / 2); };

// ---------------------------------------------------------------- built places

export interface Works {
  heart: Named;
  rooms: Named[];
  /** What stands in the yard */
  yard: string[];
  around: 'none' | 'fence' | 'wall';
  tone: 'rich' | 'plain' | 'poor';
  /** Smaller buildings of its own */
  sheds?: Named[];
  size?: [number, number];
}

/** One large building in its yard, with a way in, whatever it stores and drives, and a fence if it needs one. */
export function worksMap(set: Setting, W: Works): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), [aw, ah] = W.size ?? [26, 14], form = W.rooms.length < 4 ? 'block' : first.pick(['block', 'block', 'bent', 'cross', 'fork', 'ring', 'spine', ...(homeHere(set) === 'sealed' ? [] : ['court'])] as Body[]), deep = form !== 'block' && form !== 'spine', bw = aw + first.int(-1, 4), bh = (deep ? Math.max(18, ah + 3) : ah) + first.int(0, 2), lm = first.int(9, 13), w = bw + lm + first.int(9, 13), h = bh + 18, s = begin(set, w, h), { rng } = s, bx = lm, by = 6, home = homeHere(set), gx = bx + Math.floor(bw / 2) + rng.int(-5, 5);
  const roadY = h - 3, city = urban(set);
  s.sealed = home === 'sealed';
  s.fitted = W.tone === 'plain' && !/bar|hall$/i.test(W.heart[0]);
  if (s.terrain) { s.terrain.flats.push([w / 2, h / 2 - 1, w / 2 - (W.around === 'none' ? 6 : 3), h / 2 - (W.around === 'none' ? 5 : 3)]); s.terrain.tracks.push({ kind: 'road', width: 4, points: [[-3, roadY], [w + 3, roadY]] }); }
  platform(set, s, 1);
  if (city) street(s, roadY - 2);
  const all = body(s, { x: bx, y: by, w: bw, h: bh }, form, W.heart, W.rooms);
  const sheds: Room[] = [];
  const lead = rng.int(0, 1), drop = [rng.int(0, 3), rng.int(0, 3)];
  (W.sheds ?? []).forEach((n, i) => { const right = (i + lead) % 2, y = by + drop[right] + Math.floor(i / 2) * 8; sheds.push(s.add({ x: right ? w - 8 : 3, y, w: 5, h: rng.int(5, 6) }, roomSpec(...n))); });
  s.connect(0.22);
  const [dx, dy] = front(s, all, 2);
  front(s, all.slice().reverse(), rng.pick([0, 1, 3]));
  const steps = sheds.map((r) => front(s, [r], 2));
  s.wallUp();
  windows(s, W.around === 'wall' ? 0.12 : 0.4);
  // The yard in front of the doors
  const yard = { x: 3, y: by + bh, w: w - 6, h: h - by - bh - 5 };
  if (s.terrain) { const t = s.terrain; t.tracks.push({ kind: 'path', width: 2.6, points: [[dx, dy + 0.5], [gx, dy + 4], [gx, roadY]] }); for (const [x, y] of steps) t.tracks.push({ kind: 'path', width: 1.3, points: [[x, y + 0.5], [x, by + bh + 2], [gx, by + bh + 3]] }); }
  for (let y = Math.floor(dy); y < h; y++) for (const x of [gx - 1, gx]) if (s.has(x, y)) s.keep[cellOf(s, x, y)] = 1;
  furnish(s);
  const fy = h - 6;
  if (W.around !== 'none') {
    const gate = (x: number) => Math.abs(x + 0.5 - gx) < 2;
    if (W.around === 'wall') {
      for (let x = 1; x < w - 1; x++) { s.setEdge(x, 3, false, EDGE.wall); if (!gate(x)) s.setEdge(x, fy, false, EDGE.wall); }
      for (let y = 3; y < fy; y++) { s.setEdge(1, y, true, EDGE.wall); s.setEdge(w - 1, y, true, EDGE.wall); }
      for (const [x, y, a] of [[2.6, 4.6, -0.8], [w - 2.6, 4.6, 0.8], [2.6, fy - 1.6, -2.3], [w - 2.6, fy - 1.6, 2.3]] as const) { if (!s.roomAt(Math.floor(x), Math.floor(y))) s.prop('turret', x, y, a, { k: 0.9 }); }
    } else {
      for (let x = 1; x < w - 2; x += 2) { s.prop('fence', x + 1, 3, 0); if (!gate(x) && !gate(x + 1)) s.prop('fence', x + 1, fy, 0); }
      for (let y = 3; y < fy - 1; y += 2) for (const x of [1, w - 1]) s.prop('fence', x, y + 1, Math.PI / 2);
    }
    s.prop('gate', gx, fy, Math.PI / 2);
    s.mark('Gate', W.around === 'wall' ? 'The only way through the wall' : 'Chained at night', gx, fy);
  }
  for (const k of city ? W.yard.map((k) => INDOORS[k] ?? k) : W.yard) if (!dropAt(s, k, { x: 3, y: by - 2, w: w - 7, h: fy - by + 1 }, 60)) dropAt(s, k, yard, 30);
  for (const x of [gx - 6, gx + 6]) if (s.clear(x, fy - 1, 0.5)) s.prop('lamppost', x, fy - 1.2, 0);
  for (let x = 6; x < w; x += 13) if (Math.abs(x - gx) > 2) s.prop('lamppost', x, roadY - 2.7, 0);
  const inYard = (x: number, y: number) => W.around === 'none' ? s.clear(x, y, 1) : y < 2 || y > fy + 0.6 || x < 0.6 || x > w - 0.6 || (W.tone === 'rich' && rng.chance(0.3));
  nature(s, W.tone === 'rich' ? 1 : 0.7, (x, y) => inYard(x, y) && !s.props.some((p) => p.kind === 'fence' && Math.hypot(p.x - x, p.y - y) < 1.2));
  s.nameRooms();
  if (city) {
    sign(s, dx, dy, 2);
    dress(s, W.tone, 0.9, (x, y) => y < roadY - 3 && (y < fy - 2 || y >= fy) && Math.abs(x - gx) > 2);
    return endCity(set, s, { walls: wallsOf(set, W.tone) }, { left: 5, right: 5, top: 4 }, { rows: [[fy, h]] });
  }
  return end(set, s, { walls: wallsOf(set, W.tone) });
}

/** What takes the place of things that need open ground. */
const INDOORS: Record<string, string> = { haystack: 'crate', well: 'holo', crop: 'planter', campfire: 'brazier', log: 'bench', orepile: 'container', silo: 'tank', minecart: 'crate', plant: 'citytree', rover: 'aircar', fountain: 'fountain' };
/** A roadway from one edge of the map to the other, with its lanes marked in light. */
export function street(s: Site, y: number, wide = 4) {
  s.add({ x: 0, y, w: s.w, h: wide }, { name: '', kind: 'yard', floor: s.look.old ? 'stone' : 'roadway', open: 'none' });
  if (s.look.old) return;
  for (let x = -10; x < s.w + 10; x += 4) s.prop('lane', x, y + wide / 2, 0, { w: 2.1 });
  for (const e of [y + 0.12, y + wide - 0.12]) for (let x = -16; x < s.w + 8; x += 8) s.prop('lane', x + 4, e, 0, { w: 8.1, tint: scale(s.look.tint, 0.5) });
}

export const HOMES: Named[][] = [[['Family house']], [['House kitchen'], ['Bunk room'], ['Washroom']], [['House kitchen'], ['Bunk room'], ['Washroom'], ['Stores']], [['Living room lounge'], ['Private bedroom'], ['Washroom'], ['Galley']]];

export interface Town { /** How large the place is; a town if not said */ level?: Level; /** Behind a wall, with a gate */ walled?: boolean; shops: Named[][]; crossing: boolean; square?: boolean; tone: Works['tone']; stalls: number }

/** A bed of tilled soil with something growing in rows. */
export function patch(s: Site, b: Box): Room | null {
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (!s.has(x, y) || s.cells[cellOf(s, x, y)] || s.busy[cellOf(s, x, y)] || s.keep[cellOf(s, x, y)]) return null;
  const r = s.add(b, { name: '', kind: 'yard', floor: 'soil', open: 'none' }), ripe = s.rng.range(0.75, 1.15);
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (s.rng.chance(0.93)) s.prop('crop', x + 0.5, y + 0.5, 0, { k: ripe * s.rng.range(0.88, 1.08) });
  return r;
}

/** Glass on every side of the rooms given, doors aside. */
export function glaze(s: Site, rooms: Room[]) {
  for (const r of rooms) for (let y = r.y; y <= r.y + r.h; y++) for (let x = r.x; x <= r.x + r.w; x++) for (const v of [true, false]) if ((v ? y < r.y + r.h && (x === r.x || x === r.x + r.w) : x < r.x + r.w && (y === r.y || y === r.y + r.h)) && (s.edge(x, y, v) === EDGE.wall || s.edge(x, y, v) === EDGE.hull)) s.setEdge(x, y, v, EDGE.window);
}

export function portMap(set: Setting): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), form = first.pick(['row', 'corner', 'field'] as const), pads = form === 'field' ? 4 : first.int(form === 'row' ? 2 : 3, 4), row = form === 'corner' ? pads - 1 : form === 'field' ? 2 : pads, tall = form === 'field' ? 28 : 15;
  const w = Math.max(form === 'row' ? 46 : 50, row * 14 + first.int(9, 13)), h = tall + first.int(23, 26), s = begin(set, w, h), { rng } = s, t = s.terrain, roadY = h - 3, side = form === 'corner' ? 15 : 0, bw = Math.min(rng.int(26, 33), w - side - 14), bx = rng.int(8, w - side - bw - 5), top = tall + 5, door = bx + Math.floor(bw / 2);
  s.sealed = homeHere(set) === 'sealed';
  if (t) { t.flats.push([w / 2, h / 2, w / 2 - 2, h / 2 - 2]); t.tracks.push({ kind: 'road', width: 4, points: [[-3, roadY], [w + 3, roadY]] }, { kind: 'path', width: 3, points: [[door, top + 4], [door, roadY]] }); }
  platform(set, s, 1);
  const city = urban(set);
  if (city) { street(s, roadY - 2); shaft(s, { x: 0, y: 0, w, h: 2 }); }
  const yard = (b: Box) => s.add(b, { name: '', kind: 'yard', floor: 'concrete', open: 'none' }), apron = yard({ x: 3, y: 2, w: w - 6, h: tall }), more = side ? yard({ x: w - 3 - side, y: 2 + tall, w: side, h: h - tall - 9 }) : null;
  const all = body(s, { x: bx, y: top, w: bw, h: rng.int(11, 12) }, rng.pick(['block', 'block', 'spine'] as Body[]), ['Terminal concourse', 'Queues, food, and people waiting for someone'], rng.shuffle([['Customs office'], ['Traffic control'], ['Security post'], ['Bonded store vault'], ['Crew hostel bunks'], ['Bar'], ['Freight office'], ['Quarantine infirmary'], ['Chandler’s shop']] as Named[]).slice(0, rng.int(5, 7)));
  s.connect(0.1); front(s, all, 2); front(s, all, 0); front(s, all.slice().reverse(), rng.pick([0, 3]));
  s.wallUp(); windows(s, 0.55); furnish(s);
  // Pads in a row, around a corner, or in two rows that do not quite line up
  const at: [number, number][] = [], step = (w - 12) / row;
  for (let i = 0; i < row; i++) at.push([Math.floor(6 + step * (i + 0.5)) + 0.5 + (form === 'field' ? -1.5 : 0), 9.5 + (form === 'row' && row < 4 ? rng.int(-1, 1) : 0)]);
  if (more) at.push([more.x + 7.5, Math.min(more.y + 7.5, h - 13)]);
  if (form === 'field') for (let i = 0; i < 2; i++) at.push([Math.floor(6 + step * (i + 0.5)) + 1.5 + rng.int(0, 2), 22.5]);
  const empty = rng.int(0, at.length);
  at.forEach(([x, y], i) => { s.prop('pad', x, y); const full = i !== empty && (i === 0 || rng.chance(0.8)); if (full) s.prop(rng.pick(['shuttle', 'shuttle', 'fighter']), x, y, rng.pick([0, Math.PI, Math.PI / 2, -Math.PI / 2]) + rng.range(-0.3, 0.3)); for (let b = -4; b < 5; b++) for (let a = -4; a < 5; a++) s.busy[cellOf(s, Math.floor(x + a), Math.floor(y + b))] = 1; s.mark(`Pad ${i + 1}`, full ? 'Occupied' : 'Clear to land', x, y); });
  for (let i = 0; i < at.length * 2; i++) dropAt(s, 'floodlight', more && i % 3 === 2 ? more : apron, 12, undefined, 0.8);
  for (const k of ['crate', 'crate', 'barrels', 'crate']) dropAt(s, k, apron, 30);
  const right = w - side - bx - bw - 4;
  for (let i = 0; i < 8; i++) dropAt(s, 'container', i % 2 ? { x: bx + bw + 1, y: top - 2, w: Math.max(3, right), h: 12 } : { x: 3, y: top - 2, w: Math.max(3, bx - 4), h: 12 }, 30, rng.chance(0.8) ? 0 : 1, 1.2);
  dropAt(s, 'truck', { x: 6, y: h - 9, w: 16, h: 2 }, 30, 1, 0.6); dropAt(s, 'rover', { x: w - 22, y: h - 9, w: 14, h: 2 }, 30, 1, 0.6);
  for (let x = 8; x < w; x += 12) s.prop('lamppost', x, roadY - 2.7, 0);
  nature(s, 0.5, (_x, y) => y > tall + 2);
  s.nameRooms();
  if (city) { dress(s, 'plain', 0.7, (_x, y) => y > tall + 2 && y < roadY - 3); return endCity(set, s, { walls: wallsOf(set, 'plain') }, { left: 4, right: 4 }, { rows: [[-1, tall + 3], [h - 6, h]] }); }
  return end(set, s, { walls: wallsOf(set, 'plain') });
}

/** Rocks adrift, and something among them worth coming for. */
export function asteroidMap(set: Setting, what: 'mine' | 'wreck' | 'pirates'): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(42, 52), h = first.int(30, 40), s = new Site(w, h, set.seed, { ...lookOf(set), stone: rgb('#847a70') }), { rng } = s, rocks: [number, number, number][] = [];
  const put = (k: string, x: number, y: number, r: number, scaleBy = 1, turn = rng.range(0, 6.28)) => { s.prop(k, x, y, turn, { k: scaleBy }); rocks.push([x, y, r]); };
  /** A place with room to spare, as good as can be found. */
  const place = (r: number, like: (x: number, y: number) => number, rim = r * 0.8): [number, number] | null => {
    let best: [number, number] | null = null, most = -Infinity;
    for (let i = 0; i < 160; i++) { const x = rng.range(rim, w - rim), y = rng.range(rim, h - rim); if (rocks.some(([a, b, c]) => Math.hypot(a - x, b - y) < c + r + 0.5)) continue; const v = like(x, y) + rng.range(0, 3); if (v > most) [most, best] = [v, [x, y]]; }
    return best;
  };
  // The field runs across the map in a band, a cloud, or an arc around something larger off the edge
  const form = rng.pick(['band', 'band', 'cloud', 'arc', 'pair'] as const), a = rng.range(0, Math.PI), nx = -Math.sin(a), ny = Math.cos(a), far: [number, number] = [w / 2 + Math.cos(a) * w * 0.8, h / 2 + Math.sin(a) * w * 0.8], span = Math.hypot(far[0] - w / 2, far[1] - h / 2);
  const thin = (x: number, y: number) => (form === 'band' ? Math.abs((x - w / 2) * nx + (y - h / 2) * ny) / 9 : form === 'arc' ? Math.abs(Math.hypot(x - far[0], y - far[1]) - span) / 8 : form === 'cloud' ? Math.hypot(x - w / 2, (y - h / 2) * 1.2) / 15 : 0.7);
  const great = form === 'pair' ? 2 : rng.int(1, 3);
  let main: [number, number] = [w / 2, h / 2];
  for (let i = 0; i < great; i++) { const k = i && form !== 'pair' ? rng.range(1.2, 1.9) : rng.range(2.1, 3), at = place(k * 2.9, (x, y) => -thin(x, y) * 6 - (i ? 0 : Math.hypot(x - w / 2, y - h / 2) * 0.35)); if (!at) continue; put('asteroid', at[0], at[1], k * 2.9, k); if (!i) main = at; }
  s.mark(what === 'mine' ? 'Claimed rock' : what === 'pirates' ? 'Lookout rock' : 'Drifting rock', what === 'mine' ? 'Drilled hollow on the far side' : 'Large enough to hide behind', ...main);
  const near = (d: number) => (x: number, y: number) => -Math.abs(Math.hypot(x - main[0], y - main[1]) - d);
  if (what === 'wreck') {
    const [x, y] = place(3.4, near(12), 6) ?? [w * 0.2, h * 0.2], drift = rng.range(0, 6.28), halves = rng.chance(0.4);
    put('wreckengine', x, y, 3, 1.6); if (halves) { const o = place(3, (u, v) => -Math.abs(Math.hypot(u - x, v - y) - 9)); if (o) put('wreckengine', ...o, 2.6, 1.3); }
    for (let i = 0; i < 28; i++) { const d = rng.range(1, 15) * rng.range(0.4, 1), t = drift + rng.range(-0.7, 0.7); s.prop(rng.pick(['hullplate', 'scrap', 'hullplate', 'crate', 'barrel']), x + Math.cos(t) * d, y + Math.sin(t) * d, rng.range(0, 6), { k: rng.range(0.5, 1.2) }); }
    s.mark('Wreckage', 'Fresh enough that the lights still flicker', x, y);
  } else {
    const at = place(4.6, near(14), 6);
    if (at) { put('shuttle', ...at, 4.5, 1, Math.atan2(main[1] - at[1], main[0] - at[0]) + Math.PI / 2 + rng.range(-0.5, 0.5)); s.mark(what === 'mine' ? 'Tug' : 'Raider', what === 'mine' ? 'Tethered, with its engine warm' : 'Running dark', ...at); }
    if (what === 'pirates') for (let i = 0, n = rng.int(1, 3); i < n; i++) { const o = place(3, near(rng.range(9, 20)), 4); if (o) { put('fighter', ...o, 3, 1); if (!i) s.mark('Second raider', 'Waiting for the first to fire', ...o); } }
    else {
      const o = place(4.5, near(13), 5), turn = rng.range(0, 3), n = rng.int(2, 4);
      if (o) for (let i = 0; i < n; i++) put('container', o[0] + Math.cos(turn) * (i - (n - 1) / 2) * 2.7, o[1] + Math.sin(turn) * (i - (n - 1) / 2) * 2.7, 1.6, 0.9, turn + rng.range(-0.15, 0.15));
      if (o) s.mark('Ore cradle', 'Containers chained nose to tail', ...o);
      const d = place(2, near(9.5), 3); if (d) { put('drill', ...d, 2, 1.1); s.mark('Drill rig', 'Still turning', ...d); }
    }
  }
  const many = rng.int(26, 48);
  for (let i = 0; i < 700 && rocks.length < many; i++) { const k = rng.range(0.25, 1.5) * rng.range(0.5, 1), r = k * 2.9, x = rng.range(0, w), y = rng.range(0, h); if (rng.next() > thin(x, y) * thin(x, y) * 0.75 && !rocks.some(([a, b, c]) => Math.hypot(a - x, b - y) < c + r + 0.3)) put('asteroid', x, y, r, k); }
  for (let i = 0; i < 60; i++) { const x = rng.range(0, w), y = rng.range(0, h); if (rng.next() > thin(x, y) * 0.8) s.prop('pebbles', x, y, rng.range(0, 6), { k: rng.range(0.4, 0.9) }); }
  for (let i = 0; i < 2; i++) { const o = place(1.4, (x, y) => thin(x, y) * 4 - Math.min(x, y, w - x, h - y) * 0.6, 3); if (o) put('buoy', ...o, 1.4); }
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set), air: airOf({ ...set, land: undefined }, 'space'), space: { seed: hashString(set.seed) % 9973, a: rgb('#3b5bd0'), b: rgb('#b8763a'), planet: set.planet ? { x: rng.pick([0.02, 0.98]) * w, y: rng.range(-0.05, 1.05) * h, r: h * rng.range(0.4, 0.62), color: rgb(set.planet) } : undefined } });
}
