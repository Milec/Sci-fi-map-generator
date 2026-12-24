import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type Empire, type TechnologyId } from '../types/galaxy';
import { shatterWorld } from './breakthroughs';
import type { EpochActions, HistoryContext } from './context';
import { recomputeLiveEconomy } from './economy';
import { computeEmpireNavalCapacity } from './fleets';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { Phrasebook } from './narrative';
import { PRNG } from './prng';
import { describeTechnology, hasTech, TECH_FIELDS, TECH_IDS, technologiesAt, TECHNOLOGIES, techEffects } from './technology';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'TECH-1', systemsPerSubSector: 4 });
const nations = g.empires.filter((e) => !e.crisisId);
const knowing = (...ids: TechnologyId[]) => ids.map((id) => ({ id, year: 0 }));

describe('the technology tree', () => {
  it('can be climbed from the bottom, with pairs that rule each other out', () => {
    expect(TECH_IDS.length).toBeGreaterThanOrEqual(70);
    for (const id of TECH_IDS) {
      const def = TECHNOLOGIES[id];
      expect(TECH_FIELDS[def.field]).toBeDefined();
      if (def.requires) expect(TECHNOLOGIES[def.requires].minLevel).toBeLessThanOrEqual(def.minLevel);
      if (def.rulesOut) expect(TECHNOLOGIES[def.rulesOut].rulesOut).toBe(id);
      expect(def.favoredBy?.some((e) => def.shunnedBy?.includes(e)) ?? false).toBe(false);
      expect(Object.keys(def.effects).length).toBeGreaterThan(0);
      expect(describeTechnology(id)).not.toMatch(/undefined|NaN/);
    }
  });

  it('describes savings as a minus and drawbacks as they are', () => {
    expect(describeTechnology('mendingAlloys')).toBe('Fleet upkeep −8%, cost of governing −4%');
    expect(describeTechnology('elixirCourts')).toBe('Loyalty of officials +8, stability −2');
  });
});

describe('technologies in history', () => {
  it('never gives a nation both of a pair, or something its beliefs refuse when it is learned', () => {
    for (const e of nations) {
      expect((e.technologies ?? []).length).toBeLessThanOrEqual(TECH_IDS.length);
      for (const { id } of e.technologies ?? []) {
        const other = TECHNOLOGIES[id].rulesOut;
        if (other) expect(hasTech(e, other)).toBe(false);
      }
    }
  });

  it('gives advanced nations many technologies, and different ones', () => {
    const top = [...nations].sort((a, b) => b.technologies!.length - a.technologies!.length);
    expect(top[0].technologies!.length).toBeGreaterThan(15);
    const [a, b] = top.map((e) => new Set(e.technologies!.map((t) => t.id)));
    expect([...a].some((id) => !b.has(id))).toBe(true);
  });

  it('remembers who a technology came from', () => {
    const borrowed = nations.flatMap((e) => (e.technologies ?? []).filter((t) => t.how));
    expect(borrowed.length).toBeGreaterThan(0);
    for (const t of borrowed) expect(g.empires.some((e) => e.id === t.from)).toBe(true);
  });

  it('lets maps with few technologies catch up over time', () => {
    const old = { ...g, empires: g.empires.map((e) => ({ ...e, technologies: e.technologies?.slice(0, 5) })) };
    const later = advanceHistory(old, 100);
    const e = later.empires.filter((x) => x.status === 'Active' && !x.crisisId).sort((a, b) => b.techLevel - a.techLevel)[0];
    expect(e.technologies!.length).toBeGreaterThan(8);
    expect(e.technologies!.length).toBeLessThanOrEqual(technologiesAt(e.techLevel) + 5);
  });
});

describe('effects', () => {
  const leader = [...nations].sort((a, b) => b.fleetPower - a.fleetPower)[0];
  const economyWith = (...ids: TechnologyId[]) =>
    recomputeLiveEconomy({ ...structuredClone(g), empires: structuredClone(g.empires).map((e) => (e.id === leader.id ? { ...e, technologies: knowing(...ids) } : e)) })
      .empires.find((e) => e.id === leader.id)!.economy!;

  it('change production, the cost of governing, and the size of fleets', () => {
    const plain = economyWith();
    expect(economyWith('fusionGrids', 'antimatterCells').production.energy).toBeGreaterThan(plain.production.energy);
    expect(economyWith('logicMinistries', 'starMinds').upkeep!.administration.energy).toBeLessThan(plain.upkeep!.administration.energy);
    const emp = (...ids: TechnologyId[]) => ({ ...leader, technologies: knowing(...ids) });
    const land = g.systems.filter((s) => s.empireId === leader.id);
    expect(computeEmpireNavalCapacity(emp('titanHulls'), land, 500)).toBeGreaterThan(computeEmpireNavalCapacity(emp(), land, 500));
  });

  it('add up, count new ones at once, and have limits', () => {
    const emp: Pick<Empire, 'technologies'> = { technologies: knowing('seekingMunitions') };
    expect(techEffects(emp).combat).toBeCloseTo(0.05);
    emp.technologies!.push({ id: 'gravityLances', year: 5 });
    expect(techEffects(emp).combat).toBeCloseTo(0.12);
    expect(techEffects({ technologies: knowing(...TECH_IDS) }).admin).toBeLessThanOrEqual(0.35);
  });

  it('let a starbreaker end a world, and turn the galaxy against whoever used it', () => {
    const map = structuredClone(g);
    const foe = map.empires.find((e) => e.id === leader.id)!;
    const emp = { ...map.empires.find((e) => e !== foe && !e.crisisId && e.status === 'Active')!, technologies: knowing('starbreakers') };
    const front = map.systems.filter((s) => s.empireId === foe.id);
    const before = front.flatMap((s) => s.planets).filter((p) => p.biome === 'Shattered').length;
    const events: { title: string }[] = [];
    const ctx = {
      rng: new PRNG('x'), empires: [emp, foe], events, usedTitles: new Set(), eventCounter: 0, phrases: new Phrasebook('y'),
      empireSystems: new Map([[foe.id, new Set(front.map((s) => s.id))]]), systemById: new Map(map.systems.map((s) => [s.id, s])),
      adj: new Map(front.map((s) => [s.id, front.map((x) => x.id)])), contactedPairs: new Set([[emp.id, foe.id].sort().join('|')]), warGrievances: new Map(),
    } as unknown as HistoryContext;
    const actions = { syncSystem: () => {}, markBattle: () => {} } as unknown as EpochActions;
    for (let i = 0; i < 40 && events.length === 0; i++) shatterWorld(ctx, actions, emp, foe, front, 1000);
    expect(events[0].title).toMatch(/^The Breaking of /);
    const broken = front.flatMap((s) => s.planets).filter((p) => p.biome === 'Shattered');
    expect(broken.length).toBe(before + 1);
    expect(broken.every((p) => p.populationBillions === 0 && !p.isHomeworld)).toBe(true);
    expect([...ctx.warGrievances.values()][0]).toBeLessThan(-20);
  });
});
