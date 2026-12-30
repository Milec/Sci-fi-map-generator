import type { Hull, Room, Scene } from './scene';
import type { Affine } from './own';
import type { Shape } from './tile';

/** Turns a finished map by quarter turns, so that roads, gates, and the way in are not on the same side of every place. */

const shape = (a: Shape, h: number): Shape => ({ box: [h - a.box[3], a.box[0], h - a.box[1], a.box[2]], d: (u, v) => a.d(v, h - u) });
const hull = (a: Hull, h: number): Hull => ({
  ...a, shape: shape(a.shape, h), parts: a.parts?.map((p) => ({ ...p, shape: shape(p.shape, h) })), livery: a.livery?.map((p) => shape(p, h)), glows: a.glows?.map((p) => shape(p, h)), canopy: a.canopy && shape(a.canopy, h),
});
/** One quarter turn, clockwise: what was at the bottom comes to the left. */
function quarter(s: Scene): Scene {
  const w = s.h, h = s.w, H = s.h, point = <T extends { x: number; y: number }>(p: T): T => ({ ...p, x: H - p.y, y: p.x }), box = <T extends { x: number; y: number; w: number; h: number }>(b: T): T => ({ ...b, x: H - b.y - b.h, y: b.x, w: b.h, h: b.w });
  const squares = (from: Uint8Array, f = (v: number) => v) => { const to = new Uint8Array(w * h); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) to[x * w + (H - 1 - y)] = f(from[y * s.w + x]); return to; };
  const north = new Uint8Array((w + 1) * (h + 1)), west = new Uint8Array((w + 1) * (h + 1)), old = (x: number, y: number) => y * (s.w + 1) + x, at = (x: number, y: number) => y * (w + 1) + x;
  for (let y = 0; y <= s.h; y++) for (let x = 0; x <= s.w; x++) { if (x < s.w) west[at(H - y, x)] = s.north[old(x, y)]; if (y < s.h) north[at(H - 1 - y, x)] = s.west[old(x, y)]; }
  // Whatever keeps its own directions is looked up through the turn: x before it is y now, and y before it is H - x
  const t = s.terrain, through = ([a, b, c, d, e, f]: Affine): Affine => [b * -1, a, b * H + c, e * -1, d, e * H + f];
  return {
    ...s, w, h, north, west, cells: squares(s.cells), slants: squares(s.slants, (v) => (v ? (v % 4) + 1 : 0)), cave: s.cave && { ...s.cave, inside: squares(s.cave.inside) },
    rooms: s.rooms.map((r): Room => ({ ...box(r), cut: r.cut && [r.cut[3], r.cut[0], r.cut[1], r.cut[2]] })), towers: s.towers?.map((q) => ({ ...box(q), tier: q.tier && box(q.tier) })),
    props: s.props.map((p) => ({ ...point(p), turn: p.turn + Math.PI / 2 })), lamps: s.lamps.map(point), spots: s.spots.map(point), hulls: s.hulls.map((q) => hull(q, H)),
    space: s.space && { ...s.space, planet: s.space.planet && point(s.space.planet) },
    terrain: t && { ...t, from: through(t.from ?? [1, 0, 0, 0, 1, 0]) },
    own: s.own && { ...s.own, pieces: s.own.pieces.map((q) => ({ ...q, from: through(q.from) })), lines: s.own.lines.map((l) => ({ ...l, line: [H - l.line[1], l.line[0], H - l.line[3], l.line[2]] as typeof l.line })) },
  };
}
export const spin = (s: Scene, times: number): Scene => { for (let i = 0; i < times; i++) s = quarter(s); return s; };
