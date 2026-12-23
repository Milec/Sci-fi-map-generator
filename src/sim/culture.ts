import type { Empire, Faith, Planet, PlanetBiome, Species, SpeciesTrait, StarSystem } from '../types/galaxy';
import type { HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { rulerHas } from './leaders';
import { biomeLabel } from './narrative';
import { generateSyllableName } from './prng';

const FAITH_COLORS = ['#fbbf24', '#a78bfa', '#34d399', '#f472b6', '#60a5fa', '#fb923c', '#2dd4bf', '#e879f9', '#a3e635', '#f87171', '#22d3ee', '#c084fc'];
const MAX_FAITHS = 12;
const MAX_SPECIES = 48;
/** Years a colony must stand before its people can become a species of their own */
const DRIFT_YEARS = 700;

const RELIGIONS = [
  ['Church of the', ['Open Sky', 'First Light', 'Quiet Star', 'Returning Tide', 'Unbroken Circle']],
  ['Children of', ['the Lanes', 'the Deep Dark', 'the Seventh Dawn', 'the Hollow Sun']],
  ['Way of', ['Ash', 'the Long Orbit', 'Still Water', 'the Lantern']],
] as const;
const IDEOLOGIES = ['Universalism', 'Mutualism', 'Ascensionism', 'Continuity', 'Perfectionism', 'Terminalism', 'Solidarism', 'Restorationism'];

const TENETS = {
  Religion: [
    'Every star is a thought in one mind, and to travel is to be thought about.',
    'The dead are not gone; they are only very far away.',
    'What the precursors began, the faithful must finish.',
    'Silence between the stars is a voice that has not been answered yet.',
    'No world may be owned, only looked after.',
  ],
  Ideology: [
    'Borders are a childhood illness that civilizations should outgrow.',
    'A mind that can be improved must be improved.',
    'Nothing built by anyone should ever be allowed to be lost.',
    'Every citizen owes the next generation a better machine than the last.',
    'Those who do the work should hold the keys.',
  ],
};

const DRIFT_NAMES: Partial<Record<PlanetBiome, string>> = {
  Desert: 'Dune', Arid: 'Salt', Savanna: 'Plains', Ocean: 'Tidal', Continental: 'Lowland', Tropical: 'Canopy',
  Arctic: 'Frost', Alpine: 'Highland', Tundra: 'Pale', Gaia: 'Garden', Tomb: 'Ash', Relic: 'Vault', Ecumenopolis: 'Hive-City',
};
const DRIFT_TRAITS: SpeciesTrait[] = ['Adaptive', 'Industrious', 'Intelligent', 'Nomadic', 'Resilient', 'Voidborn', 'Long-Lived'];

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Scales shares to sum to 1 and drops communities too small to matter. */
function normalize(mix: Record<string, number>): Record<string, number> {
  const kept = Object.entries(mix).filter(([, v]) => v >= 0.01).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const total = kept.reduce((s, [, v]) => s + v, 0) || 1;
  return Object.fromEntries(kept.map(([k, v]) => [k, round3(v / total)]));
}

export function dominantSpecies(planet: Planet): string | null {
  const top = Object.entries(planet.demographics ?? {}).sort((a, b) => b[1] - a[1])[0];
  return top?.[0] ?? null;
}

/** Population of each species and each faith across a nation, in billions. */
export function nationCulture(systems: StarSystem[], empireId: string) {
  const species = new Map<string, number>();
  const faiths = new Map<string, number>();
  let total = 0;
  for (const s of systems) {
    for (const p of s.planets) {
      if (p.colonyEmpireId !== empireId || p.populationBillions <= 0) continue;
      total += p.populationBillions;
      for (const [id, share] of Object.entries(p.demographics ?? {})) {
        species.set(id, (species.get(id) ?? 0) + share * p.populationBillions);
      }
      if (p.faithId) faiths.set(p.faithId, (faiths.get(p.faithId) ?? 0) + p.populationBillions);
    }
  }
  return { species, faiths, total };
}

interface Colony { planet: Planet; system: StarSystem; empire: Empire }

export function stepCulture(ctx: HistoryContext, year: number) {
  const colonies: Colony[] = [];
  const byEmpire = new Map<string, Colony[]>();
  for (const system of ctx.systems) {
    for (const planet of system.planets) {
      if (!planet.colonyEmpireId) continue;
      const empire = ctx.empireById.get(planet.colonyEmpireId);
      if (!empire || empire.crisisId || empire.status === 'Extinct') continue;
      planet.settledYear ??= year;
      planet.demographics ??=
        planet.nativeSpeciesId && planet.nativeSpeciesId !== empire.speciesId
          ? { [planet.nativeSpeciesId]: 0.85, [empire.speciesId]: 0.15 }
          : { [empire.speciesId]: 1 };
      const c = { planet, system, empire };
      colonies.push(c);
      byEmpire.set(empire.id, [...(byEmpire.get(empire.id) ?? []), c]);
    }
  }
  if (colonies.length === 0) return;
  migrate(ctx, byEmpire);
  driftSpecies(ctx, colonies, year);
  foundFaiths(ctx, byEmpire, year);
  spreadFaiths(ctx, colonies);
  weighFaiths(ctx, byEmpire, year);
  weighRule(ctx, byEmpire);
}

/** People move inside their own nation, and across borders that are open to them. */
function migrate(ctx: HistoryContext, byEmpire: Map<string, Colony[]>) {
  const { rng } = ctx;
  const mix = (from: Planet, to: Planet, share: number) => {
    const next: Record<string, number> = {};
    for (const [id, v] of Object.entries(to.demographics ?? {})) next[id] = v * (1 - share);
    for (const [id, v] of Object.entries(from.demographics ?? {})) next[id] = (next[id] ?? 0) + v * share;
    to.demographics = normalize(next);
  };
  for (const [id, home] of byEmpire) {
    const emp = ctx.empireById.get(id)!;
    if (!isNation(emp)) continue;
    const closed = emp.ethics.includes('Xenophobe') || emp.authority === 'Gestalt';
    if (home.length >= 2) mix(rng.pick(home).planet, rng.pick(home).planet, closed ? 0.02 : 0.06);
    if (closed) continue;
    for (const [oid, away] of byEmpire) {
      if (oid === id) continue;
      const other = ctx.empireById.get(oid)!;
      if (!isNation(other) || other.authority === 'Gestalt') continue;
      const opinion = emp.relations?.[oid]?.opinion ?? -100;
      if (opinion < 15) continue;
      if (rng.chance(emp.ethics.includes('Xenophile') ? 0.5 : 0.25)) {
        mix(rng.pick(away).planet, rng.pick(home).planet, rng.range(0.03, 0.12));
      }
    }
  }
}

/** Long isolation on an unfamiliar world turns colonists into something new. */
function driftSpecies(ctx: HistoryContext, colonies: Colony[], year: number) {
  const { rng } = ctx;
  if (ctx.species.length >= MAX_SPECIES) return;
  for (const { planet, system, empire } of colonies) {
    if (planet.isHomeworld || year - planet.settledYear! < DRIFT_YEARS || planet.populationBillions < 1) continue;
    if (!rng.chance(0.004)) continue;
    const parentId = dominantSpecies(planet);
    const parent = ctx.species.find((s) => s.id === parentId);
    if (!parent || parent.parentSpeciesId || planet.demographics![parent.id] < 0.7) continue;
    const homeBiome = ctx.systemById.get(parent.homeSystemId)?.planets.find((p) => p.id === parent.homeworldPlanetId)?.biome;
    const name = `${DRIFT_NAMES[planet.biome] ?? 'Far'} ${parent.name}`;
    if (homeBiome === planet.biome || ctx.species.some((s) => s.name === name)) continue;
    if (ctx.species.filter((s) => s.parentSpeciesId === parent.id).length >= 2) continue;

    const trait = rng.pick(DRIFT_TRAITS.filter((t) => !parent.traits.includes(t)));
    const child: Species = {
      id: `sp-${ctx.species.length}`,
      name,
      archetype: parent.archetype,
      homeworldPlanetId: planet.id,
      homeSystemId: system.id,
      traits: [parent.traits[0], trait],
      ethics: [...parent.ethics],
      emergedYear: year,
      ftlYear: year,
      parentSpeciesId: parent.id,
    };
    ctx.species.push(child);
    const share = planet.demographics![parent.id];
    delete planet.demographics![parent.id];
    planet.demographics = normalize({ ...planet.demographics, [child.id]: share });
    pushEvent(
      ctx,
      year,
      'culture',
      `A New People: The ${name}`,
      ctx.phrases.pick('drift', [
        `After ${year - planet.settledYear!} years on the ${biomeLabel(planet.biome).toLowerCase()} world of ${planet.name}, its settlers could no longer have children with their ${parent.name} cousins. They took a name of their own.`,
        `Physicians on ${planet.name} had stopped using ${parent.name} medicine generations ago. This year the ${name} were recognized as a separate species, ${trait.toLowerCase()} in ways their ancestors never were.`,
        `The founders of ${planet.name} were ${parent.name}. Their descendants, shaped by ${year - planet.settledYear!} years of a different sky, are not.`,
      ]),
      { systemId: system.id, empireId: empire.id, quadrantId: system.quadrantId }
    );
    return;
  }
}

function addFaith(ctx: HistoryContext, at: Colony, year: number, kind: Faith['kind'], name: string, parent?: Faith): Faith {
  const faith: Faith = {
    id: `faith-${ctx.faiths.length}`,
    name,
    kind,
    tenet: ctx.rng.pick(TENETS[kind]),
    color: FAITH_COLORS[ctx.faiths.length % FAITH_COLORS.length],
    founderEmpireId: at.empire.id,
    originSystemId: at.system.id,
    foundedYear: year,
    parentFaithId: parent?.id,
  };
  ctx.faiths.push(faith);
  at.planet.faithId = faith.id;
  return faith;
}

function foundFaiths(ctx: HistoryContext, byEmpire: Map<string, Colony[]>, year: number) {
  const { rng } = ctx;
  if (ctx.faiths.length >= MAX_FAITHS || year < 75) return;
  const hosts = [...byEmpire.entries()].filter(([id]) => {
    const e = ctx.empireById.get(id)!;
    return isNation(e) && e.authority !== 'Gestalt';
  });
  if (hosts.length === 0) return;

  if (rng.chance(ctx.faiths.length < 3 ? 0.2 : 0.035)) {
    const [id, homes] = rng.pick(hosts);
    const emp = ctx.empireById.get(id)!;
    const kind = rng.chance(emp.ethics.includes('Spiritualist') ? 0.9 : emp.ethics.includes('Materialist') ? 0.2 : 0.5)
      ? 'Religion' as const : 'Ideology' as const;
    let name: string;
    if (kind === 'Religion') {
      const [head, tails] = rng.pick(RELIGIONS);
      name = `${head} ${rng.pick(tails)}`;
    } else name = `${generateSyllableName(rng)} ${rng.pick(IDEOLOGIES)}`;
    if (ctx.faiths.some((f) => f.name === name)) return;
    const at = rng.pick(homes);
    const faith = addFaith(ctx, at, year, kind, name);
    pushEvent(
      ctx,
      year,
      'culture',
      `Founding of ${kind === 'Religion' ? 'the ' : ''}${name}`,
      `${kind === 'Religion' ? 'A new religion' : 'A new political creed'} began on ${at.planet.name}, in the territory of ${emp.name}. Its first teaching: “${faith.tenet}”`,
      { systemId: at.system.id, empireId: emp.id, quadrantId: at.system.quadrantId }
    );
    return;
  }

  // A faith that spans several nations sooner or later argues with itself
  const parent = ctx.faiths.find((f) => {
    if (f.parentFaithId || ctx.faiths.some((x) => x.parentFaithId === f.id) || year - f.foundedYear < 400) return false;
    return hosts.filter(([, cs]) => cs.some((c) => c.planet.faithId === f.id)).length >= 3;
  });
  if (parent && rng.chance(0.05)) {
    const at = rng.pick(hosts.flatMap(([, cs]) => cs).filter((c) => c.planet.faithId === parent.id));
    const name = `Reformed ${parent.name}`;
    addFaith(ctx, at, year, parent.kind, name, parent);
    pushEvent(
      ctx,
      year,
      'culture',
      `The ${parent.name} Divides`,
      `Teachers on ${at.planet.name} broke with the rest of the ${parent.name} over the meaning of its oldest text. Their followers call themselves the ${name}, and each side calls the other a mistake.`,
      { systemId: at.system.id, empireId: at.empire.id, quadrantId: at.system.quadrantId }
    );
  }
}

function spreadFaiths(ctx: HistoryContext, colonies: Colony[]) {
  const { rng } = ctx;
  const bySystem = new Map<string, Colony[]>();
  for (const c of colonies) bySystem.set(c.system.id, [...(bySystem.get(c.system.id) ?? []), c]);
  const changes: [Planet, string][] = [];
  for (const c of colonies) {
    if (c.empire.authority === 'Gestalt') {
      // A shared mind has no use for preachers
      c.planet.faithId = null;
      continue;
    }
    const sources = [c.system.id, ...(ctx.adj.get(c.system.id) ?? [])]
      .flatMap((id) => bySystem.get(id) ?? [])
      .filter((s) => s.planet !== c.planet && s.planet.faithId && s.planet.faithId !== c.planet.faithId);
    if (sources.length === 0) continue;
    const src = rng.pick(sources);
    const faith = src.planet.faithId!;
    let p = c.planet.faithId ? 0.05 : 0.3;
    if (src.empire.id !== c.empire.id) p *= c.empire.rivals.includes(src.empire.id) ? 0.3 : 0.7;
    if (c.empire.stateFaithId) p *= c.empire.stateFaithId === faith ? 3 : 0.5;
    if (rulerHas(src.empire, 'Zealot')) p *= 1.6;
    if (rng.chance(Math.min(0.8, p))) changes.push([c.planet, faith]);
  }
  for (const [planet, faith] of changes) planet.faithId = faith;
}

/** Large realms strain, and people ruled by strangers resent it, more so under a harsh government. */
function weighRule(ctx: HistoryContext, byEmpire: Map<string, Colony[]>) {
  for (const [id, homes] of byEmpire) {
    const emp = ctx.empireById.get(id)!;
    if (!isNation(emp) || emp.authority === 'Gestalt') continue;
    let foreign = 0;
    let total = 0;
    for (const { planet } of homes) {
      total += planet.populationBillions;
      foreign += planet.populationBillions * (1 - (planet.demographics?.[emp.speciesId] ?? 0));
    }
    const share = total > 0 ? foreign / total : 0;
    const harshness = emp.ethics.includes('Xenophile')
      ? 1
      : emp.ethics.includes('Xenophobe')
      ? 13
      : emp.ethics.includes('Authoritarian')
      ? 9
      : emp.ethics.includes('Egalitarian')
      ? 3
      : 6;
    const size = ctx.empireSystems.get(id)?.size ?? 0;
    addUnrest(emp, share * harshness + Math.min(6, size / 32));
  }
}

/** A shared creed steadies a nation; a divided one unsettles it. */
function weighFaiths(ctx: HistoryContext, byEmpire: Map<string, Colony[]>, year: number) {
  for (const [id, homes] of byEmpire) {
    const emp = ctx.empireById.get(id)!;
    if (!isNation(emp) || emp.authority === 'Gestalt') continue;
    const counts = new Map<string, number>();
    for (const c of homes) if (c.planet.faithId) counts.set(c.planet.faithId, (counts.get(c.planet.faithId) ?? 0) + 1);
    const [topId, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    if (topId && emp.stateFaithId !== topId && n / homes.length >= 0.55 && homes.length >= 3) {
      const old = ctx.faiths.find((f) => f.id === emp.stateFaithId);
      const faith = ctx.faiths.find((f) => f.id === topId)!;
      emp.stateFaithId = topId;
      const the = faith.kind === 'Religion' ? 'the ' : '';
      pushEvent(
        ctx,
        year,
        'culture',
        `${emp.name} Embraces ${the}${faith.name}`,
        old
          ? `Most worlds of ${emp.name} had already abandoned the ${old.name}. The government followed them, and adopted ${the}${faith.name} in its place.`
          : `With ${n} of its ${homes.length} settled worlds already converted, ${emp.name} made ${the}${faith.name} its official creed.`,
        { empireId: emp.id, systemId: emp.capitalSystemId }
      );
    }
    if (!emp.stateFaithId) continue;
    const dissent = homes.filter((c) => c.planet.faithId && c.planet.faithId !== emp.stateFaithId).length / homes.length;
    const tolerant = emp.ethics.includes('Xenophile') || emp.ethics.includes('Egalitarian');
    addUnrest(emp, dissent < 0.12 ? -2 : dissent * (tolerant ? 5 : 11));
  }
}
