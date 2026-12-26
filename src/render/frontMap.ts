import type { GalacticWar } from '../sim/chronicle';
import { isBattle, shortNationName } from '../sim/narrative';
import type { GalaxyData, HistoryEvent, Hyperlane, StarSystem } from '../types/galaxy';
import { escapeXml } from './svgText';

/** Draws the front of a war as SVG text: who held what in a year, and where they attacked. */

const W = 560, H = 320;
/** The two sides always look the same here, since the colors of two nations can be close to each other. */
export const ATTACK = '#f59e0b', DEFEND = '#38bdf8';
type Point = [number, number];

export interface Front {
  shown: { s: StarSystem; p: Point }[];
  inside: Map<string, Point>;
  lanes: Hyperlane[];
  years: number[];
  fights: HistoryEvent[];
  /** Stars that were fought over */
  core: Set<string>;
  attackers: string[];
  defenders: string[];
}

export function frontOf(galaxy: GalaxyData, war: GalacticWar, uptoYear = galaxy.currentYear): Front | null {
  const at = new Map(galaxy.systems.map((s) => [s.id, s]));
  const fights = war.events.filter((e) => isBattle(e) && e.systemId && at.has(e.systemId));
  const record = galaxy.wars?.find((w) => w.id === war.id);
  const core = new Set([...fights.map((e) => e.systemId!), ...(record?.taken ?? []).map((t) => t.systemId)].filter((id) => at.has(id)));
  if (!core.size) return null;
  const spots = [...core].map((id) => at.get(id)!);
  let [x0, x1] = [Math.min(...spots.map((s) => s.x)), Math.max(...spots.map((s) => s.x))], [y0, y1] = [Math.min(...spots.map((s) => s.y)), Math.max(...spots.map((s) => s.y))];
  // Room around the front, for the country behind it, in the shape of the picture
  const pad = Math.max(60, (x1 - x0) * 0.25, (y1 - y0) * 0.25);
  x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  const wide = Math.max(x1 - x0, ((y1 - y0) * W) / H), tall = (wide * H) / W;
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2], k = W / wide;
  const shown = galaxy.systems
    .map((s) => ({ s, p: [(s.x - (cx - wide / 2)) * k, (s.y - (cy - tall / 2)) * k] as Point }))
    .filter(({ p }) => p[0] > -20 && p[0] < W + 20 && p[1] > -20 && p[1] < H + 20);
  const inside = new Map(shown.map((x) => [x.s.id, x.p]));
  const years = galaxy.snapshots.map((s) => s.year).filter((y) => y >= war.startYear - 25 && y <= Math.min(uptoYear, war.endYear));
  return {
    shown, inside, fights, core, years: years.length ? years : [war.startYear],
    lanes: galaxy.hyperlanes.filter((l) => inside.has(l.from) && inside.has(l.to)),
    attackers: [war.aggressorId, ...war.aggressorAllyIds], defenders: [war.defenderId, ...war.defenderAllyIds],
  };
}

export interface Frontline { svg: string; battles: HistoryEvent[]; failed: boolean }
/** `paper` draws it for a white page. `every` shows all the attacks of the war at once instead of one year's. */
export function drawFront(galaxy: GalaxyData, f: Front, year: number, { paper = false, every = false } = {}): Frontline {
  const [ground, ink, lane, faint] = paper ? ['#ffffff', '#111827', '#94a3b8', '#cbd5e1'] : ['#0b1120', '#f8fafc', '#64748b', '#94a3b8'];
  const owners = galaxy.snapshots.find((s) => s.year === year)?.systemOwners ?? {};
  const color = (id: string | null | undefined) => (!id ? undefined : f.attackers.includes(id) ? ATTACK : f.defenders.includes(id) ? DEFEND : faint);
  const fighting = (id: string | null | undefined) => !!id && color(id) !== faint;
  const battles = every ? f.fights : f.fights.filter((e) => e.year === year);
  const n = (x: number) => x.toFixed(1);
  const parts: string[] = [`<rect width="${W}" height="${H}" fill="${ground}"/>`];
  for (const { s, p } of f.shown) {
    const id = owners[s.id], c = color(id);
    if (c) parts.push(`<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${fighting(id) ? 17 : 13}" fill="${c}" opacity="${fighting(id) ? 0.3 : paper ? 0.25 : 0.1}"/>`);
  }
  parts.push(`<path d="${f.lanes.map((l) => { const [a, b] = [f.inside.get(l.from)!, f.inside.get(l.to)!]; return `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }).join('')}" stroke="${lane}" stroke-width="0.8" opacity="0.55" fill="none"/>`);
  for (const { s, p } of f.shown) parts.push(`<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${f.core.has(s.id) ? 3.4 : 2.2}" fill="${fighting(owners[s.id]) ? color(owners[s.id]) : lane}" stroke="${ground}" stroke-width="0.8"/>`);
  let failed = false;
  for (const e of battles) {
    // An arrow starts at the nearest star the attacker held before the battle
    const to = f.inside.get(e.systemId!), by = e.battle?.attackerId;
    const before = galaxy.snapshots.filter((s) => s.year < e.year).at(-1)?.systemOwners ?? owners;
    const from = to && by && f.shown.filter((x) => before[x.s.id] === by && x.s.id !== e.systemId).map((x) => ({ p: x.p, d: Math.hypot(x.p[0] - to[0], x.p[1] - to[1]) })).sort((a, b) => a.d - b.d)[0];
    if (!to || !from || from.d <= 8) continue;
    const held = e.empireId !== by, [dx, dy] = [(to[0] - from.p[0]) / from.d, (to[1] - from.p[1]) / from.d];
    failed ||= held;
    const [tx, ty] = [to[0] - dx * 5, to[1] - dy * 5], [bx, by2] = [tx - dx * 9, ty - dy * 9];
    parts.push(`<path d="M${n(from.p[0])} ${n(from.p[1])}L${n(bx)} ${n(by2)}" stroke="${ink}" stroke-width="2"${held ? ' stroke-dasharray="4 3"' : ''} fill="none"/><path d="M${n(tx)} ${n(ty)}L${n(bx - dy * 4.5)} ${n(by2 + dx * 4.5)}L${n(bx + dy * 4.5)} ${n(by2 - dx * 4.5)}Z" fill="${ink}"/>`);
  }
  const written: Point[] = [];
  for (const id of new Set(battles.map((e) => e.systemId!))) {
    const { s, p } = f.shown.find((x) => x.s.id === id)!;
    const x = Math.max(34, Math.min(W - 34, p[0]));
    // Above the star, or below it where another name is in the way
    const y = [p[1] - 9, p[1] + 18].find((y0) => y0 > 12 && y0 < H - 4 && !written.some((w) => Math.abs(w[0] - x) < 62 && Math.abs(w[1] - y0) < 12));
    if (y === undefined) continue;
    written.push([x, y]);
    parts.push(`<text x="${n(x)}" y="${n(y)}" text-anchor="middle" font-size="11" font-weight="600" fill="${ink}" stroke="${ground}" stroke-width="3" paint-order="stroke">${escapeXml(s.name)}</text>`);
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`, battles, failed };
}

export const sideNames = (galaxy: GalaxyData, ids: string[]) => ids.map((id) => shortNationName(galaxy.empires.find((e) => e.id === id)?.name ?? 'Unknown')).join(', ');
