import type { FormationFrame, GalaxyConfig, GalaxyPreset, MapScope } from '../types/galaxy';
import { runGravitySimulation, sampleGravityField, type GravitySimulationResult, type SimulatedCoreOutput } from './gravity';
import { PRNG } from './prng';

/**
 * Shapes that gravity alone does not make, and maps of one part of a galaxy. Gravity still forms a
 * galaxy first; its stars, dust, and cores are then moved to where the chosen shape wants them.
 * Settings from before any of this existed pass straight through.
 */

type Point = { x: number; y: number };

/** Which galaxy gravity forms before it is given its final shape */
const BASE: Partial<Record<GalaxyPreset, GalaxyPreset>> = {
  satellites: 'spiral', irregular: 'elliptical', shattered: 'elliptical', 'twin-cores': 'spiral', 'tidal-tail': 'spiral', custom: 'elliptical',
};

/** Side of the square grid that a drawn shape is made of */
export const SHAPE_GRID = 24;
const SHAPE_CELLS = SHAPE_GRID * SHAPE_GRID;

export function encodeShape(cells: boolean[]): string {
  let text = '';
  for (let i = 0; i < SHAPE_CELLS; i += 4) text += [0, 1, 2, 3].reduce((n, b) => n * 2 + (cells[i + b] ? 1 : 0), 0).toString(16);
  return text;
}

/** The cells of a drawn shape; anything unreadable counts as nothing drawn. */
export function decodeShape(text: string | undefined): boolean[] {
  const ok = isShape(text);
  return Array.from({ length: SHAPE_CELLS }, (_, i) => ok && ((parseInt(text[i >> 2], 16) >> (3 - (i % 4))) & 1) === 1);
}

export const isShape = (text: unknown): text is string => typeof text === 'string' && new RegExp(`^[0-9a-f]{${SHAPE_CELLS / 4}}$`).test(text);

/** Fewer cells than this cannot hold a galaxy, so the drawing is ignored */
export const MIN_SHAPE_CELLS = 12;

/** What a new drawing starts from: a disk with a bite taken out of it */
export const STARTING_SHAPE = encodeShape(
  Array.from({ length: SHAPE_CELLS }, (_, i) => {
    const x = ((i % SHAPE_GRID) + 0.5) / SHAPE_GRID - 0.5;
    const y = (Math.floor(i / SHAPE_GRID) + 0.5) / SHAPE_GRID - 0.5;
    return Math.hypot(x, y) < 0.44 && Math.hypot(x - 0.36, y + 0.2) > 0.2;
  })
);

/** Smooth random hills between 0 and 1, about `size` units across. */
function hills(rng: PRNG, size: number) {
  const n = 64;
  const grid = Array.from({ length: n * n }, () => rng.next());
  const at = (x: number, y: number) => grid[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  return (x: number, y: number) => {
    const [gx, gy] = [x / size, y / size];
    const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
    const ease = (t: number) => t * t * (3 - 2 * t);
    const [fx, fy] = [ease(gx - ix), ease(gy - iy)];
    const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
    const low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
    return top * (1 - fy) + low * fy;
  };
}

/** Scatters `n` points where `weight` (0 to 1) is high, keeping them apart as far as the room allows. */
function scatter(rng: PRNG, n: number, reach: number, weight: (x: number, y: number) => number, taken: Point[] = []): Point[] {
  let room = 0;
  const probes = 4000;
  for (let i = 0; i < probes; i++) room += weight(rng.range(-reach, reach), rng.range(-reach, reach));
  let gap = 0.78 * Math.sqrt((Math.max(room / probes, 0.002) * 4 * reach * reach) / n);
  const points: Point[] = [];
  const all = taken.slice();
  let misses = 0;
  while (points.length < n) {
    const x = rng.range(-reach, reach);
    const y = rng.range(-reach, reach);
    if (rng.next() < weight(x, y) && all.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 > gap * gap)) {
      points.push({ x, y });
      all.push({ x, y });
      misses = 0;
    } else if (++misses > 900) {
      gap *= 0.9;
      misses = 0;
      // Nowhere at all to put the rest: the middle is better than waiting forever
      if (gap < 0.5) {
        points.push({ x: rng.range(-60, 60), y: rng.range(-60, 60) });
        gap = 1;
      }
    }
  }
  return points;
}

/** Sends each star to a place on the same side of the map, so that the replay flows instead of scrambling. */
function pairUp(stars: Point[], places: Point[]): Point[] {
  const strips = Math.max(1, Math.round(Math.sqrt(stars.length)));
  const order = (list: Point[]) => {
    const byX = list.map((_, i) => i).sort((a, b) => list[a].x - list[b].x);
    const size = Math.ceil(list.length / strips);
    return Array.from({ length: strips }, (_, k) => byX.slice(k * size, (k + 1) * size).sort((a, b) => list[a].y - list[b].y)).flat();
  };
  const [from, to] = [order(stars), order(places)];
  const out: Point[] = new Array(stars.length);
  from.forEach((i, k) => (out[i] = places[to[k]]));
  return out;
}

interface Layout {
  stars: Point[];
  dust: Point[];
  cores: SimulatedCoreOutput[];
}

/** Dust hangs around the stars of shapes that were not made by moving whole disks. */
const dustAround = (rng: PRNG, count: number, stars: Point[], spread: number): Point[] =>
  Array.from({ length: count }, () => {
    const s = rng.pick(stars);
    return { x: s.x + rng.range(-spread, spread), y: s.y + rng.range(-spread, spread) };
  });

/** Splits stars and dust among several shrunken copies of the galaxy that gravity made. */
function disks(rng: PRNG, sim: GravitySimulationResult, parts: { x: number; y: number; scale: number; share: number; turn: number; core?: boolean }[]): Layout {
  const total = parts.reduce((n, p) => n + p.share, 0);
  const place = <T extends Point>(list: T[]) => {
    const deck = list.map((_, i) => i);
    rng.shuffle(deck);
    const out: Point[] = new Array(list.length);
    let from = 0;
    let sum = 0;
    for (const part of parts) {
      sum += part.share;
      const to = Math.round((sum / total) * list.length);
      const [c, s] = [Math.cos(part.turn) * part.scale, Math.sin(part.turn) * part.scale];
      for (const i of deck.slice(from, to)) {
        const p = list[i];
        out[i] = { x: part.x + p.x * c - p.y * s, y: part.y + p.x * s + p.y * c };
      }
      from = to;
    }
    return out;
  };
  const cores = parts.filter((p) => p.core).map((p, i): SimulatedCoreOutput => ({
    ...sim.cores[0], x: p.x, y: p.y, radiusScale: Math.max(0.55, p.scale), clearanceRadius: sim.cores[0].clearanceRadius * p.scale,
    massRatio: i === 0 ? 1 : 0.8, isPrimary: i === 0,
  }));
  return { stars: place(sim.particles), dust: place(sim.dustClouds), cores };
}

function shaped(config: GalaxyConfig, sim: GravitySimulationResult, rng: PRNG): Layout | null {
  const R = sim.radius * 0.92;
  const n = sim.particles.length;
  const dustCount = sim.dustClouds.length;
  const spin = rng.range(0, Math.PI * 2);
  const at = (angle: number, r: number) => ({ x: Math.cos(spin + angle) * r, y: Math.sin(spin + angle) * r });
  const scattered = (weight: (x: number, y: number) => number): Layout => {
    const stars = pairUp(sim.particles, scatter(rng, n, R, (x, y) => (Math.hypot(x, y) > R ? 0 : weight(x, y))));
    return { stars, dust: dustAround(rng, dustCount, stars, 130), cores: [] };
  };

  switch (config.preset) {
    case 'satellites': {
      const small = rng.int(2, 3);
      return disks(rng, sim, [
        { ...at(Math.PI, R * 0.3), scale: 0.62, share: 0.74, turn: 0, core: true },
        ...Array.from({ length: small }, (_, i) => {
          const scale = rng.range(0.15, 0.19);
          return { ...at((i - (small - 1) / 2) * rng.range(0.75, 0.9), R * 0.8), scale, share: 0.26 / small, turn: rng.range(0, 6) };
        }),
      ]);
    }
    case 'twin-cores':
      return disks(rng, sim, [
        { ...at(0, R * 0.48), scale: 0.53, share: 0.52, turn: 0, core: true },
        { ...at(Math.PI, R * 0.48), scale: 0.51, share: 0.48, turn: spin, core: true },
      ]);
    case 'tidal-tail': {
      const head = { ...at(Math.PI, R * 0.48), scale: 0.48 };
      const bodySize = Math.round(n * 0.62);
      const body = disks(rng, sim, [{ ...head, share: 1, turn: 0, core: true }]);
      // The tail leaves the far side of the disk and curls around the empty half of the map
      const bend = rng.chance(0.5) ? 1 : -1;
      const spine = Array.from({ length: 60 }, (_, i) => {
        const t = i / 59;
        const r = R * (0.42 + 0.5 * Math.min(1, t * 1.6));
        return { ...at(Math.PI + bend * (0.95 + t * 2.7), r), width: 120 * (1 - t * 0.55) };
      });
      const tail = scatter(rng, n - bodySize, R, (x, y) =>
        Math.max(...spine.map((p) => 1 - Math.hypot(p.x - x, p.y - y) / p.width)) > 0 ? 1 : 0, body.stars.slice(0, bodySize));
      const stars = pairUp(sim.particles, [...body.stars.slice(0, bodySize), ...tail]);
      const far = Math.round(dustCount * 0.3);
      return { stars, dust: [...body.dust.slice(far), ...dustAround(rng, far, tail, 90)], cores: body.cores };
    }
    case 'irregular': {
      const clumps = Array.from({ length: rng.int(5, 7) }, () => ({ ...at(rng.range(0, 6.3), R * Math.sqrt(rng.next()) * 0.72), r: R * rng.range(0.2, 0.42) }));
      const rough = hills(rng, 210);
      return scattered((x, y) => {
        const near = Math.max(...clumps.map((c) => 1 - Math.hypot(x - c.x, y - c.y) / c.r));
        return Math.max(0, Math.min(1, (near + (rough(x + 5000, y + 5000) - 0.5) * 1.1) * 2));
      });
    }
    case 'shattered': {
      const isles: (Point & { r: number })[] = [];
      for (let tries = 0; isles.length < 8 && tries < 600; tries++) {
        const r = R * rng.range(0.17, 0.33);
        const p = at(rng.range(0, 6.3), (R - r * 0.8) * Math.sqrt(rng.next()));
        if (isles.every((o) => Math.hypot(o.x - p.x, o.y - p.y) > (o.r + r) * 0.98 + 190)) isles.push({ ...p, r });
      }
      const rough = hills(rng, 150);
      return scattered((x, y) => (isles.some((c) => Math.hypot(x - c.x, y - c.y) < c.r * (0.72 + rough(x + 5000, y + 5000) * 0.5)) ? 1 : 0));
    }
    case 'custom': {
      const cells = decodeShape(config.shape ?? STARTING_SHAPE);
      if (cells.filter(Boolean).length < MIN_SHAPE_CELLS) return null;
      const side = (2 * R) / SHAPE_GRID;
      const stars = pairUp(
        sim.particles,
        scatter(rng, n, R, (x, y) => (cells[Math.min(SHAPE_GRID - 1, Math.floor((y + R) / side)) * SHAPE_GRID + Math.min(SHAPE_GRID - 1, Math.floor((x + R) / side))] ? 1 : 0))
      );
      return { stars, dust: dustAround(rng, dustCount, stars, 110), cores: [] };
    }
    default:
      return null;
  }
}

/** How far across a map of each scope is, compared with the galaxy it is cut from */
const REACH: Record<Exclude<MapScope, 'galaxy'>, number> = { quadrant: 0.7, sector: 0.1 };

/** Cuts one part out of a galaxy and fills it with as many stars as the whole would have had. */
function sliced(scope: 'quadrant' | 'sector', whole: Layout, radius: number, rng: PRNG): Layout {
  const R = radius * 0.92;
  const n = whole.stars.length;
  const zoom = 1 / REACH[scope];

  /** How crowded the galaxy is at a point of it, where 1 is its average */
  const cell = 160;
  const crowd = new Map<string, number>();
  for (const s of whole.stars) {
    const key = `${Math.floor(s.x / cell)}|${Math.floor(s.y / cell)}`;
    crowd.set(key, (crowd.get(key) ?? 0) + 1);
  }
  const usual = n / Math.max(1, crowd.size);
  const crowded = (x: number, y: number) => {
    const [gx, gy] = [x / cell - 0.5, y / cell - 0.5];
    const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
    const [fx, fy] = [gx - ix, gy - iy];
    const get = (a: number, b: number) => (crowd.get(`${a}|${b}`) ?? 0) / usual;
    return (get(ix, iy) * (1 - fx) + get(ix + 1, iy) * fx) * (1 - fy) + (get(ix, iy + 1) * (1 - fx) + get(ix + 1, iy + 1) * fx) * fy;
  };

  if (scope === 'quadrant') {
    // The middle of the galaxy lies in one corner of the map
    const side = R * Math.SQRT2;
    const turns = [0, 1, 2, 3].map((k) => k * (Math.PI / 2) + Math.PI / 4);
    const held = (a: number) => whole.stars.filter((s) => Math.cos(Math.atan2(s.y, s.x) - a) > Math.SQRT1_2).length;
    const rich = turns.filter((a) => held(a) >= n * 0.18);
    const facing = rng.pick(rich.length ? rich : turns);
    const [ox, oy] = [-Math.cos(facing) * R, -Math.sin(facing) * R];
    const scale = side / R;
    const back = (x: number, y: number) => ({ x: (x - ox) / scale, y: (y - oy) / scale });
    const within = (p: Point) => Math.hypot(p.x, p.y) < R && Math.cos(Math.atan2(p.y, p.x) - facing) > Math.SQRT1_2;
    const cores = whole.cores
      .filter((c) => Math.hypot(c.x, c.y) < 1 || within(c))
      .map((c, i) => ({ ...c, x: ox + c.x * scale, y: oy + c.y * scale, isPrimary: i === 0, massRatio: i === 0 ? 1 : c.massRatio }));
    const clear = (x: number, y: number) => cores.every((c) => Math.hypot(x - c.x, y - c.y) > c.clearanceRadius);
    const stars = pairUp(whole.stars, scatter(rng, n, R, (x, y) => {
      const p = back(x, y);
      return within(p) && clear(x, y) ? Math.min(1, 0.06 + crowded(p.x, p.y) * 0.45) : 0;
    }));
    const dust = whole.dust.map((d) => {
      if (within(d)) return { x: ox + d.x * scale, y: oy + d.y * scale };
      const s = rng.pick(stars);
      return { x: s.x + rng.range(-140, 140), y: s.y + rng.range(-140, 140) };
    });
    return { stars, dust, cores };
  }

  // A sector is a ragged patch from somewhere between the middle and the edge
  const home = rng.pick(whole.stars.filter((s) => { const r = Math.hypot(s.x, s.y); return r > R * 0.35 && r < R * 0.85; }).concat(whole.stars[0]));
  const edge = hills(rng, 420);
  const thick = hills(rng, 260);
  const stars = pairUp(whole.stars, scatter(rng, n, R, (x, y) => {
    const r = Math.hypot(x, y) / R;
    if (r > 0.74 + edge(x + 5000, y + 5000) * 0.34) return 0;
    const lean = Math.min(1.4, 0.5 + crowded(home.x + x / zoom, home.y + y / zoom) * 0.4);
    return Math.max(0.04, Math.min(1, (thick(x + 9000, y + 9000) * 1.9 - 0.45) * lean));
  }));
  return { stars, dust: dustAround(rng, whole.dust.length, stars, 170), cores: [] };
}

/** Places the stars of a galaxy: gravity first, then whatever shape or part of it was asked for. */
export function layStars(config: GalaxyConfig): GravitySimulationResult {
  const base = BASE[config.preset];
  const scope = config.scope ?? 'galaxy';
  const sim = runGravitySimulation(base ? { ...config, preset: base } : config);
  if (!base && scope === 'galaxy') return sim;

  const rng = new PRNG(`${config.seed}:shape`);
  let layout: Layout = shaped(config, sim, rng) ?? { stars: sim.particles, dust: sim.dustClouds, cores: sim.cores };
  if (scope !== 'galaxy') layout = sliced(scope, layout, sim.radius, rng);

  const particles = sim.particles.map((p, i) => ({ ...p, x: layout.stars[i].x, y: layout.stars[i].y }));
  // Disks that were shrunk or laid over each other leave some stars too close to tell apart
  const gap = 46;
  for (let pass = 0; pass < 5; pass++) {
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const [a, b] = [particles[i], particles[j]];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        if (Math.abs(dx) >= gap || Math.abs(dy) >= gap) continue;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= gap) continue;
        const push = ((gap - d) * 0.45) / d;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
  }
  for (const p of particles) {
    for (const c of layout.cores) {
      const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
      if (d >= c.clearanceRadius) continue;
      p.x = c.x + ((p.x - c.x) / d) * c.clearanceRadius;
      p.y = c.y + ((p.y - c.y) / d) * c.clearanceRadius;
    }
    const r = Math.hypot(p.x, p.y);
    if (r > sim.radius * 0.96) {
      p.x *= (sim.radius * 0.96) / r;
      p.y *= (sim.radius * 0.96) / r;
    }
  }

  const last = sim.formationFrames.length - 1;
  const formationFrames = sim.formationFrames.map((f, k): FormationFrame => {
    // Gravity has the first part of the replay to itself, and ends exactly on the finished map
    const t = Math.max(0, (k / Math.max(1, last) - 0.25) / 0.75);
    const pull = t * t * (3 - 2 * t);
    const toward = (list: Float32Array, goal: (i: number) => { x: number; y: number; z: number }) => {
      const out = Float32Array.from(list);
      for (let i = 0; i * 3 < list.length; i++) {
        const g = goal(i);
        out[i * 3] += (g.x - out[i * 3]) * pull;
        out[i * 3 + 1] += (g.y - out[i * 3 + 1]) * pull;
        out[i * 3 + 2] += (g.z - out[i * 3 + 2]) * pull;
      }
      return out;
    };
    return {
      ...f,
      positions: toward(f.positions, (i) => particles[i]),
      // The replay keeps every second cloud
      dustPositions: f.dustPositions && toward(f.dustPositions, (i) => ({ ...layout.dust[i * 2], z: sim.dustClouds[i * 2].z })),
      cores: layout.cores.map(({ x, y, z, radiusScale }) => ({ x: x * pull, y: y * pull, z: z * pull, radiusScale })),
    };
  });

  return {
    ...sim,
    particles,
    cores: layout.cores,
    dustClouds: sim.dustClouds.map((d, i) => ({
      ...d, x: layout.dust[i].x, y: layout.dust[i].y,
      // Warm light belongs near a core
      tone: d.tone === 0 && !layout.cores.some((c) => Math.hypot(c.x - layout.dust[i].x, c.y - layout.dust[i].y) < c.clearanceRadius * 2.2) ? 1 : d.tone,
    })),
    formationFrames,
    gravityField: sampleGravityField(config, particles, layout.cores),
  };
}
