import { cultureOf } from '../sim/cultures';
import { appearanceOf } from '../sim/features';
import { hashString, PRNG } from '../sim/prng';
import { SURFACE_H, SURFACE_W, TERRAIN_KEYS, type Place, type Surface, type Terrain } from '../sim/surface';
import { SPECTRAL_META } from '../sim/systems';
import { speak } from '../sim/tongue';
import { buildStyle, hex, type BuildStyle } from '../render/plan';
import { yardOf } from '../render/shipDesign';
import type { Empire, GalaxyData, Planet, PlanetBiome, StarSystem } from '../types/galaxy';
import type { Works } from './land';
import type { BattleMap, Make } from './maps';
import type { Setting } from './setting';
import type { RGB } from './tile';
import { moodOf } from './world';

/** What every catalogue of battle maps needs: the ground a place stands on, who built there, and what it is called. */

export type Tone = Works['tone'];
export const NOBODY = '#7f8b9c';
export const pickOf = (seed: string) => new PRNG(hashString(seed));
export const nationOf = (g: GalaxyData, id: string | null | undefined): Empire | null => g.empires.find((e) => e.id === id) ?? null;
export const styleOf = (g: GalaxyData, e: Empire | null): BuildStyle => buildStyle(g.species.find((s) => s.id === e?.speciesId), e);
export const starOf = (g: GalaxyData, id: string) => g.systems.find((s) => s.id === id);
export const tones: Record<Tone, number> = { rich: 0.08, plain: 0.35, poor: 0.62 };

// ---------------------------------------------------------------- the ground

/** What the map of the world shows at a place, as ground to stand on. */
export const GROUND: Partial<Record<Terrain, PlanetBiome>> = {
  forest: 'Continental', jungle: 'Tropical', taiga: 'Alpine', tundra: 'Tundra', ice: 'Arctic', seaIce: 'Arctic', grass: 'Continental', scrub: 'Savanna', desert: 'Desert', mountain: 'Alpine',
  ash: 'Tomb', acid: 'Toxic', haze: 'Toxic', crag: 'Toxic', lava: 'Molten', basalt: 'Molten', cinder: 'Molten', dust: 'Barren', regolith: 'Barren', frost: 'Frozen', crust: 'Frozen',
};
/** Worlds that look alike everywhere, whatever the map says */
export const WHOLE = new Set<PlanetBiome>(['Ecumenopolis', 'Gaia', 'Relic', 'Tomb', 'GasGiant', 'IceGiant', 'Shattered', 'Barren', 'BarrenCold', 'Frozen', 'Molten', 'Toxic']);

export function groundAt(planet: Planet, surface: Surface | null, place: Pick<Place, 'lat' | 'lon'> | null): PlanetBiome {
  if (!surface || !place || WHOLE.has(planet.biome)) return planet.biome;
  const votes = new Map<PlanetBiome, number>();
  for (let r = 0; r < 5; r++) for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2, lat = place.lat + Math.sin(a) * r, lon = place.lon + (Math.cos(a) * r) / Math.max(0.2, Math.cos((place.lat * Math.PI) / 180));
    const x = Math.floor(((((lon + 180) % 360) + 360) % 360 / 360) * SURFACE_W) % SURFACE_W, y = Math.max(0, Math.min(SURFACE_H - 1, Math.floor(((90 - lat) / 180) * SURFACE_H)));
    const b = GROUND[TERRAIN_KEYS[surface.terrain[y * SURFACE_W + x]]];
    if (b) votes.set(b, (votes.get(b) ?? 0) + 1 / (r + 1));
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? planet.biome;
}

export function landOf(planet: Planet, biome = planet.biome): NonNullable<Setting['land']> {
  const a = appearanceOf(planet), flora = a.flora && !['Arctic', 'Frozen', 'Barren', 'BarrenCold', 'Molten', 'Shattered'].includes(biome) ? (a.flora.map((v) => v / 255) as unknown as RGB) : undefined;
  return { biome, flora, wet: Math.max(0.35, Math.min(1.7, 0.5 + planet.hydrospherePct / 80)) * a.wet || 1, airless: planet.atmosphere === 'None' || planet.atmosphere === 'Trace' };
}

/** What a world looks like from a window in orbit */
export const FROM_ORBIT: Record<PlanetBiome, string> = {
  Desert: '#c99a5c', Arid: '#b8824e', Savanna: '#a99a54', Ocean: '#2f6fa8', Continental: '#4a7f8c', Tropical: '#3d8a5c', Arctic: '#c4dbe6', Alpine: '#8ea4a8', Tundra: '#8d9488', Gaia: '#4aa58a', Tomb: '#7a705f', Relic: '#7d8a74', Ecumenopolis: '#5b6480',
  Molten: '#c4562a', Toxic: '#9aa03a', Barren: '#8b8178', BarrenCold: '#9aa0a6', Frozen: '#b9d6e6', GasGiant: '#c99a6c', IceGiant: '#7fbfd0', Shattered: '#7a6a66',
};

// ---------------------------------------------------------------- settings

export interface Look { title: string; about: string; empire?: Empire | null; tone?: Tone; wear?: number; style?: BuildStyle; tint?: string; facts?: [string, string][] }

export function setting(g: GalaxyData, seed: string, system: StarSystem | undefined, l: Look): Setting {
  const e = l.empire ?? null;
  return {
    seed: `${g.config.seed}|${seed}`, title: l.title, about: l.about, facts: [...(e ? [['Held by', e.name] as [string, string]] : []), ...(l.facts ?? [])],
    yard: e ? yardOf(e) : undefined, style: l.style ?? styleOf(g, e), tint: hex(l.tint ?? e?.color, NOBODY), wear: l.wear ?? tones[l.tone ?? 'plain'], time: 'day', sun: system ? SPECTRAL_META[system.spectralClass].color : undefined,
  };
}
export const onWorld = (g: GalaxyData, seed: string, planet: Planet, l: Look, biome?: PlanetBiome): Setting => ({ ...setting(g, `${planet.id}|${seed}`, starOf(g, planet.systemId), l), land: landOf(planet, biome), mood: moodOf(planet) });
export const inOrbit = (s: Setting, system: StarSystem | undefined, planet?: Planet): Setting => {
  const p = planet ?? system?.planets.find((x) => x.populationBillions > 0) ?? system?.planets[0];
  return p ? { ...s, planet: FROM_ORBIT[p.biome] } : s;
};
export const map = (id: string, label: string, set: Setting, make: Make, more: Partial<BattleMap> = {}): BattleMap => ({ id, label, set, make, ...more });
/** The same map found in another state, or with someone else in it */
export const meeting = (m: BattleMap, name: string, note: string, state: BattleMap['state'] = 'quiet'): BattleMap => ({ ...m, others: { name, note }, state });

export const ownerOf = (g: GalaxyData, p: Planet) => nationOf(g, p.colonyEmpireId);
/** Ships that fly here: those of the nation, or of whoever is nearest */
export const shipsHere = (g: GalaxyData, system: StarSystem | undefined): Empire | null => {
  const own = nationOf(g, system?.empireId);
  if (own || !system) return own;
  return [...g.empires].filter((e) => e.status !== 'Extinct').map((e) => { const c = starOf(g, e.capitalSystemId); return { e, d: c ? Math.hypot(c.x - system.x, c.y - system.y) : 1e9 }; }).sort((a, b) => a.d - b.d)[0]?.e ?? null;
};
/** A row of names for taverns and shops, in the language of the place. */
export function named(planet: Planet, key: string) {
  const rng = pickOf(`${planet.id}|${key}|signs`), own = cultureOf(planet.tongue?.culture);
  const word = () => speak(rng, planet.tongue, 'family');
  return { word, inn: () => `${rng.pick(['The', 'Old', 'The'])} ${rng.pick(['Rusty', 'Drowned', 'Crooked', 'Quiet', 'Broken', 'Last', 'Lucky'])} ${rng.pick(['Anchor', 'Lamp', 'Spanner', 'Beacon', 'Kettle', 'Airlock', 'Bell'])}`, market: own ? own.places.market : 'Market', rng };
}

export const toneOf = (p: Planet): Tone => { const v = p.society?.prosperity ?? (p.populationBillions > 0 ? 0.4 : 0.3); return v > 0.62 ? 'rich' : v < 0.34 ? 'poor' : 'plain'; };

export interface Group { title: string; maps: BattleMap[] }
