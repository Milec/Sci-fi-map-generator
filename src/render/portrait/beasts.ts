import { blend } from '../../sim/species';
import { cells, clamp, clouds, linear, mix, noise, shingles, step, tint } from './grain';
import type { Head, Pen } from './parts';
import { BLACK, blood, both, eye, markings } from './parts';
import type { Material, V3 } from './solid';
import { Part, Scene } from './solid';

/** Heads of birds, reptiles, sea creatures, and insects. */

const flat = { turn: [0, 0, 0] as V3, pivot: [0, 0, 0] as V3 };
const dim = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

/** A leaf of keratin with a quill, for crests and ruffs. */
const plume = (color: string, tip: string): Material => {
  const c = linear(color), t = linear(tip);
  return {
    rough: 0.6, shine: 0.35, soft: 0.4, under: c,
    bump: (x, y, z) => Math.sin((x * 1.2 + y * 1.7 + z) * 2.1) * 0.09 + noise(x * 1.2, y * 0.4, z) * 0.25,
    color(p, out) {
      const far = step(48, 86, Math.hypot(p[0], p[1] - 4, p[2]));
      for (let i = 0; i < 3; i++) out[i] = mix(c[i] * 0.75, t[i], far) * (0.72 + noise(p[0] * 0.5, p[1] * 0.5, p[2] * 0.5) * 0.5);
    },
  };
};

export function avian(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, mood, child } = pen, W = 29 + look.build * 4;
  const base = linear(skin), pale = linear(blend(skin, '#ffffff', 0.35)), deep = dim(base, 0.4), trim = linear(accent), ash: V3 = [0.42, 0.42, 0.42], marks = markings(pen, rng.int(1, 90), W + 3);
  const feather = (x: number, y: number, z: number) => { const u = Math.atan2(x, z + 14), size = y > -14 ? 4.4 : 4.4 + (-14 - y) * 0.055; return shingles((u * 30) / size, (y + Math.abs(x) * 0.12) / size, 1); };
  const hide: Material = {
    rough: 0.68, shine: 0.32, soft: 0.45, under: base,
    bump: (x, y, z) => feather(x, y, z) * (y > 0 ? 0.55 : 0.85) + noise(x * 2.4, y * 0.8, z * 2.4) * 0.2,
    color(p, out) {
      const [x, y, z] = p, h = feather(x, y, z);
      for (let i = 0; i < 3; i++) out[i] = base[i] * (0.62 + h * 0.5);
      tint(out, pale, step(-6, -48, y) * step(-6, 14, z) * 0.55);
      tint(out, trim, step(0.45, 0.75, noise(x * 0.05 + 9, y * 0.045, z * 0.05)) * step(-20, -44, y) * 0.6);
      tint(out, deep, Math.exp(-(((Math.abs(x) - 17) / 9) ** 2) - ((y - 6) / 8) ** 2) * 0.6);
      marks(p, out);
      tint(out, ash, age * 0.32 * noise(x * 0.3, y * 0.3, z * 0.3) * 1.6);
    },
  };
  const f = new Part(hide, true, 8);
  f.ball([0, 12, -4], [W, 28, 33]).ball([0, -4, 4], [W * 0.82, 24, 25], { melt: 12 }).ball([0, 2, 17], [15, 14, 13], { melt: 11 });
  f.limb([0, -14, -8], [0, -88, -16], W * 0.74, W * 0.95 + 5, { melt: 16 });
  both((s) => { f.ball([s * 17, -14, 8], [9, 10, 11], { melt: 10 }); f.ball([s * 17.5, 7, 25], [8, 7.5, 9], { cut: true, melt: 7 }); });

  // The bill: a hooked upper half over a shorter lower one
  const horn = blend(accent, '#dda544', 0.55), hc = linear(horn), hd = linear(blend(horn, '#1c1410', 0.72)), long = (child ? 0.55 : 1) * (22 + kin.next() * 17), hook = kin.range(5, 15), fat = 8 + look.build * 3 + kin.next() * 2;
  const billed: Material = {
    rough: 0.36, shine: 0.6, soft: 0.35, under: hc, bump: (x, y, z) => noise(x * 0.35, y * 0.8, z * 0.14) * 0.6 + noise(x, y, z * 0.4) * age * 0.3,
    color(p, out) { const t = step(30 + long * 0.35, 32 + long, p[2]); for (let i = 0; i < 3; i++) out[i] = mix(hc[i], hd[i], t * 0.85) * (0.78 + noise(p[0] * 0.4, p[1] * 0.8, p[2] * 0.16) * 0.4); },
  };
  const upper = new Part(billed, true, 5), y0 = -1;
  const tipZ = 31 + long;
  upper.curve([0, y0, 25], [0, y0 + 2, 28 + long * 0.5], [0, y0 - 1, 31 + long * 0.9], [0, y0 - 6 - hook, tipZ], (t) => fat * (1 - t) ** 0.72 + 0.9, 9, { melt: 3 });
  both((s) => { upper.limb([s * fat * 0.62, y0 - 4.5, 24], [0, y0 - 5.5, 28 + long * 0.72], 3.4, 1.8, { melt: 4 }); upper.ball([s * fat * 0.62, y0 + 1.5, 33], [1.5, 1.4, 3], { cut: true, melt: 1.4 }); });
  upper.ball([0, y0 - 10.4, 30 + long * 0.3], [fat * 1.3, 2.5, long * 0.62], { cut: true, melt: 1.2, turn: [4, 0, 0] });
  const lower = new Part(billed, true, 4).curve([0, y0 - 9, 20], [0, y0 - 10, 27], [0, y0 - 10.5, 27 + long * 0.42], [0, y0 - 9.6 - hook * 0.15, 28 + long * 0.66], (t) => (fat * 0.74) * (1 - t) ** 0.65 + 0.7, 6, { melt: 3 });
  const parts: Part[] = [f, upper, lower];
  f.ball([0, y0 + 1, 23.5], [fat + 3.5, fat + 2, 7], { melt: 4 });

  // Bare rings around wide, watchful eyes
  const ringed: Material = { rough: 0.5, shine: 0.5, soft: 0.6, under: hc, bump: (x, y, z) => { const c = cells(x * 1.1, y * 1.1 + z * 0.4, 4); return (c[1] - c[0]) * 0.5; }, color(_, out) { for (let i = 0; i < 3; i++) out[i] = mix(hc[i], base[i], 0.45) * 0.7; } };
  const eyes: V3[] = [[-16.5, 7, 17.5], [16.5, 7, 17.5]];
  if (look.eyeCount >= 4) eyes.push([-9.5, 21.5, 17.5], [9.5, 21.5, 17.5]);
  const lids = new Part(ringed, true, 1.4), slant = { stern: 2.6, calm: 0.8, warm: 0 }[mood];
  eyes.forEach(([x, y, z], i) => {
    const s = Math.sign(x), small = i > 1, r = small ? 5 : child ? 9 : 8, out = 34;
    const g: V3 = [mix(Math.sin(out / 57.3) * s, pen.gaze[0], 0.6), pen.gaze[1] * 0.7, 0.9], l = Math.hypot(...g);
    parts.push(new Part(eye([x, y, z], pen.eyes, { iris: 0.92, pupil: 'round', pupilSize: 0.46, gaze: [g[0] / l, g[1] / l, g[2] / l], white: [0.1, 0.08, 0.07] })).ball([x, y, z], r));
    lids.ball([x, y, z], r + 1.1);
    const [dx, dz] = [Math.sin(out / 57.3) * s, Math.cos(out / 57.3)];
    lids.ball([x + dx * r, y - 0.3, z + dz * r], [r * 0.93, r * (0.86 - slant * 0.03 - age * 0.12), r * 0.8], { cut: true, melt: 0.6, turn: [0, s * out, 0] });
    if (!small) f.limb([x - s * 9, y + 8.4 - slant * 1.6, z + 8.5], [x + s * 9, y + 10.5, z + 1], 2.6 + slant * 0.5, 2.6, { melt: 5 });
  });
  parts.push(lids);

  const crest = (n: number, make: (t: number, i: number) => [V3, V3, V3, V3], wide: number, c1: string, c2: string) => {
    const [a, b] = [new Part(plume(c1, c2), true, 0.4), new Part(plume(blend(c1, '#0a0f1a', 0.35), c2), true, 0.4)];
    for (let i = 0; i < n; i++) { const g = make(n === 1 ? 0.5 : i / (n - 1), i); (i % 2 ? a : b).curve(...g, (t) => wide * Math.sin(Math.PI * (0.16 + t * 0.8)) ** 0.8 + 0.3, 7, { flat: 0.24, face: [0.15, 0.2, 1], melt: 1 }); }
    parts.push(a, b);
  };
  const size = child ? 0.5 : 0.85 + kin.next() * 0.3;
  let room = 18;
  if (look.feature === 0) { crest(7, (t) => { const h = (58 - t * 26) * size, x = rng.range(-5, 5); return [[x * 0.5, 33 - t * 5, 14 - t * 30], [x, 44 + h * 0.4, 6 - t * 32], [x * 1.4, 40 + h * 0.9, -14 - t * 32], [x * 1.8 + 8, 32 + h * 0.86, -44 - t * 26]]; }, 6.4, accent, blend(accent, '#ffffff', 0.35)); room = 22; }
  if (look.feature === 1) { crest(11, (t) => { const a = (t - 0.5) * 2.5, h = (58 - Math.abs(t - 0.5) * 18) * size, [sx, cy] = [Math.sin(a), Math.cos(a)]; return [[sx * 16, 24 + cy * 9, -4], [sx * (18 + h * 0.35), 24 + cy * (12 + h * 0.35), -6], [sx * (18 + h * 0.72), 24 + cy * (12 + h * 0.72), -9], [sx * (20 + h), 22 + cy * (12 + h), -15]]; }, 7, accent, blend(accent, skin, 0.5)); }
  if (look.feature === 3) both((s) => { const p = new Part(plume(blend(skin, '#0a0f1a', 0.4), accent), true, 0.8); for (let i = 0; i < 4; i++) p.curve([s * (5 + i * 2.5), 17 + i * 1.5, 27 - i * 2], [s * (17 + i * 2), 23 + i * 3, 25 - i * 4], [s * (29 + i), (29 + i * 5) * 1, 13 - i * 5], [s * (36 + i * 3), (38 + i * 7) * (0.8 + size * 0.2), -2 - i * 5], (t) => 3.9 * Math.sin(Math.PI * (0.2 + t * 0.78)) + 0.2, 6, { flat: 0.45, melt: 1 }); parts.push(p); });
  // Ruff over the neck
  const ruff = new Part(plume(blend(skin, '#ffffff', 0.16), blend(skin, accent, 0.4)), true, 0.6);
  for (let i = 0; i < 17; i++) { const a = -1.9 + (i / 16) * 3.8, r = W * 0.8 + 5, q = rng.range(-3, 3); ruff.curve([Math.sin(a) * r * 0.86, -48, Math.cos(a) * r * 0.86 - 13], [Math.sin(a) * (r + 5), -56, Math.cos(a) * (r + 5) - 13], [Math.sin(a) * (r + 9), -66 + q, Math.cos(a) * (r + 8) - 13], [Math.sin(a) * (r + 9), -79 + q, Math.cos(a) * (r + 7) - 13], (t) => 5.8 * Math.sin(Math.PI * (0.2 + t * 0.76)) + 0.2, 4, { flat: 0.35, face: [Math.sin(a), 0.2, Math.cos(a)], melt: 1 }); }
  parts.push(ruff);
  return { parts, band: { y: 27, z: -5, rx: W + 1.2, rz: 32, tilt: -8 }, room, neck: { r: W * 0.86 + 4, z: -14 }, hide, ruff: true };
}

export function reptilian(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, mood, child } = pen, W = 30 + look.build * 5;
  const base = linear(skin), belly = linear(blend(blend(skin, accent, 0.4), '#f0e6c8', 0.35)), deep = dim(base, 0.32), trim = linear(accent), marks = markings(pen, rng.int(1, 90), W + 3);
  const scale = (x: number, y: number, z: number) => {
    // Small beads on the face, broad plates on the throat and crown
    const throat = y < -30 && z > -6 && Math.abs(x) < 15;
    if (throat) { const v = y / 7.5, t = v - Math.floor(v); return step(0, 0.14, t) * (1 - step(0.86, 1, t) * 0.4) * 1.5; }
    const big = step(12, 30, y) * 0.35 + step(-24, -60, y) * 0.35, g = 0.36 - big * 0.32, c = cells(Math.atan2(x, z + 16) * 34 * g, (y - z * 0.35) * g, 3);
    // Smooth lips
    return (step(0.02, 0.42, c[1] - c[0]) + c[2] * 0.15 - 0.8) * (1 - 0.85 * Math.exp(-(((y + 16.5) / 5) ** 2)) * step(8, 22, z)) + 0.8;
  };
  const hide: Material = {
    rough: 0.46, shine: 0.55, soft: 0.45, under: blood(skin).under,
    bump: (x, y, z) => scale(x, y, z) * 0.62 + noise(x * 1.4, y * 1.4, z * 1.4) * 0.14 * (1 + age),
    color(p, out) {
      const [x, y, z] = p, h = scale(x, y, z), n = clouds(x * 0.07, y * 0.07, z * 0.07);
      for (let i = 0; i < 3; i++) out[i] = base[i] * (0.45 + h * 0.6);
      tint(out, trim, clamp(n * 1.7 - 0.72) * step(4, 24, y) * 0.75);
      tint(out, belly, step(-14, -24, y) * step(2, 14, z + (15 - Math.abs(x)) * 0.5) * 0.75);
      tint(out, deep, Math.exp(-(((Math.abs(x) - 20) / 8) ** 2) - ((y - 9) / 7) ** 2) * 0.6 + clamp(0.46 - n) * 1.2);
      marks(p, out);
      if (age > 0.4) tint(out, [0.45, 0.45, 0.42], (age - 0.4) * 0.6 * noise(x * 0.2, y * 0.2, z * 0.2));
    },
  };
  const long = (child ? 0.62 : 1) * (15 + kin.next() * 14), snout = 13.5 + kin.next() * 3 + look.build * 3;
  const f = new Part(hide, true, 9), nose = 30 + long, grin = { stern: -1.5, calm: 1, warm: 4 }[mood];
  f.ball([0, 14, -9], [W, 25, 33]).ball([0, 3, 4], [W * 0.92, 20, 25], { melt: 12 });
  f.limb([0, -4, 14], [0, -9.5, nose - 7], snout + 2, snout * 0.78, { melt: 10, flat: 0.8, face: [0, 1, 0] });
  f.ball([0, -8.5, nose - 5], [snout * 0.84, 8.8, 8.5], { melt: 6 });
  f.limb([0, -22, 2], [0, -21.5, nose - 9], snout * 0.98, snout * 0.62, { melt: 6, flat: 0.62, face: [0, 1, 0] });
  both((s) => {
    f.ball([s * (W * 0.74), -12, -1], [9.5 + look.build * 3, 13, 13], { melt: 9 });
    // Where the jaws meet, curling up toward the cheek
    f.curve([s * 0.1, -16.2, nose + 5], [s * snout * 0.8, -16, nose + 1], [s * (snout + 3), -17.5, 22], [s * (W * 0.78), -14 + grin, 9], () => 0.85, 7, { cut: true, melt: 1.6 });
    f.ball([s * 5.4, -3.8, nose - 0.5], [1.5, 2.2, 2.6], { cut: true, melt: 1.5, turn: [0, 0, s * -30] });
    f.ball([s * 5.4, -3.4, nose - 3], [3.6, 3.4, 4], { melt: 3 });
    f.ball([s * 20, 9, 23], [8, 6.5, 8.5], { cut: true, melt: 6 });
    f.limb([s * 9, 14.5 - (mood === 'stern' ? 1.6 : 0), 24], [s * 27, 18.5, 9], 3.6, 3, { melt: 4 });
  });
  f.limb([0, -14, -12], [0, -90, -18], W * 0.72, W * 0.98 + 5, { melt: 15 });
  both((s) => f.limb([s * W * 0.6, -20, -12], [s * W * 0.95, -88, -14], 9, 14, { melt: 12 }));
  const parts: Part[] = [f];
  const eyes: V3[] = [[-19.5, 9, 14.5], [19.5, 9, 14.5]];
  if (look.eyeCount >= 4) eyes.push([-11.5, 23, 14], [11.5, 23, 14]);
  eyes.forEach(([x, y, z], i) => {
    const s = Math.sign(x), small = i > 1, r = small ? 5 : child ? 9.6 : 8.6, a = 26, [dx, dz] = [Math.sin(a / 57.3) * s, Math.cos(a / 57.3)];
    const g: V3 = [mix(dx, pen.gaze[0], 0.6), pen.gaze[1] * 0.6, 0.92], l = Math.hypot(...g);
    f.ball([x, y, z], r + 1.5, { melt: 2.4 });
    f.ball([x + dx * (r + 1), y - 0.4, z + dz * (r + 1)], [r * 0.9, r * ({ stern: 0.42, calm: 0.56, warm: 0.58 }[mood] - age * 0.08), 6.5], { cut: true, melt: 0.8, turn: [0, s * a, s * 8] });
    parts.push(new Part(eye([x, y, z], pen.eyes, { iris: 1.05, pupil: 'slit', gaze: [g[0] / l, g[1] / l, g[2] / l], white: [0.12, 0.09, 0.05] })).ball([x, y, z], r));
  });
  const body = new Scene([f], flat), horn: Material = {
    rough: 0.36, shine: 0.7, bump: (x, y, z) => noise(x * 0.8, y * 0.3, z * 0.8) * 0.7 + Math.sin(y * 1.5 + z) * 0.12,
    color(p, out) { const c = linear(blend(accent, '#d8ccb0', 0.4)), t = step(26, 66, Math.hypot(p[0], p[1], p[2] * 0.7)); for (let i = 0; i < 3; i++) out[i] = mix(c[i] * 0.22, c[i], t) * (0.7 + noise(p[0] * 0.5, p[1] * 0.3, p[2] * 0.5) * 0.5); },
  };
  const size = child ? 0.5 : 0.85 + kin.next() * 0.3;
  if (look.feature === 0) {
    const skinC = linear(accent), veins = dim(skinC, 0.3), fold = (x: number, y: number) => { const a = Math.atan2(x, y + 22) * 9; return Math.abs(Math.sin(a * 1.0)); };
    const web: Material = {
      rough: 0.55, shine: 0.4, soft: 0.9, under: skinC, bump: (x, y, z) => fold(x, y) ** 3 * 2.4 + noise(x * 0.5, y * 0.5, z) * 0.5,
      color(p, out) { const r = Math.hypot(p[0], (p[1] + 6) * 1.05), v = fold(p[0], p[1]); for (let i = 0; i < 3; i++) out[i] = skinC[i] * (0.65 + noise(p[0] * 0.12, p[1] * 0.12, 4) * 0.6); tint(out, veins, (1 - step(0.08, 0.3, v)) * 0.6 + step(64, 72, r) * 0.55 + (1 - step(28, 50, r)) * 0.6); tint(out, base, Math.max(0, Math.sin(r * 0.34)) ** 6 * 0.6); },
    };
    const frill = new Part(web, true, 3);
    both((s) => { frill.ball([s * 34, -4, -20], [38 * size, 47 * size, 4.2], { turn: [0, s * -26, s * -8], melt: 5 }); for (let i = 0; i < 5; i++) { const a = -0.15 + i * 0.5; f.curve([s * 18, 2, -14], [s * (18 + Math.cos(a - 0.9) * 22), 2 + Math.sin(a - 0.9) * 22, -13], [s * (20 + Math.cos(a - 0.9) * 40 * size), Math.sin(a - 0.9) * 42 * size, -20], [s * (20 + Math.cos(a - 0.9) * 55 * size), Math.sin(a - 0.9) * 56 * size - 2, -28], (t) => 2.6 * (1 - t) + 0.7, 5, { melt: 3 }); } });
    parts.push(frill);
  }
  if (look.feature === 1) {
    const spikes = new Part(horn, true, 0.6);
    for (let i = 0; i < 8; i++) { const t = i / 7, a = 0.55 - t * 2.1, y = 14 + Math.cos(a) * 24, z = -8 + Math.sin(a) * 31, h = (13 + Math.sin(t * 2.6 + 0.4) * 17) * size; spikes.curve([0, y - 3, z], [0, y + h * 0.4, z + 1], [0, y + h * 0.8, z - h * 0.2], [0, y + h, z - h * 0.55], (v) => (4.6 - t) * (1 - v) + 0.4, 5); }
    both((s) => { for (let i = 0; i < 5; i++) { const y = 20 - i * 9, z = 2 - i * 3, h = (17 - i * 1.6) * size, x = s * (W - 3 - i * 0.5); spikes.curve([x, y, z - 6], [x + s * h * 0.5, y + h * 0.15, z - 7], [x + s * h * 0.8, y + h * 0.3, z - 12], [x + s * h, y + h * 0.6, z - 20], (v) => 3.6 * (1 - v) + 0.4, 4); } });
    parts.push(spikes);
  }
  if (look.feature === 2) { both((s) => { parts.push(new Part(horn, true, 1).curve([s * 14, 30, 2], [s * 20, 52 * size + 4, -4], [s * 34, 66 * size, -20], [s * (30 + 14 * size), 84 * size, -34], (t) => 6.6 * (1 - t) ** 0.8 + 0.6, 10).curve([s * 24, 22, -8], [s * 34, 28, -12], [s * 40, 32, -20], [s * 45, 40, -26], (t) => 4 * (1 - t) + 0.5, 6)); f.ball([s * 14, 30, 2], [9, 6, 9], { melt: 5 }); }); }
  if (look.feature === 3) both((s) => { for (let i = 0; i < 4; i++) { const x = s * (7 + i * 4.5), y = 26 - i * 0.8; f.ball([x, y, body.front(x, y)], [2.8, 1.8, 2], { melt: 2 }); } });
  return { parts, band: { y: 27, z: -9, rx: W - 0.5, rz: 32, tilt: -9 }, room: 15, neck: { r: W + 4, z: -17 }, hide };
}

export function molluscoid(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, mood, child } = pen, W = 34 + look.build * 5;
  const base = linear(skin), trim = linear(accent), deep = dim(base, 0.35), pale = linear(blend(blend(skin, accent, 0.5), '#ffffff', 0.25)), marks = markings(pen, rng.int(1, 90), W);
  const hide: Material = {
    rough: 0.36, shine: 0.7, soft: 1, under: [mix(base[0], trim[0], 0.5), mix(base[1], trim[1], 0.5), mix(base[2], trim[2], 0.5)],
    bump: (x, y, z) => { const c = cells(x * 0.24 + noise(x * 0.1, y * 0.1, z * 0.1) * 2, y * 0.24, 6); return clouds(x * 0.16, y * 0.16, z * 0.16) * 1.5 + step(0.32, 0, c[0]) * 0.35 * step(-8, 12, y) + Math.max(0, Math.sin(y * 0.9 + noise(x * 0.06, 0, z * 0.06) * 6)) ** 4 * age * 0.5 * step(8, 16, y); },
    color(p, out) {
      const [x, y, z] = p, n = clouds(x * 0.05, y * 0.05, z * 0.05), m = noise(x * 0.35, y * 0.35, z * 0.35);
      for (let i = 0; i < 3; i++) out[i] = base[i] * (0.72 + n * 0.5);
      tint(out, trim, step(0.5, 0.75, n) * 0.4 + step(24, 60, y) * 0.3);
      tint(out, deep, step(0.6, 0.72, m) * 0.35 + Math.exp(-(((Math.abs(x) - 20) / 10) ** 2) - ((y - 0) / 10) ** 2) * 0.35);
      tint(out, pale, step(-10, -26, y) * step(4, 24, z) * 0.4);
      marks(p, out);
    },
  };
  const f = new Part(hide, true, 10), tall = (child ? 0.8 : 0.92 + kin.next() * 0.26) * (look.feature === 1 ? 0.8 : 1), sweep = kin.range(-4, -14);
  f.ball([0, 14, -2], [W * 0.93, 26, 30]).ball([0, 32 * tall, -10 + sweep * 0.4], [W * 1.04, 34 * tall, 35], { melt: 14 }).ball([0, -8, 6], [W * 0.76, 20, 23], { melt: 12 });
  const parts: Part[] = [f];
  const stalk = look.feature === 3;
  const eyes: V3[] = look.eyeCount === 1 ? [[0, 6, 24]] : [[-W * 0.56, 2, 17], [W * 0.56, 2, 17]];
  if (stalk) eyes.splice(0, eyes.length, ...(look.eyeCount === 1 ? [[0, 82, 10]] : [[-27, 78, 6], [27, 78, 6]]) as unknown as V3[]);
  if (look.eyeCount === 3) eyes.push([0, 24, 24]);
  if (look.eyeCount >= 4) eyes.push([-13, 25, 21], [13, 25, 21]);
  eyes.forEach((at, i) => {
    const [x, y, z] = at, small = eyes.length > 2 && i > 1, r = small ? 5.6 : look.eyeCount === 1 ? 13 : child ? 12 : 10.8, s = Math.sign(x), a = stalk || !s ? 0 : 24, [dx, dz] = [Math.sin(a / 57.3) * s, Math.cos(a / 57.3)];
    if (stalk && !small) f.curve([x * 0.42, 40 * tall, 2], [x * 0.6, 58, 6], [x, 58, 4], [x, y - 4, z - 3], (t) => 9 - t * 2.2, 6, { melt: 6 });
    f.ball([x, y, z], r + 2, { melt: 5 });
    const open = { stern: 0.5, calm: 0.62, warm: 0.7 }[mood] - age * 0.12;
    f.ball([x + dx * (r + 1.6), y, z + dz * (r + 1.6)], [r * 0.95, r * open, 7], { cut: true, melt: 1.6, turn: [0, s * a, s * (mood === 'stern' ? 12 : -6)] });
    const g: V3 = [mix(dx, pen.gaze[0], 0.65), pen.gaze[1] * 0.7, 0.92], l = Math.hypot(...g);
    parts.push(new Part(eye([x, y, z], pen.eyes, { iris: 1.12, pupil: 'bar', gaze: [g[0] / l, g[1] / l, g[2] / l], white: dim(base, 0.4) })).ball([x, y, z], r));
  });
  // Arms hang where a mouth would be, with suckers along the ones in front
  const cup: Material = { rough: 0.3, shine: 0.8, soft: 1, under: pale, color(_, out) { for (let i = 0; i < 3; i++) out[i] = pale[i]; } }, suckers = new Part(cup, true, 0.4);
  const n = 7 + rng.int(0, 2), arms: Part[] = [new Part(hide, true, 2.4), new Part(hide, true, 2.4)];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * 2 - 1, back = i % 2, a = t * 1.25, r0 = W * 0.52, x0 = Math.sin(a) * r0, z0 = Math.cos(a) * 17 + 5 - back * 5, len = (child ? 34 : 50) + rng.next() * 24 - Math.abs(t) * 6, sway = rng.range(-9, 9) + t * 15, fat = 7.4 + look.build * 2.4 - back;
    const [g0, g1, g2, g3]: V3[] = [[x0, -10, z0], [x0 * 1.35, -18 - len * 0.25, z0 + 9 - back * 6], [x0 * 1.3 + sway * 0.6, -18 - len * 0.7, z0 + 3], [x0 * 1.2 + sway * 1.5 + rng.range(-6, 6), -14 - len, z0 + 5 + rng.range(0, 8)]];
    arms[back].curve(g0, g1, g2, g3, (v) => fat * (1 - v) ** 0.72 + 1.1, 9, { melt: 2.4 });
    if (!back) for (let k = 2; k < 9; k++) { const v = k / 10, u = 1 - v, at = [0, 1, 2].map((j) => u * u * u * g0[j] + 3 * u * u * v * g1[j] + 3 * u * v * v * g2[j] + v * v * v * g3[j]), w = fat * (1 - v) ** 0.72 + 1.1; both((s) => suckers.ring([at[0] + s * w * 0.42, at[1] + (s > 0 ? 1.5 : 0), at[2] + w * 0.86], w * 0.27, w * 0.27, w * 0.13, { turn: [78, s * 22, 0] })); }
  }
  parts.push(...arms, suckers);
  if (look.feature === 0) {
    // A cowl of thicker skin with a ruffled hem
    const cowl = new Part({ ...hide, rough: 0.3, color(p, out) { hide.color(p, out); tint(out, trim, 0.45 + step(30, 14, p[1]) * 0.3); } }, true, 5);
    cowl.ball([0, 36 * tall, -10 + sweep * 0.4], [W * 1.12, 33 * tall, 37]).ball([0, -6, 30], [W * 1.3, 26, 40], { cut: true, melt: 4 });
    for (let i = 0; i < 13; i++) { const a = -1.7 + (i / 12) * 3.4; cowl.ball([Math.sin(a) * W * 1.06, 19 + Math.cos(a) * 4 + (i % 2) * 3.5, Math.cos(a) * 33 - 9], [5.4, 4.2, 4.6], { melt: 4 }); }
    parts.push(cowl);
  }
  let bandY = 38 * tall + 4;
  if (look.feature === 1) {
    const c1 = linear(blend(accent, '#ffffff', 0.12)), c2 = dim(linear(accent), 0.28), [sx, sy, sz] = [0, 46, -12];
    const shell: Material = {
      rough: 0.3, shine: 0.9, soft: 0.3, under: c1, bump: (x, y, z) => Math.sin(Math.atan2(y - sy, x - sx) * 26) * 0.35 + noise(x * 0.3, y * 0.3, z * 0.3) * 0.7,
      color(p, out) { const a = Math.atan2(p[1] - sy, p[0] - sx), r = Math.hypot(p[0] - sx, p[1] - sy), b = Math.sin(a * 11 + r * 0.25 + noise(p[0] * 0.08, p[1] * 0.08, 1) * 4); for (let i = 0; i < 3; i++) out[i] = mix(c1[i], c2[i], step(0.1, 0.8, b) * 0.6 + (1 - step(3, 14, r)) * 0.4); },
    };
    const sh = new Part(shell, true, 1.6), turns = 2.7;
    for (let i = 0; i < 46; i++) { const at = (k: number): [V3, number] => { const t = k / 46, a = -0.5 + t * turns * Math.PI * 2, r = 31 * (1 - t) ** 1.05; return [[sx + Math.cos(a) * r, sy + Math.sin(a) * r * 0.92, sz + t * 25], 12.5 * (1 - t) ** 0.85 + 1.6]; }; const [a, ra] = at(i), [b, rb] = at(i + 1); sh.limb(a, b, ra, rb); }
    sh.ball([sx, sy, sz - 12], [36, 34, 20], { melt: 4 });
    parts.push(sh); bandY = 70;
  }
  if (look.feature === 2) {
    const frond = new Part({ ...hide, soft: 1, color(p, out) { const t = step(46, 104, Math.hypot(p[0], p[1])); for (let i = 0; i < 3; i++) out[i] = mix(base[i], trim[i], t); out[3] = look.pattern === 'glow' ? step(78, 100, Math.hypot(p[0], p[1])) * 0.45 : 0; } }, true, 1.5), size = child ? 0.55 : 1;
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.27, l = (32 + rng.next() * 14) * size, b = rng.range(-6, 6); const tip: V3 = [Math.sin(a) * (30 + l) + b, 30 * tall + Math.cos(a) * (32 + l * 0.9), -6 + rng.range(-10, 8)]; frond.curve([Math.sin(a) * 25, 26 * tall + Math.cos(a) * 31, -8], [Math.sin(a) * 34, 30 * tall + Math.cos(a) * 44, -4], [Math.sin(a) * (30 + l * 0.7) - b, 30 * tall + Math.cos(a) * (32 + l * 0.7), -8], tip, (t) => 4.2 - t * 1.9, 6).ball(tip, 4.6, { melt: 2 }); }
    parts.push(frond);
  }
  return { parts, band: { y: bandY, z: -10 + sweep * 0.4, rx: W * (look.feature === 1 ? 0.6 : 1.0), rz: look.feature === 1 ? 14 : 34, tilt: -6 }, room: 26, neck: { r: W * 0.72, z: -8 }, hide, bare: look.feature === 1 };
}

export function insectoid(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, mood, child } = pen, W = 27 + look.build * 5;
  const base = linear(skin), trim = linear(accent), deep = dim(base, 0.25), marks = markings(pen, rng.int(1, 90), W + 2), sheen = linear(blend(accent, '#60ffe0', 0.4));
  const hide: Material = {
    rough: 0.27, shine: 1, bump: (x, y, z) => clouds(x * 0.22, y * 0.22, z * 0.22) * 0.9 + noise(x * 1.6, y * 1.6, z * 1.6) * 0.09 + (noise(x * 0.9, y * 0.9, z * 0.9) > 0.8 - age * 0.12 ? -0.25 : 0),
    color(p, out) {
      const [x, y, z] = p, n = clouds(x * 0.08, y * 0.08, z * 0.08);
      for (let i = 0; i < 3; i++) out[i] = base[i] * (0.6 + n * 0.75);
      // Shell shimmers where it turns away
      tint(out, sheen, (1 - clamp(p[5])) ** 2 * 0.4);
      tint(out, deep, step(0.55, 0.7, noise(x * 0.14, y * 0.14, z * 0.14)) * 0.35 + Math.exp(-((x / 1.3) ** 2)) * 0.6 * step(-8, 6, y) + step(-22, -36, y) * 0.35);
      tint(out, trim, Math.exp(-(((Math.abs(x) - 7) / 3) ** 2) - ((y - 24) / 12) ** 2) * 0.55);
      marks(p, out);
    },
  };
  const f = new Part(hide, true, 7), narrow = kin.range(0.8, 1.1);
  f.ball([0, 17, -4], [W, 25, 25]).ball([0, -2, 5], [19 * narrow, 22, 20], { melt: 12 }).ball([0, -19, 11], [13.5 * narrow, 14, 13], { melt: 8 });
  // Face plates: a shield over the mouth, cheeks, and a seam down the middle
  f.ball([0, -13, 20], [9.5, 8.5, 7], { melt: 2 }).limb([-11, -4, 21], [11, -4, 21], 0.6, 0.6, { cut: true, melt: 1.6 }).limb([0, 3, 26.5], [0, 40, 12], 0.7, 0.5, { cut: true, melt: 2 });
  both((s) => { f.ball([s * 13, -14, 9], [6, 11, 9], { melt: 2.4, turn: [0, 0, s * 14] }); f.ball([s * 22, 15, 9], [12, 18, 12], { melt: 4, turn: [0, 0, s * -16] }); f.ball([s * 8, 30, 17], [5, 5, 4], { melt: 4 }); });
  f.ball([0, -27, 15], [8.5, 4, 7], { melt: 1.5 });
  // Many-sided eyes
  const hue = linear(pen.eyes), dusk = dim(hue, 0.16), alt = linear(blend(pen.eyes, '#40e0ff', 0.45)), parts: Part[] = [f];
  const compound: Material = {
    rough: 0.2, shine: 1.5,
    bump: (x, y, z) => { const g = 0.62, v = y * g * 1.15, r = Math.round(v), u = (Math.atan2(x, z + 6) * 30 + 0) * g + (r & 1) * 0.5, du = u - Math.round(u), dv = v - r; return -Math.min(1, (du * du + dv * dv) * 4) * 0.42; },
    color(p, out) {
      const t = clamp(p[5]), band = Math.sin(p[1] * 0.42 + p[0] * 0.2);
      for (let i = 0; i < 3; i++) out[i] = mix(dusk[i], hue[i], 0.25 + t * 0.55) + alt[i] * (1 - t) * 0.35;
      tint(out, dusk, step(0.2, 0.9, band) * 0.3);
      // A dark spot seems to follow whoever looks
      const d = Math.hypot(p[3] - pen.gaze[0], p[4] - pen.gaze[1]);
      tint(out, BLACK, (1 - step(0.12, 0.26, d)) * 0.7);
    },
  };
  const eyes = new Part(compound), wideEye = child ? 1.15 : 0.92 + kin.next() * 0.2, lean = mood === 'stern' ? -26 : mood === 'warm' ? -10 : -17;
  both((s) => eyes.ball([s * (W * 0.88), 15, 11], [10.5 * wideEye, 17 * wideEye, 13.5], { turn: [0, s * 20, s * lean] }));
  if (look.eyeCount >= 4) both((s) => { eyes.ball([s * 8.5, 33, 15.5], 4.4); f.ball([s * 8.5, 32.5, 14.4], 5.2, { melt: 2 }); });
  if (look.eyeCount >= 6) both((s) => { eyes.ball([s * 17, 36, 7], 3.7); f.ball([s * 17, 35.5, 6], 4.5, { melt: 2 }); });
  parts.push(eyes);
  // Jaws and feelers
  const jawC = linear(blend(accent, '#2a1408', 0.45)), jawD = dim(jawC, 0.15), jawM: Material = { rough: 0.2, shine: 1.1, bump: (x, y, z) => noise(x * 0.5, y * 1.4, z * 0.5) * 0.6, color(p, out) { const t = step(-26, -52, p[1]); for (let i = 0; i < 3; i++) out[i] = mix(jawC[i], jawD[i], t); } };
  const bite = { stern: 3, calm: 6, warm: 9 }[mood], big = (child ? 0.6 : 1) * (0.85 + kin.next() * 0.4), jaws = new Part(jawM, true, 1);
  both((s) => {
    jaws.curve([s * 12, -20, 17], [s * (21 * big), -28, 25], [s * (18 * big), -30 - 17 * big, 29], [s * bite, -28 - 21 * big, 29], (t) => 5.6 * (1 - t) ** 0.7 * big + 0.6, 9);
    jaws.limb([s * (16 * big), -35 - 6 * big, 28], [s * (11 * big), -37 - 6 * big, 29], 2, 0.4);
    jaws.curve([s * 5, -28, 18], [s * 7, -36, 23], [s * 5, -43, 24], [s * 2.5, -47, 21], (t) => 2 - t * 1.2, 6);
  });
  parts.push(jaws);
  const wire: Material = { rough: 0.35, shine: 0.8, bump: (x, y, z) => Math.sin((y + z * 0.5) * 2.2) * 0.22, color(p, out) { const t = 0.4 + 0.6 * step(-0.2, 0.5, Math.sin(p[1] * 0.7)); for (let i = 0; i < 3; i++) out[i] = trim[i] * 0.6 * t; void p; } };
  if (look.feature === 0 || look.feature === 2) {
    const reach = (child ? 0.55 : 1) * (42 + rng.next() * 14), feelers = new Part(wire, true, 0.5);
    both((s) => {
      const q = rng.range(-5, 5), g: V3[] = [[s * 7, 35, 18], [s * 10, 40 + reach * 0.55, 30], [s * (26 + q), 44 + reach, 22], [s * (46 + reach * 0.3), 34 + reach * 0.86 + q, 2]];
      f.ball([s * 7, 34, 17], 4, { melt: 2.5 });
      feelers.curve(g[0], g[1], g[2], g[3], (t) => 2.2 - t * 1.3, 14);
      if (look.feature === 2) for (let i = 3; i < 15; i++) { const v = i / 15, u = 1 - v, at = [0, 1, 2].map((j) => u * u * u * g[0][j] + 3 * u * u * v * g[1][j] + 3 * u * v * v * g[2][j] + v * v * v * g[3][j]), l = 13 * Math.sin(v * 3) + 2; feelers.limb(at as unknown as V3, [at[0] - s * l * 0.7, at[1] + l * 0.75, at[2] + 2], 0.8, 0.35).limb(at as unknown as V3, [at[0] + s * l * 0.85, at[1] - l * 0.35, at[2] + 2], 0.8, 0.35); }
    });
    parts.push(feelers);
  }
  if (look.feature === 1) { const h = child ? 0.5 : 1; parts.push(new Part(jawM.bump ? { ...hide, color(p, out) { hide.color(p, out); tint(out, dim(trim, 0.6), step(32, 60, p[1]) * 0.8); } } : hide, true, 2).curve([0, 26, 20], [0, 36 + 14 * h, 34], [0, 38 + 34 * h, 34], [0, 34 + 54 * h, 16], (t) => 7.4 * (1 - t) ** 0.75 + 0.8, 10).curve([0, 44, 30], [0, 52, 38], [0, 58, 41], [0, 40 + 28 * h, 44], (t) => 3.2 * (1 - t) + 0.4, 5)); }
  if (look.feature === 3) {
    const dome = new Part({ ...hide, color(p, out) { for (let i = 0; i < 3; i++) out[i] = trim[i] * (0.55 + clouds(p[0] * 0.1, p[1] * 0.1, p[2] * 0.1) * 0.6); tint(out, sheen, (1 - clamp(p[5])) ** 2 * 0.5); } }, true, 2);
    dome.ball([0, 27, -6], [W + 7, 25, 31]).ball([0, -2, 24], [W * 1.5, 27, 30], { cut: true, melt: 3 }).limb([0, 60, 20], [0, 34, 32], 0.8, 0.8, { cut: true, melt: 2 });
    both((s) => dome.ball([s * 14, 45, 8], [5, 4, 6], { melt: 4 })); parts.push(dome);
  }
  // Rings of shell around the neck
  for (let i = 0; i < 4; i++) f.ball([0, -36 - i * 10.5, -10 - i * 1.6], [14 + i * 3.4 + look.build * 3, 6.6, 14 + i * 3], { melt: 1.4 });
  return { parts, band: { y: 32, z: -5, rx: W * 0.98, rz: 25, tilt: -7 }, room: 14, neck: { r: 23 + look.build * 4, z: -15 }, hide };
}
