import { describe, expect, it } from 'vitest';
import { generateGalaxy } from '../sim/generator';
import { DEFAULT_GALAXY_CONFIG, type Planet } from '../types/galaxy';
import { lookOf, moonLook, quickLook, type PlanetLook } from './planetLook';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'LOOK', systemsPerSubSector: 3 });
const planets = g.systems.flatMap((s) => s.planets);
const total = (a: Uint8Array | Uint32Array) => (a as Uint8Array).reduce((n, v) => n + v, 0);
const colors = (l: PlanetLook) => new Set(l.levels[0].pixels).size;
const crowded = (test: (p: Planet) => boolean) => planets.filter(test).sort((a, b) => b.populationBillions - a.populationBillions)[0];

describe('planets from orbit', () => {
  it('shows a varied surface at every size, with the same brightness', () => {
    const look = lookOf(crowded((p) => p.biome === 'Continental'));
    expect(colors(look)).toBeGreaterThan(1000);
    const mean = look.levels.map((l) => l.pixels.reduce((n, c) => n + ((c >> 8) & 255), 0) / l.pixels.length);
    for (const l of look.levels) expect(l.pixels.length).toBe(l.width * l.height);
    for (const m of mean) expect(Math.abs(m - mean[0])).toBeLessThan(2);
  });

  it('gives lights to peopled worlds, clouds to worlds with air, and neither to dead rocks', () => {
    const living = lookOf(crowded((p) => p.populationBillions > 0));
    expect(total(living.levels[0].glow)).toBeGreaterThan(0);
    expect(total(living.levels[0].clouds)).toBeGreaterThan(0);
    const rock = lookOf({ ...(planets.find((p) => p.biome === 'Barren' && p.atmosphere === 'None') ?? { ...planets.find((p) => p.biome === 'Barren')!, atmosphere: 'None' as const }), character: undefined });
    expect(total(rock.levels[0].glow)).toBe(0);
    expect(total(rock.levels[0].clouds)).toBe(0);
    expect(rock.air).toBeNull();
  });

  it('has stand-ins and moons that are more than one color', () => {
    expect(colors(quickLook(planets[0], { fill: '#22c55e', shade: '#14532d' }))).toBeGreaterThan(50);
    for (const biome of ['Barren', 'Ice', 'Volcanic', 'Oceanic', 'Toxic'] as const) expect(colors(moonLook(biome))).toBeGreaterThan(50);
  });
});
