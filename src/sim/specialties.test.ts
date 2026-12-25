import { beforeAll, describe, expect, it } from 'vitest';
import { hooksOf } from '../gm/hooks';
import { updatePlanet } from '../edit/operations';
import { buildLens, lensReadout } from '../render/lenses';
import { paintSettlements } from '../render/settlements';
import { DEFAULT_GALAXY_CONFIG, type Empire, type GalaxyData, type Planet, type SpecialtyKind } from '../types/galaxy';
import { appearanceOf, moonWorld, worldEffect } from './features';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { specialtyRoom } from './specialize';
import { canBe, eachSpecialtyEffect, SPECIALTIES, SPECIALTY_KINDS, specialtyExtras, specialtyOutput, wallsOf } from './specialties';
import { buildSurface, surfaceKey } from './surface';

let g: GalaxyData;
let worlds: Planet[];
let nation: Map<string, Empire>;
beforeAll(() => {
  g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'FORGE-1', systemsPerSubSector: 6 });
  worlds = g.systems.flatMap((s) => s.planets);
  nation = new Map(g.empires.map((e) => [e.id, e]));
}, 60_000);

const as = (p: Planet, kind: SpecialtyKind, depth: 1 | 2 | 3 = 3): Planet => ({ ...p, character: undefined, specialty: { kind, since: 100, depth } });

describe('specialized worlds', () => {
  it('gives every kind a gain, a price, and words for all that happens to it', () => {
    for (const k of SPECIALTY_KINDS) {
      const d = SPECIALTIES[k];
      const all = [...Object.values(d.fx), ...Object.values(d.goods ?? {}), ...Object.values(d.work).map((w) => w - 1)];
      expect(all.some((n) => n > 0) || !!(d.crews || d.rule || d.care), k).toBe(true);
      expect(all.some((n) => n < 0), k).toBe(true);
      expect(d.begin.length).toBeGreaterThan(0);
      expect(d.great).toContain('#');
      for (const t of [...d.begin, ...d.trouble.begin]) expect(t, k).toContain('#');
      expect(specialtyExtras(k, 3).join()).not.toMatch(/NaN|undefined/);
    }
  });

  it('only settles on worlds and nations that suit it, and leaves small nations alone', () => {
    const special = worlds.filter((p) => p.specialty);
    expect(special.length).toBeGreaterThan(20);
    expect(new Set(special.map((p) => p.specialty!.kind)).size).toBeGreaterThan(8);
    for (const p of special) {
      const emp = nation.get(p.colonyEmpireId!)!;
      expect(p.populationBillions).toBeGreaterThan(0);
      expect(p.specialty!.since).toBeLessThanOrEqual(g.currentYear);
      expect(canBe(p.specialty!.kind, p.biome, emp)).toBe(true);
    }
    expect(specialtyRoom({ ethics: ['Pacifist'], authority: 'Democratic' }, 3)).toBe(0);
    expect(specialtyRoom({ ethics: ['Authoritarian'], authority: 'Imperial' }, 20)).toBeGreaterThan(specialtyRoom({ ethics: ['Egalitarian'], authority: 'Democratic' }, 20));
  });

  it('changes what a world makes, more so with age, and barely works in bad times', () => {
    const p = worlds.find((x) => x.biome === 'Continental' && x.populationBillions > 0)!;
    const food = (x: Planet) => worldEffect(x, 'food');
    const plain = { ...p, character: undefined, specialty: undefined };
    expect(food(as(p, 'agri', 1))).toBeGreaterThan(food(plain));
    expect(food(as(p, 'agri', 3))).toBeGreaterThan(food(as(p, 'agri', 1)));
    expect(food(as(p, 'forge'))).toBeLessThan(food(plain));
    const yard = as(p, 'shipyard');
    const burning = { ...yard, specialty: { ...yard.specialty!, trouble: { name: 'Dock fire', since: 100, until: 150 } } };
    expect(specialtyOutput(burning)!.crews).toBeLessThan(specialtyOutput(yard)!.crews / 2);
    let n = 0;
    eachSpecialtyEffect(plain, () => n++);
    expect(n).toBe(0);
  });

  it('makes a system with a fortress world harder to take, for its owner only', () => {
    const s = g.systems.find((x) => x.planets.some((p) => p.colonyEmpireId))!;
    const p = s.planets.find((x) => x.colonyEmpireId)!;
    const fort = { ...s, planets: [as(p, 'fortress')] };
    expect(wallsOf(fort, p.colonyEmpireId!)).toBeGreaterThan(0.3);
    expect(wallsOf(fort, 'someone-else')).toBe(0);
    expect(wallsOf({ ...s, planets: [] }, p.colonyEmpireId!)).toBe(0);
  });

  it('shows on the ground, from orbit, and at night', () => {
    const p = worlds.find((x) => x.biome === 'Continental' && x.populationBillions > 3)!;
    const plain = buildSurface({ ...p, character: undefined, specialty: undefined });
    for (const kind of ['forge', 'agri', 'mining'] as const) {
      const w = as(p, kind);
      expect(surfaceKey(w)).not.toBe(surfaceKey({ ...w, specialty: undefined }));
      const s = buildSurface(w);
      expect(s.places.filter((x) => x.id.startsWith('work-')).length).toBeGreaterThan(3);
      expect(new Set(s.places.map((x) => x.id)).size).toBe(s.places.length);
      const covered = (x: typeof s) => paintSettlements(x, p.biome).rgba.reduce((n, v, i) => n + (i % 4 === 3 && v > 60 ? 1 : 0), 0);
      expect(covered(s)).toBeGreaterThan(covered(plain) * 1.3);
    }
    expect(appearanceOf(as(p, 'shipyard')).orbit).toContain('docks');
    const moon = p.moons[0] ?? worlds.flatMap((x) => x.moons)[0];
    expect(moonWorld(moon, as(p, 'forge')).specialty).toBeUndefined();
  });

  it('reaches the map view, the editor, and the stories for players', () => {
    const lens = buildLens(g, 'specialties');
    expect(lens.legend.length).toBeGreaterThan(4);
    expect(new Set(lens.legend.map((l) => l.color)).size).toBe(lens.legend.length);
    const s = g.systems.find((x) => x.planets.some((p) => p.specialty))!;
    expect(lensReadout(g, 'specialties', lens, s)).toMatch(/World/);
    const p = s.planets.find((x) => x.specialty)!;
    const none = updatePlanet(g, s.id, p.id, { specialty: undefined });
    expect(none.systems.find((x) => x.id === s.id)!.planets.find((x) => x.id === p.id)!.specialty).toBeUndefined();
    expect(p.specialty).toBeDefined();
    const gas = updatePlanet(g, s.id, p.id, { biome: 'GasGiant' });
    expect(gas.systems.find((x) => x.id === s.id)!.planets.find((x) => x.id === p.id)!.specialty).toBeUndefined();
    const hooks = hooksOf(g).filter((h) => h.id.startsWith('work:'));
    for (const h of hooks) expect(h.text).not.toMatch(/[#@]/);
  });

  it('comes to maps from before it existed as soon as history runs on', () => {
    const old: GalaxyData = { ...g, systems: g.systems.map((s) => ({ ...s, planets: s.planets.map((p) => ({ ...p, specialty: undefined })) })) };
    const next = advanceHistory(old, 100);
    expect(next.systems.flatMap((s) => s.planets).some((p) => p.specialty)).toBe(true);
    expect(old.systems.flatMap((s) => s.planets).some((p) => p.specialty)).toBe(false);
  });
});
