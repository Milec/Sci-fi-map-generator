import type {
  Army,
  Empire, EmpireUpkeepBreakdown, FiscalHealth, GalaxyData, Hyperlane, LaneTier, MilitaryFleet, Moon, Planet,
  PlanetBiome, PlanetEconomy, ResourceBundle, ResourceType, SpaceStation, SpaceStationType, Species, StarSystem,
  TradeFleet, TradeRoute,
} from '../types/galaxy';
import { bestTiers, indexLanes, laneBetween, type LaneIndex, tierOf } from './roads';
import { techEffects, type TechEffects } from './technology';
import { quietWorld, worldEffects, type QuietWorld } from './features';
import { specialtyOutput } from './specialties';
import { assignWork, growPopulation, growthTraits, killPeople, summarizePopulation } from './population';
import { buildTradeFleetsFromRoutes, computeEmpireNavalCapacity, reconcileGalaxyMilitaryFleets } from './fleets';
import { round2 } from './util';
import { deployArmies } from './armies';
import { KEEP, TROOPS } from './troops';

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

function emptyBundle(): ResourceBundle {
  return {
    food: 0,
    ore: 0,
    alloys: 0,
    energy: 0,
    munitions: 0,
    consumerGoods: 0,
  };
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

function isHarvestingStation(station: Pick<SpaceStation, 'type'>): boolean {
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
function computePlanetCapacity(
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

const STATION_UPKEEP: Record<SpaceStationType, Partial<ResourceBundle>> = {
  Starport: { alloys: 1.15, energy: 2.1, munitions: 0.4 },
  Citadel: { alloys: 1.9, energy: 2.9, munitions: 1.35 },
  ResearchArray: { alloys: 0.45, energy: 2.4, consumerGoods: 1.35 },
  MiningHub: { alloys: 0.5, energy: 1.35 },
  EnergyHarvester: { alloys: 0.6, energy: 0.45 },
  JumpGate: { alloys: 1.6, energy: 4.8 },
  DysonSwarm: { alloys: 4.2 },
};

export interface EconomyTickResult {
  tradeRoutes: TradeRoute[];
  tradeFleets: TradeFleet[];
  famineColonies: {
    systemId: string;
    planetName: string;
    empireId: string;
    lostPop: number;
  }[];
  /** Every shipment with the way it took, including those too small to list as routes */
  flows: { path: string[]; amount: number }[];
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
  /** What it could not make for itself, and goods bought times the lanes they crossed */
  missing?: Partial<ResourceBundle>;
  haul?: Partial<ResourceBundle>;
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

/** Systems by their place in the list, which is much quicker to look up than their names */
interface Way { to: number; cost: number }
interface ReachTree { dist: Int16Array; parent: Int32Array }

const TRADE_REACH = 60;
const LANE_COST: Record<LaneTier, number> = { 1: 6, 2: 5, 3: 4, 4: 3 };
/** Ports on busy roads get more out of the same factories. */
const PORT_BONUS: Record<LaneTier, number> = { 1: 0, 2: 0.03, 3: 0.08, 4: 0.15 };

/**
 * Quickest ways from one system to all systems a freighter can profitably reach. Wider lanes cost
 * less of the budget, so trade carries twice as far on hyperways. Avoids intermediate systems
 * controlled by rivals of the nation trading.
 */
function buildReachabilityTree(source: number, empId: string, rivals: Set<string>, systems: StarSystem[], ways: Way[][]): ReachTree {
  const dist = new Int16Array(systems.length).fill(-1);
  const parent = new Int32Array(systems.length).fill(-1);
  // One list of systems for each unit of the budget: ten local lanes, or twenty hyperways
  const waves: number[][] = [[source]];
  dist[source] = 0;

  for (let spent = 0; spent < waves.length; spent++) {
    for (const curr of waves[spent] ?? []) {
      if (dist[curr] !== spent) continue;
      for (const { to: nb, cost: toll } of ways[curr]) {
        const cost = spent + toll;
        if (cost > TRADE_REACH || (dist[nb] >= 0 && cost >= dist[nb])) continue;
        // Never transit through a hostile rival empire's space (blockade!); adjacent footholds may be endpoints only
        const nbSys = systems[nb];
        const isHostilePrimary = !!nbSys.empireId && rivals.has(nbSys.empireId);
        if (isHostilePrimary && !nbSys.planets.some((p) => p.colonyEmpireId === empId) && !nbSys.stations.some((st) => st.empireId === empId)) continue;
        dist[nb] = cost;
        parent[nb] = curr;
        if (!isHostilePrimary) (waves[cost] ??= []).push(nb);
      }
    }
  }

  return { dist, parent };
}

/** The way from a system to the one the tree grew from. */
function reconstructPath(from: number, to: number, parent: Int32Array): number[] {
  const path = [from];
  let curr = from;
  let guard = 0;
  while (curr !== to && guard++ < 24) {
    const next = parent[curr];
    if (next < 0) break;
    path.push(next);
    curr = next;
  }
  return path;
}

/** What a world without any special feature yields of food, ore, and energy. */
const PLAIN = 0.9;
/** Share of a planet's energy and ore that each settled moon uses. */
const MOON_SUPPLY = 0.1;

/**
 * Runs one full hyperlane-routed galactic economy & trade simulation tick:
 * 1. Updates planetary capacities for current biome & tech level.
 * 2. Computes capacity-bounded primary extraction (Food, Ore, Energy).
 * 3. Routes surplus primary goods along SAFE HYPERLANE PATHS (blocked by rival empires!).
 * 4. Computes capacity- & input-bounded manufacturing (Alloys, Consumer Goods, Munitions).
 * 5. Routes surplus manufactured goods along safe hyperlanes.
 * 6. Enforces the hard food-sustained population cap & reports famines, stability, and munitions readiness.
 */
/**
 * What a good costs on one world, where 100 is normal. Plenty at home makes it cheap, freight adds a
 * little for every lane it crossed, and whatever nobody could deliver drives the price up steeply.
 */
function priceAt(node: ColonyNode, peopled: boolean): ResourceBundle {
  const { economy: eco } = node.planet;
  const prices = emptyBundle();
  for (const r of ALL_RESOURCES) {
    const made = eco.production[r];
    const bought = Math.max(0, eco.tradeNet[r]);
    const missing = peopled ? node.missing?.[r] ?? 0 : 0;
    const wanted = Math.max(missing + made, eco.consumption[r], 0.05);
    const short = Math.max(0, missing - bought) / wanted;
    const plenty = missing > 0.05 ? 1 : Math.max(0.55, (Math.max(0.05, eco.consumption[r]) / Math.max(0.05, made)) ** 0.2);
    const haul = bought > 0 ? ((node.haul?.[r] ?? 0) / bought) * Math.min(1, bought / wanted) : 0;
    prices[r] = Math.round(100 * plenty * (1 + short * 2.6 + Math.min(0.9, haul * 0.045)));
  }
  return prices;
}

/** Average of what people pay, pushed up when the state itself cannot find enough. */
function nationalPrices(worlds: Planet[], wanted: ResourceBundle, made: ResourceBundle, traded: ResourceBundle): ResourceBundle | undefined {
  const lived = worlds.filter((p) => p.economy.prices);
  if (lived.length === 0) return undefined;
  const people = lived.reduce((n, p) => n + p.populationBillions, 0) || 1;
  const prices = emptyBundle();
  for (const r of ALL_RESOURCES) {
    const paid = lived.reduce((n, p) => n + p.economy.prices![r] * p.populationBillions, 0) / people;
    const met = wanted[r] > 0 ? Math.min(1, Math.max(0, (made[r] + traded[r]) / wanted[r])) : 1;
    prices[r] = Math.round(paid * (1 + (1 - met) * 0.9));
  }
  return prices;
}

/** What each empty world was like when its economy was last worked out */
const idle = new WeakMap<PlanetEconomy, QuietWorld>();

export function simulateEconomyTick(
  systems: StarSystem[],
  empires: Empire[],
  adj: Map<string, string[]>,
  /** Species of the galaxy when a generation should pass, or null to leave populations as they are */
  growAs: Species[] | null,
  fleets: MilitaryFleet[] = [],
  roads: LaneIndex = new Map(),
  armies: Army[] = [],
  /** Nations that buy from each other first */
  partners: (a: string, b: string) => boolean = () => false
): EconomyTickResult {
  const ports = bestTiers(roads.values());
  const flows: EconomyTickResult['flows'] = [];
  const at = new Map(systems.map((s, i) => [s.id, i]));
  const ways: Way[][] = systems.map(({ id }) =>
    (adj.get(id) ?? []).filter((to) => at.has(to)).map((to) => {
      const lane = laneBetween(roads, id, to);
      return { to: at.get(to)!, cost: LANE_COST[lane ? tierOf(lane) : 1] };
    })
  );
  const traitsFor = growthTraits({ species: growAs ?? [] });
  const staffing = new Map<string, ReturnType<typeof assignWork>>();
  const empireById = new Map(empires.map((e) => [e.id, e]));
  const systemById = new Map(systems.map((s) => [s.id, s]));
  const colonies: ColonyNode[] = [];
  const effectCache = new Map<string, TechEffects>();
  const effectsOf = (emp: Empire): TechEffects => {
    let fx = effectCache.get(emp.id);
    if (!fx) effectCache.set(emp.id, (fx = techEffects(emp)));
    return fx;
  };

  for (const sys of systems) {
    for (const p of sys.planets) {
      // Nothing changes on a world with nobody on or above it, and most are like that
      const still = !p.colonyEmpireId && !(p.populationBillions > 0) && !sys.stations.some((st) => st.targetPlanetId === p.id) ? quietWorld(p) : null;
      if (still && idle.get(p.economy) === still) continue;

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
      if (emp) {
        const cap = p.economy.capacity;
        const port = 1 + PORT_BONUS[ports.get(sys.id) ?? 1];
        for (const good of ['alloys', 'consumerGoods', 'munitions'] as const) cap[good] = round2(cap[good] * port);
      }
      if (emp?.technologies?.length) {
        const fx = effectsOf(emp);
        const cap = p.economy.capacity;
        cap.food = round2(cap.food * (1 + fx.food));
        cap.ore = round2(cap.ore * (1 + fx.ore));
        cap.energy = round2(cap.energy * (1 + fx.energy));
        cap.alloys = round2(cap.alloys * (1 + fx.industry));
        cap.consumerGoods = round2(cap.consumerGoods * (1 + fx.industry));
        cap.munitions = round2(cap.munitions * (1 + fx.industry));
      }
      const own = still?.effects ?? worldEffects(p);
      const land = p.economy.capacity;
      const craft = specialtyOutput(p);
      // Most worlds have something in their favor, so a plain one yields a little less
      land.food = round2(land.food * (PLAIN + own.food));
      land.ore = round2(land.ore * (PLAIN + own.ore));
      land.energy = round2(land.energy * (PLAIN + own.energy));
      for (const good of ['alloys', 'consumerGoods', 'munitions'] as const) land[good] = round2(land[good] * Math.max(0.2, 1 + own.industry + (craft ? (craft.goods?.[good] ?? 0) * craft.by : 0)));
      if (emp?.governance || emp?.raided || emp?.outsideTrade || emp?.commerce || emp?.finance) {
        const kept = (emp.finance?.output ?? 1) * (emp.governance ?? 1) * (1 - (emp.raided ?? 0)) * (1 + (emp.outsideTrade ?? 0) + (emp.commerce ?? 0));
        const cap = p.economy.capacity;
        for (const good of ['ore', 'alloys', 'consumerGoods', 'munitions'] as const) cap[good] = round2(cap[good] * kept);
      }
      p.economy.production = emptyBundle();
      p.economy.consumption = emptyBundle();
      p.economy.tradeNet = emptyBundle();
      if (still) idle.set(p.economy, still);
      else idle.delete(p.economy);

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
      planet.economy.consumption.energy = round2(Math.min(1.8, cap.energy * 0.1));
      planet.economy.foodSustainedPop = 0;
      continue;
    }

    const pop = Math.max(0.25, planet.populationBillions);
    const staff = assignWork(planet, empireById.get(node.empireId)!);
    staffing.set(planet.id, staff);

    planet.economy.production.food = round2(Math.min(cap.food, cap.food * staff.farming));
    planet.economy.production.ore = round2(Math.min(cap.ore, cap.ore * staff.extraction));
    planet.economy.production.energy = round2(Math.min(cap.energy, cap.energy * staff.extraction));

    planet.economy.consumption.food = round2(pop * 1.0);
    planet.economy.consumption.consumerGoods = round2(pop * 0.64);
    // Settled moons live on what their planet sends up, and so do the ports and mines on them
    const moons = Math.min(2, planet.moons.filter((m) => m.use).length) * MOON_SUPPLY;
    planet.economy.consumption.energy = round2(pop * 0.54 + cap.energy * moons);
    planet.economy.consumption.ore = round2(cap.ore * moons);
  }

  const tradeRoutes: TradeRoute[] = [];
  const interEmpireTradeVolume = new Map<string, number>();
  const reachCache = new Map<string, ReachTree>();
  const rivalsOf = new Map(empires.map((e) => [e.id, new Set(e.rivals)]));
  let routeCounter = 0;

  const getReachTree = (sysId: string, empId: string) => {
    const key = `${sysId}|${empId}`;
    let tree = reachCache.get(key);
    if (!tree) {
      tree = buildReachabilityTree(at.get(sysId)!, empId, rivalsOf.get(empId) ?? new Set(), systems, ways);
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
      .map((node) => ({ node, at: at.get(node.system.id)!, avail: getSurplus(node) }))
      .filter((x) => x.avail > 0.25);

    const importers = colonies
      .map((node) => ({ node, need: getNeed(node) }))
      .map((x) => {
        if (x.need > 0) (x.node.missing ??= {})[res] = x.need;
        return x;
      })
      .filter((x) => x.need > 0.15)
      .sort((a, b) => b.need - a.need);

    const matchPhase = (intraOnly: boolean) => {
      // Who may sell to a nation is the same for all its worlds
      const sellersTo = new Map<string, typeof exporters>();
      for (const imp of importers) {
        if (imp.need <= 0.05) continue;
        const tree = getReachTree(imp.node.system.id, imp.node.empireId);

        const candidates: { exp: (typeof exporters)[number]; hops: number; far: number }[] = [], friendly = new Map<string, number>();
        let sellers = sellersTo.get(imp.node.empireId);
        if (!sellers) {
          sellers = exporters.filter(({ node }) =>
            intraOnly ? node.empireId === imp.node.empireId : node.empireId !== imp.node.empireId && canTradeBetween(node.empireId, imp.node.empireId)
          );
          sellersTo.set(imp.node.empireId, sellers);
        }
        for (const exp of sellers) {
          if (exp.avail <= 0.05) continue;
          if (exp.node.planet.id === imp.node.planet.id) continue;
          const hops = tree.dist[exp.at];
          if (hops < 0) continue;
          // Goods that cross a border under an agreement are not held up there
          let ease = friendly.get(exp.node.empireId);
          if (ease === undefined) friendly.set(exp.node.empireId, (ease = !intraOnly && partners(exp.node.empireId, imp.node.empireId) ? 5 : 0));
          candidates.push({ exp, hops, far: hops - ease });
        }

        candidates.sort((a, b) => a.far - b.far || b.exp.avail - a.exp.avail);

        for (const { exp, hops } of candidates) {
          if (imp.need <= 0.05) break;
          if (exp.avail <= 0.05) continue;

          const path = reconstructPath(exp.at, at.get(imp.node.system.id)!, tree.parent).map((i) => systems[i].id);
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

          (imp.node.haul ??= {})[res] = (imp.node.haul[res] ?? 0) + qty * hops;
          if (path.length >= 2) flows.push({ path, amount: qty });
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
    const workforceRatio = staffing.get(planet.id)?.industry ?? 1;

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
    if (planet.populationBillions > 0) eco.prices = priceAt(node, staffing.has(planet.id));
    // However bad it gets, some people always find something to eat
    const foodAvailable = round2(Math.max(Math.min(planet.populationBillions, 0.05), eco.production.food + eco.tradeNet.food));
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
      killPeople(planet, lostPop, 'hardship');
      planet.populationBillions = round2(Math.max(0, foodAvailable));
      eco.consumption.food = planet.populationBillions;
    }
    if (growAs && planet.populationBillions > 0) {
      const goods = eco.production.consumerGoods + eco.tradeNet.consumerGoods;
      const goodsRatio = eco.consumption.consumerGoods > 0 ? goods / eco.consumption.consumerGoods : 1;
      const emp = empireById.get(empireId);
      if (emp) growPopulation(planet, emp, foodAvailable, goodsRatio, traitsFor(planet, emp));
      eco.consumption.food = planet.populationBillions;
    }
  }

  // 6. Physicalize Active Trade Convoys & Compute Real National Upkeep, Budgets & Readiness
  tradeRoutes.sort((a, b) => b.amount - a.amount);
  const activeTradeRoutes = tradeRoutes.slice(0, 90);
  const tradeFleets = buildTradeFleetsFromRoutes(activeTradeRoutes, empires);

  // Pre-group owned systems, fleets, and trade convoy upkeep per empire
  const ownedSystemsByEmp = new Map<string, StarSystem[]>();
  const fleetsByEmp = new Map<string, MilitaryFleet[]>();
  const tradeUpkeepByEmp = new Map<string, ResourceBundle>();
  const stationUpkeepByEmp = new Map<string, ResourceBundle>();
  const dysonEnergyByEmp = new Map<string, number>();

  for (const emp of empires) {
    ownedSystemsByEmp.set(emp.id, []);
    fleetsByEmp.set(emp.id, []);
    tradeUpkeepByEmp.set(emp.id, emptyBundle());
    stationUpkeepByEmp.set(emp.id, emptyBundle());
    dysonEnergyByEmp.set(emp.id, 0);
  }

  for (const sys of systems) {
    if (sys.empireId && ownedSystemsByEmp.has(sys.empireId)) {
      ownedSystemsByEmp.get(sys.empireId)!.push(sys);
    }
    for (const st of sys.stations) {
      if (!st.empireId || !stationUpkeepByEmp.has(st.empireId)) continue;
      if (st.type === 'DysonSwarm') {
        dysonEnergyByEmp.set(st.empireId, round2((dysonEnergyByEmp.get(st.empireId) ?? 0) + 28));
      }
      const stCost = STATION_UPKEEP[st.type];
      const bucket = stationUpkeepByEmp.get(st.empireId)!;
      for (const r of ALL_RESOURCES) {
        const c = stCost[r] ?? 0;
        if (c > 0) bucket[r] = round2(bucket[r] + c);
      }
    }
  }

  for (const fl of fleets) {
    const arr = fleetsByEmp.get(fl.empireId);
    if (arr) arr.push(fl);
  }

  for (const tf of tradeFleets) {
    if (tf.fromEmpireId === tf.toEmpireId) {
      const bucket = tradeUpkeepByEmp.get(tf.fromEmpireId);
      if (bucket) {
        for (const r of ALL_RESOURCES) {
          if (tf.upkeep[r] > 0) bucket[r] = round2(bucket[r] + tf.upkeep[r]);
        }
      }
    } else {
      const expBucket = tradeUpkeepByEmp.get(tf.fromEmpireId);
      const impBucket = tradeUpkeepByEmp.get(tf.toEmpireId);
      for (const r of ALL_RESOURCES) {
        if (tf.upkeep[r] <= 0) continue;
        if (expBucket) expBucket[r] = round2(expBucket[r] + tf.upkeep[r] * 0.55);
        if (impBucket) impBucket[r] = round2(impBucket[r] + tf.upkeep[r] * 0.45);
      }
    }
  }

  // First pass: aggregate planetary production, planetary consumption, tradeNet, and gross stats per empire
  const empGross = new Map<
    string,
    {
      prod: ResourceBundle;
      planetCons: ResourceBundle;
      tradeNet: ResourceBundle;
      colonyCount: number;
      totalPop: number;
      worlds: Planet[];
    }
  >();

  for (const emp of empires) {
    const prod = emptyBundle();
    const planetCons = emptyBundle();
    const tradeNet = emptyBundle();
    let colonyCount = 0;
    let totalPop = 0;
    const worlds: Planet[] = [];

    for (const node of colonies) {
      if (node.empireId !== emp.id) continue;
      if (!node.isOrbitalHarvester) {
        colonyCount++;
        worlds.push(node.planet);
        totalPop += node.planet.populationBillions;
      }
      const eco = node.planet.economy;
      for (const r of ALL_RESOURCES) {
        prod[r] = round2(prod[r] + eco.production[r]);
        planetCons[r] = round2(planetCons[r] + eco.consumption[r]);
        tradeNet[r] = round2(tradeNet[r] + eco.tradeNet[r]);
      }
    }

    const dysonEnergy = dysonEnergyByEmp.get(emp.id) ?? 0;
    if (dysonEnergy > 0) {
      prod.energy = round2(prod.energy + dysonEnergy);
    }

    empGross.set(emp.id, { prod, planetCons, tradeNet, colonyCount, totalPop, worlds });
  }

  // Compute real Vassal Tribute & Overlord Subsidies (positive = cost paid, negative = tribute received)
  const tributeByEmp = new Map<string, ResourceBundle>();
  for (const emp of empires) tributeByEmp.set(emp.id, emptyBundle());

  for (const emp of empires) {
    if (emp.status !== 'Active' || !emp.overlordId) continue;
    const ov = empireById.get(emp.overlordId);
    if (!ov || ov.status !== 'Active') continue;
    const vGross = empGross.get(emp.id);
    if (!vGross) continue;
    const vTrib = tributeByEmp.get(emp.id)!;
    const oTrib = tributeByEmp.get(ov.id)!;

    if (emp.subjectType === 'Tributary') {
      const orePay = round2(vGross.prod.ore * 0.18);
      const enPay = round2(vGross.prod.energy * 0.18);
      vTrib.ore = round2(vTrib.ore + orePay);
      vTrib.energy = round2(vTrib.energy + enPay);
      oTrib.ore = round2(oTrib.ore - orePay);
      oTrib.energy = round2(oTrib.energy - enPay);
    } else if (emp.subjectType === 'Subsidiary') {
      const enPay = round2(vGross.prod.energy * 0.16);
      const cgPay = round2(vGross.prod.consumerGoods * 0.14);
      vTrib.energy = round2(vTrib.energy + enPay);
      vTrib.consumerGoods = round2(vTrib.consumerGoods + cgPay);
      oTrib.energy = round2(oTrib.energy - enPay);
      oTrib.consumerGoods = round2(oTrib.consumerGoods - cgPay);
    } else if (emp.subjectType === 'Satrapy') {
      const enPay = round2(vGross.prod.energy * 0.14);
      const alPay = round2(vGross.prod.alloys * 0.14);
      vTrib.energy = round2(vTrib.energy + enPay);
      vTrib.alloys = round2(vTrib.alloys + alPay);
      oTrib.energy = round2(oTrib.energy - enPay);
      oTrib.alloys = round2(oTrib.alloys - alPay);
    } else if (emp.subjectType === 'March' || emp.subjectType === 'Protectorate') {
      // Overlord subsidizes frontier defense & tech integration
      const subEn = 1.6;
      const subAl = 1.2;
      const subMun = emp.subjectType === 'March' ? 1.1 : 0.4;
      oTrib.energy = round2(oTrib.energy + subEn);
      oTrib.alloys = round2(oTrib.alloys + subAl);
      oTrib.munitions = round2(oTrib.munitions + subMun);
      vTrib.energy = round2(vTrib.energy - subEn);
      vTrib.alloys = round2(vTrib.alloys - subAl);
      vTrib.munitions = round2(vTrib.munitions - subMun);
    }
  }

  // Second pass: combine planetary consumption + real national upkeep & compute tight realistic budgets!
  for (const emp of empires) {
    const gross = empGross.get(emp.id)!;
    const { prod, planetCons, tradeNet, colonyCount, totalPop, worlds } = gross;
    emp.population = summarizePopulation(emp, worlds);
    const ownedSystems = ownedSystemsByEmp.get(emp.id) ?? [];
    const empFleets = fleetsByEmp.get(emp.id) ?? [];

    const navalCapacity = computeEmpireNavalCapacity(emp, ownedSystems, totalPop);
    const navalUsed = empFleets.reduce((sum, f) => sum + f.navalUsage, 0);
    // Exceeding naval capacity imposes a steep maintenance surcharge!
    const overCapMult =
      navalUsed > navalCapacity
        ? 1 + ((navalUsed - navalCapacity) / Math.max(1, navalCapacity)) * 1.45
        : 1.0;
    const saved = effectsOf(emp);
    const fleetMult = overCapMult * (1 - saved.fleetUpkeep);

    // 6a. Physical Military Fleets Upkeep
    const fleetUpkeep = emptyBundle();
    for (const fl of empFleets) {
      fleetUpkeep.alloys = round2(fleetUpkeep.alloys + fl.upkeep.alloys * fleetMult);
      fleetUpkeep.energy = round2(fleetUpkeep.energy + fl.upkeep.energy * fleetMult);
      fleetUpkeep.munitions = round2(fleetUpkeep.munitions + fl.upkeep.munitions * fleetMult);
    }

    // 6b. Physical Trade Convoys Upkeep
    const tradeUpkeep = { ...(tradeUpkeepByEmp.get(emp.id) ?? emptyBundle()) };
    if (saved.freight > 0) for (const r of ALL_RESOURCES) tradeUpkeep[r] = round2(tradeUpkeep[r] * (1 - saved.freight));

    // 6c. Orbital Stations & Megastructures Upkeep
    const stationUpkeep = stationUpkeepByEmp.get(emp.id) ?? emptyBundle();

    // 6d. State Administration, Planetary Infrastructure, Tech Upkeep & Empire Sprawl
    const adminUpkeep = emptyBundle();
    if (emp.status === 'Active' && (ownedSystems.length > 0 || colonyCount > 0)) {
      const govSprawlFactor =
        emp.governmentSubType === 'Electoral Empire' ||
        emp.governmentSubType === 'Workers Union' ||
        emp.governmentSubType === 'Trade Consortium'
          ? 0.84
          : emp.governmentSubType === 'Absolute Autocracy' ||
            emp.governmentSubType === 'Vanguard Autocracy' ||
            emp.governmentSubType === 'Military Junta'
          ? 1.14
          : 1.0;
      const sprawlExcess = Math.max(0, ownedSystems.length - 5);
      // Logarithmic sprawl overhead: noticeable diseconomy of scale (1.0x .. ~1.95x) without exploding at 100+ systems
      const sprawlMult = 1 + Math.log1p(sprawlExcess / 10) * 0.36 * govSprawlFactor;
      const isGestalt = emp.authority === 'Gestalt';
      const techTierMult = 1 + Math.max(0, emp.techLevel - 1) * 0.045;

      // System frontier relays, hyperlane beacons, planetary bureaucracy & civil infrastructure
      adminUpkeep.energy = round2(
        (ownedSystems.length * 1.9 + colonyCount * 2.6 + totalPop * 0.34) *
          sprawlMult *
          techTierMult +
          (isGestalt ? totalPop * 0.32 : 0)
      );
      adminUpkeep.alloys = round2(
        (ownedSystems.length * 0.48 + colonyCount * 0.72 + totalPop * 0.07) *
          sprawlMult *
          (0.85 + techTierMult * 0.15)
      );
      adminUpkeep.ore = round2(
        (ownedSystems.length * 0.55 + colonyCount * 0.85 + totalPop * 0.22) * sprawlMult
      );
      adminUpkeep.consumerGoods = isGestalt
        ? 0
        : round2((colonyCount * 1.05 + totalPop * 0.16) * sprawlMult * (0.75 + techTierMult * 0.25));
      // Strategic food reserves, transit spoilage, and state rations
      adminUpkeep.food = round2(colonyCount * 0.65 + totalPop * 0.1 * sprawlMult);
      // Planetary defense grids & militia drills
      adminUpkeep.munitions = round2(
        (ownedSystems.length * 0.4 + colonyCount * 0.6 + totalPop * 0.012) *
          sprawlMult *
          (emp.ethics.includes('Militarist') ? 1.25 : 0.92)
      );
      // Police, patronage, and subsidies: a divided nation costs more to hold together, up to half as much again
      const order = (1 - saved.admin) * (1 + (emp.factions?.length ? 0.1 + (emp.factionStrain ?? 0) * 0.01 : 0));
      if (order !== 1) for (const r of ALL_RESOURCES) adminUpkeep[r] = round2(adminUpkeep[r] * order);
    }

    // 6e. Field armies and garrisons, who eat, drill, and shoot whether or not there is a war
    const armyUpkeep = keepOf(emp, armies);

    // 6f. Vassal Tribute / Overlord Subsidies
    const tributeUpkeep = tributeByEmp.get(emp.id) ?? emptyBundle();

    const totalUpkeep = emptyBundle();
    const totalCons = emptyBundle();
    const net = emptyBundle();

    for (const r of ALL_RESOURCES) {
      totalUpkeep[r] = round2(
        fleetUpkeep[r] +
          armyUpkeep[r] +
          tradeUpkeep[r] +
          stationUpkeep[r] +
          adminUpkeep[r] +
          tributeUpkeep[r]
      );
      totalCons[r] = round2(Math.max(0, planetCons[r] + totalUpkeep[r]));
      net[r] = round2(prod[r] + tradeNet[r] - totalCons[r]);
    }

    const upkeep: EmpireUpkeepBreakdown = {
      fleets: fleetUpkeep,
      armies: armyUpkeep,
      trade: tradeUpkeep,
      stations: stationUpkeep,
      administration: adminUpkeep,
      tribute: tributeUpkeep,
      total: totalUpkeep,
    };

    const ratioOf = (r: ResourceType, maxCap = 1.15) =>
      totalCons[r] > 0
        ? Math.min(maxCap, Math.max(0, (prod[r] + tradeNet[r]) / totalCons[r]))
        : 1;

    const foodRatio = ratioOf('food', 1.1);
    const cgRatio = emp.authority === 'Gestalt' ? 1.0 : ratioOf('consumerGoods', 1.1);
    const energyRatio = ratioOf('energy', 1.1);
    const alloyRatio = ratioOf('alloys', 1.1);
    const munitionsRatio =
      totalCons.munitions > 0
        ? round2(
            Math.min(
              1.25,
              Math.max(0.45, (prod.munitions + tradeNet.munitions) / totalCons.munitions)
            )
          )
        : 1;

    const fleetMaintenanceRatio = round2(
      Math.min(1, Math.max(0.25, Math.min(alloyRatio, energyRatio, munitionsRatio)))
    );

    const deficitResources = ALL_RESOURCES.filter((r) => net[r] < -0.5);

    let fiscalHealth: FiscalHealth = 'Balanced';
    if (
      deficitResources.length >= 2 ||
      fleetMaintenanceRatio < 0.78 ||
      net.energy < -10 ||
      net.alloys < -6
    ) {
      fiscalHealth = 'Deficit';
    } else if (deficitResources.length === 1 || fleetMaintenanceRatio < 0.94 || navalUsed > navalCapacity) {
      fiscalHealth = 'Strained';
    } else {
      const totalProdSum = ALL_RESOURCES.reduce((s, r) => s + prod[r], 0);
      const totalNetSum = ALL_RESOURCES.reduce((s, r) => s + Math.max(0, net[r]), 0);
      fiscalHealth = totalProdSum > 0 && totalNetSum / totalProdSum > 0.24 ? 'Surplus' : 'Balanced';
    }

    const deficitPenalty = deficitResources.length * 4 + (fiscalHealth === 'Deficit' ? 6 : 0);
    const calm = Math.min(
      100,
      foodRatio * 42 + cgRatio * 34 + energyRatio * 24 - deficitPenalty - (emp.unrest ?? 0) + effectsOf(emp).stability
    );
    // No amount of comfort or invention settles an argument about who should govern
    const stability = Math.max(10, Math.round(calm - (emp.factionStrain ?? 0)));

    emp.economy = {
      production: prod,
      consumption: totalCons,
      tradeNet,
      net,
      upkeep,
      navalCapacity,
      navalUsed,
      fleetMaintenanceRatio,
      fiscalHealth,
      deficitResources,
      stability,
      munitionsRatio,
      prices: nationalPrices(worlds, totalCons, prod, tradeNet),
    };
  }

  return {
    tradeRoutes: activeTradeRoutes,
    tradeFleets,
    famineColonies,
    flows,
    interEmpireTradeVolume,
  };
}

/** What the soldiers of a nation use up. A garrison costs half as much as an army that has to move. */
function keepOf(emp: Empire, armies: Army[]): ResourceBundle {
  const out = emptyBundle();
  if (!emp.forces) return out;
  let weight = emp.forces.garrisons * 0.5, mouths = emp.forces.garrisons;
  for (const a of armies) if (a.empireId === emp.id) { weight += a.troops * TROOPS[a.kind].cost; mouths += a.kind === 'drones' ? 0 : a.troops; }
  out.munitions = round2(weight * KEEP.munitions);
  out.alloys = round2(weight * KEEP.alloys);
  out.energy = round2(weight * KEEP.energy);
  out.food = round2(mouths * KEEP.food);
  return out;
}

/**
 * Reactively recomputes the entire galaxy's economy, physicalized trade convoys,
 * military fleet routes/upkeep, and hyperlane trade corridors after live Map Editor mutations.
 */
export function recomputeLiveEconomy(galaxy: GalaxyData): GalaxyData {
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
  const clonedFleets: MilitaryFleet[] = (galaxy.fleets ?? []).map((f) => ({
    ...f,
    route: [...f.route],
    ships: { ...f.ships },
    upkeep: { ...f.upkeep },
  }));
  const adj = buildHyperlaneAdjacency(clonedSystems, galaxy.hyperlanes);
  const roads = indexLanes(galaxy.hyperlanes);

  // First evaluate trade & base production, then reconcile physical fleets & re-apply exact upkeep
  const pass1 = simulateEconomyTick(clonedSystems, clonedEmpires, adj, null, clonedFleets, roads);
  const reconciledFleets = reconcileGalaxyMilitaryFleets({
    empires: clonedEmpires,
    systems: clonedSystems,
    adj,
    tradeRoutes: pass1.tradeRoutes,
    existingFleets: clonedFleets,
    battleSystemIds: [],
  });
  const armies: Army[] = (galaxy.armies ?? []).map((a) => ({ ...a, honors: [...a.honors] }));
  if (galaxy.armies) {
    deployArmies({
      empires: clonedEmpires, systems: clonedSystems, species: galaxy.species, fleets: reconciledFleets, armies, adj, wars: galaxy.wars ?? [],
      figures: galaxy.figures ?? [], languages: galaxy.languages ?? [], year: galaxy.currentYear, seed: galaxy.config.seed,
    }, false);
  }
  const pass2 = simulateEconomyTick(clonedSystems, clonedEmpires, adj, null, reconciledFleets, roads, armies);

  return {
    ...galaxy,
    systems: clonedSystems,
    empires: clonedEmpires,
    tradeRoutes: pass2.tradeRoutes,
    tradeFleets: pass2.tradeFleets,
    fleets: reconciledFleets,
    ...(galaxy.armies && { armies }),
  };
}
