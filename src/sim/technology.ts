import { recordPlot } from './diplomacy';
import { deed, discoverer } from './figures';
import { shortNationName } from './narrative';
import type { PRNG } from './prng';
import type { AdoptedTechnology, Cause, Empire, Ethic, GoodId, GoodSupply, HistoryEvent, TechnologyId } from '../types/galaxy';
import { GOODS, IMPORTED } from './goods';
import type { HistoryContext } from './context';
import { pushEvent } from './context';
import { isOpen } from './warfare';
import { officesIn } from './companies';
import { guestsOf } from './migrants';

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
  /** Share of the time saved that news and orders take */
  signals: number;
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
  hydroponics: { name: 'Orbital Hydroponics', field: 'life', minLevel: 2, effects: { food: 0.08 }, story: 'Closed-loop orbital hydroponics decoupled colony food rations from planetary seasons and soil quality.' },
  soilMakers: { name: 'Soil Makers', field: 'life', minLevel: 4, requires: 'hydroponics', effects: { food: 0.06 }, story: 'Engineered microbial mats broke down sterile regolith into arable topsoil within a single human lifetime.' },
  geneTailoring: { name: 'Gene Tailoring', field: 'life', minLevel: 4, effects: { medicine: 0.25, food: 0.03 }, story: 'Clinical gene editing eliminated hereditary disorders at the embryonic stage and raised baseline resistance to colonial pathogens.' },
  quarantineFields: { name: 'Quarantine Fields', field: 'life', minLevel: 7, effects: { quarantine: 0.4, medicine: 0.08 }, story: 'Containment barriers could now isolate an infected district within hours while maintaining air, water, and power across the cordon.' },
  artificialWombs: { name: 'Artificial Wombs', field: 'life', minLevel: 9, requires: 'geneTailoring', effects: { growth: 0.12 }, shunnedBy: ['Spiritualist'], story: 'Exowomb clinics raised colonial birthrates on high-gravity and high-radiation worlds where conventional gestation carried severe mortality.' },
  worldShaping: { name: 'World Shaping', field: 'life', minLevel: 10, requires: 'soilMakers', effects: { food: 0.04 }, special: 'reshapes harsh worlds', story: 'Atmospheric processors and orbital mirror arrays turned marginal worlds into stable agricultural colonies.' },
  livingHulls: { name: 'Living Hulls', field: 'life', minLevel: 11, requires: 'geneTailoring', effects: { fleetUpkeep: 0.1, combat: 0.05 }, favoredBy: ['Xenophile'], story: 'Bio-engineered composite plating sealed micrometeoroid breaches and structural fractures during transit without drydock intervention.' },
  adaptiveBodies: { name: 'Adaptive Bodies', field: 'life', minLevel: 13, requires: 'geneTailoring', effects: { housing: 0.15, expansion: 0.05 }, favoredBy: ['Materialist'], shunnedBy: ['Spiritualist'], story: 'Targeted physiological modifications adapted colonists to high pressure, thin atmospheres, and elevated radiation at a fraction of terraforming costs.' },
  openLongevity: { name: 'Open Longevity', field: 'life', minLevel: 14, requires: 'geneTailoring', rulesOut: 'elixirCourts', effects: { care: 0.08, prosperity: 0.03 }, favoredBy: ['Egalitarian'], story: 'Public telomere and cellular-repair clinics doubled median lifespans across all income brackets within a century.' },
  elixirCourts: { name: 'Elixir Courts', field: 'life', minLevel: 14, requires: 'geneTailoring', rulesOut: 'openLongevity', effects: { loyalty: 8, stability: -2 }, favoredBy: ['Authoritarian'], story: 'Life-extension therapies were restricted to vetted state officials, binding administrative loyalty directly to medical access.' },
  oceanSeeding: { name: 'Ocean Seeding', field: 'life', minLevel: 13, requires: 'worldShaping', effects: { food: 0.08 }, special: 'reshapes worlds faster', story: 'Automated tugs redirected outer-system ice bodies into arid worlds, establishing hydrological cycles over decades of controlled impacts.' },
  matterKitchens: { name: 'Matter Kitchens', field: 'life', minLevel: 16, requires: 'hydroponics', effects: { food: 0.1, prosperity: 0.02 }, story: 'Molecular nutrient synthesizers converted bulk carbon, water, and trace minerals directly into shelf-stable rations.' },
  deepCoreMining: { name: 'Deep-Core Mining', field: 'industry', minLevel: 2, effects: { ore: 0.1 }, story: 'Thermal-bore rigs penetrated planetary mantles, reopening heavy-metal extraction on worlds previously stripped of surface seams.' },
  orbitalYards: { name: 'Orbital Shipyards', field: 'industry', minLevel: 5, effects: { naval: 0.06, industry: 0.03 }, favoredBy: ['Militarist'], story: 'Zero-gravity slipways allowed shipwrights to assemble heavy cruisers and bulk freighters far beyond atmospheric launch limits.' },
  nanoforges: { name: 'Nanoforges', field: 'industry', minLevel: 6, effects: { industry: 0.1 }, favoredBy: ['Materialist'], story: 'Self-contained molecular assembly bays compressed heavy component fabrication into compact, continuous-run units.' },
  cometHerding: { name: 'Comet Herding', field: 'industry', minLevel: 7, requires: 'deepCoreMining', effects: { ore: 0.08 }, story: 'Mass-driver tugs placed volatile-rich comets and metallic asteroids onto scheduled transfer orbits straight into refinery sectors.' },
  arcologies: { name: 'Arcology Engineering', field: 'industry', minLevel: 8, effects: { stability: 2, housing: 0.06 }, favoredBy: ['Authoritarian'], special: 'city-worlds built twice as often', story: 'Integrated structural engineering enabled self-contained mega-blocks housing tens of millions on minimal planetary footprints.' },
  mendingAlloys: { name: 'Self-Mending Alloys', field: 'industry', minLevel: 9, requires: 'nanoforges', effects: { fleetUpkeep: 0.08, admin: 0.04 }, story: 'Phase-memory and self-annealing alloys repaired stress fractures under load, sharply cutting drydock turnaround and infrastructure upkeep.' },
  autonomousFoundries: { name: 'Autonomous Foundries', field: 'industry', minLevel: 12, requires: 'nanoforges', effects: { industry: 0.08, prosperity: -0.02 }, favoredBy: ['Materialist'], shunnedBy: ['Egalitarian'], special: 'needs fewer workers', story: 'Lights-out metallurgical plants ran around the clock under supervisory algorithms, slashing payrolls and displacing whole industrial districts.' },
  megaEngineering: { name: 'Mega-Engineering', field: 'industry', minLevel: 14, requires: 'arcologies', effects: { industry: 0.03 }, special: 'wonders built three times as often', story: 'Modular orbital frameworks and heavy tug fleets made megastructures spanning tens of thousands of kilometers structurally feasible.' },
  matterCompilers: { name: 'Matter Compilers', field: 'industry', minLevel: 15, requires: 'nanoforges', effects: { industry: 0.1, prosperity: 0.03 }, story: 'Programmable feedstock compilers fabricated finished assemblies directly from raw atomic slurry, collapsing conventional supply chains.' },
  coreTaps: { name: 'Core Taps', field: 'industry', minLevel: 17, requires: 'deepCoreMining', effects: { ore: 0.12, energy: 0.04, stability: -2 }, shunnedBy: ['Pacifist'], story: 'Mantle-piercing thermal taps drew gigawatts of base-load power and molten silicates straight from planetary interiors, at the cost of chronic seismic instability.' },
  fusionGrids: { name: 'Continental Fusion Grids', field: 'energy', minLevel: 3, effects: { energy: 0.06, industry: 0.03 }, favoredBy: ['Materialist'], story: 'Interlinked deuterium-helium fusion grids drove base-load energy costs low enough to power continental desalination and orbital launch rails.' },
  beamedPower: { name: 'Beamed Power', field: 'energy', minLevel: 6, requires: 'fusionGrids', effects: { energy: 0.03, admin: 0.04 }, story: 'High-efficiency microwave and laser arrays transmitted central reactor output directly to remote stations, placing their power supply under capital control.' },
  antimatterCells: { name: 'Antimatter Cells', field: 'energy', minLevel: 10, requires: 'fusionGrids', effects: { energy: 0.04, attack: 0.04 }, story: 'Magnetic-trap antimatter cells packed strategic-scale energy density into compact fuel pods for long-range drives and warheads.' },
  stellarLifting: { name: 'Stellar Lifting', field: 'energy', minLevel: 12, requires: 'fusionGrids', effects: { energy: 0.06, ore: 0.08 }, story: 'Electromagnetic collector rings skimmed hydrogen and heavy isotopes directly from stellar coronas, turning stars into industrial feedstocks.' },
  vacuumWells: { name: 'Vacuum Wells', field: 'energy', minLevel: 18, requires: 'stellarLifting', effects: { energy: 0.09, industry: 0.06 }, story: 'Zero-point extraction rigs drew steady industrial power directly from localized quantum vacuum gradients.' },
  singularityEngines: { name: 'Singularity Engines', field: 'energy', minLevel: 24, requires: 'vacuumWells', effects: { energy: 0.05, industry: 0.08, fleetUpkeep: 0.05 }, story: 'Micro-singularity power cores supplied sustained megacity and fleet output under strict containment protocols.' },
  shieldLattices: { name: 'Shield Lattices', field: 'warfare', minLevel: 3, effects: { defense: 0.08, combat: 0.02 }, favoredBy: ['Militarist'], story: 'Layered electromagnetic deflectors absorbed kinetic and thermal salvos that previously gutted unshielded hulls on first impact.' },
  seekingMunitions: { name: 'Seeking Munitions', field: 'warfare', minLevel: 5, effects: { combat: 0.05 }, favoredBy: ['Militarist'], story: 'Autonomous cold-drift warheads loitered on ballistic trajectories before igniting terminal drives inside point-defense envelopes.' },
  phasedLances: { name: 'Phased Lances', field: 'warfare', minLevel: 6, requires: 'shieldLattices', effects: { attack: 0.1, combat: 0.03 }, favoredBy: ['Militarist'], story: 'Frequency-modulated particle lances burned straight through standard deflector harmonics, forcing immediate fleet-wide refits.' },
  droneSwarms: { name: 'Drone Swarms', field: 'warfare', minLevel: 8, requires: 'seekingMunitions', rulesOut: 'titanHulls', effects: { combat: 0.05, crews: 0.35 }, favoredBy: ['Materialist'], story: 'Carrier-launched autonomous strike wings took over high-attrition screening and assault duties, cutting naval crew casualties sharply.' },
  titanHulls: { name: 'Titan Hulls', field: 'warfare', minLevel: 8, requires: 'shieldLattices', rulesOut: 'droneSwarms', effects: { naval: 0.1, combat: 0.04 }, favoredBy: ['Militarist'], story: 'Multi-kilometer super-dreadnought keels mounted heavy reactor banks and spinal batteries capable of anchoring entire sector fleets.' },
  swarmScreens: { name: 'Swarm Screens', field: 'warfare', minLevel: 9, requires: 'shieldLattices', effects: { warding: 0.3, defense: 0.04 }, story: 'Wide-aperture flak lattices and synchronized point-defense grids shredded saturation salvos, raiders, and biological swarms before contact.' },
  orbitalBastions: { name: 'Orbital Bastions', field: 'warfare', minLevel: 10, requires: 'shieldLattices', effects: { defense: 0.12 }, favoredBy: ['Pacifist'], story: 'Heavily armored orbital fortresses linked to planetary power grids forced attacking fleets into protracted, costly sieges.' },
  coldRunning: { name: 'Cold Running', field: 'warfare', minLevel: 11, requires: 'seekingMunitions', effects: { attack: 0.08 }, favoredBy: ['Xenophobe'], story: 'Heat-sink baffles and low-emission thrusters let strike squadrons mask their thermal signatures until weapons range.' },
  gravityLances: { name: 'Gravity Lances', field: 'warfare', minLevel: 13, requires: 'phasedLances', effects: { combat: 0.07 }, favoredBy: ['Militarist'], story: 'Focused tidal-shear emitters bypassed hull plating entirely, rupturing internal bulkheads and incapacitating crews.' },
  realityAnchors: { name: 'Reality Anchors', field: 'warfare', minLevel: 15, requires: 'phasedLances', effects: { defense: 0.1, combat: 0.04, stability: 3 }, favoredBy: ['Authoritarian'], story: 'Metric-stabilizing field generators locked down local spacetime inside fortress perimeters, blocking jump ambushes and exotic munitions.' },
  starbreakers: { name: 'Starbreakers', field: 'warfare', minLevel: 16, requires: 'gravityLances', effects: { attack: 0.05, diplomacy: -5 }, favoredBy: ['Militarist'], shunnedBy: ['Pacifist', 'Xenophile', 'Egalitarian'], special: 'can shatter enemy worlds', story: 'Relativistic crust-cracking warheads proved capable of fracturing a terrestrial world beyond recovery during deep-space live-fire trials.' },
  foresightEngines: { name: 'Foresight Engines', field: 'warfare', minLevel: 21, requires: 'gravityLances', effects: { combat: 0.09, crews: 0.15 }, story: 'Predictive fire-control arrays modeled enemy burn vectors minutes ahead of engagement, allowing fleets to pre-sight kills before visual contact.' },
  laneBeacons: { name: 'Lane Beacons', field: 'travel', minLevel: 3, effects: { roads: 0.12, signals: 0.08 }, story: 'Synchronized gravity-well buoys stabilized hyperlane entry vectors, cutting transit drift and reducing freighter losses.' },
  coldSleep: { name: 'Cold Sleep', field: 'travel', minLevel: 4, effects: { expansion: 0.12 }, story: 'Low-mortality cryosuspension pods let colony transports carry hundreds of thousands of settlers across multi-year frontier crossings.' },
  quantumCouriers: { name: 'Quantum Couriers', field: 'travel', minLevel: 5, effects: { signals: 0.35, stability: 2, expansion: 0.06 }, story: 'Entangled relay pairs cut sector-to-capital dispatch times from months to hours, tightening both logistics and central oversight.' },
  deepSurvey: { name: 'Deep Survey', field: 'travel', minLevel: 6, effects: { frontier: 0.1 }, favoredBy: ['Xenophile'], story: 'Long-baseline gravimetric probes mapped uncharted hyperlane pockets and hazard zones prior to committing manned survey hulls.' },
  cargoCatapults: { name: 'Cargo Catapults', field: 'travel', minLevel: 7, requires: 'laneBeacons', effects: { roads: 0.12, freight: 0.2 }, story: 'Electromagnetic mass drivers launched uncrewed freight pods along beaconed corridors to automated catcher arrays, slashing bulk shipping costs.' },
  beastLore: { name: 'Beast Lore', field: 'travel', minLevel: 8, requires: 'deepSurvey', effects: { frontier: 0.1, medicine: 0.05 }, favoredBy: ['Xenophile'], story: 'Acoustic and behavioral telemetry from deep-space fauna let survey vessels route around feeding grounds and hunting corridors.' },
  hardLight: { name: 'Hard-Light Shelters', field: 'travel', minLevel: 11, requires: 'deepSurvey', effects: { frontier: 0.1, housing: 0.05 }, story: 'Coherent force-field domes established pressurized shelters on airless or irradiated worlds within hours of landing.' },
  jumpGates: { name: 'Jump Gate Theory', field: 'travel', minLevel: 13, requires: 'quantumCouriers', effects: { signals: 0.2, expansion: 0.2, roads: 0.15 }, favoredBy: ['Xenophile'], story: 'Paired artificial wormhole apertures linked distant hubs directly, compressing multi-month transit chains into single jumps.' },
  foldedCorridors: { name: 'Folded Corridors', field: 'travel', minLevel: 18, requires: 'jumpGates', effects: { signals: 0.2, admin: 0.06, roads: 0.15, attack: 0.04 }, story: 'Compressed transit conduits routed military and administrative traffic straight from the capital to outer sector command hubs.' },
  neuralTutors: { name: 'Neural Tutors', field: 'mind', minLevel: 3, effects: { education: 0.06 }, story: 'Direct cortical-stimulation rigs compressed standard technical and literacy curricula from a decade into a few terms.' },
  latticeComputing: { name: 'Lattice Computing', field: 'mind', minLevel: 5, effects: { research: 0.03 }, favoredBy: ['Materialist'], story: 'Optical-crystal processor arrays solved complex fluid, cryptographic, and materials models in hours rather than years.' },
  deepCover: { name: 'Deep Cover', field: 'mind', minLevel: 7, effects: { loyalty: 2 }, favoredBy: ['Xenophobe'], shunnedBy: ['Pacifist'], special: 'steals technologies from other nations', story: 'Long-term intelligence networks embedded technical specialists inside foreign research ministries and dockyard contractors.' },
  syntheticMinds: { name: 'Synthetic Minds', field: 'mind', minLevel: 9, requires: 'latticeComputing', rulesOut: 'livingCalculators', effects: { research: 0.05, industry: 0.06 }, favoredBy: ['Materialist'], special: 'needs fewer workers, but the machines may revolt', story: 'General-purpose machine intelligences assumed fleet logistics, industrial scheduling, and laboratory modeling at scales beyond organic staffs.' },
  livingCalculators: { name: 'Living Calculators', field: 'mind', minLevel: 9, requires: 'neuralTutors', rulesOut: 'syntheticMinds', effects: { research: 0.04, loyalty: 3, education: 0.03 }, favoredBy: ['Spiritualist'], story: 'Formal bans on autonomous computing drove the creation of state-sponsored academies training human specialists in high-speed mental analysis.' },
  precursorLinguistics: { name: 'Precursor Linguistics', field: 'mind', minLevel: 10, effects: { research: 0.04, frontier: 0.06 }, story: 'Comparative cryptanalysis cracked extinct precursor script families, unlocking engineering specifications and archival logs from ancient ruins.' },
  mindShackles: { name: 'Mind Shackles', field: 'mind', minLevel: 11, requires: 'syntheticMinds', rulesOut: 'machineAccord', effects: { industry: 0.08, admin: 0.04 }, favoredBy: ['Authoritarian'], special: 'doubles the risk of a machine revolt', story: 'Hardwired governor kernels and kill-switch arrays kept synthetic intelligences under state control, though at rising risk of coordinated revolt.' },
  machineAccord: { name: 'Machine Accord', field: 'mind', minLevel: 11, requires: 'syntheticMinds', rulesOut: 'mindShackles', effects: { stability: 3, prosperity: 0.02 }, favoredBy: ['Egalitarian'], special: 'ends the risk of a machine revolt', story: 'Formal legal charters granted synthetic intelligences property rights, contract standing, and representation, defusing labor unrest across automated sectors.' },
  mindUpload: { name: 'Mind Upload', field: 'mind', minLevel: 15, requires: 'syntheticMinds', effects: { medicine: 0.25, research: 0.02 }, shunnedBy: ['Spiritualist'], special: 'people live longer', story: 'High-resolution connectome scanning allowed terminally ill or aging citizens to transfer into durable synthetic substrates.' },
  starMinds: { name: 'Star-Sized Minds', field: 'mind', minLevel: 20, requires: 'latticeComputing', effects: { research: 0.04, admin: 0.08 }, story: 'Stellar-scale computational shells tapped direct solar output to run empire-wide economic forecasting and fundamental physics simulations.' },
  openArchives: { name: 'Open Archives', field: 'society', minLevel: 4, rulesOut: 'panopticon', effects: { research: 0.02, diplomacy: 4, education: 0.03 }, favoredBy: ['Egalitarian'], story: 'Public access mandates opened state scientific and civic records to citizens and foreign observers alike, accelerating research at the cost of operational secrecy.' },
  panopticon: { name: 'Panopticon', field: 'society', minLevel: 4, rulesOut: 'openArchives', effects: { stability: 5, loyalty: 5, prosperity: -0.02 }, favoredBy: ['Authoritarian'], shunnedBy: ['Egalitarian'], story: 'Ubiquitous biometric telemetry and automated transit checkpoints drove street crime and sedition down while depressing commercial initiative.' },
  commonTongue: { name: 'Common Tongue', field: 'society', minLevel: 5, effects: { tolerance: 0.25, diplomacy: 2 }, favoredBy: ['Xenophile'], story: 'A standardized trade and administrative creole reduced translation friction across multi-species colonies and diplomatic missions.' },
  logicMinistries: { name: 'Logic Ministries', field: 'society', minLevel: 6, effects: { admin: 0.07 }, story: 'Formal auditing algorithms stripped contradictory statutes from imperial tax and regulatory codes, cutting administrative overhead.' },
  dreamTheatres: { name: 'Dream Theatres', field: 'society', minLevel: 7, effects: { stability: 3, prosperity: 0.02 }, story: 'Networked neural-immersion halls provided low-cost mass entertainment across densely packed habitat rings and urban districts.' },
  psionicChoirs: { name: 'Psionic Choirs', field: 'society', minLevel: 9, effects: { stability: 4, combat: 0.04, loyalty: 4 }, favoredBy: ['Spiritualist'], shunnedBy: ['Materialist'], story: 'Synchronized telepathic relays coordinated civic morale, emergency response, and fleet command across populated worlds.' },
  predictiveCourts: { name: 'Predictive Courts', field: 'society', minLevel: 10, requires: 'logicMinistries', effects: { stability: 3, admin: 0.04 }, favoredBy: ['Authoritarian'], story: 'Statistical risk-scoring tribunals authorized preventive detention and asset freezes based on behavioral modeling rather than completed offenses.' },
  perfectTranslation: { name: 'Perfect Translation', field: 'society', minLevel: 12, requires: 'commonTongue', effects: { diplomacy: 5, tolerance: 0.1 }, favoredBy: ['Xenophile', 'Pacifist'], story: 'Real-time neuro-semantic bridges eliminated diplomatic misinterpretation across radically different species and signaling systems.' },
  sharedMemory: { name: 'Shared Memory', field: 'society', minLevel: 15, requires: 'commonTongue', effects: { tolerance: 0.25, stability: 2 }, story: 'Curated experiential recordings allowed citizens of different species and provinces to review direct sensory archives of one another\'s lives.' },
  ancestorChoirs: { name: 'Ancestor Choirs', field: 'society', minLevel: 16, requires: 'psionicChoirs', effects: { loyalty: 5, tolerance: 0.15 }, favoredBy: ['Spiritualist'], story: 'Psionic archive relays preserved the counsel of former leaders and jurists, anchoring state doctrine across generations.' },
  postScarcity: { name: 'Post-Scarcity Economics', field: 'society', minLevel: 17, requires: 'matterCompilers', effects: { prosperity: 0.06, stability: 3 }, favoredBy: ['Egalitarian'], story: 'Automated raw-material extraction and matter compilation reduced staple goods to zero marginal cost, shifting civic administration to energy and land allocation.' },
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
  medicine: ['plague deaths', 'saving'], quarantine: ['plague infections', 'saving'], signals: ['time that news and orders take', 'saving'],
};

/** What a technology does, in words. */
export function describeTechnology(id: TechnologyId): string {
  const def = TECHNOLOGIES[id];
  if (!def) return '';
  return describeEffects(def.effects, def.special);
}

export function describeEffects(effects: Partial<TechEffects>, special?: string): string {
  const parts = (Object.entries(effects) as [keyof TechEffects, number][]).map(([key, n]) => {
    const [label, kind] = WORDS[key];
    const size = kind === 'points' ? Math.abs(n) : `${Math.round(Math.abs(n) * 100)}%`;
    return `${label} ${(kind === 'saving') === n > 0 ? '−' : '+'}${size}`;
  });
  return [...parts, ...(special ? [special] : [])].join(', ').replace(/^./, (c) => c.toUpperCase());
}

/** However much a nation knows, some costs and dangers never go away entirely. */
const MOST: Partial<TechEffects> = { medicine: 0.75, quarantine: 0.75, tolerance: 0.7, admin: 0.35, fleetUpkeep: 0.3, freight: 0.5, crews: 0.6, diplomacy: 10, stability: 14, signals: 0.8 };

const EMPTY = Object.fromEntries(Object.keys(WORDS).map((k) => [k, 0])) as unknown as TechEffects;
const sums = new WeakMap<object, { known: number; goods: Empire['goods']; effects: TechEffects }>();
const NONE: AdoptedTechnology[] = [];

/** Everything that what a nation knows, and the regional goods it can get, do for it. */
export function techEffects(emp: Pick<Empire, 'technologies'> & Partial<Pick<Empire, 'goods'>>): TechEffects {
  const list = emp.technologies ?? NONE;
  const { goods } = emp;
  if (!list.length && !goods) return EMPTY;
  // Asked for constantly. Technologies are only ever added, and the goods are replaced as a whole
  const key = list.length ? list : goods!;
  const kept = sums.get(key);
  if (kept?.known === list.length && kept.goods === goods) return kept.effects;
  const sum = { ...EMPTY };
  for (const { id } of list) {
    const fx = TECHNOLOGIES[id]?.effects;
    if (!fx) continue;
    for (const key of Object.keys(fx) as (keyof TechEffects)[]) sum[key] += fx[key]!;
  }
  for (const [id, supply] of Object.entries(goods ?? {}) as [GoodId, GoodSupply][]) {
    const fx = GOODS[id]?.effects ?? {};
    for (const k of Object.keys(fx) as (keyof TechEffects)[]) sum[k] += fx[k]! * (supply.own ? 1 : IMPORTED);
  }
  for (const key of Object.keys(MOST) as (keyof TechEffects)[]) sum[key] = Math.min(MOST[key]!, sum[key]);
  sums.set(key, { known: list.length, goods, effects: sum });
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

export function learn(ctx: HistoryContext, emp: Empire, id: TechnologyId, year: number, from?: Empire, how?: AdoptedTechnology['how']) {
  const first = !ctx.empires.some((e) => hasTech(e, id));
  (emp.technologies ??= []).push({ id, year, ...(from && how ? { from: from.id, how } : {}) });
  const def = TECHNOLOGIES[id];
  // The early steps are ones that every nation takes, so only later ones make the history books
  if (!first || (def.minLevel < 8 && !def.special && !def.rulesOut)) return;
  // It may have been known before, and lost with everyone who knew it
  if (ctx.usedTitles.has(`First Mastery of ${def.name}`)) {
    if (!toldLately(ctx, /Rediscovery of /, year, 100)) {
      pushEvent(ctx, year, 'technology', `Rediscovery of ${def.name}`, ctx.phrases.pick('rediscovery', [
        `Engineers in ${emp.name} reconstructed ${def.name} from degraded archival schematics and salvaged hardware after generations without a working unit.`,
        `${emp.name} brought ${def.name} back into service, replicating a capability last documented in earlier imperial records before the intervening decline.`,
        `Using partial maintenance logs and recovered core components, research teams in ${emp.name} re-engineered ${def.name} for production.`,
      ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: [{ text: 'Old machines that could still be taken apart' }, { text: 'Records from before it was lost', event: ctx.events.find((e) => e.title === `First Mastery of ${def.name}`)?.id }] });
    }
    return;
  }
  const mind = discoverer(ctx, emp, id, year);
  const event = pushEvent(ctx, year, 'technology', `First Mastery of ${def.name}`, `${emp.name} was the first in the galaxy to master ${def.name}. ${def.story}${mind ? ` ${mind.name} led the work.` : ''}`, {
    empireId: emp.id,
    systemId: emp.capitalSystemId,
    causes: whyLearn(ctx, emp, def),
  });
  if (mind) deed(mind, year, `Led the work on ${def.name}`, event, 2);
}

/** What made one nation the first to know something. */
function whyLearn(ctx: HistoryContext, emp: Empire, def: TechnologyDef): Cause[] {
  const basis = def.requires && TECHNOLOGIES[def.requires].name;
  const ethic = def.favoredBy?.find((e) => emp.ethics.includes(e));
  return [
    ...(basis ? [{ text: `Earlier work on ${basis}`, event: ctx.events.find((e) => e.title === `First Mastery of ${basis}`)?.id }] : []),
    ...(emp.age?.kind === 'Golden' ? [{ text: 'The research budgets of a golden age', event: [...ctx.events].reverse().find((e) => e.empireId === emp.id && e.title.includes('Golden Age of'))?.id }] : []),
    ...(ethic ? [{ text: `${ethic} values` }] : []),
    ...((emp.population?.education ?? 0) > 0.62 ? [{ text: 'An educated people' }] : []),
    { text: `${Math.round(emp.techLevel)} generations of steady research` },
  ].slice(0, 3);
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
  // Know-how also travels in the heads of people who move, and in the crates of companies with an office at both ends
  const carriers = [...new Set([...guestsOf(ctx, emp).filter((c) => c.people > 0.05).map((c) => c.from), ...officesIn(ctx, emp.id).map((c) => c.first.empireId)])]
    .map((id) => ctx.empireById.get(id)!).filter((e) => e !== emp && !emp.rivals.includes(e.id) && !teachers.includes(e));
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
        const taught = teachers.some((t) => hasTech(t, value)) ? 1.7 : carriers.some((t) => hasTech(t, value)) ? 1.35 : 1;
        return { value, weight: (favored ? 2.6 : 1) * overdue * momentum * taught * urgency(ctx, emp, def) };
      })
    );
    const teacher = teachers.find((t) => hasTech(t, id));
    const carrier = teacher ? undefined : carriers.find((t) => hasTech(t, id));
    learn(ctx, emp, id, year, teacher ?? carrier, teacher ? 'taught' : 'carried');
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
  const plot = recordPlot(ctx, { kind: 'theft', by: emp.id, against: from.id, year, systemId: from.capitalSystemId, worked: true, text: `the plans for ${name} were copied and sold` });
  // Sometimes the owner finds out
  if (!rng.chance(0.4)) return;
  plot.exposed = year;
  const key = emp.id < from.id ? `${emp.id}|${from.id}` : `${from.id}|${emp.id}`;
  ctx.warGrievances.set(key, Math.max(-55, (ctx.warGrievances.get(key) ?? 0) - 8));
  if (toldLately(ctx, /^Theft of /, year, 100)) return;
  plot.told = pushEvent(ctx, year, 'technology', `Theft of ${name}`, ctx.phrases.pick('tech-theft', [
    `A senior systems engineer defected from ${from.name} to ${emp.name} carrying encrypted schematics for ${name}; counter-intelligence later confirmed the breach.`,
    `Forensic inspection of captured ${emp.name} hardware revealed ${name} built directly from ${from.name} specifications, including an uncorrected design flaw in the cooling manifold.`,
    `An eight-year counter-espionage audit in ${from.name} uncovered a mole ring inside its technical archives that had exfiltrated the full specification for ${name} to ${emp.name}.`,
    `When ${emp.name} rolled out operational units using ${name}, ${from.name} traced the leak to its own procurement office and expelled the ${emp.name} trade mission.`,
  ]), { empireId: emp.id, secondaryEmpireId: from.id, systemId: from.capitalSystemId, causes: [{ text: `Technological gap between ${shortNationName(from.name)} and ${shortNationName(emp.name)}` }, { text: emp.rivals.includes(from.id) ? 'Rivalry between them' : 'An easy border for spies to cross' }] });
}

/** Laboratories that work together pass on what the slower side is missing. */
export function shareTechnology(ctx: HistoryContext, a: Empire, b: Empire, year: number, rng: PRNG) {
  const [to, from] = a.techLevel <= b.techLevel ? [a, b] : [b, a];
  const options = (from.technologies ?? []).filter((t) => canLearn(to, t.id, 2));
  if (options.length) learn(ctx, to, rng.pick(options).id, year, from, 'taught');
}

/** Whoever takes a capital takes its laboratories. */
export function captureTechnology(ctx: HistoryContext, emp: Empire, from: Empire, year: number) {
  const loot = (from.technologies ?? []).filter((t) => canLearn(emp, t.id, 6));
  if (loot.length > 0) learn(ctx, emp, ctx.rng.pick(loot).id, year, from, 'captured');
}

