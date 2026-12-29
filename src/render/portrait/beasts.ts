import type { PRNG } from '../../sim/prng';
import { blend } from '../../sim/species';
import { along, both, brush, curve, dark, dots, eyesAt, f, fade, ink, iris, light, line, mirrored, oval, path, poly, scatter, shadow, stamped, strands, whole, within, type Head, type Ink, type P, type Pen } from './pen';

/** Birds, reptiles, mollusks, and insects. */

/** Rounds a head: light from the upper left, shade on the right and below. */
export const modeled = (i: Ink, outline: string, skin: string, W: number, top: number, low: number, strength = 1) => {
  const h = low - top, sh = shadow(skin, 0.62);
  return i.inside(outline, i.soft(5, path(curve([[W + 8, top + h * 0.1], [W * 0.7, top + h * 0.26], [W * 0.74, top + h * 0.56], [W * 0.42, low - h * 0.1], [0, low + 2], [W + 10, low + 8]], true), sh, fade(0.72 * strength)) + path(curve([[-W - 8, top + h * 0.62], [-W * 0.84, top + h * 0.7], [-W * 0.4, low - h * 0.05], [-W - 8, low + 8]], true), sh, fade(0.5 * strength)))
    + i.soft(4, oval(-W * 0.34, top + h * 0.17, W * 0.4, h * 0.1, '#fffaf0', fade(0.34 * strength)) + ink([[-W * 0.86, top + h * 0.3], [-W * 0.92, top + h * 0.48], [-W * 0.8, top + h * 0.64]], '#fffaf0', 4, fade(0.3 * strength))));
};
const rim = (outline: string, skin: string, w = 1.1) => `stroke="${shadow(skin, 0.95)}" stroke-width="${w}" stroke-linejoin="round"`;
/** A neck that widens into the shoulders */
const throat = (pen: Pen, n: number, c: string, inner: (d: string) => string, from = 116) => {
  const d = mirrored([[0, from], [n, from], [n + 0.6, 140], [n + 4, 156], [n + 17, 168], [n + 26, 192], [0, 194]]);
  return path(d, pen.ink.across([-n - 6, 150], [n + 12, 160], [0, shadow(c, 0.25)], [0.34, c], [1, shadow(c, 0.7)]), rim(d, c, 0.9)) + pen.ink.inside(d, inner(d) + pen.ink.soft(4, path(curve([[-n - 6, from - 4], [n + 8, from - 6], [n + 7, 142], [4, 150], [-n - 4, 141]], true), shadow(c, 1), fade(0.6))));
};
const creases = (pen: Pen, x: number, y: number, r: number, skin: string) => (pen.age > 0.4 ? both((s) => [0, 1, 2].map((k) => ink([[s * (x + r * 0.7), y + r + k * 2.4], [s * x, y + r + 2.4 + k * 2.8], [s * (x - r * 0.8), y + r + k * 2.2]], shadow(skin, 0.7), 0.8, fade(pen.age * (0.75 - k * 0.18)))).join('')) : '');

// ---------------------------------------------------------------- birds

/** A feather from its root, with a shaft, combed vanes, and a few splits. */
function plume({ ink: i, rng }: Pen, root: P, a: number, len: number, wide: number, c: string, bend = 0, eye?: string): string {
  const [dx, dy] = [Math.sin(a), -Math.cos(a)], [nx, ny] = [-dy, dx], at = (t: number): P => [root[0] + dx * len * t + nx * bend * t * t, root[1] + dy * len * t + ny * bend * t * t];
  const spine = [0, 0.3, 0.65, 1].map(at), w = (t: number) => wide * (0.24 + 0.76 * Math.sin(Math.PI * Math.min(1, t * 0.72 + 0.12)) ** 0.8) * (t > 0.86 ? Math.sqrt(Math.max(0, (1 - t) / 0.14)) : 1), d = brush(spine, w, 14);
  let vanes = '', bright = '';
  for (let k = 1; k < 26; k++) for (const s of [-1, 1]) { const t = k / 27, [x, y] = along(spine, t), r = w(Math.min(0.97, t + 0.12)) * 0.98, q = `M${f(x)} ${f(y)}Q${f(x + nx * s * r * 0.5 + dx * 2)} ${f(y + ny * s * r * 0.5 + dy * 2)} ${f(x + nx * s * r + dx * len * 0.13)} ${f(y + ny * s * r + dy * len * 0.13)}`; if (rng.chance(0.4)) bright += q; else vanes += q; }
  return path(d, i.across([root[0] - wide, root[1]], [at(1)[0] + wide, at(1)[1]], [0, dark(c, 0.42)], [0.5, c], [1, light(c, 0.16)]), `stroke="${dark(c, 0.68)}" stroke-width=".8"`)
    + i.inside(d, line(vanes, dark(c, 0.52), 0.55, fade(0.8)) + line(bright, light(c, 0.4), 0.5, fade(0.65)) + (eye ? (() => { const [x, y] = at(0.8); return oval(x, y, wide * 0.6, wide * 0.72, dark(eye, 0.4)) + oval(x, y, wide * 0.42, wide * 0.52, eye) + oval(x, y + 0.6, wide * 0.2, wide * 0.27, '#0e0a14'); })() : ''))
    + ink([spine[0], spine[1], spine[2], at(0.95)], light(c, 0.55), 1.2);
}
/** Small body feathers in a few tints, stamped where they are needed. */
const down = (i: Ink, c: string) => [light(c, 0.16), c, dark(c, 0.18)].map((t) => i.stamp(`<path d="M-2.6-3C-3.8 1-2.6 4.6 0 6.2C2.6 4.6 3.8 1 2.6-3Z" fill="${t}" stroke="${dark(c, 0.55)}" stroke-width=".45"/><path d="M0-2V5M-1.9 0L-.3 2M1.9 0L.3 2M-2 2.2L-.3 4M2 2.2L.3 4" fill="none" stroke="${dark(c, 0.42)}" stroke-width=".35"/><path d="M-2.5 1.4C-2.3 3.4-1.4 4.8 0 5.7" fill="none" stroke="${light(t, 0.5)}" stroke-width=".5"/>`));

export function avian(pen: Pen, marks: (ring: P[]) => string): Head {
  const { ink: i, rng, kin, look, skin, accent, eyes, age, mood, child, hat } = pen, W = 34 + look.build * 5 + rng.range(-1, 1), top = 48, low = 142, by = child ? 102 : 99;
  const ring = whole([[0, top], [W * 0.56, top + 4], [W * 0.93, top + 18], [W, 88], [W * 0.92, 106], [W * 0.72, 124], [W * 0.62, low], [0, low + 6]]), outline = curve(ring, true), n = W * 0.62;
  const horn = blend(accent, kin.pick(['#d9a03c', '#38343c', '#c9b48a']), 0.6), long = (22 + kin.range(0, 13)) * (child ? 0.72 : 1), wide = 9.6 + kin.range(0, 4) + look.build * 2.6;
  const [a, b, c] = down(i, skin), face = down(i, light(skin, 0.18)), bib = down(i, blend(skin, accent, 0.45)), pick = (set: string[]) => set[rng.int(0, 2)];
  // The neck: rows of feathers, each over the one below
  let ruff = '';
  for (let y = 190; y > 112; y -= 5.4) { const half = n + 4 + Math.max(0, y - 146) * 0.62; for (let x = -half; x <= half; x += 5.2) ruff += stamped(pick(Math.abs(x) < 12 + (y - 120) * 0.1 ? bib : [a, b, c]), x + rng.range(-0.8, 0.8), y + rng.range(-1, 1), 1.12, -x * 0.7); }
  const neck = throat(pen, n, skin, () => ruff);
  // The head: feathers lie away from the beak, and those nearer to it cover the rest
  const spots: [P, number][] = [];
  for (let y = top + 1; y < low + 4; y += 4.4) for (let x = -W; x <= W; x += 4.5) { const p: P = [x + rng.range(-1, 1) + (Math.round(y / 4.4) % 2) * 2.2, y + rng.range(-0.8, 0.8)]; if (within(ring, p[0], p[1])) spots.push([p, Math.hypot(p[0], (p[1] - by) * 1.1)]); }
  spots.sort((p, q) => q[1] - p[1]);
  const coat = spots.map(([[x, y], r]) => stamped(pick(r < 25 ? face : [a, b, c]), x, y, 0.58 + r * 0.007, (Math.atan2(-x, y - by) * 180) / Math.PI)).join('');
  let back = '', crest = '', high = top;
  const r0 = (deg: number): P => { const q = (deg * Math.PI) / 180; return [Math.sin(q) * W * 0.62, 72 - Math.cos(q) * 20]; };
  if (look.feature === 0) { for (let k = 6; k >= 0; k--) { const deg = 14 + k * 14; back += plume(pen, r0(deg * 0.8), (deg * Math.PI) / 180, (child ? 34 : 53) - k * 3.4, 5.6, k % 2 ? accent : dark(accent, 0.22), 12); } high = child ? 22 : 6; }
  if (look.feature === 1) { for (const k of [-5, 5, -4, 4, -3, 3, -2, 2, -1, 1, 0]) back += plume(pen, r0(k * 13), (k * 14 * Math.PI) / 180, (child ? 30 : 50) - Math.abs(k) * 1.6, 5.8, k % 2 ? dark(accent, 0.2) : accent, k * 0.8, light(blend(accent, eyes, 0.5), 0.2)); high = child ? 24 : 4; }
  if (look.feature === 2) for (let k = -2; k <= 2; k++) crest += hat ? '' : stamped(pick([a, b, c]), k * 4.5, top + 2 + Math.abs(k), 1.25, 180 + k * 14);
  if (look.feature === 3) crest += both((s) => [2, 1, 0].map((k) => plume(pen, [s * (9 + k * 2.4), 81 - k * 3], s * (1.02 - k * 0.15), 40 - k * 6, 4 - k * 0.4, k % 2 ? accent : dark(accent, 0.24), s * -5)).join(''));
  // The beak: a hooked upper half over the lower, ridged, worn, and glossy
  const gape = { stern: 0, calm: 1.2, warm: 2.6 }[mood], upper: P[] = whole([[0, by - 11], [wide * 0.6, by - 8.6], [wide, by - 0.5], [wide * 0.86, by + long * 0.36], [wide * 0.42, by + long * 0.68], [0, by + long]]), lower: P[] = whole([[0, by + 2], [wide * 0.8, by + 2], [wide * 0.62, by + long * 0.55 + gape], [wide * 0.28, by + long * 0.8 + gape], [0, by + long * 0.84 + gape]]), up = curve(upper, true), under = curve(lower, true);
  let beak = i.soft(3, oval(3, by + long * 0.55, wide * 1.1, long * 0.55, shadow(skin, 1), fade(0.6))) + path(under, i.across([-wide, by], [wide, by + long], [0, dark(horn, 0.12)], [1, dark(horn, 0.62)]), rim(under, horn)) + path(up, i.across([-wide, by - 6], [wide * 1.1, by + long * 0.4], [0, light(horn, 0.32)], [0.4, horn], [0.62, dark(horn, 0.2)], [1, dark(horn, 0.6)]), rim(up, horn));
  beak += i.inside(up, line(strands(rng, [[[-wide, by], [-wide * 0.8, by + long * 0.4], [0, by + long]], [[0, by - 11], [0, by + long * 0.4], [0, by + long]], [[wide, by], [wide * 0.8, by + long * 0.4], [0, by + long]]] as P[][], 17, 0, 1, 0.3), dark(horn, 0.5), 0.4, fade(0.55)) + i.soft(1, ink([[-1.4, by - 9], [-2.4, by + long * 0.3], [-0.8, by + long * 0.86]], light(horn, 0.75), 3.2, fade(0.75))) + ink([[wide * 0.5, by + 2], [wide * 0.55, by + long * 0.3], [wide * 0.2, by + long * 0.7]], dark(horn, 0.7), 2, fade(0.35)) + (age > 0.4 ? [0.3, 0.46, 0.6].map((t) => ink([[-wide * 0.8, by + long * t - 1], [-2, by + long * t + 1.4], [wide * 0.4, by + long * t]], dark(horn, 0.55), 0.8, fade(age * 0.7))).join('') : ''))
    + both((s) => ink([[s * wide * 0.36, by + 2.2], [s * wide * 0.6, by - 0.6], [s * wide * 0.72, by + 2.4]], '#0c0810', 2.4) + ink([[s * wide * 0.34, by - 0.4], [s * wide * 0.58, by - 2.8]], light(horn, 0.6), 0.8, fade(0.7)))
    + ink([[-wide * 0.98, by + 0.5], [-wide * 0.72, by + long * 0.42], [-wide * 0.3, by + long * 0.72]], dark(horn, 0.72), 0.9, fade(0.6));
  // Bristles where the beak meets the feathers
  beak += both((s) => [0, 1, 2, 3, 4, 5].map((k) => stamped(pick(face), s * (wide * (0.25 + k * 0.17)), by - 11.5 + k * k * 0.42, 0.72, 180 + s * (12 + k * 17))).join(''));
  // Eyes in a ring of bare, pebbled skin
  const bare = blend(accent, horn, 0.35), sight = eyesAt(look.eyeCount, W * 0.55, by - 14, child ? 8 : 7, 16).map(({ x, y, r }) => {
    const s = x === 0 ? 0 : Math.sign(x), brow = { stern: 2.8, calm: -1.6, warm: -3.4 }[mood];
    return i.soft(1.6, oval(x, y + 0.8, r * 1.65, r * 1.5, shadow(skin, 1), fade(0.55))) + oval(x, y, r * 1.42, r * 1.32, i.around([x - r * 0.5, y - r * 0.6], r * 2.4, [0, light(bare, 0.25)], [0.6, bare], [1, dark(bare, 0.5)]), `stroke="${dark(bare, 0.62)}" stroke-width=".7"`) + dots(Array.from({ length: 20 }, (_, k) => [x + Math.cos(k * 0.314) * r * 1.22, y + Math.sin(k * 0.314) * r * 1.13] as P), light(bare, 0.45), r * 0.17, fade(0.85)) + oval(x, y, r * 1.05, r, '#0b0810') + iris(pen, x, y, r * 0.92, eyes, oval(x, y, r * 0.4, r * 0.4, '#050409'))
      + (s ? path(curve([[x - s * r * 1.6, y - r * 0.55 + brow], [x, y - r * 1.12 + brow * 0.45], [x + s * r * 1.9, y - r * 1.3], [x + s * r * 1.2, y - r * 1.9], [x - s * r * 0.4, y - r * 1.9]], true), i.across([x, y - r * 2], [x, y - r * 0.6], [0, light(skin, 0.1)], [1, dark(skin, 0.45)]), rim('', skin, 0.8)) + [0, 1, 2, 3, 4].map((k) => stamped(pick([a, b, c]), x + s * (k * r * 0.62 - r * 1.1), y - r * 1.5 - k * 0.5 + brow * (0.8 - k * 0.2), 0.62, 180 + s * (52 + k * 5))).join('') : '');
  }).join('') + creases(pen, W * 0.55, by - 14, 9, skin);
  const body = path(outline, skin, rim(outline, skin)) + i.inside(outline, coat + `<g style="mix-blend-mode:multiply">${marks(ring)}</g>`) + modeled(i, outline, skin, W, top, low);
  return { back, neck, face: body + sight + beak + crest, n, band: { y: 66, w: W * 0.96 }, top: hat ? Math.max(high, 9) : high, side: look.feature === 1 || look.feature === 0 ? 70 : W + 14 };
}

// ---------------------------------------------------------------- reptiles

/** Interlocking scales: dark seams, with light on the upper left of each. */
function scales(rng: PRNG, ring: P[], c: string, size: (x: number, y: number) => number, raised = 1): string {
  const ys = ring.map((p) => p[1]), xs = ring.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(...ys);
  let seams = '', lights = '', pale = '', deep = '', row = 0;
  for (let y = Math.min(...ys); y < y1 + 4; row++) {
    const h = size(0, y);
    for (let x = x0 - 4; x < x1 + 4;) {
      const r = size(x, y), cx = x + (row % 2 ? r : 0) + rng.range(-0.15, 0.15) * r, cy = y + rng.range(-0.12, 0.12) * r;
      if (within(ring, cx, cy) || within(ring, cx * 0.95, cy)) {
        const d = `M${f(cx - r)} ${f(cy)}Q${f(cx - r * 0.85)} ${f(cy - r * 0.8)} ${f(cx)} ${f(cy - r * 0.92)}Q${f(cx + r * 0.85)} ${f(cy - r * 0.8)} ${f(cx + r)} ${f(cy)}Q${f(cx + r * 0.7)} ${f(cy + r * 0.85)} ${f(cx)} ${f(cy + r * 1.02)}Q${f(cx - r * 0.7)} ${f(cy + r * 0.85)} ${f(cx - r)} ${f(cy)}Z`;
        seams += d;
        lights += `M${f(cx - r * 0.66)} ${f(cy - r * 0.05)}Q${f(cx - r * 0.5)} ${f(cy - r * 0.56)} ${f(cx + r * 0.12)} ${f(cy - r * 0.62)}`;
        const q = rng.next(); if (q < 0.16) pale += d; else if (q > 0.82) deep += d;
      }
      x += r * 2;
    }
    y += h * 1.5;
  }
  return path(pale, light(c, 0.4), fade(0.3)) + path(deep, dark(c, 0.5), fade(0.34)) + line(seams, shadow(c, 0.85), 0.55, fade(0.75)) + line(lights, light(c, 0.65), 0.6, fade(0.42 * raised));
}

export function reptilian(pen: Pen, marks: (ring: P[]) => string): Head {
  const { ink: i, rng, kin, look, skin, accent, eyes, mood, child, hat } = pen, W = 36 + look.build * 5 + rng.range(-1, 1), top = 50, snout = W * (0.5 + kin.range(0, 0.14)) * (child ? 0.92 : 1), low = child ? 133 : 139, ey = child ? 90 : 87;
  const ring = whole([[0, top], [W * 0.52, top + 3], [W * 0.88, top + 15], [W * 1.02, 82], [W * 0.98, 97], [snout + 5, 111], [snout + 1.5, 124], [snout * 0.72, low - 3], [0, low]]), outline = curve(ring, true), n = W * 0.7, belly = light(blend(skin, accent, 0.25), 0.38), deep = shadow(skin, 0.7);
  // The neck: scales at the sides, broad plates down the front
  const strip: P[] = whole([[0, 118], [n * 0.6, 118], [n * 0.62, 150], [n * 0.95, 194], [0, 194]]), sides: P[] = [[-n - 28, 116], [n + 28, 116], [n + 28, 194], [-n - 28, 194]];
  const neck = throat(pen, n, skin, () => scales(rng, sides, skin, () => 3) + path(poly(strip), i.across([-n * 0.6, 150], [n * 0.7, 150], [0, belly], [1, dark(belly, 0.5)]), `stroke="${dark(belly, 0.65)}" stroke-width=".8"`) + i.inside(poly(strip), Array.from({ length: 11 }, (_, k) => { const y = 122 + k * 6.8; return ink([[-n * 1.1, y - 3], [0, y + 3.4], [n * 1.1, y - 3]], dark(belly, 0.62), 1.5) + ink([[-n * 0.8, y - 0.4], [-2, y + 5], [n * 0.5, y + 1.8]], light(belly, 0.6), 1, fade(0.6)); }).join('')));
  let back = '', crest = '', high = top, side = W + 14;
  const bone = light(blend(accent, '#8d8272', 0.4), 0.16);
  if (look.feature === 0) {
    // A frill of skin stretched over long spines
    back = both((s) => {
      const spines = [0, 1, 2, 3, 4].map((k) => { const a = -0.72 + k * 0.5, r = W * (1.94 - Math.abs(k - 1.6) * 0.1) * (child ? 0.82 : 1); return [[s * W * 0.62, 78 + k * 9], [s * (W * 0.62 + Math.cos(a) * r * 0.5), 82 + k * 6 + Math.sin(a) * r * 0.46], [s * (W * 0.62 + Math.cos(a) * r * 0.92), 84 + k * 4 + Math.sin(a) * r * 0.9]] as P[]; });
      const edge: P[] = spines.flatMap((p, k) => { const e = p[2], q = spines[k + 1]?.[2]; return q ? [e, [(e[0] + q[0]) / 2 - s * 5, (e[1] + q[1]) / 2] as P] : [e]; }), d = curve([[s * W * 0.5, 62], ...edge, [s * W * 0.5, 128]], true);
      return path(d, i.around([s * W * 0.6, 92], W * 1.6, [0, dark(accent, 0.62)], [0.55, accent], [0.86, light(accent, 0.24)], [1, dark(accent, 0.25)]), rim(d, accent)) + i.inside(d, line(strands(rng, spines, 46, 0.1, 1, 0.5), dark(accent, 0.55), 0.45, fade(0.6)) + [0.55, 0.78].map((t) => ink(spines.map((p) => along(p, t)), light(accent, 0.45), 2.4, fade(0.5))).join('') + spines.slice(0, 4).map((p, k) => { const m = along(p, 0.78), q = along(spines[k + 1], 0.78), x = (m[0] + q[0]) / 2, y = (m[1] + q[1]) / 2; return oval(x, y, 4, 4.6, dark(accent, 0.55)) + oval(x, y, 2.4, 2.9, light(eyes, 0.1)); }).join(''))
        + spines.map((p) => path(brush([p[0], p[1], [p[2][0] + s * 3, p[2][1] - 1]], (t) => 2.2 * (1 - t * 0.72)), i.across([p[0][0], p[0][1] - 4], [p[2][0], p[2][1] + 4], [0, dark(skin, 0.2)], [1, light(skin, 0.3)]), rim('', skin, 0.7))).join('');
    });
    side = child ? 84 : 96; high = child ? 30 : 24;
  }
  if (look.feature === 1) {
    for (const k of [-4, 4, -3, 3, -2, 2, -1, 1, 0]) { const x = k * W * 0.2, len = (child ? 13 : 27) - Math.abs(k) * 3, y = top + 5 + k * k * 0.75, p: P[] = [[x, y + 6], [x * 1.12, y - len * 0.4], [x * 1.3 + k * 1.4, y - len]], c = k % 2 ? dark(accent, 0.18) : accent, d = brush(p, (t) => 5 * (1 - t) ** 0.8 + 0.2); back += path(d, i.across([x - 5, y], [x + 6, y], [0, light(c, 0.42)], [0.45, c], [1, dark(c, 0.6)]), rim(d, c, 0.8)) + i.inside(d, line(strands(rng, [p.map(([a, b]) => [a - 4, b] as P), p.map(([a, b]) => [a + 4, b] as P)], 6), dark(c, 0.55), 0.4, fade(0.6))); }
    high = child ? 40 : 26;
  }
  if (look.feature === 2) {
    crest = both((s) => { const p: P[] = [[s * W * 0.42, 62], [s * W * 0.62, 44], [s * W * 0.98, 26], [s * W * 1.5, 14]].map(([x, y]) => (child ? [x * 0.9, y + (62 - y) * 0.45] : [x, y])) as P[], w = (t: number) => 6.6 * (1 - t) ** 0.75 + 0.3, d = brush(p, w, 14); let rings = ''; for (let k = 1; k < 12; k++) { const t = k / 15, [x, y] = along(p, t), [x2, y2] = along(p, t + 0.03), a = Math.atan2(y2 - y, x2 - x) + Math.PI / 2, r = w(t); rings += ink([[x + Math.cos(a) * r, y + Math.sin(a) * r], [x + (x2 - x) * 2, y + (y2 - y) * 2], [x - Math.cos(a) * r, y - Math.sin(a) * r]], dark(bone, 0.6), 1.2, fade(0.75)); }
      return i.soft(1.4, oval(s * W * 0.42, 65, 9, 4, deep, fade(0.8))) + path(d, i.across([s * W * 0.4 - 7, 40], [s * W * 0.9 + 7, 52], [0, light(bone, 0.4)], [0.5, bone], [1, dark(bone, 0.6)]), rim(d, bone, 0.9)) + i.inside(d, rings) + [0, 1, 2, 3, 4].map((k) => oval(s * W * 0.42 + (k - 2) * 3.4, 65.5 - Math.abs(k - 2) * 0.6, 2.4, 2, k % 2 ? skin : light(skin, 0.16), `stroke="${deep}" stroke-width=".6"`)).join(''); });
    high = child ? 34 : 9; side = W * 1.5 + 8;
  }
  // Larger plates on the crown and snout, small scales about the eyes
  const size = (x: number, y: number) => (look.feature === 3 ? 3.4 : 2.7) * (Math.hypot(Math.abs(x) - W * 0.6, y - ey) < 15 ? 0.62 : y < top + 20 || y > 116 ? 1.12 : 0.9);
  const skull = path(outline, i.around([-10, 76], 76, [0, light(skin, 0.2)], [0.5, skin], [1, dark(skin, 0.36)]), rim(outline, skin)) + i.inside(outline, i.soft(3, path(curve([[0, 108], [snout + 8, 121], [snout, low + 4], [0, low + 6], [-snout, low + 4], [-snout - 8, 121]], true), belly, fade(0.62)) + oval(0, 78, W * 0.3, 24, light(skin, 0.3), fade(0.3))) + marks(ring) + scales(rng, ring, skin, size)) + modeled(i, outline, skin, W, top, low);
  // Bridge plates, nostrils, and the long mouth with its row of lip scales
  const my = low - 14, smile = { stern: 2.6, calm: 0.8, warm: -2.4 }[mood], seam: P[] = [[-snout - 3.4, my - 5 + smile], [-snout * 0.7, my + 0.6], [-snout * 0.25, my + 2.6], [0, my + 1], [snout * 0.25, my + 2.6], [snout * 0.7, my + 0.6], [snout + 3.4, my - 5 + smile]];
  let front = [0, 1, 2, 3].map((k) => path(curve(whole([[0, 80 + k * 7.4], [3.4 + k * 0.9, 81 + k * 7.4], [4.6 + k, 85 + k * 7.4], [0, 88.4 + k * 7.4]]), true), i.across([-6, 80], [7, 92], [0, light(skin, 0.36)], [0.5, blend(skin, accent, 0.16)], [1, dark(skin, 0.4)]), `stroke="${deep}" stroke-width=".7"`)).join('')
    + both((s) => i.soft(1, oval(s * snout * 0.36, my - 12, 4, 3.4, deep, fade(0.8))) + ink([[s * snout * 0.2, my - 11.4], [s * snout * 0.36, my - 14.4], [s * snout * 0.54, my - 12.4], [s * snout * 0.44, my - 10.4]], '#0b070d', 2.8) + ink([[s * snout * 0.16, my - 14.6], [s * snout * 0.38, my - 17], [s * snout * 0.6, my - 14.4]], light(skin, 0.55), 1.1, fade(0.75)));
  front += Array.from({ length: 9 }, (_, k) => { const [x, y] = along(seam, 0.14 + k * 0.09); return [-1, 1].map((v) => `<rect x="${f(x - 2.3)}" y="${f(v < 0 ? y - 5 : y + 0.5)}" width="4.6" height="4.4" rx="1.5" fill="${v < 0 ? light(skin, 0.14) : light(belly, 0.05)}" stroke="${deep}" stroke-width=".55" opacity=".92"/>`).join(''); }).join('') + ink(seam, '#0d070c', 2) + i.soft(1.2, ink(seam.map(([x, y]) => [x, y + 6] as P), deep, 3, fade(0.5)));
  if (mood !== 'warm' && !child) front += both((s) => path(poly([[s * snout * 0.56, my], [s * snout * 0.7, my - 0.4], [s * snout * 0.63, my + 5.4]]), '#f1ead9', 'stroke="#6f6555" stroke-width=".4"'));
  // Slit eyes beneath a heavy brow
  front += eyesAt(look.eyeCount, W * 0.6, ey, child ? 7.4 : 6.4, 15).map(({ x, y, r }) => {
    const s = Math.sign(x) || 1, low1 = mood === 'stern' ? 0.62 : mood === 'warm' ? 0.95 : 0.84, lids = curve([[x - s * r * 1.35, y + r * 0.35], [x - s * r * 0.3, y - r * low1], [x + s * r * 1.05, y - r * low1 * 0.72], [x + s * r * 1.45, y - r * 0.05], [x + s * r * 0.5, y + r * 0.82], [x - s * r * 0.6, y + r * 0.72]], true);
    return i.soft(1.8, oval(x, y, r * 1.8, r * 1.35, deep, fade(0.78))) + path(lids, eyes, `stroke="#0c070c" stroke-width="1.9"`) + i.inside(lids, iris(pen, x, y, r * 1.12, eyes, oval(x, y, r * 0.2, r * 0.95, '#06040a')) + path(curve([[x - r * 2, y - r * 1.2], [x + r * 2, y - r * 1.2], [x + r * 1.6, y - r * 0.4], [x - r * 1.6, y - r * 0.4]], true), '#0c070c', fade(0.35))) + path(lids, 'none', `stroke="${light(skin, 0.35)}" stroke-width=".5"`)
      + (x && y >= ey - 1 ? (() => { const v = { stern: 3.2, calm: 0, warm: -1.4 }[mood], d = curve([[x - s * r * 1.9, y - r * 0.5 + v], [x - s * r * 0.6, y - r * 1.4 + v * 0.5], [x + s * r * 0.9, y - r * 1.5], [x + s * r * 2.1, y - r * 0.7], [x + s * r * 1.4, y - r * 2.1], [x - s * r * 0.3, y - r * 2.3], [x - s * r * 1.7, y - r * 1.4 + v * 0.6]], true); return path(d, i.across([x, y - r * 2.4], [x, y - r * 0.6], [0, light(skin, 0.3)], [0.5, blend(skin, accent, 0.2)], [1, shadow(skin, 0.7)]), rim(d, skin, 0.9)) + i.inside(d, line([-1, 0, 1, 2].map((k) => `M${f(x + s * k * r * 0.72 - s * r * 0.3)} ${f(y - r * 2.6)}q${f(s * 1.6)} ${f(r)} ${f(s * 0.4)} ${f(r * 2.2)}`).join(''), deep, 0.8)); })() : '');
  }).join('') + creases(pen, W * 0.6, ey, 7, skin);
  return { back, neck, face: skull + front + crest, n, band: { y: 67, w: W * 0.98 }, top: hat ? Math.max(high, 20) : high, side };
}

// ---------------------------------------------------------------- mollusks

export function molluscoid(pen: Pen, marks: (ring: P[]) => string): Head {
  const { ink: i, rng, kin, look, skin, accent, eyes, age, mood, child, hat } = pen, W = 41 + look.build * 5, top = child ? 38 : 30, base = 122, deep = shadow(skin, 0.8), pale = light(skin, 0.42);
  const ring = whole([[0, top], [W * 0.56, top + 5], [W * 0.98, top + 27], [W * 1.02, 82], [W * 0.84, 101], [W * 0.74, 114], [W * 0.6, base + 2], [0, base + 6]]), outline = curve(ring, true), n = W * 0.6;
  /** An arm with a lit edge, a dark underside, and a row of suckers that grow smaller toward the tip */
  const arm = (x: number, len: number, sway: number, fat: number, c: string, cups: boolean) => {
    const p: P[] = [[x, base - 8], [x * 1.12 + sway * 0.15, base + len * 0.28], [x * 1.1 + sway * 0.8, base + len * 0.62], [x * 1.1 + sway * 0.7, base + len * 0.88], [x * 1.1 + sway * 1.3, base + len]], w = (t: number) => fat * (1 - t) ** 0.72 + 0.7, d = brush(p, w, 16);
    let out = path(brush(p.map(([a, b]) => [a + 2, b + 2.6] as P), w, 12), '#05040a', fade(0.34)) + path(d, i.across([x - fat, base], [x + fat, base + 6], [0, light(c, 0.24)], [0.45, c], [1, dark(c, 0.5)]), rim(d, c, 0.9)) + i.inside(d, dots(scatter(rng, [[x - 30, base - 8], [x + 30, base - 8], [x + 30, base + len], [x - 30, base + len]], 90), dark(accent, 0.2), 1.1, fade(0.5)) + ink(p.map(([a, b]) => [a - fat * 0.5, b] as P), light(c, 0.65), 1.8, fade(0.55)));
    if (cups) for (let k = 0; k < 11; k++) { const t = 0.1 + k * 0.078, [a, b] = along(p, t), r = w(t) * 0.36; out += oval(a + w(t) * 0.28, b, r * 1.15, r, light(accent, 0.45), `stroke="${dark(accent, 0.55)}" stroke-width=".55"`) + oval(a + w(t) * 0.28, b + 0.2, r * 0.5, r * 0.42, dark(accent, 0.62)); }
    return out;
  };
  const count = 6 + kin.int(0, 1); let far = '', near = '';
  for (let k = 0; k < count; k++) { const t = (k / (count - 1)) * 2 - 1; far += arm(t * W * 0.68, rng.range(66, 88) * (child ? 0.7 : 1), rng.range(-10, 10) + t * 20, 7, dark(skin, 0.36), false); }
  for (const k of [-2, 2, -1, 1, 0]) near += arm(k * W * 0.27, rng.range(50, 70) * (child ? 0.7 : 1) - Math.abs(k) * 3, rng.range(-12, 12) + k * 5, 7.6 + look.build * 2, k % 2 ? skin : light(skin, 0.07), true);
  // A wet, freckled mantle whose color cells open and close
  const cells = scatter(rng, ring, 620), wrinkles = [0, 1, 2, 3].map((k) => ink([[-W * 0.52, 74 - k * 9.6], [-W * 0.2, 70 - k * 10], [W * 0.18, 70.6 - k * 10], [W * 0.5, 75 - k * 9.6]], deep, 1.1, fade(0.16 + age * 0.55))).join('');
  const skull = path(outline, i.around([-13, top + 26], 88, [0, light(skin, 0.3)], [0.42, skin], [1, dark(skin, 0.42)]), rim(outline, skin)) + i.inside(outline, i.soft(6, oval(0, base - 6, W, 15, light(blend(skin, accent, 0.3), 0.15), fade(0.5))) + marks(ring) + dots(cells.slice(0, 170), dark(accent, 0.25), 1.7, fade(0.42)) + dots(cells.slice(170, 340), dark(accent, 0.4), 0.9, fade(0.55)) + dots(cells.slice(340), pale, 0.6, fade(0.55)) + wrinkles) + modeled(i, outline, skin, W, top, base)
    + i.inside(outline, i.soft(1.2, ink([[-W * 0.76, top + 30], [-W * 0.56, top + 14], [-W * 0.14, top + 7]], '#ffffff', 3.4, fade(0.62)) + oval(-W * 0.78, top + 40, 1.7, 3, '#ffffff', fade(0.5)) + ink([[W * 0.88, 66], [W * 0.93, 80], [W * 0.82, 96]], light(skin, 0.5), 2, fade(0.4))));
  let crest = '', back = far, high = top, side = W + 22;
  if (look.feature === 0) {
    const hood = curve([[-W * 0.98, 76], [-W * 0.9, top + 14], [-W * 0.34, top - 3], [W * 0.34, top - 3], [W * 0.9, top + 14], [W * 0.98, 76], [W * 0.72, 68], [W * 0.46, 60], [W * 0.22, 65], [0, 59], [-W * 0.22, 65], [-W * 0.46, 60], [-W * 0.72, 68]], true), c = blend(skin, accent, 0.62);
    crest = i.soft(2, path(hood, '#05040a', `transform="translate(1 3)" ${fade(0.4)}`)) + path(hood, i.around([-W * 0.34, top + 8], W * 1.9, [0, light(c, 0.4)], [0.4, c], [1, dark(c, 0.55)]), rim(hood, c)) + i.inside(hood, line(strands(rng, [[[-W, 80], [-W * 0.86, top + 20], [-6, top - 4]], [[-W * 0.4, 66], [-W * 0.32, top + 16], [-2, top - 4]], [[W * 0.4, 66], [W * 0.32, top + 16], [2, top - 4]], [[W, 80], [W * 0.86, top + 20], [6, top - 4]]] as P[][], 34), dark(c, 0.55), 0.7, fade(0.6)) + dots(scatter(rng, ring, 90, (_, y) => y < 64), light(c, 0.5), 1.6, fade(0.55)) + i.soft(1.2, ink([[-W * 0.66, top + 20], [-W * 0.46, top + 7], [-W * 0.08, top + 2]], '#ffffff', 3, fade(0.6))));
    high = top - 4;
  }
  if (look.feature === 1) {
    // A coiled shell, its whorls ribbed and banded
    const [cx, cy, r] = [0, child ? 48 : 40, W * (child ? 0.74 : 0.86)], disc = `M${f(cx - r)} ${cy}A${f(r)} ${f(r * 0.84)} 0 1 1 ${f(cx + r)} ${cy}A${f(r)} ${f(r * 0.84)} 0 1 1 ${f(cx - r)} ${cy}Z`, c = light(blend(accent, '#cbb28c', 0.35), 0.1), q = (a: number) => r * Math.exp(-a * 0.115), pt = (a: number, k = 1): P => [cx + Math.cos(a + 0.5) * q(a) * k, cy + Math.sin(a + 0.5) * q(a) * k * 0.84];
    const spiral = Array.from({ length: 74 }, (_, k) => pt(k * 0.32)); let ribs = '', bands = '';
    for (let k = 0; k < 92; k++) { const a = k * 0.2, p = pt(a, 0.99), e = pt(a + 0.16, 0.5); ribs += `M${f(p[0])} ${f(p[1])}Q${f((p[0] + e[0]) / 2 + (p[1] - cy) * 0.05)} ${f((p[1] + e[1]) / 2)} ${f(e[0])} ${f(e[1])}`; if (k % 7 < 2) bands += ribs.slice(ribs.lastIndexOf('M')); }
    crest = i.soft(3, path(disc, '#05040a', `transform="translate(2 5)" ${fade(0.5)}`)) + path(disc, i.around([cx - r * 0.35, cy - r * 0.4], r * 1.5, [0, light(c, 0.5)], [0.45, c], [1, dark(c, 0.55)]), rim(disc, c, 1.3)) + i.inside(disc, line(bands, dark(accent, 0.35), 4, fade(0.4)) + line(ribs, dark(c, 0.55), 0.55, fade(0.75)) + i.soft(1.4, line(curve(spiral.map(([x, y]) => [x + 1.2, y + 2] as P)), dark(c, 0.8), 4, fade(0.6)))) + line(curve(spiral), dark(c, 0.72), 1.5) + line(curve(spiral.slice(2).map(([x, y]) => [x + 0.8, y + 1.3] as P)), light(c, 0.55), 0.8, fade(0.8)) + i.inside(disc, i.soft(2, ink([[-r * 0.76, cy - r * 0.2], [-r * 0.5, cy - r * 0.56], [0, cy - r * 0.7]], '#ffffff', 4, fade(0.6))));
    high = cy - r * 0.84;
  }
  if (look.feature === 2) { for (const k of [-4, 4, -3, 3, -2, 2, -1, 1, 0]) { const x = k * W * 0.19, len = (child ? 22 : 38) - Math.abs(k) * 2.6, sway = rng.range(-5, 5) + k * 5, p: P[] = [[x, top + 14 + k * k * 0.7], [x * 1.1 + sway * 0.1, top - len * 0.3], [x * 1.15 + sway, top - len + 12]], c = k % 2 ? accent : dark(accent, 0.18), d = brush(p, (t) => 3.9 - t * 1.6); back += path(d, i.across([x - 4, 0], [x + 5, 0], [0, light(c, 0.35)], [0.5, c], [1, dark(c, 0.5)]), rim(d, c, 0.8)) + i.inside(d, line(Array.from({ length: 12 }, (_, q) => { const [a, b] = along(p, q / 12); return `M${f(a - 4)} ${f(b)}q4 1.6 8 0`; }).join(''), dark(c, 0.5), 0.5, fade(0.65))) + i.soft(2, oval(p[2][0], p[2][1], 6, 6, light(c, 0.3), fade(0.5))) + oval(p[2][0], p[2][1], 4.6, 4.9, i.around([p[2][0] - 1.6, p[2][1] - 2], 8, [0, light(c, 0.8)], [0.4, light(c, 0.3)], [1, dark(c, 0.4)]), rim('', c, 0.7)); } high = top - (child ? 16 : 32); }
  // Horizontal pupils, heavy lids
  // Eyes on stalks hang lower beneath a hat
  const stalk = look.feature === 3, root = hat ? 101 : 74, ey = stalk ? (hat ? 81 : top - 1) : 92;
  const sight = eyesAt(look.eyeCount, W * (stalk ? 0.62 : 0.56), ey, child ? 9.6 : 8.6, stalk ? 11 : 19).map(({ x, y, r }) => {
    const s = Math.sign(x) || 1, lidY = { stern: 0.42, calm: 0.66, warm: 0.8 }[mood], ball = curve(Array.from({ length: 12 }, (_, k) => [x + Math.cos((k / 12) * Math.PI * 2) * r * 1.12, y + Math.sin((k / 12) * Math.PI * 2) * r * 0.98] as P), true); let out = '';
    if (stalk) { const p: P[] = [[x * 0.62, root], [x * 0.95, root - (root - y) * 0.4], [x, y]], d = brush(p, (t) => 7.4 - t * 1.6); out += i.soft(2.2, oval(x * 0.62, root + 1, 13, 7, deep, fade(0.7))) + oval(x * 0.62, root, 10.4, 6, i.around([x * 0.62 - 3, root - 3], 14, [0, light(skin, 0.3)], [0.6, skin], [1, dark(skin, 0.3)]), rim('', skin, 0.8)) + path(d, i.across([x - 7, 0], [x + 8, 0], [0, light(skin, 0.3)], [0.45, skin], [1, dark(skin, 0.5)]), rim(d, skin, 0.9)) + i.inside(d, Array.from({ length: 8 }, (_, q) => { const [a, b] = along(p, q / 8); return ink([[a - 8, b - 1], [a, b + 1.6], [a + 8, b - 1]], deep, 1, fade(0.55)); }).join('')) + oval(x, y, r * 1.62, r * 1.5, i.around([x - r * 0.6, y - r * 0.8], r * 2.8, [0, light(skin, 0.4)], [0.45, skin], [1, dark(skin, 0.45)]), rim('', skin)); }
    else out += i.soft(2.4, oval(x + 0.6, y + 1.6, r * 1.8, r * 1.55, deep, fade(0.72))) + oval(x, y, r * 1.52, r * 1.36, i.around([x - r * 0.6, y - r * 0.8], r * 2.8, [0, light(skin, 0.36)], [0.5, blend(skin, accent, 0.25)], [1, dark(skin, 0.5)]), rim('', skin, 0.8));
    out += path(ball, eyes, 'stroke="#0b0810" stroke-width="1.5"') + i.inside(ball, iris(pen, x, y, r * 1.14, eyes, path(curve([[x - r * 0.78, y - r * 0.12], [x - r * 0.3, y + r * 0.12], [x, y + r * 0.02], [x + r * 0.3, y + r * 0.12], [x + r * 0.78, y - r * 0.12], [x + r * 0.6, y + r * 0.3], [x, y + r * 0.36], [x - r * 0.6, y + r * 0.3]], true), '#050309')) + path(curve([[x - r * 1.6, y - r * 1.5], [x + r * 1.6, y - r * 1.5], [x + r * 1.5, y - r * lidY + s * -0.6 * (mood === 'stern' ? 2 : 0)], [x, y - r * lidY - r * 0.12], [x - r * 1.5, y - r * lidY + s * 0.6 * (mood === 'stern' ? 2 : 0)]], true), i.across([x, y - r * 1.2], [x, y - r * lidY], [0, light(skin, 0.18)], [1, dark(blend(skin, accent, 0.2), 0.3)]), `stroke="${deep}" stroke-width="1.1"`));
    return out;
  }).join('') + (stalk ? '' : creases(pen, W * 0.56, 92, 10, skin));
  if (stalk) high = ey - (look.eyeCount > 2 ? 27 : 14);
  // The breathing siphon at the side of the mantle
  const sx = W * 0.92, siphon = path(brush([[W * 0.74, 100], [W * 0.98, 106], [W * 1.12, 116]], (t) => 6 - t * 1.2), i.across([W * 0.7, 98], [W * 1.1, 118], [0, light(skin, 0.18)], [1, dark(skin, 0.45)]), rim('', skin, 0.9)) + oval(sx + W * 0.2, 117.4, 4.2, 3.2, '#120a14', `stroke="${light(skin, 0.3)}" stroke-width="1.2" transform="rotate(38 ${f(sx + W * 0.2)} 117.4)"`);
  const neck = throat(pen, n, dark(skin, 0.24), () => dots(scatter(rng, [[-60, 116], [60, 116], [60, 194], [-60, 194]], 130), dark(accent, 0.3), 1.3, fade(0.5)));
  return { back, neck, face: siphon + near + skull + sight + crest, n, band: { y: top + 27, w: W * 0.88 }, top: hat ? Math.min(high, top) : high, side };
}

// ---------------------------------------------------------------- insects

export function insectoid(pen: Pen, marks: (ring: P[]) => string): Head {
  const { ink: i, rng, look, skin, accent, eyes, age, mood, child, hat } = pen, W = 33 + look.build * 5 + rng.range(-1, 1), top = 52, low = 128, deep = shadow(skin, 0.9), gloss = light(skin, 0.75), plate = dark(blend(skin, accent, 0.3), 0.12), n = W * 0.42;
  const ring = whole([[0, top], [W * 0.6, top + 3], [W * 0.98, top + 17], [W * 1.02, 84], [W * 0.8, 104], [W * 0.5, 118], [W * 0.34, low], [0, low + 2]]), outline = curve(ring, true);
  // Ringed neck, each segment overlapping the next
  let neck = '';
  for (let k = 7; k >= 0; k--) { const y = 124 + k * 7.4, w = n + 1 + k * 0.7, d = curve([[-w, y - 4], [0, y - 1], [w, y - 4], [w + 1.4, y + 3], [0, y + 8], [-w - 1.4, y + 3]], true), c = k % 2 ? plate : skin; neck += path(d, i.across([-w, y], [w, y], [0, light(c, 0.24)], [0.35, c], [1, dark(c, 0.62)]), rim(d, c, 0.9)) + ink([[-w * 0.8, y - 0.4], [-w * 0.3, y + 1.6], [w * 0.1, y + 2]], gloss, 1.4, fade(0.55)); }
  neck += i.soft(4, oval(3, 126, n + 8, 11, '#05040a', fade(0.6)));
  let back = '', crest = '', high = top, side = W + 18;
  /** Antennae with jointed segments; the feathered kind carries a comb of fine hairs */
  const antenna = (p: P[], feathered: boolean) => {
    let out = path(brush(p, (t) => 1.9 - t * 1.2, 16), i.across(p[0], p[p.length - 1], [0, dark(plate, 0.1)], [1, light(accent, 0.2)]), rim('', plate, 0.7)), hairs = '';
    if (feathered) for (let k = 3; k < 40; k++) { const t = k / 41, [x, y] = along(p, t), [x2, y2] = along(p, t + 0.02), a = Math.atan2(y2 - y, x2 - x), r = 12.5 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.7; for (const s of [-1, 1]) hairs += `M${f(x)} ${f(y)}Q${f(x + Math.cos(a + s * 1.15) * r * 0.6)} ${f(y + Math.sin(a + s * 1.15) * r * 0.6)} ${f(x + Math.cos(a + s * 0.8) * r)} ${f(y + Math.sin(a + s * 0.8) * r)}`; }
    out = (hairs && line(hairs, dark(accent, 0.45), 1.7, fade(0.9)) + line(hairs, light(accent, 0.2), 0.85)) + out + dots(Array.from({ length: 19 }, (_, k) => along(p, 0.05 + k * 0.05)), light(accent, 0.45), 1.3, fade(0.85));
    return out + both((s) => (s > 0 ? oval(p[0][0], p[0][1], 4.2, 3.7, i.around([p[0][0] - 1.4, p[0][1] - 1.4], 6, [0, light(plate, 0.5)], [0.5, plate], [1, dark(plate, 0.5)]), rim('', plate, 0.8)) : ''));
  };
  if (look.feature === 0) { crest = both((s) => antenna([[s * 9, 66], [s * 15, 44], [s * 27, 22], [s * 48, 13], [s * 66, 28]], false)); high = 9; side = 74; }
  if (look.feature === 2) { crest = both((s) => antenna([[s * 9, 66], [s * 18, 46], [s * 33, 28], [s * 52, 20]], true)); high = 10; side = 72; }
  if (look.feature === 1) {
    const p: P[] = [[0, 74], [-1, 52], [2, 32], [9, child ? 28 : 12]], d = brush(p, (t) => 8.6 * (1 - t) ** 0.72 + 0.6, 16);
    crest = i.soft(1.6, oval(2, 75, 13, 5, deep, fade(0.7))) + path(d, i.across([-9, 40], [10, 50], [0, light(plate, 0.45)], [0.4, plate], [1, dark(plate, 0.62)]), rim(d, plate)) + i.inside(d, line(strands(rng, [p.map(([x, y]) => [x - 7, y] as P), p.map(([x, y]) => [x + 7, y] as P)], 14), dark(plate, 0.6), 0.5, fade(0.6)) + ink(p.map(([x, y], k) => [x - 3.4 + k, y] as P), gloss, 2.2, fade(0.7))) + both((s) => antenna([[s * 11, 72], [s * 20, 58], [s * 34, 52]], false));
    high = child ? 24 : 8;
  }
  if (look.feature === 3) {
    const dome = curve([[-W * 1.06, 82], [-W * 1.02, 54], [-W * 0.5, 34], [0, 30], [W * 0.5, 34], [W * 1.02, 54], [W * 1.06, 82], [W * 0.6, 70], [0, 65], [-W * 0.6, 70]], true);
    crest = both((s) => antenna([[s * 10, 72], [s * 20, 62], [s * 38, 60]], false)) + i.soft(2, path(dome, '#05040a', `transform="translate(0 3)" ${fade(0.5)}`)) + path(dome, i.around([-W * 0.4, 42], W * 2, [0, light(accent, 0.45)], [0.35, accent], [1, dark(accent, 0.66)]), rim(dome, accent, 1.2)) + line('M0 30V65', dark(accent, 0.7), 1.3) + i.inside(dome, both((s) => [0, 1, 2].map((k) => { const [x, y] = [s * W * (0.34 + k * 0.23), 48 + k * 8]; return oval(x, y, 4.6 - k, 4 - k * 0.8, dark(accent, 0.6)) + oval(x - 0.5, y - 0.6, 2.8 - k * 0.6, 2.2 - k * 0.5, dark(accent, 0.35)); }).join('') + ink([[s * 4, 34], [s * W * 0.5, 40], [s * W * 0.92, 60]], dark(accent, 0.55), 0.8, fade(0.6))) + dots(scatter(rng, [[-W, 32], [W, 32], [W, 78], [-W, 78]], 190), dark(accent, 0.55), 0.7, fade(0.5)) + i.soft(1.4, ink([[-W * 0.86, 58], [-W * 0.62, 43], [-W * 0.16, 36]], '#ffffff', 3.4, fade(0.75))));
    high = 28;
  }
  // Mandibles and feelers around the mouth, drawn before the face shield that covers their roots
  const open = { stern: 0, calm: 1.6, warm: 4 }[mood], jaws = both((s) => {
    const p: P[] = [[s * W * 0.42, 112], [s * (W * 0.62 + open), 126], [s * (W * 0.42 + open), 142], [s * (4 + open * 0.8), 149]], d = brush(p, (t) => 6.4 * (1 - t) ** 0.62 + 0.5, 14);
    return path(d, i.across([s * W * 0.3, 112], [s * W * 0.5, 148], [0, light(plate, s < 0 ? 0.4 : 0.1)], [0.5, plate], [1, dark(plate, 0.66)]), rim(d, plate)) + [0.52, 0.66, 0.8].map((t) => { const [x, y] = along(p, t); return path(poly([[x - s * 2.4, y - 2.6], [x - s * 6.4, y - 1], [x - s * 2.6, y + 1.4]]), dark(plate, 0.3), rim('', plate, 0.6)); }).join('') + ink(p.map(([x, y]) => [x + s * 1.6, y - 1] as P), gloss, 1.3, fade(0.6));
  }) + both((s) => { const p: P[] = [[s * 6, 122], [s * 9, 136], [s * 5.4, 148], [s * 8, 157]]; return path(brush(p, (t) => 2.1 - t * 0.9), skin, rim('', skin, 0.7)) + [0.35, 0.68].map((t) => { const [x, y] = along(p, t); return oval(x, y, 2.1, 1.7, light(plate, 0.2), rim('', plate, 0.6)); }).join(''); });
  const skull = path(outline, i.around([-10, 68], 72, [0, light(skin, 0.34)], [0.42, skin], [1, dark(skin, 0.5)]), rim(outline, skin, 1.2)) + i.inside(outline, marks(ring) + dots(scatter(rng, ring, 260), deep, 0.65, fade(0.42)) + dots(scatter(rng, ring, 110), gloss, 0.45, fade(0.42))) + modeled(i, outline, skin, W, top, low, 0.85);
  // Seams between the plates of the head
  const shield = curve(whole([[0, 94], [W * 0.24, 96], [W * 0.34, 108], [W * 0.27, 119], [0, 122]]), true), lip = curve(whole([[0, 118], [W * 0.23, 118.4], [W * 0.18, 127], [0, 131]]), true);
  let front = line(`M0 ${top}V78M0 78Q${f(-W * 0.28)} 86 ${f(-W * 0.32)} 98M0 78Q${f(W * 0.28)} 86 ${f(W * 0.32)} 98`, deep, 1.1) + line(`M.9 ${top}V77`, gloss, 0.5, fade(0.5));
  front += [[lip, 118, 130], [shield, 94, 122]].map(([d, a, b]) => path(d as string, i.across([-W * 0.3, a as number], [W * 0.34, b as number], [0, light(plate, 0.42)], [0.45, plate], [1, dark(plate, 0.56)]), rim('', plate)) + i.inside(d as string, i.soft(1, ink([[-W * 0.2, (a as number) + 4], [-W * 0.08, (a as number) + 3], [W * 0.06, (a as number) + 3.4]], '#ffffff', 2.4, fade(0.6))) + dots(scatter(rng, [[-12, a as number], [12, a as number], [12, b as number], [-12, b as number]], 34), deep, 0.7, fade(0.6)))).join('');
  // Compound eyes: a honeycomb of lenses, with a dark spot that seems to look back
  const cell = i.tile(3.4, 5.9, `<path d="M1.7 0L3.4 1V2.95L1.7 3.9L0 2.95V1ZM1.7 3.9V5.9" fill="none" stroke="${dark(eyes, 0.75)}" stroke-width=".5"/><path d="M.7 1.4L1.7.8" stroke="${light(eyes, 0.7)}" stroke-width=".5"/>`), size = child ? 1.12 : 1;
  front += eyesAt(look.eyeCount, W * 0.66, 82, 7, 18).map(({ x, y, r }) => {
    const s = Math.sign(x), big = r > 6 && s, [rx, ry] = big ? [10.2 * size, 15.4 * size] : [r * 0.62, r * 0.62], d = `M${f(x - rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 1 ${f(x + rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 1 ${f(x - rx)} ${f(y)}Z`, turn = big ? `transform="rotate(${s * (mood === 'stern' ? 24 : 16)} ${f(x)} ${f(y)})"` : '';
    return `<g ${turn}>${i.soft(1.6, oval(x, y + 1, rx + 2.6, ry + 2.4, deep, fade(0.75)))}${path(d, i.around([x - rx * 0.4, y - ry * 0.45], ry * 1.7, [0, light(eyes, 0.5)], [0.35, eyes], [0.8, dark(eyes, 0.62)], [1, dark(eyes, 0.85)]), `stroke="${light(plate, 0.15)}" stroke-width="1.9"`)}${path(d, 'none', `stroke="#08050b" stroke-width=".8"`)}${big ? i.inside(d, path(d, cell, fade(0.85)) + i.soft(1.4, oval(x + 0.4, y + 1.4, rx * 0.3, ry * 0.26, '#060309', fade(0.75)))) : ''}${i.inside(d, i.soft(0.8, oval(x - rx * 0.36, y - ry * 0.5, rx * 0.34, ry * 0.18, '#ffffff', fade(0.85))) + ink([[x + rx * 0.4, y + ry * 0.66], [x + rx * 0.76, y + ry * 0.26], [x + rx * 0.82, y - ry * 0.12]], light(eyes, 0.7), 1.3, fade(0.6)))}</g>`;
  }).join('');
  if (look.feature !== 3) front += [[0, 63], [-4.6, 68.6], [4.6, 68.6]].map(([x, y]) => oval(x, y, 1.9, 1.9, i.around([x - 0.6, y - 0.7], 2.6, [0, '#ffffff'], [0.4, light(accent, 0.2)], [1, dark(accent, 0.6)]), 'stroke="#0a060c" stroke-width=".5"')).join('');
  // Stiff hairs at the edge, thicker with age
  const hairs = Array.from({ length: 30 + Math.round(age * 60) }, () => { const [x, y] = rng.pick(ring), k = rng.range(0.9, 1); return `M${f(x * k + rng.range(-3, 3))} ${f(y * 1 + rng.range(-4, 4))}l${f(Math.sign(x || 1) * rng.range(1.6, 4.4))} ${f(rng.range(-3, 1))}`; }).join('');
  return { back, neck, face: jaws + line(hairs, age > 0.5 ? '#b9b4b0' : dark(accent, 0.3), 0.55, fade(0.75)) + skull + front + crest, n: Math.max(n, 13), band: { y: look.feature === 3 ? 60 : 67, w: W * 1.02 }, top: hat ? Math.max(high, 20) : high, side };
}
