import { ASSETS, drawProp } from './assets';
import { floorAt, FLOORS, type Dab } from './floors';
import { groundAt, heightAt, lieAt, type Terrain } from './ground';
import { shine, type Lamp } from './light';
import { cells, clamp, fbm, hash, lerp, noise, span, step } from './noise';
import { concrete, flesh, glass, painted, planks, plated, ribbed, rock, steel, tiled } from './materials';
import { DECK, painterOf, shipAt, type OwnHull } from './own';
import { behind, cellOf, EDGE, northOf, roomOn, slantLine, towerAt, type Hull, type Prop, type Scene, type Tower } from './scene';
import { blend, Brush, rect, rgb, scale, Tile, type Material, type RGB, type Shape } from './tile';

/** Paints any part of a battle map at any size. Neighbouring parts always meet without a seam. */

/** Squares painted around each part, so that shadows and light from next door still fall into it */
const PAD = 3;

const STEEL = rgb('#a7b0b8');
const dab: Dab = { r: 0, g: 0, b: 0, z: 0, shine: 0, er: 0, eg: 0, eb: 0 };

/** Which squares a wall, door, or window touches, to skip the rest quickly. */
function wallsNear(s: Scene): Uint8Array {
  const near = new Uint8Array(s.w * s.h);
  const mark = (x: number, y: number) => { for (let b = y - 1; b <= y + 1; b++) for (let a = x - 1; a <= x + 1; a++) if (a >= 0 && b >= 0 && a < s.w && b < s.h) near[b * s.w + a] = 1; };
  for (let y = 0; y <= s.h; y++) for (let x = 0; x <= s.w; x++) if (s.north[northOf(s, x, y)] || s.west[northOf(s, x, y)]) mark(Math.min(x, s.w - 1), Math.min(y, s.h - 1));
  return near;
}

/** Above 0 where there is solid rock around a cave. Around built chambers it is everything outside their walls. */
export function rockAt(s: Scene, x: number, y: number): number {
  if (s.rooms.length) return roomOn(s, x, y) ? -1 : 0.42;
  const c = s.cave!, wob = 0.9, u = x + (noise(x * 0.8, y * 0.8, c.seed) - 0.5) * wob + (noise(x * 2.4, y * 2.4, c.seed + 2) - 0.5) * 0.3 - 0.5, v = y + (noise(x * 0.8, y * 0.8, c.seed + 1) - 0.5) * wob + (noise(x * 2.4, y * 2.4, c.seed + 3) - 0.5) * 0.3 - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
  const at = (a: number, b: number) => c.inside[clamp(b, 0, s.h - 1) * s.w + clamp(a, 0, s.w - 1)];
  const a = lerp(at(i, j), at(i + 1, j), step(0, 1, fx)), b = lerp(at(i, j + 1), at(i + 1, j + 1), step(0, 1, fx));
  return 0.42 - lerp(a, b, step(0, 1, fy));
}

/** Scales, each lying over the one behind it. */
const scales = (size: number): Material => (u, v, d, seed, o) => {
  painted(u, v, d - 0.3, seed, o);
  let best = Infinity, rim = 0, id = 0;
  for (let k = 0; k < 2; k++) { const r = Math.floor(u / size) + k, y = v / size + (r & 1) * 0.5, c = Math.floor(y), a = (u / size - r + 0.15) * 1.0, b = (y - c - 0.5) * 1.05, q = Math.sqrt(a * a + b * b); if (q < 0.62 && r < best) { best = r; rim = q; id = hash(r, c, seed); } }
  o.m *= (0.84 + id * 0.28) * (1 - step(0.5, 0.62, rim) * 0.5);
  o.bump += (0.62 - rim) * 0.12;
  o.shine += 0.2;
};
/** Plating of large ships: panels of many sizes, trenches full of pipes, and the odd vent. */
const armor = (size: number): Material => (u, v, d, seed, o) => {
  let a = Math.floor(u / size), b = Math.floor(v / (size * 0.62)), w = size, h = size * 0.62, x = u - a * w, y = v - b * h;
  // Some panels are cut into smaller ones, once or twice
  for (let k = 0; k < 2; k++) if (hash(a, b, seed + k * 7) > 0.42) { if (w > h) { w /= 2; const s = x >= w ? 1 : 0; x -= s * w; a = a * 2 + s + 500; } else { h /= 2; const s = y >= h ? 1 : 0; y -= s * h; b = b * 2 + s + 500; } }
  painted(u, v, d - 0.25, seed, o);
  const id = hash(a, b, seed + 40), kind = hash(a, b, seed + 41), edge = Math.min(x, w - x, y, h - y);
  o.m *= 0.76 + id * 0.38;
  o.bump += (id - 0.5) * 0.09 - step(0.045, 0.01, edge) * 0.05;
  o.m *= 1 - step(0.045, 0.012, edge) * 0.55;
  if (edge > 0.05) {
    if (kind > 0.88) { const g = Math.sin((w > h ? u : v) * 44); o.m *= g > 0 ? 0.42 : 0.95; o.bump -= g > 0 ? 0.05 : 0; }
    else if (kind > 0.74) { const c = cells(u * 6.5, v * 6.5, seed, 1); o.m *= 0.55 + c.id * 0.6; o.bump += (c.id - 0.6) * 0.1; }
    else if (edge < 0.1 && Math.hypot((x * 3.2) % 1 - 0.5, (y * 3.2) % 1 - 0.5) < 0.14) { o.m *= 1.25; o.bump += 0.012; }
  }
};
/** Shell in long ridges. */
const shell: Material = (u, v, d, seed, o) => {
  flesh(u, v, d, seed, o);
  const f = u * 1.15 + Math.sin(v * 0.9 + seed) * 0.22, k = f - Math.floor(f);
  o.m *= 0.72 + k * 0.42; o.bump += k * 0.16;
};
/** Smooth plates laid like feathers. */
const vanes: Material = (u, v, d, seed, o) => {
  const f = (u * 0.62 - Math.abs(v - 14) * 0.5) * 1.1, k = f - Math.floor(f), id = hash(Math.floor(f), 1, seed);
  painted(u, v, d - 0.25, seed, o);
  o.m *= (0.88 + id * 0.18) * (1 - step(0.06, 0.01, Math.min(k, 1 - k)) * 0.45); o.bump += k * 0.05; o.shine += 0.35;
};
const PLATE: Record<Hull['style'], Material> = { built: armor(2.6), machined: armor(1.9), winged: vanes, carved: rock, plated: scales(0.9), grown: shell };
const hullPlate = (h: Hull): Material => (h.z === undefined ? PLATE[h.style] : h.organic ? flesh : h.style === 'carved' ? rock : plated(h.style === 'machined' ? 0.75 : 1.1));

/** The outside of a ship: wings and pods, then the main hull in two steps of armor, then paint and lights. */
function paintHull(s: Scene, hull: Hull, b: Brush) {
  const { plate, trim } = hull.colors, mat = hullPlate(hull), top = hull.z ?? 1.62, { shape } = hull;
  const inRoom = (u: number, v: number) => roomOn(s, u, v) > 0;
  const out = (d: (u: number, v: number) => number, box = shape.box) => ({ box, d: (u: number, v: number) => { const k = d(u, v); return k < 0.1 && inRoom(u, v) ? 9 : k; } });
  b.at(0, 0, 0, 1, 0, s.seed);
  for (const p of hull.parts ?? []) {
    const q = p.shape;
    b.fill(out(q.d, q.box), { color: p.color, second: scale(p.color, 1.4), z: p.z, edge: 0.3, drop: Math.min(0.3, p.z * 0.5), mat: p.cargo ? ribbed(0.22) : mat, shine: 0.25 });
    if (p.cargo) continue;
    for (const l of hull.livery ?? []) { const both: Shape = { box: l.box, d: (u, v) => { const d = q.d(u, v); return d > 0.1 ? d : Math.max(l.d(u, v), d + 0.12); } }; b.fill(out(both.d, l.box), { color: trim, second: STEEL, a: 0.82, mat: painted }); }
  }
  if (hull.z !== undefined || hull.organic) {
    b.fill(out(shape.d), { color: plate, second: scale(plate, 1.35), z: top, edge: hull.organic ? 0.7 : 0, drop: hull.organic ? 0.5 : 0, round: hull.organic, cut: true, mat, shine: 0.3 });
  } else {
    // A skirt of darker armor, and thicker plates laid over it
    b.fill(out(shape.d), { color: scale(plate, 0.62), second: scale(plate, 1), z: top - 0.3, edge: 0.22, drop: 0.35, cut: true, mat, shine: 0.3 });
    b.fill(out((u, v) => shape.d(u, v) + 0.52), { color: plate, second: scale(plate, 1.4), z: top, edge: 0.14, drop: 0.24, mat, shine: 0.3 });
  }
  for (const l of hull.livery ?? []) b.fill(out((u, v) => { const d = shape.d(u, v); return d > 0.1 ? d : Math.max(l.d(u, v), d + 0.6); }, l.box), { color: trim, second: STEEL, a: 0.85, mat: painted });
  // A line in the owner's color around it all
  b.fill(out((u, v) => Math.abs(shape.d(u, v) + (hull.z === undefined ? 0.4 : 0.3)) - 0.06), { color: trim, second: STEEL, a: hull.organic ? 0.5 : 1, mat: painted, shine: 0.3 });
  if (hull.z !== undefined) { b.fill(out((u, v) => { const d = shape.d(u, v); return Math.max(d, -d - 0.12); }), { color: scale(plate, 0.7), z: top - 0.17, edge: 0.12, cut: true, mat, shine: 0.3 }); return; }
  const lit = s.look.wear < 0.75, light = s.look.light, bright: RGB = [light[0] ** 2.4 * 1.5, light[1] ** 2.4 * 1.5, light[2] ** 2.4 * 1.5];
  // Portholes, in runs
  if (lit) b.fill(out((u, v) => { const d = shape.d(u, v); if (d < -0.4 || d > -0.1) return 1; const [x, y] = [u * 1.9, v * 1.9], i = Math.floor(x), j = Math.floor(y); return hash(i, j, s.seed + 5) > 0.72 || hash(Math.floor(u / 5), Math.floor(v / 9), s.seed + 6) > 0.62 ? 1 : Math.max(Math.abs(d + 0.24) - 0.045, Math.max(Math.abs(x - i - 0.5), Math.abs(y - j - 0.5)) / 1.9 - 0.13); }), { color: WARM, glow: [1.1, 0.85, 0.5] });
  for (const g of hull.glows ?? []) {
    b.fill(out((u, v) => g.d(u, v) - 0.09, [g.box[0] - 0.2, g.box[1] - 0.2, g.box[2] + 0.2, g.box[3] + 0.2]), { color: scale(plate, 0.4), z: 0.02, a: 0.9 });
    b.fill(out(g.d, g.box), lit ? { color: light, glow: bright } : { color: scale(light, 0.25) });
  }
  if (hull.canopy) { const c = hull.canopy; b.fill(out((u, v) => c.d(u, v) - 0.12, [c.box[0] - 0.2, c.box[1] - 0.2, c.box[2] + 0.2, c.box[3] + 0.2]), { color: scale(plate, 0.45), z: top + 0.05, edge: 0.08, cut: true, mat: steel }); b.fill(out(c.d, c.box), { color: GLASS, second: STEEL, z: top + 0.14, edge: 0.3, drop: 0.18, round: true, cut: true, mat: glass, shine: 0.8, glow: lit ? [light[0] * 0.16, light[1] * 0.16, light[2] * 0.16] : undefined }); }
}
const WARM = rgb('#ffe2a0'), GLASS = rgb('#2f5d78');

/** The lower city: roofs in several depths, streets of light between them, and haze over it all. */
function below(p: NonNullable<Scene['depths']>, x: number, y: number) {
  let r = 0, g = 0, b = 0, far = 1;
  const { seed, haze, glow } = p, add = (c: RGB, k: number) => { r += c[0] * c[0] * k; g += c[1] * c[1] * k; b += c[2] * c[2] * k; };
  // Each level is seen smaller than the one above it, and through more haze
  for (const [w, h, rare, street, near] of [[5.4, 4.6, 0.36, 0.7, 1], [3.1, 2.7, 0.7, 0.5, 0.62], [1.9, 1.6, 1, 0.42, 0.36]] as const) {
    const n = seed + Math.round(w * 100), u = x + near * 13, v = y + near * 7, i = Math.floor(u / w), j = Math.floor(v / h), id = hash(i, j, n), a = u - i * w, c = v - j * h;
    const inset = street * 0.5 + hash(i, j, n + 1) * w * 0.1, d = Math.max(inset - a, a - w + inset, inset - c, c - h + inset);
    if (id < rare && d < 0) {
      const lit = hash(i, j, n + 2), soft = 0.05 + (1 - near) * 0.05, step2 = hash(i, j, n + 5) > 0.45 ? step(-w * 0.17, -w * 0.17 - soft, d) : 0;
      add([0.55, 0.66, 0.86], (0.014 + lit * 0.02 + step2 * 0.02 + (fbm(u * 1.4, v * 1.4, n, 2) - 0.5) * 0.02) * near * (1 + step(-soft * 2.2, -soft, d) * 1.4));
      // A few roofs are lined with light, and here and there a skylight
      if (lit > 0.55) add(lit > 0.8 ? glow : [0.45, 0.75, 1], step(0.07, 0, Math.abs(d + 0.14)) * 0.42 * near);
      const m = Math.floor(u * 1.7), q = Math.floor(v * 1.7), e = Math.max(Math.abs(u * 1.7 - m - 0.5), Math.abs(v * 1.7 - q - 0.5));
      if (hash(m, q, n + 3) > 0.88 && d < -0.35) add(glow, step(0.3, 0.2, e) * 0.3 * near);
      far = 1 - near;
      break;
    }
    if (near < 0.5) {
      // Streets at the very bottom, and what moves along them
      const across = Math.min(a, w - a), down = Math.min(c, h - c), e = Math.min(across, down), run = across < down ? v : u, lane = across < down ? Math.round(u / w) : Math.round(v / h) + 500, k = run * 1.9, car = hash(Math.floor(k), lane, n + 6);
      add(glow, (0.05 + noise(u * 0.4, v * 0.4, n + 7) * 0.17) * (0.35 + step(0.3, 0, e)));
      if (car > 0.55) add(car > 0.78 ? [1, 0.95, 0.85] : [1, 0.3, 0.18], step(0.26, 0.1, Math.abs(k - Math.floor(k) - 0.5)) * step(0.14, 0.04, Math.abs(e - 0.07)) * 0.5);
    }
  }
  const fog = fbm(x * 0.09, y * 0.09, seed + 50, 4), k = 0.035 + step(0.35, 0.75, fog) * 0.09 * (0.45 + far * 0.8);
  dab.er = r * (1 - k * 3) + haze[0] * haze[0] * k * 2.4; dab.eg = g * (1 - k * 3) + haze[1] * haze[1] * k * 2.4; dab.eb = b * (1 - k * 3) + haze[2] * haze[2] * k * 2.4;
}

/** Open space, or a sky full of cloud. */
function beyond(s: Scene, x: number, y: number) {
  dab.r = dab.g = dab.b = dab.z = dab.shine = 0;
  if (s.clouds) {
    const w = fbm(x * 0.05, y * 0.05, s.seed + 3, 3) * 5, n = fbm(x * 0.09 + w, y * 0.22 + w * 0.4, s.seed, 5), e = fbm(x * 0.09 + w + 0.25, y * 0.22 + w * 0.4 + 0.25, s.seed, 5);
    const c = blend(s.clouds.a, s.clouds.b, step(0.3, 0.7, n)), m = 0.34 + n * 0.34 + clamp((n - e) * 5, -0.22, 0.3);
    dab.er = c[0] * c[0] * m; dab.eg = c[1] * c[1] * m; dab.eb = c[2] * c[2] * m;
    return;
  }
  if (s.depths) { below(s.depths, x, y); return; }
  const sp = s.space;
  if (!sp) return;
  const n = fbm(x * 0.045 + 4, y * 0.045, sp.seed, 5), d = fbm(x * 0.1, y * 0.1, sp.seed + 9, 4), k = step(0.42, 0.8, n) * (0.35 + d * 0.65), c = blend(sp.a, sp.b, d);
  let r = 0.006 + c[0] * c[0] * k * 0.2, g = 0.008 + c[1] * c[1] * k * 0.2, b = 0.016 + c[2] * c[2] * k * 0.2;
  for (const [size, rare, r0] of [[2.2, 0.35, 0.055], [0.9, 0.12, 0.035]] as const) {
    const q = cells(x * size, y * size, sp.seed + size * 10, 1);
    if (q.id < rare) { const l = step(r0 * (0.5 + q.id * 2) * size, 0, q.f1) * (0.4 + (q.id / rare) * 0.9), warm = (q.id * 57) % 1; r += l * (0.8 + warm * 0.35); g += l * 0.95; b += l * (1.2 - warm * 0.4); }
  }
  const p = sp.planet;
  if (p) {
    const u = (x - p.x) / p.r, v = (y - p.y) / p.r, m = u * u + v * v;
    if (m < 1) {
      const z = Math.sqrt(1 - m), lit = clamp(-u * 0.62 - v * 0.5 + z * 0.62), f = fbm(u * 3 / (0.6 + z) + 7, v * 3 / (0.6 + z), sp.seed + 21, 5), t = step(0.45, 0.6, f), cl = step(0.55, 0.75, fbm(u * 4 + f * 2, v * 7, sp.seed + 22, 4)), rim = Math.pow(1 - z, 3);
      const base = blend(p.color, scale(p.color, 0.45), t), l2 = lit * lit * (0.75 + f * 0.4);
      r = lerp(base[0] ** 2, 0.8, cl * 0.6) * l2 + rim * lit * 0.35; g = lerp(base[1] ** 2, 0.85, cl * 0.6) * l2 + rim * lit * 0.5; b = lerp(base[2] ** 2, 0.9, cl * 0.6) * l2 + rim * lit * 0.8;
    } else if (m < 1.12) { const h = (1 - (m - 1) / 0.12) ** 3 * clamp(-u * 0.6 - v * 0.5 + 0.35) * 0.35; r += h * 0.4; g += h * 0.7; b += h; }
  }
  dab.er = r; dab.eg = g; dab.eb = b;
}

const seams = plated(0.5);
const WALL_MATS: Record<Scene['walls']['kind'], Material> = { metal: seams, stone: tiled(0.62, 0.3), wood: planks(0.16), concrete, flesh, ancient: tiled(1.2, 0.5, 0.012) };

function paintWalls(s: Scene, t: Tile) {
  const near = wallsNear(s), { px, W, H } = t, w = s.walls, mat = WALL_MATS[w.kind], g = { m: 1, t: 0, bump: 0, shine: 0 };
  // Walls follow the ground they stand on
  const lifts = !!s.terrain && !s.hulls.length && !s.cave;
  const outer = s.hulls.some((h) => h.z === undefined), rim = (a: number, b: number) => outer && [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]].some(([p, q]) => p < 0 || q < 0 || p >= s.w || q >= s.h || !s.cells[q * s.w + p]);
  const row = s.w + 1, thick = w.thick / 2, second = scale(w.cap, 0.55), aa = 0.7 / px;
  for (let j = 0; j < H; j++) {
    const y = t.y0 + (j + 0.5) / px, iy = Math.floor(y);
    if (iy < -1 || iy > s.h) continue;
    for (let i = 0; i < W; i++) {
      const x = t.x0 + (i + 0.5) / px, ix = Math.floor(x), cx = clamp(ix, 0, s.w - 1), cy = clamp(iy, 0, s.h - 1);
      if (!near[cy * s.w + cx]) continue;
      let wall = 9, seam = 9, hull = 9, door = 9, along = 0, glass = 9, low = 9, side = 0, frame = 9;
      for (let b = iy - 1; b <= iy + 2; b++) {
        if (b < 0 || b > s.h) continue;
        for (let a = ix - 1; a <= ix + 2; a++) {
          if (a < 0 || a > s.w) continue;
          const n = s.north[b * row + a], v = s.west[b * row + a];
          const k = a < s.w && b < s.h ? s.slants[b * s.w + a] : 0;
          if (k) {
            const [x0, y0, x1, y1] = slantLine(k, a, b), f = clamp(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / 2), d = span(x - x0 - f * (x1 - x0), y - y0 - f * (y1 - y0));
            if (rim(a, b)) hull = Math.min(hull, d); else wall = Math.min(wall, d);
          }
          if (n) {
            const u = x - a, dx = u < 0 ? -u : u > 1 ? u - 1 : 0, dy = Math.abs(y - b), d = Math.sqrt(dx * dx + dy * dy);
            if (n === EDGE.wall || n === EDGE.secret) { wall = Math.min(wall, d); if (n === EDGE.secret) seam = Math.min(seam, span(Math.min(Math.abs(u), Math.abs(u - 1)), dy * 0.3)); } else if (n === EDGE.hull) hull = Math.min(hull, d); else if (n === EDGE.low) low = Math.min(low, d);
            else if (n === EDGE.door) { if (d < door) { door = d; along = u; side = y - b; } frame = Math.min(frame, span(Math.min(Math.abs(u), Math.abs(u - 1)), dy)); } else if (n === EDGE.window) { glass = Math.min(glass, d); frame = Math.min(frame, span(Math.min(Math.abs(u), Math.abs(u - 1)), dy)); } else if (n === EDGE.gap) frame = Math.min(frame, span(Math.min(Math.abs(u), Math.abs(u - 1)), dy));
          }
          if (v) {
            const u = y - b, dy = u < 0 ? -u : u > 1 ? u - 1 : 0, dx = Math.abs(x - a), d = Math.sqrt(dx * dx + dy * dy);
            if (v === EDGE.wall || v === EDGE.secret) { wall = Math.min(wall, d); if (v === EDGE.secret) seam = Math.min(seam, span(Math.min(Math.abs(u), Math.abs(u - 1)), dx * 0.3)); } else if (v === EDGE.hull) hull = Math.min(hull, d); else if (v === EDGE.low) low = Math.min(low, d);
            else if (v === EDGE.door) { if (d < door) { door = d; along = u; side = x - a; } frame = Math.min(frame, span(Math.min(Math.abs(u), Math.abs(u - 1)), dx)); } else if (v === EDGE.window) { glass = Math.min(glass, d); frame = Math.min(frame, span(Math.min(Math.abs(u), Math.abs(u - 1)), dx)); } else if (v === EDGE.gap) frame = Math.min(frame, span(Math.min(Math.abs(u), Math.abs(u - 1)), dx));
          }
        }
      }
      const q = j * W + i, base = lifts ? Math.max(0, t.z[q]) : 0, ragged = w.kind === 'stone' || w.kind === 'flesh' || s.look.wear > 0.7 ? (noise(x * 5, y * 5, s.seed) - 0.5) * 0.07 : 0;
      const paint = (d: number, z0: number, c: RGB, c2: RGB, m: Material | null, gloss: number, e: RGB | null, edge = 0.05) => {
        const z = z0 + base, cover = clamp(0.5 - d / (2 * aa));
        if (cover <= 0 || z < t.z[q]) return;
        g.m = 1; g.t = 0; g.bump = 0; g.shine = gloss;
        m?.(x, y, d, s.seed, g);
        const fall = d > -edge ? 1 + d / edge : 0;
        t.z[q] += (z - fall * edge + g.bump - t.z[q]) * cover;
        for (const [arr, k] of [[t.r, 0], [t.g, 1], [t.b, 2]] as const) arr[q] += ((c[k] + (c2[k] - c[k]) * g.t) * g.m - arr[q]) * cover;
        t.shine[q] += (g.shine - t.shine[q]) * cover;
        t.er[q] += ((e ? e[0] : 0) - t.er[q]) * cover; t.eg[q] += ((e ? e[1] : 0) - t.eg[q]) * cover; t.eb[q] += ((e ? e[2] : 0) - t.eb[q]) * cover;
        t.gap[q] = 0;
      };
      if (low < 0.12) paint(low - 0.08, 0.6, w.color, w.cap, mat, 0.2, null);
      if (glass < 0.2) { paint(glass - 0.1, 0.8, scale(w.color, 0.8), w.cap, null, 0.3, null); paint(glass - 0.045, 1.1, rgb('#8fd0e0'), STEEL, null, 1, [0.03, 0.07, 0.09]); }
      if (door < 0.2) {
        const plain = w.kind === 'wood' || w.kind === 'stone', c = plain ? s.look.wood : blend(s.look.metal, s.look.tint, 0.35), mid = Math.abs(along - 0.5);
        paint(Math.max(door - 0.085, mid < 0.012 && !plain ? 0.01 : -1), 1.1, scale(c, 0.8), scale(c, 0.5), plain ? planks(0.14) : seams, 0.3, null, 0.03);
        if (!plain && Math.abs(mid - 0.09) < 0.03 && door < 0.05) paint(-1, 1.13, s.look.light, STEEL, null, 0, scale(s.look.light, 0.7));
        if (plain && span(along - 0.82, side) < 0.035) paint(-0.03, 1.2, rgb('#b98d47'), STEEL, null, 0.9, null);
      }
      if (wall < 0.4) { paint(wall - thick + ragged, w.tall, w.color, second, mat, 0.12, null, 0.045); paint(wall - thick + 0.055 + ragged, w.tall + 0.03, w.cap, second, mat, 0.2, null, 0.02); if (seam < 0.05) paint(Math.max(seam - 0.022, wall - thick + 0.03), w.tall + 0.035, scale(w.cap, 0.35), second, null, 0, null, 0.01); }
      if (hull < 0.4) { paint(hull - thick * 1.5 + ragged, w.tall + 0.1, scale(w.color, 0.85), second, mat, 0.2, null, 0.06); paint(hull - thick * 0.9 + ragged, w.tall + 0.14, w.cap, second, mat, 0.3, null, 0.02); }
      if (frame < 0.4) paint(frame - thick - 0.03, w.tall + 0.02, w.cap, second, mat, 0.3, null, 0.04);
    }
  }
}

const FOOTING = armor(3.4), ROOF = plated(1.4), FACADE = plated(0.7);
/** Towers from above: windows along the facade, a parapet, and a roof set into it, sometimes in two steps. */
function paintTower(s: Scene, t: Tower, b: Brush) {
  const cx = t.x + t.w / 2, cy = t.y + t.h / 2, inset = (d: number, r = 0.05) => rect(cx, cy, t.w - d * 2, t.h - d * 2, r), organic = s.look.style === 'grown', stone = s.look.style === 'carved';
  b.at(0, 0, 0, 1, 0, t.seed);
  if (t.plain) { b.at(0, 0, 0, 1, 0, 77); b.fill(inset(0, 0), { color: t.color, second: scale(t.color, 0.6), z: t.z, mat: FOOTING, shine: 0.1 }); return; }
  const roof: Material = organic ? flesh : stone ? tiled(1.6, 0.8) : ROOF, warm = s.look.wear < 0.85;
  b.fill(inset(-0.12, organic ? 0.5 : 0.08), { color: scale(t.color, 0.8), second: STEEL, z: t.z, edge: 0.2, drop: 0.5, cut: true, mat: organic ? flesh : stone ? tiled(0.8, 0.4) : FACADE, shine: 0.15 });
  /** Windows seen edge on, some of them dark */
  const windows = (f: Shape, x: number, y: number, w: number, h: number) => { if (warm) b.fill({ box: f.box, d: (u, v) => { const d = f.d(u, v); if (d < -0.17 || d > -0.05) return 1; const q = Math.abs(u - x) / w > Math.abs(v - y) / h ? v : u, n = Math.floor(q * 3.2); return hash(n, (u > x ? 7 : 0) + (v > y ? 1 : 0), t.seed) > 0.42 ? Math.max(Math.abs(d + 0.11) - 0.035, Math.abs(q * 3.2 - n - 0.5) / 3.2 - 0.1) : 1; } }, { color: WARM, glow: [0.95, 0.72, 0.42] }); };
  windows(inset(-0.12, 0.08), cx, cy, t.w, t.h);
  b.fill(inset(0.16), { color: scale(t.color, 1.35), second: STEEL, z: t.z + 0.05, edge: 0.05, mat: organic ? flesh : steel, shine: 0.2 });
  b.fill(inset(0.34), { color: t.color, second: scale(t.color, 0.6), z: t.z - 0.1, cut: true, mat: roof, shine: 0.1 });
  if (t.lit && warm) { const f = inset(0.25); b.fill({ box: f.box, d: (u, v) => Math.abs(f.d(u, v)) - 0.028 }, { color: t.lit, glow: [t.lit[0] ** 2 * 1.1, t.lit[1] ** 2 * 1.1, t.lit[2] ** 2 * 1.1] }); }
  const q = t.tier;
  if (!q) return;
  const x = q.x + q.w / 2, y = q.y + q.h / 2, part = (d: number) => rect(x, y, q.w - d * 2, q.h - d * 2, 0.06), top = t.z + 0.42;
  b.fill(part(0), { color: scale(t.color, 0.95), second: STEEL, z: top, edge: 0.18, drop: 0.35, mat: organic ? flesh : stone ? tiled(0.8, 0.4) : FACADE, shine: 0.2 });
  windows(part(0), x, y, q.w, q.h);
  if (q.glass) {
    // A roof of glass over a lit hall
    const f = part(0.32), cell = 0.8;
    b.fill(part(0.24), { color: scale(t.color, 0.55), z: top + 0.04, edge: 0.04, mat: steel, shine: 0.3 });
    b.fill({ box: f.box, d: (u, v) => { const k = Math.abs(((u - x) / cell + 90.5) % 1 - 0.5) * cell, l = Math.abs(((v - y) / cell + 90.5) % 1 - 0.5) * cell; return Math.max(f.d(u, v), 0.045 - k, 0.045 - l); } }, { color: scale(GLASS, 1.2), second: STEEL, z: top + 0.07, edge: 0.05, mat: glass, shine: 0.9, glow: warm ? [0.34, 0.26, 0.15] : undefined });
  } else { b.fill(part(0.2), { color: scale(t.color, 1.35), second: STEEL, z: top + 0.04, edge: 0.05, mat: organic ? flesh : steel, shine: 0.2 }); b.fill(part(0.34), { color: scale(t.color, 1.12), second: scale(t.color, 0.6), z: top - 0.08, cut: true, mat: roof, shine: 0.1 }); }
}

/** Share of a lamp's light that walls let through to a place. */
export function clearance(s: Scene) {
  const row = s.w + 1;
  const ray = (x0: number, y0: number, x1: number, y1: number): number => {
    let x = Math.floor(x0), y = Math.floor(y0);
    const ex = Math.floor(x1), ey = Math.floor(y1), dx = x1 - x0, dy = y1 - y0, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    const tx = Math.abs(1 / (dx || 1e-9)), ty = Math.abs(1 / (dy || 1e-9));
    let mx = (dx > 0 ? x + 1 - x0 : x0 - x) * tx, my = (dy > 0 ? y + 1 - y0 : y0 - y) * ty, through = 1;
    for (let i = 0; i < 60 && (x !== ex || y !== ey); i++) {
      let e: number;
      if (mx < my) { e = inside(sx > 0 ? x + 1 : x, y) ? s.west[y * row + (sx > 0 ? x + 1 : x)] : 0; x += sx; mx += tx; } else { e = inside(x, sy > 0 ? y + 1 : y) ? s.north[(sy > 0 ? y + 1 : y) * row + x] : 0; y += sy; my += ty; }
      if (e === EDGE.wall || e === EDGE.hull || e === EDGE.door || e === EDGE.slant || e === EDGE.secret) return 0;
      if (e === EDGE.window) through *= 0.8;
      if (s.cave && x >= 0 && y >= 0 && x < s.w && y < s.h && !s.cave.inside[y * s.w + x] && (x !== ex || y !== ey)) through *= 0.12;
      if (through < 0.05) return 0;
    }
    // Behind a slanted wall it is as dark as in the next room
    const k = ex >= 0 && ey >= 0 && ex < s.w && ey < s.h ? s.slants[ey * s.w + ex] : 0;
    return k && behind(k, x1 - ex, y1 - ey) ? 0 : through;
  };
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= s.w && y <= s.h;
  return (x: number, y: number, lamp: Lamp): number => {
    const dx = lamp.x - x, dy = lamp.y - y, d = span(dx, dy) || 1, k = Math.min(0.3, d * 0.4) / d;
    // Walls themselves are lit from the side the lamp is on
    const u = x + dx * k, v = y + dy * k, ox = (-dy / d) * 0.22, oy = (dx / d) * 0.22;
    return (ray(lamp.x, lamp.y, u, v) * 2 + ray(lamp.x + ox, lamp.y + oy, u, v) + ray(lamp.x - ox, lamp.y - oy, u, v)) / 4;
  };
}

/** Order in which things are painted: what lies flat first, then by height. */
const layer = (kind: string) => { const a = ASSETS[kind]; return !a ? 0 : kind === 'pad' || kind === 'rug' || kind === 'blood' || kind === 'scorch' || kind === 'web' ? -1 : a.cover; };

export interface Painter { paint: (x: number, y: number, w: number, h: number, px: number) => { width: number; height: number; data: Uint8ClampedArray } }

/** Height that something stands at. On rough rock it rests on the highest points beneath it. */
function footing(t: Terrain, p: Prop) {
  const l = lieAt(t, p.x, p.y), low = Math.max(-0.1, l.h);
  if (l.crag < 0.5) return low;
  let top = low;
  for (const [u, v] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.35], [0, -0.35], [0.9, 0], [-0.9, 0]]) { const x = p.x + (u * Math.cos(p.turn) - v * Math.sin(p.turn)) * p.k, y = p.y + (u * Math.sin(p.turn) + v * Math.cos(p.turn)) * p.k; if (lieAt(t, x, y).crag > 0.5) top = Math.max(top, heightAt(t, x, y)); }
  return top;
}

/** A ship from somebody's own picture: raised off the ground, torn where it is torn, with soot, dirt, and earth heaped against it. */
function paintOwn(s: Scene, o: OwnHull, t: Tile) {
  const read = painterOf(o.plan, t.px), c = [0, 0, 0], g = { m: 1, t: 0, bump: 0, shine: 0 }, n = o.seed, plate = plated(1.1);
  for (let j = 0; j < t.H; j++) {
    const y = t.y0 + (j + 0.5) / t.px;
    for (let i = 0; i < t.W; i++) {
      const x = t.x0 + (i + 0.5) / t.px, f = shipAt(o, x, y), q = j * t.W + i;
      if (f.d > 1.2) continue;
      if (f.d >= 0) {
        // Pushed up along the hull, more toward the bow
        if (t.gap[q] || f.hull < 0) continue;
        const heap = step(1.1, 0, f.d) * (0.1 + noise(x * 0.9, y * 0.9, n) * 0.26);
        t.z[q] += heap;
        const m = 1 - step(0.45, 0, f.d) * 0.3;
        t.r[q] *= m; t.g[q] *= m; t.b[q] *= m;
        continue;
      }
      const { x: u, y: v, hull, torn } = f;
      if (read) read(u, v, c); else { g.m = 1; g.bump = 0; plate(u, v, f.d, n, g); for (let k = 0; k < 3; k++) c[k] = o.plate[k] * g.m; }
      let z = DECK + step(0, -0.1, hull) * step(-0.42, -0.2, hull) * 0.55 - step(-0.09, 0, hull) * 0.2, m = 1;
      // Bent and burnt where it tore
      const lip = step(-0.32, -0.04, torn);
      if (lip > 0) { z += lip * (noise(x * 5, y * 5, n + 1) - 0.35) * 0.32; m *= 1 - lip * 0.5; }
      const soot = step(-4.5 * o.worn - 0.6, -0.2, torn) * step(0.25, 0.7, fbm(x * 0.55, y * 0.55, n + 2, 4)), smear = step(0.6, 0.85, fbm(x * 0.22, y * 0.5, n + 3, 4)) * o.worn;
      m *= 1 - Math.max(soot * 0.72, smear * 0.42);
      const scratch = step(0.045, 0.01, Math.abs(fbm(x * 0.35, y * 1.7, n + 4, 3) - 0.5)) * step(0.52, 0.7, noise(x * 0.4, y * 0.4, n + 5)) * o.worn;
      m *= 1 - scratch * 0.3; z -= scratch * 0.03;
      // Whatever the ground is made of was thrown over its sides
      const dirt = t.gap[q] ? 0 : step(0.56, 0.66, fbm(x * 0.7, y * 0.7, n + 6, 4) + step(-2.2, 0, hull) * 0.2 + step(7, 0, u) * 0.1 - 0.12) * (0.35 + o.worn * 0.6);
      t.r[q] = lerp(c[0] * m, t.r[q], dirt); t.g[q] = lerp(c[1] * m, t.g[q], dirt); t.b[q] = lerp(c[2] * m, t.b[q], dirt);
      t.z[q] = z + dirt * (0.03 + noise(x * 3, y * 3, n + 7) * 0.07); t.shine[q] = 0.12 * (1 - dirt); t.er[q] = t.eg[q] = t.eb[q] = 0; t.gap[q] = 0;
    }
  }
}

/** Prepares a scene once, to paint its parts one after another. */
export function painter(s: Scene): Painter {
  const props = s.props.map((p, i) => ({ p, i, l: layer(p.kind) })).sort((a, b) => a.l - b.l || a.i - b.i).map(({ p }) => ({ p, base: s.terrain && !s.cells[cellOf(s, clamp(Math.floor(p.x), 0, s.w - 1), clamp(Math.floor(p.y), 0, s.h - 1))] ? footing(s.terrain, p) : 0 }));
  // What is bolted to a hull stands on its plating
  for (const q of props) { const { x, y } = q.p, on = towerAt(s, x, y); if (on) { q.base = on.z - 0.1; continue; } if (!s.cells[cellOf(s, clamp(Math.floor(x), 0, s.w - 1), clamp(Math.floor(y), 0, s.h - 1))]) for (const h of s.hulls) { if (h.shape.d(x, y) < 0.05) q.base = h.z ?? 1.62; else for (const p of h.parts ?? []) if (p.shape.d(x, y) < 0.2) q.base = p.z; } }
  if (s.own) for (const q of props) if (shipAt(s.own, q.p.x, q.p.y).d < 0) q.base = DECK;
  const clear = clearance(s), roomFloor = new Map(s.rooms.map((r) => [r.id, r.floor]));
  const floorLook = { metal: s.look.metal, tint: s.look.tint, soil: rgb('#5a452f'), wear: s.look.wear, slab: s.look.slab };
  return {
    paint(x0, y0, w, h, px) {
      const pad = Math.ceil(PAD * px), W = Math.round(w * px) + pad * 2, H = Math.round(h * px) + pad * 2, t = new Tile(x0 - pad / px, y0 - pad / px, W, H, px);
      const b = new Brush(t);
      for (let j = 0; j < H; j++) {
        const y = t.y0 + (j + 0.5) / px, iy = Math.floor(y);
        for (let i = 0; i < W; i++) {
          const x = t.x0 + (i + 0.5) / px, ix = Math.floor(x), q = j * W + i;
          const room = ix >= 0 && iy >= 0 && ix < s.w && iy < s.h ? roomOn(s, x, y) : 0;
          let solid = 0;
          if (s.cave) solid = rockAt(s, x, y);
          // Past the first square of the margin, all that reaches the picture is a shadow
          if (i < pad - px || j < pad - px || i >= W - pad + px || j >= H - pad + px) {
            const h = room ? 0 : s.terrain ? heightAt(s.terrain, x, y) : 0;
            t.z[q] = s.cave ? lerp(h, step(0, 0.16, solid) * 1.7 + 0.15, step(-0.06, 0, solid)) : h;
            continue;
          }
          if (room && FLOORS.indexOf(roomFloor.get(room) ?? 'none') > 0) floorAt(roomFloor.get(room)!, x, y, s.seed + (s.cave ? 0 : room * 31), floorLook, dab);
          else if (s.terrain) { if (!groundAt(s.terrain, x, y, dab)) { beyond(s, x, y); t.gap[q] = 1; } } else { beyond(s, x, y); t.gap[q] = 1; }
          t.r[q] = dab.r; t.g[q] = dab.g; t.b[q] = dab.b; t.z[q] = dab.z; t.shine[q] = dab.shine; t.er[q] = dab.er; t.eg[q] = dab.eg; t.eb[q] = dab.eb;
          if (s.cave && solid > -0.06) {
            // Loose stone at the foot, then a wall of rock that goes dark away from the light
            const g = { m: 1, t: 0, bump: 0, shine: 0 }, up = step(0, 0.16, solid), deep = step(0.2, 0.42, solid), foot = step(-0.06, 0, solid);
            rock(x * 0.8, y * 0.8, 0, s.cave.seed, g);
            const m = g.m * lerp(1, 0.62, deep), c = s.cave.rock;
            t.r[q] = lerp(t.r[q], c[0] * m, foot); t.g[q] = lerp(t.g[q], c[1] * m, foot); t.b[q] = lerp(t.b[q], c[2] * m, foot);
            t.z[q] = lerp(t.z[q], up * 1.7 + g.bump * 0.8 + fbm(x, y, 5, 2) * 0.3, foot); t.shine[q] *= 1 - foot; t.er[q] *= 1 - foot; t.eg[q] *= 1 - foot; t.eb[q] *= 1 - foot; t.gap[q] = 0;
          }
        }
      }
      if (s.own) paintOwn(s, s.own, t);
      for (const hull of s.hulls) paintHull(s, hull, b);
      paintWalls(s, t);
      for (const w of s.towers ?? []) if (w.x - 1 < t.x0 + W / px && w.y - 1 < t.y0 + H / px && w.x + w.w + 1 > t.x0 && w.y + w.h + 1 > t.y0) paintTower(s, w, b);
      for (const { p, base } of props) drawProp(b, p, s.look, base);
      return { width: W - pad * 2, height: H - pad * 2, data: shine(t, pad, s.air, s.lamps, clear) };
    },
  };
}

