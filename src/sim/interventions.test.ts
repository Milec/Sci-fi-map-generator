import { describe, expect, it } from 'vitest';
import { recreate } from '../state/simJobs';
import { DEFAULT_GALAXY_CONFIG, type Intervention, type InterventionKind } from '../types/galaxy';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { foesIn, giftsFor, INTERVENTIONS, nationsIn, samePast, withIntervention } from './interventions';

const config = { ...DEFAULT_GALAXY_CONFIG, seed: 'WHATIF', systemsPerSubSector: 3, historyYears: 1200 };

describe('changing history', () => {
  const g = generateGalaxy(config);
  const YEAR = 1000;
  const nations = nationsIn(g, YEAR);
  const first = nations[0].nation;
  const second = nations.slice(1).find((n) => !foesIn(g, first.id, YEAR).includes(n.nation.id))!.nation;
  const change = (iv: Intervention) => generateGalaxy(withIntervention(config, iv));

  it('leaves everything before the change alone and lets the rest follow from it', () => {
    const iv: Intervention = { year: YEAR, kind: 'ruler', nation: first.id };
    const made = change(iv);
    expect(samePast(g, made, YEAR)).toBe(true);
    expect(samePast(g, made, 1200)).toBe(false);
    const ruler = made.empires.find((e) => e.id === first.id)!.rulers!.find((r) => r.exit === 'Assassinated' && r.endedYear === YEAR);
    expect(ruler).toBeDefined();
    expect(change(iv)).toEqual(made);
  });

  const kinds = (Object.keys(INTERVENTIONS) as InterventionKind[]).filter((k) => k !== 'ruler' && k !== 'peace');
  // There is only ever one invasion at a time, so it has to wait for a year without one
  const quiet = (y: number): number => (g.crises!.some((c) => c.kind !== 'Plague' && c.startYear <= y && (c.endYear === null || c.endYear >= y)) ? quiet(y + 25) : y);
  it.each(kinds)('can cause: %s', (kind) => {
    const at = kind === 'invasion' ? quiet(YEAR) : YEAR;
    expect(at).toBeLessThan(1200);
    const made = change({
      year: at, kind, nation: first.id,
      target: kind === 'technology' ? giftsFor(first, YEAR)[0] : second.id,
    });
    const told = made.events.filter((e) => e.changed);
    expect(told.length).toBeGreaterThan(0);
    expect(samePast(g, made, at)).toBe(true);
    if (kind === 'war') expect(foesIn(made, first.id, YEAR)).toContain(second.id);
    if (kind === 'plague') expect(made.crises!.some((c) => c.startYear === YEAR && c.originSystemId === first.capitalSystemId)).toBe(true);
    if (kind === 'split') expect(made.empires.filter((e) => e.foundedYear === YEAR + 25).length).toBeGreaterThan(0);
  });

  it('can end a war', () => {
    const config = { ...DEFAULT_GALAXY_CONFIG, seed: 'WHATIF-2', systemsPerSubSector: 3, historyYears: 1200 }, g = generateGalaxy(config);
    const year = Array.from({ length: 40 }, (_, i) => 200 + i * 25).find((y) => nationsIn(g, y).some((n) => foesIn(g, n.nation.id, y).length));
    const at = nationsIn(g, year!).find((n) => foesIn(g, n.nation.id, year!).length)!.nation;
    const foe = foesIn(g, at.id, year!)[0];
    const made = generateGalaxy(withIntervention(config, { year: year!, kind: 'peace', nation: at.id, target: foe }));
    expect(made.wars!.some((w) => w.endYear === year && w.terms === 'Both sides stopped where they stood')).toBe(true);
  });

  it('works on the present, and gives the same result when replayed from the settings', () => {
    const iv: Intervention = { year: 1200, kind: 'dark', nation: nationsIn(g, 1200)[0].nation.id };
    const next = advanceHistory({ ...g, config: withIntervention(config, iv) }, 100);
    expect(next.events.some((e) => e.changed && e.year === 1200)).toBe(true);
    expect(recreate(next.config, next.advances)).toEqual(next);
  });

  it('drops later changes when an earlier year is changed', () => {
    const c = withIntervention(withIntervention(config, { year: 900, kind: 'invasion' }), { year: 400, kind: 'dark', nation: 'emp-0' });
    expect(c.interventions!.map((x) => x.year)).toEqual([400]);
  });
});
