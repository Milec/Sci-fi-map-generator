import { because, given, latest } from './motives';
import { holdOn } from './armies';
import { reasons } from './causes';
import { ruledBy } from './factions';
import type { Empire, Faith, Planet, PlanetBiome, Species, SpeciesTrait, StarSystem } from '../types/galaxy';
import { laneBetween, tierOf } from './roads';
import type { HistoryContext } from './context';
import { normalizeMix } from './population';
import { addUnrest, isNation, pushEvent } from './context';
import { rulerHas } from './leaders';
import { biomeLabel, shortNationName } from './narrative';
import { guestBook } from './migrants';
import { upper } from './util';
import { generateSyllableName } from './prng';
import { CLIMATES, driftLook } from './species';
import { hasTech, techEffects } from './technology';
import { deed, figureRng, foundedBy } from './figures';
import { nationTongue } from './language';
import { hallow, ISSUES, rebaseCalendar, sectName, standOf, teach, the } from './religion';

const FAITH_COLORS = ['#fbbf24', '#a78bfa', '#34d399', '#f472b6', '#60a5fa', '#fb923c', '#2dd4bf', '#e879f9', '#a3e635', '#f87171', '#22d3ee', '#c084fc', '#facc15', '#4ade80', '#38bdf8', '#fda4af'];
const MAX_FAITHS = 16;
const MAX_SPECIES = 48;
/** Years a colony must stand before its people can become a species of their own */
/** Evolution alone takes far longer than any nation lasts. Engineers who fit settlers to a world do it in a few centuries. */
const DRIFT_YEARS = 5500, TAILORED_YEARS = 400;

const RELIGIONS = [
  ['Church of the', ['Transit', 'First Crossing', 'Covenant', 'Living World', 'Fixed Star']],
  ['Order of', ['the Lanes', 'the Watch', 'the Third Charter', 'the Solar Faith']],
  ['Assembly of', ['the Founders', 'the Orbit', 'the Common Earth', 'the Beacon']],
] as const;
const IDEOLOGIES = ['Universalism', 'Mutualism', 'Ascensionism', 'Continuity', 'Perfectionism', 'Terminalism', 'Solidarism', 'Restorationism'];

const TENETS = {
  Religion: [
    'Every biosphere is held in trust and must not be stripped for profit.',
    'The dead remain part of the lineage and are named in every household ledger.',
    'The precursor vaults are a charge left to their successors to decode and finish.',
    'Spacefaring peoples owe safe harbor and air to any ship in distress.',
    'No state holds permanent title to a living world; rulers are only stewards.',
  ],
  Ideology: [
    'Interstellar borders obstruct trade and should be dissolved into a single civic union.',
    'Biological limits are engineering problems to be corrected by augmentation.',
    'Every archive, blueprint, and industrial record must be copied and preserved against collapse.',
    'Public investment must prioritize orbital infrastructure and technical literacy over private wealth.',
    'Dockyards, mines, and habitats belong to the crews who operate them.',
  ],
};

const DRIFT_NAMES: Partial<Record<PlanetBiome, string>> = {
  Desert: 'Dune', Arid: 'Salt', Savanna: 'Plains', Ocean: 'Tidal', Continental: 'Lowland', Tropical: 'Canopy',
  Arctic: 'Frost', Alpine: 'Highland', Tundra: 'Pale', Gaia: 'Garden', Tomb: 'Ash', Relic: 'Vault', Ecumenopolis: 'Hive-City',
};
const DRIFT_TRAITS: SpeciesTrait[] = ['Adaptive', 'Industrious', 'Intelligent', 'Nomadic', 'Resilient', 'Voidborn', 'Long-Lived'];

export function dominantSpecies(planet: Planet): string | null {
  const top = Object.entries(planet.demographics ?? {}).sort((a, b) => b[1] - a[1])[0];
  return top?.[0] ?? null;
}

/** Population of each species, faith, and language across a nation, in billions. */
export function nationCulture(systems: StarSystem[], empireId: string) {
  const species = new Map<string, number>();
  const faiths = new Map<string, number>();
  const languages = new Map<string, number>();
  let total = 0;
  for (const s of systems) {
    for (const p of s.planets) {
      if (p.colonyEmpireId !== empireId || p.populationBillions <= 0) continue;
      total += p.populationBillions;
      for (const [id, share] of Object.entries(p.demographics ?? {})) {
        species.set(id, (species.get(id) ?? 0) + share * p.populationBillions);
      }
      if (p.speech) languages.set(p.speech.id, (languages.get(p.speech.id) ?? 0) + p.populationBillions);
      if (p.faithId) faiths.set(p.faithId, (faiths.get(p.faithId) ?? 0) + p.populationBillions);
    }
  }
  return { species, faiths, languages, total };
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
  driftSpecies(ctx, colonies, year);
  foundFaiths(ctx, byEmpire, year);
  spreadFaiths(ctx, colonies, year);
  weighFaiths(ctx, byEmpire, year);
  weighRule(ctx, byEmpire);
}

/** Colonists on an unfamiliar world become something new: by design within centuries, or by themselves over thousands of years. */
function driftSpecies(ctx: HistoryContext, colonies: Colony[], year: number) {
  const { rng } = ctx;
  if (ctx.species.length >= MAX_SPECIES) return;
  for (const { planet, system, empire } of colonies) {
    const tailored = hasTech(empire, 'geneTailoring') || hasTech(empire, 'adaptiveBodies');
    if (planet.isHomeworld || year - planet.settledYear! < (tailored ? TAILORED_YEARS : DRIFT_YEARS) || planet.populationBillions < 1) continue;
    if (!rng.chance(tailored ? (empire.ethics.includes('Materialist') ? 0.006 : empire.ethics.includes('Spiritualist') ? 0.001 : 0.003) : 0.004)) continue;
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
      ...(parent.look && { look: driftLook(rng, parent.look, parent.archetype, planet.biome) }),
      ...(parent.tongue && { tongue: ctx.languages.find((l) => l.id === planet.speech?.id)?.tongue ?? parent.tongue }),
      niche: parent.niche,
      climate: CLIMATES[planet.biome] ? planet.biome : parent.climate,
    };
    ctx.species.push(child);
    const share = planet.demographics![parent.id];
    delete planet.demographics![parent.id];
    planet.demographics = normalizeMix({ ...planet.demographics, [child.id]: share });
    pushEvent(
      ctx,
      year,
      'culture',
      `A New People: The ${name}`,
      tailored ? ctx.phrases.pick('tailored', [
        `${empire.name} had licensed gene therapies that fitted settlers to the ${biomeLabel(planet.biome).toLowerCase()} climate of ${planet.name}. After ten generations of them, their descendants could no longer have children with unmodified ${parent.name}, and were registered as the ${name}.`,
        `Colonial clinics on ${planet.name} edited embryonic genomes for local gravity, atmosphere, and insolation. Though originally designed as a reversible adaptation, the resulting ${name} population voted to make the modifications permanent.`,
        `Rather than terraforming ${planet.name}, bioengineers in ${empire.name} modified the colonists directly. Genetic registries now classify the ${name} as a distinct species with ${trait.toLowerCase()} traits.`,
      ]) : ctx.phrases.pick('drift', [
        `After ${year - planet.settledYear!} years on the ${biomeLabel(planet.biome).toLowerCase()} world of ${planet.name}, local settlers were no longer reproductively compatible with baseline ${parent.name} populations and registered as the ${name}.`,
        `Medical boards on ${planet.name} abandoned baseline ${parent.name} reference charts generations ago. Genetic registries formally classified the ${name} as a distinct species, marked by ${trait.toLowerCase()} adaptations.`,
        `${year - planet.settledYear!} years of local gravity, radiation, and selective pressure on ${planet.name} separated its ${parent.name} colonists into a distinct species: the ${name}.`,
      ]),
      { systemId: system.id, empireId: empire.id, quadrantId: system.quadrantId, causes: [{ text: tailored ? 'Genetic engineering of settlers' : 'Thousands of years apart from their own kind' }] }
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
  const own = figureRng(ctx, year), l = ctx.languages.find((x) => x.id === at.planet.speech?.id);
  const species = ctx.species.find((s) => s.id === at.empire.speciesId);
  Object.assign(faith, teach(own, kind, at.empire, l?.tongue ?? nationTongue(ctx.languages, at.empire, species), l?.id ?? species?.id, at.planet.name, (ctx.deepTime?.precursor.ruinSystemIds ?? []).includes(at.system.id), parent));
  if (parent) {
    faith.name = sectName(parent, faith.splitOver, standOf(faith, faith.splitOver ?? 'guidance'));
    // An answer taken twice needs another name
    if (ctx.faiths.some((f) => f.name === faith.name)) faith.name = `${at.planet.name} ${parent.name}`;
  }
  ctx.faiths.push(faith);
  at.planet.faithId = faith.id;
  return faith;
}

/** Somebody starts to teach, and people listen. */
export function beginFaith(ctx: HistoryContext, emp: Empire, homes: Colony[], year: number) {
  const { rng } = ctx;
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
  const founder = foundedBy(ctx, faith, emp, at, year);
  faith.event = pushEvent(
    ctx,
    year,
    'culture',
    `Founding of ${kind === 'Religion' ? 'the ' : ''}${name}`,
    `${founder ? `${founder.name} began to teach on ${at.planet.name} in ${emp.name}, and a ${kind === 'Religion' ? 'religious movement' : 'political doctrine'} grew from it.` : `${kind === 'Religion' ? 'A new religious movement' : 'A new political doctrine'} formed on ${at.planet.name} in ${emp.name}.`} Its core tenet: "${faith.tenet}"`,
    {
      systemId: at.system.id, empireId: emp.id, quadrantId: at.system.quadrantId,
      causes: reasons(
        because(latest(ctx, year, 200, (e) => (e.systemId === at.system.id || e.empireId === emp.id) && /^Famine|^Hungry|Dark Age|Default|Fever|Blight|Pox|^The Lost Generation|^Treaty|Strike|on /.test(e.title) && !['technology', 'wonder', 'colonization'].includes(e.category)), 'Social disruption following recent crises'),
        (at.planet.society?.prosperity ?? 1) < 0.5 && { text: `Poverty on ${at.planet.name}` },
        emp.ethics.includes('Spiritualist') && kind === 'Religion' && { text: 'A people inclined to believe' },
        { text: 'Public preachers drawing large urban followings' },
      ).slice(0, 3),
    }
  );
  if (founder) deed(founder, year, `Founded ${the(faith)}`, faith.event, 0);
  if (kind === 'Religion') hallow(figureRng(ctx, year), at.planet, faith, year, 'birth', `${founder ? `${founder.name} first taught there` : `${upper(the(faith))} began there`} in Year ${year}.`);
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
    beginFaith(ctx, ctx.empireById.get(id)!, homes, year);
    return;
  }

  // A faith that spans several nations sooner or later argues with itself
  const parent = ctx.faiths.find((f) => {
    if (ctx.faiths.some((x) => x.parentFaithId === f.id && year - x.foundedYear < 900) || year - f.foundedYear < 400) return false;
    return hosts.filter(([, cs]) => cs.some((c) => c.planet.faithId === f.id)).length >= 3;
  });
  if (parent && rng.chance(0.05)) {
    const at = rng.pick(hosts.flatMap(([, cs]) => cs).filter((c) => c.planet.faithId === parent.id));
    const sect = addFaith(ctx, at, year, parent.kind, '', parent), over = ISSUES[sect.splitOver ?? 'guidance'];
    const leader = foundedBy(ctx, sect, at.empire, at, year, parent), sides = [standOf(parent, sect.splitOver ?? 'guidance'), standOf(sect, sect.splitOver ?? 'guidance')].map((n) => over.of[n + 1].text);
    sect.event = pushEvent(
      ctx,
      year,
      'culture',
      `Schism in ${the(parent)}`,
      `${leader ? leader.name : 'A council'} on ${at.planet.name} broke with ${the(parent)} over ${over.ask}. The old teaching: “${sides[0]}.” The new one: “${sides[1]}.” The new body called itself ${the(sect)}, and each side declared the other illegitimate.`,
      { systemId: at.system.id, empireId: at.empire.id, quadrantId: at.system.quadrantId, causes: [given(`${year - parent.foundedYear} years of one faith under separate governments`, ctx.events.find((e) => e.category === 'culture' && e.title.startsWith('Founding of') && e.title.includes(parent.name))), { text: `A quarrel over ${over.ask}` }] }
    );
    if (leader) deed(leader, year, `Led ${the(sect)} out of ${the(parent)}`, sect.event, 1);
  }
}

function spreadFaiths(ctx: HistoryContext, colonies: Colony[], year: number) {
  const { rng } = ctx;
  const bySystem = new Map<string, Colony[]>();
  for (const c of colonies) bySystem.set(c.system.id, [...(bySystem.get(c.system.id) ?? []), c]);
  const changes: [Planet, string][] = [], guests = guestBook(ctx);
  for (const c of colonies) {
    if (c.empire.authority === 'Gestalt') {
      // A shared mind has no use for preachers
      c.planet.faithId = null;
      continue;
    }
    // Newcomers build a temple first, and their neighbors come in out of the rain
    const book = guests.get(c.planet.id)?.find((x) => x.faithId && x.faithId !== c.planet.faithId && ctx.faiths.some((f) => f.id === x.faithId));
    if (book && rng.chance(Math.min(0.25, (book.people / Math.max(0.1, c.planet.populationBillions)) * (c.planet.faithId ? 0.35 : 1.2) * (c.empire.stateFaithId && c.empire.stateFaithId !== book.faithId ? 0.4 : 1)))) {
      changes.push([c.planet, book.faithId!]);
      const text = `Their temple on ${c.planet.name} filled with people who had never seen ${shortNationName(ctx.empireById.get(book.from)!.name)}`;
      if (!book.log.some((l) => l.text === text)) book.log.push({ year, text });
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
    const creed = ctx.faiths.find((f) => f.id === faith);
    p *= 1 + standOf(creed, 'converts') * 0.3;
    if ((creed?.zealUntil ?? 0) > year) p *= 1.7;
    // Chaplains go wherever the soldiers go
    if (faith === c.empire.stateFaithId) p *= 1 + Math.max(0, Math.min(0.4, (holdOn(ctx.armies, c.planet) - 1) * 0.2));
    if (c.planet.holy && !c.planet.holy.faithIds.includes(faith)) p *= 0.35;
    if (ruledBy(src.empire, 'Faithful')) p *= 1.3;
    // Pilgrims come home changed, and a holy world is the last to change its mind
    if (src.planet.specialty?.kind === 'shrine') p *= 1.8;
    if (c.planet.specialty?.kind === 'shrine') p *= 0.15;
    // Preachers take the same roads as merchants
    const lane = laneBetween(ctx.lanes, src.system.id, c.system.id);
    if (lane) p *= 0.85 + 0.15 * tierOf(lane);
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
    addUnrest(emp, share * harshness * (1 - techEffects(emp).tolerance), 'Friction between its peoples');
    // One capital can only follow so much
    addUnrest(emp, Math.min(7, (emp.finance?.selfRule ?? 0) * 12) + Math.min(2, size / 90), 'Orders that arrive too late');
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
      pushEvent(
        ctx,
        year,
        'culture',
        `${emp.name} Embraces ${the(faith)}`,
        (old
          ? `Most worlds of ${emp.name} had already abandoned the ${old.name}. The government followed them, and adopted ${the(faith)} in its place.`
          : `With ${n} of its ${homes.length} settled worlds already converted, ${emp.name} established ${the(faith)} as its official faith.`) + rebaseCalendar(ctx, emp, faith, year),
        { empireId: emp.id, systemId: emp.capitalSystemId, causes: [given(`${n} of ${homes.length} worlds already followed it`, ctx.events.find((e) => (faith.event ? e.id === faith.event : e.category === 'culture' && e.title.startsWith('Founding of') && e.title.includes(faith.name.replace(/^Reformed /, '')))))] }
      );
    }
    if (!emp.stateFaithId) continue;
    const dissent = homes.filter((c) => c.planet.faithId && c.planet.faithId !== emp.stateFaithId).length / homes.length;
    const tolerant = emp.ethics.includes('Xenophile') || emp.ethics.includes('Egalitarian');
    addUnrest(emp, dissent < 0.12 ? -2 : dissent * (tolerant ? 5 : 11) * (1 - techEffects(emp).tolerance), 'Quarrels over faith');
  }
}
