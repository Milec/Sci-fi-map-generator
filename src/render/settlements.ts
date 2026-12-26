import { paintMark } from './worldMarks';
import { paintSprawl, paintWork } from './workMarks';
import { SURFACE_H, SURFACE_W, TERRAIN_KEYS, type Place, type SiteKind, type Surface } from '../sim/surface';
import type { RGB } from '../sim/features';
import type { PlanetBiome } from '../types/galaxy';
import { clamp } from '../sim/util';

/**
 * Paints what people have built, and what the land itself has raised: streets, suburbs, fields, ports,
 * pits, ruins, and peaks. The result lies over the terrain of the same world.
 */

/** Pixels of the painted world for each cell of the height map. */
export const DETAIL = 5;
export const PAINT_W = SURFACE_W * DETAIL;
export const PAINT_H = SURFACE_H * DETAIL;
const PER_DEGREE = PAINT_W / 360;

export interface Settlements {
  /** Color and cover of every pixel, four bytes each */
  rgba: Uint8ClampedArray<ArrayBuffer>;
  /** How bright each pixel is at night, and which of `tones` it shines in */
  glow: Uint8Array;
  tone: Uint8Array;
  tones: RGB[];
}

/** A fixed random number in 0..1 for a point. */
export function dice(x: number, y: number, salt: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(salt, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smooth(x: number, y: number, salt: number): number {
  const X = Math.floor(x), Y = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const u = ease(x - X), v = ease(y - Y);
  const top = dice(X, Y, salt) * (1 - u) + dice(X + 1, Y, salt) * u;
  const low = dice(X, Y + 1, salt) * (1 - u) + dice(X + 1, Y + 1, salt) * u;
  return top * (1 - v) + low * v;
}

const LIQUID = new Set(['deep', 'sea', 'seaIce', 'acid', 'lava', 'frost'].map((k) => TERRAIN_KEYS.indexOf(k as never)));
const CITY = TERRAIN_KEYS.indexOf('city');
const GREEN = new Set(['forest', 'grass', 'jungle', 'taiga', 'scrub', 'tundra'].map((k) => TERRAIN_KEYS.indexOf(k as never)));

type Color = [number, number, number];
const FIELDS: Color[] = [[164, 158, 78], [122, 146, 66], [186, 168, 96], [96, 126, 58], [148, 126, 72]];

export function paintSettlements(surface: Surface, biome: PlanetBiome): Settlements {
  const rgba = new Uint8ClampedArray(PAINT_W * PAINT_H * 4);
  const glow = new Uint8Array(PAINT_W * PAINT_H);
  const tone = new Uint8Array(PAINT_W * PAINT_H);
  const tones: RGB[] = [[255, 200, 112]];
  const { height, terrain, development: dev, appearance } = surface;

  const put = (i: number, c: Color, cover: number) => {
    const k = i * 4;
    const under = rgba[k + 3] / 255;
    const all = cover + under * (1 - cover);
    if (all <= 0) return;
    for (let n = 0; n < 3; n++) rgba[k + n] = (c[n] * cover + rgba[k + n] * under * (1 - cover)) / all;
    rgba[k + 3] = all * 255;
  };
  const toneOf = new Map<RGB, number>();
  const shine = (i: number, light: number, color?: RGB) => {
    if (light * 255 <= glow[i]) return;
    glow[i] = clamp(light) * 255;
    let n = 0;
    if (color) {
      n = toneOf.get(color) ?? -1;
      if (n < 0) {
        // Colors are mixed anew for each pixel, so equal ones are found by value
        n = tones.findIndex((t) => Math.abs(t[0] - color[0]) + Math.abs(t[1] - color[1]) + Math.abs(t[2] - color[2]) < 14);
        if (n < 0) n = tones.length < 255 ? tones.push([color[0], color[1], color[2]]) - 1 : 0;
      }
    }
    tone[i] = n;
  };
  /** Height between the cells of the map, so that streets follow the shore closely */
  const ground = (x: number, y: number) => {
    const gx = (x + 0.5) / DETAIL - 0.5, gy = clamp((y + 0.5) / DETAIL - 0.5, 0, SURFACE_H - 1.001);
    const X = Math.floor(gx), Y = Math.floor(gy);
    const u = gx - X, v = gy - Y;
    const a = (X + SURFACE_W) % SURFACE_W, b = (X + 1) % SURFACE_W;
    return (height[Y * SURFACE_W + a] * (1 - u) + height[Y * SURFACE_W + b] * u) * (1 - v) +
      (height[(Y + 1) * SURFACE_W + a] * (1 - u) + height[(Y + 1) * SURFACE_W + b] * u) * v;
  };
  const landAt = (x: number, y: number) => terrain[Math.floor(y / DETAIL) * SURFACE_W + Math.floor(x / DETAIL)];

  /** Visits every pixel within `reach` degrees of a place; dx and dy are true degrees from it */
  const around = (at: { lat: number; lon: number }, reach: number, visit: (i: number, dx: number, dy: number, x: number, y: number) => void) => {
    const cx = (at.lon + 180) * PER_DEGREE, cy = (90 - at.lat) * PER_DEGREE;
    const y0 = Math.max(0, Math.floor(cy - reach * PER_DEGREE)), y1 = Math.min(PAINT_H - 1, Math.ceil(cy + reach * PER_DEGREE));
    for (let y = y0; y <= y1; y++) {
      const cos = Math.max(0.12, Math.cos(((90 - (y + 0.5) / PER_DEGREE) * Math.PI) / 180));
      const half = Math.min(PAINT_W / 2 - 1, Math.ceil((reach * PER_DEGREE) / cos));
      for (let k = -half; k <= half; k++) {
        const x = (Math.floor(cx) + k + PAINT_W) % PAINT_W;
        const dx = ((Math.floor(cx) + k + 0.5 - cx) / PER_DEGREE) * cos, dy = (y + 0.5 - cy) / PER_DEGREE;
        if (dx * dx + dy * dy <= reach * reach) visit(y * PAINT_W + x, dx, dy, x, y);
      }
    }
  };

  /** One pixel of a built-up area; `density` runs from 0 in the last suburbs to 1 downtown */
  const build = (i: number, east: number, south: number, density: number, salt: number, abandoned = false) => {
    // Each quarter has streets that run its own way
    const quarter = dice(Math.floor(east / 6 + smooth(south / 3 + 90, east / 3 + 90, 61) * 0.8), Math.floor(south / 5), salt) * 1.5;
    const c1 = Math.cos(quarter), s1 = Math.sin(quarter);
    const u = Math.round((east * c1 - south * s1) * PER_DEGREE + 9000), v = Math.round((east * s1 + south * c1) * PER_DEGREE + 9000);
    // Blocks of two by two, thinning out at the edge of town
    const block = dice(u >> 1, v >> 1, salt);
    if (block > density * 2.6 + 0.08) return;
    const avenue = density > 0.12 && (u % 11 === 0 || v % 13 === 0);
    const roof = dice(u, v, salt + 1);
    const tone = 104 + roof * 52 + density * 38;
    let c: Color = [tone * 1.02, tone * 0.99, tone * 0.97];
    if (roof > 0.9 && density > 0.35) c = [186, 208, 226];
    else if (roof < 0.1) c = [128, 92, 76];
    else if (roof < 0.17 && density < 0.6) c = [92, 118, 74];
    if (avenue) c = dev > 0.3 ? [84, 83, 88] : [150, 128, 96];
    if (dev < 0.3) c = avenue ? c : [148 + roof * 30, 118 + roof * 24, 82 + roof * 20];
    if (abandoned) c = [c[0] * 0.62, c[1] * 0.6, c[2] * 0.58];
    put(i, c, clamp(0.62 + density * 0.5, 0, 0.97));
    if (!abandoned) shine(i, (avenue ? 0.42 + density * 0.6 : roof > 0.45 ? 0.2 + density * 0.75 : 0.1 + density * 0.3) * (0.25 + dev * 0.85));
  };

  // Light that no people made: glowing woods and seas, and curtains in the sky
  const { shine: aura } = appearance;
  if (aura.flora || aura.sea || aura.poles || aura.sky) {
    const woods = new Set(['forest', 'jungle', 'taiga', 'grass'].map((k) => TERRAIN_KEYS.indexOf(k as never)));
    const [leaf, wave, green, violet]: RGB[] = [[70, 236, 206], [72, 168, 255], [96, 255, 176], [186, 120, 255]];
    for (let y = 0; y < PAINT_H; y++) {
      const lat = 90 - (y + 0.5) / PER_DEGREE;
      const cos = Math.cos((lat * Math.PI) / 180);
      for (let x = 0; x < PAINT_W; x++) {
        const i = y * PAINT_W + x;
        const t = landAt(x, y);
        if (aura.flora && woods.has(t) && dice(x >> 1, y >> 1, 91) > 0.55) shine(i, 0.22 + 0.5 * smooth(x / 40, y / 40, 92), leaf);
        if (aura.sea && LIQUID.has(t)) {
          const w = smooth((x * cos) / 26, y / 9, 93) * smooth(x / 90, y / 60, 94);
          if (w > 0.26) shine(i, (w - 0.2) * 1.5, wave);
        }
        // Folded curtains around each pole, or over the whole sky when the field fails
        const ring = aura.sky ? 0.75 : clamp(1 - Math.abs(Math.abs(lat) - 71 - Math.sin((x / PAINT_W) * 6.283 * 3) * 3) / 6);
        if ((aura.poles || aura.sky) && ring > 0) {
          const fold = smooth(((x / PAINT_W) * 480 + lat * 0.7) % 480, lat / (aura.sky ? 16 : 30) + 20, 95);
          const c = (fold - 0.38) * 1.7 * ring;
          if (c > 0) shine(i, c, dice(x >> 5, 0, 96) > 0.6 ? violet : green);
        }
      }
    }
  }

  // A world-city covers every plain, with a few darker quarters
  if (biome === 'Ecumenopolis') {
    const abandoned = dev === 0;
    for (let y = 0; y < PAINT_H; y++) {
      const cos = Math.cos(((90 - y / PER_DEGREE) * Math.PI) / 180);
      for (let x = 0; x < PAINT_W; x++) {
        if (landAt(x, y) !== CITY || ground(x, y) < 0) continue;
        const east = (x / PER_DEGREE - 180) * cos, south = y / PER_DEGREE;
        build(y * PAINT_W + x, east, south, 0.16 + 0.5 * smooth(east / 3 + 90, south / 3, 5) * smooth(east + 200, south, 6), 3, abandoned);
      }
    }
  }

  const cities = surface.places.filter((p) => p.reach !== undefined && (p.kind === 'city' || p.kind === 'capital'));
  const towns: { at: { lat: number; lon: number }; reach: number }[] = cities.map((c) => ({ at: c, reach: c.reach! }));
  if (dev > 0.3 && biome !== 'Ecumenopolis') {
    // Smaller towns gather around the large cities and along the roads
    cities.forEach((c, k) => {
      for (let n = 0; n < Math.round(c.reach! * 1.7); n++) {
        const turn = dice(k, n, 41) * Math.PI * 2, far = c.reach! * (1.15 + dice(k, n, 42) * 0.95);
        const lat = clamp(c.lat + Math.sin(turn) * far, -80, 80);
        const lon = c.lon + (Math.cos(turn) * far) / Math.cos((lat * Math.PI) / 180);
        towns.push({ at: { lat, lon: ((lon + 540) % 360) - 180 }, reach: 0.4 + c.reach! * 0.13 * dice(k, n, 43) });
      }
    });
    surface.roads.forEach((r, k) => {
      for (let n = 4; n < r.points.length - 4; n += 4) {
        if (dice(k, n, 44) > 0.6) continue;
        const [x, y] = r.points[n];
        towns.push({ at: { lat: 90 - ((y + 0.5) / SURFACE_H) * 180, lon: ((((x + 0.5) / SURFACE_W) * 360 + 720) % 360) - 180 }, reach: 0.35 + dice(k, n, 45) * 0.5 });
      }
    });
  }

  // The one task of a world spreads over its open land
  const { craft } = appearance;
  if (craft && biome !== 'Ecumenopolis') paintSprawl({ put, shine, dice, smooth, ground, landAt }, surface, craft);

  // Fields first, so that no field covers a street
  if (dev > 0.05 && !['garden', 'forge', 'hive', 'nexus', 'brood'].includes(craft?.kind ?? '') && biome !== 'Ecumenopolis') {
    for (const { at, reach } of towns) {
      const wide = reach * (1.35 + surface.farming * 1.6) + 0.5;
      around(at, wide, (i, dx, dy, x, y) => {
        const h = ground(x, y);
        if (h < 0.004 || h > 0.42 || !GREEN.has(landAt(x, y))) return;
        const u = Math.floor((dx * PER_DEGREE + 4000) / 6), v = Math.floor((dy * PER_DEGREE + 4000) / 5);
        const edge = Math.hypot(dx, dy) / wide + smooth(dx * 0.9 + 60, dy * 0.9 + 60, 7) * 0.4;
        if (dice(u, v, 8) < edge * 1.25 - 0.25) return;
        put(i, FIELDS[Math.floor(dice(u, v, 9) * FIELDS.length)], 0.62);
      });
    }
  }

  towns.forEach(({ at, reach }, k) => {
    if (!cities[k] && ground(((at.lon + 180) * PER_DEGREE) % PAINT_W, (90 - at.lat) * PER_DEGREE) < 0) return;
    around(at, reach * 1.3, (i, dx, dy, x, y) => {
      const h = ground(x, y);
      if (h < 0 || LIQUID.has(landAt(x, y))) return;
      // Fingers of growth reach out along easy ground and stop at the hills
      const ragged = smooth((dx / reach) * 3.2 + k * 31, (dy / reach) * 3.2 + 50, 11) * 0.62 + smooth((dx / reach) * 9 + k * 17, (dy / reach) * 9 + 70, 12) * 0.28;
      const density = 1.36 - Math.hypot(dx, dy) / reach - ragged * 0.72 - Math.max(0, h - 0.3) * 1.6;
      if (density > 0.02) build(i, dx, dy, clamp(density), 20 + k);
    });
  });

  // Dry worlds have low ground but no sea, and frozen seas can be walked on
  const solid = biome === 'Barren' || biome === 'BarrenCold' || biome === 'Frozen';
  const firm = (x: number, y: number) => solid || ground(x, y) >= 0;
  const brush = { around, put, shine, firm, dice, smooth, perDegree: PER_DEGREE };
  for (const p of surface.places) if (p.look) paintMark(brush, p);
  for (const p of surface.places) if (!p.look) paintFeature(p);

  function paintFeature(p: Place) {
    const reach = p.reach ?? 1.5;
    const salt = Math.round(p.lat * 91 + p.lon * 57);
    /** Bare, level ground under whatever is built there */
    const clearing = (c: Color, r = reach) => around(p, r, (i, dx, dy, x, y) => {
      if (ground(x, y) >= 0 && Math.hypot(dx, dy) < r * (0.86 + smooth(dx * 2 + 30, dy * 2 + 30, salt) * 0.2)) put(i, c, 0.92);
    });
    switch (p.kind) {
      case 'spaceport': {
        clearing([98, 100, 106]);
        // Round landing pads joined by taxiways
        const pads = [[0, 0, 0.42], [-0.55, -0.4, 0.25], [0.55, -0.4, 0.25], [-0.5, 0.48, 0.25], [0.52, 0.46, 0.25]];
        around(p, reach, (i, dx, dy) => {
          const x = dx / reach, y = dy / reach;
          if (Math.abs(x - y) < 0.05 || Math.abs(x + y) < 0.05) put(i, [58, 60, 68], 1);
          for (const [px, py, r] of pads) {
            const d = Math.hypot(x - px, y - py) / r;
            if (d >= 1) continue;
            put(i, d > 0.8 ? [236, 190, 72] : d > 0.3 ? [150, 156, 166] : [226, 232, 240], 1);
            shine(i, d > 0.8 ? 1 : 0.35);
          }
        });
        break;
      }
      case 'mine': {
        clearing([128, 104, 82]);
        // Terraces that step down to a dark floor
        around(p, reach * 0.82, (i, dx, dy) => {
          const d = Math.hypot(dx, dy * 1.15) / (reach * 0.82) + (smooth(dx * 3 + 40, dy * 3 + 40, salt) - 0.5) * 0.16;
          if (d >= 1) return;
          const step = Math.floor(d * 5);
          const lit = dx + dy > 0 ? 1.16 : 0.84;
          const tone = (46 + step * 24) * lit;
          put(i, d * 5 - step < 0.24 ? [tone * 0.5, tone * 0.42, tone * 0.36] : [tone * 1.12, tone * 0.88, tone * 0.66], 1);
          if (dice(Math.round(dx * 9), Math.round(dy * 9), salt) > 0.95) shine(i, 0.8);
        });
        break;
      }
      case 'power':
        around(p, reach * 1.2, (i, dx, dy, x, y) => {
          if (ground(x, y) < 0 || Math.abs(dx) > reach * 0.95 || Math.abs(dy) > reach * 0.72) return;
          const u = Math.floor((dx + 40) * PER_DEGREE), v = Math.floor((dy + 40) * PER_DEGREE);
          if (dice(Math.floor(u / 7), Math.floor(v / 5), salt) < 0.1) return;
          const gap = u % 7 === 0 || v % 5 === 0;
          put(i, gap ? [148, 140, 122] : (u + v) % 4 === 0 ? [96, 140, 204] : [34, 58, 112], 1);
          if (gap && u % 7 === 0 && v % 5 === 0) shine(i, 0.5);
        });
        break;
      case 'lab':
        clearing([150, 158, 158]);
        // White domes around a large one
        around(p, reach, (i, dx, dy) => {
          for (let k = 0; k < 6; k++) {
            const [cx, cy, r] = k === 0 ? [0, 0, 0.36] : [Math.cos(k * 1.257) * 0.64, Math.sin(k * 1.257) * 0.64, 0.19];
            const x = dx / reach - cx, y = dy / reach - cy;
            if (Math.hypot(x, y) > r) continue;
            const l = 0.86 - ((x + y) / r) * 0.24;
            put(i, [232 * l, 240 * l, 246 * l], 1);
            shine(i, 0.55);
          }
        });
        break;
      case 'base':
        // A walled star with barracks inside
        around(p, reach, (i, dx, dy, x, y) => {
          if (ground(x, y) < 0) return;
          const edge = reach * (0.72 + 0.26 * Math.cos(Math.atan2(dy, dx) * 6));
          const d = Math.hypot(dx, dy);
          if (d > edge) return;
          const u = Math.floor((dx + 40) * PER_DEGREE), v = Math.floor((dy + 40) * PER_DEGREE);
          const wall = d > edge - 0.24;
          put(i, wall ? [58, 62, 60] : u % 6 < 3 && v % 4 < 2 ? [82, 92, 74] : [142, 136, 116], 1);
          if (wall && dice(u, v, salt) > 0.6) shine(i, 0.75);
        });
        break;
      case 'ruin':
        // Rings of broken walls, with the plan of the old streets showing through
        around(p, 2.4, (i, dx, dy, x, y) => {
          if (ground(x, y) < 0) return;
          const d = Math.hypot(dx, dy) / 2.4;
          const a = Math.atan2(dy, dx);
          if (dice(Math.round(dx * 7), Math.round(dy * 7), salt) > 1.35 - d) return;
          put(i, [92, 84, 88], 0.55 * (1.1 - d));
          const ring = [0.3, 0.6, 0.9].some((r) => Math.abs(d - r) < 0.045);
          const spoke = Math.abs(((a / Math.PI) * 4 + 8) % 1 - 0.5) < 0.05 / Math.max(0.2, d) && d > 0.3 && d < 0.9;
          const standing = smooth(a * 3 + 20, d * 5 + salt, 13) > 0.36;
          if ((ring || spoke) && standing) put(i, dx + dy > 0 ? [150, 138, 152] : [204, 192, 206], 0.95);
          // Something still runs under the oldest ruins, but not under a town that was merely left
          if (d < 0.1 && p.city === undefined) {
            put(i, [170, 128, 236], 1);
            shine(i, 0.7);
          }
        });
        break;
      case 'mountain': {
        const hot = biome === 'Molten' || biome === 'Shattered';
        const snow = !hot && biome !== 'Toxic' && biome !== 'Barren' && biome !== 'Desert' && biome !== 'Arid';
        around(p, 1.9, (i, dx, dy, x, y) => {
          if (ground(x, y) < 0) return;
          const a = Math.atan2(dy, dx);
          // Ridges run down from the top, lit from the north-west
          const ridge = Math.sin(a * 7 + smooth(dx * 2 + 20, dy * 2 + 20, salt) * 5);
          const d = Math.hypot(dx, dy) / (1.75 + ridge * 0.1);
          if (d >= 1) return;
          const lit = clamp(0.82 - ((dx + dy) / 1.9) * 0.42 + ridge * 0.16, 0.36, 1.3);
          const cap = snow && d < 0.42 + ridge * 0.1;
          const c: Color = hot ? (d < 0.17 || (ridge > 0.93 && d < 0.8) ? [255, 150, 48] : [88, 58, 54]) : cap ? [238, 243, 248] : [134, 118, 102];
          const own = hot && c[0] === 255 ? 1 : lit;
          put(i, [c[0] * own, c[1] * own, c[2] * own], clamp((1 - d) * 3.2));
          if (hot && c[0] === 255) shine(i, 1);
        });
        break;
      }
      default:
        paintWork(brush, p, p.kind as SiteKind);
    }
  }
  return { rgba, glow, tone, tones };
}
