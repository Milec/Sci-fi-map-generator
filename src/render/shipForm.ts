import { hashString, PRNG } from '../sim/prng';
import type { FleetShipComposition } from '../types/galaxy';
import type { BuildStyle, Point } from './plan';

/** The shape of a ship: one description for its picture and for its deck maps, so that both show the same ship.
 *  Along the ship 0 is the bow and 1 the stern; across it 1 is half the beam of the main hull, starboard positive. */

export type ShipRole = keyof FleetShipComposition | 'freighter' | 'flagship';

export interface ShipPart {
  points: Point[];
  /** Rounded, as grown things are */
  curve?: boolean;
  /** Height, where 1 is the top of the main hull */
  level: number;
  /** Brightness against the plating, and the share of the nation's color */
  tone: number;
  tint: number;
  /** Boxes of cargo in their own colors */
  cargo?: number;
}
export interface ShipForm {
  /** Half the outline of the main hull, from bow to stern */
  hull: Point[];
  curve: boolean;
  /** Everything around the main hull, lowest first */
  parts: ShipPart[];
  engines: { x: number; y: number; r: number }[];
  guns: { x: number; y: number; k: number }[];
  /** Strips of light, in pairs of points */
  glows: Point[][];
  /** Lamps at the tips: red to port, green to starboard */
  lamps: { x: number; y: number; side: -1 | 1 }[];
  /** Painted in the nation's color across hull and parts */
  livery: Point[][];
  canopy: Point[];
  /** The nation's plating against that of others: dark, plain, or pale */
  shade: number;
  /** Furthest forward, furthest aft, and furthest out */
  reach: { bow: number; stern: number; side: number };
}

const SIZE: Record<ShipRole, number> = { corvettes: 0, destroyers: 1, cruisers: 2, battleships: 3, flagship: 4, freighter: 1 };

export function shipForm(style: BuildStyle, role: ShipRole, yard: string): ShipForm {
  // What the whole nation builds alike, and what sets the class apart
  const house = new PRNG(hashString(`${yard}|yard-form`)), rng = new PRNG(hashString(`${yard}|${role}|form`)), size = SIZE[role], cargo = role === 'freighter';
  // Escorts are built to another pattern than the ships they guard
  const kind = (house.int(0, 2) + (size < 2 && !cargo ? 1 : 0)) % 3, sweep = house.range(-0.04, 0.05), j = (by: number) => rng.range(-by, by);
  const parts: ShipPart[] = [], engines: ShipForm['engines'] = [], guns: ShipForm['guns'] = [], glows: Point[][] = [], lamps: ShipForm['lamps'] = [], livery: Point[][] = [];
  const flip = (p: Point[], s: number): Point[] => p.map(([x, y]) => [x, y * s]);
  const pair = (points: Point[], level: number, tone = 1, tint = 0, curve = false) => { for (const s of [-1, 1]) parts.push({ points: flip(points, s), level, tone, tint, curve }); };
  const strip = (...p: Point[]) => { for (const s of [-1, 1]) glows.push(flip(p, s)); };
  const paint = (p: Point[]) => { for (const s of [-1, 1]) livery.push(flip(p, s)); };
  const lamp = (x: number, y: number) => { for (const side of [-1, 1] as const) lamps.push({ x, y: y * side, side }); };
  const drive = (x: number, y: number, r: number) => { if (y) for (const s of [-1, 1]) engines.push({ x, y: y * s, r }); else engines.push({ x, y, r }); };
  const gun = (x: number, y: number, k = 1) => { if (y) for (const s of [-1, 1]) guns.push({ x, y: y * s, k }); else guns.push({ x, y, k }); };
  let hull: Point[], canopy: Point[], curve = false;

  if (cargo) {
    hull = [[0, 0.3], [0.03, 0.5], [0.13, 0.58], [0.17, 0.66], [0.2, 0.98], [0.23, 1], [0.79, 1], [0.82, 0.74], [0.86, 0.72], [0.89, 0.9], [0.97, 0.88], [1, 0.72]];
    // Boxes in racks along both sides
    const n = 6;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) { if (rng.chance(0.12)) continue; const a = 0.225 + (i * 0.555) / n, b = a + 0.555 / n - 0.008; parts.push({ points: [[a, s * 1.03], [b, s * 1.03], [b, s * 1.42], [a, s * 1.42]], level: 0.82, tone: 1, tint: 0, cargo: rng.int(0, 5) }); }
    pair([[0.2, 1.4], [0.21, 1.52], [0.79, 1.52], [0.8, 1.4]], 0.6, 0.6);
    for (const x of [0.215, 0.5, 0.785]) pair([[x - 0.012, 0.9], [x + 0.012, 0.9], [x + 0.012, 1.5], [x - 0.012, 1.5]], 0.9, 0.7);
    pair([[0.86, 0.6], [0.88, 1.1], [0.99, 1.16], [1.03, 1.02], [1.03, 0.7]], 0.75, 0.75);
    if (style === 'grown') pair([[0.04, 0.5], [-0.04, 0.62], [-0.1, 0.42], [-0.05, 0.42], [0.01, 0.34]], 0.6, 0.8, 0.25, true);
    else if (style === 'plated' || style === 'carved') pair([[0.05, 0.5], [-0.05, 0.66], [0.02, 0.36]], 0.7, 0.8, 0.2);
    else pair([[0.02, 0.44], [0.05, 0.8], [0.09, 0.8], [0.11, 0.5]], 0.7, 0.8, 0.3);
    canopy = [[0.012, 0.22], [0.012, -0.22], [0.04, -0.32], [0.05, 0], [0.04, 0.32]];
    drive(1.03, 0.88, 0.2); drive(1.01, 0.34, 0.24);
    paint([[0.05, 0], [0.09, 0.7], [0.12, 0.7], [0.08, 0]]); paint([[0.83, 0], [0.83, 0.95], [0.86, 0.95], [0.86, 0]]);
    strip([0.23, 1.47], [0.77, 1.47]);
    lamp(0.8, 1.5); lamp(0.05, 0.6);
    if (style === 'grown') curve = true;
  } else switch (style) {
    case 'built': {
      hull = [[0, 0.16], [0.025, 0.3], [0.1, 0.44], [0.18, 0.64], [0.33, 0.7 + j(0.04)], [0.39, 0.9], [0.5, 1], [0.73, 1], [0.79, 0.8], [0.9, 0.8], [0.95, 0.7], [1, 0.62]];
      // A forked bow around the main gun
      pair([[-0.09 - size * 0.012, 0.2], [0.02, 0.14], [0.22, 0.5], [0.25, 0.84], [0.17, 0.82], [0.02, 0.56], [-0.075 - size * 0.012, 0.36]], 0.8, 0.9);
      if (kind < 2) {
        // Engines on pylons, well clear of the hull
        const out = 1.5 + house.range(0, 0.16);
        pair([[0.5 + sweep, 0.8], [0.58 + sweep, out], [0.68 + sweep, out], [0.76, 0.8]], 0.55, 0.62);
        pair([[0.38 + sweep, out - 0.06], [0.43 + sweep, out - 0.22], [0.94, out - 0.22], [1.03, out - 0.12], [1.03, out + 0.16], [0.94, out + 0.24], [0.5 + sweep, out + 0.24], [0.42 + sweep, out + 0.12]], 0.88, 1.05);
        pair([[0.62, out + 0.18], [0.84, out + 0.18], [1.08, out + 0.52], [1.0, out + 0.52], [0.8, out + 0.3]], 0.6, 0.8, 0.55);
        strip([0.5 + sweep, out + 0.02], [0.9, out + 0.02]);
        drive(1.04, out + 0.02, 0.2); lamp(1.05, out + 0.5);
        gun(0.5 + sweep, out + 0.02, 0.6);
      } else {
        // Broad strakes that end in fins
        pair([[0.26, 0.6], [0.5, 1.2], [0.78, 1.66], [1.02, 1.8], [0.98, 1.4], [0.93, 1.1], [0.92, 0.7]], 0.62, 0.82);
        pair([[0.5, 0.95], [0.72, 1.36], [0.9, 1.5], [0.88, 1.08], [0.86, 0.8]], 0.8, 1.05);
        pair([[0.8, 1.6], [0.98, 1.96], [1.12, 2], [1.02, 1.72]], 0.75, 0.8, 0.6);
        strip([0.52, 1.14], [0.92, 1.62]);
        drive(0.97, 1.12, 0.17); lamp(1.11, 1.96);
        gun(0.72, 1.18, 0.7);
      }
      pair([[0.82, 0.66], [1.08, 0.92], [1.12, 0.74], [1.0, 0.44]], 0.72, 0.78);
      if (size >= 2) pair([[0.3, 0.6], [0.32, 1.02], [0.36, 1.12], [0.46, 1.12], [0.48, 0.9]], 0.92, 0.88);
      canopy = [[0.018, 0.14], [0.018, -0.14], [0.05, -0.2], [0.075, 0], [0.05, 0.2]];
      drive(1.01, 0.38, 0.22); if (size > 1) drive(1.01, 0, 0.15);
      break;
    }
    case 'winged': {
      hull = [[0, 0.03], [0.05, 0.24], [0.12, 0.5], [0.24, 0.7], [0.5, 0.78 + j(0.03)], [0.66, 0.96], [0.78, 1], [0.92, 0.88], [1, 0.58]];
      // Wings of overlapping blades, like the feathers of a bird
      const blades = 4 + (size > 1 ? 1 : 0), ahead = kind === 1;
      for (let i = blades - 1; i >= 0; i--) {
        const f = i / (blades - 1), root = 0.3 + f * 0.36, span = 2 - f * 0.62, tip = ahead ? 0.36 + f * 0.42 : 0.92 + f * 0.17 + sweep;
        pair(ahead ? [[root + 0.1, 0.6], [tip, span * 0.92], [tip - 0.03, span], [tip + 0.13, span * 0.94], [root + 0.3, 0.6]] : [[root, 0.6], [root + 0.2, 1.05 - f * 0.1], [tip - 0.04, span - 0.05], [tip + 0.06, span], [tip - 0.05, span * 0.76], [root + 0.2, 0.6]], 0.42 + (1 - f) * 0.4, 0.82 + (1 - f) * 0.3, i % 2 ? 0.45 : 0.04);
      }
      lamp(ahead ? 0.36 : 0.96, 1.95);
      pair([[0.07, 0.24], [0.2, 0.98], [0.27, 1.04], [0.26, 0.5]], 0.7, 1, 0.5);
      pair([[0.86, 0.5], [1.12, 0.86], [1.2, 0.84], [1.06, 0.36]], 0.6, 0.9, 0.35);
      parts.push({ points: [[-0.1, 0], [0.04, 0.09], [0.04, -0.09]], level: 0.8, tone: 0.6, tint: 0 });
      strip([0.5, 0.88], [ahead ? 0.47 : 0.88, 1.72]);
      canopy = [[0.05, 0], [0.09, 0.13], [0.14, 0.13], [0.17, 0], [0.14, -0.13], [0.09, -0.13]];
      drive(1.02, 0.3, 0.24); drive(0.95, 0.74, 0.15); if (size > 2) drive(1.04, 0, 0.14);
      gun(0.62, 1.12, 0.6);
      break;
    }
    case 'machined': {
      hull = [[0, 0.52], [0.09, 0.52], [0.09, 0.68], [0.25, 0.68], [0.25, 1], [0.52, 1], [0.52, 0.76], [0.6, 0.76], [0.6, 0.96], [0.9, 0.96], [0.9, 0.7], [1, 0.7]];
      // Slabs of armor held off the hull, with light in the gap between
      const gap = 1.16, a = 0.14 + house.range(0, 0.06), b = 0.6 + (kind === 1 ? 0.12 : 0);
      for (const x of [a + 0.08, b - 0.1]) pair([[x, 0.6], [x + 0.045, 0.6], [x + 0.045, gap + 0.12], [x, gap + 0.12]], 0.5, 0.5);
      pair([[a, gap], [b, gap], [b, 1.46], [b - 0.05, 1.56], [a + 0.1, 1.56], [a, 1.4]], 0.92, 0.95);
      pair([[a + 0.12, 1.24], [b - 0.08, 1.24], [b - 0.08, 1.44], [a + 0.12, 1.44]], 1.02, 0.72);
      strip([a + 0.02, 1.08], [b - 0.02, 1.08]);
      if (kind !== 1 || size > 1) { pair([[0.7, 0.7], [0.74, 0.7], [0.74, 1.3], [0.7, 1.3]], 0.5, 0.5); pair([[b + 0.05, 1.12], [1.02, 1.12], [1.02, 1.36], [b + 0.1, 1.36], [b + 0.05, 1.26]], 0.8, 0.85, 0.2); drive(1.03, 1.24, 0.11); lamp(1, 1.3); }
      // Rails of the main gun
      pair([[-0.12 - size * 0.01, 0.2], [0.12, 0.2], [0.12, 0.44], [-0.1 - size * 0.01, 0.44]], 0.86, 0.8);
      strip([-0.1, 0.13], [0.04, 0.13]);
      lamp(a + 0.02, 1.5);
      canopy = [[0.03, 0.34], [0.03, -0.34], [0.055, -0.34], [0.055, 0.34]];
      drive(1.01, 0.44, 0.2); drive(1.01, 0, 0.2);
      gun((a + b) / 2, 1.34, 0.75); if (size > 1) gun(a + 0.08, 1.34, 0.6);
      break;
    }
    case 'carved': {
      hull = [[0, 0.02], [0.1, 0.44], [0.26, 0.7], [0.4, 0.78 + j(0.04)], [0.54, 1], [0.76, 0.9], [0.92, 0.74], [1, 0.4]];
      // Shards that keep pace with the ship, held by nothing anyone can see
      const far = house.range(0, 0.14);
      pair([[0.02 - far * 0.3, 0.72], [0.3, 1.02], [0.6, 1.3], [0.95, 1.36 + far], [1.08, 1.6 + far], [0.7, 1.72 + far], [0.36, 1.36]], 0.8, 0.95);
      pair([[0.3, 1.14], [0.6, 1.42], [0.94, 1.5 + far], [0.68, 1.62 + far], [0.4, 1.32]], 0.95, 1.15);
      if (kind || size > 1) { pair([[0.5, 1.8 + far], [0.74, 1.86 + far], [0.86, 2.04 + far], [0.6, 1.98 + far]], 0.6, 0.85); pair([[0.86, 1.02], [1.2, 1.16], [1.02, 0.84]], 0.65, 0.9); }
      pair([[-0.13, 0.08], [0.04, 0.24], [0.12, 0.62], [0.03, 0.56], [-0.08, 0.3]], 0.75, 0.85);
      strip([0.1, 0.86], [0.42, 1.0], [0.62, 1.2], [0.9, 1.22]);
      lamp(1.04, 1.58 + far);
      canopy = [[0.06, 0], [0.1, 0.16], [0.14, 0], [0.1, -0.16]];
      drive(0.99, 0, 0.26); drive(0.98, 0.52, 0.16);
      gun(0.62, 1.52 + far / 2, 0.75);
      break;
    }
    case 'grown': {
      curve = true;
      hull = [[0, 0.1], [0.05, 0.46], [0.17, 0.76], [0.28, 0.64], [0.42, 0.96 + j(0.03)], [0.56, 0.8], [0.7, 1.04], [0.84, 0.76], [0.95, 0.56], [1, 0.24]];
      // Membranes stretched between long ribs
      const ribs = 4 + (size > 1 ? 1 : 0), tip = (i: number): Point => { const f = i / (ribs - 1); return [0.42 + f * 0.72 + sweep, 1.94 - f * f * 1.0]; }, root = (i: number): Point => [0.26 + (i / (ribs - 1)) * 0.58, 0.6];
      for (let i = 0; i < ribs - 1; i++) { const [a, b, c, d] = [root(i), tip(i), tip(i + 1), root(i + 1)]; pair([a, b, [(b[0] + c[0]) / 2 - 0.03, (b[1] + c[1]) / 2 - 0.3], c, d], 0.32, 0.55, 0.6); }
      for (let i = 0; i < ribs; i++) { const [a, b] = [root(i), tip(i)], m: Point = [(a[0] + b[0]) / 2 - 0.05, (a[1] + b[1]) / 2 + 0.12]; pair([[a[0] - 0.035, a[1]], [m[0] - 0.028, m[1]], [b[0] + 0.02, b[1] + 0.05], [m[0] + 0.024, m[1] - 0.05], [a[0] + 0.035, a[1]]], 0.6, 0.9, 0.12, true); if (i < ribs - 1) lamp(b[0], b[1]); }
      // Mandibles
      pair([[0.14, 0.5], [0.08, 0.86], [-0.05, 0.92], [-0.15, 0.62], [-0.17, 0.2], [-0.11, 0.46], [-0.03, 0.62], [0.05, 0.4]], 0.85, 1.05, 0.05, true);
      if (kind) pair([[-0.08, 0.72], [-0.12, 0.5], [-0.02, 0.62]], 0.9, 1.3);
      pair([[0.9, 0.3], [1.06, 0.62], [1.2, 0.56], [1.3, 0.24], [1.18, 0.4], [1.04, 0.36]], 0.6, 0.85, 0.1, true);
      for (const [x, y] of [[0.17, 0.52], [0.42, 0.68], [0.56, 0.58], [0.7, 0.74], [0.84, 0.5]] as Point[]) strip([x, y], [x + 0.03, y + 0.01]);
      canopy = [[0.03, 0.22], [0.05, 0.36], [0.08, 0.34], [0.07, 0.2]];
      drive(1.0, 0, 0.22); drive(0.96, 0.4, 0.15);
      gun(0.42, 0.8, 0.6);
      break;
    }
    default: {
      hull = [[0, 0.24], [0.06, 0.46], [0.15, 0.52], [0.17, 0.72], [0.33, 0.74], [0.35, 0.88], [0.53, 0.88 + j(0.03)], [0.55, 1], [0.75, 1], [0.78, 0.86], [0.91, 0.82], [1, 0.5]];
      // Rows of scutes, each half under the one before
      const n = 6;
      for (let i = n - 1; i >= 0; i--) { const t = 0.16 + i * 0.12, g = Math.sin(((i + 1) / (n + 1)) * Math.PI) * 0.62; pair([[t, 0.55], [t + 0.03, 0.98], [t + 0.16 + sweep, 1.04 + g], [t + 0.3 + sweep, 1.08 + g * 1.15], [t + 0.2, 0.86 + g * 0.4], [t + 0.18, 0.55]], 0.55 + (n - i) * 0.05, 0.75 + (n - i) * 0.07, i % 2 ? 0.28 : 0); }
      // Jaws, and horns swept back or forward
      pair([[0.1, 0.44], [0.02, 0.5], [-0.12, 0.34], [-0.17 - size * 0.01, 0.12], [-0.05, 0.16], [0.03, 0.24]], 0.8, 0.95);
      pair(kind === 1 ? [[0.14, 0.5], [0.16, 0.9], [0.3, 1.3], [0.52, 1.46], [0.34, 1.12], [0.26, 0.7]] : [[0.2, 0.62], [0.12, 1.0], [-0.02, 1.22], [-0.16, 1.24], [-0.02, 1.02], [0.05, 0.76], [0.08, 0.5]], 0.95, 1.1, 0.15);
      pair([[0.84, 0.6], [1.08, 1.0], [1.24, 1.06], [1.1, 0.7], [1.0, 0.4]], 0.7, 0.85, 0.35);
      strip([0.2, 0.84], [0.32, 0.86]); strip([0.38, 0.98], [0.52, 1.0]); strip([0.58, 1.1], [0.74, 1.12]);
      lamp(1.2, 1.03);
      canopy = [[0.05, 0.12], [0.07, 0.3], [0.11, 0.34], [0.1, 0.14]];
      drive(1.0, 0.28, 0.24); if (size > 1) drive(0.97, 0.66, 0.13);
      gun(0.62, 1.16, 0.7);
    }
  }
  if (!cargo) {
    // Guns down the back and along the shoulders, more on bigger ships
    for (let i = 0; i < 1 + size; i++) gun(0.3 + (i * 0.5) / (1 + size), 0.5, 1 - size * 0.09);
    if (size > 2) {
      gun(0.5, 0, 1.1);
      // Batteries on the flanks of the largest ships
      if (style === 'grown') pair([[0.1, 0.6], [0.16, 1.1], [0.05, 1.36], [-0.09, 1.3], [0.01, 1.16], [0.05, 0.92], [0.02, 0.6]], 0.7, 0.85, 0.2, true);
      else { pair([[0.32, 0.7], [0.36, 1.26], [0.41, 1.34], [0.56, 1.34], [0.61, 1.26], [0.64, 0.7]], 1.01, 0.85); gun(0.41, 1.14, 0.8); gun(0.53, 1.14, 0.8); }
    }
    if (size > 3) {
      // A crown of fins, so that everyone knows who is aboard
      pair([[0.74, 0.7], [0.86, 1.34], [1.02, 1.78], [1.24, 1.92], [1.12, 1.4], [1.04, 0.9]], 0.5, 0.9, 0.75, style === 'grown');
      parts.push({ points: [[bowOf(parts) - 0.05, 0], [0.02, 0.1], [0.16, 0.12], [0.16, -0.12], [0.02, -0.1]], level: 0.9, tone: 1.15, tint: 0.5 });
    }
    // Livery: bands, a chevron, or a painted bow
    const look = house.int(0, 2), at = 0.24 + house.range(0, 0.08);
    if (look === 0) { paint([[at, 0], [at + 0.06, 2.2], [at + 0.11, 2.2], [at + 0.05, 0]]); paint([[at + 0.07, 0], [at + 0.13, 2.2], [at + 0.145, 2.2], [at + 0.085, 0]]); }
    else if (look === 1) { paint([[0.76, 0], [0.88, 2.2], [0.96, 2.2], [0.84, 0]]); paint([[0.1, 0.3], [0.7, 0.62], [0.7, 0.72], [0.1, 0.42]]); }
    else { paint([[-0.2, 0], [0.13, 0], [0.09, 0.4], [0.02, 1], [-0.2, 1]]); paint([[0.8, 0], [0.86, 2.2], [0.89, 2.2], [0.83, 0]]); }
  }
  const all = [...parts.flatMap((p) => p.points), ...hull];
  return {
    hull, curve, parts: parts.sort((a, b) => a.level - b.level), engines, guns, glows, lamps, livery, canopy, shade: [0.72, 1, 1.22][house.int(0, 2)],
    reach: { bow: Math.min(0, ...all.map((p) => p[0])), stern: Math.max(1, ...all.map((p) => p[0])), side: Math.max(...all.map((p) => Math.abs(p[1]))) },
  };
}

const bowOf = (parts: ShipPart[]) => Math.min(0, ...parts.flatMap((p) => p.points.map((q) => q[0])));

/** Half the width of the main hull at a point along it. */
export function hullWidth(hull: Point[], t: number): number {
  if (t < 0 || t > 1) return 0;
  for (let i = 1; i < hull.length; i++) { const [a, b] = [hull[i - 1], hull[i]]; if (t <= b[0]) return b[0] === a[0] ? Math.min(a[1], b[1]) : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); }
  return hull[hull.length - 1][1];
}
