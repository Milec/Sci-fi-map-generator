import { generateStarName, PRNG } from '../sim/prng';
import type { GalaxyData } from '../types/galaxy';

/**
 * Renaming many stars at once, from the built-in generator or from the user's own list, and
 * carrying the new names through everything written about them.
 */

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits pasted text into clean, distinct names: one per line, or separated by commas. */
export function parseNameList(text: string): string[] {
  const names = text.split(/[\n,;]+/).map((n) => n.replace(/\s+/g, ' ').trim()).filter((n) => n.length > 0 && n.length <= 40);
  return [...new Set(names)];
}

/** Makes up names that sound like the examples, by following which letters tend to come after which. */
export function inventNames(examples: string[], count: number, rng: PRNG, taken: Set<string>): string[] {
  const next = new Map<string, string[]>();
  for (const example of examples) {
    const word = `^^${example.toLowerCase()}$`;
    for (let i = 2; i < word.length; i++) {
      const key = word.slice(i - 2, i);
      next.set(key, [...(next.get(key) ?? []), word[i]]);
    }
  }
  const longest = Math.max(...examples.map((e) => e.length)) + 2;
  const shortest = Math.min(4, ...examples.map((e) => e.length));
  const made: string[] = [];
  for (let tries = 0; made.length < count && tries < count * 40; tries++) {
    let word = '^^';
    while (word.length < longest + 2) {
      const letter = rng.pick(next.get(word.slice(-2)) ?? ['$']);
      if (letter === '$') break;
      word += letter;
    }
    const name = word.slice(2).trim().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());
    if (name.length < shortest || taken.has(name)) continue;
    taken.add(name);
    made.push(name);
  }
  return made;
}

/** Rewrites every text in `value` while leaving ids alone. */
function rewrite<T>(value: T, swap: (s: string) => string): T {
  if (typeof value === 'string') return swap(value) as T;
  if (Array.isArray(value)) return value.map((v) => rewrite(v, swap)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, /(^id|Ids?)$/.test(k) ? v : rewrite(v, swap)])
    ) as T;
  }
  return value;
}

/** Gives stars new names, along with their worlds, moons, stations, and mentions in the chronicle. */
export function renameSystems(g: GalaxyData, names: Map<string, string>): GalaxyData {
  const swaps = new Map<string, string>();
  for (const s of g.systems) {
    const name = names.get(s.id);
    if (name && name !== s.name) swaps.set(s.name, name);
  }
  if (!swaps.size) return g;
  // Nations and people can share a word with a star, so their full names are matched first and kept
  const fixed = [
    ...g.empires.flatMap((e) => [e.name, ...(e.rulers ?? []).map((r) => r.name)]),
    ...(g.faiths ?? []).map((f) => f.name),
    ...(g.figures ?? []).map((f) => f.name),
  ];
  const all = [...new Set([...fixed, ...swaps.keys()])].filter(Boolean).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(?<![\\p{L}\\d-])(?:${all.map(escape).join('|')})(?![\\p{L}\\d-])`, 'gu');
  const keep = new Set(fixed);
  const swap = (text: string) => text.replace(pattern, (m) => (keep.has(m) ? m : swaps.get(m) ?? m));

  return {
    ...g,
    systems: g.systems.map((s) => {
      const name = names.get(s.id);
      if (!name || name === s.name) return s;
      const own = (text: string) => (text.startsWith(s.name) ? name + text.slice(s.name.length) : text);
      return {
        ...s,
        name,
        planets: s.planets.map((p) => ({ ...p, name: own(p.name), moons: p.moons.map((m) => ({ ...m, name: own(m.name) })), ...(p.holy && { holy: rewrite(p.holy, swap) }) })),
        stations: s.stations.map((st) => ({ ...st, name: own(st.name) })),
      };
    }),
    events: rewrite(g.events, swap),
    wars: rewrite(g.wars, swap),
    crises: rewrite(g.crises, swap),
    wilds: rewrite(g.wilds, swap),
    faiths: rewrite(g.faiths, swap),
    figures: rewrite(g.figures, swap),
    deepTime: rewrite(g.deepTime, swap),
    fleets: g.fleets.map((f) => ({ ...f, name: swap(f.name) })),
    armies: rewrite(g.armies, swap),
    warships: rewrite(g.warships, swap),
    dealings: rewrite(g.dealings, swap),
    plots: rewrite(g.plots, swap),
    companies: rewrite(g.companies, swap),
    bands: rewrite(g.bands, swap),
    communities: rewrite(g.communities, swap),
    tradeFleets: g.tradeFleets.map((f) => ({ ...f, name: swap(f.name) })),
    empires: g.empires.map((e) => ({ ...e, lore: swap(e.lore) })),
  };
}

export interface NameOptions {
  seed: string;
  /** The user's own names. Built-in ones are used without a list */
  list?: string[];
  /** Whether to make up similar names once the list runs out, or leave the rest as they are */
  invent?: boolean;
}

/** New names for every star that is not locked. */
export function rerollNames(g: GalaxyData, { seed, list, invent }: NameOptions): GalaxyData {
  const rng = new PRNG(`${seed}:names`);
  const open = g.systems.filter((s) => !s.locked);
  const taken = new Set(g.systems.filter((s) => s.locked).map((s) => s.name));
  let pool: string[];
  if (list?.length) {
    pool = rng.shuffle(list.filter((n) => !taken.has(n))).slice(0, open.length);
    // Capitals and other well known places get the names the user chose; made-up ones go elsewhere
    const weight = (id: string) => g.events.filter((e) => e.systemId === id).length;
    const fame = new Map(open.map((s) => [s.id, weight(s.id) + (s.isCapital ? 1000 : 0)]));
    open.sort((a, b) => fame.get(b.id)! - fame.get(a.id)!);
    for (const n of pool) taken.add(n);
    if (invent) pool.push(...inventNames(list, open.length - pool.length, rng, taken));
    // A star left with its old name must not share it with a renamed one
    const used = new Set(pool);
    pool.push(...open.slice(pool.length).map((s) => (used.has(s.name) ? generateStarName(rng, taken) : s.name)));
  } else {
    pool = open.map(() => generateStarName(rng, taken));
  }
  return renameSystems(g, new Map(open.map((s, i) => [s.id, pool[i]])));
}
