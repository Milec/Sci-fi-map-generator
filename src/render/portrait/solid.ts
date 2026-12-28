/**
 * Solid shapes for portraits, described by the distance to their surface. Shapes in one part melt into
 * each other, as flesh does; separate parts meet at a crease. x runs right, y up, and z to the viewer.
 */

export type V3 = readonly [number, number, number];

/** What a surface is made of. `color` fills in linear red, green, and blue, and how much it glows. */
export interface Material {
  color: (p: Float64Array, out: Float64Array) => void;
  /** Height of the fine relief at a point, in the same units as the shapes */
  bump?: (x: number, y: number, z: number) => number;
  /** 0 (mirror) to 1 (chalk) */
  rough: number;
  /** Strength of reflections */
  shine: number;
  /** How far light spreads under the surface */
  soft?: number;
  metal?: boolean;
  /** Color of the light that comes through, linear */
  under?: V3;
}

const ELLIPSOID = 0, LIMB = 1, BOX = 2, TUBE = 3, HULL = 4, RING = 5;
/** Numbers per shape: kind, cut, melt, center (3), axes (9), sizes (6), reach, and half its length, for limbs */
const STRIDE = 23;

type M3 = number[];
const mul = (a: M3, b: M3): M3 => {
  const out = new Array<number>(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return out;
};
const flip = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const RAD = Math.PI / 180;
/** Turns by degrees: tilt forward (x), turn to the side (y), lean over (z). */
export function turn([x, y, z]: V3): M3 {
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(x * RAD), Math.cos(x * RAD), Math.sin(y * RAD), Math.cos(y * RAD), Math.sin(z * RAD), Math.cos(z * RAD)];
  return mul([cy, 0, sy, 0, 1, 0, -sy, 0, cy], mul([1, 0, 0, 0, cx, -sx, 0, sx, cx], [cz, -sz, 0, sz, cz, 0, 0, 0, 1]));
}
export const apply = (m: M3, [x, y, z]: V3): V3 => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

const unit = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

interface Shape { kind: number; cut: boolean; melt: number; at: V3; turn: M3; size: number[]; reach: number }
interface Opts {
  /** Over how many units it blends into the part */
  melt?: number;
  /** Takes away instead of adding */
  cut?: boolean;
  turn?: V3;
}

/** Things made of one material. */
export class Part {
  shapes: Shape[] = [];
  constructor(readonly material: Material, readonly onHead = true, readonly melt = 0) {}

  private add(kind: number, at: V3, m: M3, size: number[], reach: number, o: Opts): this {
    this.shapes.push({ kind, at, turn: m, size, reach, cut: !!o.cut, melt: o.melt ?? this.melt });
    return this;
  }
  ball(at: V3, r: V3 | number, o: Opts = {}) {
    const s = typeof r === 'number' ? [r, r, r] : [...r];
    return this.add(ELLIPSOID, at, turn(o.turn ?? [0, 0, 0]), s, Math.max(...s), o);
  }
  /** From one point to another, thicker or thinner along the way. `flat` below 1 presses it like a leaf toward `face`. */
  limb(a: V3, b: V3, r1: number, r2: number, o: Opts & { flat?: number; face?: V3 } = {}) {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 0.001, y = unit(d);
    let x = cross(y, o.face ?? [0, 0, 1]);
    if (Math.hypot(...x) < 0.05) x = cross(y, [1, 0, 0]);
    x = unit(x);
    const z = cross(x, y);
    return this.add(LIMB, a, [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], [len, r1, r2, o.flat ?? 1], len / 2 + Math.max(r1, r2), o);
  }
  /** A limb bent along a curve through four guides. */
  curve(a: V3, b: V3, c: V3, d: V3, r: (t: number) => number, n = 7, o: Opts & { flat?: number; face?: V3 } = {}) {
    const at = (t: number): V3 => { const u = 1 - t; return [0, 1, 2].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]) as unknown as V3; };
    for (let i = 0; i < n; i++) this.limb(at(i / n), at((i + 1) / n), r(i / n), r((i + 1) / n), { melt: Math.max(0.6, r(i / n) * 0.35), ...o });
    return this;
  }
  box(at: V3, [x, y, z]: V3, round: number, o: Opts = {}) {
    return this.add(BOX, at, turn(o.turn ?? [0, 0, 0]), [x - round, y - round, z - round, round], Math.hypot(x, y, z), o);
  }
  /** An oval band standing on its edge, `flare` wider for each unit of height. */
  tube(at: V3, rx: number, rz: number, half: number, thick: number, o: Opts & { flare?: number } = {}) {
    return this.add(TUBE, at, turn(o.turn ?? [0, 0, 0]), [rx, rz, half, thick, o.flare ?? 0], Math.hypot(Math.max(rx, rz) + thick + Math.abs(o.flare ?? 0) * half, half), o);
  }
  ring(at: V3, rx: number, rz: number, r: number, o: Opts = {}) {
    return this.add(RING, at, turn(o.turn ?? [0, 0, 0]), [rx, rz, r], Math.max(rx, rz) + r, o);
  }
  /** Whatever lies behind every one of these planes: [direction, distance from the center]. */
  hull(at: V3, planes: { n: V3; d: number }[], reach: number, round = 0.6, o: Opts = {}) {
    return this.add(HULL, at, turn(o.turn ?? [0, 0, 0]), [round, ...planes.flatMap(({ n, d }) => [...unit(n), d - round])], reach, o);
  }
}

export interface Pose { turn: V3; pivot: V3 }

/** Parts made ready for drawing. */
export class Scene {
  /** Which part the last question landed on */
  hit = 0;
  readonly parts: Part[];
  private readonly data: Float64Array;
  private readonly planes: Float64Array;
  private readonly kind: Uint8Array;
  private readonly cuts: Uint8Array;
  private readonly count: number;
  private readonly owner: Int32Array;
  /** Turns a direction into the head's own frame */
  readonly toHead: M3;
  private readonly pivot: V3;
  /** A ball around each part: center and reach */
  private readonly around: Float64Array;

  constructor(parts: Part[], pose: Pose) {
    this.parts = parts.filter((p) => p.shapes.length);
    const all = this.parts.flatMap((p, i) => p.shapes.map((s) => ({ s, i, head: p.onHead })));
    const spin = turn(pose.turn), planes: number[] = [];
    this.toHead = flip(spin);
    this.pivot = pose.pivot;
    this.count = all.length;
    this.data = new Float64Array(all.length * STRIDE);
    this.owner = new Int32Array(all.length);
    this.kind = Uint8Array.from(all, ({ s }) => s.kind);
    this.cuts = Uint8Array.from(all, ({ s }) => (s.cut ? 1 : 0));
    all.forEach(({ s, i, head }, k) => {
      const o = k * STRIDE, d = this.data, m = head ? mul(spin, s.turn) : s.turn;
      const c = head ? apply(spin, [s.at[0] - pose.pivot[0], s.at[1] - pose.pivot[1], s.at[2] - pose.pivot[2]]) : s.at, base = head ? pose.pivot : ([0, 0, 0] as V3);
      this.owner[k] = i;
      d[o] = s.kind; d[o + 1] = s.cut ? 1 : 0; d[o + 2] = s.melt;
      for (let j = 0; j < 3; j++) d[o + 3 + j] = c[j] + base[j];
      flip(m).forEach((v, j) => (d[o + 6 + j] = v));
      if (s.kind === HULL) { d[o + 15] = s.size[0]; d[o + 16] = planes.length; d[o + 17] = (s.size.length - 1) / 4; planes.push(...s.size.slice(1)); } else s.size.forEach((v, j) => (d[o + 15 + j] = v));
      d[o + 21] = s.reach;
      d[o + 22] = s.kind === LIMB ? s.size[0] / 2 : 0;
    });
    this.planes = new Float64Array(planes);
    this.around = new Float64Array(this.parts.length * 4);
    this.parts.forEach((_, i) => {
      const mine = all.flatMap((a, k) => (a.i === i && !a.s.cut ? [k * STRIDE] : [])), d = this.data, n = mine.length || 1;
      const c = [0, 1, 2].map((j) => mine.reduce((sum, o) => sum + d[o + 3 + j] + d[o + 9 + j] * d[o + 22], 0) / n);
      this.around.set([...c, Math.max(0, ...mine.map((o) => Math.hypot(...c.map((v, j) => d[o + 3 + j] + d[o + 9 + j] * d[o + 22] - v)) + d[o + 21] + d[o + 2]))], i * 4);
    });
  }

  /** The point as its part knows it, before the head was turned. */
  local(part: number, x: number, y: number, z: number, out: Float64Array) {
    if (!this.parts[part].onHead) { out[0] = x; out[1] = y; out[2] = z; return; }
    const m = this.toHead, [px, py, pz] = this.pivot;
    x -= px; y -= py; z -= pz;
    out[0] = m[0] * x + m[1] * y + m[2] * z + px;
    out[1] = m[3] * x + m[4] * y + m[5] * z + py;
    out[2] = m[6] * x + m[7] * y + m[8] * z + pz;
  }

  /** The shapes that can matter within a box on the picture, and how near to the viewer they come. */
  near(x0: number, y0: number, x1: number, y1: number): { list: Int32Array; front: number; back: number } {
    const list: number[] = [], d = this.data;
    let front = -1e9, back = 1e9;
    for (let k = 0; k < this.count; k++) {
      const o = k * STRIDE, r = d[o + 21] + d[o + 2] + 1.5;
      if (d[o] === LIMB) {
        // A limb is long and thin, so its two ends make a far tighter box than one ball around it
        const w = Math.max(d[o + 16], d[o + 17]) + d[o + 2] + 1.5, [ax, ay, az] = [d[o + 3], d[o + 4], d[o + 5]], l = d[o + 15];
        const [bx, by, bz] = [ax + d[o + 9] * l, ay + d[o + 10] * l, az + d[o + 11] * l];
        if (Math.min(ax, bx) - w > x1 || Math.max(ax, bx) + w < x0 || Math.min(ay, by) - w > y1 || Math.max(ay, by) + w < y0) continue;
        if (!d[o + 1]) { front = Math.max(front, az + w, bz + w); back = Math.min(back, az - w, bz - w); }
      } else {
        if (d[o + 3] - r > x1 || d[o + 3] + r < x0 || d[o + 4] - r > y1 || d[o + 4] + r < y0) continue;
        if (!d[o + 1]) { front = Math.max(front, d[o + 5] + r); back = Math.min(back, d[o + 5] - r); }
      }
      list.push(k);
    }
    // Written part by part: which one, how many shapes, and the shapes
    const byPart: number[] = [];
    for (let i = 0; i < list.length; ) {
      const part = this.owner[list[i]];
      let j = i;
      while (j < list.length && this.owner[list[j]] === part) j++;
      byPart.push(part, j - i, ...list.slice(i, j));
      i = j;
    }
    return { list: Int32Array.from(byPart), front, back };
  }

  /** How near to the viewer the front of it comes at one place, for setting things onto it. */
  front(x: number, y: number): number {
    const { list, front, back } = this.near(x, y, x, y);
    for (let z = front, i = 0; i < 80 && z > back; i++) { const d = this.distance(list, x, y, z); if (d < 0.05) return z; z -= Math.max(d * 0.85, 0.05); }
    return back;
  }

  /** Whether anything stands at this place in the picture. */
  covers(x: number, y: number): boolean {
    const { list, front, back } = this.near(x, y, x, y);
    for (let z = front, i = 0; list.length && i < 60 && z > back; i++) { const d = this.distance(list, x, y, z); if (d < 0.2) return true; z -= Math.max(d * 0.85, 0.2); }
    return false;
  }

  /** Distance to the nearest surface among those shapes. */
  distance(list: Int32Array, x: number, y: number, z: number): number {
    const d = this.data, around = this.around, kinds = this.kind, cuts = this.cuts;
    let best = 1e9, bestPart = -1;
    for (let i = 0; i < list.length; ) {
      const part = list[i], stop = i + 2 + list[i + 1], ar = part * 4;
      i += 2;
      if (best < 1e8) {
        const ax = x - around[ar], ay = y - around[ar + 1], az = z - around[ar + 2], reach = around[ar + 3] + (best > 0 ? best * 2.9 : 0);
        if (ax * ax + ay * ay + az * az > reach * reach) { i = stop; continue; }
      }
      let now = 1e9;
      for (; i < stop; i++) {
      const id = list[i], o = id * STRIDE;
      const dx = x - d[o + 3], dy = y - d[o + 4], dz = z - d[o + 5];
      const melt = d[o + 2], cut = cuts[id] === 1, mid = d[o + 22], ux = dx - d[o + 9] * mid, uy = dy - d[o + 10] * mid, uz = dz - d[o + 11] * mid, away = ux * ux + uy * uy + uz * uz;
      if (!cut) {
        // Too far away to matter
        const far = d[o + 21] + melt + now;
        if (now < 1e8 && far > 0 && away > far * far) continue;
      } else {
        const far = d[o + 21] + melt - (now < 0 ? now : 0);
        if (now > 1e8 || away > far * far) continue;
      }
      const lx = d[o + 6] * dx + d[o + 7] * dy + d[o + 8] * dz, ly = d[o + 9] * dx + d[o + 10] * dy + d[o + 11] * dz, lz = d[o + 12] * dx + d[o + 13] * dy + d[o + 14] * dz;
      const a = d[o + 15], b = d[o + 16], c = d[o + 17], e = d[o + 18];
      let s = 0;
      switch (kinds[id]) {
        case ELLIPSOID: {
          const u = lx / a, v = ly / b, w = lz / c, k0 = Math.sqrt(u * u + v * v + w * w);
          const p = u / a, q = v / b, t = w / c, k1 = Math.sqrt(p * p + q * q + t * t);
          s = k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
          break;
        }
        case LIMB: {
          const t = ly <= 0 ? 0 : ly >= a ? 1 : ly / a, h = ly - t * a, w = lz / e, k0 = Math.sqrt(lx * lx + h * h + w * w);
          s = k0 - (b + (c - b) * t);
          // Pressed flat, distances grow more slowly through its thickness
          if (e < 1 && k0 > 1e-6) s *= k0 / Math.sqrt(lx * lx + h * h + (w * w) / (e * e));
          break;
        }
        case BOX: {
          const u = Math.abs(lx) - a, v = Math.abs(ly) - b, w = Math.abs(lz) - c;
          const pu = u > 0 ? u : 0, pv = v > 0 ? v : 0, pw = w > 0 ? w : 0;
          s = Math.sqrt(pu * pu + pv * pv + pw * pw) + Math.min(0, Math.max(u, v, w)) - e;
          break;
        }
        case TUBE: {
          const grow = ly * d[o + 19], rx = a + grow, rz = b + grow, u = lx / rx, w = lz / rz, k0 = Math.sqrt(u * u + w * w), p = u / rx, q = w / rz, k1 = Math.sqrt(p * p + q * q);
          const side = (k1 < 1e-6 ? Math.min(rx, rz) : Math.abs((k0 * (k0 - 1)) / k1)) - e, up = Math.abs(ly) - c, ps = side > 0 ? side : 0, pu = up > 0 ? up : 0;
          s = Math.sqrt(ps * ps + pu * pu) + Math.min(0, Math.max(side, up)) - 0.4;
          break;
        }
        case RING: {
          const u = lx / a, w = lz / b, k0 = Math.sqrt(u * u + w * w), p = u / a, q = w / b, k1 = Math.sqrt(p * p + q * q), side = k1 < 1e-6 ? Math.min(a, b) : (k0 * (k0 - 1)) / k1;
          s = Math.sqrt(side * side + ly * ly) - c;
          break;
        }
        default: {
          s = -1e9;
          for (let j = b, end = b + c * 4; j < end; j += 4) { const q = this.planes[j] * lx + this.planes[j + 1] * ly + this.planes[j + 2] * lz - this.planes[j + 3]; if (q > s) s = q; }
          s -= a;
        }
      }
      if (cut) {
        s = -s;
        const gap = now - s, h = gap > 0 ? melt - gap : melt + gap;
        if (gap < 0) now = s;
        if (h > 0) now += (h * h) / (melt * 4);
      } else {
        const gap = now - s, h = gap > 0 ? melt - gap : melt + gap;
        if (gap > 0) now = s;
        if (h > 0) now -= (h * h) / (melt * 4);
      }
      }
      if (now < best) { best = now; bestPart = part; }
    }
    this.hit = bestPart;
    return best;
  }
}
