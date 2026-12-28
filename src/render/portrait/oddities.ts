import { blend } from '../../sim/species';
import { cells, clamp, clouds, linear, mix, noise, step, tint } from './grain';
import type { Head, Pen } from './parts';
import { both, ember, eye, markings } from './parts';
import type { Material, V3 } from './solid';
import { Part, Scene } from './solid';
import type { Glow } from './studio';

/** Heads of fungi, living stone, and machines. */

const flat = { turn: [0, 0, 0] as V3, pivot: [0, 0, 0] as V3 };
const dim = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

export function fungoid(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, mood, child } = pen, W = 25 + look.build * 5;
  const base = linear(skin), capC = linear(accent), deep = dim(base, 0.35), pale = linear(blend(accent, '#fff6e0', 0.7)), glow = look.pattern === 'glow', marks = markings(pen, rng.int(1, 90), W + 2);
  const fibre = (x: number, y: number, z: number) => noise(Math.atan2(x, z) * 9, y * 0.04, 3) * 1.6 + noise(Math.atan2(x, z) * 24, y * 0.08, 5) * 0.7;
  const hide: Material = {
    rough: 0.72, shine: 0.25, soft: 1, under: [0.8, 0.55, 0.35], bump: (x, y, z) => fibre(x, y, z) * 0.6 + clouds(x * 0.3, y * 0.3, z * 0.3) * 0.7,
    color(p, out) {
      const [x, y, z] = p, h = fibre(x, y, z), n = clouds(x * 0.07, y * 0.07, z * 0.07);
      for (let i = 0; i < 3; i++) out[i] = base[i] * (0.62 + h * 0.2 + n * 0.25);
      tint(out, deep, step(0.55, 0.7, noise(x * 0.18, y * 0.1, z * 0.18)) * 0.3 * (1 + age) + step(-48, -80, y) * 0.35);
      tint(out, capC, step(14, 26, y) * 0.35);
      marks(p, out);
    },
  };
  const f = new Part(hide, true, 9), smile = { stern: -1, calm: 1, warm: 3.4 }[mood];
  f.limb([0, 26, -4], [0, -6, 0], W * 0.88, W, { melt: 8 }).limb([0, -6, 0], [0, -92, -10], W, W * 1.12 + 3, { melt: 12 });
  f.ball([0, -4, W * 0.62], [W * 0.62, 17, 9], { melt: 9 }).ball([0, -5, W * 0.95], [3.6, 3.2, 3.4], { melt: 4 });
  // Brow, cheeks, and a soft fold for a mouth
  f.curve([-W * 0.7, 9.5, W * 0.62], [-W * 0.3, 12.5 - (mood === 'stern' ? 2 : 0), W], [W * 0.3, 12.5 - (mood === 'stern' ? 2 : 0), W], [W * 0.7, 9.5, W * 0.62], () => 3, 6, { melt: 5 });
  both((s) => { f.ball([s * W * 0.46, -9, W * 0.76], [6.4, 5, 5], { melt: 6 }); });
  f.ball([0, -20, W * 0.8], [8, 3, 4.5], { melt: 4 });
  const plain = new Scene([f], flat);
  both((s) => { let last: V3 | null = null; for (let i = 0; i <= 5; i++) { const x = s * i * 2.5, y = -15.5 + smile * (i / 5) ** 2, at: V3 = [x, y, plain.front(x, y) + 0.4]; if (last) f.limb(last, at, 1.25 - i * 0.08, 1.2 - i * 0.08, { cut: true, melt: 1.6 }); last = at; } });
  const parts: Part[] = [f];
  const eyes: V3[] = look.eyeCount === 1 ? [[0, 2, W - 5]] : [[-W * 0.42, 2, W * 0.66], [W * 0.42, 2, W * 0.66]];
  if (look.eyeCount === 3) eyes.push([0, 14.5, W * 0.82]);
  if (look.eyeCount >= 4) eyes.push([-6.5, 15, W * 0.78], [6.5, 15, W * 0.78]);
  eyes.forEach(([x, y, z], i) => {
    const small = eyes.length > 2 && i > 1, r = small ? 4.4 : look.eyeCount === 1 ? 10 : child ? 8.4 : 7.4, s = Math.sign(x);
    f.ball([x, y, z], r + 1.8, { melt: 3 }).ball([x, y, z + r + 1.2], [r * 0.86, r * ({ stern: 0.48, calm: 0.62, warm: 0.6 }[mood] - age * 0.1), 6], { cut: true, melt: 1.2, turn: [0, s * 12, s * (mood === 'stern' ? 10 : -4)] });
    parts.push(new Part(eye([x, y, z], pen.eyes, { iris: 0.85, pupil: 'round', pupilSize: 0.5, gaze: pen.gaze, white: [0.2, 0.17, 0.12] })).ball([x, y, z], r));
  });

  // The cap, with gills under it and flecks of an old veil on top
  const tall = look.feature === 2, size = child ? 0.74 : 1, span = (tall ? W * 1.42 : W * (1.95 + look.build * 0.25 + kin.next() * 0.25)) * size, y0 = 24, high = (tall ? 62 : 30 + kin.next() * 9) * size, cz = -3, wart = look.pattern !== 'plain';
  const flecks = (x: number, y: number, z: number) => { const c = cells(Math.atan2(x, z - cz) * 4.2, Math.hypot(x, z - cz) * 0.11 + y * 0.05, 7); return (1 - step(0.2, 0.34, c[0])) * (c[2] > 0.35 ? 1 : 0); };
  const ribs = (x: number, z: number) => Math.abs(Math.sin(Math.atan2(x, z - cz) * 34));
  const capM: Material = {
    rough: 0.36, shine: 0.75, soft: 0.9, under: capC,
    bump(x, y, z) {
      const under = y < y0 + 1.5 && Math.hypot(x, z - cz) < span - 1.5;
      return under ? ribs(x, z) * 1.6 : clouds(x * 0.12, y * 0.12, z * 0.12) * 1.6 + (wart ? flecks(x, y, z) * 1.6 : 0) + age * noise(Math.atan2(x, z) * 9, y * 0.1, 2) * 1.6;
    },
    color(p, out) {
      const [x, y, z] = p, r = Math.hypot(x, z - cz) / span;
      if (p[4] < -0.2 && r < 0.99) { const g = ribs(x, z); for (let i = 0; i < 3; i++) out[i] = mix(base[i], pale[i], 0.4) * (0.3 + g * 0.6); if (glow) { tint(out, pale, 0.4); out[3] = 0.35 * g; } return; }
      const n = clouds(x * 0.06, y * 0.06, z * 0.06);
      for (let i = 0; i < 3; i++) out[i] = capC[i] * (0.6 + n * 0.7);
      tint(out, dim(capC, 0.35), step(0.2, 1, (y - y0) / high) * 0.45 + step(0.6, 0.72, n) * 0.4);
      tint(out, pale, step(0.86, 1.02, r) * 0.3);
      if (wart) { const t = flecks(x, y, z); tint(out, pale, t * 0.88); if (glow) out[3] = t * 0.6; }
    },
  };
  const cap = new Part(capM, true, 4);
  cap.ball([0, y0, cz], [span, high, span * 0.94]).ball([0, y0 - 24, cz], [span * 1.5, 24 + (tall ? 2 : 3), span * 1.5], { cut: true, melt: 2.5 });
  cap.ring([0, y0 + 2.5, cz], span * 0.965, span * 0.905, 2.6, { melt: 3 });
  if (tall) cap.ball([0, y0 + high * 0.92, cz], [10, 9, 10], { melt: 9 });
  parts.push(cap);
  if (look.feature === 1) {
    const shelf = new Part({ ...capM, bump: (x, y, z) => Math.sin(Math.hypot(x, z) * 1.1) * 0.6 + noise(x * 0.4, y, z * 0.4), color(p, out) { const r = Math.hypot(p[0], p[2]), b = 0.5 + 0.5 * Math.sin(r * 0.55 + noise(p[0] * 0.1, p[1] * 0.2, p[2] * 0.1) * 3); for (let i = 0; i < 3; i++) out[i] = mix(capC[i] * 0.8, pale[i], b * 0.6); } }, true, 2);
    both((s) => { for (let i = 0; i < 4; i++) { const y = 10 - i * 15 + s * 3, w = 14 - Math.abs(i - 1.2) * 2.4; shelf.ball([s * (W * 0.94 + w * 0.3), y, 6 - i * 4], [w, 3.4, w * 0.95], { turn: [6, 0, s * 10] }).ball([s * (W * 0.94 + w * 0.3), y - 4.4, 6 - i * 4], [w * 0.95, 3.4, w], { cut: true, melt: 1.5, turn: [6, 0, s * 10] }); } });
    parts.push(shelf);
  }
  if (look.feature === 3) {
    const lace = new Part({ rough: 0.6, shine: 0.3, soft: 1, under: pale, bump: (x, y, z) => noise(x, y * 0.5, z) * 0.5, color(p, out) { for (let i = 0; i < 3; i++) out[i] = mix(pale[i], capC[i], step(20, -40, p[1]) * 0.35) * 0.8; } }, true, 1.2);
    for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2 + rng.range(-0.06, 0.06), r = span * 0.93, l = 40 + rng.next() * 30, x = Math.sin(a) * r, z = Math.cos(a) * r * 0.94 + cz; if (Math.cos(a) > 0.72) continue; lace.curve([x, y0 + 1, z], [x * 1.03, y0 - l * 0.4, z], [x * 0.97 + rng.range(-3, 3), y0 - l * 0.7, z], [x * 0.95 + rng.range(-4, 4), y0 - l, z], (t) => 1.7 - t * 0.9, 5); }
    parts.push(lace);
  }
  return { parts, band: { y: y0 + high * (tall ? 0.5 : 0.62), z: cz, rx: span * (tall ? 0.84 : 0.76), rz: span * (tall ? 0.8 : 0.72), tilt: -4 }, room: high * 0.45, neck: { r: W * 1.1 + 4, z: -9 }, hide, bare: true };
}

/** A pointed prism. */
const shard = (part: Part, at: V3, dir: V3, r: number, len: number, spin: number) => {
  const l = Math.hypot(...dir), d: V3 = [dir[0] / l, dir[1] / l, dir[2] / l], x: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const a0: V3 = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]], al = Math.hypot(...a0), a: V3 = [a0[0] / al, a0[1] / al, a0[2] / al], b: V3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const planes: { n: V3; d: number }[] = [{ n: [-d[0], -d[1], -d[2]], d: 4 }];
  for (let i = 0; i < 6; i++) {
    const t = spin + (i / 6) * Math.PI * 2, [c, s] = [Math.cos(t), Math.sin(t)], n: V3 = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
    planes.push({ n, d: r * (0.86 + (i % 3) * 0.1) });
    // The tip is cut off-center, as crystals are
    const k = 0.62 + (i % 2) * 0.16, m = Math.hypot(1, k);
    planes.push({ n: [n[0] + d[0] * k, n[1] + d[1] * k, n[2] + d[2] * k], d: (len * k + (i % 3) * 0.7) / m });
  }
  part.hull(at, planes, len + r, 0.25);
};

export function lithoid(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, mood, child } = pen, W = 31 + look.build * 6;
  const base = linear(skin), deep = dim(base, 0.25), lightC = linear(blend(skin, '#ffffff', 0.35)), gem = linear(accent), moss: V3 = [0.09, 0.14, 0.04], salt = rng.int(1, 90), veined = look.feature === 3;
  const vein = (x: number, y: number, z: number) => { const c = cells(x * 0.045 + noise(x * 0.09, y * 0.09, z * 0.09) * 0.9, y * 0.045 + z * 0.02 + noise(y * 0.09, z * 0.09, x * 0.09) * 0.9, salt); return c[1] - c[0]; };
  const hide: Material = {
    rough: 0.78, shine: 0.38,
    bump: (x, y, z) => clouds(x * 0.16, y * 0.16, z * 0.16) * 3.2 + noise(x * 1.1, y * 1.1, z * 1.1) * 0.5 + noise(x * 2.6, y * 2.6, z * 2.6) * 0.16 - (1 - step(0, 0.055, vein(x, y, z))) * 1.7,
    color(p, out) {
      const [x, y, z] = p, n = clouds(x * 0.09, y * 0.09, z * 0.09), g = noise(x * 1.5, y * 1.5, z * 1.5), v = vein(x, y, z);
      for (let i = 0; i < 3; i++) out[i] = base[i] * (0.45 + n * 0.75 + (g - 0.5) * 0.35);
      if (look.pattern === 'stripes') tint(out, deep, step(0.1, 0.7, Math.sin(y * 0.35 + noise(x * 0.04, y * 0.04, z * 0.04) * 9)) * 0.5);
      if (look.pattern === 'mottled') tint(out, lightC, step(0.55, 0.7, noise(x * 0.12 + 4, y * 0.12, z * 0.12)) * 0.5);
      tint(out, lightC, step(0.84, 0.95, noise(x * 1.1, y * 1.1, z * 1.1)) * 0.6);
      if (g > 0.86) out[4] = 0.35;
      const crack = 1 - step(0.01, veined ? 0.085 : 0.05, v);
      if (veined || look.pattern === 'glow') { const lit = crack * (veined ? 1 : step(0.4, 0.6, n)); tint(out, gem, lit); out[3] = lit * 0.85; if (veined) tint(out, gem, (1 - step(0, 0.22, v)) * 0.22); } else tint(out, deep, crack * 0.8);
      if (age > 0.4) tint(out, moss, step(0.52, 0.66, noise(x * 0.1, y * 0.1, z * 0.1 + 7) + p[4] * 0.12) * (age - 0.25) * 0.95);
    },
  };
  // A boulder cut by many planes
  const f = new Part(hide, true, 2.5), cut = (at: V3, r: V3, n: number, rough = 0.12) => {
    const planes: { n: V3; d: number }[] = [];
    for (let i = 0; i < n; i++) { const y = 1 - ((i + 0.5) / n) * 2, a = i * 2.39996 + salt, s = Math.sqrt(1 - y * y), v: V3 = [Math.cos(a) * s + rng.range(-0.1, 0.1), y + rng.range(-0.1, 0.1), Math.sin(a) * s + rng.range(-0.1, 0.1)]; const l = Math.hypot(...v), u: V3 = [v[0] / l, v[1] / l, v[2] / l]; planes.push({ n: u, d: Math.hypot(u[0] * r[0], u[1] * r[1], u[2] * r[2]) * rng.range(0.9 - rough, 0.98) }); }
    f.hull(at, planes, Math.max(...r) * 1.35, 1.6);
  };
  cut([0, 14, -5], [W + 1, 33, 33], 26);
  cut([0, -20, 5], [W * (0.7 + kin.next() * 0.16), 22, 25], 18);
  f.box([0, 14.5, 25], [W * 0.78, 5.2, 6.5], 1.6, { melt: 3, turn: [14, 0, rng.range(-3, 3)] }).box([0, -3, 29], [5, 10, 5], 1.4, { melt: 3, turn: [-12, 0, 0] });
  both((s) => { f.box([s * W * 0.62, -9, 17], [8.5, 7, 8], 1.8, { melt: 3, turn: [0, s * 32, s * (18 + rng.range(-6, 6))] }); f.box([s * W * 0.5, -31, 9], [9, 8, 12], 2, { melt: 3, turn: [0, s * 20, s * -20] }); f.box([s * (W + 1), 4, -8], [5, 11, 8], 2, { melt: 3, turn: [0, 0, s * 8] }); });
  f.box([0, -36, 17], [10, 6.5, 8], 2, { melt: 3 });
  const grim = { stern: -2.4, calm: 0, warm: 2.6 }[mood];
  both((s) => f.limb([0, -21.5, 36], [s * 14, -21 + grim, 26], 1.7, 1.1, { cut: true, melt: 1 }));
  const parts: Part[] = [f], glows: Glow[] = [];
  const eyes: V3[] = look.eyeCount === 1 ? [[0, 4.5, 24]] : [[-13, 4.5, 23], [13, 4.5, 23]];
  if (look.eyeCount === 3) eyes.push([0, 27, 25]);
  const whole = new Scene([f], flat);
  eyes.forEach(([x, y, z0], i) => {
    const third = i === 2, r = look.eyeCount === 1 ? 8.5 : third ? 4.6 : child ? 7 : 6, z = third ? whole.front(x, y) - 3 : z0 + 1.5;
    f.box([x, y, z + 8], [r * 1.2, r * 0.72, 9.5], 1, { cut: true, melt: 1.4, turn: [0, 0, Math.sign(x) * (mood === 'stern' ? 14 : mood === 'warm' ? -7 : 4)] });
    parts.push(new Part(ember(pen.eyes, [x, y, 0], r * 1.1, 0.9)).ball([x, y, z - 1.5], [r * 1.1, r * 0.8, 3.4]));
    glows.push({ at: [x, y, z + 3], r: r * 1.7, color: pen.eyes, power: 0.55 });
  });
  const facet: Material = {
    rough: 0.08, shine: 1.7, soft: 0.8, under: gem, bump: (x, y, z) => noise(x * 0.3, y * 0.3, z * 0.3) * 0.5,
    color(p, out) { const t = clamp(p[5]), n = noise(p[0] * 0.13, p[1] * 0.13, p[2] * 0.13), inner = Math.max(0, Math.sin((p[0] + p[1] * 1.4 + p[2]) * 0.3 + n * 5)) ** 3; for (let i = 0; i < 3; i++) out[i] = gem[i] * (0.35 + n * 0.5 + (1 - t) * 0.4) + inner * 0.22; out[3] = 0.16 + (1 - step(28, 66, Math.hypot(p[0], p[1], p[2]))) * 0.3; },
  };
  const size = child ? 0.5 : 0.85 + kin.next() * 0.3;
  if (look.feature === 0) {
    const cr = new Part(facet);
    for (let i = 0; i < 11; i++) { const a = (i - 5) * 0.21 + rng.range(-0.05, 0.05), back = i % 2; shard(cr, [Math.sin(a) * W * 0.86, 20 + Math.cos(a) * 21, back ? -14 : 2], [Math.sin(a) * 1.05, Math.cos(a), back ? -0.35 : 0.12], (back ? 5.6 : 4.8) * (0.8 + size * 0.25), (back ? 46 : 32) * size * rng.range(0.75, 1.1), i); }
    parts.push(cr); glows.push({ at: [0, 52, 0], r: 34, color: accent, power: 0.16 });
  }
  if (look.feature === 1) { const plate = new Part({ ...hide, color(p, out) { hide.color(p, out); tint(out, gem, 0.18); } }, true, 0.8); for (let i = 0; i < 6; i++) { const t = i / 5; plate.box([rng.range(-2, 2), 22 + t * 27, 17 - t * 26], [W * (1.0 - t * 0.38), 3.1, 13], 1, { turn: [38 - t * 62, rng.range(-7, 7), rng.range(-4, 4)] }); } parts.push(plate); }
  if (look.feature === 2) { f.limb([1, 62, 20], [-2, 16, 32], 4.8, 0.7, { cut: true, melt: 1.5 }).limb([1, 60, -6], [1, 44, 14], 7, 4.5, { cut: true, melt: 1.5 }); const cr = new Part(facet); for (let i = 0; i < 5; i++) shard(cr, [rng.range(-2, 2), 26 + i * 3, 12 - i * 7], [rng.range(-0.25, 0.25), 1, 0.35 - i * 0.12], 3.8, (17 + rng.next() * 12) * size, i); parts.push(cr); glows.push({ at: [0, 40, 14], r: 13, color: accent, power: 0.4 }); }
  if (look.feature === 3) glows.push({ at: [0, 8, 20], r: 40, color: accent, power: 0.12 });
  // Neck of stacked blocks
  for (let i = 0; i < 2; i++) f.box([rng.range(-2, 2), -42 - i * 11, -8 - i * 2], [18 + i * 3 + look.build * 4, 7.4, 17 + i * 2], 2.6, { melt: 1.4, turn: [0, rng.range(-14, 14), rng.range(-5, 5)] });
  return { parts, glows, band: { y: 32, z: -7, rx: W + 0.5, rz: 31, tilt: -7 }, room: 18, neck: { r: 26 + look.build * 5, z: -14 }, hide };
}

export function machine(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, mood, child } = pen, W = 28 + look.build * 6, H = child ? 29 : 32;
  const base = linear(skin), trim = linear(accent), rust: V3 = [0.2, 0.07, 0.025], salt = rng.int(1, 90), marks = look.pattern === 'plain' || look.pattern === 'glow' ? null : markings(pen, salt, W);
  // Seams between panels, and the scratches of long service
  const seam = (x: number, y: number) => Math.min(Math.abs(Math.abs(x) - W * 0.56 - (y > 18 ? 5 : 0)), Math.abs(y - 21), Math.abs(y + 14) + (Math.abs(x) < W * 0.56 ? 9 : 0));
  const scratch = (x: number, y: number, z: number) => noise(x * 0.25 + y * 2.2, y * 0.2 - x * 0.12, z * 0.2) > 0.86 - age * 0.12 ? 1 : 0;
  const worn = (x: number, y: number, z: number) => clouds(x * 0.09 + salt, y * 0.09, z * 0.09);
  const hide: Material = {
    rough: 0.36, shine: 0.9, metal: true,
    bump: (x, y, z) => step(0.2, 0.75, seam(x, y)) * 0.6 + noise(x * 0.35, y * 5, z * 0.35) * 0.05 - scratch(x, y, z) * 0.12 + (worn(x, y, z) > 0.68 - age * 0.2 ? noise(x * 1.3, y * 1.3, z * 1.3) * 0.35 : 0),
    color(p, out) {
      const [x, y, z] = p, n = worn(x, y, z);
      for (let i = 0; i < 3; i++) out[i] = base[i] * (0.8 + n * 0.4) + 0.04;
      if (marks) marks(p, out);
      if (Math.abs(Math.abs(x) - W * 0.3) < 3 && y > 21 && z > -10) tint(out, trim, 0.8 * step(0.25, 0.4, n + 0.1));
      tint(out, [0.012, 0.013, 0.016], (1 - step(0.15, 0.65, seam(x, y))) * 0.85);
      const r = step(0.72 - age * 0.24, 0.8 - age * 0.2, n + (1 - p[6]) * 0.15);
      tint(out, rust, r * 0.8); out[4] = 1 + r * 1.2 + (n - 0.5) * 0.5;
      if (scratch(x, y, z)) tint(out, [0.75, 0.75, 0.76], 0.35);
    },
  };
  const darkM: Material = { rough: 0.42, shine: 0.7, bump: (x, y, z) => noise(x, y, z) * 0.12, color(_, out) { out[0] = 0.018; out[1] = 0.02; out[2] = 0.025; } };
  const steel: Material = { rough: 0.24, shine: 1, metal: true, bump: (x, y, z) => noise(x * 0.6, y * 4, z * 0.6) * 0.06, color(p, out) { const n = noise(p[0] * 0.3, p[1] * 0.3, p[2] * 0.3); out[0] = 0.32 + n * 0.12; out[1] = 0.33 + n * 0.12; out[2] = 0.36 + n * 0.12; } };
  const f = new Part(hide, true, 1.2), dark = new Part(darkM), st = new Part(steel, true, 0.5), parts: Part[] = [f, dark, st], glows: Glow[] = [];
  const kind = kin.int(0, 2), round = [6, 15, 10][kind], jawW = W * [0.72, 0.6, 0.82][kind];
  f.box([0, 14, -6], [W, H - 2, 30], round).box([0, 22, 16], [W * 0.86, 13, 11], 5, { melt: 3 });
  f.box([0, -24, 2], [jawW, 14, 23], 5, { melt: 0.4 });
  if (kind === 1) f.ball([0, 26, -6], [W * 0.96, 24, 29], { melt: 6 });
  both((s) => {
    f.box([s * W * 0.74, -10, 13], [6.5, 14, 10], 3, { melt: 1.4, turn: [0, s * 24, s * 8] });
    // Bearings where the ears would be
    st.tube([s * (W + 2.5), 3, -5], 9.5, 9.5, 3, 1.6, { turn: [0, 0, 90] });
    f.ball([s * (W + 2), 3, -5], [4.5, 7.6, 7.6], { melt: 0.3 });
    dark.ball([s * (W + 5.8), 3, -5], [1.4, 3, 3]);
    for (const [bx, by] of [[W * 0.78, 32], [W * 0.78, 25], [jawW * 0.86, -31]]) st.ball([s * bx, by, by > 0 ? 24.5 : 23], [1.5, 1.5, 1.3]);
  });
  // A dark visor set into the face, with lamps behind its rim
  const rows = look.eyeCount > 2, vy = rows ? 5 : 3.5, vh = rows ? 13 : 9.5;
  f.box([0, vy, 30], [W * 0.82, vh, 9], 4, { cut: true, melt: 1.5 });
  dark.box([0, vy, 12], [W * 0.84, vh + 1, 11], 3);
  const lamps: [number, number, number][] = look.eyeCount === 1 ? [[0, 3.5, 8.4]] : [[-W * 0.4, rows ? 1.5 : 3.5, 6.6], [W * 0.4, rows ? 1.5 : 3.5, 6.6]];
  if (look.eyeCount === 3) lamps.push([0, 12.5, 4]);
  if (look.eyeCount >= 4) lamps.push([-W * 0.2, 13, 3.4], [W * 0.2, 13, 3.4]);
  lamps.forEach(([x, y, r]) => {
    const squint = { stern: 0.7, calm: 1, warm: 0.92 }[mood];
    st.tube([x, y, 24.5], r + 0.6, r + 0.6, 2.6, 1.1, { turn: [90, 0, 0] });
    parts.push(new Part(ember(pen.eyes, [x, y, 0], r, 0.95)).ball([x, y, 23.6], [r, r * squint, 2.6]));
    if (mood === 'stern') dark.box([x, y + r * 0.95, 27.5], [r + 1.4, r * 0.32, 1.6], 0.5, { turn: [0, 0, Math.sign(x) * 12] });
    glows.push({ at: [x, y, 28], r: r * 2.1, color: pen.eyes, power: 0.65 });
  });
  // Speaker grille and jaw pistons
  const slats = 5 + rng.int(0, 3), gw = jawW * 0.58;
  f.box([0, -23, 27], [gw, 6.6, 5], 2, { cut: true, melt: 0.8 }); dark.box([0, -23, 17], [gw, 6.6, 5], 1);
  for (let i = 0; i < slats; i++) st.box([-gw + ((i + 0.5) * gw * 2) / slats, -23, 23], [(gw / slats) * 0.42, 6.8, 1.8], 0.5);
  both((s) => { st.limb([s * jawW * 0.92, -8, 18], [s * jawW * 0.86, -30, 18], 1.7, 1.7).limb([s * jawW * 0.92, -2, 17.5], [s * jawW * 0.89, -18, 18], 2.7, 2.7); });
  if (look.feature !== 2) f.box([0, 45, -6], [W * 0.5, 3, 18], 2, { melt: 1 });
  const lampM = (at: V3, r: number, color = accent) => { parts.push(new Part(ember(color, at, r, 0.9)).ball(at, r)); glows.push({ at, r: r * 2.2, color, power: 0.5 }); };
  if (look.feature === 0) { const h = child ? 0.6 : 1; st.limb([10, 44, -10], [10, 44 + 38 * h, -12], 2.4, 1.5).ball([10, 48, -10], [5.5, 3, 5.5]).tube([10, 44 + 28 * h, -12], 6, 6, 0.6, 0.5); f.box([10, 44 + 40 * h, -10], [11, 4.6, 6], 3); lampM([10, 44 + 40 * h, -3.6], 3); st.limb([-12, 44, -8], [-13, 44 + 20 * h, -9], 1.1, 0.7); }
  if (look.feature === 1) { both((s) => { const h = child ? 0.6 : 1; st.limb([s * (W + 3), 8, -8], [s * (W + 10 * h), 20 + 48 * h, -14], 1.7, 0.8).ball([s * (W + 3.2), 11, -8], [3.4, 5, 3.4]).limb([s * (W + 3), 4, -12], [s * (W + 7 * h), 14 + 30 * h, -20], 1.1, 0.6); lampM([s * (W + 10 * h), 21 + 48 * h, -14], 2.8); }); }
  if (look.feature === 2) { f.ball([0, 24, -7], [W + 3.5, 33, 34], { melt: 0.3 }).ball([0, -4, 26], [W * 1.6, 27, 22], { cut: true, melt: 1.2 }); f.box([0, 44, 2], [4, 14, 25], 2.5, { melt: 1.2, turn: [-16, 0, 0] }); both((s) => f.box([s * (W + 1.5), 14, -2], [3, 16, 14], 2, { melt: 1 })); }
  if (look.feature === 3) { f.box([0, 38, 10], [W * 0.72, 11, 22], 3, { cut: true, melt: 0.8 }); dark.box([0, 33, -2], [W * 0.7, 9, 20], 2); for (let i = 0; i < 5; i++) { const x = (i - 2) * W * 0.27; st.limb([x, 33, 21], [x, 45, 4], 1.6, 1.6).ball([x, 40, 16], [2.6, 2.6, 2.6]); if (i % 2 === 0) lampM([x, 41.5, 18.5], 1.7, i === 2 ? pen.eyes : accent); } }
  // Cables run down a steel spine
  for (let i = 0; i < 5; i++) st.tube([0, -42 - i * 9, -8 - i * 1.5], 11, 11, 2.6, 1.4);
  dark.limb([0, -30, -7], [0, -90, -16], 10.5, 11);
  const cable = new Part({ rough: 0.5, shine: 0.6, bump: (_, y) => Math.abs(Math.sin(y * 1.6)) * 0.5, color(_, out) { for (let i = 0; i < 3; i++) out[i] = trim[i] * 0.35 + 0.01; } });
  both((s) => { cable.curve([s * 12, -32, 6], [s * 22, -48, 12], [s * 17, -64, 10], [s * 26, -86, 0], () => 2.6, 9); dark.curve([s * 16, -30, -4], [s * 27, -44, 0], [s * 24, -62, -2], [s * 33, -84, -8], () => 2.2, 8); });
  return { parts, glows, band: { y: 33, z: -4, rx: W + (look.feature === 2 ? 3.6 : 1.4), rz: 28 + (look.feature === 2 ? 4 : 0), tilt: -5 }, room: 16, neck: { r: 21, z: -11 }, hide };
}
