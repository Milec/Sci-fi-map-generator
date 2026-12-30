import { hashString, PRNG } from '../sim/prng';
import { ASSETS } from './assets';
import { furnish } from './furnish';
import { LANDS, lieAt } from './ground';
import { ABOUT, homeOf } from './home';
import { begin, dropAt, end, front, HOMES, patch, split, windows, type Named, type Town } from './land';
import { nature } from './nature';
import { network, paced, Plots, rawLand, riverBy, type P } from './roads';
import { cellOf, EDGE, type Room, type Scene } from './scene';
import { wallsOf, type Setting } from './setting';
import type { Side, Site } from './site';
import { rgb } from './tile';
import type { Box } from './urban';

/** Towns on open ground: no two laid out alike, since the roads were there before the houses. */

export const CLOTH = ['#b5473c', '#3f76a8', '#c79a3c', '#4f8a52'].map(rgb);

/** How large a building for these rooms is, and whether its last room is a wing behind the rest. */
export function sizeFor(rng: PRNG, plan: Named[], wings = 0.35): { p: number; q: number; wing: boolean } {
  const n = plan.length, wing = n > 1 && rng.chance(wings), rooms = wing ? n - 1 : n;
  return { p: Math.max(wing ? 8 : 6, 5 + rooms * 2 + rng.int(0, 2)), q: (wing ? 10 : 6) + (rooms > 1 ? rng.int(0, 2) : 0), wing };
}
/** A house whose front is on the side given, as one block or with a wing set back behind it. */
export function house(s: Site, b: Box, plan: Named[], side: Side, wing: boolean): Room[] {
  const long = side % 2 ? b.h : b.w, deep = side % 2 ? b.w : b.h;
  if (!wing || deep < 9 || long < 6) return split(s, b, plan);
  const d = deep - s.rng.int(4, deep > 10 ? 5 : 4), n = Math.max(4, Math.round(long * s.rng.range(0.42, 0.62))), k = s.rng.chance(0.5) ? 0 : long - n;
  const [main, back] = side === 2 ? [{ ...b, y: b.y + deep - d, h: d }, { x: b.x + k, y: b.y, w: n, h: deep - d }] : side === 0 ? [{ ...b, h: d }, { x: b.x + k, y: b.y + d, w: n, h: deep - d }] : side === 1 ? [{ ...b, x: b.x + deep - d, w: d }, { x: b.x, y: b.y + k, w: deep - d, h: n }] : [{ ...b, w: d }, { x: b.x + d, y: b.y + k, w: deep - d, h: n }];
  return [...split(s, main, plan.slice(0, -1)), ...split(s, back, plan.slice(-1))];
}

/** Takes the corners off a square: rounded, cut, or left as they are. */
function shapeSquare(s: Site, r: Room) {
  const large = r.w * r.h > 120, how = s.rng.int(0, large ? 3 : 2), cx = r.x + r.w / 2, cy = r.y + r.h / 2, c = large ? s.rng.int(2, 4) : 2;
  if (!how) return;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const u = Math.min(x - r.x, r.x + r.w - 1 - x), v = Math.min(y - r.y, r.y + r.h - 1 - y);
    if (how === 1 ? ((x + 0.5 - cx) / (r.w / 2 + 0.3)) ** 2 + ((y + 0.5 - cy) / (r.h / 2 + 0.3)) ** 2 > 1 : how === 2 ? u + v < c : u < c && v < c - 1) s.cells[cellOf(s, x, y)] = 0;
  }
}
/** Stalls in rows, in a ring, or wherever somebody put one down first. */
function market(s: Site, r: Room, much: number) {
  const { rng } = s, how = rng.int(0, 2), put = (x: number, y: number, side: Side) => s.stand(r, 'stall', x, y, side, { tint: rng.pick(CLOTH) }), tall = r.h > r.w;
  if (how === 0) for (const e of tall ? [r.x + 1, r.x + r.w - 3] : [r.y + 1, r.y + r.h - 3]) for (let k = (tall ? r.y : r.x) + 2; k < (tall ? r.y + r.h : r.x + r.w) - 3; k += 5) { if (rng.chance(much)) put(tall ? e : k, tall ? k : e, tall ? (e < r.x + 3 ? 1 : 3) : e < r.y + 3 ? 2 : 0); }
  else if (how === 1) { const n = Math.round((r.w + r.h) / 4.4), a0 = rng.range(0, 1); for (let i = 0; i < n; i++) { const a = a0 + (i * 6.283) / n; if (rng.chance(much)) put(Math.round(r.x + r.w / 2 + Math.cos(a) * r.w * 0.33 - 1.5), Math.round(r.y + r.h / 2 + Math.sin(a) * r.h * 0.31 - 1), (Math.abs(Math.cos(a)) > 0.75 ? (Math.cos(a) > 0 ? 3 : 1) : Math.sin(a) > 0 ? 0 : 2) as Side); } }
  else for (let i = 0, n = Math.round((r.w * r.h * much) / 26); i < n; i++) for (let k = 0; k < 8 && !put(rng.int(r.x, r.x + r.w - 3), rng.int(r.y, r.y + r.h - 2), rng.int(0, 3) as Side); k++);
}

/** A town, or the middle of one: roads that meet somewhere, buildings along them, and yards and gardens behind. */
export function townMap(set: Setting, T: Town): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(54, 66), h = first.int(40, 50), s = begin(set, w, h), { rng } = s, t = s.terrain!, home = homeOf(set.land!), { era } = set.land!;
  const kind = era || (T.tone === 'poor' && home !== 'dry') ? 'path' as const : 'road' as const, planned = !era && rng.chance(T.tone === 'poor' ? 0.15 : 0.42);
  const { ways, hub, from } = network(rng, w, h, { planned, branches: T.crossing ? rng.int(1, 3) : rng.int(T.square ? 1 : 0, 2), kind, width: kind === 'road' ? 4 : rng.range(3, 4), gate: T.walled });
  t.wet *= 0.85; t.hills *= 0.75;
  const river = kind === 'road' && !planned && LANDS[set.land!.biome].liquid === 'water' && home !== 'dry' && rng.chance(0.4) ? [riverBy(rng, w, h, hub)] : [];
  t.tracks.push(...river, ...ways);
  let square: Room | null = null;
  if (T.square || (!era && rng.chance(0.25))) {
    const small = !T.square, long = small ? rng.int(8, 11) : rng.int(18, 28), wide = small ? rng.int(7, 9) : rng.int(10, 14), tall = rng.chance(0.35), [a, b] = tall ? [Math.min(wide + 2, long), Math.min(long, h - 22)] : [long, wide], off = [rng.range(-0.3, 0.3), rng.range(-0.3, 0.3)];
    square = s.add({ x: Math.round(Math.max(9, Math.min(w - 9 - a, hub[0] - a * (0.5 + off[0])))), y: Math.round(Math.max(9, Math.min(h - 9 - b, hub[1] - b * (0.5 + off[1])))), w: a, h: b }, { name: small ? 'Little square' : 'Market square', note: small ? 'A bench, a tree, and whoever has nothing to do' : 'Everything passes through here', kind: 'yard', floor: T.tone === 'poor' ? 'brick' : rng.pick(['stone', 'stone', 'brick'] as const), open: 'none' });
    shapeSquare(s, square);
  }
  const plots = new Plots(s, ways, hub, river, square ? [square] : [], rawLand(t, lieAt)), { taken } = plots;
  // The wall is there before anything inside it
  const walls: Side[] = T.walled ? [from, ...(rng.chance(0.5) ? [((from + rng.pick([1, 3])) % 4) as Side] : [])] : [];
  for (const k of walls) { taken.push(k % 2 ? { x: k === 1 ? w - 6 : 0, y: 0, w: 6, h } : { x: 0, y: k === 2 ? h - 6 : 0, w, h: 6 }); t.flats.push(k % 2 ? [k === 1 ? w - 4 : 4, h / 2, 1, h / 2] : [w / 2, k === 2 ? h - 4 : 4, w / 2, 1]); }
  if (square) taken.push(square);
  const queue = rng.shuffle([...T.shops]), built: Room[][] = [], doors: [number, number, Side][] = [], strict = planned ? rng.range(1.2, 2.4) : 0, most = Math.round((w * h) / rng.range(125, 165));
  for (let i = 0, miss = 0; built.length < most && miss < 9 && i < 40; i++) {
    const plan = queue.length && (built.length < 5 || rng.chance(0.62)) ? queue.pop()! : rng.pick(HOMES), { p, q, wing } = sizeFor(rng, plan), late = miss > 1 || built.length > most * 0.7, b = plots.find(p, q, { back: strict || rng.range(1.2, 3), far: late ? 14 : 5, gap: planned && rng.chance(0.4) ? 1 : 2, loose: planned ? 1 : 2.4 });
    if (!b) { miss++; continue; }
    const rooms = house(s, b, plan, b.side, wing);
    built.push(rooms); doors.push([...front(s, rooms, b.side), b.side]);
    t.flats.push([b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 0.8, b.h / 2 + 0.8]);
  }
  s.connect(0); s.wallUp(); windows(s, era ? 0.2 : 0.45);
  for (const [x, y, side] of doors) { const p = plots.path(x, y, side); if (p) t.tracks.push({ kind: 'path', width: 1.3, points: p }); }
  for (const k of walls) {
    const tall = k % 2 === 1, c = k === 1 ? w - 4 : k === 3 ? 4 : k === 2 ? h - 4 : 4, a = walls.some((o) => o === (tall ? 0 : 3)) ? 4 : 0, b = (tall ? h : w) - (walls.some((o) => o === (tall ? 2 : 1)) ? 4 : 0), gates: number[][] = [];
    for (let v = a; v < b; v++) {
      const [x, y] = tall ? [c, v] : [v, c], i = cellOf(s, x, y), j = tall ? i - 1 : i - s.w;
      if (Math.min(plots.near[i], plots.near[j]) > 0.35) { s.setEdge(x, y, tall, EDGE.wall); continue; }
      s.keep[i] = s.keep[j] = 1;
      if (gates.at(-1)?.at(-1) === v - 1) gates.at(-1)!.push(v); else gates.push([v]);
    }
    for (const g of gates) {
      const m = (g[0] + g.at(-1)! + 1) / 2, [x, y] = tall ? [c, m] : [m, c];
      s.prop('gate', x, y, tall ? 0 : Math.PI / 2);
      for (const e of [g[0] - 1, g.at(-1)! + 1]) s.stand(null, 'pillar', tall ? c : e, tall ? e : c, 0, { k: 1.25 });
      if (k === from && g === gates[0]) s.mark('Town gate', 'Shut at sunset, and opened for nobody', x, y);
    }
  }
  furnish(s);
  if (square) {
    const { x, y, w: a, h: b } = square, small = !T.square;
    s.middle(square, rng.pick(small ? ['well', 'statue', 'fountain'] : ['fountain', 'well', 'fountain', 'statue']));
    if (small) s.strew(square, ['bench', 'plant', 'bench'], 5); else { market(s, square, 0.85); s.strew(square, ['woodcrate', 'barrel', 'bench', 'crate', 'plant'], 9); }
    s.mark(square.name, square.note, x + a / 2, y + b / 2);
  }
  const here = (x: number, y: number) => s.has(Math.floor(x), Math.floor(y)) && !s.roomAt(Math.floor(x), Math.floor(y)), at = (x: number, y: number) => cellOf(s, Math.floor(x), Math.floor(y));
  for (const k of ways) paced(k.points, 8.5, rng.range(1, 5)).forEach(({ at: [x, y], dir }, i) => { const o = (k.width / 2 + 0.6) * (i % 2 ? 1 : -1), u = x - dir[1] * o, v = y + dir[0] * o; if (here(u, v) && plots.near[at(u, v)] > 0.05 && !s.keep[at(u, v)]) { s.prop('lamppost', u, v, 0); s.busy[at(u, v)] = 1; } });
  // Whoever is on the road just now
  const wheels = ways.flatMap((k) => (k.width < 3 ? [] : paced(k.points, 3, 4).map((o) => ({ ...o, k })))).filter(({ at: [x, y] }) => here(x, y) && x > 4 && y > 4 && x < w - 4 && y < h - 4 && !(square && x > square.x - 3 && x < square.x + square.w + 3 && y > square.y - 3 && y < square.y + square.h + 3)), parked: P[] = [];
  for (const { at: [x, y], dir, k } of rng.shuffle(wheels)) {
    if (parked.length > (T.square ? 0 : 1)) break;
    if (parked.some((p) => Math.hypot(p[0] - x, p[1] - y) < 9) || ways.some((o) => o !== k && paced(o.points, 2, 0).some(({ at: [u, v] }) => Math.hypot(u - x, v - y) < 4))) continue;
    const lane = k.width > 3.5 ? 0.9 : 0, back = rng.chance(0.5) ? 1 : -1;
    s.prop(!parked.length || era ? 'rover' : 'truck', x - dir[1] * lane * back, y + dir[0] * lane * back, Math.atan2(dir[1] * back, dir[0] * back) + Math.PI / 2, { k: 0.9 });
    parked.push([x, y]);
  }
  const all = { x: 1, y: 1, w: w - 3, h: h - 3 }, beside = (reach: number): Box => { const { at: [x, y] } = rng.pick(paced(rng.pick(ways).points, 3)); return { x: Math.round(x) - reach, y: Math.round(y) - reach, w: reach * 2, h: reach * 2 }; };
  for (let i = 0; i < T.stalls * 6 && i >= 0; i++) if (dropAt(s, 'stall', beside(5), 30, undefined, 0.6)) i += 5;
  // Gardens and clutter go behind the houses, away from the street
  if (home !== 'cold' && home !== 'dry') for (let i = 0, n = rng.int(2, 5); i < 160 && n > 0; i++) { const b = { x: rng.int(1, w - 11), y: rng.int(1, h - 6), w: rng.int(4, 9), h: rng.int(3, 5) }; if (Math.min(plots.near[cellOf(s, b.x, b.y)], plots.near[cellOf(s, b.x + b.w - 1, b.y + b.h - 1)], plots.near[cellOf(s, b.x + b.w - 1, b.y)], plots.near[cellOf(s, b.x, b.y + b.h - 1)]) > 3 && !(plots.wet && plots.wet[cellOf(s, b.x + (b.w >> 1), b.y + (b.h >> 1))] < 3) && !walls.length && patch(s, b)) { n--; t.flats.push([b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2]); } }
  for (const rooms of rng.shuffle([...built]).slice(0, 12)) { const r = rooms[rooms.length - 1]; for (let i = 0; i < 2; i++) dropAt(s, rng.pick(ABOUT[home]), { x: Math.max(1, r.x - 4), y: Math.max(1, r.y - 4), w: Math.min(w - 2, r.x + r.w + 4) - Math.max(1, r.x - 4), h: Math.min(h - 2, r.y + r.h + 4) - Math.max(1, r.y - 4) }, 14, undefined, 0.8); }
  for (let i = 0; i < 12; i++) dropAt(s, rng.pick(ABOUT[home].filter((k) => ASSETS[k].size[0] < 3)), all, 8, undefined, 0.8);
  if (home === 'dry') for (let i = 0; i < 6; i++) dropAt(s, 'shade', beside(7), 24, undefined, 0.7);
  if (!square && home !== 'cold') dropAt(s, home === 'dry' ? 'well' : rng.pick(['well', 'statue', 'tank']), { x: Math.max(1, Math.round(hub[0]) - 9), y: Math.max(1, Math.round(hub[1]) - 9), w: 18, h: 18 }, 60, undefined, 0.6);
  nature(s, T.tone === 'poor' ? 0.55 : 0.85);
  // Every building under its own name, by its largest room
  for (const [r] of built) s.mark(r.name, r.note, r.x + r.w / 2, r.y + r.h / 2);
  return end(set, s, { walls: wallsOf(set, T.tone) });
}
