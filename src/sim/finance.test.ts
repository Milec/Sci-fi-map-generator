import { describe, expect, it } from 'vitest';
import { readShareHash, shareHash } from '../export/share';
import { DEFAULT_GALAXY_CONFIG, type Empire, type GalaxyData } from '../types/galaxy';
import { blame, forgive, reasons, rootOf, tracerOf, troublesOf, turningPoints } from './causes';
import { mapChart, newsDays, selfRule, supplied } from './distance';
import { classesOf } from './finance';
import { generateGalaxy } from './generator';
import { GOOD_IDS, GOODS, layDeposits } from './goods';
import { advanceHistory } from './history';

const small = { ...DEFAULT_GALAXY_CONFIG, superSectorsPerQuadrant: 2, sectorsPerSuperSector: 2, systemsPerSubSector: 4, seed: 'MONEY-3' };
const standard = generateGalaxy(small);
const living = (g: GalaxyData) => g.empires.filter((e) => e.status === 'Active' && !e.crisisId && g.systems.some((s) => s.empireId === e.id));

describe('distance and delay', () => {
  it('takes longer to hear from farther stars, and hears at once when messages are instant', () => {
    const chart = mapChart(standard);
    const e = living(standard)[0];
    const days = standard.systems.map((s) => newsDays(chart, e, s.id));
    expect(newsDays(chart, e, e.capitalSystemId)).toBe(0);
    expect(Math.max(...days)).toBeGreaterThan(20);
    const instant = mapChart({ ...standard, config: { ...small, messages: 'instant' } });
    expect(standard.systems.every((s) => newsDays(instant, e, s.id) === 0)).toBe(true);
  });

  it('makes ships four times quicker or slower between stops', () => {
    const of = (ships: 'slow' | 'fast') => mapChart({ ...standard, config: { ...small, ships } }).from(standard.systems[0].id);
    const [slow, fast] = [of('slow'), of('fast')];
    const farthest = slow.reduce((best, d, i) => (Number.isFinite(d) && d > slow[best] ? i : best), 0);
    expect(slow[farthest]).toBeGreaterThan(fast[farthest] * 4);
  });

  it('leaves more to local officials and weakens fleets as distance grows', () => {
    expect(selfRule(0)).toBe(0);
    expect(selfRule(120)).toBeCloseTo(0.5);
    expect(supplied(0)).toBe(1);
    expect(supplied(400)).toBeLessThan(supplied(50));
    expect(supplied(Infinity)).toBe(0.5);
  });

  it('gives different histories under different rules', () => {
    // A seed where neither galaxy is held mostly by hives, which feel no distance
    const [normal, slow] = (['standard', 'slow'] as const).map((ships) => generateGalaxy({ ...small, seed: 'MONEY-1', ships }));
    expect(slow.events.map((e) => e.title)).not.toEqual(normal.events.map((e) => e.title));
    const rule = (g: GalaxyData) => Math.max(...living(g).map((e) => e.finance?.selfRule ?? 0));
    expect(rule(slow)).toBeGreaterThan(rule(normal));
  });

  it('keeps the travel rules in share links', () => {
    const link = shareHash({ ...standard, config: { ...small, ships: 'fast', messages: 'relay' } })!;
    const read = readShareHash(link)!;
    expect(read.config).toMatchObject({ ships: 'fast', messages: 'relay' });
  });
});

describe('money and trade', () => {
  it('keeps believable books for every nation that uses money', () => {
    const nations = living(standard).filter((e) => e.finance);
    expect(nations.length).toBeGreaterThan(2);
    for (const { finance: f } of nations) {
      expect(f!.gdp).toBeGreaterThan(0);
      expect(f!.tax).toBeGreaterThan(0);
      expect(f!.tax).toBeLessThan(0.7);
      expect(f!.revenue).toBeLessThan(f!.tax * 1.25);
      expect(f!.inequality).toBeGreaterThan(0.1);
      expect(f!.inequality).toBeLessThan(0.85);
      expect(Object.values(f!).every((v) => typeof v !== 'number' || Number.isFinite(v))).toBe(true);
    }
    expect(living(standard).filter((e) => e.authority === 'Gestalt').every((e) => !e.finance)).toBe(true);
  });

  it('charges different prices in different places', () => {
    const food = standard.systems.flatMap((s) => s.planets.flatMap((p) => (p.populationBillions > 0 && p.economy.prices ? [p.economy.prices.food] : [])));
    expect(food.length).toBeGreaterThan(10);
    expect(food.every((n) => n > 0 && Number.isFinite(n))).toBe(true);
    expect(Math.max(...food)).toBeGreaterThan(Math.min(...food) * 1.3);
  });

  it('splits people into classes that add up, with more poor where the gap is wider', () => {
    for (const [gap, wealth] of [[0.2, 0.8], [0.45, 0.5], [0.75, 0.2]]) {
      const c = classesOf(gap, wealth);
      expect(c.poor + c.middle + c.rich).toBeCloseTo(1);
      expect(Math.min(c.poor, c.middle, c.rich)).toBeGreaterThanOrEqual(0);
    }
    expect(classesOf(0.7, 0.5).poor).toBeGreaterThan(classesOf(0.25, 0.5).poor);
  });

  it('finds each regional good in the same places every time, and only sells what someone digs up', () => {
    const again = structuredClone(standard.systems);
    layDeposits(again, small.seed);
    const where = (g: typeof again) => g.flatMap((s) => s.planets.flatMap((p) => (p.deposit ? [`${p.id} ${p.deposit}`] : [])));
    expect(where(again)).toEqual(where(standard.systems));
    expect(where(again).length).toBeGreaterThan(3);
    for (const e of living(standard)) {
      for (const id of GOOD_IDS) {
        const g = e.goods?.[id];
        expect(GOODS[id].name).toBeTruthy();
        if (g && !g.own) expect(standard.empires.some((o) => o.id === g.from)).toBe(true);
      }
    }
  });
});

describe('cause and effect', () => {
  it('says why nearly everything happened, and names the events most of it followed from', () => {
    const tracer = tracerOf(standard);
    const told = standard.events.filter((e) => tracer.why(e).length > 0);
    expect(told.length).toBeGreaterThan(standard.events.length * 0.85);
    for (const e of told) for (const c of tracer.why(e)) expect(c.text).not.toMatch(/undefined|\bNaN\b|\bthe the\b/);
    const points = turningPoints(standard);
    expect(points.length).toBeGreaterThan(3);
    for (const p of points) expect(p.followed).toBeGreaterThan(3);
    expect(turningPoints(standard, 0)).toEqual([]);
  });

  it('remembers grievances, adds repeats together, and forgets them in time', () => {
    const e = {} as Empire;
    blame(e, 'Famine', 6, 'ev-1');
    blame(e, 'Famine', 3);
    blame(e, 'High taxes', 4);
    expect(troublesOf(e)).toEqual([{ text: 'Famine', event: 'ev-1' }, { text: 'High taxes' }]);
    for (let i = 0; i < 12; i++) forgive(e, 0.7);
    expect(e.grievances).toBeUndefined();
    expect(reasons({ text: 'a' }, null, [{ text: 'a' }, { text: 'b' }])).toHaveLength(2);
  });

  it('links events to earlier ones, both ways, without going in circles', () => {
    const tracer = tracerOf(standard);
    const caused = standard.events.filter((e) => tracer.why(e).some((c) => c.event));
    expect(caused.length).toBeGreaterThan(20);
    for (const e of caused) {
      for (const c of tracer.why(e)) {
        if (!c.event) continue;
        expect(c.event.year).toBeLessThanOrEqual(e.year);
        expect(tracer.ledTo(c.event)).toContain(e);
      }
      const line = rootOf(tracer, e);
      expect(new Set(line.map((x) => x.event.id)).size).toBe(line.length);
    }
    expect(Math.max(...caused.map((e) => rootOf(tracer, e).length))).toBeGreaterThan(2);
  });

  it('says why nations broke away', () => {
    const splits = standard.events.filter((e) => e.category === 'schism');
    expect(splits.filter((e) => e.causes?.length).length).toBeGreaterThanOrEqual(splits.length * 0.8);
  });

  it('starts keeping books when an older map is continued', () => {
    const old = structuredClone(standard);
    delete old.config.ships;
    delete old.config.messages;
    for (const e of old.empires) { delete e.finance; delete e.goods; delete e.grievances; }
    for (const s of old.systems) for (const p of s.planets) { delete p.deposit; delete p.economy.prices; }
    for (const e of old.events) delete e.causes;
    const next = advanceHistory(old, 100);
    expect(living(next).some((e) => e.finance)).toBe(true);
    expect(next.systems.some((s) => s.planets.some((p) => p.deposit))).toBe(true);
  });
});
