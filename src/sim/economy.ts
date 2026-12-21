import type {
  Empire,
  Planet,
  PlanetBiome,
  PlanetEconomy,
  ResourceBundle,
  ResourceType,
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
  Alpine: 1.45,
  Barren: 1.3,
  BarrenCold: 1.25,
  Molten: 1.35,
  Desert: 1.2,
  Arid: 1.15,
  Relic: 1.25,
  Tomb: 1.1,
  Shattered: 1.4,
  Continental: 1.0,
  Savanna: 1.0,
  Tundra: 1.05,
  Arctic: 1.0,
  Tropical: 0.9,
  Ocean: 0.75,
  Gaia: 1.1,
  Toxic: 0.85,
  Frozen: 0.8,
  Ecumenopolis: 0.25, // crust paved over
  GasGiant: 0.15,
  IceGiant: 0.2,
};

/**
 * Computes a planet's maximum production capacity for all 6 resources based on
 * its biome, size, mineral/energy deposits, and controlling nation's tech level.
 */
export function computePlanetCapacity(
  planet: Pick<Planet, 'biome' | 'size' | 'minerals' | 'energy' | 'habitability'>,
  techLevel = 1
): ResourceBundle {
  const techMult = 1 + Math.max(0, techLevel - 1) * 0.06;
  const sizeFactor = Math.max(0.5, planet.size / 14);
  const foodMult = BIOME_FOOD_MULT[planet.biome] ?? 0;
  const oreMult = BIOME_ORE_MULT[planet.biome] ?? 0.5;
  const isEcu = planet.biome === 'Ecumenopolis';
  const isRelic = planet.biome === 'Relic';
  const isHabitable = planet.habitability > 0 || isEcu;

  const food = isHabitable
    ? round2(sizeFactor * 12.5 * foodMult * techMult)
    : 0;

  const ore = round2(sizeFactor * (3.5 + planet.minerals * 1.15) * oreMult * techMult);

  const energyBonus = isEcu ? 2.8 : planet.biome === 'Molten' || planet.biome === 'Desert' ? 1.35 : 1.0;
  const energy = round2(sizeFactor * (3.2 + planet.energy * 1.1) * energyBonus * techMult);

  // Industrial manufacturing capacity (alloys, munitions, consumer goods)
  const indBase = isHabitable ? sizeFactor * 5.2 * techMult : 0;
  const indMult = isEcu ? 4.8 : isRelic ? 1.85 : 1.0;

  const alloys = round2(indBase * 1.05 * indMult);
  const consumerGoods = round2(indBase * 1.15 * indMult);
  const munitions = round2(indBase * 0.75 * indMult);

  return {
    food,
    ore,
    alloys,
    energy,
    munitions,
    consumerGoods,
  };
}

export function createInitialPlanetEconomy(
  planet: Pick<Planet, 'biome' | 'size' | 'minerals' | 'energy' | 'habitability'>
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

interface ColonyNode {
  system: StarSystem;
  planet: Planet;
  empireId: string;
  techLevel: number;
}

/**
 * Runs one full galactic economy & trade simulation tick:
 * 1. Updates every planet's capacity for its current biome & tech level.
 * 2. Computes capacity-bounded primary extraction (Food, Ore, Energy).
 * 3. Trades surplus primary goods intra-empire and inter-empire (allies/neutrals).
 * 4. Computes capacity- & input-bounded manufacturing (Alloys, Consumer Goods, Munitions).
 * 5. Trades surplus manufactured goods intra-empire and inter-empire.
 * 6. Enforces the hard food-sustained population cap on every planet!
 */
export function simulateEconomyTick(
  systems: StarSystem[],
  empires: Empire[],
  growPopulations = true
): TradeRoute[] {
  const empireById = new Map(empires.map((e) => [e.id, e]));
  const colonies: ColonyNode[] = [];

  for (const sys of systems) {
    for (const p of sys.planets) {
      const empId = p.colonyEmpireId;
      const emp = empId ? empireById.get(empId) : null;
      const tech = emp ? emp.techLevel : 1;

      // Refresh capacity (e.g. after Ecumenopolis ascension or tech growth)
      p.economy.capacity = computePlanetCapacity(p, tech);
      p.economy.production = emptyBundle();
      p.economy.consumption = emptyBundle();
      p.economy.tradeNet = emptyBundle();

      if (emp && empId) {
        colonies.push({ system: sys, planet: p, empireId: empId, techLevel: tech });
      } else if (p.populationBillions > 0) {
        // Pre-FTL native world: strictly self-reliant on its own food capacity!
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

  // 1. Primary Extraction (Food, Ore, Energy) — bounded strictly by capacity & workforce
  for (const node of colonies) {
    const { planet } = node;
    const cap = planet.economy.capacity;
    const pop = Math.max(0.25, planet.populationBillions);
    // Workforce utilization rises smoothly toward 100% as population approaches planet size
    const workforceRatio = Math.min(1, 0.35 + (pop / Math.max(4, planet.size * 0.65)) * 0.65);

    planet.economy.production.food = round2(Math.min(cap.food, cap.food * workforceRatio));
    planet.economy.production.ore = round2(Math.min(cap.ore, cap.ore * workforceRatio));
    planet.economy.production.energy = round2(Math.min(cap.energy, cap.energy * workforceRatio));

    // Base population consumption
    planet.economy.consumption.food = round2(pop * 1.0);
    planet.economy.consumption.consumerGoods = round2(pop * 0.52);
    planet.economy.consumption.energy = round2(pop * 0.38);
  }

  const tradeRoutes: TradeRoute[] = [];
  let routeCounter = 0;

  const canTradeBetween = (empA: string, empB: string): boolean => {
    if (empA === empB) return true;
    const a = empireById.get(empA);
    const b = empireById.get(empB);
    if (!a || !b || a.status !== 'Active' || b.status !== 'Active') return false;
    if (a.rivals.includes(empB) || b.rivals.includes(empA)) return false;
    return true;
  };

  /**
   * Matches surplus exporter planets with deficit importer planets for a resource.
   * Intra-empire logistics run first, followed by inter-empire trade (allies preferred).
   */
  const runResourceTrade = (
    res: ResourceType,
    getNeed: (node: ColonyNode) => number,
    getSurplus: (node: ColonyNode) => number
  ) => {
    const exporters = colonies
      .map((node) => ({ node, avail: getSurplus(node) }))
      .filter((x) => x.avail > 0.25)
      .sort((a, b) => b.avail - a.avail);

    const importers = colonies
      .map((node) => ({ node, need: getNeed(node) }))
      .filter((x) => x.need > 0.15)
      .sort((a, b) => b.need - a.need);

    // Phase A: Intra-empire logistics (same empire first)
    for (const imp of importers) {
      if (imp.need <= 0.05) continue;
      for (const exp of exporters) {
        if (exp.avail <= 0.05) continue;
        if (exp.node.empireId !== imp.node.empireId) continue;
        if (exp.node.planet.id === imp.node.planet.id) continue;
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
        if (qty >= 0.8 && exp.node.system.id !== imp.node.system.id) {
          tradeRoutes.push({
            id: `tr-${routeCounter++}`,
            fromSystemId: exp.node.system.id,
            toSystemId: imp.node.system.id,
            fromEmpireId: exp.node.empireId,
            toEmpireId: imp.node.empireId,
            resource: res,
            amount: qty,
            isInterEmpire: false,
          });
        }
        if (imp.need <= 0.05) break;
      }
    }

    // Phase B: Inter-empire trade (allies & neutral nations)
    for (const imp of importers) {
      if (imp.need <= 0.05) continue;
      for (const exp of exporters) {
        if (exp.avail <= 0.05) continue;
        if (exp.node.empireId === imp.node.empireId) continue;
        if (!canTradeBetween(exp.node.empireId, imp.node.empireId)) continue;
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
        if (qty >= 0.8) {
          tradeRoutes.push({
            id: `tr-${routeCounter++}`,
            fromSystemId: exp.node.system.id,
            toSystemId: imp.node.system.id,
            fromEmpireId: exp.node.empireId,
            toEmpireId: imp.node.empireId,
            resource: res,
            amount: qty,
            isInterEmpire: true,
          });
        }
        if (imp.need <= 0.05) break;
      }
    }
  };

  // 2. Trade primary resources (Food first so Ecumenopoleis & populous worlds get fed!)
  runResourceTrade(
    'food',
    (n) => {
      // Request enough food for current population + room to grow (especially on Ecumenopoleis)
      const desired =
        n.planet.biome === 'Ecumenopolis'
          ? Math.max(n.planet.populationBillions * 1.15, n.planet.size * 1.6)
          : n.planet.populationBillions * 1.05;
      return Math.max(0, desired - n.planet.economy.production.food);
    },
    (n) => Math.max(0, n.planet.economy.production.food - n.planet.populationBillions * 1.05)
  );

  // Trade raw Ore & Energy to industrial hubs (Ecumenopoleis / Forge worlds) before manufacturing
  runResourceTrade(
    'ore',
    (n) => {
      const oreNeededForIndustry =
        n.planet.economy.capacity.alloys * 0.7 + n.planet.economy.capacity.consumerGoods * 0.5;
      return Math.max(0, oreNeededForIndustry - n.planet.economy.production.ore);
    },
    (n) => {
      const localNeed =
        n.planet.economy.capacity.alloys * 0.7 + n.planet.economy.capacity.consumerGoods * 0.5;
      return Math.max(0, n.planet.economy.production.ore - localNeed);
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

  // 3. Secondary Manufacturing (Consumer Goods, Alloys, Munitions)
  // Strictly bounded by BOTH planetary capacity AND available Ore / Energy / Alloys inputs!
  for (const node of colonies) {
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

    // Consumer Goods (0.55 ore + 0.35 energy per unit)
    const maxCGByCap = cap.consumerGoods * workforceRatio;
    const maxCGByInputs = Math.min(availOre / 0.55, availEnergy / 0.35);
    const cgProd = round2(Math.max(0, Math.min(cap.consumerGoods, maxCGByCap, maxCGByInputs)));
    eco.production.consumerGoods = cgProd;
    availOre = Math.max(0, availOre - cgProd * 0.55);
    availEnergy = Math.max(0, availEnergy - cgProd * 0.35);
    eco.consumption.ore = round2(eco.consumption.ore + cgProd * 0.55);
    eco.consumption.energy = round2(eco.consumption.energy + cgProd * 0.35);

    // Alloys (0.75 ore + 0.45 energy per unit)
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

    // Munitions (0.45 alloys + 0.35 energy per unit)
    const maxMunByCap = cap.munitions * workforceRatio;
    const maxMunByInputs = Math.min(alloysProd / 0.45, availEnergy / 0.35);
    const munProd = round2(Math.max(0, Math.min(cap.munitions, maxMunByCap, maxMunByInputs)));
    eco.production.munitions = munProd;
    eco.consumption.alloys = round2(eco.consumption.alloys + munProd * 0.45);
    eco.consumption.energy = round2(eco.consumption.energy + munProd * 0.35);
    eco.consumption.munitions = round2(pop * 0.12);
  }

  // 4. Trade manufactured goods (Consumer Goods, Alloys, Munitions)
  runResourceTrade(
    'consumerGoods',
    (n) => Math.max(0, n.planet.economy.consumption.consumerGoods - n.planet.economy.production.consumerGoods),
    (n) => Math.max(0, n.planet.economy.production.consumerGoods - n.planet.economy.consumption.consumerGoods)
  );
  runResourceTrade(
    'alloys',
    (n) => Math.max(0, n.planet.economy.consumption.alloys - n.planet.economy.production.alloys),
    (n) => Math.max(0, n.planet.economy.production.alloys - n.planet.economy.consumption.alloys)
  );
  runResourceTrade(
    'munitions',
    (n) => Math.max(0, n.planet.economy.consumption.munitions - n.planet.economy.production.munitions),
    (n) => Math.max(0, n.planet.economy.production.munitions - n.planet.economy.consumption.munitions)
  );

  // 5. HARD FOOD-SUSTAINED POPULATION CAP:
  // A planet can NEVER sustain a population larger than (local food produced + food imported)!
  for (const node of colonies) {
    const { planet } = node;
    const eco = planet.economy;
    const foodAvailable = round2(Math.max(0, eco.production.food + eco.tradeNet.food));
    eco.foodSustainedPop = foodAvailable;

    if (planet.populationBillions > foodAvailable) {
      // Starvation / contraction down to what local food + trade can sustain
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

  // 6. Aggregate Empire-Wide Economy & Link Alloys/Munitions to Fleet Power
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

    for (const r of ALL_RESOURCES) {
      net[r] = round2(prod[r] + tradeNet[r] - cons[r]);
    }

    emp.economy = { production: prod, consumption: cons, tradeNet, net };
  }

  // Keep top 90 most significant trade routes for clean visualization & serialization
  tradeRoutes.sort((a, b) => b.amount - a.amount);
  return tradeRoutes.slice(0, 90);
}
