import { frameOf } from '../sim/focus';
import { shortNationName } from '../sim/narrative';
import { arcsOf, LANE_TIERS, quickestFrom, routesIn, tierIn, peopleIn } from '../sim/roads';
import { DEFAULT_TRAVEL } from '../sim/routing';
import type { GalaxyData, HistorySnapshot, Hyperlane, LaneTier, StarSystem, Vec2 } from '../types/galaxy';
import { contourLoops, type EmpireBorderGeometry, pointInEvenOddLoops } from './empireBorders';

/**
 * The atlas view: settled space in nested regions, from the core worlds out to the rim. A region is
 * not a fixed ring. It follows how quickly a system can reach the galaxy's great markets, so regions
 * bulge along main roads, and it grows as nations settle, build, and lose land.
 */

export interface Band {
  label: string;
  fill: string;
  line: string;
  dot: string;
}

export const BANDS: Band[] = [
  { label: 'Deep Core', fill: '#bfc3d6', line: '#e2e5f2', dot: '#f43f5e' },
  { label: 'Core Worlds', fill: '#d6ad4c', line: '#f7c948', dot: '#fcc419' },
  { label: 'Inner Colonies', fill: '#8c70b2', line: '#b79be0', dot: '#d5a6ee' },
  { label: 'Inner Rim', fill: '#b8734a', line: '#f0a273', dot: '#ffa270' },
  { label: 'Midlands', fill: '#3b83a5', line: '#7cc7e8', dot: '#93d5f7' },
  { label: 'Far Reaches', fill: '#87386f', line: '#e87fc0', dot: '#fb7fb9' },
  { label: 'Outer Rim', fill: '#34538f', line: '#7f9fe6', dot: '#93aaf2' },
];
export const REALM = { fill: '#7f1029', line: '#fb3b62', dot: '#ff2f5e' };
/** Share of settled systems inside the outer edge of each region after the Deep Core */
const EDGES = [0.07, 0.18, 0.33, 0.51, 0.73];

export interface RegionMap {
  bands: { band: number; loops: Vec2[][] }[];
  /** Region of each settled system; systems beyond the rim are absent */
  bandOf: Map<string, number>;
  realmOf: Set<string>;
  realms: { empireId: string; name: string; loops: Vec2[][]; at: Vec2 }[];
  labels: { text: string; x: number; y: number }[];
  /** Unnamed lanes, joined into long lines where they run on */
  roads: { tier: LaneTier; points: Vec2[] }[];
  /** Named roads, longest first; only the first few are numbered */
  routes: { name: string; number: number | null; paths: Vec2[][]; badge: Vec2 }[];
  /** Systems from the most to the least worth naming */
  worlds: { sys: StarSystem; weight: number }[];
}

export const NUMBERED_ROUTES = 6;
const GRID = 132;

export interface MapGrid {
  /** Side of a square in map units and in light-years */
  step: number;
  ly: number;
  /** Squares from the centre to the edge */
  half: number;
}

export function gridOf(g: Pick<GalaxyData, 'radius' | 'travel'>): MapGrid {
  const radiusLy = (g.travel ?? DEFAULT_TRAVEL).radiusLy;
  const rough = radiusLy / 10;
  const power = 10 ** Math.floor(Math.log10(rough));
  const ly = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough * 0.8)!;
  const step = (ly / radiusLy) * g.radius;
  return { step, ly, half: Math.ceil((g.radius * 1.06) / step) };
}

export const columnName = (i: number): string => (i >= 26 ? columnName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

/** Grid square of a point, such as K9. */
export function gridRef(g: Pick<GalaxyData, 'radius' | 'travel'>, at: Vec2): string {
  const { step, half } = gridOf(g);
  const cell = (v: number) => Math.max(0, Math.min(half * 2 - 1, Math.floor(v / step) + half));
  return `${columnName(cell(at.x))}${cell(at.y) + 1}`;
}

/** Joins lanes of one class end to end, always taking the straightest way on. */
function chain(lanes: Hyperlane[], at: Map<string, StarSystem>): Vec2[][] {
  const next = new Map<string, Hyperlane[]>();
  for (const l of lanes) for (const id of [l.from, l.to]) next.set(id, [...(next.get(id) ?? []), l]);
  const used = new Set<Hyperlane>();
  const walk = (ids: string[]) => {
    for (;;) {
      const [prev, end] = [at.get(ids[ids.length - 2])!, at.get(ids[ids.length - 1])!];
      let best: { lane: Hyperlane; to: string } | null = null;
      let turn = 0.2;
      for (const lane of next.get(end.id) ?? []) {
        if (used.has(lane)) continue;
        const to = lane.from === end.id ? lane.to : lane.from;
        const n = at.get(to)!;
        const [ax, ay, bx, by] = [end.x - prev.x, end.y - prev.y, n.x - end.x, n.y - end.y];
        const straight = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
        if (straight > turn) [best, turn] = [{ lane, to }, straight];
      }
      if (!best) return ids;
      used.add(best.lane);
      ids.push(best.to);
    }
  };
  const out: Vec2[][] = [];
  for (const l of lanes) {
    if (used.has(l)) continue;
    used.add(l);
    out.push(walk(walk([l.from, l.to]).reverse()).map((id) => at.get(id)!));
  }
  return out;
}

/** Curve through the points: for each step, two control points and the point reached. */
export function curve(p: Vec2[]): [Vec2, Vec2, Vec2][] {
  return p.slice(1).map((end, i) => {
    const [before, start, after] = [p[i - 1] ?? p[i], p[i], p[i + 2] ?? end];
    // Handles no longer than a third of the step, so uneven spacing cannot throw a loop
    const reach = Math.hypot(end.x - start.x, end.y - start.y) / 3;
    const handle = (from: Vec2, dx: number, dy: number, sign: number) => {
      const n = Math.hypot(dx, dy) || 1;
      return { x: from.x + (sign * dx * reach) / n, y: from.y + (sign * dy * reach) / n };
    };
    return [handle(start, end.x - before.x, end.y - before.y, 1), handle(end, after.x - start.x, after.y - start.y, -1), end];
  });
}

/** 0 for systems next to every great market, 1 for the hardest to reach, among settled systems. */
function remoteness(g: GalaxyData, lanes: Hyperlane[], settled: boolean[], weight: number[], year: number): number[] {
  const { systems } = g;
  const arcs = arcsOf(systems, lanes);
  const all = arcs.flat();
  const typical = all.reduce((n, a) => n + a.length, 0) / Math.max(1, all.length);
  const speed = new Map(lanes.map((l) => [l, LANE_TIERS[tierIn(l, year)].speed]));
  const access = new Float64Array(systems.length);
  const markets = weight.map((w, i) => ({ w, i })).filter((m) => m.w > 0).sort((a, b) => b.w - a.w).slice(0, 48);
  for (const m of markets) {
    const { time } = quickestFrom(m.i, arcs, (a) => ((a.length / typical) * (settled[a.to] ? 1 : 1.8)) / speed.get(a.lane)!);
    time.forEach((t, i) => (access[i] += m.w / Math.pow(2 + t, 1.3)));
  }
  const cores = g.cores ?? [{ x: 0, y: 0 }];
  const out = systems.map((s) => Math.min(...cores.map((c) => Math.hypot(s.x - c.x, s.y - c.y))));
  const rank = (values: ArrayLike<number>) => {
    const order = systems.map((_, i) => i).filter((i) => settled[i]).sort((a, b) => values[a] - values[b]);
    const r = new Array<number>(systems.length).fill(1);
    order.forEach((i, k) => (r[i] = k / Math.max(1, order.length - 1)));
    return r;
  };
  const near = rank(access);
  if (!cores.length) return systems.map((_, i) => 1 - near[i]);
  const far = rank(out);
  return systems.map((_, i) => 0.54 * far[i] + 0.46 * (1 - near[i]));
}

export function buildRegions(g: GalaxyData, year: number, snap: HistorySnapshot | null, borders: EmpireBorderGeometry[]): RegionMap {
  const live = year >= g.currentYear || !snap;
  const { systems } = g;
  const owner = (s: StarSystem) => (live ? s.empireId : snap.systemOwners[s.id] ?? null);
  const settled = systems.map((s) => owner(s) !== null);
  const total = (p?: Record<string, number>) => Object.values(p ?? {}).reduce((a, b) => a + b, 0);
  const now = systems.reduce((n, s) => n + peopleIn(s), 0);
  const scale = live || !now ? 1 : total(snap.empirePopulations) / now;
  const weight = systems.map((s, i) => (settled[i] ? 0.4 + peopleIn(s) * scale : 0));
  const at = new Map(systems.map((s) => [s.id, s]));
  const lanes = g.hyperlanes.filter((l) => at.has(l.from) && at.has(l.to));

  const map: RegionMap = { bands: [], bandOf: new Map(), realmOf: new Set(), realms: [], labels: [], roads: [], routes: [], worlds: [] };
  const far = remoteness(g, lanes, settled, weight, year);

  // A smooth surface over the galaxy: how remote each spot is, and whether anyone lives near it
  const frame = frameOf(g);
  const extent = frame.r * 1.2 + (g.focus ? g.radius * 0.06 : 0);
  const [left, top] = [frame.x - extent, frame.y - extent];
  const cell = (extent * 2) / (GRID - 1);
  const wide = g.radius * 0.19;
  const close = g.radius * 0.085;
  const value = new Float32Array(GRID * GRID);
  const near = new Float32Array(GRID * GRID);
  const cores = (g.cores ?? [{ x: 0, y: 0, clearanceRadius: g.radius * 0.12 }]).filter((c) => !g.focus || Math.hypot(c.x - frame.x, c.y - frame.y) < frame.r);
  const heart = (x: number, y: number) => Math.min(...cores.map((c) => Math.hypot(x - c.x, y - c.y) / Math.max(g.radius * 0.07, c.clearanceRadius * 0.8)));
  const home = systems.filter((_, i) => settled[i]);
  const reached = cores.some((c) => home.some((s) => Math.hypot(s.x - c.x, s.y - c.y) < g.radius * 0.3));
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const [x, y] = [left + gx * cell, top + gy * cell];
      let [sum, all, here, wild] = [0, 1e-6, 0, 0];
      systems.forEach((s, i) => {
        const d2 = (s.x - x) ** 2 + (s.y - y) ** 2;
        if (d2 < close * close) {
          const k = (1 - d2 / (close * close)) ** 2;
          if (settled[i]) here += k;
          else wild += k;
        }
        if (!settled[i] || d2 > wide * wide) return;
        const k = (1 - d2 / (wide * wide)) ** 3;
        sum += k * far[i];
        all += k;
      });
      const h = heart(x, y);
      const k = reached ? Math.max(0, 1.9 - h) * 3 : 0;
      value[gy * GRID + gx] = sum / (all + k);
      near[gy * GRID + gx] = Math.max(here - wild * 0.7 - 0.16, k > 0 ? 0.4 : -1);
    }
  }
  // Empty pockets inside settled space belong to it, unless there are unclaimed stars in them
  const outside = new Uint8Array(GRID * GRID);
  const queue = Array.from({ length: GRID * GRID }, (_, i) => i).filter((i) => i < GRID || i >= GRID * (GRID - 1) || i % GRID === 0 || i % GRID === GRID - 1);
  systems.forEach((s, i) => {
    if (!settled[i]) queue.push(Math.round((s.y - top) / cell) * GRID + Math.round((s.x - left) / cell));
  });
  while (queue.length) {
    const i = queue.pop()!;
    if (outside[i] || !(near[i] <= 0)) continue;
    outside[i] = 1;
    if (i % GRID > 0) queue.push(i - 1);
    if (i % GRID < GRID - 1) queue.push(i + 1);
    if (i >= GRID) queue.push(i - GRID);
    if (i < GRID * (GRID - 1)) queue.push(i + GRID);
  }
  near.forEach((n, i) => {
    if (n <= 0 && !outside[i]) near[i] = 0.25;
  });
  const sample = (field: Float32Array, p: Vec2) =>
    field[Math.max(0, Math.min(GRID - 1, Math.round((p.y - top) / cell))) * GRID + Math.max(0, Math.min(GRID - 1, Math.round((p.x - left) / cell)))];
  const inOrder = home.map((s) => sample(value, s)).sort((a, b) => a - b);
  const cuts = EDGES.map((q) => inOrder[Math.floor(q * inOrder.length)] ?? 0);
  const bandAt = (v: number) => 1 + cuts.filter((c) => v > c).length;
  for (const s of home) map.bandOf.set(s.id, bandAt(sample(value, s)));

  if (home.length) {
    for (let band = BANDS.length - 1; band >= 1; band--) {
      const cut = cuts[band - 1] ?? Infinity;
      // Whichever condition is closer to failing sets the edge
      const field = near.map((n, i) => (cut === Infinity ? n : Math.min(n, (cut - value[i]) * 6)));
      map.bands.push({ band, loops: contourLoops(field, GRID, cell, -extent).map((l) => l.map((p) => ({ x: p.x + frame.x, y: p.y + frame.y }))).filter((l) => spread(l) > frame.r * 0.07) });
    }
  }
  if (reached) {
    map.bands.push({
      band: 0,
      loops: cores.map((c) => {
        const r = Math.max(g.radius * 0.07, c.clearanceRadius * 0.8);
        return Array.from({ length: 40 }, (_, i) => ({ x: c.x + r * Math.cos((i * Math.PI) / 20), y: c.y + r * Math.sin((i * Math.PI) / 20) }));
      }),
    });
  }

  // Outlying powers with a character of their own get marked apart from the regions around them
  const land = new Map<string, StarSystem[]>();
  for (const s of home) land.set(owner(s)!, [...(land.get(owner(s)!) ?? []), s]);
  const apart = [...land]
    .map(([id, own]) => ({ id, own, out: own.reduce((n, s) => n + map.bandOf.get(s.id)!, 0) / own.length }))
    .filter((r) => r.own.length >= 4 && r.own.length <= home.length * 0.12 && r.out >= 4.4)
    .sort((a, b) => b.out + Math.min(20, b.own.length) * 0.05 - a.out - Math.min(20, a.own.length) * 0.05)
    .slice(0, 3);
  for (const { id, own } of apart) {
    const emp = g.empires.find((e) => e.id === id);
    const border = borders.find((b) => b.empireId === id && !b.coEmpireIds);
    if (!emp || !border?.labelPlacement) continue;
    for (const s of own) if (pointInEvenOddLoops(s, border.loops)) map.realmOf.add(s.id);
    map.realms.push({ empireId: id, name: `${shortNationName(emp.name)} Space`, loops: border.loops, at: border.labelPlacement });
  }

  // Region names go where their region is widest, leaning toward one side so they read as a list
  const taken: Vec2[] = [];
  for (let band = 0; band < BANDS.length; band++) {
    if (!map.bands.some((b) => b.band === band && b.loops.length)) continue;
    let best: Vec2 | null = band === 0 ? { x: cores[0].x, y: cores[0].y } : null;
    let score = 0;
    const inside = (gx: number, gy: number) => {
      if (gx < 0 || gy < 0 || gx >= GRID || gy >= GRID) return false;
      const i = gy * GRID + gx;
      return near[i] > 0 && bandAt(value[i]) === band && heart(left + gx * cell, top + gy * cell) > 1;
    };
    for (let gy = 1; band > 0 && gy < GRID; gy += 2) {
      for (let gx = 1; gx < GRID; gx += 2) {
        if (!inside(gx, gy)) continue;
        let room = 1;
        while (room < 9 && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].every(([dx, dy]) => inside(gx + dx * room, gy + dy * room))) room++;
        const p = { x: left + gx * cell, y: top + gy * cell };
        if (map.realms.some((r) => pointInEvenOddLoops(p, r.loops))) continue;
        if (taken.some((t) => Math.abs(t.x - p.x) < frame.r * 0.36 && Math.abs(t.y - p.y) < frame.r * 0.1)) continue;
        const lean = 1 + 0.25 * (-((p.x - frame.x) * 0.8 + (p.y - frame.y) * 0.6) / frame.r);
        if (Math.min(room, 5) * lean > score) [best, score] = [p, Math.min(room, 5) * lean];
      }
    }
    if (!best) continue;
    taken.push(best);
    map.labels.push({ text: BANDS[band].label, ...best });
  }

  const onRoute = new Set<string>();
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  routesIn(g, year).forEach(({ route, stretches }, i) => {
    const paths = stretches.map((ids) => ids.map((id) => at.get(id)).filter((s) => s !== undefined));
    stretches.forEach((ids) => ids.forEach((id, k) => k && onRoute.add(pair(ids[k - 1], id))));
    const main = [...paths].sort((a, b) => b.length - a.length)[0];
    const mid = Math.max(1, Math.floor(main.length / 2));
    map.routes.push({
      name: route.name,
      number: i < NUMBERED_ROUTES ? i + 1 : null,
      paths,
      badge: { x: (main[mid - 1].x + main[mid].x) / 2, y: (main[mid - 1].y + main[mid].y) / 2 },
    });
  });
  for (const tier of [1, 2, 3, 4] as LaneTier[]) {
    const some = lanes.filter((l) => tierIn(l, year) === tier && !onRoute.has(pair(l.from, l.to)));
    for (const points of tier === 1 ? some.map((l) => [at.get(l.from)!, at.get(l.to)!]) : chain(some, at)) map.roads.push({ tier, points });
  }

  const busy = new Map<string, number>();
  for (const l of lanes) for (const id of [l.from, l.to]) busy.set(id, Math.max(busy.get(id) ?? 0, tierIn(l, year)));
  const seats = new Set(live ? g.empires.filter((e) => e.status === 'Active').map((e) => e.capitalSystemId) : Object.values(snap.empireCapitals));
  map.worlds = systems
    .map((sys, i) => ({
      sys,
      weight: (settled[i] ? Math.sqrt(weight[i]) + 2.2 * (busy.get(sys.id) ?? 1) : 0.5) + (seats.has(sys.id) && settled[i] ? 14 : 0) + (sys.stations.length ? 1 : 0),
    }))
    .sort((a, b) => b.weight - a.weight);
  return map;
}

function spread(loop: Vec2[]): number {
  const xs = loop.map((p) => p.x);
  const ys = loop.map((p) => p.y);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}
