import { beforeAll, describe, expect, it } from 'vitest';
import { hooksOf } from '../gm/hooks';
import { peopleOf } from '../gm/cast';
import { DEFAULT_GALAXY_CONFIG, type Empire, type GalaxyData, type NationLaws } from '../types/galaxy';
import { inRuins } from './cities';
import { sidesOn } from './factions';
import { worldEffect } from './features';
import { generateGalaxy } from './generator';

/** Every part of the simulation has to reach the others. These are the places where two of them meet. */
let maps: GalaxyData[];
beforeAll(() => {
  maps = ['B1', 'B4'].map((seed) => generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, historyYears: 2500 }));
}, 60_000);

const reasonsGiven = () => maps.flatMap((g) => g.events.flatMap((e) => (e.causes ?? []).map((c) => c.text)));
const worlds = () => maps.flatMap((g) => g.systems.flatMap((s) => s.planets.map((p) => ({ g, s, p }))));

describe('links between systems', () => {
  it('has factions carry reform movements into the capital', () => {
    const laws = { labor: 0, ranks: 0, citizenship: 0, schooling: 0, justice: 0 };
    const emp = (kinds: string[]) => ({ laws: { level: laws } as unknown as NationLaws, factions: kinds.map((kind, i) => ({ id: `${i}`, kind, name: kind, support: 0.4, approval: 50 })) }) as unknown as Empire;
    expect(sidesOn(emp(['Populists']), 'labor').weight).toBeGreaterThan(0);
    expect(sidesOn(emp(['Traditionalists']), 'labor').weight).toBeLessThan(0);
    expect(reasonsGiven().some((t) => / took up the cause in the capital/.test(t))).toBe(true);
  });

  it('starts wars over what other systems made', () => {
    const grounds = maps.flatMap((g) => g.events.filter((e) => e.warId).flatMap((e) => (e.causes ?? []).map((c) => c.text)));
    expect(grounds.some((t) => t.startsWith('Envy of '))).toBe(true);
    expect(grounds.some((t) => / in power in /.test(t))).toBe(true);
  });

  it('gives families that lose the throne a stronghold', () => {
    const held = worlds().flatMap(({ g, p }) => (p.character?.powers ?? []).filter((w) => w.houseId).map((w) => ({ g, w })));
    for (const { g, w } of held) expect(g.houses!.some((h) => h.id === w.houseId), w.name).toBe(true);
  });

  it('keeps one record of a commander from the ruling family', () => {
    const kin = maps.flatMap((g) => g.figures!.filter((f) => f.kin).map((f) => ({ f, p: g.houses!.find((h) => h.id === f.kin!.houseId)?.people.find((x) => x.id === f.kin!.personId) })));
    expect(kin.length).toBeGreaterThan(0);
    for (const { f, p } of kin) {
      if (!p) continue; // an old family tree is trimmed
      expect(p.born, f.id).toBe(f.born);
      if (f.died !== null && p.died !== null && !p.rulerId) expect(p.died, f.id).toBe(f.died);
    }
  });

  it('makes ruins cost a world and pilgrims pay for it', () => {
    const bare = { biome: 'Continental', moons: [] } as unknown as Parameters<typeof worldEffect>[0];
    expect(worldEffect({ ...bare, ruin: 1 }, 'industry')).toBeLessThan(worldEffect(bare, 'industry'));
    expect(worldEffect({ ...bare, holy: { pilgrims: 40 } } as typeof bare, 'prosperity')).toBeGreaterThan(worldEffect(bare, 'prosperity'));
    for (const { p } of worlds()) if (p.ruin) expect(p.cities!.some((c) => c.until === undefined && inRuins(c)), p.id).toBe(true);
  });

  it('lets newcomers, companies, and spies reach into the rest of history', () => {
    const logs = (pick: (g: GalaxyData) => { log: { text: string }[] }[] | undefined) => maps.flatMap((g) => (pick(g) ?? []).flatMap((x) => x.log.map((l) => l.text)));
    // Merchants pay for expeditions, and exiles raise soldiers against whoever drove them out
    expect(reasonsGiven().some((t) => t.startsWith('Money from '))).toBe(true);
    expect(logs((g) => g.companies).some((t) => / expedition to /.test(t))).toBe(true);
    expect(logs((g) => g.communities).some((t) => /Legion to fight|Their temple/.test(t))).toBe(true);
    // Skills travel with people, and warships come from the yards of arms makers
    expect(maps.some((g) => g.empires.some((e) => e.technologies?.some((t) => t.how === 'carried' && t.from)))).toBe(true);
    expect(maps.some((g) => g.warships!.some((w) => g.companies!.some((c) => w.yard === `the yards of ${c.name}`)))).toBe(true);
    const moods = maps.flatMap((g) => g.empires.flatMap((e) => (e.factions ?? []).flatMap((f) => (f.mood ?? []).map(([why]) => why))));
    expect(moods.some((t) => /trading house|pact|embassies|Foreign quarters|disputed star|grew rich|abroad$/.test(t)), moods.join('; ')).toBe(true);
  });

  it('offers adventures from every part of the simulation', () => {
    const from = new Set(maps.flatMap((g) => hooksOf(g).map((h) => h.id.split(':')[0])));
    // What a nation happens not to suffer from in these two galaxies
    const g = maps[0], lang = g.languages![0].id;
    const worst = { ...g, empires: g.empires.map((e) => (e.status !== 'Active' || !e.laws ? e : {
      ...e, speech: { id: 'none', root: 'none', since: 0, ban: { id: lang, until: g.currentYear + 50 } }, finance: e.finance && { ...e.finance, debt: 1.5 },
      laws: { ...e.laws, crime: 0.8, level: { ...e.laws.level, labor: 0 as const }, movement: { name: 'the Test League', key: 'labor' as const, strength: 40, since: 100 } },
    })) };
    for (const h of hooksOf(worst)) {
      from.add(h.id.split(':')[0]);
      expect(`${h.title} ${h.text}`).not.toMatch(/undefined|null|\bNaN\b|\bthe the\b|\$|#/i);
    }
    for (const source of ['power', 'work', 'faction', 'cause', 'runaway', 'crime', 'debt', 'tongue', 'good', 'holy', 'ruin', 'heat', 'figure']) expect(from, source).toContain(source);
    expect(maps.every((g) => peopleOf(g).some((p) => p.kind === 'figure'))).toBe(true);
  });
});
