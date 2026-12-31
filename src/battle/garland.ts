import { hashString, PRNG } from '../sim/prng';
import { ASSETS } from './assets';
import './trappings';
import { cellOf, EDGE, northOf, towerAt, type Prop, type Scene } from './scene';
import type { RGB } from './tile';

const solid = (e: number) => e === EDGE.wall || e === EDGE.hull || e === EDGE.window || e === EDGE.door;

/** Lamps strung over the streets and cloth beside the doors, in colors people brought with them. Nothing here is in anybody's way. */
export function garland(s: Scene, cloth: RGB[]): Scene {
  const rng = new PRNG(hashString(`${s.seed}|garland`)), out = (x: number, y: number) => { if (x < 0 || y < 0 || x >= s.w || y >= s.h) return false; const r = s.rooms[s.cells[cellOf(s, x, y)] - 1]; return (!r || !!r.open) && !towerAt(s, x + 0.5, y + 0.5); };
  const hang = (kind: string, x: number, y: number, turn: number, more: Partial<Prop>) => {
    const p: Prop = { kind, x, y, turn, k: 1, seed: rng.int(1, 1e6), ...more }, l = ASSETS[kind].lamp;
    s.props.push(p);
    if (l) s.lamps.push({ x, y, r: l.r, color: p.tint ?? s.look.light, power: l.power, kind });
  };
  const wall = (x: number, y: number, vertical: boolean) => solid((vertical ? s.west : s.north)[northOf(s, x, y)]) || !out(vertical ? x - 1 : x, vertical ? y : y - 1) || !out(x, y);
  // From one house to the one across, wherever a street is narrow enough
  const spans: { x: number; y: number; n: number; across: boolean }[] = [];
  for (const across of [true, false]) for (let b = 2; b < (across ? s.h : s.w) - 2; b++) {
    const long = across ? s.w : s.h; let from = -1;
    for (let a = 1; a < long; a++) {
      const [x, y] = across ? [a, b] : [b, a];
      if (wall(x, y, across)) { const n = a - from; if (from > 0 && n >= 3 && n <= 9) spans.push(across ? { x: (from + a) / 2, y: b + 0.5, n, across } : { x: b + 0.5, y: (from + a) / 2, n, across }); from = out(x, y) ? a : -1; }
      else if (!out(x, y)) from = -1;
    }
  }
  const hung: { x: number; y: number }[] = [];
  for (const p of rng.shuffle(spans)) {
    if (hung.length >= 9) break;
    if (hung.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 5.5)) continue;
    hung.push(p); hang('festoon', p.x, p.y, p.across ? Math.PI / 2 : 0, { h: p.n, tint: rng.chance(0.35) ? rng.pick(cloth) : undefined });
  }
  // On the wall beside a front door, facing the street
  const doors: [number, number, number][] = [];
  for (let y = 1; y < s.h - 1; y++) for (let x = 1; x < s.w - 1; x++) {
    if (s.north[northOf(s, x, y)] === EDGE.door && out(x, y) !== out(x, y - 1)) for (const d of [-1, 1]) if (s.north[northOf(s, x + d, y)] === EDGE.wall || s.north[northOf(s, x + d, y)] === EDGE.hull) { doors.push(out(x, y) ? [x + d + 0.5, y + 0.5, 0] : [x + d + 0.5, y - 0.5, Math.PI]); break; }
    if (s.west[northOf(s, x, y)] === EDGE.door && out(x, y) !== out(x - 1, y)) for (const d of [-1, 1]) if (s.west[northOf(s, x, y + d)] === EDGE.wall || s.west[northOf(s, x, y + d)] === EDGE.hull) { doors.push(out(x, y) ? [x + 0.5, y + d + 0.5, -Math.PI / 2] : [x - 0.5, y + d + 0.5, Math.PI / 2]); break; }
  }
  doors.filter(([x, y]) => out(Math.floor(x), Math.floor(y))).forEach(([x, y, a], i) => { if (rng.chance(0.75)) hang('pennant', x, y, a, { tint: cloth[i % cloth.length] }); });
  return s;
}
