import type { BuildStyle } from '../render/plan';
import type { FloorKind } from './floors';
import type { Terrain } from './ground';
import type { Air, Lamp } from './light';
import type { OwnHull } from './own';
import type { RGB, Shape } from './tile';

/** Everything a battle map holds, before any of it is painted. One unit is one square of the grid. */

export interface Prop {
  kind: string;
  x: number;
  y: number;
  /** Radians, clockwise; 0 faces the top of the map */
  turn: number;
  k: number;
  seed: number;
  tint?: RGB;
  /** For things that come in any size */
  w?: number;
  h?: number;
}

/** The colors and habits of whoever built the place, and of what grows there. */
export interface Look {
  style: BuildStyle;
  metal: RGB;
  tint: RGB;
  wood: RGB;
  leaf: RGB;
  leaf2: RGB;
  bark: RGB;
  stone: RGB;
  flesh: RGB;
  light: RGB;
  /** 0 new .. 1 falling apart */
  wear: number;
  /** What stands here in place of something that would be out of place */
  swap?: Record<string, string>;
  /** What stands inside, in place of household furniture, where everything is built in or grown */
  within?: Record<string, string>;
  /** What streets are paved with */
  slab?: RGB;
  /** Built before there were engines on the roads */
  old?: boolean;
  /** Built before there was electric light */
  dim?: boolean;
}

/** What stands between two squares. `slant` is a side that a slanted wall leaves outside; `secret` is a door that looks like the wall around it; `drawn` is a wall that is already in somebody's own picture. */
export const EDGE = { open: 0, wall: 1, door: 2, window: 3, gap: 4, hull: 5, low: 6, slant: 7, secret: 8, drawn: 9 } as const;
export type Edge = (typeof EDGE)[keyof typeof EDGE];

/** A building nobody enters on this map, seen from above. It may run off the edge. */
export interface Tower { x: number; y: number; w: number; h: number; z: number; color: RGB; /** Light along the edge of the roof */ lit?: RGB; /** A smaller part that stands higher, under a roof of its own or under glass */ tier?: { x: number; y: number; w: number; h: number; glass: boolean }; /** Solid structure below ground, without a roof of its own */ plain?: boolean; seed: number }

export interface Spot { name: string; note: string; x: number; y: number }

export interface Room {
  id: number;
  name: string;
  note: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floor: FloorKind;
  /** Rooms that are part of the way through */
  hall?: boolean;
  /** Open to the sky, with a railing or nothing at all instead of walls */
  open?: 'rail' | 'none';
  /** Squares cut off each corner, clockwise from the top left */
  cut?: [number, number, number, number];
  /** The side that people in it face, where that is not simply the one across from the door: 0 top, 1 right, 2 bottom, 3 left */
  front?: 0 | 1 | 2 | 3;
}

/** The solid body of a ship, with its rooms cut out of it. */
export interface Hull {
  shape: Shape;
  colors: { plate: RGB; trim: RGB };
  style: BuildStyle;
  organic?: boolean;
  /** Height of the plating; low for platforms */
  z?: number;
  /** Wings, pods, claws, and whatever else has no rooms in it, lowest first */
  parts?: { shape: Shape; color: RGB; z: number; cargo?: boolean }[];
  /** Painted bands, strips of light, and the glass over the bridge */
  livery?: Shape[];
  glows?: Shape[];
  canopy?: Shape;
}

export interface Scene {
  title: string;
  about: string;
  w: number;
  h: number;
  seed: number;
  terrain: Terrain | null;
  /** Stars, and a glow behind them, where there is neither ground nor floor */
  space?: { seed: number; a: RGB; b: RGB; planet?: { x: number; y: number; r: number; color: RGB } };
  /** Clouds far below, on worlds without ground */
  clouds?: { a: RGB; b: RGB };
  /** The lower levels of a city that has no ground left, far below and full of light */
  depths?: { seed: number; haze: RGB; glow: RGB };
  towers?: Tower[];
  hulls: Hull[];
  /** A ship from somebody's own map, lying on the ground */
  own?: OwnHull;
  /** Room of every square, 0 for none */
  cells: Uint8Array;
  rooms: Room[];
  /** Edges above (`north`) and left (`west`) of every square, one row and column more than the squares */
  north: Uint8Array;
  west: Uint8Array;
  /** Squares that a slanted wall runs across, by the corner it cuts off: 1 top left, 2 top right, 3 bottom right, 4 bottom left */
  slants: Uint8Array;
  walls: { color: RGB; cap: RGB; kind: 'metal' | 'stone' | 'wood' | 'concrete' | 'flesh' | 'ancient'; thick: number; tall: number };
  /** Solid rock all around, with the squares of rooms hollowed out of it */
  cave?: { rock: RGB; seed: number; inside: Uint8Array };
  props: Prop[];
  lamps: Lamp[];
  air: Air;
  look: Look;
  spots: Spot[];
  facts: [string, string][];
}

export const northOf = (s: { w: number }, x: number, y: number) => y * (s.w + 1) + x;
export const towerAt = (s: Pick<Scene, 'towers'>, x: number, y: number): Tower | undefined => s.towers?.find((t) => x >= t.x && y >= t.y && x < t.x + t.w && y < t.y + t.h);
export const cellOf = (s: { w: number }, x: number, y: number) => y * s.w + x;

/** Whether a slanted wall in one of the two squares leaves the edge between them outside. The edge is above, or left of, the square given. */
export function slanted(s: { w: number; h: number; slants: Uint8Array }, x: number, y: number, vertical: boolean): [here: boolean, there: boolean] {
  const at = (a: number, b: number) => (a < 0 || b < 0 || a >= s.w || b >= s.h ? 0 : s.slants[b * s.w + a]), one = at(x, y), two = vertical ? at(x - 1, y) : at(x, y - 1);
  return vertical ? [one === 1 || one === 4, two === 2 || two === 3] : [one === 1 || one === 2, two === 3 || two === 4];
}
/** Whether a point within a square lies behind the slanted wall that crosses it. */
export const behind = (slant: number, fx: number, fy: number) => (slant === 1 ? fx + fy < 1 : slant === 2 ? fy < fx : slant === 3 ? fx + fy > 1 : slant === 4 ? fx < fy : false);
const STEP = [[0, 0], [-1, 0], [1, 0], [1, 0], [-1, 0]] as const;
/** The room at any point, with squares that a slanted wall divides given to both sides. */
export function roomOn(s: Pick<Scene, 'w' | 'h' | 'cells' | 'slants'>, x: number, y: number): number {
  let a = Math.floor(x);
  const b = Math.floor(y);
  if (a < 0 || b < 0 || a >= s.w || b >= s.h) return 0;
  const k = s.slants[b * s.w + a];
  if (k && behind(k, x - a, y - b)) { a += STEP[k][0]; if (a < 0 || a >= s.w || s.slants[b * s.w + a]) return 0; }
  return s.cells[b * s.w + a];
}
/** The slanted walls themselves, as lines from left to right. */
export const slantLine = (k: number, x: number, y: number): [number, number, number, number] => (k === 1 || k === 3 ? [x, y + 1, x + 1, y] : [x, y, x + 1, y + 1]);
