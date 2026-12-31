import { describe, expect, it } from 'vitest';
import { setLaneClass } from '../edit/operations';
import { buildGalaxySVG, parseGalaxyJSON } from '../export/exporters';
import { computeEmpireBorders } from '../render/empireBorders';
import { BANDS, buildRegions, gridOf, gridRef } from '../render/regions';
import { DEFAULT_GALAXY_CONFIG, MAP_MODE_LAYERS } from '../types/galaxy';
import { generateGalaxy, getSnapshotForYear } from './generator';
import { advanceHistory } from './history';
import { indexLanes, laneBetween, peopleIn, routesIn, tierIn, tierOf } from './roads';
import { findRoute } from './routing';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'ROADS-1', systemsPerSubSector: 3 });
const count = (year: number, tier: number) => g.hyperlanes.filter((l) => tierIn(l, year) >= tier).length;
const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / Math.max(1, n.length);

describe('lane classes', () => {
  it('start as local lanes and grow into a pyramid with few hyperways', () => {
    expect(count(0, 2)).toBe(0);
    expect(count(1000, 2)).toBeGreaterThan(count(250, 2));
    const [hyper, arterial, collector] = [4, 3, 2].map((t) => count(g.currentYear, t));
    expect(hyper).toBeGreaterThan(5);
    expect(hyper).toBeLessThan(g.hyperlanes.length * 0.2);
    expect(arterial).toBeGreaterThan(hyper);
    expect(collector).toBeGreaterThan(arterial);
    expect(collector).toBeLessThan(g.hyperlanes.length * 0.75);
    for (const l of g.hyperlanes) expect(tierIn(l, g.currentYear)).toBe(tierOf(l));
  });

  it('carry more traffic the wider they are, and join more populous worlds', () => {
    const by = (t: number) => g.hyperlanes.filter((l) => tierOf(l) === t);
    // The typical lane, because trade that has only just moved can crowd a few that nobody has widened yet
    const typical = (t: number) => by(t).map((l) => l.traffic!).sort((x, y) => x - y)[by(t).length >> 1];
    expect(typical(4)).toBeGreaterThan(typical(2) * 2);
    const people = new Map(g.systems.map((s) => [s.id, peopleIn(s)]));
    const ends = (t: number) => mean(by(t).flatMap((l) => [people.get(l.from)!, people.get(l.to)!]));
    expect(ends(4)).toBeGreaterThan(ends(1) * 1.3);
  });

  it('form named routes over lanes that exist, and the Chronicle records them', () => {
    const lanes = indexLanes(g.hyperlanes);
    expect(g.majorRoutes!.length).toBeGreaterThan(0);
    expect(new Set(g.majorRoutes!.map((r) => r.name)).size).toBe(g.majorRoutes!.length);
    for (const r of g.majorRoutes!) {
      r.systemIds.forEach((id, i) => i && expect(laneBetween(lanes, r.systemIds[i - 1], id)).toBeDefined());
      expect(g.events.some((e) => e.category === 'trade' && e.title === `The ${r.name} Opens`)).toBe(true);
    }
    expect(routesIn(g, 0)).toEqual([]);
  });

  it('keep developing without touching the galaxy they came from', () => {
    const before = JSON.stringify([g.hyperlanes, g.majorRoutes]);
    const later = advanceHistory(g, 200);
    expect(JSON.stringify([g.hyperlanes, g.majorRoutes])).toBe(before);
    expect(later.hyperlanes.some((l, i) => l.traffic !== g.hyperlanes[i].traffic)).toBe(true);
    // Saves made before lanes had classes grow them from here on
    const old = { ...g, majorRoutes: undefined, hyperlanes: g.hyperlanes.map(({ id, from, to, isMajor }) => ({ id, from, to, isMajor })) };
    expect(advanceHistory(old, 300).hyperlanes.some((l) => tierOf(l) > 1)).toBe(true);
  });

  it('shorten journeys and can be set by hand', () => {
    const lane = g.hyperlanes.find((l) => tierOf(l) === 1)!;
    const wide = setLaneClass(g, lane.id, 4);
    expect(findRoute(wide, lane.from, lane.to)!.effectiveLy).toBeLessThan(findRoute(g, lane.from, lane.to)!.effectiveLy);
    const changed = wide.hyperlanes.find((l) => l.id === lane.id)!;
    expect([tierOf(changed), tierIn(changed, 0)]).toEqual([4, 1]);
    const broken = parseGalaxyJSON(JSON.stringify({ ...g, hyperlanes: g.hyperlanes.map((l) => ({ ...l, tier: 9, tierHistory: [[5, 'x']] })), majorRoutes: 7 }));
    expect(broken.hyperlanes.every((l) => tierOf(l) === 1)).toBe(true);
  });
});

describe('regions view', () => {
  const at = (year: number) => {
    const snap = getSnapshotForYear(g, year);
    const owner = (id: string) => snap?.systemOwners[id] ?? null;
    const borders = computeEmpireBorders(g.systems, (s) => owner(s.id), () => false, (s) => (owner(s.id) ? [{ empireId: owner(s.id)!, share: 1 }] : []));
    return buildRegions(g, year, snap, borders);
  };

  it('covers settled space only, with the core nearer the middle than the rim', () => {
    const now = at(g.currentYear);
    expect(now.bandOf.size).toBe(g.systems.filter((s) => s.empireId).length);
    expect(at(250).bandOf.size).toBeLessThan(now.bandOf.size);
    const reach = (band: number) => mean(g.systems.filter((s) => now.bandOf.get(s.id) === band).map((s) => Math.hypot(s.x, s.y)));
    expect(reach(1)).toBeLessThan(reach(3));
    expect(reach(3)).toBeLessThan(reach(6));
    expect(now.labels.map((l) => l.text)).toEqual(expect.arrayContaining([BANDS[1].label, BANDS[6].label]));
    expect(now.worlds).toHaveLength(g.systems.length);
  });

  it('exports as SVG in every year, and gives each star a square', () => {
    for (const y of [0, 500, g.currentYear]) {
      const svg = buildGalaxySVG(g, MAP_MODE_LAYERS.regions, y, 'regions');
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      expect(svg).toContain('LIGHT-YEARS');
    }
    expect(gridOf(g).ly).toBe(5000);
    for (const s of g.systems) expect(gridRef(g, s)).toMatch(/^[A-Z]{1,2}\d{1,2}$/);
  });
});
