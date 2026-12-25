import type { Appearance, RGB } from '../sim/features';
import { SURFACE_H, SURFACE_W, TERRAIN_KEYS, type Place, type SiteKind, type Surface } from '../sim/surface';
import type { SpecialtyKind } from '../types/galaxy';
import { DETAIL, PAINT_H, PAINT_W } from './settlements';
import type { Brush } from './worldMarks';

/** Paints what a world that lives for one task has built for it: foundries, silos, temples, prisons, and graves. */

const AWNINGS: RGB[] = [[206, 74, 66], [236, 184, 74], [70, 150, 168], [232, 226, 208], [146, 88, 160], [104, 156, 88]];

export function paintWork(b: Brush, p: Place, kind: SiteKind) {
  const { around, put, shine, firm, dice, smooth, perDegree } = b;
  const R = p.reach ?? 2;
  const salt = Math.round(Math.abs(p.lat) * 91 + Math.abs(p.lon) * 57);
  /** x and y run from -1 to 1, u and v count pixels, and d is the distance from the middle */
  const each = (reach: number, draw: (i: number, x: number, y: number, u: number, v: number, d: number) => void) =>
    around(p, reach, (i, dx, dy, x, y) => {
      if (firm(x, y)) draw(i, dx / R, dy / R, Math.floor((dx + 60) * perDegree), Math.floor((dy + 60) * perDegree), Math.hypot(dx, dy) / R);
    });
  const ragged = (x: number, y: number) => 0.84 + smooth(x * 3 + 30, y * 3 + 30, salt) * 0.24;
  const ground = (c: RGB, cover = 0.92) => each(R * 1.1, (i, x, y, _u, _v, d) => d < ragged(x, y) && put(i, c, cover));
  const square = (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y));

  switch (kind) {
    case 'foundry':
      // Soot lies far around the furnaces, and channels of metal run between them
      each(R * 2.4, (i, x, y, _u, _v, d) => put(i, [34, 29, 28], Math.max(0, 0.72 - d * 0.31) * (0.6 + smooth(x * 4 + 40, y * 4 + 40, salt) * 0.6)));
      each(R, (i, x, y, u, v, d) => {
        if (d > ragged(x, y)) return;
        const channel = u % 9 === 0 || v % 7 === 0;
        const furnace = dice(Math.floor(u / 9), Math.floor(v / 7), salt) > 0.45 && u % 9 > 2 && u % 9 < 7 && v % 7 > 1 && v % 7 < 6;
        const hot = channel && smooth(u / 7, v / 7, salt) > 0.45;
        put(i, hot ? [255, 142, 48] : furnace ? [116, 96, 88] : [58, 50, 48], 1);
        if (hot) shine(i, 0.95, [255, 132, 48]);
        else if (furnace && dice(u, v, salt) > 0.72) shine(i, 0.8, [255, 176, 92]);
      });
      break;
    case 'plant':
      ground([120, 116, 112]);
      each(R, (i, x, y, u, v) => {
        if (square(x * 0.86, y * 1.15) > 0.8) return;
        const road = u % 14 < 2 || v % 5 === 0;
        const roof = 176 + dice(Math.floor(u / 14), Math.floor(v / 5), salt) * 62;
        put(i, road ? [74, 74, 80] : u % 3 === 0 ? [roof * 0.82, roof * 0.86, roof * 0.92] : [roof, roof * 0.98, roof * 0.94], 1);
        if (road && dice(u, v, salt) > 0.55) shine(i, 0.7, [255, 226, 178]);
      });
      break;
    case 'dock':
      ground([84, 90, 102]);
      each(R, (i, x, y, u, v) => {
        if (square(x, y * 1.2) > 0.86) return;
        // Hulls on their slips, pointed at one end
        const row = ((v % 8) - 3.5) / 3.5, along = ((u % 26) - 13) / 11;
        const hull = Math.abs(row) < 0.72 * (1 - Math.max(0, along) ** 2) && Math.abs(along) < 1 && dice(Math.floor(u / 26), Math.floor(v / 8), salt) > 0.22;
        put(i, hull ? (Math.abs(row) < 0.2 ? [226, 234, 244] : [154, 170, 190]) : v % 8 === 0 ? [44, 50, 62] : [98, 106, 120], 1);
        if (v % 8 === 0 && u % 4 === 0) shine(i, 0.9, [136, 206, 255]);
      });
      break;
    case 'depot':
      ground([126, 118, 92]);
      each(R, (i, x, y, u, v, d) => {
        if (d > 0.92) return;
        const r = Math.hypot((u % 8) - 3.5, (v % 8) - 3.5);
        if (r < 3) put(i, r < 1.6 ? [88, 98, 74] : [70, 66, 54], 1);
        if (d > 0.84) put(i, [66, 58, 52], 1);
        if (d > 0.84 && dice(u, v, salt) > 0.6) shine(i, 0.8, [255, 96, 76]);
      });
      break;
    case 'prison':
      each(R * 1.1, (i, x, y, u, v) => {
        const s = square(x, y);
        if (s > 0.9) return;
        const wall = Math.abs(s - 0.85) < 0.06 || Math.abs(s - 0.6) < 0.04;
        const block = s < 0.55 && u % 6 < 4 && v % 9 < 3;
        put(i, wall ? [54, 52, 56] : block ? [152, 144, 134] : [178, 158, 128], 1);
        if ((Math.abs(x) > 0.76 && Math.abs(y) > 0.76) || (wall && (u + v) % 7 === 0)) shine(i, 1, [236, 244, 255]);
      });
      break;
    case 'market':
      ground([188, 168, 134]);
      each(R, (i, x, y, u, v, d) => {
        if (d > ragged(x, y)) return;
        const lane = u % 5 === 0 || v % 5 === 0 || Math.abs(d - 0.45) < 0.05;
        if (lane) {
          if (dice(u, v, salt) > 0.5) shine(i, 0.95, [255, 206, 120]);
          return;
        }
        const c = AWNINGS[Math.floor(dice(Math.floor(u / 5), Math.floor(v / 5), salt) * AWNINGS.length)];
        put(i, u % 2 ? c : [c[0] * 0.84, c[1] * 0.84, c[2] * 0.84], 1);
        shine(i, 0.4, [255, 190, 110]);
      });
      break;
    case 'archive':
      each(R * 1.1, (i, x, y, u, v) => {
        const s = square(x, y);
        if (s > 0.95) return;
        const step = Math.floor(s * 7);
        const avenue = Math.abs(x) < 0.07 || Math.abs(y) < 0.07;
        const lit = x + y > 0 ? 0.86 : 1.06;
        const tone = (228 - step * 15) * lit;
        put(i, avenue ? [116, 108, 138] : [tone, tone * 0.96, tone * 1.02], 1);
        if (avenue ? (u + v) % 3 === 0 : s * 7 - step < 0.14) shine(i, 0.65, [214, 196, 255]);
      });
      break;
    case 'ward':
      // White pavilions in the shape of a cross, with gardens between them
      each(R, (i, x, y, u, v, d) => {
        if (d > ragged(x, y)) return;
        const [a, c] = [Math.abs((u % 11) - 5), Math.abs((v % 11) - 5)];
        const cross = (a < 1.5 && c < 4) || (c < 1.5 && a < 4);
        put(i, cross ? [244, 248, 250] : [106, 156, 104], cross ? 1 : 0.86);
        if (cross) shine(i, 0.7, [255, 240, 170]);
      });
      break;
    case 'core':
      each(R * 1.5, (i, x, y, u, v, d) => {
        const hex = Math.max(Math.abs(x), Math.abs(x) * 0.5 + Math.abs(y) * 0.866) / 1.3;
        if (hex > 1) return;
        const trace = Math.floor(hex * 11) !== Math.floor((hex + 0.03) * 11) ? smooth(Math.atan2(y, x) * 4 + 20, hex * 9, salt) > 0.4 : (u + v) % 13 === 0 && dice(Math.floor(u / 5), Math.floor(v / 5), salt) > 0.5;
        put(i, trace ? [94, 234, 212] : d < 0.2 ? [214, 255, 246] : [26, 36, 46], 1);
        if (trace || d < 0.2) shine(i, trace ? 0.85 : 1, [94, 234, 212]);
      });
      break;
    case 'temple':
      // Eight long ways for pilgrims lead up to one dome
      each(R * 1.9, (i, x, y, _u, _v, d) => {
        const a = Math.atan2(y, x);
        const way = Math.abs(Math.sin(a * 4)) < 0.13 / Math.max(0.35, d);
        if (d < 0.3) {
          const l = 1.06 - (x + y) * 1.1;
          put(i, [240 * l, 196 * l, 96 * l], 1);
          shine(i, 1, [255, 214, 128]);
        } else if (d < 0.72) put(i, Math.abs(d - 0.66) < 0.05 ? [168, 148, 118] : [226, 214, 190], 1);
        else if (way && d < 1.8) {
          put(i, [232, 220, 196], 0.95);
          shine(i, 0.8 * (1.9 - d), [255, 206, 118]);
        }
      });
      break;
    case 'resort':
      ground([238, 222, 180], 0.9);
      each(R, (i, x, y, u, v, d) => {
        if (d > ragged(x, y)) return;
        const pool = smooth(x * 4 + 50, y * 4 + 50, salt) > 0.58;
        const villa = !pool && dice(u >> 1, v >> 1, salt) > 0.72;
        if (pool) put(i, [70, 204, 214], 1);
        else if (villa) put(i, dice(u >> 1, v >> 1, salt + 1) > 0.5 ? [255, 250, 244] : [250, 150, 178], 1);
        else if (dice(u, v, salt + 2) > 0.7) put(i, [82, 152, 84], 0.9);
        if (pool) shine(i, 0.45, [90, 220, 255]);
        else if (villa) shine(i, 0.95, [255, 128, 206]);
      });
      break;
    case 'graves':
      each(R * 1.25, (i, x, y, u, v, d) => {
        if (d > 1.2 * ragged(x, y)) return;
        const path = Math.abs(x) < 0.05 || Math.abs(y) < 0.05;
        const stone = u % 3 === 0 && v % 3 === 0;
        put(i, d < 0.14 ? [252, 252, 255] : path ? [206, 200, 188] : stone ? [240, 242, 246] : [92, 128, 86], stone || path || d < 0.14 ? 1 : 0.8);
        if (d < 0.14) shine(i, 1, [232, 238, 255]);
        else if (stone && dice(u, v, salt) > 0.8) shine(i, 0.45, [255, 214, 150]);
      });
      break;
    case 'nest':
      each(R * 1.3, (i, x, y, u, v, d) => {
        const n = smooth(x * 5 + 40, y * 5 + 40, salt);
        if (d > 0.7 + n * 0.7) return;
        const [cx, cy] = [Math.floor(u / 7), Math.floor(v / 7)];
        const r = Math.hypot((u % 7) - 3 - dice(cx, cy, salt) * 1.4, (v % 7) - 3 - dice(cx, cy, salt + 1) * 1.4);
        const l = 0.7 + n * 0.6;
        put(i, r < 1.3 ? [38, 14, 34] : r < 3.1 ? [176 * l, 96 * l, 148 * l] : [104 * l, 58 * l, 84 * l], 0.96);
        if (r < 1.3) shine(i, 0.7, [232, 108, 206]);
      });
      break;
    case 'silo':
      ground([176, 158, 112]);
      each(R, (i, x, y, u, v, d) => {
        if (d > 0.86) return;
        const r = Math.hypot((u % 6) - 2.5, (v % 6) - 2.5);
        if (r < 2.4) {
          const l = 1.06 - ((u % 6) + (v % 6) - 5) * 0.05;
          put(i, [230 * l, 228 * l, 214 * l], 1);
        }
        if (u % 6 === 0 && v % 6 === 0) shine(i, 0.7);
      });
      break;
  }
}

const among = (...keys: string[]) => new Set(keys.map((k) => TERRAIN_KEYS.indexOf(k as never)));
const LIQUID = among('deep', 'sea', 'seaIce', 'acid', 'lava', 'frost');
const DRY = among('desert', 'dust', 'regolith', 'ash');
const GREEN = among('forest', 'grass', 'jungle', 'taiga', 'scrub', 'tundra');
const FIELDS: RGB[] = [[164, 158, 78], [122, 146, 66], [186, 168, 96], [96, 126, 58], [148, 126, 72]];

/** How much of the land each task takes once it is well established, and how closely it keeps to the cities. */
const SPRAWL: Partial<Record<SpecialtyKind, { share: number; near: number; high: number }>> = {
  agri: { share: 0.72, near: 0.1, high: 0.34 },
  mining: { share: 0.34, near: 0.1, high: 0.8 },
  reactor: { share: 0.3, near: 0.15, high: 0.3 },
  forge: { share: 0.42, near: 0.45, high: 0.45 },
  factory: { share: 0.32, near: 0.5, high: 0.3 },
  nexus: { share: 0.34, near: 0.35, high: 0.5 },
  hive: { share: 0.4, near: 0.6, high: 0.3 },
  brood: { share: 0.4, near: 0.2, high: 0.4 },
  memorial: { share: 0.18, near: 0, high: 0.3 },
};

type Canvas = Pick<Brush, 'put' | 'shine' | 'dice' | 'smooth'> & { ground: (x: number, y: number) => number; landAt: (x: number, y: number) => number };

/** Covers the open land of a working world with its work: fields, strip mines, foundries, or creep. */
export function paintSprawl({ put, shine, dice, smooth, ground, landAt }: Canvas, surface: Surface, { kind, depth }: NonNullable<Appearance['craft']>) {
  const plan = SPRAWL[kind];
  if (!plan || surface.development <= 0) return;
  // A small or poor world has the will, but not the hands
  const people = surface.places.reduce((n, p) => n + (p.people ?? 0), 0);
  const share = plan.share * [0.45, 0.8, 1.1][depth - 1] * Math.min(1, 0.25 + surface.development * 0.3 + Math.sqrt(people / 14) * 0.6);
  const rad = Math.PI / 180;
  const cities = surface.places
    .filter((p) => p.kind === 'city' || p.kind === 'capital')
    .map((c) => ({ x: Math.cos(c.lat * rad) * Math.cos(c.lon * rad), y: Math.cos(c.lat * rad) * Math.sin(c.lon * rad), z: Math.sin(c.lat * rad), pull: 7 + (c.reach ?? 1) * 1.6 }));

  // How much each cell invites the work, on a sphere, so that no seam shows
  const pull = new Float32Array(SURFACE_W * SURFACE_H);
  for (let y = 0; y < SURFACE_H; y++) {
    const lat = (90 - ((y + 0.5) / SURFACE_H) * 180) * rad;
    const cos = Math.cos(lat), z = Math.sin(lat);
    for (let x = 0; x < SURFACE_W; x++) {
      const lon = ((x + 0.5) / SURFACE_W) * Math.PI * 2 - Math.PI;
      const X = cos * Math.cos(lon), Y = cos * Math.sin(lon);
      const n = (smooth(X * 9 + 60, z * 9 + 60, 71) + smooth(Y * 9 + 60, z * 9 + 90, 72)) * 0.36 + (smooth(X * 26 + 60, Y * 26 + 60, 73) + smooth(z * 26 + 60, X * 26 + 90, 74)) * 0.14;
      let near = 0;
      for (const c of cities) {
        const dot = X * c.x + Y * c.y + z * c.z;
        // The angle, without the cost of an arc cosine
        if (dot > 0.6) near = Math.max(near, 1 - (Math.sqrt(2 - 2 * dot) / rad) / (c.pull * 2));
      }
      pull[y * SURFACE_W + x] = n + near * plan.near;
    }
  }
  // The land with the strongest pull is taken first
  const land: number[] = [];
  for (let i = 0; i < pull.length; i += 7) if (surface.height[i] > 0) land.push(pull[i]);
  land.sort((a, b) => b - a);
  const least = land[Math.min(land.length - 1, Math.floor(land.length * Math.min(0.96, share)))] ?? 1;
  const pullAt = (x: number, y: number) => {
    const gx = (x + 0.5) / DETAIL - 0.5, gy = Math.max(0, Math.min(SURFACE_H - 1.001, (y + 0.5) / DETAIL - 0.5));
    const X = Math.floor(gx), Y = Math.floor(gy);
    const u = gx - X, v = gy - Y;
    const a = (X + SURFACE_W) % SURFACE_W, b = (X + 1) % SURFACE_W;
    return (pull[Y * SURFACE_W + a] * (1 - u) + pull[Y * SURFACE_W + b] * u) * (1 - v) + (pull[(Y + 1) * SURFACE_W + a] * (1 - u) + pull[(Y + 1) * SURFACE_W + b] * u) * v;
  };

  for (let y = 0; y < PAINT_H; y++) {
    const cos = Math.cos((90 - ((y + 0.5) / PAINT_H) * 180) * rad);
    if (cos < 0.26) continue;
    for (let x = 0; x < PAINT_W; x++) {
      const over = pullAt(x, y) - least;
      const wet = LIQUID.has(landAt(x, y));
      if (over < 0 && !(kind === 'agri' && wet && over > -0.12)) continue;
      const h = ground(x, y);
      const i = y * PAINT_W + x;
      const u = Math.floor((x - PAINT_W / 2) * cos + 4000);
      if (wet || h < 0.004) {
        if (kind !== 'agri' || !wet || h < -0.11 || h > -0.005) continue;
        const net = u % 6 === 0 || y % 5 === 0;
        put(i, net ? [206, 214, 190] : [48, 132, 132], net ? 0.6 : 0.5);
        continue;
      }
      if (h > plan.high) continue;
      const t = landAt(x, y);
      // From 0 at the ragged edge to 1 well inside
      const full = Math.min(1, over * 14);
      switch (kind) {
        case 'agri':
          if (GREEN.has(t)) {
            const a = Math.floor(u / 9), b = Math.floor(y / 7);
            const c = FIELDS[Math.floor(dice(a, b, 73) * FIELDS.length)];
            const track = u % 9 === 0 || y % 7 === 0;
            const furrow = (dice(a, b, 74) > 0.5 ? u : y) % 2 ? 1.05 : 0.95;
            put(i, track ? [112, 104, 70] : [c[0] * furrow, c[1] * furrow, c[2] * furrow], 0.74);
          } else if (DRY.has(t)) {
            // Round fields, each watered by one long arm
            const a = Math.floor(u / 12), b = Math.floor(y / 12);
            const r = Math.hypot((u % 12) - 5.5, (y % 12) - 5.5);
            if (r < 5.2 && dice(a, b, 75) > 0.2) put(i, r < 1 ? [206, 196, 150] : dice(a, b, 76) > 0.4 ? [84, 138, 66] : [138, 154, 74], 0.86);
          }
          break;
        case 'mining': {
          // Terraces follow the shape of the ground, and spoil lies between them
          const step = Math.floor((h + smooth(u / 24, y / 24, 77) * 0.16) * 70) % 4;
          const c: RGB = [[122, 88, 64], [148, 110, 80], [96, 70, 54], [170, 132, 98]][step] as RGB;
          put(i, c, full * 0.8);
          if (dice(u, y, 78) > 0.985) shine(i, 0.6);
          break;
        }
        case 'reactor': {
          const a = Math.floor(u / 16), b = Math.floor(y / 11);
          if (dice(a, b, 79) < 0.28) break;
          const seam = u % 16 === 0 || y % 11 === 0;
          const l = 0.86 + ((u + y) % 4) * 0.07;
          put(i, seam ? [150, 146, 130] : [42 * l, 66 * l, 138 * l], seam ? 0.8 : 0.9);
          if (seam && dice(u, y, 80) > 0.9) shine(i, 0.5, [150, 200, 255]);
          break;
        }
        case 'forge': {
          const a = Math.floor(u / 10), b = Math.floor(y / 8);
          const lane = u % 10 === 0 || y % 8 === 0;
          const hot = lane && smooth(u / 16, y / 16, 81) > 0.6;
          const roof = dice(a, b, 82);
          const l = 34 + roof * 44;
          put(i, hot ? [255, 136, 44] : lane ? [30, 26, 26] : [l * 1.12, l * 0.98, l * 0.92], hot ? full : full * 0.88);
          if (hot) shine(i, 0.9 * full, [255, 132, 48]);
          else if (!lane && roof > 0.55 && dice(u, y, 83) > 0.8) shine(i, 0.55, [255, 176, 92]);
          break;
        }
        case 'factory': {
          const a = Math.floor(u / 12), b = Math.floor(y / 6);
          const lane = u % 12 < 2 || y % 6 === 0;
          const roof = 128 + dice(a, b, 84) * 84;
          if (dice(a, b, 85) < 0.16) break;
          put(i, lane ? [82, 80, 84] : u % 3 ? [roof, roof * 0.98, roof * 0.95] : [roof * 0.84, roof * 0.88, roof * 0.94], full * 0.86);
          if (lane && dice(u, y, 86) > 0.7) shine(i, 0.55, [255, 226, 178]);
          break;
        }
        case 'hive': {
          // Towers so close together that only their shadows show between them
          const tower = dice(Math.floor(u / 4), Math.floor(y / 4), 87);
          const gap = u % 4 === 0 || y % 4 === 0;
          const l = 78 + tower * 74;
          put(i, gap ? [52, 50, 56] : [l, l * 0.97, l * 0.96], full * 0.9);
          if (!gap && dice(u, y, 88) > 0.55) shine(i, 0.3 + tower * 0.5);
          break;
        }
        case 'nexus': {
          const a = Math.floor(u / 11), b = Math.floor(y / 11);
          const wire = (u % 11 === (dice(a, b, 89) > 0.5 ? 3 : 7) && dice(a, b, 90) > 0.3) || (y % 11 === (dice(b, a, 91) > 0.5 ? 2 : 8) && dice(b, a, 92) > 0.3);
          put(i, wire ? [84, 214, 194] : [32, 42, 52], full * (wire ? 0.95 : 0.84));
          if (wire) shine(i, 0.62 * full, [94, 234, 212]);
          break;
        }
        case 'brood': {
          const n = smooth(u / 9, y / 9, 93) * 0.6 + smooth(u / 4, y / 4, 94) * 0.4;
          const pore = n > 0.72;
          const l = 0.6 + n * 0.7;
          put(i, pore ? [44, 16, 38] : [142 * l, 76 * l, 118 * l], full * 0.8);
          if (pore) shine(i, 0.45, [232, 108, 206]);
          break;
        }
        case 'memorial':
          if (u % 4 === 0 && y % 4 === 0) put(i, [240, 242, 246], full);
          else put(i, [98, 132, 92], full * 0.55);
          break;
      }
    }
  }
}
