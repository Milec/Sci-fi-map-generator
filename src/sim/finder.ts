import { administrationOf, type Division } from './administration';
import { whereIs } from './armies';
import { citiesOf } from './cities';
import { buildCodex, CODEX_KINDS, type CodexKind } from './codex';
import { TROOPS } from './troops';
import type { GalaxyData, HistoryEvent, SelectionTarget } from '../types/galaxy';
import { plural } from './narrative';

/** One search over everything on the map that has a name. */

const MORE_KINDS = {
  city: 'Cities', planet: 'Other planets', moon: 'Moons', station: 'Stations', official: 'Officials', army: 'Armies', fleet: 'Fleets', community: 'Communities',
  marker: 'Your markers', event: 'Events',
} as const;
export type FoundKind = CodexKind | keyof typeof MORE_KINDS;
export const FOUND_KINDS: Record<FoundKind, string> = { ...CODEX_KINDS, ...MORE_KINDS };
/** What one of them is called */
export const FOUND_KIND: Record<FoundKind, string> = {
  nation: 'Nation', ruler: 'Ruler', house: 'House', war: 'War', species: 'Species', language: 'Language', faith: 'Faith', person: 'Notable person', ship: 'Ship', company: 'Company', band: 'Pirate band', crop: 'Crop', era: 'Era',
  technology: 'Technology', crisis: 'Crisis', wild: 'Wild space', federation: 'Federation', region: 'Region', world: 'World', system: 'Star',
  city: 'City', planet: 'Planet', moon: 'Moon', station: 'Station', official: 'Official', army: 'Army', fleet: 'Fleet', community: 'Community', marker: 'Marker', event: 'Event',
};

export interface Found {
  key: string;
  kind: FoundKind;
  name: string;
  note: string;
  /** Names it had before */
  once?: string[];
  /** Page of the codex about it, or about what it belongs to */
  page?: string;
  /** Where it is on the map */
  place?: SelectionTarget;
  event?: HistoryEvent;
  /** Larger entries come first among equally good matches */
  size: number;
}

/** The most sought after first */
const rank = new Map((['nation', 'system', 'species', 'war', 'faith', 'world', 'person', 'ruler', 'house', 'company', 'band', 'language', 'federation', 'region', 'crisis', 'wild', 'technology', 'marker', 'city', 'official', 'fleet', 'ship', 'army', 'community', 'crop', 'era', 'station', 'planet', 'moon', 'event'] satisfies FoundKind[]).map((k, i) => [k as FoundKind, i]));

/** Letters without accents, and nothing else, so that "Māori" is found by typing "maori". */
export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f'’`]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface Finder {
  /** Best matches first. `loose` when nothing was spelled that way, and these only come close. */
  find: (query: string, kind?: FoundKind | null) => { found: Found[]; loose: boolean };
  byKey: Map<string, Found>;
}

/** How well a name fits what was typed: 0 for not at all. */
export function fit(name: string, query: string, words: string[]): number {
  if (name === query) return 6;
  if (name.startsWith(`${query} `)) return 5;
  if (name.startsWith(query)) return 4;
  if (` ${name}`.includes(` ${query}`)) return 3;
  const starts = ` ${name}`;
  if (words.every((w) => starts.includes(` ${w}`))) return 2;
  return words.every((w) => name.includes(w)) ? 1 : 0;
}

/** Letters to change, add, drop or swap to turn one word into the other, or `most` + 1 when there are more. */
function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let older: number[] = [], old = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(old[j] + 1, now[j - 1] + 1, old[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], older[j - 2] + 1);
    }
    if (Math.min(...now) > most) return most + 1;
    older = old;
    old = now;
  }
  return old[b.length];
}
/** Whether every word typed is close to one in the name; short words have to be right. */
function near(name: string, words: string[]): number {
  const parts = name.split(' ');
  let off = 0;
  for (const w of words) {
    const most = w.length < 4 ? 0 : w.length < 8 ? 1 : 2;
    const best = Math.min(...parts.map((p) => Math.min(slips(w, p, most), p.length > w.length ? slips(w, p.slice(0, w.length), most) : 9)));
    if (best > most) return 0;
    off += best;
  }
  return 1 / (1 + off);
}

export function buildFinder(g: GalaxyData): Finder {
  const all: Found[] = [];
  const nation = new Map(g.empires.map((e) => [e.id, e.name]));
  const system = new Map(g.systems.map((s) => [s.id, s]));
  const codex = buildCodex(g);

  const placeOf = (kind: CodexKind, id: string): SelectionTarget | undefined => {
    if (kind === 'system') return { type: 'system', id };
    if (kind === 'nation') return nation.has(id) ? { type: 'empire', id } : undefined;
    if (kind === 'federation') return { type: 'federation', id };
    if (kind === 'region') return { type: g.quadrants.some((q) => q.id === id) ? 'quadrant' : g.superSectors.some((q) => q.id === id) ? 'superSector' : 'sector', id };
    if (kind === 'world') { const at = worldAt.get(id); return at ? { type: 'system', id: at } : undefined; }
    if (kind === 'company') { const c = g.companies?.find((x) => x.id === id); return c && system.has(c.seatId) ? { type: 'system', id: c.seatId } : undefined; }
    if (kind === 'band') { const w = g.wilds?.find((x) => x.id === g.bands?.find((b) => b.id === id)?.regionId); return w && system.has(w.lairSystemId) ? { type: 'system', id: w.lairSystemId } : undefined; }
    return undefined;
  };
  const worldAt = new Map(g.systems.flatMap((s) => s.planets.map((p) => [p.id, s.id] as const)));
  for (const e of codex.entries) {
    const id = e.key.slice(e.kind.length + 1);
    all.push({
      key: e.key, kind: e.kind, name: e.name, note: e.note, size: e.size, page: e.key, place: placeOf(e.kind, id),
      ...(e.kind === 'system' && { once: system.get(id)?.formerNames?.map((f) => f.name) }),
    });
  }

  for (const { city, planet, system: s, people } of citiesOf(g.systems)) {
    all.push({
      key: `city:${planet.id}:${city.since}:${city.name}`, kind: 'city', name: city.name, size: people, once: city.was?.map((w) => w.name),
      note: city.until === undefined ? `On ${planet.name}` : `Lost city on ${planet.name}, gone since Year ${city.until}`,
      page: codex.byKey.has(`world:${planet.id}`) ? `world:${planet.id}` : `system:${s.id}`, place: { type: 'system', id: s.id },
    });
  }
  for (const s of g.systems) {
    const here = { type: 'system' as const, id: s.id };
    for (const p of s.planets) {
      if (!codex.byKey.has(`world:${p.id}`)) all.push({ key: `planet:${p.id}`, kind: 'planet', name: p.name, note: `Of ${s.name}`, size: 0, page: `system:${s.id}`, place: here });
      for (const m of p.moons) all.push({ key: `moon:${m.id}`, kind: 'moon', name: m.name, note: m.useName ? `${m.useName}, moon of ${p.name}` : `Moon of ${p.name}`, once: m.useName ? [m.useName] : undefined, size: m.use ? 1 : 0, page: `system:${s.id}`, place: here });
    }
    for (const t of s.stations) all.push({ key: `station:${t.id}`, kind: 'station', name: t.name, note: `At ${s.name}${t.empireId ? `, ${nation.get(t.empireId) ?? 'unknown nation'}` : ''}`, size: t.type === 'Starport' ? 2 : 1, page: `system:${s.id}`, place: here });
  }
  for (const e of g.empires) {
    const walk = (d: Division, depth: number) => {
      if (d.holder.name && !d.holder.crown) {
        all.push({ key: `official:${d.id}`, kind: 'official', name: d.holder.name, note: `${d.holder.title} of ${d.name}, ${e.name}`, size: 9 - depth, page: `nation:${e.id}`, place: { type: 'system', id: d.seatId } });
      }
      for (const c of d.children) walk(c, depth + 1);
    };
    for (const d of administrationOf(g, e.id)?.divisions ?? []) walk(d, 0);
  }
  for (const a of g.armies ?? []) all.push({ key: `army:${a.id}`, kind: 'army', name: a.name, note: `${TROOPS[a.kind].label}, ${nation.get(a.empireId) ?? 'no nation'}, ${whereIs(g, a)}`, size: a.honors.length, page: `nation:${a.empireId}`, place: { type: 'army', id: a.id } });
  for (const f of g.fleets ?? []) all.push({ key: `fleet:${f.id}`, kind: 'fleet', name: f.name, note: `${plural(f.shipCount, 'ship')}, ${nation.get(f.empireId) ?? 'no nation'}`, size: f.shipCount, page: `nation:${f.empireId}`, place: { type: 'fleet', id: f.id } });
  for (const c of g.communities ?? []) if (c.until === undefined && system.has(c.systemId)) all.push({ key: `community:${c.id}`, kind: 'community', name: c.name, note: `At ${system.get(c.systemId)!.name}, from ${nation.get(c.from) ?? 'a lost nation'}`, size: c.people, page: codex.byKey.has(`world:${c.planetId}`) ? `world:${c.planetId}` : `system:${c.systemId}`, place: { type: 'system', id: c.systemId } });
  for (const m of g.markers ?? []) all.push({ key: `marker:${m.id}`, kind: 'marker', name: m.name, note: m.systemId ? `At ${system.get(m.systemId)?.name ?? 'a star'}` : 'In open space', size: 5, place: { type: 'marker', id: m.id } });
  for (const v of g.events) all.push({ key: `event:${v.id}`, kind: 'event', name: v.title, note: `Year ${v.year}`, size: v.year / 1e6, event: v });

  const names = all.map((f) => plain(f.name)), once = all.map((f) => f.once?.map(plain));
  const order = (hits: { f: Found; score: number }[]) =>
    // Rulers, stations and events often carry the name of a nation or star, which is what was meant
    hits.sort((a, b) => b.score - a.score || rank.get(a.f.kind)! - rank.get(b.f.kind)! || b.f.size - a.f.size || a.f.name.localeCompare(b.f.name)).map((h) => h.f);

  return {
    byKey: new Map(all.map((f) => [f.key, f])),
    find(query, kind) {
      const q = plain(query), words = q.split(' ');
      if (!q) return { found: [], loose: false };
      const score = (test: (name: string) => number) => {
        const hits: { f: Found; score: number }[] = [];
        all.forEach((f, i) => {
          if (kind && f.kind !== kind) return;
          const best = Math.max(test(names[i]), ...(once[i] ?? []).map((n) => test(n) * 0.9));
          if (best > 0) hits.push({ f, score: best });
        });
        return hits;
      };
      const exact = score((n) => fit(n, q, words));
      if (exact.length) return { found: order(exact), loose: false };
      return { found: order(score((n) => near(n, words))), loose: true };
    },
  };
}
