import { blend } from '../../sim/species';
import { clamp, clouds, linear, mix, noise, step, tint } from './grain';
import type { Head, Pen } from './parts';
import { blood, both, eye, markings, pores } from './parts';
import type { Material, V3 } from './solid';
import { Part, Scene } from './solid';

/** Hair that runs from the crown, so that each strand follows the head. */
export function hair(color: string, crown: V3, grey: number, coarse = 1): Material {
  const c = linear(color), light = linear(blend(color, '#ffffff', 0.18)), ash: V3 = [0.5, 0.5, 0.5];
  const strand = (x: number, y: number, z: number) => {
    const a = Math.atan2(x - crown[0], z - crown[2]), r = Math.hypot(x - crown[0], z - crown[2]), l = r + Math.abs(y - crown[1]);
    const w = clamp(r / 12);
    return (noise(a * 13 * coarse, l * 0.045, 2) * 1.5 + noise(a * 34 * coarse, l * 0.07, 5) * 0.75 + noise(a * 52 * coarse, l * 0.09, 9) * 0.3) * w;
  };
  return {
    rough: 0.5, shine: 0.3, bump: (x, y, z) => strand(x, y, z) * 0.75,
    color(p, out) {
      const s = strand(p[0], p[1], p[2]);
      out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
      tint(out, light, clamp(s - 1) * 0.7);
      tint(out, [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3], clamp(1.05 - s) * 0.75);
      if (grey > 0) tint(out, ash, clamp(grey * 1.5 - 0.35 + s * 0.3 * Math.min(1, grey * 3)) * 0.85);
    },
  };
}

export interface Visage {
  parts: Part[];
  /** The skin, which horns and scalps grow out of */
  flesh: Part;
  hide: Material;
  /** Half the width of the skull */
  W: number;
  heavy: number;
  jaw: number;
  long: number;
  mouthY: number;
  chinY: number;
  crown: V3;
  /** A place on the skin, raised by `up` */
  on: (x: number, y: number, up?: number) => V3;
}

/** The face that humans and those who resemble them have in common, without anything on the scalp. */
export function visage(pen: Pen, has: { hair: string; brows: boolean; shaves: boolean; human?: boolean }): Visage {
  const { rng, kin, look, skin, age, mood, child } = pen, she = pen.woman && !child ? 1 : 0, hu = has.human ? 1 : 0;
  // What runs in the family, and what does not
  const heavy = look.build, jaw = clamp(0.35 + kin.next() * 0.4 + heavy * 0.35, 0, 1) * (child ? 0.35 : she ? 0.45 : 1), long = child ? -5 : kin.range(-2.5, 3.5) + rng.range(-1, 1);
  const noseL = (child ? 0.62 : 1 - she * 0.07) * (0.86 + kin.next() * 0.36), noseW = (child ? 0.8 : 1 - she * 0.13) * (0.82 + kin.next() * 0.42), full = 0.75 + kin.next() * 0.6 + she * 0.22, gap = 13.2 + rng.range(-0.8, 0.9), cheek = kin.range(-1, 1.6) - age * 1.5 + she * 0.7;
  const lid = { stern: 3.0, calm: 3.7, warm: 3.5 }[mood] * (1 + hu * 0.16) * (1 - age * 0.16) * (child ? 1.2 : 1 + she * 0.12) * (0.92 + rng.next() * 0.16), eyeR = child ? 9.3 : 8.5, eyeY = child ? -3 : 1, W = 30.5 + heavy * 4.5 - she * 1.2 - hu * 2;
  const mouthY = -26 - long * 0.4, corner = (hu ? { stern: 0.4, calm: 2.2, warm: 4 } : { stern: -0.7, calm: 1.3, warm: 3.6 })[mood], chinY = -43 - long + she * 1.5;
  const base = linear(skin), { flush, lips, under, shadow: shadowed } = blood(skin);
  const marks = markings(pen, rng.int(1, 90), W + 2), crease = step(0.35, 0.95, age), freckle = look.pattern === 'plain' && rng.chance(0.25) && !(hu && base[0] < 0.4), stubble = has.shaves && !child && rng.chance(0.4) && !she, tip = -11 * noseL - 1.5;
  const locks = has.hair;

  /** 1 along a line on either side of the face, fading over `wide` */
  const along = (ax: number, y: number, x0: number, y0: number, x1: number, y1: number, wide: number) => { const t = clamp(((ax - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)); return Math.exp(-(((ax - x0 - (x1 - x0) * t) ** 2 + (y - y0 - (y1 - y0) * t) ** 2) / wide ** 2)) * Math.sin(0.25 + t * 2.6); };
  /** The fold over an open eye */
  const folded = (ax: number, y: number) => { const u = (ax - gap) / 9.4; return Math.abs(u) > 1 || y < eyeY ? 0 : Math.exp(-(((y - eyeY - (lid + 3.4) * Math.sqrt(1 - u * u)) / 0.75) ** 2)) * (1 - u ** 4); };
  const wrinkles = (x: number, y: number, z: number) => {
    if (z < 4) return 0;
    const ax = Math.abs(x);
    let h = 0;
    if (hu) h -= folded(ax, y) * 0.7 + (child ? 0 : along(ax, y, 9, tip + 1, 14.5, mouthY - 1, 1.5) * (0.35 + age * 1.1 + (mood === 'warm' ? 0.35 : 0)));
    if (!crease) return h;
    const young = h;
    h = 0;
    // Forehead, corners of the eyes, and between the brows
    if (y > 12) h -= Math.max(0, Math.sin((y + noise(x * 0.09, 1, 2) * 5) * 1.05)) ** 5 * step(12, 17, y) * (1 - step(28, 34, y)) * (1 - step(17, 25, ax)) * (0.75 - hu * 0.3);
    const ex = ax - gap - 8, ey = y - eyeY;
    if (ex > 0 && Math.abs(ey) < 10) h -= Math.max(0, Math.sin(Math.atan2(ey, ex + 2) * 9)) ** 4 * step(0, 2, ex) * (1 - step(6, 11, ex)) * 0.5;
    h -= Math.max(0, 1 - Math.abs(ax - 2.4 - (y - 12) * 0.05) / 0.9) * step(8, 11, y) * (1 - step(16, 20, y)) * 0.6;
    // Bags under the eyes
    const b = Math.hypot((ax - gap) / 9, (y - eyeY + 7) / 3.2);
    h -= Math.max(0, 1 - Math.abs(b - 1) * 4) * (y < eyeY - 6 ? 0.5 - hu * 0.32 : 0);
    return young + h * crease;
  };
  const hide: Material = {
    rough: hu ? 0.62 : 0.56, shine: hu ? 0.3 : 0.42, soft: hu ? 0.62 : 1, under: hu ? [under[0] * 0.8, under[1] * 1.3, under[2] * 1.4] : under,
    bump: (x, y, z) => pores(x, y, z) * (1 + age * 0.9) * (child ? 0.5 : 1) + wrinkles(x, y, z),
    color(p, out) {
      const [x, y, z] = p, ax = Math.abs(x);
      out[0] = base[0]; out[1] = base[1]; out[2] = base[2];
      const n = clouds(x * 0.1, y * 0.1, z * 0.1);
      tint(out, shadowed, clamp(n - 0.5) * 0.9 + clamp(noise(x * 0.8, y * 0.8, z * 0.8) - 0.62) * 0.5);
      if (z > 0) {
        // Blood shows in the nose, cheeks, and ears
        tint(out, flush, Math.exp(-(((ax - 17) / 8) ** 2) - ((y + 11) / 7) ** 2) * (0.34 - hu * 0.16) + Math.exp(-((x / 6) ** 2) - ((y + 11) / 5) ** 2) * (0.32 - hu * 0.2));
        tint(out, shadowed, Math.exp(-(((ax - gap) / 8.5) ** 2) - ((y - eyeY + 3) / 6.5) ** 2) * (0.42 - hu * 0.2));
        const my = y - mouthY - corner * (ax / 11) ** 2, lip = 1 - step(0.86, 1.04, Math.hypot(ax / 12.4, my > 0 ? my / ((3.3 - hu * 0.7) * full + 0.7 - ax * 0.05 + Math.max(0, 1 - Math.abs(ax - 2.4) / 2.5) * 0.6) : my / (4.4 * full + 0.6)));
        if (y < -14 && z > 18) tint(out, lips, lip * 0.72);
        if (stubble && y < -10) tint(out, [out[0] * 0.55, out[1] * 0.56, out[2] * 0.6], step(-13, -22, y) * (1 - lip) * (0.3 + noise(x * 2.4, y * 2.4, z * 2.4) * 0.45));
        if (hu) tint(out, shadowed, folded(ax, y) * 0.5);
      } else tint(out, flush, step(W - 3, W + 5, ax) * 0.4);
      if (freckle && z > 5) tint(out, shadowed, step(0.68, 0.78, noise(x * 0.75, y * 0.75, z * 0.75)) * Math.exp(-(((y + 5) / 13) ** 2)) * 0.5);
      if (age > 0.5) tint(out, shadowed, step(0.7, 0.78, noise(x * 0.22 + 4, y * 0.22, z * 0.22)) * (age - 0.5) * 0.8);
      marks(p, out);
    },
  };
  const f = new Part(hide, true, 7);
  f.ball([0, 14, -7], [W + 1.5, child ? 34 : 33, 38]).ball([0, 6, 4], [W - 3 - hu * 1.5, 34, 28], { melt: 10 });
  f.ball([0, -16, 6], [22 + jaw * 5 - hu * (1.4 + she * 2.6), 22, 24], { melt: 12 });
  both((s) => f.limb([s * (13 + jaw * 6 - hu * (0.5 + she * 2.2)), -28 - long * 0.5 + hu * she * 2, 2], [s * (3 - hu * she), chinY + 5, 19], 8 - hu * she * 0.8, 7 - hu * she * 0.8, { melt: 11 }));
  f.ball([0, chinY + 5.5, 22.5], [6 + jaw * 4 - she, 6, 6], { melt: 8 });
  both((s) => {
    f.ball([s * 19, -7 + cheek * 0.5, 18.5], [8 + heavy, 6.5, 8 + cheek * 0.5], { melt: 9, turn: [0, 0, s * 18] });
    // Sockets, then the brow over them
    f.ball([s * gap, eyeY + 1, 32], [9.5, 6.5, 7.5], { cut: true, melt: 8 });
    f.limb([s * 4.5, eyeY + 9.5 - (mood === 'stern' ? 1.3 - hu * 0.8 : 0), 29.5 - hu * 0.8], [s * 22, eyeY + 11 + (mood === 'warm' ? 0.8 : 0), 22], 3.6 + (child ? -1 : jaw * 1.2 - she), 2.8 - she * 0.5, { melt: 6 });
  });
  f.limb([0, eyeY + 6, 29.5], [0, tip + 3, 35.5 + noseL * 3.5], (2.6 - hu * 0.4) * noseW, (3.3 - hu * 0.4) * noseW, { melt: 6 });
  f.ball([0, tip, 36.5 + noseL * 3.4], [4.4 * noseW, 4, 4.4], { melt: 3 });
  // The sides of the nose slope into the cheeks
  if (hu) both((s) => f.limb([s * 2.6, eyeY - 2, 27.5], [s * 5.6 * noseW, tip + 1, 28.5], 3, 4.2, { melt: 6 }));
  both((s) => {
    f.ball([s * 5 * noseW, tip - 1, 33 + noseL * 2], [3.1, 3.2, 4.4], { melt: 2.2 });
    f.ball([s * 2.9 * noseW, tip - 4.4, 36.4 + noseL * 2], [1.55 - hu * 0.25, 1.5 - hu * 0.4, 2.3], { cut: true, melt: 0.9, turn: [0, 0, s * -28] });
  });
  // Mouth: a rounded muzzle, two lips, and the line between them
  f.ball([0, mouthY + 1, 20], [15 - hu * 2.2, 10 - hu * 0.6, 10.6 - hu * 0.5], { melt: 10 });
  const bare = new Scene([f], { turn: [0, 0, 0], pivot: [0, 0, 0] }), face = (x: number, y: number, up: number): V3 => [x, y, bare.front(x, y) + up];
  for (const s of [-1, 1] as const) {
    const up = (1.75 - hu * 0.45) * full + 0.3, low = (2.1 - hu * 0.2) * full + 0.4, y = (x: number) => mouthY + corner * (x / 12) ** 2;
    f.limb(face(s * 2.2, y(2) + 2.1, -up * 0.35), face(s * 7, y(7) + 1.5, -up * 0.4), up, up * 0.8, { melt: 2.4 }).limb(face(s * 7, y(7) + 1.5, -up * 0.4), face(s * 12, y(12) + 0.3, -0.5), up * 0.8, 0.6, { melt: 2.4 });
    f.limb(face(s * 0.5, y(0) - 2.5, -low * 0.3), face(s * 6, y(6) - 2.1, -low * 0.4), low, low * 0.8, { melt: 2.6 }).limb(face(s * 6, y(6) - 2.1, -low * 0.4), face(s * 11, y(11) - 0.7, -0.5), low * 0.8, 0.6, { melt: 2.6 });
  }
  const lipped = new Scene([f], { turn: [0, 0, 0], pivot: [0, 0, 0] });
  for (const s of [-1, 1] as const) {
    let last: V3 | null = null;
    for (let i = 0; i <= 5; i++) { const x = i * 2.6, y = mouthY + corner * (x / 12) ** 2 - 0.1 - (i === 1 ? 0.25 : 0), at: V3 = [s * x, y, lipped.front(s * x, y) + 0.35]; if (last) f.limb(last, at, 0.72 - i * 0.05, 0.68 - i * 0.05, { cut: true, melt: 0.9 }); last = at; }
    // The fold from nose to mouth deepens with the years
    if (!child && !hu) f.limb([s * 8.6, tip + 1, 31], [s * 14.5, mouthY - 1, 25.5], 0.1 + age * 0.35 + (mood === 'warm' ? 0.2 : 0), 0.1 + age * 0.2, { cut: true, melt: 1.5 + age });
  }
  f.ball([0, tip - 8, 35 + hu * 0.5], [1.4, 3.2, 1.6 - hu * 0.6], { cut: true, melt: 2.4 });
  // Ears
  both((s) => {
    f.ball([s * (W + 1.5), -1, -6], [3, 10.5 - hu * 1.4, 7 - hu * 1.2], { melt: 3, turn: [0, s * -28, s * -9] });
    f.ball([s * (W + 4.3), 0, -3.4], [2.2, 7.2 - hu * 1.2, 4 - hu * 0.8], { cut: true, melt: 1.6, turn: [0, s * -28, s * -9] });
    f.ball([s * (W + 2.2), -2, -2.5], [1.8, 3.4, 2.4], { melt: 1.4 });
  });
  // Lids wrap the eyeballs, and an almond opening shows them
  const parts: Part[] = [f];
  const eyes: V3[] = [[-gap, eyeY, 20.6], [gap, eyeY, 20.6]];
  if (look.eyeCount === 3) eyes.push([0, 23, 23.4]);
  eyes.forEach(([x, y, z], i) => {
    const third = i === 2, r = third ? 7 : eyeR, s = Math.sign(x), o = third ? 3 : lid;
    f.ball([x, y, z], r + 1.35, { melt: 2.6 });
    f.ball([x + s * 0.2, y - 0.2 + (mood === 'warm' ? 0.3 : 0), z + r + 1], [third ? 5.8 : 7.6, o, 6.4], { cut: true, melt: 0.7, turn: [0, s * 14, s * (mood === 'stern' ? 9 - hu * 5 : 4)] });
    if (!third && !hu) f.limb([x - s * 6.5, y + o + 2.4, z + r * 0.72], [x + s * 7, y + o + 2.2, z + r * 0.5], 0.4, 0.4, { cut: true, melt: 1.6 });
    parts.push(new Part(eye([x, y, z], pen.eyes, { iris: third ? 0.66 : child ? 0.64 : 0.58, pupil: 'round', gaze: pen.gaze })).ball([x, y, z], r));
    // Lashes close to the upper lid
    if (!third) parts.push(new Part({ rough: 0.8, shine: 0.1, color: (_, out) => { out[0] = out[1] = out[2] = 0.012; } }).curve([x - s * 6.8, y - 0.3, z + r * 0.72], [x - s * 3.4, y + o * 1.18, z + r + 1.5], [x + s * 3.8, y + o * 1.24, z + r + 1], [x + s * 8, y + 0.6, z + r * 0.42], () => 0.42 + she * 0.22, 5, { melt: 0.3 }));
  });
  f.limb([0, -26, -8], [0, -76, -14], (14.5 + heavy * 4.5) * (1 - she * 0.16), (17 + heavy * 6) * (1 - she * 0.1), { melt: 9 });
  if (!child) both((s) => f.limb([s * 17, -26, -4], [s * 5, -72, 1], 4, 4, { melt: 7 }));

  // Brows lie on the skin wherever it happens to be
  const skinned = new Scene([f], { turn: [0, 0, 0], pivot: [0, 0, 0] }), on = (x: number, y: number, up = 0): V3 => [x, y, skinned.front(x, y) + up];
  const crown: V3 = [rng.range(-7, 7), 46, -14];
  if (has.brows && hu) both((s) => {
    // Human brows rise from the nose to a peak past the middle, and sit finer and higher on women
    const inner = { stern: -1.6, calm: 0.9, warm: 1.9 }[mood], up = she * 1 + rng.range(-0.3, 0.5), r = (1.45 - she * 0.5) * (child ? 0.7 : 1), y = eyeY + 9.6 + up;
    const brow = new Part({ ...hair(locks, [s * -30, 10, 20], step(0.5, 1, age), 1.6), rough: 0.8, shine: 0.08 }, true, 0.8);
    const at = (t: number) => on(s * (5.2 + t * 18.3), y + inner * (1 - t) ** 1.5 + 3 * Math.sin(Math.min(1, t * 1.35) * 1.9) - t ** 5 * 4.4, -r * 0.55), thick = (t: number) => r * (0.72 + 0.45 * Math.sin(t * 2.6)) * (1 - t ** 4 * 0.75);
    for (let i = 0; i < 9; i++) brow.limb(at(i / 9), at((i + 1) / 9), thick(i / 9), thick((i + 1) / 9));
    parts.push(brow);
  });
  else if (has.brows) both((s) => {
    const inner = mood === 'stern' ? -2.6 : mood === 'warm' ? 0.8 : -0.4;
    parts.push(new Part({ ...hair(locks, [s * -30, 10, 20], step(0.5, 1, age), 1.6), rough: 0.7, shine: 0.2 }, true, 1.5)
      .limb(on(s * 5, eyeY + 8.6 + inner), on(s * 10, eyeY + 10.8 + inner * 0.6), 1.3, 1.55).limb(on(s * 10, eyeY + 10.8 + inner * 0.6), on(s * 16, eyeY + 12 + inner * 0.2), 1.55, 1.3).limb(on(s * 16, eyeY + 12 + inner * 0.2), on(s * 22.5, eyeY + 9.4, -0.2), 1.3, 0.5));
  });

  return { parts, flesh: f, hide, W, heavy, jaw, long, mouthY, chinY, crown, on };
}

/** A beard along the jaw that hangs `down` below the chin. */
export function beard({ W, jaw, long, mouthY, chinY }: Visage, { age }: Pen, color: string, down: number): Part {
  const b = new Part(hair(color, [0, -6, 6], step(0.3, 0.8, age), 0.9), true, 4);
  both((s) => {
    b.limb([s * (W - 1.5), 2, 4], [s * (17 + jaw * 6), -31 - long * 0.5, 9], 2.6, 6.6);
    b.limb([s * (17 + jaw * 6), -31 - long * 0.5, 9], [0, chinY - 1 - down * 0.4, 21], 6.4, 8 + down * 0.25);
    b.curve([s * 0.8, mouthY + 6, 34.4], [s * 5, mouthY + 6.4, 34], [s * 10, mouthY + 4, 31], [s * 13.5, mouthY - 5, 26.5], (v) => 2.6 - v * 1.7, 5, { flat: 0.7, melt: 1.6 });
  });
  b.ball([0, chinY - down * 0.7, 20], [9 + jaw * 3, 7 + down * 0.8, 8], { melt: 6 });
  b.ball([0, mouthY - 1.2, 34], [10.4, 4.6, 8], { cut: true, melt: 1.6 });
  return b;
}

/** Where hats sit on a head shaped like this, and how thick the neck is. */
export const fitting = ({ W, heavy, hide }: Visage, covered: boolean, she = false) => ({ band: { y: 29 + (covered ? 1.5 : 0), z: -7, rx: W + (covered ? 4.6 : 2.2), rz: 37 + (covered ? 5 : 2.5), tilt: -7 }, room: 22, neck: { r: (17 + heavy * 5) * (she ? 0.88 : 1), z: -11 }, hide });

export function humanoid(pen: Pen): Head {
  const { rng, kin, look, skin, accent, age, child, woman } = pen, locks = blend(accent, '#1a1210', 0.12);
  const v = visage(pen, { hair: locks, brows: look.feature !== 3 && look.feature !== 1, shaves: look.feature === 0 }), { parts, flesh: f, hide, W, crown, on } = v;
  const strands = hair(locks, crown, step(0.35, 0.9, age));
  if (look.feature === 0) {
    const h = new Part(strands, true, 4), style = pen.hat ? rng.pick([1, 3, 4]) : child ? rng.int(0, 1) : rng.int(0, 4), high = 25 + age * 7 + rng.range(-2, 3), side = crown[0] > 0 ? 1 : -1;
    const bald = age > 0.6 && style === 4;
    h.ball([0, 15, -10], [W + 3.6, 34.5, 39.5]);
    // The face stays clear, with the hairline above it
    h.ball([0, -8, 34], [W - 3.5, high + 9, 26], { cut: true, melt: 2 }).ball([0, bald ? 40 : -34, bald ? 6 : 8], bald ? [24, 28, 34] : [W + 8, 32, 30], { cut: true, melt: 3 });
    both((s) => { h.ball([s * (W + 4), -3, -5], [7, 12, 9.5], { cut: true, melt: 2 }); h.limb([s * (W - 0.5), 16, 6], [s * (W - 1), -4, 7], 3, 1.6, { melt: 3 }); });
    if (style !== 4 && !pen.hat) {
      // A swept fringe, lock by lock
      for (let i = 0; i < 7; i++) {
        const t = i / 6, x0 = side * (18 - t * 34), lift = 4 + Math.sin(t * Math.PI) * 4 + rng.range(-1, 1);
        h.curve([x0 * 0.4 + side * 6, 43, 8 - t * 6], [x0 * 0.7, 45 + lift, 24], [x0 - side * 7, 38 + lift * 0.6, 27], [x0 - side * (13 + rng.range(0, 5)), 25 - t * 4, 22 - Math.abs(t - 0.4) * 14], (v) => 5.4 * (1 - v * 0.62), 4, { flat: 0.6, melt: 2.4 });
      }
    }
    if (style === 1) both((s) => {
      for (let i = 0; i < 6; i++) {
        const z = 5 - i * 6.5, w = rng.range(-2, 2);
        h.curve([s * (W - 8), 33, z - 5], [s * (W + 4), 20, z], [s * (W + 1 + w), -24, z + 1], [s * (W - 5 + w * 1.6 + i * 1.2), -68 + rng.range(-7, 7), z + 6], (v) => 7.6 - v * 5 + Math.sin(v * 3.1) * 1.8, 6, { melt: 5 });
      }
    });
    if (style === 1) h.limb([0, 6, -26], [0, -62, -28], 26, 24, { melt: 10 });
    if (style === 2) h.ball([0, 55, -20], [13, 11, 13], { melt: 3 }).ring([0, 46, -17], 9, 9, 2.6, { turn: [-18, 0, 0], melt: 1 });
    if ((style === 3 || (style === 4 && rng.chance(0.6))) && !woman) {
      parts.push(beard(v, pen, locks, rng.range(2, 13)));
    }
    parts.push(h);
  } else if (look.feature === 1) {
    const plates = blend(skin, accent, 0.45), pc = linear(plates);
    const ridge = new Part({ ...hide, rough: 0.45, shine: 0.8, bump: (x, y, z) => pores(x, y, z) * 1.6, color(p, out) { hide.color(p, out); tint(out, pc, 0.7); } }, true, 2.6);
    for (let i = 0; i < 5; i++) { const y = 14 + i * 5.6, w = 23 - i * 1.5; for (let k = -4; k < 4; k++) { const [a, b] = [k / 4, (k + 1) / 4], place = (t: number) => on(t * w, y + 3 - t * t * 5.5, -0.6), thick = (t: number) => (1 - t * t * 0.75) * (2.5 - i * 0.22); ridge.limb(place(a), place(b), thick(a), thick(b), { melt: 1.6 }); } }
    for (let i = 0; i < 6; i++) ridge.limb(on(0, 6 + i * 6, -0.4), on(0, 12 + i * 6, -0.4), 1.9 + (i < 2 ? 0.5 : 0), 1.9, { melt: 2 });
    parts.push(ridge);
  } else if (look.feature === 2) {
    const horn = linear(blend(accent, '#e8dcc4', 0.45)), root: V3 = [horn[0] * 0.25, horn[1] * 0.22, horn[2] * 0.22], size = (child ? 0.45 : 0.8 + kin.next() * 0.35);
    const m: Material = {
      rough: 0.38, shine: 0.8, bump: (x, y, z) => Math.sin(Math.hypot(Math.abs(x) - 18, y - 32, z) * 1.5) * 0.35 + noise(x, y, z) * 0.4,
      color(p, out) { const d = Math.hypot(Math.abs(p[0]) - 18, p[1] - 32, p[2] - 4) / (44 * size); for (let i = 0; i < 3; i++) out[i] = mix(root[i], horn[i], step(0.05, 0.75, d)) * (0.8 + noise(p[0] * 0.4, p[1] * 0.4, p[2] * 0.4) * 0.4); },
    };
    both((s) => {
      parts.push(new Part(m, true, 1).curve([s * 17, 32, 6], [s * (24 + 8 * size), 32 + 34 * size, -4], [s * (24 + 34 * size), 32 + 28 * size, -8], [s * (22 + 31 * size), 32 - 2 * size, 10 * size], (t) => 7 * (1 - t) ** 0.8 * (0.7 + size * 0.3) + 0.7, 12));
      f.ball([s * 17, 31, 6], [8.5, 6, 8], { melt: 5 });
    });
  }
  return { parts, ...fitting(v, look.feature === 0, woman) };
}
