import { PRNG } from '../sim/prng';
import { ASSETS } from './assets';
import { lieAt } from './ground';
import { EDGE, cellOf, northOf, towerAt, type Prop, type Room, type Scene } from './scene';

/** How a place is found: at peace, held against someone, or after the shooting has stopped. */
export type State = 'quiet' | 'held' | 'fought';
export const STATES: Record<State, string> = { quiet: 'Quiet', held: 'Barricaded', fought: 'After a battle' };

const covers = (s: Scene, p: Prop, each: (i: number) => void) => {
  const a = ASSETS[p.kind];
  if (!a || a.cover === 0) return;
  const c = Math.abs(Math.cos(p.turn)), q = Math.abs(Math.sin(p.turn)), w = (p.w ?? a.size[0]) * p.k, h = (p.h ?? a.size[1]) * p.k, hx = (w * c + h * q) / 2 - 0.25, hy = (w * q + h * c) / 2 - 0.25;
  for (let y = Math.max(0, Math.floor(p.y - hy)); y <= Math.min(s.h - 1, Math.floor(p.y + hy)); y++) for (let x = Math.max(0, Math.floor(p.x - hx)); x <= Math.min(s.w - 1, Math.floor(p.x + hx)); x++) {
    // Something standing at an angle leaves the corners free
    if (c > 0.2 && q > 0.2) { const u = x + 0.5 - p.x, v = y + 0.5 - p.y, cos = Math.cos(p.turn), sin = Math.sin(p.turn); if (Math.abs(u * cos + v * sin) > w / 2 + 0.25 || Math.abs(v * cos - u * sin) > h / 2 + 0.25) continue; }
    each(cellOf(s, x, y));
  }
};

/** Squares with floor or firm ground: 1 where someone can stand, 2 where something is in the way, 3 where they have to climb. */
function ground(s: Scene): Uint8Array {
  const free = new Uint8Array(s.w * s.h);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const i = cellOf(s, x, y);
    if (s.cells[i]) free[i] = 1;
    else if (s.terrain && (!s.cave || s.cave.inside[i])) { const l = lieAt(s.terrain, x + 0.5, y + 0.5); free[i] = (l.deep >= 0 && l.ford < 0.6) || s.hulls.some((h) => h.shape.d(x + 0.5, y + 0.5) < 0.3) || towerAt(s, x + 0.5, y + 0.5) ? 0 : l.crag < 0.5 ? 1 : 3; }
  }
  for (const p of s.props) covers(s, p, (i) => { if (free[i] === 1) free[i] = 2; });
  return free;
}
export const standing = (s: Scene): Uint8Array => ground(s).map((v, i) => (v === 1 && !s.slants[i] ? 1 : 0));
/** Where people can get to, crags included. */
export const passable = (s: Scene): Uint8Array => ground(s).map((v) => (v === 1 || v === 3 ? 1 : 0));

const shut = (e: number) => e === EDGE.wall || e === EDGE.window || e === EDGE.hull || e === EDGE.low || e === EDGE.slant || e === EDGE.drawn;
const around = (s: Scene, i: number): [x: number, y: number, at: number, vertical: boolean][] => {
  const a = i % s.w, b = Math.floor(i / s.w);
  return ([[a, b - 1, northOf(s, a, b), false], [a, b + 1, northOf(s, a, b + 1), false], [a - 1, b, northOf(s, a, b), true], [a + 1, b, northOf(s, a + 1, b), true]] as [number, number, number, boolean][]).filter(([x, y]) => x >= 0 && y >= 0 && x < s.w && y < s.h);
};

/** Whatever keeps a room from being entered is taken out of the way: furniture first, and a wall only if there is no other choice. */
export function openWays(s: Scene): Scene {
  if (!s.rooms.length) return s;
  const out: Scene = { ...s, props: [...s.props], cells: s.cells.slice(), north: s.north.slice(), west: s.west.slice() }, land = ground(out);
  // Plating and vacuum can be cut through if it comes to that; water and cliffs stay what they are
  const solid = (i: number) => !out.terrain || out.hulls.some((h) => h.shape.d((i % s.w) + 0.5, Math.floor(i / s.w) + 0.5) < 0.6);
  const joined = new Uint8Array(land.length);
  const flood = (from: number, into: Uint8Array) => { const q = [from]; into[from] = 1; for (let k = 0; k < q.length; k++) for (const [x, y, e, v] of around(out, q[k])) { const j = cellOf(out, x, y); if ((land[j] === 1 || land[j] === 3) && !into[j] && !shut((v ? out.west : out.north)[e])) { into[j] = 1; q.push(j); } } return q.length; };
  // The largest piece that hangs together is where everyone has to be able to get to
  const seen = new Uint8Array(land.length);
  let best = -1, most = 0;
  for (let i = 0; i < land.length; i++) if (land[i] === 1 && !seen[i]) { const n = flood(i, seen); if (n > most) [most, best] = [n, i]; }
  if (best < 0) return s;
  flood(best, joined);
  for (const r of out.rooms) {
    const mine: number[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (out.cells[cellOf(out, x, y)] === r.id) mine.push(cellOf(out, x, y));
    if (!mine.length || mine.some((i) => joined[i])) continue;
    // The cheapest way from the room to the rest
    const cost = new Float32Array(land.length).fill(Infinity), from = new Int32Array(land.length).fill(-1), start = mine.find((i) => land[i] === 1) ?? mine[Math.floor(mine.length / 2)], open = new Set([start]);
    cost[start] = 0;
    let end = -1;
    while (open.size) {
      let i = -1;
      for (const o of open) if (i < 0 || cost[o] < cost[i]) i = o;
      open.delete(i);
      if (joined[i]) { end = i; break; }
      for (const [x, y, e, v] of around(out, i)) { const j = cellOf(out, x, y); if (!land[j] && out.cave) continue; const c = cost[i] + (land[j] === 2 ? 6 : land[j] ? 1 : solid(j) ? 25 : 40) + (shut((v ? out.west : out.north)[e]) ? 60 : 0); if (c < cost[j]) { cost[j] = c; from[j] = i; open.add(j); } }
    }
    if (end < 0) continue;
    const way = new Set<number>(), cut = new Set<number>();
    for (let i = end; i >= 0; i = from[i]) { way.add(i); if (!land[i] && solid(i)) cut.add(i); }
    for (const i of cut) {
      out.cells[i] = r.id;
      for (const [x, y, e, v] of around(out, i)) (v ? out.west : out.north)[e] = way.has(cellOf(out, x, y)) ? EDGE.open : EDGE.wall;
    }
    for (let i = end; i >= 0; i = from[i]) {
      const j = from[i];
      if (j < 0) break;
      const w = around(out, i).find(([x, y]) => cellOf(out, x, y) === j)!, edges = w[3] ? out.west : out.north;
      if (shut(edges[w[2]])) edges[w[2]] = out.look.wear > 0.75 ? EDGE.gap : EDGE.door;
    }
    out.props = out.props.filter((p) => { let hit = false; covers(out, p, (i) => { if (way.has(i)) hit = true; }); return !hit; });
    land.set(ground(out));
    joined.fill(0);
    flood(best, joined);
  }
  return out;
}

/** How many steps each square is from one of them, through open doors and gaps; -1 where nobody gets. */
export function walk(s: Scene, free: Uint8Array, x: number, y: number): Int16Array {
  const far = new Int16Array(s.w * s.h).fill(-1), queue = [cellOf(s, x, y)];
  far[queue[0]] = 0;
  for (let k = 0; k < queue.length; k++) for (const [u, v, e, up] of around(s, queue[k])) {
    const j = cellOf(s, u, v);
    if (free[j] && far[j] < 0 && !shut((up ? s.west : s.north)[e])) { far[j] = far[queue[k]] + 1; queue.push(j); }
  }
  return far;
}

/** Adds cover or wreckage to a finished map, and says where each side begins. */
export function stage(s: Scene, state: State, others?: { name: string; note: string }): Scene {
  const rng = new PRNG(`${s.seed}|${state}`), free = standing(s);
  let out: Scene = { ...s, props: [...s.props], spots: [...s.spots] };
  // Doors and the squares before them stay clear
  const near = (x: number, y: number) => [s.north[northOf(s, x, y)], s.north[northOf(s, x, y + 1)], s.west[northOf(s, x, y)], s.west[northOf(s, x + 1, y)]].some((e) => e === EDGE.door || e === EDGE.gap);
  const open: [number, number][] = [];
  for (let y = 1; y < s.h - 1; y++) for (let x = 1; x < s.w - 1; x++) if (free[cellOf(s, x, y)] && !near(x, y)) open.push([x, y]);
  if (state !== 'quiet' && open.length && (s.terrain || s.rooms.length)) {
    const lone = ([x, y]: [number, number]) => { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!free[cellOf(s, x + a, y + b)] || near(x + a, y + b)) return false; return true; };
    const wide = rng.shuffle(open.filter(lone));
    const n = Math.round(Math.sqrt(open.length) * 0.5);
    for (const [x, y] of wide.slice(0, n)) { out.props.push({ kind: rng.pick(s.terrain && !s.cells[cellOf(s, x, y)] ? ['sandbags', 'barricade', 'sandbags', 'crate'] : ['barricade', 'crate', 'barricade', 'locker']), x: x + 0.5, y: y + 0.5, turn: rng.pick([0, Math.PI / 2]) + rng.range(-0.12, 0.12), k: 0.95, seed: rng.int(0, 9999) }); free[cellOf(s, x, y)] = 0; }
    if (state === 'fought') for (const [x, y] of rng.shuffle([...open]).slice(0, Math.round(Math.sqrt(open.length) * 1.7))) out.props.push({ kind: rng.pick(['scorch', 'blood', 'scrap', 'scorch', 'rubble', 'blood']), x: x + rng.range(0.2, 0.8), y: y + rng.range(0.2, 0.8), turn: rng.range(0, 6.28), k: rng.range(0.6, 1.1), seed: rng.int(0, 9999) });
  }
  out = openWays(out);
  // Lamps go with the things they belonged to
  const lit = new Set(out.props.map((p) => `${p.kind}|${p.x}|${p.y}`));
  out.lamps = out.lamps.filter((l) => !l.kind || lit.has(`${l.kind}|${l.x}|${l.y}`));
  if (!out.spots.length && open.length) {
    // Bare country still has places worth a name
    const [x, y] = rng.pick(open);
    out.spots.push({ name: 'Open ground', note: 'No cover for some way around', x: x + 0.5, y: y + 0.5 });
    if (s.terrain) {
      let top = 0.55, at: [number, number] | null = null;
      for (let b = 2; b < s.h - 2; b++) for (let a = 2; a < s.w - 2; a++) { const h = lieAt(s.terrain, a + 0.5, b + 0.5).crag; if (h > top) [top, at] = [h, [a, b]]; }
      if (at) out.spots.push({ name: 'High ground', note: 'A climb, and a view of everything below', x: at[0] + 0.5, y: at[1] + 0.5 });
    }
  }
  if (others) {
    const stand = standing(out), free = passable(out);
    open.splice(0, open.length, ...open.filter(([x, y]) => stand[cellOf(s, x, y)]));
    // One side at the largest open edge, the other as far off as the way through allows
    const at = open.length ? open.reduce((a, b) => (Math.min(a[0], s.w - a[0], a[1], s.h - a[1]) <= Math.min(b[0], s.w - b[0], b[1], s.h - b[1]) ? a : b)) : null;
    let here = at, far = at ? walk(out, free, ...at) : null;
    if (far && far.filter((v) => v >= 0).length < open.length * 0.4) {
      // That corner is cut off from the rest, so start somewhere better connected
      for (const o of rng.shuffle([...open]).slice(0, 12)) { const f = walk(out, free, ...o); if (f.filter((v) => v >= 0).length > far.filter((v) => v >= 0).length) { far = f; here = o; } }
    }
    if (here && far) {
      const reach = open.filter(([x, y]) => far![cellOf(s, x, y)] >= 0), end = reach.reduce((a, b) => (far![cellOf(s, ...a)] >= far![cellOf(s, ...b)] ? a : b), here);
      out.spots.unshift({ name: 'Party starts here', note: 'The way in', x: here[0] + 0.5, y: here[1] + 0.5 }, { name: others.name, note: others.note, x: end[0] + 0.5, y: end[1] + 0.5 });
    } else out.spots.unshift({ name: 'Party starts here', note: 'Off the edge of the map', x: 2, y: s.h - 2 }, { name: others.name, note: others.note, x: s.w - 2, y: 2 });
  }
  return out;
}

/** Whether people can get everywhere: rooms nobody can reach, and how much of the open ground hangs together. */
export function reach(s: Scene): { lost: Room[]; whole: number } {
  const free = passable(s), near = new Int32Array(free.length), sizes = [0];
  for (let i = 0; i < free.length; i++) {
    if (!free[i] || near[i]) continue;
    const id = sizes.length;
    let n = 0;
    walk(s, free, i % s.w, Math.floor(i / s.w)).forEach((v, j) => { if (v >= 0) { near[j] = id; n++; } });
    sizes.push(n);
  }
  const all = sizes.reduce((a, b) => a + b, 0), most = sizes.indexOf(Math.max(...sizes)), rooms = s.rooms.map(() => [0, 0]);
  for (let i = 0; i < free.length; i++) if (s.cells[i] && free[i]) rooms[s.cells[i] - 1][near[i] === most ? 0 : 1]++;
  return { lost: s.rooms.filter((_, i) => rooms[i][1] > 0 && !rooms[i][0]), whole: all ? sizes[most] / all : 1 };
}
