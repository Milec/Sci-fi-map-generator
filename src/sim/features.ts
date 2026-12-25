import type {
  FactionKind, LifeKind, LifeState, LocalPowerKind, Moon, MoonUse, MysteryKind, PhenomenonKind, Planet, PlanetBiome, SpecialtyKind, WorldFeatureId,
} from '../types/galaxy';

import { PRNG } from './prng';
import { eachSpecialtyEffect } from './specialties';

/**
 * What can make one world unlike another. Everything here is data: what a thing is called, where it
 * is found, what it does for the people who live there, and how it looks from above.
 */

export interface WorldEffects {
  /** Shares added to what the world can yield */
  food: number;
  ore: number;
  energy: number;
  industry: number;
  /** Room for people, as a share */
  housing: number;
  /** Added to living standards */
  prosperity: number;
  /** Help to the research of the nation that holds the world */
  research: number;
  /** Calms the nation when positive, and stirs it up when negative */
  calm: number;
}
type Fx = Partial<WorldEffects>;

/** Things painted at one spot of the surface. */
export type MarkLook =
  | 'tree' | 'crystals' | 'crater' | 'volcano' | 'bones' | 'wreck' | 'monolith' | 'spires' | 'islands' | 'geysers' | 'mirror' | 'glass'
  | 'gate' | 'machine' | 'maze' | 'statue' | 'hole' | 'cyclone' | 'dunes' | 'reef' | 'glyphs' | 'bloom' | 'platforms' | 'cracks' | 'domes' | 'compound' | 'herd' | 'burn';
export type RGB = [number, number, number];

interface Look {
  /** Drawn at one place, `reach` degrees wide */
  mark?: MarkLook;
  hue?: RGB;
  reach?: number;
  at?: 'land' | 'sea' | 'high' | 'pole' | 'any';
  /** Color of plants and of water, where the world has its own */
  flora?: RGB;
  sea?: RGB;
  /** Haze over everything */
  haze?: [...RGB, number];
  /** What shines in the dark besides cities */
  shine?: 'flora' | 'sea' | 'poles';
  /** Changes to the shape of the world itself */
  shape?: 'locked' | 'ridge' | 'canyon' | 'bowl' | 'peak';
  /** Seen beside the planet from orbit */
  orbit?: 'ring' | 'elevator' | 'shards' | 'mirrors';
  clouds?: 'spiral' | 'thick' | 'hexagon';
}

export interface FeatureDef {
  name: string;
  note: string;
  on: PlanetBiome[];
  weight: number;
  fx: Fx;
  look: Look;
  /** The faction whose ideas do well there */
  lean?: FactionKind;
}

const DRY: PlanetBiome[] = ['Desert', 'Arid', 'Savanna'];
const GREEN: PlanetBiome[] = ['Savanna', 'Continental', 'Tropical', 'Gaia', 'Tundra', 'Alpine', 'Ocean'];
const WET: PlanetBiome[] = ['Ocean', 'Continental', 'Tropical', 'Gaia'];
const COLD: PlanetBiome[] = ['Arctic', 'Tundra', 'Alpine'];
const LIVING: PlanetBiome[] = [...DRY, ...WET, ...COLD, 'Relic'];
const ROCK: PlanetBiome[] = ['Barren', 'BarrenCold'];
const HARSH: PlanetBiome[] = [...ROCK, 'Molten', 'Toxic', 'Frozen', 'Shattered'];
const GIANT: PlanetBiome[] = ['GasGiant', 'IceGiant'];
const SOLID: PlanetBiome[] = [...LIVING, 'Tomb', ...HARSH];

const f = (name: string, note: string, on: PlanetBiome[], weight: number, fx: Fx, look: Look, lean?: FactionKind): FeatureDef => ({ name, note, on, weight, fx, look, lean });

export const FEATURES: Record<WorldFeatureId, FeatureDef> = {
  // ---- the shape of the world
  tidalLock: f('Tidally Locked', 'One side always faces the star. Everyone lives in the thin ring of twilight between fire and ice.', [...DRY, 'Continental', 'Tundra', 'Arctic'], 0.5, { housing: -0.3, energy: 0.35, food: -0.15 }, { shape: 'locked' }),
  worldRidge: f('The World-Wall', 'A mountain range runs around the whole equator, and the two halves of the world hardly know each other.', [...LIVING, ...ROCK, 'Frozen'], 0.5, { ore: 0.18, food: -0.06 }, { shape: 'ridge' }, 'Autonomists'),
  greatCanyon: f('The Great Rift', 'A canyon as deep as a sea and a quarter of the world long. Towns hang from its walls, out of the wind.', [...DRY, ...ROCK, 'Tomb'], 1, { ore: 0.16, housing: 0.05 }, { shape: 'canyon' }),
  worldCrater: f('The Bowl', 'Something nearly killed this world once. The hole it left has weather of its own.', [...DRY, ...COLD, ...ROCK, 'Frozen', 'Tomb'], 0.8, { ore: 0.22 }, { shape: 'bowl' }),
  skyMountain: f('Skypiercer', 'One mountain stands so high that its peak is in open space.', [...LIVING, ...ROCK, 'Molten'], 0.8, { energy: 0.1, research: 0.4 }, { shape: 'peak', mark: 'volcano', hue: [150, 132, 118], reach: 6, at: 'high' }, 'Faithful'),
  floatingLands: f('Floating Lands', 'Islands of magnetic stone drift a kilometer above the ground, forests and all.', LIVING, 0.5, { housing: 0.1, ore: 0.1, prosperity: 0.03 }, { mark: 'islands', hue: [98, 148, 84], reach: 6 }, 'Traders'),
  hollowWorld: f('Hollow World', 'Caverns the size of countries lie under the crust, warm and lit by glowing moss.', [...LIVING, ...ROCK, 'Frozen'], 0.6, { housing: 0.28, food: 0.06 }, { mark: 'hole', hue: [92, 214, 176], reach: 2.8 }),
  bottomlessSink: f('The Bottomless Sink', 'A round shaft that swallows a river. No line has ever reached the end of it.', [...GREEN], 0.8, { research: 0.3 }, { mark: 'hole', hue: [40, 90, 130], reach: 1.9 }),
  basaltColumns: f('The Field of Columns', 'Six-sided pillars of black stone, as tall as towers, stand in rows to the horizon.', [...LIVING, 'Molten', ...ROCK], 1, { industry: 0.08 }, { mark: 'spires', hue: [70, 72, 82], reach: 3.2 }),
  mirrorFlats: f('Mirror Flats', 'After rain a salt plain turns into a perfect mirror, and travelers lose track of which way is up.', DRY, 1, { energy: 0.16, prosperity: 0.02 }, { mark: 'mirror', hue: [214, 232, 240], reach: 4.2 }),
  singingDunes: f('Singing Dunes', 'The sand hums when the wind turns. Settlers set their clocks by it.', ['Desert', 'Arid'], 1.2, { calm: 0.5 }, { mark: 'dunes', hue: [232, 184, 108], reach: 5 }, 'Faithful'),
  petrifiedForest: f('The Stone Forest', 'A forest turned to agate millions of years ago, down to the last leaf.', [...DRY, 'Tomb', 'Tundra'], 0.9, { ore: 0.08, prosperity: 0.03 }, { mark: 'crystals', hue: [186, 124, 96], reach: 2.6 }),
  thousandFalls: f('The Thousand Falls', 'A continent ends at a cliff, and all of its rivers go over the edge together.', [...WET, 'Alpine'], 0.9, { energy: 0.2, prosperity: 0.03 }, { mark: 'geysers', hue: [214, 236, 248], reach: 2.6 }),
  geyserFields: f('Geyser Fields', 'Boiling water stands in columns over the plain, on a schedule nobody has fully worked out.', [...COLD, 'Continental', 'Frozen'], 1.1, { energy: 0.22 }, { mark: 'geysers', hue: [206, 226, 236], reach: 2.8 }),
  iceCanopy: f('The Under-Ice Sea', 'A living ocean lies beneath a roof of ice, fed by vents on the sea floor.', ['Arctic', 'Frozen'], 1.4, { food: 0.2, research: 0.4 }, { mark: 'cracks', hue: [64, 176, 206], reach: 7 }),
  fireRivers: f('Rivers of Fire', 'Lava has run in the same channels for so long that old maps name them like rivers.', ['Molten', 'Shattered'], 1.6, { energy: 0.24, ore: 0.1 }, { mark: 'cracks', hue: [255, 122, 36], reach: 9 }),
  diamondBeds: f('Diamond Beds', 'Pressure and time have paved the lowlands with diamond. It is worth less than it was.', [...ROCK, 'Molten', 'Frozen'], 1.2, { ore: 0.3 }, { mark: 'crystals', hue: [214, 238, 255], reach: 3 }),
  metalPlains: f('Iron Plains', 'Bare metal lies at the surface, rusted into bands of red and gold.', [...ROCK, 'Desert', 'Shattered', 'Toxic'], 1.2, { ore: 0.34 }, { mark: 'dunes', hue: [168, 76, 52], reach: 6 }),
  glassSea: f('The Glass Sea', 'A plain of fused sand, smooth enough to skate on. Nobody knows what was hot enough to make it.', [...DRY, 'Tomb', ...ROCK], 0.8, { energy: 0.14, research: 0.3 }, { mark: 'glass', hue: [96, 196, 168], reach: 4 }),
  acidGardens: f('Acid Gardens', 'Mineral terraces in yellow, green, and violet grow where acid springs run downhill.', ['Toxic', 'Molten'], 1.6, { ore: 0.18, research: 0.3 }, { mark: 'bloom', hue: [214, 236, 64], reach: 5 }),

  // ---- living things
  worldTree: f('The World-Tree', 'One tree, older than any people, whose crown shades a whole province. Its fruit feeds billions.', ['Continental', 'Tropical', 'Gaia', 'Savanna'], 0.8, { food: 0.35, calm: 0.4 }, { mark: 'tree', hue: [58, 136, 62], reach: 7 }, 'Faithful'),
  violetFlora: f('Violet Forests', 'Plants here catch a different part of the light, so every forest is purple.', GREEN, 1.1, { prosperity: 0.02 }, { flora: [116, 74, 158] }),
  crimsonFlora: f('Crimson Forests', 'Every leaf is red, and autumn has no meaning.', GREEN, 1.1, { food: 0.05 }, { flora: [164, 52, 48] }),
  blackFlora: f('Black Forests', 'The leaves waste no light at all. Noon under them is as dark as evening.', [...COLD, 'Continental', 'Tropical'], 0.8, { energy: 0.06, prosperity: -0.02 }, { flora: [38, 42, 52] }),
  goldenFlora: f('Golden Plains', 'Grass the color of brass covers the lowlands and sows itself.', ['Savanna', 'Continental', 'Arid', 'Gaia'], 1, { food: 0.16 }, { flora: [204, 164, 58] }),
  glowForests: f('Glowing Forests', 'After dark the forests light up in blue and green, and streets need no lamps.', ['Tropical', 'Continental', 'Gaia', 'Tundra'], 0.8, { energy: 0.06, prosperity: 0.04 }, { flora: [44, 124, 122], shine: 'flora' }),
  glowSeas: f('Seas of Light', 'The sea shines wherever something moves in it. Fleets have been found by their wakes.', WET, 0.9, { food: 0.08, prosperity: 0.02 }, { shine: 'sea' }),
  bloodSeas: f('Red Seas', 'Algae color every ocean a deep red. It tastes better than it looks.', [...WET, 'Tundra', 'Arctic'], 0.7, { food: 0.12 }, { sea: [132, 36, 42] }),
  milkSeas: f('White Seas', 'Chalk clouds the water from shore to shore. Fish here have given up on eyes.', [...WET, 'Arid'], 0.6, { industry: 0.08, food: -0.04 }, { sea: [168, 196, 200] }),
  emeraldSeas: f('Emerald Seas', 'Floating meadows turn the oceans green, and herds graze on them.', WET, 0.8, { food: 0.18 }, { sea: [30, 122, 84] }),
  fungalMind: f('The Listening Mold', 'A single fungus lives under every field. It seems to know when it is being talked about.', ['Tropical', 'Continental', 'Toxic', 'Tundra'], 0.5, { food: 0.1, research: 0.6, calm: -0.3 }, { mark: 'bloom', hue: [206, 156, 214], reach: 7 }),
  coralLabyrinth: f('The Coral Labyrinth', 'Reefs taller than cliffs, with whole towns inside them.', ['Ocean', 'Tropical', 'Continental'], 1, { food: 0.12, housing: 0.05 }, { mark: 'reef', hue: [244, 132, 120], reach: 4.6, at: 'sea' }),
  medicineJungle: f('The Healing Jungle', 'Half the medicines in the quadrant began as a leaf from this forest.', ['Tropical', 'Gaia'], 1.8, { prosperity: 0.06, research: 0.4 }, { mark: 'bloom', hue: [120, 214, 126], reach: 5 }),
  dreamPollen: f('The Dreaming Spring', 'For one month a year the pollen gives everyone the same dream. Parliament does not sit.', ['Continental', 'Tropical', 'Gaia', 'Savanna'], 0.8, { calm: 0.6, industry: -0.08 }, { mark: 'bloom', hue: [246, 176, 214], reach: 7 }, 'Doves'),
  titanBones: f('Bones of the Titan', 'A skeleton lies across the plain, ribs higher than any tower. Nothing that size could have lived here.', [...DRY, ...COLD, 'Tomb', ...ROCK], 0.8, { research: 0.5, prosperity: 0.02 }, { mark: 'bones', hue: [232, 222, 200], reach: 4.6 }),
  spiceSands: f('Amber Sands', 'A resin in the sand sharpens the mind, and is worth more than the planet it comes from.', ['Desert', 'Arid'], 0.7, { prosperity: 0.08, research: 0.4, calm: -0.5 }, { mark: 'dunes', hue: [226, 112, 40], reach: 6 }, 'Traders'),

  // ---- the sky
  eternalStorm: f('The Eternal Storm', 'One hurricane has never stopped since records began. Lightning farms follow it around.', [...WET, 'Tundra', 'Toxic'], 0.5, { energy: 0.24, housing: -0.05 }, { mark: 'cyclone', hue: [240, 244, 250], reach: 11, at: 'any', clouds: 'spiral' }),
  polarCrowns: f('Crowns of Light', 'Auroras stand over both poles, bright enough to read by.', [...COLD, 'Continental', 'Frozen', 'Ocean'], 1, { energy: 0.08, prosperity: 0.02 }, { shine: 'poles' }),
  mistWorld: f('World of Mist', 'The sky has cleared twice in living memory. People here know each other by voice.', [...WET, 'Tundra'], 0.7, { food: 0.06, energy: -0.12, calm: 0.3 }, { clouds: 'thick', haze: [214, 224, 230, 0.3] }),
  rustSkies: f('Rust Skies', 'Fine red dust hangs in the air and gets into everything.', ['Desert', 'Arid', ...ROCK], 0.9, { ore: 0.14, prosperity: -0.03 }, { haze: [190, 84, 44, 0.36] }),
  moonShards: f('The Broken Moon', 'A moon came apart here, and its pieces still cross the sky every night.', SOLID, 0.3, { ore: 0.18, prosperity: -0.01 }, { orbit: 'shards' }),
  polarHexagon: f('The Hexagon', 'A six-sided storm sits over the pole and has never lost its corners.', GIANT, 1.6, { energy: 0.14, research: 0.4 }, { mark: 'cyclone', hue: [224, 206, 178], reach: 13, at: 'pole', clouds: 'hexagon' }),
  heliumSeas: f('Helium Deeps', 'The deep cloud is rich in fuel, and skimmers queue for it.', GIANT, 2, { energy: 0.32 }, { haze: [250, 196, 96, 0.14] }),
  diamondRain: f('Diamond Rain', 'Far below the cloud tops it rains diamonds, and hulls that can catch them are expensive.', GIANT, 1.8, { ore: 0.4 }, { haze: [176, 224, 246, 0.16] }),
  cloudReefs: f('Cloud Reefs', 'Rafts of living bladders float in the upper air, each as large as a town.', GIANT, 1.4, { energy: 0.1, research: 0.6 }, { mark: 'reef', hue: [246, 160, 190], reach: 7, at: 'any' }),
  thunderBelt: f('The Thunder Belt', 'One band of cloud never stops flashing.', GIANT, 1.6, { energy: 0.26 }, { mark: 'cracks', hue: [214, 226, 255], reach: 12, at: 'any' }),

  // ---- left behind by someone
  orbitalRing: f('The Precursor Ring', 'A ring of dark metal circles the world. Parts of it still have air.', [...SOLID, 'Ecumenopolis'], 0.05, { industry: 0.18, research: 0.8, housing: 0.05 }, { orbit: 'ring' }, 'Technologists'),
  skyElevator: f('The Old Elevator', 'A cable rises from the equator into space. Whoever built it did not leave a manual, but it works.', [...LIVING, 'Tomb', 'Ecumenopolis'], 0.2, { industry: 0.14, prosperity: 0.04 }, { orbit: 'elevator', mark: 'gate', hue: [150, 216, 246], reach: 1.6 }, 'Traders'),
  sunMirrors: f('Sun Mirrors', 'Ancient mirrors hang in orbit and warm the coldest fields. A few of them point the wrong way.', [...COLD, 'Frozen'], 0.6, { food: 0.24, energy: 0.1 }, { orbit: 'mirrors' }),
  wreckField: f('The Wreck Field', 'A fleet came down here all at once, before there was anyone to see it.', SOLID, 0.35, { industry: 0.16, ore: 0.08 }, { mark: 'wreck', hue: [124, 126, 138], reach: 4.6 }, 'Hawks'),
  blackMonolith: f('The Black Monolith', 'A slab of nothing, nine kilometers high. Instruments insist that it is not there.', SOLID, 0.1, { research: 1, calm: -0.3 }, { mark: 'monolith', hue: [18, 18, 26], reach: 2.6 }, 'Faithful'),
  sleepingGate: f('The Sleeping Gate', 'An arch that leads nowhere. Birds will not fly through it.', SOLID, 0.1, { research: 0.8 }, { mark: 'gate', hue: [142, 122, 255], reach: 2.2 }, 'Technologists'),
  buriedMachine: f('The Buried Machine', 'Something enormous runs under the plain, and has not once broken down.', [...SOLID], 0.16, { energy: 0.24, research: 0.4 }, { mark: 'machine', hue: [84, 214, 232], reach: 5 }, 'Technologists'),
  faceMountains: f('The Watching Faces', 'Nine mountains were carved into faces. None of them belongs to a known species.', [...LIVING, 'Tomb', ...ROCK], 0.4, { prosperity: 0.03, calm: 0.2 }, { mark: 'statue', hue: [176, 160, 140], reach: 2.8, at: 'high' }, 'Faithful'),
  skyGlyphs: f('Glyphs for the Sky', 'Lines cut into the desert form figures that can only be read from orbit.', [...DRY, ...ROCK, 'Tomb', 'Tundra'], 0.8, { research: 0.5 }, { mark: 'glyphs', hue: [246, 232, 206], reach: 5 }),
  stoneMaze: f('The Maze', 'Walls forty meters high, over an area as large as a city. The way out changes.', [...LIVING, 'Tomb', ...ROCK], 0.4, { research: 0.4, prosperity: 0.02 }, { mark: 'maze', hue: [146, 128, 108], reach: 3 }),
  tombCity: f('The City of the Dead', 'A necropolis for a people nobody remembers. It has better roads than the living towns.', [...LIVING, 'Tomb'], 0.5, { calm: 0.3, ore: 0.05 }, { mark: 'maze', hue: [198, 192, 210], reach: 2.4 }, 'Traditionalists'),
  frozenArchive: f('The Frozen Archive', 'Shelves of ice hold a library that would take a thousand years to read.', [...COLD, 'Frozen', 'BarrenCold'], 0.7, { research: 1 }, { mark: 'domes', hue: [150, 214, 246], reach: 2.2 }, 'Technologists'),

  // ---- strange
  crystalSong: f('Singing Crystal Fields', 'The crystals ring at dawn. Work on them has taught physicists a great deal, and settlers who stay too long begin to hum.', [...LIVING, ...ROCK, 'Toxic'], 0.32, { research: 0.9, ore: 0.08, calm: -0.5 }, { mark: 'crystals', hue: [176, 126, 255], reach: 4.6 }),
  crystalLife: f('The Crystal Biosphere', 'The rocks here grow, compete, and die. Biologists and geologists both claim them.', [...ROCK, 'Toxic', 'Frozen', 'Tomb'], 0.4, { research: 0.8, ore: 0.1 }, { mark: 'crystals', hue: [94, 232, 214], reach: 7 }),
  slowTime: f('The Slow Valley', 'Clocks lose a minute a day in one valley. Rents there are very high.', LIVING, 0.4, { research: 0.9, prosperity: 0.02 }, { mark: 'mirror', hue: [196, 178, 255], reach: 2.6 }),
  whisperWinds: f('The Whispering Echo', 'Radios pick up voices between stations. Some of them answer.', SOLID, 0.32, { research: 0.5, calm: -0.5 }, { mark: 'spires', hue: [156, 148, 190], reach: 2.6 }, 'Faithful'),
  fallingUp: f('Lift Stone', 'A vein of ore weighs less than nothing. Miners tie it down.', [...ROCK, ...DRY, 'Alpine', 'Shattered'], 0.5, { industry: 0.18, ore: 0.1 }, { mark: 'islands', hue: [142, 126, 150], reach: 4 }),
  zeroPoint: f('Zero-Point Veins', 'Energy leaks out of the ground here and asks for nothing in return.', SOLID, 0.35, { energy: 0.36 }, { mark: 'cracks', hue: [96, 236, 255], reach: 5 }, 'Technologists'),
  coldFire: f('The Cold Fire', 'A flame the size of a town has burned for as long as anyone has looked. It is cool to the touch.', [...LIVING, ...ROCK, 'Tomb'], 0.4, { energy: 0.14, calm: 0.3 }, { mark: 'burn', hue: [112, 156, 255], reach: 2.2 }, 'Faithful'),
};
export const FEATURE_IDS = Object.keys(FEATURES) as WorldFeatureId[];

/** Labels that worlds carried before features did anything, and what each became. */
export const FEATURE_OF_LABEL: Record<string, WorldFeatureId> = {
  'Precursor Orbital Ring': 'orbitalRing', 'Subspace Echo': 'whisperWinds', 'Crystalline Biosphere': 'crystalLife', 'Ancient Wreckage Field': 'wreckField',
  'Tidal Lock Anomaly': 'tidalLock', 'Quantum Monolith': 'blackMonolith', 'Rich Zero-Point Veins': 'zeroPoint', 'Frozen Archive Vault': 'frozenArchive',
};

/** Only one of these can decide the color of the plants, the water, or the whole shape. */
export const clash = (a: WorldFeatureId, b: WorldFeatureId) => {
  const [x, y] = [FEATURES[a].look, FEATURES[b].look];
  return a === b || (['flora', 'sea', 'shape', 'orbit', 'haze', 'clouds'] as const).some((k) => x[k] && y[k]);
};

// ---------------------------------------------------------------- phenomena

export interface PhenomenonDef {
  name: string;
  what: string;
  on: PlanetBiome[];
  weight: number;
  /** How many years it lasts */
  years: [number, number];
  fx: Fx;
  /** Share of the people it kills each generation, at most */
  deadly: number;
  look: Look & { chill?: number; water?: number; wet?: number };
  /** What it leaves on the ground */
  scar?: ScarKind;
  begin: string[];
  end: string[];
  /** Never arises by itself */
  special?: boolean;
}
export type ScarKind = 'crater' | 'ash' | 'glass' | 'drowned';

/** In these texts, # is the world, and @ is whoever lives there. */
export const PHENOMENA: Record<PhenomenonKind, PhenomenonDef> = {
  supervolcano: {
    name: 'Supervolcano', what: 'Ash hides the sun, and crops fail far from the crater.', on: [...LIVING, 'Tomb'], weight: 0.9, years: [25, 75], deadly: 0.16, scar: 'ash',
    fx: { food: -0.35, energy: -0.12, ore: 0.1, prosperity: -0.1 }, look: { haze: [96, 88, 86, 0.36], mark: 'volcano', hue: [255, 116, 40], reach: 5, clouds: 'thick', chill: 7 },
    begin: ['The ground under # had been swelling for a decade. When it opened, the ash reached orbit.', 'A mountain on # that nobody had thought to call a volcano blew itself apart.'],
    end: ['The ash settled, and # saw its sun again. The new soil was the best anyone had farmed.', 'The last vent on # went quiet. Children had to be told what blue sky was.'],
  },
  iceAge: {
    name: 'Ice Age', what: 'Glaciers are moving toward the equator.', on: ['Continental', 'Ocean', 'Tundra', 'Arctic', 'Alpine', 'Savanna', 'Gaia'], weight: 0.9, years: [100, 225], deadly: 0.05,
    fx: { food: -0.24, housing: -0.12, energy: -0.05 }, look: { chill: 17 },
    begin: ['Snow fell on the harvest of # three years running, and then stayed.', 'The harbors of # froze one by one, the northern ones first. @ began to build indoors.'],
    end: ['The glaciers on # drew back and gave up two lost towns, perfectly kept.', 'Meltwater ran through every street on #, and @ held a festival in it.'],
  },
  greatDrought: {
    name: 'Great Drought', what: 'The rains have stopped, and the shorelines are shrinking.', on: ['Savanna', 'Continental', 'Arid', 'Desert', 'Tropical'], weight: 1.2, years: [25, 100], deadly: 0.08,
    fx: { food: -0.32, energy: 0.05, prosperity: -0.05 }, look: { water: 0.78, wet: -0.3 },
    begin: ['The rains missed # one year, and then forgot it altogether.', 'Wells on # were dug twice as deep and gave half as much.'],
    end: ['It rained on # for forty days. Nobody went inside.', 'Rivers came back to #, though not all of them to the same beds.'],
  },
  greatFlood: {
    name: 'Rising Seas', what: 'The coasts are under water, and the cities are moving uphill.', on: ['Ocean', 'Continental', 'Tropical', 'Tundra', 'Gaia'], weight: 0.9, years: [50, 150], deadly: 0.04, scar: 'drowned',
    fx: { housing: -0.18, food: -0.1, industry: -0.08 }, look: { water: 1.16, wet: 0.12 },
    begin: ['The sea on # took the harbors in one generation and the lower towns in the next.', 'Tide markers on # were moved uphill until @ ran out of hill.'],
    end: ['The sea withdrew from the old towns of #. Fishermen were not sure whom to give them back to.', 'Sea walls finally held on #, some way inland of where they had been planned.'],
  },
  sporeBloom: {
    name: 'Spore Bloom', what: 'Pink spores drift over the farmland, and everyone has a cough.', on: ['Tropical', 'Continental', 'Gaia', 'Ocean', 'Savanna'], weight: 1, years: [25, 75], deadly: 0.07,
    fx: { food: -0.14, industry: -0.1, research: 0.2 }, look: { flora: [214, 118, 166], mark: 'bloom', hue: [236, 142, 196], reach: 9 },
    begin: ['Something bloomed in the uplands of # and turned the wind pink.', 'Doctors on # blamed a new spore for the cough. By then the whole hemisphere had it.'],
    end: ['A hard winter ended the bloom on #. It left the fields richer than before.', 'The bloom on # collapsed as fast as it had come, and nobody was sure that they had been the ones to stop it.'],
  },
  centuryStorm: {
    name: 'Century Storm', what: 'One storm covers a quarter of the world and will not move.', on: [...WET, 'Tundra', 'Savanna'], weight: 1, years: [50, 125], deadly: 0.05,
    fx: { housing: -0.1, industry: -0.12, energy: 0.12 }, look: { mark: 'cyclone', hue: [226, 232, 242], reach: 22, at: 'any', clouds: 'spiral' },
    begin: ['A storm made landfall on # in spring. It was still there when the children born that week had children.', 'Weather crews on # stopped naming storms after this one, since it never ended.'],
    end: ['The storm over # broke up over the sea, and people came out to look at their shadows.', 'The great storm on # simply ran out of wind one evening.'],
  },
  desertStorm: {
    name: 'World Storm', what: 'Dust covers the whole planet, and landings are done by instrument.', on: ['Desert', 'Arid', ...ROCK], weight: 0.9, years: [25, 75], deadly: 0.05,
    fx: { energy: -0.28, food: -0.14 }, look: { haze: [206, 146, 86, 0.44], clouds: 'thick' },
    begin: ['Dust rose in the south of # and closed over the north within a week.', 'The stars went out over #, then the sun. @ lived by lamplight and swept.'],
    end: ['The dust came down on # and buried half the old roads. Nobody complained about digging.', 'Sunlight reached the ground on # again and showed what had been scoured away.'],
  },
  meteorRain: {
    name: 'Meteor Rain', what: 'Stones fall every night, and some of them are large.', on: SOLID, weight: 0.8, years: [25, 50], deadly: 0.14, scar: 'crater',
    fx: { ore: 0.22, industry: -0.12, prosperity: -0.06 }, look: { mark: 'crater', hue: [120, 96, 84], reach: 4.4 },
    begin: ['# passed through the trail of a broken comet, and the first large stone came down on a market day.', 'The sky over # had been full of shooting stars for a month before one of them did not burn up.'],
    end: ['The last of the stones fell on #. The crater became a lake, and then a resort.', 'The sky over # emptied. The mines opened in the new craters are still running.'],
  },
  quakes: {
    name: 'Age of Quakes', what: 'The ground is coming apart along old seams.', on: [...LIVING, 'Molten', 'Toxic'], weight: 0.9, years: [25, 100], deadly: 0.08,
    fx: { industry: -0.18, housing: -0.08, ore: 0.12 }, look: { mark: 'cracks', hue: [255, 118, 52], reach: 10 },
    begin: ['A fault that crosses half of # woke up, and did not go back to sleep.', 'The bells of # rang by themselves. @ learned to build low and leave the doors open.'],
    end: ['The ground under # went still. It took a generation to believe it.', 'The great fault on # locked again, two streets to the left of where it had been.'],
  },
  roguePlanet: {
    name: 'Passing Giant', what: 'A wandering world is crossing the system, and the tides are enormous.', on: LIVING, weight: 0.4, years: [25, 50], deadly: 0.1, scar: 'drowned',
    fx: { food: -0.16, energy: 0.2, industry: -0.1, calm: -0.6 }, look: { water: 1.12, mark: 'cracks', hue: [255, 150, 90], reach: 6 },
    begin: ['A dark world with no star of its own drifted past #, large enough to see by day. The seas stood up to meet it.', 'Astronomers on # found a new light in the sky, and then worked out how close it would come.'],
    end: ['The wanderer left the sky of # for good. The tides went back to normal, and the cults mostly did.', '# lost a moon\'s worth of sleep and two islands, and then the visitor was gone.'],
  },
  fieldFlip: {
    name: 'Failing Magnetic Field', what: 'Auroras reach the equator, machines misbehave, and people stay in the shade.', on: [...LIVING, 'Tomb'], weight: 0.8, years: [50, 100], deadly: 0.03,
    fx: { energy: -0.18, industry: -0.1, research: 0.3 }, look: { shine: 'poles' },
    begin: ['Compasses on # turned around in a single summer. The auroras that followed were beautiful, and burned.', 'The magnetic field of # faded, and @ discovered how much of the world had depended on it.'],
    end: ['The field of # came back upside down. Every compass had to be repainted.', 'Birds found their way across # again, which settled the question before the scientists did.'],
  },
  redTide: {
    name: 'Red Tide', what: 'The seas have turned, and nothing from them can be eaten.', on: WET, weight: 1, years: [25, 75], deadly: 0.06,
    fx: { food: -0.26 }, look: { sea: [146, 48, 38] },
    begin: ['The sea on # went red from the river mouths outward. The boats came back empty and then stopped going.', 'Nothing caught off # was safe to eat, and most of the coast had never eaten anything else.'],
    end: ['Clear water returned to #, and with it a great many gulls.', 'The red tide on # thinned out. @ kept the grain ships coming for another ten years, to be sure.'],
  },
  crystalPlague: {
    name: 'Crystal Plague', what: 'Crystals are growing over fields, walls, and anyone who sleeps outdoors.', on: [...LIVING], weight: 0.45, years: [25, 100], deadly: 0.18, scar: 'glass',
    fx: { food: -0.2, research: 0.6, ore: 0.14, calm: -0.8 }, look: { mark: 'crystals', hue: [126, 232, 236], reach: 10 },
    begin: ['A miner on # brought home a pretty stone. It had covered the house by morning.', 'Crystals spread through the orchards of # and rang when the wind blew. The people caught in them did not.'],
    end: ['It turned out that music shattered the crystals of #. @ played for eleven years.', 'The crystals on # stopped growing all at once, as if they had been told to.'],
  },
  goldenSummer: {
    name: 'Golden Summer', what: 'Every season is mild and every harvest is a record.', on: [...LIVING], weight: 1.3, years: [50, 150], deadly: 0,
    fx: { food: 0.3, prosperity: 0.08, calm: 0.4 }, look: { wet: 0.1, haze: [255, 226, 140, 0.08] },
    begin: ['The winters on # stopped coming. @ planted twice, then three times.', 'A gentle current turned toward the coasts of #, and the deserts behind them went green.'],
    end: ['Frost came back to #. Grandparents bored everyone with stories of three harvests a year.', 'The long summer on # ended in a week. @ had, for once, saved something.'],
  },
  singingSky: {
    name: 'Singing Sky', what: 'The upper air is humming, and people report sleeping very well.', on: [...LIVING, 'Ecumenopolis'], weight: 0.5, years: [25, 75], deadly: 0,
    fx: { research: 0.6, calm: 0.7, prosperity: 0.04 }, look: { shine: 'poles', haze: [150, 130, 246, 0.1] },
    begin: ['The sky over # began to hum one evening, in tune.', 'Nobody on # could find the source of the music. After a year, few people were still looking.'],
    end: ['The sky over # went silent. Several people admitted that they had been able to understand it.', 'The humming over # faded. An entire school of composers moved away.'],
  },
  vaultFever: {
    name: 'Vault Fever', what: 'A sickness from an opened vault is spreading, and no doctor has seen it before.', on: [], weight: 0, years: [25, 75], deadly: 0.24, special: true,
    fx: { industry: -0.24, prosperity: -0.12, calm: -1 }, look: { haze: [150, 170, 70, 0.14] },
    begin: [], end: ['The fever on # burned out. The vault was filled with concrete, and nobody has asked what else was in it.', 'Those who survived the fever on # turned out to have children who could not catch it.'],
  },
  oldMachines: {
    name: 'Woken Machines', what: 'Machines from under the ground are rebuilding the landscape for owners who are long dead.', on: [], weight: 0, years: [25, 100], deadly: 0.16, special: true,
    fx: { housing: -0.2, industry: -0.12, ore: 0.2, research: 0.5 }, look: { mark: 'machine', hue: [255, 96, 84], reach: 8 },
    begin: [], end: ['The machines on # finished whatever they had been building, and stood still. It appears to be a garden.', 'Someone on # found the word that turned the machines off. It is not said lightly.'],
  },
};
export const PHENOMENON_KINDS = Object.keys(PHENOMENA) as PhenomenonKind[];

// ---------------------------------------------------------------- local powers

export interface PowerDef {
  label: string;
  what: string;
  side: FactionKind;
  /** What it does to its world at full strength */
  fx: Fx;
  hue: RGB;
  chief: string[];
  /** $ is a family or place name */
  names: string[];
}
export const POWERS: Record<LocalPowerKind, PowerDef> = {
  crime: { label: 'Crime family', what: 'Takes a share of everything, and keeps its own kind of order', side: 'Traders', fx: { industry: -0.14, prosperity: -0.04, calm: -0.5 }, hue: [206, 62, 82], chief: ['Boss', 'Godmother', 'The Uncle'], names: ['The $ Family', 'The $ Syndicate', 'The Night Market of $', 'The Quiet Hand'] },
  union: { label: 'Workers\' union', what: 'Can stop every mine and factory on the planet, and has', side: 'Populists', fx: { industry: -0.08, prosperity: 0.07 }, hue: [238, 148, 52], chief: ['Speaker', 'Forewoman', 'Steward'], names: ['The $ Miners\' Union', 'The United Hands of $', 'Lodge 9', 'The $ Dockers'] },
  cult: { label: 'Cult', what: 'Promises answers to those who stop asking questions', side: 'Faithful', fx: { research: -0.6, calm: -0.7, food: 0.04 }, hue: [164, 108, 238], chief: ['Prophet', 'The Voice', 'First Listener'], names: ['The Children of $', 'The Open Eye', 'The $ Vigil', 'Those Who Wait'] },
  house: { label: 'Noble house', what: 'Owned the land before there was a government, and still does', side: 'Traditionalists', fx: { food: 0.1, prosperity: -0.04, calm: 0.2 }, hue: [226, 190, 84], chief: ['Matriarch', 'Patriarch', 'Heir'], names: ['House $', 'The $ Line', 'The Hundred Families', 'The $ Estate'] },
  natives: { label: 'First people', what: 'Were here before the settlers, and remember it', side: 'Autonomists', fx: { food: 0.06, ore: -0.08, calm: -0.3 }, hue: [96, 196, 140], chief: ['Elder', 'Rememberer', 'First Speaker'], names: ['The Council of the $', 'The First Hearths', 'The $ Elders', 'The Keepers of the Old Names'] },
  guild: { label: 'Merchant guild', what: 'Sets the prices, and owns the warehouses', side: 'Traders', fx: { industry: 0.1, prosperity: 0.02 }, hue: [84, 176, 236], chief: ['Guildmaster', 'Factor', 'Chair'], names: ['The $ Exchange', 'The Guild of the Golden Scale', 'The $ Combine', 'The Weighing House'] },
  militia: { label: 'Militia', what: 'Was formed to protect the frontier and never went home', side: 'Hawks', fx: { calm: -0.4, ore: 0.05, prosperity: -0.03 }, hue: [150, 158, 90], chief: ['Commander', 'Captain', 'Warden'], names: ['The $ Rifles', 'The Ridge Watch', 'The Free Company of $', 'The $ Volunteers'] },
  scholars: { label: 'Order of scholars', what: 'Teaches whoever comes, and answers to nobody', side: 'Technologists', fx: { research: 0.9, industry: -0.03 }, hue: [112, 226, 226], chief: ['Rector', 'Dean', 'Archivist'], names: ['The $ Academy', 'The Long Table', 'The Order of the $ Lamp', 'The Unfinished Library'] },
  hermits: { label: 'Contemplatives', what: 'Want to be left alone, in very large numbers', side: 'Doves', fx: { calm: 0.7, industry: -0.05 }, hue: [214, 214, 236], chief: ['Abbot', 'Eldest', 'Gatekeeper'], names: ['The Silent Houses', 'The Hermits of $', 'The $ Retreat', 'The Slow Walkers'] },
  smugglers: { label: 'Smugglers', what: 'Can get you anything, including off the planet', side: 'Autonomists', fx: { prosperity: 0.03, industry: -0.08, calm: -0.2 }, hue: [120, 132, 216], chief: ['Captain', 'Pilot', 'The Broker'], names: ['The $ Run', 'The Back Door', 'The Friends of $', 'The Unlit Fleet'] },
};
export const POWER_KINDS = Object.keys(POWERS) as LocalPowerKind[];

// ---------------------------------------------------------------- mysteries

export interface MysteryDef {
  name: string;
  /** What is known at first, and after each generation of study */
  steps: [string, string, string];
  mark: MarkLook;
  hue: RGB;
}
export const MYSTERIES: Record<MysteryKind, MysteryDef> = {
  vault: { name: 'The Sealed Vault', steps: ['A door in the rock, warm to the touch, with no handle.', 'Behind the first door is a second. Someone scratched a warning on the inside of the first.', 'The last door has a lock that needs three hands and a song.'], mark: 'monolith', hue: [142, 96, 220] },
  signal: { name: 'The Buried Signal', steps: ['Something underground repeats the same nine notes.', 'The notes are a countdown, and it is a long one.', 'The signal has begun to answer in the language of whoever asks.'], mark: 'spires', hue: [126, 224, 206] },
  ship: { name: 'The Ship Under the Hill', steps: ['A hill with a hatch in it.', 'The ship is older than the hill. The crew list has one name too many.', 'The engine room is clean, and someone has been sweeping it.'], mark: 'wreck', hue: [150, 156, 176] },
  door: { name: 'The Door in the Sea', steps: ['Divers report a door standing upright on the seabed.', 'The water on the far side of it is a different temperature.', 'A diver went through and came back older, asking what year it was.'], mark: 'gate', hue: [84, 160, 255] },
  sleeper: { name: 'The Sleeper', steps: ['There is a slow heartbeat under the ice, one beat every eleven days.', 'It is dreaming. Everyone within a hundred kilometers dreams it too.', 'The heartbeat is getting faster.'], mark: 'bones', hue: [206, 226, 236] },
  city: { name: 'The Empty City', steps: ['A city with the lamps lit, the tables laid, and nobody in it.', 'Food left on the tables is eaten by morning.', 'Every house has a nameplate. The names belong to people now living elsewhere.'], mark: 'maze', hue: [226, 212, 168] },
  map: { name: 'The Impossible Map', steps: ['A map of the galaxy cut into a cave floor, older than the planet\'s first animals.', 'The map is correct, except for one star that does not exist.', 'The borders on it are next century\'s.'], mark: 'glyphs', hue: [236, 214, 140] },
  garden: { name: 'The Walled Garden', steps: ['A garden grows in dead ground, inside a wall without a gate.', 'The plants come from four hundred different worlds.', 'One bed is empty, and freshly dug.'], mark: 'tree', hue: [88, 176, 116] },
};
export const MYSTERY_KINDS = Object.keys(MYSTERIES) as MysteryKind[];

// ---------------------------------------------------------------- native life

export interface LifeDef {
  /** Follows the name of the creature: "Vorun striders" */
  noun: string;
  what: string;
  on: PlanetBiome[];
  weight: number;
  wild: Fx;
  /** What may become of it, and how likely each is */
  fates: Partial<Record<LifeState, number>>;
  hue: RGB;
  at?: Look['at'];
}
export const LIFE: Record<LifeKind, LifeDef> = {
  herds: { noun: 'striders', what: 'Six-legged grazers that cross whole continents in herds of millions', on: ['Savanna', 'Continental', 'Tundra', 'Arid', 'Gaia'], weight: 2, wild: { food: 0.04 }, fates: { tamed: 5, extinct: 3, worshipped: 1, protected: 2 }, hue: [96, 66, 44] },
  predators: { noun: 'stalkers', what: 'Pack hunters that learned long ago to open doors', on: ['Savanna', 'Continental', 'Tropical', 'Tundra', 'Alpine', 'Gaia'], weight: 1.6, wild: { prosperity: -0.03, calm: -0.2 }, fates: { tamed: 1.5, extinct: 5, worshipped: 1.5, protected: 1 }, hue: [60, 44, 52] },
  forest: { noun: 'groves', what: 'Forests that move uphill in summer and do not like axes', on: ['Tropical', 'Continental', 'Gaia', 'Alpine', 'Tundra'], weight: 1.4, wild: { food: 0.05, industry: -0.06 }, fates: { tamed: 1.5, extinct: 2.5, worshipped: 4, protected: 2 }, hue: [34, 92, 70] },
  leviathans: { noun: 'leviathans', what: 'Creatures so large that charts mark them as islands', on: ['Ocean', 'Continental', 'Tropical', 'Arctic', 'Gaia'], weight: 1.5, wild: { food: -0.03, research: 0.2 }, fates: { tamed: 1, extinct: 3, worshipped: 3.5, protected: 2 }, hue: [22, 52, 84], at: 'sea' },
  swarms: { noun: 'locusts', what: 'Insects that strip a province every seventeen years', on: ['Savanna', 'Arid', 'Desert', 'Tropical', 'Continental'], weight: 1.2, wild: { food: -0.09 }, fates: { tamed: 1.2, extinct: 5, worshipped: 0.4, protected: 0.2 }, hue: [156, 140, 50] },
  flyers: { noun: 'skywhales', what: 'Gentle giants that never land', on: ['Alpine', 'Continental', 'Gaia', 'Tropical', 'Ocean', 'GasGiant'], weight: 1.2, wild: { prosperity: 0.02 }, fates: { tamed: 3, extinct: 2, worshipped: 2.5, protected: 3 }, hue: [226, 232, 244], at: 'any' },
  burrowers: { noun: 'sandwyrms', what: 'They can hear a footstep from three kilometers down', on: ['Desert', 'Arid', 'Tomb'], weight: 1.8, wild: { ore: -0.08, calm: -0.2 }, fates: { tamed: 1.5, extinct: 2, worshipped: 4, protected: 1 }, hue: [140, 92, 60] },
  mimics: { noun: 'mimics', what: 'Shy animals that copy any voice they hear', on: ['Tropical', 'Continental', 'Tundra', 'Ocean', 'Gaia'], weight: 1, wild: { calm: -0.2, research: 0.2 }, fates: { tamed: 4, extinct: 2, worshipped: 1, protected: 2 }, hue: [116, 90, 130] },
  icebeasts: { noun: 'icebacks', what: 'Shaggy giants with moss gardens growing on them', on: ['Arctic', 'Tundra', 'Alpine'], weight: 2, wild: { food: 0.03 }, fates: { tamed: 5, extinct: 2.5, worshipped: 1.5, protected: 2 }, hue: [206, 200, 190] },
};
export const LIFE_KINDS = Object.keys(LIFE) as LifeKind[];
const LIFE_FX: Record<LifeState, Fx> = {
  wild: {}, tamed: { food: 0.12, prosperity: 0.03 }, extinct: { prosperity: -0.02 }, worshipped: { calm: 0.6 }, protected: { prosperity: 0.04, research: 0.3 },
};
export const LIFE_STATE: Record<LifeState, string> = {
  wild: 'Wild', tamed: 'Tamed', extinct: 'Hunted to extinction', worshipped: 'Worshipped', protected: 'Protected',
};

// ---------------------------------------------------------------- moons

export const MOON_USES: Record<MoonUse, { label: string; name: string[]; what: string; fx: Fx; weight: number; hue: RGB; mark: MarkLook }> = {
  mine: { label: 'Mining colony', name: ['Pit', 'Diggings', 'Works'], what: 'Ore for the shipyards', fx: { ore: 0.08 }, weight: 3, hue: [222, 150, 84], mark: 'crater' },
  shipyard: { label: 'Shipyard', name: ['Yards', 'Slips', 'Docks'], what: 'Hulls are easier to lift from a small moon', fx: { industry: 0.08 }, weight: 2, hue: [140, 186, 226], mark: 'machine' },
  prison: { label: 'Prison', name: ['Hold', 'Rock', 'Silence'], what: 'Nobody has escaped, according to the governor', fx: { calm: 0.3, prosperity: -0.01 }, weight: 1.6, hue: [200, 96, 84], mark: 'compound' },
  monastery: { label: 'Monastery', name: ['Cloister', 'Hermitage', 'Bells'], what: 'Monks with an excellent view', fx: { calm: 0.4 }, weight: 1.3, hue: [226, 206, 140], mark: 'domes' },
  resort: { label: 'Resort', name: ['Baths', 'Terraces', 'Casino'], what: 'Low gravity, high prices', fx: { prosperity: 0.03 }, weight: 1.3, hue: [250, 160, 204], mark: 'domes' },
  observatory: { label: 'Observatory', name: ['Eye', 'Array', 'Mirror'], what: 'The far side is the quietest place in the system', fx: { research: 0.4 }, weight: 1.6, hue: [160, 220, 240], mark: 'domes' },
  freeport: { label: 'Free port', name: ['Landing', 'Exchange', 'Berth'], what: 'No customs officers have been able to find it on a map', fx: { prosperity: 0.02, calm: -0.1, industry: 0.03 }, weight: 1.2, hue: [240, 200, 96], mark: 'platforms' },
  hidden: { label: 'Hidden base', name: ['Shade', 'Dark', 'Nothing'], what: 'Officially there is nothing there', fx: { research: 0.2, calm: 0.1 }, weight: 0.8, hue: [120, 124, 150], mark: 'compound' },
};
export const MOON_USE_KINDS = Object.keys(MOON_USES) as MoonUse[];
/** Features small enough for a moon. */
export const MOON_FEATURES: WorldFeatureId[] = ['worldCrater', 'greatCanyon', 'diamondBeds', 'metalPlains', 'glassSea', 'wreckField', 'blackMonolith', 'sleepingGate', 'skyGlyphs', 'faceMountains', 'crystalSong', 'crystalLife', 'zeroPoint', 'worldRidge', 'titanBones', 'geyserFields', 'coldFire'];

// ---------------------------------------------------------------- the sum of it all

const NOTHING: WorldEffects = { food: 0, ore: 0, energy: 0, industry: 0, housing: 0, prosperity: 0, research: 0, calm: 0 };
const KEYS = Object.keys(NOTHING) as (keyof WorldEffects)[];

const CLAMPED = new Set<keyof WorldEffects>(['food', 'ore', 'energy', 'industry', 'housing']);
const clamped = (k: keyof WorldEffects, n: number) => (CLAMPED.has(k) ? Math.max(-0.6, Math.min(0.8, n)) : n);

/** Calls back with each thing that a world's character does, and how strongly. */
function eachEffect(p: Pick<Planet, 'character' | 'moons' | 'specialty'>, add: (fx: Fx, by: number) => void) {
  eachSpecialtyEffect(p, add);
  const c = p.character;
  if (!c) return;
  for (const id of c.features) if (FEATURES[id]) add(FEATURES[id].fx, 1);
  if (c.phenomenon) add(PHENOMENA[c.phenomenon.kind].fx, 1);
  if (c.powers) for (const w of c.powers) add(POWERS[w.kind].fx, w.strength / 100);
  if (c.life) add(lifeEffects(c.life.kind, c.life.state), 1);
  if (p.moons) for (const m of p.moons) if (m.use) add(MOON_USES[m.use].fx, 1);
}

/** Everything that a world's character does for it, added up. */
export function worldEffects(p: Pick<Planet, 'character' | 'moons' | 'specialty'>): WorldEffects {
  const sum = { ...NOTHING };
  eachEffect(p, (fx, by) => { for (const k in fx) sum[k as keyof WorldEffects] += fx[k as keyof WorldEffects]! * by; });
  for (const k of CLAMPED) sum[k] = clamped(k, sum[k]);
  return sum;
}

/** Only one of those sums, for the parts of the simulation that ask thousands of times. */
export function worldEffect(p: Pick<Planet, 'character' | 'moons' | 'specialty'>, key: keyof WorldEffects): number {
  let sum = 0;
  eachEffect(p, (fx, by) => { const n = fx[key]; if (n) sum += n * by; });
  return clamped(key, sum);
}

const WORDS: Record<keyof WorldEffects, string> = {
  food: 'food', ore: 'ore', energy: 'energy', industry: 'industry', housing: 'living space', prosperity: 'living standards', research: '', calm: '',
};
/** "+35% food, speeds up research" */
export function describeEffects(fx: Fx, by = 1): string {
  const parts = KEYS.flatMap((k) => {
    const n = (fx[k] ?? 0) * by;
    if (!n) return [];
    if (k === 'research') return [n > 0 ? 'speeds up its nation\'s research' : 'slows its nation\'s research'];
    if (k === 'calm') return [n > 0 ? 'calms its nation' : 'stirs unrest'];
    const pct = Math.round(n * 100);
    return pct ? [`${pct > 0 ? '+' : '−'}${Math.abs(pct)}% ${WORDS[k]}`] : [];
  });
  return parts.length ? parts.join(', ') : 'no lasting effect';
}
export const lifeEffects = (kind: LifeKind, state: LifeState): Fx => (state === 'wild' ? LIFE[kind].wild : LIFE_FX[state]);

/** Where the cable of a world's old elevator meets the ground, in degrees east. */
export const elevatorLon = (planetId: string): number => new PRNG(`${planetId}|elevator`).range(-170, 170);

/** A moon seen as a small world of its own, so that it can be mapped like any other. */
export function moonWorld(m: Moon, p: Planet): Planet {
  const biome: PlanetBiome = { Barren: 'Barren', Ice: 'Frozen', Volcanic: 'Molten', Oceanic: 'Ocean', Toxic: 'Toxic' }[m.biome] as PlanetBiome;
  return {
    ...p,
    id: m.id, name: m.name, biome, size: Math.max(3, m.radiusKm / 500), gravityG: Math.round(m.radiusKm / 140) / 100, moons: [], hasRings: false,
    temperatureK: { Barren: Math.min(400, p.temperatureK), Ice: 110, Volcanic: 620, Oceanic: 284, Toxic: 420 }[m.biome],
    hydrospherePct: { Barren: 0, Ice: 60, Volcanic: 0, Oceanic: 88, Toxic: 0 }[m.biome],
    atmosphere: m.biome === 'Toxic' ? 'Toxic' : m.biome === 'Oceanic' ? 'Breathable' : 'None',
    populationBillions: 0, nativeSpeciesId: null, techAge: 'None', biosphere: 'None', colonyEmpireId: null, anomaly: undefined, society: undefined, specialty: undefined, isHomeworld: false,
    placeNames: m.placeNames,
    character: { features: m.feature ? [m.feature] : [], annals: [], base: m.use && { use: m.use, name: m.useName ?? MOON_USES[m.use].label } },
  };
}

// ---------------------------------------------------------------- how it shows from above

/** A thing to be painted at one place of a world. */
export interface Mark {
  id: string;
  kind: 'wonder' | 'event' | 'scar' | 'mystery' | 'stronghold' | 'life' | 'outpost';
  name: string;
  note: string;
  look?: MarkLook;
  hue: RGB;
  reach: number;
  at: NonNullable<Look['at']>;
  weight: number;
  /** Shapes the land where it stands */
  shape?: 'bowl' | 'peak' | 'canyon' | 'ridge' | 'crater';
}
export interface Appearance {
  /** Degrees colder, a factor on how much is under water, and how much wetter the land is */
  chill: number;
  water: number;
  wet: number;
  locked: boolean;
  flora?: RGB;
  sea?: RGB;
  haze?: [...RGB, number];
  shine: { flora?: boolean; sea?: boolean; poles?: boolean; sky?: boolean };
  misty: boolean;
  orbit: (NonNullable<Look['orbit']> | 'docks')[];
  marks: Mark[];
  /** The task the whole world is given over to, and how far that shows */
  craft?: { kind: SpecialtyKind; depth: 1 | 2 | 3 };
}

/** Everything about the character of a world that can be seen on it. */
export function appearanceOf(p: Pick<Planet, 'character' | 'specialty'>): Appearance {
  const a: Appearance = { chill: 0, water: 1, wet: 0, locked: false, shine: {}, misty: false, orbit: [], marks: [] };
  if (p.specialty) {
    const { kind, depth } = p.specialty;
    a.craft = { kind, depth };
    if (kind === 'forge') a.haze = [112, 82, 64, 0.08 + depth * 0.06];
    if (kind === 'hive') a.haze = [150, 142, 138, 0.04 + depth * 0.03];
    if (kind === 'garden') a.wet += 0.06;
    if (kind === 'shipyard') a.orbit.push('docks');
    if (kind === 'reactor' && depth > 1) a.orbit.push('mirrors');
  }
  const c = p.character;
  if (!c) return a;
  const wear = (l: Look) => {
    if (l.shape === 'locked') a.locked = true;
    a.flora = l.flora ?? a.flora;
    a.sea = l.sea ?? a.sea;
    a.haze = l.haze ?? a.haze;
    if (l.shine) a.shine[l.shine] = true;
    if (l.clouds === 'thick') a.misty = true;
    if (l.orbit) a.orbit.push(l.orbit);
  };
  for (const id of c.features) {
    const d = FEATURES[id];
    if (!d) continue;
    wear(d.look);
    const shape = d.look.shape === 'locked' ? undefined : d.look.shape;
    if (d.look.mark || shape) a.marks.push({ id: `wonder-${id}`, kind: 'wonder', name: d.name, note: d.note, look: d.look.mark, hue: d.look.hue ?? [200, 200, 200], reach: d.look.reach ?? 3, at: d.look.at ?? 'land', weight: 88, shape });
  }
  for (const s of c.scars ?? []) {
    const [name, look, hue, reach, at] = ({
      crater: ['Impact Crater', undefined, [120, 100, 88], 5, 'land'], ash: ['Ash Fields', 'burn', [64, 60, 60], 6, 'land'],
      glass: ['Glass Waste', 'glass', [126, 226, 226], 4, 'land'], drowned: ['Drowned Towns', 'maze', [120, 160, 170], 2.4, 'sea'],
    } as const)[s.kind];
    a.marks.push({ id: `scar-${s.kind}`, kind: 'scar', name, note: `Left by the disaster that ended in Year ${s.year}`, look, hue: [...hue], reach, at, weight: 40, shape: s.kind === 'crater' ? 'crater' : undefined });
  }
  if (c.phenomenon) {
    const d = PHENOMENA[c.phenomenon.kind];
    const l = d.look;
    wear(l);
    if (c.phenomenon.kind === 'fieldFlip' || c.phenomenon.kind === 'singingSky') a.shine.sky = true;
    a.chill += l.chill ?? 0;
    a.water *= l.water ?? 1;
    a.wet += l.wet ?? 0;
    if (l.mark) a.marks.push({ id: `event-${c.phenomenon.kind}`, kind: 'event', name: d.name, note: `${d.what} Since Year ${c.phenomenon.since}.`, look: l.mark, hue: l.hue ?? [220, 220, 220], reach: l.reach ?? 5, at: l.at ?? 'land', weight: 95, shape: c.phenomenon.kind === 'meteorRain' ? 'crater' : undefined });
  }
  if (c.mystery) {
    const d = MYSTERIES[c.mystery.kind];
    a.marks.push({ id: `mystery-${c.mystery.kind}`, kind: 'mystery', name: d.name, note: c.mystery.answer ?? d.steps[Math.min(2, c.mystery.step)], look: d.mark, hue: d.hue, reach: 1.9, at: c.mystery.kind === 'door' ? 'sea' : c.mystery.kind === 'sleeper' ? 'pole' : 'land', weight: 72 });
  }
  if (c.life && c.life.state !== 'extinct') {
    const d = LIFE[c.life.kind];
    a.marks.push({ id: 'life', kind: 'life', name: c.life.name.replace(/(^|\s)\S/g, (x) => x.toUpperCase()), note: c.life.state === 'wild' ? d.what : LIFE_STATE[c.life.state], look: c.life.kind === 'forest' ? 'bloom' : 'herd', hue: d.hue, reach: c.life.state === 'wild' ? 5 : 3.6, at: d.at ?? 'land', weight: 36 });
  }
  for (const w of c.powers ?? []) {
    if (w.strength < 30) continue;
    a.marks.push({ id: `power-${w.kind}`, kind: 'stronghold', name: w.name, note: `Seat of ${w.chief}`, look: 'compound', hue: POWERS[w.kind].hue, reach: 0.8 + w.strength / 90, at: 'land', weight: 44 });
  }
  if (c.base) {
    const d = MOON_USES[c.base.use];
    a.marks.push({ id: 'base', kind: 'outpost', name: c.base.name, note: `${d.label}. ${d.what}.`, look: d.mark, hue: d.hue, reach: 5, at: 'land', weight: 110 });
  }
  return a;
}
