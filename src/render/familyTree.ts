import { childrenOf } from '../sim/dynasties';
import type { GalaxyData, House, Person } from '../types/galaxy';
import { personPortrait } from './likeness';
import type { PortraitSpec } from './portrait/sitter';
import { escapeXml } from './svgText';

export const WIDE = 104, TALL = 132;
const GAP = 10, ROW = 176;

export interface Spot { person: Person; x: number; y: number; spouse?: boolean }

/** Lays out a person, their descendants, and everyone's spouses, with parents centered over their children. */
export function layOut(h: House, root: Person, depth: number): { spots: Spot[]; lines: string[]; width: number; height: number } {
  const spots: Spot[] = [], lines: string[] = [];
  let edge = 0, rows = 0;
  const visit = (p: Person, level: number): number => {
    rows = Math.max(rows, level + 1);
    const spouses = (p.spouseIds ?? []).flatMap((id) => h.people.find((q) => q.id === id) ?? []);
    const width = (1 + spouses.length) * (WIDE + GAP);
    const before = edge, made = spots.length;
    const kids = level < depth ? childrenOf(h, p.id).filter((c) => !c.origin) : [];
    const at = kids.map((c) => visit(c, level + 1));
    if (!kids.length) edge = before + width;
    // The couple stands over the middle of their children, but never over somebody else's
    let x = kids.length ? (at[0] + at[at.length - 1]) / 2 - width / 2 : before;
    if (x < before) {
      const by = before - x;
      for (const s of spots.slice(made)) s.x += by;
      edge += by;
      x = before;
    }
    edge = Math.max(edge, x + width);
    spots.push({ person: p, x, y: level * ROW });
    spouses.forEach((s, i) => spots.push({ person: s, x: x + (i + 1) * (WIDE + GAP), y: level * ROW, spouse: true }));
    return x + width / 2;
  };
  visit(root, 0);
  // Lines are drawn last, once nobody moves any more
  const where = new Map(spots.map((s) => [s.person.id, s]));
  for (const s of spots) {
    if (s.spouse) {
      lines.push(`M${s.x - GAP} ${s.y + TALL / 2}H${s.x}`);
      continue;
    }
    const family = new Map<string, Spot[]>();
    for (const c of spots) {
      if (c.spouse || c.person.parents?.[0] !== s.person.id) continue;
      family.set(c.person.parents[1], [...(family.get(c.person.parents[1]) ?? []), c]);
    }
    for (const [other, kids] of family) {
      const from = (where.get(other)?.x ?? s.x + WIDE + GAP) - GAP / 2, y = s.y + TALL / 2, bar = s.y + TALL + 20;
      lines.push(`M${from} ${y}V${bar}`);
      const xs = [from, ...kids.map((k) => k.x + WIDE / 2)];
      lines.push(`M${Math.min(...xs)} ${bar}H${Math.max(...xs)}`);
      for (const k of kids) lines.push(`M${k.x + WIDE / 2} ${bar}V${k.y}`);
    }
  }
  return { spots, lines, width: Math.max(edge, ...spots.map((s) => s.x + WIDE)), height: rows * ROW - (ROW - TALL) };
}

/** The tree of a whole family as SVG text, from its founder down, for a white page. Long lines stop after `depth` generations below `root`. `face` gives the address of a portrait. */
export function treeSVG(galaxy: GalaxyData, house: House, root: Person, depth: number, face: (spec: PortraitSpec) => string): { svg: string; width: number } {
  const t = layOut(house, root, depth);
  const [left, wide] = [Math.min(0, ...t.spots.map((s) => s.x)) - 4, t.width + 8];
  const people = t.spots.map(({ person: p, x, y }) => {
    const spec = personPortrait(galaxy, house, p), mid = x + WIDE / 2;
    const gone = p.lost !== undefined && p.returned === undefined;
    // Two short lines hold any name
    const words = p.name.split(' '), half = p.name.length > 15 && words.length > 1 ? Math.ceil(words.length / 2) : words.length;
    const lines = [words.slice(0, half).join(' '), words.slice(half).join(' ')].filter(Boolean);
    return `<rect x="${x}" y="${y}" width="${WIDE}" height="${TALL}" rx="6" fill="#ffffff" stroke="${p.rulerId ? '#b45309' : '#94a3b8'}" stroke-width="${p.rulerId ? 2 : 1}"${gone ? ' stroke-dasharray="4 3"' : ''}/>`
      + (spec ? `<image href="${face(spec)}" x="${mid - 32}" y="${y + 6}" width="64" height="70"/>` : '')
      + lines.map((l, i) => `<text x="${mid}" y="${y + 90 + i * 13}" font-size="11" font-weight="600">${escapeXml(l)}</text>`).join('')
      + `<text x="${mid}" y="${y + 90 + lines.length * 13}" font-size="10" fill="#475569">${p.born}–${p.died ?? (gone ? '?' : 'now')}</text>`;
  });
  return {
    width: wide,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} -4 ${wide} ${t.height + 8}" text-anchor="middle" fill="#111827"><path d="${t.lines.join('')}" fill="none" stroke="#64748b" stroke-width="1.5"/>${people.join('')}</svg>`,
  };
}
