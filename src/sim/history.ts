import type {
  Empire,
  EmpireDoctrine,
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

          // Roll asymmetric national doctrine & ambition so some nations soar and others struggle!
          const conqWeight =
            (sp.ethics.includes('Militarist') ? 26 : 12) +
            (sp.ethics.includes('Authoritarian') ? 14 : 0) +
            (sp.traits.includes('Adaptive') || sp.traits.includes('Resilient') ? 8 : 0);
          const ascWeight =
            (sp.ethics.includes('Materialist') ? 24 : 12) +
            (sp.traits.includes('Intelligent') || sp.traits.includes('Industrious') ? 14 : 0);
          const regWeight = 26;
          const minorWeight =
            (sp.ethics.includes('Pacifist') ? 26 : 16) +
            (planet.habitability < 65 ? 12 : 0);

          const doctrine = rng.pickWeighted<EmpireDoctrine>([
            { value: 'Galactic Conqueror', weight: conqWeight },
            { value: 'Ascendant Power', weight: ascWeight },
            { value: 'Regional Power', weight: regWeight },
            { value: 'Struggling Minor', weight: minorWeight },
          ]);

          const ambition =
            doctrine === 'Galactic Conqueror'
              ? Number(rng.range(1.85, 2.55).toFixed(2))
              : doctrine === 'Ascendant Power'
              ? Number(rng.range(1.35, 1.85).toFixed(2))
              : doctrine === 'Regional Power'
              ? Number(rng.range(0.85, 1.25).toFixed(2))
              : Number(rng.range(0.35, 0.7).toFixed(2));

          const startFleet =
            doctrine === 'Galactic Conqueror'
              ? rng.int(260, 480)
              : doctrine === 'Ascendant Power'
              ? rng.int(180, 320)
              : doctrine === 'Regional Power'
              ? rng.int(110, 210)
              : rng.int(55, 120);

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
            doctrine,
            ambition,
            hegemonyMilestone: 0,
            techLevel: doctrine === 'Galactic Conqueror' || doctrine === 'Ascendant Power' ? 2 : 1,
            fleetPower: startFleet,
            allies: [],
            rivals: [],
            lore: `Founded on ${planet.name} in Year ${year} as a ${doctrine} when the ${sp.name} unlocked hyperspace travel.`,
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

  const totalClaimedInGalaxy = systems.filter((s) => s.empireId !== null).length;

  const combatPowerOf = (e: Empire): number => {
    const amb = e.ambition ?? 1.0;
    const supply = e.economy?.munitionsRatio ?? 1.0;
    const techMult = 1 + e.techLevel * 0.14;
    return e.fleetPower * techMult * supply * (0.8 + amb * 0.2);
  };

  for (const emp of activeEmpires) {
    const owned = empireSystems.get(emp.id);
    if (!owned || owned.size === 0) {
      emp.status = 'Extinct';
      emp.collapsedYear = year;
      continue;
    }

    const ambition = emp.ambition ?? 1.0;
    const doctrine = emp.doctrine ?? 'Regional Power';
    const stability = emp.economy?.stability ?? 85;

    // Asymmetric Tech & Fleet Snowballing: Superpowers pull sharply ahead; struggling minors stagnate!
    const baseTechRate =
      doctrine === 'Ascendant Power'
        ? 0.5
        : doctrine === 'Galactic Conqueror'
        ? 0.42
        : doctrine === 'Regional Power'
        ? 0.24
        : 0.1;
    const techRate = Math.min(0.85, baseTechRate + (emp.ethics.includes('Materialist') ? 0.12 : 0));
    if (rng.chance(techRate)) emp.techLevel++;
    if (ambition >= 1.8 && emp.techLevel < 18 && rng.chance(0.18)) emp.techLevel++;

    const alloyBoost = emp.economy ? emp.economy.production.alloys * (1.2 * ambition) : 0;
    const munBoost = emp.economy ? emp.economy.production.munitions * (1.8 * ambition) : 0;
    if (doctrine === 'Struggling Minor' && stability < 70) {
      emp.fleetPower = Math.max(45, Math.round(emp.fleetPower * 0.94 + owned.size * 3));
    } else {
      const fleetGain = Math.round(
        (owned.size * (emp.ethics.includes('Militarist') ? 18 : 10) + emp.techLevel * 14) *
          ambition +
          alloyBoost +
          munBoost
      );
      emp.fleetPower += Math.max(8, fleetGain);
    }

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

    // Asymmetric Frontier Expansion: Conquerors & superpowers surge; struggling minors crawl!
    let claimsToMake = 0;
    if (frontierUnclaimed.length > 0) {
      if (doctrine === 'Struggling Minor') {
        claimsToMake = rng.chance(0.42) ? 1 : 0;
      } else if (doctrine === 'Galactic Conqueror') {
        const scaleBonus = Math.min(3, Math.floor(owned.size / 14));
        claimsToMake = Math.min(frontierUnclaimed.length, rng.int(2, 3) + scaleBonus);
      } else if (doctrine === 'Ascendant Power') {
        const scaleBonus = Math.min(2, Math.floor(owned.size / 18));
        claimsToMake = Math.min(frontierUnclaimed.length, rng.int(1, 3) + scaleBonus);
      } else {
        claimsToMake = Math.min(frontierUnclaimed.length, rng.chance(0.68) ? rng.int(1, 2) : 0);
      }
    }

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
      } else {
        // Check for War of Conquest / Overwhelming Blitzkrieg!
        const myEff = combatPowerOf(emp);
        const theirEff = combatPowerOf(other);
        const powerRatio = myEff / Math.max(1, theirEff);
        const isRival = emp.rivals.includes(other.id);
        const isAlly = emp.allies.includes(other.id);
        const opportunisticConquest =
          !isAlly &&
          ((doctrine === 'Galactic Conqueror' && powerRatio >= 1.35) ||
            (ambition >= 1.35 && powerRatio >= 2.1));

        // Commercial alliance if peaceful peers with heavy trade
        if (
          !isAlly &&
          !isRival &&
          !opportunisticConquest &&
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
          continue;
        }

        const warDesire =
          (isRival ? 0.24 : opportunisticConquest ? 0.34 : 0) *
          (doctrine === 'Galactic Conqueror' ? 1.75 : doctrine === 'Struggling Minor' ? 0.45 : 1.0) *
          (powerRatio >= 2.0 ? 1.55 : powerRatio < 0.7 ? 0.35 : 1.0) *
          (0.65 + config.aggressionFactor * 0.7);

        if (warDesire > 0 && rng.chance(Math.min(0.85, warDesire))) {
          const otherOwned = empireSystems.get(other.id);
          if (!otherOwned || otherOwned.size === 0) continue;

          // Make rivalry official once war breaks out
          if (!emp.rivals.includes(other.id)) emp.rivals.push(other.id);
          if (!other.rivals.includes(emp.id)) other.rivals.push(emp.id);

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
                (hungryForOre ? p.economy.capacity.ore * 2 : 0) +
                p.habitability * 0.5,
              0
            );
            const valB = b.planets.reduce(
              (s, p) =>
                s +
                (hungryForFood ? p.economy.capacity.food * 3 : 0) +
                (hungryForOre ? p.economy.capacity.ore * 2 : 0) +
                p.habitability * 0.5,
              0
            );
            return valB - valA;
          });
          const contested = borderTargets[0] ?? null;

          if (contested) {
            battleSystemIds.push(contested.id);
            const atkStrength = myEff * rng.range(0.82, 1.25);
            const defStrength = theirEff * rng.range(0.82, 1.25);
            const ratio = atkStrength / Math.max(1, defStrength);

            if (ratio > 1.0) {
              // Overwhelming Blitzkrieg: superior powers sweep multiple contiguous enemy systems!
              const maxSpoils =
                ratio >= 2.8
                  ? rng.int(3, 6)
                  : ratio >= 1.65
                  ? rng.int(2, 3)
                  : 1;

              // BFS inward across enemy territory starting from `contested`
              const conquered: StarSystem[] = [contested];
              const seenConq = new Set<string>([contested.id]);
              const queue: string[] = [contested.id];
              while (queue.length > 0 && conquered.length < maxSpoils) {
                const curId = queue.shift()!;
                for (const nid of adj.get(curId) ?? []) {
                  if (conquered.length >= maxSpoils) break;
                  if (seenConq.has(nid)) continue;
                  const ns = systemById.get(nid);
                  if (ns && ns.empireId === other.id) {
                    seenConq.add(nid);
                    conquered.push(ns);
                    queue.push(nid);
                  }
                }
              }

              for (const cs of conquered) {
                otherOwned.delete(cs.id);
                owned.add(cs.id);
                cs.empireId = emp.id;
                cs.isCapital = false;
                battleSystemIds.push(cs.id);
                for (const pl of cs.planets) {
                  if (pl.colonyEmpireId === other.id) pl.colonyEmpireId = emp.id;
                }
              }

              // Overwhelming victories inflict tiny casualties on the juggernaut and shatter the defender
              const atkLossFactor = ratio >= 2.5 ? 0.96 : ratio >= 1.5 ? 0.9 : 0.83;
              const defLossFactor = ratio >= 2.5 ? 0.52 : 0.7;
              emp.fleetPower = Math.max(80, Math.round(emp.fleetPower * atkLossFactor));
              other.fleetPower = Math.max(40, Math.round(other.fleetPower * defLossFactor));

              const casusBelli =
                conquered.length >= 3
                  ? 'Blitzkrieg Offensive'
                  : opportunisticConquest
                  ? 'War of Subjugation'
                  : hungryForFood
                  ? 'Grain War'
                  : hungryForOre
                  ? 'Ore Offensive'
                  : `${rng.pick(WAR_ADJECTIVES)} Battle`;
              const warName = `The ${casusBelli} of ${contested.name}`;

              pushEvent(
                ctx,
                year,
                'war',
                warName,
                conquered.length > 1
                  ? `Overwhelming armadas of ${emp.name} crushed ${other.name}'s defenses, sweeping ${conquered.length} systems including ${contested.name}.`
                  : `Armadas of ${emp.name} shattered the defenses of ${other.name} and annexed the ${contested.name} system.`,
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
                  `Total Annexation of ${other.name}`,
                  `With the fall of ${contested.name}, ${emp.name} completely absorbed the ${other.name} into its dominion.`,
                  { systemId: contested.id, empireId: other.id, secondaryEmpireId: emp.id, quadrantId: contested.quadrantId }
                );
              } else if (conquered.some((cs) => cs.id === other.capitalSystemId)) {
                const newCapId = Array.from(otherOwned)[0];
                other.capitalSystemId = newCapId;
                const newCap = systemById.get(newCapId);
                if (newCap) newCap.isCapital = true;
              }
            } else {
              emp.fleetPower = Math.max(60, Math.round(emp.fleetPower * 0.75));
              other.fleetPower = Math.max(60, Math.round(other.fleetPower * 0.9));
              pushEvent(
                ctx,
                year,
                'war',
                `The ${rng.pick(WAR_ADJECTIVES)} Battle of ${contested.name}`,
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
    }

    // Check Galactic Hegemony Milestones (35% Superpower, 55% Hegemon, 75% Imperium)
    if (totalClaimedInGalaxy >= 30 && owned.size >= 20) {
      const sharePct = Math.round((owned.size / totalClaimedInGalaxy) * 100);
      const prevMile = emp.hegemonyMilestone ?? 0;
      if (sharePct >= 75 && prevMile < 75) {
        emp.hegemonyMilestone = 75;
        pushEvent(
          ctx,
          year,
          'wonder',
          `Galactic Imperium: ${emp.name} Dominates the Galaxy`,
          `Controlling ${owned.size} star systems (${sharePct}% of claimed space), ${emp.name} stands as the undisputed master of the galaxy.`,
          { systemId: emp.capitalSystemId, empireId: emp.id }
        );
      } else if (sharePct >= 55 && prevMile < 55) {
        emp.hegemonyMilestone = 55;
        pushEvent(
          ctx,
          year,
          'wonder',
          `Galactic Hegemon: ${emp.name} Claims Majority Rule`,
          `${emp.name} now commands ${owned.size} systems (${sharePct}% of claimed space), eclipsing all rival powers.`,
          { systemId: emp.capitalSystemId, empireId: emp.id }
        );
      } else if (sharePct >= 35 && prevMile < 35) {
        emp.hegemonyMilestone = 35;
        pushEvent(
          ctx,
          year,
          'wonder',
          `Rise of a Superpower: ${emp.name}`,
          `Expanding across ${owned.size} star systems (${sharePct}% of claimed space), ${emp.name} has emerged as the galaxy's foremost superpower.`,
          { systemId: emp.capitalSystemId, empireId: emp.id }
        );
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

    // Schisms mainly strike unstable/shortage-plagued empires so strong stable Hegemons CAN unite the galaxy!
    const unrestMult = stability < 62 ? 2.6 : stability < 74 ? 1.1 : 0.18;
    if (
      owned.size >= 18 &&
      empires.filter((e) => e.status === 'Active').length < maxNativeEmpires + 5 &&
      rng.chance(0.03 * unrestMult * config.aggressionFactor)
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
            doctrine: rng.chance(0.35) ? 'Regional Power' : 'Struggling Minor',
            ambition: Number(rng.range(0.55, 1.25).toFixed(2)),
            hegemonyMilestone: 0,
            techLevel: emp.techLevel,
            fleetPower: Math.round(emp.fleetPower * 0.28),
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

    // Don't forcibly stagnate active Galactic Conquerors while they are expanding!
    if (
      doctrine !== 'Galactic Conqueror' &&
      year - emp.foundedYear > 1300 &&
      emp.techLevel >= 14 &&
      rng.chance(0.018)
    ) {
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
