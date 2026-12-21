import type {
  Empire,
  EmpireStatus,
  Ethic,
  GalaxyConfig,
  GalaxyData,
  HistoryCategory,
  HistoryEvent,
  HistorySnapshot,
  Hyperlane,
  Planet,
  Species,
  SpeciesTrait,
  StarSystem,
  TradeRoute,
} from '../types/galaxy';
import { buildHyperlaneAdjacency, simulateEconomyTick } from './economy';
import { generateEmpireName, generateSpeciesName, generateSyllableName, PRNG } from './prng';

const EMPIRE_COLORS = [
  '#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#a855f7',
  '#ec4899', '#14b8a6', '#eab308', '#6366f1', '#fb7185',
  '#22c55e', '#f97316', '#06b6d4', '#84cc16', '#d946ef',
  '#3b82f6', '#ef4444', '#2dd4bf',
];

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

const WAR_ADJECTIVES = [
  'First', 'Great', 'Crimson', 'Silent', 'Shattered', 'Iron', 'Starfire', 'Outer', 'Long', 'Final',
];

const WONDERS: { title: string; stationType: 'DysonSwarm' | 'JumpGate' | 'Citadel' | 'ResearchArray' }[] = [
  { title: 'Dyson Swarm Array', stationType: 'DysonSwarm' },
  { title: 'Grand Hyperspace Gate', stationType: 'JumpGate' },
  { title: 'Bastion Citadel', stationType: 'Citadel' },
  { title: 'Galactic Archive Spire', stationType: 'ResearchArray' },
];

export interface HistorySimResult {
  species: Species[];
  empires: Empire[];
  events: HistoryEvent[];
  snapshots: HistorySnapshot[];
  tradeRoutes: TradeRoute[];
  currentYear: number;
}

interface HistoryContext {
  rng: PRNG;
  config: GalaxyConfig;
  systems: StarSystem[];
  adj: Map<string, string[]>;
  systemById: Map<string, StarSystem>;
  species: Species[];
  empires: Empire[];
  empireById: Map<string, Empire>;
  empireSystems: Map<string, Set<string>>;
  contactedPairs: Set<string>;
  habitablePlanets: { planet: Planet; system: StarSystem }[];
  events: HistoryEvent[];
  snapshots: HistorySnapshot[];
  eventCounter: number;
  colorCursor: number;
  maxNativeEmpires: number;
  prevTradeVolume: Map<string, number>;
  latestTradeRoutes: TradeRoute[];
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function pushEvent(
  ctx: HistoryContext,
  year: number,
  category: HistoryCategory,
  title: string,
  description: string,
  extra?: {
    systemId?: string;
    empireId?: string;
    secondaryEmpireId?: string;
    quadrantId?: string;
  }
) {
  ctx.events.push({
    id: `evt-${ctx.eventCounter++}`,
    year,
    category,
    title,
    description,
    ...extra,
  });
}

function nextEmpireColor(ctx: HistoryContext): string {
  const c = EMPIRE_COLORS[ctx.colorCursor % EMPIRE_COLORS.length];
  ctx.colorCursor++;
  return c;
}

function snapshotState(
  ctx: HistoryContext,
  year: number,
  battleSystemIds: string[],
  epochTradeRoutes: TradeRoute[]
) {
  const systemOwners: Record<string, string | null> = {};
  let colonizedSystemsCount = 0;
  for (const s of ctx.systems) {
    systemOwners[s.id] = s.empireId;
    if (s.empireId) colonizedSystemsCount++;
  }
  const empireStatus: Record<string, EmpireStatus> = {};
  const empireCapitals: Record<string, string> = {};
  let activeEmpiresCount = 0;
  for (const e of ctx.empires) {
    empireStatus[e.id] = e.status;
    empireCapitals[e.id] = e.capitalSystemId;
    if (e.status === 'Active') activeEmpiresCount++;
  }
  ctx.snapshots.push({
    year,
    systemOwners,
    empireStatus,
    empireCapitals,
    battleSystemIds: [...battleSystemIds],
    tradeRoutes: epochTradeRoutes.slice(0, 45),
    activeEmpiresCount,
    colonizedSystemsCount,
  });
}

function stepSingleEpoch(ctx: HistoryContext, year: number) {
  const {
    rng,
    config,
    systems,
    adj,
    systemById,
    species,
    empires,
    empireById,
    empireSystems,
    contactedPairs,
    habitablePlanets,
    maxNativeEmpires,
  } = ctx;

  const battleSystemIds: string[] = [];

  // 1. ABIOGENESIS & EVOLUTION ON ELIGIBLE PLANETS
  for (const { planet, system } of habitablePlanets) {
    if (planet.colonyEmpireId) continue;

    if (planet.biosphere === 'None') {
      const emergeChance = (planet.habitability / 100) * 0.018 * config.lifeProbability;
      if (rng.chance(emergeChance)) {
        planet.biosphere = 'Microbial';
        if (rng.chance(0.18)) {
          pushEvent(
            ctx,
            year,
            'life',
            `Abiogenesis on ${planet.name}`,
            `Self-replicating microbial life emerged in the ${planet.biome.toLowerCase()} seas of ${planet.name} (${system.name} system).`,
            { systemId: system.id, quadrantId: system.quadrantId }
          );
        }
      }
    } else if (planet.biosphere === 'Microbial') {
      if (rng.chance(0.14)) {
        planet.biosphere = 'Complex';
      }
    } else if (planet.biosphere === 'Complex') {
      if (species.length < maxNativeEmpires + 6 && rng.chance(0.08 * config.lifeProbability)) {
        planet.biosphere = 'Sapient';
        planet.techAge = 'Stone';
        planet.isHomeworld = true;
        planet.populationBillions = Number(rng.range(0.05, 0.4).toFixed(2));

        const spId = `sp-${species.length}`;
        const spName = generateSpeciesName(rng);
        const chosenPairs = rng.shuffle([...ETHIC_PAIRS]).slice(0, 2);
        const ethics: Ethic[] = chosenPairs.map((pair) => rng.pick(pair));
        const traits = rng.shuffle([...TRAITS]).slice(0, 2);

        const sp: Species = {
          id: spId,
          name: spName,
          archetype: rng.pick(ARCHETYPES),
          homeworldPlanetId: planet.id,
          homeSystemId: system.id,
          traits,
          ethics,
          emergedYear: year,
          ftlYear: null,
        };
        species.push(sp);
        planet.nativeSpeciesId = spId;

        pushEvent(
          ctx,
          year,
          'life',
          `Sapience Dawns: The ${spName}`,
          `The ${sp.archetype.toLowerCase()} ${spName} achieved sapience on ${planet.name} in ${system.name}, entering the Stone Age.`,
          { systemId: system.id, quadrantId: system.quadrantId }
        );
      }
    } else if (planet.biosphere === 'Sapient' || planet.biosphere === 'PreFTL') {
      const sp = species.find((x) => x.id === planet.nativeSpeciesId);
      if (!sp) continue;

      const advanceRate = sp.traits.includes('Intelligent') ? 0.48 : 0.34;
      if (rng.chance(advanceRate)) {
        if (planet.techAge === 'Stone') {
          planet.techAge = 'Bronze';
          planet.populationBillions = Number(rng.range(0.2, 0.9).toFixed(2));
        } else if (planet.techAge === 'Bronze') {
          planet.techAge = 'Industrial';
          planet.biosphere = 'PreFTL';
          planet.populationBillions = Number(rng.range(1.2, 4.5).toFixed(2));
        } else if (planet.techAge === 'Industrial') {
          planet.techAge = 'Atomic';
          planet.populationBillions = Number(rng.range(4.0, 8.5).toFixed(2));
        } else if (planet.techAge === 'Atomic') {
          if (rng.chance(0.08 * config.aggressionFactor)) {
            planet.biosphere = 'Extinct';
            planet.techAge = 'None';
            planet.biome = 'Tomb';
            planet.habitability = 20;
            planet.populationBillions = 0;
            pushEvent(
              ctx,
              year,
              'catastrophe',
              `The Great Silence of ${planet.name}`,
              `The ${sp.name} perished in a planetary thermonuclear war on ${planet.name}, turning it into an irradiated Tomb World.`,
              { systemId: system.id, quadrantId: system.quadrantId }
            );
            continue;
          }
          planet.techAge = 'EarlySpace';
          planet.populationBillions = Number(rng.range(7.0, 12.0).toFixed(2));
        } else if (planet.techAge === 'EarlySpace') {
          if (system.empireId !== null) {
            planet.colonyEmpireId = system.empireId;
            planet.biosphere = 'Spacefaring';
            planet.techAge = 'FTL';
            continue;
          }
          const activeCount = empires.filter((e) => e.status === 'Active').length;
          if (activeCount >= maxNativeEmpires) continue;

          planet.techAge = 'FTL';
          planet.biosphere = 'Spacefaring';
          sp.ftlYear = year;

          const empId = `emp-${empires.length}`;
          const { name: empName, government } = generateEmpireName(rng, sp.name);
          const emp: Empire = {
            id: empId,
            name: empName,
            color: nextEmpireColor(ctx),
            speciesId: sp.id,
            capitalSystemId: system.id,
            government,
            ethics: [...sp.ethics],
            foundedYear: year,
            collapsedYear: null,
            status: 'Active',
            techLevel: 1,
            fleetPower: rng.int(120, 260),
            allies: [],
            rivals: [],
            lore: `Founded on ${planet.name} in Year ${year} when the ${sp.name} unlocked hyperspace travel.`,
          };

          empires.push(emp);
          empireById.set(empId, emp);
          empireSystems.set(empId, new Set([system.id]));

          system.empireId = empId;
          system.isCapital = true;
          system.discoveredYear = year;
          planet.colonyEmpireId = empId;
          system.stations.push({
            id: `st-${system.id}-${year}`,
            name: `${system.name} Prime Starport`,
            type: 'Starport',
            empireId: empId,
            orbitRadiusAU: Number((planet.orbitRadiusAU + 0.18).toFixed(2)),
            angle: rng.range(0, Math.PI * 2),
          });

          pushEvent(
            ctx,
            year,
            'ftl',
            `${empName} Enters the Stars`,
            `The ${sp.name} achieved FTL flight on ${planet.name} and proclaimed the ${empName} (${sp.ethics.join(' / ')}).`,
            { systemId: system.id, empireId: empId, quadrantId: system.quadrantId }
          );
        }
      }
    }
  }

  // 2. SPACEFARING EMPIRE EXPANSION, COLONIZATION, DIPLOMACY, WARS & LEGENDS
  const activeEmpires = empires.filter((e) => e.status === 'Active');
  rng.shuffle(activeEmpires);

  for (const emp of activeEmpires) {
    const owned = empireSystems.get(emp.id);
    if (!owned || owned.size === 0) {
      emp.status = 'Extinct';
      emp.collapsedYear = year;
      continue;
    }

    // Tech & Fleet growth backed by industrial Alloys & Munitions output
    const techBonus = emp.ethics.includes('Materialist') ? 0.35 : 0.22;
    if (rng.chance(techBonus)) emp.techLevel++;
    const alloyBoost = emp.economy ? emp.economy.production.alloys * 0.9 : 0;
    const munBoost = emp.economy ? emp.economy.production.munitions * 1.4 : 0;
    emp.fleetPower += Math.round(
      owned.size * (emp.ethics.includes('Militarist') ? 14 : 8) +
        emp.techLevel * 10 +
        alloyBoost +
        munBoost
    );

    const frontierUnclaimed: StarSystem[] = [];
    const borderingEmpires = new Set<string>();

    for (const sid of owned) {
      const neighbors = adj.get(sid) ?? [];
      for (const nid of neighbors) {
        const nSys = systemById.get(nid);
        if (!nSys) continue;
        if (nSys.empireId === null) {
          frontierUnclaimed.push(nSys);
        } else if (nSys.empireId !== emp.id) {
          borderingEmpires.add(nSys.empireId);
        }
      }
    }

    // Need-driven colonization (targets agri/mining/generator worlds matching deficits!)
    const maxClaims = emp.ethics.includes('Authoritarian') || emp.ethics.includes('Xenophile') ? 2 : 1;
    const claimsToMake = Math.min(frontierUnclaimed.length, rng.chance(0.72) ? maxClaims : 1);

    if (claimsToMake > 0 && frontierUnclaimed.length > 0) {
      const needFood = (emp.economy?.net.food ?? 5) < 4;
      const needOre = (emp.economy?.net.ore ?? 5) < 3;
      const needEnergy = (emp.economy?.net.energy ?? 5) < 3;

      const scoreFrontier = (s: StarSystem) => {
        let best = 0;
        for (const p of s.planets) {
          let sc = p.habitability;
          if (needFood) sc += p.economy.capacity.food * 3.5;
          if (needOre) sc += p.economy.capacity.ore * 2.5;
          if (needEnergy) sc += p.economy.capacity.energy * 2.0;
          if (sc > best) best = sc;
        }
        return best;
      };

      frontierUnclaimed.sort((a, b) => scoreFrontier(b) - scoreFrontier(a));

      const uniqueTargets: StarSystem[] = [];
      const seen = new Set<string>();
      for (const t of frontierUnclaimed) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          uniqueTargets.push(t);
        }
      }

      for (let c = 0; c < Math.min(claimsToMake, uniqueTargets.length); c++) {
        const target = uniqueTargets[c];
        if (target.empireId !== null) continue;
        target.empireId = emp.id;
        target.discoveredYear = target.discoveredYear ?? year;
        owned.add(target.id);

        const bestPlanet = [...target.planets]
          .filter((p) => p.habitability >= 40)
          .sort((a, b) => b.habitability - a.habitability)[0];

        if (bestPlanet) {
          bestPlanet.colonyEmpireId = emp.id;
          bestPlanet.biosphere = 'Spacefaring';
          bestPlanet.techAge = 'FTL';
          bestPlanet.populationBillions = Number(rng.range(0.3, 1.8).toFixed(2));
          if (owned.size <= 6 || rng.chance(0.22)) {
            pushEvent(
              ctx,
              year,
              'colonization',
              `${emp.name} Colonizes ${bestPlanet.name}`,
              `Colony fleets from ${emp.name} established a permanent settlement on the ${bestPlanet.biome.toLowerCase()} world of ${bestPlanet.name} in ${target.name}.`,
              { systemId: target.id, empireId: emp.id, quadrantId: target.quadrantId }
            );
          }
        } else if (rng.chance(0.35)) {
          target.stations.push({
            id: `st-${target.id}-${year}`,
            name: `${target.name} Outpost`,
            type: rng.pick(['MiningHub', 'ResearchArray', 'Starport']),
            empireId: emp.id,
            orbitRadiusAU: 1.4,
            angle: rng.range(0, Math.PI * 2),
          });
        }
      }
    }

    // 3. FIRST CONTACT, COMMERCIAL ALLIANCES & RESOURCE WARS
    for (const otherId of borderingEmpires) {
      const other = empireById.get(otherId);
      if (!other || other.status !== 'Active') continue;
      const pk = pairKey(emp.id, other.id);

      if (!contactedPairs.has(pk)) {
        contactedPairs.add(pk);
        const friendly =
          emp.ethics.includes('Xenophile') ||
          other.ethics.includes('Xenophile') ||
          (emp.ethics.includes('Pacifist') && other.ethics.includes('Pacifist'));
        const hostile =
          emp.ethics.includes('Xenophobe') ||
          other.ethics.includes('Xenophobe') ||
          (emp.ethics.includes('Militarist') && other.ethics.includes('Militarist'));

        if (friendly && !hostile) {
          emp.allies.push(other.id);
          other.allies.push(emp.id);
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `Concord of ${emp.name} & ${other.name}`,
            `Following historic first contact along their shared frontier, ${emp.name} and ${other.name} signed a mutual defense and trade pact.`,
            { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId }
          );
        } else if (hostile || rng.chance(0.45 * config.aggressionFactor)) {
          emp.rivals.push(other.id);
          other.rivals.push(emp.id);
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `Hostile First Contact: ${emp.name} vs ${other.name}`,
            `Border patrols of ${emp.name} and ${other.name} clashed during first contact, igniting a bitter interstellar rivalry.`,
            { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId }
          );
        } else {
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `First Contact: ${emp.name} & ${other.name}`,
            `Envoys of ${emp.name} and ${other.name} established cautious diplomatic channels across their shared border.`,
            { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId }
          );
        }
      } else if (
        !emp.allies.includes(other.id) &&
        !emp.rivals.includes(other.id) &&
        (ctx.prevTradeVolume.get(pk) ?? 0) >= 8 &&
        rng.chance(0.28)
      ) {
        emp.allies.push(other.id);
        other.allies.push(emp.id);
        pushEvent(
          ctx,
          year,
          'diplomacy',
          `Commercial Alliance of ${emp.name} & ${other.name}`,
          `Flourishing hyperlane trade (${Math.round(ctx.prevTradeVolume.get(pk) ?? 0)} units/epoch) united ${emp.name} and ${other.name} into a formal Trade & Defense Alliance.`,
          { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId }
        );
      } else if (
        emp.rivals.includes(other.id) &&
        rng.chance(
          (0.16 + ((emp.economy?.net.food ?? 5) < 2 || (emp.economy?.net.ore ?? 5) < 1 ? 0.14 : 0)) *
            config.aggressionFactor
        )
      ) {
        const otherOwned = empireSystems.get(other.id);
        if (!otherOwned || otherOwned.size === 0) continue;

        const hungryForFood = (emp.economy?.net.food ?? 5) < 2;
        const hungryForOre = (emp.economy?.net.ore ?? 5) < 1;
        const borderTargets: StarSystem[] = [];
        for (const sid of owned) {
          for (const nid of adj.get(sid) ?? []) {
            const cand = systemById.get(nid);
            if (cand && cand.empireId === other.id) {
              borderTargets.push(cand);
            }
          }
        }

        borderTargets.sort((a, b) => {
          const valA = a.planets.reduce(
            (s, p) =>
              s +
              (hungryForFood ? p.economy.capacity.food * 3 : 0) +
              (hungryForOre ? p.economy.capacity.ore * 2 : 0),
            0
          );
          const valB = b.planets.reduce(
            (s, p) =>
              s +
              (hungryForFood ? p.economy.capacity.food * 3 : 0) +
              (hungryForOre ? p.economy.capacity.ore * 2 : 0),
            0
          );
          return valB - valA;
        });
        const contested = borderTargets[0] ?? null;

        if (contested) {
          battleSystemIds.push(contested.id);
          const atkSupply = emp.economy?.munitionsRatio ?? 1.0;
          const defSupply = other.economy?.munitionsRatio ?? 1.0;
          const atkStrength = emp.fleetPower * atkSupply * rng.range(0.75, 1.35);
          const defStrength = other.fleetPower * defSupply * rng.range(0.8, 1.35);
          const casusBelli = hungryForFood
            ? 'Grain War'
            : hungryForOre
            ? 'Ore Offensive'
            : `${rng.pick(WAR_ADJECTIVES)} Battle`;
          const warName = `The ${casusBelli} of ${contested.name}`;

          if (atkStrength > defStrength) {
            otherOwned.delete(contested.id);
            owned.add(contested.id);
            contested.empireId = emp.id;
            contested.isCapital = false;
            for (const pl of contested.planets) {
              if (pl.colonyEmpireId === other.id) pl.colonyEmpireId = emp.id;
            }
            emp.fleetPower = Math.max(80, Math.round(emp.fleetPower * 0.85));
            other.fleetPower = Math.max(60, Math.round(other.fleetPower * 0.72));

            pushEvent(
              ctx,
              year,
              'war',
              warName,
              `Armadas of ${emp.name} shattered the defenses of ${other.name} and annexed the ${contested.name} system.`,
              {
                systemId: contested.id,
                empireId: emp.id,
                secondaryEmpireId: other.id,
                quadrantId: contested.quadrantId,
              }
            );

            if (otherOwned.size === 0) {
              other.status = 'Extinct';
              other.collapsedYear = year;
              pushEvent(
                ctx,
                year,
                'catastrophe',
                `Fall of ${other.name}`,
                `With the loss of ${contested.name}, the ${other.name} collapsed into history.`,
                { systemId: contested.id, empireId: other.id, quadrantId: contested.quadrantId }
              );
            } else if (other.capitalSystemId === contested.id) {
              const newCapId = Array.from(otherOwned)[0];
              other.capitalSystemId = newCapId;
              const newCap = systemById.get(newCapId);
              if (newCap) newCap.isCapital = true;
            }
          } else {
            emp.fleetPower = Math.max(80, Math.round(emp.fleetPower * 0.75));
            other.fleetPower = Math.max(80, Math.round(other.fleetPower * 0.88));
            pushEvent(
              ctx,
              year,
              'war',
              warName,
              `Fleets of ${other.name} heroically repelled an invasion by ${emp.name} in the skies of ${contested.name}.`,
              {
                systemId: contested.id,
                empireId: other.id,
                secondaryEmpireId: emp.id,
                quadrantId: contested.quadrantId,
              }
            );
          }
        }
      }
    }

    // 4. ECUMENOPOLIS ASCENSION, WONDERS, SCHISMS & FALLEN EMPIRES
    const hasEcuInfra =
      emp.techLevel >= 8 &&
      owned.size >= 4 &&
      (emp.economy?.production.alloys ?? 0) >= 8 &&
      (emp.economy?.net.food ?? 0) >= 2.5;
    if (hasEcuInfra) {
      const ecuChance = emp.ethics.includes('Materialist') ? 0.18 : 0.11;
      if (rng.chance(ecuChance)) {
        let candidate: { sys: StarSystem; planet: Planet } | null = null;
        const ownedSysList = Array.from(owned)
          .map((sid) => systemById.get(sid))
          .filter((x): x is StarSystem => !!x);
        for (const osys of ownedSysList) {
          for (const pl of osys.planets) {
            if (
              pl.colonyEmpireId === emp.id &&
              pl.biome !== 'Ecumenopolis' &&
              pl.biome !== 'GasGiant' &&
              pl.biome !== 'IceGiant' &&
              pl.size >= 12 &&
              pl.populationBillions >= 7.5
            ) {
              if (!candidate || pl.populationBillions > candidate.planet.populationBillions) {
                candidate = { sys: osys, planet: pl };
              }
            }
          }
        }
        if (candidate) {
          const { sys: esys, planet: epl } = candidate;
          const prevBiome = epl.biome;
          epl.biome = 'Ecumenopolis';
          epl.habitability = 100;
          epl.atmosphere = 'Breathable';
          epl.energy = 10;
          epl.minerals = 10;
          epl.research = 10;
          epl.populationBillions = Number((epl.populationBillions + rng.range(6, 14)).toFixed(2));
          pushEvent(
            ctx,
            year,
            'wonder',
            `Arcology Project: ${epl.name} Becomes an Ecumenopolis`,
            `At Tech Tier ${emp.techLevel}, ${emp.name} encased the ${prevBiome} world of ${epl.name} (${esys.name}) in a planet-spanning Ecumenopolis city-world.`,
            { systemId: esys.id, empireId: emp.id, quadrantId: esys.quadrantId }
          );
        }
      }
    }

    if (owned.size >= 8 && emp.techLevel >= 6 && rng.chance(0.05)) {
      const wonder = rng.pick(WONDERS);
      const cap = systemById.get(emp.capitalSystemId);
      if (cap && !cap.stations.some((st) => st.type === wonder.stationType)) {
        cap.stations.push({
          id: `wonder-${cap.id}-${year}`,
          name: `${cap.name} ${wonder.title}`,
          type: wonder.stationType,
          empireId: emp.id,
          orbitRadiusAU: 2.2,
          angle: rng.range(0, Math.PI * 2),
        });
        pushEvent(
          ctx,
          year,
          'wonder',
          `${emp.name} Completes ${wonder.title}`,
          `Architects of ${emp.name} unveiled the monumental ${wonder.title} in ${cap.name}, heralding a golden age.`,
          { systemId: cap.id, empireId: emp.id, quadrantId: cap.quadrantId }
        );
      }
    }

    const stability = emp.economy?.stability ?? 85;
    const unrestMult = stability < 65 ? 2.8 : stability < 80 ? 1.5 : 0.7;
    if (
      owned.size >= 14 &&
      empires.filter((e) => e.status === 'Active').length < maxNativeEmpires + 6 &&
      rng.chance(0.04 * unrestMult * config.aggressionFactor)
    ) {
      const ownedList = Array.from(owned).filter((id) => id !== emp.capitalSystemId);
      const rebelSeedId = rng.pick(ownedList);
      const rebelSeed = systemById.get(rebelSeedId);
      if (rebelSeed) {
        const rebelSet = new Set<string>([rebelSeedId]);
        for (const nid of adj.get(rebelSeedId) ?? []) {
          if (owned.has(nid) && nid !== emp.capitalSystemId && rebelSet.size < Math.floor(owned.size * 0.4)) {
            rebelSet.add(nid);
          }
        }
        if (rebelSet.size >= 2) {
          const rebelId = `emp-${empires.length}`;
          const rebelName = `${generateSyllableName(rng)} Freeholds`;
          const rebel: Empire = {
            id: rebelId,
            name: rebelName,
            color: nextEmpireColor(ctx),
            speciesId: emp.speciesId,
            capitalSystemId: rebelSeedId,
            government: 'Breakaway Republic',
            ethics: [...emp.ethics],
            foundedYear: year,
            collapsedYear: null,
            status: 'Active',
            techLevel: emp.techLevel,
            fleetPower: Math.round(emp.fleetPower * 0.42),
            allies: [],
            rivals: [emp.id],
            lore: `Splintered from ${emp.name} in the Year ${year} Secession Crisis.`,
          };
          emp.rivals.push(rebelId);
          emp.fleetPower = Math.round(emp.fleetPower * 0.65);

          empires.push(rebel);
          empireById.set(rebelId, rebel);
          empireSystems.set(rebelId, rebelSet);

          for (const rsid of rebelSet) {
            owned.delete(rsid);
            const rs = systemById.get(rsid);
            if (rs) {
              rs.empireId = rebelId;
              rs.isCapital = rsid === rebelSeedId;
              for (const pl of rs.planets) {
                if (pl.colonyEmpireId === emp.id) pl.colonyEmpireId = rebelId;
              }
            }
          }
          battleSystemIds.push(rebelSeedId);
          const economicCause =
            stability < 68
              ? 'Amid severe food and consumer-goods shortages, outer'
              : 'Outer';
          pushEvent(
            ctx,
            year,
            'schism',
            `The ${rebelName} Secession`,
            `${economicCause} provinces of ${emp.name} rose in open rebellion, forging the ${rebelName} with ${rebelSeed.name} as its capital (${rebelSet.size} systems).`,
            {
              systemId: rebelSeedId,
              empireId: rebelId,
              secondaryEmpireId: emp.id,
              quadrantId: rebelSeed.quadrantId,
            }
          );
        }
      }
    }

    if (year - emp.foundedYear > 1100 && emp.techLevel >= 12 && rng.chance(0.025)) {
      emp.status = 'Fallen';
      pushEvent(
        ctx,
        year,
        'catastrophe',
        `${emp.name} Retreats into Stagnation`,
        `After a millennium of galactic prominence, ${emp.name} withdrew behind its ancient citadels as a Fallen Empire.`,
        { systemId: emp.capitalSystemId, empireId: emp.id }
      );
    }
  }

  // 5. RUN HYPERLANE-ROUTED 6-RESOURCE ECONOMY, BLOCKADES & HARD FOOD POP CAP
  const ecoRes = simulateEconomyTick(systems, empires, adj, true);
  ctx.latestTradeRoutes = ecoRes.tradeRoutes;
  ctx.prevTradeVolume = ecoRes.interEmpireTradeVolume;

  for (const fam of ecoRes.famineColonies.slice(0, 2)) {
    const famEmp = empireById.get(fam.empireId);
    const famSys = systemById.get(fam.systemId);
    if (famEmp && famSys) {
      pushEvent(
        ctx,
        year,
        'catastrophe',
        `Famine on ${fam.planetName}`,
        `Severed food supply lines triggered a famine on ${fam.planetName} (${famSys.name}), reducing ${famEmp.name}'s local population by ${fam.lostPop.toFixed(1)}B.`,
        { systemId: famSys.id, empireId: famEmp.id, quadrantId: famSys.quadrantId }
      );
    }
  }

  snapshotState(ctx, year, battleSystemIds, ctx.latestTradeRoutes);
}

/**
 * Simulates galactic history from Year 0 up to `config.historyYears`.
 */
export function simulateHistory(
  systems: StarSystem[],
  hyperlanes: Hyperlane[],
  config: GalaxyConfig
): HistorySimResult {
  const rng = new PRNG(`${config.seed}:history`);
  const adj = buildHyperlaneAdjacency(systems, hyperlanes);
  const systemById = new Map(systems.map((s) => [s.id, s]));

  const habitablePlanets: { planet: Planet; system: StarSystem }[] = [];
  for (const s of systems) {
    for (const p of s.planets) {
      if (p.habitability >= 52) {
        habitablePlanets.push({ planet: p, system: s });
      }
    }
  }
  rng.shuffle(habitablePlanets);

  const maxNativeEmpires = Math.max(
    4,
    Math.min(18, Math.round((systems.length / 36) * (0.6 + config.lifeProbability * 0.9)))
  );

  const ctx: HistoryContext = {
    rng,
    config,
    systems,
    adj,
    systemById,
    species: [],
    empires: [],
    empireById: new Map(),
    empireSystems: new Map(),
    contactedPairs: new Set(),
    habitablePlanets,
    events: [],
    snapshots: [],
    eventCounter: 0,
    colorCursor: 0,
    maxNativeEmpires,
    prevTradeVolume: new Map(),
    latestTradeRoutes: [],
  };

  pushEvent(
    ctx,
    0,
    'formation',
    'Galactic Coalescence',
    `Gravitational vectors stabilized ${systems.length} star systems into a ${config.preset} structure across four cardinal quadrants.`
  );
  snapshotState(ctx, 0, [], []);

  const stepYears = 25;
  const maxYear = Math.max(200, config.historyYears);
  for (let year = stepYears; year <= maxYear; year += stepYears) {
    stepSingleEpoch(ctx, year);
  }

  return {
    species: ctx.species,
    empires: ctx.empires,
    events: ctx.events,
    snapshots: ctx.snapshots,
    tradeRoutes: ctx.latestTradeRoutes,
    currentYear: maxYear,
  };
}

/**
 * Continues simulating an existing galaxy forward by `additionalYears` (in 25-year epochs),
 * preserving all current empires, borders, populations, hyperlanes, custom edits, and chronicles!
 */
export function advanceHistory(galaxy: GalaxyData, additionalYears: number): GalaxyData {
  const epochs = Math.max(1, Math.round(additionalYears / 25));

  // Immutable clone of mutable simulation structures
  const systems: StarSystem[] = galaxy.systems.map((s) => ({
    ...s,
    stations: s.stations.map((st) => ({ ...st })),
    planets: s.planets.map((p) => ({
      ...p,
      moons: p.moons.map((m) => ({ ...m })),
      economy: {
        capacity: { ...p.economy.capacity },
        production: { ...p.economy.production },
        consumption: { ...p.economy.consumption },
        tradeNet: { ...p.economy.tradeNet },
        foodSustainedPop: p.economy.foodSustainedPop,
      },
    })),
  }));

  const species: Species[] = galaxy.species.map((sp) => ({
    ...sp,
    traits: [...sp.traits],
    ethics: [...sp.ethics],
  }));

  const empires: Empire[] = galaxy.empires.map((e) => ({
    ...e,
    ethics: [...e.ethics],
    allies: [...e.allies],
    rivals: [...e.rivals],
    economy: e.economy
      ? {
          production: { ...e.economy.production },
          consumption: { ...e.economy.consumption },
          tradeNet: { ...e.economy.tradeNet },
          net: { ...e.economy.net },
          stability: e.economy.stability,
          munitionsRatio: e.economy.munitionsRatio,
        }
      : undefined,
  }));

  const events: HistoryEvent[] = galaxy.events.slice();
  const snapshots: HistorySnapshot[] = galaxy.snapshots.slice();

  const adj = buildHyperlaneAdjacency(systems, galaxy.hyperlanes);
  const systemById = new Map(systems.map((s) => [s.id, s]));
  const empireById = new Map(empires.map((e) => [e.id, e]));
  const empireSystems = new Map<string, Set<string>>();
  for (const e of empires) empireSystems.set(e.id, new Set());
  for (const s of systems) {
    if (s.empireId && empireSystems.has(s.empireId)) {
      empireSystems.get(s.empireId)!.add(s.id);
    }
  }

  // Reconstruct already-contacted empire pairs from allies, rivals, and past diplomatic events
  const contactedPairs = new Set<string>();
  for (const e of empires) {
    for (const aid of e.allies) contactedPairs.add(pairKey(e.id, aid));
    for (const rid of e.rivals) contactedPairs.add(pairKey(e.id, rid));
  }
  for (const ev of events) {
    if (ev.empireId && ev.secondaryEmpireId) {
      contactedPairs.add(pairKey(ev.empireId, ev.secondaryEmpireId));
    }
  }

  const rng = new PRNG(`${galaxy.config.seed}:continue:${galaxy.currentYear}`);
  const habitablePlanets: { planet: Planet; system: StarSystem }[] = [];
  for (const s of systems) {
    for (const p of s.planets) {
      if (p.habitability >= 52) {
        habitablePlanets.push({ planet: p, system: s });
      }
    }
  }
  rng.shuffle(habitablePlanets);

  const maxNativeEmpires = Math.max(
    4,
    Math.min(18, Math.round((systems.length / 36) * (0.6 + galaxy.config.lifeProbability * 0.9)))
  );

  // Reconstruct recent inter-empire trade volume from current tradeRoutes
  const prevTradeVolume = new Map<string, number>();
  for (const tr of galaxy.tradeRoutes) {
    if (tr.isInterEmpire) {
      const pk = pairKey(tr.fromEmpireId, tr.toEmpireId);
      prevTradeVolume.set(pk, (prevTradeVolume.get(pk) ?? 0) + tr.amount);
    }
  }

  const ctx: HistoryContext = {
    rng,
    config: galaxy.config,
    systems,
    adj,
    systemById,
    species,
    empires,
    empireById,
    empireSystems,
    contactedPairs,
    habitablePlanets,
    events,
    snapshots,
    eventCounter: events.length + 1,
    colorCursor: empires.length,
    maxNativeEmpires,
    prevTradeVolume,
    latestTradeRoutes: galaxy.tradeRoutes,
  };

  let year = galaxy.currentYear;
  for (let i = 0; i < epochs; i++) {
    year += 25;
    stepSingleEpoch(ctx, year);
  }

  return {
    ...galaxy,
    systems,
    species,
    empires,
    events,
    snapshots,
    tradeRoutes: ctx.latestTradeRoutes,
    currentYear: year,
  };
}
