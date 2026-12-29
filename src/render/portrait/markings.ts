import type { PRNG } from '../../sim/prng';
import { blend } from '../../sim/species';
import { brush, curve, dark, f, fade, flip, ink, light, line, oval, path, scatter, type P, type Pen } from './pen';

/** Skin patterns, and the mark that some families carry on the brow. */
export function markings({ ink: i, look, skin, accent, kin }: Pen, ring: P[], rng: PRNG, known: boolean): string {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), W = Math.max(...xs), top = Math.min(...ys), low = Math.max(...ys), h = low - top, tint = blend(skin, accent, 0.62);
  let out = '';
  const pair = (draw: (s: 1 | -1) => string) => draw(-1) + draw(1);
  if (look.pattern === 'spots') {
    const half = scatter(rng, ring, 90, (x, y) => x > W * 0.18 && (y < top + h * 0.34 || x > W * 0.62)).slice(0, 26);
    out = pair((s) => half.map(([x, y]) => { const r = 1 + rng.next() * 2.6 * (y < top + h * 0.34 ? 1 : 0.7); return oval(s * x, y, r, r * rng.range(0.75, 1.1), tint, fade(0.72)) + (r > 2 ? oval(s * x - 0.3, y - 0.2, r * 0.5, r * 0.45, dark(tint, 0.35), fade(0.6)) : ''); }).join(''));
  } else if (look.pattern === 'stripes') {
    out = pair((s) => [0, 1, 2, 3, 4].map((k) => { const y = top + h * (0.16 + k * 0.155), a = flip([[W + 2, y - 3], [W * 0.72, y + rng.range(-1, 2)], [W * (0.36 + (k % 2) * 0.1), y + 5]], s), d = brush(a, (t) => 3 * (1 - t) ** 0.8 + 0.1); return path(d, tint, fade(0.8)) + path(brush(a.map(([x, y2]) => [x, y2 + 1] as P), (t) => 1.1 * (1 - t)), dark(tint, 0.5), fade(0.5)); }).join(''))
      + [0, 1, 2].map((k) => path(brush([[0, top + 2 + k * 7], [0, top + 7 + k * 7]], (t) => 2.4 * Math.sin(Math.PI * t), 6), tint, fade(0.75))).join('');
  } else if (look.pattern === 'mask') {
    const y = top + h * 0.5, d = curve([[0, y - 7], [W * 0.4, y - 12], [W + 4, y - 9], [W + 4, y + 9], [W * 0.5, y + 13], [W * 0.18, y + 7], [0, y + 11], [-W * 0.18, y + 7], [-W * 0.5, y + 13], [-W - 4, y + 9], [-W - 4, y - 9], [-W * 0.4, y - 12]], true);
    out = i.soft(1.1, path(d, dark(tint, 0.3), fade(0.72))) + line(d, light(tint, 0.3), 0.6, fade(0.45));
  } else if (look.pattern === 'mottled') {
    out = scatter(rng, ring, 60).slice(0, 34).map(([x, y]) => { const r = rng.range(1.8, 5.4); return path(curve(Array.from({ length: 7 }, (_, k) => { const a = (k / 7) * Math.PI * 2, q = r * rng.range(0.6, 1.2); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8] as P; }), true), rng.chance(0.6) ? tint : dark(skin, 0.35), fade(rng.range(0.3, 0.6))); }).join('');
  } else if (look.pattern === 'glow') {
    const c = light(accent, 0.35), rows: P[][] = [[[W * 0.78, top + h * 0.24], [W * 0.5, top + h * 0.14], [W * 0.2, top + h * 0.19]], [[W * 0.92, top + h * 0.56], [W * 0.68, top + h * 0.66], [W * 0.52, top + h * 0.8]]];
    const beads = pair((s) => rows.map((r) => [0, 1, 2, 3, 4, 5].map((k) => { const t = k / 5, [a, b, d] = r, x = (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * d[0], y = (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * d[1]; return oval(s * x, y, 2 - t * 0.9, 2 - t * 0.9, c); }).join('')).join(''));
    out = i.soft(2.6, beads + beads) + beads.replaceAll(c, light(c, 0.55));
  }
  if (known && kin.chance(0.4)) {
    const c = light(accent, 0.3), y = top + h * 0.23, kind = kin.int(0, 2);
    if (kind === 0) out += path(`M0 ${f(y - 5)}l3 5-3 5-3-5Z`, c, `stroke="${dark(accent, 0.6)}" stroke-width=".6"`);
    if (kind === 1) out += [-1, 0, 1].map((k) => oval(k * 5, y - 1 + Math.abs(k) * 1.6, 1.5, 1.5, c, `stroke="${dark(accent, 0.6)}" stroke-width=".5"`)).join('');
    if (kind === 2) out += ink([[-6, y + 2], [0, y - 3], [6, y + 2]], c, 2) + ink([[-4, y + 6], [0, y + 2], [4, y + 6]], c, 1.6);
  }
  return out;
}
