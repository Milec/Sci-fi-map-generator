import { stepFigures } from './figures';
import { stepLaws } from './law';
import { stepCities } from './cities';
import { stepReligion } from './religion';
import { applyInterventions } from './interventions';
import { stepBeyond } from './beyond';
import { stepClimate } from './climate';
import { blightOn, layEcologies, stepEcology } from './ecology';
import { fitWorlds, layWorlds, stepWorlds } from './worlds';
import { stepCompanies } from './companies';
import { agreed, closeFiles, standing, stepDiplomacy } from './diplomacy';
import { kinship, recount, stepMigrants } from './migrants';
import { stepPirates } from './pirates';
import type { OnProgress } from './progress';
import type {
  Community, Company, Dealing, PirateBand, Plot,
  Army, Empire, EmpireStatus, Faith, Figure, Federation, GalacticCrisis, GalaxyConfig, GalaxyData, HistoryEvent, HistorySnapshot,
  Crop, DeepTime, House, Language, Hyperlane, MajorRoute, MilitaryFleet, Nebula, Planet, Species, StarSystem, TradeFleet, TradeRoute,
  WarRecord, Warship, WildRegion,
} from '../types/galaxy';
import { indexLanes, stepRoads } from './roads';
import { buildHyperlaneAdjacency, simulateEconomyTick } from './economy';
import { addUnrest, isNation, type HistoryContext } from './context';
import { pairKey } from './util';
import { buildWars } from './chronicle';
import { activeInvasion, stepCrises } from './crises';
import { stepCulture } from './culture';
import { sharedWays, stepLanguages } from './language';
import { simulateDeepTime } from './deepTime';
import { reconcileGalaxyMilitaryFleets } from './fleets';
import type { MapShape } from './administration';
import { applyGovernance, recallOfficials, stepDefections, stepOfficials } from './officials';
import { stepPopulation } from './population';
import { forgive, reasons } from './causes';
import { chartOf } from './distance';
import { stepFinance } from './finance';
import { layDeposits } from './goods';
import { endLostSpecialties, stepSpecialties } from './specialize';
import { seatFounders, stepLeaders } from './leaders';
import { Phrasebook } from './narrative';
import { getSystemEmpires } from './ownership';
import { evaluateAllDiplomacy } from './politics';
import { PRNG } from './prng';
import { stepDynasties, trimHouses } from './dynasties';
import { layWilds, stepWilds } from './wilds';
import { seatFirstParties, stepFactions } from './factions';
import { chronicleSeries, stepAges } from './ages';
import { openWarsOf, settleWars } from './warfare';
import { stepOccupations } from './campaigns';
import { countTroops, deployArmies, deploymentOf } from './armies';
import { stepNavy } from './navy';
import { EPOCH_YEARS, openEpoch, type Turn } from './epoch/epoch';
import { awakenNatives } from './epoch/emergence';
import { buildHarvesters, research, settleFrontier, shareSystems, surveyFrontier } from './epoch/expansion';
import { dealWithNeighbors } from './epoch/neighbors';
import { buildWonder, divideRealms, markSupremacy, raiseCityWorld, stagnate, strainRealm } from './epoch/realm';
import { fightForIndependence, foundFederations, seekProtection, tendFederations } from './epoch/unions';

export interface HistorySimResult {
  majorRoutes: MajorRoute[];
  species: Species[];
  empires: Empire[];
  federations: Federation[];
  events: HistoryEvent[];
  snapshots: HistorySnapshot[];
  tradeRoutes: TradeRoute[];
  fleets: MilitaryFleet[];
  armies: Army[];
  warships: Warship[];
  dealings: Dealing[];
  plots: Plot[];
  companies: Company[];
  bands: PirateBand[];
  communities: Community[];
  tradeFleets: TradeFleet[];
  currentYear: number;
  deepTime: DeepTime;
  wars: WarRecord[];
  faiths: Faith[];
  figures: Figure[];
  crises: GalacticCrisis[];
  houses: House[];
  crops: Crop[];
  languages: Language[];
  wilds: WildRegion[];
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
    // Kept once, with the fleet as it is now
    honors: undefined,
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

function nationCap(config: GalaxyConfig, systemCount: number): number {
  if (config.nationTarget) return Math.min(Math.round(config.nationTarget), nationLimit(systemCount, config.wildSpace));
  return Math.max(4, Math.min(18, Math.round((systemCount / 36) * (0.6 + config.lifeProbability * 0.9))));
}

/** Opinions, stances and rivalries as they stand now. */
/** Pairs that ever signed, disputed, or exchanged anything. */
const dealingsOf = (ctx: HistoryContext) => [...ctx.dealings.values()].filter((d) => d.embassy || d.pacts.length || d.disputes.length || d.hostages.length);

function refreshDiplomacy(ctx: HistoryContext) {
  evaluateAllDiplomacy({ ...ctx, aggressionFactor: ctx.config.aggressionFactor, customs: (a, b) => sharedWays(ctx.languages, a, b), dealt: (a, b) => standing(ctx.dealings, a.id, b.id) + kinship(ctx.communities, (id) => ctx.systemById.get(id)?.empireId, a.id, b.id) });
}

/** Records the worst famines of the last few years. */
function tellFamines(ctx: HistoryContext, famines: ReturnType<typeof simulateEconomyTick>['famineColonies'], year: number) {
  const { empireById, systemById } = ctx;
  for (const fam of famines.filter((f) => !empireById.get(f.empireId)?.crisisId).slice(0, 2)) {
    const famEmp = empireById.get(fam.empireId);
    const famSys = systemById.get(fam.systemId);
    if (famEmp && famSys) {
      const lost = fam.lostPop.toFixed(1);
      const war = openWarsOf(ctx, famEmp.id)[0];
      const opening = war && ctx.events.find((e) => e.warId === war.id);
      const cost = famEmp.economy?.prices?.food ?? 100;
      const id = chronicleSeries(ctx, year, famEmp, {
        causes: reasons(
          blightOn(ctx, fam.planetName, fam.systemId, year),
          !!opening && { text: `Convoys cut by ${war.name.replace(/^The /, 'the ')}`, event: opening.id },
          cost >= 140 && { text: `Food at ${cost}% of its normal price` },
          !!famEmp.finance?.shutOutUntil && { text: 'A state too poor to buy grain', event: famEmp.finance.trouble },
          (famEmp.economy?.net.food ?? 0) < 0 && { text: 'More people than its farms could feed' },
        ),
        kind: 'famine', category: 'catastrophe', systemId: famSys.id, amount: fam.lostPop,
        once: () => [`Famine on ${fam.planetName}`, ctx.phrases.pick('famine', [
          `Disrupted freight corridors brought acute famine to ${fam.planetName}. ${famEmp.name} logged ${lost} billion dead or displaced.`,
          `Scheduled grain convoys to ${fam.planetName} failed to arrive, leaving ${lost} billion residents of ${famEmp.name} dead of starvation or evacuated.`,
          `Emergency rationing collapsed on ${fam.planetName} in the ${famSys.name} system, reducing the ${famEmp.name} colony population by ${lost} billion.`,
          `Crop blight wiped out the local harvest on ${fam.planetName} before relief shipments from ${famEmp.name} could clear transit; ${lost} billion people perished.`,
          `Auditors found the strategic grain reserves of ${fam.planetName} far below reported tonnage; ${famEmp.name} lost ${lost} billion colonists before emergency imports arrived.`,
          `Food riots broke out across ${fam.planetName} as depot stocks ran dry. By the time ${famEmp.name} stabilized supply lines, ${lost} billion people were dead or gone.`,
        ])],
        many: (n, since, total) => [`Hungry Years of ${famEmp.name}`, ctx.phrases.pick('famines', [
          `Between Year ${since} and Year ${year}, famine struck the worlds of ${famEmp.name} ${n} times, costing ${Math.round(total)} billion lives, most recently on ${fam.planetName}.`,
          `${n} severe famines in ${year - since || 25} years cost ${famEmp.name} ${Math.round(total)} billion people, with the latest supply collapse hitting ${fam.planetName}.`,
          `Colonial population growth outstripped ${famEmp.name}'s bulk grain shipping. From Year ${since} to Year ${year}, ${n} famines claimed ${Math.round(total)} billion lives, most recently on ${fam.planetName}.`,
        ])],
      });
      addUnrest(famEmp, 2, 'Famine', id);
    }
  }
}

/** One step of history: natives wake, every nation takes its turn, unions shift, and the books are closed. */
function stepSingleEpoch(ctx: HistoryContext, year: number) {
  const ep = openEpoch(ctx, year);
  const { rng, config, systems, adj, species, empires, empireSystems, battleSystemIds, battleLossMult, mustEndure, actions } = ep;
  awakenNatives(ep);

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

  refreshDiplomacy(ctx);

  // 2. SPACEFARING EMPIRE EXPANSION, COLONIZATION, DIPLOMACY, WARS & LEGENDS
  const activeEmpires = empires.filter((e) => e.status === 'Active');
  rng.shuffle(activeEmpires);

  const totalClaimedInGalaxy = systems.filter((s) => s.empireId !== null).length;

  ctx.chart = chartOf(systems, ctx.lanes.values(), config, ctx.wild);
  // Maps from before there were armies raise them when their history goes on
  if (!ctx.armies.length) deployArmies(deploymentOf(ctx, year));
  applyInterventions(ctx, actions, year);

  for (const e of empires) {
    // Tempers cool on their own if nothing new provokes them
    if (e.unrest) addUnrest(e, -e.unrest * 0.3);
    forgive(e, 0.7);
  }
  stepDynasties(ctx, year);
  stepLeaders(ctx, actions, year);
  stepPopulation(ctx, year);
  stepCulture(ctx, year);
  stepLanguages(ctx, year);
  stepReligion(ctx, year);
  stepFigures(ctx, year);
  stepLaws(ctx, actions, year);
  stepCrises(ctx, actions, year);
  stepWilds(ctx, actions, year);
  stepAges(ctx, actions, year, mustEndure);
  stepBeyond(ctx, year);
  stepSpecialties(ctx, year);
  stepClimate(ctx, year);
  stepEcology(ctx, year);
  stepWorlds(ctx, actions, year);
  stepFactions(ctx, actions, year);
  stepDiplomacy(ctx, actions, year);
  stepPirates(ctx, year);
  const crisisRages = activeInvasion(ctx.crises) !== undefined;

  for (const emp of activeEmpires) {
    if (!isNation(emp)) continue;
    const owned = empireSystems.get(emp.id);
    if (!owned || owned.size === 0) {
      actions.collapse(emp, year);
      continue;
    }

    const turn: Turn = {
      emp,
      owned,
      ambition: emp.ambition ?? 1.0,
      doctrine: emp.doctrine ?? 'Regional Power',
      stability: emp.economy?.stability ?? 85,
    };
    research(ep, turn);
    const frontier = surveyFrontier(ep, turn);
    settleFrontier(ep, turn, frontier);
    buildHarvesters(ep, turn);
    shareSystems(ep, turn, frontier);
    dealWithNeighbors(ep, turn, frontier.borderingEmpires, crisisRages);
    markSupremacy(ep, turn, totalClaimedInGalaxy);
    raiseCityWorld(ep, turn);
    buildWonder(ep, turn);
    strainRealm(ep, turn);
    stagnate(ep, turn);
  }
  divideRealms(ep);

  stepDefections(ctx, actions, year, mustEndure);
  settleWars(ctx, actions, year);
  stepOccupations(ctx, actions, year);
  const liveActive = empires.filter(isNation);
  seekProtection(ep, liveActive);
  fightForIndependence(ep, liveActive);
  foundFederations(ep, liveActive);
  tendFederations(ep, liveActive);

  // 5. REFRESH DIPLOMACY, RECONCILE PHYSICAL MILITARY FLEETS & RUN HYPERLANE ECONOMY WITH REAL UPKEEP
  // Refresh bilateral -100..+100 diplomacy first so trade routing respects all wars, federations, and vassals from this epoch
  refreshDiplomacy(ctx);

  ctx.fleets = reconcileGalaxyMilitaryFleets({
    empires,
    systems,
    adj,
    tradeRoutes: ctx.latestTradeRoutes,
    existingFleets: ctx.fleets,
    battleSystemIds,
    battleLossMult,
  });
  deployArmies(deploymentOf(ctx, year));
  stepNavy(ctx, year);

  seatFounders(ctx, year);
  seatFirstParties(ctx, year);
  applyGovernance(ctx, year);
  stepFinance(ctx, actions, year);
  // Every border has settled by now, so offices and streets can be counted under the right flag
  stepCompanies(ctx, year);
  stepMigrants(ctx, year);
  const ecoRes = simulateEconomyTick(systems, empires, adj, species, ctx.fleets, ctx.lanes, ctx.armies, (a, b) => agreed(ctx.dealings, a, b));
  ctx.latestTradeRoutes = ecoRes.tradeRoutes;
  ctx.latestTradeFleets = ecoRes.tradeFleets;
  ctx.prevTradeVolume = ecoRes.interEmpireTradeVolume;
  stepRoads(ctx, ecoRes.flows, battleSystemIds, year);
  stepOfficials(ctx, year);
  stepCities(ctx, year);

  tellFamines(ctx, ecoRes.famineColonies, year);
  recount(ctx);
  countTroops(ctx);
  closeFiles(ctx, year);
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
  onProgress?: OnProgress,
  /** Set when the stars have names already, which new species then leave alone */
  named = false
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

  const { deepTime, species } = simulateDeepTime(rng, systems, habitablePlanets, config, maxNativeEmpires, named);

  layWorlds(systems, config.seed);
  layEcologies(systems);
  layDeposits(systems, config.seed);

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
    armies: [],
    warships: [],
    dealings: new Map(),
    plots: [],
    companies: [],
    bands: [],
    communities: [],
    communityCount: 0,
    shipCount: 0,
    latestTradeFleets: [],
    warGrievances: new Map(),
    trustMap: new Map(),
    recentConquests: new Map(),
    deepTime,
    wars: [],
    usedWarNames: new Set(),
    faiths: [],
    figures: [],
    crises: [],
    houses: [],
    crops: [],
    languages: [],
    houseCount: 0,
    houseRng: new PRNG(`${config.seed}:houses`),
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
    armies: ctx.armies,
    warships: ctx.warships,
    dealings: dealingsOf(ctx),
    plots: ctx.plots,
    companies: ctx.companies,
    bands: ctx.bands,
    communities: ctx.communities,
    tradeFleets: ctx.latestTradeFleets,
    deepTime,
    wars: ctx.wars,
    faiths: ctx.faiths,
    figures: ctx.figures,
    crises: ctx.crises,
    houses: trimHouses(ctx.houses, ctx.empires, maxYear) ?? [],
    crops: ctx.crops,
    languages: ctx.languages,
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
      cities: p.cities && structuredClone(p.cities),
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
                armies: e.economy.upkeep.armies && { ...e.economy.upkeep.armies },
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
          prices: e.economy.prices,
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

  const wars: WarRecord[] = (galaxy.wars ?? []).map((w) => ({ ...w, taken: w.taken?.map((t) => ({ ...t })) }));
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
  layEcologies(systems);
  layDeposits(systems, galaxy.config.seed);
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
    armies: structuredClone(galaxy.armies ?? []),
    warships: structuredClone(galaxy.warships ?? []),
    dealings: new Map(structuredClone(galaxy.dealings ?? []).map((d) => [d.id, d])),
    plots: structuredClone(galaxy.plots ?? []),
    companies: structuredClone(galaxy.companies ?? []),
    bands: structuredClone(galaxy.bands ?? []),
    communities: structuredClone(galaxy.communities ?? []),
    communityCount: Math.max(0, ...(galaxy.communities ?? []).map((c) => Number(c.id.split('-').pop()) + 1)),
    shipCount: (galaxy.warships ?? []).reduce((n, w) => Math.max(n, Number(w.id.slice(5)) + 1 || 0), 0),
    latestTradeFleets: galaxy.tradeFleets ?? [],
    warGrievances,
    trustMap,
    recentConquests: new Map(),
    deepTime: galaxy.deepTime,
    wars,
    // Includes the names given to wars that older saves never recorded
    usedWarNames: new Set(buildWars(galaxy).map((w) => w.name.replace(/^The /, ''))),
    faiths: (galaxy.faiths ?? []).map((f) => ({ ...f })),
    figures: (galaxy.figures ?? []).map((f) => ({ ...f })),
    crises: (galaxy.crises ?? []).map((c) => ({ ...c, systemIds: [...c.systemIds] })),
    houses: structuredClone(galaxy.houses ?? []),
    crops: structuredClone(galaxy.crops ?? []),
    languages: structuredClone(galaxy.languages ?? []),
    houseCount: (galaxy.houses ?? []).reduce((n, x) => Math.max(n, Number(x.id.slice(2)) + 1 || 0), 0),
    houseRng: new PRNG(`${galaxy.config.seed}:houses:${galaxy.currentYear}`),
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
    armies: ctx.armies,
    warships: ctx.warships,
    dealings: dealingsOf(ctx),
    plots: ctx.plots,
    companies: ctx.companies,
    bands: ctx.bands,
    communities: ctx.communities,
    tradeFleets: ctx.latestTradeFleets,
    wars: ctx.wars,
    faiths: ctx.faiths,
    figures: ctx.figures,
    crises: ctx.crises,
    houses: trimHouses(ctx.houses, ctx.empires, year) ?? [],
    crops: ctx.crops,
    languages: ctx.languages,
    wilds: ctx.wilds,
    hyperlanes,
    majorRoutes: ctx.majorRoutes,
    currentYear: year,
  };
}
