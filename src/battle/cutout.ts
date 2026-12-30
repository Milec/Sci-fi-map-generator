import type { Picture } from './own';

/**
 * Tells a ship from whatever is behind it. The colors of the background are learned from the edge of the picture and
 * those of the ship from the rest, and the line between them is laid where it costs least: along edges, and with each
 * point on the side that its color speaks for. Learning and cutting take turns until they agree.
 */

/** The colors of a set of points, as a mixture of normal distributions: weight, mean, inverse covariance, and scale of each. */
type Colors = Float64Array[];
const KINDS = 6, LOOSE = 0.0006;

function learn(rgb: Float32Array, of: Uint32Array): Colors {
  if (!of.length) return [];
  // Far apart to begin with, then moved to the middle of what is nearest
  const at = (i: number) => [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]], stride = Math.max(1, Math.floor(of.length / 6000)), some = of.filter((_, k) => k % stride === 0), means = [at(some[0])], far = new Float64Array(some.length).fill(9), kind = new Uint8Array(some.length);
  const gap = (i: number, m: number[]) => (rgb[i * 3] - m[0]) ** 2 + (rgb[i * 3 + 1] - m[1]) ** 2 + (rgb[i * 3 + 2] - m[2]) ** 2;
  while (means.length < KINDS) {
    let best = 0;
    some.forEach((i, k) => { far[k] = Math.min(far[k], gap(i, means[means.length - 1])); if (far[k] > far[best]) best = k; });
    if (far[best] < 1e-4) break;
    means.push(at(some[best]));
  }
  for (let turn = 0; turn < 8; turn++) {
    const sum = means.map(() => [0, 0, 0, 0]);
    some.forEach((i, k) => { let best = 0, d = 9; means.forEach((m, j) => { const e = gap(i, m); if (e < d) { d = e; best = j; } }); kind[k] = best; const s = sum[best]; s[0] += rgb[i * 3]; s[1] += rgb[i * 3 + 1]; s[2] += rgb[i * 3 + 2]; s[3]++; });
    sum.forEach((s, j) => { if (s[3]) means[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return means.flatMap((m, j) => {
    let n = 0, xx = LOOSE, yy = LOOSE, zz = LOOSE, xy = 0, xz = 0, yz = 0;
    some.forEach((_, k) => { if (kind[k] === j) n++; });
    if (n < some.length * 0.002) return [];
    some.forEach((i, k) => { if (kind[k] !== j) return; const x = rgb[i * 3] - m[0], y = rgb[i * 3 + 1] - m[1], z = rgb[i * 3 + 2] - m[2]; xx += (x * x) / n; yy += (y * y) / n; zz += (z * z) / n; xy += (x * y) / n; xz += (x * z) / n; yz += (y * z) / n; });
    const a = yy * zz - yz * yz, b = xz * yz - xy * zz, c = xy * yz - xz * yy, det = xx * a + xy * b + xz * c;
    return [Float64Array.of(n / some.length / Math.sqrt(det), m[0], m[1], m[2], a / det, (xx * zz - xz * xz) / det, (xx * yy - xy * xy) / det, b / det, c / det, (xy * xz - xx * yz) / det)];
  });
}
/** How unlikely a color is among them. */
function unlike(c: Colors, r: number, g: number, b: number): number {
  let p = 1e-12;
  for (const m of c) { const x = r - m[1], y = g - m[2], z = b - m[3]; p += m[0] * Math.exp(-0.5 * (x * x * m[4] + y * y * m[5] + z * z * m[6] + 2 * (x * y * m[7] + x * z * m[8] + y * z * m[9]))); }
  return -Math.log(p);
}

/**
 * The cheapest cut through a grid whose points are tied to their eight neighbors, after Boykov and Kolmogorov: two
 * trees grow from either side, and whenever they meet, the way between them is filled until it breaks.
 * `pull` is above 0 where a point is drawn to the ship; `ties` holds what it costs to part a point from the next one.
 */
function cut(w: number, h: number, pull: Float32Array, ties: Float32Array): Uint8Array {
  const n = w * h, off = [1, w + 1, w, w - 1, -1, -w - 1, -w, -w + 1], tree = new Uint8Array(n), up = new Int8Array(n).fill(-1), stamp = new Int32Array(n), dist = new Int32Array(n), queued = new Uint8Array(n), ROOT = 8;
  let queue: number[] = [], head = 0, clock = 0;
  const wake = (i: number) => { if (!queued[i]) { queued[i] = 1; queue.push(i); } };
  for (let i = 0; i < n; i++) if (pull[i]) { tree[i] = pull[i] > 0 ? 1 : 2; up[i] = ROOT; dist[i] = 1; wake(i); }
  const orphans: number[] = [];
  /** How many steps a point is from the root of its tree, or 0 if it has come loose */
  const depth = (i: number) => {
    let d = 0, j = i;
    for (;;) { if (stamp[j] === clock) { d += dist[j]; break; } const p = up[j]; if (p < 0) return 0; d++; if (p === ROOT) { stamp[j] = clock; dist[j] = 1; break; } j += off[p]; }
    const all = d;
    for (j = i; stamp[j] !== clock; j += off[up[j]]) { stamp[j] = clock; dist[j] = d--; }
    return all;
  };
  while (head < queue.length) {
    const i = queue[head];
    if (!tree[i]) { queued[i] = 0; head++; continue; }
    let meet = -1;
    const mine = tree[i];
    for (let d = 0; d < 8; d++) {
      const j = i + off[d], back = (d + 4) & 7;
      if (j < 0 || j >= n || !(mine === 1 ? ties[i * 8 + d] : ties[j * 8 + back])) continue;
      if (!tree[j]) { tree[j] = mine; up[j] = back; stamp[j] = stamp[i]; dist[j] = dist[i] + 1; wake(j); }
      else if (tree[j] !== mine) { meet = d; break; }
      else if (stamp[j] <= stamp[i] && dist[j] > dist[i] + 1) { up[j] = back; stamp[j] = stamp[i]; dist[j] = dist[i] + 1; }
    }
    if (meet < 0) { queued[i] = 0; head++; if (head > 65536) { queue = queue.slice(head); head = 0; } continue; }
    clock++;
    const j = i + off[meet], s = mine === 1 ? i : j, t = mine === 1 ? j : i, d = mine === 1 ? meet : (meet + 4) & 7;
    let most = ties[s * 8 + d];
    for (let k = s; ; ) { const p = up[k]; if (p === ROOT) { most = Math.min(most, pull[k]); break; } const q = k + off[p]; most = Math.min(most, ties[q * 8 + ((p + 4) & 7)]); k = q; }
    for (let k = t; ; ) { const p = up[k]; if (p === ROOT) { most = Math.min(most, -pull[k]); break; } most = Math.min(most, ties[k * 8 + p]); k += off[p]; }
    const send = (from: number, dir: number) => { const e = from * 8 + dir, f = (from + off[dir]) * 8 + ((dir + 4) & 7); ties[e] -= most; if (ties[e] < 1e-6) ties[e] = 0; ties[f] += most; return !ties[e]; };
    send(s, d);
    for (let k = s; ; ) { const p = up[k]; if (p === ROOT) { pull[k] -= most; if (pull[k] < 1e-6) { pull[k] = 0; up[k] = -1; orphans.push(k); } break; } const q = k + off[p]; if (send(q, (p + 4) & 7)) { up[k] = -1; orphans.push(k); } k = q; }
    for (let k = t; ; ) { const p = up[k]; if (p === ROOT) { pull[k] += most; if (pull[k] > -1e-6) { pull[k] = 0; up[k] = -1; orphans.push(k); } break; } const q = k + off[p]; if (send(k, p)) { up[k] = -1; orphans.push(k); } k = q; }
    while (orphans.length) {
      const o = orphans.pop()!, side = tree[o];
      let best = -1, near = Infinity;
      for (let e = 0; e < 8; e++) {
        const j = o + off[e];
        if (j < 0 || j >= n || tree[j] !== side || !(side === 1 ? ties[j * 8 + ((e + 4) & 7)] : ties[o * 8 + e])) continue;
        const far = depth(j);
        if (far && far < near) { near = far; best = e; }
      }
      if (best >= 0) { up[o] = best; stamp[o] = clock; dist[o] = near + 1; continue; }
      tree[o] = 0;
      for (let e = 0; e < 8; e++) {
        const j = o + off[e];
        if (j < 0 || j >= n || tree[j] !== side) continue;
        if (side === 1 ? ties[j * 8 + ((e + 4) & 7)] : ties[o * 8 + e]) wake(j);
        if (up[j] === ((e + 4) & 7)) { up[j] = -1; orphans.push(j); }
      }
    }
  }
  return tree.map((t) => (t === 1 ? 1 : 0));
}

/** The middle color of the picture at every point of a grid over it, 0 to 1, so that a star does not count for more than the dark around it. */
export function sample({ w, h, data }: Picture, W: number, H: number): { rgb: Float32Array; clear: Uint8Array } {
  const rgb = new Float32Array(W * H * 3), clear = new Uint8Array(W * H), seen: number[][] = [[], [], []];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor((x * w) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / W)), y0 = Math.floor((y * h) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / H));
    let see = 0;
    for (const s of seen) s.length = 0;
    for (let b = y0; b < y1; b++) for (let a = x0; a < x1; a++) { const i = (b * w + a) * 4; if (data[i + 3] >= 40) { see++; for (let c = 0; c < 3; c++) seen[c].push(data[i + c]); } }
    if (see <= (x1 - x0) * (y1 - y0) * 0.45) { clear[y * W + x] = 1; continue; }
    for (let c = 0; c < 3; c++) rgb[(y * W + x) * 3 + c] = seen[c].sort((p, q) => p - q)[see >> 1] / 255;
  }
  return { rgb, clear };
}

/** How much there is to see around each point, in 24 steps: open space is smooth, however bright, and plating has seams even in the dark. */
const STEPS = 24, CALM = 12, NEAR = 0.004;
function detail(rgb: Float32Array, W: number, H: number): Uint8Array {
  const n = W * H, e = new Float32Array(n), soft = new Float32Array(n), out = new Uint8Array(n), at = (x: number, y: number) => Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x)), light = (i: number) => rgb[i * 3] + rgb[i * 3 + 1] + rgb[i * 3 + 2];
  // Relative to how bright it is, as far as the picture can tell dark colors apart
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, l = light(i); e[i] = Math.min(1, (Math.abs(l - light(at(x + 1, y))) + Math.abs(l - light(at(x, y + 1)))) / (l + 0.12)); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) s += e[at(x + a, y + b)]; soft[y * W + x] = s / 25; }
  // The calmest view that takes the point in, so that an edge does not count for what lies beside it
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = soft[y * W + x]; for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]]) s = Math.min(s, soft[at(x + a, y + b)]); out[y * W + x] = Math.max(0, Math.min(STEPS - 1, Math.floor((Math.log2(s + 0.001) + 10) * 2.6))); }
  return out;
}
function spread(kinds: Uint8Array, of: Uint32Array): Float64Array {
  const raw = new Float64Array(STEPS), out = new Float64Array(STEPS);
  for (const i of of) raw[kinds[i]]++;
  for (let k = 0; k < STEPS; k++) out[k] = Math.log((raw[k] * 0.5 + ((raw[k - 1] ?? 0) + (raw[k + 1] ?? 0)) * 0.25 + of.length * 0.004) / Math.max(1, of.length));
  return out;
}

/** Fills in everything that cannot be reached from the edge of the picture, except for gaps in which `through` finds nearly nothing but background. */
function solid(bits: Uint8Array, W: number, H: number, through?: (i: number) => boolean): Uint8Array {
  const out = new Uint8Array(W * H).fill(1), queue: number[] = [], go = (i: number) => { if (!bits[i] && out[i]) { out[i] = 0; queue.push(i); } };
  for (let x = 0; x < W; x++) { go(x); go((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { go(y * W); go(y * W + W - 1); }
  for (let k = 0; k < queue.length; k++) { const i = queue[k], x = i % W; if (x) go(i - 1); if (x < W - 1) go(i + 1); if (i >= W) go(i - W); if (i < W * (H - 1)) go(i + W); }
  if (!through) return out;
  const seen = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) if (out[s] && !bits[s] && !seen[s]) {
    const gap = [s];
    let bare = 0;
    seen[s] = 1;
    for (let k = 0; k < gap.length; k++) { const i = gap[k]; if (through(i)) bare++; for (const j of [i - 1, i + 1, i - W, i + W]) if (!bits[j] && !seen[j]) { seen[j] = 1; gap.push(j); } }
    if (gap.length > 50 && bare > gap.length * 0.8) for (const i of gap) out[i] = 0;
  }
  return out;
}

/**
 * The fire behind the engines of a ship that was drawn in flight. It is bright, at one end of the ship, open to the sides,
 * and fades out, where bright plating and lights end at an edge. Empty if there is none.
 */
export function flames(rgb: Float32Array, bits: Uint8Array, W: number, H: number, aboard?: Uint8Array): number[] {
  const light = (i: number) => Math.max(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]), on = (i: number) => bits[i] && !aboard?.[i], next = [-1, 1, -W, W], HOT = 0.82;
  let x0 = W, x1 = 0, y0 = H, y1 = 0, area = 0;
  for (let i = 0; i < W * H; i++) if (bits[i]) { const x = i % W, y = (i - x) / W; area++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const wide = x1 - x0 >= y1 - y0, seen = new Uint8Array(W * H), ends: [number[], number[]] = [[], []];
  for (let s = W; s < W * (H - 1); s++) {
    if (seen[s] || !on(s) || light(s) < HOT) continue;
    const core = [s], fire = new Set<number>();
    seen[s] = 1;
    for (let k = 0; k < core.length; k++) for (const d of next) { const j = core[k] + d; if (on(j) && !seen[j] && light(j) >= HOT) { seen[j] = 1; core.push(j); } }
    if (core.length < 14) continue;
    // From its core outward for as long as it gets no brighter and nowhere breaks off
    const all = [...core];
    for (const i of core) fire.add(i);
    for (let k = 0; k < all.length; k++) for (const d of next) { const i = all[k], j = i + d; if (on(j) && !fire.has(j) && light(j) <= light(i) + 0.02 && light(i) - light(j) < 0.16) { fire.add(j); all.push(j); } }
    let edge = 0, open = 0, soft = 0, along = 0;
    for (const i of all) { along += wide ? i % W : Math.floor(i / W); for (const d of next) { const j = i + d; if (fire.has(j)) continue; edge++; if (!bits[j]) { open++; if (light(j) > 0.75 * light(i) || light(i) < 0.7) soft++; } } }
    const place = (along / all.length - (wide ? x0 : y0)) / Math.max(1, wide ? x1 - x0 : y1 - y0);
    if (all.length < area * 0.06 && open > edge * (core.length > 90 && Math.abs(place - 0.5) > 0.36 ? 0.15 : 0.25) && soft > open * 0.17 && Math.abs(place - 0.5) > 0.27) ends[place < 0.5 ? 0 : 1].push(...all);
  }
  return ends[0].length > ends[1].length ? ends[0] : ends[1];
}

/** Which points of a `W` by `H` grid over the picture are the ship. `lean` above 0 gives doubtful points to the background; `aboard` marks points known to be the ship; `close` says that the ship may lie on the edge of the picture. */
export function cutOut(pic: Picture, W: number, H: number, lean: number, aboard?: Uint8Array, close = false): Uint8Array {
  const { rgb, clear } = sample(pic, W, H), n = W * H, rim = new Uint8Array(n), list = (is: (i: number) => boolean) => { const all: number[] = []; for (let i = 0; i < n; i++) if (is(i)) all.push(i); return Uint32Array.from(all); };
  for (let i = 0; i < n; i++) { const x = i % W, y = (i - x) / W; if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3) rim[i] = 1; }
  const central = (i: number) => Math.hypot((i % W) / W - 0.5, Math.floor(i / W) / H - 0.5) < 0.3;
  let behind = learn(rgb, list((i) => !!rim[i] && !clear[i]));
  if (!behind.length) return solid(clear.map((c) => 1 - c), W, H);
  // Where the picture was cropped close, the ship is on its edge as well: what is more at home in the middle does not count
  const odds = (c: Colors, i: number) => unlike(c, rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]), middle = learn(rgb, list((i) => !clear[i] && (aboard ? !!aboard[i] : central(i)))), edge = list((i) => !!rim[i] && !clear[i]), truly = edge.filter((i) => odds(behind, i) < odds(middle, i) + (close ? 0 : 2.5));
  if (truly.length > edge.length * 0.08) { for (const i of edge) rim[i] = 0; for (const i of truly) rim[i] = 1; behind = learn(rgb, truly); }
  // Parting two points costs less the more they differ, by the measure of this picture
  const off = [1, W + 1, W, W - 1], long = [1, Math.SQRT1_2, 1, Math.SQRT1_2], diff = (i: number, j: number) => (rgb[i * 3] - rgb[j * 3]) ** 2 + (rgb[i * 3 + 1] - rgb[j * 3 + 1]) ** 2 + (rgb[i * 3 + 2] - rgb[j * 3 + 2]) ** 2;
  let sum = 0, pairs = 0;
  for (let i = 0; i < n - W; i++) if (i % W < W - 1) { sum += diff(i, i + 1) + diff(i, i + W); pairs += 2; }
  const beta = 1 / Math.max(1e-5, (2 * sum) / pairs), ties = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) for (let d = 0; d < 4; d++) { const x = i % W, j = i + off[d]; if (j >= n || (d < 2 && x === W - 1) || (d === 3 && x === 0)) continue; ties[i * 8 + d] = ties[j * 8 + d + 4] = 4 + 46 * long[d] * Math.exp(-beta * diff(i, j)); }
  const fire = new Uint8Array(n), fixed = (i: number) => (aboard?.[i] ? 1 : rim[i] || clear[i] || fire[i] ? -1 : 0), odd = new Float32Array(n), busy = detail(rgb, W, H);
  for (let i = 0; i < n; i++) odd[i] = odds(behind, i);
  // Whatever leads on from the edge of the picture smoothly, without a line or a seam, is background as well, whatever its color: a planet's day side, or a brighter part of a nebula
  const plain = new Uint8Array(n), next = [-1, 1, -W, W], way: number[] = [];
  for (let i = 0; i < n; i++) if (rim[i] || clear[i]) { plain[i] = 1; way.push(i); }
  for (let k = 0; k < way.length; k++) { const i = way[k], x = i % W; if (busy[i] > CALM) continue; for (const d of next) { const j = i + d; if (j < 0 || j >= n || (d === -1 && !x) || (d === 1 && x === W - 1) || plain[j] || aboard?.[j] || busy[j] > CALM || diff(i, j) > NEAR) continue; plain[j] = 1; way.push(j); } }
  // To begin with, the ship is whatever has colors that the edge of the picture does not
  const usual = [...list((i) => !!rim[i] && !clear[i])].map((i) => odd[i]).sort((a, b) => a - b), high = usual[Math.floor(usual.length * 0.97)] + 1;
  let bits: Uint8Array = Uint8Array.from({ length: n }, (_, i) => (fixed(i) || (odd[i] > high && !plain[i] ? 1 : -1)) > 0 ? 1 : 0);
  if (aboard) bits = bits.map((b, i) => (b || aboard[i] ? 1 : 0));
  for (let turn = 0, burnt = 0; turn < 9; turn++) {
    // What the background is made of is only learned where it is beyond doubt, or a wing that was missed once would be missed for good
    const on = list((i) => !!bits[i] && !clear[i]), beside = list((i) => !bits[i] && !clear[i] && (odd[i] <= high || !!plain[i])), ship = learn(rgb, on), back = learn(rgb, beside), seams = spread(busy, on), calm = spread(busy, beside);
    if (!ship.length || !back.length) break;
    const pull = new Float32Array(n);
    for (let i = 0; i < n; i++) { const f = fixed(i); pull[i] = f ? f * 1000 : Math.max(-14, Math.min(14, odds(back, i) - odds(ship, i) + seams[busy[i]] - calm[busy[i]] - lean)) || 1e-3; }
    const now = solid(cut(W, H, pull, ties.slice()), W, H, (i) => odd[i] <= high && busy[i] <= CALM && !aboard?.[i]);
    let moved = 0;
    for (let i = 0; i < n; i++) if (now[i] !== bits[i]) moved++;
    bits = now;
    if (moved >= n * 0.002 && turn < 4 && !burnt) continue;
    // Once that is settled, the fire is taken off, and the line drawn again without it, which can lay open more of it
    const found = burnt > 2 ? [] : flames(rgb, bits, W, H, aboard);
    if (!found.length) break;
    burnt++;
    for (const i of found) fire[i] = 1;
  }
  // A ship with next to nothing in the middle was not found: its colors were taken for background, as happens where the picture ends right beside it
  if (!close) { let mid = 0, held = 0; for (let i = 0; i < n; i++) if (central(i)) { mid++; if (bits[i]) held++; } if (held < mid * 0.6) return cutOut(pic, W, H, lean, aboard, true); }
  return bits;
}
