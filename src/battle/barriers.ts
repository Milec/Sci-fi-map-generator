import { ASSETS } from './assets';
import { lieAt } from './ground';
import { outline, type Line } from './outline';
import { rockAt } from './render';
import { EDGE, cellOf, northOf, slantLine, towerAt, type Scene } from './scene';

/** Everything on a map that stops people, eyes, or light, as straight lines in squares: what a virtual tabletop needs to know. */

export type { Line };
export type Barrier = 'wall' | 'window' | 'rail' | 'door' | 'locked' | 'secret' | 'rock' | 'crag' | 'thing';
export interface Bar { kind: Barrier; line: Line }

/** Rooms whose doors are kept locked */
const SECURE = new Set(['cell', 'vault', 'armory', 'servers', 'torpedoes', 'interrogation']);

function edges(s: Scene): Bar[] {
  const out: Bar[] = [], secure = new Set(s.rooms.filter((r) => SECURE.has(r.kind)).map((r) => r.id));
  const room = (x: number, y: number) => (x < 0 || y < 0 || x >= s.w || y >= s.h ? 0 : s.cells[cellOf(s, x, y)]);
  const kindOf = (e: number, a: number, b: number): Barrier | null =>
    e === EDGE.wall || e === EDGE.hull ? 'wall' : e === EDGE.window ? 'window' : e === EDGE.low ? 'rail' : e === EDGE.secret ? 'secret' : e === EDGE.door ? (s.look.wear < 0.7 && (secure.has(a) || secure.has(b)) ? 'locked' : 'door') : null;
  // Neighboring edges of one kind make one long line
  const runs = (n: number, at: (i: number) => Barrier | null, line: (from: number, to: number) => Line) => {
    let from = 0, was: Barrier | null = null;
    for (let i = 0; i <= n; i++) { const now = i < n ? at(i) : null; if (now === was) continue; if (was) out.push({ kind: was, line: line(from, i) }); [from, was] = [i, now]; }
  };
  for (let y = 0; y <= s.h; y++) runs(s.w, (x) => kindOf(s.north[northOf(s, x, y)], room(x, y - 1), room(x, y)), (a, b) => [a, y, b, y]);
  for (let x = 0; x <= s.w; x++) runs(s.h, (y) => kindOf(s.west[northOf(s, x, y)], room(x - 1, y), room(x, y)), (a, b) => [x, a, x, b]);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    // Slanted walls, from their left end as far as they run
    const k = s.slants[cellOf(s, x, y)], up = k % 2 ? -1 : 1, on = (a: number, b: number) => a >= 0 && b >= 0 && a < s.w && b < s.h && s.slants[cellOf(s, a, b)] === k;
    if (!k || on(x - 1, y - up)) continue;
    let n = 0;
    while (on(x + n + 1, y + (n + 1) * up)) n++;
    const [a, b] = slantLine(k, x, y), [, , c, d] = slantLine(k, x + n, y + n * up);
    out.push({ kind: 'wall', line: [a, b, c, d] });
  }
  return out;
}

/** Large things that cannot be seen past, drawn a little smaller than they are. */
export function things(s: Scene): [x: number, y: number][][] {
  return s.props.flatMap((p) => {
    const a = ASSETS[p.kind];
    if (!a || a.cover < 1.2 || p.kind.endsWith('nozzle') || Math.min(...a.size) < 2 || towerAt(s, p.x, p.y)) return [];
    const w = (((p.w ?? a.size[0]) * p.k) / 2) * 0.84, h = (((p.h ?? a.size[1]) * p.k) / 2) * 0.84, c = Math.cos(p.turn), q = Math.sin(p.turn);
    return [([[-w, -h], [w, -h], [w, h], [-w, h]] as const).map(([u, v]) => [p.x + u * c - v * q, p.y + u * q + v * c] as [number, number])];
  });
}

export function barriers(s: Scene): Bar[] {
  const out: Bar[] = [...edges(s), ...(s.own?.lines ?? [])], t = s.terrain;
  if (s.cave) {
    // Where masonry stands against the rock, the masonry is enough
    const walls = out.filter((b) => b.kind === 'wall').map((b) => b.line);
    const lined = ([a, b, c, d]: Line) => { const x = (a + c) / 2, y = (b + d) / 2; return walls.some(([p, q, u, v]) => Math.hypot(x - Math.max(p, Math.min(u, x)), y - Math.max(q, Math.min(v, y))) < 0.8); };
    out.push(...outline(s.w, s.h, (x, y) => rockAt(s, x, y), 0.11).filter((l) => !lined(l)).map((line): Bar => ({ kind: 'rock', line })));
  }
  else if (t) out.push(...outline(s.w, s.h, (x, y) => lieAt(t, x, y).crag - 0.45, 0.14).map((line): Bar => ({ kind: 'crag', line })));
  // A hull on the ground cannot be walked over, except where something leads out of it
  if (t) for (const h of s.hulls) if (h.z === undefined) {
    const led = ([a, b, c, d]: Line) => { const x = Math.floor((a + c) / 2), y = Math.floor((b + d) / 2); return x >= 0 && y >= 0 && x < s.w && y < s.h && s.cells[cellOf(s, x, y)] > 0; };
    out.push(...outline(s.w, s.h, (x, y) => -h.shape.d(x, y), 0.12, 1).filter((l) => !led(l)).map((line): Bar => ({ kind: 'wall', line })));
  }
  for (const box of things(s)) box.forEach(([x, y], i) => { const [u, v] = box[(i + 1) % 4]; out.push({ kind: 'thing', line: [x, y, u, v] }); });
  return out;
}
