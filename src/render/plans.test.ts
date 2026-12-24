import { describe, expect, it } from 'vitest';
import { generateGalaxy } from '../sim/generator';
import { surfaceOf } from '../sim/surface';
import { DEFAULT_GALAXY_CONFIG, type SpaceStationType } from '../types/galaxy';
import { cityPlan } from './cityPlan';
import { area, clip, inset, planSVG, type Plan, type Point } from './plan';
import { shipDesign, SHIP_ROLES } from './shipDesign';
import { moonBasePlan, stationPlan } from './stationPlan';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'PLANS', systemsPerSubSector: 3, historyYears: 1500 });
const sound = (p: Plan) => {
  expect(p.art).not.toMatch(/NaN|undefined|Infinity/);
  expect(p.spots.length).toBeGreaterThan(3);
  expect(new Set(p.spots.map((s) => s.id)).size).toBe(p.spots.length);
  for (const s of p.spots) {
    expect(s.name).toBeTruthy();
    expect(s.x).toBeGreaterThan(0);
    expect(s.x).toBeLessThan(p.width);
    expect(s.y).toBeGreaterThan(0);
    expect(s.y).toBeLessThan(p.height);
  }
};

describe('plans of places', () => {
  const worlds = g.systems.flatMap((s) => s.planets).filter((p) => p.populationBillions > 0.5).sort((a, b) => b.populationBillions - a.populationBillions);
  const cityOf = (p: (typeof worlds)[number]) => {
    const s = surfaceOf(p);
    return { s, c: s.places.find((x) => x.kind === 'capital' || x.kind === 'city')! };
  };

  it('draws cities from what is known about them', () => {
    for (const p of [worlds[0], worlds[Math.floor(worlds.length / 2)], worlds[worlds.length - 1]]) {
      const { s, c } = cityOf(p);
      const plan = cityPlan(g, p, s, c);
      sound(plan);
      expect(cityPlan(g, p, s, c)).toEqual(plan);
      sound(cityPlan(g, { ...p, atmosphere: 'None' }, s, c));
    }
    const p = worlds.find((x) => x.character?.powers?.length)!;
    const { s, c } = cityOf(p);
    expect(cityPlan(g, p, s, c).spots.map((x) => x.name)).toContain(p.character!.powers![0].name);
    const first = cityPlan(g, p, s, c).spots[1];
    expect(cityPlan(g, { ...p, placeNames: { [first.id]: 'My Market' } }, s, c).spots[1].name).toBe('My Market');
  });

  it('draws every kind of station, and moon bases', () => {
    const sys = g.systems.find((s) => s.empireId)!;
    for (const type of ['Starport', 'Citadel', 'ResearchArray', 'MiningHub', 'EnergyHarvester', 'JumpGate', 'DysonSwarm'] as SpaceStationType[]) {
      sound(stationPlan(g, sys, { id: `t-${type}`, name: type, type, empireId: sys.empireId, orbitRadiusAU: 1, angle: 0 }));
    }
    const p = worlds.find((x) => x.moons.length)!;
    expect(moonBasePlan(g, p, { ...p.moons[0], use: undefined })).toBeNull();
    sound(moonBasePlan(g, p, { ...p.moons[0], use: 'prison', useName: 'The Rock' })!);
  });

  it('gives each nation ships of its own', () => {
    const [a, b] = g.empires.filter((e) => e.status === 'Active');
    for (const role of SHIP_ROLES) {
      const d = shipDesign(g, a, role);
      expect(d.art).not.toMatch(/NaN|undefined/);
      expect(d.art).not.toBe(shipDesign(g, b, role).art);
    }
  });

  it('keeps text and colors from map files out of the markup', () => {
    const p = worlds[0];
    const { s, c } = cityOf(p);
    const bad = '"><script>alert(1)</script>';
    const plan = cityPlan({ ...g, empires: g.empires.map((e) => ({ ...e, color: bad, name: bad })) }, { ...p, placeNames: { [`${c.id}/market`]: bad } }, s, { ...c, name: bad });
    expect(plan.art).not.toContain('script');
    expect(planSVG(plan)).not.toContain('<script');
  });

  it('cuts and shrinks polygons', () => {
    const box: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(Math.abs(area(clip(box, [4, 0], [1, 0])))).toBeCloseTo(40);
    expect(Math.abs(area(inset(box, 1)))).toBeCloseTo(64);
    expect(inset(box, 6)).toEqual([]);
  });
});
