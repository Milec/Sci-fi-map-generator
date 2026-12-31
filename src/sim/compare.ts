import type { Empire, GalaxyData, HistoryEvent, HistorySnapshot } from '../types/galaxy';
import { importanceOf } from './chronicle';

/** Two versions of one galaxy, measured against each other in the same year. */

/** Ids are handed out again once histories part, so a nation is the same one only if its name and founding match too. */
const sameNation = (e: Empire) => `${e.id}|${e.name}|${e.foundedYear}`;

export const snapshotIn = (g: GalaxyData, year: number): HistorySnapshot | undefined => {
  for (let i = g.snapshots.length - 1; i >= 0; i--) if (g.snapshots[i].year <= year) return g.snapshots[i];
  return g.snapshots[0];
};

export interface Tally {
  nations: number;
  systems: number;
  people: number;
  wars: number;
  /** Billions killed in wars that were over by then */
  dead: number;
  fallen: number;
  /** Great warships ever launched, companies in business, and plots that came to light */
  ships: number;
  companies: number;
  affairs: number;
}

function tally(g: GalaxyData, year: number): { tally: Tally; held: Map<string, { nation: Empire; systems: number }>; owners: Map<string, string> } {
  const snap = snapshotIn(g, year);
  const byId = new Map(g.empires.map((e) => [e.id, e]));
  const held = new Map<string, { nation: Empire; systems: number }>();
  const owners = new Map<string, string>();
  for (const [sys, id] of Object.entries(snap?.systemOwners ?? {})) {
    const nation = id ? byId.get(id) : undefined;
    if (!nation) continue;
    const key = sameNation(nation);
    owners.set(sys, key);
    const at = held.get(key);
    if (at) at.systems++;
    else held.set(key, { nation, systems: 1 });
  }
  return {
    held,
    owners,
    tally: {
      nations: Object.values(snap?.empireStatus ?? {}).filter((s) => s !== 'Extinct').length,
      systems: owners.size,
      people: Object.values(snap?.empirePopulations ?? {}).reduce((a, b) => a + b, 0),
      wars: (g.wars ?? []).filter((w) => w.startYear <= year).length,
      dead: (g.wars ?? []).filter((w) => w.endYear !== null && w.endYear !== undefined && w.endYear <= year).reduce((n, w) => n + (w.deathsBillions ?? 0), 0),
      fallen: g.empires.filter((e) => e.collapsedYear !== null && e.collapsedYear <= year).length,
      ships: (g.warships ?? []).filter((w) => w.built <= year).length,
      companies: (g.companies ?? []).filter((c) => c.founded <= year && (c.until === undefined || c.until > year)).length,
      affairs: (g.plots ?? []).filter((p) => p.exposed !== undefined && p.exposed <= year).length,
    },
  };
}

export interface Comparison {
  a: Tally;
  b: Tally;
  /** Nations whose size differs, the biggest difference first */
  nations: { key: string; name: string; color: string; a: number; b: number }[];
  /** Stars held by someone else in the other version */
  changed: Set<string>;
}

export function compareIn(a: GalaxyData, b: GalaxyData, year: number): Comparison {
  const [x, y] = [tally(a, year), tally(b, year)];
  const nations = [...new Set([...x.held.keys(), ...y.held.keys()])]
    .map((key) => {
      const { nation } = (y.held.get(key) ?? x.held.get(key))!;
      return { key, name: nation.name, color: nation.color, a: x.held.get(key)?.systems ?? 0, b: y.held.get(key)?.systems ?? 0 };
    })
    .filter((n) => n.a !== n.b)
    .sort((p, q) => Math.abs(q.b - q.a) - Math.abs(p.b - p.a) || p.name.localeCompare(q.name));
  const changed = new Set([...x.owners.keys(), ...y.owners.keys()].filter((id) => x.owners.get(id) !== y.owners.get(id)));
  return { a: x.tally, b: y.tally, nations, changed };
}

/** What only one of the two histories saw between two years: the biggest moments, in order. */
export function onlyIn(g: GalaxyData, other: GalaxyData, from: number, to: number, most = 6): HistoryEvent[] {
  const key = (e: HistoryEvent) => `${e.year}|${e.title}`;
  const known = new Set(other.events.map(key));
  return g.events
    .filter((e) => e.year >= from && e.year <= to && !known.has(key(e)))
    .map((e) => ({ e, weight: importanceOf(e) + (e.changed ? 100 : 0) }))
    .sort((p, q) => q.weight - p.weight || p.e.year - q.e.year)
    .slice(0, most)
    .map((x) => x.e)
    .sort((p, q) => p.year - q.year);
}
