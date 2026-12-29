import { describe, expect, it } from 'vitest';
import { readShareHash, shareHash } from '../export/share';
import { parseGalaxyJSON } from '../export/exporters';
import { rulerPortrait } from '../render/likeness';
import { portraitSvg } from '../render/portrait/sitter';
import { rulerRank } from './cultures';
import { DEFAULT_GALAXY_CONFIG, type CustomSpecies, type GalaxyConfig } from '../types/galaxy';
import { generateGalaxy } from './generator';
import { PRNG } from './prng';
import { ARCHETYPES, comfort, describeLook, describeOrigin, designLook, eyeCountsFor, HEAD_FEATURES, MOST_CUSTOM, NICHES, nichesFor, originOf, randomSpecies, readCustomSpecies, sameStars, withoutHomes } from './species';
import { pickTongue, speak, tongueName, TONGUE_STYLES, vocabulary } from './tongue';

const small: GalaxyConfig = { ...DEFAULT_GALAXY_CONFIG, seed: 'SPECIES-1', superSectorsPerQuadrant: 2, sectorsPerSuperSector: 2, historyYears: 1000 };

describe('languages', () => {
  it('makes single pronounceable words, the same ones every time', () => {
    for (const archetype of ARCHETYPES) {
      const tongue = pickTongue(new PRNG(`t-${archetype}`), archetype);
      const words = (seed: string) => { const rng = new PRNG(seed); return Array.from({ length: 120 }, (_, i) => speak(rng, tongue, (['given', 'family', 'place', 'people'] as const)[i % 4])); };
      expect(words('a')).toEqual(words('a'));
      for (const w of words('b')) {
        expect(w).toMatch(/^\p{Lu}[\p{L}\p{N}'-]{1,17}$/u);
        expect(['her', 'the', 'war', 'dead']).not.toContain(w.toLowerCase());
      }
      expect(new Set(words('c')).size).toBeGreaterThan(80);
      expect(tongueName(tongue)).toBe(tongueName({ ...tongue }));
      expect(new Set(vocabulary(tongue).map(([, w]) => w)).size).toBeGreaterThan(6);
    }
  });

  it('gives each style its own sound, and keeps the old names for old maps', () => {
    const sample = (style: keyof typeof TONGUE_STYLES) => speak(new PRNG('same'), { style, seed: 'x' }, 'place');
    expect(new Set((Object.keys(TONGUE_STYLES) as (keyof typeof TONGUE_STYLES)[]).map(sample)).size).toBeGreaterThan(6);
    expect(speak(new PRNG('old'), undefined, 'given')).toMatch(/^\S+$/);
  });
});

describe('species', () => {
  it('draws and describes every body with every head', () => {
    const rng = new PRNG('bodies');
    for (const archetype of ARCHETYPES) {
      HEAD_FEATURES[archetype].forEach((_, feature) => {
        for (const eyeCount of eyeCountsFor(archetype)) {
          const look = { ...designLook(rng, archetype, 'Arctic'), feature, eyeCount };
          expect(portraitSvg({ archetype, look, seed: 'a', garb: 'crown', age: 0.7 })).not.toMatch(/NaN|undefined|Infinity/);
          expect(describeLook(archetype, look)).not.toMatch(/NaN|undefined/);
        }
      });
      const o = originOf(rng, archetype);
      expect(nichesFor(archetype)).toContain(o.niche);
      expect(describeOrigin({ name: 'Test', niche: o.niche, climate: 'Ocean' })).toContain(NICHES[o.niche].was);
    }
  });

  it('shows relatives as alike but not the same', () => {
    const look = designLook(new PRNG('kin'), 'Humanoid');
    const face = (seed: string) => portraitSvg({ archetype: 'Humanoid', look, seed, family: 'h-1' });
    expect(face('a')).toEqual(face('a'));
    expect(face('a')).not.toEqual(face('b'));
  });

  it('puts humans in a galaxy once, and leaves older maps and links without them', () => {
    const g = generateGalaxy({ ...small, humans: true }), people = g.species.filter((s) => s.archetype === 'Human' && !s.parentSpeciesId);
    expect(people).toHaveLength(1);
    expect(people[0].look).toMatchObject({ pattern: 'plain', eyeCount: 2 });
    expect(people[0].traits).not.toContain('Hive-Minded');
    expect(people[0].ftlYear).not.toBeNull();
    expect(readShareHash(`#${shareHash(g)}`)!.config.humans).toBe(true);
    expect(readShareHash('seed=OLD')!.config.humans).toBe(false);
    const without = generateGalaxy({ ...small, humans: undefined });
    expect(without.species.some((s) => s.archetype === 'Human')).toBe(false);
    expect(parseGalaxyJSON(JSON.stringify({ ...without, config: { ...without.config, humans: undefined } })).config.humans).toBeUndefined();
    // Nobody evolves alongside humans that somebody designed
    const own: CustomSpecies = { ...randomSpecies('one'), name: 'Terrans', archetype: 'Human' };
    const both = generateGalaxy({ ...small, humans: true, historyYears: 500, customSpecies: readCustomSpecies([own]) });
    expect(both.species.filter((s) => s.archetype === 'Human' && !s.parentSpeciesId).map((s) => s.name)).toEqual(['Terrans']);
  });

  it('shows women and men as their names say', () => {
    const g = generateGalaxy({ ...small, humans: true, earthCultures: 1 });
    let known = 0;
    for (const e of g.empires) for (const r of e.rulers ?? []) {
      const rank = rulerRank(r.title), woman = rulerPortrait(g, e, r)?.woman;
      if (woman !== undefined) known++;
      if (rank === 'empress') expect(woman).toBe(true);
      if (rank === 'emperor') expect(woman).toBe(false);
    }
    expect(known).toBeGreaterThan(5);
  });

  it('settles best on worlds like its own', () => {
    const s = { climate: 'Arctic' as const, traits: [], archetype: 'Avian' as const };
    expect(comfort(s, 'Arctic')).toBeGreaterThan(comfort(s, 'Desert'));
    expect(comfort(undefined, 'Desert')).toBe(1);
  });

  it('puts designed species on the map, at the star chosen for them', () => {
    const plain = generateGalaxy({ ...small, historyYears: 500 });
    const home = plain.systems[40].id;
    const mine: CustomSpecies[] = [{ ...randomSpecies('one'), name: 'Testari', home, start: 'first' }, { ...randomSpecies('two'), name: 'Latecomer', start: 'late' }];
    const g = generateGalaxy({ ...small, customSpecies: mine });
    const first = g.species.find((s) => s.name === 'Testari')!, late = g.species.find((s) => s.name === 'Latecomer')!;
    expect(first.homeSystemId).toBe(home);
    expect(first).toMatchObject({ archetype: mine[0].archetype, niche: mine[0].niche, look: mine[0].look, tongue: mine[0].tongue });
    expect(first.ftlYear).toBe(0);
    // Others may reach a late species before it reaches the stars
    if (late.ftlYear !== null) expect(late.ftlYear).toBeGreaterThan(0);
    expect(g.systems.some((s) => s.id === late.homeSystemId)).toBe(true);
    expect(g.empires.some((e) => e.speciesId === first.id)).toBe(true);
    // The stars themselves stay where they were
    expect(g.systems.map((s) => [s.x, s.y])).toEqual(plain.systems.map((s) => [s.x, s.y]));
  });

  it('forgets chosen homes when the stars change', () => {
    const c: GalaxyConfig = { ...small, customSpecies: [{ ...randomSpecies('one'), home: 'sys-3' }] };
    expect(sameStars(c, { ...c, historyYears: 3000, customSpecies: undefined })).toBe(true);
    expect(sameStars(c, { ...c, seed: 'other' })).toBe(false);
    expect(withoutHomes(c).customSpecies![0].home).toBeUndefined();
  });

  it('survives a share link, and turns away nonsense', () => {
    const customSpecies = [randomSpecies('link')];
    const g = generateGalaxy({ ...small, historyYears: 500, customSpecies });
    expect(readShareHash(`#${shareHash(g)}`)!.config.customSpecies).toEqual(customSpecies);
    expect(readCustomSpecies(JSON.parse(JSON.stringify(customSpecies)))).toEqual(customSpecies);
    expect(readCustomSpecies('no')).toEqual([]);
    expect(readCustomSpecies([null, {}, { name: '<b>' + 'x'.repeat(50), look: 3, traits: 'a', eyes: [] }])[0].name).not.toContain('<');
    expect(readCustomSpecies(Array.from({ length: 20 }, () => customSpecies[0]))).toHaveLength(MOST_CUSTOM);
  });
});
