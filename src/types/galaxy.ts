export type Vec2 = { x: number; y: number };

export type GalaxyPreset =
  | 'spiral'
  | 'barred-spiral'
  | 'ring'
  | 'elliptical'
  | 'colliding'
  | 'satellites'
  | 'irregular'
  | 'shattered'
  | 'twin-cores'
  | 'tidal-tail'
  | 'custom';

/** How much of a galaxy the map covers */
export type MapScope = 'galaxy' | 'quadrant' | 'sector';

export interface GalaxyConfig {
  seed: string;
  preset: GalaxyPreset;
  // Gravity simulation parameters
  coreMass: number; // Central supermassive black hole & bulge gravity
  darkMatterHalo: number; // Outer halo gravity keeping rotation curve flat
  angularMomentum: number; // Initial tangential orbital velocity multiplier
  armCount: number; // Spiral density-wave arm count (2-6)
  armStrength: number; // Spiral gravitational perturbation strength
  clumpingGravity: number; // Local grid-based N-body self-gravity
  simSteps: number; // Formation simulation ticks
  hyperlaneDensity: number; // 0.0 (sparse chokepoints) .. 1.0 (dense open web)
  // 5-tier Hierarchy parameters
  superSectorsPerQuadrant: number; // e.g. 3
  sectorsPerSuperSector: number; // e.g. 3
  subSectorsPerSector: number; // e.g. 3
  systemsPerSubSector: number; // e.g. 5 (average target)
  // History simulation parameters
  historyYears: number; // e.g. 2000
  lifeProbability: number; // 0.1 - 1.0 multiplier for abiogenesis
  aggressionFactor: number; // 0.1 - 1.0 multiplier for wars & schisms
  consolidationFactor: number; // 0.0 (fragmented) - 1.0 (hegemonic consolidation)
  powerImbalance: number; // 0.0 (equal peers) - 1.0 (extreme superpower vs minor gap)
  crisisFactor: number; // 0.0 (none) - 1.0 (frequent plagues, machine revolts & swarms)
  nationTarget: number; // Nations alive when generation ends; 0 lets history decide
  /** Share of the galaxy that stays unclaimed (0 to 0.6). Absent in older maps, which have no wild space */
  wildSpace?: number;
  /** Share of species whose culture resembles one from Earth (0 to 1). Absent in older maps, which have none */
  earthCultures?: number;
  /** Whether one of the species is human. Absent in older maps, which have none */
  humans?: boolean;
  /** Absent on maps of a whole galaxy */
  scope?: MapScope;
  /** The drawn outline of a 'custom' galaxy: a grid of filled cells, written as hex digits */
  shape?: string;
  /** Changes a person made to history, oldest first */
  interventions?: Intervention[];
  /** Species designed by hand, which arise alongside the others */
  customSpecies?: CustomSpecies[];
  /** How fast ships travel, and how news and orders do. Absent in older maps, which use the defaults */
  ships?: ShipSpeed;
  messages?: MessageRule;
}

export type ShipSpeed = 'slow' | 'standard' | 'fast';
export type MessageRule = 'courier' | 'relay' | 'instant';

export type InterventionKind = 'ruler' | 'war' | 'peace' | 'technology' | 'split' | 'golden' | 'dark' | 'plague' | 'invasion' | 'prophet' | 'reform' | 'crash' | 'mutiny' | 'scandal' | 'failure';

/** Something a person made happen at the end of a given year */
export interface Intervention {
  year: number;
  kind: InterventionKind;
  /** Id of the nation it happens to */
  nation?: string;
  /** Id of the other nation, or of a technology */
  target?: string;
}

export const DEFAULT_GALAXY_CONFIG: GalaxyConfig = {
  seed: 'AETHER-4207',
  preset: 'spiral',
  coreMass: 1.15,
  darkMatterHalo: 0.85,
  angularMomentum: 1.0,
  armCount: 4,
  armStrength: 0.45,
  clumpingGravity: 0.55,
  simSteps: 72,
  hyperlaneDensity: 0.45,
  superSectorsPerQuadrant: 3,
  sectorsPerSuperSector: 3,
  subSectorsPerSector: 3,
  systemsPerSubSector: 5,
  historyYears: 2000,
  lifeProbability: 0.55,
  aggressionFactor: 0.5,
  consolidationFactor: 0.65,
  powerImbalance: 0.7,
  crisisFactor: 0.5,
  nationTarget: 0,
  wildSpace: 0.2,
  earthCultures: 0.6,
  humans: true,
  ships: 'standard',
  messages: 'courier',
};

export interface GalacticCore {
  id: string;
  /** Supermassive black hole designation (e.g. "Sagittarius A*" / "Veyari Singularity") */
  name: string;
  /** Galaxy or colliding progenitor galaxy name associated with this nucleus */
  galaxyName: string;
  x: number;
  y: number;
  z: number;
  /** Black hole mass in millions of solar masses */
  massMillionsSolar: number;
  /** Visual scale relative to a standard galactic nucleus (1.0 primary, ~0.82 secondary) */
  radiusScale: number;
  /** Star-free exclusion zone radius around this black hole */
  clearanceRadius: number;
  isPrimary: boolean;
  lore: string;
}

export type GalacticDustKind = 'luminous' | 'hii' | 'dark';

export interface GalacticDustCloud {
  x: number;
  y: number;
  z: number;
  /** Orbital shear angle (radians) aligned with gravitational velocity vector */
  angle: number;
  /** Cloud visual radius in world units */
  radius: number;
  /** Filament stretch factor along the orbital velocity tangent */
  stretch: number;
  /** Base opacity (0..1) */
  opacity: number;
  /** Palette index for fast pre-baked sprite rendering (0=warm gold, 1=pale blue, 2=indigo, 3=rose H-II, 4=dark lane) */
  tone: 0 | 1 | 2 | 3 | 4;
  kind: GalacticDustKind;
}

export interface FormationFrame {
  step: number;
  positions: Float32Array; // [x0, y0, z0, x1, y1, z1, ...]
  /** Sampled 3D positions of gravity-driven galactic dust clouds at this simulation step */
  dustPositions?: Float32Array;
  /** Live 3D positions of galactic core black hole(s) at this simulation step */
  cores?: { x: number; y: number; z: number; radiusScale: number }[];
}

export interface GravityFieldSample {
  x: number;
  y: number;
  ax: number;
  ay: number;
}

export type SpectralClass =
  | 'O'
  | 'B'
  | 'A'
  | 'F'
  | 'G'
  | 'K'
  | 'M'
  | 'BlackHole'
  | 'Neutron'
  | 'WhiteDwarf';

export type PlanetBiome =
  // Dry Habitable (Stellaris)
  | 'Desert'
  | 'Arid'
  | 'Savanna'
  // Wet Habitable (Stellaris)
  | 'Ocean'
  | 'Continental'
  | 'Tropical'
  // Cold Habitable (Stellaris)
  | 'Arctic'
  | 'Alpine'
  | 'Tundra'
  // Special / Rare / Constructed Habitable (Stellaris)
  | 'Gaia'
  | 'Tomb'
  | 'Relic'
  | 'Ecumenopolis'
  // Uninhabitable (Stellaris)
  | 'Molten'
  | 'Toxic'
  | 'Barren'
  | 'BarrenCold'
  | 'Frozen'
  | 'GasGiant'
  | 'IceGiant'
  | 'Shattered';

export type ResourceType =
  | 'food'
  | 'ore'
  | 'alloys'
  | 'energy'
  | 'munitions'
  | 'consumerGoods';

export interface ResourceBundle {
  food: number;
  ore: number;
  alloys: number;
  energy: number;
  munitions: number;
  consumerGoods: number;
}

export interface PlanetEconomy {
  capacity: ResourceBundle;
  production: ResourceBundle;
  consumption: ResourceBundle;
  tradeNet: ResourceBundle; // + imported, - exported
  foodSustainedPop: number; // Max population (billions) sustainable by local food + food imports
  /** What each good costs here, where 100 is normal. Absent on worlds where nobody buys anything */
  prices?: ResourceBundle;
}

export interface TradeRoute {
  id: string;
  fromSystemId: string;
  toSystemId: string;
  fromEmpireId: string;
  toEmpireId: string;
  resource: ResourceType;
  amount: number;
  isInterEmpire: boolean;
  /** Ordered sequence of star system IDs along the hyperlane network */
  path: string[];
}
export type AtmosphereType =
  | 'None'
  | 'Trace'
  | 'Breathable'
  | 'Dense'
  | 'Toxic'
  | 'HydrogenHelium';

export type BiosphereStage =
  | 'None'
  | 'Prebiotic'
  | 'Microbial'
  | 'Complex'
  | 'Sapient'
  | 'PreFTL'
  | 'Spacefaring'
  | 'Extinct';

export type TechAge =
  | 'None'
  | 'Stone'
  | 'Bronze'
  | 'Industrial'
  | 'Atomic'
  | 'EarlySpace'
  | 'FTL';

export interface Moon {
  id: string;
  name: string;
  biome: 'Barren' | 'Ice' | 'Volcanic' | 'Oceanic' | 'Toxic';
  radiusKm: number;
  hasBase: boolean;
  /** What people made of it, since when, and what they call the place */
  use?: MoonUse;
  useSince?: number;
  useName?: string;
  feature?: WorldFeatureId;
  /** Names the user gave to places on it, by place id */
  placeNames?: Record<string, string>;
  /** Orbital mineral deposit yield (harvestable when parent body has an orbital station) */
  ore?: number;
  /** Orbital energy deposit yield (harvestable when parent body has an orbital station) */
  energy?: number;
}

/** What life is built from. Only like can feed, or infect, like. */
export type Chemistry = 'left' | 'right' | 'silicate';

export interface Ecology {
  /** 0 for a dead world, 1 for microbes, 2 for a full web of life */
  life: 0 | 1 | 2;
  /** Out of 100 */
  health: number;
  /** Crop that feeds its people */
  crop?: string;
  invaders?: { name: string; from: string; since: number }[];
  /** The native disease that settlers met, and when */
  fever?: { name: string; year: number };
  /** Year in which its web of life came apart */
  fallen?: number;
  /** What all of this does for its people, worked out once a generation */
  fx: { food?: number; research?: number; calm?: number };
}

export interface Crop {
  id: string;
  name: string;
  /** The people who first grew it, and the world it comes from */
  speciesId: string;
  planetId: string;
  climate: 'dry' | 'wet' | 'cold';
  chemistry: Chemistry;
  since: number;
  /** Year in which another people took it up */
  spread?: number;
  blight?: { since: number; until: number; event: string };
}

/** How a world turns and travels, in standard days, hours, and degrees. */
export interface PlanetMotion {
  yearDays: number;
  /** From one noon to the next; null when one side always faces the star */
  dayHours: number | null;
  tilt: number;
  eccentricity: number;
}

export interface Planet {
  /** Absent in older saves until their history goes on, when it is worked out from the orbit */
  motion?: PlanetMotion;
  /** Degrees its industry has warmed it by, and the year its people agreed to do something about it */
  climate?: { warming: number; care?: number };
  /** Only on worlds that can bear life */
  ecology?: Ecology;
  speech?: Speech;
  /** Something found here and in few other regions; null once the world has been checked for one */
  deposit?: GoodId | null;
  id: string;
  systemId: string;
  name: string;
  orbitIndex: number;
  orbitRadiusAU: number;
  angle: number;
  biome: PlanetBiome;
  size: number; // Stellaris planet size (8..25 terrestrial, 26..36 giants)
  temperatureK: number; // Equilibrium surface temperature in Kelvin
  gravityG: number; // Surface gravity in Earth g
  atmosphere: AtmosphereType;
  hydrospherePct: number; // Surface liquid/ice water coverage (0..100%)
  habitability: number; // 0..100
  minerals: number; // 1..10
  energy: number; // 1..10
  research: number; // 1..10
  biosphere: BiosphereStage;
  techAge: TechAge;
  nativeSpeciesId: string | null;
  colonyEmpireId: string | null;
  populationBillions: number;
  isHomeworld: boolean;
  hasRings: boolean;
  moons: Moon[];
  anomaly?: string;
  notes: string;
  economy: PlanetEconomy;
  /** Share of the population belonging to each speciesId (sums to 1); absent on empty worlds */
  demographics?: Record<string, number>;
  /** Ages, schooling, living standards, and work; absent on empty worlds and in older saves */
  society?: Society;
  /** Majority faith or ideology on this world */
  faithId?: string | null;
  /** Soldiers stationed here for the nation that holds the world, in billions, apart from any field army */
  garrison?: number;
  /** Held by an enemy army, and not yet given to it by treaty */
  occupied?: { warId: string; from: string; since: number };
  /** Set where something happened that a faith remembers */
  holy?: HolyWorld;
  /** Its cities, oldest and largest first, those abandoned included. Absent in older saves until their history goes on */
  cities?: City[];
  /** How much of its city life goes on among ruins, from 0 to 1 */
  ruin?: number;
  /** Names the user gave to places on the surface, by place id */
  placeNames?: Record<string, string>;
  /** Language of the people who first settled it, in which its places are named */
  tongue?: Tongue;
  /** Year the present colony was founded, used for species drift */
  settledYear?: number;
  /** What makes this world unlike others; absent in older saves until their history goes on */
  character?: WorldCharacter;
  /** The one task its nation has given the whole world over to */
  specialty?: WorldSpecialty;
}

export interface CityMark {
  year: number;
  kind: 'sacked' | 'struck' | 'rebuilt' | 'taken' | 'resettled';
  /** The nation that did it */
  by?: string;
  /** The disaster, for a city that was struck */
  what?: string;
  event?: string;
}

export interface City {
  name: string;
  /** Language the name is in */
  nameIn?: string;
  since: number;
  until?: number;
  /** The nation that founded it; null for natives and first settlers */
  by: string | null;
  /** The nation that holds the main city of a world, to notice when that changes */
  held?: string;
  was?: { name: string; until: number; nameIn?: string }[];
  marks?: CityMark[];
}

export type SpecialtyKind =
  | 'agri' | 'mining' | 'reactor' | 'forge' | 'factory' | 'shipyard' | 'arsenal' | 'fortress' | 'penal' | 'market' | 'chancery'
  | 'university' | 'hospital' | 'nexus' | 'shrine' | 'pleasure' | 'garden' | 'memorial' | 'hive' | 'brood';
export interface WorldSpecialty {
  kind: SpecialtyKind;
  since: number;
  /** 1 while it is new, 3 once it is known for it far away */
  depth: 1 | 2 | 3;
  /** Relying on one thing goes wrong sooner or later */
  trouble?: { name: string; since: number; until: number };
}

export type WorldFeatureId =
  | 'tidalLock' | 'worldRidge' | 'greatCanyon' | 'worldCrater' | 'skyMountain' | 'floatingLands' | 'hollowWorld' | 'bottomlessSink'
  | 'basaltColumns' | 'mirrorFlats' | 'singingDunes' | 'petrifiedForest' | 'thousandFalls' | 'geyserFields' | 'iceCanopy' | 'fireRivers'
  | 'diamondBeds' | 'metalPlains' | 'glassSea' | 'acidGardens'
  | 'worldTree' | 'violetFlora' | 'crimsonFlora' | 'blackFlora' | 'goldenFlora' | 'glowForests' | 'glowSeas' | 'bloodSeas' | 'milkSeas' | 'emeraldSeas'
  | 'fungalMind' | 'coralLabyrinth' | 'medicineJungle' | 'dreamPollen' | 'titanBones' | 'spiceSands'
  | 'eternalStorm' | 'polarCrowns' | 'mistWorld' | 'rustSkies' | 'moonShards' | 'polarHexagon' | 'heliumSeas' | 'diamondRain' | 'cloudReefs' | 'thunderBelt'
  | 'orbitalRing' | 'skyElevator' | 'sunMirrors' | 'wreckField' | 'blackMonolith' | 'sleepingGate' | 'buriedMachine' | 'faceMountains' | 'skyGlyphs'
  | 'stoneMaze' | 'tombCity' | 'frozenArchive'
  | 'crystalSong' | 'crystalLife' | 'slowTime' | 'whisperWinds' | 'fallingUp' | 'zeroPoint' | 'coldFire';
export type PhenomenonKind =
  | 'supervolcano' | 'iceAge' | 'greatDrought' | 'greatFlood' | 'sporeBloom' | 'centuryStorm' | 'desertStorm' | 'meteorRain' | 'quakes' | 'roguePlanet'
  | 'fieldFlip' | 'redTide' | 'crystalPlague' | 'goldenSummer' | 'singingSky' | 'vaultFever' | 'oldMachines';
export type LocalPowerKind = 'crime' | 'union' | 'cult' | 'house' | 'natives' | 'guild' | 'militia' | 'scholars' | 'hermits' | 'smugglers';
export type MysteryKind = 'vault' | 'signal' | 'ship' | 'door' | 'sleeper' | 'city' | 'map' | 'garden';
export type LifeKind = 'herds' | 'predators' | 'forest' | 'leviathans' | 'swarms' | 'flyers' | 'burrowers' | 'mimics' | 'icebeasts';
export type LifeState = 'wild' | 'tamed' | 'extinct' | 'worshipped' | 'protected';
export type MoonUse = 'mine' | 'shipyard' | 'prison' | 'monastery' | 'resort' | 'observatory' | 'freeport' | 'hidden';

export interface LocalPower {
  kind: LocalPowerKind;
  name: string;
  chief: string;
  since: number;
  /** The family that runs it, where that family once ruled the nation */
  houseId?: string;
  /** 0..100; at 75 it is the real government of its world */
  strength: number;
}

export interface WorldCharacter {
  features: WorldFeatureId[];
  phenomenon?: { kind: PhenomenonKind; since: number; until: number; dead: number };
  /** Marks that past phenomena left on the ground */
  scars?: { kind: 'crater' | 'ash' | 'glass' | 'drowned' | 'front'; year: number }[];
  powers?: LocalPower[];
  /** `step` counts up to 3, when the answer is found */
  mystery?: { kind: MysteryKind; step: number; answer?: string; year?: number };
  life?: { kind: LifeKind; name: string; state: LifeState; year?: number };
  /** What people elsewhere call it, and why */
  renown?: { title: string; why: string };
  annals: { year: number; text: string }[];
  /** Kind of world it was when last seen */
  biome?: PlanetBiome;
  /** Nation that held it when last seen, and how often it changed hands */
  owner?: string | null;
  taken?: number;
  /** How many times each kind of trouble came */
  struck?: Partial<Record<PhenomenonKind, number>>;
  /** Only on moons, when shown as worlds */
  base?: { use: MoonUse; name: string };
}

export type WorkSector = 'farming' | 'extraction' | 'industry' | 'research' | 'services' | 'military';

export interface Society {
  /** Shares of the population, summing to 1 */
  children: number;
  adults: number;
  elders: number;
  /** 0..1; skilled workers produce more, study more, and crew better ships */
  education: number;
  /** 0..1 standard of living */
  prosperity: number;
  /** Shares of adults; with unemployment they sum to 1 */
  jobs: Record<WorkSector, number>;
  unemployment: number;
  /** Billions of people over the last 25 years; migration is arrivals minus departures */
  births: number;
  deaths: number;
  migration: number;
}

/** A nation's people taken together. Shares are weighted by population. */
export interface NationPopulation extends Society {
  total: number;
  /** Share of adults called to service, higher in wartime */
  mobilization: number;
  /** 0..1 of recruits not yet spent by war; recovers as children grow up */
  reserves: number;
  /** Billions now serving in the fleet, garrisons, and shipyard reserves */
  inService: number;
  /** Billions killed in battle over the nation's life */
  warDead: number;
  /** Multiplier on births from state policy */
  natalism: number;
  /** Turning points already told in the chronicle */
  marks: string[];
}

export type SpaceStationType =
  | 'Starport'
  | 'Citadel'
  | 'ResearchArray'
  | 'MiningHub'
  | 'EnergyHarvester'
  | 'JumpGate'
  | 'DysonSwarm';

export interface SpaceStation {
  id: string;
  name: string;
  type: SpaceStationType;
  empireId: string | null;
  /** Optional planet ID this station orbits & harvests (for MiningHub / EnergyHarvester) */
  targetPlanetId?: string | null;
  orbitRadiusAU: number;
  angle: number;
}

export interface StarSystem {
  /** Names it had before, oldest first, with the language each was given up in and the one that replaced it */
  formerNames?: { name: string; until: number; languageId: string; givenIn: string; nameIn?: NameSource }[];
  /** The language its name comes from */
  nameIn?: NameSource;
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spectralClass: SpectralClass;
  luminosity: number;
  radius: number;
  quadrantId: string;
  superSectorId: string;
  sectorId: string;
  subSectorId: string;
  planets: Planet[];
  stations: SpaceStation[];
  empireId: string | null;
  isCapital: boolean;
  discoveredYear: number | null;
  lore: string;
  /** Protected from the brush, from deletion, and from regeneration */
  locked?: boolean;
  /** Left out of the player view and player exports */
  secret?: boolean;
}

export interface RegionBase {
  id: string;
  name: string;
  polygon: Vec2[];
  centroid: Vec2;
  color: string;
  lore: string;
}

export interface Quadrant extends RegionBase {
  tier: 'quadrant';
  index: number; // 0..3
  superSectorIds: string[];
}

export interface SuperSector extends RegionBase {
  tier: 'superSector';
  quadrantId: string;
  sectorIds: string[];
}

export interface Sector extends RegionBase {
  tier: 'sector';
  quadrantId: string;
  superSectorId: string;
  subSectorIds: string[];
}

export interface SubSector extends RegionBase {
  tier: 'subSector';
  quadrantId: string;
  superSectorId: string;
  sectorId: string;
  systemIds: string[];
}

export type RegionTier = 'quadrant' | 'superSector' | 'sector' | 'subSector';

export interface Hyperlane {
  id: string;
  from: string; // systemId
  to: string; // systemId
  isMajor: boolean; // cross-sector or trade spine
  /** 1 local lane, 2 collector, 3 arterial, 4 hyperway; absent means local */
  tier?: LaneTier;
  /** Ships per season, averaged over recent generations */
  traffic?: number;
  /** [year, class] each time the lane was widened or fell into disrepair */
  tierHistory?: [number, LaneTier][];
}

export type LaneTier = 1 | 2 | 3 | 4;

/** A named road made of hyperways. */
export interface MajorRoute {
  id: string;
  name: string;
  systemIds: string[];
  foundedYear: number;
  endedYear: number | null;
}

export interface Nebula {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  opacity: number;
}

export type Ethic =
  | 'Militarist'
  | 'Pacifist'
  | 'Materialist'
  | 'Spiritualist'
  | 'Egalitarian'
  | 'Authoritarian'
  | 'Xenophile'
  | 'Xenophobe';

export type SpeciesTrait =
  | 'Adaptive'
  | 'Industrious'
  | 'Intelligent'
  | 'Nomadic'
  | 'Resilient'
  | 'Voidborn'
  | 'Psionic'
  | 'Cybernetic'
  | 'Hive-Minded'
  | 'Long-Lived';

export type Archetype = 'Human' | 'Humanoid' | 'Avian' | 'Reptilian' | 'Molluscoid' | 'Fungoid' | 'Lithoid' | 'Machine' | 'Insectoid';

export type SkinPattern = 'plain' | 'spots' | 'stripes' | 'mask' | 'mottled' | 'glow';

/** What a species looks like. Portraits of its people vary around this. */
export interface SpeciesLook {
  skin: string;
  /** Markings, crests, and underside */
  accent: string;
  eyes: string;
  eyeCount: number;
  /** Which of the archetype's head features it has, by position in HEAD_FEATURES */
  feature: number;
  pattern: SkinPattern;
  /** 0 (slender) to 1 (heavy) */
  build: number;
  heightM: number;
}

export type TongueStyle = 'flowing' | 'harsh' | 'clipped' | 'sibilant' | 'resonant' | 'clicking' | 'open' | 'coded';

export type CultureId = 'roman' | 'greek' | 'russian' | 'norse' | 'german' | 'welsh' | 'egyptian' | 'persian' | 'arabic' | 'turkish' | 'mongol' | 'indian' | 'chinese' | 'japanese' | 'maori' | 'nahua' | 'andean' | 'swahili';

/** A language: names made from the same style and seed share their sounds. */
export interface Tongue {
  style: TongueStyle;
  seed: string;
  /** The culture of Earth its words, names, and titles are taken from, if any */
  culture?: CultureId;
  /** Sound changes since the first ancestor, oldest first */
  shifts?: SoundShift[];
  /** Names are made of its words, so they have a meaning. Those of older maps were only sounds. */
  lexicon?: true;
}

/** The language a name was made in: its id, that of the species that spoke it first, or a copy when neither is on the map any more */
export type NameSource = string | { name: string; tongue: Tongue };

export type SoundShift = 'pf' | 'tth' | 'kh' | 'bv' | 'dz' | 'gy' | 'kch' | 'vw' | 'rl' | 'sh' | 'ending' | 'ao' | 'ou' | 'ei' | 'merge' | 'zs' | 'mn' | 'lw';

export type WayKey = 'law' | 'inheritance' | 'marriage' | 'dead' | 'strangers' | 'work';

/** A language, and the people it makes of those who speak it */
export interface Language {
  id: string;
  name: string;
  tongue: Tongue;
  /** The language it grew out of, and the first of its family */
  parent?: string;
  root: string;
  since: number;
  /** Year in which nobody was left who spoke it from childhood */
  until?: number;
  /** The species whose language it first was */
  speciesId: string;
  /** Star system where it is spoken as it should be */
  homeId: string;
  loans: { meaning: string; from: string; year: number }[];
  /** How it came to sound unlike its parent */
  change?: string;
  /** Set while, or after, merchants of many nations used it */
  trade?: { since: number; until?: number };
  /** The second parent of a trade mixture */
  mixed?: string;
  ways: Record<WayKey, number>;
  changes?: { key: WayKey; year: number; from?: string }[];
  /** What its speakers count their years from */
  era: { from: number; what: string };
  /** Most speakers it ever had, in billions */
  peak: number;
}

/** What is spoken on one world */
export interface Speech {
  id: string;
  since: number;
  /** Second language that many people also know */
  second?: string;
  before?: string;
  /** Years of growing apart from the center of the language */
  apart: number;
  ruler: string;
  ruled: number;
  fx: { food?: number; ore?: number; energy?: number; industry?: number; housing?: number; prosperity?: number; research?: number; calm?: number };
}

export type Niche = 'hunter' | 'ambusher' | 'grazer' | 'forager' | 'scavenger' | 'burrower' | 'filterer' | 'swarm' | 'rooted' | 'caretaker';

export type SpeciesStart = 'first' | 'early' | 'late';

export interface CustomSpecies {
  name: string;
  archetype: Archetype;
  traits: SpeciesTrait[];
  ethics: Ethic[];
  niche: Niche;
  look: SpeciesLook;
  tongue: Tongue;
  /** Climate of the homeworld; any habitable one when absent */
  climate?: PlanetBiome;
  /** Star it arises at; chosen by the simulation when absent */
  home?: string;
  start: SpeciesStart;
}

export interface Species {
  id: string;
  name: string;
  archetype: Archetype;
  homeworldPlanetId: string;
  homeSystemId: string;
  traits: SpeciesTrait[];
  ethics: Ethic[];
  /** Year of sapience. Negative years count back from the first starflight (Year 0) */
  emergedYear: number;
  ftlYear: number | null;
  /** Dates of each step toward starflight; absent in saves made before the deep-time prologue */
  milestones?: SpeciesMilestones;
  /** Set on species that diverged from another species on an isolated colony */
  parentSpeciesId?: string;
  /** The fields below are absent in saves made before species had bodies and languages */
  look?: SpeciesLook;
  tongue?: Tongue;
  niche?: Niche;
  /** Climate it evolved in, which its colonies do best in */
  climate?: PlanetBiome;
  /** Designed by hand */
  custom?: boolean;
}

export interface SpeciesMilestones {
  microbes: number;
  complexLife: number;
  sapience: number;
  agriculture: number;
  industry: number;
  atomic: number;
  /** Earliest year the species could build a star drive; null if none is in sight */
  starflight: number | null;
}

export interface DeepTimeEvent {
  id: string;
  /** Always negative: years before the first starflight */
  year: number;
  title: string;
  description: string;
  systemId?: string;
}

/** Everything that happened before the first starflight, on a scale of billions of years. */
export interface DeepTime {
  precursor: {
    name: string;
    originSystemId: string;
    fellYear: number;
    /** What destroyed them, and what may return */
    fate: CrisisKind;
    ruinSystemIds: string[];
  };
  livingWorlds: number;
  complexWorlds: number;
  sapientWorlds: number;
  events: DeepTimeEvent[];
}

export type RulerTrait =
  | 'Conqueror'
  | 'Peacemaker'
  | 'Reformer'
  | 'Tyrant'
  | 'Scholar'
  | 'Builder'
  | 'Zealot'
  | 'Merchant'
  | 'Strategist'
  | 'Inept';

/** The character of whoever holds one of a nation's largest divisions. */
export type OfficialTrait = 'Able' | 'Loyal' | 'Ambitious' | 'Corrupt' | 'Beloved' | 'Martial' | 'Cruel' | 'Devout';

export interface OfficialTie {
  /** The two offices, filed the same way as `Empire.officials` */
  offices: [string, string];
  /** Who holds them now. Those who follow often inherit the friendship or the quarrel */
  names: [string, string];
  kind: 'Kin' | 'Friend' | 'Rival';
  since: number;
  cause: string;
}

export type RulerExit =
  | 'Died in office'
  | 'Term ended'
  | 'Overthrown'
  | 'Assassinated'
  | 'Fell with the state'
  | 'Superseded';

export interface Ruler {
  id: string;
  name: string;
  /** The languages that their name, and their family's, come from */
  nameIn?: NameSource;
  familyIn?: NameSource;
  title: string;
  /** Ruling dynasty; null where office is not inherited */
  house: string | null;
  traits: RulerTrait[];
  accededYear: number;
  /** Null while in office */
  endedYear: number | null;
  exit: RulerExit | null;
  /** Name of the faction they governed for; it may be long gone */
  faction?: string;
  /** What they ran before, when they rose from an office below */
  formerOffice?: string;
  /** Year the reign ends unless something ends it sooner */
  naturalEnd: number;
  systemsAtStart: number;
  systemsAtEnd: number | null;
  /** Their family and their entry in it, where one is on record */
  houseId?: string;
  personId?: string;
  /** Who governed for them while they were a child, and until when */
  regent?: string;
  regentUntil?: number;
}

export interface Person {
  id: string;
  /** One name for those born to the family, two for those who married into it from outside */
  name: string;
  nameIn?: NameSource;
  familyIn?: NameSource;
  born: number;
  died: number | null;
  /** Year they die unless something kills them sooner */
  until: number;
  fate?: string;
  /** The parent born to this family, then the other */
  parents?: [string, string];
  spouseIds?: string[];
  trait: RulerTrait;
  /** Set for those who ruled */
  rulerId?: string;
  /** Where somebody who married into the family came from */
  origin?: string;
  wedYear?: number;
  /** A marriage between species, which stays childless */
  childless?: boolean;
  /** The same person's entry in the family they were born to */
  kin?: { houseId: string; personId: string };
  /** The same person's entry in the family they left for */
  moved?: { houseId: string; personId: string };
  /** Year they disappeared, the year a claimant appeared, and the year that claimant was accepted */
  lost?: number;
  claimant?: number;
  returned?: number;
  /** What really happened to them, for the game master */
  secret?: string;
  /** The nation they were handed to when a war was lost */
  hostage?: { at: string; since: number; until?: number };
}

/** A family that holds or has held power. */
export interface House {
  id: string;
  name: string;
  nameIn?: NameSource;
  empireId: string;
  speciesId: string;
  /** Royal houses inherit by law; ruling and political families do it in practice */
  kind: 'royal' | 'ruling' | 'political';
  foundedYear: number;
  status: 'Ruling' | 'Out of power' | 'Extinct' | 'Faded';
  outSince?: number;
  endedYear: number | null;
  /** The house this one split from */
  branchOf?: string;
  people: Person[];
  /** Entries ever made, for numbering */
  count: number;
  feuds: { houseId: string; since: number; cause: string; endedYear?: number }[];
}

export type WarGoal =
  | 'Conquest'
  | 'Subjugation'
  | 'Humiliation'
  | 'Holy War'
  | 'Containment'
  | 'Trade Route'
  | 'Resource'
  | 'Succession'
  | 'Independence'
  | 'Reunification';

export type WarResult = 'Aggressor victory' | 'Defender victory' | 'White peace' | 'Armistice';

export interface WarRecord {
  id: string;
  name: string;
  /** Name without its number, shared by every war between the same two nations */
  baseName: string;
  goal: WarGoal;
  aggressorId: string;
  defenderId: string;
  aggressorAllyIds: string[];
  defenderAllyIds: string[];
  startYear: number;
  /** Null while fighting continues */
  endYear: number | null;
  /** -100 (defender winning) .. +100 (aggressor winning) */
  score: number;
  aggressorExhaustion: number;
  defenderExhaustion: number;
  result: WarResult | null;
  terms: string | null;
  /** Neither side may reopen the war before this year */
  truceUntil: number | null;
  /** Soldiers and civilians killed, in billions */
  deathsBillions?: number;
  /** Systems taken from the nation that held them before the war, and when they were lost again or given back */
  taken?: { systemId: string; from: string; by: string; year: number; until?: number }[];
  /** What the peace says, clause by clause */
  treaty?: TreatyClause[];
}

export interface TreatyClause {
  kind: 'main' | 'cession' | 'return' | 'reparations' | 'fleets' | 'pilgrims' | 'trade' | 'border' | 'prisoners' | 'hostage';
  text: string;
  systemIds?: string[];
  until?: number;
}

export interface Faith {
  id: string;
  name: string;
  kind: 'Religion' | 'Ideology';
  tenet: string;
  color: string;
  founderEmpireId: string;
  originSystemId: string;
  foundedYear: number;
  /** Set on sects that broke away from an older faith */
  parentFaithId?: string;
  /** What it teaches. Absent in saves made before faiths had teachings */
  doctrine?: Doctrine;
  /** The notable person who founded it */
  founderId?: string;
  /** The event that tells of its founding */
  event?: string;
  /** The question over which it left its parent */
  splitOver?: FaithIssue;
  /** Year until which a recent martyrdom or revival wins it more converts */
  zealUntil?: number;
}

/** Questions that faiths answer differently, and split over */
export type FaithIssue = 'persons' | 'war' | 'wealth' | 'guidance' | 'converts' | 'machines';
export type DivineShape = 'one' | 'pair' | 'many' | 'spirits' | 'ancestors' | 'cosmos' | 'makers' | 'none';

export interface Doctrine {
  shape: DivineShape;
  /** Gods, saints, or first teachers */
  figures: { name: string; of: string }[];
  nameIn?: NameSource;
  creation: string;
  after: string;
  /** -1, 0, or 1 on each question */
  stands: Record<FaithIssue, number>;
  /** What its clergy are called, and how they are chosen */
  clergy: { title: string; how: string };
  /** `at` is how far into the year the day falls, 0 to 1 */
  holyDays: { name: string; at: number; what: string }[];
}

/** A world where something happened that a faith remembers. More than one faith may claim it. */
export interface HolyWorld {
  name: string;
  why: string;
  since: number;
  faithIds: string[];
  /** Pilgrims a year, in millions */
  pilgrims: number;
}

export type FigureRole = 'prophet' | 'reformer' | 'scientist' | 'explorer' | 'general' | 'artist' | 'rebel' | 'merchant' | 'spy' | 'pirate';

/** Somebody who is remembered for what they did rather than for the office they held. */
export interface Figure {
  id: string;
  name: string;
  nameIn?: NameSource;
  role: FigureRole;
  empireId: string;
  speciesId: string;
  /** Where they came from */
  systemId: string;
  planetId?: string;
  born: number;
  died: number | null;
  /** Year they die unless something kills them sooner */
  until: number;
  fate?: string;
  /** Set for members of a family on record */
  kin?: { houseId: string; personId: string };
  /** Id of the war they are a prisoner of */
  captive?: string;
  trait: string;
  deeds: { year: number; text: string; event?: string }[];
  works?: { title: string; kind: string; year: number; about?: string }[];
  faithId?: string;
  /** Battles won and lost */
  record?: [number, number];
  /** Rises with every deed */
  fame: number;
}

export type TechnologyId =
  | 'hydroponics' | 'soilMakers' | 'geneTailoring' | 'quarantineFields' | 'artificialWombs' | 'worldShaping' | 'livingHulls' | 'adaptiveBodies' | 'openLongevity' | 'elixirCourts' | 'oceanSeeding' | 'matterKitchens'
  | 'deepCoreMining' | 'orbitalYards' | 'nanoforges' | 'cometHerding' | 'arcologies' | 'mendingAlloys' | 'autonomousFoundries' | 'megaEngineering' | 'matterCompilers' | 'coreTaps'
  | 'fusionGrids' | 'beamedPower' | 'antimatterCells' | 'stellarLifting' | 'vacuumWells' | 'singularityEngines'
  | 'shieldLattices' | 'seekingMunitions' | 'phasedLances' | 'droneSwarms' | 'titanHulls' | 'swarmScreens' | 'orbitalBastions' | 'coldRunning' | 'gravityLances' | 'realityAnchors' | 'starbreakers' | 'foresightEngines'
  | 'laneBeacons' | 'coldSleep' | 'quantumCouriers' | 'deepSurvey' | 'cargoCatapults' | 'beastLore' | 'hardLight' | 'jumpGates' | 'foldedCorridors'
  | 'openArchives' | 'panopticon' | 'commonTongue' | 'logicMinistries' | 'dreamTheatres' | 'psionicChoirs' | 'predictiveCourts' | 'perfectTranslation' | 'sharedMemory' | 'ancestorChoirs' | 'postScarcity'
  | 'neuralTutors' | 'latticeComputing' | 'deepCover' | 'syntheticMinds' | 'livingCalculators' | 'precursorLinguistics' | 'mindShackles' | 'machineAccord' | 'mindUpload' | 'starMinds';

export interface AdoptedTechnology {
  id: TechnologyId;
  year: number;
  /** The nation it came from, when it was not worked out at home */
  from?: string;
  how?: 'taught' | 'stolen' | 'captured' | 'carried';
}

export type CrisisKind = 'Plague' | 'Machine Revolt' | 'Swarm';

export interface GalacticCrisis {
  id: string;
  kind: CrisisKind;
  name: string;
  startYear: number;
  endYear: number | null;
  originSystemId: string;
  /** Nation-like entity that holds territory for the crisis (absent for plagues) */
  empireId?: string;
  /** Fighting strength of a machine revolt or swarm */
  strength: number;
  /** Systems currently infected by a plague */
  systemIds: string[];
  deathsBillions: number;
  /** The holy place whose pilgrims spread it, and an army that took it home */
  carriers?: string;
  bearers?: string;
  /** The company or community whose ships took it to the next nation */
  couriers?: string;
  /** True when this is the force that ended the precursors */
  returned: boolean;
}

export type WildKind = 'Nebula' | 'Dead Zone' | 'Creatures' | 'Guardians' | 'Pirates';

/** A stretch of space that keeps settlers out until someone tames it. */
export interface WildRegion {
  id: string;
  kind: WildKind;
  name: string;
  /** What lives there or causes it, in a few words, e.g. "star wyrms" */
  dweller: string;
  lairSystemId: string;
  /** Every star that ever belonged to it */
  systemIds: string[];
  /** Year in which a star stopped being part of it */
  until: Record<string, number>;
  /** 0 for regions older than history */
  sinceYear: number;
  endYear: number | null;
  /** Technology level at which taming it becomes likely */
  difficulty: number;
  lostExpeditions: number;
}

export type EmpireStatus = 'Active' | 'Fallen' | 'Extinct';

export type EmpireDoctrine =
  | 'Galactic Conqueror'
  | 'Ascendant Power'
  | 'Regional Power'
  | 'Struggling Minor';

export type EmblemFrame = 'shield' | 'hex' | 'circle' | 'diamond' | 'crest' | 'banner';

export type EmblemPattern =
  | 'solid'
  | 'split-v'
  | 'split-h'
  | 'diagonal'
  | 'quarters'
  | 'sunburst'
  | 'rings'
  | 'chevron';

export type EmblemCharge =
  | 'swords'
  | 'crown'
  | 'stars'
  | 'atom'
  | 'halo'
  | 'orbit'
  | 'bastion'
  | 'olive'
  | 'eagle'
  | 'circuit'
  | 'crystal'
  | 'nova';

export type EmblemOrnament = 'none' | 'wreath' | 'stars' | 'spikes' | 'halo';

export interface EmpireEmblem {
  frame: EmblemFrame;
  pattern: EmblemPattern;
  charge: EmblemCharge;
  secondaryColor: string;
  accentColor: string;
  ornament: EmblemOrnament;
  variantSeed: number;
}

export type GovernmentAuthority =
  | 'Democratic'
  | 'Oligarchic'
  | 'Dictatorial'
  | 'Imperial'
  | 'Megacorp'
  | 'Gestalt';

export type GovernmentSubType =
  // Democratic
  | 'Constitutional Republic'
  | 'Workers Union'
  | 'Elite Democracy'
  // Oligarchic
  | 'Executive Directorate'
  | 'Theocratic Conclave'
  | 'Plutocratic Council'
  // Dictatorial
  | 'Military Junta'
  | 'Vanguard Autocracy'
  | 'Divine Mandate'
  // Imperial
  | 'Absolute Autocracy'
  | 'Electoral Empire'
  | 'Celestial Sultanate'
  // Megacorp
  | 'Trade Consortium'
  | 'Corporate Syndicate'
  | 'Venture Technocracy'
  // Gestalt
  | 'Neural Hive Mind'
  | 'Machine Intelligence'
  | 'Cybernetic Consensus';

export type SubjectType =
  | 'Tributary'
  | 'Protectorate'
  | 'March'
  | 'Satrapy'
  | 'Subsidiary';

export type DiplomaticStance =
  | 'Federation Ally'
  | 'Overlord'
  | 'Vassal'
  | 'Allied'
  | 'Friendly'
  | 'Cordial'
  | 'Neutral'
  | 'Tense'
  | 'Hostile'
  | 'Rival';

export interface RelationFactors {
  /** Negative tension from shared hyperlane frontiers & contested systems */
  borderTension: number;
  /** Positive/negative alignment from ethics & government compatibility */
  ideology: number;
  /** Negative fear/threat caused by rapid conquest or overwhelming rival power */
  expansionThreat: number;
  /** Positive goodwill from active inter-empire hyperlane trade */
  trade: number;
  /** Accumulated diplomatic trust from long-standing treaties & peace */
  trust: number;
  /** Historical grievances from wars, annexations, and secessions */
  warGrievances: number;
  /** Shared federation membership or overlord-vassal loyalty modifier */
  unionBond: number;
  /** Common or clashing faith and shared ancestry; absent in older saves */
  culture?: number;
  /** Embassies, agreements, and disputes; absent in older saves */
  dealings?: number;
}

export interface DiplomaticRelation {
  targetEmpireId: string;
  /** Bilateral opinion from -100 (mortal enemies) to +100 (unbreakable bond) */
  opinion: number;
  stance: DiplomaticStance;
  /** Number of shared hyperlane border crossings + shared star systems */
  borderContacts: number;
  factors: RelationFactors;
}

export type PactKind = 'trade' | 'science' | 'peace' | 'secret';
/** Something two nations signed. */
export interface Pact {
  kind: PactKind;
  since: number;
  /** Year it runs out by itself */
  term?: number;
  until?: number;
  /** Why it ended */
  how?: string;
  /** Whom a secret alliance is aimed at, and the year that nation found out */
  against?: string;
  exposed?: number;
  /** The event that made it known */
  told?: string;
}
/** A star that one nation governs and another calls its own. */
export interface BorderDispute {
  systemId: string;
  holder: string;
  claimant: string;
  since: number;
  why: string;
  event?: string;
  until?: number;
  how?: 'ceded' | 'bought' | 'shared' | 'kept' | 'taken' | 'dropped';
  outcome?: string;
  endEvent?: string;
}
/** Somebody handed over so that a peace would be kept. */
export interface Hostage {
  name: string;
  houseId?: string;
  personId?: string;
  figureId?: string;
  from: string;
  at: string;
  since: number;
  due: number;
  until?: number;
  how?: 'returned' | 'killed' | 'died' | 'freed' | 'crowned';
  event?: string;
}
/** Everything between two nations short of war. */
export interface Dealing {
  /** Both ids in order, joined by "|" */
  id: string;
  sides: [string, string];
  /** Embassies in each other's capitals; `until` is set while they are closed */
  embassy?: { since: number; until?: number };
  pacts: Pact[];
  disputes: BorderDispute[];
  hostages: Hostage[];
}
interface Logged { year: number; text: string; event?: string }
export type CompanyKind = 'shipping' | 'mining' | 'banking' | 'arms' | 'goods' | 'salvage';
/** A trading house. It belongs to no nation for good. */
export interface Company {
  id: string;
  name: string;
  kind: CompanyKind;
  founded: number;
  founderId?: string;
  /** What it deals in, for trading companies */
  good?: GoodId;
  /** Star with the head office, and the nation whose laws apply there */
  seatId: string;
  hostId: string;
  first: { systemId: string; empireId: string };
  /** Stars with an office, the seat included */
  offices: string[];
  /** In trillions of credits, now and at its height */
  worth: number;
  peak: number;
  /** Year in which it had outlasted the nation that chartered it */
  outlived?: number;
  log: Logged[];
  until?: number;
  how?: 'failed' | 'seized' | 'bought';
  event?: string;
}
/** The crews of a pirate haven. */
export interface PirateBand {
  id: string;
  name: string;
  /** Id of the wild region they sail from */
  regionId: string;
  since: number;
  captainId?: string;
  ships: number;
  /** 0..100 */
  strength: number;
  prizes: number;
  /** A government that pays them, and the operation it is filed under. Secret */
  patronId?: string;
  plotId?: string;
  log: Logged[];
  until?: number;
  how?: 'stormed' | 'pardoned';
  event?: string;
}
/** People from one nation who live together on a world of another. */
export interface Community {
  id: string;
  name: string;
  planetId: string;
  systemId: string;
  /** The nation they or their ancestors left */
  from: string;
  speciesId?: string;
  languageId?: string;
  faithId?: string;
  since: number;
  why: 'work' | 'war' | 'hardship';
  /** Billions, now and at most */
  people: number;
  peak: number;
  /** Year by which their old nation was gone */
  exiled?: number;
  /** The army raised from them to fight whoever ended it */
  legion?: string;
  log: Logged[];
  until?: number;
  how?: 'blended' | 'expelled' | 'joined' | 'lost';
  event?: string;
}
export type PlotKind = 'sabotage' | 'theft' | 'bribery' | 'incitement' | 'assassination' | 'leak' | 'piracy';
/** Something one nation did to another in secret. */
export interface Plot {
  id: string;
  kind: PlotKind;
  by: string;
  against: string;
  year: number;
  systemId: string;
  worked: boolean;
  /** What happened, as the end of a sentence that begins with "that" */
  text: string;
  agentId?: string;
  /** What the public saw at the time */
  event?: string;
  /** Year the victim found out who it was, and the event that made it known */
  exposed?: number;
  told?: string;
}

export type FederationType =
  | 'Galactic Union'
  | 'Martial Alliance'
  | 'Trade League'
  | 'Research Cooperative'
  | 'Hegemony';

export interface Federation {
  id: string;
  name: string;
  color: string;
  type: FederationType;
  leaderEmpireId: string;
  memberEmpireIds: string[];
  foundedYear: number;
  /** 0..100 internal cohesion driven by member opinions & shared threats */
  cohesion: number;
  lore: string;
}

export type FactionKind =
  | 'Hawks' | 'Doves' | 'Faithful' | 'Technologists' | 'Populists' | 'Traditionalists' | 'Traders' | 'Autonomists';

/** A party, sect, or clique within a nation, followed by some of its people and officials. */
export interface NationFaction {
  id: string;
  kind: FactionKind;
  name: string;
  since: number;
  /** Share of the nation's people behind it, 0..1 */
  support: number;
  /** What it thinks of the government, 0..100 */
  approval: number;
  /** The largest reasons for that, in points */
  mood: [reason: string, points: number][];
  /** How well it recruits at present; around 1 */
  appeal: number;
  /** Fading memory of concessions (above 0) and insults (below 0) */
  favor: number;
  ruling?: boolean;
  /** Last year in government; absent if it never was */
  lastRuled?: number;
  /** Outlawed until this year */
  bannedUntil?: number;
}

export interface NationAge {
  kind: 'Golden' | 'Dark';
  since: number;
  until: number;
}

export interface Empire {
  /** The language it is governed in, the one before that, and any it forbids */
  speech?: { id: string; root: string; since: number; before?: string; ban?: { id: string; until: number } };
  id: string;
  /** Share of its fleet that a treaty lets it keep, and the nation that sees to it */
  fleetLimit?: { share: number; until: number; by: string };
  /** Average skill of its fleet crews, from 0 to 1 */
  crews?: number;
  /** Its ground forces, and how many armies it has ever raised, for numbering */
  forces?: NationForces;
  /** What its notable people do for it while they live */
  talents?: { research: number; attack: number; output: number; calm: number };
  /** How well its art is known abroad, from 0 to 10. Fades a century or two after the last great work */
  esteem?: number;
  /** What the character of its worlds adds to research, and how much unrest it calms */
  landmarks?: { research: number; calm: number; care?: number; rule?: number };
  name: string;
  color: string;
  emblem?: EmpireEmblem;
  speciesId: string;
  capitalSystemId: string;
  government: string;
  authority?: GovernmentAuthority;
  governmentSubType?: GovernmentSubType;
  ethics: Ethic[];
  foundedYear: number;
  collapsedYear: number | null;
  status: EmpireStatus;
  doctrine?: EmpireDoctrine;
  /** Asymmetric national ambition / administrative multiplier (0.45 struggling .. 2.4 conqueror) */
  ambition?: number;
  /** Highest galactic share milestone logged (0, 35, 55, 75) */
  hegemonyMilestone?: number;
  techLevel: number;
  /** Every ruler in order; the last has endedYear null while the nation stands */
  rulers?: Ruler[];
  technologies?: AdoptedTechnology[];
  stateFaithId?: string | null;
  /** The latest golden or dark age, which may be over */
  age?: NationAge;
  /** Year in which a stagnant nation closed its borders */
  stagnantSince?: number;
  /** Year in which it last opened them again */
  renewedYear?: number;
  /** 0..45 loss of stability from war weariness, disputed successions, and faith conflict */
  unrest?: number;
  /** What the unrest is about. Weights fade as the unrest does */
  grievances?: (Cause & { weight: number })[];
  /** Public money and private wealth. Absent for minds that share everything */
  finance?: NationFinance;
  /** Who may be owned, who counts as a citizen, and who goes to school. Absent for shared minds */
  laws?: NationLaws;
  /** Regional goods a nation has a supply of */
  goods?: Partial<Record<GoodId, GoodSupply>>;
  population?: NationPopulation;
  /** Loyalty (0..100) of whoever holds each of the largest divisions, by level and seat of the office */
  officials?: Record<string, { name: string; loyalty: number; faction?: string }>;
  /** Friendships, marriages, and feuds among those officials */
  ties?: OfficialTie[];
  /** Years in which someone left an office early, so that a different person follows */
  vacated?: Record<string, number[]>;
  factions?: NationFaction[];
  /** How many have ever formed, so that each keeps its own id */
  factionCount?: number;
  /** Points of stability lost to discontent among them */
  factionStrain?: number;
  /** Id of the faction that brought the present ruler to power by force, until it takes office */
  plotters?: string;
  /** The last year in which a general strike stopped work */
  strikeYear?: number;
  /** Multiplier on industry and mining, from how honest and able the officials are */
  governance?: number;
  /** Share of output lost to pirates */
  raided?: number;
  /** Extra output from trade with places beyond the edge of the map, as a share */
  outsideTrade?: number;
  /** Share added to output by the companies that trade there */
  commerce?: number;
  /** Yearly wages sent home by people abroad, as a share of output */
  remittances?: number;
  /** Protected from the brush, from deletion, and from regeneration */
  locked?: boolean;
  /** Set when this is a crisis holding territory rather than a nation */
  crisisId?: string;
  fleetPower: number;
  allies: string[];
  rivals: string[];
  /** Bilateral diplomatic opinion (-100..+100) & modifier breakdown keyed by other empireId */
  relations?: Record<string, DiplomaticRelation>;
  /** Overlord empire ID if this nation is a vassal/subject */
  overlordId?: string | null;
  /** Direct subject empire IDs if this nation is an overlord */
  vassalIds?: string[];
  /** Subject treaty flavor when under an overlord */
  subjectType?: SubjectType | null;
  /** Vassal loyalty (-100..+100) toward its overlord */
  loyalty?: number;
  /** Federation ID if this nation belongs to a multi-nation federation */
  federationId?: string | null;
  lore: string;
  economy?: {
    production: ResourceBundle;
    consumption: ResourceBundle;
    tradeNet: ResourceBundle;
    net: ResourceBundle;
    /** Itemized real state upkeep (fleets, trade convoys, stations, administration, vassal tribute) */
    upkeep?: EmpireUpkeepBreakdown;
    /** Fleet hull capacity supported by starports, population, and tech before upkeep surcharges apply */
    navalCapacity?: number;
    /** Naval hull capacity currently consumed by active military fleets */
    navalUsed?: number;
    /** 0..1.0 ratio of fleet alloy/energy/munitions upkeep met by national output */
    fleetMaintenanceRatio?: number;
    /** Overall fiscal balance classification */
    fiscalHealth?: FiscalHealth;
    /** Resources currently running a net deficit */
    deficitResources?: ResourceType[];
    stability: number; // 0..100 driven by food, consumer goods, energy & fiscal health
    /** What each good costs across the nation, where 100 is normal */
    prices?: ResourceBundle;
    munitionsRatio: number; // 0.45..1.25 combat supply readiness
  };
}

export interface NationFinance {
  currency: string;
  /** Yearly output, in trillions of credits */
  gdp: number;
  /** Shares of output: taxes levied, taxes received, and spending without interest */
  tax: number;
  revenue: number;
  spending: number;
  /** State debt in years of output; below zero it is savings */
  debt: number;
  /** Yearly interest on that debt */
  rate: number;
  /** 0..1; how much private lending has outrun the trade behind it */
  credit: number;
  /** Yearly rise in prices */
  inflation: number;
  /** 0..1; how unevenly income is shared (a Gini coefficient) */
  inequality: number;
  /** 0..1; share of decisions made far from the capital because orders take too long */
  selfRule: number;
  /** Multiplier on industry and mining from easy credit, slumps, and unstable money */
  output: number;
  /** Share of its navy that the treasury can keep paying for */
  means: number;
  /** Year in which the present slump ends */
  slumpUntil?: number;
  /** Year until which nobody lends to it, after a default */
  shutOutUntil?: number;
  /** Id of the event that brought on its troubles */
  trouble?: string;
  /** Id of the world through which most goods pass */
  marketId?: string;
  /** Year, output, debt, and the price of food (100 is normal), one entry an epoch */
  log: [year: number, gdp: number, debt: number, food: number][];
}

export type GoodId =
  | 'helium3' | 'superheavies' | 'rareEarths' | 'catalysts' | 'pressureCrystals' | 'neutronMatter'
  | 'medicinals' | 'spices' | 'hardwoods' | 'reefProtein' | 'furs' | 'relics';

export interface GoodSupply {
  /** Worlds of its own that produce it */
  own: number;
  /** Nation that sells it, when there are none */
  from?: string;
  /** Price at its main market, where 100 is what it costs at the source */
  price: number;
}

export type FiscalHealth = 'Surplus' | 'Balanced' | 'Strained' | 'Deficit';

export interface EmpireUpkeepBreakdown {
  fleets: ResourceBundle;
  /** Field armies and garrisons. Absent in older saves, which count them under administration */
  armies?: ResourceBundle;
  trade: ResourceBundle;
  stations: ResourceBundle;
  administration: ResourceBundle;
  tribute: ResourceBundle;
  total: ResourceBundle;
}

export type FleetRole =
  | 'CapitalGuard'
  | 'FrontierPatrol'
  | 'StrikeForce'
  | 'TradeEscort'
  | 'VassalAux';

export type FleetStatus = 'Docked' | 'Patrolling' | 'Mobilizing' | 'Engaged' | 'Refitting';

export interface FleetShipComposition {
  corvettes: number;
  destroyers: number;
  cruisers: number;
  battleships: number;
}

export interface MilitaryFleet {
  id: string;
  name: string;
  empireId: string;
  role: FleetRole;
  status: FleetStatus;
  /** Anchor / origin star system ID */
  systemId: string;
  /** Destination star system ID (equals systemId when docked) */
  targetSystemId: string;
  /** Ordered hyperlane path of star system IDs */
  route: string[];
  ships: FleetShipComposition;
  shipCount: number;
  /** Naval capacity weight consumed by this task force */
  navalUsage: number;
  /** Combat power derived from hull composition & tech level */
  power: number;
  /** Real per-epoch resource upkeep (Alloys, Energy, Munitions) */
  upkeep: ResourceBundle;
  /** Deterministic animation phase along route (0..1) */
  phase: number;
  /** The fields below are absent in saves made before fleets had a past. When it was formed */
  founded?: number;
  /** Notable commander, and the named ship they sail in */
  leaderId?: string;
  flagshipId?: string;
  /** From 0, never tested, to 1, veterans of many battles */
  skill?: number;
  /** Battles won and lost */
  record?: [number, number];
  honors?: { year: number; text: string; won: boolean; event?: string }[];
}

export type WarshipRole = 'flagship' | 'battleships' | 'cruisers' | 'destroyers' | 'corvettes';

/** A ship that people know by name. */
export interface Warship {
  /** Pirates it joined after its crew took it */
  bandId?: string;
  id: string;
  name: string;
  nameIn?: NameSource;
  /** The English word its name is, for names in another language */
  meaning?: string;
  /** What it was named for */
  after?: string;
  role: WarshipRole;
  /** The nation it serves, or served last, and the one that built it */
  empireId: string;
  builtBy: string;
  built: number;
  /** Technology level of its builders */
  tech: number;
  yard: string;
  /** System the yard is in */
  yardId: string;
  /** Year it leaves service unless something ends it sooner */
  until: number;
  refit?: number;
  fleetId?: string;
  log: { year: number; text: string; won?: boolean; event?: string }[];
  /** Event that told of its launch */
  told?: string;
  ended?: { year: number; how: 'destroyed' | 'scrapped' | 'museum' | 'vanished' | 'mutinied' | 'scuttled'; text: string; event?: string };
  /** Where what is left of it lies, and who found it */
  wreck?: { systemId: string; planetId?: string; found?: { year: number; by: string; event: string } };
}

export type TroopKind = 'levy' | 'line' | 'armor' | 'assault' | 'guard' | 'drones' | 'brood';
export type ArmyStatus = 'Garrison' | 'Embarked' | 'Occupying' | 'Recovering';

/** A field army: a body of soldiers with a home, a place, and a past. */
export interface Army {
  id: string;
  name: string;
  empireId: string;
  kind: TroopKind;
  /** Soldiers now and at full strength, in billions */
  troops: number;
  full: number;
  /** From 0, never trained, to 1, veterans of many wars */
  skill: number;
  raised: number;
  /** The world it was raised on, and still takes its recruits from while the nation holds it */
  homeId: string;
  status: ArmyStatus;
  systemId: string;
  /** Set while it is quartered on a world */
  planetId?: string;
  /** Set while it is aboard a fleet */
  fleetId?: string;
  /** The notable person who commands it */
  leaderId?: string;
  honors: { year: number; text: string; won: boolean; event?: string }[];
}

export interface NationForces {
  /** Billions in the field armies and in the garrisons */
  field: number;
  garrisons: number;
  /** Billions that its fleets can carry at once */
  lift: number;
  /** Soldiers now, as a share of what it wants under arms */
  readiness: number;
  /** Armies ever raised */
  count: number;
}

/** One landing, or the refusal to attempt one. */
export interface GroundFight {
  planetId: string;
  planet: string;
  /** Who held the world when it was over, and how it came to that */
  result: 'taken' | 'held' | 'yielded' | 'bypassed';
  days: number;
  /** Billions landed, and billions defending, militia included */
  landed: number;
  defended: number;
  /** Billions killed on each side */
  attackerDead: number;
  defenderDead: number;
  /** What decided it */
  why: string;
  /** Names of the armies on each side */
  attackers?: string[];
  defenders?: string[];
  /** Nations that sent soldiers to help either side */
  allies?: string[];
}

export interface TradeFleet {
  id: string;
  name: string;
  routeId: string;
  ownerEmpireId: string;
  fromEmpireId: string;
  toEmpireId: string;
  resource: ResourceType;
  cargoAmount: number;
  freighters: number;
  /** Ordered hyperlane path of star system IDs */
  path: string[];
  hops: number;
  isInterEmpire: boolean;
  /** Real logistics upkeep (Energy fuel & Alloy hull maintenance) */
  upkeep: ResourceBundle;
  /** Deterministic animation phase along route (0..1) */
  phase: number;
}

export type LawKey = 'labor' | 'ranks' | 'citizenship' | 'schooling' | 'justice';
/** 0 is the harshest and 2 the freest */
export type LawLevel = 0 | 1 | 2;

/** People who want one law changed. */
export interface ReformMovement {
  key: LawKey;
  name: string;
  since: number;
  /** 0 to 100 */
  strength: number;
  leaderId?: string;
  /** The faction that speaks for it in the capital */
  backer?: string;
  /** How often it was put down, and the last time */
  tries?: number;
  event?: string;
}

export interface NationLaws {
  level: Record<LawKey, LawLevel>;
  /** Year of the last change to each; missing where a law is as old as the nation */
  since: Partial<Record<LawKey, number>>;
  event?: Partial<Record<LawKey, string>>;
  /** Year these laws were first recorded */
  from: number;
  /** 0 to 1 */
  crime: number;
  movement?: ReformMovement;
  log: { key: LawKey; to: LawLevel; year: number; event?: string }[];
  /** What they did to the nation in the last step */
  fx?: { output: number; education: number; research: number };
}

export type HistoryCategory =
  | 'formation'
  | 'life'
  | 'ftl'
  | 'colonization'
  | 'diplomacy'
  | 'war'
  | 'catastrophe'
  | 'wonder'
  | 'schism'
  | 'dynasty'
  | 'politics'
  | 'culture'
  | 'population'
  | 'technology'
  | 'crisis'
  | 'wilds'
  | 'worlds'
  | 'trade'
  | 'economy';

export interface BattleRecord {
  /** Nation that opened the engagement (HistoryEvent.empireId is always the victor) */
  attackerId: string;
  result: 'sweep' | 'annex' | 'foothold' | 'repulse' | 'subjugation';
  systemsTaken: number;
  /** World, station, or system fought over */
  place: string;
  /** Fleet power on each side, the winner's first */
  forces?: [number, number];
  /** Days the place held out, if it was besieged */
  siegeDays?: number;
  /** Days of travel between the attackers and their nearest docks */
  supplyDays?: number;
  /** What happened on the worlds below, in the order the troops landed */
  ground?: GroundFight[];
  /** Ids of the notable people who led the winner and the loser */
  leaders?: [string | null, string | null];
}

export interface HistoryEvent {
  id: string;
  year: number;
  category: HistoryCategory;
  title: string;
  description: string;
  systemId?: string;
  empireId?: string;
  secondaryEmpireId?: string;
  quadrantId?: string;
  /** Present on battles; absent in saves made before battles were tracked */
  battle?: BattleRecord;
  /** War this event belongs to; absent in saves made before wars were tracked */
  warId?: string;
  /** Set on entries that stand for something that keeps happening to one nation */
  series?: { kind: string; count: number; until: number; amount: number };
  /** Set on what a person made happen */
  changed?: true;
  /** Why it happened, the most important reason first. Absent where nothing in particular led to it */
  causes?: Cause[];
}

export interface Cause {
  text: string;
  /** Id of the earlier event behind it, if one is on record */
  event?: string;
}

export interface FederationSnapshot {
  id: string;
  name: string;
  color: string;
  type: FederationType;
  leaderEmpireId: string;
  memberEmpireIds: string[];
}

export interface HistorySnapshot {
  year: number;
  /** systemId -> primary controlling empireId | null */
  systemOwners: Record<string, string | null>;
  /** systemId -> ordered empireIds present in shared/contested systems (2+ nations) */
  systemCoOwners?: Record<string, string[]>;
  /** empireId -> status */
  empireStatus: Record<string, EmpireStatus>;
  /** empireId -> capitalSystemId */
  empireCapitals: Record<string, string>;
  /** empireId -> federationId | null at this epoch */
  empireFederations?: Record<string, string | null>;
  /** empireId -> overlordId | null at this epoch */
  empireOverlords?: Record<string, string | null>;
  /** Active federations during this epoch */
  federations?: FederationSnapshot[];
  /** systemIds that had a battle in this epoch */
  battleSystemIds: string[];
  /** active trade corridors during this epoch */
  tradeRoutes?: TradeRoute[];
  /** active physical military fleets during this epoch */
  fleets?: MilitaryFleet[];
  /** empireId -> population in billions */
  empirePopulations?: Record<string, number>;
  activeEmpiresCount: number;
  colonizedSystemsCount: number;
}

/** A lane that leads off the edge of a map */
export interface MapExit {
  /** The last star on the map */
  systemId: string;
  /** What lies at the other end */
  name: string;
  x: number;
  y: number;
}

/** Set on a galaxy cut down to one of its regions for display; never stored */
export interface MapFocus {
  type: RegionTier;
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  whole: GalaxyData;
  outside: { x: number; y: number; z: number }[];
  exits: MapExit[];
  /** Nations to list: those here now, and the fallen ones that once were */
  nations: string[];
  /** Every nation that ever held land here */
  past: string[];
  /** Nations that have fallen everywhere, not just here */
  fallen: string[];
}

/** A way in and out of a map that shows only part of a galaxy */
export interface Gateway extends MapExit {
  id: string;
  /** What kind of place lies beyond, which decides what comes through */
  kind: GatewayKind;
  /** People, ships, and raiders that have come through so far */
  arrivals: number;
  /** The people who live beyond, once any of them have arrived */
  speciesId?: string;
}

export type GatewayKind = 'Trade League' | 'Old Empire' | 'War Zone' | 'Frontier';

export interface GalaxyData {
  focus?: MapFocus;
  /** Present on maps of a single quadrant or sector */
  gateways?: Gateway[];
  /** The galaxy that a map of a quadrant or sector is part of */
  parentName?: string;
  name: string;
  config: GalaxyConfig;
  radius: number;
  quadrants: Quadrant[];
  superSectors: SuperSector[];
  sectors: Sector[];
  subSectors: SubSector[];
  systems: StarSystem[];
  hyperlanes: Hyperlane[];
  /** Named hyperways, past and present; absent in older saves */
  majorRoutes?: MajorRoute[];
  tradeRoutes: TradeRoute[];
  fleets: MilitaryFleet[];
  /** Field armies, on worlds and aboard fleets. Absent in saves made before there were any */
  armies?: Army[];
  /** Named warships, past and present. Absent in saves made before there were any */
  warships?: Warship[];
  /** Embassies, pacts, disputes, and hostages, by pair of nations. Absent in older saves */
  dealings?: Dealing[];
  /** Secret operations, known or not */
  plots?: Plot[];
  /** Trading houses, open and closed */
  companies?: Company[];
  /** Crews that sail from pirate havens */
  bands?: PirateBand[];
  /** People living in one nation who came from another */
  communities?: Community[];
  tradeFleets: TradeFleet[];
  nebulae: Nebula[];
  species: Species[];
  empires: Empire[];
  federations: Federation[];
  events: HistoryEvent[];
  snapshots: HistorySnapshot[];
  /** The fields below are absent in saves made before the simulation tracked them */
  deepTime?: DeepTime;
  wars?: WarRecord[];
  faiths?: Faith[];
  figures?: Figure[];
  crises?: GalacticCrisis[];
  /** Families that hold or have held power */
  houses?: House[];
  /** Plants that peoples live on */
  crops?: Crop[];
  languages?: Language[];
  wilds?: WildRegion[];
  /** True once anything was changed by hand, so the settings no longer recreate it */
  edited?: boolean;
  /** Years simulated after generation, one entry for each time, because each starts from its own seed */
  advances?: number[];
  /** Set on a map whose history was changed: the map it came from, and where they part */
  branch?: { mapId: string; name: string; year: number; change: string };
  /** Set on copies made for players, with every secret taken out */
  playerCopy?: boolean;
  style?: MapStyleSettings;
  markers?: MapMarker[];
  /** Names the user gave to divisions of nations and to those who run them, by office */
  offices?: Record<string, { name?: string; holder?: string }>;
  travel?: TravelSettings;
  /** The game master's own material. Never part of a copy for players, apart from the journey itself */
  party?: Party;
  hooks?: SavedHook[];
  /** What the game master changed about people, by their key */
  cast?: Record<string, Partial<Persona>>;
  currentYear: number;
  cores: GalacticCore[];
  dustClouds: GalacticDustCloud[];
  formationFrames: FormationFrame[];
  gravityField: GravityFieldSample[];
}

/** The players' own ship, from a map that somebody made elsewhere. Lengths are in squares of its grid, as the picture lies. */
export interface PartyShip {
  id: string;
  name: string;
  w: number;
  h: number;
  /** The side of the picture that the bow points to: 0 top, 1 right, 2 bottom, 3 left */
  bow: 0 | 1 | 2 | 3;
  /** The picture itself, as a data address */
  picture: string;
  /** What is ship and what is background, as bits in base 64 */
  outline: string;
  /** Color of its plating */
  plate: string;
  walls: { kind: 'wall' | 'window' | 'door'; line: [number, number, number, number] }[];
  lights: { x: number; y: number; r: number; power: number; color: string }[];
}

/** Where the players are, and where they have been. */
export interface Party {
  name: string;
  systemId: string;
  /** Days since the campaign began */
  day: number;
  /** Speed relative to an ordinary ship */
  speed: number;
  /** Every star they passed, in the order they passed it */
  journey: string[];
  /** Stars that the game master showed them without a visit */
  charted: string[];
  /** The player view then shows only what they have seen */
  fog: boolean;
  ship?: PartyShip;
  log: { id: string; day: number; systemId: string; text: string }[];
}

export interface Persona {
  manner: string;
  goal: string;
  secret: string;
}

export interface SavedHook {
  id: string;
  title: string;
  text: string;
  twist: string;
  reward: string;
  systemId: string;
  state: 'open' | 'done';
}

export interface TravelSettings {
  /** Distance from the core to the rim, in light-years */
  radiusLy: number;
  /** Speed of an ordinary ship */
  lyPerDay: number;
  /** Time spent at each star on the way */
  hoursPerStop: number;
}

export type MarkerIcon = 'flag' | 'ruins' | 'anomaly' | 'danger' | 'treasure' | 'station' | 'party' | 'quest';

/** A pin the user placed on the map */
export interface MapMarker {
  id: string;
  x: number;
  y: number;
  /** Set while the marker is attached to a star, and then it moves with it */
  systemId: string | null;
  icon: MarkerIcon;
  name: string;
  notes: string;
  color: string;
  /** Left out of the player view and player exports */
  secret?: boolean;
}

export type MapStyleId = 'deep-space' | 'naval' | 'parchment' | 'hologram' | 'print';

export interface MapStyleSettings {
  preset: MapStyleId;
  /** Values that override the preset */
  custom?: {
    background?: string;
    backgroundEdge?: string;
    ink?: string;
    font?: string;
    labelColor?: string;
    labelHalo?: string;
    labelScale?: number;
    fill?: number;
    border?: number;
    emblems?: boolean;
  };
}

export interface LayerVisibility {
  galacticDust: boolean;
  nebulae: boolean;
  wilds: boolean;
  gravityVectors: boolean;
  quadrants: boolean;
  superSectors: boolean;
  sectors: boolean;
  subSectors: boolean;
  empires: boolean;
  starNationHalos: boolean;
  hyperlanes: boolean;
  tradeRoutes: boolean;
  militaryFleets: boolean;
  tradeFleets: boolean;
  stars: boolean;
  regionLabels: boolean;
  starLabels: boolean;
  battles: boolean;
  markers: boolean;
}

export type MapLens = 'divisions' | 'troops' | 'languages' | 'nature' | 'crops' | 'specialties' | 'factions' | 'species' | 'faith' | 'freedom' | 'population' | 'wealth' | 'prices' | 'technology' | 'distance' | 'resources' | 'danger';

export type MapMode = 'political' | 'unions' | 'hierarchy' | 'space' | 'regions' | MapLens;

export const MAP_MODE_LAYERS: Record<Exclude<MapMode, MapLens>, LayerVisibility> = {
  regions: {
    galacticDust: true,
    nebulae: false,
    wilds: false,
    gravityVectors: false,
    quadrants: false,
    superSectors: false,
    sectors: false,
    subSectors: false,
    empires: true,
    starNationHalos: false,
    hyperlanes: true,
    tradeRoutes: false,
    militaryFleets: false,
    tradeFleets: false,
    stars: true,
    regionLabels: true,
    starLabels: true,
    battles: false,
    markers: true,
  },
  political: {
    galacticDust: true,
    nebulae: true,
    wilds: true,
    gravityVectors: false,
    quadrants: false,
    superSectors: false,
    sectors: false,
    subSectors: false,
    empires: true,
    starNationHalos: false,
    hyperlanes: true,
    tradeRoutes: false,
    militaryFleets: true,
    tradeFleets: true,
    stars: true,
    regionLabels: true,
    starLabels: true,
    battles: false,
    markers: true,
  },
  unions: {
    galacticDust: true,
    nebulae: true,
    wilds: true,
    gravityVectors: false,
    quadrants: false,
    superSectors: false,
    sectors: false,
    subSectors: false,
    empires: true,
    starNationHalos: false,
    hyperlanes: true,
    tradeRoutes: false,
    militaryFleets: true,
    tradeFleets: true,
    stars: true,
    regionLabels: true,
    starLabels: true,
    battles: false,
    markers: true,
  },
  hierarchy: {
    galacticDust: true,
    nebulae: true,
    wilds: false,
    gravityVectors: false,
    quadrants: true,
    superSectors: true,
    sectors: true,
    subSectors: true,
    empires: false,
    starNationHalos: false,
    hyperlanes: false,
    tradeRoutes: false,
    militaryFleets: false,
    tradeFleets: false,
    stars: true,
    regionLabels: true,
    starLabels: true,
    battles: false,
    markers: true,
  },
  space: {
    galacticDust: true,
    nebulae: true,
    wilds: true,
    gravityVectors: true,
    quadrants: false,
    superSectors: false,
    sectors: false,
    subSectors: false,
    empires: false,
    starNationHalos: false,
    hyperlanes: true,
    tradeRoutes: false,
    militaryFleets: false,
    tradeFleets: false,
    stars: true,
    regionLabels: false,
    starLabels: false,
    battles: false,
    markers: true,
  },
};

export const DEFAULT_LAYERS: LayerVisibility = MAP_MODE_LAYERS.political;

export type EditorTool = 'select' | 'paint-empire' | 'hyperlane' | 'move' | 'add-system' | 'marker' | 'delete' | 'measure';

export type SelectionTarget =
  | { type: 'quadrant'; id: string }
  | { type: 'superSector'; id: string }
  | { type: 'sector'; id: string }
  | { type: 'subSector'; id: string }
  | { type: 'system'; id: string }
  | { type: 'empire'; id: string }
  | { type: 'federation'; id: string }
  | { type: 'fleet'; id: string }
  | { type: 'army'; id: string }
  | { type: 'tradeFleet'; id: string }
  | { type: 'core'; id: string }
  | { type: 'marker'; id: string }
  | null;
