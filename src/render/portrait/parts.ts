import type { SpeciesLook } from '../../types/galaxy';
import type { PRNG } from '../../sim/prng';
import { clamp, clouds, dice, linear, mix, noise, shade, step, tint } from './grain';
import type { Material, Part, V3 } from './solid';
import type { Glow } from './studio';

/** What every kind of head is built from: eyes, hides, and the measurements that dress needs. */

export type Mood = 'stern' | 'calm' | 'warm';

export interface Pen {
  rng: PRNG;
  /** Shared by relatives */
  kin: PRNG;
  look: SpeciesLook;
  skin: string;
  accent: string;
  eyes: string;
  age: number;
  mood: Mood;
  child: boolean;
  /** Straight at the viewer, in the head's own frame */
  gaze: V3;
  /** Whether this is a woman, where names or titles tell */
  woman: boolean;
  /** Wears something that covers the crown */
  hat: boolean;
}

export interface Head {
  parts: Part[];
  glows?: Glow[];
  /** Where a crown or cap sits */
  band: { y: number; z: number; rx: number; rz: number; tilt?: number };
  /** Height of the head above the band, for hats that must cover it */
  room: number;
  neck: { r: number; z: number };
  hide: Material;
  /** Heads that no hat fits */
  bare?: boolean;
  /** Has its own collar of feathers, which stands in place of a sewn one */
  ruff?: boolean;
}

/** The color of a creature's blood shows in its lips and cheeks: red under warm skin, deeper shades of its own under others. */
export function blood(skin: string): { flush: V3; lips: V3; under: V3; shadow: V3 } {
  const [r, g, b] = linear(skin), warm = step(1.12, 1.5, r / Math.max(g, b, 0.01)), top = Math.max(r, g, b);
  const rich = (k: number): V3 => [r * (r / top) ** k, g * (g / top) ** k, b * (b / top) ** k];
  const [a, c] = [rich(2.4), rich(1.2)], to = (red: V3, own: V3): V3 => [mix(own[0], red[0], warm), mix(own[1], red[1], warm), mix(own[2], red[2], warm)];
  return {
    flush: to([r * 1.02, g * 0.6, b * 0.58], [a[0] * 0.8, a[1] * 0.8, a[2] * 0.8]), lips: to([r * 0.72, g * 0.38, b * 0.4], [a[0] * 0.5, a[1] * 0.5, a[2] * 0.52]),
    under: to([0.85, 0.2, 0.12], [c[0] / top * 0.7, c[1] / top * 0.7, c[2] / top * 0.7]), shadow: to([r * 0.55, g * 0.42, b * 0.44], [c[0] * 0.5, c[1] * 0.5, c[2] * 0.53]),
  };
}

export const both = (draw: (side: 1 | -1) => void) => { draw(-1); draw(1); };
export const BLACK: V3 = [0.004, 0.005, 0.008], WHITE: V3 = [0.92, 0.9, 0.86];

export type Pupil = 'round' | 'slit' | 'bar' | 'full';
export interface EyeStyle { iris: number; pupil: Pupil; white?: V3; gaze: V3; pupilSize?: number; ember?: number }
/** An eyeball with a colored iris that looks along `gaze`. */
export function eye([cx, cy, cz]: V3, color: string, s: EyeStyle): Material {
  const c = linear(color), deep: V3 = [c[0] * 0.25, c[1] * 0.25, c[2] * 0.3], white = s.white ?? [0.74, 0.7, 0.66];
  const [gx, gy, gz] = s.gaze, size = s.pupilSize ?? 0.42;
  return {
    rough: 0.12, shine: 1.5, soft: 0.3, under: [0.6, 0.2, 0.15],
    color(p, out) {
      let x = p[0] - cx, y = p[1] - cy, z = p[2] - cz;
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const dot = x * gx + y * gy + z * gz;
      const u = x * gz - z * gx, v = y - gy * dot, a = Math.acos(clamp(dot, -1, 1)) / s.iris;
      out[0] = white[0]; out[1] = white[1]; out[2] = white[2];
      // Veins and pink corners
      tint(out, [0.5, 0.16, 0.12], clamp(Math.abs(u) * 0.35 - 0.08 + noise(x * 30, y * 30, z * 30) * 0.06));
      if (a < 1.12) {
        const angle = Math.atan2(v, u), ray = noise(angle * 9, a * 2.5, 3) * 0.6 + noise(angle * 22, a * 4, 8) * 0.4;
        const iris = new Float64Array(5);
        iris[0] = c[0]; iris[1] = c[1]; iris[2] = c[2];
        shade(iris, 0.55 + ray * 1.05);
        tint(iris, deep, step(0.72, 1, a) * 0.85);
        // Light gathers on the side away from the lamp
        shade(iris, 1 + clamp(-v * 1.6 + u * 0.7, -0.4, 0.9) * 0.9);
        const near = s.pupil === 'slit' ? Math.hypot(u / Math.sin(s.iris) / 0.2, v / Math.sin(s.iris) / 0.88) : s.pupil === 'bar' ? Math.hypot(u / Math.sin(s.iris) / 0.7, v / Math.sin(s.iris) / 0.24) : a / size;
        tint(iris, BLACK, s.pupil === 'full' ? 0.75 : 1 - step(0.86, 1.08, near));
        const t = 1 - step(0.94, 1.08, a);
        for (let i = 0; i < 3; i++) out[i] = mix(out[i], iris[i], t);
      }
      if (s.ember) out[3] = s.ember * (1 - step(0.9, 1.3, a));
      shade(out, 0.3 + 0.7 * step(0.15, 0.75, p[6]));
    },
  };
}

/** A lens or a coal that shines by itself. */
export const ember = (color: string, [cx, cy]: V3, r: number, power = 1): Material => {
  const c = linear(color);
  return {
    rough: 0.2, shine: 1,
    color(p, out) {
      const d = Math.hypot(p[0] - cx, p[1] - cy) / r, hot = 1 - step(0, 0.62, d);
      for (let i = 0; i < 3; i++) out[i] = mix(c[i] * (1.25 - d * 0.55), 1.1, hot * 0.75);
      out[3] = power;
    },
  };
};

/** The species' markings, laid over whatever the skin is. */
export function markings({ look, accent, skin }: Pen, salt: number, size = 34): (p: Float64Array, out: Float64Array) => void {
  const c = linear(accent), base = linear(skin), dark: V3 = [base[0] * 0.35, base[1] * 0.33, base[2] * 0.36];
  const hot: V3 = [mix(c[0], 1, 0.35), mix(c[1], 1, 0.35), mix(c[2], 1, 0.35)];
  switch (look.pattern) {
    case 'spots': case 'glow': return (p, out) => {
      const x = p[0], y = p[1], z = p[2], g = 9;
      // Spots gather toward the temples, crown, and neck
      const where = step(0.35, 0.8, Math.hypot(x / size, (y - 4) / 58) + noise(x * 0.06, y * 0.06, z * 0.06) * 0.3);
      if (where <= 0) return;
      const u = Math.atan2(x, z + 12) * 34 / g, v = y / g, iu = Math.floor(u), iv = Math.floor(v);
      let near = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = iu + i, cy = iv + j, r = dice(cx, cy, salt + 3);
        if (r < 0.3) continue;
        near = Math.min(near, Math.hypot(cx + 0.2 + dice(cx, cy, salt) * 0.6 - u, cy + 0.2 + dice(cx, cy, salt + 1) * 0.6 - v) / (0.12 + r * 0.24));
      }
      const t = (1 - step(0.75, 1.05, near)) * where;
      if (look.pattern === 'glow') {
        tint(out, hot, t);
        tint(out, c, Math.exp(-near * 1.1) * 0.5 * where);
        out[3] = Math.max(out[3], t * 0.75 + Math.exp(-near * 1.4) * 0.1 * where);
      } else tint(out, near < 0.55 ? c : dark, t * 0.72);
    };
    case 'stripes': return (p, out) => {
      const x = Math.abs(p[0]), y = p[1], wave = (noise(p[0] * 0.05, y * 0.05, salt) - 0.5) * 12;
      const band = Math.sin((y + x * 0.42 + wave) * 0.34), side = step(0.32, 0.8, x / size + (y > 26 ? 0.4 : 0) + noise(x * 0.09, y * 0.09, 2) * 0.12);
      tint(out, c, step(0.25, 0.6, band) * side * 0.8);
    };
    case 'mask': return (p, out) => {
      const x = p[0] / size, y = p[1] - 2 + Math.abs(x) * 5 + (noise(p[0] * 0.12, p[1] * 0.12, salt) - 0.5) * 7;
      tint(out, [mix(c[0], dark[0], 0.45), mix(c[1], dark[1], 0.45), mix(c[2], dark[2], 0.45)], step(-13, -8, y) * (1 - step(9, 15, y)) * step(-10, 4, p[2]) * 0.82);
    };
    case 'mottled': return (p, out) => {
      const n = clouds(p[0] * 0.075 + salt, p[1] * 0.075, p[2] * 0.075), m = clouds(p[0] * 0.11, p[1] * 0.11 + salt, p[2] * 0.11 + 9);
      tint(out, c, step(0.52, 0.62, n) * 0.5);
      tint(out, dark, step(0.55, 0.64, m) * 0.4);
    };
    default: return () => {};
  }
}

/** Freckled, pored, breathing skin. */
export const pores = (x: number, y: number, z: number) => noise(x * 1.7, y * 1.7, z * 1.7) * 0.07 + clouds(x * 0.42, y * 0.42, z * 0.42) * 0.16;
