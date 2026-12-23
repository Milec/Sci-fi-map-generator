import { SURFACE_H as H, SURFACE_W as W, TERRAIN_KEYS, TERRAINS, type Place, type Surface } from '../sim/surface';
import { formatPeople } from '../components/format';

/** Draws the surface of a world, as a flat map or as a globe. */

export type SurfaceLayer = 'terrain' | 'heat' | 'height';
export interface SurfaceView {
  /** The place in the middle, in degrees */
  lat: number;
  lon: number;
  zoom: number;
}
/** A picture of the whole world, with longitude across and latitude down. */
export interface SurfaceTexture {
  canvas: HTMLCanvasElement;
  pixels: Uint32Array;
}
export interface DrawnPlace {
  place: Place;
  x: number;
  y: number;
}

const TEX_W = W * 3;
const TEX_H = H * 3;
const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const COLORS = TERRAIN_KEYS.map((k) => rgb(TERRAINS[k].color));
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

export function paintSurface(surface: Surface, layer: SurfaceLayer): SurfaceTexture {
  const small = document.createElement('canvas');
  small.width = W;
  small.height = H;
  const sctx = small.getContext('2d')!;
  const image = sctx.createImageData(W, H);
  const { height, terrain, heat } = surface;
  const [cold, warm] = heatRange(surface);
  for (let y = 0; y < H; y++) {
    const squeeze = Math.cos(((y + 0.5) / H - 0.5) * Math.PI);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = terrain[i];
      const cool = CLOUDS.get(t);
      let c = layer === 'heat' ? ramp(HEAT_STOPS, (heat[i] - cold) / Math.max(1, warm - cold)) : layer === 'height' ? ramp(HEIGHT_STOPS, height[i]) : COLORS[t];
      if (layer === 'terrain' && cool !== undefined) {
        // Cloud belts fade into each other
        const [dark, light] = cool ? [TERRAINS.coolBand, TERRAINS.coolZone] : [TERRAINS.band, TERRAINS.zone];
        c = ramp([[-0.7, dark.color], [0.7, light.color]], height[i]);
      }
      // Light falls from the north-west
      const west = height[y * W + (x + W - 1) % W];
      const north = height[y > 0 ? i - W : i];
      const slope = (height[i] - west) * squeeze + (height[i] - north);
      const depth = WET.has(t) ? 0.6 : cool !== undefined ? 0 : 3.4;
      const light = 1 + Math.max(-0.38, Math.min(0.3, slope * depth)) * (layer === 'terrain' ? 1 : 0.5);
      image.data[i * 4] = c[0] * light;
      image.data[i * 4 + 1] = c[1] * light;
      image.data[i * 4 + 2] = c[2] * light;
      image.data[i * 4 + 3] = 255;
    }
  }
  sctx.putImageData(image, 0, 0);

  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, TEX_W, TEX_H);
  ctx.strokeStyle = layer === 'terrain' ? '#2a72a3' : 'rgba(20, 50, 90, 0.55)';
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const r of surface.rivers) {
    ctx.lineWidth = r.width * 2.1;
    ctx.beginPath();
    r.points.forEach(([x, y], k) => {
      const [px, py] = [(x + 0.5) * 3, (y + 0.5) * 3];
      const jump = k > 0 && Math.abs(x - r.points[k - 1][0]) > W / 2;
      if (k === 0 || jump) return ctx.moveTo(px, py);
      // Curving through the midpoints hides the steps of the grid
      const [ox, oy] = r.points[k - 1];
      ctx.quadraticCurveTo((ox + 0.5) * 3, (oy + 0.5) * 3, ((x + ox + 1) / 2) * 3, ((y + oy + 1) / 2) * 3);
    });
    ctx.stroke();
  }
  return { canvas, pixels: new Uint32Array(ctx.getImageData(0, 0, TEX_W, TEX_H).data.buffer) };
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
  return drawPlaces(ctx, places.flatMap((place) => at(place).slice(0, 1).map((q) => ({ place, ...q }))), v.zoom, width, selected);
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
  const key = [bw, bh, R, v.lat].join();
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
        row[i] = Math.min(TEX_H - 1, Math.floor((0.5 - Math.asin(Math.max(-1, Math.min(1, up))) / Math.PI) * TEX_H)) * TEX_W;
        lon[i] = Math.atan2(nx, nz * ct - ny * st) / (2 * Math.PI);
        const sun = -0.46 * nx + 0.4 * ny + 0.79 * nz;
        light[i] = 255 * Math.max(0.1, Math.min(1, 0.16 + sun * 1.02));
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
    const c = tex.pixels[rays.row[i] + Math.floor((u - Math.floor(u)) * TEX_W)];
    const l = rays.light[i];
    out[i] = 0xff000000 | ((((c >> 16) & 255) * l) >> 8 << 16) | ((((c >> 8) & 255) * l) >> 8 << 8) | (((c & 255) * l) >> 8);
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
  return drawPlaces(ctx, seen, v.zoom, width, selected);
}

const LOOK: Record<Place['kind'], { font: string; color: string; size: number; mark?: 'dot' | 'star' | 'peak' | 'ruin' }> = {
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
};

/** Draws as many names as fit without touching, the most important first. */
function drawPlaces(ctx: CanvasRenderingContext2D, seen: DrawnPlace[], zoom: number, width: number, selected: string | null): DrawnPlace[] {
  const scale = width > 1500 ? width / 1100 : 1;
  const boxes: [number, number, number, number][] = [];
  const drawn: DrawnPlace[] = [];
  const most = Math.max(9, (width / 46) * Math.sqrt(zoom)) / Math.sqrt(scale);
  ctx.lineJoin = 'round';
  for (const s of [...seen].sort((a, b) => Number(b.place.id === selected) - Number(a.place.id === selected) || b.place.weight - a.place.weight)) {
    const { place, x, y } = s;
    const look = LOOK[place.kind];
    const isPicked = place.id === selected;
    if (drawn.length >= most && !isPicked) break;
    const size = look.size * scale;
    ctx.font = `${look.font} ${size}px "Exo 2", sans-serif`;
    const w = ctx.measureText(place.name).width;
    const side = look.mark ? 8 * scale : 0;
    const right = !look.mark || x + side + w < width - 4;
    const tx = look.mark ? (right ? x + side : x - side - w) : x - w / 2;
    const box: [number, number, number, number] = [tx - 4, y - size * 0.7, tx + w + 4, y + size * 0.7];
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
      } else if (look.mark === 'dot') ctx.arc(x, y, (place.people !== undefined && place.people > 1 ? 3.6 : 2.8) * scale, 0, Math.PI * 2);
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
    ctx.strokeText(place.name, tx, y);
    ctx.fillText(place.name, tx, y);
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
