import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { buildFinder, plain } from './finder';
import { generateGalaxy } from './generator';

describe('search', () => {
  const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'FIND-1', historyYears: 1500 });
  const finder = buildFinder(g);
  const first = (q: string) => finder.find(q).found[0];

  it('puts the thing itself ahead of whatever else carries its name', () => {
    for (const e of g.empires.filter((x) => !x.crisisId).slice(0, 6)) expect(first(e.name).name).toBe(e.name);
    for (const s of g.systems.slice(0, 12)) expect(finder.find(s.name).found.some((f) => f.key === `system:${s.id}`)).toBe(true);
    expect(first(g.wars!.at(-1)!.name).name).toBe(g.wars!.at(-1)!.name);
  });

  it('finds every kind of thing, each with somewhere to go', () => {
    const kinds = new Set([...finder.byKey.values()].map((f) => f.kind));
    for (const k of ['nation', 'system', 'world', 'city', 'person', 'war', 'faith', 'army', 'fleet', 'official', 'event', 'station', 'moon'] as const) expect(kinds).toContain(k);
    for (const f of finder.byKey.values()) expect(!!(f.page || f.place || f.event)).toBe(true);
  });

  it('forgives accents, small slips and old names', () => {
    expect(plain('Māori’s  Reach-2')).toBe('maoris reach 2');
    const name = g.empires.find((e) => !e.crisisId && e.name.split(' ')[0].length > 6)!.name;
    const slipped = finder.find(name.slice(0, 2) + name[3] + name[2] + name.slice(4));
    expect(slipped.found.some((f) => f.name === name)).toBe(true);
    const renamed = [...finder.byKey.values()].find((f) => f.once?.length)!;
    expect(finder.find(renamed.once![0]).found).toContain(renamed);
    expect(finder.find('qqqqzzzz').found).toHaveLength(0);
    expect(finder.find('  ').found).toHaveLength(0);
  });
});
