import { rgb, scale, type RGB } from './tile';
import type { FloorKind } from './floors';
import type { Room } from './scene';
import type { Side, Site } from './site';

/** What rooms are used for, and the furniture that goes with it. */

const WHITE = rgb('#e6f0ff'), WARM = rgb('#ffd9a0'), CLEAN = rgb('#dff6ff'), RED = rgb('#ff7a60'), GROW = rgb('#e3b6ff'), FIRE = rgb('#ffa257'), BLUE = rgb('#8fc4ff'), GREEN = rgb('#a8f0b8'), DIM = rgb('#c9b48f');

interface Use { floor: FloorKind; light: RGB; power: number; put: (s: Site, r: Room) => void }

const seats = (s: Site, r: Room, table: string, more: string) => {
  // Tables with chairs drawn up to them, facing each other
  const before = s.props.length;
  if (!s.rows(r, table, 2, 2, 0, 1)) s.middle(r, table);
  for (const t of s.props.slice(before)) for (const [dx, dy, side] of table === 'roundtable' ? [[-1.05, 0, 1], [1.05, 0, 3], [0, -1.05, 2], [0, 1.05, 0]] as const : [[-0.45, -0.68, 2], [0.45, -0.68, 2], [-0.45, 0.68, 0], [0.45, 0.68, 0]] as const) {
    const x = t.x + dx, y = t.y + dy;
    if (s.roomAt(Math.floor(x), Math.floor(y)) === r.id && s.rng.chance(0.85)) s.prop(more, x, y, (side * Math.PI) / 2 + s.rng.range(-0.3, 0.3));
  }
};
/** Things that end up in the corners of a place that is lived in. */
const MORE: Record<string, string[]> = {
  bridge: ['server', 'locker', 'terminal'], command: ['console', 'server', 'locker', 'terminal'], control: ['server', 'locker', 'terminal', 'crate'], bunks: ['locker', 'crate', 'plant', 'terminal'], mess: ['crate', 'plant', 'barrel', 'terminal', 'locker'], medbay: ['locker', 'terminal', 'counter', 'plant'], life: ['pipes', 'capacitor', 'barrel', 'tank'],
  reactor: ['capacitor', 'pipes', 'locker', 'terminal'], engine: ['pipes', 'capacitor', 'barrels', 'crate', 'locker'], stores: ['crate', 'shelf', 'barrel', 'woodcrate'], cargo: ['crate', 'crate', 'barrels', 'shelf'], hydro: ['tank', 'crate', 'pipes', 'terminal'], workshop: ['shelf', 'crate', 'barrel', 'locker', 'workbench'], lab: ['terminal', 'server', 'locker', 'counter', 'plant'],
  specimens: ['terminal', 'counter', 'server'], cryo: ['terminal', 'capacitor'], archive: ['books', 'desk', 'plant'], barracks: ['locker', 'crate', 'weaponrack'], armory: ['weaponrack', 'locker', 'crate'], guns: ['crate', 'locker', 'capacitor'], hangar: ['crate', 'barrels', 'workbench', 'locker', 'pipes'], dock: ['crate', 'locker'], bar: ['plant', 'barrel', 'terminal'], lounge: ['plant', 'sofa', 'books'],
  shop: ['woodcrate', 'shelf', 'barrel'], office: ['books', 'plant', 'locker', 'desk'], chapel: ['brazier', 'plant'], throne: ['plant', 'statue'], hallgrand: ['plant', 'bench', 'statue'], concourse: ['plant', 'bench', 'terminal', 'stall'], casino: ['plant', 'terminal', 'sofa'], assembly: ['crate', 'terminal', 'barrels', 'shelf', 'robotarm'], smelter: ['orepile', 'barrel', 'pipes', 'crucible'], crusher: ['orepile', 'crate', 'minecart', 'barrel'],
  power: ['capacitor', 'pipes', 'terminal', 'locker'], collectors: ['capacitor', 'server', 'terminal'], observatory: ['server', 'desk', 'terminal'], vault: ['crate', 'locker'], home: ['plant', 'shelf', 'crate', 'books'], barn: ['haystack', 'woodcrate', 'barrel'], garage: ['barrels', 'shelf', 'crate', 'workbench'], brig: ['locker', 'crate', 'bed'],
};
const chairs = (s: Site, from: number, at: string[]) => { for (const p of s.props.slice(from)) if (at.includes(p.kind)) { const d = p.kind === 'console' || p.kind === 'desk' ? 0.85 : 0.75, x = p.x - Math.sin(p.turn) * d, y = p.y + Math.cos(p.turn) * d; if (s.roomAt(Math.floor(x), Math.floor(y)) === s.roomAt(Math.floor(p.x), Math.floor(p.y))) s.prop('chair', x, y, p.turn + s.rng.range(-0.35, 0.35)); } };
const working = (s: Site, r: Room, kind: string, n: number, sides?: Side[]) => { const from = s.props.length; s.along(r, kind, n, sides); chairs(s, from, [kind]); };
const big = (r: Room, w: number, h: number) => Math.min(r.w, r.h) >= Math.min(w, h) && Math.max(r.w, r.h) >= Math.max(w, h);
const size = (r: Room) => r.w * r.h;

export const USES: Record<string, Use> = {
  hall: { floor: 'metal', light: WHITE, power: 0.6, put: () => {} },
  bridge: { floor: 'deck', light: BLUE, power: 0.6, put: (s, r) => { if (big(r, 7, 6)) s.middle(r, 'holotable'); else s.middle(r, 'command', 3); working(s, r, 'console', Math.max(3, Math.floor((r.w + r.h) / 2.6))); s.along(r, 'terminal', 2); } },
  command: { floor: 'deck', light: BLUE, power: 0.6, put: (s, r) => { if (big(r, 6, 5)) s.middle(r, 'holotable'); working(s, r, 'console', Math.max(2, Math.floor(size(r) / 9))); s.along(r, 'server', 2); s.along(r, 'locker', 1); } },
  control: { floor: 'metal', light: BLUE, power: 0.6, put: (s, r) => { working(s, r, 'console', Math.max(2, Math.floor(size(r) / 10))); s.along(r, 'server', 1 + Math.floor(size(r) / 24)); if (big(r, 6, 6)) s.middle(r, 'holotable'); } },
  bunks: { floor: 'deck', light: WARM, power: 0.55, put: (s, r) => { s.along(r, 'bunk', Math.max(2, Math.floor((r.w + r.h) / 2.3))); s.along(r, 'locker', Math.ceil(size(r) / 14)); if (size(r) > 26) s.middle(r, 'table'); } },
  cabin: { floor: 'carpet', light: WARM, power: 0.6, put: (s, r) => { s.along(r, 'bed', 1); working(s, r, 'desk', 1); s.along(r, 'locker', 1); s.along(r, 'books', 1); if (size(r) > 24) { s.along(r, 'sofa', 1); s.along(r, 'plant', 1); } } },
  mess: { floor: 'tile', light: WARM, power: 0.7, put: (s, r) => { s.along(r, 'counter', Math.max(1, Math.floor(r.w / 3)), [0]); seats(s, r, 'table', 'stool'); s.along(r, 'crate', 1); s.along(r, 'plant', 1); } },
  galley: { floor: 'tile', light: WARM, power: 0.75, put: (s, r) => { s.along(r, 'counter', 3, [0, 1]); s.along(r, 'stove', 2, [0, 1, 3]); s.along(r, 'barrel', 1); s.along(r, 'shelf', 1); if (size(r) > 20) s.middle(r, 'table'); } },
  medbay: { floor: 'tile', light: CLEAN, power: 0.95, put: (s, r) => { s.along(r, 'medbed', Math.max(2, Math.floor(size(r) / 8)), [0, 2]); s.along(r, 'counter', 1); s.along(r, 'shelf', 1); s.along(r, 'terminal', 1); if (big(r, 6, 6)) s.middle(r, 'medbed'); } },
  life: { floor: 'grate', light: GREEN, power: 0.55, put: (s, r) => { if (big(r, 6, 5)) s.rows(r, 'tank', 1, 1, 0, 1, 0.8); else s.along(r, 'tank', 2); s.along(r, 'pipes', 3); s.along(r, 'terminal', 1); } },
  reactor: { floor: 'grate', light: RED, power: 0.35, put: (s, r) => { if (!(big(r, 6, 6) && s.middle(r, 'reactor'))) s.middle(r, 'capacitor'); s.along(r, 'capacitor', 3); s.along(r, 'pipes', 2); working(s, r, 'console', 1); } },
  engine: { floor: 'grate', light: RED, power: 0.45, put: (s, r) => { const across = r.h >= r.w; if (big(r, 6, 4)) s.rows(r, 'enginecore', 2, 1, across ? 1 : 1, 1); s.along(r, 'pipes', 4); s.along(r, 'capacitor', 2); working(s, r, 'console', 1); s.along(r, 'workbench', 1); } },
  stores: { floor: 'metal', light: DIM, power: 0.6, put: (s, r) => { s.along(r, 'shelf', Math.floor((r.w + r.h) / 4)); s.strew(r, ['crate', 'crate', 'barrel', 'woodcrate'], Math.floor(size(r) / 6)); } },
  cargo: { floor: 'metal', light: WHITE, power: 0.6, put: (s, r) => { const up = r.h > r.w; if (big(r, 8, 6)) s.rows(r, 'container', 1, 2, up ? 0 : 1, 1, 0.72); s.along(r, 'crate', Math.floor(size(r) / 14)); s.strew(r, ['crate', 'barrel', 'barrels'], Math.floor(size(r) / 14)); s.along(r, 'terminal', 1); } },
  brig: { floor: 'concrete', light: RED, power: 0.55, put: (s, r) => { s.along(r, 'bed', Math.max(1, Math.floor(size(r) / 12))); s.along(r, 'locker', 1); s.along(r, 'terminal', 1); working(s, r, 'desk', 1); } },
  cell: { floor: 'concrete', light: DIM, power: 0.35, put: (s, r) => { s.along(r, 'bed', 1); s.along(r, 'stool', 1); } },
  hydro: { floor: 'grate', light: GROW, power: 0.75, put: (s, r) => { s.rows(r, 'hydro', 1, 1, r.h > r.w * 1.4 ? 1 : 0, 1); s.along(r, 'tank', 1); s.along(r, 'terminal', 1); } },
  workshop: { floor: 'metal', light: WHITE, power: 0.75, put: (s, r) => { s.along(r, 'workbench', Math.max(2, Math.floor(size(r) / 14))); s.along(r, 'shelf', 1); if (big(r, 6, 5)) s.middle(r, 'robotarm'); s.along(r, 'crate', 2); s.strew(r, ['scrap'], 2); } },
  lab: { floor: 'tile', light: CLEAN, power: 0.9, put: (s, r) => { working(s, r, 'console', 2); s.along(r, 'counter', 2); s.along(r, 'vat', 1 + Math.floor(size(r) / 30)); if (big(r, 6, 5)) s.middle(r, 'table'); s.along(r, 'shelf', 1); s.along(r, 'terminal', 1); } },
  specimens: { floor: 'tile', light: GREEN, power: 0.55, put: (s, r) => { s.rows(r, 'vat', 1, 1, 0, 1, 0.85); s.along(r, 'pod', 2); s.along(r, 'terminal', 1); } },
  cryo: { floor: 'metal', light: BLUE, power: 0.55, put: (s, r) => { s.rows(r, 'pod', 1, 1, 0, 1, 0.92); s.along(r, 'terminal', 2); } },
  archive: { floor: 'carpet', light: WARM, power: 0.6, put: (s, r) => { s.rows(r, 'books', 0, 1, r.h > r.w ? 1 : 0, 1, 0.9); s.along(r, 'books', 3); working(s, r, 'desk', 1); } },
  servers: { floor: 'grate', light: BLUE, power: 0.5, put: (s, r) => { s.rows(r, 'server', 0, 1, 0, 1, 0.9); working(s, r, 'console', 1); s.along(r, 'server', 3); } },
  barracks: { floor: 'concrete', light: WHITE, power: 0.6, put: (s, r) => { s.along(r, 'bunk', Math.max(3, Math.floor((r.w + r.h) / 2))); s.along(r, 'weaponrack', 1); s.along(r, 'locker', 3); if (size(r) > 30) s.middle(r, 'table'); } },
  armory: { floor: 'concrete', light: RED, power: 0.6, put: (s, r) => { s.along(r, 'weaponrack', Math.max(2, Math.floor((r.w + r.h) / 4))); s.along(r, 'locker', 3); if (big(r, 5, 5)) s.middle(r, 'workbench'); s.along(r, 'crate', 3, undefined, { tint: rgb('#5c6b52') }); } },
  guns: { floor: 'metal', light: RED, power: 0.55, put: (s, r) => { const out: Side = r.y + r.h / 2 < s.h / 2 ? 0 : 2; s.along(r, 'gunbreech', Math.max(1, Math.floor(r.w / 4)), [out]); s.along(r, 'crate', 2, undefined, { tint: rgb('#5c6b52') }); s.along(r, 'terminal', 1); } },
  torpedoes: { floor: 'metal', light: RED, power: 0.55, put: (s, r) => { s.rows(r, 'torpedo', 1, 1, 1, 1, 0.85); s.along(r, 'terminal', 1); } },
  hangar: { floor: 'metal', light: WHITE, power: 0.75, put: (s, r) => { if (big(r, 11, 9)) s.middle(r, 'shuttle', 3); else if (big(r, 7, 6)) s.middle(r, 'fighter', 3); s.along(r, 'crate', 3); s.along(r, 'workbench', 1); s.along(r, 'barrels', 1); s.along(r, 'locker', 2); } },
  dock: { floor: 'hazard', light: WHITE, power: 0.65, put: (s, r) => { s.along(r, 'locker', 2); s.along(r, 'crate', 2); s.along(r, 'terminal', 1); } },
  airlock: { floor: 'hazard', light: RED, power: 0.45, put: (s, r) => { if (size(r) > 6) s.along(r, 'locker', 1); } },
  bar: { floor: 'wood', light: WARM, power: 0.75, put: (s, r) => { const n = Math.max(2, Math.floor(r.w / 3)); s.along(r, 'bottles', n, [0]); for (let x = r.x + 1; x + 2 <= r.x + r.w - 2; x += 2) if (s.stand(r, 'barcounter', x, r.y + 2, 0)) for (const d of [0.5, 1.5]) s.prop('stool', x + d, r.y + 3.35); const rest = { ...r, y: r.y + 4, h: r.h - 4 }; if (rest.h > 3) seats(s, rest, 'roundtable', 'chair'); s.along(r, 'plant', 1, [2]); } },
  lounge: { floor: 'carpet', light: WARM, power: 0.65, put: (s, r) => { s.along(r, 'sofa', 2); if (big(r, 5, 5)) s.middle(r, 'roundtable'); s.along(r, 'plant', 2); s.along(r, 'books', 1); } },
  shop: { floor: 'wood', light: WARM, power: 0.75, put: (s, r) => { s.along(r, 'counter', 1, [0]); s.along(r, 'shelf', Math.floor((r.w + r.h) / 4)); if (big(r, 6, 5)) s.rows(r, 'shelf', 1, 2, 0, 2, 0.7); s.along(r, 'woodcrate', 2); } },
  office: { floor: 'carpet', light: WHITE, power: 0.7, put: (s, r) => { if (big(r, 7, 5)) { const from = s.props.length; s.rows(r, 'desk', 1, 2, 0, 1, 0.9); chairs(s, from, ['desk']); } else working(s, r, 'desk', 2); s.along(r, 'books', 1); s.along(r, 'locker', 1); s.along(r, 'plant', 1); } },
  chapel: { floor: 'marble', light: WARM, power: 0.6, put: (s, r) => { const v = r.h >= r.w; if (v) { s.stand(r, 'altar', r.x + Math.floor(r.w / 2) - 1, r.y + 1, 0); const half = Math.floor((r.w - 2) / 2); for (let y = r.y + 4; y < r.y + r.h - 1; y += 2) for (const x0 of [r.x + 1, r.x + r.w - 1 - Math.floor(half / 2) * 2]) for (let i = 0; i + 2 <= half; i += 2) s.stand(r, 'pew', x0 + i, y, 2); } else { s.stand(r, 'altar', r.x + 1, r.y + Math.floor(r.h / 2) - 1, 3); const half = Math.floor((r.h - 2) / 2); for (let x = r.x + 4; x < r.x + r.w - 1; x += 2) for (const y0 of [r.y + 1, r.y + r.h - 1 - Math.floor(half / 2) * 2]) for (let i = 0; i + 2 <= half; i += 2) s.stand(r, 'pew', x, y0 + i, 1); } s.along(r, 'brazier', 2, v ? [0, 2] : [1, 3]); } },
  throne: { floor: 'marble', light: WARM, power: 0.75, put: (s, r) => { s.prop('rug', r.x + r.w / 2, r.y + r.h / 2, 0, { w: r.w >= r.h ? r.w - 2 : 2.4, h: r.w >= r.h ? 2.4 : r.h - 2 }); if (r.w >= r.h) s.stand(r, 'command', r.x + 1, r.y + Math.floor(r.h / 2), 1); else s.stand(r, 'command', r.x + Math.floor(r.w / 2), r.y + 1, 2); if (r.w >= r.h) for (let x = r.x + 2; x < r.x + r.w - 1; x += 3) for (const y of [r.y + 1, r.y + r.h - 2]) s.stand(r, 'pillar', x, y); else for (let y = r.y + 2; y < r.y + r.h - 1; y += 3) for (const x of [r.x + 1, r.x + r.w - 2]) s.stand(r, 'pillar', x, y); s.along(r, 'brazier', 2); } },
  hallgrand: { floor: 'marble', light: WHITE, power: 0.75, put: (s, r) => { if (big(r, 8, 7)) s.middle(r, 'fountain'); else s.middle(r, 'statue'); s.along(r, 'plant', 4); s.along(r, 'sofa', 2); } },
  concourse: { floor: 'tile', light: WHITE, power: 0.75, put: (s, r) => { if (big(r, 9, 8)) s.middle(r, 'fountain'); s.along(r, 'stall', 3, [0, 2]); s.along(r, 'plant', 4); s.along(r, 'bench', 3); s.along(r, 'terminal', 2); } },
  casino: { floor: 'carpet', light: WARM, power: 0.7, put: (s, r) => { s.along(r, 'barcounter', 2, [0]); seats(s, r, 'roundtable', 'chair'); s.along(r, 'terminal', 4); s.along(r, 'plant', 2); } },
  baths: { floor: 'tile', light: CLEAN, power: 0.7, put: (s, r) => { if (big(r, 5, 5)) s.middle(r, 'fountain'); s.along(r, 'bench', 3); s.along(r, 'plant', 2); s.along(r, 'locker', 1); } },
  class: { floor: 'wood', light: WHITE, power: 0.8, put: (s, r) => { const from = s.props.length; s.stand(r, 'desk', r.x + Math.floor(r.w / 2) - 1, r.y + 1, 2); s.rows({ ...r, y: r.y + 2, h: r.h - 2 }, 'desk', 1, 1, 0, 1, 0.92); chairs(s, from, ['desk']); s.along(r, 'books', 2, [1, 3]); } },
  assembly: { floor: 'concrete', light: WHITE, power: 0.75, put: (s, r) => { const flat = r.w >= r.h, len = flat ? r.w : r.h, wide = flat ? r.h : r.w; for (let k = 2; k + 1 < wide - 1; k += 5) { for (let i = 1; i + 2 <= len - 1; i += 2) s.stand(r, 'belt', flat ? r.x + i : r.x + k, flat ? r.y + k : r.y + i, flat ? 0 : 1); for (let i = 2; i + 2 <= len - 2; i += 5) s.stand(r, i % 2 ? 'press' : 'robotarm', flat ? r.x + i : r.x + k + 1, flat ? r.y + k + 1 : r.y + i); } s.along(r, 'crate', 5); s.along(r, 'terminal', 2); s.along(r, 'barrels', 1); } },
  smelter: { floor: 'brick', light: FIRE, power: 0.5, put: (s, r) => { s.along(r, 'furnace', Math.max(1, Math.floor(r.w / 5)), [0]); s.rows({ ...r, y: r.y + 3, h: r.h - 3 }, 'crucible', 2, 2, 0, 1, 0.8); s.along(r, 'orepile', 2, [2, 1, 3]); s.along(r, 'terminal', 1); } },
  crusher: { floor: 'metal', light: WHITE, power: 0.6, put: (s, r) => { if (!s.middle(r, 'drill')) s.middle(r, 'press'); s.along(r, 'orepile', 3); s.along(r, 'belt', 3); s.along(r, 'terminal', 1); } },
  power: { floor: 'concrete', light: WHITE, power: 0.6, put: (s, r) => { s.rows(r, 'generator', 1, 1, 0, 1, 0.8); s.along(r, 'capacitor', 4); s.along(r, 'terminal', 1); } },
  collectors: { floor: 'grate', light: BLUE, power: 0.6, put: (s, r) => { s.rows(r, 'collector', 1, 1, 0, 1, 0.8); s.along(r, 'capacitor', 4); working(s, r, 'console', 1); } },
  observatory: { floor: 'deck', light: BLUE, power: 0.4, put: (s, r) => { if (big(r, 5, 5)) s.middle(r, 'dish'); working(s, r, 'console', 3); s.along(r, 'server', 1); } },
  vault: { floor: 'metal', light: DIM, power: 0.55, put: (s, r) => { s.along(r, 'locker', Math.floor((r.w + r.h) / 2)); s.strew(r, ['crate'], Math.floor(size(r) / 9)); } },
  interrogation: { floor: 'concrete', light: CLEAN, power: 0.7, put: (s, r) => { s.middle(r, 'dentalchair'); s.along(r, 'counter', 1); s.along(r, 'terminal', 1); } },
  home: { floor: 'wood', light: WARM, power: 0.7, put: (s, r) => { s.along(r, 'counter', 1); s.along(r, 'stove', 1); if (big(r, 5, 5)) seats(s, r, 'roundtable', 'chair'); s.along(r, 'bed', 1); s.along(r, 'books', 1); s.along(r, 'plant', 1); s.along(r, 'sofa', 1); } },
  barn: { floor: 'soil', light: WARM, power: 0.6, put: (s, r) => { s.along(r, 'haystack', Math.floor(size(r) / 14)); s.along(r, 'woodcrate', 3); s.along(r, 'workbench', 1); s.strew(r, ['grass'], 5); if (big(r, 8, 7)) s.middle(r, 'rover'); } },
  garage: { floor: 'concrete', light: WHITE, power: 0.7, put: (s, r) => { s.rows(r, 'rover', 1, 1, r.w > r.h ? 1 : 0, 1, 0.8); s.along(r, 'workbench', 1); s.along(r, 'barrels', 1); s.along(r, 'shelf', 1); } },
  crypt: { floor: 'ancient', light: rgb('#7ff0d8'), power: 0.4, put: (s, r) => { s.rows(r, 'sarcophagus', 1, 1, 0, 1, 0.85); s.along(r, 'brokenpillar', 1); s.strew(r, ['rubble', 'bones'], 2); } },
  ancient: { floor: 'ancient', light: rgb('#7ff0d8'), power: 0.45, put: (s, r) => { if (big(r, 6, 6)) s.middle(r, 'obelisk'); s.along(r, 'sentinel', 2); s.along(r, 'pillar', 4); s.strew(r, ['rubble', 'pebbles'], 3); } },
  nestroom: { floor: 'organic', light: rgb('#ff9fae'), power: 0.45, put: (s, r) => { s.strew(r, ['eggs', 'eggs', 'tendril', 'web', 'polyp'], Math.floor(size(r) / 7)); s.strew(r, ['bones'], 2); } },
  brood: { floor: 'organic', light: rgb('#ffb08f'), power: 0.5, put: (s, r) => { s.rows(r, 'eggs', 1, 1, 0, 1, 0.8); s.along(r, 'polyp', 3); s.along(r, 'vat', 1); } },
};

/** Uses read from what a room is called, most telling first. */
const NAMES: [RegExp, string][] = [
  [/throne|audience/i, 'throne'], [/great hall|council|chamber of/i, 'hallgrand'], [/class|lecture|school/i, 'class'], [/garage|motor/i, 'garage'], [/crypt|tomb|reliquar/i, 'crypt'], [/brood|hatch/i, 'brood'], [/guardian/i, 'ancient'],
  [/holding|interrogat|sound|questioning/i, 'interrogation'], [/solitary|cell/i, 'cell'], [/brig|security|guard/i, 'brig'], [/barrack|garrison|troop/i, 'barracks'], [/armou?ry|weapon|munition/i, 'armory'], [/torpedo|missile|magazine/i, 'torpedoes'], [/gun|batter|turret|cannon/i, 'guns'],
  [/bridge|command|swarm control|aperture|tower/i, 'command'], [/control|traffic|listening|dockmaster|queue|tracking|sensor|signal|comm/i, 'control'], [/crew|bunk|berth|dormitor|shift quarters|hostel/i, 'bunks'], [/suite|cabin|captain|warden|abbot|quarters|private/i, 'cabin'],
  [/mess|refector|canteen|ration/i, 'mess'], [/galley|kitchen/i, 'galley'], [/infirm|\bmed|surg|clinic|\bwards?\b|sick/i, 'medbay'], [/life support|scrub|water|\bair\b/i, 'life'], [/air ?lock|suit|docking bay|\bdock$/i, 'dock'], [/fuel|coolant/i, 'life'], [/reactor|anchor engine|emitter/i, 'reactor'], [/engine|drive|thrust/i, 'engine'],
  [/hydro|garden|greenhouse|cloister|crop|botan/i, 'hydro'], [/specimen|cryo/i, 'specimens'], [/\blab|clean|optics|survey|test/i, 'lab'], [/archive|scriptorium|librar|record/i, 'archive'], [/comput|processor|server|data/i, 'servers'], [/observ|telescope|array/i, 'observatory'],
  [/smelt|furnace|foundr|\bcast/i, 'smelter'], [/crush|\bore\b|\bpit\b|grind/i, 'crusher'], [/mill|fabricat|assembl|gantry/i, 'assembly'], [/workshop|machine|repair|draft|maint/i, 'workshop'], [/capacitor|power|generator/i, 'power'], [/mirror|collector|shade/i, 'collectors'],
  [/hangar|shuttle|tug|dry dock|slip|launch/i, 'hangar'], [/dock|berth/i, 'dock'], [/concourse|market|trading|atrium/i, 'concourse'], [/casino|gam/i, 'casino'], [/bath|pool|spa/i, 'baths'], [/bar\b|tavern|lounge|club|wardroom/i, 'bar'],
  [/chapel|sanctuar|shrine|memorial|temple/i, 'chapel'], [/exchange|shop|stall/i, 'shop'], [/office|customs|toll|admin|court/i, 'office'], [/vault|bond|safe/i, 'vault'], [/store|warehouse|cargo|depot|hold|freight/i, 'cargo'],
];
export const useOf = (name: string): string => NAMES.find(([re]) => re.test(name))?.[1] ?? 'stores';

/** Gives every room its floor, lights, and furniture. */
export function furnish(s: Site, only?: (r: Room) => boolean, wear = s.look.wear) {
  for (const r of s.rooms) {
    if (r.open || (only && !only(r))) continue;
    const use = USES[r.kind] ?? USES.stores;
    if (!r.hall || r.kind !== 'hall') use.put(s, r);
    if (MORE[r.kind]) for (let i = 0; i < 14 && s.crowding(r) < 0.36; i++) s.along(r, s.rng.pick(MORE[r.kind]), 1);
    const dead = wear > 0.75 && s.rng.chance(0.55);
    if (dead) s.strew(r, ['scrap', 'blood', 'scorch', 'scrap'], Math.max(1, Math.floor(size(r) / 14)));
    s.light(r, dead ? scale(use.light, 0.5) : use.light, use.power * (dead ? 0.35 : 1));
  }
}
export const floorOf = (kind: string): FloorKind => (USES[kind] ?? USES.stores).floor;
