import { SURFACE_H as H, SURFACE_W as W, TERRAIN_KEYS, TERRAINS, type Place, type Surface, type Terrain } from '../sim/surface';
import type { PlanetBiome } from '../types/galaxy';
import { DETAIL, dice, PAINT_H, PAINT_W, paintSettlements } from './settlements';
import { formatPeople } from '../components/format';

/** Draws the surface of a world, as a flat map or as a globe. */

export type SurfaceLayer = 'terrain' | 'heat' | 'height' | 'lights';
export interface SurfaceView {
  /** The place in the middle, in degrees */
  lat: number;
  lon: number;
  zoom: number;
}
/** A picture of the whole world, with longitude across and latitude down. */
export interface SurfaceTexture {
  canvas: HTMLCanvasElement;
  /** Full size, and half size for a globe seen from afar, where fine streets would flicker */
  levels: TextureLevel[];
  /** Already a night view, so the globe adds no lights of its own */
  night: boolean;
}
interface TextureLevel {
  width: number;
  height: number;
  pixels: Uint32Array;
  /** Light that shows in the dark: red, green, and blue in the low bytes */
  glow: Uint32Array;
}
export interface DrawnPlace {
  place: Place;
  x: number;
  y: number;
}

const TEX_W = PAINT_W;
const TEX_H = PAINT_H;
const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const WET = new Set(TERRAIN_KEYS.flatMap((k, i) => (['deep', 'sea', 'acid', 'lava'].includes(k) ? [i] : [])));
const CLOUDS = new Map(TERRAIN_KEYS.flatMap((k, i) => (k.endsWith('and') || k.endsWith('one') || k.endsWith('Band') || k.endsWith('Zone') ? [[i, k.startsWith('cool')] as const] : [])));

export const HEAT_STOPS: [number, string][] = [[0, '#2c2a6b'], [0.2, '#3b6fc4'], [0.4, '#8cc7e8'], [0.55, '#e9efcf'], [0.7, '#f0c25a'], [0.85, '#dd6a35'], [1, '#8e1f2b']];

/** The coldest and warmest spots of a world. Colors run between them, so that each world shows its own pattern. */
export function heatRange({ heat }: Surface): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const t of heat) {
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  return [Math.round(lo), Math.round(hi)];
}
const HEIGHT_STOPS: [number, string][] = [[-1, '#0d2647'], [-0.3, '#1f5c8c'], [-0.001, '#7fb7cf'], [0, '#3f6b46'], [0.2, '#8a9a55'], [0.45, '#b08b56'], [0.75, '#8d7466'], [1, '#f4f1ee']];

function ramp(stops: [number, string][], v: number): number[] {
  if (v <= stops[0][0]) return rgb(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (v > stops[i][0]) continue;
    const t = (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
    const a = rgb(stops[i - 1][1]), b = rgb(stops[i][1]);
    return a.map((c, k) => c + (b[k] - c) * t);
  }
  return rgb(stops[stops.length - 1][1]);
}

const newCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** Runs a line through points on the height map, on both sides of the map's edge where it crosses. */
function trace(ctx: CanvasRenderingContext2D, points: [number, number][]) {
  const xs = points.map((p) => p[0]);
  const lo = Math.min(...xs), hi = Math.max(...xs);
  for (const turn of [-W, 0, W]) {
    if (hi + turn < 0 || lo + turn > W) continue;
    const at = ([x, y]: [number, number]) => [(x + 0.5 + turn) * DETAIL, (y + 0.5) * DETAIL] as const;
    ctx.beginPath();
    points.forEach((p, k) => {
      const [x, y] = at(p);
      if (k === 0) return ctx.moveTo(x, y);
      // Curving through the midpoints hides the steps of the grid
      const [ox, oy] = at(points[k - 1]);
      ctx.quadraticCurveTo(ox, oy, (x + ox) / 2, (y + oy) / 2);
    });
    ctx.stroke();
  }
}

/** What people built, kept for as long as its surface is in use, since every layer shows it. */
const built = new WeakMap<Surface, { day: HTMLCanvasElement; night: HTMLCanvasElement }>();

function paintBuilt(surface: Surface, biome: PlanetBiome) {
  let made = built.get(surface);
  if (made) return made;
  const { rgba, glow, tone, tones } = paintSettlements(surface, biome);
  const day = newCanvas(TEX_W, TEX_H);
  day.getContext('2d')!.putImageData(new ImageData(rgba, TEX_W, TEX_H), 0, 0);
  // Warm light, stored as the cover of an amber layer
  const light = new Uint8ClampedArray(TEX_W * TEX_H * 4);
  for (let i = 0; i < glow.length; i++) {
    if (!glow[i]) continue;
    if (tone[i]) light.set(tones[tone[i]], i * 4);
    else light.set([255, 190 + glow[i] * 0.2, 90 + glow[i] * 0.42], i * 4);
    light[i * 4 + 3] = glow[i];
  }
  const night = newCanvas(TEX_W, TEX_H);
  const nctx = night.getContext('2d')!;
  nctx.putImageData(new ImageData(light, TEX_W, TEX_H), 0, 0);
  if (surface.development > 0.3) {
    nctx.lineCap = nctx.lineJoin = 'round';
    nctx.globalCompositeOperation = 'destination-over';
    for (const r of surface.roads) {
      nctx.lineWidth = r.main ? 1.5 : 1;
      nctx.strokeStyle = `rgba(255, 196, 110, ${(r.main ? 0.62 : 0.4) * surface.development})`;
      trace(nctx, r.points);
    }
  }
  made = { day, night };
  built.set(surface, made);
  return made;
}

const PLANTS: Partial<Record<Terrain, number>> = { jungle: 0.72, forest: 0.88, taiga: 0.8, grass: 1.22, scrub: 1.35, tundra: 1.2 };
/** The color of a kind of land on this world, whose plants, water, and air may have colors of their own. */
export function terrainColor(surface: Pick<Surface, 'appearance'>, terrain: Terrain): number[] {
  const { flora, sea, haze } = surface.appearance;
  let c = rgb(TERRAINS[terrain].color);
  const plant = PLANTS[terrain];
  if (flora && plant) {
    const share = terrain === 'scrub' || terrain === 'tundra' ? 0.45 : 0.9;
    c = c.map((v, n) => v * (1 - share) + Math.min(255, flora[n] * plant) * share);
  }
  if (sea && (terrain === 'sea' || terrain === 'deep')) c = sea.map((v) => v * (terrain === 'sea' ? 1.12 : 0.62));
  if (haze) c = c.map((v, n) => v * (1 - haze[3]) + haze[n] * haze[3]);
  return c;
}

/** The color of each cell of the height map, and how bright the light from the north-west makes it. */
export function colorCells(surface: Surface, layer: SurfaceLayer): { paint: Uint8ClampedArray; light: Float32Array } {
  const { height, terrain, heat } = surface;
  const [cold, warm] = heatRange(surface);
  const colors = TERRAIN_KEYS.map((k) => terrainColor(surface, k));
  const { haze } = surface.appearance;
  const paint = new Uint8ClampedArray(W * H * 3);
  const light = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const squeeze = Math.cos(((y + 0.5) / H - 0.5) * Math.PI);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = terrain[i];
      const cool = CLOUDS.get(t);
      let c = layer === 'heat' ? ramp(HEAT_STOPS, (heat[i] - cold) / Math.max(1, warm - cold)) : layer === 'height' ? ramp(HEIGHT_STOPS, height[i]) : colors[t];
      if (layer === 'terrain' && cool !== undefined) {
        // Cloud belts fade into each other
        const [dark, bright] = cool ? [TERRAINS.coolBand, TERRAINS.coolZone] : [TERRAINS.band, TERRAINS.zone];
        c = ramp([[-0.7, dark.color], [0.7, bright.color]], height[i]);
        if (haze) c = c.map((v, n) => v * (1 - haze[3]) + haze[n] * haze[3]);
      }
      paint.set(c, i * 3);
      const west = height[y * W + (x + W - 1) % W];
      const north = height[y > 0 ? i - W : i];
      const slope = (height[i] - west) * squeeze + (height[i] - north);
      const depth = WET.has(t) ? 0.6 : cool !== undefined ? 0 : 3.4;
      light[i] = 1 + Math.max(-0.38, Math.min(0.3, slope * depth)) * (layer === 'terrain' || layer === 'lights' ? 1 : 0.5);
    }
  }
  return { paint, light };
}

export function paintSurface(surface: Surface, layer: SurfaceLayer, biome: PlanetBiome): SurfaceTexture {
  const { height } = surface;
  const { paint, light } = colorCells(surface, layer);

  // Painted finer than the height map: coasts follow the height between cells, and the edges of
  // forests and deserts wander, so that no squares show up close
  const fine = 3;
  const small = newCanvas(W * fine, H * fine);
  const sctx = small.getContext('2d')!;
  const image = sctx.createImageData(small.width, small.height);
  const crisp = layer === 'terrain' || layer === 'lights';
  for (let py = 0, k = 0; py < small.height; py++) {
    const gy = Math.max(0, Math.min(H - 1.001, (py + 0.5) / fine - 0.5));
    const Y = Math.floor(gy), v = gy - Y;
    for (let px = 0; px < small.width; px++, k += 4) {
      const gx = (px + 0.5) / fine - 0.5 + W;
      const X = Math.floor(gx), u = gx - X;
      const a = Y * W + X % W, b = Y * W + (X + 1) % W, c = a + W, d = b + W;
      const mix = (of: Float32Array) => (of[a] * (1 - u) + of[b] * u) * (1 - v) + (of[c] * (1 - u) + of[d] * u) * v;
      const l = mix(light);
      if (!crisp) {
        for (let n = 0; n < 3; n++) {
          image.data[k + n] = l * ((paint[a * 3 + n] * (1 - u) + paint[b * 3 + n] * u) * (1 - v) + (paint[c * 3 + n] * (1 - u) + paint[d * 3 + n] * u) * v);
        }
      } else {
        const wet = mix(height) < 0;
        const jx = u + (dice(px >> 1, py >> 1, 71) - 0.5) * 0.7, jy = v + (dice(px >> 1, py >> 1, 72) - 0.5) * 0.7;
        let pick = jy < 0.5 ? (jx < 0.5 ? a : b) : jx < 0.5 ? c : d;
        if (height[pick] < 0 !== wet) pick = [a, b, c, d].find((i) => height[i] < 0 === wet) ?? pick;
        image.data[k] = paint[pick * 3] * l;
        image.data[k + 1] = paint[pick * 3 + 1] * l;
        image.data[k + 2] = paint[pick * 3 + 2] * l;
      }
      image.data[k + 3] = 255;
    }
  }
  sctx.putImageData(image, 0, 0);

  const canvas = newCanvas(TEX_W, TEX_H);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, TEX_W, TEX_H);
  ctx.lineCap = ctx.lineJoin = 'round';
  const water = surface.appearance.sea;
  ctx.strokeStyle = layer === 'terrain' ? (water ? `rgb(${water.map((v) => Math.round(v * 1.05)).join()})` : '#2a72a3') : 'rgba(20, 50, 90, 0.55)';
  for (const r of surface.rivers) {
    ctx.lineWidth = r.width * 0.7 * DETAIL;
    let run: [number, number][] = [];
    r.points.forEach((p, k) => {
      if (k > 0 && Math.abs(p[0] - r.points[k - 1][0]) > W / 2) {
        if (run.length > 1) trace(ctx, run);
        run = [];
      }
      // Water never runs straight for long
      const near = r.points.slice(Math.max(0, k - 2), k + 3).filter((q) => Math.abs(q[0] - p[0]) < 5);
      const mean = (n: 0 | 1) => near.reduce((sum, q) => sum + q[n], 0) / near.length;
      run.push(k === 0 ? p : [mean(0) + (dice(p[0] >> 1, p[1] >> 1, 81) - 0.5) * 1.7, mean(1) + (dice(p[0] >> 1, p[1] >> 1, 82) - 0.5) * 1.7]);
    });
    if (run.length > 1) trace(ctx, run);
  }
  const { day, night } = paintBuilt(surface, biome);
  const paved = surface.development > 0.3;
  for (const [color, extra] of [['rgba(38, 32, 28, 0.6)', 1.6], [paved ? '#d9cfb4' : '#a98f66', 0]] as const) {
    ctx.strokeStyle = color;
    for (const r of surface.roads) {
      ctx.lineWidth = (r.main ? 1.9 : 1.2) + extra;
      trace(ctx, r.points);
    }
  }
  // On the measured layers the cities stay visible without hiding the colors
  ctx.globalAlpha = layer === 'terrain' || layer === 'lights' ? 1 : 0.45;
  ctx.drawImage(day, 0, 0);
  ctx.globalAlpha = 1;
  if (layer === 'lights') {
    ctx.fillStyle = 'rgba(4, 8, 24, 0.84)';
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    ctx.globalCompositeOperation = 'lighter';
    // A soft halo around the lights, then the lights
    const blur = newCanvas(TEX_W / 8, TEX_H / 8);
    const bctx = blur.getContext('2d')!;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(night, 0, 0, blur.width, blur.height);
    ctx.globalAlpha = 0.55;
    ctx.drawImage(blur, 0, 0, TEX_W, TEX_H);
    ctx.globalAlpha = 1;
    ctx.drawImage(night, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }

  const levels = [1, 2].map((by): TextureLevel => {
    const [width, height] = [TEX_W / by, TEX_H / by];
    const read = (from: HTMLCanvasElement) => {
      const c = newCanvas(width, height);
      const cctx = c.getContext('2d', { willReadFrequently: true })!;
      cctx.imageSmoothingQuality = 'high';
      cctx.drawImage(from, 0, 0, width, height);
      return cctx.getImageData(0, 0, width, height).data;
    };
    const lit = layer === 'terrain' ? read(night) : null;
    const glow = new Uint32Array(width * height);
    if (lit) {
      for (let i = 0, k = 0; i < glow.length; i++, k += 4) {
        const a = lit[k + 3] / 255;
        if (a > 0) glow[i] = (lit[k] * a) | ((lit[k + 1] * a) << 8) | ((lit[k + 2] * a) << 16);
      }
    }
    return { width, height, pixels: new Uint32Array(read(canvas).buffer), glow };
  });
  return { canvas, levels, night: layer === 'lights' };
}

/** Pixels per degree when the whole map just fits. */
export const flatScale = (width: number, height: number) => Math.min(width / 360, height / 180);

/** Keeps the flat map from sliding off its top and bottom edges. */
export function holdFlat(v: SurfaceView, width: number, height: number): SurfaceView {
  const reach = Math.max(0, 90 - height / 2 / (flatScale(width, height) * v.zoom));
  return { ...v, lat: Math.max(-reach, Math.min(reach, v.lat)), lon: ((v.lon + 540) % 360) - 180 };
}

export function drawFlat(ctx: CanvasRenderingContext2D, tex: SurfaceTexture, places: Place[], v: SurfaceView, width: number, height: number, selected: string | null): DrawnPlace[] {
  const s = flatScale(width, height) * v.zoom;
  ctx.fillStyle = '#060913';
  ctx.fillRect(0, 0, width, height);
  const left = width / 2 - (v.lon + 180) * s;
  const top = height / 2 - (90 - v.lat) * s;
  ctx.imageSmoothingQuality = 'high';
  for (const turn of [-1, 0, 1]) {
    const x = left + turn * 360 * s;
    if (x < width && x + 360 * s > 0) ctx.drawImage(tex.canvas, x, top, 360 * s + 0.6, 180 * s);
  }
  const at = (p: Place) =>
    [-1, 0, 1].map((turn) => ({ x: left + (p.lon + 180 + turn * 360) * s, y: top + (90 - p.lat) * s })).filter((q) => q.x > 0 && q.x < width && q.y > 0 && q.y < height);
  return drawPlaces(ctx, places.flatMap((place) => at(place).slice(0, 1).map((q) => ({ place, ...q }))), v.zoom, width, selected, s);
}

let rays: { key: string; row: Int32Array; lon: Float32Array; light: Uint8Array } | null = null;
let globe: { canvas: HTMLCanvasElement; image: ImageData } | null = null;

export const globeRadius = (width: number, height: number, zoom: number) => Math.min(width, height) * 0.43 * zoom;

export function drawGlobe(ctx: CanvasRenderingContext2D, tex: SurfaceTexture, places: Place[], v: SurfaceView, width: number, height: number, selected: string | null, glow: string | null): DrawnPlace[] {
  const R = globeRadius(width, height, v.zoom);
  ctx.fillStyle = '#060913';
  ctx.fillRect(0, 0, width, height);
  if (glow) {
    const halo = ctx.createRadialGradient(width / 2, height / 2, R * 0.97, width / 2, height / 2, R * 1.09);
    halo.addColorStop(0, `${glow}aa`);
    halo.addColorStop(1, `${glow}00`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
  }

  // Which spot of the world each pixel looks at; turning the globe only shifts the longitude
  const q = Math.min(window.devicePixelRatio || 1, Math.sqrt(320000 / (width * height)));
  const bw = Math.max(1, Math.round(width * q));
  const bh = Math.max(1, Math.round(height * q));
  const level = tex.levels[(Math.PI * 2 * R * q) / TEX_W > 0.72 ? 0 : 1];
  const key = [bw, bh, R, v.lat, level.width].join();
  if (rays?.key !== key) {
    const row = new Int32Array(bw * bh).fill(-1);
    const lon = new Float32Array(bw * bh);
    const light = new Uint8Array(bw * bh);
    const tilt = (v.lat * Math.PI) / 180;
    const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
    for (let j = 0, i = 0; j < bh; j++) {
      const ny = -((j + 0.5) / q - height / 2) / R;
      for (let k = 0; k < bw; k++, i++) {
        const nx = ((k + 0.5) / q - width / 2) / R;
        const flat = nx * nx + ny * ny;
        if (flat > 1) continue;
        const nz = Math.sqrt(1 - flat);
        const up = ny * ct + nz * st;
        row[i] = Math.min(level.height - 1, Math.floor((0.5 - Math.asin(Math.max(-1, Math.min(1, up))) / Math.PI) * level.height)) * level.width;
        lon[i] = Math.atan2(nx, nz * ct - ny * st) / (2 * Math.PI);
        const sun = -0.46 * nx + 0.4 * ny + 0.79 * nz;
        light[i] = 255 * Math.max(0.07, Math.min(1, 0.1 + sun * 1.08));
      }
    }
    rays = { key, row, lon, light };
  }
  if (globe?.image.width !== bw || globe.image.height !== bh) {
    const canvas = document.createElement('canvas');
    canvas.width = bw;
    canvas.height = bh;
    globe = { canvas, image: new ImageData(bw, bh) };
  }
  const out = new Uint32Array(globe.image.data.buffer);
  const turn = v.lon / 360 + 2.5;
  for (let i = 0; i < out.length; i++) {
    if (rays.row[i] < 0) {
      out[i] = 0;
      continue;
    }
    const u = rays.lon[i] + turn;
    const at = rays.row[i] + Math.floor((u - Math.floor(u)) * level.width);
    const c = level.pixels[at];
    const l = tex.night ? 150 + (rays.light[i] >> 2) : rays.light[i];
    let r = ((c & 255) * l) >> 8, g = (((c >> 8) & 255) * l) >> 8, b = (((c >> 16) & 255) * l) >> 8;
    // Cities light up where the sun has set
    if (l < 120 && level.glow[at] > 0) {
      const shine = level.glow[at], dark = (120 - l) / 100;
      r = Math.min(255, r + (shine & 255) * dark);
      g = Math.min(255, g + ((shine >> 8) & 255) * dark);
      b = Math.min(255, b + ((shine >> 16) & 255) * dark);
    }
    out[i] = 0xff000000 | (b << 16) | (g << 8) | r;
  }
  globe.canvas.getContext('2d')!.putImageData(globe.image, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(globe.canvas, 0, 0, width, height);

  const r = Math.PI / 180;
  const seen = places.flatMap((place) => {
    const [la, lo, mid] = [place.lat * r, (place.lon - v.lon) * r, v.lat * r];
    const facing = Math.sin(mid) * Math.sin(la) + Math.cos(mid) * Math.cos(la) * Math.cos(lo);
    if (facing < 0.22) return [];
    const x = width / 2 + R * Math.cos(la) * Math.sin(lo);
    const y = height / 2 - R * (Math.cos(mid) * Math.sin(la) - Math.sin(mid) * Math.cos(la) * Math.cos(lo));
    return x > 0 && x < width && y > 0 && y < height ? [{ place, x, y }] : [];
  });
  return drawPlaces(ctx, seen, v.zoom, width, selected, (R * Math.PI) / 180);
}

const LOOK: Record<Place['kind'], { font: string; color: string; size: number; mark?: 'dot' | 'star' | 'peak' | 'ruin' | 'site' }> = {
  capital: { font: '600', color: '#fff3b8', size: 13, mark: 'star' },
  city: { font: '500', color: '#ffffff', size: 11.5, mark: 'dot' },
  continent: { font: '600', color: '#ffffff', size: 15 },
  ocean: { font: 'italic 500', color: '#c9e6fb', size: 13 },
  sea: { font: 'italic 500', color: '#c9e6fb', size: 11 },
  island: { font: '500', color: '#eef2e4', size: 11 },
  region: { font: 'italic 500', color: '#f7ecd2', size: 12 },
  mountain: { font: '500', color: '#efe7de', size: 11, mark: 'peak' },
  storm: { font: 'italic 500', color: '#ffffff', size: 12 },
  ruin: { font: '500', color: '#d9c8ff', size: 11, mark: 'ruin' },
  spaceport: { font: '500', color: '#a8e6ff', size: 11, mark: 'site' },
  mine: { font: '500', color: '#ffcf9e', size: 11, mark: 'site' },
  power: { font: '500', color: '#ffe98a', size: 11, mark: 'site' },
  lab: { font: '500', color: '#c4f3dc', size: 11, mark: 'site' },
  base: { font: '500', color: '#ffb3a8', size: 11, mark: 'site' },
  foundry: { font: '500', color: '#ffb07a', size: 11, mark: 'site' },
  plant: { font: '500', color: '#ffd7b8', size: 11, mark: 'site' },
  dock: { font: '500', color: '#a8d4ff', size: 11, mark: 'site' },
  depot: { font: '500', color: '#ffb3a8', size: 11, mark: 'site' },
  prison: { font: '500', color: '#e0c0a8', size: 11, mark: 'site' },
  market: { font: '500', color: '#ffe08a', size: 11, mark: 'site' },
  archive: { font: '500', color: '#d9ccff', size: 11, mark: 'site' },
  ward: { font: '500', color: '#f4fbff', size: 11, mark: 'site' },
  core: { font: '500', color: '#8ff5e2', size: 11, mark: 'site' },
  temple: { font: '500', color: '#ffe6a6', size: 11, mark: 'site' },
  resort: { font: '500', color: '#ffc0e4', size: 11, mark: 'site' },
  graves: { font: '500', color: '#e6e9f5', size: 11, mark: 'site' },
  nest: { font: '500', color: '#f0b4e0', size: 11, mark: 'site' },
  silo: { font: '500', color: '#e6efb0', size: 11, mark: 'site' },
  wonder: { font: '600', color: '#ffe3f4', size: 12.5, mark: 'ruin' },
  event: { font: '600', color: '#ffb38a', size: 12, mark: 'ruin' },
  scar: { font: '500', color: '#e2c4b0', size: 11, mark: 'ruin' },
  mystery: { font: 'italic 600', color: '#cdbcff', size: 11.5, mark: 'ruin' },
  stronghold: { font: '500', color: '#f3d9a0', size: 11, mark: 'site' },
  life: { font: 'italic 500', color: '#cdeeb8', size: 11 },
  outpost: { font: '600', color: '#ffffff', size: 12, mark: 'site' },
};

/** Draws as many names as fit without touching, the most important first. */
function drawPlaces(ctx: CanvasRenderingContext2D, seen: DrawnPlace[], zoom: number, width: number, selected: string | null, perDegree: number): DrawnPlace[] {
  const scale = width > 1500 ? width / 1100 : 1;
  const boxes: [number, number, number, number][] = [];
  const drawn: DrawnPlace[] = [];
  const most = Math.max(9, (width / 46) * Math.sqrt(zoom)) / Math.sqrt(scale);
  ctx.lineJoin = 'round';
  for (const s of [...seen].sort((a, b) => Number(b.place.id === selected) - Number(a.place.id === selected) || b.place.weight - a.place.weight)) {
    const { place, x, y } = s;
    // Once the streets can be seen, a dot would only hide them, so the name stands above
    const spread = (place.reach ?? 0) * perDegree;
    const above = spread > 13 * scale;
    const look = above ? { ...LOOK[place.kind], mark: undefined } : LOOK[place.kind];
    const label = above && place.kind === 'capital' ? `★ ${place.name}` : place.name;
    const ty = above ? y - Math.min(spread * 0.95, 120) - look.size * scale * 0.7 : y;
    const isPicked = place.id === selected;
    if (drawn.length >= most && !isPicked) break;
    const size = look.size * scale;
    ctx.font = `${look.font} ${size}px "Exo 2", sans-serif`;
    const w = ctx.measureText(label).width;
    const side = look.mark ? 8 * scale : 0;
    const right = !look.mark || x + side + w < width - 4;
    const tx = look.mark ? (right ? x + side : x - side - w) : x - w / 2;
    const box: [number, number, number, number] = [tx - 4, ty - size * 0.7, tx + w + 4, ty + size * 0.7];
    if (look.mark) box[right ? 0 : 2] = right ? x - 6 * scale : x + 6 * scale;
    if (!isPicked && (box[0] < 0 || box[2] > width || boxes.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1]))) continue;
    boxes.push(box);
    drawn.push(s);

    ctx.strokeStyle = 'rgba(6, 10, 20, 0.82)';
    ctx.fillStyle = look.color;
    if (look.mark) {
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      if (look.mark === 'peak') {
        ctx.moveTo(x - 4.5 * scale, y + 3.5 * scale);
        ctx.lineTo(x, y - 4.5 * scale);
        ctx.lineTo(x + 4.5 * scale, y + 3.5 * scale);
        ctx.closePath();
      } else if (look.mark === 'site') ctx.rect(x - 3 * scale, y - 3 * scale, 6 * scale, 6 * scale);
      else if (look.mark === 'dot') ctx.arc(x, y, (place.people !== undefined && place.people > 1 ? 3.6 : 2.8) * scale, 0, Math.PI * 2);
      else {
        const points = look.mark === 'star' ? 5 : 4;
        for (let k = 0; k < points * 2; k++) {
          const a = (k * Math.PI) / points - Math.PI / 2;
          const d = (k % 2 ? 2.6 : 6) * scale;
          ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
        }
        ctx.closePath();
      }
      ctx.stroke();
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3 * scale;
    ctx.strokeText(label, tx, ty);
    ctx.fillText(label, tx, ty);
    if (isPicked) {
      ctx.strokeStyle = '#4cc9f0';
      ctx.lineWidth = 1.5 * scale;
      ctx.strokeRect(box[0] - 2, box[1] - 2, box[2] - box[0] + 4, box[3] - box[1] + 4);
    }
  }
  return drawn;
}

/** The flat map with its names, as a picture file. */
export function surfacePicture(tex: SurfaceTexture, surface: Surface, title: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 1290;
  const ctx = canvas.getContext('2d')!;
  drawFlat(ctx, tex, surface.places, { lat: 0, lon: 0, zoom: 1 }, 2400, 1200, null);
  ctx.fillStyle = '#060913';
  ctx.fillRect(0, 1200, 2400, 90);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '600 38px "Exo 2", sans-serif';
  ctx.fillText(title, 32, 1246);
  const from = 32 + ctx.measureText(title).width + 32;
  ctx.font = '400 24px "Exo 2", sans-serif';
  ctx.fillStyle = '#a9b7cf';
  ctx.fillText(surface.climate, from, 1248, 2368 - from);
  return canvas.toDataURL('image/png');
}

export const placeNote = (p: Place) => (p.people !== undefined ? `${p.note}, ${formatPeople(p.people)}` : p.note);
