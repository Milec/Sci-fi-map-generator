import type {
  Community, Company, Dealing, PirateBand, Plot,
  Army, Crop, Figure, Language, BattleRecord, Cause, DeepTime, Empire, Faith, Federation, GalacticCrisis, GalaxyConfig, HistoryCategory, House,
  HistoryEvent, HistorySnapshot, Hyperlane, MajorRoute, MilitaryFleet, Planet, Species, StarSystem, TradeFleet,
  TradeRoute, WarRecord, Warship, WildRegion,
} from '../types/galaxy';
import type { MapShape } from './administration';
import type { Province } from './officials';
import { blame } from './causes';
import type { Chart } from './distance';
import { ordinalName, Phrasebook } from './narrative';
import type { PRNG } from './prng';

/** Everything the epoch loop reads and changes, shared by the modules that make up an epoch. */
export interface HistoryContext {
  rng: PRNG;
  config: GalaxyConfig;
  systems: StarSystem[];
  adj: Map<string, string[]>;
  /** Hyperlanes by the pair of systems they join */
  lanes: Map<string, Hyperlane>;
  majorRoutes: MajorRoute[];
  systemById: Map<string, StarSystem>;
  species: Species[];
  empires: Empire[];
  federations: Federation[];
  empireById: Map<string, Empire>;
  empireSystems: Map<string, Set<string>>;
  contactedPairs: Set<string>;
  habitablePlanets: { planet: Planet; system: StarSystem }[];
  events: HistoryEvent[];
  snapshots: HistorySnapshot[];
  eventCounter: number;
  /** Titles already used, so a repeated battle or famine is numbered rather than duplicated */
  usedTitles: Set<string>;
  phrases: Phrasebook;
  /** Set while a person's change is carried out, which limits on the number of nations do not stop */
  forced?: boolean;
  colorCursor: number;
  fedColorCursor: number;
  usedFedNames: Set<string>;
  maxNativeEmpires: number;
  /** How many nations should be alive in the last generated year, when the user asked for a number */
  nationGoal?: { count: number; lastYear: number };
  prevTradeVolume: Map<string, number>;
  latestTradeRoutes: TradeRoute[];
  fleets: MilitaryFleet[];
  armies: Army[];
  warships: Warship[];
  /** What nations have between them short of war, by pair */
  dealings: Map<string, Dealing>;
  plots: Plot[];
  companies: Company[];
  bands: PirateBand[];
  communities: Community[];
  /** How many communities there have ever been, for ids */
  communityCount: number;
  /** Named ships ever launched, for numbering */
  shipCount: number;
  latestTradeFleets: TradeFleet[];
  warGrievances: Map<string, number>;
  trustMap: Map<string, number>;
  recentConquests: Map<string, number>;
  deepTime: DeepTime | undefined;
  wars: WarRecord[];
  usedWarNames: Set<string>;
  faiths: Faith[];
  figures: Figure[];
  crises: GalacticCrisis[];
  houses: House[];
  crops: Crop[];
  languages: Language[];
  /** Houses ever recorded, for numbering */
  houseCount: number;
  /** Chance for births, marriages, and deaths */
  houseRng: PRNG;
  wilds: WildRegion[];
  /** The wild region each untamed star belongs to; nobody can settle there */
  wild: Map<string, WildRegion>;
  /** Its own source of chance, so that a galaxy without wild space is unaffected by any of this */
  wildRng: PRNG;
  /** Chance for what happens on single worlds */
  worldRng: PRNG;
  /** Lanes, regions, and names given by the user, which decide how nations are divided */
  map: MapShape;
  /** The largest divisions of each nation, as they stood when the last epoch closed */
  provinces: Map<string, Province[]>;
  /** Lanes as ships travel them this epoch, with the journeys already worked out */
  chart?: Chart;
}

/** Actions that touch several parts of the simulation at once, provided by the epoch loop. */
export interface EpochActions {
  combatPowerOf(e: Empire): number;
  areInSameBloc(a: Empire, b: Empire): boolean;
  bindVassal(overlord: Empire, vassal: Empire): void;
  releaseVassal(vassal: Empire): void;
  collapse(emp: Empire, year: number): void;
  syncSystem(sys: StarSystem): void;
  /** Splits provinces away from `emp`; returns the new nation, or null if none could form */
  secede(emp: Empire, share: number, claim: 'Secession' | 'Civil War', lead?: Province | null): Empire | null;
  markBattle(systemId: string): void;
  /** Ends any alliance or overlordship between two nations */
  breakTies(a: Empire, b: Empire): void;
}

export function pushEvent(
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
    battle?: BattleRecord;
    warId?: string;
    causes?: Cause[];
  }
): string {
  const id = `evt-${ctx.eventCounter++}`;
  if (extra?.causes?.length === 0) extra = { ...extra, causes: undefined };
  ctx.events.push({
    id,
    year,
    category,
    title: ordinalName(title, ctx.usedTitles),
    description,
    ...extra,
  });
  return id;
}

/** 45 is enough to bring down any government, and no more is ever counted. `why` is remembered as long as the anger is. */
export function addUnrest(emp: Empire, amount: number, why?: string, event?: string) {
  emp.unrest = Math.max(0, Math.min(45, Math.round(((emp.unrest ?? 0) + amount) * 10) / 10));
  if (why && amount > 0) blame(emp, why, amount, event);
}

/** Nations proper: neither fallen, stagnant, nor a crisis wearing a border. */
export const isNation = (e: Empire) => e.status === 'Active' && !e.crisisId;
