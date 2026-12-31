import { given, latest, whyWorkOf } from './motives';
import type { Cause, CompanyKind, Empire, Planet, PlanetBiome, SpecialtyKind, WorldSpecialty } from '../types/galaxy';
import type { HistoryContext } from './context';
import { addUnrest, isNation } from './context';
import { pilgrimage } from './features';
import { biomeLabel, deathToll, shortNationName } from './narrative';
import { killPeople, societyOf, worldsOf } from './population';
import { bestTiers } from './roads';
import { canBe, SPECIALTIES, SPECIALTY_KINDS, specialtyName, type SpecialtyDef } from './specialties';
import { toldLately } from './technology';
import { note, tell } from './worlds';
import { clamp, upper } from './util';
import { housesIn } from './companies';

/**
 * How worlds are given a task, grow into it, suffer for it, and lose it. A nation picks what it is short
 * of and what suits the world, so a hungry one plants fields and a frightened one digs trenches.
 */

/** Nations smaller than this need every world to do everything. */
const FEWEST_WORLDS = 4;
/** Years before a world is known for its work, and then famous for it. */
const GROWN = 175;
const GREAT = 750;

/** The entry that tells how a world took up its present work, if it was told. */
const begun = (ctx: HistoryContext, p: Planet, since: number, year: number) => latest(ctx, year, year - since, (e) => e.category === 'worlds' && e.systemId === p.systemId && e.title.startsWith(`${p.name} Becomes`));

const fill = (text: string, p: Planet, emp: Empire) => upper(text.replace(/#/g, p.name).replace(/@/g, emp.name));
const calls = (p: Planet) => specialtyName(p.specialty!.kind, p.biome);

/** How many of its worlds a nation gives over to one task, and how many of each kind. */
export function specialtyRoom(emp: Pick<Empire, 'ethics' | 'authority'>, worlds: number): number {
  if (worlds < FEWEST_WORLDS) return 0;
  const planned = emp.authority === 'Gestalt' ? 0.62 : emp.ethics.includes('Authoritarian') ? 0.58 : emp.ethics.includes('Egalitarian') ? 0.42 : 0.5;
  return Math.round(worlds * planned);
}
const mostOf = (def: SpecialtyDef, worlds: number) => (def.rare ? 1 + Math.floor(worlds / 20) : Math.max(1, Math.round(worlds * def.share)));

/** From 0.35 (plenty) through 1 (just enough) to 2.4 (badly short). */
function shortage(emp: Empire, good: 'food' | 'ore' | 'energy' | 'alloys' | 'consumerGoods' | 'munitions'): number {
  const e = emp.economy;
  if (!e) return 1;
  const spare = e.net[good] / Math.max(3, e.production[good]);
  return clamp(1.35 - spare * 3.2, 0.35, 2.4);
}

const CALLED = Object.fromEntries(SPECIALTY_KINDS.map((k) => [k, [SPECIALTIES[k].name, ...new Set(Object.values(SPECIALTIES[k].localNames ?? {}))].join('|')])) as Record<SpecialtyKind, string>;
const TROUBLES = SPECIALTY_KINDS.flatMap((k) => [SPECIALTIES[k].trouble.name, SPECIALTIES[k].mind?.trouble?.name ?? SPECIALTIES[k].trouble.name]).join('|');
const ANY_NEWS = new RegExp(`( Becomes an?|, Great) (${Object.values(CALLED).join('|')})$|^(${TROUBLES}) on `);
/** Most of what happens to working worlds is news only there, so the Chronicle hears of one at a time. */
function report(ctx: HistoryContext, year: number, p: Planet, title: string, like: RegExp, gap: number, text: string, emp: Empire, causes: Cause[]) {
  if (!ctx.usedTitles.has(title) && !toldLately(ctx, ANY_NEWS, year, 45)) tell(ctx, year, p, title, like, gap, text, emp, causes);
}

interface Scene {
  ctx: HistoryContext; emp: Empire; worlds: Planet[]; ports: Map<string, number>; atWar: boolean;
  /** What an average world of the nation has */
  mean: { food: number; ore: number; energy: number; people: number };
}

/** How well a world suits each task, where 1 is an ordinary candidate, and how much its nation wants it done. */
function appeal({ ctx, emp, worlds, ports, atWar, mean }: Scene, p: Planet): Partial<Record<SpecialtyKind, number>> {
  const s = societyOf(p);
  const c = p.character;
  const has = (e: Empire['ethics'][number]) => (emp.ethics.includes(e) ? 1 : 0);
  const rich = (good: 'food' | 'ore' | 'energy') => p.economy.capacity[good] / Math.max(0.5, mean[good]);
  const large = clamp(p.populationBillions / Math.max(1, mean.people), 0.3, 2.2);
  const near = (ctx.adj.get(p.systemId) ?? []).map((id) => ctx.systemById.get(id)?.empireId).filter((id) => id && id !== emp.id) as string[];
  const threatened = near.some((id) => emp.rivals.includes(id)) ? 2 : near.some((id) => !emp.allies.includes(id)) ? 1 : 0;
  const port = ports.get(p.systemId) ?? 1;
  const feature = (...ids: string[]) => (c?.features.some((id) => ids.includes(id)) ? 1 : 0);
  const loss = (emp.population?.warDead ?? 0) / Math.max(5, emp.population?.total ?? 5);
  const system = ctx.systemById.get(p.systemId)!;
  // Where a company has its head office, the town grows up around what it sells
  const seat = new Set(housesIn(ctx, emp.id).filter((x) => x.seatId === p.systemId).map((x) => x.kind)), firm = (...kinds: CompanyKind[]) => (kinds.some((k) => seat.has(k)) ? 1 : 0);
  const starport = system.stations.some((st) => st.empireId === emp.id && st.type === 'Starport') ? 0.5 : 0;
  return {
    agri: rich('food') * shortage(emp, 'food'),
    mining: rich('ore') * shortage(emp, 'ore') * (0.95 + firm('mining') * 0.35),
    reactor: rich('energy') * shortage(emp, 'energy') * 0.95,
    forge: large * shortage(emp, 'alloys') * (0.7 + p.minerals * 0.05),
    factory: large * shortage(emp, 'consumerGoods') * 0.95,
    shipyard: large * (0.45 + starport + (p.moons.some((m) => m.use === 'shipyard') ? 0.4 : 0) + firm('arms', 'shipping') * 0.3 + has('Militarist') * 0.4 + (atWar ? 0.3 : 0)),
    arsenal: large * shortage(emp, 'munitions') * (0.45 + has('Militarist') * 0.5 + (atWar ? 0.35 : 0) + (1 - (emp.forces?.readiness ?? 1)) * 0.3 + firm('arms') * 0.35),
    fortress: threatened * (0.42 + has('Militarist') * 0.4 + has('Xenophobe') * 0.25 + (atWar ? 0.2 : 0) + (c?.scars?.some((x) => x.kind === 'front') ? 0.25 : 0)) * (p.biome === 'Alpine' || feature('worldRidge', 'hollowWorld') ? 1.4 : 1),
    penal: (100 - p.habitability) / 55 * (0.55 + has('Authoritarian') * 0.8 + (emp.unrest ?? 0) * 0.008 + Math.max(0, (emp.laws?.crime ?? 0.2) - 0.15) * 1.2) * (emp.laws?.level.justice === 2 ? 0.6 : 1) * (large < 0.6 ? 1.3 : 0.6),
    market: port >= 3 || seat.size ? large * (0.45 + Math.max(0, port - 2) * 0.35 + firm('banking', 'goods', 'shipping') * 0.4 + has('Xenophile') * 0.3 + (emp.authority === 'Megacorp' ? 0.6 : 0)) : 0,
    chancery: worlds.length >= 10 ? large * (0.55 + s.education * 0.5 + (emp.authority === 'Imperial' || has('Authoritarian') ? 0.35 : 0)) : 0,
    university: (0.4 + s.education) * (0.9 + (emp.laws?.level.schooling ?? 1) * 0.1) * (0.6 + has('Materialist') * 0.7) * (feature('frozenArchive', 'blackMonolith', 'skyGlyphs', 'buriedMachine') ? 1.5 : 1),
    hospital: (0.35 + s.education * 0.7) * (feature('medicineJungle') ? 2.4 : 1.1) * (1 + has('Egalitarian') * 0.4 + has('Pacifist') * 0.3 + (atWar ? 0.15 : 0) + Math.min(0.3, loss)),
    nexus: large * 1.1,
    shrine: p.faithId ? (0.55 + has('Spiritualist') * 0.9 + (p.isHomeworld ? 0.5 : 0) + pilgrimage(p) * 1.4 + feature('worldTree', 'faceMountains', 'polarCrowns', 'singingDunes', 'whisperWinds') * 0.7) * (emp.stateFaithId && emp.stateFaithId !== p.faithId ? 0.3 : 1) : 0,
    pleasure: (p.habitability / 100) * (0.45 + s.prosperity * 0.7) * (['Ocean', 'Tropical', 'Gaia'].includes(p.biome) ? 1.15 : 0.7) + feature('glowSeas', 'coralLabyrinth', 'thousandFalls') * 0.6,
    garden: (p.biome === 'Gaia' ? 1.2 : 0.6) * (1 + has('Pacifist') * 0.5 + has('Egalitarian') * 0.2) * (large < 0.7 ? 1.2 : 0.5) + (c?.life?.state === 'protected' ? 0.9 : 0),
    memorial: (['Tomb', 'Relic'].includes(p.biome) ? 0.8 : 0.3) + (c?.taken ?? 0) * 0.18 + (c?.scars?.length ?? 0) * 0.35 + (p.ruin ?? 0) * 1.6 + Math.min(1.2, loss * 1.5),
    hive: large >= 1.2 ? large * (0.6 + s.unemployment * 4 + has('Authoritarian') * 0.2) : 0,
    brood: (p.habitability / 100) * 1.35,
  };
}

/** Gives one world a task. */
function dedicate(p: Planet, kind: SpecialtyKind, year: number) {
  p.specialty = { kind, since: year, depth: 1 };
}

function choose(scene: Scene, year: number) {
  const { ctx, emp, worlds } = scene;
  const rng = ctx.worldRng;
  const seat = worlds.filter((p) => p.systemId === emp.capitalSystemId).sort((a, b) => b.populationBillions - a.populationBillions)[0];
  const count = new Map<SpecialtyKind, number>();
  for (const p of worlds) if (p.specialty) count.set(p.specialty.kind, (count.get(p.specialty.kind) ?? 0) + 1);
  let best: { p: Planet; kind: SpecialtyKind; score: number } | undefined;
  for (const p of worlds) {
    // The capital has to be good at everything, and a new colony has to feed itself first
    if (p.specialty || p === seat || year - (p.settledYear ?? 0) < 75 || p.character?.phenomenon) continue;
    const wants = appeal(scene, p);
    for (const kind of SPECIALTY_KINDS) {
      const def = SPECIALTIES[kind];
      const most = mostOf(def, worlds.length), now = count.get(kind) ?? 0;
      if (now >= most || p.populationBillions < def.least || !canBe(kind, p.biome, emp)) continue;
      const score = (wants[kind] ?? 0) * (1 - (now / most) * 0.4) * rng.range(0.75, 1.25);
      if (score > (best?.score ?? 0.6)) best = { p, kind, score };
    }
  }
  if (!best) return;
  const { p, kind } = best;
  const def = SPECIALTIES[kind];
  const mind = emp.authority === 'Gestalt' ? def.mind : undefined;
  dedicate(p, kind, year);
  const text = fill(ctx.phrases.pick(`sp-${kind}${mind ? '-mind' : ''}`, mind?.begin ?? def.begin), p, emp);
  note(p, year, `Became ${article(calls(p))}.`);
  if (def.rare || p.populationBillions >= 6) report(ctx, year, p, `${p.name} Becomes ${article(calls(p))}`, new RegExp(` Becomes an? (${CALLED[kind]})$`), def.rare ? 250 : 450, text, emp, whyWorkOf(ctx, p, emp, kind, year));
}
const article = (name: string) => `${/^[aeio]/i.test(name) ? 'an' : 'a'} ${name}`;

/** What a world of furnaces does to its own sky over the centuries. */
const SOURED: Partial<Record<PlanetBiome, { to: PlanetBiome; water: number }>> = {
  Gaia: { to: 'Continental', water: 0.9 }, Continental: { to: 'Arid', water: 0.45 }, Tropical: { to: 'Savanna', water: 0.6 },
  Savanna: { to: 'Arid', water: 0.6 }, Arid: { to: 'Desert', water: 0.4 }, Alpine: { to: 'Arid', water: 0.6 },
};

function end(p: Planet, year: number, why: string) {
  note(p, year, why);
  p.specialty = undefined;
}

function live(ctx: HistoryContext, p: Planet, emp: Empire, year: number) {
  const rng = ctx.worldRng;
  let s = p.specialty as WorldSpecialty;
  const def = SPECIALTIES[s.kind];
  const name = calls(p);
  const ill = { ...def.trouble, ...(emp.authority === 'Gestalt' && def.mind?.trouble) };
  const seized = p.character?.owner !== undefined && p.character.owner !== emp.id;
  if (!canBe(s.kind, p.biome, emp)) return end(p, year, `It could no longer be ${article(def.name)}.`);
  if (p.populationBillions < Math.min(0.3, def.least)) return end(p, year, `Too few people were left for the work of ${article(name)}.`);
  if (seized) {
    if (s.kind === 'penal') {
      end(p, year, `Occupying forces opened the detention blocks and dissolved the penal administration.`);
      tell(ctx, year, p, `The Prisoners of ${p.name} Go Free`, /^The Prisoners of /, 300, `${emp.name} captured ${p.name} and emptied its detention compounds. With transport scarce, thousands of former inmates and stranded wardens settled around the abandoned camps.`, emp, [given('A change of rulers', latest(ctx, year, 50, (e) => e.systemId === p.systemId && e.category === 'war'))]);
      return;
    }
    if (s.kind === 'chancery' || s.kind === 'memorial') return end(p, year, `Its new rulers had no use for ${article(name)}.`);
    s = p.specialty = { ...s, depth: Math.max(1, s.depth - 1) as WorldSpecialty['depth'], since: s.since };
  }

  if (s.trouble) {
    if (def.trouble.deadly) killPeople(p, p.populationBillions * def.trouble.deadly * rng.range(0.6, 1.3), 'hardship');
    if (year < s.trouble.until) return;
    const lost = rng.chance(s.depth === 1 ? 0.4 : 0.2);
    if (lost) {
      end(p, year, `The ${s.trouble.name.toLowerCase()} ended after ${year - s.trouble.since} years, and so did its time as ${article(name)}.`);
      return;
    }
    note(p, year, `The ${s.trouble.name.toLowerCase()} ended after ${year - s.trouble.since} years.`);
    p.specialty = { kind: s.kind, since: s.since, depth: s.depth };
    return;
  }

  // The older the habit, the harder it breaks
  if (rng.chance(0.006 + s.depth * 0.006)) {
    p.specialty = { ...s, trouble: { name: ill.name, since: year, until: year + rng.pick([25, 50, 50, 75]) } };
    if (def.trouble.unrest) addUnrest(emp, def.trouble.unrest * Math.min(1, 0.3 + p.populationBillions / 25), `${ill.name} on ${p.name}`);
    const dead = def.trouble.deadly ? killPeople(p, p.populationBillions * def.trouble.deadly * rng.range(1, 2), 'hardship') : 0;
    const what = fill(ctx.phrases.pick(`spt-${ill.name}`, ill.begin), p, emp);
    note(p, year, `${ill.name}. ${what}`);
    if (s.depth > 1) report(ctx, year, p, `${ill.name} on ${p.name}`, new RegExp(`^${ill.name} on `), 500, `${what}${dead >= 1 ? ` ${upper(deathToll(dead))} people died.` : ''}`, emp, [given(`${year - s.since} years of narrow economic specialization`, begun(ctx, p, s.since, year))]);
    return;
  }

  // Seams run out, and skies fill up
  if (s.kind === 'mining' && s.depth > 1 && rng.chance(0.03)) {
    if (p.minerals <= 3) {
      end(p, year, 'The last seam was worked out.');
      tell(ctx, year, p, `${p.name} Mined Out`, / Mined Out$/, 400, `The last seam on ${p.name} ran out after ${year - s.since} years. ${emp.name} left the pits open and the machines where they stood. The miners went looking for another planet.`, emp, [given(`${year - s.since} years of digging`, begun(ctx, p, s.since, year))]);
      return;
    }
    p.minerals--;
  }
  const sour = s.kind === 'forge' && s.depth === 3 ? SOURED[p.biome] : undefined;
  if (sour && !p.isHomeworld && rng.chance(0.035)) {
    const was = biomeLabel(p.biome).toLowerCase();
    p.biome = sour.to;
    p.hydrospherePct = Math.round(p.hydrospherePct * sour.water);
    p.temperatureK += 9;
    p.habitability = Math.max(35, p.habitability - 14);
    note(p, year, `Smoke and slag turned the ${was} world into ${article(biomeLabel(p.biome).toLowerCase())} one.`);
    tell(ctx, year, p, `The Choking of ${p.name}`, /^The Choking of /, 400, ctx.phrases.pick('choking', [
      `${year - s.since} years of heavy smelting and cooling-water extraction stripped ${p.name} of its ${was} climate. Atmospheric particulates now require closed-cycle filtration across every settlement of ${emp.name}.`,
      `Foundry cooling intakes drained the last surface basin on ${p.name}. ${emp.name} reclassified the planet's biome and shifted workers into sealed domes.`,
      `Acid fallout and waste heat eliminated seasonal ice cover on ${p.name}. ${emp.name} wrote off the remaining surface agriculture and imported rations from neighboring systems.`,
    ]), emp, [given(`${year - s.since} years of furnaces`, begun(ctx, p, s.since, year))]);
  }

  // A nation with far more than it can use lets some of its worlds go back to a bit of everything
  const glut = s.kind === 'agri' ? 'food' : s.kind === 'mining' ? 'ore' : s.kind === 'reactor' ? 'energy' : undefined;
  if (glut && shortage(emp, glut) <= 0.36 && rng.chance(0.04)) return end(p, year, `${shortNationName(emp.name)} had more ${glut} than it could use, so the people turned to other work.`);

  const age = year - s.since;
  if ((s.depth === 1 && age >= GROWN) || (s.depth === 2 && age >= GREAT && p.populationBillions >= def.least)) {
    if (!rng.chance(0.4)) return;
    p.specialty = { ...s, depth: (s.depth + 1) as WorldSpecialty['depth'] };
    if (s.depth === 2) {
      note(p, year, `Now counted among the great ${name.toLowerCase()}s.`);
      report(ctx, year, p, `${p.name}, Great ${name}`, new RegExp(`, Great (${CALLED[s.kind]})$`), 700, `${fill(def.great, p, emp)} It has been ${article(name.toLowerCase())} for ${age} years.`, emp, [given(`${age} years at the same work`, begun(ctx, p, s.since, year))]);
    }
  }
}

/** Worlds that changed hands or died in the last years simulated have not had time to notice. */
export function endLostSpecialties(ctx: HistoryContext) {
  for (const p of ctx.systems.flatMap((s) => s.planets)) {
    if (!p.specialty) continue;
    const emp = p.colonyEmpireId ? ctx.empireById.get(p.colonyEmpireId) : undefined;
    if (!emp || !isNation(emp) || p.populationBillions <= 0 || !canBe(p.specialty.kind, p.biome, emp)) p.specialty = undefined;
  }
}

export function stepSpecialties(ctx: HistoryContext, year: number) {
  const ports = bestTiers(ctx.lanes.values());
  for (const p of ctx.systems.flatMap((s) => s.planets)) {
    if (!p.specialty) continue;
    const emp = p.colonyEmpireId ? ctx.empireById.get(p.colonyEmpireId) : undefined;
    if (!emp || !isNation(emp) || p.populationBillions <= 0) p.specialty = undefined;
    else live(ctx, p, emp, year);
  }
  for (const emp of ctx.empires) {
    if (!isNation(emp) || emp.status !== 'Active') continue;
    const worlds = worldsOf(ctx, emp);
    const room = specialtyRoom(emp, worlds.length) - worlds.filter((p) => p.specialty).length;
    if (room <= 0) continue;
    const atWar = ctx.wars.some((w) => w.endYear === null && [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].includes(emp.id));
    const average = (of: (w: Planet) => number) => worlds.reduce((n, w) => n + of(w), 0) / worlds.length;
    const mean = { food: average((w) => w.economy.capacity.food), ore: average((w) => w.economy.capacity.ore), energy: average((w) => w.economy.capacity.energy), people: average((w) => w.populationBillions) };
    const scene: Scene = { ctx, emp, worlds, ports, atWar, mean };
    for (let k = 0; k < Math.min(room, 1 + Math.floor(worlds.length / 18)); k++) if (ctx.worldRng.chance(0.55)) choose(scene, year);
  }
}

/** What an attacker would most like to have, and what it would rather go around. */
export const prizeOf = (p: Planet): number => {
  const s = p.specialty;
  if (!s) return 0;
  return s.kind === 'fortress' ? -12 * s.depth : (SPECIALTIES[s.kind].group === 'industry' || s.kind === 'agri' || s.kind === 'market' ? 9 : 4) * s.depth;
};
