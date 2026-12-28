import { clamp, linear, mix, noise, step } from './grain';
import type { Part, Pose, V3 } from './solid';
import { apply, Scene, turn } from './solid';

/** Lights a bust and takes its picture. The frame is 200 units wide and 220 high, with the head around the origin. */

export interface Glow { at: V3; r: number; color: string; power: number }
export interface Bust {
  parts: Part[];
  pose: Pose;
  glows: Glow[];
  /** Color of the nation, for the backdrop and the light from behind */
  color: string;
  zoom: number;
  /** How far the picture is moved up or down */
  drop: number;
}
export interface Picture { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> }

const norm = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const KEY = norm([-0.62, 0.62, 0.72]), FILL = norm([0.75, 0.05, 0.6]), RIM = norm([0.86, 0.42, -0.5]), RIM2 = norm([-0.9, 0.25, -0.55]);
const between = (a: V3): V3 => norm([a[0], a[1], a[2] + 1]);
const HALF = between(KEY), HALF_FILL = between(FILL);
const TILE = 8, REACHES = [1.6, 4.5, 10, 19];

const film = (v: number) => clamp((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)) ** (1 / 2.2);

export function photograph(bust: Bust, width: number): Picture {
  const height = Math.round(width * 1.1), data = new Uint8ClampedArray(width * height * 4);
  const scene = new Scene(bust.parts, bust.pose), scale = 200 / width / bust.zoom;
  const toX = (px: number) => (px - width / 2) * scale, toY = (py: number) => (height * 0.455 - py) * scale + bust.drop;
  const spin = turn(bust.pose.turn), pivot = bust.pose.pivot;
  const glows = bust.glows.map((g) => { const c = apply(spin, [g.at[0] - pivot[0], g.at[1] - pivot[1], g.at[2] - pivot[2]]); return { x: c[0] + pivot[0], y: c[1] + pivot[1], r: g.r, c: linear(g.color), power: g.power }; });

  // Backdrop: a studio wall lit from behind the head, in the nation's color
  const tone = linear(bust.color), grey = (tone[0] + tone[1] + tone[2]) / 3;
  const wall: V3 = [mix(grey, tone[0], 0.72) * 0.4 + 0.012, mix(grey, tone[1], 0.72) * 0.4 + 0.017, mix(grey, tone[2], 0.72) * 0.4 + 0.03];
  const rimColor: V3 = [mix(1, tone[0] / Math.max(...tone, 0.01), 0.55), mix(1, tone[1] / Math.max(...tone, 0.01), 0.55), mix(1, tone[2] / Math.max(...tone, 0.01), 0.55)];

  const p = new Float64Array(7), out = new Float64Array(5), q = new Float64Array(3), rgb = new Float64Array(3);
  const eps = Math.max(0.16, scale * 0.45), fine = Math.max(0.3, scale * 0.6);
  const depth = new Float32Array(width * height), owner = new Int16Array(width * height);
  let seen = -1, seenZ = 0, shareOpen = 1, shareClear = 1;
  const opens = new Float32Array(width * height), clears = new Float32Array(width * height);

  const sample = (x: number, y: number, tile: ReturnType<Scene['near']>, lit: Int32Array, start: number, sharedBy: number) => {
    seen = -1; seenZ = -200;
    const { list } = tile;
    let z = start, d = 0, found = false;
    if (list.length) for (let i = 0; i < 90; i++) {
      d = scene.distance(list, x, y, z);
      if (d < eps * 0.5) { found = true; break; }
      z -= Math.max(d * 0.88, 0.06);
      if (z < tile.back - 1) break;
    }
    if (!found) {
      const fx = x / 100, fy = (y - 12) / 110, r = Math.sqrt(fx * fx + fy * fy * 0.9);
      const light = 1.05 * Math.exp(-r * r * 1.7) + 0.1, drift = 0.86 + noise(x * 0.02 + 5, y * 0.02, 1) * 0.28;
      for (let i = 0; i < 3; i++) rgb[i] = wall[i] * light * drift;
    } else {
      const id = scene.hit, part = scene.parts[id], m = part.material;
      seen = id; seenZ = z;
      // Which way the surface faces
      const e = eps, d1 = scene.distance(list, x + e, y - e, z - e), d2 = scene.distance(list, x - e, y - e, z + e), d3 = scene.distance(list, x - e, y + e, z - e), d4 = scene.distance(list, x + e, y + e, z + e);
      let nx = d1 - d2 - d3 + d4, ny = -d1 - d2 + d3 + d4, nz = -d1 + d2 - d3 + d4;
      let l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nx *= l; ny *= l; nz *= l;
      const sx = nx, sy = ny, sz = nz;
      scene.local(id, x, y, z, q);
      const h = part.onHead ? scene.toHead : null;
      if (m.bump) {
        const o = fine, b0 = m.bump(q[0], q[1], q[2]), gx = (m.bump(q[0] + o, q[1], q[2]) - b0) / o, gy = (m.bump(q[0], q[1] + o, q[2]) - b0) / o, gz = (m.bump(q[0], q[1], q[2] + o) - b0) / o;
        // Back from the head's frame to the picture's
        nx -= h ? h[0] * gx + h[3] * gy + h[6] * gz : gx;
        ny -= h ? h[1] * gx + h[4] * gy + h[7] * gz : gy;
        nz -= h ? h[2] * gx + h[5] * gy + h[8] * gz : gz;
        l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= l; ny *= l; nz *= l;
      }
      const known = sharedBy === id;
      let open = known ? shareOpen : 1, clear = known ? shareClear : 1;
      if (!known) {
      // Light that gets into corners
      let shut = 0, w = 0.55;
      for (const t of REACHES) { shut += Math.max(0, t - scene.distance(lit, x + sx * t, y + sy * t, z + sz * t)) / t * w; w *= 0.72; }
      open = clamp(1 - shut * 0.78);
      // Whether something stands between here and the main light
      const facing = sx * KEY[0] + sy * KEY[1] + sz * KEY[2];
      if (facing > -0.25) {
        let t = 1.4;
        const ox = x + sx * 0.7, oy = y + sy * 0.7, oz = z + sz * 0.7;
        for (let i = 0; i < 12 && t < 64; i++) {
          const g = scene.distance(lit, ox + KEY[0] * t, oy + KEY[1] * t, oz + KEY[2] * t);
          clear = Math.min(clear, 0.5 + (g * 7) / t * 0.5);
          if (clear < 0.02) break;
          t += clamp(g, 1.3, 9);
        }
        clear = step(0, 1, clear);
      }
      if (sharedBy < 0 || sharedBy === 998) { shareOpen = open; shareClear = clear; }
      }
      p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; p[6] = open;
      if (h) { p[3] = h[0] * sx + h[1] * sy + h[2] * sz; p[4] = h[3] * sx + h[4] * sy + h[5] * sz; p[5] = h[6] * sx + h[7] * sy + h[8] * sz; } else { p[3] = sx; p[4] = sy; p[5] = sz; }
      out[0] = out[1] = out[2] = 0.5; out[3] = 0; out[4] = 1;
      m.color(p, out);

      const soft = m.soft ?? 0, key = nx * KEY[0] + ny * KEY[1] + nz * KEY[2], fill = Math.max(0, nx * FILL[0] + ny * FILL[1] + nz * FILL[2] + 0.2) / 1.2;
      const rough = clamp(m.rough * out[4], 0.06, 1), power = 2 / (rough * rough * rough * rough + 0.002);
      // Highlights skip the finest grain, which would only sparkle
      const calm = m.metal ? 0 : 0.7, ml = 1 / Math.hypot(nx + sx * calm, ny + sy * calm, nz + sz * calm), mx = (nx + sx * calm) * ml, my = (ny + sy * calm) * ml, mz = (nz + sz * calm) * ml;
      const gloss = (hx: number, hy: number, hz: number) => Math.max(0, mx * hx + my * hy + mz * hz) ** power * (power + 8) * 0.04;
      const edge = (1 - clamp(nz)) ** 4, rim = Math.max(0, nx * RIM[0] + ny * RIM[1] + nz * RIM[2]) ** 1.4 * (0.35 + 0.65 * open), rim2 = Math.max(0, nx * RIM2[0] + ny * RIM2[1] + nz * RIM2[2]) ** 2 * open;
      let spec = (gloss(HALF[0], HALF[1], HALF[2]) * 2.1 * clear * step(-0.1, 0.25, key) + gloss(HALF_FILL[0], HALF_FILL[1], HALF_FILL[2]) * 0.35 * open) * m.shine;
      spec = spec / (1 + spec * 0.35);
      // What a polished surface shows of the room: a bright window above, a dark floor below
      const ry = 2 * mz * my, rx = 2 * mz * mx, room = (step(-0.15, 0.75, ry) * 0.75 + step(0.35, 0.6, ry - rx * 0.5) * (1 - step(0.75, 0.95, ry - rx * 0.5)) * 0.9 + 0.12) * (0.3 + 0.7 * open);
      const sky = 0.5 + ny * 0.5;
      for (let i = 0; i < 3; i++) {
        // Red light travels furthest under skin
        const wrap = soft * [0.55, 0.22, 0.12][i], k = clamp((key + wrap) / (1 + wrap)), shadow = mix(clear, 1, soft * [0.22, 0.05, 0.02][i]);
        const warm = [1, 0.93, 0.82][i], cool = [0.62, 0.78, 1][i];
        let light = k * shadow * 1.62 * warm + fill * 0.3 * cool * open + mix([0.10, 0.09, 0.1][i], [0.27, 0.32, 0.4][i], sky) * open * 0.85;
        if (soft && m.under) light += m.under[i] * soft * (1 - open) * 0.25 * clear;
        const base = out[i], strength = 0.06 + 0.94 * edge;
        let v = m.metal ? base * (light * 0.28 + room * 1.25) + base * spec * 2 : base * light + spec * 0.5 + room * strength * m.shine * (1 - rough) * 0.9;
        v += (rim * 1.25 * rimColor[i] + rim2 * 0.4 * cool) * (m.metal ? base * 1.6 + 0.1 : base * 0.85 + 0.05 + 0.1 * m.shine);
        rgb[i] = v * (1 - clamp(out[3])) + base * out[3] * 1.6;
      }
    }
    for (const g of glows) {
      const dx = x - g.x, dy = y - g.y, r = (dx * dx + dy * dy) / (g.r * g.r), v = (Math.exp(-r * 1.1) * 0.5 + 0.08 / (1 + r * 1.5)) * g.power;
      if (r < 30) for (let i = 0; i < 3; i++) rgb[i] += g.c[i] * v * 0.55;
    }
    const vx = x / 118 * bust.zoom, vy = (y + 5) / 140 * bust.zoom, dim = 1 - clamp((vx * vx + vy * vy) * 0.42, 0, 0.6);
    for (let i = 0; i < 3; i++) rgb[i] = film(rgb[i] * dim * 0.92);
  };

  const put = (i: number, r: number, g: number, b: number) => { data[i * 4] = r * 255; data[i * 4 + 1] = g * 255; data[i * 4 + 2] = b * 255; data[i * 4 + 3] = 255; };
  const tiles = new Map<number, [ReturnType<Scene['near']>, Int32Array]>(), cols = Math.ceil(width / TILE);
  const tileAt = (px: number, py: number) => {
    const c = Math.floor(px / TILE), r = Math.floor(py / TILE), key = r * cols + c;
    let known = tiles.get(key);
    if (!known) {
      const x0 = toX(c * TILE), x1 = toX((c + 1) * TILE), y1 = toY(r * TILE), y0 = toY((r + 1) * TILE);
      // Shadows come from the upper left
      const near = scene.near(x0, y0, x1, y1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, wide = Math.hypot(x1 - x0, y1 - y0) / 2;
      // Moves up through the air that all of the tile shares
      if (near.list.length) for (let i = 0; i < 60 && near.front > near.back; i++) { const d = scene.distance(near.list, mx, my, near.front) - wide; if (d < 0.3) break; near.front -= d * 0.88; }
      known = [near, scene.near(x0 - 46, y0 - 14, x1 + 14, y1 + 46).list];
      tiles.set(key, known);
    }
    return known;
  };
  const jump = scale * 5, sparse = width >= 160, starts = new Float32Array(((width + 1) >> 1) * ((height + 1) >> 1)).fill(NaN);
  /** How far the view can move ahead for a block of four pixels. */
  const startAt = (px: number, py: number, near: ReturnType<Scene['near']>) => {
    const bx = px >> 1, by = py >> 1, i = by * ((width + 1) >> 1) + bx;
    if (starts[i] === starts[i]) return starts[i];
    let z = near.front;
    if (near.list.length) { const x = toX(bx * 2 + 1), y = toY(by * 2 + 1), wide = scale * 1.45; for (let k = 0; k < 40 && z > near.back; k++) { const d = scene.distance(near.list, x, y, z) - wide; if (d < 0.12) break; z -= d * 0.9; } }
    return (starts[i] = z);
  };
  const draw = (px: number, py: number, share: number) => {
    const [near, lit] = tileAt(px, py), i = py * width + px;
    sample(toX(px + 0.5), toY(py + 0.5), near, lit, startAt(px, py, near), share);
    opens[i] = shareOpen; clears[i] = shareClear;
    depth[i] = seenZ; owner[i] = seen;
    put(i, rgb[0], rgb[1], rgb[2]);
  };
  // Shade changes slowly, so in large pictures the pixels between two that agree take theirs from them
  const each = sparse ? 2 : 1;
  for (let py = 0; py < height; py += each) for (let px = 0; px < width; px += each) draw(px, py, -1);
  if (sparse) for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    const ox = px & 1, oy = py & 1;
    if (!ox && !oy) continue;
    let share = -1;
    if (px + ox < width && py + oy < height) {
      const c = [(py - oy) * width + px - ox, (py + oy) * width + px + ox, (py - oy) * width + px + ox, (py + oy) * width + px - ox], id = owner[c[0]];
      let a0 = 1, a1 = 0, b0 = 1, b1 = 0, same = id >= 0;
      for (const j of c) { same &&= owner[j] === id && Math.abs(depth[j] - depth[c[0]]) < jump; a0 = Math.min(a0, clears[j]); a1 = Math.max(a1, clears[j]); b0 = Math.min(b0, opens[j]); b1 = Math.max(b1, opens[j]); }
      if (same && a1 - a0 < 0.1 && b1 - b0 < 0.16) { share = id; shareClear = (clears[c[0]] + clears[c[1]] + clears[c[2]] + clears[c[3]]) / 4; shareOpen = (opens[c[0]] + opens[c[1]] + opens[c[2]] + opens[c[3]]) / 4; }
    }
    draw(px, py, share);
  }
  // Edges are drawn again more carefully, so that they come out smooth
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    const i = py * width + px;
    const differs = (j: number) => owner[j] !== owner[i] || Math.abs(depth[j] - depth[i]) > jump;
    if (!((px > 0 && differs(i - 1)) || (px < width - 1 && differs(i + 1)) || (py > 0 && differs(i - width)) || (py < height - 1 && differs(i + width)))) continue;
    const [near, lit] = tileAt(px, py);
    let r = 0, g = 0, b = 0;
    for (const [ox, oy] of [[0.125, 0.375], [0.375, 0.875], [0.625, 0.125], [0.875, 0.625]]) { shareOpen = opens[i]; shareClear = clears[i]; sample(toX(px + ox), toY(py + oy), near, lit, startAt(px, py, near), owner[i] < 0 ? 999 : owner[i]); r += rgb[0]; g += rgb[1]; b += rgb[2]; }
    put(i, r / 4, g / 4, b / 4);
  }
  return { width, height, data };
}
