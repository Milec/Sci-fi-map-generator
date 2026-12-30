import { hashString, PRNG } from '../sim/prng';
import { ASSETS } from './assets';
import { furnish } from './furnish';
import { lieAt } from './ground';
import { ABOUT, cityLand, homeOf, type Level } from './home';
import { begin, dropAt, end, front, glaze, HOMES, patch, plating, split, windows, type Named, type Town } from './land';
import { cityMap } from './metropolis';
import { moor, shoals } from './moor';
import { farmMap } from './farm';
import { hits, nearest, network, OUT, Plots, rawLand, type P } from './roads';
import { CLOTH, house, sizeFor, townMap } from './town';
import { nature } from './nature';
import { cellOf, EDGE, type Room, type Scene } from './scene';
import { airOf, lookOf, spaceOf, terrainOf, wallsOf, type Setting } from './setting';
import { Site, type Side } from './site';
import { baked, join, rect, scale, type Shape } from './tile';
import { cloudsOf, shaft, type Box } from './urban';
import { roomSpec } from './vessels';

/**
 * Settlements of every size, built the way their world asks for: houses around a green, a compound behind a fence,
 * decks over water or cloud, and pressurized modules where there is nothing to breathe.
 */

type Air = 'sealed' | 'sea' | 'sky' | 'jungle';
/** Size of the map, of the largest part, and how many parts there are besides */
const SIZES: Record<Air, Record<Exclude<Level, 'metropolis'>, [w: number, h: number, a: number, b: number, n: number]>> = {
  sealed: { outpost: [46, 34, 10, 8, 3], village: [56, 42, 12, 9, 7], town: [66, 48, 17, 11, 10], city: [74, 54, 22, 13, 14] },
  sea: { outpost: [46, 34, 11, 8, 3], village: [54, 40, 13, 9, 7], town: [64, 46, 20, 11, 10], city: [64, 46, 20, 11, 10] },
  sky: { outpost: [50, 36, 12, 11, 3], village: [54, 40, 13, 10, 7], town: [64, 46, 20, 11, 10], city: [64, 46, 20, 11, 10] },
  jungle: { outpost: [46, 34, 11, 8, 3], village: [52, 38, 12, 9, 7], town: [62, 44, 18, 11, 10], city: [62, 44, 18, 11, 10] },
};

const lay = (s: Site, b: Box, id: number) => { for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (s.has(x, y)) s.cells[cellOf(s, x, y)] = id; };
const grown = (b: Box, by: number, r: number): Shape => rect(b.x + b.w / 2, b.y + b.h / 2, b.w + by * 2, b.h + by * 2, r);

/** Spreads boxes of the given sizes around the first, which takes the middle. Those that find no place are left out. */
function spread(rng: PRNG, w: number, h: number, sizes: [number, number][], gap: number, edge: number, loose: number): (Box & { of: number })[] {
  const [a, b] = sizes[0], out = [{ x: Math.round((w - a) / 2) + rng.int(-2, 2) * (1 + loose), y: Math.round((h - b) / 2) + rng.int(-1, 1) * (1 + loose), w: a, h: b, of: 0 }], { x, y } = out[0], cx = x + a / 2, cy = y + b / 2;
  // The largest first, since they are hardest to find room for
  sizes.map(([p, q], i) => ({ p, q, i: i - 1 })).slice(1).sort((m, o) => o.p * o.q - m.p * m.q).forEach(({ p, q, i }) => {
    let best: Box | null = null, least = 1e9;
    for (let k = 0; k < 260; k++) {
      const box = { x: rng.int(edge, w - edge - p), y: rng.int(edge, h - edge - q), w: p, h: q };
      if (out.some((o) => hits(o, box, gap))) continue;
      // Close to the others, but on whichever side is still empty
      const d = Math.min(...out.map((o) => Math.hypot(o.x + o.w / 2 - box.x - p / 2, o.y + o.h / 2 - box.y - q / 2))) + Math.hypot(box.x + p / 2 - cx, box.y + q / 2 - cy) * 0.25;
      if (d < least) [least, best] = [d, box];
    }
    if (best) out.push({ ...(best as Box), of: i + 1 });
  });
  return out;
}

/** The shortest ways that join all of them, straight or around one corner, without crossing any other. */
function ways(rng: PRNG, boxes: Box[], wide: number, inset: number, extra: number): { reached: Set<number>; links: Box[][] } {
  const clear = (parts: Box[], i: number, j: number) => parts.every((p) => boxes.every((b, k) => k === i || k === j || !hits(b, p, inset + 1)));
  const between = (i: number, j: number): Box[][] => {
    const a = boxes[i], b = boxes[j], out: Box[][] = [], x0 = Math.max(a.x, b.x) + inset, x1 = Math.min(a.x + a.w, b.x + b.w) - inset - wide, y0 = Math.max(a.y, b.y) + inset, y1 = Math.min(a.y + a.h, b.y + b.h) - inset - wide;
    if (x1 >= x0) { const y = Math.min(a.y + a.h, b.y + b.h); out.push([{ x: rng.int(x0, x1), y, w: wide, h: Math.max(a.y, b.y) - y }]); }
    if (y1 >= y0) { const x = Math.min(a.x + a.w, b.x + b.w); out.push([{ x, y: rng.int(y0, y1), w: Math.max(a.x, b.x) - x, h: wide }]); }
    if (!out.length) for (const [p, q] of [[a, b], [b, a]]) {
      // Out of the side of one, and into the top or bottom of the other
      const y = rng.int(p.y + inset, p.y + p.h - inset - wide), x = rng.int(q.x + inset, q.x + q.w - inset - wide);
      const side = q.x + q.w / 2 > p.x + p.w / 2 ? { x: p.x + p.w, y, w: x + wide - p.x - p.w, h: wide } : { x, y, w: p.x - x, h: wide }, up = q.y > y ? { x, y: y + wide, w: wide, h: q.y - y - wide } : { x, y: q.y + q.h, w: wide, h: y - q.y - q.h };
      if (side.w >= wide && up.h > 0) out.push([side, up]);
    }
    return out.filter((o) => clear(o, i, j));
  };
  const reached = new Set([0]), links: Box[][] = [], used = new Set<string>(), len = (l: Box[]) => l.reduce((n, p) => n + Math.max(p.w, p.h), 0) + (l.length - 1) * 4;
  for (;;) {
    let best: { j: number; i: number; l: Box[] } | null = null, least = 1e9;
    for (const i of reached) boxes.forEach((_, j) => { if (!reached.has(j)) for (const l of between(i, j)) { const d = len(l) + rng.next(); if (d < least) [least, best] = [d, { i, j, l }]; } });
    if (!best) break;
    const { i, j, l } = best as { i: number; j: number; l: Box[] };
    reached.add(j); links.push(l); used.add(`${Math.min(i, j)}-${Math.max(i, j)}`);
  }
  // A second way around, where one is short
  for (let k = 0; k < extra * 9 && extra > 0; k++) {
    const i = rng.int(0, boxes.length - 1), j = rng.int(0, boxes.length - 1), key = `${Math.min(i, j)}-${Math.max(i, j)}`;
    if (i === j || !reached.has(i) || !reached.has(j) || used.has(key)) continue;
    const l = between(i, j).find((o) => len(o) < 12 && links.every((m) => m.every((p) => o.every((q) => !hits(p, q, 2)))));
    if (l) { links.push(l); used.add(key); extra--; }
  }
  return { reached, links };
}

/** Lays the parts out a few times over, and keeps whichever attempt found room for the most of them. */
export function arrange(rng: PRNG, w: number, h: number, sizes: [number, number][], gap: number, edge: number, wide: number, inset: number, extra: number): { boxes: (Box & { of: number })[]; mods: (Box & { of: number })[]; links: Box[][] } {
  let best: ReturnType<typeof arrange> | null = null;
  for (let k = 0; k < 6 && (best?.mods.length ?? 0) < sizes.length; k++) {
    const boxes = spread(rng, w, h, sizes, gap, edge, k), { reached, links } = ways(rng, boxes, wide, inset, extra), mods = boxes.filter((_, i) => reached.has(i));
    if (mods.length > (best?.mods.length ?? 0)) best = { boxes, mods, links };
  }
  return best!;
}

const planSize = (rng: PRNG, plan: Named[]): [number, number] => [5 + plan.length * 2 + rng.int(0, 2), 6 + (plan.length > 1 ? rng.int(0, 1) : 0)];
const heading = (rooms: Room[], s: Site) => { const r = rooms[0]; s.mark(r.name, r.note, r.x + r.w / 2, r.y + r.h / 2); };

// ---------------------------------------------------------------- behind pressure doors

const SUPPORT: Named[][] = [[['Hydroponics', 'Most of what anyone here eats']], [['Life support', 'If this stops, everyone has six hours'], ['Water plant']], [['Power plant generator', 'It hums, and nobody hears it any more']], [['Crew bunks'], ['Locker store']], [['Machine workshop'], ['Parts store']]];
const LIVING: Named[][] = [[['Family lounge'], ['Private bedroom']], [['Bunk room'], ['Galley']], [['Shared bunks'], ['Mess']]];

/** Modules joined by tubes, with a dome or two of green, and suits by every way out. `heart` and `plans` take the place of a settlement's own. */
export function habitat(set: Setting, T: Town, level: Exclude<Level, 'metropolis'>, own?: { heart: Named; plans: Named[][]; domes: number }): Scene {
  const [w, h, a, b, n] = SIZES.sealed[level], s = new Site(w, h, set.seed, lookOf(set)), { rng } = s, shops = rng.shuffle([...T.shops]);
  const plans: Named[][] = own ? own.plans : [];
  if (!own) for (let i = 0; i < n; i++) plans.push(i < 2 ? SUPPORT[i] : i % 3 === 2 || !shops.length ? rng.pick([...LIVING, ...SUPPORT]) : shops.pop()!);
  const heart: Named = own?.heart ?? (level === 'outpost' ? ['Control room', 'One screen for the air, one for the weather'] : level === 'village' ? ['Commons mess', 'Where everyone ends up at the end of a shift'] : ['Arcade concourse', 'The only street there is, and the only trees']);
  const { boxes, mods, links } = arrange(rng, w, h, [[a, b], ...plans.map((p) => planSize(rng, p))], 4, 3, 2, 1, level === 'outpost' ? 0 : 2), built: Room[][] = [];
  for (const m of mods) {
    if (m.of) { const plan = plans[m.of - 1], rooms = split(s, m, plan); built.push(rooms); heading(rooms, s); }
    else { const r = s.add(m, { ...roomSpec(...heart), ...(level === 'town' || level === 'city' ? { floor: 'paving' as const } : {}) }); built.push([r]); heading([r], s); }
  }
  const tubes = links.flatMap((l) => l.map((t) => s.add(t, { name: '', kind: 'hall', floor: 'metal', hall: true })));
  s.connect(0.1);
  // Ways out, on sides where there is ground to step onto
  const locks: Room[] = [], steps: [number, number, Side][] = [];
  for (const m of rng.shuffle([...mods])) for (const side of rng.shuffle([0, 1, 2, 3] as Side[])) {
    if (locks.length >= (level === 'outpost' ? 2 : level === 'city' ? 4 : 3)) break;
    const x = side === 1 ? m.x + m.w : side === 3 ? m.x - 3 : m.x + Math.floor((m.w - 3) / 2), y = side === 2 ? m.y + m.h : side === 0 ? m.y - 3 : m.y + Math.floor((m.h - 3) / 2), way = side === 0 ? { x, y: y - 3, w: 3, h: 6 } : side === 2 ? { x, y, w: 3, h: 6 } : side === 1 ? { x, y, w: 6, h: 3 } : { x: x - 3, y, w: 6, h: 3 };
    if (way.x < 1 || way.y < 1 || way.x + way.w > w - 1 || way.y + way.h > h - 1 || [...boxes, ...tubes, ...locks].some((o) => o !== m && hits(o, way, 1))) continue;
    const lock = s.add({ x, y, w: 3, h: 3 }, { ...roomSpec('Airlock', 'Suits on the wall, and dust on everything'), kind: 'airlock', floor: 'hazard' }), inner = s.roomAt(side === 1 ? x - 1 : side === 3 ? x + 3 : x + 1, side === 2 ? y - 1 : side === 0 ? y + 3 : y + 1);
    const out = { x: side === 1 ? x + 3 : side === 3 ? x : x + 1.5, y: side === 2 ? y + 3 : side === 0 ? y : y + 1.5 };
    s.door(lock.id, inner, EDGE.door, { x: side === 1 ? x : side === 3 ? x + 3 : x + 1.5, y: side === 2 ? y : side === 0 ? y + 3 : y + 1.5 });
    s.door(lock.id, 0, EDGE.door, out);
    locks.push(lock); steps.push([out.x, out.y, side]);
    if (locks.length === 1) s.mark('Airlock', lock.note, lock.x + 1.5, lock.y + 1.5);
    break;
  }
  s.wallUp();
  // Tubes have windows, so that people see the sky at least on the way to work
  for (const t of tubes) for (let y = t.y; y <= t.y + t.h; y++) for (let x = t.x; x <= t.x + t.w; x++) for (const v of [true, false]) if (s.edge(x, y, v) === EDGE.hull && (v ? t.h > t.w && y < t.y + t.h : t.w > t.h && x < t.x + t.w) && rng.chance(0.7)) s.setEdge(x, y, v, EDGE.window);
  const main = built[0][0];
  if (!own && level !== 'outpost') {
    if (level !== 'village') { s.middle(main, 'fountain'); for (let x = main.x + 2; x < main.x + main.w - 2; x += 4) for (const y of [main.y + 2, main.y + main.h - 4]) s.stand(main, x % 8 < 4 ? 'citytree' : 'planter', x, y); s.strew(main, ['planter', 'bench', 'kiosk', 'bench', 'citytree'], level === 'city' ? 16 : 9); }
    else s.strew(main, ['planter', 'planter'], 3);
  }
  furnish(s);
  const hull = plating(s, [...mods.map((m) => grown(m, m.of ? 1.05 : 1.3, set.style === 'machined' ? 0.4 : m.of ? 1.5 : 2.6)), ...tubes.map((t) => grown(t, 0.55, 0.3)), ...locks.map((l) => grown(l, 0.15, 0.1))]);
  const t = (s.terrain = { ...terrainOf(set, hashString(set.seed)), hills: 0.75 });
  for (const m of mods) t.flats.push([m.x + m.w / 2, m.y + m.h / 2, m.w / 2 + 2.5, m.h / 2 + 2.5]);
  for (const k of tubes) t.flats.push([k.x + k.w / 2, k.y + k.h / 2, k.w / 2 + 1, k.h / 2 + 1]);
  for (const [x, y, side] of steps) {
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side], far = side % 2 ? (side === 1 ? w + 3 - x : x + 3) : side === 2 ? h + 3 - y : y + 3;
    t.flats.push([x + dx * 2, y + dy * 2, 2, 2]); t.tracks.push({ kind: 'path', width: 1.8, points: [[x, y], [x + dx * 3, y + dy * 3], [x + dx * far + (dy ? rng.range(-5, 5) : 0), y + dy * far + (dx ? rng.range(-5, 5) : 0)]] });
  }
  if (set.land!.biome !== 'Toxic') for (let i = 0; i < 7; i++) t.craters.push({ x: rng.range(0, w), y: rng.range(0, h), r: rng.range(0.8, 2.6) });
  // Whatever can stand outside, does
  const room = (kind: string, tries = 90, gap = 0.6): boolean => {
    const [p, q] = ASSETS[kind].size, r = Math.max(p, q) / 2;
    for (let i = 0; i < tries; i++) {
      const x = rng.range(r + 0.5, w - r - 0.5), y = rng.range(r + 0.5, h - r - 0.5);
      if (hull.shape.d(x, y) < r + gap || steps.some(([u, v]) => Math.hypot(u - x, v - y) < r + 2.2)) continue;
      let ok = true;
      for (let v = -r; v <= r && ok; v += 1) for (let u = -r; u <= r && ok; u += 1) { const i2 = Math.floor(x + u), j = Math.floor(y + v), l = lieAt(t, x + u, y + v); ok = s.has(i2, j) && !s.busy[cellOf(s, i2, j)] && l.deep < -0.1 && l.crag < 0.3 && l.path < 0.3; }
      if (!ok) continue;
      s.prop(kind, x, y, p === q && kind !== 'dish' ? 0 : rng.pick([0, Math.PI / 2]));
      for (let v = -r; v <= r; v += 0.5) for (let u = -r; u <= r; u += 0.5) if (s.has(Math.floor(x + u), Math.floor(y + v))) s.busy[cellOf(s, Math.floor(x + u), Math.floor(y + v))] = 1;
      return true;
    }
    return false;
  };
  const domes = own?.domes ?? { outpost: 0, village: 1, town: 2, city: 3 }[level];
  if (level !== 'outpost' || rng.chance(0.5)) if (room('pad', 200)) { const p = s.props.at(-1)!; if (rng.chance(0.7)) s.prop('shuttle', p.x, p.y, rng.range(0, 6)); s.mark('Landing pad', 'Swept clear of dust once a week', p.x, p.y); }
  for (let i = 0; i < domes; i++) if (room('glassdome', 160) && !i) { const p = s.props.at(-1)!; s.mark('Garden dome', 'Real soil, under glass as thick as a hand', p.x, p.y); }
  for (let i = 0; i < (level === 'outpost' ? 4 : 7); i++) room('solar');
  for (const k of [...ABOUT.sealed, ...(level === 'outpost' ? [] : ABOUT.sealed)]) room(k, 40);
  for (const m of mods) for (let i = 0; i < 2; i++) { const x = m.x + rng.pick([-0.35, m.w + 0.35]), y = m.y + rng.range(0.5, m.h - 0.5); if (!s.roomAt(Math.floor(x), Math.floor(y))) s.prop(rng.pick(['hatchvent', 'mast', 'portlamp']), x, y, 0, { k: 0.7 }); }
  for (const [x, y, side] of steps) { const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side]; for (const k of [-2, 2]) s.prop('floodlight', x + dx * 1.4 + (dy ? k : 0), y + dy * 1.4 + (dx ? k : 0), Math.atan2(dx, -dy)); }
  nature(s, 0.8, (x, y) => hull.shape.d(x, y) > 1.3);
  if (set.wear > 0.75) for (let i = 0; i < 12; i++) s.prop(rng.pick(['scrap', 'hullplate', 'scorch']), rng.range(2, w - 2), rng.range(2, h - 2), rng.range(0, 6));
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set), air: airOf(set), hulls: [hull], space: set.land!.biome === 'Shattered' || set.land!.biome === 'Barren' ? spaceOf(set, hashString(set.seed), w, h) : undefined });
}

// ---------------------------------------------------------------- on decks

const MAIN: Record<Exclude<Air, 'sealed'>, Record<'outpost' | 'village' | 'town' | 'city', Named>> = {
  sea: { outpost: ['Main float', 'Everything is tied down, and still moves'], village: ['Common deck', 'Nets are mended here, and quarrels too'], town: ['Harbor market', 'Whatever came up this morning'], city: ['Harbor market', 'Whatever came up this morning'] },
  sky: { outpost: ['Main deck', 'Railings are not a suggestion'], village: ['Common deck', 'The largest flat place for a thousand kilometers'], town: ['Market deck', 'Stalls, lashed down twice'], city: ['Market deck', 'Stalls, lashed down twice'] },
  jungle: { outpost: ['Platform', 'High enough to stay dry, most years'], village: ['Meeting deck', 'Raised a little higher than the rest'], town: ['Market boards', 'The planks are worn hollow in the middle'], city: ['Market boards', 'The planks are worn hollow in the middle'] },
};

/** Decks with a building on each, joined by bridges: floats at sea, platforms in the clouds, boardwalks over wet ground. */
export function decks(set: Setting, T: Town, level: Exclude<Level, 'metropolis'>, own?: { heart: Named; plans: Named[][]; kelp: number }): Scene {
  const home = homeOf(set.land!) as 'sea' | 'sky' | 'jungle', [w, h, a, b, n] = SIZES[home][level], s = new Site(w, h, set.seed, lookOf(set)), { rng } = s, shops = rng.shuffle([...T.shops]), era = set.land!.era;
  if (home !== 'sky') { s.terrain = terrainOf(home === 'sea' ? { ...set, land: { ...set.land!, wet: 3.2 } } : set, hashString(set.seed)); if (home === 'sea') s.terrain.hills = 0; else s.terrain.wet *= 1.35; }
  const plans: Named[][] = own ? own.plans : [], floor = home === 'sky' ? 'metal' as const : 'wood' as const;
  if (!own) for (let i = 0; i < n; i++) plans.push(level === 'outpost' && i < 3 && !era ? POST[i] : shops.length && rng.chance(level === 'village' ? 0.45 : 0.62) ? shops.pop()! : rng.pick(HOMES));
  const bodies = plans.map((p) => planSize(rng, p)), sizes = bodies.map(([p, q]): [number, number] => [p + 2 + rng.int(0, 2), q + 3 + rng.int(0, 1)]);
  const { mods, links } = arrange(rng, w, h, [[a, b], ...sizes], 3, 2, 2, 1, level === 'outpost' ? 0 : 2), deck = (s.deck = s.add({ x: 0, y: 0, w, h }, { name: '', kind: 'yard', floor, open: home === 'sky' ? 'rail' : 'none' }));
  shaft(s, { x: 0, y: 0, w, h });
  for (const m of mods) lay(s, m, deck.id);
  for (const l of links) for (const p of l) { lay(s, p, deck.id); for (let y = p.y - 1; y <= p.y + p.h; y++) for (let x = p.x - 1; x <= p.x + p.w; x++) if (s.has(x, y)) s.keep[cellOf(s, x, y)] = 1; }
  for (const m of mods.slice(1)) {
    const plan = plans[m.of - 1], [p, q] = bodies[m.of - 1], up = rng.chance(0.5), rooms = split(s, { x: m.x + 1 + rng.int(0, m.w - p - 2), y: up ? m.y + 1 : m.y + m.h - q - 1, w: p, h: q }, plan);
    front(s, rooms, up ? 2 : 0); heading(rooms, s);
  }
  s.connect(0); s.wallUp(EDGE.wall); windows(s, era ? 0.2 : 0.45); furnish(s);
  const main = mods[0], [name, note] = own?.heart ?? MAIN[home][level], mx = main.x + main.w / 2, my = main.y + main.h / 2, inner = { x: main.x + 1, y: main.y + 1, w: main.w - 2, h: main.h - 2 };
  s.mark(name, note ?? '', mx, my);
  if (level === 'outpost') {
    if (home === 'sky') { s.prop('pad', mx, my); s.prop('shuttle', mx, my, rng.pick([0, 0.4, Math.PI])); for (let y = -4; y < 4; y++) for (let x = -4; x < 4; x++) s.busy[cellOf(s, Math.floor(mx + x), Math.floor(my + y))] = 1; }
    else s.stand(deck, era ? 'campfire' : 'generator', Math.floor(mx) - 1, Math.floor(my) - 1);
  } else if (!own) {
    s.stand(deck, era === 'stone' ? 'campfire' : rng.pick(['statue', 'brazier', home === 'sea' ? 'brazier' : 'fountain']), Math.floor(mx) - 1, Math.floor(my) - 1);
    if (era !== 'stone') for (const y of [main.y + 1, main.y + main.h - 3]) for (let x = main.x + 2; x < main.x + main.w - 4; x += 5) if (level !== 'village' || rng.chance(0.4)) s.stand(deck, 'stall', x, y, y < my ? 2 : 0, { tint: rng.pick(CLOTH) });
  }
  const about = ABOUT[home];
  for (const m of mods) {
    for (let i = 0, k = m === main ? 9 : 5; i < k; i++) dropAt(s, rng.pick(about), m === main ? inner : m, 24, undefined, 0.3);
    for (const [x, y] of [[m.x + 1, m.y + 0.5], [m.x + m.w - 1, m.y + m.h - 0.5]]) if (s.roomAt(Math.floor(x), Math.floor(y)) === deck.id && !s.busy[cellOf(s, Math.floor(x), Math.floor(y))]) s.prop(era ? 'brazier' : 'lamppost', x, y, y < m.y + 1 ? 0 : Math.PI, { k: 0.85 });
  }
  if (home !== 'sky') { shoals(s, own?.kelp ?? (home === 'sea' && level !== 'outpost' ? 1 : 0)); moor(s, { outpost: 2, village: 4, town: 7, city: 7 }[level], !!era); }
  nature(s, home === 'jungle' ? 1 : 0.6);
  const rim = join(...mods.map((m) => grown(m, 0.34, home === 'sky' ? 0.9 : 0.25)), ...links.flat().map((p) => grown(p, 0.2, 0.05)));
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set, T.tone), air: airOf(set), clouds: home === 'sky' ? cloudsOf(set) : undefined, hulls: [{ shape: baked(rim), colors: home === 'sky' ? { plate: scale(s.look.metal, 0.7), trim: s.look.tint } : { plate: scale(s.look.wood, 0.75), trim: scale(s.look.wood, 0.55) }, style: 'built', z: 0.02 }] });
}

// ---------------------------------------------------------------- on the ground

const POST: Named[][] = [[['Control room', 'One radio, and a long wait for an answer'], ['Bunk room'], ['Mess']], [['Power shed generator']], [['Store', 'Counted every evening'], ['Workshop']], [['Survey lab'], ['Clinic']]];

/** A few prefabricated huts inside a fence, a mast, and nobody else for a long way. */
function outpost(set: Setting, T: Town): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(46, 54), h = first.int(37, 43), s = begin(set, w, h), { rng } = s, t = s.terrain!, home = homeOf(set.land!), cold = home === 'cold';
  // The compound sits anywhere, and its gate is on whichever side the way comes from
  const yw = rng.int(27, 33), yh = rng.int(23, 27), yard = { x: rng.int(4, w - yw - 4), y: rng.int(4, h - yh - 4), w: yw, h: yh }, x1 = yard.x + yw, y1 = yard.y + yh, gate = rng.pick([0, 1, 2, 3].filter((k) => [yard.y, w - x1, h - y1, yard.x][k] >= 4)) as Side ?? 2, tall = gate % 2 === 1;
  const g: P = tall ? [gate === 1 ? x1 : yard.x, rng.int(yard.y + 6, y1 - 6)] : [rng.int(yard.x + 6, x1 - 6), gate === 2 ? y1 : yard.y], mid: P = [Math.round(yard.x + yw * rng.range(0.42, 0.58)), Math.round(yard.y + yh * rng.range(0.42, 0.58))], [ox, oy] = OUT[gate], off: P = [g[0] + ox * 5, g[1] + oy * 5], far: P = [ox ? (ox > 0 ? w + 3 : -3) : g[0] + rng.range(-9, 9), oy ? (oy > 0 ? h + 3 : -3) : g[1] + rng.range(-9, 9)];
  t.flats.push([yard.x + yw / 2, yard.y + yh / 2, yw / 2, yh / 2]);
  const lane = { kind: 'path' as const, width: 2, points: [mid, [g[0] - ox * 2, g[1] - oy * 2], [g[0], g[1]], off, far] as P[] };
  t.tracks.push(lane);
  // Whatever finds no place inside the fence stands on the other side of it
  const pad: Box | null = [...Array(300)].map(() => ({ x: rng.int(1, w - 10), y: rng.int(1, h - 10), w: 8, h: 8 })).filter((b) => !hits(b, yard, 0) && !hits(b, { x: Math.min(g[0], off[0]) - 2, y: Math.min(g[1], off[1]) - 2, w: Math.abs(off[0] - g[0]) + 4, h: Math.abs(off[1] - g[1]) + 4 }, 0)).sort((p, q) => Math.hypot(p.x + 4 - off[0], p.y + 4 - off[1]) - Math.hypot(q.x + 4 - off[0], q.y + 4 - off[1]))[0] ?? null;
  if (pad) { t.flats.push([pad.x + 4, pad.y + 4, 4, 4]); t.tracks.push({ kind: 'path', width: 1.6, points: [off, [pad.x + 4, pad.y + 4]] }); }
  const plots = new Plots(s, [lane], mid), out: Room[][] = [], doors: [number, number, Side][] = [];
  plots.taken.push({ x: 0, y: 0, w, h: yard.y - 1 }, { x: 0, y: y1 + 1, w, h: h - y1 - 1 }, { x: 0, y: 0, w: yard.x - 1, h }, { x: x1 + 1, y: 0, w: w - x1 - 1, h });
  const glass: Named[] = [['Greenhouse', 'The one warm place that smells of something']], list = [POST[0], ...rng.shuffle([POST[1], cold ? glass : POST[2], POST[3], rng.pick([POST[2], [['Shared bunks'], ['Mess']] as Named[]])])];
  for (const plan of list) {
    const { p, q, wing } = sizeFor(rng, plan, 0.3), b = plots.find(p, q, { back: rng.range(1, 4), far: 12, gap: 2, center: 0.02, loose: 4 });
    if (!b) continue;
    const rooms = house(s, b, plan, b.side, wing);
    out.push(rooms); doors.push([...front(s, rooms, b.side), b.side]);
  }
  s.connect(0); s.wallUp(); windows(s, 0.4);
  for (const r of out) if (r[0].name === 'Greenhouse') glaze(s, r);
  for (const [x, y, side] of doors) { const p = plots.path(x, y, side); if (p) t.tracks.push({ kind: 'path', width: 1.2, points: p }); }
  for (let v = -3; v < 4; v++) for (const k of [-1, 0]) { const x = tall ? g[0] + v : g[0] + k, y = tall ? g[1] + k : g[1] + v; if (s.has(x, y) && !s.roomAt(x, y)) s.keep[cellOf(s, x, y)] = 1; }
  furnish(s);
  const open = (side: Side, v: number) => side === gate && Math.abs(v - (tall ? g[1] : g[0])) < 2.2;
  for (let x = yard.x; x < x1 - 1; x += 2) for (const [side, y] of [[0, yard.y], [2, y1]] as const) if (!open(side, x + 1)) s.prop('fence', x + 1, y, 0);
  for (let y = yard.y; y < y1 - 1; y += 2) for (const [side, x] of [[3, yard.x], [1, x1]] as const) if (!open(side, y + 1)) s.prop('fence', x, y + 1, Math.PI / 2);
  s.prop('gate', g[0], g[1], tall ? 0 : Math.PI / 2); s.mark('Gate', 'Shut at dusk, whatever the hour', g[0], g[1]);
  if (pad) {
    const x = pad.x + 4, y = pad.y + 4;
    s.prop('pad', x, y, 0, { k: 0.85 }); if (rng.chance(0.6)) s.prop('shuttle', x, y, rng.pick([0, 0.5, Math.PI]), { k: 0.9 }); s.mark('Landing pad', 'Supplies, when there are any', x, y);
    for (let b = pad.y; b < pad.y + 8; b++) for (let a = pad.x; a < pad.x + 8; a++) s.busy[cellOf(s, a, b)] = 1;
  }
  const inner = { x: yard.x + 1, y: yard.y + 1, w: yw - 2, h: yh - 2 };
  for (const k of ['dish', 'rover', 'solar', 'solar', 'tank', ...rng.shuffle([...ABOUT[home]]).slice(0, 5), 'crate', 'crate', 'container']) dropAt(s, k, inner, 60, undefined, 0.6);
  for (const k of [-3, 3]) { const x = g[0] - ox * 1.5 + (tall ? 0 : k), y = g[1] - oy * 1.5 + (tall ? k : 0); if (s.clear(x, y, 0.4)) s.prop('lamppost', x, y); }
  if (home !== 'jungle') for (let i = 0, n = rng.int(0, 2); i < n; i++) dropAt(s, 'turbine', { x: 1, y: 1, w: w - 4, h: h - 4 }, 50);
  nature(s, 0.9, (x, y) => x < yard.x - 0.6 || x > x1 + 0.6 || y < yard.y - 0.6 || y > y1 + 0.6);
  for (const r of out) heading(r, s);
  return end(set, s, { walls: wallsOf(set, T.tone === 'poor' ? 'poor' : 'plain') });
}

const OLD_HALL: Named[] = [['Longhouse mess', 'The only roof large enough for everyone'], ['Smoke store']];
/** Houses around a green, gardens behind them, and one road through. */
function village(set: Setting, T: Town): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(46, 56), h = first.int(36, 42), s = begin(set, w, h), { rng } = s, t = s.terrain!, home = homeOf(set.land!), { era } = set.land!, net = network(rng, w, h, { planned: false, branches: rng.int(0, 2), kind: 'path', width: era === 'stone' ? 1.6 : 2.4 }), [cx, cy] = net.hub, shops = rng.shuffle([...T.shops]), stone = era === 'stone';
  t.flats.push([cx, cy, 8, 7]); t.tracks.push(...net.ways); t.hills *= 0.8; t.wet *= 0.85;
  // Some gather around their green, some are strung out along the way, and most do a little of both
  const plots = new Plots(s, net.ways, [cx, cy], [], [], rawLand(t, lieAt)), round = rng.range(0.15, 1), green = rng.range(4.6, 6.4);
  const plans: Named[][] = [stone ? OLD_HALL : shops.pop() ?? HOMES[0]];
  if (stone) plans.push([['Elders’ house', 'Everything worth keeping is in here']]);
  else { for (let i = 0; i < 7; i++) plans.push(i < 2 && shops.length ? shops.pop()! : rng.pick(HOMES)); if (home === 'cold' && !era) plans.splice(3, 0, [['Greenhouse', 'Shared, and argued over']]); }
  const houses: Room[][] = [], taken: Box[] = [], near = (b: Box) => Math.hypot(Math.max(b.x - cx, 0, cx - b.x - b.w), Math.max(b.y - cy, 0, cy - b.y - b.h));
  const place = (p: number, q: number, gap = 3): Box | null => {
    let best: Box | null = null, least = 1e9;
    for (let i = 0; i < 220; i++) {
      const b = { x: rng.int(2, w - 2 - p), y: rng.int(2, h - 2 - q), w: p, h: q }, d = near(b), at = (x: number, y: number) => cellOf(s, x, y), rim = Math.min(...[0, 0.5, 1].flatMap((u) => [0, 0.5, 1].map((v) => plots.near[at(Math.min(b.x + p - 1, Math.floor(b.x + p * u)), Math.min(b.y + q - 1, Math.floor(b.y + q * v)))])));
      if (d < green || rim < 1.2 || taken.some((o) => hits(o, b, gap))) continue;
      const cost = d * round + Math.max(0, rim - 1.5) * (1.3 - round) * 1.4 + d * 0.12 + (plots.bad[at(b.x, b.y)] + plots.bad[at(b.x + p - 1, b.y + q - 1)] + plots.bad[at(b.x + (p >> 1), b.y + (q >> 1))]) * 2;
      if (cost + rng.range(0, 3) < least) [least, best] = [cost, b];
    }
    if (best) taken.push(best);
    return best;
  };
  const paths: [number, number][][] = [];
  for (const plan of plans) {
    const size = plan === OLD_HALL ? { p: 12, q: 6, wing: false } : sizeFor(rng, plan), turned = plan !== OLD_HALL && rng.chance(0.35), b = place(turned ? size.q : size.p, turned ? size.p : size.q);
    if (!b) continue;
    // It faces the green if it is close to it, and the way past it otherwise
    const p = b.w, q = b.h, dx = cx - b.x - p / 2, dy = cy - b.y - q / 2, beside = OUT.map(([u, v]) => { const x = Math.floor(b.x + p / 2 + u * (p / 2 + 1)), y = Math.floor(b.y + q / 2 + v * (q / 2 + 1)); return s.has(x, y) ? plots.near[cellOf(s, x, y)] : 99; }), side: Side = near(b) > 9 ? (beside.indexOf(Math.min(...beside)) as Side) : Math.abs(dy) * 1.4 > Math.abs(dx) ? (dy > 0 ? 2 : 0) : dx > 0 ? 1 : 3, rooms = house(s, b, plan, side, size.wing), at = front(s, rooms, side), [u, v] = OUT[side], step: P = [at[0] + u * 2, at[1] + v * 2];
    t.flats.push([b.x + p / 2, b.y + q / 2, p / 2 + 1, q / 2 + 1]);
    houses.push(rooms); paths.push([at, step, near(b) > 9 ? nearest(net.ways, step) : [cx + (step[0] - cx) * 0.3, cy + (step[1] - cy) * 0.3]]);
  }
  if (stone) for (let i = 0; i < 9; i++) { const b = place(4, 4, 1.4); if (b) { const a = Math.atan2(cy - b.y - 2, cx - b.x - 2) - Math.PI / 2; s.prop('hut', b.x + 2, b.y + 2, a, { k: rng.range(0.9, 1.04) }); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) s.busy[cellOf(s, b.x + x, b.y + y)] = 1; } }
  s.connect(0); s.wallUp(); windows(s, era ? 0.18 : 0.42);
  glaze(s, houses.flat().filter((r) => r.name === 'Greenhouse'));
  for (const p of paths) t.tracks.push({ kind: 'path', width: 1.2, points: p });
  furnish(s);
  // The green
  if (stone) { s.prop('campfire', cx, cy, 0, { k: 1.4 }); for (let i = 0; i < 5; i++) { const a = i * 1.256 + 0.3; s.prop('log', cx + Math.cos(a) * 2.6, cy + Math.sin(a) * 2.4, a + Math.PI / 2, { k: 0.9 }); } s.mark('Council fire', 'It has not gone out in living memory', cx, cy); for (let y = -3; y < 3; y++) for (let x = -3; x < 3; x++) s.busy[cellOf(s, cx + x, cy + y)] = 1; }
  else {
    const mid = home === 'cold' ? 'brazier' : rng.pick(['well', 'well', 'statue', 'fountain']), [p, q] = ASSETS[mid].size;
    s.prop(mid, cx, cy); for (let y = -1; y <= q - 1; y++) for (let x = -1; x <= p - 1; x++) s.busy[cellOf(s, cx + x, cy + y)] = 1;
    s.mark('Green', 'All paths meet here, and all news', cx, cy);
    for (let i = 0; i < 4; i++) dropAt(s, 'bench', { x: cx - 5, y: cy - 5, w: 10, h: 10 }, 30, undefined, 0.6);
    for (let i = 0; i < Math.min(2, T.stalls); i++) dropAt(s, 'stall', { x: cx - 6, y: cy - 6, w: 12, h: 12 }, 40, undefined, 0.6);
    for (let i = 0; i < 5; i++) { const a = i * 1.256 + 0.6, x = cx + Math.cos(a) * 5.4, y = cy + Math.sin(a) * 5; if (s.clear(x, y, 0.3)) s.prop('lamppost', x, y); }
  }
  // Behind the houses: whatever grows here, a pen, and winter's wood
  if (home !== 'cold' && home !== 'dry') for (let i = 0, n = stone ? 1 : 4; i < 60 && n > 0; i++) { const b = { x: rng.int(1, w - 9), y: rng.int(1, h - 5), w: rng.int(4, 8), h: rng.int(3, 4) }; if (near(b) > 8 && !taken.some((o) => hits(o, b, 1)) && plots.near[cellOf(s, b.x + (b.w >> 1), b.y + 1)] > 3 && plots.near[cellOf(s, b.x, b.y)] > 1.5 && plots.near[cellOf(s, b.x + b.w - 1, b.y + b.h - 1)] > 1.5 && patch(s, b)) { n--; taken.push(b); } }
  if (home === 'dry') for (let i = 0; i < 4; i++) dropAt(s, 'shade', { x: cx - 9, y: cy - 8, w: 18, h: 16 }, 30, undefined, 0.8);
  const about = stone ? ['netrack', 'netrack', 'woodpile', 'jar', 'jar', 'log', 'bones'] : ABOUT[home];
  for (let i = 0; i < 22; i++) dropAt(s, rng.pick(about), { x: 2, y: 2, w: w - 5, h: h - 5 }, 20, undefined, 0.6);
  if (!era && home !== 'ruins') for (let i = 0; i < 2; i++) dropAt(s, 'turbine', { x: 2, y: 2, w: w - 5, h: h - 5 }, 30, 0, 1);
  if (!era) dropAt(s, 'rover', { x: Math.max(1, cx - 14), y: Math.max(1, cy - 9), w: 28, h: 18 }, 40);
  if (home === 'ruins') for (let i = 0; i < 9; i++) dropAt(s, rng.pick(['brokenpillar', 'rubble', 'pillar', 'rubble']), { x: 2, y: 2, w: w - 5, h: h - 5 }, 20);
  nature(s, 1);
  for (const r of houses) heading(r, s);
  return end(set, s, { walls: wallsOf(set, T.tone === 'rich' ? 'plain' : 'poor') });
}

// ---------------------------------------------------------------- which of them

/** A settlement of any size on any world. */
export function settlement(set: Setting, T: Town): Scene {
  const level = T.level ?? 'town', land = set.land!, home = homeOf(land);
  if (level === 'metropolis' || (level === 'city' && (home !== 'sealed' || T.square || T.tone === 'poor'))) return cityMap({ ...set, land: cityLand(land, level) }, T);
  if (home === 'sealed') return habitat(set, T, level);
  if (home === 'sea' || home === 'sky' || (home === 'jungle' && level !== 'town')) return decks(set, T, level);
  return level === 'outpost' ? outpost(set, T) : level === 'village' ? village(set, T) : townMap(set, T);
}

/** Where food comes from: fields, glass, kelp, or racks under lamps. */
export function farm(set: Setting, crop: string): Scene {
  const home = homeOf(set.land!), T: Town = { shops: [], crossing: false, tone: 'plain', stalls: 0 }, hall: Named = ['Growing hall hydroponics', `Racks of ${crop} under violet light`];
  const plans: Named[][] = [[hall], [['Bunk room'], ['Kitchen']], [['Nutrient water plant'], ['Workshop']], [['Seedling hydroponics']], [['Packing mill'], ['Cold store']], [['Seed vault'], ['Tool store']]];
  if (home === 'sealed') return habitat(set, T, 'village', { heart: hall, plans: plans.slice(1), domes: 3 });
  if (home === 'sea') return decks(set, T, 'village', { heart: ['Drying deck', 'Kelp by the ton, and the smell that goes with it'], plans: [[['Drying loft store']], ...plans.slice(1)], kelp: 5 });
  if (home === 'sky') return decks(set, T, 'village', { heart: ['Loading deck', 'Full crates out, empty crates in'], plans, kelp: 0 });
  return farmMap(set, { crop });
}
