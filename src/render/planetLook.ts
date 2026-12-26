import { appearanceOf, elevatorLon } from '../sim/features';
import { PRNG } from '../sim/prng';
import { buildSurface, makeNoise, SURFACE_H, SURFACE_W } from '../sim/surface';
import type { Moon, Planet } from '../types/galaxy';
import { DETAIL, PAINT_W, paintSettlements } from './settlements';
import { colorCells } from './surfacePaint';

/** How a planet looks from orbit: its real surface, with clouds, wrapped around a lit ball. */

export interface LookLevel {
  width: number;
  height: number;
  /** Red, green, and blue in the low bytes */
  pixels: Uint32Array<ArrayBuffer>;
  /** City lights and lava, seen on the night side; packed like the pixels */
  glow: Uint32Array<ArrayBuffer>;
  clouds: Uint8Array<ArrayBuffer>;
}
export interface PlanetLook {
  /** Each half as large as the one before, so that small planets do not flicker as they turn */
  levels: LookLevel[];
  cloudColor: [number, number, number];
  /** Color of the air at the edge, or null where there is none */
  air: [number, number, number] | null;
}

type Color = [number, number, number];
const SMALLEST = 60;

function halve(l: LookLevel): LookLevel {
  const width = l.width / 2, height = l.height / 2;
  const out: LookLevel = { width, height, pixels: new Uint32Array(width * height), glow: new Uint32Array(width * height), clouds: new Uint8Array(width * height) };
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const a = y * 2 * l.width + x * 2;
      let r = 2, g = 2, b = 2, gr = 0, gg = 0, gb = 0, cloud = 0;
      for (const j of [a, a + 1, a + l.width, a + l.width + 1]) {
        r += l.pixels[j] & 255;
        g += (l.pixels[j] >> 8) & 255;
        b += (l.pixels[j] >> 16) & 255;
        gr += l.glow[j] & 255;
        gg += (l.glow[j] >> 8) & 255;
        gb += (l.glow[j] >> 16) & 255;
        cloud += l.clouds[j];
      }
      out.pixels[i] = (r >> 2) | ((g >> 2) << 8) | ((b >> 2) << 16);
      out.glow[i] = (gr >> 2) | ((gg >> 2) << 8) | ((gb >> 2) << 16);
      out.clouds[i] = cloud >> 2;
    }
  }
  return out;
}
function withLevels(full: LookLevel): LookLevel[] {
  const levels = [full];
  while (levels[levels.length - 1].width / 2 >= SMALLEST) levels.push(halve(levels[levels.length - 1]));
  return levels;
}

function airOf(p: Planet): Color | null {
  if (p.biome === 'Molten') return [255, 132, 70];
  if (p.biome === 'GasGiant') return [255, 214, 160];
  if (p.biome === 'IceGiant') return [150, 226, 246];
  if (p.atmosphere === 'None') return null;
  return p.atmosphere === 'Toxic' ? [206, 220, 100] : [122, 186, 255];
}

/** Calls `visit` for each pixel of a map of the world with the point it stands for on a ball. */
function overBall(width: number, height: number, visit: (i: number, x: number, y: number, z: number) => void) {
  for (let py = 0, i = 0; py < height; py++) {
    const la = (0.5 - (py + 0.5) / height) * Math.PI;
    for (let px = 0; px < width; px++, i++) {
      const lo = ((px + 0.5) / width) * Math.PI * 2;
      visit(i, Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la));
    }
  }
}

/** The true look of a planet. It takes most of a second, so it is worked out away from the page. */
export function lookOf(planet: Planet): PlanetLook {
  const surface = buildSurface(planet);
  const { paint, light } = colorCells(surface, 'terrain');
  const built = paintSettlements(surface, planet.biome);
  const [width, height] = [SURFACE_W, SURFACE_H];
  const full: LookLevel = { width, height, pixels: new Uint32Array(width * height), glow: new Uint32Array(width * height), clouds: new Uint8Array(width * height) };
  const c = [0, 0, 0];
  for (let i = 0; i < width * height; i++) {
    for (let n = 0; n < 3; n++) c[n] = Math.min(255, paint[i * 3 + n] * light[i]);
    // Streets are much finer than this, so each cell takes their average
    const corner = Math.floor(i / width) * DETAIL * PAINT_W + (i % width) * DETAIL;
    const sum = [0, 0, 0];
    const lights = [0, 0, 0];
    let cover = 0;
    for (let y = 0; y < DETAIL; y++) {
      for (let x = 0; x < DETAIL; x++) {
        const j = corner + y * PAINT_W + x;
        const a = built.rgba[j * 4 + 3];
        cover += a;
        if (built.glow[j]) {
          const tone = built.tones[built.tone[j]];
          for (let n = 0; n < 3; n++) lights[n] += tone[n] * built.glow[j];
        }
        for (let n = 0; n < 3; n++) sum[n] += built.rgba[j * 4 + n] * a;
      }
    }
    if (cover > 0) {
      const share = cover / (255 * DETAIL * DETAIL);
      for (let n = 0; n < 3; n++) c[n] = c[n] * (1 - share) + (sum[n] / cover) * share;
    }
    full.pixels[i] = c[0] | (c[1] << 8) | (c[2] << 16);
    const [lr, lg, lb] = lights.map((v) => Math.min(255, (v / 255 / DETAIL ** 2) * 1.5));
    full.glow[i] = lr | (lg << 8) | (lb << 16);
  }
  if (planet.biome === 'Molten' || planet.biome === 'Shattered') {
    for (let i = 0; i < full.glow.length; i++) if (surface.height[i] < 0) full.glow[i] = 100 | (76 << 8) | (36 << 16);
  }

  const thick = planet.atmosphere === 'None' || planet.atmosphere === 'Trace' || planet.atmosphere === 'HydrogenHelium' ? 0
    : planet.atmosphere === 'Toxic' ? 0.62
    : 0.16 + planet.hydrospherePct * 0.0038 + (planet.atmosphere === 'Dense' ? 0.14 : 0) + (surface.appearance.misty ? 0.24 : 0);
  if (thick > 0) {
    const noise = makeNoise(new PRNG(`${planet.id}|clouds`));
    overBall(width, height, (i, x, y, z) => {
      const bend = noise(x * 1.6 + 9, y * 1.6, z * 2.4, 2) * 0.7;
      const n = noise(x * 2.3 + bend, y * 2.3 - bend, z * 4.6 + bend, 5);
      const c = Math.max(0, Math.min(1, (n - (0.5 - thick)) / 0.42));
      full.clouds[i] = c * c * (3 - 2 * c) * 225;
    });
  }
  const { haze } = surface.appearance;
  const tinted = (color: Color, by: number): Color => (haze ? [0, 1, 2].map((n) => color[n] + (haze[n] - color[n]) * Math.min(1, haze[3] * by)) as Color : color);
  const air = airOf(planet);
  return { levels: withLevels(full), cloudColor: tinted(planet.atmosphere === 'Toxic' ? [214, 212, 134] : [255, 255, 255], 1.7), air: air && tinted(air, 2.4) };
}

const parse = (hex: string): Color => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** Mottled ground in two colors, quick enough to make at once. */
function mottled(seed: string, low: Color, high: Color, stretch: number, air: Color | null): PlanetLook {
  const noise = makeNoise(new PRNG(seed));
  const [width, height] = [120, 60];
  const full: LookLevel = { width, height, pixels: new Uint32Array(width * height), glow: new Uint32Array(width * height), clouds: new Uint8Array(width * height) };
  overBall(width, height, (i, x, y, z) => {
    const t = Math.max(0, Math.min(1, 0.5 + noise(x * 2, y * 2, z * 2 * stretch, 4) * 1.1));
    const c = low.map((v, n) => v + (high[n] - v) * t);
    full.pixels[i] = c[0] | (c[1] << 8) | (c[2] << 16);
  });
  return { levels: withLevels(full), cloudColor: [255, 255, 255], air };
}

/** A stand-in for the moments before the true look is ready. */
export const quickLook = (planet: Planet, palette: { fill: string; shade: string }): PlanetLook =>
  mottled(planet.id, parse(palette.shade), parse(palette.fill), planet.biome === 'GasGiant' || planet.biome === 'IceGiant' ? 6 : 1, airOf(planet));

const MOONS: Record<Moon['biome'], [Color, Color]> = {
  Barren: [[84, 82, 84], [190, 186, 180]],
  Ice: [[120, 160, 186], [236, 246, 252]],
  Volcanic: [[52, 34, 32], [240, 126, 52]],
  Oceanic: [[24, 82, 134], [96, 158, 140]],
  Toxic: [[92, 98, 34], [206, 200, 110]],
};
const moons = new Map<string, PlanetLook>();
export function moonLook(biome: Moon['biome']): PlanetLook {
  let look = moons.get(biome);
  if (!look) moons.set(biome, (look = mottled(`moon-${biome}`, ...MOONS[biome], 1, null)));
  return look;
}

interface Rays {
  /** The way each pixel faces, as x, y, z */
  face: Float32Array;
  /** Where it falls on the map of the world, from 0 to 1 */
  lat: Float32Array;
  lon: Float32Array;
  image: ImageData;
  canvas: HTMLCanvasElement;
}
const balls = new Map<string, Rays>();

function raysFor(size: number, tilt: number): Rays {
  const key = `${size}|${tilt.toFixed(2)}`;
  const known = balls.get(key);
  if (known) return known;
  // Turning the view makes many of these, and only the latest are of use
  if (balls.size > 40) balls.clear();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const face = new Float32Array(size * size * 3), lat = new Float32Array(size * size), lon = new Float32Array(size * size);
  const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
  for (let j = 0, i = 0; j < size; j++) {
    for (let k = 0; k < size; k++, i++) {
      let x = ((k + 0.5) / size) * 2 - 1, y = 1 - ((j + 0.5) / size) * 2;
      const d = Math.hypot(x, y);
      if (d > 1) [x, y] = [x / d, y / d];
      const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      face.set([x, y, z], i * 3);
      lat[i] = 0.5 - Math.asin(Math.max(-1, Math.min(1, y * ct + z * st))) / Math.PI;
      lon[i] = Math.atan2(x, z * ct - y * st) / (2 * Math.PI) + 3;
    }
  }
  const rays = { face, lat, lon, canvas, image: new ImageData(size, size) };
  balls.set(key, rays);
  return rays;
}

export interface BallView {
  x: number;
  y: number;
  radius: number;
  /** Toward the star, on the screen and out of it; any length */
  sun: [x: number, y: number, z: number];
  /** How far the view looks down on the north pole, in radians */
  tilt: number;
  /** Turns of the planet, and of its clouds */
  turn: number;
  /** Lean of the axis, in radians */
  lean: number;
  alpha?: number;
}

/** Draws a planet as a ball lit by its star, with its cities shining on the dark side. */
export function drawBall(ctx: CanvasRenderingContext2D, look: PlanetLook, v: BallView, dpr: number) {
  const far = v.radius * 1.3;
  if (v.x < -far || v.y < -far || v.x > ctx.canvas.width / dpr + far || v.y > ctx.canvas.height / dpr + far) return;
  const size = Math.max(8, Math.min(440, Math.ceil((v.radius * 2 * dpr) / 4) * 4));
  const { face, lat, lon, image, canvas } = raysFor(size, v.tilt);
  const level = look.levels.reduce((best, l) => (l.width >= size * 2.4 ? l : best), look.levels[0]);
  const { width, height, pixels, glow, clouds } = level;
  // The ball is drawn leaning, so the star leans the other way
  const [cl, sl] = [Math.cos(v.lean), Math.sin(v.lean)];
  const long = Math.hypot(...v.sun) || 1;
  const sx = (v.sun[0] * cl + v.sun[1] * sl) / long, sy = -(v.sun[1] * cl - v.sun[0] * sl) / long, sz = v.sun[2] / long;
  const data = image.data;
  const [ar, ag, ab] = look.air ?? [0, 0, 0];
  const [cr, cg, cb] = look.cloudColor;
  const spin = v.turn - Math.floor(v.turn), drift = v.turn * 1.22 - Math.floor(v.turn * 1.22);
  for (let i = 0, k = 0, n = 0; i < lat.length; i++, k += 4, n += 3) {
    const fx = face[n], fy = face[n + 1], fz = face[n + 2];
    const px = ((i % size) + 0.5) / size * 2 - 1, py = (Math.floor(i / size) + 0.5) / size * 2 - 1;
    const edge = (1 - Math.sqrt(px * px + py * py)) * size * 0.5 + 0.5;
    if (edge <= 0) {
      data[k + 3] = 0;
      continue;
    }
    const row = Math.min(height - 1, Math.floor(lat[i] * height)) * width;
    const u = lon[i] + spin, w = lon[i] + drift;
    const at = row + Math.floor((u - Math.floor(u)) * width);
    const c = pixels[at];
    let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    const cloud = clouds[row + Math.floor((w - Math.floor(w)) * width)] / 255;
    if (cloud > 0) {
      r += (cr - r) * cloud;
      g += (cg - g) * cloud;
      b += (cb - b) * cloud;
    }
    const sun = fx * sx + fy * sy + fz * sz;
    const day = Math.max(0, Math.min(1, (sun + 0.14) * 1.12));
    const lit = 0.09 + day * 1.02;
    const rim = look.air ? (1 - fz) ** 3 * (0.12 + day) * 0.75 : 0;
    const dark = glow[at] ? Math.max(0, 1 - day * 3) * (1 - cloud * 0.7) : 0;
    data[k] = r * lit + ar * rim + (glow[at] & 255) * dark;
    data[k + 1] = g * lit + ag * rim + ((glow[at] >> 8) & 255) * dark;
    data[k + 2] = b * lit + ab * rim + ((glow[at] >> 16) & 255) * dark;
    data[k + 3] = Math.min(1, edge) * 255;
  }
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.globalAlpha = v.alpha ?? 1;
  if (look.air) {
    // Air glows past the edge on the side that faces the star
    const flat = Math.hypot(v.sun[0], v.sun[1]) || 1;
    const [ox, oy] = [(v.sun[0] / flat) * v.radius * 0.07, (v.sun[1] / flat) * v.radius * 0.07];
    const halo = ctx.createRadialGradient(ox, oy, v.radius * 0.94, ox, oy, v.radius * 1.14);
    halo.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.5)`);
    halo.addColorStop(1, `rgba(${ar}, ${ag}, ${ab}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, v.radius * 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.rotate(v.lean);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, -v.radius, -v.radius, v.radius * 2, v.radius * 2);
  ctx.restore();
}

/** Half of a planet's rings: the far half goes behind the planet, the near half in front. */
export function drawRings(ctx: CanvasRenderingContext2D, planet: Planet, v: BallView, near: boolean) {
  const rng = new PRNG(`${planet.id}|rings`);
  const icy = planet.biome === 'IceGiant' || planet.biome === 'Frozen' || planet.biome === 'BarrenCold';
  const [r, g, b] = icy ? [186, 232, 242] : [232, 208, 160];
  const inner = rng.range(1.3, 1.45), outer = inner + rng.range(0.5, 0.95);
  const gap = rng.range(0.5, 0.8);
  const many = Math.max(5, Math.min(26, Math.round((outer - inner) * v.radius * 0.6)));
  const step = (outer - inner) / many;
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(v.lean);
  ctx.lineWidth = step * v.radius * 1.12;
  for (let k = 0; k < many; k++) {
    const t = (k + 0.5) / many;
    const density = 0.3 + 0.6 * rng.next();
    if (Math.abs(t - gap) < 0.055) continue;
    const tone = 0.72 + density * 0.32;
    ctx.strokeStyle = `rgba(${r * tone}, ${g * tone}, ${b * tone}, ${density * 0.85})`;
    const reach = (inner + t * (outer - inner)) * v.radius;
    ctx.beginPath();
    ctx.ellipse(0, 0, reach, reach * Math.sin(v.tilt), 0, near ? 0 : Math.PI, near ? Math.PI : Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** What hangs around a planet besides its moons: old rings, cables, mirrors, and rubble. The far half goes behind it. */
export function drawOrbiters(ctx: CanvasRenderingContext2D, planet: Planet, v: BallView, near: boolean) {
  const { orbit } = appearanceOf(planet);
  if (!orbit.length) return;
  const rng = new PRNG(`${planet.id}|orbiters`);
  const flat = Math.sin(v.tilt);
  const from = near ? 0 : Math.PI;
  /** A point above the equator, and whether it is on the side asked for */
  const at = (turn: number, far: number) => {
    const a = turn * Math.PI * 2;
    return { x: Math.sin(a) * far * v.radius, y: Math.cos(a) * far * v.radius * flat, here: Math.cos(a) >= 0 === near };
  };
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(v.lean);
  for (const kind of orbit) {
    if (kind === 'ring') {
      const far = 1.34 * v.radius;
      ctx.lineCap = 'butt';
      for (const [wide, color] of [[0.085, '#2c313d'], [0.05, '#8c95a8'], [0.018, '#dfe7f5']] as const) {
        ctx.lineWidth = Math.max(0.7, wide * v.radius);
        ctx.strokeStyle = color;
        // Some of the segments fell long ago
        for (let k = 0; k < 24; k++) {
          if (k % 11 === 4) continue;
          const a = ((((0.25 - k / 24 + v.turn * 0.4) % 1) + 1) % 1) * Math.PI * 2;
          const [lo, hi] = [Math.max(from, a), Math.min(from + Math.PI, a + 0.25)];
          if (hi <= lo) continue;
          ctx.beginPath();
          // Seen from below, the near half is the upper one
          ctx.ellipse(0, 0, far, far * Math.abs(flat), 0, flat < 0 ? -hi : lo, flat < 0 ? -lo : hi);
          ctx.stroke();
        }
      }
      for (let k = 0; k < 24; k += 2) {
        const p = at(k / 24 - v.turn * 0.4, 1.34);
        if (!p.here || k % 11 === 4) continue;
        ctx.fillStyle = '#7fe3ff';
        ctx.fillRect(p.x - 0.6, p.y - 0.6, Math.max(1, v.radius * 0.022), Math.max(1, v.radius * 0.022));
      }
    } else if (kind === 'elevator') {
      const turn = 0.5 + elevatorLon(planet.id) / 360 - v.turn;
      const foot = at(turn, 0.985), top = at(turn, 1.72);
      if (!foot.here) continue;
      ctx.strokeStyle = 'rgba(214, 236, 255, 0.85)';
      ctx.lineWidth = Math.max(0.7, v.radius * 0.014);
      ctx.beginPath();
      ctx.moveTo(foot.x, foot.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      ctx.fillStyle = '#eef6ff';
      ctx.beginPath();
      ctx.arc(top.x, top.y, Math.max(1.2, v.radius * 0.045), 0, Math.PI * 2);
      ctx.arc((foot.x + top.x) / 2, (foot.y + top.y) / 2, Math.max(0.8, v.radius * 0.022), 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'docks') {
      // Open slips strung along two thin rails, with a hull in most of them
      const far = 1.27 * v.radius;
      ctx.strokeStyle = 'rgba(150, 176, 206, 0.8)';
      ctx.lineWidth = Math.max(0.5, v.radius * 0.01);
      for (const r of [far * 0.985, far * 1.035]) {
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * Math.abs(flat), 0, flat < 0 === near ? Math.PI : 0, flat < 0 === near ? Math.PI * 2 : Math.PI);
        ctx.stroke();
      }
      for (let k = 0; k < 22; k++) {
        const p = at(k / 22 - v.turn * 0.55, 1.283);
        if (!p.here) continue;
        const s = Math.max(1, v.radius * 0.045);
        ctx.fillStyle = '#3d4a5e';
        ctx.fillRect(p.x - s, p.y - s * 0.75, s * 2, s * 1.5);
        if (k % 4 !== 1) {
          ctx.fillStyle = '#e4edf8';
          ctx.fillRect(p.x - s * 0.7, p.y - s * 0.26, s * 1.4, s * 0.52);
        }
        ctx.fillStyle = k % 2 ? '#8fd0ff' : '#ffd38a';
        ctx.fillRect(p.x - s, p.y - s * 0.75, Math.max(0.7, s * 0.3), Math.max(0.7, s * 0.3));
      }
    } else if (kind === 'mirrors') {
      for (let k = 0; k < 6; k++) {
        const p = at(k / 6 - v.turn * 0.7, 1.46);
        if (!p.here) continue;
        const s = Math.max(1.6, v.radius * 0.085);
        ctx.fillStyle = k % 3 === 0 ? '#fff7d6' : '#cfe4f2';
        ctx.beginPath();
        for (let c = 0; c < 6; c++) ctx.lineTo(p.x + Math.cos(c * 1.047) * s, p.y + Math.sin(c * 1.047) * s * 0.6);
        ctx.fill();
      }
    } else {
      // Pieces of a moon, strung out along the path that it used to follow
      for (let k = 0; k < 54; k++) {
        const big = rng.next() ** 3;
        const p = at(rng.next() ** 1.6 * 0.8 - v.turn * 0.6, 1.5 + rng.range(-0.09, 0.09));
        const y = p.y + rng.range(-0.05, 0.05) * v.radius;
        const s = Math.max(0.5, (0.012 + big * 0.075) * v.radius);
        const tone = rng.int(120, 190);
        if (!p.here) continue;
        ctx.fillStyle = `rgb(${tone}, ${tone - 8}, ${tone - 18})`;
        ctx.beginPath();
        for (let c = 0; c < 6; c++) ctx.lineTo(p.x + Math.cos(c * 1.05 + k) * s * (0.7 + ((k * c) % 4) * 0.12), y + Math.sin(c * 1.05 + k) * s * 0.8);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/** Keeps the day side of a world that does not turn toward its star. */
export function lockedTurn(planet: Planet, v: BallView): number {
  if (planet.motion ? planet.motion.dayHours !== null : !planet.character?.features.includes('tidalLock')) return v.turn;
  const [ct, st] = [Math.cos(v.tilt), Math.sin(v.tilt)];
  const [cl, sl] = [Math.cos(v.lean), Math.sin(v.lean)];
  const x = v.sun[0] * cl + v.sun[1] * sl, y = -(v.sun[1] * cl - v.sun[0] * sl), z = v.sun[2];
  return 0.5 - Math.atan2(x, z * ct - y * st) / (2 * Math.PI);
}
