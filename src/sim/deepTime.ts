import type {
  CrisisKind,
  DeepTime,
  DeepTimeEvent,
  Ethic,
  GalaxyConfig,
  Planet,
  Species,
  SpeciesTrait,
  SpectralClass,
  StarSystem,
} from '../types/galaxy';
import { biomeLabel, lifeCradle, Phrasebook, plural, withArticle } from './narrative';
import { generateSpeciesName, generateSyllableName, PRNG } from './prng';

/*
 * Life runs on a clock of billions of years and empires on one of decades, so they are simulated
 * separately. This module settles everything before the first starflight, which is Year 0. Each
 * species leaves here with dated milestones, and the epoch loop only has to read the calendar.
 */

const ARCHETYPES: Species['archetype'][] = [
  'Humanoid', 'Avian', 'Reptilian', 'Molluscoid', 'Fungoid', 'Lithoid', 'Machine', 'Insectoid',
];

const TRAITS: SpeciesTrait[] = [
  'Adaptive', 'Industrious', 'Intelligent', 'Nomadic', 'Resilient',
  'Voidborn', 'Psionic', 'Cybernetic', 'Hive-Minded', 'Long-Lived',
];

const ETHIC_PAIRS: [Ethic, Ethic][] = [
  ['Militarist', 'Pacifist'],
  ['Materialist', 'Spiritualist'],
  ['Egalitarian', 'Authoritarian'],
  ['Xenophile', 'Xenophobe'],
];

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

export function simulateDeepTime(
  rng: PRNG,
  systems: StarSystem[],
  worlds: NativeWorld[],
  config: GalaxyConfig,
  maxNativeEmpires: number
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
  const chosen = ranked.slice(0, target);
  chosen.forEach(({ planet, system, microbes, complexLife }, i) => {
    // The first species defines Year 0. Most others follow within centuries; some are far behind.
    const farBehind = i >= 4 && rng.chance(0.18);
    const starflight =
      i === 0 ? 0 : farBehind ? null : Math.round((rng.next() ** 1.7 * 1150 + 25) / 25) * 25;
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
    const sp: Species = {
      id: `sp-${i}`,
      name: speciesName(),
      archetype: rng.pick(ARCHETYPES),
      homeworldPlanetId: planet.id,
      homeSystemId: system.id,
      traits: rng.shuffle([...TRAITS]).slice(0, 2),
      ethics: rng.shuffle([...ETHIC_PAIRS]).slice(0, 2).map((pair) => rng.pick(pair)),
      emergedYear: milestones.sapience,
      ftlYear: null,
      milestones,
    };
    species.push(sp);
    planet.nativeSpeciesId = sp.id;
    planet.isHomeworld = true;
    planet.demographics = { [sp.id]: 1 };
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

  // --- Civilizations that never made it
  const doomed = ranked.slice(target, target + Math.round(1 + config.aggressionFactor * 3));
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
