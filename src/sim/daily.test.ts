import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type Species } from '../types/galaxy';
import { buildCodex } from './codex';
import { CULTURE_IDS } from './cultures';
import { fashionOf, festivalsOf, HABIT_LABELS, habitsOf, settingOf, worksOf } from './daily';
import { generateGalaxy } from './generator';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'DAILY-1', systemsPerSubSector: 3, historyYears: 2500 });
const nations = g.empires.filter((e) => e.status === 'Active' && e.speech && e.authority !== 'Gestalt');
const setting = (l: (typeof g.languages & object)[number]) => settingOf(g, l);

describe('Everyday life', () => {
  it('describes every people in full, and the same way each time', () => {
    for (const l of g.languages!) {
      const habits = habitsOf(setting(l));
      expect(habits.map((h) => h.label)).toEqual(HABIT_LABELS);
      for (const h of habits) expect(h.text).toMatch(/^[A-Z0-9][^{}|]+[^.{}| ]$/);
      expect(habitsOf(setting(l))).toEqual(habits);
    }
  });

  it('has habits for each culture of Earth, in every climate', () => {
    const l = g.languages![0];
    for (const culture of CULTURE_IDS) for (const climate of ['dry', 'wet', 'cold'] as const) {
      const habits = habitsOf({ ...setting(l), climate, language: { ...l, tongue: { ...l.tongue, culture } } });
      for (const h of habits) expect(h.text).toMatch(/^[A-Z0-9][^{}|]+[^.{}| ]$/);
    }
  });

  it('follows climate and bodies', () => {
    const l = { ...g.languages![0], tongue: { ...g.languages![0].tongue, culture: undefined } }, sp = g.species[0];
    const as = (climate: 'dry' | 'cold', archetype: Species['archetype']) => habitsOf({ ...setting(l), climate, species: { ...sp, archetype } });
    expect(as('dry', 'Humanoid')).not.toEqual(as('cold', 'Humanoid'));
    expect(as('dry', 'Machine').find((h) => h.key === 'food')!.text).toContain('No meals');
  });

  it('gives nations festivals, fashions, and works', () => {
    for (const e of nations) {
      const days = festivalsOf(g, e);
      expect(days.length).toBeGreaterThan(0);
      expect(new Set(days.map((d) => d.name)).size).toBe(days.length);
      const f = fashionOf(g, e);
      if (f) expect(f.from.id).not.toBe(e.id);
    }
    // Two nations that speak different languages, brought together
    const [a] = nations, b = nations.find((e) => e.speech!.id !== a.speech!.id)!;
    const met = { ...g, federations: [{ memberEmpireIds: [a.id, b.id] }] as typeof g.federations };
    expect(fashionOf(met, { ...a, goods: {} })?.from.id ?? fashionOf(met, { ...b, goods: {} })?.from.id).toBeDefined();
    const works = worksOf(g);
    expect(works.length).toBeGreaterThan(0);
    for (let i = 1; i < works.length; i++) expect(works[i].work.year).toBeLessThanOrEqual(works[i - 1].work.year);
  });

  it('is told in the codex', () => {
    const codex = buildCodex(g);
    const page = codex.page(`language:${g.languages![0].id}`)!;
    expect(page.sections.some((s) => s.title === 'Everyday life')).toBe(true);
    expect(codex.page(`nation:${nations[0].id}`)!.sections.some((s) => s.title === 'Festivals')).toBe(true);
  });
});
