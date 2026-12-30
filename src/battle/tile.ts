import { clamp, noise, span } from './noise';

/** Colors from 0 to 1. */
export type RGB = readonly [number, number, number];
export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as RGB;
export const blend = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scale = (a: RGB, k: number): RGB => [Math.min(1, a[0] * k), Math.min(1, a[1] * k), Math.min(1, a[2] * k)];

/**
 * A piece of the map while it is being painted. Every point has a color, a height above the floor, a shine,
 * and light of its own; the lamps and the sun are worked out from those once everything is in place.
 */
export class Tile {
  readonly n: number;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  /** Height, in squares */
  readonly z: Float32Array;
  readonly shine: Float32Array;
  readonly er: Float32Array;
  readonly eg: Float32Array;
  readonly eb: Float32Array;
  /** 1 where there is open space instead of a surface */
  readonly gap: Uint8Array;

  /** `x0` and `y0` are the corner on the map in squares; `W` and `H` the size in pixels, `px` to a square. */
  constructor(readonly x0: number, readonly y0: number, readonly W: number, readonly H: number, readonly px: number) {
    const n = (this.n = W * H), made = () => new Float32Array(n);
    this.r = made(); this.g = made(); this.b = made(); this.z = made(); this.shine = made(); this.er = made(); this.eg = made(); this.eb = made();
    this.gap = new Uint8Array(n);
  }
}

/** An outline: how far a point is outside it (negative inside), and the box it fits in. */
export interface Shape { d: (u: number, v: number) => number; box: readonly [number, number, number, number] }

export const rect = (x: number, y: number, w: number, h: number, r = 0): Shape => {
  const hw = w / 2 - r, hh = h / 2 - r;
  return {
    box: [x - w / 2, y - h / 2, x + w / 2, y + h / 2],
    d: (u, v) => {
      const a = Math.abs(u - x) - hw, b = Math.abs(v - y) - hh;
      return (a > 0 && b > 0 ? Math.sqrt(a * a + b * b) : Math.max(a, b)) - r;
    },
  };
};
export const disc = (x: number, y: number, r: number): Shape => ({ box: [x - r, y - r, x + r, y + r], d: (u, v) => span(u - x, v - y) - r });
export const oval = (x: number, y: number, a: number, b: number): Shape => {
  const m = Math.min(a, b);
  return { box: [x - a, y - b, x + a, y + b], d: (u, v) => (span((u - x) / a, (v - y) / b) - 1) * m };
};
export const ring = (x: number, y: number, r: number, w: number): Shape => ({ box: [x - r - w, y - r - w, x + r + w, y + r + w], d: (u, v) => Math.abs(span(u - x, v - y) - r) - w });
/** A thick line with round ends; `r2` is the thickness at the far end. */
export const bar = (x1: number, y1: number, x2: number, y2: number, r: number, r2 = r): Shape => {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy || 1e-9, m = Math.max(r, r2);
  return {
    box: [Math.min(x1, x2) - m, Math.min(y1, y2) - m, Math.max(x1, x2) + m, Math.max(y1, y2) + m],
    d: (u, v) => {
      const t = clamp(((u - x1) * dx + (v - y1) * dy) / l);
      return span(u - x1 - dx * t, v - y1 - dy * t) - r - (r2 - r) * t;
    },
  };
};
/** Any polygon, with corners rounded by `r`. */
export const poly = (p: readonly (readonly [number, number])[], r = 0): Shape => {
  const n = p.length, xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  return {
    box: [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r],
    d: (u, v) => {
      let d = 1e9, inside = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ex = xs[j] - xs[i], ey = ys[j] - ys[i], wx = u - xs[i], wy = v - ys[i];
        const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-9)), bx = wx - ex * t, by = wy - ey * t;
        d = Math.min(d, bx * bx + by * by);
        if (ys[i] > v !== ys[j] > v && u < ((xs[j] - xs[i]) * (v - ys[i])) / (ys[j] - ys[i]) + xs[i]) inside = !inside;
      }
      return (inside ? -1 : 1) * Math.sqrt(d) - r;
    },
  };
};
export const minus = (a: Shape, b: Shape): Shape => ({ box: a.box, d: (u, v) => Math.max(a.d(u, v), -b.d(u, v)) });
export const both = (a: Shape, b: Shape): Shape => ({ box: a.box, d: (u, v) => Math.max(a.d(u, v), b.d(u, v)) });
export const join = (...s: Shape[]): Shape => ({
  box: [Math.min(...s.map((q) => q.box[0])), Math.min(...s.map((q) => q.box[1])), Math.max(...s.map((q) => q.box[2])), Math.max(...s.map((q) => q.box[3]))],
  d: (u, v) => { let m = 1e9; for (const q of s) m = Math.min(m, q.d(u, v)); return m; },
});
/** An outline with an uneven edge. */
export const rough = (a: Shape, by: number, size: number, seed: number): Shape => ({
  box: [a.box[0] - by, a.box[1] - by, a.box[2] + by, a.box[3] + by],
  d: (u, v) => a.d(u, v) + (noise(u / size, v / size, seed) * 0.65 + noise((u * 2.3) / size, (v * 2.3) / size, seed + 9) * 0.35 - 0.5) * 2 * by,
});

/** What a material says about one point: brightness, share of the second color, bump, and shine. */
export interface Grain { m: number; t: number; bump: number; shine: number }
export type Material = (u: number, v: number, d: number, seed: number, o: Grain) => void;

export interface Fill {
  color: RGB;
  /** Height of the top. Left out, the paint lies flat on whatever is there. */
  z?: number;
  /** Width of the sloped or rounded rim, and how far it falls */
  edge?: number;
  drop?: number;
  /** A rounded rim instead of a slanted one */
  round?: boolean;
  mat?: Material;
  second?: RGB;
  shine?: number;
  glow?: RGB;
  /** Only light, added to whatever is there and as strong as the material says, as flames are */
  fades?: boolean;
  /** How strongly it covers what is below */
  a?: number;
  /** May be lower than what is there */
  cut?: boolean;
}

const grain: Grain = { m: 1, t: 0, bump: 0, shine: 0 };
const WHITE: RGB = [1, 1, 1];

/** Paints shapes at a place on the map, turned and sized as asked. */
export class Brush {
  private cos = 1;
  private sin = 0;
  x = 0;
  y = 0;
  k = 1;
  /** Height of the ground beneath */
  base = 0;
  seed = 0;
  constructor(readonly t: Tile) {}

  at(x: number, y: number, turn: number, k: number, base: number, seed: number) {
    this.x = x; this.y = y; this.k = k; this.base = base; this.seed = seed;
    this.cos = Math.cos(turn);
    this.sin = Math.sin(turn);
    return this;
  }

  /** Paints something with its own middle, a little way off this one. */
  at2(u: number, v: number, paint: () => void) {
    const { x, y } = this;
    this.x += (u * this.cos - v * this.sin) * this.k;
    this.y += (u * this.sin + v * this.cos) * this.k;
    paint();
    this.x = x;
    this.y = y;
  }

  /** Whether anything within `r` of here could show in this piece. */
  near(r: number) {
    const { t } = this;
    return this.x + r > t.x0 && this.x - r < t.x0 + t.W / t.px && this.y + r > t.y0 && this.y - r < t.y0 + t.H / t.px;
  }

  fill(shape: Shape, f: Fill): this {
    const { t, cos, sin, k, x, y, base, seed } = this, { px, W, H } = t;
    const [u0, v0, u1, v1] = shape.box;
    let ax = 1e9, ay = 1e9, bx = -1e9, by = -1e9;
    for (let c = 0; c < 4; c++) {
      const u = c & 1 ? u1 : u0, v = c & 2 ? v1 : v0, wx = x + (u * cos - v * sin) * k, wy = y + (u * sin + v * cos) * k;
      ax = Math.min(ax, wx); bx = Math.max(bx, wx); ay = Math.min(ay, wy); by = Math.max(by, wy);
    }
    const i0 = Math.max(0, Math.floor((ax - t.x0) * px) - 1), i1 = Math.min(W - 1, Math.ceil((bx - t.x0) * px) + 1);
    const j0 = Math.max(0, Math.floor((ay - t.y0) * px) - 1), j1 = Math.min(H - 1, Math.ceil((by - t.y0) * px) + 1);
    if (i0 > i1 || j0 > j1) return this;
    const aa = 0.6 / (px * k), du = cos / (px * k), dv = -sin / (px * k);
    const { color, second = WHITE, mat, glow } = f, edge = f.edge ?? 0, z = f.z, drop = f.drop ?? Math.min(z ?? 0, edge), alpha = f.a ?? 1, shine = f.shine ?? 0;
    for (let j = j0; j <= j1; j++) {
      const wy = t.y0 + (j + 0.5) / px - y;
      let wx = t.x0 + (i0 + 0.5) / px - x;
      let u = (wx * cos + wy * sin) / k, v = (-wx * sin + wy * cos) / k;
      wx = 0;
      for (let i = i0, q = j * W + i0; i <= i1; i++, q++, u += du, v += dv) {
        const d = shape.d(u, v);
        if (d > aa) continue;
        const cover = (d < -aa ? 1 : (aa - d) / (2 * aa)) * alpha;
        grain.m = 1; grain.t = 0; grain.bump = 0; grain.shine = shine;
        if (mat) mat(u, v, d, seed, grain);
        const to = grain.t, m = grain.m;
        if (f.fades) { if (glow && m > 0) { const c = cover * m; t.er[q] += glow[0] * c; t.eg[q] += glow[1] * c; t.eb[q] += glow[2] * c; } continue; }
        if (z !== undefined) {
          let rise = 1;
          if (edge > 0 && d > -edge) {
            rise = -d / edge;
            if (rise < 0) rise = 0;
            if (f.round) rise = Math.sqrt(rise * (2 - rise));
          }
          const top = base + k * (z - drop * (1 - rise) + grain.bump);
          if (top < t.z[q] - 0.004 && !f.cut) continue;
          t.z[q] += (top - t.z[q]) * (d < 0 ? 1 : cover);
        } else t.z[q] += k * grain.bump * cover;
        t.r[q] += ((color[0] + (second[0] - color[0]) * to) * m - t.r[q]) * cover;
        t.g[q] += ((color[1] + (second[1] - color[1]) * to) * m - t.g[q]) * cover;
        t.b[q] += ((color[2] + (second[2] - color[2]) * to) * m - t.b[q]) * cover;
        t.shine[q] += (grain.shine - t.shine[q]) * cover;
        t.gap[q] = 0;
        if (glow) {
          t.er[q] += (glow[0] - t.er[q]) * cover;
          t.eg[q] += (glow[1] - t.eg[q]) * cover;
          t.eb[q] += (glow[2] - t.eb[q]) * cover;
        } else if (z !== undefined) {
          t.er[q] *= 1 - cover; t.eg[q] *= 1 - cover; t.eb[q] *= 1 - cover;
        }
      }
    }
    return this;
  }
}

/** The same outline, looked up from a table: quicker for long, winding ones. */
export function baked(a: Shape, per = 6): Shape {
  const [x0, y0, x1, y1] = [a.box[0] - 1, a.box[1] - 1, a.box[2] + 1, a.box[3] + 1], w = Math.ceil((x1 - x0) * per) + 2, h = Math.ceil((y1 - y0) * per) + 2, t = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) t[j * w + i] = a.d(x0 + i / per, y0 + j / per);
  return {
    box: a.box,
    d: (u, v) => {
      const fx = (u - x0) * per, fy = (v - y0) * per, i = Math.floor(fx), j = Math.floor(fy);
      if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return 2;
      const p = fx - i, q = fy - j, k = j * w + i;
      return (t[k] * (1 - p) + t[k + 1] * p) * (1 - q) + (t[k + w] * (1 - p) + t[k + w + 1] * p) * q;
    },
  };
}
/** An outline with its corners cut again and again until it curves. */
export function curved(p: [number, number][], times = 2): [number, number][] {
  for (let k = 0; k < times; k++) p = p.flatMap(([x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return [[x * 0.75 + u * 0.25, y * 0.75 + v * 0.25], [x * 0.25 + u * 0.75, y * 0.25 + v * 0.75]] as [number, number][]; });
  return p;
}
