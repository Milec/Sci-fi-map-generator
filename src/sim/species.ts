import type { Archetype, CultureId, CustomSpecies, Ethic, GalaxyConfig, Niche, PlanetBiome, SkinPattern, Species, SpeciesLook, SpeciesTrait } from '../types/galaxy';
import { CULTURE_IDS, CULTURES } from './cultures';
import { biomeLabel, withArticle } from './narrative';
import { hashString, PRNG } from './prng';
import { pickTongue, speak, tongueOf, TONGUE_STYLES } from './tongue';

/** Bodies, origins, and climates of species, and the rules for designing one by hand. */

/** Every kind of body. Humans arise at most once in a galaxy, so they are not drawn at random like the others. */
export const ALIENS: Archetype[] = ['Humanoid', 'Avian', 'Reptilian', 'Molluscoid', 'Fungoid', 'Lithoid', 'Machine', 'Insectoid'];
export const ARCHETYPES: Archetype[] = ['Human', ...ALIENS];

export const TRAITS: SpeciesTrait[] = [
  'Adaptive', 'Industrious', 'Intelligent', 'Nomadic', 'Resilient',
  'Voidborn', 'Psionic', 'Cybernetic', 'Hive-Minded', 'Long-Lived',
];

export const ETHIC_PAIRS: [Ethic, Ethic][] = [
  ['Militarist', 'Pacifist'],
  ['Materialist', 'Spiritualist'],
  ['Egalitarian', 'Authoritarian'],
  ['Xenophile', 'Xenophobe'],
];

/** What each archetype may carry on its head. Portraits draw them by position. */
export const HEAD_FEATURES: Record<Archetype, string[]> = {
  Human: ['Varied hair', 'Long hair', 'Cropped hair', 'Shaved heads'],
  Humanoid: ['Hair', 'Brow ridges', 'Horns', 'Bare scalp'],
  Avian: ['Swept crest', 'Fan crest', 'Smooth head', 'Horned brow'],
  Reptilian: ['Neck frill', 'Spines', 'Horns', 'Smooth scales'],
  Molluscoid: ['Mantle', 'Spiral shell', 'Fronds', 'Stalked eyes'],
  Fungoid: ['Broad cap', 'Shelf growths', 'Tall cap', 'Hanging veil'],
  Lithoid: ['Crystal crown', 'Layered plates', 'Split boulder', 'Mineral veins'],
  Machine: ['Sensor mast', 'Twin antennae', 'Armored dome', 'Open frame'],
  Insectoid: ['Long antennae', 'Head horn', 'Feathered antennae', 'Domed carapace'],
};

export const PATTERNS: Record<SkinPattern, string> = { plain: 'Plain', spots: 'Spots', stripes: 'Stripes', mask: 'Face mask', mottled: 'Mottled', glow: 'Bioluminescent' };

type Climate = 'dry' | 'wet' | 'cold';
export const CLIMATES: Partial<Record<PlanetBiome, Climate>> = {
  Desert: 'dry', Arid: 'dry', Savanna: 'dry', Ocean: 'wet', Continental: 'wet', Tropical: 'wet', Arctic: 'cold', Alpine: 'cold', Tundra: 'cold',
};

interface NicheDef {
  label: string;
  /** Finishes "They evolved as …" */
  was: string;
  /** What that life made of them */
  legacy: string;
  fits: Archetype[];
  ethics: Partial<Record<Ethic, number>>;
  traits: Partial<Record<SpeciesTrait, number>>;
}

export const NICHES: Record<Niche, NicheDef> = {
  hunter: {
    label: 'Pack hunters', was: 'cooperative pursuit predators', legacy: 'Group hunts depended on signals and a clear chain of command, and early settlements were organized the same way.',
    fits: ['Humanoid', 'Reptilian', 'Avian', 'Insectoid', 'Human'], ethics: { Militarist: 3, Authoritarian: 1.6 }, traits: { Nomadic: 1.8, Adaptive: 1.4 },
  },
  ambusher: {
    label: 'Ambush predators', was: 'solitary ambush predators', legacy: 'Adults held private territories, so cities came late and began as neutral ground for trade.',
    fits: ['Reptilian', 'Molluscoid', 'Insectoid'], ethics: { Militarist: 1.8, Xenophobe: 2 }, traits: { Resilient: 1.8, 'Long-Lived': 1.4 },
  },
  grazer: {
    label: 'Herd grazers', was: 'migratory herd grazers', legacy: 'Survival depended on the herd staying together, and decisions are still made in large assemblies.',
    fits: ['Humanoid', 'Avian', 'Lithoid'], ethics: { Pacifist: 2.8, Egalitarian: 1.6, Xenophobe: 1.3 }, traits: { Nomadic: 2.4, Resilient: 1.3 },
  },
  forager: {
    label: 'Foragers', was: 'omnivorous foragers', legacy: 'A varied diet across changing ground rewarded memory and trade in knowledge.',
    fits: ['Humanoid', 'Avian', 'Molluscoid', 'Reptilian', 'Human'], ethics: { Xenophile: 2, Egalitarian: 1.6 }, traits: { Adaptive: 2.4, Intelligent: 1.6 },
  },
  scavenger: {
    label: 'Scavengers', was: 'scavengers that followed larger animals', legacy: 'They learned to use what others had left behind, from carcasses to tools.',
    fits: ['Avian', 'Insectoid', 'Humanoid', 'Human'], ethics: { Materialist: 2.6, Xenophile: 1.3 }, traits: { Adaptive: 1.8, Industrious: 1.6 },
  },
  burrower: {
    label: 'Burrowers', was: 'burrowing colony builders', legacy: 'Shared tunnels needed shared labor, and mining was well developed long before farming.',
    fits: ['Insectoid', 'Lithoid', 'Reptilian'], ethics: { Authoritarian: 2, Xenophobe: 1.6, Materialist: 1.4 }, traits: { Industrious: 2.8, 'Hive-Minded': 1.6 },
  },
  filterer: {
    label: 'Filter feeders', was: 'filter feeders in tidal shallows', legacy: 'Food arrived on the current, leaving time for song, mathematics, and argument.',
    fits: ['Molluscoid', 'Fungoid'], ethics: { Pacifist: 2.2, Spiritualist: 1.6 }, traits: { Psionic: 2.2, 'Long-Lived': 1.6 },
  },
  swarm: {
    label: 'Colony dwellers', was: 'eusocial colony dwellers divided into castes', legacy: 'Few individuals ever worked alone, and the colony was the first and only political unit.',
    fits: ['Insectoid', 'Fungoid', 'Molluscoid'], ethics: { Authoritarian: 2.6, Militarist: 1.2 }, traits: { 'Hive-Minded': 5, Industrious: 1.8 },
  },
  rooted: {
    label: 'Sessile networks', was: 'sessile organisms linked by root and mineral networks', legacy: 'Chemical signals passed between neighbors for ages before any of them could move by choice.',
    fits: ['Fungoid', 'Lithoid'], ethics: { Spiritualist: 2.4, Pacifist: 1.8 }, traits: { 'Long-Lived': 3, 'Hive-Minded': 1.8, Resilient: 1.6 },
  },
  caretaker: {
    label: 'Maintenance machines', was: 'maintenance machines that outlasted their makers', legacy: 'Repair routines were copied, altered, and selected until some units began to set their own tasks.',
    fits: ['Machine'], ethics: { Materialist: 2.2, Authoritarian: 1.4 }, traits: { Cybernetic: 3, Industrious: 2, Intelligent: 1.4 },
  },
};

export const nichesFor = (a: Archetype) => (Object.keys(NICHES) as Niche[]).filter((n) => NICHES[n].fits.includes(a));

// ---- Looks ----

const PALETTES: Record<Archetype, [skin: string, accent: string][]> = {
  Human: [['#e6bfa3', '#5b3a22'], ['#d6a582', '#2a1c14'], ['#bf8a62', '#1d1512'], ['#a06c48', '#1a1311'], ['#7c5036', '#15100f'], ['#573626', '#120e0d']],
  Humanoid: [['#c98f6b', '#5a3826'], ['#8d5a3c', '#2a1a14'], ['#e2b99a', '#a35b34'], ['#7f9bb8', '#2d4460'], ['#9a86b8', '#4a3468'], ['#8aa67c', '#3a5434'], ['#b8b4a8', '#4d4a48'], ['#c47a72', '#5e2428']],
  Avian: [['#5b86a8', '#e0a83c'], ['#b5573d', '#f0d9a8'], ['#e6e0cf', '#7a2f3a'], ['#3e5f56', '#c8d66a'], ['#40405a', '#7fb8d8'], ['#a98450', '#4a2f1c'], ['#7a4f86', '#e8b0c0']],
  Reptilian: [['#6e8f4e', '#c9b458'], ['#8a6a42', '#d99a4a'], ['#4e7f7a', '#a8d8b0'], ['#94503c', '#e8b070'], ['#5a5f72', '#b0584c'], ['#a89c60', '#4c5a30'], ['#5c4a70', '#c890c0']],
  Molluscoid: [['#b87a98', '#f0c0c8'], ['#5a8fa0', '#c8ecdc'], ['#8a6cb0', '#f0b080'], ['#c8906a', '#f4dcc0'], ['#4a6a90', '#80e0e0'], ['#9aa870', '#e0e8a8']],
  Fungoid: [['#cdb99a', '#a0402e'], ['#a8a8b8', '#5a5a90'], ['#c8b878', '#7a5a28'], ['#8fa890', '#d8e0a0'], ['#b89098', '#6a2c48'], ['#7a8a98', '#58c8b8']],
  Lithoid: [['#8a8078', '#58c0d8'], ['#6a6470', '#c070e0'], ['#a08060', '#f0b040'], ['#586860', '#70e090'], ['#74686a', '#e86050'], ['#b0a898', '#5080c0']],
  Machine: [['#8f9aa8', '#50c8f0'], ['#5c6470', '#f08040'], ['#b8b4a4', '#c03838'], ['#48545c', '#70e0a0'], ['#a88858', '#ffe080'], ['#d0d4d8', '#7070e0']],
  Insectoid: [['#5a6a38', '#c8c050'], ['#6a3a2c', '#e09040'], ['#3c4a68', '#70b8e0'], ['#7a6848', '#2c241c'], ['#4a3858', '#c070b0'], ['#a07830', '#3a1c14'], ['#2f5a50', '#90e0a0']],
};
const EYES: Record<Archetype, string[]> = {
  Human: ['#4a2f1c', '#5a3a20', '#6b4a2c', '#6a6a3a', '#4f7590'],
  Humanoid: ['#6b4a2c', '#4a7a9a', '#5a8a4a', '#c08a30', '#8a5aa8'], Avian: ['#f0b030', '#e06030', '#30404a', '#d8e060'], Reptilian: ['#f0c030', '#e07028', '#90d050', '#d04040'],
  Molluscoid: ['#f0d060', '#203040', '#e08050', '#80e0c0'], Fungoid: ['#f0e8b0', '#80e0d0', '#302830', '#f0a060'], Lithoid: ['#70e0f0', '#f0b050', '#e070f0', '#90f0a0'],
  Machine: ['#50d0ff', '#ff6040', '#60ffa0', '#ffd050'], Insectoid: ['#c03030', '#30a080', '#d0a030', '#302040'],
};
const EYE_COUNTS: Record<Archetype, number[]> = { Human: [2], Humanoid: [2, 2, 2, 2, 3], Avian: [2, 2, 2, 4], Reptilian: [2, 2, 2, 4], Molluscoid: [2, 2, 1, 3, 4], Fungoid: [2, 2, 3, 4, 1], Lithoid: [2, 2, 1, 3], Machine: [1, 2, 2, 3], Insectoid: [2, 2, 4, 4, 6] };
const HEIGHTS: Record<Archetype, [number, number]> = { Human: [1.6, 1.8], Humanoid: [1.4, 2.3], Avian: [1.1, 2.2], Reptilian: [1.4, 2.8], Molluscoid: [0.9, 2.4], Fungoid: [0.8, 2.6], Lithoid: [1.3, 3.2], Machine: [0.8, 3], Insectoid: [0.7, 2.6] };

/** Human skin has no markings; everybody else may have any. */
export const patternsFor = (a: Archetype) => (a === 'Human' ? ['plain'] : Object.keys(PATTERNS)) as SkinPattern[];
export const eyeCountsFor = (a: Archetype) => [...new Set(EYE_COUNTS[a])].sort((x, y) => x - y);

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Mixes two colors; `t` is the share of the second. */
export const blend = (a: string, b: string, t: number) => {
  const [x, y] = [channels(a), channels(b)];
  return `#${x.map((v, i) => Math.round(Math.max(0, Math.min(255, v + (y[i] - v) * t))).toString(16).padStart(2, '0')).join('')}`;
};

/** Bodies answer to climate: pale and heavy in the cold, sandy and slender in the dry, cool-toned near water. */
function suit(look: SpeciesLook, archetype: Archetype, climate: PlanetBiome | undefined, strength = 1): SpeciesLook {
  const kind = climate && CLIMATES[climate];
  if (!kind) return look;
  const [tint, build] = { dry: ['#c8a468', -0.18], wet: ['#4c8c88', 0], cold: ['#d4dde6', 0.2] }[kind] as [string, number];
  return { ...look, skin: archetype === 'Human' ? look.skin : blend(look.skin, tint, 0.22 * strength), build: Math.max(0, Math.min(1, look.build + build * strength)) };
}

export function designLook(rng: PRNG, archetype: Archetype, climate?: PlanetBiome): SpeciesLook {
  const [skin, accent] = rng.pick(PALETTES[archetype]);
  const [low, high] = HEIGHTS[archetype];
  const build = rng.next();
  const patterns: SkinPattern[] = archetype === 'Human' ? ['plain'] : archetype === 'Molluscoid' || archetype === 'Fungoid' ? ['plain', 'spots', 'mottled', 'glow', 'glow'] : archetype === 'Lithoid' || archetype === 'Machine' ? ['plain', 'mottled', 'stripes', 'glow'] : ['plain', 'spots', 'stripes', 'mask', 'mottled'];
  return suit({
    // One head for a whole people suits aliens. Humans mostly differ from each other
    skin, accent, eyes: rng.pick(EYES[archetype]), eyeCount: rng.pick(EYE_COUNTS[archetype]), feature: archetype === 'Human' && rng.chance(0.85) ? 0 : rng.int(0, HEAD_FEATURES[archetype].length - 1),
    pattern: rng.pick(patterns), build: Number(build.toFixed(2)), heightM: Number((low + (high - low) * (rng.next() * 0.7 + build * 0.3)).toFixed(1)),
  }, archetype, climate);
}

/** How a colony's people changed: the family resemblance stays. */
export function driftLook(rng: PRNG, parent: SpeciesLook, archetype: Archetype, climate: PlanetBiome): SpeciesLook {
  const look = suit({ ...parent }, archetype, climate, 1.8);
  return {
    ...look,
    accent: blend(parent.accent, rng.pick(PALETTES[archetype])[1], 0.5),
    eyes: rng.chance(0.5) ? rng.pick(EYES[archetype]) : parent.eyes,
    pattern: rng.chance(0.4) ? rng.pick(patternsFor(archetype)) : parent.pattern,
    heightM: Number(Math.max(0.6, parent.heightM * rng.range(0.82, 1.2)).toFixed(1)),
  };
}

/** Its look, worked out from its name for species from older saves. */
export const lookOf = (s: Pick<Species, 'id' | 'name' | 'archetype' | 'look' | 'climate'>): SpeciesLook =>
  s.look ?? designLook(new PRNG(hashString(`${s.id}:${s.name}:look`)), s.archetype, s.climate);

export function describeLook(archetype: Archetype, look: SpeciesLook): string {
  const eyes = archetype === 'Machine' ? `${look.eyeCount === 1 ? 'a single optical sensor' : `${look.eyeCount} optical sensors`}` : look.eyeCount === 1 ? 'a single eye' : `${['', 'one', 'two', 'three', 'four', 'five', 'six'][look.eyeCount] ?? look.eyeCount} eyes`;
  const frame = look.build > 0.7 ? 'Heavily built' : look.build < 0.3 ? 'Slender' : 'Of medium build';
  if (archetype === 'Human') return `${frame}, about ${look.heightM.toFixed(1)} m tall. Skin, hair, and eye color vary between families. ${['Hairstyles vary widely.', 'Hair is usually worn long.', 'Hair is usually cropped short.', 'Heads are usually shaved.'][look.feature] ?? ''}`.trim();
  const marks = look.pattern === 'plain' ? '' : look.pattern === 'glow' ? ', with bioluminescent markings' : look.pattern === 'mask' ? ', with a dark face mask' : `, with ${{ spots: 'spotted', stripes: 'striped', mottled: 'mottled' }[look.pattern]} coloring`;
  return `${frame}, about ${look.heightM.toFixed(1)} m tall, with ${eyes}${marks}. Head: ${HEAD_FEATURES[archetype][look.feature]?.toLowerCase() ?? 'plain'}.`;
}

// ---- Origins ----

const leaning = <T extends string>(rng: PRNG, options: readonly T[], weights: Partial<Record<T, number>>) =>
  rng.pickWeighted(options.map((value) => ({ value, weight: weights[value] ?? 1 })));

/** A way of life suited to the body, and the values and talents that grew out of it. */
export function originOf(rng: PRNG, archetype: Archetype): { niche: Niche; ethics: Ethic[]; traits: SpeciesTrait[] } {
  const niche = rng.pick(nichesFor(archetype));
  const def = NICHES[niche];
  // Strong instincts are likelier to become politics
  const pull = ([a, b]: [Ethic, Ethic]) => Math.max(def.ethics[a] ?? 1, def.ethics[b] ?? 1);
  const pairs = [...ETHIC_PAIRS];
  const ethics: Ethic[] = [];
  while (ethics.length < 2) {
    const pair = rng.pickWeighted(pairs.map((value) => ({ value, weight: pull(value) })));
    pairs.splice(pairs.indexOf(pair), 1);
    ethics.push(leaning(rng, pair, def.ethics));
  }
  const talents = archetype === 'Human' ? TRAITS.filter((t) => t !== 'Hive-Minded') : TRAITS;
  const first = leaning(rng, talents, def.traits);
  return { niche, ethics, traits: [first, leaning(rng, talents.filter((t) => t !== first), def.traits)] };
}

export function describeOrigin(s: Pick<Species, 'name' | 'niche' | 'climate'>, world?: string): string | null {
  if (!s.niche) return null;
  const def = NICHES[s.niche];
  const land = s.climate ? ` on ${world ? `${world}, then ${withArticle(biomeLabel(s.climate).toLowerCase())} world` : `${withArticle(biomeLabel(s.climate).toLowerCase())} world`}` : world ? ` on ${world}` : '';
  return `The ${s.name} evolved as ${def.was}${land}. ${def.legacy}`;
}

/**
 * How well a species does under a climate, as a multiplier on how many of it a world can support.
 * Older saves have no home climate, and constructed or paradise worlds suit everyone.
 */
export function comfort(s: Pick<Species, 'climate' | 'traits' | 'archetype'> | undefined, biome: PlanetBiome): number {
  const home = s?.climate && CLIMATES[s.climate];
  const here = CLIMATES[biome];
  if (!s || !home || !here || s.archetype === 'Machine') return 1;
  if (s.climate === biome) return 1.15;
  if (home === here) return 1.03;
  return s.traits.includes('Adaptive') || s.traits.includes('Resilient') ? 0.97 : 0.86;
}

// ---- Designing one ----

export const MOST_CUSTOM = 6;
export const STARTS = { first: 'First to the stars', early: 'Within 250 years', late: 'Within 1,000 years' } as const;
export const HOME_CLIMATES = Object.keys(CLIMATES) as PlanetBiome[];

export function randomSpecies(seed: string): CustomSpecies {
  const rng = new PRNG(seed);
  const archetype = rng.pick(ARCHETYPES);
  const climate = rng.pick(HOME_CLIMATES);
  const plain = pickTongue(rng, archetype), tongue = rng.chance(0.5) ? tongueOf(rng.pick(CULTURE_IDS), plain.seed) : plain;
  return { name: speak(rng, tongue, 'people'), archetype, ...originOf(rng, archetype), look: designLook(rng, archetype, climate), tongue, climate, start: 'early' };
}

/** Settings that change history but leave every star where it was */
const HISTORY_ONLY: (keyof GalaxyConfig)[] = ['historyYears', 'nationTarget', 'lifeProbability', 'aggressionFactor', 'consolidationFactor', 'powerImbalance', 'crisisFactor', 'wildSpace', 'earthCultures', 'humans', 'customSpecies', 'interventions'];

/** Whether two galaxies have the same stars, so that a home chosen on one exists on the other. */
export const sameStars = (a: GalaxyConfig, b: GalaxyConfig) =>
  ([...new Set([...Object.keys(a), ...Object.keys(b)])] as (keyof GalaxyConfig)[]).every((k) => HISTORY_ONLY.includes(k) || JSON.stringify(a[k]) === JSON.stringify(b[k]));

export const withoutHomes = (c: GalaxyConfig): GalaxyConfig =>
  c.customSpecies?.some((s) => s.home) ? { ...c, customSpecies: c.customSpecies.map((s) => ({ ...s, home: undefined })) } : c;

const isColor = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const oneOf = <T extends string>(x: unknown, list: readonly T[], or: T): T => (list.includes(x as T) ? (x as T) : or);
const within = (x: unknown, low: number, high: number, or: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or);

/** Species from a link or a file may hold anything, so every field is checked. */
export function readCustomSpecies(value: unknown): CustomSpecies[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MOST_CUSTOM).flatMap((raw): CustomSpecies[] => {
    if (!raw || typeof raw !== 'object') return [];
    const x = raw as Partial<CustomSpecies>;
    const name = typeof x.name === 'string' ? x.name.replace(/[^\p{L}\p{N}' -]/gu, '').trim().slice(0, 24) : '';
    if (!name) return [];
    const archetype = oneOf(x.archetype, ARCHETYPES, 'Humanoid');
    const look: Partial<SpeciesLook> = x.look && typeof x.look === 'object' ? x.look : {};
    const traits = [...new Set((Array.isArray(x.traits) ? x.traits : []).filter((t) => TRAITS.includes(t)))].slice(0, 2);
    const ethics = ETHIC_PAIRS.flatMap((pair) => (Array.isArray(x.ethics) ? x.ethics : []).filter((e) => pair.includes(e)).slice(0, 1)).slice(0, 2);
    const [low, high] = [0.3, 6];
    return [{
      name, archetype, traits, ethics,
      niche: oneOf(x.niche, nichesFor(archetype), nichesFor(archetype)[0]),
      look: {
        skin: isColor(look.skin) ? look.skin : PALETTES[archetype][0][0], accent: isColor(look.accent) ? look.accent : PALETTES[archetype][0][1], eyes: isColor(look.eyes) ? look.eyes : EYES[archetype][0],
        eyeCount: Math.round(within(look.eyeCount, 1, 6, 2)), feature: Math.round(within(look.feature, 0, HEAD_FEATURES[archetype].length - 1, 0)),
        pattern: oneOf(look.pattern, patternsFor(archetype), 'plain'), build: within(look.build, 0, 1, 0.5), heightM: within(look.heightM, low, high, 1.8),
      },
      tongue: { style: oneOf(x.tongue?.style, Object.keys(TONGUE_STYLES) as (keyof typeof TONGUE_STYLES)[], 'flowing'), seed: String(x.tongue?.seed ?? '1').replace(/[^\w]/g, '').slice(0, 12) || '1', lexicon: true, ...(CULTURE_IDS.includes(x.tongue?.culture as CultureId) && { culture: x.tongue!.culture, style: CULTURES[x.tongue!.culture!].style }) },
      ...(HOME_CLIMATES.includes(x.climate as PlanetBiome) && { climate: x.climate }),
      ...(typeof x.home === 'string' && /^[\w-]{1,60}$/.test(x.home) && { home: x.home }),
      start: oneOf(x.start, Object.keys(STARTS) as (keyof typeof STARTS)[], 'early'),
    }];
  });
}
