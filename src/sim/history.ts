import { applyInterventions } from './interventions';
import { stepBeyond } from './beyond';
import { fitWorlds, layWorlds, stepWorlds } from './worlds';
import type { OnProgress } from './progress';
import type {
  Empire,
  EmpireDoctrine,
  EmpireStatus,
  Ethic,
  Faith,
  Federation,
  GalacticCrisis,
  GalaxyConfig,
  GalaxyData,
  HistoryEvent,
  HistorySnapshot,
  DeepTime,
  Hyperlane,
  MajorRoute,
  MilitaryFleet,
  Nebula,
  OfficialTrait,
  Planet,
  Ruler,
  Species,
  StarSystem,
  TradeFleet,
  TradeRoute,
  WarRecord,
  WildRegion,
} from '../types/galaxy';
import { bestTiers, indexLanes, laneBetween, stepRoads, tierOf } from './roads';
import { generateNationEmblem } from '../render/emblem';
import {
  buildHyperlaneAdjacency,
  getPlanetHarvesters,
  isUninhabitablePlanet,
  simulateEconomyTick,
} from './economy';
import { addUnrest, isNation, pairKey, pushEvent, type EpochActions, type HistoryContext } from './context';
import { buildWars } from './chronicle';
import { activeInvasion, stepCrises } from './crises';
import { dominantSpecies, stepCulture } from './culture';
import { applyMilestones, simulateDeepTime } from './deepTime';
import { reconcileGalaxyMilitaryFleets } from './fleets';
import type { MapShape } from './administration';
import { applyGovernance, defenceOf, DISLOYAL, landName, likelyRebel, personOf, type Province, rebelLand, rebelLeader, recallOfficials, sentence, stepDefections, stepOfficials } from './officials';
import { crewQuality, loseCrews, movePeople, sackWorlds, sendSettlers, stepPopulation, worldsOf } from './population';
import { wallsOf } from './specialties';
import { endLostSpecialties, prizeOf, stepSpecialties } from './specialize';
import { currentRuler, endReign, enthrone, rulerHas, seatFounders, stepLeaders } from './leaders';
import {
  battleTitle,
  biomeLabel,
  describeBattle,
  Phrasebook,
  plural,
  withArticle,
  type BattleFacts,
} from './narrative';
import { getSystemEmpires, syncSystemPrimaryOwner } from './ownership';
import {
  assignGovernmentFromEthics,
  evaluateAllDiplomacy,
  FEDERATION_COLORS,
  generateEmpireIdentityForGovernment,
  generateFederationName,
  pickFederationType,
  pickSubjectType,
} from './politics';
import { generateSyllableName, PRNG } from './prng';
import { layWilds, stepWilds } from './wilds';
import { ruledBy, stepFactions } from './factions';
import { chronicleSeries, cityLimit, inAge, stepAges } from './ages';
import { reshapeWorlds, shatterWorld } from './breakthroughs';
import { adoptTechnologies, captureTechnology, hasTech, stealTechnology, techEffects } from './technology';
import {
  aggressorSide,
  alliedStrength,
  declareWar,
  openWarsOf,
  recordEngagement,
  settleWars,
  truceUntil,
  warBetween,
} from './warfare';

const EMPIRE_COLORS = [
  '#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#a855f7',
  '#ec4899', '#14b8a6', '#eab308', '#6366f1', '#fb7185',
  '#22c55e', '#f97316', '#06b6d4', '#84cc16', '#d946ef',
  '#3b82f6', '#ef4444', '#2dd4bf',
];
/** For galaxies with more nations than the colors above */
const SPARE_COLORS = [
  '#fcd34d', '#c4b5fd', '#fda4af', '#86efac', '#7dd3fc', '#b45309', '#0f766e', '#9333ea',
  '#be185d', '#4d7c0f', '#cbd5e1', '#fdba74', '#1d4ed8', '#a16207',
];

const WONDERS: { title: string; stationType: 'DysonSwarm' | 'JumpGate' | 'Citadel' | 'ResearchArray' }[] = [
  { title: 'Dyson Swarm Array', stationType: 'DysonSwarm' },
  { title: 'Grand Hyperspace Gate', stationType: 'JumpGate' },
  { title: 'Bastion Citadel', stationType: 'Citadel' },
  { title: 'Galactic Archive Spire', stationType: 'ResearchArray' },
];

export interface HistorySimResult {
  majorRoutes: MajorRoute[];
  species: Species[];
  empires: Empire[];
  federations: Federation[];
  events: HistoryEvent[];
  snapshots: HistorySnapshot[];
  tradeRoutes: TradeRoute[];
  fleets: MilitaryFleet[];
  tradeFleets: TradeFleet[];
  currentYear: number;
  deepTime: DeepTime;
  wars: WarRecord[];
  faiths: Faith[];
  crises: GalacticCrisis[];
  wilds: WildRegion[];
}

/** Years covered by one step of the simulation. */
const EPOCH_YEARS = 25;


function pushBattle(ctx: HistoryContext, facts: BattleFacts, quadrantId: string, war: WarRecord) {
  recordEngagement(war, facts.victor.id, facts.systemsTaken);
  pushEvent(
    ctx,
    facts.year,
    'war',
    battleTitle(facts),
    describeBattle(ctx.phrases, facts, ctx.events),
    {
      systemId: facts.systemId,
      empireId: facts.victor.id,
      secondaryEmpireId: facts.loser.id,
      quadrantId,
      warId: war.id,
      battle: {
        attackerId: facts.result === 'repulse' ? facts.loser.id : facts.victor.id,
        result: facts.result,
        systemsTaken: facts.systemsTaken,
        place: facts.prize ?? facts.systemName,
      },
    }
  );
}

function foundingSystemId(ctx: HistoryContext, empireId: string): string | undefined {
  return ctx.events.find(
    (e) => e.empireId === empireId && (e.category === 'ftl' || e.category === 'schism')
  )?.systemId;
}

function nextEmpireColor(ctx: HistoryContext): string {
  const uses = (c: string) => ctx.empires.filter((e) => e.status !== 'Extinct' && e.color === c).length;
  const n = EMPIRE_COLORS.length;
  const inTurn = EMPIRE_COLORS.map((_, i) => EMPIRE_COLORS[(ctx.colorCursor + i) % n]);
  ctx.colorCursor++;
  // Two living nations share a color only once every color is taken
  return [...inTurn, ...SPARE_COLORS].reduce((best, c) => (uses(c) < uses(best) ? c : best));
}

function nextFederationColor(ctx: HistoryContext): string {
  const c = FEDERATION_COLORS[ctx.fedColorCursor % FEDERATION_COLORS.length];
  ctx.fedColorCursor++;
  return c;
}

function snapshotState(
  ctx: HistoryContext,
  year: number,
  battleSystemIds: string[],
  epochTradeRoutes: TradeRoute[]
) {
  const systemOwners: Record<string, string | null> = {};
  const systemCoOwners: Record<string, string[]> = {};
  let colonizedSystemsCount = 0;
  for (const s of ctx.systems) {
    systemOwners[s.id] = s.empireId;
    const holders = getSystemEmpires(s);
    if (holders.length >= 2) {
      systemCoOwners[s.id] = holders;
    }
    if (s.empireId || holders.length > 0) colonizedSystemsCount++;
  }
  const empireStatus: Record<string, EmpireStatus> = {};
  const empireCapitals: Record<string, string> = {};
  const empireFederations: Record<string, string | null> = {};
  const empireOverlords: Record<string, string | null> = {};
  const empirePopulations: Record<string, number> = {};
  let activeEmpiresCount = 0;
  for (const e of ctx.empires) {
    empireStatus[e.id] = e.status;
    empireCapitals[e.id] = e.capitalSystemId;
    empireFederations[e.id] = e.federationId ?? null;
    empireOverlords[e.id] = e.overlordId ?? null;
    if (e.status === 'Active') activeEmpiresCount++;
    if (e.population?.total) empirePopulations[e.id] = Math.round(e.population.total * 10) / 10;
  }
  const fedSnaps = ctx.federations
    .filter((f) => f.memberEmpireIds.length >= 2)
    .map((f) => ({
      id: f.id,
      name: f.name,
      color: f.color,
      type: f.type,
      leaderEmpireId: f.leaderEmpireId,
      memberEmpireIds: [...f.memberEmpireIds],
    }));
  const fleetSnaps: MilitaryFleet[] = ctx.fleets.map((f) => ({
    ...f,
    route: [...f.route],
    ships: { ...f.ships },
    upkeep: { ...f.upkeep },
  }));
  ctx.snapshots.push({
    year,
    systemOwners,
    systemCoOwners: Object.keys(systemCoOwners).length > 0 ? systemCoOwners : undefined,
    empireStatus,
    empireCapitals,
    empireFederations,
    empireOverlords,
    federations: fedSnaps.length > 0 ? fedSnaps : undefined,
    battleSystemIds: [...battleSystemIds],
    empirePopulations,
    tradeRoutes: epochTradeRoutes.slice(0, 45),
    fleets: fleetSnaps.length > 0 ? fleetSnaps : undefined,
    activeEmpiresCount,
    colonizedSystemsCount,
  });
}

/** A nation needs a few systems to stand on, so a small galaxy cannot hold as many as a large one. */
export const nationLimit = (systemCount: number, wildSpace = 0) => Math.max(1, Math.floor((systemCount * (1 - wildSpace)) / 5));

/** How a province left, told through the people who took it. */
function tellRebellion(ctx: HistoryContext, emp: Empire, rebel: Empire, lead: Province, allies: Province[], chief: Ruler, size: number): string {
  const { division: d } = lead;
  const land = landName(d);
  const who = sentence(personOf(d));
  const seat = ctx.systemById.get(d.seatId)!.name;
  if (!d.holder.name) {
    return ctx.phrases.pick('severed', [
      `Signals from ${land} grew faint, then strange, then stopped. ${rebel.name} woke at ${seat} with ${plural(size, 'system')} and a will of its own.`,
      `${emp.name} reached for ${land} and found something else thinking there. It held ${plural(size, 'system')} and answered to ${rebel.name}.`,
    ]);
  }
  const joined = allies.length === 0 ? '' :
    ` ${allies.slice(0, 2).map((p) => sentence(personOf(p.division))).join(' and ')} brought ${allies.length === 1 ? landName(allies[0].division) : 'their own territories'} along.`;
  const grievance: Record<OfficialTrait, string[]> = {
    Ambitious: ['had wanted a crown for years', 'had been signing decrees as a sovereign for some time'],
    Corrupt: ['was about to be audited', 'had spent the taxes of a generation and could not repay them'],
    Beloved: ['asked the people of the territory whom they would follow', 'refused to send one more levy, and was cheered for it'],
    Martial: ['had the fleet, the shipyards, and no more patience', 'told the garrisons to stop saluting the old flag'],
    Cruel: ['had already shot everyone who might object', 'arrested the envoys from the capital'],
    Devout: ['could no longer obey a government of unbelievers', 'preached that obedience had become a sin'],
    Able: ['had run the territory without help for so long that nobody noticed the change', 'showed that the territory paid for everything and received nothing'],
    Loyal: ['had stood by the government longer than anyone, and gave up last', 'wrote a long and regretful letter of resignation from the nation'],
  };
  const why = ctx.phrases.pick(`grievance-${d.holder.trait}`, grievance[d.holder.trait ?? 'Able']);
  return ctx.phrases.pick('rebellion', [
    `${who} ${why}. ${sentence(land)} left ${emp.name} and became ${rebel.name}, ruled from ${seat} by ${chief.title} ${chief.name} (${plural(size, 'system')}).${joined}`,
    `${sentence(land)} broke with ${emp.name}. ${who} ${why}, then took the title of ${chief.title} and ${plural(size, 'system')} under the flag of ${rebel.name}.${joined}`,
    `${who} ${why}. When ${emp.name} sent for the keys to ${land}, ${rebel.name} already had its own ambassadors and ${plural(size, 'system')}.${joined}`,
  ]);
}

function nationCap(config: GalaxyConfig, systemCount: number): number {
  if (config.nationTarget) return Math.min(Math.round(config.nationTarget), nationLimit(systemCount, config.wildSpace));
  return Math.max(4, Math.min(18, Math.round((systemCount / 36) * (0.6 + config.lifeProbability * 0.9))));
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
  /** Classes of the best lanes at each system, which decide what is worth settling or fighting over */
  const ports = bestTiers(ctx.lanes.values());
  const battleLossMult = new Map<string, number>();
  const recordBattleLoss = (empId: string, retainMult: number, war: WarRecord) => {
    const loser = empireById.get(empId)!;
    loseCrews(ctx, loser, (1 - retainMult) * (1 - techEffects(loser).crews), war);
    const prev = battleLossMult.get(empId) ?? 1.0;
    battleLossMult.set(empId, Math.max(0.35, prev * retainMult));
  };
  const consolidation = Math.max(0, Math.min(1, config.consolidationFactor ?? 0.65));
  const imbalance = Math.max(0, Math.min(1, config.powerImbalance ?? 0.7));

  const laneTier = (a: string, b: string) => {
    const lane = laneBetween(ctx.lanes, a, b);
    return lane ? tierOf(lane) : 1;
  };
  const crossings = new Map<string, number>();
  for (const l of ctx.lanes.values()) {
    const [a, b] = [systemById.get(l.from)?.empireId, systemById.get(l.to)?.empireId];
    if (a && b && a !== b) crossings.set(pairKey(a, b), Math.max(crossings.get(pairKey(a, b)) ?? 1, tierOf(l)));
  }
  /** Class of the busiest lane crossing the border between two nations */
  const sharedRoad = (a: string, b: string) => crossings.get(pairKey(a, b)) ?? 1;

  const systemHoldersCache = new Map<string, string[]>();
  const getHoldersCached = (sys: StarSystem): string[] => {
    let list = systemHoldersCache.get(sys.id);
    if (!list) {
      list = getSystemEmpires(sys);
      systemHoldersCache.set(sys.id, list);
    }
    return list;
  };

  const syncSystemMembership = (sys: StarSystem) => {
    syncSystemPrimaryOwner(sys, true);
    const holders = getSystemEmpires(sys);
    systemHoldersCache.set(sys.id, holders);
    const present = new Set(holders);
    for (const [eid, set] of empireSystems) {
      if (present.has(eid)) {
        set.add(sys.id);
      } else {
        set.delete(sys.id);
      }
    }
  };

  const goal = ctx.nationGoal;
  const livingCount = () =>
    empires.filter((e) => e.status !== 'Extinct' && !e.crisisId && (empireSystems.get(e.id)?.size ?? 0) > 0).length;
  /** Nations the galaxy should have by now: it fills up over the first 70% of history */
  const quota = goal ? Math.ceil(goal.count * Math.min(1, year / (goal.lastYear * 0.7))) : 0;
  const closing = goal !== undefined && year >= goal.lastYear * 0.85;
  /** True while losing another nation would put the asked-for number out of reach */
  const mustEndure = () => {
    if (!goal) return false;
    const n = livingCount();
    return n <= quota && (closing || n <= quota * 0.75);
  };

  // 1. NATIVE CIVILIZATIONS REACH THE DATES SET IN THE DEEP-TIME PROLOGUE
  for (const { planet, system } of habitablePlanets) {
    if (planet.colonyEmpireId) continue;
    if (planet.biosphere !== 'Sapient' && planet.biosphere !== 'PreFTL') continue;
    const sp = species.find((x) => x.id === planet.nativeSpeciesId);
    if (!sp?.milestones) continue;
    const { atomic, starflight } = sp.milestones;

    // The narrow gate: some species do not outlive their first century with the atom
    if (atomic > year - EPOCH_YEARS && atomic <= year && rng.chance(0.14 * config.aggressionFactor)) {
      planet.biosphere = 'Extinct';
      planet.techAge = 'None';
      planet.biome = 'Tomb';
      planet.habitability = 20;
      planet.populationBillions = 0;
      planet.demographics = undefined;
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

    applyMilestones(planet, sp, year, rng);
    if (starflight === null || year < starflight) continue;

    const activeCount = goal ? livingCount() : empires.filter((e) => e.status === 'Active').length;
    // If another nation already controls a world in this system, either absorb OR emerge as a co-owning sovereign nation!
    if (system.empireId !== null && (activeCount >= maxNativeEmpires || rng.chance(0.35))) {
      planet.colonyEmpireId = system.empireId;
      planet.biosphere = 'Spacefaring';
      planet.techAge = 'FTL';
      sp.ftlYear = year;
      syncSystemMembership(system);
      continue;
    }
    if (activeCount >= maxNativeEmpires) continue;

    planet.techAge = 'FTL';
    planet.biosphere = 'Spacefaring';
    sp.ftlYear = year;

    const empId = `emp-${empires.length}`;
    const { authority, subType } = assignGovernmentFromEthics(rng, sp.ethics, sp);
    const { name: empName, government } = generateEmpireIdentityForGovernment(
      rng,
      sp.name,
      subType
    );

    // Roll asymmetric national doctrine & ambition scaled by editable `powerImbalance` & `consolidationFactor`!
    const conqBase =
      (sp.ethics.includes('Militarist') ? 26 : 12) +
      (sp.ethics.includes('Authoritarian') ? 14 : 0) +
      (sp.traits.includes('Adaptive') || sp.traits.includes('Resilient') ? 8 : 0);
    const ascBase =
      (sp.ethics.includes('Materialist') ? 24 : 12) +
      (sp.traits.includes('Intelligent') || sp.traits.includes('Industrious') ? 14 : 0);
    const minorBase =
      (sp.ethics.includes('Pacifist') ? 26 : 16) +
      (planet.habitability < 65 ? 12 : 0);

    const imbScale = 0.2 + imbalance * 1.15;
    const conqWeight = Math.max(1, Math.round(conqBase * imbScale * (0.45 + consolidation * 0.9)));
    const ascWeight = Math.max(2, Math.round(ascBase * (0.4 + imbalance * 0.9)));
    const regWeight = Math.round(24 + (1 - imbalance) * 58);
    const minorWeight = Math.max(1, Math.round(minorBase * imbScale));

    const doctrine = rng.pickWeighted<EmpireDoctrine>([
      { value: 'Galactic Conqueror', weight: conqWeight },
      { value: 'Ascendant Power', weight: ascWeight },
      { value: 'Regional Power', weight: regWeight },
      { value: 'Struggling Minor', weight: minorWeight },
    ]);

    const rawAmbition =
      doctrine === 'Galactic Conqueror'
        ? rng.range(1.85, 2.55)
        : doctrine === 'Ascendant Power'
        ? rng.range(1.35, 1.85)
        : doctrine === 'Regional Power'
        ? rng.range(0.85, 1.25)
        : rng.range(0.35, 0.7);
    // Blend toward 1.0 when powerImbalance is low; amplify spread when powerImbalance is high
    const ambition = Number((1.0 + (rawAmbition - 1.0) * (0.2 + imbalance * 1.1)).toFixed(2));

    const rawFleet =
      doctrine === 'Galactic Conqueror'
        ? rng.int(260, 480)
        : doctrine === 'Ascendant Power'
        ? rng.int(180, 320)
        : doctrine === 'Regional Power'
        ? rng.int(110, 210)
        : rng.int(55, 120);
    const startFleet = Math.round(160 + (rawFleet - 160) * (0.2 + imbalance * 1.0));

    const color = nextEmpireColor(ctx);
    const emp: Empire = {
      id: empId,
      name: empName,
      color,
      speciesId: sp.id,
      capitalSystemId: system.id,
      government,
      authority,
      governmentSubType: subType,
      ethics: [...sp.ethics],
      foundedYear: year,
      collapsedYear: null,
      status: 'Active',
      doctrine,
      ambition,
      hegemonyMilestone: 0,
      techLevel:
        imbalance >= 0.45 && (doctrine === 'Galactic Conqueror' || doctrine === 'Ascendant Power')
          ? 2
          : 1,
      fleetPower: startFleet,
      allies: [],
      rivals: [],
      relations: {},
      overlordId: null,
      vassalIds: [],
      subjectType: null,
      federationId: null,
      lore: `Founded on ${planet.name} in Year ${year} as ${withArticle(authority)} ${subType} (${doctrine}) when the ${sp.name} unlocked hyperspace travel.`,
    };
    emp.emblem = generateNationEmblem(emp, sp, 0);

    const wasAlreadyOccupied = system.empireId !== null;
    empires.push(emp);
    empireById.set(empId, emp);
    empireSystems.set(empId, new Set([system.id]));

    planet.colonyEmpireId = empId;
    system.discoveredYear = system.discoveredYear ?? year;
    system.stations.push({
      id: `st-${system.id}-${empId}-${year}`,
      name: `${planet.name} Starport`,
      type: 'Starport',
      empireId: empId,
      orbitRadiusAU: Number((planet.orbitRadiusAU + 0.18).toFixed(2)),
      angle: rng.range(0, Math.PI * 2),
    });
    if (!wasAlreadyOccupied) {
      system.empireId = empId;
      system.isCapital = true;
    } else {
      syncSystemMembership(system);
    }

    pushEvent(
      ctx,
      year,
      'ftl',
      wasAlreadyOccupied
        ? `${empName} Rises in Shared ${system.name}`
        : year === 0
          ? `The First Starflight`
          : `${empName} Enters the Stars`,
      wasAlreadyOccupied
        ? `The ${sp.name} achieved FTL flight on ${planet.name} and proclaimed the ${empName} (${authority} · ${subType}), sharing the ${system.name} star system.`
        : year === 0
          ? `A crew of ${sp.name} left ${planet.name} on the first ship ever to outrun light, and came back. Every calendar in the galaxy now counts from that day. The ${empName} (${authority} · ${subType}) was proclaimed before the year was out.`
          : `The ${sp.name} achieved FTL flight on ${planet.name} and proclaimed the ${empName} (${authority} · ${subType}; ${sp.ethics.join(' / ')}).`,
      { systemId: system.id, empireId: empId, quadrantId: system.quadrantId }
    );
  }

  // Decay war grievances & recent conquest threat each epoch, then refresh bilateral diplomacy
  for (const [k, v] of ctx.warGrievances) {
    const next = v * 0.88;
    if (next > -2) ctx.warGrievances.delete(k);
    else ctx.warGrievances.set(k, next);
  }
  for (const [k, v] of ctx.recentConquests) {
    const next = v * 0.72;
    if (next < 0.35) ctx.recentConquests.delete(k);
    else ctx.recentConquests.set(k, next);
  }

  const removeFromFederation = (emp: Empire) => {
    if (!emp.federationId) return;
    const fed = ctx.federations.find((f) => f.id === emp.federationId);
    emp.federationId = null;
    if (!fed) return;
    fed.memberEmpireIds = fed.memberEmpireIds.filter((id) => id !== emp.id);
    if (fed.memberEmpireIds.length < 2) {
      for (const remId of fed.memberEmpireIds) {
        const rem = empireById.get(remId);
        if (rem && rem.federationId === fed.id) rem.federationId = null;
      }
      ctx.federations = ctx.federations.filter((f) => f.id !== fed.id);
    } else if (fed.leaderEmpireId === emp.id) {
      fed.leaderEmpireId = fed.memberEmpireIds[0];
    }
  };

  const releaseVassal = (vassal: Empire) => {
    if (!vassal.overlordId) return;
    const ov = empireById.get(vassal.overlordId);
    if (ov && ov.vassalIds) {
      ov.vassalIds = ov.vassalIds.filter((id) => id !== vassal.id);
    }
    vassal.overlordId = null;
    vassal.subjectType = null;
    vassal.loyalty = undefined;
  };

  const bindVassal = (overlord: Empire, vassal: Empire) => {
    if (overlord.id === vassal.id || overlord.overlordId === vassal.id) return;
    if (vassal.overlordId) releaseVassal(vassal);
    if (vassal.federationId) removeFromFederation(vassal);
    // Release any subjects of the newly subjugated empire to prevent multi-tier chains
    for (const subId of [...(vassal.vassalIds ?? [])]) {
      const sub = empireById.get(subId);
      if (sub) releaseVassal(sub);
    }
    vassal.overlordId = overlord.id;
    vassal.subjectType = pickSubjectType(overlord, vassal);
    overlord.vassalIds = Array.from(new Set([...(overlord.vassalIds ?? []), vassal.id]));
    overlord.rivals = overlord.rivals.filter((id) => id !== vassal.id);
    vassal.rivals = vassal.rivals.filter((id) => id !== overlord.id);
    if (!overlord.allies.includes(vassal.id)) overlord.allies.push(vassal.id);
    if (!vassal.allies.includes(overlord.id)) vassal.allies.push(overlord.id);
  };

  const handleEmpireCollapse = (emp: Empire) => {
    for (const subId of [...(emp.vassalIds ?? [])]) {
      const sub = empireById.get(subId);
      if (sub) releaseVassal(sub);
    }
    releaseVassal(emp);
    removeFromFederation(emp);
  };

  evaluateAllDiplomacy({
    empires,
    federations: ctx.federations,
    systems,
    adj,
    empireSystems,
    contactedPairs,
    prevTradeVolume: ctx.prevTradeVolume,
    warGrievances: ctx.warGrievances,
    trustMap: ctx.trustMap,
    recentConquests: ctx.recentConquests,
    aggressionFactor: config.aggressionFactor,
  });

  // 2. SPACEFARING EMPIRE EXPANSION, COLONIZATION, DIPLOMACY, WARS & LEGENDS
  const activeEmpires = empires.filter((e) => e.status === 'Active');
  rng.shuffle(activeEmpires);

  const totalClaimedInGalaxy = systems.filter((s) => s.empireId !== null).length;

  const combatPowerOf = (e: Empire): number => {
    if (e.crisisId) return ctx.crises.find((c) => c.id === e.crisisId)?.strength ?? e.fleetPower;
    const amb = e.ambition ?? 1.0;
    const supply = e.economy?.munitionsRatio ?? 1.0;
    const maint = e.economy?.fleetMaintenanceRatio ?? 1.0;
    const command =
      1 +
      techEffects(e).combat +
      (rulerHas(e, 'Strategist') ? 0.15 : 0) +
      (rulerHas(e, 'Tyrant') ? 0.05 : 0) -
      (rulerHas(e, 'Inept') ? 0.12 : 0);
    return Math.max(25, e.fleetPower) * supply * (0.55 + maint * 0.45) * (0.85 + amb * 0.15) * command * crewQuality(e);
  };

  // Defensive bloc deterrence: federation allies & overlord/vassals contribute mutual defense strength
  const defensiveBlocPowerOf = (e: Empire): number => {
    let total = combatPowerOf(e);
    if (e.overlordId) {
      const ov = empireById.get(e.overlordId);
      if (ov && ov.status === 'Active') total += combatPowerOf(ov) * 0.5;
    }
    if (e.federationId) {
      const fed = ctx.federations.find((f) => f.id === e.federationId);
      if (fed) {
        for (const mid of fed.memberEmpireIds) {
          if (mid === e.id) continue;
          const mem = empireById.get(mid);
          if (mem && mem.status === 'Active') total += combatPowerOf(mem) * 0.35;
        }
      }
    }
    return total;
  };

  const areInSameBloc = (a: Empire, b: Empire): boolean => {
    if (a.overlordId === b.id || b.overlordId === a.id) return true;
    if (a.overlordId && a.overlordId === b.overlordId) return true;
    if (a.federationId && a.federationId === b.federationId) return true;
    // Check if one's overlord is in the other's federation
    const ovA = a.overlordId ? empireById.get(a.overlordId) : null;
    const ovB = b.overlordId ? empireById.get(b.overlordId) : null;
    if (ovA?.federationId && (ovA.federationId === b.federationId || ovA.federationId === ovB?.federationId)) {
      return true;
    }
    if (ovB?.federationId && ovB.federationId === a.federationId) return true;
    return false;
  };

  /** Provinces of `emp` break away to form a new nation, which then has to fight for its freedom. */
  const secede: EpochActions['secede'] = (emp, share, claim, chosen) => {
    if (goal && !ctx.forced && livingCount() >= goal.count) return null;
    const owned = empireSystems.get(emp.id)!;
    const seeds = Array.from(owned).filter((id) => id !== emp.capitalSystemId);
    if (seeds.length === 0) return null;
    const limit = Math.floor(owned.size * share);
    // Provinces leave along the lines they were governed by, behind the official who ran them
    const lead = chosen ?? likelyRebel(ctx, emp)?.lead;
    const rising = lead ? rebelLand(ctx, emp, lead, limit) : null;
    const seedId = rising ? lead!.division.seatId : rng.pick(seeds);
    const seed = systemById.get(seedId)!;
    const rebelSet = rising?.land ?? new Set<string>([seedId]);
    // A small realm loses a border cluster; one too large to govern loses whole provinces
    const overstretched = owned.size / systems.length > 0.33;
    const reach = rising ? 0 : claim === 'Civil War' || overstretched ? Infinity : 1;
    let ring = [seedId];
    for (let depth = 0; depth < reach && ring.length > 0; depth++) {
      const next: string[] = [];
      for (const id of ring) {
        for (const nid of adj.get(id) ?? []) {
          if (rebelSet.size >= limit) break;
          if (rebelSet.has(nid) || !owned.has(nid) || nid === emp.capitalSystemId) continue;
          rebelSet.add(nid);
          next.push(nid);
        }
      }
      ring = next;
    }
    if (rebelSet.size < 2) return null;
    // Empty stations cannot declare independence
    if (![...rebelSet].some((id) => systemById.get(id)!.planets.some((p) => p.colonyEmpireId === emp.id && p.populationBillions > 0.3))) return null;

    // A province leaves with its own people, who may not be the people of the capital
    const seedWorld = [...seed.planets].sort((a, b) => b.populationBillions - a.populationBillions)[0];
    const localId = seedWorld?.colonyEmpireId === emp.id ? dominantSpecies(seedWorld) : null;
    const rebelSp = species.find((s) => s.id === localId) ?? species.find((s) => s.id === emp.speciesId) ?? null;
    const stability = emp.economy?.stability ?? 85;
    const rebelId = `emp-${empires.length}`;
    const rebelEthics: Ethic[] = emp.ethics.map((et) =>
      et === 'Authoritarian' && rng.chance(0.6) ? 'Egalitarian' : et
    );
    const { authority: rebAuth, subType: rebSub } = assignGovernmentFromEthics(rng, rebelEthics, rebelSp);
    const rebelName = `${generateSyllableName(rng)} ${rng.pick(
      claim === 'Civil War' ? ['Loyalists', 'Dominion', 'Realm', 'Directorate'] : ['Freeholds', 'Republic', 'Front', 'League', 'Commune']
    )}`;
    const rebel: Empire = {
      id: rebelId,
      name: rebelName,
      color: nextEmpireColor(ctx),
      speciesId: rebelSp?.id ?? emp.speciesId,
      capitalSystemId: seedId,
      government: rebSub,
      authority: rebAuth,
      governmentSubType: rebSub,
      ethics: rebelEthics,
      foundedYear: year,
      collapsedYear: null,
      status: 'Active',
      doctrine: rng.chance(claim === 'Civil War' ? 0.7 : 0.35) ? 'Regional Power' : 'Struggling Minor',
      ambition: Number(rng.range(0.55, 1.25).toFixed(2)),
      hegemonyMilestone: 0,
      techLevel: emp.techLevel,
      technologies: (emp.technologies ?? []).map((t) => ({ ...t, year })),
      stateFaithId: seedWorld?.faithId ?? null,
      fleetPower: Math.round(emp.fleetPower * (claim === 'Civil War' ? 0.45 : 0.28)),
      allies: [],
      rivals: [emp.id],
      relations: {},
      overlordId: null,
      vassalIds: [],
      subjectType: null,
      federationId: null,
      lore: `Splintered from ${emp.name} in the Year ${year} ${claim === 'Civil War' ? 'civil war' : 'Secession Crisis'} as ${withArticle(rebAuth)} ${rebSub}.`,
    };
    rebel.emblem = generateNationEmblem(rebel, rebelSp, 0);
    if (!emp.rivals.includes(rebelId)) emp.rivals.push(rebelId);
    emp.fleetPower = Math.round(emp.fleetPower * 0.65);

    empires.push(rebel);
    empireById.set(rebelId, rebel);
    empireSystems.set(rebelId, rebelSet);

    for (const rsid of rebelSet) {
      const rs = systemById.get(rsid);
      if (!rs) continue;
      for (const pl of rs.planets) {
        if (pl.colonyEmpireId === emp.id) pl.colonyEmpireId = rebelId;
      }
      for (const st of rs.stations) {
        if (st.empireId === emp.id) st.empireId = rebelId;
      }
      if (rs.empireId === emp.id) {
        rs.empireId = rebelId;
        rs.isCapital = rsid === seedId;
      }
      syncSystemMembership(rs);
    }
    const chief = rising ? enthrone(ctx, rebel, year, null, rebelLeader(lead!)) : null;
    battleSystemIds.push(seedId);
    addUnrest(emp, -10);
    const war = declareWar(ctx, actions, emp, rebel, year, 'Reunification');
    const cause =
      claim === 'Civil War'
        ? 'Refusing to accept the new government, outer'
        : (emp.unrest ?? 0) >= 15
        ? 'After years of unrest, outer'
        : stability < 68
        ? 'Amid severe food and consumer-goods shortages, outer'
        : 'Outer';
    pushEvent(
      ctx,
      year,
      'schism',
      `The ${rebelName} Secession`,
      rising
        ? tellRebellion(ctx, emp, rebel, lead!, rising.allies, chief!, rebelSet.size)
        : goal && claim === 'Secession'
        ? ctx.phrases.pick('secession', [
            `${cause} provinces of ${emp.name} rose in open rebellion, forging the ${rebelName} with ${seed.name} as its capital (${rebelSet.size} systems).`,
            `The governor at ${seed.name} stopped forwarding taxes to ${emp.name}, then stopped answering. ${rebelSet.size} systems followed, and called themselves the ${rebelName}.`,
            `An assembly on ${seed.name} voted to leave ${emp.name}. The ${rebelName} it proclaimed was ${withArticle(rebSub)} of ${rebelSet.size} systems.`,
            `Garrisons across ${rebelSet.size} systems took down the flag of ${emp.name} on the same day. By the next, ${seed.name} was the capital of the ${rebelName}.`,
            `Orders from ${emp.name} had been arriving at ${seed.name} too late to matter for generations. The ${rebelName} made the distance official, taking ${rebelSet.size} systems with it.`,
            `${emp.name} raised its levies once too often. ${seed.name} refused, ${rebelSet.size - 1} neighboring ${rebelSet.size === 2 ? 'system' : 'systems'} joined it, and the ${rebelName} was born.`,
          ])
        : `${cause} provinces of ${emp.name} rose in open rebellion, forging the ${rebelName} (${rebAuth} · ${rebSub}) with ${seed.name} as its capital (${rebelSet.size} systems).`,
      { systemId: seedId, empireId: rebelId, secondaryEmpireId: emp.id, quadrantId: seed.quadrantId, warId: war.id }
    );
    return rebel;
  };

  const actions: EpochActions = {
    combatPowerOf,
    areInSameBloc,
    bindVassal,
    releaseVassal,
    collapse: (emp, when) => {
      emp.status = 'Extinct';
      emp.collapsedYear = when;
      endReign(ctx, emp, when, 'Fell with the state');
      handleEmpireCollapse(emp);
    },
    syncSystem: syncSystemMembership,
    secede,
    markBattle: (id) => battleSystemIds.push(id),
    breakTies: (a, b) => {
      if (a.overlordId === b.id) releaseVassal(a);
      if (b.overlordId === a.id) releaseVassal(b);
      if (areInSameBloc(a, b)) removeFromFederation(a);
      if (areInSameBloc(a, b)) removeFromFederation(b);
    },
  };

  applyInterventions(ctx, actions, year);

  for (const e of empires) {
    // Tempers cool on their own if nothing new provokes them
    if (e.unrest) addUnrest(e, -e.unrest * 0.3);
  }
  stepLeaders(ctx, actions, year);
  stepPopulation(ctx, year);
  stepCulture(ctx, year);
  stepCrises(ctx, actions, year);
  stepWilds(ctx, actions, year);
  stepAges(ctx, actions, year, mustEndure);
  stepBeyond(ctx, year);
  stepSpecialties(ctx, year);
  stepWorlds(ctx, actions, year);
  stepFactions(ctx, actions, year);
  const crisisRages = activeInvasion(ctx.crises) !== undefined;

  for (const emp of activeEmpires) {
    if (!isNation(emp)) continue;
    const owned = empireSystems.get(emp.id);
    if (!owned || owned.size === 0) {
      actions.collapse(emp, year);
      continue;
    }

    const ambition = emp.ambition ?? 1.0;
    const doctrine = emp.doctrine ?? 'Regional Power';
    const stability = emp.economy?.stability ?? 85;

    // Asymmetric Tech Progression scaled by `powerImbalance` & economic stability
    const rawTechRate =
      doctrine === 'Ascendant Power'
        ? 0.5
        : doctrine === 'Galactic Conqueror'
        ? 0.42
        : doctrine === 'Regional Power'
        ? 0.24
        : 0.1;
    const baseTechRate = 0.26 + (rawTechRate - 0.26) * (0.25 + imbalance * 0.95);
    const fiscalSlowdown = emp.economy?.fiscalHealth === 'Deficit' ? 0.65 : 1.0;
    // Each step is harder than the last, and a nation in decline takes none
    const reach = inAge(emp, 'Dark', year) ? 0 : 1 / (1 + Math.max(0, emp.techLevel - 55) / 60);
    const techRate = reach * Math.min(
      0.85,
      (baseTechRate +
        (inAge(emp, 'Golden', year) ? 0.2 : 0) +
        (emp.ethics.includes('Materialist') ? 0.12 : 0) +
        (rulerHas(emp, 'Scholar') ? 0.12 : 0) +
        (ruledBy(emp, 'Technologists') ? 0.05 : 0) +
        techEffects(emp).research +
        (emp.landmarks?.research ?? 0) +
        // Schools matter more than size: an educated people with many scholars pulls ahead
        (emp.population ? (emp.population.education - 0.6) * 0.25 + (emp.population.jobs.research - 0.08) * 0.8 : 0) +
        // Friends teach what they know
        (emp.allies.some((id) => (empireById.get(id)?.techLevel ?? 0) > emp.techLevel + 1) ? 0.12 : 0)) *
        fiscalSlowdown
    );
    if (rng.chance(techRate)) emp.techLevel++;
    if (ambition >= 1.75 && emp.techLevel < 18 && stability >= 65 && rng.chance(0.18 * imbalance)) {
      emp.techLevel++;
    }

    adoptTechnologies(ctx, emp, year);
    stealTechnology(ctx, emp, year);
    reshapeWorlds(ctx, emp, year);

    // Nations that believe in leaving younger peoples alone settle around them instead
    const leavesNativesAlone = emp.ethics.includes('Xenophile') || emp.ethics.includes('Egalitarian');
    const hasNatives = (p: Planet) => p.biosphere === 'Sapient' || p.biosphere === 'PreFTL';

    const frontierUnclaimed: StarSystem[] = [];
    const frontierCoColonize: StarSystem[] = [];
    const borderingEmpires = new Set<string>();

    for (const sid of owned) {
      const curSys = systemById.get(sid);
      if (curSys) {
        // Any co-owner sharing this star system is automatically in border contact!
        for (const holderId of getHoldersCached(curSys)) {
          if (holderId !== emp.id) borderingEmpires.add(holderId);
        }
      }
      const neighbors = adj.get(sid) ?? [];
      for (const nid of neighbors) {
        const nSys = systemById.get(nid);
        if (!nSys) continue;
        const nHolders = getHoldersCached(nSys);
        if (nHolders.length === 0 && nSys.empireId === null) {
          if (!ctx.wild.has(nid)) frontierUnclaimed.push(nSys);
        } else {
          for (const hid of nHolders) {
            if (hid !== emp.id) borderingEmpires.add(hid);
          }
          // Check if this neighbor is a non-rival system where we don't yet have presence & could co-colonize a spare habitable world or orbital hub!
          if (!nHolders.includes(emp.id)) {
            const hasHostileHolder = nHolders.some((hid) => emp.rivals.includes(hid));
            const hasSpareHab = nSys.planets.some(
              (p) => p.colonyEmpireId === null && p.habitability >= 45 && !hasNatives(p)
            );
            const hasStationRoom = nSys.stations.length < 3;
            if (!hasHostileHolder && (hasSpareHab || hasStationRoom)) {
              frontierCoColonize.push(nSys);
            }
          }
        }
      }
    }

    // Asymmetric Frontier Expansion scaled by `consolidationFactor` & `powerImbalance`
    let claimsToMake = 0;
    const expandMult = 0.55 + consolidation * 0.8;
    // The first ship ever built does not found colonies in the year it is launched
    if (frontierUnclaimed.length > 0 && year > 0) {
      if (doctrine === 'Struggling Minor') {
        claimsToMake = rng.chance(0.42 * (1.2 - imbalance * 0.45)) ? 1 : 0;
      } else if (doctrine === 'Galactic Conqueror') {
        const scaleBonus = Math.min(3, Math.floor((owned.size * expandMult) / 14));
        claimsToMake = Math.min(
          frontierUnclaimed.length,
          Math.max(1, Math.round(rng.int(2, 3) * expandMult)) + scaleBonus
        );
      } else if (doctrine === 'Ascendant Power') {
        const scaleBonus = Math.min(2, Math.floor((owned.size * expandMult) / 18));
        claimsToMake = Math.min(
          frontierUnclaimed.length,
          Math.max(1, Math.round(rng.int(1, 3) * expandMult)) + scaleBonus
        );
      } else {
        claimsToMake = Math.min(
          frontierUnclaimed.length,
          rng.chance(0.68) ? Math.max(1, Math.round(rng.int(1, 2) * expandMult)) : 0
        );
      }
    }

    if (claimsToMake > 0) {
      const push = techEffects(emp).expansion + (rulerHas(emp, 'Builder') ? 0.35 : 0);
      if (rng.chance(push)) claimsToMake = Math.min(frontierUnclaimed.length, claimsToMake + 1);
    }

    if (claimsToMake > 0 && frontierUnclaimed.length > 0) {
      const needFood = (emp.economy?.net.food ?? 5) < 4;
      const needOre = (emp.economy?.net.ore ?? 5) < 3;
      const needEnergy = (emp.economy?.net.energy ?? 5) < 3;

      const scoreFrontier = (s: StarSystem) => {
        let best = 0;
        for (const p of s.planets) {
          let sc = p.habitability + (p.character?.features.length ?? 0) * 4;
          if (needFood) sc += p.economy.capacity.food * 3.5;
          if (needOre) sc += p.economy.capacity.ore * 2.5;
          if (needEnergy) sc += p.economy.capacity.energy * 2.0;
          if (sc > best) best = sc;
        }
        // Settlers follow the main roads, and leave quiet branches for later
        best += 7 * (Math.max(1, ...(adj.get(s.id) ?? []).map((id) => ports.get(id) ?? 1)) - 1);
        // Even conquerors would rather not begin by governing billions of strangers
        return s.planets.some(hasNatives) ? best * (emp.ethics.includes('Xenophobe') ? 0.8 : 0.35) : best;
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
        const firstVisit = target.discoveredYear === null;
        target.discoveredYear = target.discoveredYear ?? year;
        owned.add(target.id);
        const precursor = ctx.deepTime?.precursor;
        if (firstVisit && precursor?.ruinSystemIds.includes(target.id)) {
          for (const p of target.planets) if (p.character?.mystery?.kind === 'vault' && p.character.mystery.step === 0) p.character.mystery = { ...p.character.mystery, step: 1 };
          emp.techLevel++;
          pushEvent(
            ctx,
            year,
            'technology',
            `Vault of the ${precursor.name} Opened`,
            ctx.phrases.pick('vault', [
              `Surveyors from ${emp.name} cut into a sealed vault in ${target.name}. The ${precursor.name} had been dead for ${Math.round(-precursor.fellYear / 1000)},000 years, and one machine was still running.`,
              `The vault in ${target.name} held nothing but star charts. ${emp.name} noticed that several of the stars on them no longer exist.`,
              `${emp.name} found a library in ${target.name}, written in light on the inside of a moon. Translating the first page took eleven years.`,
              `Whatever the ${precursor.name} had locked away in ${target.name} was gone, and the door had been opened from within. ${emp.name} kept the door.`,
              `Inside the vault in ${target.name}, the engineers of ${emp.name} found an engine with no moving parts and no visible purpose. They copied it anyway.`,
              `The dead of the ${precursor.name} lay in rows beneath ${target.name}, facing the same way. ${emp.name} took their tools and left the rest.`,
            ]),
            { systemId: target.id, empireId: emp.id, quadrantId: target.quadrantId }
          );
        }

        const bestPlanet = [...target.planets]
          .filter((p) => p.habitability >= 40 && !(leavesNativesAlone && hasNatives(p)))
          .sort((a, b) => b.habitability - a.habitability)[0];

        if (bestPlanet) {
          const natives = hasNatives(bestPlanet)
            ? species.find((x) => x.id === bestPlanet.nativeSpeciesId)
            : undefined;
          const nativeAge = bestPlanet.techAge;
          bestPlanet.colonyEmpireId = emp.id;
          bestPlanet.biosphere = 'Spacefaring';
          bestPlanet.techAge = 'FTL';
          bestPlanet.settledYear = year;
          if (!natives) bestPlanet.populationBillions = 0;
          else bestPlanet.demographics ??= { [natives.id]: 1 };
          sendSettlers(ctx, emp, bestPlanet, rng.range(0.3, 1.8));
          if (natives) {
            addUnrest(emp, 3);
            pushEvent(
              ctx,
              year,
              'culture',
              `The ${natives.name} Meet ${emp.name}`,
              ctx.phrases.pick('natives', [
                `The ${natives.name} of ${bestPlanet.name} were still in their ${nativeAge === 'Stone' ? 'stone age' : nativeAge === 'Bronze' ? 'age of kingdoms' : 'age of engines'} when the ships of ${emp.name} came down. They were subjects before they had a word for it.`,
                `The ${natives.name} took the first landing craft of ${emp.name} for a god, the second for an army. They were right about the second.`,
                `Scholars of ${emp.name} argued for leaving ${bestPlanet.name} to the ${natives.name}. The settlers were already on their way.`,
                `${emp.name} annexed ${bestPlanet.name} and the ${natives.name} who had lived there for ${Math.round(Math.abs(natives.emergedYear) / 1000)},000 years.`,
              ]),
              { systemId: target.id, empireId: emp.id, quadrantId: target.quadrantId }
            );
          } else if (owned.size <= 6 || rng.chance(0.22)) {
            pushEvent(
              ctx,
              year,
              'colonization',
              `${emp.name} Colonizes ${bestPlanet.name}`,
              ctx.phrases.pick('colony', [
                `${emp.name} founded a permanent settlement on the ${biomeLabel(bestPlanet.biome).toLowerCase()} world of ${bestPlanet.name}.`,
                `The first landers from ${emp.name} touched down on ${bestPlanet.name}, ${withArticle(biomeLabel(bestPlanet.biome).toLowerCase())} world in the ${target.name} system.`,
                `With the settlement of ${bestPlanet.name}, ${emp.name} could count ${owned.size} systems as its own.`,
                `Surveyors rated ${bestPlanet.name} ${bestPlanet.habitability}% habitable. ${emp.name} sent colonists within the decade.`,
                `Prefabricated towns went up across ${bestPlanet.name} as ${emp.name} claimed the ${target.name} system.`,
                `A generation of volunteers left the core worlds of ${emp.name} to tame the ${biomeLabel(bestPlanet.biome).toLowerCase()} landscapes of ${bestPlanet.name}.`,
              ]),
              { systemId: target.id, empireId: emp.id, quadrantId: target.quadrantId }
            );
          }
        } else {
          // Uninhabitable frontier system: build an orbital MiningHub or EnergyHarvester on its richest body!
          const bestUninhab = [...target.planets]
            .filter((p) => isUninhabitablePlanet(p))
            .sort(
              (a, b) =>
                b.economy.capacity.ore +
                b.economy.capacity.energy -
                (a.economy.capacity.ore + a.economy.capacity.energy)
            )[0];
          if (bestUninhab && rng.chance(0.75)) {
            const preferEnergy = bestUninhab.economy.capacity.energy >= bestUninhab.economy.capacity.ore;
            const stType = preferEnergy ? ('EnergyHarvester' as const) : ('MiningHub' as const);
            target.stations.push({
              id: `st-${target.id}-${bestUninhab.id}-${year}`,
              name: `${bestUninhab.name} ${preferEnergy ? 'Energy Collector' : 'Mining Rig'}`,
              type: stType,
              empireId: emp.id,
              targetPlanetId: bestUninhab.id,
              orbitRadiusAU: bestUninhab.orbitRadiusAU,
              angle: rng.range(0, Math.PI * 2),
            });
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
        syncSystemMembership(target);
      }
    }

    // 2a. ORBITAL HARVESTING STATIONS ON UNINHABITABLE BODIES INSIDE OWNED SYSTEMS
    // Empires construct Mining Hubs & Energy Harvesters around rich Gas Giants, Molten, Shattered, and Barren worlds!
    const needOreNow = (emp.economy?.net.ore ?? 4) < 5;
    const needEnergyNow = (emp.economy?.net.energy ?? 4) < 5;
    if (rng.chance(needOreNow || needEnergyNow ? 0.55 : 0.28)) {
      let bestCandidate: { sys: StarSystem; planet: Planet; score: number; preferEnergy: boolean } | null = null;
      for (const sid of owned) {
        const osys = systemById.get(sid);
        if (!osys || osys.stations.length >= 5) continue;
        for (const pl of osys.planets) {
          if (!isUninhabitablePlanet(pl)) continue;
          if (getPlanetHarvesters(osys, pl.id).length > 0) continue;
          const oreVal = pl.economy.capacity.ore;
          const enVal = pl.economy.capacity.energy;
          const score = oreVal * (needOreNow ? 1.8 : 1.0) + enVal * (needEnergyNow ? 1.8 : 1.0);
          if (score >= 8 && (!bestCandidate || score > bestCandidate.score)) {
            bestCandidate = {
              sys: osys,
              planet: pl,
              score,
              preferEnergy: enVal * (needEnergyNow ? 1.3 : 1.0) > oreVal * (needOreNow ? 1.3 : 1.0),
            };
          }
        }
      }
      if (bestCandidate) {
        const { sys: hSys, planet: hPl, preferEnergy } = bestCandidate;
        const stType = preferEnergy ? ('EnergyHarvester' as const) : ('MiningHub' as const);
        const stLabel = preferEnergy ? 'Energy Harvester' : 'Mining Hub';
        hSys.stations.push({
          id: `st-${hSys.id}-${hPl.id}-${year}`,
          name: `${hPl.name} ${stLabel}`,
          type: stType,
          empireId: emp.id,
          targetPlanetId: hPl.id,
          orbitRadiusAU: hPl.orbitRadiusAU,
          angle: rng.range(0, Math.PI * 2),
        });
        syncSystemMembership(hSys);
        if (rng.chance(0.12)) {
          pushEvent(
            ctx,
            year,
            'colonization',
            `Orbital ${stLabel} at ${hPl.name}`,
            ctx.phrases.pick('orbital', [
              `${emp.name} deployed an automated ${stLabel} around ${hPl.name}, ${withArticle(biomeLabel(hPl.biome).toLowerCase())} rich in ${preferEnergy ? 'energy' : 'ore'}.`,
              `Nobody could live on ${hPl.name}, but ${emp.name} found its ${preferEnergy ? 'energy' : 'ore'} worth the trip to ${hSys.name}.`,
              `Crews from ${emp.name} spent years assembling the ${stLabel} that now circles ${hPl.name}.`,
            ]),
            { systemId: hSys.id, empireId: emp.id, quadrantId: hSys.quadrantId }
          );
        }
      }
    }

    // 2b. JOINT / SHARED-SYSTEM SETTLEMENT & ORBITAL ENCLAVES
    // Friendly or opportunistic empires may colonize an unclaimed planet or build an orbital outpost in a neighbor's star system!
    const coColChance = emp.ethics.includes('Xenophile') ? 0.24 : 0.12;
    if (frontierCoColonize.length > 0 && rng.chance(coColChance)) {
      const target = rng.pick(frontierCoColonize);
      const sparePlanet = [...target.planets]
        .filter((p) => p.colonyEmpireId === null && p.habitability >= 45 && !hasNatives(p))
        .sort((a, b) => b.habitability - a.habitability)[0];
      const existingOwner = target.empireId ? empireById.get(target.empireId) : null;

      if (sparePlanet) {
        sparePlanet.colonyEmpireId = emp.id;
        sparePlanet.biosphere = 'Spacefaring';
        sparePlanet.techAge = 'FTL';
        sparePlanet.settledYear = year;
        sparePlanet.populationBillions = 0;
        sendSettlers(ctx, emp, sparePlanet, rng.range(0.35, 1.4));
        syncSystemMembership(target);
        pushEvent(
          ctx,
          year,
          'colonization',
          `Shared System: ${emp.name} Settles ${sparePlanet.name}`,
          ctx.phrases.pick('shared', [
            `${emp.name} established a colony on ${sparePlanet.name}, sharing the ${target.name} system with ${existingOwner?.name ?? 'local powers'}.`,
            `With the consent of ${existingOwner?.name ?? 'local powers'}, settlers from ${emp.name} made ${sparePlanet.name} their own.`,
            `${existingOwner?.name ?? 'Local powers'} had left ${sparePlanet.name} empty. ${emp.name} did not.`,
            `Two flags now fly in ${target.name}: ${emp.name} on ${sparePlanet.name}, and ${existingOwner?.name ?? 'local powers'} elsewhere in the system.`,
            `A trading post on ${sparePlanet.name} grew into a full colony of ${emp.name}, under the watchful eye of ${existingOwner?.name ?? 'local powers'}.`,
          ]),
          {
            systemId: target.id,
            empireId: emp.id,
            secondaryEmpireId: existingOwner?.id,
            quadrantId: target.quadrantId,
          }
        );
      } else if (target.stations.length < 4 && rng.chance(0.5)) {
        // Prefer deploying a MiningHub or EnergyHarvester around an unharvested uninhabitable world in the neighbor's system!
        const freeUninhab = [...target.planets]
          .filter((p) => isUninhabitablePlanet(p) && getPlanetHarvesters(target, p.id).length === 0)
          .sort(
            (a, b) =>
              b.economy.capacity.ore +
              b.economy.capacity.energy -
              (a.economy.capacity.ore + a.economy.capacity.energy)
          )[0];
        if (freeUninhab) {
          const preferEnergy =
            freeUninhab.economy.capacity.energy >= freeUninhab.economy.capacity.ore;
          const stType = preferEnergy ? ('EnergyHarvester' as const) : ('MiningHub' as const);
          target.stations.push({
            id: `st-${target.id}-${freeUninhab.id}-${emp.id}-${year}`,
            name: `${emp.name.split(' ')[0]} ${preferEnergy ? 'Harvester' : 'Mining Rig'}`,
            type: stType,
            empireId: emp.id,
            targetPlanetId: freeUninhab.id,
            orbitRadiusAU: freeUninhab.orbitRadiusAU,
            angle: rng.range(0, Math.PI * 2),
          });
        } else {
          const stType = rng.pick(['MiningHub', 'ResearchArray', 'Starport'] as const);
          target.stations.push({
            id: `st-${target.id}-${emp.id}-${year}`,
            name: `${emp.name.split(' ')[0]} ${stType === 'ResearchArray' ? 'Enclave' : 'Outpost'}`,
            type: stType,
            empireId: emp.id,
            orbitRadiusAU: Number(rng.range(1.1, 2.8).toFixed(2)),
            angle: rng.range(0, Math.PI * 2),
          });
        }
        syncSystemMembership(target);
      }
    }

    // 3. FIRST CONTACT, COMMERCIAL ALLIANCES, WARS & SUBJUGATION
    for (const otherId of borderingEmpires) {
      const other = empireById.get(otherId);
      if (!other || !isNation(other)) continue;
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
          if (!emp.allies.includes(other.id)) emp.allies.push(other.id);
          if (!other.allies.includes(emp.id)) other.allies.push(emp.id);
          ctx.trustMap.set(pk, (ctx.trustMap.get(pk) ?? 0) + 10);
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `Concord of ${emp.name} & ${other.name}`,
            `Following historic first contact along their shared frontier, ${emp.name} and ${other.name} signed a mutual defense and trade pact.`,
            { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId }
          );
        } else if (hostile || rng.chance(0.45 * config.aggressionFactor)) {
          if (!emp.rivals.includes(other.id)) emp.rivals.push(other.id);
          if (!other.rivals.includes(emp.id)) other.rivals.push(emp.id);
          ctx.warGrievances.set(pk, Math.max(-50, (ctx.warGrievances.get(pk) ?? 0) - 14));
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
        // Never attack federation allies, overlords, or vassals!
        if (areInSameBloc(emp, other)) continue;

        const rel = emp.relations?.[other.id];
        const opinion = rel?.opinion ?? 0;
        const borderTensionMag = Math.abs(rel?.factors.borderTension ?? 0);
        let war = warBetween(ctx, emp.id, other.id);

        const onAttack = war && aggressorSide(war).includes(emp.id);
        const myEff =
          combatPowerOf(emp) +
          (war ? alliedStrength(ctx, war, onAttack ? 'aggressor' : 'defender', emp.id, actions) : 0);
        const theirEff = war
          ? combatPowerOf(other) +
            alliedStrength(ctx, war, onAttack ? 'defender' : 'aggressor', other.id, actions)
          : defensiveBlocPowerOf(other);
        const powerRatio = myEff / Math.max(1, theirEff);
        const isRival = emp.rivals.includes(other.id) || opinion <= -35;
        const isAlly = emp.allies.includes(other.id) || opinion >= 42;
        const conqRatioGate = 1.75 - consolidation * 0.55;
        const ambRatioGate = 2.6 - consolidation * 0.85;
        const opportunisticConquest =
          !isAlly &&
          !emp.overlordId &&
          consolidation > 0.12 &&
          ((doctrine === 'Galactic Conqueror' && powerRatio >= conqRatioGate) ||
            (ambition >= 1.3 && powerRatio >= ambRatioGate));

        // Commercial / diplomatic alliance when opinion & trade are warm
        if (
          !war &&
          !isAlly &&
          !isRival &&
          !opportunisticConquest &&
          (opinion >= 24 || (ctx.prevTradeVolume.get(pk) ?? 0) >= 8) &&
          rng.chance(0.28)
        ) {
          if (!emp.allies.includes(other.id)) emp.allies.push(other.id);
          if (!other.allies.includes(emp.id)) other.allies.push(emp.id);
          ctx.trustMap.set(pk, Math.min(35, (ctx.trustMap.get(pk) ?? 0) + 8));
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `Commercial Alliance of ${emp.name} & ${other.name}`,
            `Warm relations (${opinion >= 0 ? `+${opinion}` : opinion}) and hyperlane commerce united ${emp.name} and ${other.name} into a formal Trade & Defense Alliance.`,
            { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId }
          );
          continue;
        }

        // Border tension & negative opinion directly stoke war desire!
        const tensionBoost = 1 + borderTensionMag / 36 + (opinion < -20 ? Math.abs(opinion) / 140 : 0);
        const warDesire =
          (isRival ? 0.22 : opportunisticConquest ? 0.34 : opinion <= -18 ? 0.1 : 0) *
          tensionBoost *
          (1 + 0.3 * Math.max(0, sharedRoad(emp.id, other.id) - 2)) *
          (0.45 + consolidation * 1.1) *
          (doctrine === 'Galactic Conqueror' ? 1.75 : doctrine === 'Struggling Minor' ? 0.45 : 1.0) *
          (powerRatio >= 2.0 ? 1.55 : powerRatio < 0.7 ? 0.35 : 1.0) *
          (0.65 + config.aggressionFactor * 0.7) *
          (rulerHas(emp, 'Conqueror') ? 1.6 : rulerHas(emp, 'Peacemaker') ? 0.45 : 1) *
          (ruledBy(emp, 'Hawks') ? 1.35 : ruledBy(emp, 'Doves') ? 0.6 : 1) *
          // A nation already at war, or coming apart at home, thinks twice
          (openWarsOf(ctx, emp.id).length > 0 ? 0.35 : 1) *
          ((emp.unrest ?? 0) >= 20 ? 0.6 : 1);

        const cornered = (empireSystems.get(other.id)?.size ?? 0) <= 3 && mustEndure();
        const fights = cornered
          ? false
          : war
          ? rng.chance(powerRatio >= 0.8 ? 0.8 : 0.35)
          : !isAlly &&
            !crisisRages &&
            warDesire > 0 &&
            truceUntil(ctx, emp.id, other.id) <= year &&
            rng.chance(Math.min(0.7, warDesire));
        if (fights) {
          const otherOwned = empireSystems.get(other.id);
          if (!otherOwned || otherOwned.size === 0) continue;

          war ??= declareWar(ctx, actions, emp, other, year);
          ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 6));

          const hungryForFood = (emp.economy?.net.food ?? 5) < 2;
          const hungryForOre = (emp.economy?.net.ore ?? 5) < 1;
          const borderTargetSet = new Set<StarSystem>();
          for (const sid of owned) {
            const cur = systemById.get(sid);
            if (cur && getHoldersCached(cur).includes(other.id)) {
              borderTargetSet.add(cur);
            }
            for (const nid of adj.get(sid) ?? []) {
              const cand = systemById.get(nid);
              if (cand && (cand.empireId === other.id || getHoldersCached(cand).includes(other.id))) {
                borderTargetSet.add(cand);
              }
            }
          }
          const borderTargets = Array.from(borderTargetSet);

          // Whoever holds a junction holds the traffic through it
          const roadValue = (s: StarSystem) =>
            ((ports.get(s.id) ?? 1) - 1) * (war!.goal === 'Trade Route' ? 60 : 14);
          borderTargets.sort((a, b) => {
            const valA = a.planets.reduce(
              (s, p) =>
                s +
                (hungryForFood ? p.economy.capacity.food * 3 : 0) +
                (hungryForOre ? p.economy.capacity.ore * 2 : 0) +
                p.habitability * 0.5 +
                prizeOf(p),
              roadValue(a)
            );
            const valB = b.planets.reduce(
              (s, p) =>
                s +
                (hungryForFood ? p.economy.capacity.food * 3 : 0) +
                (hungryForOre ? p.economy.capacity.ore * 2 : 0) +
                p.habitability * 0.5 +
                prizeOf(p),
              roadValue(b)
            );
            return valB - valA;
          });
          const contested = borderTargets[0] ?? null;

          if (contested) {
            battleSystemIds.push(contested.id);
            const atkStrength = myEff * rng.range(0.82, 1.25) * (1 + techEffects(emp).attack);
            const defStrength = theirEff * rng.range(0.82, 1.25) * defenceOf(ctx, other, contested.id) * (1 + techEffects(other).defense + wallsOf(contested, other.id));
            const ratio = atkStrength / Math.max(1, defStrength);

            if (ratio > 1.0) {
              const otherPlanetsInSys = contested.planets.filter((p) => p.colonyEmpireId === other.id);
              const otherStationsInSys = contested.stations.filter((st) => st.empireId === other.id);
              const otherTotalAssets = otherPlanetsInSys.length + otherStationsInSys.length;

              // Close battle in a multi-world/station system: seize a single foothold, creating a contested shared system!
              if (ratio < 1.5 && otherTotalAssets >= 2 && rng.chance(0.55)) {
                let seizedName = contested.name;
                if (otherPlanetsInSys.length > 0) {
                  const targetPl = otherPlanetsInSys[otherPlanetsInSys.length - 1];
                  targetPl.colonyEmpireId = emp.id;
                  seizedName = targetPl.name;
                } else if (otherStationsInSys.length > 0) {
                  const targetSt = otherStationsInSys[0];
                  targetSt.empireId = emp.id;
                  seizedName = targetSt.name;
                }
                syncSystemMembership(contested);
                recordBattleLoss(emp.id, 0.86, war);
                recordBattleLoss(other.id, 0.82, war);
                emp.fleetPower = Math.max(80, Math.round(emp.fleetPower * 0.86));
                other.fleetPower = Math.max(50, Math.round(other.fleetPower * 0.82));
                ctx.recentConquests.set(emp.id, (ctx.recentConquests.get(emp.id) ?? 0) + 1);

                pushBattle(
                  ctx,
                  {
                    year,
                    result: 'foothold',
                    victor: emp,
                    loser: other,
                    systemId: contested.id,
                    systemName: contested.name,
                    prize: seizedName,
                    systemsTaken: 0,
                    loserRemaining: otherOwned.size,
                  },
                  contested.quadrantId,
                  war
                );
                continue;
              }

              // Overwhelming Blitzkrieg: superior powers sweep multiple contiguous enemy systems (scaled by `consolidationFactor`)!
              const blitzBoost = consolidation >= 0.75 ? 1 : 0;
              const spoils =
                consolidation < 0.25
                  ? 1
                  : ratio >= 2.6
                  ? Math.max(1, Math.round(rng.int(3, 6) * (0.45 + consolidation * 0.85))) + blitzBoost
                  : ratio >= 1.6
                  ? Math.max(1, Math.round(rng.int(2, 3) * (0.5 + consolidation * 0.7)))
                  : 1;

              const maxSpoils = mustEndure() ? Math.min(spoils, otherOwned.size - 2) : spoils;

              const conquered: StarSystem[] = [contested];
              const seenConq = new Set<string>([contested.id]);
              const queue: string[] = [contested.id];
              while (queue.length > 0 && conquered.length < maxSpoils) {
                const curId = queue.shift()!;
                // Armies advance along the widest lanes first
                const onward = [...(adj.get(curId) ?? [])].sort((x, y) => laneTier(curId, y) - laneTier(curId, x));
                for (const nid of onward) {
                  if (conquered.length >= maxSpoils) break;
                  if (seenConq.has(nid)) continue;
                  const ns = systemById.get(nid);
                  if (ns && (ns.empireId === other.id || getHoldersCached(ns).includes(other.id))) {
                    seenConq.add(nid);
                    conquered.push(ns);
                    queue.push(nid);
                  }
                }
              }

              sackWorlds(
                ctx,
                conquered.flatMap((cs) => cs.planets.filter((p) => p.colonyEmpireId === other.id && p.populationBillions > 0)),
                other,
                war
              );
              for (const cs of conquered) {
                for (const pl of cs.planets) {
                  if (pl.colonyEmpireId === other.id) pl.colonyEmpireId = emp.id;
                }
                for (const st of cs.stations) {
                  if (st.empireId === other.id) st.empireId = emp.id;
                }
                if (cs.empireId === other.id) {
                  cs.empireId = emp.id;
                  cs.isCapital = false;
                }
                syncSystemMembership(cs);
                battleSystemIds.push(cs.id);
              }

              ctx.recentConquests.set(
                emp.id,
                (ctx.recentConquests.get(emp.id) ?? 0) + conquered.length
              );

              const atkLossFactor = ratio >= 2.5 ? 0.94 : ratio >= 1.5 ? 0.88 : 0.8;
              const defLossFactor = ratio >= 2.5 ? 0.52 : 0.68;
              recordBattleLoss(emp.id, atkLossFactor, war);
              recordBattleLoss(other.id, defLossFactor, war);
              emp.fleetPower = Math.max(80, Math.round(emp.fleetPower * atkLossFactor));
              other.fleetPower = Math.max(40, Math.round(other.fleetPower * defLossFactor));

              pushBattle(
                ctx,
                {
                  year,
                  result: conquered.length > 1 ? 'sweep' : 'annex',
                  victor: emp,
                  loser: other,
                  systemId: contested.id,
                  systemName: contested.name,
                  systemsTaken: conquered.length,
                  loserRemaining: otherOwned.size,
                  // Displaced governments relocate constantly, so only the founding capital is news
                  tookCapital: conquered.some(
                    (cs) => cs.id === other.capitalSystemId && cs.id === foundingSystemId(ctx, other.id)
                  ),
                  motive: opportunisticConquest
                    ? 'conquest'
                    : hungryForFood
                    ? 'food'
                    : hungryForOre
                    ? 'ore'
                    : undefined,
                },
                contested.quadrantId,
                war
              );

              if (otherOwned.size === 0) {
                actions.collapse(other, year);
                pushEvent(
                  ctx,
                  year,
                  'catastrophe',
                  `Total Annexation of ${other.name}`,
                  ctx.phrases.pick('annexed', [
                    `With the fall of ${contested.name}, ${emp.name} absorbed the last territory of ${other.name}.`,
                    `${contested.name} was the last system flying the colors of ${other.name}. ${emp.name} lowered them after ${year - other.foundedYear} years.`,
                    `The final cabinet of ${other.name} signed its state out of existence at ${contested.name}, and its worlds became provinces of ${emp.name}.`,
                    `Nothing remained of ${other.name} after ${contested.name} but exiles, archives, and a grudge against ${emp.name}.`,
                  ]),
                  { systemId: contested.id, empireId: other.id, secondaryEmpireId: emp.id, quadrantId: contested.quadrantId, warId: war.id }
                );
              } else if (conquered.some((cs) => cs.id === other.capitalSystemId)) {
                captureTechnology(ctx, emp, other, year);
                const newCapId = Array.from(otherOwned)[0];
                other.capitalSystemId = newCapId;
                const newCap = systemById.get(newCapId);
                if (newCap && newCap.empireId === other.id) newCap.isCapital = true;
              }
              if (otherOwned.size > 0 && !mustEndure()) shatterWorld(ctx, actions, emp, other, conquered, year);
            } else {
              recordBattleLoss(emp.id, 0.75, war);
              recordBattleLoss(other.id, 0.9, war);
              emp.fleetPower = Math.max(60, Math.round(emp.fleetPower * 0.75));
              other.fleetPower = Math.max(60, Math.round(other.fleetPower * 0.9));
              pushBattle(
                ctx,
                {
                  year,
                  result: 'repulse',
                  victor: other,
                  loser: emp,
                  systemId: contested.id,
                  systemName: contested.name,
                  systemsTaken: 0,
                  loserRemaining: owned.size,
                },
                contested.quadrantId,
                war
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
    const worlds = hasEcuInfra ? worldsOf(ctx, emp) : [];
    if (hasEcuInfra && worlds.filter((p) => p.biome === 'Ecumenopolis').length < cityLimit(worlds.length)) {
      const ecuChance = (emp.ethics.includes('Materialist') ? 0.18 : 0.11) * (hasTech(emp, 'arcologies') ? 2 : 1);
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
              // The rest of the nation has to be able to feed it once its own fields are gone
              (emp.economy?.net.food ?? 0) - pl.economy.production.food > 4 &&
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
          // A city the size of a world fills from everywhere else its nation has
          for (const w of worldsOf(ctx, emp).sort((a, b) => b.populationBillions - a.populationBillions).slice(0, 8)) {
            movePeople(w, epl, w.populationBillions * 0.09);
          }
          pushEvent(
            ctx,
            year,
            'wonder',
            `Arcology Project: ${epl.name} Becomes an Ecumenopolis`,
            ctx.phrases.pick('ecumenopolis', [
              `${emp.name} encased the ${biomeLabel(prevBiome).toLowerCase()} world of ${epl.name} (${esys.name}) in a planet-spanning city.`,
              `The last open ground on ${epl.name} was paved over this year. ${emp.name} now counts ${Math.round(epl.populationBillions)} billion people there.`,
              `Seen from orbit, the night side of ${epl.name} no longer goes dark. ${emp.name} calls it the proof of its age.`,
              `Once ${withArticle(biomeLabel(prevBiome).toLowerCase())} world, ${epl.name} became a single city under ${emp.name}, fed entirely by convoy.`,
              `The two halves of ${epl.name} met in the middle after a century of building. ${emp.name} named the last street after the last tree.`,
              `${emp.name} moved so many people to ${epl.name} that the word for countryside dropped out of the local dialect.`,
              `It is possible to walk around ${epl.name} without going outdoors. ${emp.name} made a festival of it.`,
            ]),
            { systemId: esys.id, empireId: emp.id, quadrantId: esys.quadrantId }
          );
        }
      }
    }

    if (owned.size >= 8 && emp.techLevel >= 6 && rng.chance((rulerHas(emp, 'Builder') ? 0.12 : 0.05) * (hasTech(emp, 'megaEngineering') ? 3 : 1))) {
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
          ctx.phrases.pick('wonder', [
            `Architects of ${emp.name} unveiled the ${wonder.title} in ${cap.name}, and declared a golden age.`,
            `The ${wonder.title} of ${cap.name} took three generations to build. ${emp.name} dedicated it to the workers who never saw it finished.`,
            `Pilgrims and spies alike came to ${cap.name} to see the ${wonder.title} of ${emp.name}.`,
          ]),
          { systemId: cap.id, empireId: emp.id, quadrantId: cap.quadrantId }
        );
      }
    }

    // Schisms respond directly to `consolidationFactor`: low consolidation fractures big realms; high consolidation keeps Hegemons intact!
    const unrestMult = stability < 62 ? 2.6 : stability < 74 ? 1.1 : 0.18;
    const consolidationSchismFactor = Math.max(0.08, 2.35 - consolidation * 2.2);
    const minSchismSize = Math.round(10 + consolidation * 14);
    // Past a third of the galaxy, no capital can govern everything it owns, however content its people
    const overstretch = isNation(emp) ? Math.max(0, owned.size / systems.length - 0.33) : 0;
    if (overstretch > 0) addUnrest(emp, overstretch * 25);
    // It takes someone to lead a rebellion, and one is likelier the less loyal the worst official is
    const rebel = isNation(emp) ? likelyRebel(ctx, emp) : null;
    const defiant = rebel && rebel.lead.loyalty! < DISLOYAL ? 0.055 * Math.min(1.6, consolidationSchismFactor + 0.3) : 0;
    if (
      owned.size >= (defiant ? Math.min(12, minSchismSize) : minSchismSize) &&
      empires.filter((e) => e.status === 'Active').length < maxNativeEmpires + 5 &&
      rng.chance(
        0.032 * unrestMult * consolidationSchismFactor * config.aggressionFactor * (rebel?.pressure ?? 1) +
          defiant * config.aggressionFactor +
          overstretch * 0.6 * Math.max(0.2, 1.4 - consolidation)
      )
    ) {
      secede(emp, overstretch > 0 ? rng.range(0.2, 0.4) : 0.4, 'Secession');
    }

    // Don't forcibly stagnate active Galactic Conquerors while they are expanding!
    if (
      doctrine !== 'Galactic Conqueror' &&
      year - (emp.renewedYear ?? emp.foundedYear) > 1300 &&
      emp.techLevel >= 14 &&
      rng.chance(0.018)
    ) {
      emp.status = 'Fallen';
      emp.stagnantSince = year;
      removeFromFederation(emp);
      pushEvent(
        ctx,
        year,
        'catastrophe',
        `${emp.name} Retreats into Stagnation`,
        ctx.phrases.pick('stagnation', [
          `After a millennium of galactic prominence, ${emp.name} withdrew behind its ancient citadels and stopped answering.`,
          `${emp.name} recalled its envoys, kept a home guard, and declared that history had been finished to its satisfaction.`,
          `Nothing in ${emp.name} was forbidden, exactly, but nothing new had been approved for sixty years. Its neighbors stopped asking.`,
          `The old families of ${emp.name} closed the borders to keep things as they were. Things stayed as they were.`,
          `${emp.name} scrapped most of its fleet to pay for the restoration of its palaces, which were very fine.`,
        ]),
        { systemId: emp.capitalSystemId, empireId: emp.id }
      );
    }
  }

  // 4a. A galaxy with too few nations for the number asked for sees its largest realms come apart
  if (goal) {
    const missing = quota - livingCount();
    const epochsLeft = Math.max(0, Math.round((goal.lastYear - year) / EPOCH_YEARS));
    let splits = missing <= 0 ? 0 : closing ? Math.ceil((missing * 2) / (epochsLeft + 1)) : rng.chance(0.5) ? 1 : 0;
    const sizeOf = (e: Empire) => empireSystems.get(e.id)?.size ?? 0;
    for (let tries = 0; splits > 0 && tries < 40; tries++) {
      const realms = empires.filter((e) => isNation(e) && sizeOf(e) >= 4).sort((a, b) => sizeOf(b) - sizeOf(a));
      if (realms.length === 0) break;
      // Later tries look further down the list, in case the largest realms cannot be divided
      const emp = rng.pick(realms.slice(0, 2 + tries));
      if (secede(emp, sizeOf(emp) < 6 ? 0.5 : rng.range(0.25, 0.45), 'Secession')) splits--;
    }
  }

  // 4b. DIPLOMATIC VASSALIZATION, INDEPENDENCE WARS & MULTI-NATION FEDERATIONS
  stepDefections(ctx, actions, year, mustEndure);
  settleWars(ctx, actions, year);
  const liveActive = empires.filter(isNation);

  // Peaceful Diplomatic Vassalization: threatened small states seek protection under a warm stronger patron
  for (const small of liveActive) {
    if (small.overlordId || small.federationId || (small.vassalIds?.length ?? 0) > 0) continue;
    const smallSys = empireSystems.get(small.id)?.size ?? 0;
    if (smallSys === 0 || smallSys > 9) continue;

    const relList = Object.values(small.relations ?? {});
    const worstThreat = relList.reduce((min, r) => Math.min(min, r.factors.expansionThreat), 0);
    if (worstThreat > -12) continue;

    let bestPatron: Empire | null = null;
    let bestScore = 0;
    for (const cand of liveActive) {
      if (cand.id === small.id || cand.overlordId) continue;
      if (cand.fleetPower < small.fleetPower * 2.1) continue;
      const candSys = empireSystems.get(cand.id)?.size ?? 0;
      if (candSys < smallSys * 1.6) continue;
      const op = small.relations?.[cand.id]?.opinion ?? -100;
      if (op < 18) continue;
      const sc = op + (cand.fleetPower / Math.max(1, small.fleetPower)) * 4;
      if (sc > bestScore) {
        bestScore = sc;
        bestPatron = cand;
      }
    }
    if (bestPatron && rng.chance(0.24)) {
      bindVassal(bestPatron, small);
      pushEvent(
        ctx,
        year,
        'diplomacy',
        `${small.name} Swears Fealty to ${bestPatron.name}`,
        `Fearing expansionist rivals along its frontier, ${small.name} placed itself under the protection of ${bestPatron.name} as ${withArticle(small.subjectType!)}.`,
        { empireId: small.id, secondaryEmpireId: bestPatron.id, systemId: small.capitalSystemId }
      );
    }
  }

  // Vassal Independence Wars: disloyal subjects with strong fleets break free!
  for (const vas of liveActive) {
    if (!vas.overlordId) continue;
    const ov = empireById.get(vas.overlordId);
    if (!ov || ov.status !== 'Active') {
      releaseVassal(vas);
      continue;
    }
    const loyalty = vas.loyalty ?? 0;
    const ovWeak =
      vas.fleetPower >= ov.fleetPower * 0.52 || (ov.economy?.stability ?? 80) < 58;
    if (loyalty <= -26 && ovWeak && rng.chance(0.26)) {
      releaseVassal(vas);
      const pk = pairKey(vas.id, ov.id);
      if (!vas.rivals.includes(ov.id)) vas.rivals.push(ov.id);
      if (!ov.rivals.includes(vas.id)) ov.rivals.push(vas.id);
      vas.allies = vas.allies.filter((id) => id !== ov.id);
      ov.allies = ov.allies.filter((id) => id !== vas.id);
      ctx.warGrievances.set(pk, -38);
      const leader = currentRuler(vas);
      const war = declareWar(ctx, actions, vas, ov, year, 'Independence');
      pushEvent(
        ctx,
        year,
        'war',
        `War of Independence: ${vas.name} Breaks Free`,
        `Defying ${ov.name}, ${leader ? `${leader.title} ${leader.name} of ${vas.name}` : vas.name} tore up the vassal treaty and claimed full sovereignty. It would have to be defended.`,
        { empireId: vas.id, secondaryEmpireId: ov.id, systemId: vas.capitalSystemId, warId: war.id }
      );
    }
  }

  // Federation Founding: independent allies or nations united against a common feared hegemon form a Federation!
  const activeFeds = ctx.federations.filter((f) => f.memberEmpireIds.length >= 2);
  if (activeFeds.length < 4 && liveActive.length >= 3) {
    const independents = liveActive.filter((e) => !e.overlordId && !e.federationId);
    let foundedThisEpoch = false;
    for (let i = 0; i < independents.length && !foundedThisEpoch; i++) {
      const a = independents[i];
      for (let j = i + 1; j < independents.length && !foundedThisEpoch; j++) {
        const b = independents[j];
        const opAB = a.relations?.[b.id]?.opinion ?? -50;
        const opBA = b.relations?.[a.id]?.opinion ?? -50;
        const avgOp = (opAB + opBA) * 0.5;
        if (avgOp < 4) continue;

        const sharedRival = a.rivals.some((rid) => {
          const r = empireById.get(rid);
          return r && r.status === 'Active' && b.rivals.includes(rid);
        });
        const sharedFear = liveActive.some(
          (other) =>
            other.id !== a.id &&
            other.id !== b.id &&
            (a.relations?.[other.id]?.factors.expansionThreat ?? 0) <= -14 &&
            (b.relations?.[other.id]?.factors.expansionThreat ?? 0) <= -14
        );

        const canFound = avgOp >= 26 || ((sharedRival || sharedFear) && avgOp >= 6);
        const foundChance = sharedRival || sharedFear ? 0.34 : 0.2;
        if (canFound && rng.chance(foundChance)) {
          const founders: Empire[] = [a, b];
          // Invite a 3rd friendly independent immediately if aligned!
          for (const c of independents) {
            if (c.id === a.id || c.id === b.id) continue;
            const opAC = c.relations?.[a.id]?.opinion ?? -50;
            const opBC = c.relations?.[b.id]?.opinion ?? -50;
            if ((opAC + opBC) * 0.5 >= 22) {
              founders.push(c);
              break;
            }
          }
          const fedType = pickFederationType(founders);
          const fedId = `fed-${ctx.federations.length}-${year}`;
          const fedName = generateFederationName(rng, fedType, ctx.usedFedNames);
          const leader = [...founders].sort((x, y) => y.fleetPower - x.fleetPower)[0];
          const fed: Federation = {
            id: fedId,
            name: fedName,
            color: nextFederationColor(ctx),
            type: fedType,
            leaderEmpireId: leader.id,
            memberEmpireIds: founders.map((m) => m.id),
            foundedYear: year,
            cohesion: Math.max(55, Math.min(95, Math.round(62 + avgOp * 0.45))),
            lore:
              sharedRival || sharedFear
                ? `Forged in Year ${year} as ${withArticle(fedType)} uniting ${founders.map((f) => f.name).join(', ')} in mutual defense against expansionist threats.`
                : `Founded in Year ${year} as ${withArticle(fedType)} binding ${founders.map((f) => f.name).join(', ')} in shared prosperity and collective security.`,
          };
          ctx.federations.push(fed);
          for (const m of founders) {
            m.federationId = fedId;
          }
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `Federation Founded: ${fedName}`,
            `${founders.map((m) => m.name).join(' and ')} ratified the charter of the ${fedName} (${fedType}), forming a unified galactic bloc.`,
            {
              empireId: leader.id,
              secondaryEmpireId: founders[1]?.id,
              systemId: leader.capitalSystemId,
            }
          );
          foundedThisEpoch = true;
        }
      }
    }
  }

  // Federation Expansion, Cohesion Updates & Departures
  for (const fed of [...ctx.federations]) {
    // Prune non-active members
    fed.memberEmpireIds = fed.memberEmpireIds.filter((id) => {
      const m = empireById.get(id);
      if (!m || m.status !== 'Active') {
        if (m && m.federationId === fed.id) m.federationId = null;
        return false;
      }
      return true;
    });
    if (fed.memberEmpireIds.length < 2) {
      for (const remId of fed.memberEmpireIds) {
        const rem = empireById.get(remId);
        if (rem) rem.federationId = null;
      }
      ctx.federations = ctx.federations.filter((f) => f.id !== fed.id);
      continue;
    }

    const members = fed.memberEmpireIds
      .map((id) => empireById.get(id))
      .filter((e): e is Empire => !!e);

    // Update federation leader to strongest active member
    const strongest = [...members].sort((a, b) => b.fleetPower - a.fleetPower)[0];
    if (strongest) fed.leaderEmpireId = strongest.id;

    // Compute cohesion (0..100) from average internal opinion
    let opSum = 0;
    let opPairs = 0;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const op = members[i].relations?.[members[j].id]?.opinion ?? 15;
        opSum += op;
        opPairs++;
      }
    }
    const avgInternalOp = opPairs > 0 ? opSum / opPairs : 20;
    fed.cohesion = Math.max(10, Math.min(100, Math.round(55 + avgInternalOp * 0.55)));

    // Invite compatible independent nations
    if (members.length < 5) {
      const candidates = liveActive.filter((e) => !e.overlordId && !e.federationId);
      for (const cand of candidates) {
        const avgToFed =
          members.reduce((sum, m) => sum + (cand.relations?.[m.id]?.opinion ?? -20), 0) /
          members.length;
        const sharesFedRival = members.some((m) =>
          m.rivals.some((rid) => cand.rivals.includes(rid))
        );
        if ((avgToFed >= 22 || (sharesFedRival && avgToFed >= 6)) && rng.chance(0.24)) {
          cand.federationId = fed.id;
          fed.memberEmpireIds.push(cand.id);
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `${cand.name} Joins ${fed.name}`,
            `${cand.name} acceded to the ${fed.name} (${fed.type}), expanding the alliance to ${fed.memberEmpireIds.length} sovereign states.`,
            {
              empireId: cand.id,
              secondaryEmpireId: fed.leaderEmpireId,
              systemId: cand.capitalSystemId,
            }
          );
          break;
        }
      }
    }

    // Check if an unhappy member withdraws when relations sour deeply
    for (const m of members) {
      if (fed.memberEmpireIds.length <= 2) break;
      const others = members.filter((o) => o.id !== m.id);
      const avgOp =
        others.reduce((sum, o) => sum + (m.relations?.[o.id]?.opinion ?? 0), 0) / others.length;
      if (avgOp <= -24 && rng.chance(0.22)) {
        removeFromFederation(m);
        pushEvent(
          ctx,
          year,
          'diplomacy',
          `${m.name} Withdraws from ${fed.name}`,
          `Amid deepening ideological and border disputes, ${m.name} formally exited the ${fed.name}.`,
          { empireId: m.id, secondaryEmpireId: fed.leaderEmpireId, systemId: m.capitalSystemId }
        );
        break;
      }
    }
  }

  // 5. REFRESH DIPLOMACY, RECONCILE PHYSICAL MILITARY FLEETS & RUN HYPERLANE ECONOMY WITH REAL UPKEEP
  // Refresh bilateral -100..+100 diplomacy first so trade routing respects all wars, federations, and vassals from this epoch
  evaluateAllDiplomacy({
    empires,
    federations: ctx.federations,
    systems,
    adj,
    empireSystems,
    contactedPairs,
    prevTradeVolume: ctx.prevTradeVolume,
    warGrievances: ctx.warGrievances,
    trustMap: ctx.trustMap,
    recentConquests: ctx.recentConquests,
    aggressionFactor: config.aggressionFactor,
  });

  ctx.fleets = reconcileGalaxyMilitaryFleets({
    empires,
    systems,
    adj,
    tradeRoutes: ctx.latestTradeRoutes,
    existingFleets: ctx.fleets,
    battleSystemIds,
    battleLossMult,
  });

  seatFounders(ctx, year);
  applyGovernance(ctx, year);
  const ecoRes = simulateEconomyTick(systems, empires, adj, species, ctx.fleets, ctx.lanes);
  ctx.latestTradeRoutes = ecoRes.tradeRoutes;
  ctx.latestTradeFleets = ecoRes.tradeFleets;
  ctx.prevTradeVolume = ecoRes.interEmpireTradeVolume;
  stepRoads(ctx, ecoRes.flows, battleSystemIds, year);
  stepOfficials(ctx, year);

  for (const fam of ecoRes.famineColonies.filter((f) => !empireById.get(f.empireId)?.crisisId).slice(0, 2)) {
    const famEmp = empireById.get(fam.empireId);
    const famSys = systemById.get(fam.systemId);
    if (famEmp && famSys) {
      const lost = fam.lostPop.toFixed(1);
      chronicleSeries(ctx, year, famEmp, {
        kind: 'famine', category: 'catastrophe', systemId: famSys.id, amount: fam.lostPop,
        once: () => [`Famine on ${fam.planetName}`, ctx.phrases.pick('famine', [
          `Severed supply lines brought famine to ${fam.planetName}. ${famEmp.name} lost ${lost} billion people there.`,
          `The grain convoys to ${fam.planetName} stopped, and ${lost} billion citizens of ${famEmp.name} starved or fled.`,
          `Rationing failed on ${fam.planetName} in the ${famSys.name} system. The population of the ${famEmp.name} colony fell by ${lost} billion.`,
          `A blight took the harvest that ${fam.planetName} was waiting for. By the time ${famEmp.name} sent another, ${lost} billion fewer were waiting.`,
          `The granaries of ${fam.planetName} were full on paper. ${famEmp.name} lost ${lost} billion people finding out.`,
          `Bread riots on ${fam.planetName} ended when there was nobody left to feed them. ${famEmp.name} counted ${lost} billion dead or gone.`,
        ])],
        many: (n, since, total) => [`Hungry Years of ${famEmp.name}`, ctx.phrases.pick('famines', [
          `Between Year ${since} and Year ${year}, famine struck the worlds of ${famEmp.name} ${n} times and cost it ${Math.round(total)} billion people. ${fam.planetName} suffered last.`,
          `${n} famines in ${year - since || 25} years cost ${famEmp.name} ${Math.round(total)} billion people. Each was called the last, including the one on ${fam.planetName}.`,
          `${famEmp.name} had more mouths than convoys. From Year ${since} to Year ${year} it lost ${Math.round(total)} billion people in ${n} famines, most recently on ${fam.planetName}.`,
        ])],
      });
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
  config: GalaxyConfig,
  regions: Omit<MapShape, 'hyperlanes'>,
  nebulae: Nebula[] = [],
  onProgress?: OnProgress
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

  const maxNativeEmpires = nationCap(config, systems.length);

  const { deepTime, species } = simulateDeepTime(rng, systems, habitablePlanets, config, maxNativeEmpires);

  layWorlds(systems, config.seed);

  const wildRng = new PRNG(`${config.seed}:wilds`);
  const wilds = layWilds(wildRng, systems, adj, nebulae, species, deepTime, config.wildSpace, regions.gateways?.map((g) => g.systemId));

  const ctx: HistoryContext = {
    rng,
    config,
    systems,
    adj,
    systemById,
    lanes: indexLanes(hyperlanes),
    majorRoutes: [],
    species,
    empires: [],
    federations: [],
    empireById: new Map(),
    empireSystems: new Map(),
    contactedPairs: new Set(),
    habitablePlanets,
    events: [],
    snapshots: [],
    eventCounter: 0,
    usedTitles: new Set(),
    phrases: new Phrasebook(`${config.seed}:history`),
    colorCursor: 0,
    fedColorCursor: 0,
    usedFedNames: new Set(),
    maxNativeEmpires,
    prevTradeVolume: new Map(),
    latestTradeRoutes: [],
    fleets: [],
    latestTradeFleets: [],
    warGrievances: new Map(),
    trustMap: new Map(),
    recentConquests: new Map(),
    deepTime,
    wars: [],
    usedWarNames: new Set(),
    faiths: [],
    crises: [],
    wilds,
    wild: new Map(),
    wildRng,
    worldRng: new PRNG(`${config.seed}:worlds`),
    map: { ...regions, hyperlanes },
    provinces: new Map(),
  };

  // Year 0 is the first starflight; everything earlier belongs to the deep-time prologue
  const maxYear = Math.max(200, config.historyYears);
  if (config.nationTarget) ctx.nationGoal = { count: maxNativeEmpires, lastYear: maxYear };
  for (let year = 0; year <= maxYear; year += EPOCH_YEARS) {
    // Later years take longer, because there are more nations to follow
    if (year % 100 === 0) onProgress?.((year / maxYear) ** 1.4, `Year ${year} of ${maxYear}`);
    stepSingleEpoch(ctx, year);
  }
  endLostSpecialties(ctx);
  fitWorlds(ctx.systems, config.historyYears);

  return {
    species: ctx.species,
    empires: ctx.empires,
    federations: ctx.federations,
    events: ctx.events,
    snapshots: ctx.snapshots,
    tradeRoutes: ctx.latestTradeRoutes,
    fleets: ctx.fleets,
    tradeFleets: ctx.latestTradeFleets,
    deepTime,
    wars: ctx.wars,
    faiths: ctx.faiths,
    crises: ctx.crises,
    wilds: ctx.wilds,
    majorRoutes: ctx.majorRoutes,
    currentYear: maxYear,
  };
}

/** Saves made before the deep-time prologue have half-grown civilizations with no dates set. */
function backfillMilestones(systems: StarSystem[], species: Species[], now: number, rng: PRNG) {
  const elapsed: Record<string, number> = { Stone: 0, Bronze: 0.2, Industrial: 0.5, Atomic: 0.75, EarlySpace: 0.9 };
  for (const p of systems.flatMap((s) => s.planets)) {
    if (p.colonyEmpireId || (p.biosphere !== 'Sapient' && p.biosphere !== 'PreFTL')) continue;
    const sp = species.find((x) => x.id === p.nativeSpeciesId);
    if (!sp || sp.milestones) continue;
    const flight = now + Math.round(rng.range(0.6, 1.2) * 800 * (1 - (elapsed[p.techAge] ?? 0)));
    sp.milestones = {
      microbes: sp.emergedYear, complexLife: sp.emergedYear, sapience: sp.emergedYear,
      agriculture: Math.min(flight - 500, p.techAge === 'Stone' ? Infinity : now),
      industry: flight - 300,
      atomic: flight - 120,
      starflight: flight,
    };
  }
}

/**
 * Continues simulating an existing galaxy forward by `additionalYears` (in 25-year epochs),
 * preserving all current empires, federations, vassals, fleets, borders, populations, hyperlanes, custom edits, and chronicles!
 */
export function advanceHistory(galaxy: GalaxyData, additionalYears: number, onProgress?: OnProgress): GalaxyData {
  const epochs = Math.max(1, Math.round(additionalYears / 25));

  // Immutable clone of mutable simulation structures
  const systems: StarSystem[] = galaxy.systems.map((s) => ({
    ...s,
    stations: s.stations.map((st) => ({ ...st })),
    planets: s.planets.map((p) => ({
      ...p,
      moons: p.moons.map((m) => ({ ...m })),
      demographics: p.demographics ? { ...p.demographics } : undefined,
      character: p.character && structuredClone(p.character),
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
    rulers: e.rulers?.map((x) => ({ ...x })),
    officials: e.officials && Object.fromEntries(Object.entries(e.officials).map(([k, o]) => [k, { ...o }])),
    technologies: e.technologies?.slice(),
    vassalIds: [...(e.vassalIds ?? [])],
    relations: e.relations ? { ...e.relations } : {},
    economy: e.economy
      ? {
          production: { ...e.economy.production },
          consumption: { ...e.economy.consumption },
          tradeNet: { ...e.economy.tradeNet },
          net: { ...e.economy.net },
          upkeep: e.economy.upkeep
            ? {
                fleets: { ...e.economy.upkeep.fleets },
                trade: { ...e.economy.upkeep.trade },
                stations: { ...e.economy.upkeep.stations },
                administration: { ...e.economy.upkeep.administration },
                tribute: { ...e.economy.upkeep.tribute },
                total: { ...e.economy.upkeep.total },
              }
            : undefined,
          navalCapacity: e.economy.navalCapacity,
          navalUsed: e.economy.navalUsed,
          fleetMaintenanceRatio: e.economy.fleetMaintenanceRatio,
          fiscalHealth: e.economy.fiscalHealth,
          deficitResources: e.economy.deficitResources ? [...e.economy.deficitResources] : undefined,
          stability: e.economy.stability,
          munitionsRatio: e.economy.munitionsRatio,
        }
      : undefined,
  }));

  const federations: Federation[] = (galaxy.federations ?? []).map((f) => ({
    ...f,
    memberEmpireIds: [...f.memberEmpireIds],
  }));

  const fleets: MilitaryFleet[] = (galaxy.fleets ?? []).map((f) => ({
    ...f,
    route: [...f.route],
    ships: { ...f.ships },
    upkeep: { ...f.upkeep },
  }));

  const wars: WarRecord[] = (galaxy.wars ?? []).map((w) => ({ ...w }));
  const events: HistoryEvent[] = galaxy.events.slice();
  const snapshots: HistorySnapshot[] = galaxy.snapshots.slice();

  const hyperlanes = galaxy.hyperlanes.map((l) => ({ ...l }));
  const adj = buildHyperlaneAdjacency(systems, hyperlanes);
  const systemById = new Map(systems.map((s) => [s.id, s]));
  const empireById = new Map(empires.map((e) => [e.id, e]));
  const empireSystems = new Map<string, Set<string>>();
  for (const e of empires) empireSystems.set(e.id, new Set());
  for (const s of systems) {
    for (const eid of getSystemEmpires(s)) {
      if (empireSystems.has(eid)) {
        empireSystems.get(eid)!.add(s.id);
      }
    }
  }

  // Reconstruct already-contacted empire pairs, grievances & trust from existing relations/allies/rivals
  const contactedPairs = new Set<string>();
  const warGrievances = new Map<string, number>();
  const trustMap = new Map<string, number>();
  for (const e of empires) {
    for (const aid of e.allies) contactedPairs.add(pairKey(e.id, aid));
    for (const rid of e.rivals) contactedPairs.add(pairKey(e.id, rid));
    if (e.relations) {
      for (const [tid, rel] of Object.entries(e.relations)) {
        const pk = pairKey(e.id, tid);
        contactedPairs.add(pk);
        if (rel.factors.warGrievances < 0) {
          warGrievances.set(pk, Math.min(warGrievances.get(pk) ?? 0, rel.factors.warGrievances));
        }
        if (rel.factors.trust > 0) {
          trustMap.set(pk, Math.max(trustMap.get(pk) ?? 0, rel.factors.trust));
        }
      }
    }
  }
  for (const ev of events) {
    if (ev.empireId && ev.secondaryEmpireId) {
      contactedPairs.add(pairKey(ev.empireId, ev.secondaryEmpireId));
    }
  }

  const rng = new PRNG(`${galaxy.config.seed}:continue:${galaxy.currentYear}`);
  layWorlds(systems, galaxy.config.seed);
  backfillMilestones(systems, species, galaxy.currentYear, rng);
  const habitablePlanets: { planet: Planet; system: StarSystem }[] = [];
  for (const s of systems) {
    for (const p of s.planets) {
      if (p.habitability >= 52) {
        habitablePlanets.push({ planet: p, system: s });
      }
    }
  }
  rng.shuffle(habitablePlanets);

  const maxNativeEmpires = nationCap(galaxy.config, systems.length);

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
    lanes: indexLanes(hyperlanes),
    majorRoutes: (galaxy.majorRoutes ?? []).map((r) => ({ ...r, systemIds: [...r.systemIds] })),
    species,
    empires,
    federations,
    empireById,
    empireSystems,
    contactedPairs,
    habitablePlanets,
    events,
    snapshots,
    eventCounter: events.length + 1,
    usedTitles: new Set(events.map((e) => e.title)),
    phrases: new Phrasebook(`${galaxy.config.seed}:continue:${galaxy.currentYear}`),
    colorCursor: empires.length,
    fedColorCursor: federations.length,
    usedFedNames: new Set(federations.map((f) => f.name)),
    maxNativeEmpires,
    prevTradeVolume,
    latestTradeRoutes: galaxy.tradeRoutes,
    fleets,
    latestTradeFleets: galaxy.tradeFleets ?? [],
    warGrievances,
    trustMap,
    recentConquests: new Map(),
    deepTime: galaxy.deepTime,
    wars,
    // Includes the names given to wars that older saves never recorded
    usedWarNames: new Set(buildWars(galaxy).map((w) => w.name.replace(/^The /, ''))),
    faiths: (galaxy.faiths ?? []).map((f) => ({ ...f })),
    crises: (galaxy.crises ?? []).map((c) => ({ ...c, systemIds: [...c.systemIds] })),
    wilds: (galaxy.wilds ?? []).map((w) => ({ ...w, systemIds: [...w.systemIds], until: { ...w.until } })),
    wild: new Map(),
    wildRng: new PRNG(`${galaxy.config.seed}:wilds:${galaxy.currentYear}`),
    worldRng: new PRNG(`${galaxy.config.seed}:worlds:${galaxy.currentYear}`),
    map: { hyperlanes, superSectors: galaxy.superSectors, sectors: galaxy.sectors, subSectors: galaxy.subSectors, offices: galaxy.offices, gateways: galaxy.gateways?.map((g) => ({ ...g })) },
    provinces: new Map(),
  };

  let year = galaxy.currentYear;
  recallOfficials(ctx, year);
  for (let i = 0; i < epochs; i++) {
    year += 25;
    onProgress?.(i / epochs, `Year ${year}`);
    stepSingleEpoch(ctx, year);
  }
  endLostSpecialties(ctx);
  fitWorlds(systems, year);

  return {
    ...galaxy,
    advances: [...(galaxy.advances ?? []), epochs * EPOCH_YEARS],
    ...(ctx.map.gateways && { gateways: ctx.map.gateways }),
    systems,
    species,
    empires,
    federations: ctx.federations,
    events,
    snapshots,
    tradeRoutes: ctx.latestTradeRoutes,
    fleets: ctx.fleets,
    tradeFleets: ctx.latestTradeFleets,
    wars: ctx.wars,
    faiths: ctx.faiths,
    crises: ctx.crises,
    wilds: ctx.wilds,
    hyperlanes,
    majorRoutes: ctx.majorRoutes,
    currentYear: year,
  };
}
