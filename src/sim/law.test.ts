import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { buildLens } from '../render/lenses';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { freedomOf, hasLaws, LAW_KEYS, LAWS, lawEffects, strataOf } from './law';

const make = (seed: string) => generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, systemsPerSubSector: 3, historyYears: 2500 });
const galaxies = ['LAW-1', 'LAW-2'].map(make);
const nations = (g: GalaxyData) => g.empires.filter((e) => e.status === 'Active' && !e.crisisId);
const steps = new RegExp(LAW_KEYS.flatMap((k) => [...LAWS[k].up, ...LAWS[k].down]).join('|'));

describe('Law and society', () => {
  it('gives every nation of individuals a set of laws, and shared minds none', () => {
    for (const g of galaxies) for (const e of nations(g)) {
      expect(!!e.laws).toBe(hasLaws(e));
      if (!e.laws) continue;
      for (const k of LAW_KEYS) expect([0, 1, 2]).toContain(e.laws.level[k]);
      expect(e.laws.crime).toBeGreaterThanOrEqual(0);
      expect(e.laws.crime).toBeLessThanOrEqual(1);
    }
  });

  it('puts everyone somewhere', () => {
    for (const g of galaxies) for (const e of nations(g).filter((x) => x.laws)) {
      const strata = strataOf(e);
      expect(strata.reduce((n, s) => n + s.share, 0)).toBeCloseTo(1, 1);
      expect(strata.every((s) => s.share > 0)).toBe(true);
      expect(strata.some((s) => s.name === 'Slaves')).toBe(e.laws!.level.labor === 0);
      expect(strata.some((s) => s.name === 'Laboring caste')).toBe(e.laws!.level.ranks === 0);
    }
  });

  it('changes laws one step at a time, with reasons', () => {
    const changes = galaxies.flatMap((g) => g.events.filter((e) => steps.test(e.title)));
    expect(changes.length).toBeGreaterThan(5);
    for (const e of changes) expect(e.causes?.length).toBeGreaterThan(0);
    for (const g of galaxies) for (const e of nations(g)) {
      const last = e.laws?.log.at(-1);
      if (last) expect(e.laws!.level[last.key]).toBe(last.to);
    }
  });

  it('makes harsh laws profitable, ignorant, and resented', () => {
    const at = (n: 0 | 2) => lawEffects({ level: Object.fromEntries(LAW_KEYS.map((k) => [k, n])) as never, since: {}, from: 0, crime: 0, log: [] });
    expect(at(0).output).toBeGreaterThan(at(2).output);
    expect(at(0).education).toBeLessThan(at(2).education);
    expect(at(0).unrest).toBeGreaterThan(at(2).unrest);
  });

  it('can be seen on the map', () => {
    const [g] = galaxies;
    const lens = buildLens(g, 'freedom');
    expect(lens.keyBySystem.size).toBeGreaterThan(0);
    for (const e of nations(g)) if (e.laws) expect(freedomOf(e.laws)).toBeLessThanOrEqual(100);
  });

  it('comes to older maps once their history goes on', () => {
    const g = galaxies[0];
    const old = { ...g, empires: g.empires.map(({ laws: _l, ...e }) => e) };
    const later = { ...old, ...advanceHistory(old, 100) };
    expect(nations(later).filter(hasLaws).every((e) => e.laws)).toBe(true);
  });
});
