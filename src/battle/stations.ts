import { hashString } from '../sim/prng';
import { furnish } from './furnish';
import { hang, modules, plan, pockets, roomSpec, soften, type Box, type Plan, type Scheme } from './plans';
import { EDGE, type Hull, type Room, type Scene } from './scene';
import { airOf, lookOf, spaceOf, terrainOf, wallsOf, type Setting } from './setting';
import { nature } from './nature';
import { Site, type Side } from './site';
import { baked, join, poly, rect, rough, scale, type Shape } from './tile';
import { wreckage } from './vessels';

/** Stations in orbit, and bases on moons: a plan of passages and rooms, with plating around whatever shape comes of it. */

export interface Works { label: string; layout: 'wheel' | 'spine'; rooms: [name: string, note: string][]; outside?: string }

/** The outline of a room, `by` squares further out, with its corners cut the same way. */
export function around(r: Room, by: number, least = 0.4): Shape {
  const [a, b, c, d] = (r.cut ?? [0, 0, 0, 0]).map((n) => Math.max(least, n + by * 0.586)), x0 = r.x - by, y0 = r.y - by, x1 = r.x + r.w + by, y1 = r.y + r.h + by;
  return poly([[x0 + a, y0], [x1 - b, y0], [x1, y0 + b], [x1, y1 - c], [x1 - c, y1], [x0 + d, y1], [x0, y1 - d], [x0, y0 + a]]);
}
const OUT: Record<Side, [number, number]> = { 0: [0, -1], 1: [1, 0], 2: [0, 1], 3: [-1, 0] };
/** How many squares are empty straight out from one side of a room, over a strip of the width given. */
function clearOut(s: Site, r: Room, side: Side, wide: number, most = 12): number {
  const [a, b] = OUT[side], flat = side % 2 === 0, m = flat ? r.x + r.w / 2 : r.y + r.h / 2, from = Math.floor(m - wide / 2), edge = side === 0 ? r.y - 1 : side === 2 ? r.y + r.h : side === 1 ? r.x + r.w : r.x - 1;
  for (let n = 0; n < most; n++) for (let i = 0; i < wide; i++) { const x = flat ? from + i : edge + a * n, y = flat ? edge + b * n : from + i; if (s.roomAt(x, y)) return n; }
  return most;
}

const WHEELS: (Scheme | 'modules')[] = ['ring', 'ring', 'cross', 'loop', 'cross', 'modules'], SPINES: (Scheme | 'modules')[] = ['spine', 'bent', 'fork', 'modules', 'spine', 'cross'], BASES: (Scheme | 'modules')[] = ['modules', 'modules', 'fork', 'cross', 'bent', 'spine', 'loop'];

/** A station in orbit or, with land under it, a base on a moon. The rooms are those of its deck plan. */
export function stationMap(set: Setting, works: Works): Scene {
  const look = lookOf(set), ground = !!set.land, style = set.style, [heart, ...rest] = works.rooms.map(([a, b]) => roomSpec(a, b)), n = rest.length;
  const first = new Site(64, 52, set.seed, look), scheme = first.rng.pick(ground ? BASES : works.layout === 'wheel' ? WHEELS : SPINES);
  // More rooms ask for more space, and some plans for more of it than others
  const wide = Math.min(48, (scheme === 'spine' ? 20 + Math.ceil(n / 2) * 4 : 24 + n * 1.3) + first.rng.int(-2, 3)), deep = Math.min(34, scheme === 'spine' ? 15 + first.rng.int(0, 3) : 18 + Math.round(n * 0.8) + first.rng.int(0, 3));
  const area: Box = { x: 8, y: 8, w: Math.round(wide), h: deep }, rim: Box = { x: 2, y: 2, w: area.w + 12, h: area.h + 12 };
  const p: Plan = scheme === 'modules' ? modules(first, { ...area, w: Math.min(48, area.w + 4), h: Math.min(36, area.h + 4) }, heart, rest, { corner: style === 'machined' || style === 'plated' ? 1 : style === 'built' ? undefined : 2, scale: 0.95 }) : plan(first, area, scheme, heart, rest, { round: style !== 'machined' && first.rng.chance(0.7), scale: 0.95 });
  // Berths stand out from the rest, where a ship can come alongside
  const docks: Room[] = [], mx = area.x + area.w / 2, my = area.y + area.h / 2, all = [...p.halls, p.heart, ...p.rooms];
  for (let i = 0; i < (ground ? first.rng.int(1, 2) : works.layout === 'wheel' ? first.rng.int(2, 3) : first.rng.int(1, 2)); i++) {
    const spec = ground ? roomSpec(i ? 'Second airlock' : 'Surface airlock', 'Suits, dust brushes, and the way out') : roomSpec(['Docking bay', 'Second dock', 'Service dock'][i], 'Mooring clamps and pressure doors');
    const d = hang(first, { ...spec, kind: 'dock' }, [4, 4], { along: i ? all : p.halls.length ? p.halls : all, area: rim, gap: 1, like: (b) => Math.hypot(b.x + 2 - mx, b.y + 2 - my) * 0.45 + Math.min(12, ...docks.map((o) => Math.hypot(o.x - b.x, o.y - b.y))) * 0.4 }) ?? hang(first, { ...spec, kind: 'dock' }, [4, 4], { along: all, area: rim });
    if (d) docks.push(d);
  }
  if (style !== 'machined') soften(first, first.rooms.filter((r) => !r.hall && !docks.includes(r)), style === 'grown' ? 2 : 1, 0.7);
  const berth = docks.map((d) => { const sides = ([0, 1, 2, 3] as Side[]).map((side) => ({ side, n: clearOut(first, d, side, 6) + first.rng.next() })).sort((a, b) => b.n - a.n); return sides[0]; });
  first.connect(0.15);
  // Only as much of the sky as the station and what is moored to it take up
  const m = ground ? 6 : 5, box = { x0: 99, y0: 99, x1: 0, y1: 0 }, reach = (x: number, y: number) => { box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y); box.x1 = Math.max(box.x1, x); box.y1 = Math.max(box.y1, y); };
  for (const r of first.rooms) { reach(r.x, r.y); reach(r.x + r.w, r.y + r.h); }
  if (!ground) docks.forEach((d, i) => { const [a, b] = OUT[berth[i].side]; reach(d.x + 2 + a * 9, d.y + 2 + b * 9); });
  const s = first.crop({ x: box.x0 - m, y: box.y0 - m, w: box.x1 - box.x0 + m * 2, h: box.y1 - box.y0 + m * 2 }), { rng } = s, w = s.w, h = s.h, moored = docks.map((d) => s.room(d.id)), cx = w / 2, cy = h / 2;
  const shapes = s.rooms.map((r) => around(r, r.hall ? 0.95 : 1.2, style === 'machined' ? 0.15 : 0.6)), ways: [number, number, Side][] = [];
  moored.forEach((d, i) => {
    const { side } = berth[i], [a, b] = OUT[side], x = d.x + 2, y = d.y + 2;
    s.door(d.id, 0, EDGE.door, { x: x + a * 2, y: y + b * 2 });
    ways.push([x + a * 2, y + b * 2, side]);
    shapes.push(rect(x, y, 6, 6, 0.7));
    if (!ground && rng.chance(0.75)) s.prop('shuttle', x + a * 6.6, y + b * 6.6, [0, Math.PI / 2, Math.PI, -Math.PI / 2][side], { k: 0.85 });
  });
  for (const g of pockets(s)) if (g.length < 26) for (const [x, y] of g) shapes.push(rect(x + 0.5, y + 0.5, 1.3, 1.3));
  s.wallUp();
  furnish(s);
  const body = join(...shapes), organic = style === 'grown', hull: Hull = { shape: baked(organic ? rough(body, 0.35, 1.6, 7) : body), colors: { plate: scale(look.metal, 0.76), trim: look.tint }, style, organic };
  const apart = (x: number, y: number, r: number) => !s.props.some((q) => !s.roomAt(Math.floor(q.x), Math.floor(q.y)) && Math.hypot(q.x - x, q.y - y) < r);
  if (!ground && works.outside) {
    // What the station is for hangs off the outside
    const what = works.outside, big = what === 'solar', at: [Room, Side][] = rng.shuffle(s.rooms.filter((r) => !r.hall && !moored.includes(r)).flatMap((r) => ([0, 1, 2, 3] as Side[]).map((q) => [r, q] as [Room, Side])));
    let put = 0;
    for (const [r, side] of at) {
      const [a, b] = OUT[side], len = 3.4, x = r.x + r.w / 2 + a * (r.w / 2 + len), y = r.y + r.h / 2 + b * (r.h / 2 + len);
      if (put >= (big ? 7 : 4)) break;
      if (clearOut(s, r, side, big ? 7 : 4) < 5 || x < 2 || y < 2 || x > w - 2 || y > h - 2 || !apart(x, y, big ? 6.4 : 4) || (big && [-3.6, 3.6].some((d) => hull.shape.d(x + (b ? d : 0), y + (a ? d : 0)) < 1 || !apart(x + (b ? d : 0), y + (a ? d : 0), 2.6)))) continue;
      s.prop('strut', x - a * (len / 2 - 0.4), y - b * (len / 2 - 0.4), side % 2 ? Math.PI / 2 : 0, { h: len });
      const turn = (side * Math.PI) / 2;
      if (big) for (const d of [-1, 1]) s.prop(what, x + (b ? d * 2 : 0), y + (a ? d * 2 : 0), turn, { k: 1.25 }); else s.prop(what, x, y, turn);
      put++;
    }
  }
  for (let i = 0; i < 90; i++) { const x = rng.range(1, w - 1), y = rng.range(1, h - 1); let near = false; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (s.roomAt(Math.floor(x + a * 0.8), Math.floor(y + b * 0.8))) near = true; if (!near && hull.shape.d(x, y) < -0.7 && apart(x, y, 2)) s.prop(rng.pick(works.label === 'Fortress' ? ['turret', 'turret', 'mast'] : ['hatchvent', 'mast', 'hatchvent']), x, y, y < cy ? 0 : Math.PI, { k: 0.85 }); }
  if (set.wear > 0.75) wreckage(s, 1);
  if (ground) {
    const t = (s.terrain = terrainOf(set, hashString(set.seed)));
    t.flats.push([cx, cy, w / 2 - 5, h / 2 - 5]);
    for (const [x, y, side] of ways) { const [a, b] = OUT[side]; t.flats.push([x + a * 2, y + b * 2, 3, 3]); t.tracks.push({ points: [[x, y], [x + a * 5, y + b * 5 + (a ? rng.range(-2, 2) : 0)], [x + a * 40 + (b ? rng.range(-9, 9) : 0), y + b * 40 + (a ? rng.range(-9, 9) : 0)]], width: 2, kind: 'path' }); }
    for (let i = 0; i < 6; i++) { const x = rng.range(2, w - 2), y = rng.range(2, h - 2); if (hull.shape.d(x, y) > 3) t.craters.push({ x, y, r: rng.range(0.8, 2.4) }); }
    const free = (x: number, y: number, room = 1.6) => hull.shape.d(x, y) > room && !ways.some(([a, b]) => Math.hypot(a - x, b - y) < 3.5);
    for (const [k, turn] of [['rover', 0.4], ['container', 0], ['solar', 0], ['solar', 0], ['dish', 0], ['tank', 0], ['lamppost', 0], ['lamppost', 0], ['crate', 0.3], ['barrels', 0], ['container', 1.57]] as const) for (let i = 0; i < 40; i++) { const x = rng.range(3, w - 3), y = rng.range(3, h - 3); if (free(x, y, 2.6) && apart(x, y, 4)) { s.prop(k, x, y, turn); break; } }
    nature(s, 0.8, (x, y) => free(x, y) && apart(x, y, 2.4));
  }
  s.nameRooms();
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set), hulls: [hull], space: ground ? undefined : spaceOf(set, hashString(set.seed), w, h), facts: set.facts });
}
