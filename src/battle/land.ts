import { hashString } from '../sim/prng';
import { ASSETS } from './assets';
import { furnish } from './furnish';
import type { FloorKind } from './floors';
import { LANDS, lieAt } from './ground';
import { nature } from './nature';
import { fbm } from './noise';
import { ABOUT, homeOf, type Level } from './home';
import { cellOf, EDGE, type Hull, type Room, type Scene } from './scene';
import { airOf, homeHere, lookOf, spaceOf, terrainOf, urban, wallsOf, type Setting } from './setting';
import { Site, type Side } from './site';
import { roomSpec } from './vessels';
import { beneath, cloudsOf, deckOver, dress, panes, runOff, shaft, sign, surround, type Box } from './urban';
import { baked, blend, join, minus, rect, rgb, rough, scale, type Shape } from './tile';

/** Maps with ground under them: open country, caves and ruins, and everything people build. */

const SKY = new Set(['GasGiant', 'IceGiant']);
export type Named = [name: string, note?: string];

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
  if (names.length === 1 || (Math.max(b.w, b.h) < 6)) { out.push(s.add(b, roomSpec(names[0][0], names[0][1]))); return out; }
  const half = Math.ceil(names.length / 2), share = (half / names.length) * s.rng.range(0.9, 1.12), flat = b.w >= b.h, len = flat ? b.w : b.h, cut = Math.max(3, Math.min(len - 3, Math.round(len * share)));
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

/** A large building: its main hall at one end, and rooms on both sides of a passage. Returns its rooms, main hall first. */
export function block(s: Site, b: Box, heart: Named, rooms: Named[]): Room[] {
  const flip = s.rng.chance(0.5), hw = Math.max(7, Math.round(b.w * (rooms.length > 5 ? 0.34 : 0.42))), hx = flip ? b.x + b.w - hw : b.x, rest = { x: flip ? b.x : b.x + hw, w: b.w - hw }, deep = Math.floor((b.h - 2) / 2), y = b.y + deep, out: Room[] = [];
  out.push(s.add({ x: hx, y: b.y, w: hw, h: b.h }, roomSpec(...heart)));
  const hall = s.add({ x: rest.x, y, w: rest.w, h: 2 }, { name: '', kind: 'hall', floor: 'metal', hall: true });
  const upper = Math.ceil(rooms.length / 2);
  for (const [list, top] of [[rooms.slice(0, upper), true], [rooms.slice(upper), false]] as const) {
    let x = rest.x;
    list.forEach((r, i) => { const to = i === list.length - 1 ? rest.x + rest.w : Math.round(rest.x + (rest.w * (i + 1)) / list.length + s.rng.range(-0.9, 0.9)), h = top ? deep : b.h - deep - 2; out.push(s.add({ x, y: top ? b.y : y + 2, w: to - x, h }, roomSpec(...r))); x = to; });
  }
  out.push(hall);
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
  const w = 42, h = 30, s = begin({ ...set, land: set.land ?? { biome: 'Barren' } }, w, h), { rng } = s, my = rng.int(11, 18);
  s.terrain ??= terrainOf({ ...set, land: { biome: 'Barren' } }, hashString(set.seed));
  const t = s.terrain, L = LANDS[t.biome];
  if (L.liquid !== 'lava') t.wet = L.wet > 0.05 ? 0.7 : 0;
  t.hills = 0;
  t.under = true;
  const line = (y0: number, x: number) => y0 + Math.sin(x * 0.17 + t.seed) * 2.4;
  const inside = hollow(s, kind === 'mine' ? 0.42 : 0.5, (x, y) => (x < 3 && Math.abs(y - my) < 2 ? true : kind === 'mine' && Math.abs(y - line(my, x)) < 1.7 && x < w - 4 ? true : null));
  s.inside = inside;
  const free = (x: number, y: number, r = 1) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (!s.has(x + a, y + b) || !inside[cellOf(s, x + a, y + b)] || s.busy[cellOf(s, x + a, y + b)]) return false; return lieAt(t, x + 0.5, y + 0.5).deep < -0.1; };
  const open: [number, number][] = [];
  for (let y = 2; y < h - 2; y++) for (let x = 3; x < w - 2; x++) if (free(x, y)) open.push([x, y]);
  const spot = (score: (x: number, y: number) => number, r = 1): [number, number] => open.filter(([x, y]) => free(x, y, r)).sort((a, b) => score(b[0], b[1]) - score(a[0], a[1]))[0] ?? [Math.floor(w / 2), my];
  const [fx, fy] = spot((x, y) => x + Math.abs(y - my) * 0.5, 2);
  if (kind === 'mine') {
    for (let x = 0; x < fx - 1; x += 2) { const y = line(my, x + 1) + 0.5; s.prop('rail', x + 1, y, Math.PI / 2 + (line(my, x + 2) - line(my, x)) / 2); if (inside[cellOf(s, x, Math.floor(y))]) for (const d of [0, 1]) s.keep[cellOf(s, Math.min(w - 1, x + d), Math.floor(y))] = 1; }
    for (const x of [7, 19]) s.prop('minecart', x, line(my, x) + 0.5, Math.PI / 2, { k: 0.95 });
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
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set, 'plain'), air: airOf(set, 'under'), cave: { rock: rockOf(set), seed: t.seed, inside } });
}

/** Halls cut into rock by somebody long gone: the same on both sides, with the reason for it all at the far end. */
export function vaultMap(set: Setting, names: { heart: Named; guard: Named; wings: Named[] }): Scene {
  const w = 46, h = 32, s = new Site(w, h, set.seed, { ...lookOf(set), wear: 0.6, light: rgb('#7ff0d8'), metal: rgb('#66736f'), stone: rgb('#6f7f7a') }), { rng } = s, cy = h / 2;
  const room = (x: number, y: number, a: number, b: number, [name, note]: Named, kind: string, hall = false) => s.add({ x, y, w: a, h: b }, { name, note, kind, floor: 'ancient', hall });
  room(2, cy - 2, 7, 4, ['Threshold', 'Steps worn by feet of the wrong shape'], 'ancient');
  room(9, cy - 1, 4, 2, [''], 'hall', true);
  const guard = room(13, cy - 5, 9, 10, names.guard, 'ancient');
  room(22, cy - 1, 4, 2, [''], 'hall', true);
  const heart = room(26, cy - 7, 14, 14, names.heart, 'ancient');
  names.wings.slice(0, 4).forEach((n, i) => { const up = i % 2 === 0, x = i < 2 ? 13 : 26, a = i < 2 ? 9 : 11; if (i < 2) room(x, up ? cy - 13 : cy + 5 + 2, a, 6, n, 'crypt'); else room(x + 1, up ? cy - 15 : cy + 9, a, 6, n, 'crypt'); if (i < 2) room(x + 4, up ? cy - 7 : cy + 5, 2, 2, [''], 'hall', true); else room(x + 6, up ? cy - 9 : cy + 7, 2, 2, [''], 'hall', true); });
  s.connect(0);
  s.wallUp(EDGE.wall);
  // The great chamber is laid out around its center
  const mx = heart.x + heart.w / 2, my = heart.y + heart.h / 2;
  s.stand(heart, 'obelisk', mx - 1, my - 1, 0, { k: 1.35 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28 + 0.39; s.stand(heart, i % 2 ? 'pillar' : 'sentinel', Math.floor(mx + Math.cos(a) * 5), Math.floor(my + Math.sin(a) * 5), 0); }
  for (const y of [guard.y + 1, guard.y + guard.h - 2]) for (const x of [guard.x + 1, guard.x + 4, guard.x + 7]) s.stand(guard, 'sentinel', x, y, y < cy ? 2 : 0);
  furnish(s, (r) => r !== heart && r !== guard, 0.6);
  for (const r of [heart, guard]) { s.strew(r, ['rubble', 'pebbles', 'scrap'], 3); s.light(r, rgb('#7ff0d8'), 0.6); }
  for (const r of s.rooms.filter((q) => q.hall)) s.light(r, rgb('#7ff0d8'), 0.35);
  s.lamps.push({ x: mx, y: my, r: 8, color: rgb('#7ff0d8'), power: 1 });
  if (rng.chance(0.6)) s.prop('campfire', 4.5, cy + 0.5);
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set, 'ancient'), air: airOf(set, 'under'), cave: { rock: blend(rockOf(set), rgb('#4c5553'), 0.5), seed: hashString(set.seed) % 9973, inside: s.cells.map((c) => (c ? 1 : 0)) } });
}

/** A place that has come down: the rooms it had, less what time and fire took. */
export function ruinMap(set: Setting, rooms: Named[], old: boolean): Scene {
  const w = 42, h = 30, s = begin(set, w, h, 0.95), { rng } = s, b = { x: 9, y: 7, w: 24, h: 16 };
  s.terrain?.flats.push([w / 2, h / 2, 11, 7]);
  s.terrain?.tracks.push({ kind: 'path', width: 1.8, points: [[w / 2, b.y + b.h], [w / 2 + rng.range(-5, 5), h + 3]] });
  platform(set, s);
  const all = block(s, b, rooms[0], rooms.slice(1));
  if (old) for (const r of all) r.floor = r.hall ? 'stone' : rng.pick(['stone', 'marble', 'brick', 'stone'] as FloorKind[]);
  s.connect(0.5); front(s, all, 2); front(s, [...all].reverse(), rng.pick([1, 3]));
  s.wallUp(EDGE.wall);
  // Walls fall in stretches, and the ground takes the floor back
  const gone = (x: number, y: number) => fbm(x * 0.16, y * 0.16, hashString(set.seed) % 999, 3);
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) for (const v of [true, false]) { const e = s.edge(x, y, v); if (e && (gone(x, y) > 0.55 || rng.chance(0.13))) { s.setEdge(x, y, v, 0); if (rng.chance(0.4)) s.prop(rng.pick(['rubble', 'rocks', 'rubble', 'pebbles']), x + 0.5, y + 0.3, rng.range(0, 6), { k: rng.range(0.5, 0.95) }); } else if (e === EDGE.door && rng.chance(0.75)) s.setEdge(x, y, v, EDGE.gap); }
  const city = urban(set);
  if (s.terrain || city) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (gone(x + 0.5, y + 0.5) > (city ? 0.66 : 0.6)) s.cells[cellOf(s, x, y)] = 0;
  for (const r of all) { if (r.hall) continue; s.strew(r, old ? ['brokenpillar', 'rubble', 'pebbles', 'statue', 'vines', 'pillar'] : ['rubble', 'scrap', 'scorch', 'crate', 'locker', 'hullplate'], 4); if (rng.chance(0.4)) s.strew(r, ['bones', 'chair', 'table', 'pebbles'], 2); }
  if (old) { const r = all[0]; s.middle(r, rng.pick(['altar', 'statue', 'obelisk'])); }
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
  const [bw, bh] = W.size ?? [26, 14], w = bw + 20, h = bh + 18, s = begin(set, w, h), { rng } = s, bx = 10, by = 6, home = homeHere(set), gx = bx + Math.floor(bw / 2) + rng.int(-5, 5);
  const roadY = h - 3, city = urban(set);
  s.sealed = home === 'sealed';
  if (s.terrain) { s.terrain.flats.push([w / 2, h / 2 - 1, w / 2 - (W.around === 'none' ? 6 : 3), h / 2 - (W.around === 'none' ? 5 : 3)]); s.terrain.tracks.push({ kind: 'road', width: 4, points: [[-3, roadY], [w + 3, roadY]] }); }
  platform(set, s, 1);
  if (city) street(s, roadY - 2);
  const all = block(s, { x: bx, y: by, w: bw, h: bh }, W.heart, W.rooms);
  const sheds: Room[] = [];
  (W.sheds ?? []).forEach((n, i) => { const x = i % 2 ? w - 8 : 3, y = by + 1 + Math.floor(i / 2) * 7; sheds.push(s.add({ x, y, w: 5, h: i % 2 ? 6 : 5 }, roomSpec(...n))); });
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

export const HOMES: Named[][] = [[['Family house']], [['House kitchen'], ['Bunk room']], [['House kitchen'], ['Bunk room'], ['Stores']], [['Living room lounge'], ['Private bedroom'], ['Galley']]];

export interface Town { /** How large the place is; a town if not said */ level?: Level; /** Behind a wall, with a gate */ walled?: boolean; shops: Named[][]; crossing: boolean; square?: boolean; tone: Works['tone']; stalls: number }

/** A stretch of a town: a street with buildings along both sides, doors to the road and yards behind. */
export function townMap(set: Setting, T: Town): Scene {
  const w = 60, h = T.square ? 44 : 42, s = begin(set, w, h), { rng } = s, ry = Math.floor(h / 2), half = T.square ? 7 : 2, cross = T.crossing ? rng.int(20, 30) : -99, t = s.terrain, home = homeOf(set.land!), { era } = set.land!, kind = era || (T.tone === 'poor' && home !== 'dry') ? 'path' as const : 'road' as const, west = T.walled ? 7 : 2;
  if (t) {
    t.flats.push([w / 2, h / 2, w / 2, h / 2 - 3]);
    if (T.square) for (const [a, b] of [[-3, 12], [w - 12, w + 3]]) t.tracks.push({ kind, width: 4, points: [[a, ry], [b, ry]] });
    else t.tracks.push({ kind, width: 4, points: [[-3, ry], [w + 3, ry]] });
    if (T.crossing) t.tracks.push({ kind, width: 3, points: [[cross, -3], [cross, h + 3]] });
  }
  platform(set, s, 1);
  let square: Room | null = null;
  if (T.square) square = s.add({ x: 11, y: ry - 5, w: w - 22, h: 10 }, { name: 'Market square', note: 'Everything passes through here', kind: 'yard', floor: T.tone === 'poor' ? 'brick' : 'stone', open: 'none' });
  const queue = rng.shuffle([...T.shops]), doors: [number, number, Side][] = [], sizes: Room[][] = [];
  for (const up of [true, false]) {
    let x = west + rng.int(0, 1);
    while (x < w - 7) {
      const plan = queue.length && rng.chance(0.62) ? queue.pop()! : rng.pick(HOMES), bw = Math.min(w - 2 - x, 5 + plan.length * 2 + rng.int(0, 2)), bh = 6 + (plan.length > 1 ? rng.int(0, 2) : 0), back = rng.int(0, 1) + 1;
      if (bw < 5) break;
      if (Math.abs(x + bw / 2 - cross) < bw / 2 + 2.6) { x = cross + 3; continue; }
      const y = up ? ry - half - back - bh : ry + half + back;
      if (y < 1 || y + bh > h - 1) break;
      const rooms = split(s, { x, y, w: bw, h: bh }, plan);
      sizes.push(rooms); doors.push([...front(s, rooms, up ? 2 : 0), up ? 2 : 0]);
      x += bw + rng.int(2, 3);
    }
  }
  // A second row behind the first, wherever there is no square to take the space
  const rear: [number, number, Side][] = [];
  if (!square) for (const up of [true, false]) for (let i = 0, last = west - 3; i < 4 && last < w - 14; i++) {
    const plan = queue.length ? queue.pop()! : rng.pick(HOMES), bw = 5 + plan.length * 2 + rng.int(0, 1), x = last + 3 + rng.int(1, 7), y = up ? 1 : h - 7;
    if (x + bw > w - 2) break;
    last = x + bw;
    if (Math.abs(x + bw / 2 - cross) < bw / 2 + 2.6 || rng.chance(0.2)) continue;
    const rooms = split(s, { x, y, w: bw, h: 6 }, plan);
    sizes.push(rooms); rear.push([...front(s, rooms, up ? 2 : 0), up ? 2 : 0]);
  }
  s.connect(0);
  s.wallUp(); windows(s, era ? 0.2 : 0.45);
  if (T.walled) {
    // The town wall, with its gate across the road
    for (let y = 0; y < h; y++) if (Math.abs(y + 0.5 - ry) > 2) s.setEdge(4, y, true, EDGE.wall); else s.keep[cellOf(s, 4, y)] = s.keep[cellOf(s, 3, y)] = 1;
    for (const y of [ry - 3, ry + 2]) s.stand(null, 'pillar', 4, y, 0, { k: 1.25 });
    s.prop('gate', 4, ry, 0); s.mark('Town gate', 'Shut at sunset, and opened for nobody', 4, ry);
  }
  if (t) for (const [x, y, side] of doors) t.tracks.push({ kind: 'path', width: 1.3, points: [[x, y], [x, side === 2 ? ry - 1 : ry + 1]] });
  for (const [x, y, side] of doors) for (let k = 0; k < 3; k++) { const b = Math.floor(y) + (side === 2 ? k : -1 - k); if (s.has(Math.floor(x), b)) s.keep[cellOf(s, Math.floor(x), b)] = 1; }
  for (const [x, y, side] of rear) { const b = Math.floor(y) + (side === 2 ? 0 : -1); if (s.has(Math.floor(x), b)) s.keep[cellOf(s, Math.floor(x), b)] = 1; }
  furnish(s);
  if (square) {
    s.middle(square, rng.pick(['fountain', 'well', 'fountain', 'statue']));
    for (const y of [square.y + 1, square.y + square.h - 3]) for (let x = square.x + 2; x < square.x + square.w - 3; x += 5) if (rng.chance(0.85)) s.stand(square, 'stall', x, y, y < ry ? 2 : 0, { tint: rng.pick([rgb('#b5473c'), rgb('#3f76a8'), rgb('#c79a3c'), rgb('#4f8a52')]) });
    s.strew(square, ['woodcrate', 'barrel', 'bench', 'crate', 'plant'], 9);
    s.mark(square.name, square.note, w / 2, ry);
  }
  // The street, and what gathers behind the houses
  for (const y of [ry - half - 0.6, ry + half + 0.6]) for (let x = 4 + rng.int(0, 3); x < w - 2; x += 9) if (!s.roomAt(Math.floor(x), Math.floor(y)) && Math.abs(x - cross) > 2.4) s.prop('lamppost', x, y, 0);
  for (let i = 0; i < T.stalls; i++) dropAt(s, 'stall', { x: 3, y: ry - 4, w: w - 6, h: 8 }, 40, undefined, 0.6);
  if (!square) { const x = rng.int(6, w - 8); s.prop('rover', x, ry - 0.9, Math.PI / 2, { k: 0.92 }); if (!era && rng.chance(0.6)) s.prop('truck', (x + 20) % (w - 6), ry + 0.9, -Math.PI / 2, { k: 0.9 }); }
  const backs = [{ x: west, y: 1, w: w - west - 2, h: 7 }, { x: west, y: h - 8, w: w - west - 2, h: 7 }];
  for (const b of backs) { for (let i = 0; i < 9; i++) dropAt(s, rng.pick(ABOUT[home]), b, 14, undefined, 0.8); if (t && home !== 'cold' && home !== 'dry' && rng.chance(0.8)) for (let i = 0, n = 0; i < 12 && n < 2; i++) if (patch(s, { x: rng.int(west + 1, w - 12), y: b.y + rng.int(0, 3), w: rng.int(5, 8), h: 3 })) n++; }
  for (let i = 0; i < 10; i++) dropAt(s, rng.pick(ABOUT[home].filter((k) => ASSETS[k].size[0] < 3)), { x: west, y: 2, w: w - west - 2, h: h - 4 }, 8, undefined, 0.8);
  if (home === 'dry') for (let i = 0; i < 6; i++) dropAt(s, 'shade', { x: west, y: ry - half - 4, w: w - west - 4, h: half * 2 + 8 }, 24, undefined, 0.7);
  nature(s, T.tone === 'poor' ? 0.55 : 0.8);
  if (!square && home !== 'cold') dropAt(s, home === 'dry' ? 'well' : rng.pick(['well', 'statue', 'tank']), { x: west, y: ry - half - 5, w: w - west - 2, h: half * 2 + 10 }, 60, undefined, 0.6);
  // Every building under its own name, by its largest room
  for (const rooms of sizes) { const r = rooms[0]; s.mark(r.name, r.note, r.x + r.w / 2, r.y + r.h / 2); }
  return end(set, s, { walls: wallsOf(set, T.tone) });
}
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

export function farmMap(set: Setting, names: { crop: string }): Scene {
  const w = 48, h = 34, s = begin(set, w, h), { rng } = s, lane = rng.int(19, 23), t = s.terrain, home = homeHere(set), { era } = set.land!;
  if (t) { t.flats.push([w / 2, h / 2, w / 2 - 4, h / 2 - 4]); t.tracks.push({ kind: 'path', width: 2.4, points: [[lane, h + 3], [lane, 16], [lane + 1, 9]] }, { kind: 'path', width: 1.5, points: [[10, 10], [lane, 12]] }, { kind: 'path', width: 1.8, points: [[lane, 12], [w - 10, 12]] }); }
  platform(set, s, 1);
  // In the cold everything grows under glass
  const fields: Box[] = [{ x: 3, y: 15, w: lane - 6, h: 7 }, { x: 3, y: 24, w: lane - 6, h: 7 }, { x: lane + 4, y: 15, w: w - lane - 8, h: 8 }, { x: lane + 4, y: 25, w: w - lane - 8, h: 6 }], glass = home === 'cold' ? fields.map((f, i) => s.add(f, { ...roomSpec(`Greenhouse ${i + 1}`, i ? '' : `Rows of ${names.crop}, and warm enough to take a coat off`), kind: 'hydro', floor: 'soil' })) : [];
  const house = split(s, { x: 5, y: 3, w: 11, h: 7 }, [['Farmhouse kitchen', 'Boots by the door, and a radio left on'], ['Bunk room'], ['Stores']]), barn = [s.add({ x: w - 17, y: 2, w: 12, h: 9 }, { ...roomSpec('Barn', 'Machines, feed, and somewhere to hide'), kind: 'barn', floor: 'soil' })], shed = [s.add({ x: lane + 3, y: 4, w: 5, h: 5 }, roomSpec('Workshop'))];
  s.connect(0); front(s, house, 2); front(s, barn, 2); front(s, shed, 2);
  for (const r of glass) front(s, [r], r.x < lane ? 1 : 3);
  for (let y = 10; y < h; y++) for (let x = lane - 1; x <= lane + 1; x++) s.keep[cellOf(s, x, y)] = 1;
  s.wallUp(); windows(s, 0.4); glaze(s, glass); furnish(s);
  let n = 0;
  // Where it hardly rains, water comes to the rows in channels
  if (home === 'dry' && t) for (const y of [22.8, 32]) t.tracks.push({ kind: 'river', width: 0.7, points: [[-3, y], [lane - 4, y], [lane - 3.4, 13.5], [lane - 3.4, 12]] }, { kind: 'river', width: 0.7, points: [[w + 3, y + 1], [lane + 3, y + 1], [lane + 3, 13.6]] });
  if (!glass.length) for (const f of fields) if (patch(s, f) && !n++) s.mark(`Field of ${names.crop}`, 'Tall enough to crawl through unseen', f.x + f.w / 2, f.y + f.h / 2);
  if (!glass.length) for (const f of fields) for (let x = f.x; x + 2 <= f.x + f.w; x += 2) { s.prop('fence', x + 1, f.y - 0.5, 0); }
  for (const x of [w - 4, w - 4]) dropAt(s, 'silo', { x: x - 1, y: 2, w: 2, h: 10 }, 20);
  dropAt(s, 'silo', { x: lane + 9, y: 2, w: 3, h: 6 }, 30); dropAt(s, 'well', { x: 10, y: 10, w: 8, h: 3 }); if (!era) dropAt(s, 'truck', { x: lane + 3, y: 9, w: 12, h: 4 }, 30, 1);
  for (const k of ['haystack', 'haystack', 'haystack', 'rover', 'woodcrate', 'barrels', 'tank', ...(home ? rng.shuffle([...ABOUT[home]]).slice(0, 4) : [])]) dropAt(s, k, { x: 3, y: 2, w: w - 7, h: 12 });
  if (!era && (home === 'open' || home === 'cold' || home === 'dry')) dropAt(s, 'turbine', { x: 2, y: 1, w: w - 5, h: 13 }, 60);
  nature(s, 0.9);
  s.nameRooms();
  return end(set, s, { walls: wallsOf(set, 'poor') });
}

export function portMap(set: Setting): Scene {
  const w = 52, h = 38, s = begin(set, w, h), { rng } = s, t = s.terrain, roadY = h - 3;
  s.sealed = homeHere(set) === 'sealed';
  if (t) { t.flats.push([w / 2, h / 2, w / 2 - 2, h / 2 - 2]); t.tracks.push({ kind: 'road', width: 4, points: [[-3, roadY], [w + 3, roadY]] }, { kind: 'path', width: 3, points: [[w / 2, 24], [w / 2, roadY]] }); }
  platform(set, s, 1);
  const city = urban(set);
  if (city) { street(s, roadY - 2); shaft(s, { x: 0, y: 0, w, h: 2 }); }
  const apron = s.add({ x: 3, y: 2, w: w - 6, h: 15 }, { name: '', kind: 'yard', floor: 'concrete', open: 'none' }), all = block(s, { x: 11, y: 20, w: 30, h: 11 }, ['Terminal concourse', 'Queues, food, and people waiting for someone'], [['Customs office'], ['Traffic control'], ['Security post'], ['Bonded store vault'], ['Crew hostel bunks'], ['Bar']]);
  s.connect(0.1); front(s, all, 2); front(s, all, 0); front(s, all.slice().reverse(), 0);
  s.wallUp(); windows(s, 0.55); furnish(s);
  const ships = ['shuttle', 'shuttle', 'fighter'];
  [10.5, 26, 41.5].forEach((x, i) => { s.prop('pad', x, 9.5); const full = i === 1 || rng.chance(0.7); if (full) s.prop(ships[i], x, 9.5, rng.pick([0, Math.PI, 0.3])); for (let b = 5; b < 14; b++) for (let a = -4; a < 5; a++) s.busy[cellOf(s, Math.floor(x + a), b)] = 1; s.mark(`Pad ${i + 1}`, full ? 'Occupied' : 'Clear to land', x, 9.5); });
  for (const x of [18, 34]) for (const y of [4, 15]) s.prop('floodlight', x + 0.3, y, y < 8 ? Math.PI : 0);
  for (const k of ['crate', 'crate', 'barrels', 'crate']) dropAt(s, k, apron, 30);
  for (let i = 0; i < 8; i++) dropAt(s, 'container', { x: i % 2 ? 42 : 3, y: 18, w: 6, h: 12 }, 30, 0, 0.6);
  dropAt(s, 'truck', { x: 6, y: 31, w: 16, h: 2 }, 30, 1, 0.6); dropAt(s, 'rover', { x: 30, y: 31, w: 14, h: 2 }, 30, 1, 0.6);
  for (let x = 8; x < w; x += 12) s.prop('lamppost', x, roadY - 2.7, 0);
  nature(s, 0.5, (_x, y) => y > 17);
  s.nameRooms();
  if (city) { dress(s, 'plain', 0.7, (_x, y) => y > 17 && y < roadY - 3); return endCity(set, s, { walls: wallsOf(set, 'plain') }, { left: 4, right: 4 }, { rows: [[-1, 18], [h - 6, h]] }); }
  return end(set, s, { walls: wallsOf(set, 'plain') });
}

/** Rocks adrift, and something among them worth coming for. */
export function asteroidMap(set: Setting, what: 'mine' | 'wreck' | 'pirates'): Scene {
  const w = 46, h = 32, s = new Site(w, h, set.seed, { ...lookOf(set), stone: rgb('#847a70') }), { rng } = s, rocks: [number, number, number][] = [];
  const put = (k: string, x: number, y: number, r: number, scaleBy = 1, turn = rng.range(0, 6.28)) => { s.prop(k, x, y, turn, { k: scaleBy }); rocks.push([x, y, r]); };
  put('asteroid', w * 0.5, h * 0.5, 7.5, 2.6);
  s.mark(what === 'mine' ? 'Claimed rock' : what === 'pirates' ? 'Lookout rock' : 'Drifting rock', what === 'mine' ? 'Drilled hollow on the far side' : 'Large enough to hide behind', w * 0.5, h * 0.5);
  if (what === 'wreck') { put('wreckengine', w * 0.72, h * 0.3, 3, 1.6); for (let i = 0; i < 24; i++) s.prop(rng.pick(['hullplate', 'scrap', 'hullplate', 'crate', 'barrel']), w * 0.72 + rng.range(-9, 9), h * 0.3 + rng.range(-6, 9), rng.range(0, 6), { k: rng.range(0.5, 1.2) }); s.mark('Wreckage', 'Fresh enough that the lights still flicker', w * 0.72, h * 0.3); }
  else { put('shuttle', w * 0.2, h * 0.72, 4.5, 1, 0.8); s.mark(what === 'mine' ? 'Tug' : 'Raider', what === 'mine' ? 'Tethered, with its engine warm' : 'Running dark', w * 0.2, h * 0.72); if (what === 'pirates') { put('fighter', w * 0.8, h * 0.28, 3, 1, -2.2); s.mark('Second raider', 'Waiting for the first to fire', w * 0.8, h * 0.28); } else for (let i = 0; i < 3; i++) put('container', w * 0.3 + i * 2.8, h * 0.24, 1.6, 0.9, 0.2); }
  for (let i = 0; i < 260 && rocks.length < 34; i++) { const k = rng.range(0.25, 1.5) * rng.range(0.5, 1), r = k * 2.9, x = rng.range(0, w), y = rng.range(0, h); if (!rocks.some(([a, b, c]) => Math.hypot(a - x, b - y) < c + r + 0.3)) put('asteroid', x, y, r, k); }
  for (let i = 0; i < 26; i++) s.prop('pebbles', rng.range(0, w), rng.range(0, h), rng.range(0, 6), { k: rng.range(0.4, 0.9) });
  for (const [x, y] of [[4, 4], [w - 4, h - 4]]) s.prop('buoy', x, y);
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set), air: airOf({ ...set, land: undefined }, 'space'), space: { seed: hashString(set.seed) % 9973, a: rgb('#3b5bd0'), b: rgb('#b8763a'), planet: set.planet ? { x: w * 0.98, y: h * 1.05, r: h * 0.55, color: rgb(set.planet) } : undefined } });
}
