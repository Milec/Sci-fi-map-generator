import { describe, expect, it } from 'vitest';
import { cityPlan } from '../render/cityPlan';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { citiesOf, cityStory, living } from './cities';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { buildSurface } from './surface';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'CITY-1', systemsPerSubSector: 3, historyYears: 2500 });
const cities = citiesOf(g.systems);

describe('Cities with a past', () => {
  it('gives every settled world cities that add up to less than its people', () => {
    for (const p of g.systems.flatMap((s) => s.planets)) {
      expect(living(p).length > 0).toBe(p.populationBillions > 0);
      const people = cities.filter((c) => c.planet === p).reduce((n, c) => n + c.people, 0);
      expect(people).toBeLessThanOrEqual(p.populationBillions);
    }
  });

  it('records founding, war, and rebuilding in order', () => {
    const kinds = new Set(cities.flatMap((c) => c.city.marks?.map((m) => m.kind) ?? []));
    for (const k of ['sacked', 'rebuilt', 'taken'] as const) expect(kinds).toContain(k);
    for (const { city } of cities) {
      const years = cityStory(g, city).map((l) => l.year);
      expect(years).toEqual([...years].sort((a, b) => a - b));
      for (const m of city.marks ?? []) expect(m.year).toBeGreaterThanOrEqual(city.since);
    }
  });

  it('shows the same cities on the map of the world', () => {
    const { planet } = cities.find((c) => c.city.until !== undefined && c.planet.populationBillions > 0) ?? cities[0];
    const { places } = buildSurface(planet);
    planet.cities!.forEach((c, k) => {
      const place = places.find((x) => x.id === `city-${k}`);
      if (!place) return; // Small worlds have no room for all of them
      expect(place.name).toContain(c.name);
      expect(place.kind === 'ruin').toBe(c.until !== undefined);
    });
    expect(places.filter((x) => x.kind === 'capital')).toHaveLength(planet.populationBillions > 0 ? 1 : 0);
  });

  it('draws ruins where a city was never rebuilt', () => {
    const c = cities.filter((x) => x.city === living(x.planet)[0]).sort((a, b) => b.people - a.people)[0];
    const at = { ...c, planet: { ...c.planet, cities: c.planet.cities!.map((x) => (x === c.city ? { ...x, marks: [{ year: 2000, kind: 'sacked' as const }] } : x)) } };
    const s = buildSurface(at.planet);
    const plan = cityPlan(g, at.planet, s, s.places.find((x) => x.kind === 'capital')!);
    expect(plan.spots.some((x) => x.note.includes('not yet rebuilt'))).toBe(true);
  });

  it('gives older maps cities once their history goes on', () => {
    const old = { ...g, systems: g.systems.map((s) => ({ ...s, planets: s.planets.map(({ cities: _c, ...p }) => p) })) };
    const later = advanceHistory(old, 50);
    expect(citiesOf(later.systems).length).toBeGreaterThan(20);
    expect(old.systems.every((s) => s.planets.every((p) => !('cities' in p)))).toBe(true);
  });
});
