import { cityCount, cityShares, inRuins } from './cities';
import type { Planet, PlanetBiome, SpecialtyKind } from '../types/galaxy';
import { appearanceOf, elevatorLon, type Appearance, type Mark, type MarkLook, type RGB } from './features';
import { generateSyllableName, PRNG } from './prng';
import { speak } from './tongue';
import { clamp } from './util';

/**
 * The surface of a world: land and sea, climate, rivers, and cities. It is worked out from the
 * planet's own numbers whenever someone looks, so nothing is stored and the same world always looks the same.
 */

/** Size of the height map: longitude by latitude, with row 0 at the north pole. */
export const SURFACE_W = 480;
export const SURFACE_H = 240;

export const TERRAINS = {
  deep: { label: 'Deep sea', color: '#123a63' },
  sea: { label: 'Shallow sea', color: '#1f6391' },
  seaIce: { label: 'Sea ice', color: '#b9d6e6' },
  ice: { label: 'Ice', color: '#e4eff5' },
  tundra: { label: 'Tundra', color: '#8d9a88' },
  taiga: { label: 'Cold forest', color: '#3f6551' },
  forest: { label: 'Forest', color: '#3b7a45' },
  jungle: { label: 'Rainforest', color: '#1f6b3a' },
  grass: { label: 'Grassland', color: '#7fa152' },
  scrub: { label: 'Dry plains', color: '#b5a45c' },
  desert: { label: 'Desert', color: '#d2ab6b' },
  mountain: { label: 'Mountains', color: '#85796d' },
  city: { label: 'City', color: '#6d6a72' },
  ash: { label: 'Ash plains', color: '#5f5d58' },
  acid: { label: 'Acid sea', color: '#6f8a1c' },
  haze: { label: 'Toxic lowlands', color: '#8f9440' },
  crag: { label: 'Toxic highlands', color: '#b3a765' },
  lava: { label: 'Lava', color: '#f0681c' },
  basalt: { label: 'Basalt', color: '#3d2a29' },
  cinder: { label: 'Cinder highlands', color: '#6b4540' },
  dust: { label: 'Dust plains', color: '#7b746d' },
  regolith: { label: 'Rocky highlands', color: '#a29a90' },
  frost: { label: 'Frozen sea', color: '#a5cfe0' },
  crust: { label: 'Icy highlands', color: '#dcecf3' },
  band: { label: 'Dark cloud belts', color: '#a9714a' },
  zone: { label: 'Bright cloud zones', color: '#e5cda4' },
  storm: { label: 'Storms', color: '#c8553a' },
  coolBand: { label: 'Dark cloud belts', color: '#3d8ba6' },
  coolZone: { label: 'Bright cloud zones', color: '#a6dbe4' },
} as const;
export type Terrain = keyof typeof TERRAINS;
export const TERRAIN_KEYS = Object.keys(TERRAINS) as Terrain[];
const T = Object.fromEntries(TERRAIN_KEYS.map((k, i) => [k, i])) as Record<Terrain, number>;

export type PlaceKind = 'capital' | 'city' | 'continent' | 'island' | 'ocean' | 'sea' | 'region' | 'mountain' | 'storm' | 'ruin' | SiteKind | Mark['kind'];
export type SiteKind =
  | 'spaceport' | 'mine' | 'power' | 'lab' | 'base'
  | 'foundry' | 'plant' | 'dock' | 'depot' | 'prison' | 'market' | 'archive' | 'ward' | 'core' | 'temple' | 'resort' | 'graves' | 'nest' | 'silo';
/** What a world builds everywhere once it lives for one task. */
const WORKS: Partial<Record<SpecialtyKind, { kind: SiteKind; titles: string[]; note: string; reach: number; many: number }>> = {
  agri: { kind: 'silo', titles: ['Granaries', 'Silos', 'Stores'], note: 'Granaries and packing houses', reach: 1.5, many: 2 },
  mining: { kind: 'mine', titles: ['Pit', 'Mines', 'Diggings', 'Cut'], note: 'Open-pit mine', reach: 2.6, many: 3 },
  reactor: { kind: 'power', titles: ['Array', 'Power Fields', 'Collectors'], note: 'Power collectors', reach: 3, many: 3 },
  forge: { kind: 'foundry', titles: ['Foundry', 'Furnaces', 'Smelters', 'Ironworks'], note: 'Foundry complex', reach: 2.5, many: 3 },
  factory: { kind: 'plant', titles: ['Works', 'Assembly', 'Mills', 'Lines'], note: 'Factory district', reach: 2.5, many: 3 },
  shipyard: { kind: 'dock', titles: ['Slips', 'Yards', 'Drydock'], note: 'Hull works', reach: 2.6, many: 2 },
  arsenal: { kind: 'depot', titles: ['Magazine', 'Depot', 'Bunkers'], note: 'Munitions store', reach: 2.1, many: 3 },
  fortress: { kind: 'base', titles: ['Bastion', 'Redoubt', 'Citadel', 'Battery'], note: 'Fortress', reach: 2, many: 3 },
  penal: { kind: 'prison', titles: ['Block', 'Camp', 'Compound'], note: 'Prison camp', reach: 1.8, many: 3 },
  market: { kind: 'market', titles: ['Exchange', 'Bazaar', 'Fair', 'Scales'], note: 'Trading fields', reach: 2.1, many: 2 },
  chancery: { kind: 'archive', titles: ['Archive', 'Registry', 'Courts'], note: 'Government archive', reach: 2, many: 2 },
  university: { kind: 'lab', titles: ['Faculty', 'College', 'Institute', 'Schools'], note: 'University campus', reach: 1.8, many: 3 },
  hospital: { kind: 'ward', titles: ['Wards', 'Hospice', 'Sanatorium'], note: 'Hospital town', reach: 2, many: 3 },
  nexus: { kind: 'core', titles: ['Core', 'Lattice', 'Junction'], note: 'Thinking machinery', reach: 2, many: 3 },
  shrine: { kind: 'temple', titles: ['Basilica', 'Sanctuary', 'Tomb', 'Steps'], note: 'Place of pilgrimage', reach: 2, many: 2 },
  pleasure: { kind: 'resort', titles: ['Sands', 'Baths', 'Palms', 'Riviera'], note: 'Resort', reach: 2, many: 3 },
  memorial: { kind: 'graves', titles: ['Field', 'Rows', 'Rest'], note: 'War graves', reach: 2.4, many: 3 },
  brood: { kind: 'nest', titles: ['Chambers', 'Mounds', 'Warrens'], note: 'Brood chambers', reach: 2.3, many: 3 },
};

export interface Place {
  /** Stays the same while the world does, so a place can be renamed */
  id: string;
  kind: PlaceKind;
  name: string;
  /** What it is, in a few words */
  note: string;
  /** Degrees, north and east positive */
  lat: number;
  lon: number;
  /** Where to find it among the recorded cities of its world */
  city?: number;
  /** Billions of people, for cities */
  people?: number;
  /** How far the built-up area of a city or site spreads, in degrees */
  reach?: number;
  /** Larger places are labelled first */
  weight: number;
  /** For wonders and the like: what is painted there, and in what color */
  look?: MarkLook;
  hue?: RGB;
  at?: Mark['at'];
}

export interface Surface {
  /** -1 (deepest) to 0 (shore) to 1 (highest) */
  height: Float32Array;
  /** Index into TERRAIN_KEYS */
  terrain: Uint8Array;
  /** Average temperature in °C */
  heat: Float32Array;
  rivers: { points: [x: number, y: number][]; width: number }[];
  places: Place[];
  /** Land routes between cities */
  roads: { points: [x: number, y: number][]; main: boolean }[];
  /** 0 (camps and dirt tracks) to 1 (rich, crowded, and lit all night) */
  development: number;
  /** Share of the workers who farm, which decides how far the fields reach */
  farming: number;
  /** Share of the surface that each terrain covers, largest first */
  cover: { terrain: Terrain; share: number }[];
  climate: string;
  /** Colors, lights, and other marks of its own character */
  appearance: Appearance;
}

type Family = 'living' | 'toxic' | 'molten' | 'rock' | 'frozen' | 'cloud';
interface Profile {
  family: Family;
  /** Shifts how wet the land is, from about -0.5 to 0.5 */
  wet: number;
  /** How much of the land is mountainous, 0..1 */
  rough: number;
}

const PROFILE: Record<PlanetBiome, Profile> = {
  Desert: { family: 'living', wet: -0.42, rough: 0.35 },
  Arid: { family: 'living', wet: -0.22, rough: 0.4 },
  Savanna: { family: 'living', wet: -0.06, rough: 0.3 },
  Ocean: { family: 'living', wet: 0.2, rough: 0.4 },
  Continental: { family: 'living', wet: 0.06, rough: 0.4 },
  Tropical: { family: 'living', wet: 0.32, rough: 0.35 },
  Arctic: { family: 'living', wet: 0, rough: 0.35 },
  Alpine: { family: 'living', wet: 0.04, rough: 0.85 },
  Tundra: { family: 'living', wet: -0.02, rough: 0.3 },
  Gaia: { family: 'living', wet: 0.16, rough: 0.35 },
  Tomb: { family: 'living', wet: -0.3, rough: 0.35 },
  Relic: { family: 'living', wet: 0, rough: 0.35 },
  Ecumenopolis: { family: 'living', wet: 0, rough: 0.25 },
  Molten: { family: 'molten', wet: 0, rough: 0.5 },
  Shattered: { family: 'molten', wet: 0, rough: 0.9 },
  Toxic: { family: 'toxic', wet: 0, rough: 0.4 },
  Barren: { family: 'rock', wet: 0, rough: 0.35 },
  BarrenCold: { family: 'rock', wet: 0, rough: 0.35 },
  Frozen: { family: 'frozen', wet: 0, rough: 0.4 },
  GasGiant: { family: 'cloud', wet: 0, rough: 0 },
  IceGiant: { family: 'cloud', wet: 0, rough: 0 },
};

const N = SURFACE_W * SURFACE_H;
const latOf = (y: number) => 90 - ((y + 0.5) / SURFACE_H) * 180;
const lonOf = (x: number) => ((x + 0.5) / SURFACE_W) * 360 - 180;

/** Smooth 3D noise in about -1..1, repeatable from a seed. */
export function makeNoise(rng: PRNG) {
  const p = new Uint8Array(512);
  const order = rng.shuffle(Array.from({ length: 256 }, (_, i) => i));
  for (let i = 0; i < 512; i++) p[i] = order[i & 255];
  const slope = (h: number, x: number, y: number, z: number) => {
    const u = (h & 15) < 8 ? x : y;
    const v = (h & 15) < 4 ? y : (h & 13) === 12 ? x : z;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  };
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (x: number, y: number, z: number) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const fx = x - X, fy = y - Y, fz = z - Z;
    const u = ease(fx), v = ease(fy), w = ease(fz);
    const A = p[X & 255] + (Y & 255), B = p[(X + 1) & 255] + (Y & 255);
    const AA = p[A & 511] + (Z & 255), AB = p[(A + 1) & 511] + (Z & 255), BA = p[B & 511] + (Z & 255), BB = p[(B + 1) & 511] + (Z & 255);
    const g = (i: number, dx: number, dy: number, dz: number) => slope(p[i & 511], fx - dx, fy - dy, fz - dz);
    return mix(
      mix(mix(g(AA, 0, 0, 0), g(BA, 1, 0, 0), u), mix(g(AB, 0, 1, 0), g(BB, 1, 1, 0), u), v),
      mix(mix(g(AA + 1, 0, 0, 1), g(BA + 1, 1, 0, 1), u), mix(g(AB + 1, 0, 1, 1), g(BB + 1, 1, 1, 1), u), v),
      w
    );
  };
  return (x: number, y: number, z: number, octaves: number) => {
    let sum = 0, amp = 1, f = 1, total = 0;
    for (let i = 0; i < octaves; i++, amp *= 0.52, f *= 2.03) {
      sum += at(x * f + i * 17.3, y * f + i * 5.1, z * f - i * 9.7) * amp;
      total += amp;
    }
    return (sum / total) * 1.6;
  };
}

/** The up to four neighbours of a cell; the map wraps from east to west. */
function neighbours(i: number, out: number[]) {
  const x = i % SURFACE_W;
  out[0] = x === 0 ? i + SURFACE_W - 1 : i - 1;
  out[1] = x === SURFACE_W - 1 ? i - SURFACE_W + 1 : i + 1;
  out[2] = i >= SURFACE_W ? i - SURFACE_W : -1;
  out[3] = i < N - SURFACE_W ? i + SURFACE_W : -1;
  return out;
}

/** Steps from each cell to the nearest cell where `inside` differs. */
function distanceToEdge(inside: (i: number) => boolean): Int16Array {
  const dist = new Int16Array(N).fill(-1);
  const queue = new Int32Array(N);
  let tail = 0;
  const near = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const me = inside(i);
    if (neighbours(i, near).some((j) => j >= 0 && inside(j) !== me)) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  for (let head = 0; head < tail; head++) {
    for (const j of neighbours(queue[head], near)) {
      if (j >= 0 && dist[j] < 0) {
        dist[j] = dist[queue[head]] + 1;
        queue[tail++] = j;
      }
    }
  }
  return dist;
}

/** The angle between two places, in degrees. */
export function degreesApart(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const c = Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lon - b.lon) * r);
  return Math.acos(clamp(c, -1, 1)) / r;
}

const spot = (i: number) => ({ lat: latOf(Math.floor(i / SURFACE_W)), lon: lonOf(i % SURFACE_W) });

let cached: { key: string; surface: Surface } | null = null;

/** The surface of a world. The last one is remembered, since a view asks for it often. */
export function surfaceOf(planet: Planet): Surface {
  const key = surfaceKey(planet);
  if (cached?.key !== key) cached = { key, surface: buildSurface(planet) };
  return cached.surface;
}

/** Everything about a planet that shows on its surface. */
export const surfaceKey = (planet: Planet): string =>
  JSON.stringify([
    planet.id, planet.biome, planet.size, planet.temperatureK, planet.hydrospherePct, planet.gravityG, planet.populationBillions,
    planet.techAge, planet.colonyEmpireId, planet.minerals, planet.energy, planet.society?.prosperity, planet.society?.jobs, planet.nativeSpeciesId, planet.isHomeworld, planet.anomaly, planet.placeNames, planet.cities,
    planet.specialty && [planet.specialty.kind, planet.specialty.depth], planet.motion?.dayHours === null, planet.ecology && planet.ecology.life > 0 && Math.min(9, Math.floor(planet.ecology.health / 5)),
    planet.character && [planet.character.features, planet.character.phenomenon?.kind, planet.character.scars, planet.character.powers?.filter((w) => w.strength >= 30).map((w) => [w.name, w.chief, Math.round(w.strength / 12)]), planet.character.mystery, planet.character.life, planet.character.base],
  ]);

export function buildSurface(planet: Planet): Surface {
  const profile = PROFILE[planet.biome] ?? PROFILE.Barren;
  const noise = makeNoise(new PRNG(`${planet.id}|land`));
  const names = new PRNG(`${planet.id}|names`);
  const cos = Float32Array.from({ length: SURFACE_H }, (_, y) => Math.cos((latOf(y) * Math.PI) / 180));
  const appearance = appearanceOf(planet);
  const surface =
    profile.family === 'cloud' ? cloudTops(planet, noise, names, appearance) : solidGround(planet, profile, noise, names, cos, appearance);

  const area = new Float64Array(TERRAIN_KEYS.length);
  let whole = 0;
  for (let i = 0; i < N; i++) {
    const a = cos[Math.floor(i / SURFACE_W)];
    area[surface.terrain[i]] += a;
    whole += a;
  }
  const cover = TERRAIN_KEYS.map((terrain, i) => ({ terrain, share: area[i] / whole }))
    .filter((c) => c.share >= 0.005)
    .sort((a, b) => b.share - a.share);
  const places = surface.places.map((p) => ({ ...p, name: planet.placeNames?.[p.id]?.trim() || p.name }));
  return { ...surface, places, cover, appearance, climate: describeClimate(planet, surface.heat, cover, appearance) };
}

function describeClimate(planet: Planet, heat: Float32Array, cover: Surface['cover'], look: Appearance): string {
  const row = (y: number) => {
    let sum = 0;
    for (let x = 0; x < SURFACE_W; x++) sum += heat[y * SURFACE_W + x];
    return Math.round(sum / SURFACE_W);
  };
  const equator = row(SURFACE_H / 2);
  const pole = Math.round((row(4) + row(SURFACE_H - 5)) / 2);
  const mean = planet.temperatureK - 273 - look.chill;
  const feel = mean < -60 ? 'Bitterly cold' : mean < -10 ? 'Cold' : mean < 8 ? 'Cool' : mean < 26 ? 'Mild' : mean < 60 ? 'Hot' : 'Scorching';
  const main = cover.slice(0, 3).map((c) => TERRAINS[c.terrain].label.toLowerCase());
  const what = main.length > 2 ? `${main[0]}, ${main[1]}, and ${main[2]}` : main.join(' and ');
  if (look.locked) {
    // The grid is too long to pass to Math.max as arguments
    let [hottest, coldest] = [-Infinity, Infinity];
    for (const t of heat) {
      hottest = Math.max(hottest, t);
      coldest = Math.min(coldest, t);
    }
    return `Tidally locked. ${Math.round(hottest)} °C on the dayside and ${Math.round(coldest)} °C on the nightside, with mostly ${what}.`;
  }
  return `${feel}, about ${equator} °C at the equator and ${pole} °C at the poles. Mostly ${what}.`;
}

type Ground = Omit<Surface, 'cover' | 'climate' | 'appearance'>;
const EMPTY = { roads: [], development: 0, farming: 0 };

function cloudTops(planet: Planet, noise: ReturnType<typeof makeNoise>, rng: PRNG, look: Appearance): Ground {
  const cool = planet.biome === 'IceGiant';
  const height = new Float32Array(N);
  const terrain = new Uint8Array(N);
  const heat = new Float32Array(N);
  const bands = rng.int(5, 9) * (cool ? 0.6 : 1);
  const storms = Array.from({ length: rng.int(2, 4) }, (_, i) => ({ lat: rng.range(-52, 52), lon: rng.range(-170, 170), r: i === 0 ? rng.range(9, 15) : rng.range(4, 8) }))
    // Two storms in the same place would merge
    .filter((s, i, all) => all.slice(0, i).every((o) => degreesApart(s, o) > s.r + o.r + 12));
  for (let y = 0; y < SURFACE_H; y++) {
    const la = (latOf(y) * Math.PI) / 180;
    for (let x = 0; x < SURFACE_W; x++) {
      const i = y * SURFACE_W + x;
      const lo = (lonOf(x) * Math.PI) / 180;
      const px = Math.cos(la) * Math.cos(lo), py = Math.cos(la) * Math.sin(lo), pz = Math.sin(la);
      const swirl = noise(px * 1.5, py * 1.5, pz * 5, 4);
      let h = Math.sin(la * bands * 2 + swirl * 1.5) * 0.6 + noise(px * 3, py * 3, pz * 16, 3) * 0.45;
      let t = h > 0 ? T[cool ? 'coolZone' : 'zone'] : T[cool ? 'coolBand' : 'band'];
      for (const s of storms) {
        const dx = ((lonOf(x) - s.lon + 540) % 360) - 180;
        const d = Math.hypot((dx * Math.cos(la)) / 1.7, latOf(y) - s.lat) / s.r;
        if (d < 1) {
          h = Math.cos(d * 9 + swirl) * 0.5 * (1 - d) + 0.2;
          t = cool ? T.coolBand : T.storm;
        }
      }
      height[i] = clamp(h, -1, 1);
      terrain[i] = t;
      heat[i] = planet.temperatureK - 273 + 6 - 14 * Math.sin(la) ** 2;
    }
  }
  const places = storms.map((s, i): Place => ({
    id: `storm-${i}`, kind: 'storm', lat: s.lat, lon: s.lon, weight: 60 + s.r,
    name: `${i === 0 ? 'Great ' : ''}${generateSyllableName(rng)} Storm`,
    note: `A storm ${Math.round(s.r * 2 * 1.7 * (planet.size / 30) * 11) * 100} km across`,
  }));
  places.push(...placeMarks(planet, look.marks, places, height, terrain, null, () => false));
  return { height, terrain, heat, rivers: [], places, ...EMPTY };
}

function solidGround(planet: Planet, profile: Profile, noise: ReturnType<typeof makeNoise>, rng: PRNG, cos: Float32Array, look: Appearance): Ground {
  const { family } = profile;
  const height = new Float32Array(N);
  const damp = new Float32Array(N);
  const living = family === 'living';

  // The shape of the land: bent noise for coasts, with ridges where mountains stand
  for (let y = 0; y < SURFACE_H; y++) {
    const la = (latOf(y) * Math.PI) / 180;
    for (let x = 0; x < SURFACE_W; x++) {
      const i = y * SURFACE_W + x;
      const lo = (lonOf(x) * Math.PI) / 180;
      const px = Math.cos(la) * Math.cos(lo), py = Math.cos(la) * Math.sin(lo), pz = Math.sin(la);
      const bend = noise(px * 2 + 40, py * 2, pz * 2, 3) * 0.2;
      const land = noise(px * 1.25 + bend, py * 1.25 - bend, pz * 1.25 + bend, 7);
      const where = clamp(noise(px * 1.8 + 90, py * 1.8, pz * 1.8, 2) * 1.6 + profile.rough - 0.25, 0, 1);
      const ridge = (1 - Math.abs(noise(px * 3.2 + 20, py * 3.2, pz * 3.2 + 60, 5)) * 1.7) ** 3;
      height[i] = land + where * Math.max(0, ridge) * 0.55;
      damp[i] = noise(px * 2.2 - 70, py * 2.2, pz * 2.2, 4);
    }
  }
  if (family === 'rock' || family === 'frozen') strikeCraters(height, rng, family === 'rock' ? 70 : 24);
  const shaped = shapeLand(planet, look.marks, height, noise);

  // The sea fills the lowest ground until it covers the share that the planet's data gives
  const liquid = living || family === 'frozen' ? Math.min(0.94, (planet.hydrospherePct / 100) * look.water) : family === 'molten' ? 0.38 : family === 'toxic' ? 0.22 : 0;
  const order = Float32Array.from(height).sort();
  let sea = -Infinity;
  if (liquid > 0) {
    // Rows near the poles are smaller, so the level is found by area
    let lo = order[0], hi = order[N - 1];
    let whole = 0;
    for (let y = 0; y < SURFACE_H; y++) whole += cos[y] * SURFACE_W;
    for (let k = 0; k < 14; k++) {
      sea = (lo + hi) / 2;
      let wet = 0;
      for (let i = 0; i < N; i++) if (height[i] < sea) wet += cos[Math.floor(i / SURFACE_W)];
      if (wet / whole < liquid) lo = sea;
      else hi = sea;
    }
  }
  const top = order[N - 1], bottom = order[0];
  const middle = order[N >> 1];
  for (let i = 0; i < N; i++) {
    const h = height[i];
    height[i] = liquid > 0 ? (h >= sea ? Math.max(0.001, (h - sea) / (top - sea)) : (h - sea) / (sea - bottom)) : (h - middle) / (h >= middle ? top - middle : middle - bottom);
  }
  const isSea = (i: number) => liquid > 0 && height[i] < 0;
  const shore = liquid > 0 ? distanceToEdge(isSea) : new Int16Array(N).fill(60);

  // Climate: warm at the equator, colder with height, drier far from the sea and around 28 degrees
  const mean = planet.temperatureK - 273;
  const air = planet.atmosphere === 'None' || planet.atmosphere === 'Trace' ? 1.7 : planet.atmosphere === 'Dense' || planet.atmosphere === 'Toxic' ? 0.6 : 1;
  const heat = new Float32Array(N);
  const terrain = new Uint8Array(N);
  /** What the plants there would call warm: life on a hot world is used to the heat */
  const local = (t: number) => (living ? Math.max(mean > 27 ? t : -Infinity, t - mean + clamp(mean, planet.biome === 'Arctic' ? -17 : -7, 27)) : t);
  const wetness = new Float32Array(N);
  const cities = planet.biome === 'Ecumenopolis';
  for (let i = 0; i < N; i++) {
    const la = (latOf(Math.floor(i / SURFACE_W)) * Math.PI) / 180;
    const h = height[i];
    // On a world that does not turn, warmth depends on how high the star stands, not on latitude
    const facing = look.locked ? Math.cos(la) * Math.cos((lonOf(i % SURFACE_W) * Math.PI) / 180) : 0;
    heat[i] = mean + (look.locked ? facing * 74 : (14 - 46 * Math.sin(la) ** 2) * air) - Math.max(0, h) * 24 + damp[i] * 4 - look.chill;
    if (heat[i] < -265) heat[i] = -265;
    if (family === 'toxic') terrain[i] = isSea(i) ? T.acid : h > 0.4 ? T.crag : T.haze;
    else if (family === 'molten') terrain[i] = isSea(i) ? T.lava : h > 0.4 ? T.cinder : T.basalt;
    else if (family === 'rock') terrain[i] = h > 0.12 ? T.regolith : T.dust;
    else if (family === 'frozen') terrain[i] = isSea(i) ? T.frost : T.crust;
    if (!living) continue;
    const t = local(heat[i]);
    if (isSea(i)) {
      terrain[i] = t < -9 ? T.seaIce : h < -0.28 ? T.deep : T.sea;
      continue;
    }
    const deg = Math.abs((la * 180) / Math.PI);
    const belts = look.locked ? 0.42 - Math.abs(facing) * 1.1 : Math.cos((deg * Math.PI) / 30) * 0.2 * Math.max(0, 1 - deg / 90);
    const w = 0.5 + profile.wet + look.wet + belts + damp[i] * 0.42 - Math.min(0.3, shore[i] / 130);
    wetness[i] = w;
    terrain[i] =
      t < -16 ? T.ice
      : h > 0.55 ? T.mountain
      : t < -3 ? T.tundra
      : cities && h < 0.5 ? T.city
      : planet.biome === 'Tomb' && w < 0.45 ? T.ash
      : w < 0.22 ? T.desert
      : w < 0.38 ? T.scrub
      : t < 6 ? T.taiga
      : t > 19 && w > 0.62 ? T.jungle
      : w > 0.52 ? T.forest
      : T.grass;
  }

  const rivers = living && liquid > 0 && !cities ? runRivers(height, isSea, wetness, (i) => local(heat[i]), cos) : [];
  const places = namePlaces({ planet, family, height, terrain, shore, isSea, cos, liquid, rng });
  const settled = settle({ planet, height, terrain, shore, isSea, wetness, heat: (i) => local(heat[i]), rivers });
  const standing = settled.filter((p) => p.kind !== 'ruin');
  const sites = buildSites(planet, standing, height, terrain, shore, isSea);
  const marks = placeMarks(planet, look.marks, [...settled, ...sites], height, terrain, shore, isSea, shaped);
  return {
    height, terrain, heat, rivers,
    places: [...settled, ...sites, ...marks, ...places],
    roads: standing.length > 1 && planet.techAge !== 'Stone' ? layRoads(standing, height, terrain, isSea, cos) : [],
    development: standing.length > 0 ? developmentOf(planet) : 0,
    farming: planet.society?.jobs.farming ?? 0.2,
  };
}

function strikeCraters(height: Float32Array, rng: PRNG, many: number) {
  const hits = Array.from({ length: many }, () => {
    const z = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), q = Math.sqrt(1 - z * z);
    return { x: q * Math.cos(a), y: q * Math.sin(a), z, r: 0.03 + 0.2 * rng.next() ** 4 };
  });
  for (let y = 0; y < SURFACE_H; y++) {
    const la = (latOf(y) * Math.PI) / 180;
    for (let x = 0; x < SURFACE_W; x++) {
      const lo = (lonOf(x) * Math.PI) / 180;
      const px = Math.cos(la) * Math.cos(lo), py = Math.cos(la) * Math.sin(lo), pz = Math.sin(la);
      for (const c of hits) {
        const d2 = (px - c.x) ** 2 + (py - c.y) ** 2 + (pz - c.z) ** 2;
        if (d2 > (c.r * 1.35) ** 2) continue;
        const d = Math.sqrt(d2) / c.r;
        // A bowl with a raised rim
        height[y * SURFACE_W + x] += (d < 1 ? d * d * 0.5 - 0.35 : 0.15 * (1 - (d - 1) / 0.35)) * Math.min(1, c.r * 9);
      }
    }
  }
}

/** Water falls on the land and runs downhill; where enough of it gathers there is a river. */
function runRivers(height: Float32Array, isSea: (i: number) => boolean, wetness: Float32Array, heat: (i: number) => number, cos: Float32Array): Surface['rivers'] {
  // Spreading inland from the coast, lowest ground first, gives every cell a way down to the sea.
  // Heights are sorted into buckets, which is quicker than keeping an ordered queue.
  const LEVELS = 512;
  const buckets: number[][] = Array.from({ length: LEVELS }, () => []);
  const down = new Int32Array(N).fill(-1);
  const seen = new Uint8Array(N);
  const order: number[] = [];
  const near = [0, 0, 0, 0];
  const level = (i: number) => Math.min(LEVELS - 1, Math.max(0, Math.floor(height[i] * LEVELS)));
  for (let i = 0; i < N; i++) {
    if (!isSea(i)) continue;
    seen[i] = 1;
    for (const j of neighbours(i, near)) {
      if (j >= 0 && !isSea(j) && !seen[j]) {
        seen[j] = 1;
        down[j] = i;
        buckets[level(j)].push(j);
      }
    }
  }
  for (let l = 0; l < LEVELS; l++) {
    for (let k = 0; k < buckets[l].length; k++) {
      const i = buckets[l][k];
      order.push(i);
      for (const j of neighbours(i, near)) {
        if (j < 0 || seen[j]) continue;
        seen[j] = 1;
        down[j] = i;
        buckets[Math.max(l, level(j))].push(j);
      }
    }
  }
  const flow = new Float32Array(N);
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    if (heat(i) > -12) flow[i] += Math.max(0, wetness[i] - 0.15) * cos[Math.floor(i / SURFACE_W)];
    if (!isSea(down[i])) flow[down[i]] += flow[i];
  }
  const ENOUGH = 26;
  // From each mouth up the strongest branch, then the branches that join it
  const rivers: Surface['rivers'] = [];
  const upstream = new Map<number, number[]>();
  for (const i of order) if (flow[i] >= ENOUGH) upstream.set(down[i], [...(upstream.get(down[i]) ?? []), i]);
  const starts = order.filter((i) => flow[i] >= ENOUGH && isSea(down[i])).map((i) => [down[i], i]);
  while (starts.length > 0) {
    const [from, first] = starts.pop()!;
    const points: [number, number][] = [[from % SURFACE_W, Math.floor(from / SURFACE_W)]];
    let i: number | undefined = first;
    while (i !== undefined) {
      points.push([i % SURFACE_W, Math.floor(i / SURFACE_W)]);
      const ups: number[] = (upstream.get(i) ?? []).sort((a, b) => flow[b] - flow[a]);
      for (const u of ups.slice(1)) starts.push([i, u]);
      i = ups[0];
    }
    if (points.length >= 7) rivers.push({ points, width: clamp(Math.sqrt(flow[first] / ENOUGH) * 0.55, 0.5, 2) });
  }
  return rivers;
}

interface Naming {
  planet: Planet;
  family: Family;
  height: Float32Array;
  terrain: Uint8Array;
  shore: Int16Array;
  isSea: (i: number) => boolean;
  cos: Float32Array;
  liquid: number;
  rng: PRNG;
}

/** Connected areas for which `kind` gives the same answer, largest first. */
function areas(kind: (i: number) => number, cos: Float32Array): { kind: number; cells: number[]; share: number }[] {
  const seen = new Uint8Array(N);
  const near = [0, 0, 0, 0];
  let whole = 0;
  for (let y = 0; y < SURFACE_H; y++) whole += cos[y] * SURFACE_W;
  const out: { kind: number; cells: number[]; share: number }[] = [];
  for (let s = 0; s < N; s++) {
    if (seen[s] || kind(s) < 0) continue;
    const k = kind(s);
    const cells = [s];
    seen[s] = 1;
    let size = 0;
    for (let head = 0; head < cells.length; head++) {
      size += cos[Math.floor(cells[head] / SURFACE_W)];
      for (const j of neighbours(cells[head], near)) {
        if (j >= 0 && !seen[j] && kind(j) === k) {
          seen[j] = 1;
          cells.push(j);
        }
      }
    }
    if (size / whole > 0.0012) out.push({ kind: k, cells, share: size / whole });
  }
  return out.sort((a, b) => b.share - a.share);
}

/** Up to `most` cells with the best score, each at least `gap` degrees from the others. */
function spread(cells: Iterable<number>, score: (i: number) => number, most: number, gap: number, taken: { lat: number; lon: number }[] = []): number[] {
  const list = Array.from(cells, (i) => ({ i, s: score(i) })).filter((c) => c.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
  const chosen: number[] = [];
  const near = [...taken];
  for (const { i } of list) {
    if (chosen.length >= most) break;
    const at = spot(i);
    if (near.some((o) => degreesApart(o, at) < gap)) continue;
    chosen.push(i);
    near.push(at);
  }
  return chosen;
}

const every = (n: number, test: (i: number) => boolean) => {
  const out: number[] = [];
  for (let i = 0; i < N; i += n) if (test(i)) out.push(i);
  return out;
};
/** Polar rows are stretched on the map, so labels there would sit badly. */
const awayFromPoles = (i: number, cos: Float32Array) => cos[Math.floor(i / SURFACE_W)];

function namePlaces({ planet, family, height, terrain, shore, isSea, cos, liquid, rng }: Naming): Place[] {
  const places: Place[] = [];
  const name = () => speak(rng, planet.tongue, 'place');
  const put = (id: string, kind: PlaceKind, label: string, note: string, i: number, weight: number) =>
    places.push({ id, kind, name: label, note, weight, ...spot(i) });
  const percent = (share: number) => (share >= 0.01 ? `${Math.round(share * 100)}% of the surface` : 'Under 1% of the surface');

  if (liquid > 0) {
    const inside = (i: number) => (shore[i] + 1) * awayFromPoles(i, cos);
    let lands = 0, isles = 0, seas = 0;
    for (const a of areas((i) => (isSea(i) ? 1 : 0), cos)) {
      const best = (n: number, gap: number) => spread(a.cells, inside, n, gap);
      if (a.kind === 0) {
        if (a.share > 0.45) {
          // One landmass around most of the world is named in parts
          best(5, 48).forEach((i) => put(`land-${lands++}`, 'continent', name(), 'Part of the great landmass', i, 90));
        } else if (a.share >= 0.02) {
          if (lands < 9) put(`land-${lands++}`, 'continent', name(), `Continent, ${percent(a.share)}`, best(1, 0)[0], 80 + a.share * 100);
        } else if (isles < 5) {
          put(`isle-${isles++}`, 'island', rng.pick(['Isle of $', '$ Island', 'The $ Isles']).replace('$', name()), 'Island', best(1, 0)[0], 30);
        }
      } else if (a.share >= 0.12) {
        const word = family === 'molten' ? 'Lava sea' : family === 'toxic' ? 'Acid ocean' : family === 'frozen' ? 'Ocean under the ice' : 'Ocean';
        best(a.share > 0.5 ? 4 : a.share > 0.28 ? 3 : a.share > 0.18 ? 2 : 1, 55).forEach((i) =>
          put(`sea-${seas++}`, 'ocean', `${name()} ${family === 'living' ? 'Ocean' : family === 'frozen' ? 'Ice' : 'Sea'}`, word, i, 75));
      } else if (seas < 9) {
        const big = a.share > 0.012;
        put(`sea-${seas++}`, big ? 'ocean' : 'sea', big ? `${name()} Sea` : `Lake ${name()}`, big ? `Sea, ${percent(a.share)}` : 'Lake', best(1, 0)[0], big ? 55 : 28);
      }
    }
  } else {
    // Dry worlds have no coasts, so the plains and highlands carry the names
    const cells = every(7, () => true);
    const words = { low: ['Plain', 'Basin', 'Flats', 'Expanse'], high: ['Highlands', 'Plateau', 'Uplands', 'Rise'] };
    spread(cells, (i) => (height[i] < -0.05 ? -height[i] * awayFromPoles(i, cos) : 0), 5, 40).forEach((i, k) =>
      put(`plain-${k}`, 'region', `${name()} ${rng.pick(words.low)}`, 'Lowland', i, 70 - k));
    spread(cells, (i) => (height[i] > 0.15 ? height[i] * awayFromPoles(i, cos) : 0), 4, 40, places).forEach((i, k) =>
      put(`upland-${k}`, 'region', `${name()} ${rng.pick(words.high)}`, 'Highland', i, 65 - k));
  }

  // The largest stretch of each kind of country
  if (family === 'living') {
    const words: [Terrain, string, string][] = [
      ['desert', 'Desert', 'Desert'], ['jungle', 'Jungle', 'Rainforest'], ['forest', 'Forest', 'Forest'], ['taiga', 'Wood', 'Cold forest'],
      ['scrub', 'Steppe', 'Dry plains'], ['ash', 'Waste', 'Ash plains'],
    ];
    const found = areas((i) => (words.some(([k]) => T[k] === terrain[i]) ? terrain[i] : -1), cos);
    for (const [key, word, note] of words) {
      const a = found.find((f) => f.kind === T[key]);
      if (!a || a.share < 0.004) continue;
      const i = spread(a.cells, (c) => 1 + awayFromPoles(c, cos) - Math.abs((c % 7) - 3) * 0.001, 1, 6, places)[0];
      if (i !== undefined) put(`country-${key}`, 'region', `${name()} ${word}`, `${note}, ${percent(a.share)}`, i, 40 + a.share * 100);
    }
  }

  const tall = (9 / Math.max(0.3, planet.gravityG)) * (0.6 + PROFILE[planet.biome].rough * 0.6);
  spread(every(1, (i) => !isSea(i) && height[i] > 0.5), (i) => height[i], 5, 14).forEach((i, k) =>
    put(`peak-${k}`, 'mountain', `Mount ${name()}`, `${(tall * height[i]).toFixed(1)} km high`, i, 34 - k));

  const ruined = planet.biome === 'Tomb' || planet.biome === 'Relic' || (planet.biome === 'Ecumenopolis' && planet.populationBillions <= 0);
  if (ruined || planet.anomaly) {
    spread(every(5, (i) => !isSea(i) && terrain[i] !== T.ice), (i) => 1 + ((i * 7919) % 1000) / 1000, ruined ? 5 : 1, 25, places).forEach((i, k) =>
      put(`ruin-${k}`, 'ruin', `${rng.pick(['Ruins of', 'The Vaults of', 'Fallen'])} ${name()}`, k === 0 && planet.anomaly ? planet.anomaly : 'Ruins of a dead civilization', i, 58 - k));
  }
  return places;
}

/** Natives by their age, and colonies by how well their people live. */
function developmentOf(planet: Planet): number {
  if (planet.populationBillions <= 0) return { Stone: 0, Bronze: 0.12, Industrial: 0.4, Atomic: 0.55, EarlySpace: 0.65 }[planet.techAge as string] ?? 0.6;
  return clamp(0.4 + (planet.society?.prosperity ?? 0.5) * 0.65, 0.4, 1);
}

const cellAt = (p: { lat: number; lon: number }) =>
  clamp(Math.floor(((90 - p.lat) / 180) * SURFACE_H), 0, SURFACE_H - 1) * SURFACE_W + clamp(Math.floor(((p.lon + 180) / 360) * SURFACE_W), 0, SURFACE_W - 1);

/** Gives the land the great shapes that some worlds have, and tells where they are. */
function shapeLand(planet: Planet, marks: Mark[], height: Float32Array, noise: ReturnType<typeof makeNoise>): Map<string, { lat: number; lon: number }> {
  const at = new Map<string, { lat: number; lon: number }>();
  for (const m of marks) {
    if (!m.shape) continue;
    const rng = new PRNG(`${planet.id}|${m.id}`);
    const mid = { lat: m.shape === 'ridge' ? 0 : rng.range(-34, 34), lon: rng.range(-160, 160) };
    const lean = rng.range(-0.35, 0.35);
    at.set(m.id, mid);
    for (let y = 0; y < SURFACE_H; y++) {
      const lat = latOf(y);
      const cos = Math.cos((lat * Math.PI) / 180);
      for (let x = 0; x < SURFACE_W; x++) {
        const i = y * SURFACE_W + x;
        const lon = lonOf(x);
        const east = ((lon - mid.lon + 540) % 360) - 180;
        if (m.shape === 'ridge') {
          const lo = (lon * Math.PI) / 180;
          const wander = noise(Math.cos(lo) * 2 + 7, Math.sin(lo) * 2, 3, 3) * 7;
          height[i] += 1.15 * Math.exp(-(((lat - wander) / 4.2) ** 2));
        } else if (m.shape === 'canyon') {
          if (Math.abs(east) > 48) continue;
          const off = lat - mid.lat - east * lean - noise(east * 0.06, 5, 1, 4) * 9;
          const wide = 3.4 * (1 - (east / 48) ** 2) + 0.4;
          if (Math.abs(off) < wide * 1.5) height[i] += Math.abs(off) < wide ? -0.95 * (1 - (off / wide) ** 4) : 0.12;
        } else {
          const d = Math.hypot(east * cos, lat - mid.lat) / (m.shape === 'bowl' ? 29 : m.shape === 'crater' ? 5.5 : 9);
          if (d >= 1.35) continue;
          if (m.shape === 'peak') height[i] = Math.max(height[i], height[i] * Math.min(1, d) + 1.5 * Math.max(0, 1 - d) ** 0.7);
          else height[i] += (d < 1 ? d ** 4 * 0.75 - 0.5 : 0.25 * (1 - (d - 1) / 0.35)) * (m.shape === 'bowl' ? 1.2 : 0.85);
        }
      }
    }
  }
  return at;
}

/** Finds a place for whatever is remarkable about a world, clear of its cities. */
function placeMarks(planet: Planet, marks: Mark[], taken: Place[], height: Float32Array, terrain: Uint8Array, shore: Int16Array | null, isSea: (i: number) => boolean, shaped?: Map<string, { lat: number; lon: number }>): Place[] {
  const used = taken.filter((p) => p.reach !== undefined);
  const cities = used.filter((p) => p.kind === 'city' || p.kind === 'capital');
  return marks.map((m, order): Place => {
    const rng = new PRNG(`${planet.id}|${m.id}`);
    let at = m.id === 'wonder-skyElevator' ? { lat: 0, lon: elevatorLon(planet.id) } : shaped?.get(m.id);
    if (!at && m.kind === 'stronghold' && cities.length) {
      // Local powers sit at the edge of a large city
      const city = cities[rng.int(0, Math.min(2, cities.length - 1))];
      for (let k = 0; k < 14 && !at; k++) {
        const turn = rng.range(0, Math.PI * 2), far = (city.reach ?? 1) * 0.85 + m.reach * 0.6;
        const lat = city.lat + Math.sin(turn) * far, lon = city.lon + (Math.cos(turn) * far) / Math.cos((city.lat * Math.PI) / 180);
        if (Math.abs(lat) < 80 && !isSea(cellAt({ lat, lon })) && used.every((u) => u === city || degreesApart(u, { lat, lon }) > (u.reach ?? 0) + m.reach)) at = { lat, lon: ((lon + 540) % 360) - 180 };
      }
    }
    if (!at) {
      let most = -Infinity;
      for (let k = 0; k < 420; k++) {
        const lat = m.at === 'pole' ? rng.pick([1, -1]) * rng.range(66, 76) : (Math.asin(rng.range(-0.86, 0.86)) * 180) / Math.PI;
        const lon = rng.range(-179, 179);
        const i = cellAt({ lat, lon });
        const wet = isSea(i);
        const room = Math.min(40, ...used.map((u) => degreesApart(u, { lat, lon }) - (u.reach ?? 0) - m.reach));
        const deep = shore ? Math.min(m.reach * 1.33, shore[i]) / (m.reach * 1.33) : 1;
        const s =
          Math.min(0, room) * 0.6 + rng.next() * 0.5 + deep * 1.4 +
          (m.at === 'sea' ? (wet ? 4 : 0) : m.at === 'any' || m.at === 'pole' ? 2 : wet ? -4 : 0) +
          (m.at === 'high' ? height[i] * 2 : 0) + (terrain[i] === T.ice && m.at === 'land' ? -1 : 0);
        if (s > most) [most, at] = [s, { lat, lon }];
      }
    }
    const made: Place = { id: m.id, kind: m.kind, name: m.name, note: m.note, reach: m.look ? m.reach : m.shape === 'bowl' ? 12 : m.reach, weight: m.weight - order * 0.1, look: m.look, hue: m.hue, at: m.at, ...at! };
    if (m.look) used.push(made);
    return made;
  });
}

/** Ports, pits, and power fields that a star-faring people builds outside its cities. */
function buildSites(planet: Planet, cities: Place[], height: Float32Array, terrain: Uint8Array, shore: Int16Array, isSea: (i: number) => boolean): Place[] {
  if (planet.populationBillions <= 0 || cities.length === 0) return [];
  const rng = new PRNG(`${planet.id}|sites`);
  const jobs = planet.society?.jobs;
  // Inland, so that nothing hangs over the water, unless the world has no such place
  const inland = every(3, (i) => !isSea(i) && terrain[i] !== T.ice && shore[i] >= 3);
  const land = inland.length > 200 ? inland : every(1, (i) => !isSea(i) && terrain[i] !== T.ice);
  /** Distance from each of those spots to the nearest street or site */
  const free = new Float32Array(land.length).fill(180);
  const block = (p: Place) => land.forEach((i, k) => (free[k] = Math.min(free[k], degreesApart(p, spot(i)) - (p.reach ?? 0) * 1.1)));
  cities.forEach(block);
  const sites: Place[] = [];
  const site = (kind: SiteKind, title: string, note: string, reach: number, score: (i: number) => number, id = `site-${kind}`) => {
    const name = `${speak(rng, planet.tongue, 'place')} ${title}`;
    // Clear of the streets, but near enough to a city to be of use
    let best = -1, most = -Infinity;
    land.forEach((i, k) => {
      if (free[k] < reach) return;
      const s = score(i) - free[k] / 14;
      if (s > most) [best, most] = [i, s];
    });
    if (best < 0) return;
    const made: Place = { id, kind, name, note, reach, weight: 50 - sites.length, ...spot(best) };
    sites.push(made);
    block(made);
  };
  const toCapital = (i: number) => -degreesApart(cities[0], spot(i)) / 12;
  if (planet.techAge === 'FTL') site('spaceport', 'Spaceport', 'Spaceport', 1.7, (i) => toCapital(i) - height[i] * 2);
  if (planet.minerals >= 5 && (jobs?.extraction ?? 0.2) >= 0.12) site('mine', rng.pick(['Pit', 'Mines', 'Diggings']), 'Open-pit mine', 1.3 + planet.minerals * 0.07, (i) => Math.min(0.6, height[i]) * 3);
  if (planet.energy >= 5) site('power', rng.pick(['Solar Fields', 'Array', 'Power Fields']), 'Solar power fields', 1.3 + planet.energy * 0.08, (i) => (terrain[i] === T.desert ? 1.5 : terrain[i] === T.scrub ? 1 : 0) - height[i]);
  if ((jobs?.research ?? 0) >= 0.09) site('lab', rng.pick(['Observatory', 'Institute', 'Laboratories']), 'Research complex', 1.1, (i) => height[i] * 1.5);
  if ((jobs?.military ?? 0) >= 0.05 || (planet.garrison ?? 0) > planet.populationBillions * 0.012) site('base', rng.pick(['Garrison', 'Fortress', 'Barracks']), 'Military base', 1.2, (i) => -height[i]);
  const works = planet.specialty && WORKS[planet.specialty.kind];
  if (works) {
    const { depth, kind } = planet.specialty!;
    const own = new PRNG(`${planet.id}|works`);
    const reach = works.reach * (0.7 + depth * 0.15);
    const high = kind === 'mining' || kind === 'fortress' || kind === 'university', shoreward = kind === 'pleasure';
    for (let k = 0; k < works.many + depth * 2; k++) {
      const near = cities[k % cities.length];
      site(works.kind, own.pick(works.titles), works.note, reach * own.range(0.75, 1.1),
        (i) => -degreesApart(near, spot(i)) / 9 + (high ? Math.min(0.6, height[i]) * 2 : -height[i] * 2) - (shoreward ? shore[i] / 6 : 0), `work-${k}`);
    }
  }
  return sites;
}

/** The cheapest ways over land from each city to its neighbours. */
function layRoads(cities: Place[], height: Float32Array, terrain: Uint8Array, isSea: (i: number) => boolean, cos: Float32Array): Surface['roads'] {
  const cost = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const owner = new Int8Array(N).fill(-1);
  const queue: number[][] = [];
  const push = (i: number) => (queue[Math.floor(cost[i])] ??= []).push(i);
  cities.forEach((c, k) => {
    const i = cellAt(c);
    cost[i] = 0;
    owner[i] = k;
    push(i);
  });
  // All cities spread at once. Where two of them meet is the middle of the road between them.
  const meet = new Map<string, { a: number; b: number; total: number }>();
  for (let level = 0; level < queue.length; level++) {
    const cells = queue[level];
    if (!cells) continue;
    for (let q = 0; q < cells.length; q++) {
      const i = cells[q];
      if (Math.floor(cost[i]) !== level) continue;
      const x = i % SURFACE_W, y = Math.floor(i / SURFACE_W);
      for (let dy = -1; dy <= 1; dy++) {
        if (y + dy < 0 || y + dy >= SURFACE_H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const j = (y + dy) * SURFACE_W + ((x + dx + SURFACE_W) % SURFACE_W);
          if (j === i || isSea(j)) continue;
          const next = cost[i] + Math.hypot(dx * cos[y], dy) * (2 + Math.max(0, height[j]) * 10 + (terrain[j] === T.ice ? 6 : 0)) + 0.1;
          if (next < cost[j] && (owner[j] < 0 || owner[j] === owner[i])) {
            cost[j] = next;
            from[j] = i;
            owner[j] = owner[i];
            push(j);
          } else if (owner[j] !== owner[i]) {
            const [a, b] = owner[i] < owner[j] ? [i, j] : [j, i];
            const key = `${owner[a]}-${owner[b]}`;
            const total = cost[a] + cost[b];
            if (total < (meet.get(key)?.total ?? 420)) meet.set(key, { a, b, total });
          }
        }
      }
    }
  }
  const group = cities.map((_, k) => k);
  const rootOf = (k: number): number => (group[k] === k ? k : rootOf(group[k]));
  const roads: Surface['roads'] = [];
  for (const { a, b, total } of [...meet.values()].sort((p, q) => p.total - q.total)) {
    const [ra, rb] = [rootOf(owner[a]), rootOf(owner[b])];
    if (ra === rb && total > 90) continue;
    group[ra] = rb;
    const cells: number[] = [];
    for (let i = a; i >= 0; i = from[i]) cells.unshift(i);
    for (let i = b; i >= 0; i = from[i]) cells.push(i);
    let lastX = cells[0] % SURFACE_W;
    const raw = cells.map((i): [number, number] => {
      // Keeps counting past the edge of the map, so that no road jumps across it
      lastX += ((((i % SURFACE_W) - lastX) % SURFACE_W) + SURFACE_W * 1.5) % SURFACE_W - SURFACE_W / 2;
      return [lastX, Math.floor(i / SURFACE_W)];
    });
    const points = raw.map(([x, y], k): [number, number] => {
      const w = Math.min(3, k, raw.length - 1 - k);
      if (w === 0) return [x, y];
      const near = raw.slice(k - w, k + w + 1);
      return [near.reduce((n, p) => n + p[0], 0) / near.length, near.reduce((n, p) => n + p[1], 0) / near.length];
    });
    roads.push({ points, main: owner[a] < 4 && owner[b] < 7 });
  }
  return roads;
}

interface Settling {
  planet: Planet;
  height: Float32Array;
  terrain: Uint8Array;
  shore: Int16Array;
  isSea: (i: number) => boolean;
  wetness: Float32Array;
  heat: (i: number) => number;
  rivers: Surface['rivers'];
}

/** Puts cities where people would: on mild, watered, low ground by rivers and coasts. */
function settle({ planet, height, terrain, shore, isSea, wetness, heat, rivers }: Settling): Place[] {
  const people = planet.populationBillions;
  const natives = people <= 0 && planet.nativeSpeciesId !== null && planet.techAge !== 'None';
  if (people <= 0 && !natives && !planet.cities?.length) return [];
  const rng = new PRNG(`${planet.id}|cities`);
  // A world with a recorded past has the cities of that past, and the ruins
  const known = natives ? undefined : planet.cities?.length ? planet.cities : undefined;
  const many = known ? known.length : natives ? 5 : cityCount(planet);

  const fresh = new Float32Array(N);
  for (const r of rivers) for (const [x, y] of r.points) fresh[y * SURFACE_W + x] = 0.35 + (r.points[0][0] === x ? 0.2 : 0);
  const land = every(1, (i) => !isSea(i) && terrain[i] !== T.ice && height[i] < 0.6);
  const cells = land.length > 0 ? land : every(3, () => true);
  const luck = new Map<number, number>();
  const score = (i: number) =>
    2 + fresh[i] + (shore[i] < 3 ? 0.4 : 0) - Math.abs(heat(i) - 17) / 45 - Math.abs(wetness[i] - 0.55) * 0.7 - height[i] * 0.8 +
    (luck.get(i) ?? luck.set(i, rng.next() * 0.35).get(i)!);
  let picked = spread(cells, score, many, 13);
  if (picked.length < Math.min(many, 4)) picked = spread(cells, score, many, 4);

  // Each city is somewhat smaller than the one before, and part of the people live outside the named ones
  const stands = picked.map((_, k) => !known || known[k].until === undefined);
  const shares = cityShares(stands.filter(Boolean).length, planet.biome === 'Ecumenopolis');
  const word = natives
    ? { Stone: 'Camp', Bronze: 'Walled town', Industrial: 'Industrial city' }[planet.techAge as string] ?? 'City'
    : '';
  const comfort = 0.7 + (planet.society?.prosperity ?? 0.5) * 0.45;
  const crowd = ({ hive: 1.4, garden: 0.55, memorial: 0.7, penal: 0.7 } as Partial<Record<SpecialtyKind, number>>)[planet.specialty?.kind as SpecialtyKind] ?? 1;
  const size = (n: number) => clamp((1.3 + 6 * n ** 0.5) * comfort * crowd, 0.7, 14) * (planet.biome === 'Ecumenopolis' ? 0.42 : 1);
  const rank = (n: number) => (planet.biome === 'Ecumenopolis' ? 'City district' : n >= 0.8 ? 'Megacity' : n >= 0.15 ? 'Metropolis' : n >= 0.02 ? 'City' : n >= 0.002 ? 'Town' : n >= 0.0002 ? 'Village' : 'Outpost');
  const order = picked.map((_, k) => stands.slice(0, k).filter(Boolean).length);
  return picked.map((i, k): Place | null => {
    const name = speak(rng, planet.tongue, 'place') + (rng.chance(0.2) ? rng.pick([' Landing', ' Port', ' Gate', ' Hold', ' Reach']) : '');
    const city = known?.[k];
    if (city && stands[k] && people <= 0) return null;
    if (city && !stands[k]) return { id: `city-${k}`, kind: 'ruin', name: `Ruins of ${city.name}`, note: `Abandoned in Year ${city.until}`, ...spot(i), weight: 44 - k, city: k };
    const rankOf = order[k];
    const mine = natives ? 0 : people * shares[rankOf];
    const capital = rankOf === 0 && !(natives && planet.techAge === 'Stone');
    const burned = city && inRuins(city);
    return {
      id: `city-${k}`,
      kind: capital ? 'capital' : 'city',
      name: city?.name ?? name,
      note: (capital ? (natives ? 'Largest settlement' : `Capital, ${rank(mine).toLowerCase()}`) : natives ? word : rank(mine)) + (burned ? `, partly in ruins since Year ${burned.year}` : ''),
      ...(city && { city: k }),
      ...spot(i),
      people: natives ? undefined : mine,
      reach: natives ? ({ Stone: 0.6, Bronze: 0.9, Industrial: 1.6, Atomic: 2.3 }[planet.techAge as string] ?? 2.6) * (capital ? 1.4 : 1) : size(mine),
      weight: capital ? 120 : 62 - rankOf * 2,
    };
  }).filter((x) => x !== null);
}
