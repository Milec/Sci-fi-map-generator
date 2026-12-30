import { hashString } from '../sim/prng';
import { ASSETS } from './assets';
import { nature } from './nature';
import { outline, type Line } from './outline';
import { fromPicture, lying, outside, shipAt, type OwnHull, type Piece, type ShipPlan } from './own';
import { cellOf, EDGE, type Scene } from './scene';
import { airOf, lookOf, terrainOf, urban, wallsOf, type Setting } from './setting';
import { Site } from './site';
import { rgb } from './tile';
import { hemIn } from './vessels';

/** How hard it came down. */
export type Damage = 'light' | 'heavy' | 'broken';
export const DAMAGES: Record<Damage, string> = { light: 'Mostly whole', heavy: 'Torn open', broken: 'Broken in two' };

const crosses = ([a, b, c, d]: Line, x0: number, y0: number, x1: number, y1: number) => {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return side(a, b, c, d, x0, y0) > 0 !== side(a, b, c, d, x1, y1) > 0 && side(x0, y0, x1, y1, a, b) > 0 !== side(x0, y0, x1, y1, c, d) > 0;
};
/** Which steps from square to square a wall is in the way of, as [square, vertical]. */
function blocked(w: number, h: number, lines: OwnHull['lines'], each: (x: number, y: number, vertical: boolean) => void) {
  for (const { kind, line } of lines) {
    if (kind === 'door') continue;
    const x0 = Math.max(0, Math.floor(Math.min(line[0], line[2]) - 1)), x1 = Math.min(w - 1, Math.ceil(Math.max(line[0], line[2]) + 1)), y0 = Math.max(0, Math.floor(Math.min(line[1], line[3]) - 1)), y1 = Math.min(h - 1, Math.ceil(Math.max(line[1], line[3]) + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x && crosses(line, x - 0.5, y + 0.5, x + 0.5, y + 0.5)) each(x, y, true);
      if (y && crosses(line, x + 0.5, y - 0.5, x + 0.5, y + 0.5)) each(x, y, false);
    }
  }
}

/** The players' own ship where it came down, on the same grid as in its own map so that everything aboard stays where it was. */
export function crashOwn(set: Setting, plan: ShipPlan, how: Damage): Scene {
  const city = urban(set), sky = set.land!.biome === 'GasGiant' || set.land!.biome === 'IceGiant', damage: Damage = sky && how === 'broken' ? 'heavy' : how;
  const plate = rgb(plan.plate), look = { ...lookOf({ ...set, wear: damage === 'light' ? 0.6 : 0.95 }), metal: plate }, { long, wide } = lying(plan);
  const gap = damage === 'broken' ? 3 : 0, x0 = 4, w = x0 + long + gap + 13, h = Math.max(city ? 44 : 30, wide + (city ? 28 : 16)), s = new Site(w, h, `${set.seed}|${plan.id}`, look), { rng } = s, y0 = Math.floor((h - wide) / 2) + rng.int(-1, 1), mid = y0 + wide / 2, tail = x0 + long + gap;
  s.fitted = true;

  const cut = Math.round(long * rng.range(0.5, 0.64)), slip = rng.pick([-2, -1, 1, 2]);
  const pieces: Piece[] = gap ? [{ from: [1, 0, -x0, 0, 1, -y0], a: 0, b: cut }, { from: [1, 0, -x0 - gap, 0, 1, -y0 - slip], a: cut, b: long }] : [{ from: [1, 0, -x0, 0, 1, -y0], a: 0, b: long }];
  const own: OwnHull = { plan, seed: hashString(set.seed) % 9973, pieces, holes: [], worn: damage === 'light' ? 0.35 : 0.8, plate, lines: [] };

  // ---- what its map says about walls, in squares of the ship
  const turned = (x: number, y: number) => fromPicture(plan, x, y), given = plan.walls.map(({ kind, line }) => ({ kind, line: [...turned(line[0], line[1]), ...turned(line[2], line[3])] as Line }));
  const inner = new Uint8Array(long * wide), depth = new Float32Array(long * wide);
  for (let y = 0; y < wide; y++) for (let x = 0; x < long; x++) { const d = outsideLying(plan, x + 0.5, y + 0.5); depth[y * long + x] = -d; if (d < -0.15) inner[y * long + x] = 1; }
  const north = new Uint8Array(long * wide), west = new Uint8Array(long * wide);
  blocked(long, wide, given, (x, y, vertical) => { (vertical ? west : north)[y * long + x] = 1; });
  // The largest part of the deck that can be walked through is where the hull has to give way
  const part = new Int32Array(long * wide), sizes = [0];
  for (let i = 0; i < inner.length; i++) if (inner[i] && !part[i]) {
    const id = sizes.length, queue = [i];
    part[i] = id;
    for (let k = 0; k < queue.length; k++) { const j = queue[k], x = j % long; for (const [o, ok] of [[j - 1, x > 0 && !west[j]], [j + 1, x < long - 1 && !west[j + 1]], [j - long, j >= long && !north[j]], [j + long, j + long < inner.length && !north[j + long]]] as const) if (ok && inner[o] && !part[o]) { part[o] = id; queue.push(o); } }
    sizes.push(queue.length);
  }
  const main = (from: number, to: number) => { const n = new Map<number, number>(); for (let i = 0; i < inner.length; i++) if (part[i] && i % long >= from && i % long < to) n.set(part[i], (n.get(part[i]) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; };
  /** Ways out through the holes, on the map: from the middle of each, straight away from the ship */
  const ways: Line[] = [];
  const tear = (from: number, to: number, r: number) => {
    const id = main(from, to), at: [number, number, number][] = [];
    for (let y = 0; y < wide; y++) for (let x = Math.ceil(from); x < to; x++) if (part[y * long + x] === id && id) at.push([x + 0.5, y + 0.5, depth[y * long + x]]);
    if (!at.length) return;
    const least = Math.min(...at.map((p) => p[2])), [x, y, d] = rng.pick(at.filter((p) => p[2] < least + 0.9 && own.holes.every((o) => Math.hypot(o.x - p[0], o.y - p[1]) > 6)).concat(at.filter((p) => p[2] === least).slice(0, 1)));
    // Toward the nearest side, far enough to let someone through
    let best = [x, y], far = Infinity;
    for (let a = 0; a < 6.28; a += 0.2) for (let q = 0; q < d + 1.5; q += 0.25) { const u = x + Math.cos(a) * q, v = y + Math.sin(a) * q; if (outsideLying(plan, u, v) > 0) { if (q < far) { far = q; best = [u, v]; } break; } }
    const hole = { x: (x + best[0]) / 2, y: (y + best[1]) / 2, r: Math.max(r, Math.min(d, far) / 2 + 1.15) }, away = Math.hypot(best[0] - x, best[1] - y) || 1, p = pieces.find((q) => hole.x >= q.a && hole.x < q.b) ?? pieces[0], [u, v] = [x - p.from[2], y - p.from[5]];
    own.holes.push(hole);
    ways.push([u, v, u + ((best[0] - x) / away) * (far + 5), v + ((best[1] - y) / away) * (far + 5)]);
  };
  if (damage === 'broken') { tear(0, cut - 2, 1.4); tear(cut + 2, long, 1.3); } else { tear(long * 0.3, long, damage === 'light' ? 1.2 : 1.9); if (damage === 'heavy') { tear(0, long * 0.45, 1.5); if (long > 22) tear(long * 0.55, long, 1.5); } }

  // ---- the ground
  const t = terrainOf({ ...set, land: { ...set.land!, wet: (set.land!.wet ?? 1) * 0.7 } }, hashString(set.seed));
  t.tracks.push({ points: [[x0 + long * 0.45, mid], [tail - 2, mid + rng.range(-1, 1)], [w + 4, mid + rng.range(-5, 5)]], width: Math.max(4, Math.min(13, wide * 0.72)), kind: 'trench' });
  t.flats.push([x0 + long / 2, mid, long / 2 + 3, wide / 2 + 3], [tail + 6, mid, 8, 5]);
  t.scorch.push({ x: x0 + long * 0.75, y: mid, r: wide * 0.6 + 2 }, { x: tail + 5, y: mid + 2, r: 4 }, { x: x0 + 1, y: mid - 3, r: 4 });
  const cx = tail + rng.range(2, 6), cy = mid > h / 2 ? rng.int(5, 7) : rng.int(h - 8, h - 6), gear = damage !== 'light' && !city;
  if (gear) t.flats.push([cx, cy, 3.5, 2.5]);
  s.terrain = t;

  // ---- decks, and the walls that are left
  const over = (x: number, y: number) => shipAt(own, x, y).d;
  pieces.forEach((p, i) => {
    const box = { x: x0 + p.a + (i ? gap : 0), y: y0 + (i ? slip : 0), w: p.b - p.a, h: wide }, id = i + 1;
    s.rooms.push({ id, name: '', note: '', kind: 'deck', floor: 'none', open: 'none', ...box });
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const f = shipAt(own, x + 0.5, y + 0.5); if (f.d < -0.12) s.cells[cellOf(s, x, y)] = f.piece + 1; }
  const left = (x: number, y: number) => { const f = shipAt(own, x, y); return f.torn < -0.12 && f.hull < 0.7; };
  if (given.length) for (const { kind, line } of given) pieces.forEach((p, k) => {
    const [dx, dy] = [-p.from[2], -p.from[5]], [a, b, c, d] = [line[0] + dx, line[1] + dy, line[2] + dx, line[3] + dy], n = kind === 'door' ? 1 : Math.max(1, Math.ceil(Math.hypot(c - a, d - b) * 3)), at = (i: number): [number, number] => [a + ((c - a) * i) / n, b + ((d - b) * i) / n];
    const holds = (i: number) => { const [x1, y1] = at(i), [x2, y2] = at(i + 1), x = (x1 + x2) / 2, y = (y1 + y2) / 2, f = left(x, y); return f && shipAt(own, x, y).piece === k; };
    for (let i = 0, from = -1; i <= n; i++) { const on = i < n && holds(i); if (on && from < 0) from = i; if (!on && from >= 0) { if (kind !== 'door' || damage === 'light' || rng.chance(0.75)) own.lines.push({ kind, line: [...at(from), ...at(i)] }); from = -1; } }
  });
  // A bare picture says nothing about its walls, but its hull is one
  else own.lines.push(...outline(w, h, (x, y) => -over(x, y) - 0.2 || -1e-6, 0.12, 1).filter(([a, b, c, d]) => shipAt(own, (a + c) / 2, (b + d) / 2).torn < -0.45).map((line) => ({ kind: 'wall' as const, line })));
  blocked(w, h, own.lines, (x, y, vertical) => s.setEdge(x, y, vertical, EDGE.drawn));

  // ---- lamps that still burn
  for (const l of plan.lights) {
    if (!rng.chance(damage === 'light' ? 0.75 : 0.4)) continue;
    const [a, b] = turned(l.x, l.y), p = pieces.find((q) => a >= q.a && a < q.b);
    if (!p) continue;
    const x = a - p.from[2], y = b - p.from[5];
    if (over(x, y) < 0) s.lamps.push({ x, y, r: l.r, color: rgb(l.color), power: l.power });
  }

  // ---- what came loose
  const inWay = (x: number, y: number, r: number) => ways.some(([a, b, c, d]) => { const q = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(x - a - (c - a) * q, y - b - (d - b) * q) < r; });
  const place = (kind: string, x: number, y: number, k = 1) => { if (ASSETS[kind].cover > 0 && inWay(x, y, 1.3) ) return; if (x > 0.5 && y > 0.5 && x < w - 0.5 && y < h - 0.5) s.prop(kind, x, y, rng.range(0, 6.28), { k }); };
  for (const o of own.holes) {
    const p = pieces.find((q) => o.x >= q.a && o.x < q.b) ?? pieces[0], x = o.x - p.from[2], y = o.y - p.from[5], out = Math.sign(y - mid) || 1;
    for (let i = 0; i < (damage === 'light' ? 3 : 7); i++) place(rng.pick(['scrap', 'hullplate', 'scrap', 'rubble']), x + rng.range(-o.r - 1, o.r + 1), y + out * rng.range(0.4, o.r + 2.2), rng.range(0.5, 1));
    if (damage !== 'light') place('fire', x + rng.range(-o.r, o.r), y + out * rng.range(0.8, 1.8), rng.range(0.7, 1.1));
    s.mark(own.holes[0] === o ? 'Breach' : 'Torn hull', own.holes[0] === o ? 'Wide enough to climb through' : 'Open to the weather', x, y);
  }
  const loose = damage === 'light' ? 9 : 26;
  for (let i = 0; i < loose; i++) { const x = rng.range(tail - 1, w - 1), y = mid + (rng.next() - 0.5) * (wide * 0.5 + (x - tail) * 0.8); if (over(x, y) > 0.7) place(rng.pick(['hullplate', 'hullplate', 'scrap', 'scrap', 'crate', 'fire']), x, y, rng.range(0.6, 1.3)); }
  if (gap) { for (let i = 0; i < 12; i++) place(rng.pick(['hullplate', 'scrap', 'scrap', 'fire']), x0 + cut + gap / 2 + rng.range(-1.6, 1.6), mid + rng.range(-wide / 2, wide / 2), rng.range(0.6, 1.1)); s.mark('Broken back', 'It came apart here, and both halves lie open', x0 + cut + gap / 2, mid); }
  // Aboard, everything that was not bolted down
  const aboard = Array.from({ length: w * h }, (_, i) => i).filter((i) => s.cells[i]);
  for (let i = 0; i < Math.round(aboard.length * (damage === 'light' ? 0.015 : 0.05)); i++) { const c = rng.pick(aboard); place(rng.pick(damage === 'light' ? ['scrap'] : ['scrap', 'scorch', 'scrap', 'scorch']), (c % w) + rng.range(0.2, 0.8), Math.floor(c / w) + rng.range(0.2, 0.8), rng.range(0.5, 0.95)); }
  if (gear) { for (const [k, a, b] of [['lifepod', 0, 0], ['crate', 2.2, 0.8], ['crate', 1.9, -0.7], ['barrel', -1.9, 1]] as const) place(k, cx + a, cy + b); s.mark('Thrown clear', 'An empty life pod, and cargo that may still be good', cx, cy); }
  s.mark(plan.name, damage === 'light' ? 'Down in one piece, more or less' : damage === 'heavy' ? 'She will not fly again soon' : 'The bow half', x0 + long * 0.22, mid);

  if (city) hemIn(set, s, (x, y1, n, deep) => {
    for (let y = y1; y < y1 + deep; y++) for (let u = Math.max(0, x); u < Math.min(w, x + n); u++) if (over(u + 0.5, y + 0.5) < 1.6 || (u > tail - 6 && Math.abs(y + 0.5 - mid) < 5 + (u - tail) * 0.12)) return false;
    return true;
  });
  nature(s, 1, (x, y) => over(x, y) > 1.5 && !inWay(x, y, 1.6) && !s.towers.some((q) => x > q.x - 0.5 && y > q.y - 0.5 && x < q.x + q.w + 0.5 && y < q.y + q.h + 0.5) && (!gear || Math.hypot(x - cx, y - cy) > 4));
  return s.finish({ title: set.title, about: set.about, walls: wallsOf(set), air: airOf(set), facts: [...set.facts, ['Ship', plan.name], ['Condition', DAMAGES[damage]]], own });
}
const outsideLying = (plan: ShipPlan, x: number, y: number) => { const { w, h, bow } = plan; return outside(plan, bow === 3 ? x : bow === 1 ? w - x : bow === 0 ? w - y : y, bow === 3 ? y : bow === 1 ? h - y : bow === 0 ? x : h - x); };
