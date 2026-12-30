import { ASSETS } from './assets';
import { furnish } from './furnish';
import { dropAt, front, HOMES, split, street, worksMap, type Named, type Town, type Wild } from './land';
import { moor } from './moor';
import { nature } from './nature';
import { cellOf, type Room, type Scene } from './scene';
import { airOf, wallsOf, type Setting } from './setting';
import type { Side, Site } from './site';
import { rgb } from './tile';
import { beneath, cityGround, dress, lots, NEON, panes, seal, shaft, sign, tower, type Box } from './urban';
import { roomSpec } from './vessels';

/** Streets, squares, roofs, and lower levels of a world that is one city. */

const deepIn = (set: Setting): Setting => ({ ...set, land: { ...set.land!, deep: true } });
const done = (set: Setting, s: Site, tone: Town['tone'], more: Partial<Scene> = {}): Scene => s.finish({ title: set.title, about: set.about, facts: set.facts, air: airOf(set), walls: wallsOf(set, tone), ...beneath(set), ...more });
const FLATS: Named[][] = [...HOMES.slice(1), [['Apartment lounge'], ['Private bedroom'], ['Kitchen']], [['Workshop'], ['Bunk room']]];

/** A building people can go into, filling its lot. Returns the way in. */
function shop(s: Site, b: Box, plan: Named[], side: Side): [number, number, Side] {
  const rooms = split(s, b, plan), [x, y] = front(s, rooms, side), big = rooms[0];
  s.mark(big.name, big.note, big.x + big.w / 2, big.y + big.h / 2);
  return [x, y, side];
}
const vehicles = (s: Site, y: number, n: number, clear: (x: number) => boolean, wide = 6) => {
  for (let i = 0; i < n * 8 && n > 0; i++) {
    const right = s.rng.chance(0.5), x = s.rng.int(1, s.w - 7), kind = s.rng.chance(s.look.swap?.truck ? 0 : 0.18) ? 'truck' : 'aircar', [w, l] = ASSETS[kind].size;
    if (!clear(x) || !clear(x + l)) continue;
    const top = right ? y + wide - w : y;
    let free = true;
    for (let v = 0; v < w && free; v++) for (let u = -1; u <= l && free; u++) free = s.has(x + u, top + v) && !s.busy[cellOf(s, x + u, top + v)];
    if (!free) continue;
    s.prop(kind, x + l / 2, top + w / 2, right ? Math.PI / 2 : -Math.PI / 2);
    for (let v = 0; v < w; v++) for (let u = 0; u < l; u++) s.busy[cellOf(s, x + u, top + v)] = 1;
    n--;
  }
};
/** Traffic far below a deck, or on its way past. */
const traffic = (s: Site, b: Box, down: boolean) => {
  const at: [number, number][] = [], shut = (x: number, y: number) => s.roomAt(Math.floor(x), Math.floor(y)) > 0 || s.towers.some((t) => x > t.x - 0.3 && y > t.y - 0.3 && x < t.x + t.w + 0.3 && y < t.y + t.h + 0.3);
  for (let i = 0, n = Math.max(1, Math.round((b.w * b.h) / 70)) + s.rng.int(0, 1), tries = 0; i < n && tries < 40; tries++) {
    const x = b.x + b.w * s.rng.next(), y = b.y + b.h * s.rng.next(), [a, c] = down ? [0.8, 1.6] : [1.6, 0.8];
    if (at.some(([u, v]) => Math.hypot(u - x, v - y) < 4) || [[0, 0], [a, c], [-a, c], [a, -c], [-a, -c]].some(([p, q]) => shut(x + p, y + q))) continue;
    s.prop('aircar', x, y, (down ? 0 : Math.PI / 2) + (s.rng.chance(0.5) ? Math.PI : 0), { k: s.rng.range(0.5, 0.68) });
    at.push([x, y]); i++;
  }
};

export function cityMap(set: Setting, T: Town): Scene { return T.square ? plaza(set, T) : T.tone === 'poor' ? alleys(set, T) : T.level === 'city' ? blocks(set, T) : avenue(set, T); }

/** What a gap between two parts of a city is, on the ground, at sea, in the clouds, and where there is only more city below. */
const GAPS = { ground: ['Park', 'The one strip of ground nobody has built on'], sea: ['Canal bridge', 'Deep enough for a barge, and nobody swims in it'], sky: ['Cloud bridge', 'The street goes on over the gap. Below it there is only weather'], none: ['Bridge', 'The street goes on over the gap. The next level down is two hundred meters below'] } as const;
/** Fills the gaps in a city with what belongs there. */
function fill(set: Setting, s: Site, gaps: Box[], down: boolean) {
  const { base, era } = set.land!;
  if (base === 'ground') { nature(s, 1.5); for (const g of gaps) for (let i = 0; i < Math.round((g.w * g.h) / 45); i++) dropAt(s, 'bench', g, 20, undefined, 0.2); }
  else if (base === 'sea') moor(s, gaps.length * 2 + 1, !!era);
  else for (const g of gaps) traffic(s, g, down);
}
const signs = (set: Setting, s: Site, doors: [number, number, Side][], share = 0.85) => { if (!set.land!.era) for (const [x, y, side] of doors) if (s.rng.chance(share)) sign(s, x, y, side); };

/** A street of a city that still has a sky: buildings wall to wall on both sides, yards behind them, and more roofs beyond. */
function blocks(set: Setting, T: Town): Scene {
  const w = 56, h = 42, s = cityGround(set, w, h), { rng } = s, ry = h / 2, queue = rng.shuffle([...T.shops]), doors: [number, number, Side][] = [], yards: Box[] = [], cross = T.crossing ? rng.int(22, 30) : -99;
  street(s, ry - 2, 4);
  if (T.crossing) for (let x = cross; x < cross + 3; x++) for (let y = 0; y < h; y++) if (s.roomAt(x, y) === s.deck!.id) s.keep[cellOf(s, x, y)] = 1;
  for (const up of [true, false]) {
    const deep = rng.int(7, 8), y = up ? ry - 4 - deep : ry + 4, back = up ? y - 5 : y + deep;
    for (const [from, to] of T.crossing ? [[-3, cross], [cross + 3, w + 3]] : [[-3, w + 3]]) {
      let gap = false;
      for (const [x, n] of lots(s, from, to, 6, 9)) {
        const alley: number = !gap && n > 7 && x > 2 && x + n < w - 2 && rng.chance(0.5) ? 2 : 0, b = { x: x + alley, y, w: n - alley, h: deep };
        gap = gap || alley > 0;
        if (b.x > 0 && b.x + b.w < w) doors.push(shop(s, b, queue.length && rng.chance(0.7) ? queue.pop()! : rng.pick(FLATS), up ? 2 : 0)); else tower(set, s, b, { z: rng.range(1.7, 1.95) });
      }
      // A yard to every few houses, reached from the alleys
      const yard = { x: Math.max(0, from), y: up ? back : back + 2, w: Math.min(w, to) - Math.max(0, from), h: 3 };
      yards.push(yard); shaft(s, yard);
      for (const [x, n] of lots(s, from, to, 7, 13)) tower(set, s, up ? { x, y: -4, w: n, h: back + 4 } : { x, y: back + 5, w: n, h: h - back }, { z: rng.range(1.7, 2) });
    }
  }
  s.connect(0); seal(s); panes(s, 0.5); furnish(s);
  signs(set, s, doors, 0.6);
  vehicles(s, ry - 2, rng.int(2, 3), (x) => Math.abs(x - cross) > 4, 4);
  for (const y of [ry - 2.5, ry + 2.5]) for (let x = 4; x < w; x += 8) if (Math.abs(x - cross - 1) > 3) { s.prop('lamppost', x + 0.5, y, y < ry ? 0 : Math.PI); s.busy[cellOf(s, x, Math.floor(y))] = 1; }
  for (let i = 0; i < T.stalls; i++) dropAt(s, 'stall', { x: 3, y: i % 2 ? ry - 4 : ry + 2, w: w - 6, h: 2 }, 40, i % 2 ? 2 : 0, 0.4);
  for (const y of yards) for (let i = 0; i < 4; i++) if (set.land!.base === 'ground') dropAt(s, rng.pick(['tank', 'crate', 'barrels', 'bench']), y, 12, undefined, 0.3);
  dress(s, T.tone, 0.8, (x, y) => Math.abs(y + 0.5 - ry) > 2 && (x < cross - 1 || x > cross + 3));
  fill(set, s, yards, false);
  if (T.crossing) s.mark('Crossing', 'Four ways out, and all of them watched', cross + 1.5, ry);
  return done(set, s, T.tone);
}

/** A wide street across a chasm, shops wall to wall on both sides, and towers behind them. */
function avenue(set: Setting, T: Town): Scene {
  const w = 56, h = 42, s = cityGround(set, w, h), { rng } = s, ry = h / 2, gulf: Box = { x: rng.int(21, 28), y: 0, w: rng.int(5, 7), h }, deep = 9, queue = rng.shuffle([...T.shops]), doors: [number, number, Side][] = [];
  street(s, ry - 3, 6);
  // The chasm stops for the street, and for a footbridge at each end of the alleys
  const bridge = rng.chance(0.5);
  shaft(s, { ...gulf, h: ry - 6 }); shaft(s, { ...gulf, y: ry + 6, h: h - ry - 6 });
  for (const up of [true, false]) {
    const y = up ? ry - 6 - deep : ry + 6, back = up ? y - 2 : y + deep;
    if (up === bridge) for (let x = gulf.x; x < gulf.x + gulf.w; x++) for (const v of [back, back + 1]) s.cells[cellOf(s, x, v)] = s.deck!.id;
    for (const [from, to] of [[-4, gulf.x], [gulf.x + gulf.w, w + 4]]) {
      let gap = false;
      for (const [x, n] of lots(s, from, to, 7, 11)) {
        const alley: number = !gap && n > 8 && rng.chance(0.4) && x > 2 && x + n < w - 2 ? 2 : 0, b = { x: x + alley, y, w: n - alley, h: deep };
        gap = gap || alley > 0;
        if (b.x > 0 && b.x + b.w < w && (queue.length > 6 || rng.chance(0.7))) {
          const plan = queue.length && rng.chance(0.75) ? queue.pop()! : rng.pick(FLATS);
          doors.push(shop(s, b, plan, up ? 2 : 0));
          if (rng.chance(0.4)) s.door(s.roomAt(b.x + 1, up ? b.y : b.y + b.h - 1), s.deck!.id, 2, { x: b.x + b.w / 2, y: up ? b.y : b.y + b.h });
        } else tower(set, s, b);
      }
      for (const [x, n] of lots(s, from, to, 8, 14)) tower(set, s, up ? { x, y: -5, w: n, h: back + 5 } : { x, y: back + 2, w: n, h: h - back + 3 });
    }
  }
  s.connect(0); seal(s); panes(s, 0.5); furnish(s);
  signs(set, s, doors);
  const dry = (x: number) => x < gulf.x - 1 || x > gulf.x + gulf.w + 1;
  vehicles(s, ry - 3, rng.int(4, 6), () => true);
  for (const y of [ry - 3.5, ry + 3.5]) for (let x = 3; x < w; x += 7) { s.prop('lamppost', x + 0.5, y, y < ry ? 0 : Math.PI); s.busy[cellOf(s, x, Math.floor(y))] = 1; }
  for (let i = 0; i < T.stalls; i++) dropAt(s, 'stall', { x: 3, y: i % 2 ? ry - 6 : ry + 4, w: w - 6, h: 2 }, 40, i % 2 ? 2 : 0, 0.4);
  dress(s, T.tone, 1, (x, y) => Math.abs(y + 0.5 - ry) > 3 && (dry(x) || Math.abs(y - ry) < 5));
  fill(set, s, [{ ...gulf, y: 1, h: ry - 9 }, { ...gulf, y: ry + 8, h: ry - 9 }], true);
  const [gap, about] = GAPS[set.land!.base ?? 'none'];
  s.mark(gap, about, gulf.x + gulf.w / 2, ry);
  if (T.crossing) s.mark(set.land!.base === 'ground' ? 'Park path' : 'Footbridge', 'Narrow, and open to the wind', gulf.x + gulf.w / 2, bridge ? ry - 16 : ry + 16);
  return done(set, s, T.tone);
}

/** A square around an opening in the deck, with light coming up from the levels below. */
function plaza(set: Setting, T: Town): Scene {
  const w = 56, h = 44, s = cityGround(set, w, h), { rng } = s, ry = h / 2, queue = rng.shuffle([...T.shops]), doors: [number, number, Side][] = [], open = rng.chance(0.65), garden = !T.stalls, sq = { x: 10, y: 12, w: w - 20, h: h - 24 };
  street(s, ry - 3, 6);
  const square = s.add(sq, { name: garden ? 'Gardens' : 'Market square', note: garden ? 'Real soil, real leaves, and somebody paid to sweep them up' : 'Everything passes through here', kind: 'yard', floor: T.tone === 'poor' ? 'concrete' : T.tone === 'rich' ? 'marble' : 'stone', open: 'none' });
  s.props.splice(0, s.props.length, ...s.props.filter((p) => p.x < sq.x || p.x > sq.x + sq.w));
  // The opening has its corners cut, so that people can walk around it
  const well = { x: w / 2 - 6, y: ry - 4, w: 12, h: 8 };
  if (open) for (let y = 0; y < well.h; y++) { const cut = Math.max(0, 2 - Math.min(y, well.h - 1 - y)); shaft(s, { x: well.x + cut, y: well.y + y, w: well.w - cut * 2, h: 1 }); }
  for (const up of [true, false]) {
    const y = up ? 2 : h - 11;
    for (const [x, n] of lots(s, -4, w + 4, 7, 11)) {
      const b = { x, y, w: n, h: 9 };
      // Those behind the corner towers would have no way out
      if (x >= 9 && x + n <= w - 9 && (queue.length > 5 || rng.chance(0.75))) doors.push(shop(s, b, queue.length ? queue.pop()! : rng.pick(FLATS), up ? 2 : 0)); else tower(set, s, b);
    }
    for (const [x, n] of lots(s, -4, w + 4, 9, 15)) tower(set, s, up ? { x, y: -7, w: n, h: 9 } : { x, y: h - 2, w: n, h: 9 });
    for (const x of [-5, w - 9]) tower(set, s, up ? { x, y: 11, w: 14, h: ry - 6 - 11 } : { x, y: ry + 6, w: 14, h: h - 11 - ry - 6 });
  }
  s.connect(0); seal(s); panes(s, 0.5);
  furnish(s);
  signs(set, s, doors);
  if (open) { fill(set, s, [well], false); const [name, note] = ({ ground: ['Lawn', 'Left as it was when the first ship landed'], sea: ['Harbor basin', 'Boats come right into the square'], sky: ['Cloud well', 'A railing, and nothing under it but weather'], none: ['Light well', 'A railing, and forty levels of city under it'] } as const)[set.land!.base ?? 'none']; s.mark(name, note, w / 2, ry); }
  else { s.stand(square, 'fountain', w / 2 - 2, ry - 1); for (const x of [w / 2 - 8, w / 2 + 6]) s.stand(square, 'holo', x, ry - 1, 0, { tint: rng.pick(NEON), k: 1.1 }); }
  for (const y of [sq.y + 2, sq.y + sq.h - 4]) for (let x = sq.x + 3; x < sq.x + sq.w - 4; x += 5) if (garden) s.stand(square, x % 2 ? 'citytree' : 'planter', x, y); else if (rng.chance(0.82)) s.stand(square, 'stall', x, y, y < ry ? 2 : 0, { tint: rng.pick([rgb('#b5473c'), rgb('#3f76a8'), rgb('#c79a3c'), rgb('#4f8a52')]) });
  for (const x of [sq.x + 1, sq.x + sq.w - 2]) for (const y of [ry - 5, ry + 4]) s.stand(square, 'lamppost', x, y);
  s.strew(square, T.tone === 'rich' ? ['citytree', 'planter', 'bench', 'planter', 'holo', 'bench'] : ['planter', 'bench', 'crate', 'kiosk', 'barrel', 'citytree', 'bench'], garden ? 40 : 12);
  vehicles(s, ry - 3, 3, (x) => x < sq.x - 1 || x > sq.x + sq.w + 1);
  dress(s, T.tone, 0.6, (_x, y) => Math.abs(y + 0.5 - ry) > 3);
  s.mark(square.name, square.note, sq.x + 5, ry);
  return done(set, s, T.tone);
}

/** Alleys far below the avenues, where it is always night. */
function alleys(set0: Setting, T: Town): Scene {
  // Only a city stacked on itself has streets that never see the sun
  const set = set0.land!.base ? set0 : deepIn(set0), w = 52, h = 38, s = cityGround(set, w, h, 'concrete'), { rng } = s, queue = rng.shuffle([...T.shops]), leaves: Box[] = [], doors: [number, number, Side][] = [], ways: { x: number; y: number; n: number; flat: boolean }[] = [];
  const cut = (b: Box) => {
    const flat = b.w * rng.range(0.85, 1.15) > b.h * 1.15, len = flat ? b.w : b.h;
    if (len < 16 || (b.w <= 13 && b.h <= 11)) { leaves.push(b); return; }
    const gap = rng.pick([2, 2, 3]), at = Math.round(len * rng.range(0.38, 0.62) - gap / 2);
    ways.push(flat ? { x: b.x + at + gap / 2, y: b.y + b.h / 2, n: gap, flat: false } : { x: b.x + b.w / 2, y: b.y + at + gap / 2, n: gap, flat: true });
    cut(flat ? { ...b, w: at } : { ...b, h: at });
    cut(flat ? { ...b, x: b.x + at + gap, w: b.w - at - gap } : { ...b, y: b.y + at + gap, h: b.h - at - gap });
  };
  cut({ x: -5, y: -5, w: w + 10, h: h + 10 });
  const inner = leaves.filter((b) => b.x > 0 && b.y > 0 && b.x + b.w < w && b.y + b.h < h), court = rng.pick(inner.length ? inner : leaves);
  for (const b of leaves) {
    if (b === court) continue;
    // Whatever faces the street of two sides picks the longer walk
    if (inner.includes(b) && b.w * b.h < (doors.length < 4 ? 230 : 170) && (doors.length < 4 || rng.chance(0.85))) doors.push(shop(s, b, queue.length ? queue.pop()! : rng.pick(FLATS), rng.pick(b.w >= b.h ? [0, 2] : [1, 3]) as Side));
    else tower(set, s, b, { z: rng.range(1.7, 2) });
  }
  s.connect(0); seal(s); panes(s, 0.35); furnish(s);
  signs(set, s, doors, 1);
  // More signs on blind walls, and pipes from one roof to the next
  for (const t of s.towers) for (const side of [0, 1, 2, 3] as Side[]) { const x = side === 1 ? t.x + t.w : side === 3 ? t.x : t.x + rng.range(2, t.w - 2), y = side === 2 ? t.y + t.h : side === 0 ? t.y : t.y + rng.range(2, t.h - 2); if (!set.land!.era && rng.chance(0.4) && x > 1 && y > 1 && x < w - 1 && y < h - 1) sign(s, x, y, side); }
  for (const v of ways) for (let i = 0; i < 2; i++) { const a = rng.range(-9, 9), x = v.flat ? v.x + a : v.x, y = v.flat ? v.y : v.y + a; if (s.has(Math.floor(x), Math.floor(y)) && s.roomAt(Math.floor(x), Math.floor(y)) === s.deck!.id) s.prop('duct', x, y, v.flat ? 0 : Math.PI / 2, { h: v.n + 1.4 }); }
  const cx = Math.floor(court.x + court.w / 2), cy = Math.floor(court.y + court.h / 2);
  s.stand(s.deck, 'brazier', cx, cy); s.stand(s.deck, 'bench', cx - 3, cy, 3); s.stand(s.deck, 'bench', cx + 2, cy, 1);
  for (let i = 0; i < T.stalls; i++) dropAt(s, 'stall', court, 40, undefined, 0.4);
  s.mark('Court', 'The only open space on this level, and somebody always watches it', cx + 0.5, cy + 0.5);
  dress(s, 'poor', 1.25);
  return done(set, s, 'poor');
}

/** Roofs at one height, with planks and footbridges from each to the next, and a long fall between them. */
function rooftops(set: Setting): Scene {
  const w = 50, h = 36, s = cityGround(set, w, h, 'metal'), { rng } = s, xs = lots(s, -3, w + 3, 11, 17), roofs: Box[] = [], GEAR = ['hatchvent', 'hatchvent', 'heatsink', 'pipes', 'solar', 'tank', 'dish', 'generator', 'skylight', 'mast', 'planter', 'crate', 'citytree'];
  shaft(s, { x: 0, y: 0, w, h });
  for (const [x, n] of xs) { const gap = rng.int(2, 3); for (const [y, m] of lots(s, -3, h + 3, 9, 15)) roofs.push({ x, y, w: n - gap, h: m - rng.int(2, 3) }); }
  const at = (b: Box) => { const x = Math.max(0, b.x), y = Math.max(0, b.y); return { x, y, w: Math.min(w, b.x + b.w) - x, h: Math.min(h, b.y + b.h) - y }; }, flat = roofs.map(at).filter((b) => b.w > 2 && b.h > 2), decks: Room[] = [];
  for (const b of flat) decks.push(s.add(b, { name: '', kind: 'yard', floor: rng.pick(['metal', 'concrete', 'paving', 'concrete']), open: 'rail' }));
  s.deck = null;
  const joined = new Set([0]);
  // Every roof is tied to one already reached, by the shortest way over
  while (joined.size < flat.length) {
    let best: [number, number, Box] | null = null, least = 1e9;
    for (const i of joined) flat.forEach((b, j) => {
      if (joined.has(j)) return;
      const a = flat[i], x0 = Math.max(a.x, b.x), x1 = Math.min(a.x + a.w, b.x + b.w), y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + a.h, b.y + b.h);
      const link: Box | null = x1 - x0 >= 2 ? { x: rng.int(x0, x1 - 2), y: Math.min(a.y + a.h, b.y + b.h), w: 2, h: Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h) } : y1 - y0 >= 2 ? { x: Math.min(a.x + a.w, b.x + b.w), y: rng.int(y0, y1 - 2), w: Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), h: 2 } : null;
      if (!link) return;
      const d = Math.max(link.w, link.h) + rng.next();
      if (d < least) [least, best] = [d, [i, j, link]];
    });
    if (!best) break;
    const [, j, link] = best as [number, number, Box];
    joined.add(j);
    s.add(link, { name: '', kind: 'yard', floor: 'grate', open: 'rail' });
    for (let y = link.y - 1; y <= link.y + link.h; y++) for (let x = link.x - 1; x <= link.x + link.w; x++) if (s.has(x, y)) s.keep[cellOf(s, x, y)] = 1;
  }
  // A stair head to get up here by, and one roof that somebody lives on
  const big = [...decks].filter((d) => d.x > 0 && d.y > 0 && d.x + d.w < w && d.y + d.h < h).sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? decks[0];
  const head = s.add({ x: big.x + 1, y: big.y + 1, w: 4, h: 4 }, roomSpec('Stair head', 'The door is never locked, and always watched'));
  s.door(head.id, big.id, 2, { x: head.x + 2, y: head.y + 4 });
  s.connect(0); seal(s); furnish(s, (r) => r === head);
  for (const d of decks) {
    const n = Math.round((d.w * d.h) / 17);
    if (d !== big && d.w > 9 && d.h > 9 && rng.chance(0.5)) {
      const x = Math.floor(d.x + d.w / 2), y = Math.floor(d.y + d.h / 2);
      s.prop('pad', x, y, 0, { k: 0.72 });
      if (rng.chance(0.6)) s.prop('aircar', x, y, rng.range(0, 6));
      for (let b = y - 3; b < y + 3; b++) for (let a = x - 3; a < x + 3; a++) s.keep[cellOf(s, a, b)] = 1;
    }
    s.strew(d, GEAR, n);
    if (rng.chance(0.5)) s.strew(d, ['puddle'], 1);
    s.along(d, 'lamppost', 1);
  }
  s.mark('Stair head', head.note, head.x + 2, head.y + 2);
  const other = decks.find((d) => d !== big && d.w * d.h > 60);
  if (other) s.mark('Far roof', 'A clear line of sight to every bridge', other.x + other.w / 2, other.y + other.h / 2);
  traffic(s, { x: 0, y: 0, w, h }, true); traffic(s, { x: 0, y: 0, w, h }, false);
  return done(set, s, 'plain');
}

/** An elevated road with nothing beside it but air, and a convoy that is going nowhere. */
function skyway(set: Setting): Scene {
  const w = 52, h = 32, s = cityGround(set, w, h), { rng } = s, ry = h / 2, cx = rng.int(20, 28);
  shaft(s, { x: 0, y: 0, w, h: ry - 6 }); shaft(s, { x: 0, y: ry + 6, w, h: h - ry - 6 });
  street(s, ry - 4, 8);
  // Service platforms hang from the road, and towers stand close by on both sides
  const bays = [{ x: cx - 13, y: ry - 11, w: 10, h: 5 }, { x: cx + 5, y: ry + 6, w: 11, h: 5 }];
  for (const b of bays) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) s.cells[cellOf(s, x, y)] = s.deck!.id;
  for (const up of [true, false]) for (const [x, n] of lots(s, -4, w + 4, 8, 14)) { const d = rng.int(2, 5), b = up ? { x: x + 1, y: -6, w: n - 2, h: 6 + d } : { x: x + 1, y: h - d, w: n - 2, h: d + 6 }; tower(set, s, b); }
  seal(s);
  const put = (k: string, x: number, y: number, turn = 0, r = 1) => { s.prop(k, x, y, turn); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (s.has(Math.floor(x + a), Math.floor(y + b)) && Math.hypot(a, b) <= r) s.busy[cellOf(s, Math.floor(x + a), Math.floor(y + b))] = 1; };
  put('truck', cx, ry - 1.6, Math.PI / 2 + 0.14, 2); put('truck', cx - 9, ry - 1.9, Math.PI / 2, 2); put('aircar', cx + 7, ry + 1.4, -1.1, 2); put('aircar', cx - 16, ry - 1.8, Math.PI / 2 - 0.08, 2);
  put('barricade', cx + 11, ry - 2.6, Math.PI / 2 + 0.2); put('barricade', cx + 11.4, ry, Math.PI / 2 - 0.1); put('barricade', cx + 11, ry + 2.6, Math.PI / 2 + 0.08);
  s.prop('fire', cx + 7, ry + 1.2); s.prop('scorch', cx + 6, ry + 0.8, 1, { k: 1.8 }); s.prop('scorch', cx + 2.6, ry - 1, 1, { k: 1.4 });
  for (let i = 0; i < 9; i++) s.prop(rng.pick(['scrap', 'crate', 'hullplate', 'scrap']), cx + rng.range(-7, 9), ry + rng.range(-3.6, 3.6), rng.range(0, 6), { k: rng.range(0.6, 0.9) });
  for (const b of bays) for (const k of ['generator', 'crate', 'hatchvent', 'pipes', 'barrels']) dropAt(s, k, b, 20, undefined, 0.3);
  for (const y of [ry - 4.6, ry + 4.6]) for (let x = 4; x < w; x += 8) if (s.clear(x + 0.5, y, 0.2)) s.prop('lamppost', x + 0.5, y, y < ry ? 0 : Math.PI);
  dress(s, 'plain', 0.35, (_x, y) => Math.abs(y + 0.5 - ry) > 4);
  traffic(s, { x: 2, y: ry - 11, w: w - 4, h: 5 }, false); traffic(s, { x: 2, y: ry + 7, w: w - 4, h: 5 }, false);
  s.mark('Stopped convoy', 'The lead hauler is not going anywhere', cx, ry - 1.6); s.mark('Roadblock', 'Set up in a minute, by people who had practiced', cx + 11, ry);
  s.mark('Service platform', 'Hangs under the edge of the road, out of sight of it', bays[0].x + 5, bays[0].y + 2.5); s.mark('Far platform', 'A second way onto the road', bays[1].x + 5, bays[1].y + 2.5);
  return done(set, s, 'plain');
}

/** A landing deck far up between towers. */
function skyPad(set: Setting): Scene {
  const w = 46, h = 34, s = cityGround(set, w, h, 'metal'), { rng } = s, cx = 24, cy = 17, deck = s.deck!.id;
  shaft(s, { x: 0, y: 0, w, h });
  const lay = (b: Box) => { for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (s.has(x, y)) s.cells[cellOf(s, x, y)] = deck; };
  for (let y = 0; y < 22; y++) { const c = Math.max(0, 4 - Math.min(y, 21 - y)); lay({ x: cx - 13 + c, y: cy - 11 + y, w: 26 - c * 2, h: 1 }); }
  lay({ x: 0, y: cy - 2, w: cx, h: 4 }); lay({ x: cx + 12, y: cy + 3, w, h: 2 });
  s.add({ x: cx - 5, y: cy - 5, w: 10, h: 10 }, { name: '', kind: 'yard', floor: 'concrete', open: 'none' });
  const booth = s.add({ x: cx - 12, y: cy + 4, w: 6, h: 4 }, roomSpec('Pad control room', 'One controller, half asleep'));
  s.door(booth.id, deck, 2, { x: booth.x + 3, y: booth.y });
  for (const b of [{ x: -5, y: -5, w: 14, h: 11 }, { x: w - 8, y: -5, w: 13, h: 12 }, { x: -5, y: h - 6, w: 13, h: 11 }, { x: w - 9, y: h - 7, w: 14, h: 12 }]) tower(set, s, b);
  seal(s); panes(s, 0.6); furnish(s);
  s.prop('pad', cx, cy); s.prop('shuttle', cx, cy, rng.pick([0, 0.4, -0.4, Math.PI]));
  for (let y = cy - 4; y < cy + 4; y++) for (let x = cx - 4; x < cx + 4; x++) s.busy[cellOf(s, x, y)] = 1;
  for (const [a, b] of [[-6, -6], [5, -6], [-6, 5], [5, 5]]) s.stand(s.deck, 'floodlight', cx + a, cy + b, a < 0 ? (b < 0 ? 2 : 0) : b < 0 ? 2 : 0);
  for (const k of ['crate', 'crate', 'barrels', 'container', 'aircar', 'tank', 'crate']) dropAt(s, k, { x: cx - 12, y: cy - 10, w: 24, h: 20 }, 40, undefined, 0.5);
  for (let y = cy - 11; y < cy + 11; y += 3) for (const x of [cx - 13, cx + 12]) if (s.roomAt(x, y) === deck && !s.keep[cellOf(s, x, y)]) s.prop(x < cx ? 'portlamp' : 'starlamp', x + 0.5, y + 0.5);
  traffic(s, { x: 12, y: 1, w: 20, h: 3 }, false); traffic(s, { x: 12, y: h - 4, w: 20, h: 3 }, false);
  s.mark('Landed shuttle', 'Engines ticking as they cool', cx, cy); s.mark(booth.name, booth.note, booth.x + 3, booth.y + 2); s.mark('Causeway', 'The only way back into the towers', 4, cy);
  return done(set, s, 'plain');
}

export const cityWild = (set: Setting, what: Wild): Scene | null => (what === 'wilds' ? rooftops(set) : what === 'ambush' ? skyway(set) : what === 'landing' ? skyPad(set) : null);

const BELOW: Record<'cave' | 'nest' | 'hideout', Named[]> = {
  cave: [['Pump room water plant', 'Still running. Nobody remembers for whom'], ['Switch room servers'], ['Tool store'], ['Squatters’ bunks', 'Warm bedding, and nobody in it'], ['Boiler generator'], ['Control room', 'Half the screens still work'], ['Flooded store']],
  nest: [['Brood chamber', 'Everything here leads to it'], ['Brood gallery'], ['Boiler generator', 'What they came here for'], ['Tool store'], ['Brood hollow'], ['Pump room water plant'], ['Switch room servers']],
  hideout: [['Common room lounge', 'Loot, cards, and whoever is awake'], ['Bunk room'], ['Gun room armory'], ['Contraband store'], ['Workshop'], ['Kitchen'], ['Lookout’s office', 'A view of the tunnel, and a silent alarm']],
};
/** Service levels under the city: a tunnel, an abandoned platform beside it, and whoever has moved in. */
export function underCity(set0: Setting, what: 'cave' | 'nest' | 'hideout'): Scene {
  const set = deepIn(set0), w = 52, h = 32, s = cityGround(set, w, h, 'grate'), { rng } = s, mid = 16, names = BELOW[what], solid = rgb('#3d424b');
  shaft(s, { x: 0, y: 0, w, h });
  s.deck = null;
  const line = s.add({ x: 0, y: mid - 2, w, h: 4 }, { name: '', kind: 'hall', floor: 'grate', hall: true, open: 'none' }), rooms: Room[] = [];
  const wide = rng.int(18, 22), left = rng.chance(0.5), hall = s.add({ x: left ? 2 : w - 2 - wide, y: mid + 2, w: wide, h: 11 }, { name: 'Abandoned platform', note: 'The last tram came in and never left', kind: 'yard', floor: 'tile', open: 'none' });
  const list = [...names], heart = list.shift()!, x0 = left ? hall.x + wide + 1 : 2, x1 = left ? w - 2 : hall.x - 1;
  // The largest chamber faces the platform; the rest line the tunnel
  const top = lots(s, 2, w - 2, 9, 14), widest = top.reduce((a, b) => (b[1] > a[1] ? b : a));
  for (const cell of top) { const n = cell === widest ? heart : list.shift(); if (n) { const d = cell === widest ? 12 : rng.int(7, 12); rooms.push(s.add({ x: cell[0], y: mid - 2 - d, w: cell[1] - 1, h: d }, roomSpec(...n))); } }
  for (const [x, n] of lots(s, x0, x1, 8, 13)) { const name = list.shift(); if (name) rooms.push(s.add({ x, y: mid + 2, w: n - 1, h: rng.int(7, 12) }, roomSpec(...name))); }
  for (const r of rooms) { s.door(r.id, line.id, 2, { x: r.x + r.w / 2, y: r.y < mid ? r.y + r.h : r.y }); const next = rooms.find((q) => q !== r && q.x > r.x && s.shared(r.id, q.id).length > 2); if (next && rng.chance(0.4)) s.door(r.id, next.id); }
  // Everything else is the footing of the towers above
  for (let y = 0; y < h; y++) for (let x = 0; x < w;) { if (s.roomAt(x, y)) { x++; continue; } let n = 1; while (x + n < w && !s.roomAt(x + n, y)) n++; s.towers.push({ x: x || -1, y: y || -1, w: n + (x ? 0 : 1) + (x + n === w ? 1 : 0), h: 1 + (y ? 0 : 1) + (y === h - 1 ? 1 : 0), z: 1.4, color: solid, plain: true, seed: 5 }); x += n; }
  seal(s);
  const ty = hall.y + hall.h - 3.5;
  for (let x = hall.x; x + 2 <= hall.x + hall.w; x += 2) s.prop('rail', x + 1, ty, Math.PI / 2, { k: 1 });
  s.stand(hall, 'tram', hall.x + rng.int(3, wide - 12), hall.y + hall.h - 5, 1);
  for (let x = hall.x + 3; x < hall.x + hall.w - 1; x += 5) s.stand(hall, 'pillar', x, hall.y + 3, 0, { k: 1.2 });
  furnish(s, (r) => r !== hall, 0.8);
  if (what === 'nest') for (const r of [...rooms, hall]) s.strew(r, ['eggs', 'web', 'tendril', 'bones', 'polyp', 'web'], /Brood/.test(r.name) ? 14 : 4);
  s.strew(hall, ['bench', 'kiosk', 'crate', 'puddle', 'scrap', 'dumpster', 'puddle', 'pebbles'], 11);
  if (what !== 'nest') { s.strew(hall, ['tent'], 1); s.strew(hall, ['brazier'], 1); }
  for (const y of [mid - 1.7, mid + 1.75]) s.prop('duct', w / 2, y, Math.PI / 2, { h: w });
  for (let x = 4; x < w; x += 8) s.lamps.push({ x, y: mid, r: 6.5, color: rgb(what === 'nest' ? '#ff9c86' : '#9fd0ff'), power: rng.chance(0.8) ? 1.25 : 0.2 });
  for (let x = hall.x + 4; x < hall.x + wide; x += 6) s.lamps.push({ x, y: hall.y + 4, r: 7, color: rgb('#ffd7a0'), power: rng.chance(0.75) ? 1 : 0.25 });
  s.strew(line, ['puddle', 'puddle', 'scrap', 'steam', 'pebbles', 'scrap'], 9);
  if (what === 'hideout') for (const y of [mid - 2, mid + 1]) s.stand(line, 'sandbags', 5, y, 1);
  s.nameRooms(); s.mark('Service tunnel', 'Runs on in both directions, further than anyone has walked', 3, mid);
  return done(set, s, 'plain', { depths: undefined, facts: set.facts });
}

/** Food for a world without fields: racks of green under violet light, twenty floors of it. */
export const verticalFarm = (set: Setting, crop: string): Scene => worksMap(set, {
  heart: ['Growing hall hydroponics', `Racks of ${crop}, tall enough to hide between`], rooms: [['Seedling hydroponics', 'Warm, wet, and violet'], ['Nutrient water plant'], ['Climate control room'], ['Packing mill'], ['Seed vault'], ['Cold store'], ['Canteen']],
  yard: ['container', 'container', 'truck', 'tank', 'tank', 'pipes', 'aircar', 'crate', 'planter'], around: 'fence', tone: 'plain', size: [30, 15], sheds: [['Guard post'], ['Workshop']],
});
