import { clamp } from './noise';
import type { RGB, Tile } from './tile';

/** Turns a painted piece into a lit picture. */

export interface Lamp {
  x: number;
  y: number;
  r: number;
  color: RGB;
  power: number;
  /** What gives the light, unless it hangs from the ceiling */
  kind?: string;
}

export interface Air {
  /** Where the sun's light comes from, as a direction on the map, and how fast shadows shorten */
  sun: { x: number; y: number; slope: number; color: RGB; power: number };
  /** Light from everywhere */
  sky: RGB;
  exposure: number;
  /** Haze over everything */
  haze?: { color: RGB; a: number };
  /** 0 broad daylight .. 1 pitch dark, once the lamps are out */
  dark: number;
  /** Under an open sky, where the hour matters */
  open?: boolean;
}

/** Averages a square of `r` pixels around every point. */
export function blur(src: Float32Array, W: number, H: number, r: number, out = new Float32Array(src.length)): Float32Array {
  const mid = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const o = y * W;
    let sum = src[o] * (r + 1);
    for (let i = 1; i <= r; i++) sum += src[o + Math.min(W - 1, i)];
    for (let x = 0; x < W; x++) {
      mid[o + x] = sum / n;
      sum += src[o + Math.min(W - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let sum = mid[x] * (r + 1);
    for (let i = 1; i <= r; i++) sum += mid[Math.min(H - 1, i) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = sum / n;
      sum += mid[Math.min(H - 1, y + r + 1) * W + x] - mid[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

/** How much of the sun reaches each point. */
function sunlight(t: Tile, air: Air, pad: number): Float32Array {
  const { W, H, px, z } = t, out = new Float32Array(t.n).fill(1), { x: sx, y: sy, slope } = air.sun;
  if (air.sun.power <= 0) return out;
  // The highest thing in each block, to pass over open ground quickly
  const B = 16, bw = Math.ceil(W / B), bh = Math.ceil(H / B), tall = new Float32Array(bw * bh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = (y >> 4) * bw + (x >> 4), v = z[y * W + x]; if (v > tall[q]) tall[q] = v; }
  let peak = 0;
  for (const v of tall) peak = Math.max(peak, v);
  const reach = Math.ceil((peak / slope) * px / B) + 1, over = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    let m = 0;
    for (let s = 0; s <= reach; s += 0.5) for (let w = -1.5; w <= 1.5; w += 0.5) {
      const a = Math.round(x + sx * s - sy * w), b = Math.round(y + sy * s + sx * w);
      if (a >= 0 && b >= 0 && a < bw && b < bh) m = Math.max(m, tall[b * bw + a]);
    }
    over[y * bw + x] = m;
  }
  const fall = slope / px;
  const out0 = pad - Math.ceil(px * 0.1);
  for (let y = out0; y < H - out0; y++) for (let x = out0; x < W - out0; x++) {
    const q = y * W + x, z0 = z[q], top = over[(y >> 4) * bw + (x >> 4)];
    if (top - z0 < 0.02) continue;
    // No shadow reaches further than a piece can see past its own edge, or its neighbor would not know of it
    const far = Math.min((top - z0) / fall, pad - 1);
    let dark = 0;
    for (let s = 1.5; s < far; s += 0.9 + s * 0.035) {
      const a = (x + sx * s) | 0, b = (y + sy * s) | 0;
      if (a < 0 || b < 0 || a >= W || b >= H) break;
      const over = z[b * W + a] - z0 - s * fall;
      if (over > 0) {
        const shade = (over / (0.02 + (s / px) * 0.16)) * Math.min(1, (pad - s) / (pad * 0.3));
        if (shade > dark) { dark = shade; if (dark >= 1) break; }
      }
    }
    if (dark > 0) out[q] = 1 - Math.min(1, dark);
  }
  return blur(out, W, H, Math.max(1, Math.round(px * 0.025)));
}

/**
 * Lights the piece and writes the part inside `pad` pixels as a picture. `clear` tells how much of the way
 * between two places is free of walls, and has to give the same answer for every piece.
 */
export function shine(t: Tile, pad: number, air: Air, lamps: Lamp[], clear: (x: number, y: number, lamp: Lamp) => number): Uint8ClampedArray {
  const { W, H, px, z } = t, w = W - 2 * pad, h = H - 2 * pad, out = new Uint8ClampedArray(w * h * 4);
  const sun = sunlight(t, air, pad);
  const near = blur(z, W, H, Math.max(1, Math.round(px * 0.09))), wide = blur(blur(z, W, H, Math.round(px * 0.24)), W, H, Math.round(px * 0.24));
  // Lamplight, summed for each color and for the direction it comes from
  const lr = new Float32Array(t.n), lg = new Float32Array(t.n), lb = new Float32Array(t.n), lx = new Float32Array(t.n), ly = new Float32Array(t.n);
  // Walls are looked up at places fixed on the map, so that neighboring pieces agree
  const S = Math.max(2, Math.round(px / 8)), left = Math.round(t.x0 * px), top = Math.round(t.y0 * px);
  for (const lamp of lamps) {
    const i0 = Math.max(pad, Math.floor((lamp.x - lamp.r - t.x0) * px)), i1 = Math.min(W - 1 - pad, Math.ceil((lamp.x + lamp.r - t.x0) * px));
    const j0 = Math.max(pad, Math.floor((lamp.y - lamp.r - t.y0) * px)), j1 = Math.min(H - 1 - pad, Math.ceil((lamp.y + lamp.r - t.y0) * px));
    if (i0 >= i1 || j0 >= j1) continue;
    const ia = Math.floor((i0 + left) / S) * S - left, ja = Math.floor((j0 + top) / S) * S - top;
    const cw = Math.floor((i1 - ia) / S) + 2, ch = Math.floor((j1 - ja) / S) + 2, seen = new Float32Array(cw * ch);
    let any = false;
    for (let b = 0; b < ch; b++) for (let a = 0; a < cw; a++) {
      const wx = t.x0 + (ia + a * S) / px, wy = t.y0 + (ja + b * S) / px;
      if ((wx - lamp.x) ** 2 + (wy - lamp.y) ** 2 > (lamp.r + 0.3) ** 2) continue;
      if ((seen[b * cw + a] = clear(wx, wy, lamp)) > 0) any = true;
    }
    if (!any) continue;
    const rr = lamp.r * lamp.r, [cr, cg, cb] = lamp.color;
    for (let j = j0; j <= j1; j++) {
      const wy = t.y0 + (j + 0.5) / px - lamp.y, fy = (j - ja) / S, b = fy | 0, v = fy - b;
      for (let i = i0; i <= i1; i++) {
        const wx = t.x0 + (i + 0.5) / px - lamp.x, dd = wx * wx + wy * wy;
        if (dd >= rr) continue;
        const fx = (i - ia) / S, a = fx | 0, u = fx - a, c = b * cw + a;
        const see = (seen[c] * (1 - u) + seen[c + 1] * u) * (1 - v) + (seen[c + cw] * (1 - u) + seen[c + cw + 1] * u) * v;
        if (see <= 0) continue;
        const f = 1 - dd / rr, p = (lamp.power * f * f * see) / (1 + dd * 0.22), q = j * W + i, l = 1 / Math.sqrt(dd + 1.4);
        lr[q] += cr * p; lg[q] += cg * p; lb[q] += cb * p;
        const br = p * (cr + cg + cb) / 3;
        lx[q] -= wx * l * br; ly[q] -= wy * l * br;
      }
    }
  }
  // Light spilling from whatever glows
  const D = 4, gw = Math.ceil(W / D), gh = Math.ceil(H / D), halo = [t.er, t.eg, t.eb].map((e) => {
    const small = new Float32Array(gw * gh);
    let any = false;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = e[y * W + x]; if (v > 0.01) { small[(y >> 2) * gw + (x >> 2)] += v / (D * D); any = true; } }
    if (!any) return null;
    const r1 = Math.max(1, Math.round((px * 0.1) / D)), r2 = Math.max(2, Math.round((px * 0.42) / D));
    const a = blur(blur(small, gw, gh, r1), gw, gh, r1), b = blur(blur(small, gw, gh, r2), gw, gh, r2);
    for (let i = 0; i < a.length; i++) a[i] = a[i] * 0.5 + b[i] * 1.1;
    return a;
  });
  const spill = (c: number, x: number, y: number) => {
    const a = halo[c];
    if (!a) return 0;
    const fx = Math.max(0, x / D - 0.375), fy = Math.max(0, y / D - 0.375), i = Math.min(gw - 2, fx | 0), j = Math.min(gh - 2, fy | 0), u = Math.min(1, fx - i), v = Math.min(1, fy - j), q = j * gw + i;
    return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + gw] * (1 - u) + a[q + gw + 1] * u) * v;
  };

  const { color: sc, power, x: sx, y: sy } = air.sun, [ar, ag, ab] = air.sky, ex = air.exposure, haze = air.haze;
  const sl = 1 / Math.hypot(1, 1.15), sz = 1.15 * sl;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = i + pad, y = j + pad, q = y * W + x, o = (j * w + i) * 4;
    const c = z[q], e = z[q + 1], a = z[q - 1], s = z[q + W], n = z[q - W];
    let gx = (e - a) * px * 0.5, gy = (s - n) * px * 0.5;
    const steep = Math.sqrt(gx * gx + gy * gy);
    if (steep > 1.8) { gx *= 1.8 / steep; gy *= 1.8 / steep; }
    const l = 1 / Math.sqrt(1 + gx * gx + gy * gy), nx = -gx * l, ny = -gy * l;
    // Corners and the feet of tall things get less light, and crests a little more
    const closed = clamp(1 - Math.max(0, near[q] - c) * 1.5 - Math.max(0, wide[q] - c) * 0.62, 0.22, 1) * (1 + clamp((c - near[q]) * 1.1, 0, 0.16));
    const face = Math.max(0, (nx * sx + ny * sy) * sl + l * sz) * sun[q] * power;
    const glossy = t.shine[q];
    let kr = ar * closed + sc[0] * face, kg = ag * closed + sc[1] * face, kb = ab * closed + sc[2] * face;
    const lit = lr[q] + lg[q] + lb[q];
    let spec = 0;
    if (lit > 0) {
      const side = 0.86 + ((nx * lx[q] + ny * ly[q]) / (lit / 3)) * 0.85, k = Math.max(0.1, side) * (0.35 + 0.65 * closed);
      kr += lr[q] * k; kg += lg[q] * k; kb += lb[q] * k;
      if (glossy > 0) { const g = Math.max(0, side - 0.8); spec += g * g * glossy * lit * 0.35; }
    }
    if (glossy > 0 && face > 0) {
      const g = Math.max(0, (nx * sx + ny * sy) * 0.52 + l * 0.86);
      spec += Math.pow(g, 18) * glossy * sun[q] * power * 0.42;
    }
    // A thin dark line where something stands on something else
    const over = Math.max(e, a, s, n) - c, line = over > 0.045 ? 1 - Math.min(0.5, (over - 0.045) * 3) : 1;
    const hr = spill(0, x, y), hg = spill(1, x, y), hb = spill(2, x, y);
    // Colors are squared to add light the way it adds up in the world
    let R = t.r[q], G = t.g[q], B2 = t.b[q];
    R = (R * R * (kr + hr * 1.6) * line + spec) * ex + t.er[q] * 1.1 + hr * 0.32;
    G = (G * G * (kg + hg * 1.6) * line + spec) * ex + t.eg[q] * 1.1 + hg * 0.32;
    B2 = (B2 * B2 * (kb + hb * 1.6) * line + spec) * ex + t.eb[q] * 1.1 + hb * 0.32;
    if (haze) { R += (haze.color[0] - R) * haze.a; G += (haze.color[1] - G) * haze.a; B2 += (haze.color[2] - B2) * haze.a; }
    // Bright light rolls off instead of being cut
    out[o] = 255 * Math.sqrt((R * (1 + R * 0.12)) / (1 + R * 0.42)) ;
    out[o + 1] = 255 * Math.sqrt((G * (1 + G * 0.12)) / (1 + G * 0.42));
    out[o + 2] = 255 * Math.sqrt((B2 * (1 + B2 * 0.12)) / (1 + B2 * 0.42));
    out[o + 3] = 255;
  }
  return out;
}
