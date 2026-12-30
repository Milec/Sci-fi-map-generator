import { hashString, PRNG } from '../sim/prng';
import { furnish } from './furnish';
import { lieAt } from './ground';
import { ABOUT } from './home';
import { begin, dropAt, end, front, glaze, patch, windows, type Named } from './land';
import { nature } from './nature';
import { hits, network, paced, Plots, rawLand, type P } from './roads';
import { cellOf, type Room, type Scene } from './scene';
import { homeHere, wallsOf, type Setting } from './setting';
import type { Side } from './site';
import { house, sizeFor } from './town';
import type { Box } from './urban';

/** A farmstead at the end of its lane, and fields cut around it to whatever shape the land allows. */
export function farmMap(set: Setting, names: { crop: string }): Scene {
  const first = new PRNG(hashString(`${set.seed}|size`)), w = first.int(46, 56), h = first.int(34, 42), s = begin(set, w, h), { rng } = s, t = s.terrain!, home = homeHere(set), { era } = set.land!, cold = home === 'cold';
  const net = network(rng, w, h, { planned: false, branches: rng.chance(0.4) ? 1 : 0, kind: 'path', width: rng.range(2, 2.6) }), lane = net.ways, mid: P = net.hub;
  // Half of them have their lane end in the yard
  if (rng.chance(0.5)) { const k = lane[0].points, at = k.reduce((b, p, i) => (Math.hypot(p[0] - mid[0], p[1] - mid[1]) < Math.hypot(k[b][0] - mid[0], k[b][1] - mid[1]) ? i : b), 0); if (at > 1 && lane.length === 1) k.splice(at + 1); }
  t.tracks.push(...lane); t.flats.push([mid[0], mid[1], 8, 6]); t.hills *= 0.45; t.wet *= 0.6;
  const plots = new Plots(s, lane, mid, [], [], rawLand(t, lieAt)), { taken } = plots, built: Room[][] = [], doors: [number, number, Side][] = [];
  const plans: Named[][] = [[['Farmhouse kitchen', 'Boots by the door, and a radio left on'], ['Bunk room'], ['Stores']], [['Barn', 'Machines, feed, and somewhere to hide']], [['Workshop']], ...(rng.chance(0.5) ? [[['Tool store']] as Named[]] : []), ...(cold ? [...Array(rng.int(3, 4))].map((_, i): Named[] => [[`Greenhouse ${i + 1}`, i ? '' : `Rows of ${names.crop}, and warm enough to take a coat off`]]) : [])];
  for (const plan of plans) {
    const glass = /^Greenhouse/.test(plan[0][0]), barn = plan[0][0] === 'Barn', size = glass ? { p: rng.int(11, 17), q: rng.int(6, 8), wing: false } : barn ? { p: rng.int(10, 13), q: rng.int(7, 9), wing: false } : sizeFor(rng, plan, 0.5), b = plots.find(size.p, size.q, { back: rng.range(1.4, 3.4), far: 12, gap: 2, center: glass ? 0.05 : 0.22, loose: 4 });
    if (!b) continue;
    const rooms = house(s, b, plan, b.side, size.wing);
    if (glass) Object.assign(rooms[0], { kind: 'hydro', floor: 'soil' });
    if (barn) Object.assign(rooms[0], { kind: 'barn', floor: 'soil' });
    built.push(rooms); doors.push([...front(s, rooms, b.side), b.side]); t.flats.push([b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 1, b.h / 2 + 1]);
  }
  s.connect(0); s.wallUp(); windows(s, 0.4); glaze(s, built.flat().filter((r) => r.kind === 'hydro'));
  for (const [x, y, side] of doors) { const p = plots.path(x, y, side); if (p) t.tracks.push({ kind: 'path', width: 1.4, points: p }); }
  for (const k of lane) for (const { at: [x, y] } of paced(k.points, 0.7, 0)) if (s.has(Math.floor(x), Math.floor(y))) s.keep[cellOf(s, Math.floor(x), Math.floor(y))] = 1;
  furnish(s);
  // Things of the yard before the fields, so that there is a yard
  const yard: Box = { x: Math.max(1, mid[0] - 10), y: Math.max(1, mid[1] - 8), w: 20, h: 16 }, inYard = (k: string, tries = 40, turn?: number) => dropAt(s, k, { ...yard, w: Math.min(yard.w, w - yard.x - 2), h: Math.min(yard.h, h - yard.y - 2) }, tries, turn);
  for (const k of ['silo', 'well', ...(rng.chance(0.6) ? ['silo'] : []), ...(era ? [] : ['truck']), 'haystack', 'haystack', 'haystack', 'rover', 'woodcrate', 'barrels', 'tank', ...(home ? rng.shuffle([...ABOUT[home]]).slice(0, 4) : [])]) inYard(k);
  if (!cold) {
    // The rest of the land, cut into fields with a strip of grass between them
    const leaves: Box[] = [], cut = (b: Box) => { const tall = b.w > b.h * rng.range(1, 1.9), len = tall ? b.w : b.h; if ((b.w <= 24 && b.h <= 13) || len < 14) { leaves.push(b); return; } const at = Math.round(len * rng.range(0.35, 0.65)); cut(tall ? { ...b, w: at - 1 } : { ...b, h: at - 1 }); cut(tall ? { ...b, x: b.x + at + 1, w: b.w - at - 1 } : { ...b, y: b.y + at + 1, h: b.h - at - 1 }); };
    cut({ x: 2, y: 2, w: w - 4, h: h - 4 });
    const free = (b: Box) => { if (b.w < 5 || b.h < 4 || taken.some((o) => hits(o, b, 2))) return false; let bad = 0; for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const i = cellOf(s, x, y); if (plots.near[i] < 1.2 || s.busy[i] || s.keep[i] || (plots.bad[i] > 0 && ++bad > b.w * b.h * 0.18)) return false; } return true; };
    let n = 0;
    for (const L of rng.shuffle(leaves)) {
      let best: Box | null = null;
      for (let y0 = 0; y0 < L.h - 3; y0 += 2) for (let x0 = 0; x0 < L.w - 4; x0 += 2) for (let hh = L.h - y0; hh > 3; hh -= 2) for (let ww = L.w - x0; ww > 4; ww -= 2) { if (best && ww * hh <= best.w * best.h) break; const b = { x: L.x + x0, y: L.y + y0, w: ww, h: hh }; if (free(b)) { best = b; break; } }
      if (!best || n > 9 || !patch(s, best)) continue;
      const f = best as Box;
      taken.push(f); t.flats.push([f.x + f.w / 2, f.y + f.h / 2, f.w / 2, f.h / 2]);
      if (!n++) s.mark(`Field of ${names.crop}`, 'Tall enough to crawl through unseen', f.x + f.w / 2, f.y + f.h / 2);
      const gate = rng.int(0, 3);
      for (let x = f.x; x + 2 <= f.x + f.w; x += 2) for (const [side, y] of [[0, f.y - 0.5], [2, f.y + f.h + 0.5]]) if (side !== gate || Math.abs(x + 1 - f.x - f.w / 2) > 1.6) s.prop('fence', x + 1, y, 0);
      for (let y = f.y; y + 2 <= f.y + f.h; y += 2) for (const [side, x] of [[3, f.x - 0.5], [1, f.x + f.w + 0.5]]) if (side !== gate || Math.abs(y + 1 - f.y - f.h / 2) > 1.6) s.prop('fence', x, y + 1, Math.PI / 2);
      if (home !== 'dry') continue;
      // Where it hardly rains, water comes to the rows in channels
      const y = f.y + f.h + 1.4, ways: P[][] = [[[-3, y], [f.x + f.w, y]], [[w + 3, y], [f.x, y]]], dry = ways.find(([a, b]) => paced([a, b], 1, 0).every(({ at: [u, v] }) => { const i = s.has(Math.floor(u), Math.floor(v)) ? cellOf(s, Math.floor(u), Math.floor(v)) : -1; return i < 0 || (plots.near[i] > 1.4 && !s.cells[i] && !s.keep[i] && !s.busy[i]); }));
      if (dry) t.tracks.push({ kind: 'river', width: 0.7, points: dry });
    }
  }
  if (!era && home !== 'jungle' && home !== 'ruins') for (let i = 0, n = rng.int(1, 2); i < n; i++) dropAt(s, 'turbine', { x: 1, y: 1, w: w - 4, h: h - 4 }, 60);
  nature(s, 0.9);
  s.nameRooms();
  return end(set, s, { walls: wallsOf(set, 'poor') });
}
