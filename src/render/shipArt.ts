import { hashString, PRNG } from '../sim/prng';
import { circle, line, mix, path, shape, smoothPath, type BuildStyle, type Point } from './plan';
import { hullWidth, type ShipForm, type ShipRole } from './shipForm';

/** The picture of a ship from above, lit from the top of the page. */

export const SHIP_W = 640;
export const SHIP_H = 300;

export const PLATING: Record<BuildStyle, string> = { built: '#7d8999', machined: '#6d7787', winged: '#b9c4d4', carved: '#77706a', plated: '#5f6e60', grown: '#6b5560' };
export const GLOW: Record<BuildStyle, string> = { built: '#8fd6ff', machined: '#5fe3ff', winged: '#a9c8ff', carved: '#ffc56b', plated: '#a6f07a', grown: '#ff9a6b' };
const CARGO = ['#a4563c', '#4b7396', '#8c8a4a', '#5f7d62', '#9a9184'];
const EDGE = '#080c16';
const PROPORTIONS: Record<ShipRole, [size: number, beam: number]> = { corvettes: [0.7, 0.23], destroyers: [0.86, 0.125], cruisers: [0.95, 0.155], battleships: [1, 0.185], flagship: [1, 0.2], freighter: [0.98, 0.19] };

export function shipArt(form: ShipForm, style: BuildStyle, role: ShipRole, tint: string, key: string, kit: { shields?: boolean; drones?: boolean; lance?: boolean }): string {
  const rng = new PRNG(hashString(`${key}|paint`)), id = `ship${(hashString(key) >>> 0).toString(36)}`, light = GLOW[style], big = role !== 'corvettes' && role !== 'destroyers';
  const { bow, stern, side } = form.reach, span = stern - bow;
  // Fast ships are small and broad, escorts long and narrow, and capital ships fill the page
  const [full, slim] = PROPORTIONS[role], L = Math.min(500, 545 / span) * full, half = Math.min(L * slim, (SHIP_H / 2 - 8) / side), x0 = 14 - bow * L + 545 * (1 - full) * 0.5, mid = SHIP_H / 2;
  const at = ([t, w]: Point): Point => [x0 + t * L, mid + w * half], all = (p: Point[]) => p.map(at);
  const base = style === 'grown' ? mix(tint, PLATING.grown, 0.62) : PLATING[style], plate = form.shade < 1 ? mix(base, '#1a2130', 0.36) : form.shade > 1 ? mix(base, '#f3f6fa', 0.28) : base;
  const toned = (tone: number, share: number) => { const c = mix(plate, tint, share); return tone < 1 ? mix(c, '#0b101c', (1 - tone) * 0.9) : mix(c, '#ffffff', Math.min(0.5, tone - 1)); };
  const art: string[] = [], defs: string[] = [], glow = (d: string, w: number, c = light) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w * 3.2}" stroke-linecap="round" stroke-linejoin="round" opacity="0.38" filter="url(#${id}b)"/><path d="${d}" fill="none" stroke="${mix(c, '#ffffff', 0.45)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  defs.push(
    `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.34"/><stop offset="0.38" stop-color="#fff" stop-opacity="0.03"/><stop offset="0.55" stop-color="#050912" stop-opacity="0.04"/><stop offset="1" stop-color="#050912" stop-opacity="0.58"/></linearGradient>`,
    `<linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="0.16" stop-color="${mix(light, '#ffffff', 0.55)}" stop-opacity="0.95"/><stop offset="0.5" stop-color="${light}" stop-opacity="0.5"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></linearGradient>`,
    `<filter id="${id}b" x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="3.2"/></filter>`,
  );

  /** One solid piece: plating, light from above, seams, and an edge. */
  const solid = (points: Point[], curve: boolean, color: string, n: number, lines: string) => {
    const d = curve ? smoothPath(points) : path(points), clip = `${id}c${n}`;
    defs.push(`<clipPath id="${clip}"><path d="${d}"/></clipPath>`);
    art.push(shape(d, '#02040a', `transform="translate(3 5)" opacity="0.4"`), shape(d, color), `<g clip-path="url(#${clip})">${lines}</g>`, shape(d, `url(#${id}s)`), `<path d="${d}" fill="none" stroke="${EDGE}" stroke-width="1.6" stroke-linejoin="round"/>`);
    return d;
  };
  const box = (points: Point[]) => { const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const; };
  const r1 = (v: number) => Math.round(v * 10) / 10;
  /** What the surface is made of */
  const surface = (points: Point[], fine: number): string => {
    const [ax, ay, bx, by] = box(points), out: string[] = [], up = (ay + by) / 2 < mid - 2 ? 1 : -1;
    const slab = (x: number, y: number, w: number, h: number, c: string, o: number) => out.push(`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${c}" opacity="${r1(o * 10) / 10}"/>`);
    if (style === 'grown') {
      for (let x = ax - 10; x < bx + 10; x += 9 * fine) out.push(`<path d="M${r1(x)} ${r1(ay)}Q${r1(x + 12)} ${r1((ay + by) / 2)} ${r1(x)} ${r1(by)}" fill="none" stroke="#12060f" stroke-width="1.6" opacity="0.4"/><path d="M${r1(x + 1.8)} ${r1(ay)}Q${r1(x + 13.8)} ${r1((ay + by) / 2)} ${r1(x + 1.8)} ${r1(by)}" fill="none" stroke="#ffd9d0" stroke-width="0.8" opacity="0.2"/>`);
      for (let i = 0; i < ((bx - ax) * (by - ay)) / 260; i++) out.push(circle(rng.range(ax, bx), rng.range(ay, by), rng.range(0.6, 2.2), rng.chance(0.5) ? '#1a0a16' : '#ffd9d0', 'opacity="0.2"'));
    } else if (style === 'plated') {
      const s = 8 * fine;
      for (let x = bx + s, k = 0; x > ax - s; x -= s * 0.8, k++) for (let y = ay - s + (k % 2 ? s / 2 : 0); y < by + s; y += s) out.push(`<path d="M${r1(x)} ${r1(y - s / 2)}Q${r1(x + s * 1.1)} ${r1(y)} ${r1(x)} ${r1(y + s / 2)}" fill="${rng.chance(0.5) ? '#ffffff' : '#0a120c'}" fill-opacity="0.07" stroke="#070d09" stroke-width="0.9" stroke-opacity="0.5"/>`);
    } else if (style === 'carved') {
      for (let i = 0; i < 7; i++) { const x = rng.range(ax, bx), y = rng.range(ay, by), a = rng.range(14, 50); out.push(shape(path([[x, y], [x + a, y + rng.range(-26, 26)], [x + rng.range(-10, 30), y + rng.range(16, 40) * (rng.chance(0.5) ? 1 : -1)]]), rng.chance(0.5) ? '#fff4e0' : '#0d0b09', 'opacity="0.13"')); }
      for (let i = 0; i < 4; i++) { const x = rng.range(ax, bx), y = rng.range(ay, by); out.push(`<path d="${line([[x, y], [x + rng.range(8, 24), y + rng.range(-12, 12)], [x + rng.range(24, 50), y + rng.range(-20, 20)]])}" fill="none" stroke="#120e0a" stroke-width="0.9" opacity="0.6"/>`); }
    } else if (style === 'winged') {
      for (let x = ax; x < bx; x += 13 * fine) out.push(`<path d="${line([[x, (ay + by) / 2 + up * (by - ay)], [x + (by - ay) * 0.7, (ay + by) / 2 - up * (by - ay)]])}" stroke="#26304a" stroke-width="0.8" opacity="0.35"/>`);
      for (let i = 0; i < 4; i++) slab(rng.range(ax, bx), rng.range(ay, by), rng.range(12, 34), rng.range(2, 6), '#26304a', 0.18);
    } else {
      // Plates of many sizes, some of them darker, with vents and hatches
      const w = 17 * fine, h = 11 * fine;
      for (let x = ax; x < bx; x += w) for (let y = ay - (rng.next() * h) / 2; y < by; y += h) {
        const c = rng.next();
        slab(x, y, w, h, c < 0.5 ? '#0b1120' : '#ffffff', 0.02 + rng.next() * 0.11);
        if (c > 0.8) slab(x, y + h / 2, w, 0.7, '#070b14', 0.6);
        if (c < 0.1) for (let i = 0; i < 3; i++) slab(x + 3, y + 2 + i * 2.4, w - 6, 1.1, '#05080f', 0.7);
        if (c > 0.42 && c < 0.5) { slab(x + 3, y + 2, w - 7, h - 5, '#cfd8e4', 0.28); slab(x + 3, y + h - 3, w - 7, 1, '#05080f', 0.5); }
      }
      for (let x = ax; x < bx; x += w) slab(x, ay, 0.8, by - ay, '#070b14', 0.5);
      for (let y = ay; y < by; y += h * 2) slab(ax, y, bx - ax, 0.7, '#070b14', 0.35);
    }
    return out.join('');
  };
  const painted = form.livery.map((p) => shape(path(all(p)), tint, 'opacity="0.86"')).join('');

  // Fire from the engines, beneath everything
  for (const e of form.engines) {
    const [x, y] = at([e.x, e.y]), r = e.r * half, far = Math.min(SHIP_W - x - 3, 34 + r * 3.4);
    art.push(`<path d="M${r1(x)} ${r1(y - r * 0.9)}Q${r1(x + far * 0.5)} ${r1(y - r * 0.8)} ${r1(x + far)} ${r1(y)}Q${r1(x + far * 0.5)} ${r1(y + r * 0.8)} ${r1(x)} ${r1(y + r * 0.9)}Z" fill="${light}" opacity="0.4" filter="url(#${id}b)"/>`, `<path d="M${r1(x)} ${r1(y - r * 0.62)}Q${r1(x + far * 0.4)} ${r1(y - r * 0.5)} ${r1(x + far * 0.9)} ${r1(y)}Q${r1(x + far * 0.4)} ${r1(y + r * 0.5)} ${r1(x)} ${r1(y + r * 0.62)}Z" fill="url(#${id}f)"/>`);
  }
  const bell = (e: ShipForm['engines'][number]) => {
    const [x, y] = at([e.x, e.y]), r = e.r * half, w = r * 1.5;
    art.push(shape(path([[x - w, y - r * 0.72], [x - 1, y - r], [x + 3, y - r], [x + 3, y + r], [x - 1, y + r], [x - w, y + r * 0.72]]), '#242a36', `stroke="${EDGE}" stroke-width="1.4"`), shape(path([[x - w, y - r * 0.72], [x + 3, y - r], [x + 3, y + r], [x - w, y + r * 0.72]]), `url(#${id}s)`));
    for (let i = 1; i < 4; i++) art.push(`<path d="${line([[x - (w * i) / 4, y - r * 0.92], [x - (w * i) / 4, y + r * 0.92]])}" stroke="#05080f" stroke-width="1.2" opacity="0.7"/>`);
    art.push(`<ellipse cx="${r1(x + 2)}" cy="${r1(y)}" rx="2.6" ry="${r1(r * 0.82)}" fill="#fff"/><ellipse cx="${r1(x + 2)}" cy="${r1(y)}" rx="5" ry="${r1(r)}" fill="${light}" opacity="0.7" filter="url(#${id}b)"/>`);
  };

  const under = form.parts.filter((p) => p.level < 1), over = form.parts.filter((p) => p.level >= 1);
  const draw = (p: ShipForm['parts'][number], n: number) => {
    const pts = all(p.points);
    if (p.cargo !== undefined) {
      const c = p.cargo ? CARGO[p.cargo - 1] : tint, [ax, ay, bx, by] = box(pts), ribs: string[] = [];
      for (let x = ax + 3; x < bx; x += 4) ribs.push(`<path d="${line([[x, ay], [x, by]])}" stroke="#05080f" stroke-width="1.3" opacity="0.35"/>`);
      solid(pts, false, mix(c, '#20242c', 0.2), n, ribs.join(''));
    } else solid(pts, !!p.curve, toned(p.tone, p.tint), n, surface(pts, 0.8) + (p.tint > 0.3 ? '' : painted));
  };
  under.forEach(draw);
  for (const e of form.engines) bell(e);

  // The main hull, and the decks built up on it
  const outline = (k: number, a = 0, b = 1): Point[] => { const top = form.hull.filter(([t]) => t >= a && t <= b).map(([t, w]) => [t, w * k] as Point); const ends: Point[] = [[a, hullWidth(form.hull, a) * k], ...top, [b, hullWidth(form.hull, b) * k]]; return [...ends.map(([t, w]) => [t, -w] as Point), ...ends.reverse()]; };
  const body = all([...form.hull.map(([t, w]) => [t, -w] as Point), ...[...form.hull].reverse()]);
  solid(body, form.curve, plate, 900, surface(body, 1) + painted);
  over.forEach((p, i) => draw(p, 500 + i));
  if (role === 'freighter') {
    const n = 6;
    for (let i = 0; i < n; i++) for (const w of [-0.62, 0, 0.62]) {
      if (rng.chance(0.08)) continue;
      const a = 0.225 + (i * 0.555) / n, b = a + 0.555 / n - 0.008, pts = all([[a, w - 0.29], [b, w - 0.29], [b, w + 0.29], [a, w + 0.29]]), c = rng.pick([tint, tint, ...CARGO]), [ax, ay, bx, by] = box(pts), ribs: string[] = [];
      for (let x = ax + 3; x < bx; x += 4) ribs.push(`<path d="${line([[x, ay], [x, by]])}" stroke="#05080f" stroke-width="1.3" opacity="0.35"/>`);
      if (rng.chance(0.5)) ribs.push(`<rect x="${r1(ax + 5)}" y="${r1((ay + by) / 2 - 3)}" width="${r1((bx - ax) * 0.4)}" height="6" fill="#f2efe6" opacity="0.6"/>`);
      solid(pts, false, mix(c, '#20242c', 0.18), 600 + i * 3 + Math.round(w + 1), ribs.join(''));
    }
    const house = all([[0.05, -0.34], [0.12, -0.42], [0.12, 0.42], [0.05, 0.34]]);
    solid(house, form.curve, toned(1.12, 0.05), 700, surface(house, 0.7));
  } else {
    const deck = all(outline(0.62, 0.16, 0.9)), upper = all(outline(0.36, 0.3, 0.84));
    solid(deck, form.curve, toned(1.08, 0), 901, surface(deck, 0.8) + painted);
    if (style === 'grown') {
      for (let i = 0; i < 9; i++) { const t = 0.2 + i * 0.078, [x, y] = at([t, 0]); art.push(`<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(9 - Math.abs(i - 4) * 0.9)}" ry="${r1(half * 0.16)}" fill="${toned(1.25, 0.15)}" stroke="${EDGE}" stroke-width="1"/>`); }
    } else solid(upper, false, toned(1.2, 0.06), 902, surface(upper, 0.62));
    // The tower, with its windows lit
    const tx = style === 'winged' ? 0.42 : 0.66, w = big ? 0.24 : 0.2;
    if (style !== 'grown') {
      solid(all([[tx - 0.06, -w * 0.7], [tx - 0.03, -w], [tx + 0.05, -w], [tx + 0.07, -w * 0.6], [tx + 0.07, w * 0.6], [tx + 0.05, w], [tx - 0.03, w], [tx - 0.06, w * 0.7]]), false, toned(0.8, 0), 903, '');
      solid(all([[tx - 0.035, -w * 0.5], [tx + 0.03, -w * 0.6], [tx + 0.03, w * 0.6], [tx - 0.035, w * 0.5]]), false, toned(1.3, 0.1), 904, '');
      art.push(glow(line(all([[tx - 0.036, -w * 0.4], [tx - 0.036, w * 0.4]])), 1.6, '#ffe6a3'));
      const [mx, my] = at([tx + 0.045, 0]);
      art.push(`<path d="${line([[mx, my], [mx + 13, my]])}" stroke="${mix(plate, '#ffffff', 0.4)}" stroke-width="1.4"/>${circle(mx, my, 2.6, '#11151f', `stroke="${mix(plate, '#ffffff', 0.4)}" stroke-width="1"`)}`);
    }
    // Launch bays on ships large enough to have them
    if (big && style !== 'grown') for (const s of [-1, 1]) { const b = all([[0.45, s * 0.7], [0.6, s * 0.7], [0.6, s * 0.86], [0.45, s * 0.86]]); art.push(shape(path(b), '#04070d', `stroke="${EDGE}" stroke-width="1"`), shape(path(b), light, 'opacity="0.22"'), glow(line([b[0], b[1]]), 0.9)); }
  }
  for (const g of form.glows) art.push(glow(line(all(g)), style === 'grown' ? 3 : 1.7));
  // Portholes along the hull
  for (let t = 0.14; t < 0.92; t += style === 'grown' ? 0.03 : 0.014) if (rng.chance(0.62)) for (const s of [-1, 1]) { const [x, y] = at([t, s * hullWidth(form.hull, t) * 0.91]); art.push(circle(x, y, 0.75, rng.chance(0.8) ? '#ffe9b0' : light, 'opacity="0.9"')); }
  // One window over the middle, or one on each side
  for (const side of form.canopy.every(([, w]) => w > 0) ? [-1, 1] : [1]) {
    const glass = all(form.canopy.map(([t, w]) => [t, w * side] as Point)), d = form.curve ? smoothPath(glass) : path(glass);
    art.push(shape(d, '#0c1a2c', `stroke="${EDGE}" stroke-width="1.2"`), shape(d, light, 'opacity="0.42"'), shape(d, `url(#${id}s)`));
  }
  if (style === 'grown') for (const s of [-1, 1]) for (const [t, w] of [[0.05, 0.28], [0.1, 0.34], [0.09, 0.16]] as Point[]) { const [x, y] = at([t, w * s]); art.push(circle(x, y, 5.5, light, `opacity="0.4" filter="url(#${id}b)"`), circle(x, y, 2.6, '#fff1d8')); }

  if (kit.lance) art.push(`<path d="${line(all([[bow - 0.01, 0], [0.2, 0]]))}" stroke="${EDGE}" stroke-width="8"/><path d="${line(all([[bow - 0.01, 0], [0.2, 0]]))}" stroke="${toned(0.7, 0)}" stroke-width="5.5"/>`, glow(line(all([[bow, 0], [0.18, 0]])), 1.6));
  for (const g of role === 'freighter' ? [] : form.guns) {
    const [x, y] = at([g.x, g.y]), r = (big ? 6.4 : 7.4) * g.k, out = g.y ? Math.sign(g.y) * 0.16 : 0, ax = -Math.cos(out), ay = Math.sin(Math.abs(out)) * Math.sign(g.y || 1);
    const barrels = [-0.36, 0.36].map((o) => line([[x - ay * o * r, y + ax * -o * r], [x + ax * r * 2.5 - ay * o * r, y + ay * r * 2.5 - ax * o * r]]));
    art.push(circle(x + 1.5, y + 2.5, r * 1.15, '#02040a', 'opacity="0.45"'), circle(x, y, r * 1.12, toned(0.55, 0), `stroke="${EDGE}" stroke-width="1"`), ...barrels.flatMap((d) => [`<path d="${d}" stroke="${EDGE}" stroke-width="${r1(r * 0.52)}"/>`, `<path d="${d}" stroke="${mix(plate, '#ffffff', 0.18)}" stroke-width="${r1(r * 0.26)}"/>`]), shape(path([[x - r * 0.8, y - r * 0.5], [x + r * 0.5, y - r * 0.8], [x + r * 0.9, y], [x + r * 0.5, y + r * 0.8], [x - r * 0.8, y + r * 0.5]]), toned(1.05, 0.12), `stroke="${EDGE}" stroke-width="1"`), circle(x + r * 0.15, y - r * 0.15, r * 0.24, toned(1.4, 0)));
  }
  if (kit.drones && big) for (let i = 0; i < 9; i++) { const [x, y] = at([rng.range(-0.02, 0.8), rng.pick([-1, 1]) * rng.range(side * 0.86, side * 0.99)]); art.push(shape(path([[x - 6, y], [x + 4, y - 4], [x + 2, y], [x + 4, y + 4]]), toned(1.2, 0.2), `stroke="${EDGE}" stroke-width="0.8"`), circle(x + 3.5, y, 1.2, light)); }
  for (const l of form.lamps) { const [x, y] = at([l.x, l.y]), c = style === 'grown' ? light : l.side < 0 ? '#ff4b45' : '#4dff8c'; art.push(circle(x, y, 5, c, `opacity="0.55" filter="url(#${id}b)"`), circle(x, y, 1.7, mix(c, '#ffffff', 0.4))); }
  if (kit.shields && role !== 'freighter') art.push(`<ellipse cx="${r1(x0 + ((bow + stern) / 2) * L)}" cy="${mid}" rx="${r1((span * L) / 2 + 10)}" ry="${r1(Math.min(SHIP_H / 2 - 4, side * half + 16))}" fill="none" stroke="#8fd3ff" stroke-width="1.4" stroke-dasharray="2 10" opacity="0.4"/>`);
  return `<defs>${defs.join('')}</defs>${art.join('')}`;
}
