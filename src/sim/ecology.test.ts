import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { chemistryHere, chemistryOfPeople, foodWeb, isBlighted, kinshipText, LIVING } from './ecology';
import { worldEffects } from './features';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'E1', historyYears: 2000 });
const worlds = g.systems.flatMap((s) => s.planets);
const settled = worlds.filter((p) => p.ecology && p.colonyEmpireId && p.populationBillions > 0);
const mainPeople = (p: (typeof worlds)[number]) => g.species.find((s) => s.id === Object.entries(p.demographics ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0]);

describe('living worlds', () => {
  it('gives every world that can bear life an ecology, and no other', () => {
    for (const p of worlds) if (p.ecology) expect(LIVING.has(p.biome), `${p.name} is ${p.biome}`).toBe(true);
    expect(worlds.filter((p) => p.ecology?.life === 2).length).toBeGreaterThan(50);
  });

  it('lets native germs infect only people built like the life around them', () => {
    const ill = settled.filter((p) => p.ecology!.fever);
    expect(ill.length).toBeGreaterThan(5);
    const own = settled.filter((p) => p.isHomeworld && mainPeople(p)?.homeworldPlanetId === p.id);
    for (const p of own) {
      const people = chemistryOfPeople(mainPeople(p), g.species);
      if (people) expect(chemistryHere(p, g.species)).toBe(people);
      expect(p.ecology!.fever).toBeUndefined();
    }
    const strange = settled.find((p) => p.ecology!.life === 2 && chemistryOfPeople(mainPeople(p), g.species) && chemistryHere(p, g.species) !== chemistryOfPeople(mainPeople(p), g.species))!;
    expect(kinshipText(strange, g.species)).toContain('Nothing here can feed');
  });

  it('feeds people on a crop they can eat, and starves them when it fails', () => {
    for (const p of settled) {
      // Farms change hands a step after the people do, so any of the larger peoples may be the one that is fed
      const eaters = Object.entries(p.demographics ?? {}).filter(([, share]) => share > 0.3).map(([id]) => g.species.find((s) => s.id === id));
      const chems = [mainPeople(p), ...eaters].map((sp) => chemistryOfPeople(sp, g.species)), crop = g.crops!.find((c) => c.id === p.ecology!.crop);
      if (chems[0] && crop && p.settledYear !== g.currentYear) expect(chems, p.name).toContain(crop.chemistry);
    }
    const blights = g.events.filter((e) => e.title.startsWith('Blight on ') && g.crops!.some((c) => e.title.endsWith(c.name)));
    expect(blights.length).toBeGreaterThan(0);
    for (const c of g.crops!.filter((c) => c.blight)) expect(g.events.some((e) => e.id === c.blight!.event)).toBe(true);
    // Food is kept within limits, so this takes a world far from both
    const well = settled.map((p) => ({ ...p, ecology: { ...p.ecology!, fx: {} } })).reduce((a, b) => (Math.abs(worldEffects(b).food) < Math.abs(worldEffects(a).food) ? b : a));
    const sick = { ...well, ecology: { ...well.ecology, fx: { food: -0.28 } } };
    expect(worldEffects(sick).food).toBeCloseTo(worldEffects(well).food - 0.28);
  });

  it('names who eats whom the same way every time', () => {
    const p = settled.find((x) => x.ecology!.life === 2 && x.character?.life)!;
    expect(foodWeb(p)).toEqual(foodWeb(structuredClone(p)));
    expect(foodWeb(p).map((r) => r.role)).toEqual(['Growers', 'Grazers', 'Hunters', 'Breakers']);
    expect(foodWeb(p).some((r) => r.name.toLowerCase().includes(p.character!.life!.name.toLowerCase()))).toBe(true);
  });

  it('gives older saves crops and living worlds as history goes on', () => {
    const old = { ...g, crops: undefined, systems: g.systems.map((s) => ({ ...s, planets: s.planets.map((p) => ({ ...p, ecology: undefined })) })) };
    const later = advanceHistory(old, 50);
    expect(later.crops!.length).toBeGreaterThan(3);
    expect(later.crops!.every((c) => !isBlighted(c, 0) || c.blight)).toBe(true);
    expect(later.systems.flatMap((s) => s.planets).filter((p) => p.ecology?.crop).length).toBeGreaterThan(settled.length / 2);
  });
});
