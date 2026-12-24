import { generateGalaxy } from '../sim/generator';
import { isShape, STARTING_SHAPE } from '../sim/reshape';
import { hashString } from '../sim/prng';
import { MAX_WILD } from '../sim/wilds';
import { MAP_STYLES } from '../render/mapStyle';
import { DEFAULT_GALAXY_CONFIG, type GalaxyConfig, type GalaxyData, type GalaxyPreset, type MapStyleId } from '../types/galaxy';

/**
 * Links that recreate a galaxy from its settings. Only a galaxy nobody has changed can be shared
 * this way; the link carries a checksum so the reader is told if theirs came out differently.
 */

const PRESETS: GalaxyPreset[] = ['spiral', 'barred-spiral', 'ring', 'elliptical', 'colliding', 'satellites', 'irregular', 'shattered', 'twin-cores', 'tidal-tail', 'custom'];

/** Allowed range of each setting, so a crafted link cannot ask for a galaxy that hangs the browser. */
const LIMITS: Record<Exclude<keyof GalaxyConfig, 'seed' | 'preset' | 'scope' | 'shape'>, [min: number, max: number, whole?: boolean]> = {
  coreMass: [0.4, 2.2],
  darkMatterHalo: [0.2, 1.8],
  angularMomentum: [0.2, 2],
  armCount: [2, 6, true],
  armStrength: [0, 1],
  clumpingGravity: [0, 1.2],
  simSteps: [10, 150, true],
  hyperlaneDensity: [0, 1],
  superSectorsPerQuadrant: [2, 5, true],
  sectorsPerSuperSector: [2, 4, true],
  subSectorsPerSector: [2, 4, true],
  systemsPerSubSector: [2, 8, true],
  historyYears: [500, 10000, true],
  lifeProbability: [0.15, 1],
  aggressionFactor: [0.1, 1],
  consolidationFactor: [0, 1],
  powerImbalance: [0, 1],
  crisisFactor: [0, 1],
  nationTarget: [0, 30, true],
  wildSpace: [0, MAX_WILD],
};

export function fingerprint(g: GalaxyData): string {
  const text = [
    g.name,
    ...g.systems.map((s) => `${s.name}:${Math.round(s.x)}:${Math.round(s.y)}:${s.empireId}`),
    ...g.empires.map((e) => e.name),
    g.events.length,
    g.currentYear,
  ].join('|');
  return hashString(text).toString(36);
}

/** The part of a share link after the #, or null when the settings alone cannot recreate the map. */
export function shareHash(g: GalaxyData): string | null {
  if (g.edited || g.playerCopy) return null;
  const q = new URLSearchParams({ seed: g.config.seed });
  if (g.config.preset !== DEFAULT_GALAXY_CONFIG.preset) q.set('preset', g.config.preset);
  if (g.config.scope && g.config.scope !== 'galaxy') q.set('scope', g.config.scope);
  if (g.config.preset === 'custom') q.set('shape', g.config.shape ?? STARTING_SHAPE);
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    // Maps saved before a setting existed have no value for it
    if ((g.config[key] ?? DEFAULT_GALAXY_CONFIG[key]) !== DEFAULT_GALAXY_CONFIG[key]) q.set(key, String(g.config[key]));
  }
  // Always named, because links made before wild space existed must keep opening galaxies without it
  q.set('wildSpace', String(g.config.wildSpace ?? 0));
  if (g.style && g.style.preset !== 'deep-space') q.set('style', g.style.preset);
  q.set('check', fingerprint(g));
  return q.toString();
}

export interface SharedMap {
  config: GalaxyConfig;
  style?: MapStyleId;
  check: string | null;
}

export function readShareHash(hash: string): SharedMap | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const seed = q.get('seed')?.slice(0, 80);
  if (!seed) return null;
  const config: GalaxyConfig = { ...DEFAULT_GALAXY_CONFIG, wildSpace: 0, seed };
  const preset = q.get('preset') as GalaxyPreset;
  if (PRESETS.includes(preset)) config.preset = preset;
  const scope = q.get('scope');
  if (scope === 'quadrant' || scope === 'sector') config.scope = scope;
  const shape = q.get('shape');
  if (preset === 'custom' && isShape(shape)) config.shape = shape;
  for (const [key, [min, max, whole]] of Object.entries(LIMITS) as [keyof typeof LIMITS, [number, number, boolean?]][]) {
    const raw = q.get(key);
    const n = raw === null || raw === '' ? NaN : Number(raw);
    if (Number.isFinite(n)) config[key] = Math.max(min, Math.min(max, whole ? Math.round(n) : n));
  }
  const style = q.get('style') as MapStyleId;
  return { config, style: Object.keys(MAP_STYLES).includes(style) ? style : undefined, check: q.get('check') };
}

export const openShared = (shared: SharedMap) => finishShared(shared, generateGalaxy(shared.config));

/** Styles a galaxy made from a link and checks that it is the one that was shared. */
export function finishShared(shared: SharedMap, made: GalaxyData): { galaxy: GalaxyData; notice?: string } {
  const galaxy = shared.style ? { ...made, style: { preset: shared.style } } : made;
  const same = !shared.check || shared.check === fingerprint(made);
  return {
    galaxy,
    notice: same
      ? undefined
      : 'This galaxy may differ from the one that was shared, because the link came from another version of Aether or another browser. Ask for the map file to get an exact copy.',
  };
}
