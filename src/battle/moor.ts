import { ASSETS } from './assets';
import { lieAt } from './ground';
import { cellOf } from './scene';
import type { Site } from './site';

/** What floats beside decks and quays. */

const wet = (s: Site, x: number, y: number) => s.has(x, y) && !s.cells[cellOf(s, x, y)] && !s.busy[cellOf(s, x, y)] && lieAt(s.terrain!, x + 0.5, y + 0.5).deep > 0.25;
/** Ties boats up wherever deep enough water meets a deck. */
export function moor(s: Site, n: number, plain = false) {
  if (!s.terrain) return;
  const kind = plain ? 'canoe' : 'boat', [a, b] = ASSETS[kind].size, { rng } = s;
  for (let i = 0, put = 0; i < 600 && put < n; i++) {
    const flat = rng.chance(0.5), p = flat ? b : a, q = flat ? a : b, x = rng.int(0, s.w - p), y = rng.int(0, s.h - q);
    let ok = true, near = 0;
    for (let v = y; v < y + q && ok; v++) for (let u = x; u < x + p && ok; u++) ok = wet(s, u, v);
    if (!ok) continue;
    for (let k = 0; k < Math.max(p, q); k++) for (const [u, v] of flat ? [[x + k, y - 1], [x + k, y + q]] : [[x - 1, y + k], [x + p, y + k]]) if (s.roomAt(u, v)) near++;
    if (near < 2 || near > Math.max(p, q)) continue;
    s.prop(kind, x + p / 2, y + q / 2, (flat ? Math.PI / 2 : 0) + (rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.05, 0.05), { k: 0.95 });
    for (let v = y - 1; v <= y + q; v++) for (let u = x - 1; u <= x + p; u++) if (s.has(u, v)) s.busy[cellOf(s, u, v)] = 1;
    put++;
  }
}
/** Rows of kelp under their floats. */
export function shoals(s: Site, n: number) {
  for (let i = 0, put = 0; i < 300 && put < n; i++) {
    const w = s.rng.int(7, 12), h = s.rng.int(5, 8), x = s.rng.int(0, s.w - w), y = s.rng.int(0, s.h - h);
    let ok = true;
    for (let v = y; v < y + h && ok; v++) for (let u = x; u < x + w && ok; u++) ok = wet(s, u, v);
    if (!ok) continue;
    for (let v = y; v < y + h; v += 1.5) for (let u = x; u < x + w; u++) s.prop('kelp', u + 0.5, v + 0.5, s.rng.range(-0.2, 0.2));
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) s.busy[cellOf(s, u, v)] = 1;
    if (!put++) s.mark('Kelp rows', 'Ropes just under the surface, and deep water under those', x + w / 2, y + h / 2);
  }
}
