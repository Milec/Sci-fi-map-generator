import type { FloorKind } from './floors';
import { Lay } from './layout';
import './trappings';
import type { Room } from './scene';
import type { Site } from './site';
import { rgb, scale, type RGB } from './tile';

/** What rooms are used for, and the furniture that goes with it: each thing where the people who work there would want it. */

const WHITE = rgb('#e6f0ff'), WARM = rgb('#ffd9a0'), CLEAN = rgb('#dff6ff'), RED = rgb('#ff7a60'), GROW = rgb('#e3b6ff'), FIRE = rgb('#ffa257'), BLUE = rgb('#8fc4ff'), GREEN = rgb('#a8f0b8'), DIM = rgb('#c9b48f'), OLD = rgb('#7ff0d8'), ARMY = { tint: rgb('#5c6b52') };

interface Use { floor: FloorKind; light: RGB; power: number; put: (l: Lay, s: Site, r: Room) => void }

/* ---------------------------------------------------------------- Arrangements that several rooms share */

const SEAT = 'chair';
/** Work stations along a wall, each with somebody's chair drawn up */
const desks = (l: Lay, k: number, n = 99, kind = 'console', gap = 0, align: 'start' | 'center' | 'end' = 'center') => l.fill(k, kind, n, { seat: SEAT, gap, align });
/** A desk whose owner sits against the wall and sees who comes in, with chairs for visitors */
const bossDesk = (l: Lay, u = Math.floor(l.U / 2) - 1, guests = 2) => {
  if (l.V < 4 || !l.put(0, 'desk', u, 1, 2)) return desks(l, 0, 1, 'desk') > 0;
  l.sit(0, SEAT, u + 1, 0.55, 2);
  for (let i = 0; i < guests; i++) l.sit(0, SEAT, u + 0.5 + i, 2.6);
  return true;
};
/** Beds with their heads to the wall, and a locker for every two */
const beds = (l: Lay, k: number, kind = 'bunk', most = 99) => { const n = Math.min(most, Math.floor((l.long(k) * 2 + 1) / 3)), list: string[] = []; for (let i = 0; i < n; i++) { list.push(kind); if (i % 2 === 0) list.push('locker'); } while (list.length > l.long(k)) list.pop(); return l.line(k, list, { align: 'center' }); };
/** Everything it takes to cook, side by side in the order it is used */
const kitchen = (l: Lay, sides = [0, 1, 3]) => {
  const need = ['fridge', 'counter', 'stove', 'sinkunit'], more = ['foodunit', 'stove', 'counter', 'fridge'], all = sides.reduce((n, k) => n + Math.max(0, l.long(k) - 1), 0), out = [...need];
  let n = 6;
  for (const c of more) { const w = c === 'counter' ? 2 : 1; if (n + w <= Math.min(all, 11)) { out.splice(out.length - 1, 0, c); n += w; } }
  return l.round(out, sides);
};
const washing = (l: Lay) => {
  // Stalls across from the door, basins under a mirror to one side, and showers opposite
  const n = Math.max(1, Math.min(6, Math.floor(l.U / 2) + (l.U < 5 ? 0 : 1)));
  l.fill(0, 'toilet', l.U < 4 ? 1 : n, { align: 'start' });
  l.fill(0, 'shower', Math.max(1, Math.min(4, l.U - n)), { align: 'end' });
  l.fill(1, 'basin', Math.max(1, Math.min(4, Math.floor(l.V / 2))), { align: 'end' }) || l.fill(3, 'basin', 2, { align: 'start' }) || l.fill(2, 'basin', 2, { align: 'end' });
  if (l.V >= 5) { l.fill(3, 'shower', Math.min(3, l.V - 4), { align: 'start' }); if (l.size > 34) l.center('bench', 0, l.inner(2, 1, 1, 1)); }
};
/** A group of sofas around a low table, open towards the door */
const sofas = (l: Lay, b = l.inner(0, 0, 1, 0)) => {
  if (Math.min(l.U, l.V) < 5) { l.line(0, ['sofa']); return; }
  const at = l.center('roundtable', 0, b);
  if (!at) { l.line(0, ['sofa']); return; }
  const [x, y] = at, side = (k: number) => l.side(k), S = l.s, r = l.r;
  // One across from the door and one on each side of the table
  for (const k of [0, 1, 3]) {
    const d = side(k), [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][d], flat = d % 2 === 0, w = flat ? 2 : 1, h = flat ? 1 : 2;
    S.stand(r, 'sofa', Math.round(x + dx * 2 - w / 2), Math.round(y + dy * 2 - h / 2), d);
  }
};
const shelves = (l: Lay, kind = 'shelf') => {
  // Along the walls, then in rows with room to walk between
  const deep = l.V >= 7 && l.U >= 6;
  l.fill(1, kind, 99, { align: 'start' }); l.fill(3, kind, 99, { align: 'end' });
  if (deep) l.grid(kind, l.inner(1, 2, 2, 2), { gapU: 0, gapV: 1, aisle: 1 });
};
const stack = (l: Lay, kinds: string[], n: number, more = {}) => {
  // Goods piled in the corners across from the door, two deep
  let put = 0;
  for (let v = 0; v < 2; v++) for (let i = 0; i < Math.ceil(l.U / 3) && put < n; i++) for (const u of [i, l.U - 1 - i]) if (put < n && (v === 0 || i < Math.ceil(l.U / 3) - 1) && l.put(0, l.s.rng.pick(kinds), u, v, 0, more)) put++;
  return put;
};
const big = (l: Lay, a: number, b: number) => Math.min(l.U, l.V) >= Math.min(a, b) && Math.max(l.U, l.V) >= Math.max(a, b);

export const USES: Record<string, Use> = {
  hall: { floor: 'metal', light: WHITE, power: 0.6, put: () => {} },
  /** Where one deck joins the next */
  lobby: { floor: 'metal', light: WHITE, power: 0.65, put: (l) => { const flat = l.r.w >= l.r.h; const [a, b] = flat ? [{ x: l.r.x, y: l.r.y }, { x: l.r.x + l.r.w - 1, y: l.r.y }] : [{ x: l.r.x, y: l.r.y }, { x: l.r.x, y: l.r.y + l.r.h - 1 }]; l.s.stand(l.r, 'lift', a.x + (flat ? 0 : 1), a.y + (flat ? 1 : 0)); l.s.stand(l.r, 'ladder', b.x + (flat ? 0 : 1), b.y + (flat ? 1 : 0)); } },

  /* Running the ship */
  bridge: { floor: 'deck', light: BLUE, power: 0.6, put: (l) => {
    // Pilots at the front under the screen, the captain behind them, and the rest of the watch along the sides
    l.line(0, ['wallscreen'], { align: 'center' });
    l.fill(0, 'helm', l.U >= 7 ? 3 : l.U >= 4 ? 2 : 1, { seat: SEAT, gap: l.U >= 8 ? 1 : 0 });
    if (l.V >= 4) l.put(0, 'command', Math.floor((l.U - 1) / 2), Math.min(3, l.V - 2));
    for (const k of [1, 3]) l.fill(k, 'console', Math.max(1, Math.floor((l.V - 3) / 2)), { seat: SEAT, align: k === 1 ? 'end' : 'start' });
    if (l.V >= 9 && l.U >= 7) l.center('holotable', 0, l.inner(5, 2, 1, 2));
    l.corners('server', 'server', 'locker', 'locker');
  } },
  command: { floor: 'deck', light: BLUE, power: 0.6, put: (l) => {
    if (big(l, 6, 6)) l.center('holotable', 0, l.inner(2, 2, 1, 2));
    l.line(0, l.U > 5 ? ['wallscreen', 'wallscreen'] : ['wallscreen'], { gap: 1 });
    desks(l, 0); desks(l, 1, Math.floor(l.V / 3)); desks(l, 3, Math.floor(l.V / 3));
    if (l.size > 20) l.corners('server', 'server');
  } },
  control: { floor: 'metal', light: BLUE, power: 0.6, put: (l) => {
    l.line(0, ['wallscreen']); desks(l, 0);
    if (l.size > 26) desks(l, 3, Math.floor((l.V - 2) / 2));
    l.fill(1, 'server', Math.max(1, Math.floor(l.V / 3)), { align: 'end' });
    if (big(l, 8, 8)) l.center('holotable', 0, l.inner(2, 2, 1, 2));
  } },
  observatory: { floor: 'deck', light: BLUE, power: 0.4, put: (l) => { if (big(l, 7, 7)) l.center('dish', 0, l.inner(2, 2, 1, 2)); l.line(0, ['wallscreen']); desks(l, 0, Math.max(1, Math.floor(l.U / 3)), 'console', 1); desks(l, 3, 1, 'desk'); l.fill(1, 'server', 2); } },
  servers: { floor: 'grate', light: BLUE, power: 0.5, put: (l) => { l.grid('server', l.inner(1, 1, 3, 1), { gapU: 0, gapV: 1 }) || l.fill(0, 'server'); desks(l, 2, 1, 'console', 0, 'start') || desks(l, 1, 1); } },

  /* Living aboard */
  bunks: { floor: 'deck', light: WARM, power: 0.55, put: (l) => {
    beds(l, 0);
    if (l.V >= 6) beds(l, 2); else if (l.V >= 5) { l.line(1, ['bunk'], { align: 'end' }); }
    if (l.V >= 8 && l.U >= 4) l.dine(l.inner(2, 0, 2, 0), 'table', 'stool', 2); else if (l.U >= 7 && l.V >= 5) l.line(3, ['locker', 'locker'], { align: 'center' });
  } },
  barracks: { floor: 'concrete', light: WHITE, power: 0.6, put: (l) => { beds(l, 0); if (l.V >= 6) beds(l, 2); l.line(1, ['weaponrack'], { align: 'center' }); l.fill(3, 'locker', 3); if (l.V >= 8) l.dine(l.inner(2, 1, 2, 1), 'table', 'stool', 2); } },
  cabin: { floor: 'carpet', light: WARM, power: 0.6, put: (l) => {
    const large = l.size >= 30;
    l.line(0, ['bed', 'locker'], { align: 'start' });
    if (large && l.U >= 6) l.s.prop('rug', ...mid(l), 0, { w: Math.min(3.6, l.r.w - 2.4), h: Math.min(2.6, l.r.h - 2.4) });
    desks(l, l.U >= 5 ? 0 : 1, 1, 'desk', 0, l.U >= 5 ? 'end' : 'center') || desks(l, 1, 1, 'desk') || desks(l, 3, 1, 'desk');
    l.line(1, large ? ['books', 'basin'] : ['basin'], { align: 'end' });
    if (large) { l.line(3, ['sofa'], { align: 'center' }); l.corners('plant'); } else if (l.size > 15) l.line(3, ['books'], { align: 'center' });
  } },
  washroom: { floor: 'tile', light: CLEAN, power: 0.8, put: (l) => washing(l) },
  laundry: { floor: 'tile', light: CLEAN, power: 0.75, put: (l) => { l.fill(0, 'washer', Math.max(2, Math.min(6, l.U - 1)), { align: 'start' }); l.line(1, ['sinkunit'], { align: 'end' }); l.fill(3, 'shelf', 2); if (l.V >= 5 && l.U >= 4) l.center('table', 0, l.inner(2, 1, 1, 1)); } },
  mess: { floor: 'tile', light: WARM, power: 0.7, put: (l) => {
    // Food along one wall, and tables in the rest
    l.line(0, l.U >= 7 ? ['foodunit', 'counter', 'counter', 'fridge'] : l.U >= 4 ? ['foodunit', 'counter'] : ['foodunit']);
    l.dine(l.inner(l.V >= 6 ? 2 : 1, 0, 0, 0)) || l.dine(l.inner(1, 0, 0, 0), 'table', 'stool', 1);
    if (l.size > 40) l.corners('plant', 'plant');
  } },
  /** Small ships cook where they eat */
  messgalley: { floor: 'tile', light: WARM, power: 0.75, put: (l) => {
    // In a long narrow one the stoves are at one end and the tables at the other
    if (l.V < 5 && l.U >= 7) { l.line(0, ['fridge', 'stove', 'foodunit', 'sinkunit'].slice(l.U < 8 ? 1 : 0), { align: 'start' }); l.dine(l.box(0, l.U < 8 ? 4 : 5, 0, l.U - (l.U < 8 ? 4 : 5), l.V)); return; }
    if (l.U < 5 && l.V >= 6) { l.round(['fridge', 'stove', 'sinkunit', 'foodunit'], [0, 1]); l.dine(l.box(0, 0, 3, l.U, l.V - 3)); return; }
    l.line(0, l.U >= 8 ? ['fridge', 'counter', 'stove', 'foodunit', 'sinkunit'] : l.U >= 6 ? ['fridge', 'stove', 'foodunit', 'sinkunit'] : l.U >= 4 ? ['fridge', 'stove', 'sinkunit'] : ['stove', 'sinkunit']); l.dine(l.inner(l.V >= 6 ? 2 : 1, 0, 0, 0)); if (l.U < 6) l.line(1, ['foodunit'], { align: 'end' }); } },
  wardroom: { floor: 'carpet', light: WARM, power: 0.65, put: (l) => { l.line(0, ['bottles']); l.dine(l.inner(1, 1, 1, 1), 'table', SEAT, 6); l.line(3, ['sofa']); l.line(1, ['books']); l.corners('plant', 'plant'); } },
  galley: { floor: 'tile', light: WARM, power: 0.75, put: (l) => { kitchen(l); if (l.V >= 6 && l.U >= 5) l.line(3, ['shelf']); if (big(l, 5, 6)) l.center('counter', 0, l.inner(2, 1, 1, 1)); } },
  baths: { floor: 'tile', light: CLEAN, power: 0.7, put: (l) => { l.fill(0, 'bathtub', Math.max(1, Math.floor(l.U / 2)), { gap: 1 }); if (big(l, 7, 8)) l.center('fountain', 0, l.inner(3, 1, 1, 1)); l.line(1, ['shower', 'shower'], { align: 'end' }); l.line(3, ['bench', 'locker']); l.corners('plant', 'plant'); } },
  lounge: { floor: 'carpet', light: WARM, power: 0.65, put: (l) => { l.s.prop('rug', ...mid(l), 0, { w: Math.min(5, l.r.w - 1.6), h: Math.min(4, l.r.h - 1.6) }); sofas(l); l.line(1, ['books']); l.line(3, ['bottles']); l.corners('plant', 'plant', 'plant'); } },
  bar: { floor: 'wood', light: WARM, power: 0.75, put: (l) => {
    // Bottles on the back wall, a counter in front of them with a way behind it, and tables for everyone else
    const n = Math.max(1, Math.min(5, Math.floor((l.U - 1) / 2)));
    if (l.V < 6) { l.line(0, ['bottles', 'foodunit']); l.dine(l.inner(1, 0, 0, 0), 'roundtable', SEAT); return; }
    l.fill(0, 'bottles', n, { align: 'start' });
    for (let i = 0; i < n; i++) if (l.put(0, 'barcounter', i * 2, 2, 2)) for (const d of [0.5, 1.5]) l.sit(0, 'stool', i * 2 + d, 3.4);
    l.dine(l.inner(4, 0, 0, 0), 'roundtable', SEAT);
    l.corners('plant');
  } },
  casino: { floor: 'carpet', light: WARM, power: 0.7, put: (l) => { l.fill(0, 'terminal', Math.max(2, Math.min(8, l.U - 2)), { seat: 'stool', gap: l.U > 8 ? 1 : 0 }); l.dine(l.inner(2, 1, 1, 1), 'roundtable', SEAT); l.line(3, ['barcounter', 'barcounter'], { align: 'center' }); l.corners('plant', 'plant'); } },

  /* Medicine and science */
  medbay: { floor: 'tile', light: CLEAN, power: 0.95, put: (l) => {
    // Beds with their heads to the wall and a monitor by each; on longer wards down both sides
    const row = (k: number) => { const n = Math.max(1, Math.floor((l.long(k) + 1) / 3)), list: string[] = []; for (let i = 0; i < n; i++) list.push('monitor', 'medbed'); l.line(k, list, { gap: l.long(k) >= n * 3 - 1 ? (l.long(k) >= n * 4 ? 1 : 0) : 0 }); };
    row(0);
    if (l.V >= 7) row(2);
    l.line(1, l.V >= 5 ? ['cabinet', 'sinkunit'] : ['cabinet'], { align: 'end' });
    desks(l, 3, 1, 'desk', 0, 'end') || l.line(3, ['cabinet']);
    if (l.size > 60) l.line(1, ['cabinet', 'cabinet'], { align: 'center' });
  } },
  surgery: { floor: 'tile', light: CLEAN, power: 1, put: (l) => {
    // Tables in the middle, with room to stand on every side of them
    const wide = l.U >= 8, b = l.inner(1, 1, 1, 1);
    if (wide) l.grid('medbed', b, { gapU: 2, gapV: 3, aisle: 2, most: 2 }); else l.center('medbed', 0, b);
    l.line(0, ['cabinet', 'sinkunit', 'cabinet'].slice(0, l.U >= 5 ? 3 : 2)); l.line(1, ['monitor'], { align: 'center' }); l.line(3, ['terminal', 'cabinet'], { align: 'center' });
  } },
  lab: { floor: 'tile', light: CLEAN, power: 0.9, put: (l) => {
    l.fill(0, 'labbench', 99, { seat: 'stool' });
    if (l.V >= 7 && l.U >= 5) l.grid('labbench', l.inner(3, 1, 2, 1), { gapU: 0, gapV: 2 });
    l.line(1, l.V >= 6 ? ['fridge', 'cabinet', 'sinkunit'] : ['cabinet'], { align: 'end' }); desks(l, 3, Math.max(1, Math.floor(l.V / 5)));
    if (l.size > 45) l.corners('vat', 'vat');
  } },
  specimens: { floor: 'tile', light: GREEN, power: 0.55, put: (l) => { l.grid('vat', l.inner(0, 1, 2, 1), { gapU: 1, gapV: 1 }) || l.fill(0, 'vat', 2); desks(l, 2, 1, 'console', 0, 'start'); l.line(3, ['cabinet', 'cabinet']); } },
  cryo: { floor: 'metal', light: BLUE, power: 0.55, put: (l) => { l.grid('pod', l.inner(0, 1, 2, 1), { gapU: 1, gapV: 1 }) || l.fill(0, 'pod', 4, { gap: 1 }); desks(l, 2, 1, 'console', 0, 'start'); l.line(1, ['capacitor', 'pipes'], { align: 'end' }); } },
  interrogation: { floor: 'concrete', light: CLEAN, power: 0.7, put: (l) => { const u = Math.floor(l.U / 2) - 1; l.line(0, ['wallscreen']); if (l.V >= 4 && l.put(0, 'table', u, 1)) { l.sit(0, SEAT, u + 1, 0.55, 2); l.sit(0, SEAT, u + 0.5, 2.5); l.sit(0, SEAT, u + 1.5, 2.5); } l.line(1, ['locker'], { align: 'end' }); l.line(3, ['terminal'], { align: 'start' }); } },
  archive: { floor: 'carpet', light: WARM, power: 0.6, put: (l) => { l.fill(0, 'books'); l.grid('books', l.inner(2, 1, 3, 1), { gapU: 0, gapV: 1 }); desks(l, 3, 1, 'desk', 0, 'start') || desks(l, 1, 1, 'desk', 0, 'end') || desks(l, 2, 1, 'desk'); } },
  class: { floor: 'wood', light: WHITE, power: 0.8, put: (l) => {
    // Everyone looks the same way
    l.line(0, l.U >= 7 ? ['wallscreen', 'wallscreen'] : ['wallscreen']); if (l.V >= 6) l.put(0, 'desk', l.U >= 5 ? 0 : 1, 1, 2);
    const b = l.V >= 6 ? 3 : 1;
    for (let v = b; v + 2 <= l.V; v += 2) { const n = Math.floor((l.U - 1) / 2), half = Math.ceil(n / 2); for (let i = 0; i < n; i++) { const u = i < half ? i * 2 : l.U - (n - i) * 2; if (l.put(0, 'table', u, v)) for (const d of [0.5, 1.5]) l.sit(0, SEAT, u + d, v + 1.4); } }
  } },

  /* Keeping it running */
  life: { floor: 'grate', light: GREEN, power: 0.55, put: (l) => {
    l.fill(0, 'scrubber', Math.max(1, Math.floor(l.U / 3)), { gap: l.U >= 8 ? 1 : 0 });
    if (l.V >= 6 && l.U >= 5) l.grid('tank', l.inner(2, 0, 2, 0), { gapU: 1, gapV: 1, aisle: 2 }); else l.line(1, ['pipes'], { align: 'end' });
    l.line(3, ['tank'], { align: 'end' }); l.line(2, ['terminal'], { align: 'start' }) || l.line(1, ['terminal'], { align: 'start' });
  } },
  /** Pumps and tanks: fuel, water, coolant */
  tanks: { floor: 'grate', light: GREEN, power: 0.55, put: (l) => { if (big(l, 6, 6)) l.grid('tank', l.inner(0, 0, 2, 0), { gapU: 1, gapV: 1, aisle: 2 }); else l.fill(0, 'tank'); l.line(1, ['pipes'], { align: 'end' }); l.line(3, ['terminal', 'pipes'], { align: 'start' }); } },
  reactor: { floor: 'grate', light: RED, power: 0.35, put: (l) => {
    const n = big(l, 14, 7) ? 2 : 1;
    // The core stands clear on all sides, with its banks to left and right and one desk to watch it from
    if (big(l, 6, 6)) { if (n === 2 && l.U > l.V) l.grid('reactor', l.inner(1, 1, 1, 1), { gapU: 2, aisle: 2, most: 2 }); else l.center('reactor', 0, l.inner(0, 1, 1, 1)); } else l.line(0, ['capacitor', 'pipes', 'capacitor'].slice(0, l.U >= 4 ? 3 : 1));
    l.fill(1, 'capacitor', Math.max(1, Math.floor(l.V / 2) - 1), { gap: 1 }); l.fill(3, 'capacitor', Math.max(1, Math.floor(l.V / 2) - 1), { gap: 1 });
    desks(l, 2, 2, 'console', 0, 'end') || desks(l, 2, 1, 'console', 0, 'start');
  } },
  engine: { floor: 'grate', light: RED, power: 0.45, put: (l) => {
    // Drives stand against the wall the nozzles come out of, as far to one side of the middle as to the other
    const n = Math.max(1, Math.min(4, Math.floor((l.U + 1) / 4)));
    if (l.V >= 6 && l.U >= 4) l.fill(0, 'enginecore', n, { gap: n * 5 - 2 <= l.U ? 3 : n * 4 - 2 <= l.U ? 2 : 1 }); else l.fill(0, 'capacitor', 4, { gap: 1 });
    desks(l, 2, 1, 'console', 0, 'end'); l.line(1, ['pipes', 'capacitor'], { align: 'end' }); l.line(3, ['capacitor', 'workbench'], { align: 'start' });
  } },
  power: { floor: 'concrete', light: WHITE, power: 0.6, put: (l) => { l.grid('generator', l.inner(0, 1, 2, 1), { gapU: 1, gapV: 1, aisle: 2 }) || l.fill(0, 'generator'); l.fill(1, 'capacitor', 4, { align: 'center' }); desks(l, 2, 1, 'console', 0, 'end') || l.line(3, ['terminal']); } },
  collectors: { floor: 'grate', light: BLUE, power: 0.6, put: (l) => { l.grid('collector', l.inner(1, 1, 2, 1), { gapU: 1, gapV: 1, aisle: 2 }); l.fill(0, 'capacitor', 6, { gap: 1 }); desks(l, 2, 2, 'console', 0, 'end'); } },
  workshop: { floor: 'metal', light: WHITE, power: 0.75, put: (l) => {
    l.fill(0, 'workbench', 3, { seat: 'stool', align: 'start' }); l.fill(1, 'shelf', 2, { align: 'end' });
    if (big(l, 6, 6)) l.center('robotarm', 0, l.inner(2, 1, 1, 1));
    l.line(3, ['locker', 'crate', 'crate'], { align: 'start' }); if (l.size > 20) l.s.strew(l.r, ['scrap'], 1);
  } },
  hydro: { floor: 'grate', light: GROW, power: 0.75, put: (l) => { const b = l.inner(0, 0, 2, 0), long = l.U >= l.V; l.grid('hydro', b, long ? { gapU: 0, gapV: 1, aisle: 1 } : { rel: 1, gapU: 1, gapV: 0, aisle: 1 }); l.line(2, ['tank'], { align: 'end' }) || l.line(1, ['tank']); l.line(2, ['terminal'], { align: 'start' }); } },

  /* Stores and cargo */
  stores: { floor: 'metal', light: DIM, power: 0.6, put: (l) => { shelves(l); stack(l, ['crate', 'crate', 'barrel'], Math.ceil(l.size / 9)); } },
  coldstore: { floor: 'tile', light: CLEAN, power: 0.6, put: (l) => { l.fill(0, 'fridge'); shelves(l); } },
  suits: { floor: 'metal', light: WHITE, power: 0.65, put: (l) => { l.fill(0, 'suitrack', 6); l.line(1, ['locker', 'locker'], { align: 'end' }); if (l.V >= 4) l.line(3, ['bench']); } },
  pods: { floor: 'hazard', light: RED, power: 0.5, put: (l) => { l.fill(0, 'podhatch', 4, { gap: l.U >= 5 ? 1 : 0 }); l.line(3, ['suitrack', 'locker'], { align: 'start' }); l.line(1, ['terminal'], { align: 'end' }); } },
  cargo: { floor: 'metal', light: WHITE, power: 0.6, put: (l) => {
    // Containers in two blocks, with a way from the door straight through
    const b = l.inner(0, 0, 2, 0), pick = () => (l.s.rng.chance(0.82) ? 'container' : null);
    if (big(l, 7, 7)) { const on = l.U >= 8 ? 1 : 0; if (!l.grid('container', b, on ? { rel: 1, gapU: 0, gapV: 1, aisle: 2, pick } : { gapU: 1, gapV: 1, aisle: 2, pick })) l.grid('container', b, { aisle: 0, pick }); l.line(2, ['terminal'], { align: 'start' }); l.line(2, ['crate', 'crate'], { align: 'end' }); }
    else { shelves(l); stack(l, ['crate', 'crate', 'barrel'], Math.ceil(l.size / 7)); }
  } },
  vault: { floor: 'metal', light: DIM, power: 0.55, put: (l) => { l.fill(0, 'locker'); l.fill(1, 'locker', 99, { align: 'end' }); l.fill(3, 'locker', 99, { align: 'start' }); if (big(l, 5, 5)) l.center('table', 0, l.inner(1, 1, 1, 1)); } },
  shop: { floor: 'wood', light: WARM, power: 0.75, put: (l) => {
    // The till looks at the door; goods along the walls and in rows
    l.line(2, ['counter'], { align: 'end' }); l.fill(0, 'shelf'); l.fill(1, 'shelf', Math.floor((l.V - 3) / 2), { align: 'start' }); l.fill(3, 'shelf', Math.floor((l.V - 3) / 2), { align: 'end' });
    if (big(l, 6, 7)) l.grid('shelf', l.inner(2, 2, 3, 2), { gapU: 0, gapV: 1 });
  } },
  garage: { floor: 'concrete', light: WHITE, power: 0.7, put: (l) => { l.fill(0, 'workbench', 2, { align: 'start' }); l.grid('rover', l.inner(1, 1, 1, 1), { gapU: 1, gapV: 1, aisle: 0 }) || l.grid('rover', l.inner(1, 0, 0, 0), { rel: 1, aisle: 0 }); l.line(1, ['shelf'], { align: 'start' }); l.corners('barrel', 'crate'); } },
  hangar: { floor: 'metal', light: WHITE, power: 0.75, put: (l) => {
    // Craft point at the way out, with everything that serves them along the walls
    const across = l.back % 2 === 1 ? 0 : 1, at = big(l, 12, 11) ? l.center('shuttle', across, l.r) : null;
    if (!at) { if (big(l, 7, 7)) { if (Math.max(l.r.w, l.r.h) >= 13) { const flat = l.r.w >= l.r.h, half = Math.floor(Math.max(l.r.w, l.r.h) / 2); for (const f of [0, 1]) l.center('fighter', across, flat ? { ...l.r, x: l.r.x + f * half, w: half } : { ...l.r, y: l.r.y + f * half, h: half }); } else l.center('fighter', across); } else if (big(l, 5, 5)) l.center('lifepod', 0, l.inner(1, 1, 1, 1)); }
    l.line(0, ['workbench', 'locker', 'locker'], { align: 'start' }); l.line(0, ['barrels'], { align: 'end' }); l.line(2, ['suitrack', 'suitrack'], { align: 'start' }); l.line(2, ['crate', 'crate'], { align: 'end' });
  } },

  /* Coming and going */
  dock: { floor: 'hazard', light: WHITE, power: 0.65, put: (l) => { l.line(1, ['suitrack', 'suitrack']); l.line(3, ['terminal', 'crate']); } },
  airlock: { floor: 'hazard', light: RED, power: 0.45, put: (l) => { if (l.size > 6) l.line(1, ['suitrack'], { align: 'center' }) || l.line(3, ['suitrack']); } },

  /* Guards and guns */
  brig: { floor: 'concrete', light: RED, power: 0.55, put: (l) => { if (!(l.size >= 24 && l.cells(0))) l.line(0, ['bed', 'toilet'], { align: 'start' }); desks(l, 2, 1, 'desk', 0, 'end') || desks(l, 1, 1, 'desk') || desks(l, 3, 1, 'desk'); l.line(2, ['weaponrack'], { align: 'start' }) || l.line(3, ['locker']); } },
  guard: { floor: 'concrete', light: WHITE, power: 0.6, put: (l) => { desks(l, 0, Math.max(1, Math.floor(l.U / 4))); l.line(1, ['weaponrack'], { align: 'center' }); l.fill(3, 'locker', 2); if (l.V >= 6 && l.U >= 5) l.dine(l.inner(2, 1, 1, 1), 'table', 'stool', 1); } },
  cell: { floor: 'concrete', light: DIM, power: 0.45, put: (l) => {
    if (l.size < 24) { l.line(0, ['bed', 'toilet'], { align: 'start' }); return; }
    // Cells down both sides of a corridor if it is wide enough, or down one
    const long = l.V > l.U ? [1, 3] : [0, 2]; let n = l.cells(long[0]);
    if (l.deep(long[0]) >= 8 || !n) n += l.cells(long[1]);
    if (!n) l.line(0, ['bed', 'toilet'], { align: 'start' });
  } },
  armory: { floor: 'concrete', light: RED, power: 0.6, put: (l) => { l.fill(0, 'weaponrack'); l.fill(1, 'weaponrack', Math.floor((l.V - 2) / 2), { align: 'start' }); l.fill(3, 'locker', Math.max(1, l.V - 3), { align: 'end' }); if (big(l, 6, 5)) l.center('workbench', 0, l.inner(1, 1, 1, 1)); l.line(2, ['crate', 'crate'], { align: 'end', more: ARMY }); } },
  guns: { floor: 'metal', light: RED, power: 0.55, put: (l) => {
    // Muzzles outward, shells within reach behind them, and somebody to give the word
    l.fill(0, 'gunbreech', Math.max(1, Math.floor((l.U + 1) / 3)), { gap: 1 });
    l.fill(2, 'crate', Math.max(2, Math.floor(l.U / 3)), { align: 'start', more: ARMY }); desks(l, 2, 1, 'console', 0, 'end') || l.line(1, ['terminal'], { align: 'end' });
  } },
  torpedoes: { floor: 'metal', light: RED, power: 0.55, put: (l) => { l.grid('torpedo', l.inner(0, 0, 1, 0), { gapU: l.U >= 9 ? 1 : 0, gapV: 1, aisle: 1 }) || l.grid('torpedo', l.inner(0, 0, 1, 0), { rel: 1, gapV: 0, aisle: 0 }); l.line(2, ['terminal'], { align: 'start' }) || l.line(1, ['terminal'], { align: 'end' }); } },

  /* Offices and gatherings */
  office: { floor: 'carpet', light: WHITE, power: 0.7, put: (l) => {
    if (l.size >= 48 && l.U >= 7) { l.grid('desk', l.inner(1, 1, 2, 1), { gapU: 1, gapV: 2 }); for (const p of l.s.props.filter((q) => /desk$|nervebank/.test(q.kind) && l.s.roomAt(Math.floor(q.x), Math.floor(q.y)) === l.r.id)) { const x = p.x - Math.sin(p.turn) * 0.85, y = p.y + Math.cos(p.turn) * 0.85; if (l.s.roomAt(Math.floor(x), Math.floor(y)) === l.r.id) l.s.prop(SEAT, x, y, p.turn); } } else bossDesk(l);
    l.line(1, ['books'], { align: 'center' }); l.line(3, l.V >= 5 ? ['locker', 'locker'] : ['locker']); l.corners('plant');
  } },
  council: { floor: 'marble', light: WHITE, power: 0.75, put: (l) => { l.line(0, ['wallscreen', 'wallscreen']); l.dine(l.inner(1, 1, 1, 1), 'table', SEAT); l.corners('plant', 'plant'); } },
  hallgrand: { floor: 'marble', light: WHITE, power: 0.75, put: (l) => {
    // A speaker at one end and benches facing them
    const u = Math.floor(l.U / 2) - 1; l.put(0, 'desk', u, 1, 2); l.sit(0, SEAT, u + 1, 0.55, 2); benches(l, 4, 'bench'); l.corners('plant', 'plant');
  } },
  gym: { floor: 'padded', light: WHITE, power: 0.75, put: (l) => { l.fill(1, 'bench', 3, { gap: 1 }); l.fill(3, 'bench', 3, { gap: 1 }); l.line(0, ['locker', 'locker', 'locker'], { align: 'start' }); l.line(0, ['weaponrack'], { align: 'end' }); } },
  chapel: { floor: 'marble', light: WARM, power: 0.6, put: (l) => { const u = Math.floor(l.U / 2) - 1; l.put(0, 'altar', u, l.V >= 6 ? 1 : 0); l.put(0, 'brazier', u - 1, 0); l.put(0, 'brazier', u + 2, 0); benches(l, l.V >= 6 ? 4 : 2, 'pew'); } },
  throne: { floor: 'marble', light: WARM, power: 0.75, put: (l) => {
    const c = Math.floor((l.U - 1) / 2), turned = l.back % 2 === 1; l.s.prop('rug', ...mid(l), 0, turned ? { w: l.V - 2, h: 2.4 } : { w: 2.4, h: l.V - 2 });
    l.put(0, 'command', c, 1, 2); l.put(0, 'brazier', c - 2, 0); l.put(0, 'brazier', c + 2, 0);
    for (let v = 3; v < l.V - 1; v += 3) for (const u of [Math.max(1, c - 4), Math.min(l.U - 2, c + 4)]) l.put(0, 'pillar', u, v);
    l.fill(1, 'bench', 3, { gap: 1 }); l.fill(3, 'bench', 3, { gap: 1 });
  } },
  concourse: { floor: 'tile', light: WHITE, power: 0.75, put: (l) => { if (big(l, 9, 8)) l.center('fountain'); l.fill(0, 'stall', 3, { gap: 1 }); if (l.V >= 10) l.fill(2, 'stall', 2, { gap: 1 }); l.fill(1, 'bench', 2, { gap: 1 }); l.fill(3, 'bench', 2, { gap: 1 }); l.corners('plant', 'plant', 'plant', 'plant'); l.line(2, ['terminal', 'terminal'], { align: 'end' }); } },

  /* Money, and people who speak for others */
  banking: { floor: 'marble', light: WHITE, power: 0.8, put: (l) => {
    // Clerks behind glass, a line in front of them, and somewhere to wait
    const back = l.V >= 6 ? 2 : 0; for (let i = 0; i < Math.floor((l.U - 2) / 2); i++) { l.put(0, 'teller', 1 + i * 2, back); if (back) l.sit(0, SEAT, 2 + i * 2, back - 0.45, 2); }
    if (back) { l.line(0, ['safe', 'locker'], { align: 'start' }); l.line(0, ['locker', 'safe'], { align: 'end' }); }
    if (l.V >= 8) { l.fill(1, 'sofa', 1, { align: 'start' }); l.fill(3, 'sofa', 1, { align: 'end' }); }
    if (big(l, 11, 9)) l.center('statue', 0, l.inner(5, 2, 1, 2)); l.corners('plant', 'plant', 'plant', 'plant');
  } },
  dealing: { floor: 'carpet', light: BLUE, power: 0.7, put: (l) => {
    l.line(0, l.U > 5 ? ['wallscreen', 'wallscreen'] : ['wallscreen'], { gap: 1 });
    if (!l.grid('console', l.inner(2, 1, 1, 1), { gapU: 0, gapV: 1, aisle: 2 })) desks(l, 0);
    l.corners('server', 'server', 'plant');
  } },
  strongroom: { floor: 'metal', light: DIM, power: 0.55, put: (l) => { l.fill(0, 'safe'); l.fill(1, 'safe', 99, { align: 'end' }); l.fill(3, 'safe', 99, { align: 'start' }); if (big(l, 6, 6)) l.center('loot', 0, l.inner(1, 1, 1, 1)); else if (big(l, 4, 4)) l.center('table', 0, l.inner(1, 1, 1, 1)); } },
  showroom: { floor: 'marble', light: WHITE, power: 0.8, put: (l) => {
    l.grid('showcase', l.inner(1, 1, 2, 1), { gapU: 2, gapV: 2, aisle: 1 }) || l.fill(0, 'showcase');
    l.line(2, ['desk'], { align: 'end' }); l.fill(1, 'showcase', 1, { align: 'center' }); l.corners('plant', 'plant');
  } },
  auction: { floor: 'carpet', light: WARM, power: 0.75, put: (l) => {
    // The lot, the one who sells it, and everyone who wants it
    const u = Math.floor(l.U / 2) - 1; l.put(0, 'desk', u, 1, 2); l.sit(0, SEAT, u + 1, 0.55, 2);
    l.line(0, ['showcase'], { align: 'start' }); l.line(0, ['loot'], { align: 'end' }) || l.line(0, ['crate'], { align: 'end' }); l.grid('bench', l.inner(4, 1, 1, 1), { gapU: 0, gapV: 1, aisle: 2 }); l.fill(1, 'showcase', 2, { align: 'start' }); l.fill(3, 'showcase', 2, { align: 'end' }); l.corners('plant', 'plant');
  } },
  bazaar: { floor: 'metal', light: WARM, power: 0.6, put: (l) => {
    // Whatever came in on the last ship, laid out where people can fight over it
    l.grid('stall', l.inner(2, 1, 2, 1), { gapU: 1, gapV: 2, aisle: 2, pick: () => l.s.rng.pick(['stall', 'stall', 'stall', null]) }); l.fill(0, 'loot', 3, { gap: 2 });
    l.line(1, ['weaponrack', 'crate', 'crate', 'barrel'], { align: 'end' }); l.line(3, ['barrel', 'crate', 'shelf'], { align: 'start' }); l.corners('brazier', 'crate', 'barrel', 'brazier');
  } },
  legation: { floor: 'marble', light: WARM, power: 0.75, put: (l, s) => {
    const c = Math.floor((l.U - 1) / 2), turned = l.back % 2 === 1; s.prop('rug', ...mid(l), 0, turned ? { w: l.V - 2, h: 2.4 } : { w: 2.4, h: l.V - 2 });
    l.put(0, 'desk', c, 1, 2); l.sit(0, SEAT, c + 1, 0.55, 2); l.put(0, 'flag', c - 2, 0); l.put(0, 'flag', c + 3, 0);
    l.fill(1, 'sofa', 2, { gap: 1 }); l.fill(3, 'sofa', 2, { gap: 1 }); l.corners('plant', 'plant', 'plant', 'plant');
  } },
  papers: { floor: 'metal', light: WARM, power: 0.55, put: (l) => { l.fill(0, 'workbench', 2, { seat: 'stool', align: 'start' }); l.line(0, ['terminal'], { align: 'end' }); l.line(1, ['shelf'], { align: 'end' }); l.line(3, ['locker', 'safe'], { align: 'start' }); if (big(l, 6, 5)) l.dine(l.inner(2, 1, 1, 1), 'table', 'stool', 1); } },
  spoils: { floor: 'metal', light: DIM, power: 0.6, put: (l) => { l.fill(0, 'loot', Math.max(1, Math.floor(l.U / 3)), { gap: 1 }); l.grid('container', l.inner(3, 1, 1, 1), { gapU: 1, gapV: 1, aisle: 2 }) || stack(l, ['crate', 'crate', 'barrel'], 6); l.line(1, ['crate', 'crate', 'barrel'], { align: 'end' }); l.line(3, ['weaponrack'], { align: 'start' }); } },
  inspection: { floor: 'concrete', light: WHITE, power: 0.8, put: (l) => {
    // Lanes from the door to the far wall: a belt for the goods, a counter for the person, and a table where bags are emptied
    l.fill(0, 'terminal', 4, { gap: 2, seat: SEAT }); l.fill(3, 'teller', 3, { align: 'center' }); l.line(1, ['crate', 'crate', 'locker', 'barrel'], { align: 'start' });
    const lanes = Math.max(1, Math.floor((l.U - 3) / 6)); for (let i = 0; i < lanes; i++) { const u = 2 + i * 6; if (!l.put(0, 'belt', u, Math.floor(l.V / 2) - 1)) l.put(0, 'table', u, Math.floor(l.V / 2) - 1); if (l.V > 8) l.put(0, i % 2 ? 'loot' : 'table', u + 3, Math.floor(l.V / 2) + 1); }
    l.corners('kiosk', 'kiosk');
  } },

  /* Making things */
  assembly: { floor: 'concrete', light: WHITE, power: 0.75, put: (l) => {
    // Belts the length of the hall, with machines beside them and people at the ends
    const k = l.U >= l.V ? 0 : 1, U = l.long(k), V = l.deep(k);
    for (let v = 2; v + 1 < V - 1; v += 5) { for (let u = 1; u + 2 <= U - 1; u += 2) l.put(k, 'belt', u, v); for (let u = 2, i = 0; u + 2 <= U - 2; u += 5, i++) l.put(k, i % 2 ? 'press' : 'robotarm', u, v + 1); }
    l.line(0, ['locker', 'terminal'], { align: 'start' }); stack(l, ['crate'], Math.min(6, Math.floor(l.size / 20)));
  } },
  smelter: { floor: 'brick', light: FIRE, power: 0.5, put: (l) => { l.fill(0, 'furnace', Math.max(1, Math.floor((l.U + 1) / 5)), { gap: 2 }); l.grid('crucible', l.inner(4, 1, 1, 1), { gapU: 2, gapV: 2, aisle: 2 }); l.line(1, ['orepile', 'orepile'], { align: 'start' }); l.line(2, ['terminal'], { align: 'start' }); } },
  crusher: { floor: 'metal', light: WHITE, power: 0.6, put: (l) => { if (!l.center('drill', 0, l.inner(1, 1, 1, 1))) l.center('press'); l.fill(0, 'belt', 4, { align: 'center' }); l.line(1, ['orepile', 'orepile'], { align: 'start' }); l.line(3, ['locker', 'terminal'], { align: 'start' }); } },

  /* Homes and farms */
  home: { floor: 'wood', light: WARM, power: 0.7, put: (l) => {
    // The kitchen in one corner, the table in the middle, and the bed as far from the door as it goes
    l.line(0, ['bed', 'locker'], { align: 'start' }); l.line(1, l.V >= 5 ? ['sinkunit', 'stove', 'counter'] : ['stove', 'counter'], { align: 'center' });
    if (big(l, 5, 5)) l.dine(l.inner(1, 1, 1, 0), 'roundtable', SEAT, 1); else if (big(l, 4, 4)) l.dine(l.inner(1, 1, 0, 0), 'table', 'stool', 1);
    if (l.size > 30) l.line(3, ['sofa'], { align: 'start' }); l.line(2, ['books'], { align: 'end' }); l.corners('plant');
  } },
  /** A kitchen people live in */
  hearth: { floor: 'wood', light: WARM, power: 0.75, put: (l) => { l.round(l.U + l.V > 9 ? ['fridge', 'counter', 'stove', 'sinkunit', 'counter'] : ['counter', 'stove', 'sinkunit'], [0, 1]); if (big(l, 5, 5)) l.dine(l.inner(1, 1, 0, 0), 'roundtable', SEAT, 1); else l.dine(l.inner(1, 1, 0, 0), 'table', 'stool', 1); if (l.V >= 6) l.line(3, ['shelf']); } },
  barn: { floor: 'soil', light: WARM, power: 0.6, put: (l, s, r) => { if (big(l, 8, 8)) l.center('rover', 0, l.inner(1, 1, 1, 1)); l.fill(0, 'haystack', 3); l.fill(3, 'haystack', 1, { align: 'end' }); l.line(1, ['workbench', 'woodcrate', 'woodcrate'], { align: 'end' }); s.strew(r, ['grass'], 5); } },

  /* Old and strange */
  crypt: { floor: 'ancient', light: OLD, power: 0.4, put: (l, s, r) => { l.grid('sarcophagus', l.inner(0, 1, 1, 1), { gapU: 1, gapV: 1, aisle: 2 }) || l.center('sarcophagus'); s.strew(r, ['rubble', 'bones'], 2); } },
  ancient: { floor: 'ancient', light: OLD, power: 0.45, put: (l, s, r) => { if (big(l, 6, 6)) { l.center('obelisk'); for (const [u, v] of [[1, 1], [l.U - 2, 1], [1, l.V - 2], [l.U - 2, l.V - 2]]) l.put(0, 'pillar', u, v); } l.line(0, ['sentinel', 'sentinel'], { gap: Math.max(1, Math.min(4, l.U - 4)) }); s.strew(r, ['rubble', 'pebbles'], 3); } },
  nestroom: { floor: 'organic', light: rgb('#ff9fae'), power: 0.45, put: (l, s, r) => { s.strew(r, ['eggs', 'eggs', 'tendril', 'web', 'polyp'], Math.floor(l.size / 7)); s.strew(r, ['bones'], 2); } },
  brood: { floor: 'organic', light: rgb('#ffb08f'), power: 0.5, put: (l) => { l.grid('eggs', l.inner(1, 1, 1, 1), { gapU: 1, gapV: 1, aisle: 2 }); l.corners('polyp', 'polyp', 'polyp'); l.line(0, ['vat']); } },
};
const mid = (l: Lay): [number, number] => [l.r.x + l.r.w / 2, l.r.y + l.r.h / 2];
/** Rows of benches in two blocks, all looking at the front */
function benches(l: Lay, from: number, kind: 'pew' | 'bench') {
  const n = Math.floor((l.U - 2) / 4), wide = n * 2;
  if (!n) { for (let v = from; v < l.V - 1; v += 2) l.put(0, kind, Math.floor(l.U / 2) - 1, v, 2); return; }
  for (let v = from; v < l.V - 1; v += 2) for (const u0 of [Math.max(0, Math.floor(l.U / 2) - 1 - wide), Math.min(l.U - wide, Math.ceil(l.U / 2) + 1)]) for (let i = 0; i < n; i++) l.put(0, kind, u0 + i * 2, v, 2);
}

/** Uses read from what a room is called, most telling first. */
const NAMES: [RegExp, string][] = [
  [/banking hall|transfer/i, 'banking'], [/(dealing|exchange) floor/i, 'dealing'], [/strong ?room/i, 'strongroom'], [/showroom|sample room/i, 'showroom'], [/auction/i, 'auction'], [/reception of state/i, 'legation'], [/document room/i, 'papers'], [/prize hold|finds/i, 'spoils'], [/inspection/i, 'inspection'], [/black market/i, 'bazaar'], [/hiring|labor office/i, 'office'],
  [/observation lounge/i, 'lounge'], [/emitter|shield/i, 'power'], [/test stand|engine test/i, 'workshop'], [/washroom|toilet|latrine|shower/i, 'washroom'], [/laundry/i, 'laundry'], [/mess and galley/i, 'messgalley'], [/escape pod|life ?pod/i, 'pods'], [/suit store|suit room/i, 'suits'], [/lift lobby|stair|tether lift/i, 'lobby'], [/drill deck|gymnas|training|fighting pit/i, 'gym'], [/diplomatic/i, 'office'], [/terrace/i, 'lounge'], [/storm shelter/i, 'bunks'], [/isolation/i, 'medbay'], [/cradle/i, 'hangar'], [/labor yard/i, 'workshop'], [/resonance/i, 'chapel'], [/ready room|briefing/i, 'class'],
  [/throne|audience/i, 'throne'], [/council|chamber of|committee|board ?room/i, 'council'], [/great hall|union hall|arrivals hall/i, 'hallgrand'], [/class|lecture|school/i, 'class'], [/garage|motor/i, 'garage'], [/crypt|tomb|reliquar/i, 'crypt'], [/brood|hatch/i, 'brood'], [/guardian/i, 'ancient'],
  [/holding|interrogat|sound|questioning/i, 'interrogation'], [/solitary|cell/i, 'cell'], [/brig|security/i, 'brig'], [/barrack|garrison|troop/i, 'barracks'], [/guard/i, 'guard'], [/armou?ry|weapon|munition/i, 'armory'], [/torpedo|missile|magazine/i, 'torpedoes'], [/gun|batter|turret|cannon/i, 'guns'],
  [/flight control|bridge$|^bridge|flag bridge/i, 'bridge'], [/command|swarm control|aperture|tower/i, 'command'], [/control|traffic|listening|dockmaster|queue|tracking|sensor|signal|comm\b|comms|communic|monitor/i, 'control'], [/crew|bunk|berth|dormitor|shift quarters|hostel|hotel/i, 'bunks'], [/suite|cabin|captain|warden|abbot|quarters|private|bedroom/i, 'cabin'],
  [/mess|refector|canteen|ration/i, 'mess'], [/house kitchen|family kitchen|healer/i, 'hearth'], [/galley|kitchen/i, 'galley'], [/surg/i, 'surgery'], [/infirm|\bmed|clinic|\bwards?\b|sick|quarantine/i, 'medbay'], [/air ?lock|visitors’ lock/i, 'airlock'], [/life support|scrub|\bair\b/i, 'life'], [/fuel|coolant|water|heat sink/i, 'tanks'], [/suit|docking bay|\bdock$/i, 'dock'], [/reactor|anchor engine|emitter/i, 'reactor'], [/engine|drive|thrust/i, 'engine'],
  [/hydro|garden|greenhouse|cloister|crop|botan/i, 'hydro'], [/cold store|cold room|pantry/i, 'coldstore'], [/cryo/i, 'cryo'], [/specimen/i, 'specimens'], [/\blab|clean|optics|survey|test/i, 'lab'], [/archive|scriptorium|librar|record|chart/i, 'archive'], [/comput|processor|server|data/i, 'servers'], [/observ|telescope|array/i, 'observatory'],
  [/smelt|furnace|foundr|\bcast/i, 'smelter'], [/crush|\bore\b|\bpit\b|grind/i, 'crusher'], [/mill|fabricat|assembl|gantry/i, 'assembly'], [/workshop|machine|repair|draft|maint/i, 'workshop'], [/capacitor|power|generator/i, 'power'], [/mirror|collector|shade/i, 'collectors'],
  [/hangar|shuttle|tug|dry dock|slip|launch|fighter bay|drone bay/i, 'hangar'], [/dock|berth/i, 'dock'], [/concourse|market|trading|atrium/i, 'concourse'], [/casino|gam/i, 'casino'], [/bath|pool|spa\b/i, 'baths'], [/wardroom/i, 'wardroom'], [/bar\b|tavern|club/i, 'bar'], [/lounge|parlor|rec room/i, 'lounge'],
  [/chapel|sanctuar|shrine|memorial|temple/i, 'chapel'], [/exchange|shop|stall/i, 'shop'], [/office|customs|toll|admin|court/i, 'office'], [/vault|bond|safe/i, 'vault'], [/warehouse/i, 'cargo'], [/house|home|apartment|flat\b/i, 'home'], [/cargo|depot|hold\b|freight/i, 'cargo'], [/store/i, 'stores'],
];
export const useOf = (name: string): string => NAMES.find(([re]) => re.test(name))?.[1] ?? 'stores';

/** What a room is no use without, or what does instead where that does not fit */
const MUST: Record<string, string[]> = {
  bridge: ['helm|console', 'command|chair'], command: ['console'], control: ['console'], observatory: ['dish|console', 'console'], servers: ['server'], bunks: ['bunk|bed'], barracks: ['bunk|bed'], cabin: ['bed'], washroom: ['toilet', 'basin'], laundry: ['washer'],
  mess: ['table', 'foodunit|counter'], messgalley: ['stove', 'sinkunit', 'table'], wardroom: ['table'], galley: ['stove', 'sinkunit|basin'], baths: ['bathtub'], lounge: ['sofa'], bar: ['barcounter|bottles', 'roundtable|table'], casino: ['roundtable|table', 'terminal'],
  medbay: ['medbed'], surgery: ['medbed'], lab: ['labbench'], specimens: ['vat'], cryo: ['pod'], archive: ['books'], class: ['table'], life: ['scrubber'], tanks: ['tank|pipes'], reactor: ['reactor|generator|capacitor', 'console|terminal'], engine: ['enginecore|capacitor'], power: ['generator|capacitor'], collectors: ['collector'],
  workshop: ['workbench'], hydro: ['hydro'], stores: ['shelf|crate|locker'], coldstore: ['fridge'], suits: ['suitrack'], pods: ['podhatch'], cargo: ['container|shelf|crate'], vault: ['locker'], shop: ['counter', 'shelf'], garage: ['rover|workbench'], hangar: ['shuttle|fighter|lifepod|workbench'], brig: ['bed', 'toilet'], cell: ['bed', 'toilet'], armory: ['weaponrack'], guns: ['gunbreech'],
  torpedoes: ['torpedo|crate'], office: ['desk'], council: ['table'], hallgrand: ['bench|chair'], chapel: ['altar'], throne: ['command'], assembly: ['belt|press'], smelter: ['furnace|crucible'], crusher: ['press|drill|belt'], banking: ['teller'], dealing: ['console'], strongroom: ['safe'], showroom: ['showcase'], auction: ['desk'], legation: ['desk'], papers: ['workbench'], spoils: ['loot|crate'], bazaar: ['stall|loot'], inspection: ['belt|teller'], home: ['bed', 'stove'], hearth: ['stove', 'roundtable|table'], crypt: ['sarcophagus'],
};
/** Sees to it that a room has what it is for: in whatever space is left, or in place of everything else. */
function see(l: Lay, use: Use) {
  const { s, r } = l, must = (MUST[r.kind] ?? []).map((m) => m.split('|')), props = s.props.length, lamps = s.lamps.length, doors = s.doors.length, keep = s.keep.slice(), busy = s.busy.slice();
  const fits = (kind: string) => [0, 1, 3, 2].some((k) => l.line(k, [kind], { align: 'start' })) || !!l.center(kind) || !!l.center(kind, 1);
  const lacks = (or: boolean) => { const have = new Set(s.props.slice(props).map((p) => s.stood.get(p))); return must.filter((m) => !(or ? m : m.slice(0, 1)).some((k) => have.has(k))); };
  const clear = () => { s.props.length = props; s.lamps.length = lamps; s.keep.set(keep); s.busy.set(busy); };
  use.put(l, s, r);
  const settle = () => { lacks(false).forEach((m) => fits(m[0])); return !lacks(false).length; };
  if (settle() || s.doors.length !== doors) return;
  // Too full or too small: what matters most goes first, and the rest where it still can
  clear();
  must.forEach((m) => fits(m[0]));
  if (!lacks(false).length) { l.corners('locker'); return; }
  clear(); use.put(l, s, r); settle();
  lacks(true).forEach((m) => m.slice(1).some(fits));
  if (!lacks(true).length) return;
  clear();
  must.forEach((m) => m.some(fits));
}

/** Gives every room its floor, lights, and furniture. */
export function furnish(s: Site, only?: (r: Room) => boolean, wear = s.look.wear) {
  for (const r of s.rooms) {
    if (r.open || (only && !only(r))) continue;
    const use = USES[r.kind] ?? USES.stores, l = new Lay(s, r);
    if (r.kind !== 'hall') see(l, use);
    const dead = wear > 0.75 && s.rng.chance(0.55);
    if (dead) s.strew(r, ['scrap', 'blood', 'scorch', 'scrap'], Math.max(1, Math.floor((r.w * r.h) / 14)));
    s.light(r, dead ? scale(use.light, 0.5) : use.light, use.power * (dead ? 0.35 : 1));
  }
}
export const floorOf = (kind: string): FloorKind => (USES[kind] ?? USES.stores).floor;
