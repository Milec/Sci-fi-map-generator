import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type Planet, type PlanetBiome } from '../types/galaxy';
import { generateGalaxy } from './generator';
import { buildSurface, degreesApart, SURFACE_H, SURFACE_W, TERRAIN_KEYS, type Surface } from './surface';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'SURFACE', systemsPerSubSector: 4 });
const planets = g.systems.flatMap((s) => s.planets);
const made = new Map<PlanetBiome, { planet: Planet; surface: Surface }>();

beforeAll(() => {
  for (const planet of [...planets].sort((a, b) => b.populationBillions - a.populationBillions)) {
    if (!made.has(planet.biome)) made.set(planet.biome, { planet, surface: buildSurface(planet) });
  }
}, 60_000);

const isWater = (k: string) => ['deep', 'sea', 'seaIce', 'frost'].includes(k);

describe('planet surfaces', () => {
  it('covers every kind of world with sound values and as much water as its data says', () => {
    expect(made.size).toBeGreaterThan(12);
    for (const { planet, surface } of made.values()) {
      expect(surface.terrain.length).toBe(SURFACE_W * SURFACE_H);
      expect(surface.terrain.every((t) => t < TERRAIN_KEYS.length)).toBe(true);
      expect(surface.height.every((h) => h >= -1.001 && h <= 1.001)).toBe(true);
      expect(surface.heat.every((t) => t > -273)).toBe(true);
      expect(surface.climate).not.toMatch(/undefined|NaN/);
      expect(surface.places.length).toBeGreaterThan(0);
      const water = surface.cover.filter((c) => isWater(c.terrain)).reduce((n, c) => n + c.share, 0);
      expect(Math.abs(water - planet.hydrospherePct / 100)).toBeLessThan(0.03);
    }
  });

  it('puts cities on dry land and never counts more people than the world has', () => {
    for (const { planet, surface } of made.values()) {
      const cities = surface.places.filter((p) => p.kind === 'city' || p.kind === 'capital');
      if (planet.populationBillions <= 0) {
        if (!planet.nativeSpeciesId) expect(cities).toEqual([]);
        continue;
      }
      expect(cities.length).toBeGreaterThan(2);
      expect(cities.filter((c) => c.kind === 'capital').length).toBe(1);
      expect(cities.reduce((n, c) => n + c.people!, 0)).toBeLessThan(planet.populationBillions);
      for (const c of cities) {
        const x = Math.floor(((c.lon + 180) / 360) * SURFACE_W);
        const y = Math.floor(((90 - c.lat) / 180) * SURFACE_H);
        expect(isWater(TERRAIN_KEYS[surface.terrain[y * SURFACE_W + x]])).toBe(false);
        for (const o of cities) if (o !== c) expect(degreesApart(c, o)).toBeGreaterThan(3.9);
      }
    }
  });

  it('is colder at the poles, and rivers end in the sea', () => {
    const { surface } = made.get('Continental')!;
    const row = (y: number) => surface.heat.slice(y * SURFACE_W, (y + 1) * SURFACE_W).reduce((a, b) => a + b, 0) / SURFACE_W;
    expect(row(SURFACE_H / 2)).toBeGreaterThan(row(3) + 15);
    expect(surface.rivers.length).toBeGreaterThan(3);
    const ends = surface.rivers.map((r) => surface.height[r.points[0][1] * SURFACE_W + r.points[0][0]]);
    expect(ends.some((h) => h < 0)).toBe(true);
  });

  it('is the same each time, differs between worlds, and keeps names that were given', () => {
    const [a, b] = planets.filter((p) => p.biome === 'Barren');
    const first = buildSurface(a);
    expect(buildSurface(a)).toEqual(first);
    expect(buildSurface(b).places[0].name).not.toBe(first.places[0].name);
    const id = first.places[1].id;
    const renamed = buildSurface({ ...a, placeNames: { [id]: 'Tranquility' } });
    expect(renamed.places.find((p) => p.id === id)!.name).toBe('Tranquility');
    expect(renamed.terrain).toEqual(first.terrain);
  });

  it('keeps the land when people move in', () => {
    const { planet, surface } = made.get('Continental')!;
    const empty = buildSurface({ ...planet, populationBillions: 0, nativeSpeciesId: null });
    expect(empty.terrain).toEqual(surface.terrain);
    expect(empty.places.map((p) => p.name)).toEqual(surface.places.filter((p) => !p.id.startsWith('city')).map((p) => p.name));
  });
});
