import { arrive, flee } from './migrants';
import { strike, type Struck } from './cities';
import { ills } from './finance';
import { reasons } from './causes';
import type { Empire, NationPopulation, Planet, Society, WarRecord, WorkSector, LaneTier } from '../types/galaxy';
import { comfort } from './species';
import { SPECIALTIES } from './specialties';
import { worldEffect } from './features';
import { bestTiers } from './roads';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { biomeLabel, deathToll, shortNationName } from './narrative';
import { hasTech, techEffects } from './technology';
import { isOpen } from './warfare';
import { clamp, percent, round2, round3 } from './util';

/**
 * How people live, work, move, and die.
 *
 * Every world tracks age groups and living conditions. Only adults work or fight, so a world's
 * age balance decides what it can produce and how many crews its nation can raise. Age groups
 * advance once per 25-year epoch: children become adults, and some adults retire.
 */

const SECTORS: WorkSector[] = ['farming', 'extraction', 'industry', 'research', 'services', 'military'];

/** Share of adults in uniform in peacetime, and the adult share of a stable population. */
const PEACE_SERVICE = 0.04;
const TYPICAL_ADULTS = 0.46;

/** The society of a world, or a typical one for worlds from before any of this was tracked. */
export function societyOf(planet: Planet): Society {
  return planet.society ?? {
    children: 0.3, adults: 0.46, elders: 0.24, education: 0.3, prosperity: 0.5, unemployment: 0,
    jobs: { farming: 0, extraction: 0, industry: 0, research: 0, services: 0, military: 0 },
    births: 0, deaths: 0, migration: 0,
  };
}

type Ages = Pick<Society, 'children' | 'adults' | 'elders'>;

function setAges(planet: Planet, s: Society, ages: Ages, extra: Partial<Society> = {}) {
  const total = ages.children + ages.adults + ages.elders || 1;
  planet.society = {
    ...s,
    ...extra,
    children: round3(ages.children / total),
    adults: round3(ages.adults / total),
    elders: round3(ages.elders / total),
  };
}

/** Deaths fall on some ages more than others: war takes adults, hunger and disease the young and old. */
export function killPeople(planet: Planet, billions: number, cause: 'war' | 'hardship'): number {
  const pop = planet.populationBillions;
  const dead = Math.min(billions, pop - 0.05);
  if (dead <= 0) return 0;
  const s = societyOf(planet);
  const weight = cause === 'war' ? { children: 0.6, adults: 1.4, elders: 0.6 } : { children: 1.1, adults: 0.6, elders: 1.7 };
  const sum = s.children * weight.children + s.adults * weight.adults + s.elders * weight.elders;
  const left = (share: number, w: number) => Math.max(share * pop * 0.02, share * pop - (dead * share * w) / sum);
  setAges(
    planet, s,
    { children: left(s.children, weight.children), adults: left(s.adults, weight.adults), elders: left(s.elders, weight.elders) },
    { deaths: round2(s.deaths + dead) }
  );
  planet.populationBillions = round2(pop - dead);
  return dead;
}

/** Moves people between worlds with their species, skills, and mostly working-age households. */
export function movePeople(from: Planet, to: Planet, billions: number): number {
  const moved = Math.min(billions, from.populationBillions * 0.35);
  if (moved < 0.01 || from === to) return 0;
  const [a, b] = [societyOf(from), societyOf(to)];
  const [pa, pb] = [from.populationBillions, to.populationBillions];
  const weight = { children: 1, adults: 1.35, elders: 0.3 };
  const sum = a.children * weight.children + a.adults * weight.adults + a.elders * weight.elders;
  const go = {
    children: (moved * a.children * weight.children) / sum,
    adults: (moved * a.adults * weight.adults) / sum,
    elders: (moved * a.elders * weight.elders) / sum,
  };
  const mixed = (x: number, y: number) => round3((x * moved + y * pb) / (moved + pb));
  setAges(
    from, a,
    { children: a.children * pa - go.children, adults: a.adults * pa - go.adults, elders: a.elders * pa - go.elders },
    { migration: round2(a.migration - moved) }
  );
  setAges(
    to, b,
    { children: b.children * pb + go.children, adults: b.adults * pb + go.adults, elders: b.elders * pb + go.elders },
    { migration: round2(b.migration + moved), education: mixed(a.education, b.education) }
  );
  if (from.demographics) {
    const share = moved / (moved + pb);
    const mix: Record<string, number> = {};
    for (const [id, v] of Object.entries(to.demographics ?? {})) mix[id] = v * (1 - share);
    for (const [id, v] of Object.entries(from.demographics)) mix[id] = (mix[id] ?? 0) + v * share;
    to.demographics = normalizeMix(mix);
  }
  from.populationBillions = round2(pa - moved);
  to.populationBillions = round2(pb + moved);
  return moved;
}

/** Scales shares to sum to 1 and drops communities too small to matter. */
export function normalizeMix(mix: Record<string, number>): Record<string, number> {
  const kept = Object.entries(mix).filter(([, v]) => v >= 0.01).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const total = kept.reduce((s, [, v]) => s + v, 0) || 1;
  return Object.fromEntries(kept.map(([k, v]) => [k, round3(v / total)]));
}

/** How many people a world has room for, before counting the food to feed them. */
function livingSpace(planet: Planet): number {
  const room = 1 + worldEffect(planet, 'housing');
  return planet.biome === 'Ecumenopolis'
    ? Math.max(35, planet.size * 3.8) * room
    : Math.max(2, (planet.habitability / 100) * planet.size * 1.1 * room);
}

// ---------------------------------------------------------------- work

/**
 * Shares a world's workers between sectors and returns how fully each is staffed (0..1).
 * People feed themselves first, then dig, then manufacture, so a shortage of workers
 * empties the factories before the fields.
 */
export function assignWork(planet: Planet, emp: Empire): { farming: number; extraction: number; industry: number } {
  const s = societyOf(planet);
  const pop = Math.max(0.25, planet.populationBillions);
  const service = emp.population?.mobilization ?? PEACE_SERVICE;
  const trade = planet.specialty && SPECIALTIES[planet.specialty.kind];
  const scholars = 0.03 + s.education * 0.09 + (trade?.scholars ?? 0) + (emp.ethics.includes('Materialist') ? 0.03 : 0);

  // Skilled, well-kept workers do more; a typical society does one person's work per person
  const skill = 0.82 + s.education * 0.36;
  const drive = 0.85 + s.prosperity * 0.3;
  const civilians = 1 - service - scholars;
  const labour = pop * (s.adults / TYPICAL_ADULTS) * (civilians / 0.9) * skill * drive;

  // Thinking machines take over some of the work, which is only good news where people are scarce
  const posts = Math.max(4, planet.size * 0.68) * (hasTech(emp, 'syntheticMinds') ? 0.88 : 1) * (hasTech(emp, 'autonomousFoundries') ? 0.93 : 1);
  const want = trade?.work ?? { farming: 1, extraction: 1, industry: 1 };
  const need = { farming: posts * 0.25 * want.farming, extraction: posts * 0.3 * want.extraction, industry: posts * 0.45 * want.industry };
  let left = labour;
  const fill = { farming: 0, extraction: 0, industry: 0 };
  for (const k of ['farming', 'extraction', 'industry'] as const) {
    const used = Math.min(left, need[k]);
    fill[k] = used / need[k];
    left -= used;
  }
  // City-worlds live on finance, culture, and government far more than farms do
  const services = Math.min(left, labour * (planet.biome === 'Ecumenopolis' ? 0.55 + s.prosperity * 0.32 : 0.17 + s.prosperity * 0.24));
  const idle = left - services;
  const share = (n: number) => round3((n / Math.max(0.01, labour)) * civilians);
  planet.society = {
    ...s,
    jobs: {
      farming: share(need.farming * fill.farming),
      extraction: share(need.extraction * fill.extraction),
      industry: share(need.industry * fill.industry),
      research: round3(scholars),
      services: share(services),
      military: round3(service),
    },
    unemployment: share(idle),
  };
  // Machines and habit keep a little going even on a world with almost nobody on it
  const output = (f: number) => 0.3 + 0.7 * f;
  return { farming: output(fill.farming), extraction: output(fill.extraction), industry: output(fill.industry) };
}

// ---------------------------------------------------------------- birth, age, death

export interface GrowthTraits { longLived: boolean; prolific: boolean; machine: boolean; comfort?: number }

/**
 * One generation passes. Families shrink as people grow richer, better educated, and more
 * crowded, so frontiers boom while old core worlds age and slowly empty.
 */
export function growPopulation(planet: Planet, emp: Empire, foodCap: number, goodsRatio: number, traits: GrowthTraits) {
  const s = societyOf(planet);
  const pop = planet.populationBillions;
  const fx = techEffects(emp);
  const space = Math.max(0.5, Math.min(livingSpace(planet) * (traits.comfort ?? 1) * (1 + fx.housing), foodCap));
  const crowding = pop / space;

  const gestalt = emp.authority === 'Gestalt';
  const wellbeing =
    (gestalt ? 0.56 : clamp(goodsRatio, 0, 1.1) * 0.56) +
    (emp.ethics.includes('Egalitarian') ? 0.08 : 0) +
    Math.min(0.14, emp.techLevel * 0.006) +
    fx.prosperity +
    worldEffect(planet, 'prosperity') +
    0.1 -
    (emp.economy?.fiscalHealth === 'Deficit' ? 0.12 : emp.economy?.fiscalHealth === 'Strained' ? 0.05 : 0) -
    Math.max(0, (emp.population?.mobilization ?? 0) - PEACE_SERVICE) * 1.5 -
    Math.max(0, crowding - 0.85) * 0.4 -
    s.unemployment * 0.9 -
    (emp.unrest ?? 0) * 0.004 -
    Math.max(0, s.elders - 0.3) * 0.5;
  const prosperity = round3(s.prosperity + (clamp(wellbeing) - s.prosperity) * 0.45);
  const schooling = clamp(
    0.2 + prosperity * 0.35 + Math.min(0.3, emp.techLevel * 0.012) + (emp.ethics.includes('Materialist') ? 0.08 : 0) + fx.education + (emp.laws?.fx?.education ?? 0)
  );
  const education = round3(s.education + (schooling - s.education) * 0.35);

  // Fertility equal to the retirement rate holds a population steady
  const retire = traits.machine ? 0.3 : traits.longLived ? 0.38 : 0.55;
  // Medicine lengthens old age, so advanced nations carry more elders for each worker
  const care = Math.min(0.24, emp.techLevel * 0.0065) + fx.care - Math.max(0, 0.6 - prosperity) * 0.4;
  const elderDeaths = clamp((traits.machine ? 0.7 : traits.longLived ? 0.78 : 0.97) - care, 0.3, 0.98);
  const restraint = gestalt || traits.machine ? 0.15 : (education + prosperity) * 0.38;
  const room = Math.max(-0.35, 1 - crowding);
  const fertility =
    retire * (0.94 + room * 3.1 * (1 - restraint) * (traits.prolific ? 1.2 : 1)) * (emp.population?.natalism ?? 1) * (1 + fx.growth + (emp.landmarks?.care ?? 0));

  const [c, a, e] = [s.children * pop, s.adults * pop, s.elders * pop];
  const births = a * Math.max(0.1, fertility);
  const deaths = c * 0.03 + e * elderDeaths;
  const next = { children: births, adults: c * 0.97 + a * (1 - retire), elders: a * retire + e * (1 - elderDeaths) };
  const total = next.children + next.adults + next.elders;
  setAges(planet, s, next, {
    education,
    prosperity,
    births: round2(births),
    deaths: round2(deaths + Math.max(0, total - foodCap)),
    migration: 0,
  });
  planet.populationBillions = round2(Math.min(total, foodCap));
}

// ---------------------------------------------------------------- nations

/** Adds up a nation's people. Reserves, war dead, and policy carry over from its last summary. */
export function summarizePopulation(emp: Empire, worlds: Planet[]): NationPopulation {
  const prev = emp.population;
  const jobs = { farming: 0, extraction: 0, industry: 0, research: 0, services: 0, military: 0 };
  let [total, children, adults, elders, education, prosperity, idle, births, deaths, migration] = Array(10).fill(0) as number[];
  for (const p of worlds) {
    const s = societyOf(p);
    const n = p.populationBillions;
    total += n;
    children += s.children * n;
    adults += s.adults * n;
    elders += s.elders * n;
    education += s.education * n;
    prosperity += s.prosperity * n;
    idle += s.unemployment * s.adults * n;
    births += s.births;
    deaths += s.deaths;
    migration += s.migration;
    for (const k of SECTORS) jobs[k] += s.jobs[k] * s.adults * n;
  }
  const of = (n: number, d = total) => round3(n / Math.max(0.001, d));
  const mobilization = prev?.mobilization ?? PEACE_SERVICE;
  const reserves = prev?.reserves ?? 1;
  for (const k of SECTORS) jobs[k] = of(jobs[k], adults);
  return {
    total: round2(total), children: of(children), adults: of(adults), elders: of(elders),
    education: of(education), prosperity: of(prosperity), unemployment: of(idle, adults), jobs,
    births: round2(births), deaths: round2(deaths), migration: round2(migration),
    mobilization, reserves, natalism: prev?.natalism ?? 1,
    inService: round3(adults * mobilization * reserves),
    warDead: prev?.warDead ?? 0,
    marks: prev?.marks ?? [],
  };
}

/** Population a nation can draw crews from, on the scale of a typical society at peace. */
export function crewBase(emp: Empire, totalPop: number): number {
  const p = emp.population;
  if (!p) return totalPop;
  return totalPop * (p.adults / TYPICAL_ADULTS) * (p.mobilization / PEACE_SERVICE) * p.reserves;
}

/** Well-taught crews fight better; a nation down to its last reserves sends whoever is left. */
export function crewQuality(emp: Empire): number {
  const p = emp.population;
  return p ? 0.88 + p.education * 0.24 - Math.max(0, 0.6 - p.reserves) * 0.3 : 1;
}

/** Crews lost in battle come out of the adult population that raised them. */
export function loseCrews(ctx: HistoryContext, emp: Empire, share: number, war?: WarRecord) {
  const p = emp.population;
  if (!p || emp.crisisId) return;
  // Ships are crewed by about a third of those who serve. Soldiers are mourned where they fall
  const lost = p.inService * share * 0.35;
  const worlds = worldsOf(ctx, emp);
  const pop = worlds.reduce((n, w) => n + w.populationBillions, 0);
  if (pop <= 0) return;
  let dead = 0;
  for (const w of worlds) dead += killPeople(w, (lost * w.populationBillions) / pop, 'war');
  emp.population = {
    ...p, warDead: round2(p.warDead + dead), reserves: round3(Math.max(0.15, p.reserves * (1 - share * 0.5))),
  };
  if (war) war.deathsBillions = round2((war.deathsBillions ?? 0) + dead);
}

/** An invaded world loses people to the fighting, and more to the roads. */
export function sackWorlds(ctx: HistoryContext, worlds: Planet[], victim: Empire, war: WarRecord, by: Empire, year: number, ruinous: (p: Planet) => number = () => 0.3): Struck[] {
  const { rng } = ctx;
  const burned: Struck[] = [];
  const havens = worldsOf(ctx, victim).filter((w) => !worlds.includes(w));
  for (const w of worlds) {
    war.deathsBillions = round2(
      (war.deathsBillions ?? 0) + killPeople(w, w.populationBillions * rng.range(0.03, 0.12), 'war')
    );
    flee(ctx, w, victim, year);
    if (havens.length > 0) movePeople(w, rng.pick(havens), w.populationBillions * rng.range(0.05, 0.2));
    const hit = strike(ctx, w, year, 'sacked', ruinous(w), { by: by.id });
    if (hit) burned.push(hit);
  }
  return burned;
}

export function worldsOf(ctx: HistoryContext, emp: Empire): Planet[] {
  const out: Planet[] = [];
  for (const id of ctx.empireSystems.get(emp.id) ?? []) {
    for (const p of ctx.systemById.get(id)!.planets) {
      if (p.colonyEmpireId === emp.id && p.populationBillions > 0) out.push(p);
    }
  }
  return out;
}

const pressure = (p: Planet) => p.populationBillions / livingSpace(p);

/** Settlers for a new world leave the most crowded old one. */
export function sendSettlers(ctx: HistoryContext, emp: Empire, to: Planet, billions: number) {
  const own = worldsOf(ctx, emp).filter((p) => p !== to);
  const push = own.map((p) => p.populationBillions * pressure(p));
  const source = own[push.indexOf(Math.max(...push))];
  if (source) movePeople(source, to, Math.min(billions, source.populationBillions * 0.12));
  // The first landing always leaves someone behind, however small the nation that sent it
  to.populationBillions = Math.max(0.1, to.populationBillions);
}

/** People move toward space, work, and safety; nations call up crews and feel the strain. */
export function stepPopulation(ctx: HistoryContext, year: number) {
  const nations = ctx.empires.filter(isNation);
  const ports = bestTiers(ctx.lanes.values());
  const worlds = new Map(nations.map((e) => [e.id, worldsOf(ctx, e)]));

  for (const emp of nations) {
    const p = emp.population;
    if (!p) continue;
    const wars = ctx.wars.filter(
      (w) => isOpen(w) && [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].includes(emp.id)
    );
    const losing = wars.some((w) => (w.defenderId === emp.id ? w.score > 30 : w.aggressorId === emp.id && w.score < -30));
    const target =
      (emp.ethics.includes('Militarist') ? 0.052 : emp.ethics.includes('Pacifist') ? 0.03 : PEACE_SERVICE) *
      (losing ? 2.3 : wars.length > 0 ? 1.7 : 1);
    // States with room to spare or cradles to fill reward large families
    const aging = p.elders > 0.33 || p.reserves < 0.5;
    emp.population = {
      ...p,
      mobilization: round3(p.mobilization + (target - p.mobilization) * 0.7),
      reserves: round3(Math.min(1, p.reserves + 0.28)),
      natalism: aging && emp.authority !== 'Democratic' ? 1.12 : aging ? 1.06 : 1,
    };

    if (emp.authority !== 'Gestalt') {
      addUnrest(emp, clamp((0.5 - p.prosperity) * 9, -1, 3), 'Poverty');
      addUnrest(emp, Math.min(3, Math.max(0, p.unemployment - 0.08) * 14), 'Too few jobs');
      // Many young adults, few posts for them
      if (p.children > 0.36 && p.unemployment > 0.06) addUnrest(emp, 1.5, 'Too few jobs');
    }
    resettle(worlds.get(emp.id)!, ports);
  }
  emigrate(ctx, nations, worlds, year);
  for (const emp of nations) if (emp.population) markMilestones(ctx, emp, worlds.get(emp.id)!, year);
}

/** Inside a nation, families leave crowded worlds for emptier ones. */
function resettle(worlds: Planet[], ports: Map<string, LaneTier>) {
  if (worlds.length < 2) return;
  // Work gathers where the ships stop, so people put up with more crowding on a main road
  const crowding = (p: Planet) => pressure(p) - 0.07 * ((ports.get(p.systemId) ?? 1) - 1);
  const crowded = new Map(worlds.map((p) => [p, crowding(p)]));
  const byPressure = [...worlds].sort((a, b) => crowded.get(b)! - crowded.get(a)!);
  const routes = Math.min(6, Math.ceil(worlds.length / 6));
  for (let i = 0; i < routes && i < byPressure.length - 1 - i; i++) {
    const [from, to] = [byPressure[i], byPressure[byPressure.length - 1 - i]];
    const gap = crowding(from) - crowding(to);
    if (gap < 0.2) break;
    movePeople(from, to, Math.min(from.populationBillions * 0.1 * gap, livingSpace(to) * 0.12));
  }
}

/** Between nations, people leave hardship for wherever will have them. */
function emigrate(ctx: HistoryContext, nations: Empire[], worlds: Map<string, Planet[]>, year: number) {
  const { rng } = ctx;
  const appeal = (e: Empire) => (e.population?.prosperity ?? 0.5) - (e.laws?.level.labor === 0 ? 0.12 : 0) - Math.max(0, (e.laws?.crime ?? 0.2) - 0.3) * 0.25 - (e.unrest ?? 0) * 0.012 - (e.population?.unemployment ?? 0);
  const closed = (e: Empire) => e.ethics.includes('Xenophobe') || e.authority === 'Gestalt';
  // People go where a cousin already has a spare room
  const kin = new Map<string, number>();
  for (const c of ctx.communities) if (c.until === undefined) {
    const host = ctx.systemById.get(c.systemId)?.planets.find((p) => p.id === c.planetId)?.colonyEmpireId;
    if (host) kin.set(`${c.from}|${host}`, (kin.get(`${c.from}|${host}`) ?? 0) + c.people);
  }
  for (const from of nations) {
    if (from.authority === 'Gestalt' || !from.population) continue;
    const homes = worlds.get(from.id)!;
    if (homes.length === 0) continue;
    let best: Empire | null = null;
    let pull = 0.04;
    for (const to of nations) {
      if (to === from || closed(to) || !to.population || worlds.get(to.id)!.length === 0) continue;
      const opinion = from.relations?.[to.id]?.opinion;
      if (opinion === undefined || opinion < -10) continue;
      const gain = appeal(to) - appeal(from) + (to.ethics.includes('Xenophile') ? 0.05 : 0) + ((to.laws?.level.citizenship ?? 1) - 1) * 0.03 + (to.federationId && to.federationId === from.federationId ? 0.04 : 0) + Math.min(0.03, (kin.get(`${from.id}|${to.id}`) ?? 0) * 0.02) + Math.min(0.02, (to.commerce ?? 0) * 0.5);
      if (gain > pull) [best, pull] = [to, gain];
    }
    if (!best) continue;
    const taken = [...worlds.get(best.id)!].sort((a, b) => pressure(a) - pressure(b)).slice(0, 4);
    const leaving = Math.min(from.population.total * Math.min(0.06, pull * 0.16), best.population!.total * 0.1);
    let moved = 0;
    const why = (from.population.unemployment > 0.08 ? 'work' : (from.unrest ?? 0) > 12 || from.population.prosperity < 0.4 ? 'hardship' : 'work') as 'work' | 'hardship';
    for (let i = 0; i < 4; i++) {
      const to = rng.pick(taken), n = movePeople(rng.pick(homes), to, leaving / 4);
      moved += n;
      arrive(ctx, from, to, n, why, year);
    }
    if (moved >= 4 && moved > from.population.total * 0.022 && !recently(ctx, 'Exodus', year, 125) && mark(from, `exodus-${Math.floor(year / 1500)}`)) {
      const [f, t] = [shortNationName(from.name), shortNationName(best.name)];
      pushEvent(ctx, year, 'population', `The ${f} Exodus`,
        ctx.phrases.pick('exodus', [
          `${deathToll(moved)} people left ${from.name} for ${best.name} within a generation. Whole districts of ${f} stood empty.`.replace(/^h/, 'H'),
          `Teachers and shipwrights led the way out of ${f}. ${deathToll(moved)} people followed them to ${best.name}, which was glad to have them.`.replace('. h', '. H'),
          `Work was scarce in ${f} and plentiful in ${t}. The transports ran full in one direction for twenty-five years and carried ${deathToll(moved)} people.`,
          `Higher wages and open labor contracts in ${t} drew ${deathToll(moved)} emigrants out of ${f} over a single generation.`,
          `${from.name} imposed exit tariffs and passenger quotas, but ${deathToll(moved)} citizens still emigrated to ${best.name}.`,
        ]),
        {
          empireId: from.id, secondaryEmpireId: best.id, systemId: from.capitalSystemId,
          causes: reasons(
            from.population.unemployment > 0.08 && { text: `${percent(from.population.unemployment)} of adults without work in ${f}` },
            best.population!.prosperity > from.population.prosperity + 0.05 && { text: `Better living in ${t}` },
            ills(from, 2),
          ),
        });
    }
  }
}

const recently = (ctx: HistoryContext, word: string, year: number, span: number) =>
  ctx.events.some((e) => e.category === 'population' && e.title.includes(word) && year - e.year < span);

/** Records that a turning point was reached; false if it had been already. */
function mark(emp: Empire, id: string): boolean {
  const p = emp.population!;
  if (p.marks.includes(id)) return false;
  emp.population = { ...p, marks: [...p.marks, id] };
  return true;
}

function markMilestones(ctx: HistoryContext, emp: Empire, worlds: Planet[], year: number) {
  const p = emp.population!;
  const at = { empireId: emp.id, systemId: emp.capitalSystemId };
  const n = shortNationName(emp.name);
  if (p.total < 15) return;
  if (p.reserves < 0.55 && p.warDead > p.total * 0.012 && mark(emp, `lost-${Math.floor(year / 300)}`)) {
    pushEvent(ctx, year, 'population', `The Lost Generation of ${n}`,
      ctx.phrases.pick('lost', [
        `War had now killed ${deathToll(p.warDead)} citizens of ${emp.name}. Shipyards launched hulls with nobody to crew them.`,
        `${emp.name} twice lowered its conscription age as fleet casualties mounted, stripping technical schools of students.`,
        `Barely ${Math.max(2, Math.round(p.reserves * 10))} in 10 reservists of ${n} remained fit for deployment; the rest were dead or invalided out.`,
      ]), { ...at, causes: ctx.wars.filter((w) => year - (w.endYear ?? year) <= 100 && [w.aggressorId, w.defenderId].includes(emp.id)).slice(-3).map((w) => ({ text: `Losses in ${w.name.replace(/^The /, 'the ')}`, event: ctx.events.find((e) => e.warId === w.id)?.id })) });
  }
  if (p.elders > 0.35 && !recently(ctx, 'Graying', year, 100) && emp.authority !== 'Gestalt' && mark(emp, 'aging')) {
    pushEvent(ctx, year, 'population', `The Graying of ${n}`,
      ctx.phrases.pick('aging', [
        `More than one in three citizens of ${emp.name} were now past working age. Factories closed for want of hands, and the fleet competed with hospitals for recruits.`,
        `${emp.name} converted its thousandth school into a home for the elderly. Cities offered land to anyone who would raise a child on it.`,
        `Long peace and small families had made ${n} comfortable and old. For the first time its workers were outnumbered by those they supported.`,
      ]), { ...at, causes: reasons({ text: 'Small families and long lives' }, p.education > 0.6 && { text: 'Parents who studied longer and had children later' }, p.warDead > p.total * 0.03 && { text: 'Generations lost in war' }) });
  }
  if (p.total >= 1000 && !ctx.empires.some((e) => e.population?.marks.includes('trillion')) && mark(emp, 'trillion')) {
    pushEvent(ctx, year, 'population', `The Trillionth Citizen`,
      `Census keepers in ${emp.name} registered the birth of its trillionth living citizen. No nation had ever counted so many.`, { ...at, causes: [{ text: `${worlds.length} settled worlds with food enough for all of them` }] });
  }
  if (p.education > 0.72 && !ctx.empires.some((e) => e.population?.marks.includes('learned')) && mark(emp, 'learned')) {
    pushEvent(ctx, year, 'population', `The Learned Age of ${n}`,
      `${emp.name} became the first nation where most adults had studied past the age of thirty. Its laboratories and its fleet both felt the difference.`, { ...at, causes: [{ text: 'Generations of money spent on schools' }] });
  }
  // One frontier boom per nation, told from the world that led it
  const boom = worlds.find((w) => !w.isHomeworld && w.society && w.society.children > 0.42 && w.populationBillions >= 5);
  if (boom && !recently(ctx, 'Cradle', year, 200) && mark(emp, 'boom')) {
    pushEvent(ctx, year, 'population', `The Cradle Years of ${boom.name}`,
      ctx.phrases.pick('boom', [
        `Nearly half the people of ${boom.name} were children. Settlers on this ${biomeLabel(boom.biome).toLowerCase()} world of ${emp.name} had land to fill and large families to fill it.`,
        `Birth rates on ${boom.name} outstripped municipal construction. Within a generation the colony of ${emp.name} exhausted its original water grid and housing allocations.`,
      ]), { ...at, systemId: boom.systemId, causes: [{ text: `A young colony, settled in Year ${boom.settledYear ?? emp.foundedYear}`, event: ctx.events.find((e) => e.category === 'colonization' && e.systemId === boom.systemId && e.empireId === emp.id)?.id }, { text: 'Room and work for large families' }] });
  }
}

/** Growth traits of whichever people make up most of a world. */
export function growthTraits(ctx: Pick<HistoryContext, 'species'>) {
  const byId = new Map(ctx.species.map((s) => [s.id, s]));
  return (planet: Planet, emp: Empire): GrowthTraits => {
    const top = Object.entries(planet.demographics ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? emp.speciesId;
    const sp = byId.get(top);
    return {
      longLived: (sp?.traits.includes('Long-Lived') ?? false) || hasTech(emp, 'mindUpload'),
      prolific: sp?.traits.includes('Adaptive') || sp?.traits.includes('Hive-Minded') || false,
      machine: sp?.archetype === 'Machine',
      comfort: comfort(sp, planet.biome),
    };
  };
}

