import type { City, CityMark, Empire, GalaxyData, Planet, StarSystem } from '../types/galaxy';
import { addUnrest, type HistoryContext } from './context';
import { nationTongue } from './language';
import { shortNationName } from './narrative';
import { PRNG } from './prng';
import { speak } from './tongue';
import { clamp } from './util';

/**
 * The cities of every world, and what has happened to them. The map of a world decides where they
 * lie; this decides which there are, who founded them, and when they burned.
 */

const MOST_MARKS = 8, MOST_CITIES = 24;

/** How many cities a world of so many people keeps. */
export const cityCount = (p: Pick<Planet, 'populationBillions' | 'biome'>): number =>
  Math.round(clamp(4 + Math.log2(1 + p.populationBillions) * 2.6, 3, p.biome === 'Ecumenopolis' ? 18 : 14));

/** How the people of a world are spread over its living cities, largest first. The rest live outside them. */
export function cityShares(count: number, endless: boolean): number[] {
  const share = Array.from({ length: count }, (_, k) => 1 / (k + 1) ** 0.85);
  const total = share.reduce((a, b) => a + b, 0) * (endless ? 1.3 : 2.6);
  return share.map((s) => s / total);
}

export const living = (p: Planet): City[] => (p.cities ?? []).filter((c) => c.until === undefined);

function mark(c: City, m: CityMark): CityMark {
  c.marks = [...(c.marks ?? []), m].slice(-MOST_MARKS);
  return m;
}

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function cityRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:cities:${year}`) }));
  return s.rng;
}

function found(ctx: HistoryContext, rng: PRNG, p: Planet, owner: Empire | undefined, year: number): City {
  const spoken = ctx.languages.find((l) => l.id === p.speech?.id);
  const tongue = spoken?.tongue ?? (owner && nationTongue(ctx.languages, owner, ctx.species.find((s) => s.id === owner.speciesId))) ?? p.tongue;
  const taken = new Set(p.cities?.map((c) => c.name));
  let name = '';
  for (let i = 0; i < 6 && (!name || taken.has(name)); i++) name = speak(rng, tongue, 'place');
  if (!spoken?.tongue.culture && rng.chance(0.16)) name += rng.pick([' Landing', ' Port', ' Gate', ' Hold', ' Reach']);
  return { name, since: year, by: owner?.id ?? null, ...(spoken && { nameIn: spoken.id }) };
}

export function stepCities(ctx: HistoryContext, year: number) {
  const rng = cityRng(ctx, year);
  // A company with a warehouse in the ruins pays for the street in front of it
  const houses = new Set(ctx.companies.filter((c) => c.until === undefined).flatMap((c) => c.offices));
  for (const s of ctx.systems) {
    for (const p of s.planets) {
      if (p.populationBillions <= 0) {
        // Nobody is left to keep the lights on
        p.ruin = undefined;
        if (p.cities?.some((c) => c.until === undefined)) p.cities = p.cities.map((c) => (c.until === undefined ? { ...c, until: year } : c));
        continue;
      }
      const owner = ctx.empireById.get(p.colonyEmpireId ?? '');
      if (!p.cities) begin(ctx, rng, p, owner, year);
      const here = living(p), want = cityCount(p);
      if (!here.length) {
        // New settlers build on old foundations when they can
        const old = p.cities![0];
        if (old && (p.cities!.length >= MOST_CITIES || rng.chance(0.6))) {
          old.until = undefined;
          mark(old, { year, kind: 'resettled', ...(owner && { by: owner.id }) });
        } else p.cities = [...p.cities!, found(ctx, rng, p, owner, year)];
      } else if (here.length < want && p.cities!.length < MOST_CITIES && rng.chance(here.length < want / 2 ? 1 : 0.55)) {
        // Maps find a city by its number in this list, so it only ever grows
        p.cities = [...p.cities!, found(ctx, rng, p, owner, year)];
      } else if (here.length > want + 1 && rng.chance(0.5)) {
        here.at(-1)!.until = year;
      }
      // Rebuilding waits for money, and an occupier is in no hurry to pay for it
      const purse = (owner?.finance?.shutOutUntil ? 0.35 : owner?.finance?.slumpUntil ? 0.6 : 1) * (p.occupied ? 0.4 : 1) * (p.systemId === owner?.capitalSystemId ? 1.4 : 1) * (houses.has(p.systemId) ? 1.3 : 1);
      const stand = living(p);
      let ruin = 0, all = 0;
      stand.forEach((c, i) => {
        const last = c.marks && inRuins(c), weight = 1 / (i + 1) ** 0.85;
        all += weight;
        if (!last) return;
        if (year > last.year && rng.chance((0.12 + (p.society?.prosperity ?? 0.5) * 0.4) * purse)) mark(c, { year, kind: 'rebuilt', ...(owner && { by: owner.id }) });
        else ruin += weight;
      });
      p.ruin = ruin ? Math.round((ruin / all) * 100) / 100 : undefined;
      if (owner && owner.id !== living(p)[0]?.held) takeOver(ctx, rng, p, owner, year);
    }
  }
}

/** Homeworlds had cities long before anyone kept a common calendar. */
function begin(ctx: HistoryContext, rng: PRNG, p: Planet, owner: Empire | undefined, year: number) {
  p.cities = [];
  const native = p.isHomeworld && ctx.species.find((s) => s.homeworldPlanetId === p.id);
  if (native && year <= (native.ftlYear ?? 0) + 100) {
    const start = native.milestones?.industry ?? year - 400, old = Math.max(300, Math.min(4000, year - start));
    for (let k = 0; k < cityCount(p); k++) p.cities.push({ ...found(ctx, rng, p, undefined, Math.round(year - old * rng.range(0.25, 1) * (k ? 0.8 : 1.3))) });
    p.cities.sort((a, b) => a.since - b.since);
  } else p.cities.push(found(ctx, rng, p, owner, Math.max(p.settledYear ?? year, owner?.foundedYear ?? year)));
  p.cities[0].held = owner?.id;
}

/** New masters sometimes give the largest city a name of their own. */
function takeOver(ctx: HistoryContext, rng: PRNG, p: Planet, owner: Empire, year: number) {
  const [main] = living(p), first = main.held === undefined;
  if (!main) return;
  main.held = owner.id;
  if (first) return;
  mark(main, { year, kind: 'taken', by: owner.id });
  const l = ctx.languages.find((x) => x.id === owner.speech?.id);
  if (!l || l.id === main.nameIn || (main.was?.length ?? 0) >= 3 || !rng.chance(0.3)) return;
  const name = speak(rng, l.tongue, 'place');
  if (p.cities!.some((c) => c.name === name || c.was?.some((w) => w.name === name))) return;
  main.was = [...(main.was ?? []), { name: main.name, until: year, ...(main.nameIn && { nameIn: main.nameIn }) }];
  main.name = name;
  main.nameIn = l.id;
}

export interface Struck { planet: Planet; city: City; mark: CityMark }
/** An army or a disaster reaches a city. Returns what happened, if there was a city to reach. */
export function strike(ctx: HistoryContext, planet: Planet, year: number, kind: 'sacked' | 'struck', chance: number, more: Pick<CityMark, 'by' | 'what'>): Struck | null {
  const here = living(planet), rng = cityRng(ctx, year);
  if (!here.length || !rng.chance(chance)) return null;
  const city = rng.chance(0.55) ? here[0] : rng.pick(here);
  const owner = ctx.empireById.get(planet.colonyEmpireId ?? '');
  if (owner && city === here[0] && planet.systemId === owner.capitalSystemId) addUnrest(owner, 6, `${city.name} in ruins`);
  return { planet, city, mark: mark(city, { year, kind, ...more }) };
}

// ---------------------------------------------------------------- telling it

const nation = (g: Pick<GalaxyData, 'empires'>, id: string | null | undefined) => {
  const e = id && g.empires.find((x) => x.id === id);
  return e ? shortNationName(e.name) : null;
};
/** Still standing in ruins: struck, and not yet rebuilt. */
export const inRuins = (c: City): CityMark | undefined => {
  const last = [...(c.marks ?? [])].reverse().find((m) => m.kind !== 'taken');
  return last && (last.kind === 'sacked' || last.kind === 'struck') ? last : undefined;
};
const yearText = (y: number) => (y < 0 ? `${Math.abs(y).toLocaleString('en-US')} years before the first starflight` : `in Year ${y}`);

/** A city's life in dated lines, oldest first. */
export function cityStory(g: Pick<GalaxyData, 'empires'>, c: City): { year: number; text: string }[] {
  const by = nation(g, c.by);
  // Where a year holds several things, a city falls before it is burned, renamed, and rebuilt
  const lines: { year: number; text: string }[] = [{ year: c.since, text: `Founded ${yearText(c.since)}${by ? ` by ${by}` : c.since < 0 ? '' : ' by the first settlers'}` }];
  for (const m of c.marks ?? []) {
    const who = nation(g, m.by);
    lines.push({ year: m.year, text: {
      sacked: `Sacked${who ? ` by ${who}` : ''}`, struck: `Ruined by the ${(m.what ?? 'disaster').toLowerCase().replace(/^the /, '')}`, rebuilt: `Rebuilt${who ? ` under ${who}` : ''}`,
      taken: `Came under ${who ?? 'new rule'}`, resettled: `Resettled${who ? ` by ${who}` : ''}`,
    }[m.kind] + ` in Year ${m.year}` });
  }
  for (const w of c.was ?? []) lines.push({ year: w.until, text: `Renamed from ${w.name} in Year ${w.until}` });
  if (c.until !== undefined) lines.push({ year: c.until, text: `Abandoned in Year ${c.until}` });
  return lines.sort((a, b) => a.year - b.year);
}

export interface KnownCity { city: City; planet: Planet; system: StarSystem; people: number }
/** Every city there is or was, with the people who live in it. */
export function citiesOf(systems: StarSystem[]): KnownCity[] {
  return systems.flatMap((system) => system.planets.flatMap((planet) => {
    const here = living(planet), shares = cityShares(here.length, planet.biome === 'Ecumenopolis');
    return (planet.cities ?? []).map((city) => ({ city, planet, system, people: city.until === undefined ? planet.populationBillions * shares[here.indexOf(city)] : 0 }));
  }));
}
