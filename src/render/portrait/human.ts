import { blend } from '../../sim/species';
import { hashString, PRNG } from '../../sim/prng';
import type { SpeciesLook } from '../../types/galaxy';
import { clouds, linear, noise, step, tint } from './grain';
import { beard, fitting, hair, visage, type Visage } from './humanoid';
import { both, type Head, type Pen } from './parts';
import { Part, type Material, type V3 } from './solid';

/** Humans: natural complexions that run in families, and hair in all its forms. */

const SKINS = ['#efcdb4', '#e3b797', '#d2a07a', '#bd875f', '#a06b47', '#805238', '#603d2b', '#452c21'];
const DARK_HAIR = ['#14100f', '#1b1412', '#2a1b14'], FAIR_HAIR = ['#3a2417', '#54361f', '#6e4a28', '#8a3f1e', '#a8743a', '#c9a160'];
const DARK_EYES = ['#38220f', '#4a2d18', '#5c3c20'], FAIR_EYES = ['#6e4d28', '#6d6a35', '#4f7060', '#4d7796', '#6d8590'];

/**
 * Skin, hair, and eyes. A species portrait shows exactly the colors on record. Its people cover the
 * whole human range, gathered around those colors, with relatives close to one another.
 */
export function complexion(look: SpeciesLook, family: string | undefined, seed: string | undefined, age: number): { skin: string; accent: string; eyes: string } {
  if (!seed) return { skin: look.skin, accent: look.accent, eyes: look.eyes };
  const kin = new PRNG(hashString(`${family}:tone`)), own = new PRNG(hashString(`${seed}:tone`));
  const light = (hex: string) => { const [r, g, b] = linear(hex); return r * 0.3 + g * 0.6 + b * 0.1; };
  const tone = blend(look.skin, kin.pick(SKINS), 0.72), shift = own.range(-0.09, 0.09);
  const skin = blend(blend(tone, shift > 0 ? '#e0a880' : '#3a241a', Math.abs(shift)), '#b09a8c', age * 0.12);
  // Fair hair and light eyes go with fair skin
  const fair = step(0.22, 0.42, light(tone)), traced = kin.chance(0.4);
  const accent = blend(blend(kin.pick(kin.chance(fair * 0.8) ? FAIR_HAIR : DARK_HAIR), look.accent, traced ? 0.55 : 0), '#1a1210', own.range(0, 0.25));
  const eyes = blend(kin.pick(kin.chance(fair * 0.65) ? FAIR_EYES : DARK_EYES), look.eyes, traced ? 0.5 : 0);
  return { skin, accent, eyes };
}

/** Tight curls and coils, which show no strands from this far away. */
function curls(color: string, grey: number, size: number): Material {
  const c = linear(color), light = linear(blend(color, '#ffffff', 0.16));
  // The ridges of crumpled noise wind about like curls
  const ridge = (x: number, y: number, z: number) => 1 - Math.abs(noise(x, y, z) * 2 - 1);
  const curl = (x: number, y: number, z: number) => { const w = noise(x * 0.12, y * 0.12, z * 0.12) * 6; return ridge(x * size + w, y * size, z * size + w) ** 2 * 1.1 + ridge(x * size * 2.1 + 5, y * size * 2.1 + w, z * size * 2.1) ** 2 * 0.65; };
  return {
    rough: 0.72, shine: 0.16, bump: (x, y, z) => curl(x, y, z) * 1.3,
    color(p, out) {
      const h = curl(p[0], p[1], p[2]);
      out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
      tint(out, light, step(1, 1.6, h) * 0.6);
      tint(out, [c[0] * 0.25, c[1] * 0.25, c[2] * 0.25], step(1, 0.35, h) * 0.8);
      if (grey > 0) tint(out, [0.42, 0.42, 0.42], step(0.25, 0.8, grey + clouds(p[0] * 0.08, p[1] * 0.08, p[2] * 0.08) * 0.35 - 0.15) * 0.85);
    },
  };
}

type Style = 'cropped' | 'parted' | 'swept' | 'curly' | 'round' | 'receding' | 'shaved' | 'long' | 'wavy' | 'bob' | 'bun' | 'tail' | 'braid' | 'ringlets';
const SHORT: Style[] = ['cropped', 'parted', 'swept', 'parted', 'cropped'], LONG: Style[] = ['long', 'wavy', 'tail', 'braid', 'bun'];

function styleFor({ kin, rng, look, skin, age, child, woman, hat }: Pen): { style: Style; coiled: boolean } {
  // Curls run in the family
  const coiled = kin.chance(0.2 + step(0.25, 0.06, linear(skin)[1]) * 0.45), pick = (from: Style[]) => rng.pick(from);
  if (look.feature === 3 && !child) return { style: 'shaved', coiled };
  if (look.feature === 2 || (child && !woman)) return { style: coiled ? 'curly' : pick(['cropped', 'parted', 'cropped']), coiled };
  if (!woman && look.feature === 0) {
    if (age > 0.45 && rng.chance(age)) return { style: rng.chance(0.3) ? 'shaved' : 'receding', coiled };
    if (coiled) return { style: hat ? 'curly' : pick(['curly', 'round', 'cropped']), coiled };
    return { style: rng.chance(0.12) ? pick(['long', 'wavy']) : pick(SHORT), coiled };
  }
  if (coiled) return { style: hat ? 'ringlets' : pick(['ringlets', 'round', 'ringlets', 'braid', 'bun']), coiled };
  if (!woman) return { style: pick(['long', 'wavy', 'tail']), coiled };
  return { style: look.feature === 1 ? pick(LONG) : pick([...LONG, 'bob', 'bob', 'wavy', 'parted']), coiled };
}

export function human(pen: Pen): Head {
  const { rng, look, accent, age, child, woman, hat } = pen, { style, coiled } = styleFor(pen);
  const v = visage(pen, { hair: accent, brows: true, shaves: !woman, human: true }), { parts } = v, grey = step(0.38, 0.92, age);
  if (style !== 'shaved') parts.push(...scalp(v, pen, style, coiled, coiled ? curls(accent, grey, style === 'cropped' ? 0.7 : 0.42) : hair(accent, [style === 'parted' ? (rng.chance(0.5) ? 9 : -9) : 0, 46, -12], grey)));
  else {
    // A shadow of what was shaved off
    const f = v.flesh.material, c = linear(accent), tone = f.color;
    f.color = (p, out) => { tone(p, out); tint(out, [out[0] * 0.55 + c[0] * 0.2, out[1] * 0.55 + c[1] * 0.2, out[2] * 0.58 + c[2] * 0.2], step(16, 27, p[1] - Math.max(0, p[2]) * 0.22 + Math.abs(p[0]) * 0.1) * (1 - age) * (0.35 + noise(p[0] * 2.6, p[1] * 2.6, p[2] * 2.6) * 0.3)); };
  }
  if (!woman && !child && rng.chance(style === 'shaved' ? 0.55 : 0.36)) parts.push(beard(v, pen, accent, rng.chance(0.3) ? rng.range(6, 14) : rng.range(0, 3)));
  const fit = fitting(v, style !== 'shaved' && !(hat && look.feature === 2), woman);
  // Circlets go around a big head of hair, not through it
  return { parts, ...fit, ...(style === 'round' && { band: { y: 33, z: -9, rx: v.W + 15, rz: 46, tilt: -9 }, room: 34 }) };
}

function scalp({ W }: Visage, pen: Pen, style: Style, coiled: boolean, m: Material): Part[] {
  const { rng, age, child, woman, hat } = pen, h = new Part(m, true, 5), out = [h], side = rng.chance(0.5) ? 1 : -1;
  const close = style === 'cropped' || style === 'receding', full = style === 'receding' ? 1.9 : close ? 2.6 : style === 'curly' ? 6 : 4.2;
  const line = 25.5 + (woman || child ? 0 : 1.5) + age * (woman ? 2 : 5) + rng.range(-1.5, 2);
  h.ball([0, 15, -9.5], [W + full, 33.4 + full * 0.8, 38.5 + full * 0.6]);
  if (style === 'cropped') h.ball([0, 21, -2], [W + 1.6, 30.5, 33.5], { melt: 4 });
  if (style === 'round') h.ball([0, 24, -12], [W + 15, 40, 45], { melt: 6 }).ball([0, 4, -20], [W + 14, 34, 36], { melt: 8 });
  // The face stays clear under the hairline, and the nape and ears under the rest
  h.ball([0, line - 38, 36], [W - 3 + (woman ? 1 : 0), 38, 28], { cut: true, melt: 3 });
  if (style === 'receding') h.ball([0, 44, 12], [21, 26, 36], { cut: true, melt: 6 }).ball([0, 60, -10], [28, 31, 44], { cut: true, melt: 5 });
  if (style !== 'round') h.ball([0, -36, 4], [W + 9, 34, 30], { cut: true, melt: 4 });
  both((s) => { h.ball([s * (W + 5), -4, -3], [8, 11.5, 10], { cut: true, melt: 2.5 }); if (!woman && !child && style !== 'receding') h.limb([s * (W - 0.6), 18, 3], [s * (W - 1.2), -2, 6], 2.6, 1.4, { melt: 3 }); });

  /** Locks laid over the brow from the parting. */
  const fringe = (n: number, from: number, to: number, lift: number, drop: number, thick: number) => {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), x = side * (from + (to - from) * t), dir = Math.sign(to - from) * side, z = 24 - (Math.abs(x) / W) ** 2 * 14;
      h.curve([side * from * 0.9, 45, -8 - t * 8], [side * from * 0.7 + (x - side * from) * 0.4, 48 + lift, 10 - t * 6], [x + dir * 2, 42 + lift * 0.6 - t * 4, z + 5], [x + dir * (7 + rng.range(0, 3)), 30 - drop - t * 9 + rng.range(-1.5, 1.5), z + 1], (k) => thick * (1 - k * 0.55), 6, { flat: 0.7, melt: 4 });
    }
  };
  /** A fall of hair down one side, from the parting to `end`. */
  const fall = (s: 1 | -1, end: number, wide: number, wave: number, curl = 0) => {
    const w = (y: number) => Math.sin(y * 0.11 + s) * wave;
    h.limb([s * 9, 42, 6], [s * (W - 2), 27, 7], 7, 8, { melt: 8 }).limb([s * (W - 2), 27, 7], [s * (W + 3 + w(4)), 4, 1], 8, 8 + wide * 0.4, { melt: 8 });
    let last: V3 = [s * (W + 3 + w(4)), 4, 1];
    // Loose hair thins to a point that turns in over the chest
    const girth = (i: number) => (8 + wide * (0.4 + i / 9)) * (curl ? 1 : 1 - Math.max(0, (i - 3) / 5) ** 1.6 * 0.95);
    for (let i = 1; i <= 8; i++) {
      const t = i / 8, y = 4 + (end - 4) * t, at: V3 = [s * (W + 2 - t * t * 9 * (1 - curl) - curl * t ** 3 * 13 + w(y)), y, 1 + t * t * 17];
      h.limb(last, at, girth(i - 1), girth(i), { melt: 7 });
      last = at;
    }
  };

  switch (style) {
    case 'parted': if (!hat) fringe(8, 13, -27, 4, 0, 6.2); break;
    case 'swept':
      if (!hat) for (let i = 0; i < 9; i++) { const x = -24 + i * 6 + rng.range(-1, 1), a = Math.abs(x) / 24; h.curve([x, line + 3 - a * 7, 27 - a * 11], [x * 1.05, 48 - a * 5, 24 - a * 12], [x * 1.05, 54 - a * 7, 0], [x * 0.9, 42 - a * 3, -32], (t) => 3 + Math.sin(t * 3) * 3, 6, { flat: 0.75, melt: 4 }); }
      break;
    case 'curly':
      if (!hat) for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 5 + 24 * Math.sqrt(i / 26); h.ball([Math.sin(a) * r, 47 - (r / 29) ** 2 * 14 + rng.range(-1, 2), Math.cos(a) * r * 1.05 - 6], rng.range(6, 9), { melt: 3 }); }
      break;
    case 'long': case 'wavy': {
      const wave = style === 'wavy' ? 2.6 : 0.5, end = rng.range(-88, -62);
      if (!hat && rng.chance(0.4)) fringe(6, 4, -24, 0, 3, 5.4);
      both((s) => fall(s, end + rng.range(-5, 5), woman ? 3.5 : 1.5, wave));
      h.ball([0, (end + 6) / 2, -23], [W + 5, (10 - end) / 2 + 16, 21], { melt: 10 });
      break;
    }
    case 'bob': {
      const end = rng.range(-36, -27);
      if (!hat && rng.chance(0.5)) for (let i = -4; i <= 4; i++) h.curve([i * 2, 47, 0], [i * 4, 48, 20], [i * 5.4, 38, 28 - Math.abs(i)], [i * 5.7, 17.5, 28.5 - i * i * 0.55], (t) => 6 - t * 2.2, 5, { flat: 0.6, melt: 4 });
      both((s) => fall(s, end, 4, 0.4, 1));
      h.ball([0, -4, -22], [W + 5, 36, 27], { melt: 10 });
      break;
    }
    case 'bun': case 'tail': case 'braid':
      if (!hat && !coiled) for (let i = 0; i < 9; i++) { const x = -24 + i * 6, a = Math.abs(x) / 24; h.curve([x, line + 2 - a * 6, 27 - a * 11], [x * 1.1, 45 - a * 5, 20 - a * 10], [x * 1.1, 50 - a * 7, -8], [x * 0.5, 38, -40], (t) => 1.6 + Math.sin(t * 3) * 2.4, 6, { flat: 0.7, melt: 4 }); }
      both((s) => { if (woman && !coiled) h.curve([s * (W - 6), 24, 15], [s * (W + 1), 14, 13], [s * (W + 1), 0, 11], [s * (W - 1 + rng.range(0, 2)), -14 - rng.range(0, 14), 13], (t) => 1.5 - t * 1.2, 5, { flat: 0.6, melt: 2 }); });
      if (style === 'bun') { const y = hat ? 2 : 48; h.ball([0, y, hat ? -48 : -26], [15, 14, 13], { melt: 3 }).ring([0, y - 8, hat ? -44 : -24], 11, 11, 2.6, { turn: [hat ? 60 : -22, 0, 0], melt: 2 }); }
      if (style === 'tail') h.curve([side * 8, 8, -44], [side * 50, 4, -38], [side * 42, -44, 4], [side * 27, -100, 24], (t) => 7 + Math.sin(t * 3) * 5 - t * 4, 12, { melt: 5 });
      if (style === 'braid') for (let i = 0; i < 13; i++) { const t = i / 12, k = i % 2 ? 1 : -1; h.ball([side * (34 + Math.sin(t * 2.4) * 9 - t * 12) + k * 2.6, -14 - t * 82, -18 + t * 58 - t * t * 20], [7.4 - t * 2.4, 6.4 - t, 6.8 - t * 2], { turn: [0, 0, k * 32], melt: 1 }); if (!i) h.limb([side * 12, 2, -40], [side * 34, -14, -18], 12, 7, { melt: 5 }); }
      break;
    case 'ringlets':
      if (!hat) for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 6 + 22 * Math.sqrt(i / 16); h.ball([Math.sin(a) * r, 48 - (r / 29) ** 2 * 12, Math.cos(a) * r - 7], 9, { melt: 5 }); }
      for (const s of [-1, 1]) for (let i = 0; i < 13; i++) { const t = i / 12; h.ball([s * (W + 5 + Math.sin(t * 3.1) * 11 + rng.range(-2, 2)), 30 - t * 76, 6 - (i % 3) * 13 + rng.range(-2, 2)], rng.range(9, 12.5), { melt: 5 }); }
      h.limb([0, 6, -28], [0, -36, -30], 32, 30, { melt: 10 });
      break;
  }
  return out;
}
