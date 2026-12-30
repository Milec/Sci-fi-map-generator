import { describe, expect, it } from 'vitest';
import { buildLens, FACTION_COLORS } from '../render/lenses';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type NationFaction } from '../types/galaxy';
import { FACTION_KIND_IDS, partyLoyalty, strainOf, worldBacking } from './factions';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';

const make = (seed: string, historyYears = 2000) => generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, systemsPerSubSector: 4, historyYears });
const galaxies = [make('PARTY-1', 4000), make('PARTY-2'), make('PARTY-3')];
const events = galaxies.flatMap((g) => g.events);
const parties = (g: GalaxyData) => g.empires.filter((e) => e.factions?.length && e.status !== 'Extinct');
const sizeOf = (g: GalaxyData, id: string) => g.systems.filter((s) => s.empireId === id).length;

describe('factions', () => {
  it('form in every sizeable nation that can disagree with itself', () => {
    for (const g of galaxies) {
      // Parties form in the step after a nation reaches three systems
      const before = Object.values(g.snapshots[g.snapshots.length - 2].systemOwners);
      for (const e of g.empires.filter((x) => x.status === 'Active' && !x.crisisId && x.foundedYear < g.currentYear)) {
        if (e.authority === 'Gestalt') expect(e.factions, e.name).toBeUndefined();
        else if (sizeOf(g, e.id) >= 3 && before.filter((id) => id === e.id).length >= 3) expect(e.factions!.length, e.name).toBeGreaterThanOrEqual(2);
      }
      for (const e of parties(g)) {
        expect(e.factions!.length).toBeLessThanOrEqual(6);
        expect(new Set(e.factions!.map((f) => f.id)).size).toBe(e.factions!.length);
        expect(new Set(e.factions!.map((f) => f.kind)).size).toBe(e.factions!.length);
        expect(e.factions!.reduce((n, f) => n + f.support, 0)).toBeLessThanOrEqual(1.001);
        expect(e.factions!.filter((f) => f.ruling)).toHaveLength(1);
        for (const f of e.factions!) {
          expect(f.approval).toBeGreaterThanOrEqual(0);
          expect(f.approval).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('draw their members from both worlds and officials', () => {
    let joined = 0, neutral = 0;
    for (const g of galaxies) {
      const stars = new Map(g.systems.map((s) => [s.id, s]));
      for (const e of parties(g)) {
        const known = new Set(e.factions!.map((f) => f.id));
        for (const o of Object.values(e.officials ?? {})) {
          if (o.faction) expect(known.has(o.faction)).toBe(true);
          if (o.faction) joined++;
          else neutral++;
        }
        const world = g.systems.flatMap((s) => s.planets.map((p) => ({ s, p }))).find(({ p }) => p.colonyEmpireId === e.id && p.populationBillions > 0)!;
        const backing = worldBacking(e, world.p, world.s, stars.get(e.capitalSystemId));
        expect(backing).toHaveLength(e.factions!.length);
        expect(backing.reduce((n, b) => n + b.share, 0)).toBeLessThan(1);
      }
    }
    expect(joined).toBeGreaterThan(5);
    expect(neutral).toBeGreaterThan(0);
  });

  it('cost a nation stability and officials their loyalty when they are ignored', () => {
    const e = parties(galaxies[0])[0];
    const mood = (approval: number) => ({ ...e, factions: e.factions!.map((f): NationFaction => ({ ...f, approval })) });
    expect(strainOf(mood(10), [])).toBeGreaterThan(strainOf(mood(50), []) + 8);
    expect(strainOf(mood(95), [])).toBeLessThanOrEqual(strainOf(mood(50), []));
    const member = e.factions![0].id;
    expect(partyLoyalty(mood(10), member)).toBeLessThan(partyLoyalty(mood(80), member) - 15);
    expect(partyLoyalty(mood(10), undefined)).toBe(partyLoyalty(mood(80), undefined));
  });

  it('strike, bargain, plot, and win or lose power', () => {
    const titled = (r: RegExp) => events.filter((e) => e.category === 'politics' && r.test(e.title)).length;
    expect(titled(/Rise of|Party Strife/)).toBeGreaterThan(0);
    expect(titled(/Strike|March of|Protest/)).toBeGreaterThan(0);
    expect(titled(/Concession/)).toBeGreaterThan(0);
    expect(events.some((e) => /had planned it for years/.test(e.description))).toBe(true);
    expect(galaxies.flatMap((g) => g.empires.flatMap((e) => e.rulers ?? [])).some((r) => r.faction)).toBe(true);
    for (const e of events) {
      expect(`${e.title} ${e.description}`).not.toMatch(/undefined|null|NaN|\bthe the /);
      expect(e.description, e.title).not.toMatch(/[.!?] [a-z]/);
    }
  });

  it('keep going in a continued save, and appear in one that never had them', () => {
    const g = galaxies[1];
    const before = JSON.stringify(g.empires);
    expect(parties(advanceHistory(g, 100)).length).toBeGreaterThan(0);
    expect(JSON.stringify(g.empires)).toBe(before);
    const old = { ...g, empires: g.empires.map(({ factions: _f, factionStrain: _s, factionCount: _c, ...e }) => e) };
    expect(parties(advanceHistory(old, 25)).length).toBeGreaterThan(0);
  });

  it('color the map the same way in every nation', () => {
    const lens = buildLens(galaxies[0], 'factions');
    expect(lens.legend.length).toBeGreaterThan(2);
    for (const l of lens.legend) expect(l.color).toBe(FACTION_COLORS[l.key as keyof typeof FACTION_COLORS]);
    expect(new Set(Object.values(FACTION_COLORS)).size).toBe(FACTION_KIND_IDS.length);
  });
});
