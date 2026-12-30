import { hashString } from '../sim/prng';
import type { FloorKind } from './floors';
import { furnish } from './furnish';
import { LANDS } from './ground';
import { extent, hide, plan, type Box, type Named } from './plans';
import { cellOf, EDGE, type Room, type Scene } from './scene';
import { airOf, lookOf, wallsOf, type Setting } from './setting';
import { Site, type Corners, type Side } from './site';
import { blend, rgb } from './tile';

/** Chambers cut into rock by somebody long gone. They liked order, but not all of them the same order. */

export interface Vault { heart: Named; guard: Named; wings: Named[] }
type Shape = 'procession' | 'cross' | 'winding' | 'spiral' | 'cloister' | 'warren' | 'terrace';
const SHAPES: Shape[] = ['procession', 'procession', 'cross', 'winding', 'spiral', 'cloister', 'warren', 'terrace'];
const MORE: Named[] = [['Side chamber', 'Empty, and swept clean'], ['Offering room', 'Bowls set out for no one'], ['Sealed crypt', 'Opened once, from the inside'], ['Hall of names', 'The same sign, cut a thousand times'], ['Cistern', 'Still full'], ['Ossuary crypt', 'Not all of them the same kind']];
const N = 64;

export function vaultMap(set: Setting, names: Vault): Scene {
  const first = new Site(N, N, set.seed, { ...lookOf(set), wear: 0.6, light: rgb('#7ff0d8'), metal: rgb('#66736f'), stone: rgb('#6f7f7a') }), { rng } = first, shape = rng.pick(SHAPES);
  const turned = rng.chance(0.4), mx = rng.chance(0.5), my = rng.chance(0.5), floors: FloorKind[] = ['ancient', 'ancient', 'stone'], crypts = [...names.wings, ...rng.shuffle([...MORE])];
  const at = (x: number, y: number, w: number, h: number): Box => { const a = mx ? N - x - w : x, b = my ? N - y - h : y; return turned ? { x: b, y: a, w: h, h: w } : { x: a, y: b, w, h }; };
  const room = (x: number, y: number, w: number, h: number, [name, note = '']: Named, kind = 'crypt', cut = 0) => first.add(at(x, y, w, h), { name, note, kind, floor: kind === 'ancient' ? 'ancient' : rng.pick(floors), cut: cut ? ([cut, cut, cut, cut] as Corners) : undefined });
  const hall = (x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) first.add(at(x, y, w, h), { name: '', kind: 'hall', floor: 'ancient', hall: true }); };
  const next = (): Named => crypts.shift() ?? ['Side chamber'], c = N / 2, half = () => rng.int(4, 6), gate: Named = ['Threshold', 'Steps worn by feet of the wrong shape'], bevel = rng.chance(0.65);
  const great = (x: number, y: number, w: number, h: number) => room(x, y, w, h, names.heart, 'ancient', bevel ? Math.round(Math.min(w, h) * rng.pick([0.22, 0.29])) : 0);
  let door: Room, guard: Room, heart: Room;
  /** A chamber on each side of the way, the same on both, each with a passage of its own. */
  const pair = (x: number, w: number, from: number) => { const cw = Math.max(4, Math.min(w, rng.int(5, 8))), d = rng.int(4, 6), len = rng.int(1, 3), u = x + Math.floor((w - cw) / 2), v = u + Math.floor(cw / 2) - 1, cut = rng.chance(0.3) ? 1 : 0; for (const s of [-1, 1]) { hall(v, s < 0 ? c - from - len : c + from, 2, len); room(u, s < 0 ? c - from - len - d : c + from + len, cw, d, next(), 'crypt', cut); } };
  switch (shape) {
    case 'procession': {
      // One way in, chamber after chamber, and side rooms in matching pairs
      const stops = rng.int(1, 3), pairs = new Set(rng.shuffle([...Array(stops + 1).keys()]).slice(0, Math.min(2, stops)));
      let x = 4 + rng.int(4, 6);
      door = room(4, c - 2, x - 4, 4, gate, 'ancient');
      guard = door;
      for (let i = 0; i < stops; i++) { const g = rng.int(2, 4), w = rng.int(6, 10), h = half(); hall(x, c - 1, g, 2); x += g; const r = room(x, c - h, w, h * 2, i ? next() : names.guard, 'ancient', rng.chance(0.4) ? 2 : 0); if (!i) guard = r; if (pairs.has(i)) pair(x, w, h); x += w; }
      const g = rng.int(2, 5), h = rng.int(6, 8), w = rng.int(12, 15);
      hall(x, c - 1, g, 2); x += g; heart = great(x, c - h, w, h * 2);
      if (pairs.has(stops)) pair(x, w, h);
      if (rng.chance(0.6)) { hall(x + w, c - 1, 2, 2); room(x + w + 2, c - 3, rng.int(4, 6), 6, next()); }
      break;
    }
    case 'cross': {
      const h = rng.int(6, 8), arms = rng.shuffle([0, 1, 2, 3]);
      heart = great(c - h, c - h, h * 2, h * 2); door = guard = heart;
      arms.forEach((a, i) => {
        const g = rng.int(2, 6), w = rng.int(6, 8), d = rng.int(6, 8), name = i === 0 ? names.guard : next(), kind = i === 0 ? 'ancient' : 'crypt', half = Math.floor(w / 2);
        const arm = (from: number, len: number, across: number, wide: number) => (a === 0 ? [c - h - from - len, c + across, len, wide] : a === 1 ? [c + h + from, c + across, len, wide] : a === 2 ? [c + across, c - h - from - len, wide, len] : [c + across, c + h + from, wide, len]) as [number, number, number, number];
        hall(...arm(0, g, -1, 2));
        const r = room(...arm(g, d, -half, half * 2), name, kind, rng.chance(0.4) ? 2 : 0);
        if (!i) { guard = r; hall(...arm(g + d, 2, -1, 2)); door = room(...arm(g + d + 2, 4, -2, 4), gate, 'ancient'); }
        else if (rng.chance(0.4)) { hall(...arm(g + d, 2, -1, 2)); room(...arm(g + d + 2, 4, -3, 6), next()); }
      });
      break;
    }
    case 'winding': {
      // From one chamber to the next, turning each time
      const turns = rng.int(4, 6);
      let x = 8, y = 14, w = 4, h = 4;
      door = room(x, y, w, h, gate, 'ancient'); guard = door; heart = door;
      for (let i = 0; i < turns; i++) {
        const last = i === turns - 1, g = rng.int(2, 4), W = last ? rng.int(11, 13) : rng.int(6, 9), H = last ? rng.int(10, 12) : rng.int(5, 8), name = last ? names.heart : i === turns - 2 ? names.guard : next(), kind = i > turns - 3 ? 'ancient' : 'crypt', down = i % 2 === 0;
        const u = down ? x + Math.floor(w / 2) - 1 : x + w, v = down ? y + h : y + Math.floor(h / 2) - 1;
        if (down) hall(u, v, 2, g); else hall(u, v, g, 2);
        const nx = down ? u - rng.int(1, W - 3) : u + g, ny = down ? v + g : v - rng.int(1, H - 3), r = last ? great(down ? u - Math.floor(W / 2) + 1 : nx, down ? ny : v - Math.floor(H / 2) + 1, W, H) : room(nx, ny, W, H, name, kind, rng.chance(0.35) ? 1 : 0);
        if (last) heart = r; else if (i === turns - 2) guard = r;
        x = last ? x : nx; y = last ? y : ny; w = W; h = H;
      }
      break;
    }
    case 'spiral': {
      // One passage winds inward, with cells along the outer turn
      const h = rng.int(5, 6), a = c - h, b = c + h, g = rng.int(3, 4);
      heart = great(a, a, h * 2, h * 2);
      const i0 = a - g - 2, i1 = b + g;
      hall(c - 1, b, 2, g); hall(i0, i1, c + 1 - i0, 2); hall(i0, i0, 2, i1 - i0); hall(i0 + 2, i0, i1 - i0, 2); hall(i1, i0 + 2, 2, i1 - i0 + 2);
      const out = i1 + 4;
      guard = room(i1 - 3, out, 8, 7, names.guard, 'ancient', 1); hall(i1 + 5, out + 2, 2, 2); door = room(i1 + 7, out + 1, 5, 4, gate, 'ancient');
      for (const y of [i0 + rng.int(0, 2), c + rng.int(1, 3)]) room(i0 - 6, y, 6, rng.int(5, 7), next());
      room(i0 + rng.int(3, 5), i0 - 6, rng.int(6, 8), 6, next()); if (rng.chance(0.7)) room(i1 + 2, c - rng.int(4, 7), 6, 6, next());
      break;
    }
    case 'terrace': {
      // A long gallery with rows of cells, and the great chamber set across its end
      const cells = rng.int(3, 4), w = rng.int(5, 6), d = rng.int(4, 6), x = 10;
      door = room(x - 6, c - 2, 4, 4, gate, 'ancient'); hall(x - 2, c - 1, 2, 2);
      guard = room(x, c - 3, cells * w, 6, names.guard, 'ancient');
      for (let i = 0; i < cells; i++) for (const s of [-1, 1]) if (rng.chance(0.86)) room(x + i * w, s < 0 ? c - 3 - d : c + 3, w, d, crypts.length > 2 ? next() : ['Cell', 'One of a row'], 'crypt');
      const h = rng.int(7, 9); hall(x + cells * w, c - 1, 3, 2); heart = great(x + cells * w + 3, c - h, rng.int(10, 12), h * 2);
      break;
    }
    default: {
      const warren = shape === 'warren', area = warren ? { x: 10, y: 14, w: 42, h: 32 } : { x: 14, y: 14, w: 36, h: 32 }, spec = ([name, note = '']: Named, kind = 'crypt') => ({ name, note, kind, floor: 'ancient' as FloorKind });
      const p = plan(first, area, warren ? rng.pick(['fork', 'loop', 'bent'] as const) : 'ring', spec(names.heart, 'ancient'), [spec(names.guard, 'ancient'), spec(gate, 'ancient'), ...Array.from({ length: warren ? rng.int(7, 9) : rng.int(6, 8) }, () => spec(next()))], { size: warren ? [12, 10] : [13, 12], round: bevel, scale: warren ? 0.9 : 1 });
      for (const r of [...p.halls]) r.floor = 'ancient';
      heart = p.heart; guard = p.rooms.find((r) => r.name === names.guard[0]) ?? p.rooms[0]; door = p.rooms.find((r) => r.name === gate[0]) ?? p.rooms[p.rooms.length - 1];
    }
  }
  first.connect(shape === 'winding' || shape === 'procession' ? 0 : 0.08);
  if (rng.chance(0.55)) hide(first, { name: 'Unmarked chamber', note: 'Behind a stone that turns', kind: 'crypt', floor: 'ancient' }, first.rooms.filter((r) => r !== door), { x: 2, y: 2, w: N - 4, h: N - 4 }, [rng.int(4, 6), rng.int(3, 5)]);
  const e = extent(first.rooms), s = first.crop({ x: e.x - 4, y: e.y - 4, w: e.w + 8, h: e.h + 8 });
  [heart, guard, door] = [heart, guard, door].map((r) => s.room(r.id));
  s.wallUp(EDGE.wall);
  const { w, h } = s, hx = heart.x + heart.w / 2, hy = heart.y + heart.h / 2, light = rgb('#7ff0d8');
  // The great chamber is laid out around its center, and never twice around the same thing
  const what = rng.pick(['obelisk', 'altar', 'statue', 'sarcophagus', 'obelisk']), ring = rng.int(3, 5) * 2, off = rng.range(0, 1), rx = heart.w / 2 - 1.9, ry = heart.h / 2 - 1.9;
  s.middle(heart, what, 0, { k: 1.3 });
  if (rng.chance(0.65)) for (let i = 0; i < ring; i++) { const a = ((i + off) / ring) * Math.PI * 2; s.stand(heart, i % 2 ? 'pillar' : rng.chance(0.85) ? 'sentinel' : 'brokenpillar', Math.floor(hx + Math.cos(a) * rx), Math.floor(hy + Math.sin(a) * ry), 0); }
  else for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (const k of [0.45, 0.85]) s.stand(heart, k > 0.5 ? 'sentinel' : 'pillar', Math.floor(hx + a * rx * k), Math.floor(hy + b * ry * (k > 0.5 ? 0.5 : 0.85)), 0);
  if (guard !== heart) {
    const long = guard.w >= guard.h, n = Math.max(2, Math.floor((long ? guard.w : guard.h) / 3));
    for (let i = 0; i < n; i++) for (const d of [0, 1]) { const u = (long ? guard.x : guard.y) + 1 + Math.round((i * ((long ? guard.w : guard.h) - 3)) / (n - 1)), v = d ? (long ? guard.y + guard.h : guard.x + guard.w) - 2 : (long ? guard.y : guard.x) + 1; s.stand(guard, rng.chance(0.88) ? 'sentinel' : 'brokenpillar', long ? u : v, long ? v : u, (long ? (d ? 0 : 2) : d ? 3 : 1) as Side); }
  }
  furnish(s, (r) => r !== heart && r !== guard && r !== door, 0.6);
  for (const r of [heart, guard, door]) { s.strew(r, ['rubble', 'pebbles', 'scrap'], 3); s.light(r, light, 0.6); }
  for (const r of s.rooms.filter((q) => q.hall)) s.light(r, light, 0.35);
  s.lamps.push({ x: hx, y: hy, r: 8, color: light, power: 1 });
  if (rng.chance(0.6)) s.middle(door, 'campfire');
  s.nameRooms();
  const rock = set.land ? blend(LANDS[set.land.biome].rock, rgb('#6a625a'), 0.4) : rgb('#6a625a');
  return s.finish({ title: set.title, about: set.about, facts: set.facts, walls: wallsOf(set, 'ancient'), air: airOf(set, 'under'), cave: { rock: blend(rock, rgb('#4c5553'), 0.5), seed: hashString(set.seed) % 9973, inside: Uint8Array.from({ length: w * h }, (_, i) => (s.cells[cellOf(s, i % w, Math.floor(i / w))] ? 1 : 0)) } });
}
