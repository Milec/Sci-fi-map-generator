import { shortNationName } from '../sim/narrative';
import type { GalaxyData, StarSystem } from '../types/galaxy';
import { escapeXml } from './svgText';

/** A small political map for a white page, light enough that a book can hold dozens of them. */

interface Options {
  /** Year to show; the present when absent */
  year?: number;
  /** Draws only the country around one nation, and names its stars */
  nation?: string;
}
const n1 = (x: number) => x.toFixed(1);

export function bookMap(g: GalaxyData, { year, nation }: Options = {}): string {
  const past = year !== undefined && year < g.currentYear ? [...g.snapshots].reverse().find((s) => s.year <= year) : undefined;
  const owner = (s: StarSystem) => (past ? past.systemOwners[s.id] : s.empireId) ?? null;
  const own = nation ? g.systems.filter((s) => owner(s) === nation) : [];
  const near = own.length ? own : g.systems;
  if (!near.length) return '';
  const xs = near.map((s) => s.x), ys = near.map((s) => s.y);
  const wide = Math.max(...xs) - Math.min(...xs), tall = Math.max(...ys) - Math.min(...ys);
  const pad = Math.max(own.length ? 70 : 30, Math.max(wide, tall) * (own.length ? 0.12 : 0.04));
  const W = 1000, ratio = Math.max(0.5, Math.min(1, (tall + pad * 2) / (wide + pad * 2)));
  const span = Math.max(wide + pad * 2, (tall + pad * 2) / ratio), k = W / span, H = Math.round(W * ratio);
  const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const at = (s: StarSystem): [number, number] => [(s.x - cx) * k + W / 2, (s.y - cy) * k + H / 2];
  const spots = new Map(g.systems.map((s) => [s.id, { s, p: at(s) }] as const).filter(([, { p }]) => p[0] > -40 && p[0] < W + 40 && p[1] > -40 && p[1] < H + 40));

  const lands = new Map<string, [number, number][]>();
  for (const { s, p } of spots.values()) {
    const id = owner(s);
    if (id) lands.set(id, [...(lands.get(id) ?? []), p]);
  }
  const color = (id: string) => g.empires.find((e) => e.id === id)?.color ?? '#94a3b8';
  // Land is as wide as the usual step from star to star
  const gaps = g.hyperlanes.flatMap((l) => { const [a, b] = [spots.get(l.from), spots.get(l.to)]; return a && b ? [Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1])] : []; }).sort((a, b) => a - b);
  const land = Math.max(12, Math.min(90, (gaps[Math.floor(gaps.length / 2)] ?? 30) * 1.25));
  const parts = [`<rect width="${W}" height="${H}" fill="#ffffff"/>`];
  const inland = new Map<string, string[]>();
  for (const l of g.hyperlanes) {
    const [a, b] = [spots.get(l.from), spots.get(l.to)];
    if (!a || !b) continue;
    const line = `M${n1(a.p[0])} ${n1(a.p[1])}L${n1(b.p[0])} ${n1(b.p[1])}`, id = owner(a.s);
    const key = id && id === owner(b.s) ? id : '';
    inland.set(key, [...(inland.get(key) ?? []), line]);
  }
  for (const [id, ps] of lands) {
    parts.push(`<g opacity="${nation && id !== nation ? 0.16 : 0.42}" stroke="${color(id)}" fill="none" stroke-linecap="round"><path stroke-width="${n1(land)}" d="${ps.map((p) => `M${n1(p[0])} ${n1(p[1])}h0`).join('')}"/><path stroke-width="${n1(land * 0.6)}" d="${(inland.get(id) ?? []).join('')}"/></g>`);
  }
  parts.push(`<path d="${[...inland.values()].flat().join('')}" stroke="#94a3b8" stroke-width="1" fill="none"/>`);
  parts.push(`<path d="${[...spots.values()].map(({ p }) => `M${n1(p[0])} ${n1(p[1])}h0`).join('')}" stroke="#334155" stroke-width="${nation ? 7 : 4}" stroke-linecap="round"/>`);

  // Names go down in order of importance, and any that would cover another is left out
  const taken: [number, number, number, number][] = [];
  const write = (text: string, x: number, y: number, size: number, weight: number) => {
    const half = text.length * size * 0.29, box: (typeof taken)[number] = [x - half, y - size, x + half, y + size * 0.3];
    if (box[0] < 4 || box[2] > W - 4 || box[1] < 4 || box[3] > H - 4 || taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return false;
    taken.push(box);
    parts.push(`<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="#0f172a" stroke="#ffffff" stroke-width="${n1(size * 0.22)}" paint-order="stroke">${escapeXml(text)}</text>`);
    return true;
  };
  const capital = nation && g.systems.find((s) => s.id === (past?.empireCapitals[nation] ?? g.empires.find((e) => e.id === nation)?.capitalSystemId));
  if (own.length) {
    const people = (s: StarSystem) => (s === capital ? 1e9 : 0) + s.planets.reduce((n, p) => n + p.populationBillions, 0);
    for (const s of [...own].sort((a, b) => people(b) - people(a)).slice(0, 40)) {
      const [x, y] = at(s), size = s === capital ? 19 : 14;
      if (s === capital) parts.push(`<circle cx="${n1(x)}" cy="${n1(y)}" r="9" fill="none" stroke="#991b1b" stroke-width="2.5"/>`);
      if (!write(s.name, x, y - 11, size, s === capital ? 700 : 500)) write(s.name, x, y + 11 + size, size, s === capital ? 700 : 500);
    }
  }
  for (const [id, ps] of [...lands].sort((a, b) => b[1].length - a[1].length).slice(0, 14)) {
    if (id === nation) continue;
    const mid = [ps.reduce((n, p) => n + p[0], 0) / ps.length, ps.reduce((n, p) => n + p[1], 0) / ps.length];
    const name = shortNationName(g.empires.find((e) => e.id === id)?.name ?? ''), size = nation ? 16 : Math.max(15, Math.min(30, 11 + Math.sqrt(ps.length) * 1.9));
    // On its own ground, as close to the middle of it as there is room
    for (const p of [...ps].sort((a, b) => Math.hypot(a[0] - mid[0], a[1] - mid[1]) - Math.hypot(b[0] - mid[0], b[1] - mid[1])).slice(0, 12)) if (write(name, p[0], p[1] + size * 0.35, size, 700)) break;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}
