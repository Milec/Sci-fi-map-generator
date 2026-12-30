import { cells, clamp, fbm, hash, noise, step } from './noise';
import { rgb, type RGB } from './tile';

/** What rooms are floored with, worked out for one point of the map in squares. */
export const FLOORS = ['none', 'deck', 'grate', 'tile', 'carpet', 'wood', 'concrete', 'stone', 'organic', 'marble', 'hazard', 'soil', 'padded', 'glasspanel', 'metal', 'brick', 'ancient', 'ice', 'paving', 'roadway', 'composite'] as const;
export type FloorKind = (typeof FLOORS)[number];
export const floorId = (k: FloorKind) => FLOORS.indexOf(k);

export interface Dab { r: number; g: number; b: number; z: number; shine: number; er: number; eg: number; eb: number }
export interface FloorLook { metal: RGB; tint: RGB; soil: RGB; wear: number; slab?: RGB }

const seam = (v: number, w: number) => { const f = v - Math.floor(v), e = Math.min(f, 1 - f); return e < w ? 1 - e / w : 0; };
const put = (o: Dab, c: RGB, m: number) => { o.r = c[0] * m; o.g = c[1] * m; o.b = c[2] * m; };
const mixIn = (o: Dab, c: RGB, m: number, t: number) => { o.r += (c[0] * m - o.r) * t; o.g += (c[1] * m - o.g) * t; o.b += (c[2] * m - o.b) * t; };

const WOOD = rgb('#8a5f3c'), WOOD2 = rgb('#5e3d25'), TILE = rgb('#c3ccd2'), PANEL = rgb('#a9a59d'), CONC = rgb('#8f8f8a'), STONE = rgb('#8a8378'), MARBLE = rgb('#d8d4ca'), VEIN = rgb('#7d7a76');
const SLAB = rgb('#7b838f'), STRIP = rgb('#3a414b'), ROAD = rgb('#3c4048');
const DARK = rgb('#15181d'), YELLOW = rgb('#d6a21f'), BRICK = rgb('#8b5644'), ANCIENT = rgb('#4b5a5a'), RUNE = rgb('#58ffd8'), ICE = rgb('#b9d8e6'), BIO = rgb('#6d5560'), BIO2 = rgb('#a77f86'), PAD = rgb('#b9b3a4'), GRIME = rgb('#2b2620');

export function floorAt(kind: FloorKind, x: number, y: number, s: number, l: FloorLook, o: Dab): void {
  const ix = Math.floor(x), iy = Math.floor(y), fine = noise(x * 30, y * 30, s), cloud = fbm(x * 0.7, y * 0.7, s + 3, 4);
  o.z = 0; o.shine = 0.15; o.er = o.eg = o.eb = 0;
  let grime = step(0.52, 0.85, cloud) * 0.4 * l.wear;
  switch (kind) {
    case 'deck': {
      // Plates two squares wide, each with a slightly different wear
      const a = x / 2, b = y / 2 + (Math.floor(a) & 1) * 0.5, j = Math.max(seam(a, 0.012), seam(b, 0.012)), k = Math.max(seam(x, 0.012), seam(y, 0.012)) * 0.4;
      const scratch = step(0.8, 0.9, noise(x * 3 + y * 40, y * 3, s + 7)) * 0.05;
      put(o, l.metal, 0.6 + hash(Math.floor(a), Math.floor(b), s) * 0.08 + fine * 0.045 + scratch + noise(x * 1.5, y * 40, s) * 0.03);
      const m = 1 - Math.max(j, k) * 0.55;
      o.r *= m; o.g *= m; o.b *= m;
      o.z = -Math.max(j, k * 0.5) * 0.02;
      const cx = (a - Math.floor(a)) * 2, cy = (b - Math.floor(b)) * 2, ex = Math.min(cx, 2 - cx), ey = Math.min(cy, 2 - cy);
      if (Math.hypot(ex - 0.12, ey - 0.12) < 0.03) { mixIn(o, l.metal, 1, 0.5); o.z += 0.012; }
      o.shine = 0.42 - grime * 0.6;
      break;
    }
    case 'metal': {
      // Raised tread, laid crosswise
      const a = x * 7, b = y * 7, turn = (Math.floor(a) + Math.floor(b)) & 1, u = a - Math.floor(a) - 0.5, v = b - Math.floor(b) - 0.5;
      const t = turn ? Math.abs(u) * 2.4 + Math.abs(v) * 0.9 : Math.abs(v) * 2.4 + Math.abs(u) * 0.9, up = step(0.44, 0.3, t), j = Math.max(seam(x / 2, 0.012), seam(y / 2, 0.012));
      put(o, l.metal, (0.5 + up * 0.16 + fine * 0.05) * (1 - j * 0.6));
      o.z = up * 0.018 - j * 0.02;
      o.shine = 0.4;
      break;
    }
    case 'grate': {
      const a = seam(x * 7, 0.2), b = seam(y * 3.5, 0.1), bar = Math.max(a, b) > 0.25 ? 1 : 0, frame = Math.max(seam(x, 0.05), seam(y, 0.05)) > 0 ? 1 : 0;
      put(o, bar || frame ? l.metal : DARK, bar || frame ? 0.62 + fine * 0.08 : 1.5);
      if (!bar && !frame) {
        // Pipes in the dark below
        const p = Math.abs(((x * 0.9 + 0.3) % 1) - 0.5);
        if (p < 0.16) mixIn(o, l.metal, 0.3 * (1 - p * 4), 0.8);
        o.z = -0.14;
      }
      o.shine = bar ? 0.45 : 0;
      break;
    }
    case 'composite': {
      // Smooth panels in a warm gray, with a strip in the owner's color now and then
      const a = x / 1.5, b = y / 3 + (Math.floor(a) & 1) * 0.5, j = Math.max(seam(a, 0.012), seam(b, 0.006)), id = hash(Math.floor(a), Math.floor(b), s);
      put(o, PANEL, (0.66 + id * 0.08 + cloud * 0.06 + noise(x * 70, y * 70, s) * 0.035) * (1 - j * 0.45));
      if (id > 0.8) mixIn(o, l.tint, 0.5, 0.16);
      o.z = -j * 0.012; o.shine = 0.5;
      break;
    }
    case 'tile': {
      const j = Math.max(seam(x * 2, 0.035), seam(y * 2, 0.035));
      put(o, TILE, (0.82 + hash(Math.floor(x * 2), Math.floor(y * 2), s) * 0.08 + fine * 0.03) * (1 - j * 0.35));
      o.z = -j * 0.014; o.shine = 0.7;
      break;
    }
    case 'carpet': {
      put(o, l.tint, 0.42 + cloud * 0.16 + noise(x * 60, y * 60, s) * 0.16);
      const w = Math.abs(((x + y) * 1.5) % 1 - 0.5), v = Math.abs(((x - y + 90) * 1.5) % 1 - 0.5);
      if (w < 0.04 || v < 0.04) mixIn(o, YELLOW, 0.75, 0.2);
      o.shine = 0;
      break;
    }
    case 'wood': {
      const p = Math.floor(x * 3.2), off = hash(p, 1, s) * 3, len = (y + off) / 2.6, j = Math.max(seam(x * 3.2, 0.03), seam(len, 0.006)), id = hash(p, Math.floor(len), s);
      const g = noise(x * 45 + noise(x * 4, y * 1.5, s) * 6, y * 2.2 + id * 40, s + p);
      put(o, WOOD, (0.66 + id * 0.24 + g * 0.2) * (1 - j * 0.55));
      mixIn(o, WOOD2, 1, id * 0.35);
      o.z = -j * 0.016; o.shine = 0.3;
      break;
    }
    case 'concrete': {
      const j = Math.max(seam(x / 3, 0.006), seam(y / 3, 0.006)), c = cells(x * 0.55 + fbm(x * 2, y * 2, s, 2) * 0.6, y * 0.55, s), crack = step(0.022, 0, c.f2 - c.f1) * step(0.55, 0.7, noise(x * 0.4, y * 0.4, s + 5));
      put(o, CONC, (0.7 + cloud * 0.22 + fine * 0.07) * (1 - j * 0.5) * (1 - crack * 0.5));
      o.z = -j * 0.016 - crack * 0.015; o.shine = 0.06;
      break;
    }
    case 'stone': {
      const c = cells(x * 1.15, y * 1.15, s, 0.75), j = step(0.075, 0.02, c.f2 - c.f1);
      put(o, STONE, (0.66 + c.id * 0.26 + fbm(x * 5, y * 5, s, 3) * 0.2) * (1 - j * 0.55));
      o.z = -j * 0.04 + (c.id - 0.5) * 0.02; o.shine = 0.08;
      break;
    }
    case 'brick': {
      const r = Math.floor(y * 4), a = x * 2 + (r & 1) * 0.5, j = Math.max(seam(a, 0.04), seam(y * 4, 0.07));
      put(o, BRICK, (0.72 + hash(Math.floor(a), r, s) * 0.3 + fine * 0.1) * (1 - j * 0.45));
      o.z = -j * 0.022; o.shine = 0.05;
      break;
    }
    case 'marble': {
      const j = Math.max(seam(x / 2, 0.01), seam(y / 2, 0.01)), v = Math.abs(fbm(x * 0.9 + (ix >> 1) * 3, y * 0.9 + (iy >> 1) * 5, s, 5) - 0.5);
      put(o, ((ix >> 1) + (iy >> 1)) & 1 ? MARBLE : blendDark, 0.86 + cloud * 0.1);
      mixIn(o, VEIN, 1, step(0.035, 0, v) * 0.55);
      const m = 1 - j * 0.4; o.r *= m; o.g *= m; o.b *= m;
      o.shine = 0.95; grime *= 0.4;
      break;
    }
    case 'hazard': {
      floorAt('concrete', x, y, s, l, o);
      const f = ((x + y) * 1.4) % 1;
      mixIn(o, f < 0.5 ? YELLOW : DARK, 0.85 + fine * 0.2, 0.78 - step(0.5, 0.7, noise(x * 6, y * 6, s + 4)) * 0.5);
      break;
    }
    case 'soil': {
      const n = fbm(x * 3, y * 3, s, 4);
      put(o, l.soil, 0.55 + n * 0.55 + fine * 0.12);
      o.z = (n - 0.5) * 0.08; o.shine = 0; grime = 0;
      break;
    }
    case 'padded': {
      const j = Math.max(seam(x * 1.5, 0.05), seam(y * 1.5, 0.05));
      put(o, PAD, 0.78 + fine * 0.05 - j * 0.2);
      o.z = -j * 0.05; o.shine = 0.1;
      break;
    }
    case 'glasspanel': {
      const j = Math.max(seam(x, 0.05), seam(y, 0.05));
      put(o, j > 0 ? l.metal : DARK, j > 0 ? 0.7 : 0.9);
      if (j <= 0) { const g = 0.16 + step(0.4, 0.8, noise(x * 0.5, y * 0.5, s)) * 0.12; o.er = l.tint[0] * g; o.eg = l.tint[1] * g; o.eb = l.tint[2] * g; }
      o.shine = 0.8;
      break;
    }
    case 'organic': {
      const c = cells(x * 1.4 + noise(x, y, s) * 0.8, y * 1.4, s), n = fbm(x * 2, y * 2, s, 3), w = step(0.14, 0.03, c.f2 - c.f1);
      put(o, BIO, 0.66 + n * 0.4);
      mixIn(o, BIO2, 0.9 + n * 0.2, w * 0.75);
      o.z = w * 0.05 + clamp(0.5 - c.f1) * 0.05; o.shine = 0.5; grime = 0;
      break;
    }
    case 'ancient': {
      const a = x / 1.5, b = y / 1.5, j = Math.max(seam(a, 0.018), seam(b, 0.018)), q = Math.floor(a * 6), w = Math.floor(b * 6);
      put(o, ANCIENT, (0.62 + hash(Math.floor(a), Math.floor(b), s) * 0.18 + cloud * 0.16 + fine * 0.05) * (1 - j * 0.6));
      const run = hash(Math.floor(a), Math.floor(b), s + 8) > 0.72 && (hash(q, Math.floor(b), s) > 0.72 ? seam(a * 6, 0.1) : hash(w, Math.floor(a), s) > 0.8 ? seam(b * 6, 0.1) : 0);
      if (run) { o.er = RUNE[0] * 0.4; o.eg = RUNE[1] * 0.4; o.eb = RUNE[2] * 0.4; o.z = -0.02; }
      o.z -= j * 0.03; o.shine = 0.45;
      break;
    }
    case 'paving': {
      // Long slabs in courses, crossed by dark strips with a light where they meet
      const r = Math.floor(y / 1.25), a = x / 2.5 + (r & 1) * 0.5, j = Math.max(seam(a, 0.008), seam(y / 1.25, 0.014)), fx = Math.abs(x / 8 - Math.round(x / 8)) * 8, fy = Math.abs(y / 8 - Math.round(y / 8)) * 8, band = Math.min(fx, fy);
      put(o, (l.slab ?? SLAB), (0.72 + hash(Math.floor(a), r, s) * 0.16 + cloud * 0.16 + fine * 0.05) * (1 - j * 0.5));
      o.z = -j * 0.02; o.shine = 0.3;
      if (band < 0.17) { put(o, STRIP, 0.8 + fine * 0.12 + (band > 0.145 ? -0.3 : 0)); o.z = -0.012; }
      if (fx < 0.09 && fy < 0.09) { o.er = 0.55; o.eg = 0.75; o.eb = 0.9; }
      break;
    }
    case 'roadway': {
      const wet = step(0.5, 0.66, fbm(x * 0.35, y * 0.7, s + 12, 4)), j = seam(x / 6, 0.004), worn = step(0.35, 0.7, noise(x * 0.25, y * 1.3, s + 6));
      put(o, ROAD, (0.8 + worn * 0.16 + fine * 0.1 + noise(x * 2, y * 50, s) * 0.05) * (1 - j * 0.5) * (1 - wet * 0.3));
      o.z = -0.03 - j * 0.015; o.shine = 0.25 + wet * 0.65; grime *= 0.5;
      break;
    }
    case 'ice': {
      const c = cells(x * 0.7 + noise(x * 2, y * 2, s) * 0.3, y * 0.7, s), k = step(0.03, 0, c.f2 - c.f1);
      put(o, ICE, 0.8 + cloud * 0.2 + k * 0.2);
      o.shine = 0.9; grime = 0;
      break;
    }
  }
  if (grime > 0) mixIn(o, GRIME, 1, grime * 0.6);
}
const blendDark = rgb('#4b4a4e');
