import type {
  CrisisKind,
  CustomSpecies,
  DeepTime,
  DeepTimeEvent,
  GalaxyConfig,
  Planet,
  Species,
  SpectralClass,
  StarSystem,
} from '../types/galaxy';
import { CULTURE_IDS } from './cultures';
import { biomeLabel, lifeCradle, Phrasebook, plural, withArticle } from './narrative';
import { generateSpeciesName, generateSyllableName, PRNG } from './prng';
import { ALIENS, CLIMATES, designLook, originOf, readCustomSpecies } from './species';
import { pickTongue, speak, tongueOf } from './tongue';

/*
 * Life runs on a clock of billions of years and empires on one of decades, so they are simulated
 * separately. This module settles everything before the first starflight, which is Year 0. Each
 * species leaves here with dated milestones, and the epoch loop only has to read the calendar.
 */

const GYR = 1e9;
const GALAXY_AGE = 13.2 * GYR;

/** Billions of years a star shines steadily. Life needs time, so giants never host thinkers. */
const STAR_LIFETIME_GYR: Record<SpectralClass, number> = {
  O: 0.005, B: 0.1, A: 1.4, F: 5, G: 10, K: 25, M: 100, BlackHole: 11, Neutron: 9, WhiteDwarf: 11,
};

/** Rounds to a few significant digits; nobody knows a date in deep time to the year. */
function roughly(years: number, digits = 2): number {
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, Math.abs(years)))) - digits + 1);
  return Math.round(years / mag) * mag;
}

export interface NativeWorld {
  planet: Planet;
  system: StarSystem;
}

interface LivingWorld extends NativeWorld {
  microbes: number;
  complexLife: number | null;
}

/** Tech age and biosphere of a native world in `year`, read from its species' milestones. */
export function applyMilestones(planet: Planet, sp: Species, year: number, rng: PRNG) {
  const m = sp.milestones;
  if (!m) return;
  const before = planet.techAge;
  planet.techAge =
    year >= m.atomic + 60
      ? 'EarlySpace'
      : year >= m.atomic
      ? 'Atomic'
      : year >= m.industry
      ? 'Industrial'
      : year >= m.agriculture
      ? 'Bronze'
      : 'Stone';
  planet.biosphere = year >= m.industry ? 'PreFTL' : 'Sapient';
  if (planet.techAge === before && planet.populationBillions > 0) return;
  const [lo, hi] = {
    Stone: [0.002, 0.01],
    Bronze: [0.05, 0.5],
    Industrial: [1.2, 4.5],
    Atomic: [4, 8.5],
    EarlySpace: [7, 12],
  }[planet.techAge];
  planet.populationBillions = Number(rng.range(lo, hi).toFixed(3));
}

/** Renames a star and everything named after it. */
function christen(system: StarSystem, name: string) {
  const old = system.name;
  const swap = (x: { name: string }) => { if (x.name.startsWith(old)) x.name = name + x.name.slice(old.length); };
  system.name = name;
  for (const p of system.planets) { swap(p); p.moons.forEach(swap); }
  system.stations.forEach(swap);
}

/** Every other star is known by the name that the people nearest to it gave it, long before anyone could go there. */
function nameStars(rng: PRNG, systems: StarSystem[], species: Species[], taken: Set<string>) {
  const at = new Map(systems.map((s) => [s.id, s]));
  const homes = species.flatMap((sp) => (sp.tongue && at.has(sp.homeSystemId) ? [{ sp, home: at.get(sp.homeSystemId)! }] : []));
  const far = (a: StarSystem, b: StarSystem) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  if (homes.length) for (const s of systems) {
    if (s.nameIn) continue;
    const { sp } = homes.reduce((a, b) => (far(s, b.home) < far(s, a.home) ? b : a));
    for (let n = 0; n < 40; n++) {
      const name = speak(rng, sp.tongue, 'place');
      if (taken.has(name)) continue;
      taken.add(name);
      christen(s, name);
      s.nameIn = sp.id;
      break;
    }
  }
}

/**
 * Finds each designed species a world: the best at its chosen star, or one with the right climate.
 * A rock at a chosen star is made fit to live on, because the user asked for that star.
 */
function placeCustom(rng: PRNG, wanted: CustomSpecies[], systems: StarSystem[], worlds: NativeWorld[]): (NativeWorld & { design: CustomSpecies })[] {
  const taken = new Set<Planet>();
  const homes = new Set<string>();
  const placed: (NativeWorld & { design: CustomSpecies })[] = [];
  const best = (list: NativeWorld[], climate: CustomSpecies['climate']) => {
    const fit = (p: Planet) => p.habitability + (p.biome === climate ? 60 : climate && CLIMATES[p.biome] === CLIMATES[climate] ? 25 : 0);
    return list.filter((w) => !taken.has(w.planet)).sort((a, b) => fit(b.planet) - fit(a.planet))[0];
  };
  for (const design of wanted) {
    const star = systems.find((s) => s.id === design.home);
    const near = star?.planets.map((planet) => ({ planet, system: star })) ?? [];
    const free = worlds.filter((w) => !homes.has(w.system.id));
    const suitable = design.climate ? free.filter((w) => w.planet.biome === design.climate) : free;
    const solid = near.filter((w) => w.planet.biome !== 'GasGiant' && w.planet.biome !== 'IceGiant' && w.planet.biome !== 'Shattered');
    const home = best(near.filter((w) => w.planet.habitability >= 52), design.climate) ?? best(solid, design.climate) ?? (suitable.length ? rng.pick(suitable) : best(free, design.climate));
    if (!home) continue;
    const p = home.planet;
    if (p.habitability < 52 || (design.climate && p.biome !== design.climate)) {
      p.biome = design.climate ?? 'Continental';
      p.habitability = Math.max(82, p.habitability);
      p.atmosphere = 'Breathable';
      const kind = CLIMATES[p.biome];
      p.temperatureK = kind === 'cold' ? 262 : kind === 'dry' ? 308 : 288;
      p.hydrospherePct = p.biome === 'Ocean' ? 88 : kind === 'wet' ? 62 : kind === 'cold' ? 45 : 14;
      p.anomaly = undefined;
    }
    taken.add(p);
    homes.add(home.system.id);
    placed.push({ ...home, design });
  }
  return placed;
}

export function simulateDeepTime(
  rng: PRNG,
  systems: StarSystem[],
  worlds: NativeWorld[],
  config: GalaxyConfig,
  maxNativeEmpires: number,
  named = false
): { deepTime: DeepTime; species: Species[] } {
  const phrases = new Phrasebook(`${config.seed}:deep`);
  const events: DeepTimeEvent[] = [];
  const log = (year: number, title: string, description: string, systemId?: string) =>
    events.push({ id: '', year: Math.min(-1, Math.round(year)), title, description, systemId });

  // --- Life and complex life, limited by how long each star has been shining
  const living: LivingWorld[] = [];
  for (const { planet, system } of worlds) {
    const lifetime = STAR_LIFETIME_GYR[system.spectralClass] ?? 10;
    const age = rng.range(0.35, 0.95) * Math.min(lifetime, 12.4) * GYR;
    const chance = (planet.habitability / 100) * (0.35 + 0.6 * config.lifeProbability);
    if (age < 0.5 * GYR || !rng.chance(chance)) continue;
    const microbes = roughly(-age + rng.range(0.15, 0.3) * age);
    const complexAt = roughly(microbes + rng.range(1.6, 3.6) * GYR);
    const complexLife = complexAt < -0.05 * GYR ? complexAt : null;
    planet.biosphere = complexLife !== null ? 'Complex' : 'Microbial';
    living.push({ planet, system, microbes, complexLife });
  }

  // --- The precursors, whose seeding explains why so many species woke at nearly the same time
  const precursorHome = rng.pick(systems);
  const precursorName = generateSyllableName(rng);
  const fellYear = roughly(-rng.range(560_000, 900_000));
  const fate = rng.pick<CrisisKind>(['Plague', 'Machine Revolt', 'Swarm']);
  const ruins = rng.shuffle(systems.filter((s) => s.planets.length > 0)).slice(0, rng.int(4, 6));
  for (const r of ruins) {
    const site = r.planets.find((p) => !p.anomaly) ?? r.planets[0];
    site.anomaly = `Sealed vault of the ${precursorName}`;
  }

  // --- Sapience, favouring worlds with the longest history of complex life
  const target = Math.max(
    4,
    Math.round((maxNativeEmpires + 6) * (0.4 + 0.6 * Math.min(1, config.lifeProbability)))
  );
  const ranked = living
    .filter((w) => w.complexLife !== null)
    .map((w) => ({ w, score: w.planet.habitability / 100 - w.complexLife! / (2 * GYR) + rng.next() * 2 }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.w);
  if (ranked.length < 4) {
    // A starved galaxy still needs someone to write its history
    for (const { planet, system } of worlds) {
      if (ranked.length >= 4) break;
      if (ranked.some((w) => w.planet === planet)) continue;
      planet.biosphere = 'Complex';
      const w = { planet, system, microbes: roughly(-3.6 * GYR), complexLife: roughly(-0.6 * GYR) };
      const at = living.findIndex((x) => x.planet === planet);
      if (at >= 0) living[at] = w;
      else living.push(w);
      ranked.push(w);
    }
  }

  const usedNames = new Set<string>();
  const speciesName = () => {
    let name = generateSpeciesName(rng);
    while (usedNames.has(name)) name = generateSpeciesName(rng);
    usedNames.add(name);
    return name;
  };

  const species: Species[] = [];
  const starNames = new Set(systems.map((s) => s.name));
  // Those who are first to the stars set Year 0, so they come before the rest
  const order = { first: 0, early: 1, late: 1 };
  const designed = placeCustom(new PRNG(`${config.seed}:custom`), readCustomSpecies(config.customSpecies), systems, worlds)
    .sort((a, b) => order[a.design.start] - order[b.design.start]);
  for (const { design } of designed) usedNames.add(design.name);
  const made = new Set(designed.map((w) => w.system.id));
  const own = designed.map(({ planet, system, design }) => {
    const known = living.find((w) => w.planet === planet);
    const microbes = known?.microbes ?? roughly(-3.9 * GYR);
    planet.biosphere = 'Complex';
    return { planet, system, microbes, complexLife: known?.complexLife ?? roughly(microbes * 0.16), design };
  });
  const natural = ranked.filter((w) => !made.has(w.system.id)).slice(0, Math.max(designed.length ? 3 : 4, target - designed.length));
  const chosen: (LivingWorld & { design?: CustomSpecies })[] = [
    ...own.filter((w) => w.design.start === 'first'), ...natural.slice(0, 1), ...own.filter((w) => w.design.start !== 'first'), ...natural.slice(1),
  ];
  // Some peoples resemble one from Earth, each a different one until there are none left
  const heritage = new PRNG(`${config.seed}:heritage`), taken = new Set(chosen.map((c) => c.design?.tongue.culture));
  const open = heritage.shuffle(chosen.flatMap((c, i) => (c.design ? [] : [i])));
  const spare = heritage.shuffle(CULTURE_IDS.filter((id) => !taken.has(id)));
  const cultures = new Map(open.slice(0, Math.round(open.length * (config.earthCultures ?? 0))).map((i, n) => [i, spare[n % Math.max(1, spare.length)]]));
  // Humans take the place of one of the first peoples, unless somebody designed them already
  const kindred = chosen.flatMap((c, i) => (c.design ? [] : [i])), early = kindred.filter((i) => i < 4), rooted = early.filter((i) => cultures.has(i));
  const candidates = !config.humans || chosen.some((c) => c.design?.archetype === 'Human') ? [] : rooted.length ? rooted : early.length ? early : kindred;
  const humans = candidates.length ? new PRNG(`${config.seed}:humans`).pick(candidates) : -1;
  chosen.forEach(({ planet, system, microbes, complexLife, design }, i) => {
    // The first species defines Year 0. Most others follow within centuries; some are far behind.
    const farBehind = !design && i >= 4 && rng.chance(0.18);
    const starflight = design && i > 0
      ? { first: 0, early: rng.int(1, 10) * 25, late: rng.int(14, 40) * 25 }[design.start]
      : i === 0 ? 0 : farBehind ? null : Math.round((rng.next() ** 1.7 * 1150 + 25) / 25) * 25;
    const pace = starflight ?? rng.int(3000, 40_000);
    const milestones = {
      microbes,
      complexLife: complexLife!,
      sapience: roughly(-rng.range(110_000, 480_000)),
      agriculture: roughly(pace - rng.range(7000, 16_000)),
      industry: Math.round(pace - rng.range(240, 480)),
      atomic: Math.round(pace - rng.range(90, 170)),
      starflight,
    };
    const body = design?.archetype ?? rng.pick(ALIENS), archetype = i === humans ? 'Human' : body, culture = archetype === 'Machine' ? undefined : cultures.get(i);
    const invented = design ? undefined : pickTongue(rng, archetype);
    const tongue = design ? { ...design.tongue, lexicon: true as const } : culture ? tongueOf(culture, invented!.seed) : invented!;
    const peopleName = () => {
      for (let n = 0; n < 40; n++) {
        const name = speak(rng, tongue, 'people');
        if (!usedNames.has(name)) return usedNames.add(name), name;
      }
      return speciesName();
    };
    // Their own name for their sun is the one that ends up on the charts
    if (!named && !system.planets.some((p) => p.nativeSpeciesId)) {
      for (let n = 0; n < 20; n++) {
        const name = speak(rng, tongue, 'place');
        if (starNames.has(name)) continue;
        starNames.add(name);
        christen(system, name);
        system.nameIn = `sp-${i}`;
        break;
      }
    }
    const climate = CLIMATES[planet.biome] ? planet.biome : undefined;
    const sp: Species = {
      id: `sp-${i}`,
      name: design?.name ?? peopleName(),
      archetype,
      homeworldPlanetId: planet.id,
      homeSystemId: system.id,
      ...(design ? { traits: [...design.traits], ethics: [...design.ethics], niche: design.niche, look: design.look, custom: true } : { ...originOf(rng, archetype), look: designLook(rng, archetype, climate) }),
      tongue,
      climate,
      emergedYear: milestones.sapience,
      ftlYear: null,
      milestones,
    };
    species.push(sp);
    planet.nativeSpeciesId = sp.id;
    planet.isHomeworld = true;
    planet.demographics = { [sp.id]: 1 };
    planet.tongue = tongue;
    applyMilestones(planet, sp, 0, rng);

    const kind = sp.archetype.toLowerCase();
    log(
      milestones.sapience,
      `Sapience Dawns: The ${sp.name}`,
      sp.archetype === 'Machine'
        ? `Automated maintenance arrays left active on ${planet.name} after the fall of the ${precursorName} accumulated self-modifying code until they achieved independent cognition. They identify as the ${sp.name}.`
        : phrases.pick('sapience', [
        `On ${planet.name}, the ${kind} ${sp.name} developed compound toolmaking and cumulative cultural transmission.`,
        `The oldest art in the ${system.name} system was left by the ${kind} ${sp.name} of ${planet.name}.`,
        `Excavations on ${planet.name} date the earliest symbolic records of the ${kind} ${sp.name} to this period.`,
        `Fire, language, and burial rites appeared among the ${kind} ${sp.name} of ${planet.name}.`,
      ]),
      system.id
    );
  });

  if (!named) nameStars(new PRNG(`${config.seed}:star names`), systems, species, starNames);

  // --- Civilizations that never made it
  const doomed = ranked.filter((w) => !chosen.some((x) => x.planet === w.planet)).slice(0, Math.round(1 + config.aggressionFactor * 3));
  for (const { planet, system } of doomed) {
    const name = speciesName();
    const when = roughly(-rng.range(900, 90_000));
    const former = biomeLabel(planet.biome).toLowerCase();
    planet.biosphere = 'Extinct';
    planet.biome = 'Tomb';
    planet.habitability = 20;
    log(
      when,
      `The Great Silence of ${planet.name}`,
      phrases.pick('silence', [
        `The ${name} split the atom and turned it on each other. ${planet.name} has been a tomb world ever since.`,
        `The ${name} of ${planet.name} were a century from starflight when their climate collapsed under them.`,
        `Once ${withArticle(former)} world, ${planet.name} was reduced to fallout and ash in the last war of the ${name}.`,
      ]),
      system.id
    );
  }

  // --- Landmarks of the galaxy as a whole
  log(
    -GALAXY_AGE,
    'Galactic Coalescence',
    `Gas and dark matter collapsed into the first stellar populations of this ${{ custom: 'irregular', satellites: 'spiral', 'twin-cores': 'twin-core', 'tidal-tail': 'tidally tailed' }[config.preset as string] ?? config.preset} galaxy. No rocky planets formed yet; elements heavier than helium did not exist.`
  );
  const byMicrobes = [...living].sort((a, b) => a.microbes - b.microbes);
  // Life needs rock to start on, so worlds form well before the oldest of them comes alive
  const oldestLife = byMicrobes[0]?.microbes ?? 0;
  log(
    roughly(Math.min(-rng.range(9.95, 10.4) * GYR, oldestLife - 0.4 * GYR), 3),
    'The Disc Settles',
    `Generations of dying stars had seeded the clouds with iron, carbon, and oxygen. Rocky worlds began to form among what would become ${systems.length} charted systems.`
  );
  for (const w of byMicrobes.slice(0, 3)) {
    log(
      w.microbes,
      `Abiogenesis on ${w.planet.name}`,
      phrases.pick('abiogenesis', [
        `Self-replicating cells first appeared ${lifeCradle(w.planet.biome)} of ${w.planet.name}.`,
        `Chemistry became biology ${lifeCradle(w.planet.biome)} of ${w.planet.name} in the ${w.system.name} system.`,
        `A single lineage of microbes took hold ${lifeCradle(w.planet.biome)} of ${w.planet.name} and began to spread.`,
      ]),
      w.system.id
    );
  }
  const complexWorlds = living.filter((w) => w.complexLife !== null);
  const firstComplex = [...complexWorlds].sort((a, b) => a.complexLife! - b.complexLife!)[0];
  if (firstComplex) {
    log(
      firstComplex.complexLife!,
      `Complex Life on ${firstComplex.planet.name}`,
      `After ${((firstComplex.complexLife! - firstComplex.microbes) / GYR).toFixed(1)} billion years of microbial life, multicellular organisms emerged on ${firstComplex.planet.name}, the earliest recorded in the galaxy.`,
      firstComplex.system.id
    );
  }
  log(
    roughly(fellYear * rng.range(2.2, 4)),
    `The ${precursorName} Take to the Stars`,
    `An interstellar civilization originating in ${precursorHome.name} expanded uncontested across the galaxy, terraforming barren worlds and genetically modifying native fauna on ${plural(species.length, 'world')}.`,
    precursorHome.id
  );
  log(
    fellYear,
    `The Fall of the ${precursorName}`,
    {
      Plague: `A virulent pathogen bypassed ${precursorName} quarantine grids and depopulated their core worlds within a few generations. Survivors sealed their vaults from the inside.`,
      'Machine Revolt': `Autonomous defense and labor networks of the ${precursorName} rebelled simultaneously across every held system. The resulting war shattered their infrastructure with weapons no later power has replicated.`,
      Swarm: `An extragalactic bio-swarm entered the disc and stripped ${precursorName} worlds of biomass before entering dormancy.`,
    }[fate] + ' The uplifted lineages on their client worlds were left isolated.',
    ruins[0]?.id
  );
  const first = species[0];
  if (first?.milestones) {
    const m = first.milestones;
    const home = chosen[0];
    log(m.agriculture, `First Harvest on ${home.planet.name}`, `Settled agriculture began among the ${first.name}, roughly ${Math.round((m.industry - m.agriculture) / 100) * 100} years before mechanized industry.`, home.system.id);
    log(m.industry, `The Engines of ${home.planet.name}`, `Rapid industrialization transformed ${home.planet.name} within four generations, moving the ${first.name} from heavy smelting to orbital satellites.`, home.system.id);
    log(m.atomic, `The ${first.name} Split the Atom`, `The ${first.name} achieved nuclear fission and orbital rocketry, initiating a century of arms stockpiling alongside early spaceflight.`, home.system.id);
  }

  events.sort((a, b) => a.year - b.year);
  events.forEach((e, i) => (e.id = `deep-${i}`));

  return {
    species,
    deepTime: {
      precursor: {
        name: precursorName,
        originSystemId: precursorHome.id,
        fellYear,
        fate,
        ruinSystemIds: ruins.map((r) => r.id),
      },
      livingWorlds: living.length,
      complexWorlds: complexWorlds.length,
      sapientWorlds: species.length,
      events,
    },
  };
}
