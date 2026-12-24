import type { Place } from '../sim/surface';
import type { RGB } from '../sim/features';

/** Paints wonders, disasters, wildlife, and strongholds: whatever makes one world unlike the next. */

export interface Brush {
  around: (at: { lat: number; lon: number }, reach: number, visit: (i: number, dx: number, dy: number, x: number, y: number) => void) => void;
  put: (i: number, c: RGB, cover: number) => void;
  /** `tone` is the color of the light; without one it is the amber of a city */
  shine: (i: number, light: number, tone?: RGB) => void;
  /** Whether something can stand there */
  firm: (x: number, y: number) => boolean;
  dice: (x: number, y: number, salt: number) => number;
  smooth: (x: number, y: number, salt: number) => number;
  perDegree: number;
}

const times = (c: RGB, by: number): RGB => [c[0] * by, c[1] * by, c[2] * by];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

export function paintMark(b: Brush, p: Place) {
  const { around, put, shine, firm, dice, smooth, perDegree } = b;
  if (!p.look) return;
  const hue = p.hue ?? [220, 220, 220];
  const R = p.reach ?? 3;
  const salt = Math.round(Math.abs(p.lat) * 91 + Math.abs(p.lon) * 57);
  const wild = p.at === 'sea' || p.at === 'any' || p.at === 'pole';
  const dry = (x: number, y: number) => wild || firm(x, y);
  /** Things scattered over the area, each drawn within its own cell; u and v run from -1 to 1 there */
  const scatter = (cell: number, share: number, draw: (i: number, u: number, v: number, own: number, d: number) => void) =>
    around(p, R, (i, dx, dy, x, y) => {
      if (!dry(x, y)) return;
      const cx = Math.floor(dx / cell), cy = Math.floor(dy / cell);
      const own = dice(cx + 400, cy + 400, salt);
      const d = Math.hypot((cx + 0.5) * cell, (cy + 0.5) * cell) / R;
      if (own > share * (1.25 - d)) return;
      const jx = (dice(cx, cy, salt + 1) - 0.5) * 0.5, jy = (dice(cx, cy, salt + 2) - 0.5) * 0.5;
      draw(i, (dx / cell - cx - 0.5 - jx) * 2, (dy / cell - cy - 0.5 - jy) * 2, own / share, d);
    });
  const disc = (r: number, draw: (i: number, x: number, y: number, d: number, px: number, py: number) => void) =>
    around(p, r, (i, dx, dy, x, y) => dry(x, y) && draw(i, dx / r, dy / r, Math.hypot(dx, dy) / r, x, y));

  switch (p.look) {
    case 'tree':
      // Shadow to the south-east, roots, then a crown of many tufts
      disc(R * 1.15, (i, x, y) => {
        const d = Math.hypot(x - 0.16, y - 0.18);
        if (d < 0.84) put(i, [14, 26, 18], 0.5 * clamp((0.84 - d) * 4));
      });
      disc(R, (i, x, y, d) => {
        const a = Math.atan2(y, x);
        const edge = 0.7 + 0.14 * smooth(Math.cos(a) * 4 + 9, Math.sin(a) * 4 + 9, salt);
        if (d < edge) {
          const tuft = smooth(x * 9 + 40, y * 9 + 40, salt) * 0.6 + smooth(x * 24 + 40, y * 24 + 40, salt + 3) * 0.4;
          const lit = 0.55 + tuft * 0.75 - (x + y) * 0.3;
          put(i, times(hue, lit), 0.97);
          if (tuft > 0.74) shine(i, 0.4, [150, 255, 150]);
        } else if (d < 1 && Math.abs(Math.sin(a * 7 + d * 3)) > 0.93) put(i, [84, 62, 42], 0.8 * (1 - d) * 3);
      });
      break;
    case 'crystals':
      disc(R, (i, _x, _y, d, px, py) => put(i, times(hue, 0.62), 0.42 * clamp((1 - d) * 2) * smooth(px / 9, py / 9, salt)));
      scatter(0.72, 0.85, (i, u, v, own) => {
        // Tall shards, one face bright and one dark
        const lean = (own - 0.5) * 0.9;
        const s = u - lean * v, tall = Math.abs(s) * 1.7 + Math.abs(v) * 0.9;
        if (tall > 0.95) return;
        put(i, s < 0 ? mix(hue, [255, 255, 255], 0.55) : times(hue, 0.55 + own * 0.35), 0.96);
        shine(i, 0.45 + own * 0.4, hue);
      });
      break;
    case 'crater':
    case 'hole':
      disc(R, (i, x, y, d) => {
        const e = d + (smooth(x * 4 + 20, y * 4 + 20, salt) - 0.5) * 0.12;
        if (e > 0.96) return;
        if (p.look === 'hole') {
          if (e < 0.55) {
            put(i, times(hue, 0.08 + e * 0.35), 1);
            if (e > 0.34) shine(i, 0.55, hue);
          } else put(i, x + y > 0 ? [196, 182, 160] : [74, 66, 58], clamp((0.96 - e) * 3));
          return;
        }
        const wall = e > 0.66;
        put(i, wall ? times([178, 156, 136], x + y > 0 ? 1.15 : 0.6) : times(hue, 0.62 + e * 0.3), wall ? clamp((0.96 - e) * 5) : 0.9);
        if (e < 0.12) put(i, [170, 150, 134], 1);
        if (!wall && dice(Math.round(x * 14), Math.round(y * 14), salt) > 0.93) shine(i, 0.7);
      });
      break;
    case 'volcano':
      disc(R, (i, x, y, d) => {
        const a = Math.atan2(y, x);
        const rib = Math.sin(a * 11 + smooth(x * 3 + 9, y * 3 + 9, salt) * 7);
        const edge = 0.86 + rib * 0.07;
        if (d > edge) return;
        const lit = clamp(0.8 - (x + y) * 0.42 + rib * 0.12, 0.3, 1.25);
        const live = hue[0] > 240;
        const flow = live && rib > 0.86 && d < 0.72 + 0.2 * smooth(a * 4 + 20, 3, salt);
        if (d < 0.1 || flow) {
          put(i, d < 0.1 && !live ? [44, 38, 38] : [255, 158 - d * 90, 52], 1);
          if (live) shine(i, 1, [255, 132, 48]);
        } else put(i, times(live ? [92, 76, 72] : d < 0.34 ? [236, 240, 246] : [144, 126, 112], lit), clamp((edge - d) * 5));
      });
      break;
    case 'bones': {
      disc(R, (i, x, y, d) => {
        // A curved spine with ribs, a skull at one end, and a long tail
        const bend = Math.sin(x * 2.2) * 0.16;
        const s = y - bend;
        const thick = 0.045 * (1.2 - Math.abs(x));
        const inBody = x > -0.6 && x < 0.5;
        const long = 0.42 * Math.sqrt(clamp(1 - ((x + 0.05) / 0.56) ** 2));
        const rib = inBody && Math.abs(s) < long && Math.abs((((x + Math.abs(s) * 0.35) * 9 + 40) % 1) - 0.5) < 0.17;
        const skull = Math.hypot((x - 0.7) / 0.17, s / 0.13) < 1;
        const eye = skull && Math.hypot(x - 0.72, Math.abs(s) - 0.06) < 0.035;
        const shade = Math.abs(s - 0.05) < thick || (inBody && Math.abs(s - 0.04) < long && Math.abs((((x - 0.03 + Math.abs(s) * 0.35) * 9 + 40) % 1) - 0.5) < 0.17);
        if (d > 0.96) return;
        if (eye) put(i, [40, 34, 32], 1);
        else if (Math.abs(s) < thick || rib || skull) put(i, times(hue, 0.92 + (s < 0 ? 0.1 : -0.12)), 1);
        else if (shade) put(i, [40, 32, 28], 0.5);
      });
      break;
    }
    case 'wreck':
      disc(R, (i, _x, _y, d, px, py) => put(i, [70, 62, 56], 0.45 * clamp((1 - d) * 2) * smooth(px / 7, py / 7, salt)));
      for (let k = 0; k < 7; k++) {
        // Hulls lie where they fell, each behind a furrow
        const far = k === 0 ? 0 : 0.3 + dice(k, 1, salt) * 0.5, turn = dice(k, 2, salt) * 6.28, aim = 0.5 + (dice(k, 3, salt) - 0.5) * 0.9;
        const [cx, cy, long] = [Math.cos(turn) * far, Math.sin(turn) * far, k === 0 ? 0.36 : 0.1 + dice(k, 4, salt) * 0.14];
        const [ca, sa] = [Math.cos(aim), Math.sin(aim)];
        disc(R, (i, x, y) => {
          const u = ((x - cx) * ca + (y - cy) * sa) / long, v = ((y - cy) * ca - (x - cx) * sa) / long;
          if (u < -1 && u > -2.6 && Math.abs(v) < 0.2) put(i, [58, 44, 36], 0.7);
          if (Math.abs(u) > 1 || Math.abs(v) > 0.3 * (1 - Math.max(0, u) ** 2)) return;
          const gap = dice(Math.round(u * 7), Math.round(v * 9), salt + k) < 0.18;
          put(i, gap ? [36, 34, 38] : times(hue, v < 0 ? 1.25 : 0.72), 1);
          if (gap && k === 0) shine(i, 0.4, [120, 200, 255]);
        });
      }
      break;
    case 'monolith':
      disc(R, (i, x, y, d) => {
        // Its shadow is longer than it should be
        if (x > -0.1 && y > 0 && Math.abs(x - y * 0.55) < 0.17 && y < 0.95) put(i, [8, 8, 14], 0.55);
        if (Math.abs(d - 0.62) < 0.02 || (Math.abs(d - 0.8) < 0.012 && dice(Math.round(x * 20), Math.round(y * 20), salt) > 0.4)) put(i, mix(hue, [200, 190, 220], 0.6), 0.7);
        if (Math.abs(x) < 0.17 && y > -0.62 && y < 0.14) {
          put(i, x < -0.13 ? mix(hue, [190, 190, 220], 0.7) : hue, 1);
          if (Math.abs(x) > 0.13) shine(i, 0.75, [170, 140, 255]);
        }
      });
      break;
    case 'spires':
      scatter(0.5, 0.8, (i, u, v, own) => {
        if (v > 0 && Math.abs(u - v * 0.7) < 0.24 && v < 1.2) put(i, [16, 16, 22], 0.5);
        if (Math.abs(u) + Math.abs(v) * 0.6 > 0.52) return;
        put(i, times(hue, u + v < 0 ? 1.5 : 0.8 + own * 0.3), 1);
        if (own > 0.75) shine(i, 0.5, mix(hue, [255, 255, 255], 0.3));
      });
      break;
    case 'islands':
      scatter(1.5, 0.75, (i, u, v, own) => {
        const r = 0.34 + own * 0.34;
        // The shadow falls well clear of the land that casts it
        if (Math.hypot(u - 0.42, v - 0.5) < r * 0.92) put(i, [10, 16, 24], 0.42);
        const d = Math.hypot(u, v) + (smooth(u * 3 + own * 90, v * 3 + 9, salt) - 0.5) * 0.34;
        if (d > r) return;
        const rim = d > r * 0.76;
        put(i, rim ? (u + v > 0 ? [92, 74, 62] : [164, 142, 120]) : times(hue, 0.85 + smooth(u * 9 + 60, v * 9 + 60, salt) * 0.5), 1);
        if (rim) shine(i, 0.2, [150, 200, 255]);
      });
      break;
    case 'geysers':
      disc(R, (i, _x, _y, d, px, py) => put(i, mix(hue, [120, 168, 168], 0.5), 0.5 * clamp((1 - d) * 2) * smooth(px / 6, py / 6, salt)));
      scatter(0.95, 0.75, (i, u, v, own) => {
        // White plumes, all bent by the same wind
        const w = 0.13 + (0.7 - v) * 0.22;
        if (v < 0.72 && v > -0.9 && Math.abs(u - (0.7 - v) * 0.3) < w) put(i, [250, 253, 255], clamp(0.95 - (0.7 - v) * 0.42) * (0.6 + own * 0.4));
        else if (Math.hypot(u, v - 0.74) < 0.2) put(i, [70, 170, 190], 1);
      });
      break;
    case 'mirror':
    case 'glass':
      disc(R, (i, x, y, d, px, py) => {
        const e = d + (smooth(x * 3 + 30, y * 3 + 30, salt) - 0.5) * 0.5;
        if (e > 0.82) return;
        const sheen = clamp(0.5 - (x + y) * 0.55 + (smooth(px / 26, py / 5, salt) - 0.5) * 0.4);
        put(i, mix(times(hue, 0.62), [255, 255, 255], sheen * 0.75), clamp((0.82 - e) * 9, 0, 0.96));
        const crack = Math.abs(smooth(x * 6 + 60, y * 6 + 60, salt + 4) - 0.5) < 0.022;
        if (crack) put(i, p.look === 'glass' ? times(hue, 0.4) : [170, 160, 140], 0.7);
        if (p.look === 'glass') shine(i, 0.16 + (crack ? 0.4 : 0), hue);
      });
      break;
    case 'gate':
      disc(R, (i, x, y, d) => {
        if (d < 0.95 && d > 0.78 && Math.abs(((Math.atan2(y, x) / Math.PI) * 6 + 12) % 1 - 0.5) < 0.3) put(i, [92, 90, 100], 0.85);
        // An arch seen from the side, with light inside
        const a = Math.hypot(x / 0.44, (y - 0.24) / 0.72);
        if (y > 0.24) return;
        if (a < 1.12 && a > 0.82) {
          put(i, x < 0 ? [214, 210, 224] : [122, 116, 136], 1);
          shine(i, 0.4, hue);
        } else if (a <= 0.82) {
          put(i, mix(hue, [255, 255, 255], clamp(0.7 - a)), 0.86);
          shine(i, 0.9, hue);
        }
      });
      break;
    case 'machine':
      disc(R, (i, x, y, d) => {
        const e = Math.max(Math.abs(x), Math.abs(y)) * 0.6 + d * 0.45;
        if (e > 0.94) return;
        // Plates and channels, laid out by something that likes right angles
        const u = Math.round(x * R * perDegree), v = Math.round(y * R * perDegree);
        const plate = dice(u >> 3, v >> 3, salt);
        const channel = u % 24 === 0 || v % 24 === 0 || (plate > 0.62 && (u % 8 === 0 || v % 8 === 0));
        if (plate < e * 0.85 - 0.12) return;
        put(i, channel ? hue : times([92, 96, 108], 0.55 + plate * 0.6), 0.95);
        if (channel) shine(i, 0.85, hue);
      });
      break;
    case 'maze':
      disc(R, (i, x, y, d) => {
        if (Math.max(Math.abs(x), Math.abs(y)) > 0.7) return;
        const u = Math.round((x + 1) * R * perDegree), v = Math.round((y + 1) * R * perDegree);
        const wall = u % 5 === 0 ? dice(u, Math.floor(v / 5), salt) > 0.38 : v % 5 === 0 ? dice(Math.floor(u / 5), v, salt + 5) > 0.38 : false;
        const rim = Math.max(Math.abs(x), Math.abs(y)) > 0.66;
        put(i, wall || rim ? times(hue, x + y < 0 ? 1.15 : 0.85) : times(hue, 0.42), 0.95);
        if (d < 0.08) shine(i, 0.8, [255, 226, 170]);
      });
      break;
    case 'statue':
      for (let k = 0; k < 5; k++) {
        const cx = (k - 2) * 0.38, cy = Math.sin(k * 1.9) * 0.28;
        disc(R, (i, x, y) => {
          const u = (x - cx) / 0.2, v = (y - cy) / 0.3;
          if (Math.hypot(u - 0.35, v - 0.3) < 1) put(i, [24, 20, 20], 0.42);
          if (Math.hypot(u, v) > 1) return;
          const eye = Math.hypot(Math.abs(u) - 0.4, v + 0.18) < 0.17, mouth = Math.abs(u) < 0.36 && Math.abs(v - 0.46) < 0.08, nose = Math.abs(u) < 0.09 && v > -0.16 && v < 0.24;
          put(i, eye || mouth ? [40, 32, 30] : times(hue, nose ? 1.35 : 1.12 - (u + v) * 0.3), 1);
          if (eye) shine(i, 0.7, [255, 214, 150]);
        });
      }
      break;
    case 'cyclone':
      disc(R, (i, x, y, d) => {
        const a = Math.atan2(y, x);
        if (hue[2] < 200) {
          // The storm with corners
          const six = d * Math.cos(((((a + Math.PI) % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)) - Math.PI / 6);
          if (six < 0.84) put(i, times(hue, Math.floor(six * 7) % 2 ? 0.72 : 1.06), Math.abs(six - 0.8) < 0.04 ? 1 : 0.66);
          if (six < 0.16) put(i, [92, 66, 48], 1);
          return;
        }
        const arm = Math.cos(a * 2 + Math.log(d + 0.05) * 5.4 + smooth(x * 5 + 30, y * 5 + 30, salt) * 1.6);
        const cloud = clamp((arm * 0.5 + 0.62) * (1.08 - d) * 1.5 - (d > 0.7 ? (d - 0.7) * 1.6 : 0));
        if (d > 0.075) put(i, times(hue, 0.86 + arm * 0.14), cloud * 0.94);
        else put(i, [24, 44, 74], 0.7);
        if (dice(Math.round(x * 40), Math.round(y * 40), salt) > 0.985 && cloud > 0.5) shine(i, 0.9, [190, 214, 255]);
      });
      break;
    case 'dunes':
      disc(R, (i, x, y, d) => {
        const w = Math.sin((x * 0.5 + y) * R * 5.5 + smooth(x * 4 + 20, y * 4 + 20, salt) * 7);
        put(i, times(hue, 0.86 + w * 0.26), clamp((1 - d - smooth(x * 3 + 70, y * 3 + 70, salt) * 0.4) * 2.6, 0, 0.88));
      });
      break;
    case 'reef':
      scatter(0.62, 0.95, (i, u, v, own, d) => {
        const e = Math.hypot(u, v) + (smooth(u * 4 + own * 50, v * 4 + 40, salt) - 0.5) * 0.7;
        if (e > 0.78) return;
        const c = own < 0.35 ? hue : own < 0.65 ? mix(hue, [255, 226, 150], 0.6) : mix(hue, [120, 220, 210], 0.75);
        put(i, times(c, e > 0.5 ? 0.72 : 1.1), 0.9 * clamp((1.05 - d) * 3));
        shine(i, 0.3, c);
      });
      break;
    case 'glyphs':
      disc(R, (i, x, y, d) => {
        if (d > 0.97) return;
        const line = (t: number, w = 0.022) => Math.abs(t) < w;
        const a = Math.atan2(y, x);
        // A spiral, a bird, and long straight lines that meet at nothing
        const spiral = Math.hypot(x + 0.42, y + 0.32) < 0.32 && line(((Math.hypot(x + 0.42, y + 0.32) * 11 - Math.atan2(y + 0.32, x + 0.42) / 6.283 + 4) % 1) - 0.5, 0.13);
        const [bx, by] = [Math.abs(x - 0.36), y - 0.2];
        const bird = by > -0.4 && by < 0.45 && (line(bx, 0.02) || (bx < 0.42 && line(by + bx * 0.5 - 0.08)) || (bx < 0.36 && line(by + bx * 0.75 - 0.2)) || line(Math.hypot(bx, by + 0.4) - 0.07));
        const rays = d > 0.55 && line(((a / Math.PI) * 4.5 + 9) % 1 - 0.5, 0.016 / d);
        const triangle = y < 0.9 && line(Math.abs(x + 0.4) - (0.86 - y) * 0.36, 0.02) && y > 0.2;
        if (spiral || bird || rays || triangle) {
          put(i, hue, 0.92);
          shine(i, 0.22, hue);
        } else if (d < 0.9) put(i, [120, 92, 70], 0.16);
      });
      break;
    case 'bloom':
      disc(R, (i, x, y, d, px, py) => {
        const n = smooth(x * 5 + 30, y * 5 + 30, salt) * 0.6 + smooth(px / 4, py / 4, salt) * 0.4;
        const c = clamp((n + 0.55 - d) * 1.7);
        if (c <= 0) return;
        const dot = dice(px >> 1, py >> 1, salt);
        put(i, times(hue, dot > 0.8 ? 1.25 : 0.72 + dot * 0.35), c * 0.86);
        if (dot > 0.82) shine(i, 0.42 * c, hue);
      });
      break;
    case 'platforms':
      scatter(1.7, 0.8, (i, u, v) => {
        if (Math.hypot(u - 0.25, v - 0.3) < 0.62) put(i, [10, 14, 22], 0.4);
        const d = Math.hypot(u, v);
        if (d > 0.62) return;
        put(i, d > 0.52 ? hue : Math.abs(u) < 0.07 || Math.abs(v) < 0.07 ? [70, 74, 86] : [186, 192, 204], 1);
        shine(i, d > 0.52 ? 0.9 : 0.4);
      });
      break;
    case 'cracks': {
      const fire = hue[0] > 240 && hue[2] < 120;
      disc(R, (i, x, y, d) => {
        // Two sheets of folded noise cross each other, and the folds are the cracks
        const [nx, ny] = [x * R * 0.42 + 90, y * R * 0.42 + 90];
        const w = smooth(nx * 1.7, ny * 1.7, salt + 2) * 0.5;
        const n = Math.min(Math.abs(smooth(nx + w, ny + w, salt) - 0.5), Math.abs(smooth(nx * 0.8 + 40 - w, ny * 0.8 + w, salt + 1) - 0.5));
        const wide = 0.034 * (1.15 - d);
        if (n < wide) {
          put(i, mix(hue, [255, 255, 255], fire ? 0.12 : 0.3), 1);
          shine(i, 0.95, hue);
        } else if (n < wide * 2.4) {
          put(i, fire ? [58, 34, 28] : times(hue, 0.4), 0.75);
          shine(i, 0.22, hue);
        }
      });
      break;
    }
    case 'domes':
      disc(R, (i, x, y) => {
        for (let k = 0; k < 7; k++) {
          const [cx, cy, r] = k === 0 ? [0, 0, 0.34] : [Math.cos(k * 1.047) * 0.62, Math.sin(k * 1.047) * 0.62, 0.2];
          const u = (x - cx) / r, v = (y - cy) / r, d = Math.hypot(u, v);
          if (Math.hypot(u - 0.3, v - 0.35) < 1 && d > 1) put(i, [16, 20, 28], 0.4);
          if (d > 1) continue;
          put(i, d > 0.88 ? [236, 242, 248] : mix(times(hue, 0.95), [255, 255, 255], clamp(0.45 - (u + v) * 0.4)), 1);
          shine(i, 0.7, mix(hue, [255, 220, 160], 0.5));
        }
      });
      break;
    case 'compound':
      disc(R, (i, x, y) => {
        // A walled yard in the colors of whoever runs it
        const e = Math.max(Math.abs(x), Math.abs(y));
        if (e > 0.74) return;
        const u = Math.round((x + 1) * R * perDegree), v = Math.round((y + 1) * R * perDegree);
        const keep = Math.max(Math.abs(x), Math.abs(y)) < 0.24;
        const tower = Math.abs(x) > 0.56 && Math.abs(y) > 0.56;
        const roof = u % 6 < 4 && v % 5 < 3;
        put(i, tower || keep ? times(hue, x + y < 0 ? 1.12 : 0.82) : e > 0.64 ? times(hue, 0.5) : roof ? [168, 160, 150] : [84, 78, 76], 1);
        if (tower || keep || (roof && dice(u, v, salt) > 0.6)) shine(i, keep ? 0.9 : 0.6, mix(hue, [255, 220, 160], 0.35));
      });
      break;
    case 'herd': {
      // Animals travel in streams, not in rows
      const flying = p.at === 'any', swimming = p.at === 'sea';
      scatter(swimming ? 1.5 : 0.52, swimming ? 0.6 : 0.8, (i, u, v, own, d) => {
        if (!swimming && smooth(u * 0.1 + d * 6 + 20, own * 9 + 30, salt) + (1 - d) * 0.5 < 0.42) return;
        if ((flying || swimming) && Math.hypot(u / 1.5 - 0.3, v / 0.6 - 0.8) < 0.4) put(i, [8, 18, 30], 0.35);
        const body = Math.hypot(u / 0.72, v / (swimming ? 0.24 : 0.42));
        const tail = swimming && u < -0.6 && u > -1 && Math.abs(v) < (-0.55 - u) * 0.8;
        if (body > 1 && !tail) return;
        put(i, times(hue, v < 0 ? 1.45 : 0.85), 0.95);
        if (swimming && body > 0.86) put(i, [220, 240, 250], 0.7);
      });
      break;
    }
    case 'burn':
      disc(R, (i, x, y, d, px, py) => {
        const n = smooth(x * 4 + 30, y * 4 + 30, salt);
        const cold = hue[2] > 200;
        const c = clamp((1 - d - n * 0.45) * 2.6);
        if (c <= 0) return;
        const tongue = cold && Math.sin(Math.atan2(y, x) * 9 + n * 9) * 0.2 + 0.62 > d;
        put(i, tongue ? mix(hue, [255, 255, 255], clamp(0.8 - d * 1.3)) : times(cold ? [70, 74, 84] : hue, 0.7 + dice(px >> 1, py >> 1, salt) * 0.6), cold && tongue ? 1 : c * 0.8);
        if (tongue) shine(i, 1 - d * 0.6, hue);
      });
      break;
  }
}
