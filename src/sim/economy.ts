import type {
  Empire,
  GalaxyData,
  Hyperlane,
  Moon,
  Planet,
  PlanetBiome,
  PlanetEconomy,
  ResourceBundle,
  ResourceType,
  SpaceStation,
  StarSystem,
  TradeRoute,
} from '../types/galaxy';

export const ALL_RESOURCES: ResourceType[] = [
  'food',
  'ore',
  'alloys',
  'energy',
  'munitions',
  'consumerGoods',
];

export const RESOURCE_META: Record<
  ResourceType,
  { label: string; short: string; color: string }
> = {
  food: { label: 'Food', short: 'Food', color: '#4ade80' },
  ore: { label: 'Ore', short: 'Ore', color: '#f97316' },
  alloys: { label: 'Alloys', short: 'Alloys', color: '#a78bfa' },
  energy: { label: 'Energy', short: 'Energy', color: '#facc15' },
  munitions: { label: 'Munitions', short: 'Munit.', color: '#f87171' },
  consumerGoods: { label: 'Consumer Goods', short: 'Goods', color: '#38bdf8' },
};

export function emptyBundle(): ResourceBundle {
  return {
    food: 0,
    ore: 0,
    alloys: 0,
    energy: 0,
    munitions: 0,
    consumerGoods: 0,
  };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

const BIOME_FOOD_MULT: Record<PlanetBiome, number> = {
  Gaia: 1.75,
  Tropical: 1.4,
  Continental: 1.35,
  Ocean: 1.25,
  Savanna: 1.05,
  Arid: 0.72,
  Tundra: 0.72,
  Desert: 0.55,
  Alpine: 0.58,
  Arctic: 0.5,
  Relic: 0.45,
  Tomb: 0.35,
  // Ecumenopolis has zero natural agriculture — must import food via trade!
  Ecumenopolis: 0,
  Molten: 0,
  Toxic: 0,
  Barren: 0,
  BarrenCold: 0,
  Frozen: 0,
  GasGiant: 0,
  IceGiant: 0,
  Shattered: 0,
};

const BIOME_ORE_MULT: Record<PlanetBiome, number> = {
  Shattered: 1.85,
  Molten: 1.55,
  Alpine: 1.45,
  Barren: 1.4,
  BarrenCold: 1.35,
  Desert: 1.2,
  Relic: 1.25,
  Arid: 1.15,
  Toxic: 1.15,
  Tomb: 1.1,
  Gaia: 1.1,
  Tundra: 1.05,
  Continental: 1.0,
  Savanna: 1.0,
  Arctic: 1.0,
  Frozen: 0.95,
  Tropical: 0.9,
  Ocean: 0.75,
  IceGiant: 0.45,
  GasGiant: 0.35,
  Ecumenopolis: 0.25,
};

const BIOME_ENERGY_MULT: Record<PlanetBiome, number> = {
  Ecumenopolis: 2.8,
  GasGiant: 1.9,
  Molten: 1.65,
  IceGiant: 1.55,
  Toxic: 1.4,
  Desert: 1.35,
  Frozen: 1.25,
  Shattered: 1.15,
  Arid: 1.15,
  Relic: 1.15,
  Gaia: 1.1,
  Savanna: 1.05,
  Continental: 1.0,
  Tropical: 1.0,
  Ocean: 0.95,
  Barren: 0.95,
  BarrenCold: 0.9,
  Alpine: 0.95,
  Tundra: 0.9,
  Arctic: 0.85,
  Tomb: 0.9,
};

export function isUninhabitablePlanet(
  planet: Pick<Planet, 'habitability' | 'biome'>
): boolean {
  return planet.habitability <= 0 && planet.biome !== 'Ecumenopolis';
}

export function isHarvestingStation(station: Pick<SpaceStation, 'type'>): boolean {
  return station.type === 'MiningHub' || station.type === 'EnergyHarvester';
}

export function getPlanetHarvesters(sys: StarSystem, planetId: string): SpaceStation[] {
  return sys.stations.filter(
    (st) => st.targetPlanetId === planetId && isHarvestingStation(st) && st.empireId !== null
  );
}

/**
 * Computes a planet's maximum production capacity for all 6 resources based on
 * its biome, size, mineral/energy deposits, moon yields, and controlling nation's tech level.
 * Uninhabitable bodies carry rich Ore & Energy deposits that require orbital harvesting stations.
 */
export function computePlanetCapacity(
  planet: Pick<Planet, 'biome' | 'size' | 'minerals' | 'energy' | 'habitability'> & {
    moons?: Moon[];
  },
  techLevel = 1
): ResourceBundle {
  const techMult = 1 + Math.max(0, techLevel - 1) * 0.06;
  const sizeFactor = Math.max(0.5, planet.size / 14);
  const foodMult = BIOME_FOOD_MULT[planet.biome] ?? 0;
  const oreMult = BIOME_ORE_MULT[planet.biome] ?? 0.5;
  const energyBonus = BIOME_ENERGY_MULT[planet.biome] ?? 1.0;
  const isEcu = planet.biome === 'Ecumenopolis';
  const isRelic = planet.biome === 'Relic';
  const isHabitable = planet.habitability > 0 || isEcu;

  // Include natural satellite (moon) mineral & energy yields in the body's orbital deposit capacity!
  let moonOreBonus = 0;
  let moonEnergyBonus = 0;
  if (planet.moons && planet.moons.length > 0) {
    for (const m of planet.moons) {
      moonOreBonus += (m.ore ?? (m.biome === 'Volcanic' ? 4 : m.biome === 'Barren' ? 3 : 2)) * 0.45;
      moonEnergyBonus +=
        (m.energy ?? (m.biome === 'Volcanic' || m.biome === 'Toxic' ? 4 : m.biome === 'Ice' ? 3 : 1.5)) *
        0.45;
    }
  }

  const food = isHabitable ? round2(sizeFactor * 12.5 * foodMult * techMult) : 0;
  const ore = round2(
    (sizeFactor * (3.5 + planet.minerals * 1.15) * oreMult + moonOreBonus) * techMult
  );
  const energy = round2(
    (sizeFactor * (3.2 + planet.energy * 1.1) * energyBonus + moonEnergyBonus) * techMult
  );

  const indBase = isHabitable ? sizeFactor * 5.2 * techMult : 0;
  const indMult = isEcu ? 4.8 : isRelic ? 1.85 : 1.0;

  return {
    food,
    ore,
    alloys: round2(indBase * 1.05 * indMult),
    energy,
    munitions: round2(indBase * 0.75 * indMult),
    consumerGoods: round2(indBase * 1.15 * indMult),
  };
}

export function createInitialPlanetEconomy(
  planet: Pick<Planet, 'biome' | 'size' | 'minerals' | 'energy' | 'habitability'> & {
    moons?: Moon[];
  }
): PlanetEconomy {
  const capacity = computePlanetCapacity(planet, 1);
  return {
    capacity,
    production: emptyBundle(),
    consumption: emptyBundle(),
    tradeNet: emptyBundle(),
    foodSustainedPop: capacity.food,
  };
}

export interface EconomyTickResult {
  tradeRoutes: TradeRoute[];
  famineColonies: {
    systemId: string;
    planetName: string;
    empireId: string;
    lostPop: number;
  }[];
  /** Keyed by sorted "empA|empB" -> total inter-empire traded volume */
  interEmpireTradeVolume: Map<string, number>;
}

interface ColonyNode {
  system: StarSystem;
  planet: Planet;
  empireId: string;
  techLevel: number;
  isOrbitalHarvester: boolean;
  harvesterOreRatio: number;
  harvesterEnergyRatio: number;
}

export function buildHyperlaneAdjacency(
  systems: StarSystem[],
  hyperlanes: Hyperlane[]
): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const s of systems) adj.set(s.id, []);
  for (const lane of hyperlanes) {
    adj.get(lane.from)?.push(lane.to);
    adj.get(lane.to)?.push(lane.from);
  }
  return adj;
}

/**
 * Single-source BFS from `sourceSysId` returning shortest hop distances & parent pointers
 * to all reachable systems within `maxHops` along hyperlanes, avoiding intermediate systems
 * controlled by rivals of `sourceEmpId`.
 */
function buildReachabilityTree(
  sourceSysId: string,
  sourceEmpId: string,
  adj: Map<string, string[]>,
  systemById: Map<string, StarSystem>,
  empireById: Map<string, Empire>,
  maxHops = 10
): { dist: Map<string, number>; parent: Map<string, string> } {
  const emp = empireById.get(sourceEmpId);
  const dist = new Map<string, number>([[sourceSysId, 0]]);
  const parent = new Map<string, string>();
  let frontier: string[] = [sourceSysId];

  for (let depth = 0; depth < maxHops && frontier.length > 0; depth++) {
    const nextFrontier: string[] = [];
    for (const curr of frontier) {
      const neighbors = adj.get(curr);
      if (!neighbors) continue;
      for (const nb of neighbors) {
        if (dist.has(nb)) continue;
        // Never transit through a hostile rival empire's space (blockade!), unless we hold a foothold there
        const nbSys = systemById.get(nb);
        const owner = nbSys?.empireId;
        const hasFoothold =
          !!nbSys &&
          (nbSys.planets.some((p) => p.colonyEmpireId === sourceEmpId) ||
            nbSys.stations.some((st) => st.empireId === sourceEmpId));
        if (!hasFoothold && owner && emp && emp.rivals.includes(owner)) continue;
        dist.set(nb, depth + 1);
        parent.set(nb, curr);
        nextFrontier.push(nb);
      }
    }
    frontier = nextFrontier;
  }

  return { dist, parent };
}

function reconstructPath(
  fromSysId: string,
  toSysId: string,
  parentFromTarget: Map<string, string>
): string[] {
  // parentFromTarget is rooted at toSysId, so walking parent pointers from fromSysId reaches toSysId!
  const path: string[] = [fromSysId];
  let curr = fromSysId;
  let guard = 0;
  while (curr !== toSysId && guard++ < 24) {
    const next = parentFromTarget.get(curr);
    if (!next) break;
    path.push(next);
    curr = next;
  }
  return path;
}

/**
 * Runs one full hyperlane-routed galactic economy & trade simulation tick:
 * 1. Updates planetary capacities for current biome & tech level.
 * 2. Computes capacity-bounded primary extraction (Food, Ore, Energy).
 * 3. Routes surplus primary goods along SAFE HYPERLANE PATHS (blocked by rival empires!).
 * 4. Computes capacity- & input-bounded manufacturing (Alloys, Consumer Goods, Munitions).
 * 5. Routes surplus manufactured goods along safe hyperlanes.
 * 6. Enforces the hard food-sustained population cap & reports famines, stability, and munitions readiness.
 */
export function simulateEconomyTick(
  systems: StarSystem[],
  empires: Empire[],
  adj: Map<string, string[]>,
  growPopulations = true
): EconomyTickResult {
  const empireById = new Map(empires.map((e) => [e.id, e]));
  const systemById = new Map(systems.map((s) => [s.id, s]));
  const colonies: ColonyNode[] = [];

  for (const sys of systems) {
    for (const p of sys.planets) {
      const uninhabitable = isUninhabitablePlanet(p);
      const harvesters = uninhabitable ? getPlanetHarvesters(sys, p.id) : [];
      const primaryHarvester = harvesters[0] ?? null;

      // For uninhabitable bodies, an orbital harvesting station is REQUIRED to extract resources!
      const activeEmpId = uninhabitable
        ? primaryHarvester?.empireId ?? null
        : p.colonyEmpireId;
      const emp = activeEmpId ? empireById.get(activeEmpId) : null;
      const tech = emp ? emp.techLevel : 1;

      p.economy.capacity = computePlanetCapacity(p, tech);
      p.economy.production = emptyBundle();
      p.economy.consumption = emptyBundle();
      p.economy.tradeNet = emptyBundle();

      if (uninhabitable) {
        if (emp && activeEmpId && harvesters.length > 0) {
          const hasMining = harvesters.some((st) => st.type === 'MiningHub');
          const hasEnergy = harvesters.some((st) => st.type === 'EnergyHarvester');
          colonies.push({
            system: sys,
            planet: p,
            empireId: activeEmpId,
            techLevel: tech,
            isOrbitalHarvester: true,
            harvesterOreRatio: hasMining ? 1.0 : 0.55,
            harvesterEnergyRatio: hasEnergy ? 1.0 : 0.55,
          });
        }
      } else if (emp && activeEmpId) {
        colonies.push({
          system: sys,
          planet: p,
          empireId: activeEmpId,
          techLevel: tech,
          isOrbitalHarvester: false,
          harvesterOreRatio: 1,
          harvesterEnergyRatio: 1,
        });
      } else if (p.populationBillions > 0) {
        // Pre-FTL native world: strictly self-reliant on its own food capacity
        const cap = p.economy.capacity;
        const pop = Math.min(p.populationBillions, cap.food);
        p.populationBillions = round2(pop);
        p.economy.production.food = round2(Math.min(cap.food, pop * 1.05));
        p.economy.production.ore = round2(Math.min(cap.ore, pop * 0.3));
        p.economy.production.energy = round2(Math.min(cap.energy, pop * 0.35));
        p.economy.consumption.food = round2(pop);
        p.economy.consumption.energy = round2(pop * 0.3);
        p.economy.foodSustainedPop = p.economy.production.food;
      }
    }
  }

  // 1. Primary Extraction (Food, Ore, Energy) — bounded strictly by capacity & workforce/harvester
  for (const node of colonies) {
    const { planet } = node;
    const cap = planet.economy.capacity;

    if (node.isOrbitalHarvester) {
      // Automated orbital station harvesting an uninhabitable body (zero planetary population!)
      planet.economy.production.food = 0;
      planet.economy.production.ore = round2(Math.min(cap.ore, cap.ore * node.harvesterOreRatio));
      planet.economy.production.energy = round2(
        Math.min(cap.energy, cap.energy * node.harvesterEnergyRatio)
      );
      planet.economy.consumption.energy = round2(Math.min(1.5, cap.energy * 0.08));
      planet.economy.foodSustainedPop = 0;
      continue;
    }

    const pop = Math.max(0.25, planet.populationBillions);
    const workforceRatio = Math.min(1, 0.35 + (pop / Math.max(4, planet.size * 0.65)) * 0.65);

    planet.economy.production.food = round2(Math.min(cap.food, cap.food * workforceRatio));
    planet.economy.production.ore = round2(Math.min(cap.ore, cap.ore * workforceRatio));
    planet.economy.production.energy = round2(Math.min(cap.energy, cap.energy * workforceRatio));

    planet.economy.consumption.food = round2(pop * 1.0);
    planet.economy.consumption.consumerGoods = round2(pop * 0.52);
    planet.economy.consumption.energy = round2(pop * 0.38);
  }

  const tradeRoutes: TradeRoute[] = [];
  const interEmpireTradeVolume = new Map<string, number>();
  const reachCache = new Map<string, { dist: Map<string, number>; parent: Map<string, string> }>();
  let routeCounter = 0;

  const getReachTree = (sysId: string, empId: string) => {
    const key = `${sysId}|${empId}`;
    let tree = reachCache.get(key);
    if (!tree) {
      tree = buildReachabilityTree(sysId, empId, adj, systemById, empireById, 10);
      reachCache.set(key, tree);
    }
    return tree;
  };

  const canTradeBetween = (empA: string, empB: string): boolean => {
    if (empA === empB) return true;
    const a = empireById.get(empA);
    const b = empireById.get(empB);
    if (!a || !b || a.status !== 'Active' || b.status !== 'Active') return false;
    if (a.rivals.includes(empB) || b.rivals.includes(empA)) return false;
    return true;
  };

  /**
   * Matches surplus exporters with deficit importers ONLY along valid, un-blockaded
   * hyperlane paths, preferring fewer hops (local logistics first!).
   */
  const runResourceTrade = (
    res: ResourceType,
    getNeed: (node: ColonyNode) => number,
    getSurplus: (node: ColonyNode) => number
  ) => {
    const exporters = colonies
      .map((node) => ({ node, avail: getSurplus(node) }))
      .filter((x) => x.avail > 0.25);

    const importers = colonies
      .map((node) => ({ node, need: getNeed(node) }))
      .filter((x) => x.need > 0.15)
      .sort((a, b) => b.need - a.need);

    const matchPhase = (intraOnly: boolean) => {
      for (const imp of importers) {
        if (imp.need <= 0.05) continue;
        const tree = getReachTree(imp.node.system.id, imp.node.empireId);

        const candidates: { exp: (typeof exporters)[number]; hops: number }[] = [];
        for (const exp of exporters) {
          if (exp.avail <= 0.05) continue;
          if (exp.node.planet.id === imp.node.planet.id) continue;
          const sameEmp = exp.node.empireId === imp.node.empireId;
          if (intraOnly && !sameEmp) continue;
          if (!intraOnly && sameEmp) continue;
          if (!intraOnly && !canTradeBetween(exp.node.empireId, imp.node.empireId)) continue;

          const hops = tree.dist.get(exp.node.system.id);
          if (hops === undefined) continue;
          candidates.push({ exp, hops });
        }

        candidates.sort((a, b) => {
          if (a.hops !== b.hops) return a.hops - b.hops;
          return b.exp.avail - a.exp.avail;
        });

        for (const { exp } of candidates) {
          if (imp.need <= 0.05) break;
          if (exp.avail <= 0.05) continue;

          const path = reconstructPath(exp.node.system.id, imp.node.system.id, tree.parent);
          // For inter-empire trade, also confirm exporter's rivals don't blockade the transit path
          const isInter = exp.node.empireId !== imp.node.empireId;
          if (isInter && path.length > 2) {
            const expEmp = empireById.get(exp.node.empireId);
            let blocked = false;
            for (let pi = 1; pi < path.length - 1; pi++) {
              const owner = systemById.get(path[pi])?.empireId;
              if (owner && expEmp?.rivals.includes(owner)) {
                blocked = true;
                break;
              }
            }
            if (blocked) continue;
          }

          const qty = round2(Math.min(imp.need, exp.avail));
          if (qty <= 0.05) continue;

          exp.avail = round2(exp.avail - qty);
          imp.need = round2(imp.need - qty);
          exp.node.planet.economy.tradeNet[res] = round2(
            exp.node.planet.economy.tradeNet[res] - qty
          );
          imp.node.planet.economy.tradeNet[res] = round2(
            imp.node.planet.economy.tradeNet[res] + qty
          );

          if (isInter) {
            const pk =
              exp.node.empireId < imp.node.empireId
                ? `${exp.node.empireId}|${imp.node.empireId}`
                : `${imp.node.empireId}|${exp.node.empireId}`;
            interEmpireTradeVolume.set(pk, round2((interEmpireTradeVolume.get(pk) ?? 0) + qty));
          }

          if (qty >= 0.75 && path.length >= 2) {
            tradeRoutes.push({
              id: `tr-${routeCounter++}`,
              fromSystemId: exp.node.system.id,
              toSystemId: imp.node.system.id,
              fromEmpireId: exp.node.empireId,
              toEmpireId: imp.node.empireId,
              resource: res,
              amount: qty,
              isInterEmpire: isInter,
              path,
            });
          }
        }
      }
    };

    matchPhase(true);
    matchPhase(false);
  };

  // 2. Trade primary resources along hyperlanes (Food first so Ecumenopoleis & populous worlds get fed!)
  runResourceTrade(
    'food',
    (n) => {
      const desired =
        n.planet.biome === 'Ecumenopolis'
          ? Math.max(n.planet.populationBillions * 1.15, n.planet.size * 1.6)
          : n.planet.populationBillions * 1.05;
      return Math.max(0, desired - n.planet.economy.production.food);
    },
    (n) => Math.max(0, n.planet.economy.production.food - n.planet.populationBillions * 1.05)
  );

  runResourceTrade(
    'ore',
    (n) => {
      const oreNeed =
        n.planet.economy.capacity.alloys * 0.7 + n.planet.economy.capacity.consumerGoods * 0.5;
      return Math.max(0, oreNeed - n.planet.economy.production.ore);
    },
    (n) => {
      const oreNeed =
        n.planet.economy.capacity.alloys * 0.7 + n.planet.economy.capacity.consumerGoods * 0.5;
      return Math.max(0, n.planet.economy.production.ore - oreNeed);
    }
  );

  runResourceTrade(
    'energy',
    (n) => {
      const eNeed =
        n.planet.economy.consumption.energy +
        n.planet.economy.capacity.alloys * 0.4 +
        n.planet.economy.capacity.consumerGoods * 0.3;
      return Math.max(0, eNeed - n.planet.economy.production.energy);
    },
    (n) => {
      const eNeed =
        n.planet.economy.consumption.energy +
        n.planet.economy.capacity.alloys * 0.4 +
        n.planet.economy.capacity.consumerGoods * 0.3;
      return Math.max(0, n.planet.economy.production.energy - eNeed);
    }
  );

  // 3. Secondary Manufacturing (Consumer Goods, Alloys, Munitions — inhabited worlds only!)
  for (const node of colonies) {
    if (node.isOrbitalHarvester) continue;
    const { planet } = node;
    const eco = planet.economy;
    const cap = eco.capacity;
    const pop = Math.max(0.25, planet.populationBillions);
    const workforceRatio = Math.min(1, 0.35 + (pop / Math.max(4, planet.size * 0.7)) * 0.65);

    let availOre = Math.max(0, eco.production.ore + eco.tradeNet.ore);
    let availEnergy = Math.max(
      0,
      eco.production.energy + eco.tradeNet.energy - eco.consumption.energy
    );

    const maxCGByCap = cap.consumerGoods * workforceRatio;
    const maxCGByInputs = Math.min(availOre / 0.55, availEnergy / 0.35);
    const cgProd = round2(Math.max(0, Math.min(cap.consumerGoods, maxCGByCap, maxCGByInputs)));
    eco.production.consumerGoods = cgProd;
    availOre = Math.max(0, availOre - cgProd * 0.55);
    availEnergy = Math.max(0, availEnergy - cgProd * 0.35);
    eco.consumption.ore = round2(eco.consumption.ore + cgProd * 0.55);
    eco.consumption.energy = round2(eco.consumption.energy + cgProd * 0.35);

    const maxAlloysByCap = cap.alloys * workforceRatio;
    const maxAlloysByInputs = Math.min(availOre / 0.75, availEnergy / 0.45);
    const alloysProd = round2(
      Math.max(0, Math.min(cap.alloys, maxAlloysByCap, maxAlloysByInputs))
    );
    eco.production.alloys = alloysProd;
    availOre = Math.max(0, availOre - alloysProd * 0.75);
    availEnergy = Math.max(0, availEnergy - alloysProd * 0.45);
    eco.consumption.ore = round2(eco.consumption.ore + alloysProd * 0.75);
    eco.consumption.energy = round2(eco.consumption.energy + alloysProd * 0.45);

    const maxMunByCap = cap.munitions * workforceRatio;
    const maxMunByInputs = Math.min(alloysProd / 0.45, availEnergy / 0.35);
    const munProd = round2(Math.max(0, Math.min(cap.munitions, maxMunByCap, maxMunByInputs)));
    eco.production.munitions = munProd;
    eco.consumption.alloys = round2(eco.consumption.alloys + munProd * 0.45);
    eco.consumption.energy = round2(eco.consumption.energy + munProd * 0.35);
    eco.consumption.munitions = round2(pop * 0.12);
  }

  // 4. Trade manufactured goods along hyperlanes
  runResourceTrade(
    'consumerGoods',
    (n) =>
      Math.max(
        0,
        n.planet.economy.consumption.consumerGoods - n.planet.economy.production.consumerGoods
      ),
    (n) =>
      Math.max(
        0,
        n.planet.economy.production.consumerGoods - n.planet.economy.consumption.consumerGoods
      )
  );
  runResourceTrade(
    'alloys',
    (n) => Math.max(0, n.planet.economy.consumption.alloys - n.planet.economy.production.alloys),
    (n) => Math.max(0, n.planet.economy.production.alloys - n.planet.economy.consumption.alloys)
  );
  runResourceTrade(
    'munitions',
    (n) =>
      Math.max(0, n.planet.economy.consumption.munitions - n.planet.economy.production.munitions),
    (n) =>
      Math.max(0, n.planet.economy.production.munitions - n.planet.economy.consumption.munitions)
  );

  // 5. HARD FOOD-SUSTAINED POPULATION CAP & FAMINE DETECTION
  const famineColonies: EconomyTickResult['famineColonies'] = [];
  for (const node of colonies) {
    if (node.isOrbitalHarvester) continue;
    const { planet, system, empireId } = node;
    const eco = planet.economy;
    const foodAvailable = round2(Math.max(0, eco.production.food + eco.tradeNet.food));
    eco.foodSustainedPop = foodAvailable;

    if (planet.populationBillions > foodAvailable) {
      const lostPop = round2(planet.populationBillions - foodAvailable);
      if (lostPop >= 1.8) {
        famineColonies.push({
          systemId: system.id,
          planetName: planet.name,
          empireId,
          lostPop,
        });
      }
      planet.populationBillions = round2(Math.max(0, foodAvailable));
      eco.consumption.food = planet.populationBillions;
    } else if (growPopulations) {
      const isEcu = planet.biome === 'Ecumenopolis';
      const physicalCap = isEcu
        ? Math.max(35, planet.size * 3.8)
        : Math.max(2.0, (planet.habitability / 100) * planet.size * 1.1);
      const hardCap = Math.min(physicalCap, foodAvailable);

      const cgSupply = eco.production.consumerGoods + eco.tradeNet.consumerGoods;
      const livingStandardFactor =
        eco.consumption.consumerGoods > 0
          ? Math.min(1.1, Math.max(0.25, cgSupply / eco.consumption.consumerGoods))
          : 1;

      if (planet.populationBillions < hardCap) {
        const baseStep = isEcu ? 2.2 : 0.65;
        const nextPop = Math.min(
          hardCap,
          planet.populationBillions + baseStep * livingStandardFactor
        );
        planet.populationBillions = round2(nextPop);
        eco.consumption.food = planet.populationBillions;
      }
    }
  }

  // 6. Aggregate Empire-Wide Economy, Stability & Munitions Combat Readiness
  for (const emp of empires) {
    const prod = emptyBundle();
    const cons = emptyBundle();
    const tradeNet = emptyBundle();
    const net = emptyBundle();

    for (const node of colonies) {
      if (node.empireId !== emp.id) continue;
      const eco = node.planet.economy;
      for (const r of ALL_RESOURCES) {
        prod[r] = round2(prod[r] + eco.production[r]);
        cons[r] = round2(cons[r] + eco.consumption[r]);
        tradeNet[r] = round2(tradeNet[r] + eco.tradeNet[r]);
      }
    }

    // Credit stellar Dyson Swarms with direct solar energy harvesting
    for (const sys of systems) {
      for (const st of sys.stations) {
        if (st.empireId === emp.id && st.type === 'DysonSwarm') {
          prod.energy = round2(prod.energy + 35);
        }
      }
    }

    for (const r of ALL_RESOURCES) {
      net[r] = round2(prod[r] + tradeNet[r] - cons[r]);
    }

    const foodRatio =
      cons.food > 0 ? Math.min(1.15, (prod.food + tradeNet.food) / cons.food) : 1;
    const cgRatio =
      cons.consumerGoods > 0
        ? Math.min(1.15, (prod.consumerGoods + tradeNet.consumerGoods) / cons.consumerGoods)
        : 1;
    const energyRatio =
      cons.energy > 0 ? Math.min(1.15, (prod.energy + tradeNet.energy) / cons.energy) : 1;
    const munitionsRatio =
      cons.munitions > 0
        ? round2(Math.min(1.25, Math.max(0.45, (prod.munitions + tradeNet.munitions) / cons.munitions)))
        : 1;

    const stability = Math.max(
      10,
      Math.min(100, Math.round(foodRatio * 45 + cgRatio * 35 + energyRatio * 20))
    );

    emp.economy = {
      production: prod,
      consumption: cons,
      tradeNet,
      net,
      stability,
      munitionsRatio,
    };
  }

  tradeRoutes.sort((a, b) => b.amount - a.amount);
  return {
    tradeRoutes: tradeRoutes.slice(0, 90),
    famineColonies,
    interEmpireTradeVolume,
  };
}

/**
 * Reactively recomputes the entire galaxy's economy & hyperlane trade corridors
 * after live Map Editor mutations (painting territory or adding/removing hyperlanes).
 */
export function recomputeLiveEconomy(galaxy: GalaxyData): GalaxyData {
  // Deep-clone only the mutable systems/planets/stations/empires slices needed by simulateEconomyTick,
  // preserving per-planet & per-station multi-nation ownership inside shared systems!
  const clonedSystems: StarSystem[] = galaxy.systems.map((s) => ({
    ...s,
    stations: s.stations.map((st) => ({ ...st })),
    planets: s.planets.map((p) => ({
      ...p,
      economy: {
        capacity: { ...p.economy.capacity },
        production: { ...p.economy.production },
        consumption: { ...p.economy.consumption },
        tradeNet: { ...p.economy.tradeNet },
        foodSustainedPop: p.economy.foodSustainedPop,
      },
    })),
  }));

  const clonedEmpires: Empire[] = galaxy.empires.map((e) => ({ ...e }));
  const adj = buildHyperlaneAdjacency(clonedSystems, galaxy.hyperlanes);
  const { tradeRoutes } = simulateEconomyTick(clonedSystems, clonedEmpires, adj, false);

  return {
    ...galaxy,
    systems: clonedSystems,
    empires: clonedEmpires,
    tradeRoutes,
  };
}
