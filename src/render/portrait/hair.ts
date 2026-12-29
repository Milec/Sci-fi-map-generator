import type { PRNG } from '../../sim/prng';
import { blend } from '../../sim/species';
import { both, brush, curve, dark, dots, f, fade, flip, light, line, oval, path, scatter, strands, swath, type P, type Pen } from './pen';

/** Hair and beards, combed strand by strand. */

export interface Tones { base: string; deep: string; lit: string; shine: string }
export const tones = (color: string, grey: number): Tones => {
  const base = blend(color, '#b9b8ba', grey * 0.9);
  return { base, deep: dark(base, 0.52), lit: light(base, 0.2), shine: light(base, 0.46) };
};

/** A mass of hair that runs along guide curves. */
export function lock({ ink, rng }: Pen, t: Tones, guides: P[][], n: number, { gloss = [0.3, 0.5] as [number, number], loose = 0.8, edge = true } = {}): string {
  const d = swath(guides), xs = guides.flat().map((p) => p[0]), ys = guides.flat().map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return path(d, ink.across([x0, y0], [x0 + (x1 - x0) * 0.5, y1], [0, light(t.base, 0.07)], [0.5, t.base], [1, dark(t.base, 0.3)]), edge ? `stroke="${dark(t.base, 0.62)}" stroke-width=".9" stroke-linejoin="round"` : '')
    + line(strands(rng, guides, n, 0, 1, loose), t.deep, 0.75, fade(0.62)) + line(strands(rng, guides, Math.round(n * 0.7), 0.05, 0.95, loose), t.lit, 0.5, fade(0.6))
    + line(strands(rng, guides, Math.round(n * 0.55), gloss[0], gloss[1], loose), t.shine, 0.9, fade(0.26)) + line(strands(rng, guides, Math.round(n * 0.7), gloss[0] + 0.03, gloss[1] - 0.03, loose), t.shine, 0.5, fade(0.45));
}

/** Curls that fill an outline, each a small coil with light on its upper side. */
export function curls({ ink, rng }: Pen, t: Tones, ring: P[], size: number, n: number): string {
  let edge = '', coils = '', lights = '', shades = '';
  const count = ring.length * 3;
  for (let i = 0; i < count; i++) {
    const a = ring[Math.floor(i / 3)], b = ring[(Math.floor(i / 3) + 1) % ring.length], k = (i % 3) / 3, r = size * rng.range(0.85, 1.25);
    edge += `M${f(a[0] + (b[0] - a[0]) * k - r)} ${f(a[1] + (b[1] - a[1]) * k)}a${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0`;
  }
  const ys = ring.map((p) => p[1]), xs = ring.map((p) => p[0]), top = Math.min(...ys), low = Math.max(...ys), left = Math.min(...xs), right = Math.max(...xs);
  for (const [x, y] of scatter(rng, ring, n)) {
    const r = size * rng.range(0.5, 0.95), a = rng.range(0, Math.PI * 2), c = Math.cos(a) * r, s = Math.sin(a) * r;
    coils += `M${f(x + c)} ${f(y + s)}A${f(r)} ${f(r)} 0 1 1 ${f(x - s)} ${f(y + c)}Q${f(x)} ${f(y + r * 0.2)} ${f(x + c * 0.3)} ${f(y + s * 0.3)}`;
    const lit = (x - left) / (right - left) + (y - top) / (low - top);
    if (lit < 0.95) lights += `M${f(x - r * 0.7)} ${f(y - r * 0.3)}A${f(r * 0.8)} ${f(r * 0.8)} 0 0 1 ${f(x + r * 0.3)} ${f(y - r * 0.75)}`;
    else if (lit > 1.15) shades += `M${f(x - r * 0.4)} ${f(y + r * 0.6)}A${f(r * 0.8)} ${f(r * 0.8)} 0 0 0 ${f(x + r * 0.7)} ${f(y + r * 0.2)}`;
  }
  const fill = ink.across([left, top], [right * 0.8, low], [0, light(t.base, 0.1)], [0.45, t.base], [1, dark(t.base, 0.42)]);
  return path(edge, fill, `stroke="${dark(t.base, 0.6)}" stroke-width="1.2"`) + path(edge, fill) + path(curve(ring, true), fill)
    + line(coils, t.deep, 0.85, fade(0.6)) + line(shades, dark(t.base, 0.75), 1.1, fade(0.5)) + line(lights, t.shine, 0.8, fade(0.55));
}

export type Style = 'cropped' | 'parted' | 'swept' | 'curly' | 'round' | 'receding' | 'shaved' | 'long' | 'wavy' | 'bob' | 'bun' | 'tail' | 'braid' | 'ringlets';
const SHORT: Style[] = ['cropped', 'parted', 'swept', 'parted', 'swept'], LONG: Style[] = ['long', 'wavy', 'tail', 'braid', 'bun'];

/** How a person wears their hair: 0 varied, 1 long, 2 cropped, 3 shaved. Curls run in the family. */
export function styleFor({ kin, rng, age, child, woman, hat }: Pen, feature: number, curly: number): { style: Style; coiled: boolean } {
  const coiled = kin.chance(curly), pick = (from: Style[]) => rng.pick(from);
  if (feature === 3 && !child) return { style: 'shaved', coiled };
  if (feature === 2 || (child && !woman)) return { style: coiled ? 'curly' : pick(['cropped', 'parted', 'cropped']), coiled };
  if (!woman && feature === 0) {
    if (age > 0.45 && rng.chance(age)) return { style: rng.chance(0.3) ? 'shaved' : 'receding', coiled };
    if (coiled) return { style: hat ? 'curly' : pick(['curly', 'round', 'curly']), coiled };
    return { style: rng.chance(0.14) ? pick(['long', 'wavy']) : pick(SHORT), coiled };
  }
  if (coiled) return { style: hat ? 'ringlets' : pick(['ringlets', 'round', 'ringlets', 'braid', 'bun']), coiled };
  if (!woman) return { style: pick(['long', 'wavy', 'tail']), coiled };
  return { style: feature === 1 ? pick(LONG) : pick([...LONG, 'bob', 'bob', 'wavy', 'parted']), coiled };
}

export interface Hairdo { back: string; front: string; /** How far it stands out from the skull at the brim of a hat */ out: number; top: number; side: number }

/** Hair on a skull that is `W` to either side, with its crown at `crown` and the hairline at `L`. */
export function hairdo(pen: Pen, style: Style, coiled: boolean, t: Tones, { W, crown, L }: { W: number; crown: number; L: number }): Hairdo {
  const { rng, hat, woman, child } = pen;
  const lift = hat ? 0.35 : 1, side = rng.chance(0.5) ? 1 : -1, C = crown;
  let back = '', front = '', out = 2, top = C - 4, wide = W + 6;
  const comb = (guides: P[][], n: number, o = {}) => lock(pen, t, guides, n, o);
  /** Hair combed from the hairline over the top of the head */
  const drawnBack = (v: number, ear: number) => {
    const g: P[][] = [], R = W + 1.4 + v * 0.3, H = 80 - C + v, dome = (deg: number, s: number): P => [s * Math.cos(deg * Math.PI / 180) * R, 80 - Math.sin(deg * Math.PI / 180) * H];
    for (let i = -4; i <= 4; i++) {
      const a = Math.abs(i) / 4, s = Math.sign(i), x = i * W * 0.235, y0 = L + a ** 2.4 * 11 + (a === 1 ? ear : 0), high = C - v;
      g.push(a === 1 ? [[s * (W - 1.8), y0 + 4], dome(6, s), dome(30, s), dome(54, s), dome(74, s)] : [[x, y0], [x * 1.06, y0 - 6 - a * 3], [x * 0.98, (y0 + high) / 2 + a * 3], [x * 0.7, high + 4 + a * 7], [x * 0.3, high + a]]);
    }
    return comb(g, 46, { gloss: [0.25, 0.55] });
  };
  /** Hair that falls from the parting past the face and down to `end` */
  const fall = (s: 1 | -1, p: number, v: number, end: number, wave: number, curl: number, thick: number): P[][] => {
    const w = (y: number, k: number) => Math.sin(y * 0.12 + k + s) * wave;
    const row = (k: number): P[] => {
      const xi = W - 3.5 + k * (v + 5 + thick), low = end + [0, 9, 6, -7][Math.round(k / 0.35)] * (curl ? 0.3 : 1);
      const y = [L - 1 - k * (L - C + v), L - 1 - k * (L - C + v * 0.9), 78 - k * 12, 104, low - 16, low];
      return [[p, y[0]], [p + (s * W - p) * (0.55 + k * 0.1), y[1] + 3 - k * 3], [s * (xi - 1), y[2]], [s * (xi + 1.5 + w(y[3], k)), y[3]], [s * (xi + (curl ? 0 : 5 + k * 3) + w(y[4], k)), y[4]], [s * (xi + (curl ? 1 - 14 * (0.4 + k * 0.6) : -1 - k * 5) + w(low, k)), low]];
    };
    return [0, 0.35, 0.7, 1].map(row);
  };
  const behind = (end: number, v: number) => {
    const x = W + v;
    return path(curve([[0, C - 2], [x * 0.8, C + 10], [x + 4, 90], [x + 5, end - 18], [x - 4, end], [0, end + 5], [-x + 4, end], [-x - 5, end - 18], [-x - 4, 90], [-x * 0.8, C + 10]], true), dark(t.base, 0.5), `stroke="${dark(t.base, 0.7)}" stroke-width=".9"`)
      + line(strands(rng, [-1, -0.4, 0.4, 1].map((k) => [[k * W * 0.9, 80], [k * x, 110], [k * x, end - 4]] as P[]), 26), dark(t.base, 0.72), 0.9, fade(0.7));
  };
  const loose = (x: number, y0: number, y1: number) => both((s) => path(brush([[s * x, y0], [s * (x + 3.5), y0 + (y1 - y0) * 0.4], [s * (x - 0.5 + rng.range(0, 3)), y1]], (k) => 1.1 * (1 - k)), t.base, `stroke="${t.deep}" stroke-width=".3"`));
  const sideburns = (y: number) => both((s) => comb([[[s * (W - 5), 76], [s * (W - 3.6), 86], [s * (W - 2.6), y]], [[s * (W + 1.5), 74], [s * (W + 1.4), 86], [s * (W - 0.4), y - 1]]] as P[][], 8, { gloss: [0.1, 0.3] }));

  switch (style) {
    case 'cropped': {
      const ring: P[] = [[W + 1.4, 88], [W + 2.2, 72], [W * 0.84 + 1.6, C + 9], [W * 0.45, C - 1.2], [0, C - 3], [-W * 0.45, C - 1.2], [-W * 0.84 - 1.6, C + 9], [-W - 2.2, 72], [-W - 1.4, 88], [-W + 3, 82], [-W * 0.8, L + 8], [-W * 0.45, L + 0.5], [0, L - 1], [W * 0.45, L + 0.5], [W * 0.8, L + 8], [W - 3, 82]];
      const d = curve(ring, true), tuft = (n: number, long: number) => scatter(rng, ring, n).map(([x, y]) => `M${f(x)} ${f(y)}q${f(x * 0.02 + rng.range(-0.6, 0.6))} ${f(-long * 0.5)} ${f(x * 0.05 + rng.range(-1, 1))} ${f(y > 70 ? long : -long)}`).join('');
      front += path(d, pen.ink.across([-W, C], [W * 0.6, 90], [0, light(t.base, 0.08)], [0.5, t.base], [1, dark(t.base, 0.35)]), `stroke="${dark(t.base, 0.55)}" stroke-width=".7"`) + pen.ink.inside(d, line(tuft(420, 4), t.deep, 0.6, fade(0.6)) + line(tuft(170, 3.4), t.lit, 0.45, fade(0.7)) + pen.ink.soft(2.5, oval(-11, C + 8, 12, 4, t.shine, fade(0.28))));
      break;
    }
    case 'parted': {
      const p = side * -W * 0.36, v = 5.5 * lift + (woman ? 1 : 0);
      const part = (s: 1 | -1, big: boolean): P[][] => [
        [[p, L - 1], [p + s * (big ? 13 : 5), L - 5], [s * (W * 0.7), L + 3], [s * (W - 4.5), 78]],
        [[p, L - 8], [p + s * (big ? 14 : 6), C + 6 - v * 0.5], [s * (W * 0.86), C + 18], [s * (W - 1), 84]],
        [[p, C - v * 0.4], [p + s * (big ? 15 : 7), C - v], [s * (W + v * 0.4), C + 14], [s * (W + 1.4), 90]],
      ];
      front += sideburns(woman ? 90 : 97) + comb(part(-side as 1 | -1, false), 26) + comb(part(side as 1 | -1, true), 44);
      top = C - v - 2;
      break;
    }
    case 'swept': { const v = 7 * lift; front += sideburns(96) + drawnBack(v, 12); top = C - v - 1; break; }
    case 'curly': {
      const v = (child ? 6 : 5) * lift, ring: P[] = [];
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (i / 12) * 1.12 - Math.PI * 0.06; ring.push([Math.cos(a) * (W + v * 0.5), 80 - Math.sin(a) * (80 - C + v)]); }
      ring.push([-W + 4, 78], [-W * 0.7, L + 5], [-W * 0.3, L + 1], [W * 0.3, L + 1], [W * 0.7, L + 5], [W - 4, 78]);
      front += curls(pen, t, ring, 3.1, 260);
      top = C - v - 5; out = 4;
      break;
    }
    case 'round': {
      const r = W + 17, ring: P[] = [];
      for (let i = 0; i <= 14; i++) { const a = Math.PI * (i / 14) * 1.3 - Math.PI * 0.15; ring.push([Math.cos(a) * r, 74 - Math.sin(a) * 45]); }
      ring.push([-W + 0, 96], [-W + 2, 80], [-W * 0.72, L + 5], [-W * 0.3, L], [W * 0.3, L], [W * 0.72, L + 5], [W - 2, 80], [W, 96]);
      back += curls(pen, { ...t, base: dark(t.base, 0.3) }, Array.from({ length: 14 }, (_, i) => [Math.cos((i / 14) * Math.PI * 2) * (r - 3), 76 + Math.sin((i / 14) * Math.PI * 2) * 36] as P), 3.4, 160);
      front += curls(pen, t, ring, 3.4, 520);
      top = 24; out = 14; wide = r + 5;
      break;
    }
    case 'receding': {
      both((s) => { front += comb([[[s * (W - 5), 70], [s * (W - 2.5), 80], [s * (W - 3), 95]], [[s * (W - 3), C + 13], [s * (W + 2.6), 74], [s * (W + 0.5), 95]]] as P[][], 22); return ''; });
      front += line(strands(rng, [[[-15, L - 6], [-10, C + 3], [-4, C - 1]], [[16, L - 6], [12, C + 3], [6, C - 1]]] as P[][], 15), t.base, 0.6, fade(0.75));
      break;
    }
    case 'long': case 'wavy': {
      const wave = style === 'wavy' ? 3 : 0.9, end = rng.range(158, 184), v = 5 * lift, p = rng.range(-9, 9);
      back += behind(end - 14, v + 3);
      both((s) => { front += comb(fall(s, p, v, end + rng.range(-5, 5), wave, 0, woman ? 3 : 1), 42, { gloss: [0.32, 0.5] }); return ''; });
      top = C - v - 1; wide = W + v + 11; out = v * 0.6 + 2;
      break;
    }
    case 'bob': {
      const v = 6 * lift, end = rng.range(126, 136), bangs = !hat && rng.chance(0.5), p = bangs ? 0 : rng.range(-10, 10);
      back += behind(end - 4, v + 2);
      both((s) => { front += comb(fall(s, p, v, end, 0.4, 1, 3), 42, { gloss: [0.3, 0.48] }); return ''; });
      if (bangs) front += comb([-1, -0.5, 0, 0.5, 1].map((k) => [[k * 9, C - v + Math.abs(k)], [k * 21, C + 6], [k * (W - 5), 74 + Math.abs(k) * 2], [k * (W - 4), 82 + Math.abs(k) * 5]] as P[]), 46, { gloss: [0.35, 0.6] });
      top = C - v - 1; wide = W + v + 9; out = v * 0.6 + 2;
      break;
    }
    case 'bun': case 'tail': case 'braid': {
      const v = 3.2 * lift;
      if (style === 'bun') {
        const y = hat ? 100 : C - 6, r = hat ? 0 : 12.5;
        if (r) back += oval(0, y - 2, r, r - 1, dark(t.base, 0.45), `stroke="${dark(t.base, 0.65)}" stroke-width="1"`) + (coiled ? curls(pen, t, Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * Math.PI * 2) * r, y + Math.sin((i / 10) * Math.PI * 2) * (r - 1.5)] as P), 2.6, 90)
          : comb([[[-r, y + 6], [-r - 1, y - 6], [0, y - 13], [r + 1, y - 5], [r, y + 6]], [[-4, y + 8], [-5, y - 1], [0, y - 5], [5, y], [4, y + 8]]] as P[][], 30, { gloss: [0.2, 0.45] }) + comb([[[-6, y + 6], [-4, y - 2], [3, y - 5]], [[7, y + 6], [8, y - 1], [4, y - 6]]] as P[][], 14));
        if (r) top = y - 15;
      } else top = C - v - 2;
      if (coiled) {
        const ring: P[] = [];
        for (let i = 0; i <= 12; i++) { const a = Math.PI * (i / 12) * 1.08 - Math.PI * 0.04; ring.push([Math.cos(a) * (W + 1.4), 80 - Math.sin(a) * (80 - C + v)]); }
        ring.push([-W + 3, 82], [-W * 0.72, L + 5], [-W * 0.3, L], [W * 0.3, L], [W * 0.72, L + 5], [W - 3, 82]);
        front += curls(pen, t, ring, 1.7, 420);
      } else front += drawnBack(v, 10) + (woman ? loose(W - 3, 80, rng.range(108, 122)) : '');
      if (style === 'tail') {
        const s = side, end = rng.range(184, 206);
        front += comb([[[s * (W - 6), 108], [s * (W + 1), 128], [s * (W - 2), 152], [s * (W - 8), end]], [[s * (W - 1), 104], [s * (W + 11), 124], [s * (W + 9), 154], [s * (W - 3), end - 8]], [[s * (W + 1), 98], [s * (W + 17), 118], [s * (W + 17), 152], [s * (W + 1), end - 16]]] as P[][], 40, { gloss: [0.2, 0.4] });
        wide = W + 18;
      }
      if (style === 'braid') {
        // Lobes that cross over one another, each combed toward the middle
        const s = side, spine: P[] = [[s * (W - 1), 104], [s * (W + 9), 124], [s * (W + 7), 150], [s * (W + 1), 178], [s * (W - 3), 200]];
        for (let i = 0; i < 15; i++) {
          const k = i / 15, [x, y] = along2(spine, k), w = 7.6 - k * 3, h = i % 2 ? 1 : -1;
          front += comb([[[x + h * w, y - 6], [x + h * w * 0.6, y + 3], [x - h * w * 0.35, y + 8]], [[x + h * w * 0.1, y - 7], [x - h * w * 0.2, y - 1], [x - h * w * 0.7, y + 3]]] as P[][], 8, { gloss: [0.2, 0.5], loose: 0.2 });
        }
        front += line(`M${f(spine[4][0] - 4)} 199h8`, dark(pen.accent, 0.1), 2.6) + comb([[[spine[4][0] - 3, 201], [spine[4][0] - 4, 208], [spine[4][0] - 2, 216]], [[spine[4][0] + 3, 201], [spine[4][0] + 4, 208], [spine[4][0] + 1, 217]]] as P[][], 10);
        wide = W + 17;
      }
      break;
    }
    case 'ringlets': {
      const v = 6 * lift, ring: P[] = [], x = W + v + 6;
      for (let i = 0; i <= 10; i++) { const a = Math.PI * (i / 10); ring.push([Math.cos(a) * (W + v), 72 - Math.sin(a) * (72 - C + v)]); }
      ring.push([-x, 96], [-x - 1, 124], [-W - 4, 142], [-W + 3, 124], [-W + 3.5, 92], [-W * 0.78, 74], [-W * 0.3, L + 1], [W * 0.3, L + 1], [W * 0.78, 74], [W - 3.5, 92], [W - 3, 124], [W + 4, 142], [x + 1, 124], [x, 96]);
      back += path(curve([[0, C], [x - 3, 84], [x - 2, 130], [0, 148], [-x + 2, 130], [-x + 3, 84]], true), dark(t.base, 0.55));
      front += curls(pen, t, ring, 3.8, 520);
      top = C - v - 5; wide = x + 6; out = v + 2;
      break;
    }
  }
  return { back, front, out, top, side: wide };
}
function along2(p: P[], t: number): P { const u = t * (p.length - 1), i = Math.min(p.length - 2, Math.floor(u)), k = u - i; return [p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k]; }

/** A beard along the jaw, `long` below the chin, and a moustache. */
export function beard(pen: Pen, t: Tones, { W, jaw, chin, mouth }: { W: number; jaw: number; chin: number; mouth: number }, long: number): string {
  const row: [x: number, from: number, to: number, end: number][] = [[W - 1.2, 93, 108, W - 2], [jaw - 0.5, 110, 125, jaw + 0.5], [jaw * 0.66, mouth + 1, chin - 1 + long * 0.4, jaw * 0.62], [7.5, mouth + 5.4, chin + 2 + long * 0.8, 7], [0, mouth + 6.6, chin + 3.5 + long, 0]];
  const right = row.map(([x, a, b, e]) => [[x, a], [(x + e) / 2 + 0.6, (a + b) / 2], [e, b]] as P[]), guides = [...right.slice(0, -1).map((g) => flip(g, -1)), ...right.slice().reverse()];
  const lip = both((s) => lock(pen, t, [[[s * 0.6, mouth - 5.6], [s * 7, mouth - 5.8], [s * 13.5, mouth + 2.5]], [[s * 0.4, mouth - 2.9], [s * 6, mouth - 2.2], [s * 11.6, mouth + 4.6]]] as P[][], 16, { gloss: [0.2, 0.5], loose: 0.3 }));
  return lock(pen, t, guides, 74, { gloss: [0.25, 0.5], loose: 1.4 }) + lip;
}

/** The dark dots of a close shave. */
export const stubble = (rng: PRNG, ring: P[], color: string, n: number, keep?: (x: number, y: number) => boolean) => dots(scatter(rng, ring, n, keep), color, 0.42, fade(0.4));
