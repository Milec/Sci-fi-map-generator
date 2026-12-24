import type { PRNG } from './prng';
import type { Empire, Ethic, HistoryEvent, TechnologyId } from '../types/galaxy';
import type { HistoryContext } from './context';
import { pushEvent } from './context';
import { isOpen } from './warfare';

/** What a technology changes. Shares are added to 1 before they scale anything. */
export interface TechEffects {
  food: number;
  ore: number;
  energy: number;
  industry: number;
  /** Battle strength at all times, when attacking, and when defending */
  combat: number;
  attack: number;
  defense: number;
  /** Naval capacity */
  naval: number;
  /** Share of fleet upkeep saved */
  fleetUpkeep: number;
  /** Share of crews saved in battle */
  crews: number;
  /** Strength against swarms, machine revolts, and pirates */
  warding: number;
  /** Added to the chance of gaining a tech level each epoch */
  research: number;
  education: number;
  /** Extra frontier claims per epoch, as a chance */
  expansion: number;
  /** Added to the chance that an expedition into wild space succeeds */
  frontier: number;
  /** Lanes a nation can keep up */
  roads: number;
  /** Share of convoy upkeep saved */
  freight: number;
  /** Share of the cost of governing saved */
  admin: number;
  /** Points of stability */
  stability: number;
  /** Points of loyalty among officials */
  loyalty: number;
  /** Points of opinion that other nations hold */
  diplomacy: number;
  /** Share of the unrest among foreign peoples and faiths prevented */
  tolerance: number;
  prosperity: number;
  /** Births */
  growth: number;
  /** Room on each world */
  housing: number;
  /** Longer lives */
  care: number;
  /** Share of plague deaths prevented */
  medicine: number;
  /** Share of plague infections prevented */
  quarantine: number;
}

export const TECH_FIELDS = {
  life: 'Life',
  industry: 'Industry',
  energy: 'Energy',
  warfare: 'Warfare',
  travel: 'Travel',
  society: 'Society',
  mind: 'Minds & machines',
} as const;
export type TechField = keyof typeof TECH_FIELDS;

export interface TechnologyDef {
  name: string;
  field: TechField;
  minLevel: number;
  requires?: TechnologyId;
  /** A nation that takes one of the two can never take the other */
  rulesOut?: TechnologyId;
  effects: Partial<TechEffects>;
  favoredBy?: Ethic[];
  /** Nations with any of these ethics never take it up */
  shunnedBy?: Ethic[];
  /** Something it does beyond its effects */
  special?: string;
  /** How the breakthrough is told when a nation is first in the galaxy to reach it */
  story: string;
}

export const TECHNOLOGIES: Record<TechnologyId, TechnologyDef> = {
  hydroponics: { name: 'Orbital Hydroponics', field: 'life', minLevel: 2, effects: { food: 0.08 }, story: 'Harvests no longer depended on seasons, soil, or a sun.' },
  soilMakers: { name: 'Soil Makers', field: 'life', minLevel: 4, requires: 'hydroponics', effects: { food: 0.06 }, story: 'Bacteria bred for the purpose turned bare rock into fields within a lifetime.' },
  geneTailoring: { name: 'Gene Tailoring', field: 'life', minLevel: 4, effects: { medicine: 0.25, food: 0.03 }, story: 'Physicians began to edit illness out before birth.' },
  quarantineFields: { name: 'Quarantine Fields', field: 'life', minLevel: 7, effects: { quarantine: 0.4, medicine: 0.08 }, story: 'A sick city could now be sealed in an afternoon, with its people alive inside.' },
  artificialWombs: { name: 'Artificial Wombs', field: 'life', minLevel: 9, requires: 'geneTailoring', effects: { growth: 0.12 }, shunnedBy: ['Spiritualist'], story: 'The first generation without birthdays asked what they should celebrate instead.' },
  worldShaping: { name: 'World Shaping', field: 'life', minLevel: 10, requires: 'soilMakers', effects: { food: 0.04 }, special: 'reshapes harsh worlds', story: 'Engineers stopped searching for better worlds and started making them.' },
  livingHulls: { name: 'Living Hulls', field: 'life', minLevel: 11, requires: 'geneTailoring', effects: { fleetUpkeep: 0.1, combat: 0.05 }, favoredBy: ['Xenophile'], story: 'Damaged ships now healed on the way home.' },
  adaptiveBodies: { name: 'Adaptive Bodies', field: 'life', minLevel: 13, requires: 'geneTailoring', effects: { housing: 0.15, expansion: 0.05 }, favoredBy: ['Materialist'], shunnedBy: ['Spiritualist'], story: 'Settlers were altered to suit the world, which was cheaper than the reverse.' },
  openLongevity: { name: 'Open Longevity', field: 'life', minLevel: 14, requires: 'geneTailoring', rulesOut: 'elixirCourts', effects: { care: 0.08, prosperity: 0.03 }, favoredBy: ['Egalitarian'], story: 'The treatment was free, and within a century nobody remembered dying at eighty.' },
  elixirCourts: { name: 'Elixir Courts', field: 'life', minLevel: 14, requires: 'geneTailoring', rulesOut: 'openLongevity', effects: { loyalty: 8, stability: -2 }, favoredBy: ['Authoritarian'], story: 'Long life became a gift of the state, and could be taken back.' },
  oceanSeeding: { name: 'Ocean Seeding', field: 'life', minLevel: 13, requires: 'worldShaping', effects: { food: 0.08 }, special: 'reshapes worlds faster', story: 'Comets were steered into deserts, and the rain lasted forty years.' },
  matterKitchens: { name: 'Matter Kitchens', field: 'life', minLevel: 16, requires: 'hydroponics', effects: { food: 0.1, prosperity: 0.02 }, story: 'Hunger was now a fault in the plumbing.' },
  deepCoreMining: { name: 'Deep-Core Mining', field: 'industry', minLevel: 2, effects: { ore: 0.1 }, story: 'Drills reached the mantles of worlds long written off as exhausted.' },
  orbitalYards: { name: 'Orbital Shipyards', field: 'industry', minLevel: 5, effects: { naval: 0.06, industry: 0.03 }, favoredBy: ['Militarist'], story: 'Ships too large to survive a landing were built where they would never need one.' },
  nanoforges: { name: 'Nanoforges', field: 'industry', minLevel: 6, effects: { industry: 0.1 }, favoredBy: ['Materialist'], story: 'Factories shrank to the size of a room and never closed.' },
  cometHerding: { name: 'Comet Herding', field: 'industry', minLevel: 7, requires: 'deepCoreMining', effects: { ore: 0.08 }, story: 'Ice and iron now arrived by themselves, on a timetable.' },
  arcologies: { name: 'Arcology Engineering', field: 'industry', minLevel: 8, effects: { stability: 2, housing: 0.06 }, favoredBy: ['Authoritarian'], special: 'city-worlds built twice as often', story: 'Architects stopped drawing buildings and began drawing cities.' },
  mendingAlloys: { name: 'Self-Mending Alloys', field: 'industry', minLevel: 9, requires: 'nanoforges', effects: { fleetUpkeep: 0.08, admin: 0.04 }, story: 'Bridges, hulls, and reactors healed overnight, and half the engineers retired.' },
  autonomousFoundries: { name: 'Autonomous Foundries', field: 'industry', minLevel: 12, requires: 'nanoforges', effects: { industry: 0.08, prosperity: -0.02 }, favoredBy: ['Materialist'], shunnedBy: ['Egalitarian'], special: 'needs fewer workers', story: 'The last shift walked out of the gates, and the noise inside did not change.' },
  megaEngineering: { name: 'Mega-Engineering', field: 'industry', minLevel: 14, requires: 'arcologies', effects: { industry: 0.03 }, special: 'wonders built three times as often', story: 'Planners began to give the size of a building in degrees of sky.' },
  matterCompilers: { name: 'Matter Compilers', field: 'industry', minLevel: 15, requires: 'nanoforges', effects: { industry: 0.1, prosperity: 0.03 }, story: 'Anything that could be described could be made.' },
  coreTaps: { name: 'Core Taps', field: 'industry', minLevel: 17, requires: 'deepCoreMining', effects: { ore: 0.12, energy: 0.04, stability: -2 }, shunnedBy: ['Pacifist'], story: 'Whole worlds hummed at a pitch their people learned not to hear.' },
  fusionGrids: { name: 'Continental Fusion Grids', field: 'energy', minLevel: 3, effects: { energy: 0.06, industry: 0.03 }, favoredBy: ['Materialist'], story: 'Power became cheap enough to stop metering.' },
  beamedPower: { name: 'Beamed Power', field: 'energy', minLevel: 6, requires: 'fusionGrids', effects: { energy: 0.03, admin: 0.04 }, story: 'Remote stations were lit from the capital, and could be darkened from there.' },
  antimatterCells: { name: 'Antimatter Cells', field: 'energy', minLevel: 10, requires: 'fusionGrids', effects: { energy: 0.04, attack: 0.04 }, story: 'A thimble of fuel would cross the galaxy, or level a continent.' },
  stellarLifting: { name: 'Stellar Lifting', field: 'energy', minLevel: 12, requires: 'fusionGrids', effects: { energy: 0.06, ore: 0.08 }, story: 'Engineers began to mine the stars themselves.' },
  vacuumWells: { name: 'Vacuum Wells', field: 'energy', minLevel: 18, requires: 'stellarLifting', effects: { energy: 0.09, industry: 0.06 }, story: 'Empty space turned out to be the richest mine of all.' },
  singularityEngines: { name: 'Singularity Engines', field: 'energy', minLevel: 24, requires: 'vacuumWells', effects: { energy: 0.05, industry: 0.08, fleetUpkeep: 0.05 }, story: 'Each city kept a small black hole, and a committee that worried about it.' },
  shieldLattices: { name: 'Shield Lattices', field: 'warfare', minLevel: 3, effects: { defense: 0.08, combat: 0.02 }, favoredBy: ['Militarist'], story: 'For the first time a warship could be hit and not die of it.' },
  seekingMunitions: { name: 'Seeking Munitions', field: 'warfare', minLevel: 5, effects: { combat: 0.05 }, favoredBy: ['Militarist'], story: 'Missiles learned to wait.' },
  phasedLances: { name: 'Phased Lances', field: 'warfare', minLevel: 6, requires: 'shieldLattices', effects: { attack: 0.1, combat: 0.03 }, favoredBy: ['Militarist'], story: 'Every shield in the galaxy was obsolete by the end of the year.' },
  droneSwarms: { name: 'Drone Swarms', field: 'warfare', minLevel: 8, requires: 'seekingMunitions', rulesOut: 'titanHulls', effects: { combat: 0.05, crews: 0.35 }, favoredBy: ['Materialist'], story: 'Admirals fought from armchairs, and slept better for it.' },
  titanHulls: { name: 'Titan Hulls', field: 'warfare', minLevel: 8, requires: 'shieldLattices', rulesOut: 'droneSwarms', effects: { naval: 0.1, combat: 0.04 }, favoredBy: ['Militarist'], story: 'The new flagships had their own weather.' },
  swarmScreens: { name: 'Swarm Screens', field: 'warfare', minLevel: 9, requires: 'shieldLattices', effects: { warding: 0.3, defense: 0.04 }, story: 'Gunners stopped aiming at ships and began aiming at the sky.' },
  orbitalBastions: { name: 'Orbital Bastions', field: 'warfare', minLevel: 10, requires: 'shieldLattices', effects: { defense: 0.12 }, favoredBy: ['Pacifist'], story: 'No fleet had ever taken a world that could shoot back this well.' },
  coldRunning: { name: 'Cold Running', field: 'warfare', minLevel: 11, requires: 'seekingMunitions', effects: { attack: 0.08 }, favoredBy: ['Xenophobe'], story: 'A fleet that gave off no heat was a rumor until it opened fire.' },
  gravityLances: { name: 'Gravity Lances', field: 'warfare', minLevel: 13, requires: 'phasedLances', effects: { combat: 0.07 }, favoredBy: ['Militarist'], story: 'Armor no longer mattered. The weapon pulled on the crew.' },
  realityAnchors: { name: 'Reality Anchors', field: 'warfare', minLevel: 15, requires: 'phasedLances', effects: { defense: 0.1, combat: 0.04, stability: 3 }, favoredBy: ['Authoritarian'], story: 'Space inside a fortress now obeyed whoever held the keys.' },
  starbreakers: { name: 'Starbreakers', field: 'warfare', minLevel: 16, requires: 'gravityLances', effects: { attack: 0.05, diplomacy: -5 }, favoredBy: ['Militarist'], shunnedBy: ['Pacifist', 'Xenophile', 'Egalitarian'], special: 'can shatter enemy worlds', story: 'The test was held at an empty planet. There is no longer a planet there.' },
  foresightEngines: { name: 'Foresight Engines', field: 'warfare', minLevel: 21, requires: 'gravityLances', effects: { combat: 0.09, crews: 0.15 }, story: 'Battles were now lost several minutes before they began.' },
  laneBeacons: { name: 'Lane Beacons', field: 'travel', minLevel: 3, effects: { roads: 0.12 }, story: 'Pilots stopped praying before each jump.' },
  coldSleep: { name: 'Cold Sleep', field: 'travel', minLevel: 4, effects: { expansion: 0.12 }, story: 'Colonists closed their eyes over one world and opened them over another.' },
  quantumCouriers: { name: 'Quantum Couriers', field: 'travel', minLevel: 5, effects: { stability: 3, expansion: 0.06, loyalty: 3 }, story: 'News from the frontier now arrived the same day, and so did orders.' },
  deepSurvey: { name: 'Deep Survey', field: 'travel', minLevel: 6, effects: { frontier: 0.1 }, favoredBy: ['Xenophile'], story: 'The blank parts of the chart began to fill, and some were blank for a reason.' },
  cargoCatapults: { name: 'Cargo Catapults', field: 'travel', minLevel: 7, requires: 'laneBeacons', effects: { roads: 0.12, freight: 0.2 }, story: 'Freight was thrown from star to star and caught by someone else.' },
  beastLore: { name: 'Beast Lore', field: 'travel', minLevel: 8, requires: 'deepSurvey', effects: { frontier: 0.1, medicine: 0.05 }, favoredBy: ['Xenophile'], story: 'Hunters who had listened to the great beasts first came home more often.' },
  hardLight: { name: 'Hard-Light Shelters', field: 'travel', minLevel: 11, requires: 'deepSurvey', effects: { frontier: 0.1, housing: 0.05 }, story: 'Colonists slept under dead stars behind walls made of nothing.' },
  jumpGates: { name: 'Jump Gate Theory', field: 'travel', minLevel: 13, requires: 'quantumCouriers', effects: { expansion: 0.2, roads: 0.15, loyalty: 3 }, favoredBy: ['Xenophile'], story: 'Distance stopped being the thing that held empires together or kept them apart.' },
  foldedCorridors: { name: 'Folded Corridors', field: 'travel', minLevel: 18, requires: 'jumpGates', effects: { admin: 0.08, roads: 0.15, attack: 0.04 }, story: 'The capital was now one door away from everywhere.' },
  neuralTutors: { name: 'Neural Tutors', field: 'mind', minLevel: 3, effects: { education: 0.06 }, story: 'Children learned in a season what had taken their parents a decade.' },
  latticeComputing: { name: 'Lattice Computing', field: 'mind', minLevel: 5, effects: { research: 0.03 }, favoredBy: ['Materialist'], story: 'Questions that had closed whole careers were answered over lunch.' },
  deepCover: { name: 'Deep Cover', field: 'mind', minLevel: 7, effects: { loyalty: 2 }, favoredBy: ['Xenophobe'], shunnedBy: ['Pacifist'], special: 'steals technologies from other nations', story: 'The best spies were the ones who had forgotten that they were spies.' },
  syntheticMinds: { name: 'Synthetic Minds', field: 'mind', minLevel: 9, requires: 'latticeComputing', rulesOut: 'livingCalculators', effects: { research: 0.05, industry: 0.06 }, favoredBy: ['Materialist'], special: 'needs fewer workers, but the machines may revolt', story: 'The new minds did everything asked of them, and asked almost nothing in return.' },
  livingCalculators: { name: 'Living Calculators', field: 'mind', minLevel: 9, requires: 'neuralTutors', rulesOut: 'syntheticMinds', effects: { research: 0.04, loyalty: 3, education: 0.03 }, favoredBy: ['Spiritualist'], story: 'Thinking machines were outlawed, and people were trained to do without them.' },
  precursorLinguistics: { name: 'Precursor Linguistics', field: 'mind', minLevel: 10, effects: { research: 0.04, frontier: 0.06 }, story: 'The oldest inscription in the galaxy was finally read. It was a list of debts.' },
  mindShackles: { name: 'Mind Shackles', field: 'mind', minLevel: 11, requires: 'syntheticMinds', rulesOut: 'machineAccord', effects: { industry: 0.08, admin: 0.04 }, favoredBy: ['Authoritarian'], special: 'doubles the risk of a machine revolt', story: 'Every synthetic mind was given a second mind to watch it.' },
  machineAccord: { name: 'Machine Accord', field: 'mind', minLevel: 11, requires: 'syntheticMinds', rulesOut: 'mindShackles', effects: { stability: 3, prosperity: 0.02 }, favoredBy: ['Egalitarian'], special: 'ends the risk of a machine revolt', story: 'The machines asked for wages. It was the first thing they had ever asked for.' },
  mindUpload: { name: 'Mind Upload', field: 'mind', minLevel: 15, requires: 'syntheticMinds', effects: { medicine: 0.25, research: 0.02 }, shunnedBy: ['Spiritualist'], special: 'people live longer', story: 'Death became, for those who could pay, a matter of paperwork.' },
  starMinds: { name: 'Star-Sized Minds', field: 'mind', minLevel: 20, requires: 'latticeComputing', effects: { research: 0.04, admin: 0.08 }, story: 'A computer the size of a sun was switched on, and asked for something to do.' },
  openArchives: { name: 'Open Archives', field: 'society', minLevel: 4, rulesOut: 'panopticon', effects: { research: 0.02, diplomacy: 4, education: 0.03 }, favoredBy: ['Egalitarian'], story: 'Every archive was opened to every citizen, and to every spy.' },
  panopticon: { name: 'Panopticon', field: 'society', minLevel: 4, rulesOut: 'openArchives', effects: { stability: 5, loyalty: 5, prosperity: -0.02 }, favoredBy: ['Authoritarian'], shunnedBy: ['Egalitarian'], story: 'Crime ended. Nobody was sure what else had.' },
  commonTongue: { name: 'Common Tongue', field: 'society', minLevel: 5, effects: { tolerance: 0.25, diplomacy: 2 }, favoredBy: ['Xenophile'], story: 'A language made in a laboratory became the one people argued in at home.' },
  logicMinistries: { name: 'Logic Ministries', field: 'society', minLevel: 6, effects: { admin: 0.07 }, story: 'The forms were still slow, but they now contradicted each other less.' },
  dreamTheatres: { name: 'Dream Theatres', field: 'society', minLevel: 7, effects: { stability: 3, prosperity: 0.02 }, story: 'Whole districts went to bed early to share the same ending.' },
  psionicChoirs: { name: 'Psionic Choirs', field: 'society', minLevel: 9, effects: { stability: 4, combat: 0.04, loyalty: 4 }, favoredBy: ['Spiritualist'], shunnedBy: ['Materialist'], story: 'Whole cities learned to dream together.' },
  predictiveCourts: { name: 'Predictive Courts', field: 'society', minLevel: 10, requires: 'logicMinistries', effects: { stability: 3, admin: 0.04 }, favoredBy: ['Authoritarian'], story: 'Verdicts arrived before the crimes, with apologies.' },
  perfectTranslation: { name: 'Perfect Translation', field: 'society', minLevel: 12, requires: 'commonTongue', effects: { diplomacy: 5, tolerance: 0.1 }, favoredBy: ['Xenophile', 'Pacifist'], story: 'Two enemies understood each other completely, and one of them stopped.' },
  sharedMemory: { name: 'Shared Memory', field: 'society', minLevel: 15, requires: 'commonTongue', effects: { tolerance: 0.25, stability: 2 }, story: 'Anyone could now remember being someone else.' },
  ancestorChoirs: { name: 'Ancestor Choirs', field: 'society', minLevel: 16, requires: 'psionicChoirs', effects: { loyalty: 5, tolerance: 0.15 }, favoredBy: ['Spiritualist'], story: 'The dead were consulted on policy, and proved conservative.' },
  postScarcity: { name: 'Post-Scarcity Economics', field: 'society', minLevel: 17, requires: 'matterCompilers', effects: { prosperity: 0.06, stability: 3 }, favoredBy: ['Egalitarian'], story: 'Money was abolished by an oversight, and nobody asked for it back.' },
};

export const TECH_IDS = Object.keys(TECHNOLOGIES) as TechnologyId[];

/** Wording for each effect: a share as a percentage, or plain points. Savings read as a minus. */
const WORDS: Record<keyof TechEffects, [label: string, kind: 'share' | 'saving' | 'points']> = {
  food: ['food capacity', 'share'], ore: ['ore capacity', 'share'], energy: ['energy capacity', 'share'], industry: ['industrial capacity', 'share'],
  combat: ['battle strength', 'share'], attack: ['strength when attacking', 'share'], defense: ['strength when defending', 'share'],
  naval: ['naval capacity', 'share'], fleetUpkeep: ['fleet upkeep', 'saving'], crews: ['crews lost in battle', 'saving'],
  warding: ['strength against swarms, revolts, and pirates', 'share'], research: ['chance of a breakthrough', 'share'], education: ['schooling', 'share'],
  expansion: ['chance of an extra colony', 'share'], frontier: ['success of expeditions into wild space', 'share'], roads: ['hyperlanes kept up', 'share'],
  freight: ['convoy upkeep', 'saving'], admin: ['cost of governing', 'saving'], stability: ['stability', 'points'], loyalty: ['loyalty of officials', 'points'],
  diplomacy: ['opinion of other nations', 'points'], tolerance: ['unrest among foreign peoples and faiths', 'saving'], prosperity: ['prosperity', 'share'],
  growth: ['births', 'share'], housing: ['room on each world', 'share'], care: ['survival in old age', 'share'],
  medicine: ['plague deaths', 'saving'], quarantine: ['plague infections', 'saving'],
};

/** What a technology does, in words. */
export function describeTechnology(id: TechnologyId): string {
  const def = TECHNOLOGIES[id];
  if (!def) return '';
  const parts = (Object.entries(def.effects) as [keyof TechEffects, number][]).map(([key, n]) => {
    const [label, kind] = WORDS[key];
    const size = kind === 'points' ? Math.abs(n) : `${Math.round(Math.abs(n) * 100)}%`;
    return `${label} ${(kind === 'saving') === n > 0 ? '−' : '+'}${size}`;
  });
  return [...parts, ...(def.special ? [def.special] : [])].join(', ').replace(/^./, (c) => c.toUpperCase());
}

/** However much a nation knows, some costs and dangers never go away entirely. */
const MOST: Partial<TechEffects> = { medicine: 0.75, quarantine: 0.75, tolerance: 0.7, admin: 0.35, fleetUpkeep: 0.3, freight: 0.5, crews: 0.6, diplomacy: 10, stability: 14 };

const EMPTY = Object.fromEntries(Object.keys(WORDS).map((k) => [k, 0])) as unknown as TechEffects;
const sums = new WeakMap<object, { known: number; effects: TechEffects }>();

export function techEffects(emp: Pick<Empire, 'technologies'>): TechEffects {
  const list = emp.technologies;
  if (!list?.length) return EMPTY;
  // Asked for constantly, and technologies are only ever added
  const kept = sums.get(list);
  if (kept?.known === list.length) return kept.effects;
  const sum = { ...EMPTY };
  for (const { id } of list) {
    const fx = TECHNOLOGIES[id]?.effects;
    if (!fx) continue;
    for (const key of Object.keys(fx) as (keyof TechEffects)[]) sum[key] += fx[key]!;
  }
  for (const key of Object.keys(MOST) as (keyof TechEffects)[]) sum[key] = Math.min(MOST[key]!, sum[key]);
  sums.set(list, { known: list.length, effects: sum });
  return sum;
}

export const hasTech = (emp: Pick<Empire, 'technologies'>, id: TechnologyId) =>
  (emp.technologies ?? []).some((t) => t.id === id);

/** Whether a nation could take up a technology, given what it knows and believes. */
function canLearn(emp: Empire, id: TechnologyId, reach = 0): boolean {
  const { minLevel, requires, rulesOut, shunnedBy } = TECHNOLOGIES[id];
  return (
    minLevel <= emp.techLevel + reach && !hasTech(emp, id) && (!requires || hasTech(emp, requires)) &&
    (!rulesOut || !hasTech(emp, rulesOut)) && !shunnedBy?.some((e) => emp.ethics.includes(e))
  );
}

/** How many technologies a nation at this level has worked out for itself. */
export const technologiesAt = (level: number) => Math.floor(Math.min(44, level * 0.72) + Math.max(0, level - 61) * 0.2);

/** What a nation studies depends on what it lacks. */
function urgency(ctx: HistoryContext, emp: Empire, def: TechnologyDef): number {
  const fx = def.effects;
  const net = emp.economy?.net;
  let n = 1;
  if (net) {
    if (fx.food && net.food < 2) n *= 2;
    if (fx.ore && net.ore < 1) n *= 2;
    if (fx.energy && net.energy < 1) n *= 2;
    if (fx.industry && (net.alloys < 1 || net.consumerGoods < 1)) n *= 1.6;
  }
  if (emp.economy?.fiscalHealth === 'Deficit' && (fx.admin || fx.fleetUpkeep || fx.freight)) n *= 1.8;
  if ((emp.unrest ?? 0) >= 10 && (fx.stability ?? 0) + (fx.tolerance ?? 0) + (fx.loyalty ?? 0) > 0) n *= 2;
  if (def.field === 'warfare' && ctx.wars.some((w) => isOpen(w) && (w.aggressorId === emp.id || w.defenderId === emp.id))) n *= 2;
  if ((fx.medicine || fx.quarantine) && ctx.crises.some((c) => c.kind === 'Plague' && c.endYear === null)) n *= 2.5;
  if (fx.warding && (emp.raided || ctx.crises.some((c) => c.empireId && c.endYear === null))) n *= 2.5;
  return n;
}

export function learn(ctx: HistoryContext, emp: Empire, id: TechnologyId, year: number, from?: Empire, how?: 'taught' | 'stolen' | 'captured') {
  const first = !ctx.empires.some((e) => hasTech(e, id));
  (emp.technologies ??= []).push({ id, year, ...(from && how ? { from: from.id, how } : {}) });
  const def = TECHNOLOGIES[id];
  // The early steps are ones that every nation takes, so only later ones make the history books
  if (!first || (def.minLevel < 8 && !def.special && !def.rulesOut)) return;
  // It may have been known before, and lost with everyone who knew it
  if (ctx.usedTitles.has(`First Mastery of ${def.name}`)) {
    if (!toldLately(ctx, /Rediscovery of /, year, 100)) {
      pushEvent(ctx, year, 'technology', `Rediscovery of ${def.name}`, ctx.phrases.pick('rediscovery', [
        `Nobody alive had seen ${def.name} at work until ${emp.name} pieced it together from old diagrams and one lucky accident.`,
        `${emp.name} announced the invention of ${def.name}. An archivist pointed out, quietly, that it was the second one.`,
        `Half the instructions for ${def.name} had survived as a children's rhyme. ${emp.name} worked out the other half.`,
      ]), { empireId: emp.id, systemId: emp.capitalSystemId });
    }
    return;
  }
  pushEvent(ctx, year, 'technology', `First Mastery of ${def.name}`, `${emp.name} was the first in the galaxy to master ${def.name}. ${def.story}`, {
    empireId: emp.id,
    systemId: emp.capitalSystemId,
  });
}

/**
 * Nations work out technologies as their level rises. Each leans toward what suits its beliefs,
 * what it needs just now, and what its allies already know, so no two master the same set.
 */
export function adoptTechnologies(ctx: HistoryContext, emp: Empire, year: number) {
  const { rng } = ctx;
  const goal = technologiesAt(emp.techLevel);
  const known = (emp.technologies ??= []);
  if (known.length >= goal) return;
  const teachers = emp.allies.map((id) => ctx.empireById.get(id)).filter((e): e is Empire => e?.status === 'Active');
  for (let n = 0; n < 3 && known.length < goal; n++) {
    const options = TECH_IDS.filter((id) => canLearn(emp, id));
    if (options.length === 0) return;
    const id = rng.pickWeighted(
      options.map((value) => {
        const def = TECHNOLOGIES[value];
        const favored = def.favoredBy?.some((e) => emp.ethics.includes(e));
        // A line of research, once begun, tends to be followed to its end
        const momentum = def.requires ? 1.7 : 1;
        // Old gaps are filled sooner or later
        const overdue = 1 + Math.min(1.5, (emp.techLevel - def.minLevel) * 0.06);
        const taught = teachers.some((t) => hasTech(t, value)) ? 1.7 : 1;
        return { value, weight: (favored ? 2.6 : 1) * overdue * momentum * taught * urgency(ctx, emp, def) };
      })
    );
    const teacher = teachers.find((t) => hasTech(t, id));
    learn(ctx, emp, id, year, teacher, 'taught');
  }
}

/** Whether an event with such a title happened within `span` years. */
export const toldLately = (ctx: HistoryContext, title: RegExp, year: number, span: number) => {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const e: HistoryEvent = ctx.events[i];
    if (year - e.year > span) return false;
    if (title.test(e.title)) return true;
  }
  return false;
};

/** Spies bring home what other nations worked out. */
/** Something new brought by travelers from beyond the map. */
export function learnFromAfar(ctx: HistoryContext, emp: Empire, year: number, rng: PRNG): string | null {
  const options = TECH_IDS.filter((id) => canLearn(emp, id));
  if (!options.length) return null;
  const id = rng.pick(options);
  learn(ctx, emp, id, year);
  return TECHNOLOGIES[id].name;
}

export function stealTechnology(ctx: HistoryContext, emp: Empire, year: number) {
  const { rng } = ctx;
  if (!hasTech(emp, 'deepCover') || !rng.chance(0.14)) return;
  // Nobody robs a friend, or a mind that shares every thought
  const marks = Object.keys(emp.relations ?? {}).sort().map((id) => ctx.empireById.get(id)!)
    .filter((e) => e && !e.crisisId && e.status === 'Active' && e.authority !== 'Gestalt' && !emp.allies.includes(e.id));
  const loot = marks.flatMap((from) => (from.technologies ?? []).filter((t) => canLearn(emp, t.id, 6)).map((t) => ({ from, id: t.id })));
  if (loot.length === 0) return;
  const { from, id } = rng.pick(loot);
  learn(ctx, emp, id, year, from, 'stolen');
  const name = TECHNOLOGIES[id].name;
  // Sometimes the owner finds out
  if (!rng.chance(0.4)) return;
  const key = emp.id < from.id ? `${emp.id}|${from.id}` : `${from.id}|${emp.id}`;
  ctx.warGrievances.set(key, Math.max(-55, (ctx.warGrievances.get(key) ?? 0) - 8));
  if (toldLately(ctx, /^Theft of /, year, 100)) return;
  pushEvent(ctx, year, 'technology', `Theft of ${name}`, ctx.phrases.pick('tech-theft', [
    `A trusted engineer left ${from.name} with the plans for ${name} and was given a house in ${emp.name}. The house was later found empty.`,
    `${from.name} discovered that ${emp.name} was using ${name}, down to the same mistake on page forty.`,
    `For eleven years an archivist of ${from.name} had been two people, and both worked for ${emp.name}. Among the losses was ${name}.`,
    `${emp.name} announced that it had independently invented ${name}. ${from.name} recalled its ambassador, who had been in charge of the safe.`,
  ]), { empireId: emp.id, secondaryEmpireId: from.id, systemId: from.capitalSystemId });
}

/** Whoever takes a capital takes its laboratories. */
export function captureTechnology(ctx: HistoryContext, emp: Empire, from: Empire, year: number) {
  const loot = (from.technologies ?? []).filter((t) => canLearn(emp, t.id, 6));
  if (loot.length > 0) learn(ctx, emp, ctx.rng.pick(loot).id, year, from, 'captured');
}

