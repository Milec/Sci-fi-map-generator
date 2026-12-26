import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type Planet, type PlanetBiome } from '../types/galaxy';
import { paintSettlements } from '../render/settlements';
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

  it('spreads cities by the people in them, and joins them by roads that stay on land', () => {
    const { surface } = made.get('Continental')!;
    const cities = surface.places.filter((p) => p.kind === 'city' || p.kind === 'capital').sort((a, b) => b.people! - a.people!);
    expect(cities[0].reach!).toBeGreaterThan(cities[cities.length - 1].reach! * 1.3);
    expect(surface.roads.length).toBeGreaterThan(0);
    const wet = surface.roads.flatMap((r) => r.points).filter(([x, y]) => surface.height[Math.round(y) * SURFACE_W + (((Math.round(x) % SURFACE_W) + SURFACE_W) % SURFACE_W)] < 0);
    // Smoothing may clip a bay, but no road may cross a sea
    expect(wet.length).toBeLessThan(surface.roads.flatMap((r) => r.points).length * 0.12);
    for (const s of surface.places.filter((p) => p.id.startsWith('site-'))) {
      for (const c of cities) expect(degreesApart(s, c)).toBeGreaterThan(c.reach!);
    }
  });

  it('paints far more city on a crowded, rich world than on a small, poor one', () => {
    // Ruins and wonders may glow with nobody there, so the comparison is made on a world without any
    const planet = { ...made.get('Continental')!.planet, anomaly: undefined, character: undefined, specialty: undefined };
    const society = planet.society!;
    const amount = (p: Planet) => paintSettlements(buildSurface(p), p.biome).glow.reduce((n, v) => n + v, 0);
    const rich = amount({ ...planet, populationBillions: 40, society: { ...society, prosperity: 1 } });
    const poor = amount({ ...planet, populationBillions: 0.5, society: { ...society, prosperity: 0.1 } });
    expect(poor).toBeGreaterThan(0);
    expect(rich).toBeGreaterThan(poor * 5);
    expect(amount({ ...planet, populationBillions: 0, nativeSpeciesId: null })).toBe(0);
  });

  it('keeps the land when people move in', () => {
    const { planet, surface } = made.get('Continental')!;
    const empty = buildSurface({ ...planet, populationBillions: 0, nativeSpeciesId: null });
    expect(empty.terrain).toEqual(surface.terrain);
    const land = (s: typeof surface) => s.places.filter((p) => !/^(city|site|work)-/.test(p.id)).map((p) => p.name);
    expect(land(empty)).toEqual(land(surface));
    expect(empty.places.some((p) => p.kind === 'city' || p.kind === 'capital')).toBe(false);
  });
});
