import { describe, expect, it } from 'vitest';
import { playerView } from '../edit/playerView';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type Planet, type WorldCharacter } from '../types/galaxy';
import { buildCodex } from './codex';
import { appearanceOf, clash, FEATURE_IDS, FEATURES, moonWorld, PHENOMENA, worldEffects } from './features';
import { advanceHistory } from './history';
import { generateGalaxy } from './generator';
import { buildSurface, surfaceKey } from './surface';
import { customsOf, rollCharacter, wildCharacter } from './worlds';

const config = { ...DEFAULT_GALAXY_CONFIG, seed: 'WORLDS', systemsPerSubSector: 3 };
const g = generateGalaxy(config);
const planets = g.systems.flatMap((s) => s.planets);
const settled = planets.filter((p) => p.populationBillions > 0);
const like = (biome: Planet['biome']) => planets.filter((p) => p.biome === biome).sort((a, b) => b.populationBillions - a.populationBillions)[0];
const wear = (p: Planet, c: Partial<WorldCharacter>): Planet => ({ ...p, character: { features: [], annals: [], ...c } });
const share = (p: Planet, ...kinds: string[]) => buildSurface(p).cover.filter((c) => kinds.includes(c.terrain)).reduce((n, c) => n + c.share, 0);

describe('the character of worlds', () => {
  it('gives every world features that fit it and do not clash', () => {
    expect(FEATURE_IDS.length).toBeGreaterThanOrEqual(60);
    for (const p of planets) {
      const { features } = p.character!;
      for (const id of features) expect(FEATURES[id].on).toContain(p.biome);
      features.forEach((a, i) => features.slice(i + 1).forEach((b) => expect(clash(a, b)).toBe(false)));
    }
    const livable = planets.filter((p) => p.habitability > 0);
    expect(livable.filter((p) => p.character!.features.length > 0).length / livable.length).toBeGreaterThan(0.65);
    expect(new Set(planets.flatMap((p) => p.character!.features)).size).toBeGreaterThan(45);
  });

  it('lets features, disasters, and powers change what a world yields', () => {
    const p = { ...like('Continental'), motion: undefined, climate: undefined, specialty: undefined, moons: [] };
    // Its soil and crops matter too, so each is measured against the same world without one
    expect(worldEffects(wear(p, { features: ['worldTree'] })).food).toBeGreaterThan(worldEffects(wear(p, {})).food + 0.3);
    expect(worldEffects(wear(p, { phenomenon: { kind: 'greatDrought', since: 0, until: 50, dead: 0 } })).food).toBeLessThan(worldEffects(wear(p, {})).food - 0.25);
    const union = (strength: number) => worldEffects(wear(p, { powers: [{ kind: 'union', name: 'x', chief: 'y', since: 0, strength }] })).prosperity;
    expect(union(100)).toBeGreaterThan(union(20));
    for (const e of g.empires) if (e.landmarks) expect(e.landmarks.research).toBeLessThanOrEqual(0.1);
  });

  it('tells a history for each settled world, and names the notable ones', () => {
    for (const p of settled) expect(p.character!.annals.length).toBeLessThanOrEqual(18);
    expect(settled.filter((p) => p.character!.annals.length > 0).length / settled.length).toBeGreaterThan(0.8);
    expect(settled.filter((p) => p.character!.renown).length / settled.length).toBeGreaterThan(0.6);
    expect(settled.some((p) => p.character!.powers?.length)).toBe(true);
    expect(planets.some((p) => p.character!.mystery?.answer)).toBe(true);
    expect(planets.some((p) => p.moons.some((m) => m.use))).toBe(true);
    const text = JSON.stringify([planets.map((p) => p.character), g.events.filter((e) => e.category === 'worlds')]);
    expect(text).not.toMatch(/undefined|NaN|[$#@]/);
    for (const p of settled) if (p.populationBillions >= 0.5) expect(customsOf(p)).toEqual(customsOf(p));
  });

  it('keeps the Chronicle to the larger stories', () => {
    const told = g.events.filter((e) => e.category === 'worlds');
    expect(told.length).toBeGreaterThan(5);
    expect(told.length / g.events.length).toBeLessThan(0.35);
  });

  it('does not touch the galaxy that is being continued, and gives older saves their characters', () => {
    const old: GalaxyData = { ...g, systems: g.systems.map((s) => ({ ...s, planets: s.planets.map((p) => ({ ...p, character: undefined })) })) };
    const before = JSON.stringify(g.systems);
    const on = advanceHistory(g, 100);
    expect(JSON.stringify(g.systems)).toBe(before);
    expect(on.systems.some((s, i) => s.planets.some((p, k) => p.character!.annals.length > g.systems[i].planets[k].character!.annals.length))).toBe(true);
    for (const p of advanceHistory(old, 25).systems.flatMap((s) => s.planets)) expect(p.character).toBeDefined();
  });

  it('strips what people did, but not what was always there', () => {
    const p = settled.find((x) => x.character!.powers?.length && x.character!.features.length)!;
    const c = wildCharacter(p.character!);
    expect(c.features).toEqual(p.character!.features);
    expect(c.powers).toBeUndefined();
    expect(c.annals).toEqual([]);
    expect(rollCharacter(p, 'x')).toEqual(rollCharacter(p, 'x'));
  });

  it('writes a page for settled worlds and hides secret bases from players', () => {
    const codex = buildCodex(g);
    const p = settled.sort((a, b) => b.character!.annals.length - a.character!.annals.length)[0];
    const page = codex.page(`world:${p.id}`)!;
    expect(page.sections.map((s) => s.title)).toContain('History');
    const with1 = { ...g, systems: g.systems.map((s, i) => (i ? s : { ...s, planets: s.planets.map((q) => ({ ...q, moons: [{ id: 'm', name: 'M', biome: 'Ice' as const, radiusKm: 900, hasBase: true, use: 'hidden' as const, useName: 'Dark Base' }] })) })) };
    expect(JSON.stringify(playerView(with1))).not.toContain('Dark Base');
  });
});

describe('how character shows on a world', () => {
  // A mild world, since some are too hot for an ice age to freeze
  const plain = wear({ ...like('Continental'), temperatureK: 288 }, {});
  it('freezes, floods, and turns worlds', () => {
    const cold = wear(plain, { phenomenon: { kind: 'iceAge', since: 0, until: 100, dead: 0 } });
    expect(share(cold, 'ice', 'seaIce')).toBeGreaterThan(share(plain, 'ice', 'seaIce') + 0.05);
    const dry = wear(plain, { phenomenon: { kind: 'greatDrought', since: 0, until: 100, dead: 0 } });
    expect(share(dry, 'desert', 'scrub')).toBeGreaterThan(share(plain, 'desert', 'scrub'));
    const { heat } = buildSurface(wear(plain, { features: ['tidalLock'] }));
    // Noon at longitude 0, midnight on the far side
    expect(heat[120 * 480 + 240]).toBeGreaterThan(heat[120 * 480] + 80);
    expect(surfaceKey(cold)).not.toBe(surfaceKey(plain));
  });

  it('puts each wonder, disaster, and stronghold on the map', () => {
    for (const id of FEATURE_IDS) {
      const { look, on } = FEATURES[id];
      expect(Object.keys(look).length).toBeGreaterThan(0);
      if (!look.mark) continue;
      const a = appearanceOf(wear({ ...plain, biome: on[0] }, { features: [id] }));
      expect(a.marks.map((m) => m.id)).toContain(`wonder-${id}`);
    }
    const s = buildSurface(wear(plain, { features: ['worldTree'], phenomenon: { kind: 'supervolcano', since: 0, until: 50, dead: 0 }, powers: [{ kind: 'crime', name: 'The Hand', chief: 'Z', since: 0, strength: 80 }] }));
    expect(s.places.filter((p) => ['wonder', 'event', 'stronghold'].includes(p.kind)).map((p) => p.name)).toEqual(expect.arrayContaining([FEATURES.worldTree.name, PHENOMENA.supervolcano.name, 'The Hand']));
  });

  it('maps moons as small worlds', () => {
    const p = planets.find((x) => x.moons.length)!;
    const moon = moonWorld({ ...p.moons[0], use: 'prison', useName: 'Sul Rock' }, p);
    const s = buildSurface(moon);
    expect(s.places.find((x) => x.kind === 'outpost')?.name).toBe('Sul Rock');
    expect(moon.populationBillions).toBe(0);
  });
});
