import type {
  Empire, Ethic, FleetRole, FleetShipComposition, FleetStatus, MilitaryFleet, ResourceBundle, ResourceType, StarSystem,
  TradeFleet, TradeRoute,
} from '../types/galaxy';
import { specialtyOutput } from './specialties';
import { crewBase } from './population';
import { techEffects } from './technology';
import { round2 } from './util';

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

const SHIP_CLASS_SPECS = {
  corvettes: {
    label: 'Corvette',
    navalWeight: 1,
    basePower: 18,
    upkeep: { alloys: 0.42, energy: 0.75, munitions: 0.38 },
  },
  destroyers: {
    label: 'Destroyer',
    navalWeight: 2,
    basePower: 42,
    upkeep: { alloys: 0.88, energy: 1.55, munitions: 0.78 },
  },
  cruisers: {
    label: 'Cruiser',
    navalWeight: 4,
    basePower: 98,
    upkeep: { alloys: 1.85, energy: 3.25, munitions: 1.62 },
  },
  battleships: {
    label: 'Battleship',
    navalWeight: 8,
    basePower: 235,
    upkeep: { alloys: 3.9, energy: 6.8, munitions: 3.4 },
  },
} as const;

const STATUS_UPKEEP_MULT: Record<FleetStatus, { alloys: number; energy: number; munitions: number }> = {
  Docked: { alloys: 0.78, energy: 0.72, munitions: 0.55 },
  Patrolling: { alloys: 1.0, energy: 1.0, munitions: 1.0 },
  Mobilizing: { alloys: 1.15, energy: 1.3, munitions: 1.38 },
  Engaged: { alloys: 1.38, energy: 1.45, munitions: 2.05 },
  Refitting: { alloys: 1.45, energy: 0.9, munitions: 0.65 },
};

const RESOURCE_CONVOY_NOUNS: Record<ResourceType, string> = {
  food: 'Grain Convoy',
  ore: 'Ore Bulk Liner',
  alloys: 'Alloy Freighter',
  energy: 'Fuel Tanker Run',
  munitions: 'Ordnance Transport',
  consumerGoods: 'Merchant Caravan',
};

const FLEET_ROLE_NAMES: Record<FleetRole, string[]> = {
  CapitalGuard: ['Home Defense Armada', 'Capital Shield Fleet', 'Core Guard Flotilla'],
  FrontierPatrol: ['Frontier Watch Fleet', 'Border Warden Squadron', 'March Patrol Group'],
  StrikeForce: ['Vanguard Strike Armada', 'Spearhead Battlefleet', 'Assault Task Force'],
  TradeEscort: ['Commerce Escort Wing', 'Convoy Security Flotilla', 'Trade Lane Patrol'],
  VassalAux: ['Auxiliary Reserve Fleet', 'Fealty Defense Wing', 'Sector Garrison Group'],
};

function hashUnit(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 10000) / 10000;
}

/**
 * Computes total hull count, naval usage, combat power, and real resource upkeep for a ship roster.
 * Higher-tier hulls carry stronger firepower AND higher reactor/ordnance maintenance costs.
 */
function computeFleetMetrics(
  ships: FleetShipComposition,
  techLevel: number,
  status: FleetStatus
): {
  shipCount: number;
  navalUsage: number;
  power: number;
  upkeep: ResourceBundle;
} {
  const corvettes = Math.max(0, Math.round(ships.corvettes));
  const destroyers = Math.max(0, Math.round(ships.destroyers));
  const cruisers = Math.max(0, Math.round(ships.cruisers));
  const battleships = Math.max(0, Math.round(ships.battleships));

  const shipCount = corvettes + destroyers + cruisers + battleships;
  const navalUsage =
    corvettes * SHIP_CLASS_SPECS.corvettes.navalWeight +
    destroyers * SHIP_CLASS_SPECS.destroyers.navalWeight +
    cruisers * SHIP_CLASS_SPECS.cruisers.navalWeight +
    battleships * SHIP_CLASS_SPECS.battleships.navalWeight;

  const techMult = 1 + Math.max(0, techLevel - 1) * 0.1;
  const techUpkeepMult = 1 + Math.max(0, techLevel - 1) * 0.045;
  const rawPower =
    corvettes * SHIP_CLASS_SPECS.corvettes.basePower +
    destroyers * SHIP_CLASS_SPECS.destroyers.basePower +
    cruisers * SHIP_CLASS_SPECS.cruisers.basePower +
    battleships * SHIP_CLASS_SPECS.battleships.basePower;
  const power = Math.round(rawPower * techMult);

  const mult = STATUS_UPKEEP_MULT[status];
  const alloys = round2(
    (corvettes * SHIP_CLASS_SPECS.corvettes.upkeep.alloys +
      destroyers * SHIP_CLASS_SPECS.destroyers.upkeep.alloys +
      cruisers * SHIP_CLASS_SPECS.cruisers.upkeep.alloys +
      battleships * SHIP_CLASS_SPECS.battleships.upkeep.alloys) *
      mult.alloys *
      techUpkeepMult
  );
  const energy = round2(
    (corvettes * SHIP_CLASS_SPECS.corvettes.upkeep.energy +
      destroyers * SHIP_CLASS_SPECS.destroyers.upkeep.energy +
      cruisers * SHIP_CLASS_SPECS.cruisers.upkeep.energy +
      battleships * SHIP_CLASS_SPECS.battleships.upkeep.energy) *
      mult.energy *
      techUpkeepMult
  );
  const munitions = round2(
    (corvettes * SHIP_CLASS_SPECS.corvettes.upkeep.munitions +
      destroyers * SHIP_CLASS_SPECS.destroyers.upkeep.munitions +
      cruisers * SHIP_CLASS_SPECS.cruisers.upkeep.munitions +
      battleships * SHIP_CLASS_SPECS.battleships.upkeep.munitions) *
      mult.munitions *
      techUpkeepMult
  );

  const upkeep = emptyBundle();
  upkeep.alloys = alloys;
  upkeep.energy = energy;
  upkeep.munitions = munitions;

  return { shipCount, navalUsage, power, upkeep };
}

/**
 * Converts a target naval capacity budget into a realistic multi-class fleet composition.
 */
function allocateShipComposition(
  targetNavalUsage: number,
  techLevel: number,
  ethics: Ethic[]
): FleetShipComposition {
  let rem = Math.max(4, Math.round(targetNavalUsage));
  const heavyBias = ethics.includes('Militarist') || ethics.includes('Authoritarian') ? 1.15 : 0.92;

  let battleships = 0;
  let cruisers = 0;
  let destroyers = 0;

  if (techLevel >= 6 && rem >= 28) {
    const bsBudget = Math.floor(rem * 0.24 * heavyBias);
    battleships = Math.floor(bsBudget / SHIP_CLASS_SPECS.battleships.navalWeight);
    rem -= battleships * SHIP_CLASS_SPECS.battleships.navalWeight;
  }
  if (techLevel >= 4 && rem >= 14) {
    const crBudget = Math.floor(rem * 0.34 * heavyBias);
    cruisers = Math.floor(crBudget / SHIP_CLASS_SPECS.cruisers.navalWeight);
    rem -= cruisers * SHIP_CLASS_SPECS.cruisers.navalWeight;
  }
  if (techLevel >= 2 && rem >= 6) {
    const ddBudget = Math.floor(rem * 0.42);
    destroyers = Math.floor(ddBudget / SHIP_CLASS_SPECS.destroyers.navalWeight);
    rem -= destroyers * SHIP_CLASS_SPECS.destroyers.navalWeight;
  }
  const corvettes = Math.max(2, rem);

  return { corvettes, destroyers, cruisers, battleships };
}

/**
 * Computes an empire's sustainable Naval Capacity from starports, citadels, systems, population, and doctrine.
 */
export function computeEmpireNavalCapacity(
  emp: Empire,
  ownedSystems: StarSystem[],
  totalPopBillions: number
): number {
  let starports = 0;
  let citadels = 0;
  let yards = 0;
  for (const s of ownedSystems) {
    for (const p of s.planets) if (p.specialty && p.colonyEmpireId === emp.id) yards += specialtyOutput(p)!.crews;
    for (const st of s.stations) {
      if (st.empireId !== emp.id) continue;
      if (st.type === 'Starport') starports++;
      else if (st.type === 'Citadel') citadels++;
    }
  }

  let cap =
    14 +
    ownedSystems.length * 1.9 +
    // Hulls need crews: working-age adults in service, not people in general
    Math.pow(Math.max(0, crewBase(emp, totalPopBillions)), 0.72) * 1.95 +
    starports * 14 +
    citadels * 10 +
    yards +
    emp.techLevel * 2.5;

  if (emp.ethics.includes('Militarist')) cap *= 1.1;
  if (emp.ethics.includes('Pacifist')) cap *= 0.9;
  if (emp.governmentSubType === 'Military Junta') cap *= 1.2;
  if (emp.subjectType === 'March') cap *= 1.28;
  if (emp.subjectType === 'Tributary' || emp.subjectType === 'Subsidiary') cap *= 0.85;
  if (emp.doctrine === 'Galactic Conqueror') cap *= 1.22;
  if (emp.doctrine === 'Struggling Minor') cap *= 0.78;

  cap *= 1 + techEffects(emp).naval;
  if (emp.fleetLimit) cap *= emp.fleetLimit.share;

  return Math.max(12, Math.round(cap));
}

/**
 * Finds the shortest hyperlane path between two systems within maxHops (optionally preferring owned systems).
 */
function findHyperlaneRoute(
  fromId: string,
  toId: string,
  adj: Map<string, string[]>,
  preferredSystemIds?: Set<string>,
  maxHops = 6
): string[] {
  if (fromId === toId) return [fromId];
  const visited = new Set<string>([fromId]);
  const parent = new Map<string, string>();
  let frontier: string[] = [fromId];

  for (let depth = 0; depth < maxHops && frontier.length > 0; depth++) {
    const nextFrontier: string[] = [];
    for (const cur of frontier) {
      const nbs = adj.get(cur) ?? [];
      const ordered = preferredSystemIds
        ? [...nbs].sort(
            (a, b) => (preferredSystemIds.has(b) ? 1 : 0) - (preferredSystemIds.has(a) ? 1 : 0)
          )
        : nbs;
      for (const nb of ordered) {
        if (visited.has(nb)) continue;
        visited.add(nb);
        parent.set(nb, cur);
        if (nb === toId) {
          const path: string[] = [toId];
          let step = toId;
          while (step !== fromId) {
            const p = parent.get(step);
            if (!p) break;
            path.push(p);
            step = p;
          }
          return path.reverse();
        }
        nextFrontier.push(nb);
      }
    }
    frontier = nextFrontier;
  }

  return [fromId];
}

/**
 * Physicalizes active hyperlane trade routes into concrete merchant convoys with real fuel & hull upkeep.
 */
export function buildTradeFleetsFromRoutes(
  tradeRoutes: TradeRoute[],
  empires: Empire[]
): TradeFleet[] {
  const empMap = new Map(empires.map((e) => [e.id, e]));
  const convoys: TradeFleet[] = [];

  for (let i = 0; i < tradeRoutes.length; i++) {
    const tr = tradeRoutes[i];
    const path = tr.path && tr.path.length >= 2 ? tr.path : [tr.fromSystemId, tr.toSystemId];
    const hops = Math.max(1, path.length - 1);
    const ownerEmp = empMap.get(tr.fromEmpireId) ?? empMap.get(tr.toEmpireId);
    const shortName = ownerEmp ? ownerEmp.name.split(/\s+/)[0] : 'Free';
    const freighters = Math.max(1, Math.min(18, Math.ceil(tr.amount / 3.8)));

    // Real logistics upkeep: longer hyperlane routes & larger cargoes burn real Energy fuel & Alloy hull maintenance!
    const upkeep = emptyBundle();
    upkeep.energy = round2(0.18 + tr.amount * 0.048 * (1 + hops * 0.24));
    upkeep.alloys = round2(0.08 + freighters * 0.085 + hops * 0.04);

    convoys.push({
      id: `tf-${tr.id}`,
      name: `${shortName} ${RESOURCE_CONVOY_NOUNS[tr.resource]}`,
      routeId: tr.id,
      ownerEmpireId: tr.fromEmpireId,
      fromEmpireId: tr.fromEmpireId,
      toEmpireId: tr.toEmpireId,
      resource: tr.resource,
      cargoAmount: tr.amount,
      freighters,
      path,
      hops,
      isInterEmpire: tr.isInterEmpire,
      upkeep,
      phase: hashUnit(`${tr.fromSystemId}|${tr.toSystemId}|${tr.resource}|${i}`),
    });
  }

  return convoys;
}

/** What a fleet remembers from one epoch to the next. */
const past = ({ founded, leaderId, flagshipId, skill, record, honors }: MilitaryFleet) => ({ founded, leaderId, flagshipId, skill, record, honors });

/**
 * Reconciles all active empires' physical MilitaryFleets on the map:
 * - Scales total naval strength sustainably against actual Alloy/Energy/Munitions output & naval capacity.
 * - Positions named fleets at capitals, threatened borders, trade corridors, and active battlefields.
 * - Assigns real multi-hop hyperlane patrol/strike routes and syncs `emp.fleetPower`.
 */
export function reconcileGalaxyMilitaryFleets(params: {
  empires: Empire[];
  systems: StarSystem[];
  adj: Map<string, string[]>;
  tradeRoutes: TradeRoute[];
  existingFleets: MilitaryFleet[];
  battleSystemIds: string[];
  /** Optional per-empire combat casualty multiplier applied this epoch (e.g. 0.72 = 28% ships lost) */
  battleLossMult?: Map<string, number>;
}): MilitaryFleet[] {
  const {
    empires,
    systems,
    adj,
    tradeRoutes,
    existingFleets,
    battleSystemIds,
    battleLossMult,
  } = params;

  const systemById = new Map(systems.map((s) => [s.id, s]));
  const battleSet = new Set(battleSystemIds);

  // Group owned systems & populations per empire
  const ownedByEmpire = new Map<string, StarSystem[]>();
  const popByEmpire = new Map<string, number>();
  for (const e of empires) {
    ownedByEmpire.set(e.id, []);
    popByEmpire.set(e.id, 0);
  }
  for (const s of systems) {
    if (s.empireId && ownedByEmpire.has(s.empireId)) {
      ownedByEmpire.get(s.empireId)!.push(s);
    }
    for (const p of s.planets) {
      if (p.colonyEmpireId && popByEmpire.has(p.colonyEmpireId)) {
        popByEmpire.set(
          p.colonyEmpireId,
          (popByEmpire.get(p.colonyEmpireId) ?? 0) + p.populationBillions
        );
      }
    }
  }

  const prevByEmpire = new Map<string, MilitaryFleet[]>();
  for (const fl of existingFleets) {
    const arr = prevByEmpire.get(fl.empireId) ?? [];
    arr.push(fl);
    prevByEmpire.set(fl.empireId, arr);
  }

  const nextFleets: MilitaryFleet[] = [];

  for (const emp of empires) {
    if (emp.status === 'Extinct') {
      emp.fleetPower = 0;
      continue;
    }

    let ownedList = ownedByEmpire.get(emp.id) ?? [];
    // A nation living only in systems it shares keeps its ships over its own worlds
    if (ownedList.length === 0) ownedList = systems.filter((s) => s.planets.some((p) => p.colonyEmpireId === emp.id && p.populationBillions > 0));
    if (ownedList.length === 0) {
      emp.fleetPower = 0;
      continue;
    }

    const ownedIds = new Set(ownedList.map((s) => s.id));
    const totalPop = popByEmpire.get(emp.id) ?? 1;
    const navalCap = computeEmpireNavalCapacity(emp, ownedList, totalPop);
    const prevFleets = prevByEmpire.get(emp.id) ?? [];
    const prevNaval = prevFleets.reduce((sum, f) => sum + f.navalUsage, 0);

    // Determine sustainable naval budget from actual national Alloy, Energy, and Munitions output!
    const eco = emp.economy;
    const prodAlloys = eco ? eco.production.alloys + Math.max(0, eco.tradeNet.alloys) : 8;
    const prodEnergy = eco ? eco.production.energy + Math.max(0, eco.tradeNet.energy) : 12;
    const prodMun = eco ? eco.production.munitions + Math.max(0, eco.tradeNet.munitions) : 5;

    const militaryBudgetShare =
      emp.ethics.includes('Militarist') || emp.doctrine === 'Galactic Conqueror'
        ? 0.68
        : emp.ethics.includes('Pacifist')
        ? 0.38
        : 0.52;

    const techUpkeepMult = (1 + Math.max(0, emp.techLevel - 1) * 0.045) * (1 - techEffects(emp).fleetUpkeep);
    const affordableByAlloys = (prodAlloys * militaryBudgetShare) / (0.46 * techUpkeepMult);
    const affordableByEnergy = (prodEnergy * (militaryBudgetShare * 0.72)) / (0.82 * techUpkeepMult);
    const affordableByMun = (prodMun * Math.min(0.92, militaryBudgetShare + 0.22)) / (0.41 * techUpkeepMult);
    const econSupportedNaval = Math.max(
      6,
      // A state that cannot borrow or is in a slump pays for fewer ships
      Math.min(affordableByAlloys, affordableByEnergy, affordableByMun) * (emp.finance?.means ?? 1)
    );

    // Aggressive empires may stretch slightly past naval cap (~115%), paying heavy surcharges; peaceful stay under cap
    const doctrineTargetMult =
      emp.doctrine === 'Galactic Conqueror'
        ? 1.12
        : emp.doctrine === 'Ascendant Power'
        ? 0.96
        : emp.doctrine === 'Struggling Minor'
        ? 0.65
        : 0.85;
    // A nation that has closed its borders keeps only enough ships to guard them
    const stagnant = emp.status === 'Fallen' ? 0.25 : 1;
    const desiredNaval = Math.max(
      6,
      Math.min(navalCap * 1.18, econSupportedNaval * 1.08, navalCap * doctrineTargetMult) * stagnant
    );

    // Apply battle casualties & fiscal attrition/growth smoothly from previous fleet tonnage
    let currentNaval = prevNaval > 0 ? prevNaval : Math.min(desiredNaval, Math.max(6, navalCap * 0.45));
    const lossMult = battleLossMult?.get(emp.id) ?? 1.0;
    if (lossMult < 1.0) {
      currentNaval = Math.max(4, currentNaval * lossMult);
    }

    const maintRatio = eco?.fleetMaintenanceRatio ?? 1.0;
    // Even a nation in deficit crews a core defence force; scrapping it would not balance the books
    const coreNaval = desiredNaval * 0.35;
    if (maintRatio < 0.88 && currentNaval > coreNaval) {
      // Deficit forces real decommissioning / ship attrition!
      const cutFactor = Math.max(0.72, 0.78 + maintRatio * 0.22);
      currentNaval = Math.max(4, coreNaval, currentNaval * cutFactor);
    } else if (currentNaval < desiredNaval) {
      const goal = maintRatio < 0.88 ? coreNaval : desiredNaval;
      // Build new hulls bounded by actual Alloy shipyard output
      const buildCapacity = Math.max(3, prodAlloys * 0.65 * (0.4 + 0.6 * (emp.population?.reserves ?? 1)));
      currentNaval = Math.min(goal, currentNaval + Math.min(buildCapacity, (goal - currentNaval) * 0.55 + 2));
    } else if (currentNaval > desiredNaval * 1.12) {
      // Gradual peacetime demobilization toward sustainable budget
      currentNaval = currentNaval * 0.9 + desiredNaval * 0.1;
    }

    const totalNavalTarget = Math.max(5, Math.round(currentNaval));

    // Decide how many physical fleets to field (1 for tiny minors .. up to 5 for sprawling superpowers)
    const fleetCount = Math.max(
      1,
      Math.min(
        5,
        ownedList.length <= 4
          ? 1
          : ownedList.length <= 12
          ? 2
          : ownedList.length <= 28
          ? 3
          : ownedList.length <= 55
          ? 4
          : 5
      )
    );

    // Identify key strategic anchor systems: Capital, Rival border fronts, Battlefronts, Trade hubs
    const capId = ownedIds.has(emp.capitalSystemId) ? emp.capitalSystemId : ownedList[0].id;
    const rivalBorders: StarSystem[] = [];
    const anyBorders: StarSystem[] = [];
    const activeBattleOwned: StarSystem[] = [];

    for (const s of ownedList) {
      if (battleSet.has(s.id)) activeBattleOwned.push(s);
      const nbs = adj.get(s.id) ?? [];
      let touchesRival = false;
      let touchesForeign = false;
      for (const nid of nbs) {
        const ns = systemById.get(nid);
        if (!ns || !ns.empireId || ns.empireId === emp.id) continue;
        touchesForeign = true;
        if (emp.rivals.includes(ns.empireId)) touchesRival = true;
      }
      if (touchesRival) rivalBorders.push(s);
      else if (touchesForeign) anyBorders.push(s);
    }

    // Also find battles in adjacent enemy systems (for StrikeForce mobilization)
    let enemyBattleSys: StarSystem | null = null;
    for (const bsid of battleSystemIds) {
      const bsys = systemById.get(bsid);
      if (!bsys || bsys.empireId === emp.id) continue;
      const nbs = adj.get(bsid) ?? [];
      if (nbs.some((nid) => ownedIds.has(nid))) {
        enemyBattleSys = bsys;
        break;
      }
    }

    const empTradeRoutes = tradeRoutes.filter(
      (tr) => tr.fromEmpireId === emp.id || tr.toEmpireId === emp.id
    );

    const ordinal = (n: number) =>
      n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;

    // Distribute naval weight across task forces
    const weights: number[] = [];
    for (let idx = 0; idx < fleetCount; idx++) {
      weights.push(idx === 0 ? 1.45 : idx === 1 ? 1.15 : 0.85);
    }
    const wSum = weights.reduce((a, b) => a + b, 0);

    let empTotalPower = 0;

    for (let idx = 0; idx < fleetCount; idx++) {
      const fleetNaval = Math.max(4, Math.round((totalNavalTarget * weights[idx]) / wSum));
      const ships = allocateShipComposition(fleetNaval, emp.techLevel, emp.ethics);

      let role: FleetRole = 'CapitalGuard';
      let status: FleetStatus = 'Patrolling';
      let anchorId = capId;
      let targetId = capId;

      if (idx === 0) {
        role = emp.overlordId ? 'VassalAux' : 'CapitalGuard';
        anchorId = capId;
        const capNbs = (adj.get(capId) ?? []).filter((nid) => ownedIds.has(nid));
        targetId = capNbs[0] ?? ownedList[Math.min(1, ownedList.length - 1)].id;
        status = ownedList.length <= 1 ? 'Docked' : 'Patrolling';
      } else if (idx === 1 && (enemyBattleSys || activeBattleOwned.length > 0 || rivalBorders.length > 0)) {
        role = 'StrikeForce';
        if (enemyBattleSys) {
          const staging = (adj.get(enemyBattleSys.id) ?? []).find((nid) => ownedIds.has(nid)) ?? capId;
          anchorId = staging;
          targetId = enemyBattleSys.id;
          status = 'Engaged';
        } else if (activeBattleOwned.length > 0) {
          anchorId = capId;
          targetId = activeBattleOwned[0].id;
          status = 'Engaged';
        } else {
          anchorId = rivalBorders[0].id;
          targetId = rivalBorders[Math.min(1, rivalBorders.length - 1)].id;
          if (targetId === anchorId) {
            targetId = (adj.get(anchorId) ?? []).find((nid) => ownedIds.has(nid)) ?? capId;
          }
          status = 'Mobilizing';
        }
      } else if (idx === fleetCount - 1 && empTradeRoutes.length > 0) {
        role = 'TradeEscort';
        const tr = empTradeRoutes[0];
        anchorId = ownedIds.has(tr.fromSystemId) ? tr.fromSystemId : capId;
        targetId = ownedIds.has(tr.toSystemId) ? tr.toSystemId : tr.path[Math.min(2, tr.path.length - 1)] ?? anchorId;
        status = 'Patrolling';
      } else {
        role = 'FrontierPatrol';
        const pool = rivalBorders.length > 0 ? rivalBorders : anyBorders.length > 0 ? anyBorders : ownedList;
        anchorId = pool[(idx * 2) % pool.length].id;
        targetId = pool[(idx * 2 + 1) % pool.length].id;
        if (targetId === anchorId) {
          targetId = (adj.get(anchorId) ?? []).find((nid) => ownedIds.has(nid)) ?? capId;
        }
        status = rivalBorders.length > 0 ? 'Patrolling' : 'Docked';
      }

      if (maintRatio < 0.75 && status !== 'Engaged') {
        status = 'Refitting';
      }

      const route = findHyperlaneRoute(anchorId, targetId, adj, ownedIds, 6);
      const metrics = computeFleetMetrics(ships, emp.techLevel, status);
      empTotalPower += metrics.power;

      const roleTitles = FLEET_ROLE_NAMES[role];
      const titleChoice = roleTitles[Math.floor(hashUnit(`${emp.id}-${idx}`) * roleTitles.length)];
      const existing = prevFleets[idx];

      nextFleets.push({
        id: existing?.id ?? `flt-${emp.id}-${idx}`,
        name: existing?.name ?? `${ordinal(idx + 1)} ${titleChoice}`,
        empireId: emp.id,
        role,
        status,
        systemId: route[0] ?? anchorId,
        targetSystemId: route[route.length - 1] ?? targetId,
        route,
        ships,
        shipCount: metrics.shipCount,
        navalUsage: metrics.navalUsage,
        power: metrics.power,
        upkeep: metrics.upkeep,
        phase: existing?.phase ?? hashUnit(`phase-${emp.id}-${idx}`),
        ...(existing && past(existing)),
      });
    }

    emp.fleetPower = empTotalPower;
  }

  return nextFleets;
}
