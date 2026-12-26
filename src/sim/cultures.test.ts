import { describe, expect, it } from 'vitest';
import { readShareHash, shareHash } from '../export/share';
import { DEFAULT_GALAXY_CONFIG, type GalaxyConfig, type GovernmentSubType } from '../types/galaxy';
import { administrationOf, localOffice } from './administration';
import { CULTURE_IDS, cultureOf, nationNouns, officeTitles, ROLE_OF, rulerRank, rulerTitles } from './cultures';
import { personNote } from './etymology';
import { generateGalaxy } from './generator';
import { WAYS } from './language';
import { PRNG } from './prng';
import { readCustomSpecies, randomSpecies, sameStars } from './species';
import { driftTongue, meaningOf, speak, speakFamily, titleForm, tongueOf, type NameKind } from './tongue';

const config: GalaxyConfig = { ...DEFAULT_GALAXY_CONFIG, seed: 'CULTURES-1', superSectorsPerQuadrant: 2, historyYears: 1500, earthCultures: 1 };
const g = generateGalaxy(config);

describe('cultures inspired by Earth', () => {
  it('are complete', () => {
    for (const id of CULTURE_IDS) {
      const c = cultureOf(id)!;
      expect(c.words.size, id).toBeGreaterThan(75);
      expect(Math.min(c.men.length, c.women.length), id).toBeGreaterThan(20);
      for (const [name, meaning] of [...c.men, ...c.women, ...c.family.list]) {
        expect(name, id).toMatch(/^[A-Z][a-z]+$/);
        expect(meaning, `${id} ${name}`).toMatch(/^[A-Z]/);
      }
      for (const [key, i] of Object.entries(c.ways)) expect(WAYS[key as keyof typeof WAYS].of[i], `${id} ${key}`).toBeTruthy();
      for (const type of Object.keys(ROLE_OF) as GovernmentSubType[]) {
        expect(nationNouns(id, type)!.length, `${id} ${type}`).toBe(3);
        for (const t of rulerTitles(id, type)!) expect(rulerRank(t), t).toBeTruthy();
        if (ROLE_OF[type] !== 'trade') for (const level of [0, 1, 2, 3]) expect(officeTitles(id, type, level)?.[0], `${id} ${type} ${level}`).toBeTruthy();
      }
      expect(rulerTitles(id, 'Neural Hive Mind')).toBeUndefined();
    }
  });

  it('give every name a meaning, even after the language has changed', () => {
    const rng = new PRNG('all');
    for (const id of CULTURE_IDS) {
      const first = tongueOf(id, 'x');
      for (const t of [first, driftTongue(new PRNG(id), first).tongue]) {
        for (const kind of ['given', 'family', 'place', 'people', 'speech'] as NameKind[]) {
          const names = Array.from({ length: 40 }, () => speak(rng, t, kind));
          for (const n of names) {
            expect(n, id).toMatch(/^\p{Lu}\p{Ll}+$/u);
            expect(meaningOf(t, n, kind), `${id} ${kind} ${n}`).toMatch(/^\p{Lu}/u);
          }
          if (kind !== 'speech') expect(new Set(names).size, `${id} ${kind}`).toBeGreaterThan(14);
        }
      }
    }
  });

  it('use the form of a title that suits the name', () => {
    const t = tongueOf('russian', 'x');
    expect([titleForm(t, 'Vladimir'), titleForm(t, 'Svetlana'), titleForm(t, 'Zog')]).toEqual([0, 1, undefined]);
    for (const e of g.empires) for (const r of e.rulers ?? []) {
      const c = cultureOf(g.languages?.find((l) => l.id === r.nameIn)?.tongue.culture);
      const own = c && Object.values(c.rulers).map((x) => x.split('/')).find((x) => x.length > 1 && x.includes(r.title));
      if (!own) continue;
      const given = r.name.split(' ')[0];
      if (c.women.some(([n]) => n === given)) expect(own.indexOf(r.title), `${r.title} ${r.name}`).toBe(1);
      if (c.men.some(([n]) => n === given)) expect(own.indexOf(r.title), `${r.title} ${r.name}`).toBe(0);
    }
  });

  it('shape the names, titles, and customs of a galaxy', () => {
    const peoples = g.species.filter((s) => s.tongue?.culture && !s.parentSpeciesId);
    expect(peoples.length).toBeGreaterThan(3);
    expect(new Set(peoples.map((s) => s.tongue!.culture)).size).toBe(peoples.length);
    expect(g.species.filter((s) => s.archetype === 'Machine').every((s) => !s.tongue?.culture)).toBe(true);
    for (const l of g.languages!.filter((x) => !x.parent && x.tongue.culture)) if (!l.changes?.length) expect(l.ways).toEqual(cultureOf(l.tongue.culture)!.ways);
    const holders = g.empires.flatMap((e) => [
      ...(administrationOf(g, e.id)?.divisions ?? []).map((d) => d.holder),
      ...g.systems.filter((s) => s.empireId === e.id).slice(0, 5).map((s) => localOffice(g, e, s).holder),
    ]);
    const foreign = holders.filter((h) => h.rank);
    expect(foreign.length).toBeGreaterThan(0);
    for (const h of foreign) if (h.name) expect(personNote(g, h.name, h.nameIn, h.familyIn), h.name).toBeTruthy();
  });

  it('can be left out, or chosen for a species', () => {
    expect(sameStars(config, { ...config, earthCultures: 0 })).toBe(true);
    const plain = generateGalaxy({ ...config, seed: 'PLAIN', superSectorsPerQuadrant: 2, sectorsPerSuperSector: 2, historyYears: 500, earthCultures: 0 });
    expect(plain.species.some((s) => s.tongue?.culture)).toBe(false);
    const mine = { ...randomSpecies('q'), tongue: tongueOf('greek', 'abc') };
    expect(readCustomSpecies(JSON.parse(JSON.stringify([mine])))[0].tongue).toEqual(mine.tongue);
    expect(readCustomSpecies([{ ...mine, tongue: { style: 'flowing', seed: 'abc', culture: 'klingon' } }])[0].tongue.culture).toBeUndefined();
  });

  it('survive a share link, and stay out of links made before they existed', () => {
    const hash = shareHash({ ...g, config: { ...config, earthCultures: 0.35 } })!;
    expect(readShareHash(hash)!.config.earthCultures).toBe(0.35);
    expect(readShareHash('seed=OLD')!.config.earthCultures).toBe(0);
    const rng = new PRNG('family'), t = tongueOf('norse', 'x');
    expect(speakFamily(rng, t, 'Orm')).not.toBe('Orm');
  });
});
