import { recreate } from '../state/simJobs';
import { MESSAGE_RULES, SHIP_SPEEDS } from '../sim/distance';
import { INTERVENTIONS } from '../sim/interventions';
import { isShape, STARTING_SHAPE } from '../sim/reshape';
import { hashString } from '../sim/prng';
import { MAX_WILD } from '../sim/wilds';
import { readCustomSpecies } from '../sim/species';
import { MAP_STYLES } from '../render/mapStyle';
import { DEFAULT_GALAXY_CONFIG, type GalaxyConfig, type GalaxyData, type GalaxyPreset, type Intervention, type MapStyleId, type MessageRule, type ShipSpeed } from '../types/galaxy';

/**
 * Links that recreate a galaxy from its settings. Only a galaxy nobody has changed can be shared
 * this way; the link carries a checksum so the reader is told if theirs came out differently.
 */

const PRESETS: GalaxyPreset[] = ['spiral', 'barred-spiral', 'ring', 'elliptical', 'colliding', 'satellites', 'irregular', 'shattered', 'twin-cores', 'tidal-tail', 'custom'];

/** Allowed range of each setting, so a crafted link cannot ask for a galaxy that hangs the browser. */
const LIMITS: Record<Exclude<keyof GalaxyConfig, 'seed' | 'preset' | 'scope' | 'shape' | 'interventions' | 'customSpecies' | 'ships' | 'messages' | 'humans'>, [min: number, max: number, whole?: boolean]> = {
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
  earthCultures: [0, 1],
};

/** Longest time a link may ask to be simulated after generation */
const MOST_FURTHER = 10000;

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
  if (g.edited || g.playerCopy || (g.advances ?? []).reduce((a, b) => a + b, 0) > MOST_FURTHER || (g.advances?.length ?? 0) > 500 || (g.config.interventions?.length ?? 0) > 40) return null;
  const q = new URLSearchParams({ seed: g.config.seed });
  if (g.config.preset !== DEFAULT_GALAXY_CONFIG.preset) q.set('preset', g.config.preset);
  if (g.config.scope && g.config.scope !== 'galaxy') q.set('scope', g.config.scope);
  if (g.config.preset === 'custom') q.set('shape', g.config.shape ?? STARTING_SHAPE);
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    // Maps saved before a setting existed have no value for it
    if ((g.config[key] ?? DEFAULT_GALAXY_CONFIG[key]) !== DEFAULT_GALAXY_CONFIG[key]) q.set(key, String(g.config[key]));
  }
  if (g.config.ships && g.config.ships !== 'standard') q.set('ships', g.config.ships);
  if (g.config.messages && g.config.messages !== 'courier') q.set('messages', g.config.messages);
  // Always named, because links made before these settings existed must keep opening galaxies without them
  q.set('wildSpace', String(g.config.wildSpace ?? 0));
  q.set('earthCultures', String(g.config.earthCultures ?? 0));
  if (g.config.humans) q.set('humans', '1');
  if (g.config.interventions?.length) {
    q.set('changes', g.config.interventions.map((x) => [x.year, x.kind, x.nation ?? '', x.target ?? ''].join('.')).join('~'));
  }
  if (g.config.customSpecies?.length) q.set('species', JSON.stringify(g.config.customSpecies));
  if (g.advances?.length) q.set('further', g.advances.join('.'));
  if (g.style && g.style.preset !== 'deep-space') q.set('style', g.style.preset);
  q.set('check', fingerprint(g));
  return q.toString();
}

export interface SharedMap {
  config: GalaxyConfig;
  /** Years simulated after generation */
  advances?: number[];
  style?: MapStyleId;
  check: string | null;
}

export function readShareHash(hash: string): SharedMap | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const seed = q.get('seed')?.slice(0, 80);
  if (!seed) return null;
  const config: GalaxyConfig = { ...DEFAULT_GALAXY_CONFIG, wildSpace: 0, earthCultures: 0, humans: q.get('humans') === '1', seed };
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
  const [ships, messages] = [q.get('ships') ?? '', q.get('messages') ?? ''];
  if (Object.hasOwn(SHIP_SPEEDS, ships)) config.ships = ships as ShipSpeed;
  if (Object.hasOwn(MESSAGE_RULES, messages)) config.messages = messages as MessageRule;
  const interventions = (q.get('changes') ?? '').split('~').slice(0, 40).flatMap((part): Intervention[] => {
    const [year, kind, nation, target] = part.split('.');
    if (!/^\d{1,5}$/.test(year) || !Object.hasOwn(INTERVENTIONS, kind ?? '')) return [];
    const id = (x?: string) => (x && /^[\w-]{1,60}$/.test(x) ? x : undefined);
    return [{ year: Number(year), kind: kind as Intervention['kind'], nation: id(nation), target: id(target) }];
  });
  if (interventions.length) config.interventions = interventions;
  try {
    const species = readCustomSpecies(JSON.parse((q.get('species') ?? '[]').slice(0, 6000)));
    if (species.length) config.customSpecies = species;
  } catch {
    // A damaged link still opens the galaxy, without the designed species; the checksum notice says it differs
  }
  let left = MOST_FURTHER;
  const advances = (q.get('further') ?? '').split('.').slice(0, 500).map(Number).filter((n) => n >= 25 && n % 25 === 0 && (left -= n) >= 0);
  const style = q.get('style') as MapStyleId;
  return { config, ...(advances.length && { advances }), style: Object.keys(MAP_STYLES).includes(style) ? style : undefined, check: q.get('check') };
}

export const openShared = (shared: SharedMap) => finishShared(shared, recreate(shared.config, shared.advances));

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
