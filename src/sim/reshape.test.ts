import { describe, expect, it } from 'vitest';
import { regenerateHistory } from '../edit/regenerate';
import { buildGalaxySVG, parseGalaxyJSON } from '../export/exporters';
import { fingerprint, readShareHash, shareHash } from '../export/share';
import { DEFAULT_GALAXY_CONFIG, type GalaxyConfig, type GalaxyData, type GalaxyPreset, type LayerVisibility } from '../types/galaxy';
import { focusOn, tierNames } from './focus';
import { generateGalaxy } from './generator';
import { runGravitySimulation } from './gravity';
import { advanceHistory } from './history';
import { decodeShape, encodeShape, isShape, layStars, SHAPE_GRID, STARTING_SHAPE } from './reshape';

const small: GalaxyConfig = { ...DEFAULT_GALAXY_CONFIG, seed: 'SHAPES', systemsPerSubSector: 2, historyYears: 1000 };
const SHAPES: GalaxyPreset[] = ['satellites', 'irregular', 'shattered', 'twin-cores', 'tidal-tail', 'custom'];
const layers = new Proxy({}, { get: () => true }) as unknown as LayerVisibility;

/** Every star can be reached from every other */
function connected(g: GalaxyData) {
  const next = new Map<string, string[]>(g.systems.map((s) => [s.id, []]));
  for (const l of g.hyperlanes) {
    next.get(l.from)!.push(l.to);
    next.get(l.to)!.push(l.from);
  }
  const seen = new Set([g.systems[0].id]);
  for (const id of seen) for (const n of next.get(id)!) seen.add(n);
  return seen.size === g.systems.length;
}

describe('galaxy shapes', () => {
  it('leaves the shapes that gravity makes alone', () => {
    for (const preset of ['spiral', 'ring'] as const) {
      const config = { ...small, preset, simSteps: 24 };
      expect(layStars(config)).toEqual(runGravitySimulation(config));
      expect(layStars({ ...config, scope: 'galaxy' }).particles).toEqual(layStars(config).particles);
    }
  });

  it.each(SHAPES)('lays out a %s galaxy inside the map and clear of its cores', (preset) => {
    const config = { ...DEFAULT_GALAXY_CONFIG, preset, simSteps: 24 };
    const g = layStars(config);
    expect(g.particles).toHaveLength(540);
    for (const p of g.particles) {
      expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(g.radius * 0.961);
      for (const c of g.cores) expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeGreaterThan(c.clearanceRadius * 0.9);
    }
    expect(g.cores).toHaveLength({ 'twin-cores': 2, satellites: 1, 'tidal-tail': 1 }[preset as string] ?? 0);
    expect(g.dustClouds.every((d) => Number.isFinite(d.x) && Number.isFinite(d.y))).toBe(true);
    // The replay ends where the finished map begins
    const end = g.formationFrames[g.formationFrames.length - 1].positions;
    g.particles.forEach((p, i) => expect(Math.hypot(end[i * 3] - p.x, end[i * 3 + 1] - p.y)).toBeLessThan(0.01));
    expect(layStars(config).particles).toEqual(g.particles);
  });

  it.each(SHAPES)('writes a history for a %s galaxy, and draws it', (preset) => {
    const g = generateGalaxy({ ...small, preset });
    expect(connected(g)).toBe(true);
    expect(g.empires.length).toBeGreaterThan(1);
    for (const mode of ['political', 'regions'] as const) expect(buildGalaxySVG(g, layers, g.currentYear, mode)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('puts stars where they are drawn, however little that is', () => {
    const left = encodeShape(Array.from({ length: SHAPE_GRID ** 2 }, (_, i) => i % SHAPE_GRID < SHAPE_GRID / 2 - 2));
    expect(layStars({ ...small, preset: 'custom', shape: left }).particles.every((p) => p.x < 0)).toBe(true);
    const dot = encodeShape(Array.from({ length: SHAPE_GRID ** 2 }, (_, i) => i % SHAPE_GRID < 4 && i < SHAPE_GRID * 4));
    for (const shape of [dot, encodeShape([]), 'nonsense']) expect(layStars({ ...small, preset: 'custom', shape }).particles).toHaveLength(216);
    expect(encodeShape(decodeShape(left))).toBe(left);
    expect(isShape(STARTING_SHAPE) && !isShape(STARTING_SHAPE + '0') && !isShape(7)).toBe(true);
  });
});

describe('maps of a quadrant or sector', () => {
  const sector = generateGalaxy({ ...small, scope: 'sector', aggressionFactor: 1 });
  const quadrant = generateGalaxy({ ...small, scope: 'quadrant', aggressionFactor: 1 });

  it('fills the map with as many stars as a whole galaxy', () => {
    for (const g of [sector, quadrant]) {
      expect(g.systems).toHaveLength(216);
      expect(connected(g)).toBe(true);
      expect(g.parentName).toBeTruthy();
      expect(g.name).toMatch(/ (Sector|Quadrant)$/);
      expect(g.quadrants.some((q) => q.name === 'Alpha Quadrant')).toBe(false);
      expect(Object.values(tierNames(g.config))).not.toContain('Quadrant');
    }
    expect(sector.cores).toEqual([]);
    // The heart of the galaxy sits at the edge of a quadrant
    expect(Math.hypot(quadrant.cores![0].x, quadrant.cores![0].y)).toBeGreaterThan(quadrant.radius * 0.8);
    expect(sector.travel!.radiusLy).toBeLessThan(quadrant.travel!.radiusLy);
  });

  it('has ways out, and things come in through them', () => {
    for (const g of [sector, quadrant]) {
      expect(g.gateways!.length).toBeGreaterThanOrEqual(3);
      const wild = new Set(g.wilds!.flatMap((w) => w.systemIds));
      for (const gate of g.gateways!) {
        const from = g.systems.find((s) => s.id === gate.systemId)!;
        expect(Math.hypot(gate.x - from.x, gate.y - from.y)).toBeCloseTo(190, 0);
        expect(wild.has(from.id)).toBe(false);
      }
      expect(g.gateways!.some((x) => x.arrivals > 0)).toBe(true);
      expect(g.events.some((e) => e.title.startsWith('Road to the'))).toBe(true);
      expect(buildGalaxySVG(g, layers, g.currentYear, 'political')).toContain(`To ${g.gateways![0].name}`);
      const region = g.subSectors.find((s) => s.systemIds.includes(g.gateways![0].systemId))!;
      expect(focusOn(g, { type: 'subSector', id: region.id }).focus!.exits.map((e) => e.name)).toContain(g.gateways![0].name);
    }
  });

  it('survives saving, more years, and a new history', () => {
    const opened = parseGalaxyJSON(JSON.stringify(quadrant));
    expect(opened.gateways).toEqual(quadrant.gateways);
    const before = JSON.stringify(sector);
    const later = advanceHistory(sector, 500);
    expect(JSON.stringify(sector)).toBe(before);
    const total = (g: GalaxyData) => g.gateways!.reduce((n, x) => n + x.arrivals, 0);
    expect(total(later)).toBeGreaterThan(total(sector));
    const again = regenerateHistory(sector, 'OTHER', false);
    expect(again.gateways!.map((x) => x.name)).toEqual(sector.gateways!.map((x) => x.name));
    const known = new Set(again.species.map((s) => s.id));
    for (const p of again.systems.flatMap((s) => s.planets)) for (const id of Object.keys(p.demographics ?? {})) expect(known.has(id)).toBe(true);
  });

  it('can be shared as a link, like the new shapes', () => {
    const drawn = { ...small, preset: 'custom' as const, shape: encodeShape(Array.from({ length: SHAPE_GRID ** 2 }, (_, i) => i % 3 !== 0)) };
    for (const g of [sector, { ...sector, config: drawn }]) {
      const back = readShareHash(shareHash(g)!)!;
      expect(back.config).toMatchObject({ preset: g.config.preset, seed: g.config.seed });
      expect(back.config.scope).toBe(g.config.scope);
      expect(back.config.shape).toBe(g.config.shape);
    }
    expect(fingerprint(generateGalaxy(readShareHash(shareHash(sector)!)!.config))).toBe(fingerprint(sector));
    expect(readShareHash('seed=x&preset=custom&shape=zz&scope=universe')!.config).toMatchObject({ preset: 'custom' });
  });
});
