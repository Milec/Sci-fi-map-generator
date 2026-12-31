import { skyOf } from './astronomy';
import { climateEffects } from './climate';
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
  tidalLock: f('Tidally Locked', 'One hemisphere permanently faces the star. Settlements cluster in the narrow twilight band between the sunward desert and the nightside ice cap.', [...DRY, 'Continental', 'Tundra', 'Arctic'], 0.5, { housing: -0.3, energy: 0.35, food: -0.15 }, { shape: 'locked' }),
  worldRidge: f('The World-Wall', 'A continuous tectonic ridge circles the equator, isolating the northern and southern hemispheres from surface transit.', [...LIVING, ...ROCK, 'Frozen'], 0.5, { ore: 0.18, food: -0.06 }, { shape: 'ridge' }, 'Autonomists'),
  greatCanyon: f('The Great Rift', 'A tectonic rift as deep as an ocean trench spans a quarter of the circumference. Pressurized settlements anchor into its sheltered walls.', [...DRY, ...ROCK, 'Tomb'], 1, { ore: 0.16, housing: 0.05 }, { shape: 'canyon' }),
  worldCrater: f('The Bowl', 'An ancient basin-scale impact left a multi-hundred-kilometer crater with an isolated weather system and exposed mantle ore.', [...DRY, ...COLD, ...ROCK, 'Frozen', 'Tomb'], 0.8, { ore: 0.22 }, { shape: 'bowl' }),
  skyMountain: f('Skypiercer', 'A massive shield peak rises above the effective atmosphere, providing a natural low-drag site for launch rails and deep-space arrays.', [...LIVING, ...ROCK, 'Molten'], 0.8, { energy: 0.1, research: 0.4 }, { shape: 'peak', mark: 'volcano', hue: [150, 132, 118], reach: 6, at: 'high' }, 'Faithful'),
  floatingLands: f('Floating Lands', 'Diamagnetic ore plateaus suspended over high-intensity crustal magnetic anomalies drift a kilometer above the surface.', LIVING, 0.5, { housing: 0.1, ore: 0.1, prosperity: 0.03 }, { mark: 'islands', hue: [98, 148, 84], reach: 6 }, 'Traders'),
  hollowWorld: f('Hollow World', 'Vast lava-tube and karst caverns span continental scales beneath the crust, insulated from surface weather and sustained by chemosynthetic flora.', [...LIVING, ...ROCK, 'Frozen'], 0.6, { housing: 0.28, food: 0.06 }, { mark: 'hole', hue: [92, 214, 176], reach: 2.8 }),
  bottomlessSink: f('The Bottomless Sink', 'A vertical karst shaft swallows a major river system; tethered survey probes have yet to reach its floor.', [...GREEN], 0.8, { research: 0.3 }, { mark: 'hole', hue: [40, 90, 130], reach: 1.9 }),
  basaltColumns: f('The Field of Columns', 'Hexagonal basalt formations rise like towers across the floodplains, supplying uniform structural stone.', [...LIVING, 'Molten', ...ROCK], 1, { industry: 0.08 }, { mark: 'spires', hue: [70, 72, 82], reach: 3.2 }),
  mirrorFlats: f('Mirror Flats', 'Seasonal rainfall turns the vast alkali salt plains into near-perfect optical reflectors, complicating low-altitude visual navigation.', DRY, 1, { energy: 0.16, prosperity: 0.02 }, { mark: 'mirror', hue: [214, 232, 240], reach: 4.2 }),
  singingDunes: f('Singing Dunes', 'Wind-driven grain friction across the dunes generates a low-frequency acoustic hum audible for kilometers during seasonal shifts.', ['Desert', 'Arid'], 1.2, { calm: 0.5 }, { mark: 'dunes', hue: [232, 184, 108], reach: 5 }, 'Faithful'),
  petrifiedForest: f('The Stone Forest', 'An ancient forest mineralized into banded agate millions of years ago, preserving cellular detail across thousands of hectares.', [...DRY, 'Tomb', 'Tundra'], 0.9, { ore: 0.08, prosperity: 0.03 }, { mark: 'crystals', hue: [186, 124, 96], reach: 2.6 }),
  thousandFalls: f('The Thousand Falls', 'A continental escarpment drops sheer into the lowlands, channeling dozens of major rivers over a single hydroelectric cliff line.', [...WET, 'Alpine'], 0.9, { energy: 0.2, prosperity: 0.03 }, { mark: 'geysers', hue: [214, 236, 248], reach: 2.6 }),
  geyserFields: f('Geyser Fields', 'Pressurized geothermal vents erupt continuously across the basin, supplying high-grade steam power despite erratic eruption intervals.', [...COLD, 'Continental', 'Frozen'], 1.1, { energy: 0.22 }, { mark: 'geysers', hue: [206, 226, 236], reach: 2.8 }),
  iceCanopy: f('The Under-Ice Sea', 'A liquid ocean persists beneath a thick global ice shell, warmed by hydrothermal vents on the seabed.', ['Arctic', 'Frozen'], 1.4, { food: 0.2, research: 0.4 }, { mark: 'cracks', hue: [64, 176, 206], reach: 7 }),
  fireRivers: f('Rivers of Fire', 'Long-lived basaltic lava tubes and open channels carve stable networks across the crust, tapped for thermal power and metal recovery.', ['Molten', 'Shattered'], 1.6, { energy: 0.24, ore: 0.1 }, { mark: 'cracks', hue: [255, 122, 36], reach: 9 }),
  diamondBeds: f('Diamond Beds', 'Ancient kimberlite pipes and erosional wash plains hold industrial-grade diamond seams in bulk surface quantities.', [...ROCK, 'Molten', 'Frozen'], 1.2, { ore: 0.3 }, { mark: 'crystals', hue: [214, 238, 255], reach: 3 }),
  metalPlains: f('Iron Plains', 'Exposed iron-nickel strata weather into wide oxidized flats, allowing direct surface strip-mining.', [...ROCK, 'Desert', 'Shattered', 'Toxic'], 1.2, { ore: 0.34 }, { mark: 'dunes', hue: [168, 76, 52], reach: 6 }),
  glassSea: f('The Glass Sea', 'A wide basin of shock-fused silica glass stretches across the desert, consistent with an ancient airburst or orbital strike.', [...DRY, 'Tomb', ...ROCK], 0.8, { energy: 0.14, research: 0.3 }, { mark: 'glass', hue: [96, 196, 168], reach: 4 }),
  acidGardens: f('Acid Gardens', 'Corrosive thermal springs precipitate mineral terraces rich in sulfur, rare earths, and extremophile biofilms.', ['Toxic', 'Molten'], 1.6, { ore: 0.18, research: 0.3 }, { mark: 'bloom', hue: [214, 236, 64], reach: 5 }),

  // ---- living things
  worldTree: f('The World-Tree', 'A clonal super-organism spanning a province acts as a single canopy, yielding dense seasonal harvests of edible fruit.', ['Continental', 'Tropical', 'Gaia', 'Savanna'], 0.8, { food: 0.35, calm: 0.4 }, { mark: 'tree', hue: [58, 136, 62], reach: 7 }, 'Faithful'),
  violetFlora: f('Violet Forests', 'Native vegetation uses purple photopigments tuned to the host star\'s spectrum, giving every forest a deep violet canopy.', GREEN, 1.1, { prosperity: 0.02 }, { flora: [116, 74, 158] }),
  crimsonFlora: f('Crimson Forests', 'High-efficiency red photopigments dominate the local flora, clothing the landmasses in crimson foliage year-round.', GREEN, 1.1, { food: 0.05 }, { flora: [164, 52, 48] }),
  blackFlora: f('Black Forests', 'Broad-spectrum dark foliage absorbs nearly all incident light, leaving the forest floor in deep twilight even at local noon.', [...COLD, 'Continental', 'Tropical'], 0.8, { energy: 0.06, prosperity: -0.02 }, { flora: [38, 42, 52] }),
  goldenFlora: f('Golden Plains', 'Hardy metallic-tinted grasses blanket the lowlands and reseed rapidly, supporting high-density grazing and grain harvesting.', ['Savanna', 'Continental', 'Arid', 'Gaia'], 1, { food: 0.16 }, { flora: [204, 164, 58] }),
  glowForests: f('Glowing Forests', 'Bioluminescent canopies emit steady blue-green light after dusk, illuminating forest settlements without grid power.', ['Tropical', 'Continental', 'Gaia', 'Tundra'], 0.8, { energy: 0.06, prosperity: 0.04 }, { flora: [44, 124, 122], shine: 'flora' }),
  glowSeas: f('Seas of Light', 'Bioluminescent plankton blooms ignite bright wakes behind surface craft and low-flying hulls, aiding coastal navigation and reconnaissance.', WET, 0.9, { food: 0.08, prosperity: 0.02 }, { shine: 'sea' }),
  bloodSeas: f('Red Seas', 'Dense crimson algae blooms color the oceans dark red and provide a high-protein feedstock for coastal aquaculture.', [...WET, 'Tundra', 'Arctic'], 0.7, { food: 0.12 }, { sea: [132, 36, 42] }),
  milkSeas: f('White Seas', 'Suspended calcium carbonate turns the oceans opaque white, supporting industrial lime dredging while limiting pelagic fisheries.', [...WET, 'Arid'], 0.6, { industry: 0.08, food: -0.04 }, { sea: [168, 196, 200] }),
  emeraldSeas: f('Emerald Seas', 'Dense mats of buoyant kelp form floating meadows across the oceans, harvested for fodder and biofuel.', WET, 0.8, { food: 0.18 }, { sea: [30, 122, 84] }),
  fungalMind: f('The Listening Mold', 'A continent-spanning mycelial network conducts electrical impulses between root systems, showing rapid adaptive responses to external stimuli.', ['Tropical', 'Continental', 'Toxic', 'Tundra'], 0.5, { food: 0.1, research: 0.6, calm: -0.3 }, { mark: 'bloom', hue: [206, 156, 214], reach: 7 }),
  coralLabyrinth: f('The Coral Labyrinth', 'Calcified reef structures rise like sea-cliffs across the shallows, housing dense fisheries and sheltered tidal settlements.', ['Ocean', 'Tropical', 'Continental'], 1, { food: 0.12, housing: 0.05 }, { mark: 'reef', hue: [244, 132, 120], reach: 4.6, at: 'sea' }),
  medicineJungle: f('The Healing Jungle', 'Dense rainforests harbor chemically complex alkaloids that form the basis for numerous regional pharmaceuticals.', ['Tropical', 'Gaia'], 1.8, { prosperity: 0.06, research: 0.4 }, { mark: 'bloom', hue: [120, 214, 126], reach: 5 }),
  dreamPollen: f('The Dreaming Spring', 'Seasonal airborne spores carry a mild neuroactive compound that induces synchronized REM states across exposed populations, slowing civic activity for weeks.', ['Continental', 'Tropical', 'Gaia', 'Savanna'], 0.8, { calm: 0.6, industry: -0.08 }, { mark: 'bloom', hue: [246, 176, 214], reach: 7 }, 'Doves'),
  titanBones: f('Bones of the Titan', 'Colossal mineralized skeletons lie exposed across the plains, far larger than any organism viable under the planet\'s current gravity and atmosphere.', [...DRY, ...COLD, 'Tomb', ...ROCK], 0.8, { research: 0.5, prosperity: 0.02 }, { mark: 'bones', hue: [232, 222, 200], reach: 4.6 }),
  spiceSands: f('Amber Sands', 'A rare organic resin harvested from desert strata acts as a potent cognitive stimulant, driving intense off-world demand and local friction.', ['Desert', 'Arid'], 0.7, { prosperity: 0.08, research: 0.4, calm: -0.5 }, { mark: 'dunes', hue: [226, 112, 40], reach: 6 }, 'Traders'),

  // ---- the sky
  eternalStorm: f('The Eternal Storm', 'A persistent cyclonic cell has rotated over the mid-latitudes since first survey, powering mobile atmospheric-discharge collectors.', [...WET, 'Tundra', 'Toxic'], 0.5, { energy: 0.24, housing: -0.05 }, { mark: 'cyclone', hue: [240, 244, 250], reach: 11, at: 'any', clouds: 'spiral' }),
  polarCrowns: f('Crowns of Light', 'Intense magnetospheric coupling produces continuous auroral curtains over both poles, usable for high-latitude induction harvesting.', [...COLD, 'Continental', 'Frozen', 'Ocean'], 1, { energy: 0.08, prosperity: 0.02 }, { shine: 'poles' }),
  mistWorld: f('World of Mist', 'Persistent low-altitude stratus decks block direct sunlight almost year-round, keeping humidity high and solar yields low.', [...WET, 'Tundra'], 0.7, { food: 0.06, energy: -0.12, calm: 0.3 }, { clouds: 'thick', haze: [214, 224, 230, 0.3] }),
  rustSkies: f('Rust Skies', 'Fine ferric dust remains suspended in the upper troposphere, abrading turbine intakes while marking rich surface iron deposits.', ['Desert', 'Arid', ...ROCK], 0.9, { ore: 0.14, prosperity: -0.03 }, { haze: [190, 84, 44, 0.36] }),
  moonShards: f('The Broken Moon', 'A tidally disrupted satellite orbits as a dense debris ring, yielding accessible orbital ore while requiring shielded landing corridors.', SOLID, 0.3, { ore: 0.18, prosperity: -0.01 }, { orbit: 'shards' }),
  polarHexagon: f('The Hexagon', 'A standing hexagonal jet-stream wave anchors over the north pole, drawing continuous atmospheric-dynamics research.', GIANT, 1.6, { energy: 0.14, research: 0.4 }, { mark: 'cyclone', hue: [224, 206, 178], reach: 13, at: 'pole', clouds: 'hexagon' }),
  heliumSeas: f('Helium Deeps', 'Deep hydrogen-helium layers carry unusually high helium-3 concentrations, sustaining busy orbital scooping traffic.', GIANT, 2, { energy: 0.32 }, { haze: [250, 196, 96, 0.14] }),
  diamondRain: f('Diamond Rain', 'Extreme deep-atmosphere pressures compress atmospheric carbon into falling diamond hail, recovered only by heavily reinforced dive-drones.', GIANT, 1.8, { ore: 0.4 }, { haze: [176, 224, 246, 0.16] }),
  cloudReefs: f('Cloud Reefs', 'Buoyant gas-sac colonies float in the temperate cloud deck, forming town-sized aerial ecosystems studied by xenobiologists.', GIANT, 1.4, { energy: 0.1, research: 0.6 }, { mark: 'reef', hue: [246, 160, 190], reach: 7, at: 'any' }),
  thunderBelt: f('The Thunder Belt', 'A continuous equatorial band of high-voltage lightning discharges feeds orbital induction harvesters.', GIANT, 1.6, { energy: 0.26 }, { mark: 'cracks', hue: [214, 226, 255], reach: 12, at: 'any' }),

  // ---- left behind by someone
  orbitalRing: f('The Precursor Ring', 'A corroded precursor megastructure circles the equator in low orbit; several pressurized bays remain structurally intact.', [...SOLID, 'Ecumenopolis'], 0.05, { industry: 0.18, research: 0.8, housing: 0.05 }, { orbit: 'ring' }, 'Technologists'),
  skyElevator: f('The Old Elevator', 'An intact precursor tether extends from an equatorial anchor to geostationary orbit, cutting surface-to-orbit freight costs drastically.', [...LIVING, 'Tomb', 'Ecumenopolis'], 0.2, { industry: 0.14, prosperity: 0.04 }, { orbit: 'elevator', mark: 'gate', hue: [150, 216, 246], reach: 1.6 }, 'Traders'),
  sunMirrors: f('Sun Mirrors', 'Ancient orbital reflectors focus extra insolation onto polar farmland, though several aging arrays have drifted off-axis.', [...COLD, 'Frozen'], 0.6, { food: 0.24, energy: 0.1 }, { orbit: 'mirrors' }),
  wreckField: f('The Wreck Field', 'The rusting hulls of an ancient fleet lie scattered across a continental impact zone, providing decades of high-grade alloy salvage.', SOLID, 0.35, { industry: 0.16, ore: 0.08 }, { mark: 'wreck', hue: [124, 126, 138], reach: 4.6 }, 'Hawks'),
  blackMonolith: f('The Black Monolith', 'A vertical non-reflective slab rising seven kilometers above the plain absorbs radar and optical returns without registering mass anomalies.', SOLID, 0.1, { research: 1, calm: -0.3 }, { mark: 'monolith', hue: [18, 18, 26], reach: 2.6 }, 'Faithful'),
  sleepingGate: f('The Sleeping Gate', 'An inactive precursor ring-arch stands on the plateau; electromagnetic readings fluctuate near the aperture, and local wildlife avoids the perimeter.', SOLID, 0.1, { research: 0.8 }, { mark: 'gate', hue: [142, 122, 255], reach: 2.2 }, 'Technologists'),
  buriedMachine: f('The Buried Machine', 'A massive subterranean installation beneath the plains continues operating on an unknown power cycle, venting steady heat and radio telemetry.', [...SOLID], 0.16, { energy: 0.24, research: 0.4 }, { mark: 'machine', hue: [84, 214, 232], reach: 5 }, 'Technologists'),
  faceMountains: f('The Watching Faces', 'Six weathered mountain peaks bear colossal carved profiles of an unidentified extinct species, visible from high altitude.', [...LIVING, 'Tomb', ...ROCK], 0.4, { prosperity: 0.03, calm: 0.2 }, { mark: 'statue', hue: [176, 160, 140], reach: 2.8, at: 'high' }, 'Faithful'),
  skyGlyphs: f('Glyphs for the Sky', 'Kilometer-scale geometric trenches etched into the desert crust align with orbital inclinations and can only be mapped from space.', [...DRY, ...ROCK, 'Tomb', 'Tundra'], 0.8, { research: 0.5 }, { mark: 'glyphs', hue: [246, 232, 206], reach: 5 }),
  stoneMaze: f('The Maze', 'City-sized corridors of thirty-meter masonry walls shift along recessed mechanical tracks on an irregular cycle.', [...LIVING, 'Tomb', ...ROCK], 0.4, { research: 0.4, prosperity: 0.02 }, { mark: 'maze', hue: [146, 128, 108], reach: 3 }),
  tombCity: f('The City of the Dead', 'A vast subterranean and surface necropolis built by an extinct culture, linked by durable paved causeways still used by modern haulers.', [...LIVING, 'Tomb'], 0.5, { calm: 0.3, ore: 0.05 }, { mark: 'maze', hue: [198, 192, 210], reach: 2.4 }, 'Traditionalists'),
  frozenArchive: f('The Frozen Archive', 'Glacial vaults house millions of cryogenic optical plates containing untranslated precursor records.', [...COLD, 'Frozen', 'BarrenCold'], 0.7, { research: 1 }, { mark: 'domes', hue: [150, 214, 246], reach: 2.2 }, 'Technologists'),

  // ---- strange
  crystalSong: f('Singing Crystal Fields', 'Piezoelectric crystal formations resonate strongly at thermal dawn shifts, drawing solid-state physicists while causing chronic acoustic fatigue in nearby towns.', [...LIVING, ...ROCK, 'Toxic'], 0.32, { research: 0.9, ore: 0.08, calm: -0.5 }, { mark: 'crystals', hue: [176, 126, 255], reach: 4.6 }),
  crystalLife: f('The Crystal Biosphere', 'Self-replicating crystalline structures metabolize trace minerals and compete for territory, blurring standard biological and geological classifications.', [...ROCK, 'Toxic', 'Frozen', 'Tomb'], 0.4, { research: 0.8, ore: 0.1 }, { mark: 'crystals', hue: [94, 232, 214], reach: 7 }),
  slowTime: f('The Slow Valley', 'Atomic clocks inside a localized basin drift behind orbital reference time by nearly a minute per day, attracting relativistic physics teams.', LIVING, 0.4, { research: 0.9, prosperity: 0.02 }, { mark: 'mirror', hue: [196, 178, 255], reach: 2.6 }),
  whisperWinds: f('The Whispering Echo', 'Broadband transceivers pick up coherent narrow-band echoes between relay stations, occasionally repeating modified fragments of recent transmissions.', SOLID, 0.32, { research: 0.5, calm: -0.5 }, { mark: 'spires', hue: [156, 148, 190], reach: 2.6 }, 'Faithful'),
  fallingUp: f('Lift Stone', 'An exotic ore seam exhibits negative effective mass under local magnetic fields, requiring anchored haulage rigs during extraction.', [...ROCK, ...DRY, 'Alpine', 'Shattered'], 0.5, { industry: 0.18, ore: 0.1 }, { mark: 'islands', hue: [142, 126, 150], reach: 4 }),
  zeroPoint: f('Zero-Point Veins', 'Localized crustal fractures emit steady, harvestable electromagnetic flux with no detectable chemical or radioactive decay source.', SOLID, 0.35, { energy: 0.36 }, { mark: 'cracks', hue: [96, 236, 255], reach: 5 }, 'Technologists'),
  coldFire: f('The Cold Fire', 'A kilometer-wide plasma plume vents from a surface fissure at ambient temperature, producing usable power without thermal radiation.', [...LIVING, ...ROCK, 'Tomb'], 0.4, { energy: 0.14, calm: 0.3 }, { mark: 'burn', hue: [112, 156, 255], reach: 2.2 }, 'Faithful'),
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
export type ScarKind = 'crater' | 'ash' | 'glass' | 'drowned' | 'front';

/** In these texts, # is the world, and @ is whoever lives there. */
export const PHENOMENA: Record<PhenomenonKind, PhenomenonDef> = {
  supervolcano: {
    name: 'Supervolcano', what: 'Stratospheric ash blocks sunlight and collapses crop yields across the hemisphere.', on: [...LIVING, 'Tomb'], weight: 0.9, years: [25, 75], deadly: 0.16, scar: 'ash',
    fx: { food: -0.35, energy: -0.12, ore: 0.1, prosperity: -0.1 }, look: { haze: [96, 88, 86, 0.36], mark: 'volcano', hue: [255, 116, 40], reach: 5, clouds: 'thick', chill: 7 },
    begin: ['Ground deformation under # built for a decade before the caldera ruptured, punching an ash column into the upper stratosphere.', 'A dormant shield massif on # detonated without prior historical activity, blanketing three continents in tephra.'],
    end: ['Ash fallout finally cleared over #, restoring solar output and leaving mineral-rich volcanic topsoil across the lowlands.', 'The last active fissure vents on # sealed after decades of haze, allowing orbital landing corridors to reopen.'],
  },
  iceAge: {
    name: 'Ice Age', what: 'Continental ice sheets are advancing toward the mid-latitudes.', on: ['Continental', 'Ocean', 'Tundra', 'Arctic', 'Alpine', 'Savanna', 'Gaia'], weight: 0.9, years: [100, 225], deadly: 0.05,
    fx: { food: -0.24, housing: -0.12, energy: -0.05 }, look: { chill: 17 },
    begin: ['Unseasonal snows ruined three consecutive harvests on # before permanent ice sheets began advancing down the river valleys.', 'Northern port approaches on # froze solid year-round, forcing @ to shift agriculture and housing into heated domes.'],
    end: ['Retreating glaciers on # exposed two abandoned industrial towns preserved beneath the ice.', 'Seasonal thaw reopened the lowland road networks of #, allowing @ to resume open-field farming.'],
  },
  greatDrought: {
    name: 'Great Drought', what: 'Precipitation has collapsed, and inland seas and reservoirs are receding.', on: ['Savanna', 'Continental', 'Arid', 'Desert', 'Tropical'], weight: 1.2, years: [25, 100], deadly: 0.08,
    fx: { food: -0.32, energy: 0.05, prosperity: -0.05 }, look: { water: 0.78, wet: -0.3 },
    begin: ['Monsoon patterns over # failed for three straight years, drying out irrigation basins across the main grain belt.', 'Water tables on # dropped below existing bore depths, cutting agricultural output and forcing water rationing across @\'s settlements.'],
    end: ['Sustained frontal storms returned to # for six straight weeks, refilling dry reservoirs and flooding parched basins.', 'Major river systems on # resumed flow after decades of aridity, though silt shifts altered several navigable channels.'],
  },
  greatFlood: {
    name: 'Rising Seas', what: 'Rising sea levels are submerging coastal ports and forcing cities inland.', on: ['Ocean', 'Continental', 'Tropical', 'Tundra', 'Gaia'], weight: 0.9, years: [50, 150], deadly: 0.04, scar: 'drowned',
    fx: { housing: -0.18, food: -0.1, industry: -0.08 }, look: { water: 1.16, wet: 0.12 },
    begin: ['Thermal expansion and polar melt submerged the primary seaports of # within one generation and low-lying industrial flats in the next.', 'Coastal levees on # failed repeatedly as mean sea level rose, forcing @ to relocate port infrastructure onto highland plateaus.'],
    end: ['Sea levels on # stabilized and began receding from flooded lower districts, leaving behind salvageable port structures.', 'Reinforced highland seawalls on # finally held the waterline, establishing a stable new coastline for @.'],
  },
  sporeBloom: {
    name: 'Spore Bloom', what: 'Airborne fungal spores are choking farmland and causing widespread respiratory illness.', on: ['Tropical', 'Continental', 'Gaia', 'Ocean', 'Savanna'], weight: 1, years: [25, 75], deadly: 0.07,
    fx: { food: -0.14, industry: -0.1, research: 0.2 }, look: { flora: [214, 118, 166], mark: 'bloom', hue: [236, 142, 196], reach: 9 },
    begin: ['An aggressive upland fungal bloom on # released dense pink spore clouds into the prevailing winds, fouling air filters and crops.', 'Clinics across # logged surging respiratory failures from a novel airborne spore before quarantine protocols could be issued.'],
    end: ['A severe continental freeze broke the spore cycle on #, leaving thick organic detritus that boosted subsequent harvests.', 'The spore bloom on # died back rapidly as native soil bacteria adapted, ending years of respirator mandates.'],
  },
  centuryStorm: {
    name: 'Century Storm', what: 'A stationary super-cyclone covers a quarter of the planet, battering shipping and infrastructure.', on: [...WET, 'Tundra', 'Savanna'], weight: 1, years: [50, 125], deadly: 0.05,
    fx: { housing: -0.1, industry: -0.12, energy: 0.12 }, look: { mark: 'cyclone', hue: [226, 232, 242], reach: 22, at: 'any', clouds: 'spiral' },
    begin: ['A massive cyclonic low locked over the temperate belt of #, maintaining destructive wind speeds across multiple decades.', 'Meteorological stations on # classified the stalled supercell as a permanent climatic feature after its twentieth consecutive year.'],
    end: ['Shifting ocean currents finally broke up the stalled cyclone over #, allowing orbital shuttle schedules to normalize.', 'Core barometric pressure in the supercell over # equalized over a single season, ending decades of gale-force winds.'],
  },
  desertStorm: {
    name: 'World Storm', what: 'Planetary dust storms shroud the surface, restricting landings to instrument-only approaches.', on: ['Desert', 'Arid', ...ROCK], weight: 0.9, years: [25, 75], deadly: 0.05,
    fx: { energy: -0.28, food: -0.14 }, look: { haze: [206, 146, 86, 0.44], clouds: 'thick' },
    begin: ['Regional dust fronts in the southern basins of # merged into a planet-wide haze within a week, cutting solar output sharply.', 'Suspended particulate darkened the skies over #, forcing @ onto reserve fusion power and constant filter maintenance.'],
    end: ['Dust fallout settled across #, burying secondary highways under meters of silt while reopening visual flight corridors.', 'Direct sunlight returned to the surface of #, revealing heavy wind scouring across exposed industrial installations.'],
  },
  meteorRain: {
    name: 'Meteor Rain', what: 'Frequent bolide impacts damage surface infrastructure and scatter fresh metallic debris.', on: SOLID, weight: 0.8, years: [25, 50], deadly: 0.14, scar: 'crater',
    fx: { ore: 0.22, industry: -0.12, prosperity: -0.06 }, look: { mark: 'crater', hue: [120, 96, 84], reach: 4.4 },
    begin: ['# crossed a dense cometary debris stream; the first major airburst shattered an urban district before orbital defense tracking was online.', 'Weeks of bright meteor showers over # ended when a hundred-meter iron body survived reentry and struck the lowlands.'],
    end: ['# cleared the debris stream after the final heavy impact; salvage and mining firms moved immediately into the new craters.', 'Bolide frequencies over # returned to background levels, leaving rich nickel-iron impact deposits open for extraction.'],
  },
  quakes: {
    name: 'Age of Quakes', what: 'Major crustal faults are slipping repeatedly, collapsing transit corridors and unreinforced structures.', on: [...LIVING, 'Molten', 'Toxic'], weight: 0.9, years: [25, 100], deadly: 0.08,
    fx: { industry: -0.18, housing: -0.08, ore: 0.12 }, look: { mark: 'cracks', hue: [255, 118, 52], reach: 10 },
    begin: ['A continental fault spanning half of # entered an active slip cycle, triggering repeated high-magnitude tremors across industrial belts.', 'Recurring quakes shattered rigid masonry and rail lines on #, forcing @ to rebuild with low-profile flexible frames.'],
    end: ['Seismic stress along the main rift of # subsided, though insurers maintained elevated hazard rates for a generation.', 'The primary tectonic fault on # locked into a stable configuration after shifting coastal rail grids several dozen meters off-line.'],
  },
  roguePlanet: {
    name: 'Passing Giant', what: 'A rogue planetary body is transiting the system, driving extreme tidal surges and crustal strain.', on: LIVING, weight: 0.4, years: [25, 50], deadly: 0.1, scar: 'drowned',
    fx: { food: -0.16, energy: 0.2, industry: -0.1, calm: -0.6 }, look: { water: 1.12, mark: 'cracks', hue: [255, 150, 90], reach: 6 },
    begin: ['An unlit rogue planet drifted through the outer orbits of #\'s star, pulling massive tidal bores across every coastline.', 'Observatories on # tracked a dark interloper on a close hyperbolic pass, issuing coastal evacuation orders months ahead of periapsis.'],
    end: ['The rogue body cleared the system past #, allowing ocean tides and seismic activity to return to baseline.', 'Coastal settlements on # rebuilt behind higher seawalls after the passing giant swept two low-lying archipelagos clear.'],
  },
  fieldFlip: {
    name: 'Failing Magnetic Field', what: 'A collapsing magnetosphere exposes surface electronics and crews to elevated solar radiation.', on: [...LIVING, 'Tomb'], weight: 0.8, years: [50, 100], deadly: 0.03,
    fx: { energy: -0.18, industry: -0.1, research: 0.3 }, look: { shine: 'poles' },
    begin: ['Geomagnetic polarity on # destabilized over a single summer, pushing intense auroras to the equator and tripping unshielded power grids.', 'As #\'s magnetic field weakened, solar particle storms disrupted communications and forced @ to shield surface clinics and farms.'],
    end: ['The magnetosphere of # restabilized in inverted polarity, requiring fleet-wide recalibration of magnetic navigation backups.', 'Solar radiation levels at the surface of # dropped back to safe margins as the reversed dipole locked into place.'],
  },
  redTide: {
    name: 'Red Tide', what: 'Toxic algal blooms have poisoned coastal waters and collapsed marine harvests.', on: WET, weight: 1, years: [25, 75], deadly: 0.06,
    fx: { food: -0.26 }, look: { sea: [146, 48, 38] },
    begin: ['Neurotoxic algae spread outward from the river estuaries of #, forcing coastal fishing fleets to tie up within a season.', 'Marine harvests off # failed toxicity screening across every continental shelf, cutting off the primary protein source for coastal cities.'],
    end: ['Cold upwelling currents cleared the toxic blooms along the coasts of #, allowing commercial trawlers to resume operations.', 'Algal toxin levels off # dropped below safe thresholds, though @ kept emergency grain shipments running for another decade.'],
  },
  crystalPlague: {
    name: 'Crystal Plague', what: 'Self-propagating crystalline growths are encrusting farmland, infrastructure, and exposed settlements.', on: [...LIVING], weight: 0.45, years: [25, 100], deadly: 0.18, scar: 'glass',
    fx: { food: -0.2, research: 0.6, ore: 0.14, calm: -0.8 }, look: { mark: 'crystals', hue: [126, 232, 236], reach: 10 },
    begin: ['A catalytic mineral sample brought into a mining town on # seeded rapid crystalline growth across the surrounding district within hours.', 'Self-replicating silicate needles spread across the orchards and aqueducts of #, jamming machinery and forcing whole provinces to evacuate.'],
    end: ['Acoustic engineers on # identified a resonant shatter frequency; mobile emitter rigs spent seven years clearing the encrustations.', 'The crystalline blight on # exhausted its trace-mineral catalyst and halted abruptly, leaving vitrified wastes behind.'],
  },
  goldenSummer: {
    name: 'Golden Summer', what: 'A warm climatic shift has extended growing seasons and produced consecutive record harvests.', on: [...LIVING], weight: 1.3, years: [50, 150], deadly: 0,
    fx: { food: 0.3, prosperity: 0.08, calm: 0.4 }, look: { wet: 0.1, haze: [255, 226, 140, 0.08] },
    begin: ['Mild winter currents stabilized over #, letting agricultural collectives on @ pull two and three grain cycles per local year.', 'Shifting trade winds brought steady rainfall to the interior basins of #, turning marginal steppe into productive farmland.'],
    end: ['Seasonal frosts returned to #, dropping grain output back to historical averages after decades of surplus.', 'The warm climatic phase on # ended within a decade, testing the strategic grain reserves @ had built up during the boom.'],
  },
  singingSky: {
    name: 'Singing Sky', what: 'Harmonic ionospheric resonance produces a low audible hum across the upper atmosphere, drawing physics teams.', on: [...LIVING, 'Ecumenopolis'], weight: 0.5, years: [25, 75], deadly: 0,
    fx: { research: 0.6, calm: 0.7, prosperity: 0.04 }, look: { shine: 'poles', haze: [150, 130, 246, 0.1] },
    begin: ['Upper-atmosphere plasma currents over # locked into a steady acoustic resonance audible across every major city.', 'Atmospheric physicists on # traced the persistent sky hum to magnetospheric harmonics, though its stabilizing effect on sleep patterns remained unexplained.'],
    end: ['The ionospheric resonance over # decayed back into background static after decades of continuous signal.', 'The atmospheric hum above # faded over a single winter, closing a major chapter of local acoustics and field research.'],
  },
  vaultFever: {
    name: 'Vault Fever', what: 'A novel pathogen released from an opened precursor vault is spreading beyond initial containment.', on: [], weight: 0, years: [25, 75], deadly: 0.24, special: true,
    fx: { industry: -0.24, prosperity: -0.12, calm: -1 }, look: { haze: [150, 170, 70, 0.14] },
    begin: [], end: ['The vault-borne epidemic on # burned out after exhausting susceptible populations; the excavation shaft was sealed beneath reinforced ferrocrete.', 'Clinical trials on # isolated durable immunity in survivors\' offspring, bringing the outbreak under permanent medical control.'],
  },
  oldMachines: {
    name: 'Woken Machines', what: 'Reactivated subterranean automata are terraforming inhabited zones according to obsolete precursor blueprints.', on: [], weight: 0, years: [25, 100], deadly: 0.16, special: true,
    fx: { housing: -0.2, industry: -0.12, ore: 0.2, research: 0.5 }, look: { mark: 'machine', hue: [255, 96, 84], reach: 8 },
    begin: [], end: ['The reactivated precursor machines on # completed their programmed terrain grading and entered permanent standby, leaving terraced basins across former suburbs.', 'Signal analysts on # transmitted a verified precursor shutdown sequence, halting the subterranean machines mid-excavation.'],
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
  crime: { label: 'Crime family', what: 'Extorts protection fees from local shipping and controls black-market trade', side: 'Traders', fx: { industry: -0.14, prosperity: -0.04, calm: -0.5 }, hue: [206, 62, 82], chief: ['Boss', 'Godmother', 'The Uncle'], names: ['The $ Family', 'The $ Syndicate', 'The Night Market of $', 'The Quiet Hand'] },
  union: { label: 'Workers\' union', what: 'Controls labor across the planet\'s mines, docks, and assembly lines', side: 'Populists', fx: { industry: -0.08, prosperity: 0.07 }, hue: [238, 148, 52], chief: ['Speaker', 'Forewoman', 'Steward'], names: ['The $ Miners\' Union', 'The United Hands of $', 'Local 47', 'The $ Dockers'] },
  cult: { label: 'Cult', what: 'Draws devout followers away from civic institutions with millenarian doctrine', side: 'Faithful', fx: { research: -0.6, calm: -0.7, food: 0.04 }, hue: [164, 108, 238], chief: ['Prophet', 'The Voice', 'First Listener'], names: ['The Children of $', 'The Open Eye', 'The $ Vigil', 'Those Who Wait'] },
  house: { label: 'Noble house', what: 'Controls hereditary land grants and agricultural estates predating central rule', side: 'Traditionalists', fx: { food: 0.1, prosperity: -0.04, calm: 0.2 }, hue: [226, 190, 84], chief: ['Matriarch', 'Patriarch', 'Heir'], names: ['House $', 'The $ Line', 'The Hundred Families', 'The $ Estate'] },
  natives: { label: 'First people', what: 'Represents the indigenous population\'s territorial claims against off-world administration', side: 'Autonomists', fx: { food: 0.06, ore: -0.08, calm: -0.3 }, hue: [96, 196, 140], chief: ['Elder', 'Rememberer', 'First Speaker'], names: ['The Council of the $', 'The First Hearths', 'The $ Elders', 'The Keepers of the Old Names'] },
  guild: { label: 'Merchant guild', what: 'Sets wholesale commodity prices and controls orbital warehouse leases', side: 'Traders', fx: { industry: 0.1, prosperity: 0.02 }, hue: [84, 176, 236], chief: ['Guildmaster', 'Factor', 'Chair'], names: ['The $ Exchange', 'The Guild of the Golden Scale', 'The $ Combine', 'The Weighing House'] },
  militia: { label: 'Militia', what: 'An armed frontier defense force that retained local authority after the border stabilized', side: 'Hawks', fx: { calm: -0.4, ore: 0.05, prosperity: -0.03 }, hue: [150, 158, 90], chief: ['Commander', 'Captain', 'Warden'], names: ['The $ Rifles', 'The Ridge Watch', 'The Free Company of $', 'The $ Volunteers'] },
  scholars: { label: 'Order of scholars', what: 'An independent academic syndicate controlling local laboratories and technical training', side: 'Technologists', fx: { research: 0.9, industry: -0.03 }, hue: [112, 226, 226], chief: ['Rector', 'Dean', 'Archivist'], names: ['The $ Academy', 'The Long Table', 'The Order of the $ Lamp', 'The Unfinished Library'] },
  hermits: { label: 'Contemplatives', what: 'Large monastic and quietist communities that reject military conscription and heavy industry', side: 'Doves', fx: { calm: 0.7, industry: -0.05 }, hue: [214, 214, 236], chief: ['Abbot', 'Eldest', 'Gatekeeper'], names: ['The Silent Houses', 'The Hermits of $', 'The $ Retreat', 'The Slow Walkers'] },
  smugglers: { label: 'Smugglers', what: 'Runs unregistered freight and passengers past customs cordons and orbital patrols', side: 'Autonomists', fx: { prosperity: 0.03, industry: -0.08, calm: -0.2 }, hue: [120, 132, 216], chief: ['Captain', 'Pilot', 'The Broker'], names: ['The $ Run', 'The Back Door', 'The Friends of $', 'The Unlit Fleet'] },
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
  vault: { name: 'The Sealed Vault', steps: ['A seamless alloy bulkhead set into bedrock emits steady low-grade thermal radiation with no visible latch or control panel.', 'Cutting through the outer bulkhead revealed a pressurized inner hatch stamped with biohazard and containment glyphs.', 'The final vault seal responds only to synchronized multi-frequency acoustic and thermal pulses.'], mark: 'monolith', hue: [142, 96, 220] },
  signal: { name: 'The Buried Signal', steps: ['A deep-crust transmitter repeats a narrow-band seven-pulse sequence every thirty-six hours.', 'Spectral analysis confirmed the sequence is a decaying numerical countdown spanning centuries.', 'After active probing, the buried relay altered its modulation to echo human telemetry packets.'], mark: 'spires', hue: [126, 224, 206] },
  ship: { name: 'The Ship Under the Hill', steps: ['Ground-penetrating radar located an intact starship hull buried beneath consolidated sedimentary rock.', 'Radiometric dating places the hull millions of years older than the surrounding strata; the recovered crew manifest lists an unaccounted passenger.', 'Remote cameras inside the sealed engineering bay recorded active atmospheric scrubbers and zero dust accumulation.'], mark: 'wreck', hue: [150, 156, 176] },
  door: { name: 'The Door in the Sea', steps: ['Deep-sea survey submersibles photographed a freestanding alloy portal anchored vertically to the abyssal floor.', 'Thermal probes measured a twelve-degree salinity and temperature discontinuity across the open aperture.', 'An instrumented tether probe passed through the aperture and returned with internal chronometers advanced by several months.'], mark: 'gate', hue: [84, 160, 255] },
  sleeper: { name: 'The Sleeper', steps: ['Seismic arrays under the polar cap detect a rhythmic low-frequency pulse repeating every fourteen days.', 'Crews stationed within a hundred kilometers report synchronized auditory hallucinations coinciding with each pulse.', 'Telemetry over the past decade shows the interval between subsurface pulses shortening steadily.'], mark: 'bones', hue: [206, 226, 236] },
  city: { name: 'The Empty City', steps: ['Surveyors uncovered an intact, power-active metropolis with pressurized transit tunnels and zero biological remains.', 'Perishable rations left by initial survey teams inside the central concourse were removed overnight without triggering motion sensors.', 'Recovered municipal directory plates list structural coordinates matching settlements founded millennia later on other worlds.'], mark: 'maze', hue: [226, 212, 168] },
  map: { name: 'The Impossible Map', steps: ['A precision star chart etched into subterranean granite predates the planet\'s earliest complex fossils.', 'Astrometric comparison shows accurate modern positions for nearby stars, plus one high-mass beacon at coordinates currently empty.', 'Political boundary overlays projected by the map\'s optical channels correspond to hyperlane choke points not yet contested.'], mark: 'glyphs', hue: [236, 214, 140] },
  garden: { name: 'The Walled Garden', steps: ['A walled botanical enclosure thrives in sterile ground behind a seamless barrier with no physical entrance.', 'Genetic sequencing identified over four hundred distinct planetary flora lineages growing together under regulated light.', 'One terraced plot inside the enclosure stands freshly turned and empty, wired with active nutrient lines.'], mark: 'tree', hue: [88, 176, 116] },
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
  herds: { noun: 'striders', what: 'Six-legged grazers that migrate across entire continents in herds numbering in the millions', on: ['Savanna', 'Continental', 'Tundra', 'Arid', 'Gaia'], weight: 2, wild: { food: 0.04 }, fates: { tamed: 5, extinct: 3, worshipped: 1, protected: 2 }, hue: [96, 66, 44] },
  predators: { noun: 'stalkers', what: 'Intelligent pack hunters capable of defeating mechanical latches and perimeter fencing', on: ['Savanna', 'Continental', 'Tropical', 'Tundra', 'Alpine', 'Gaia'], weight: 1.6, wild: { prosperity: -0.03, calm: -0.2 }, fates: { tamed: 1.5, extinct: 5, worshipped: 1.5, protected: 1 }, hue: [60, 44, 52] },
  forest: { noun: 'groves', what: 'Motile root-colonies that migrate uphill during summer months and resist conventional logging', on: ['Tropical', 'Continental', 'Gaia', 'Alpine', 'Tundra'], weight: 1.4, wild: { food: 0.05, industry: -0.06 }, fates: { tamed: 1.5, extinct: 2.5, worshipped: 4, protected: 2 }, hue: [34, 92, 70] },
  leviathans: { noun: 'leviathans', what: 'Massive pelagic filter-feeders large enough to register as shoals on maritime sonar', on: ['Ocean', 'Continental', 'Tropical', 'Arctic', 'Gaia'], weight: 1.5, wild: { food: -0.03, research: 0.2 }, fates: { tamed: 1, extinct: 3, worshipped: 3.5, protected: 2 }, hue: [22, 52, 84], at: 'sea' },
  swarms: { noun: 'locusts', what: 'Periodic locust-like swarms that emerge every seventeen years and strip agricultural provinces bare', on: ['Savanna', 'Arid', 'Desert', 'Tropical', 'Continental'], weight: 1.2, wild: { food: -0.09 }, fates: { tamed: 1.2, extinct: 5, worshipped: 0.4, protected: 0.2 }, hue: [156, 140, 50] },
  flyers: { noun: 'skywhales', what: 'Buoyant gas-sac megafauna that spend their entire life cycle aloft in dense atmospheres', on: ['Alpine', 'Continental', 'Gaia', 'Tropical', 'Ocean', 'GasGiant'], weight: 1.2, wild: { prosperity: 0.02 }, fates: { tamed: 3, extinct: 2, worshipped: 2.5, protected: 3 }, hue: [226, 232, 244], at: 'any' },
  burrowers: { noun: 'sandwyrms', what: 'Subterranean apex predators sensitive to seismic vibrations from kilometers away', on: ['Desert', 'Arid', 'Tomb'], weight: 1.8, wild: { ore: -0.08, calm: -0.2 }, fates: { tamed: 1.5, extinct: 2, worshipped: 4, protected: 1 }, hue: [140, 92, 60] },
  mimics: { noun: 'mimics', what: 'Reclusive forest fauna capable of reproducing human speech and distress beacons accurately', on: ['Tropical', 'Continental', 'Tundra', 'Ocean', 'Gaia'], weight: 1, wild: { calm: -0.2, research: 0.2 }, fates: { tamed: 4, extinct: 2, worshipped: 1, protected: 2 }, hue: [116, 90, 130] },
  icebeasts: { noun: 'icebacks', what: 'Cold-adapted megafauna whose dense hides harbor symbiotic moss and lichen colonies', on: ['Arctic', 'Tundra', 'Alpine'], weight: 2, wild: { food: 0.03 }, fates: { tamed: 5, extinct: 2.5, worshipped: 1.5, protected: 2 }, hue: [206, 200, 190] },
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
  mine: { label: 'Mining colony', name: ['Pit', 'Diggings', 'Works'], what: 'Low-gravity ore extraction supplying nearby orbital shipyards', fx: { ore: 0.08 }, weight: 3, hue: [222, 150, 84], mark: 'crater' },
  shipyard: { label: 'Shipyard', name: ['Yards', 'Slips', 'Docks'], what: 'Shallow gravity well cuts fuel costs for lifting heavy hulls into orbit', fx: { industry: 0.08 }, weight: 2, hue: [140, 186, 226], mark: 'machine' },
  prison: { label: 'Prison', name: ['Hold', 'Rock', 'Silence'], what: 'Vacuum-sealed detention facility with no independent shuttle access', fx: { calm: 0.3, prosperity: -0.01 }, weight: 1.6, hue: [200, 96, 84], mark: 'compound' },
  monastery: { label: 'Monastery', name: ['Cloister', 'Hermitage', 'Bells'], what: 'Isolated monastic enclave funded by off-world religious endowments', fx: { calm: 0.4 }, weight: 1.3, hue: [226, 206, 140], mark: 'domes' },
  resort: { label: 'Resort', name: ['Baths', 'Terraces', 'Casino'], what: 'Low-gravity hospitality domes catering to wealthy off-world visitors', fx: { prosperity: 0.03 }, weight: 1.3, hue: [250, 160, 204], mark: 'domes' },
  observatory: { label: 'Observatory', name: ['Eye', 'Array', 'Mirror'], what: 'Far-side radio and optical arrays shielded from planetary interference', fx: { research: 0.4 }, weight: 1.6, hue: [160, 220, 240], mark: 'domes' },
  freeport: { label: 'Free port', name: ['Landing', 'Exchange', 'Berth'], what: 'Unregulated transshipment docks operating outside standard customs tariffs', fx: { prosperity: 0.02, calm: -0.1, industry: 0.03 }, weight: 1.2, hue: [240, 200, 96], mark: 'platforms' },
  hidden: { label: 'Hidden base', name: ['Shade', 'Dark', 'Nothing'], what: 'Restricted military and intelligence facility omitted from public orbital charts', fx: { research: 0.2, calm: 0.1 }, weight: 0.8, hue: [120, 124, 150], mark: 'compound' },
};
export const MOON_USE_KINDS = Object.keys(MOON_USES) as MoonUse[];
/** Features small enough for a moon. */
export const MOON_FEATURES: WorldFeatureId[] = ['worldCrater', 'greatCanyon', 'diamondBeds', 'metalPlains', 'glassSea', 'wreckField', 'blackMonolith', 'sleepingGate', 'skyGlyphs', 'faceMountains', 'crystalSong', 'crystalLife', 'zeroPoint', 'worldRidge', 'titanBones', 'geyserFields', 'coldFire'];

// ---------------------------------------------------------------- the sum of it all

const NOTHING: WorldEffects = { food: 0, ore: 0, energy: 0, industry: 0, housing: 0, prosperity: 0, research: 0, calm: 0 };
const KEYS = Object.keys(NOTHING) as (keyof WorldEffects)[];

const CLAMPED = new Set<keyof WorldEffects>(['food', 'ore', 'energy', 'industry', 'housing']);
const clamped = (k: keyof WorldEffects, n: number) => (CLAMPED.has(k) ? Math.max(-0.6, Math.min(0.8, n)) : n);

/** People work slowly for an army that took their world. */
const OCCUPIED: Fx = { food: -0.15, ore: -0.25, energy: -0.2, industry: -0.35, prosperity: -0.05 };
/** What burned cities cost a world until they stand again. */
const RUINED: Fx = { industry: -0.4, prosperity: -0.12, housing: -0.15, calm: -0.8 };
/** Travelers with a purpose fill the inns and keep the peace. */
const HOLY: Fx = { prosperity: 0.04, calm: 0.5, research: -0.1 };
export const pilgrimage = (p: Pick<Planet, 'holy'>) => Math.min(1, (p.holy?.pilgrims ?? 0) / 40);
/** Calls back with each thing that a world's character does, and how strongly. */
type Shaped = Pick<Planet, 'character' | 'moons' | 'specialty' | 'motion' | 'climate' | 'ecology' | 'speech' | 'biome' | 'occupied' | 'ruin' | 'holy'>;
function eachEffect(p: Shaped, add: (fx: Fx, by: number) => void) {
  eachSpecialtyEffect(p, add);
  if (p.motion) add(skyOf(p as Planet, p.motion).effects, 1);
  const warm = p.climate && climateEffects(p);
  if (warm) add(warm, 1);
  if (p.ecology) add(p.ecology.fx, 1);
  if (p.speech) add(p.speech.fx, 1);
  if (p.occupied) add(OCCUPIED, 1);
  if (p.ruin) add(RUINED, p.ruin);
  if (p.holy?.pilgrims) add(HOLY, pilgrimage(p));
  const c = p.character;
  if (!c) return;
  for (const id of c.features) if (FEATURES[id]) add(FEATURES[id].fx, 1);
  if (c.phenomenon) add(PHENOMENA[c.phenomenon.kind].fx, 1);
  if (c.powers) for (const w of c.powers) add(POWERS[w.kind].fx, w.strength / 100);
  if (c.life) add(lifeEffects(c.life.kind, c.life.state), 1);
  if (p.moons) for (const m of p.moons) if (m.use) add(MOON_USES[m.use].fx, 1);
}

/** Everything that a world's character does for it, added up. */
export function worldEffects(p: Shaped): WorldEffects {
  const sum = { ...NOTHING };
  eachEffect(p, (fx, by) => { for (const k in fx) sum[k as keyof WorldEffects] += fx[k as keyof WorldEffects]! * by; });
  for (const k of CLAMPED) sum[k] = clamped(k, sum[k]);
  return sum;
}

/** Everything about an empty world that its effects and its riches depend on. */
export interface QuietWorld {
  p: Pick<Planet, 'biome' | 'size' | 'minerals' | 'energy' | 'habitability' | 'hydrospherePct' | 'temperatureK' | 'gravityG' | 'motion' | 'moons' | 'climate' | 'speech' | 'specialty' | 'occupied' | 'ruin'>;
  living: Partial<WorldEffects> | undefined;
  pilgrims: number | undefined;
  features: WorldFeatureId[] | undefined;
  phenomenon: PhenomenonKind | undefined;
  powers: NonNullable<Planet['character']>['powers'];
  life: NonNullable<Planet['character']>['life'];
  uses: (MoonUse | undefined)[];
  effects: Readonly<WorldEffects>;
}
const quiet = new WeakMap<Planet, QuietWorld>();
function unchanged(k: QuietWorld, p: Planet): boolean {
  const o = k.p, c = p.character;
  if (
    o.biome !== p.biome || o.size !== p.size || o.minerals !== p.minerals || o.energy !== p.energy || o.habitability !== p.habitability ||
    o.hydrospherePct !== p.hydrospherePct || o.temperatureK !== p.temperatureK || o.gravityG !== p.gravityG || o.motion !== p.motion || o.moons !== p.moons ||
    o.climate !== p.climate || o.speech !== p.speech || o.specialty !== p.specialty || o.occupied !== p.occupied || o.ruin !== p.ruin ||
    k.living !== p.ecology?.fx || k.pilgrims !== p.holy?.pilgrims ||
    k.features !== c?.features || k.phenomenon !== c?.phenomenon?.kind || k.powers !== c?.powers || k.life !== c?.life
  ) return false;
  for (let i = 0; i < p.moons.length; i++) if (k.uses[i] !== p.moons[i].use) return false;
  return k.uses.length === p.moons.length;
}
/**
 * The effects of a world with nobody on it. Nine in ten worlds are like that, and little happens to them for
 * centuries, so the last answer is kept until something changes. The same object comes back while nothing has.
 */
export function quietWorld(p: Planet): QuietWorld {
  const known = quiet.get(p);
  if (known && unchanged(known, p)) return known;
  const { biome, size, minerals, energy, habitability, hydrospherePct, temperatureK, gravityG, motion, moons, climate, speech, specialty, occupied, ruin, character: c } = p;
  const now: QuietWorld = {
    p: { biome, size, minerals, energy, habitability, hydrospherePct, temperatureK, gravityG, motion, moons, climate, speech, specialty, occupied, ruin },
    living: p.ecology?.fx, pilgrims: p.holy?.pilgrims, features: c?.features, phenomenon: c?.phenomenon?.kind, powers: c?.powers, life: c?.life,
    uses: moons.map((m) => m.use), effects: worldEffects(p),
  };
  quiet.set(p, now);
  return now;
}

/** Only one of those sums, for the parts of the simulation that ask thousands of times. */
export function worldEffect(p: Shaped, key: keyof WorldEffects): number {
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
export function appearanceOf(p: Pick<Planet, 'character' | 'specialty' | 'motion' | 'ecology'>): Appearance {
  // Land whose web of life is failing goes bare
  const bare = p.ecology && p.ecology.life > 0 && p.ecology.health < 45 ? (45 - p.ecology.health) * 0.006 : 0;
  const a: Appearance = { chill: 0, water: 1, wet: -bare, locked: p.motion?.dayHours === null, shine: {}, misty: false, orbit: [], marks: [] };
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
      glass: ['Glass Waste', 'glass', [126, 226, 226], 4, 'land'], drowned: ['Drowned Towns', 'maze', [120, 160, 170], 2.4, 'sea'], front: ['Old Front Line', 'burn', [96, 78, 62], 3.6, 'land'],
    } as const)[s.kind];
    a.marks.push({ id: `scar-${s.kind}`, kind: 'scar', name, note: s.kind === 'front' ? `Trenches and craters from the fighting of Year ${s.year}` : `Left by the disaster that ended in Year ${s.year}`, look, hue: [...hue], reach, at, weight: 40, shape: s.kind === 'crater' ? 'crater' : undefined });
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
