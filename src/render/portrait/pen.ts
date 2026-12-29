import { blend } from '../../sim/species';
import type { PRNG } from '../../sim/prng';
import type { SpeciesLook } from '../../types/galaxy';

/**
 * Drawing tools for portraits: smooth outlines, tapered ink lines, combed strands, and shading.
 * The figure stands on a sheet 200 wide and 220 high, with x measured from its middle.
 */

export type Garb = 'crown' | 'uniform' | 'civic' | 'corporate' | 'clergy' | 'gestalt' | 'noble' | 'plain';
export type Mood = 'stern' | 'calm' | 'warm';
export type P = readonly [x: number, y: number];

export interface Pen {
  ink: Ink;
  /** The person's own numbers, and those they share with relatives */
  rng: PRNG;
  kin: PRNG;
  look: SpeciesLook;
  skin: string;
  accent: string;
  eyes: string;
  age: number;
  mood: Mood;
  child: boolean;
  woman: boolean;
  /** Wears something that covers the crown */
  hat: boolean;
}

export interface Head {
  /** Behind the body, the neck, the head itself, and whatever falls over the shoulders */
  back: string;
  neck: string;
  face: string;
  /** Half the width of the neck */
  n: number;
  /** Where the rim of a hat sits: its height on the sheet and half its width */
  band: { y: number; w: number };
  /** The highest and widest that the drawing reaches */
  top: number;
  side?: number;
}

export const f = (n: number) => String(Math.round(n * 10) / 10);
export const dark = (c: string, t: number) => blend(c, '#130c1a', t);
export const light = (c: string, t: number) => blend(c, '#fff6e6', t);
/** The shade a color takes when little light reaches it: deeper and a little warmer or cooler than black would make it. */
export const shadow = (c: string, t: number) => blend(blend(c, '#3a1626', t * 0.55), '#0d0a18', t * 0.6);
export const lightness = (c: string) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255); return v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11; };
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

export const path = (d: string, fill: string, more = '') => `<path d="${d}" fill="${fill}"${more && ` ${more}`}/>`;
export const line = (d: string, stroke: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${Math.round(width * 100) / 100}" stroke-linecap="round" stroke-linejoin="round"${more && ` ${more}`}/>`;
export const oval = (x: number, y: number, rx: number, ry: number, fill: string, more = '') => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}"${more && ` ${more}`}/>`;
export const group = (inner: string, more: string) => (inner ? `<g ${more}>${inner}</g>` : '');
export const fade = (t: number) => `opacity="${Math.round(t * 100) / 100}"`;
/** The same drawing on both sides. */
export const both = (draw: (side: 1 | -1) => string) => draw(-1) + draw(1);
export const flip = (points: readonly P[], s: number): P[] => points.map(([x, y]) => [x * s, y]);

/** A smooth curve through points. */
export function curve(p: readonly P[], closed = false): string {
  const n = p.length, at = (i: number) => (closed ? p[(i + n) % n] : p[clamp(i, 0, n - 1)]);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return closed ? `${d}Z` : d;
}
export const poly = (p: readonly P[]) => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
/** Both halves of a shape, from its right half, listed from the top of the middle to the bottom of the middle. */
export const whole = (half: readonly P[]): P[] => [...half, ...flip(half.slice(1, -1).reverse(), -1)];
export const mirrored = (half: readonly P[]) => curve(whole(half), true);

/** A point part of the way along a smooth curve. */
export function along(p: readonly P[], t: number): P {
  const n = p.length - 1, u = clamp(t) * n, i = Math.min(n - 1, Math.floor(u)), k = u - i;
  const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(n, i + 2)];
  const q = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * k + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * k * k + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * k * k * k);
  return [q(0), q(1)];
}
const round2 = (n: number) => Math.round(n * 100) / 100;
/** The outline of a brush stroke along points. `width` says how thick it is from 0 to 1 along its length. */
export function brush(p: readonly P[], width: (t: number) => number, steps = 9): string {
  const left: P[] = [], right: P[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, [x, y] = along(p, t), [x0, y0] = along(p, t - 0.02), [x1, y1] = along(p, t + 0.02), l = Math.hypot(x1 - x0, y1 - y0) || 1, w = width(t);
    left.push([x - ((y1 - y0) / l) * w, y + ((x1 - x0) / l) * w]);
    right.unshift([x + ((y1 - y0) / l) * w, y - ((x1 - x0) / l) * w]);
  }
  const ring = [...left, ...right], n = ring.length, mid = (i: number) => { const a = ring[i % n], b = ring[(i + 1) % n]; return `${round2((a[0] + b[0]) / 2)} ${round2((a[1] + b[1]) / 2)}`; };
  let d = `M${mid(0)}`;
  for (let i = 1; i <= n; i++) d += `Q${round2(ring[i % n][0])} ${round2(ring[i % n][1])} ${mid(i)}`;
  return `${d}Z`;
}
/** An ink line that swells in the middle and ends in points. */
export const ink = (p: readonly P[], color: string, width: number, more = '') => path(brush(p, (t) => width * 0.5 * Math.sin(Math.PI * (0.04 + t * 0.92)) ** 0.7, 8), color, more);

const between = (guides: readonly (readonly P[])[], t: number): P[] => {
  const u = clamp(t) * (guides.length - 1), i = Math.min(guides.length - 2, Math.floor(u)), k = u - i;
  return guides[i].map(([x, y], j) => [x + (guides[i + 1][j][0] - x) * k, y + (guides[i + 1][j][1] - y) * k]);
};
/** The area that a row of guide curves covers. All of them have the same number of points. */
export const swath = (guides: readonly (readonly P[])[]) => {
  const a = guides[0], b = guides[guides.length - 1];
  const joint = (p: P[]) => curve(p).replace(/^M[^C]*/, '');
  const ends = guides.map((g) => g[g.length - 1]), starts = guides.map((g) => g[0]).reverse();
  return `${curve(a)}${joint(ends)}${joint([...b].reverse())}${joint(starts)}Z`;
};
/** Strands that run between guide curves. `from` and `to` are the part of their length that is drawn. */
export function strands(rng: PRNG, guides: readonly (readonly P[])[], n: number, from = 0, to = 1, loose = 0.8): string {
  let d = '';
  for (let i = 0; i < n; i++) {
    const g = between(guides, (i + rng.next()) / n), a = clamp(from + rng.range(-0.06, 0.12)), b = clamp(to - rng.range(-0.06, 0.16));
    const steps = Math.max(2, Math.ceil(g.length * (b - a))), off = rng.range(-loose, loose);
    d += curve(Array.from({ length: steps + 1 }, (_, k) => { const [x, y] = along(g, a + ((b - a) * k) / steps); return [x + off * (k / steps), y] as P; }));
  }
  return d;
}

/** Everything that a drawing refers to by name: gradients, clips, and softening. */
export class Ink {
  private made: string[] = [];
  private known = new Map<string, string>();
  private add(kind: string, body: (id: string) => string): string {
    const text = body('?'), seen = this.known.get(text);
    if (seen) return seen;
    const id = `${kind}${this.made.length}`;
    this.known.set(text, id);
    this.made.push(body(id));
    return id;
  }
  private stops = (colors: [at: number, color: string, opacity?: number][]) => colors.map(([at, c, o]) => `<stop offset="${round2(at)}" stop-color="${c}"${o === undefined ? '' : ` stop-opacity="${o}"`}/>`).join('');
  /** A gradient between two points */
  across([x1, y1]: P, [x2, y2]: P, ...colors: [number, string, number?][]) {
    return `url(#${this.add('g', (id) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}">${this.stops(colors)}</linearGradient>`)})`;
  }
  /** A gradient outward from a point */
  around([x, y]: P, r: number, ...colors: [number, string, number?][]) {
    return `url(#${this.add('r', (id) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f(x)}" cy="${f(y)}" r="${f(r)}">${this.stops(colors)}</radialGradient>`)})`;
  }
  /** Repeats a small drawing across an area */
  tile(w: number, h: number, inner: string, turn = 0) {
    return `url(#${this.add('p', (id) => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"${turn ? ` patternTransform="rotate(${turn})"` : ''}>${inner}</pattern>`)})`;
  }
  /** A drawing to use many times over */
  stamp(inner: string) { return this.add('s', (id) => `<g id="${id}">${inner}</g>`); }
  /** Shows a drawing only inside an outline */
  inside(d: string, inner: string) { return inner && `<g clip-path="url(#${this.add('c', (id) => `<clipPath id="${id}"><path d="${d}"/></clipPath>`)})">${inner}</g>`; }
  /** Blurs a drawing, for soft shade and light */
  soft(amount: number, inner: string) { return inner && `<g filter="url(#${this.add('b', (id) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${amount}"/></filter>`)})">${inner}</g>`; }
  get defs() { return `<defs>${this.made.join('')}</defs>`; }
}
export const stamped = (id: string, x: number, y: number, scale = 1, turn = 0, more = '') => `<use href="#${id}" transform="translate(${f(x)} ${f(y)})${turn ? `rotate(${Math.round(turn)})` : ''}${scale === 1 ? '' : `scale(${round2(scale)})`}"${more && ` ${more}`}/>`;

/** Lots of small dots in one stroke. */
export const dots = (points: readonly P[], color: string, size: number, more = '') => (points.length ? line(points.map(([x, y]) => `M${f(x)} ${f(y)}h.1`).join(''), color, size, more) : '');
export const within = (ring: readonly P[], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > y !== ring[j][1] > y && x < ((ring[j][0] - ring[i][0]) * (y - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit;
  return hit;
};
/** Scattered points inside an outline. */
export function scatter(rng: PRNG, ring: readonly P[], n: number, keep: (x: number, y: number) => boolean = () => true): P[] {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], out: P[] = [];
  for (let i = 0; i < n; i++) { const x = rng.range(x0, x1), y = rng.range(y0, y1); if (within(ring, x, y) && keep(x, y)) out.push([x, y]); }
  return out;
}

/** Eyes in rows: a pair, then smaller ones above. */
export function eyesAt(n: number, gap: number, y: number, r: number, rise = 15): { x: number; y: number; r: number }[] {
  if (n === 1) return [{ x: 0, y, r: r * 1.45 }];
  const out = [{ x: -gap, y, r }, { x: gap, y, r }];
  if (n === 3) out.push({ x: 0, y: y - rise, r: r * 0.8 });
  if (n >= 4) out.push({ x: -gap * 0.62, y: y - rise, r: r * 0.62 }, { x: gap * 0.62, y: y - rise, r: r * 0.62 });
  if (n >= 6) out.push({ x: -gap * 1.3, y: y - rise * 0.62, r: r * 0.5 }, { x: gap * 1.3, y: y - rise * 0.62, r: r * 0.5 });
  return out;
}
/** An iris with rays, a dark rim, a pupil, and the light it catches. */
export function iris({ ink: i, rng }: Pen, x: number, y: number, r: number, color: string, pupil: string): string {
  let rays = '';
  for (let k = 0; k < 22; k++) { const a = (k / 22) * Math.PI * 2 + rng.range(-0.08, 0.08), q = r * rng.range(0.72, 0.92); rays += `M${f(x + Math.cos(a) * r * 0.42)} ${f(y + Math.sin(a) * r * 0.42)}L${f(x + Math.cos(a) * q)} ${f(y + Math.sin(a) * q)}`; }
  return oval(x, y, r, r, i.around([x, y + r * 0.35], r * 1.15, [0, light(color, 0.42)], [0.55, color], [0.86, dark(color, 0.45)], [1, dark(color, 0.8)]))
    + line(rays, light(color, 0.45), Math.max(0.25, r * 0.07), fade(0.5)) + pupil
    + oval(x - r * 0.34, y - r * 0.4, r * 0.25, r * 0.29, '#ffffff', fade(0.95)) + oval(x + r * 0.36, y + r * 0.38, r * 0.13, r * 0.13, '#ffffff', fade(0.55));
}
