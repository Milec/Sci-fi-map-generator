import { describe, expect, it } from 'vitest';
import { regenerateHistory } from '../edit/regenerate';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { administrationOf, type Division } from './administration';
import { houseNote, memberNote, nationNote, personNote, peopleNote, placeNote, rulerNote, starNote } from './etymology';
import { generateGalaxy } from './generator';
import { PRNG } from './prng';
import { driftTongue, meaningOf, pickTongue, speak, tongueName, wordFor, type NameKind } from './tongue';

const officialsOf = (g: GalaxyData) => {
  const all = (ds: Division[]): Division[] => ds.flatMap((d) => [d, ...all(d.children)]);
  return g.empires.flatMap((empire) => all(administrationOf(g, empire.id)?.divisions ?? []).map((d) => ({ empire, holder: d.holder })));
};
const share = <T,>(list: T[], f: (x: T) => unknown) => list.filter(f).length / list.length;

describe('What names mean', () => {
  const tongue = pickTongue(new PRNG('names'), 'Avian');

  it('gives every name a language makes a meaning in English', () => {
    const rng = new PRNG('meanings');
    for (const kind of ['given', 'family', 'place', 'people', 'speech'] as NameKind[]) {
      for (let i = 0; i < 60; i++) {
        const name = speak(rng, tongue, kind);
        expect(meaningOf(tongue, name, kind), `${kind} ${name}`).toMatch(/^\p{Lu}/u);
      }
    }
    expect(meaningOf(tongue, tongueName(tongue), 'speech')).toBeTruthy();
    expect(meaningOf(tongue, 'Springfield', 'place')).toBeUndefined();
  });

  it('builds names from the words of the language, which its descendants keep', () => {
    const names = Array.from({ length: 80 }, (_, i) => speak(new PRNG(`n${i}`), tongue, 'place'));
    const short = names.find((n) => !meaningOf(tongue, n, 'place')!.includes(' '));
    if (short) expect(short.toLowerCase()).toBe(wordFor(tongue, meaningOf(tongue, short, 'place')!));
    const child = driftTongue(new PRNG('child'), tongue).tongue;
    const words = ['river', 'star', 'home', 'red', 'law', 'ship', 'stone', 'gate'];
    expect(words.filter((w) => wordFor(child, w)[0] === wordFor(tongue, w)[0]).length).toBeGreaterThan(4);
  });

  const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'NAMES-1', superSectorsPerQuadrant: 2, historyYears: 1800 });

  it('explains the names of stars, peoples, nations, rulers, families, and officials', () => {
    expect(share(g.systems, (s) => starNote(g, s))).toBe(1);
    const nations = g.empires.filter((e) => !e.crisisId);
    expect(share(nations, (e) => nationNote(g, e))).toBeGreaterThan(0.9);
    expect(share(nations.map((e) => g.species.find((s) => s.id === e.speciesId)!), (s) => peopleNote(g, s))).toBeGreaterThan(0.9);
    expect(share(g.empires.flatMap((e) => (e.rulers ?? []).map((r) => rulerNote(g, e, r))), Boolean)).toBe(1);
    expect(share(g.houses!, (h) => houseNote(g, h))).toBe(1);
    expect(share(g.houses!.flatMap((h) => h.people.map((p) => memberNote(g, h, p))), Boolean)).toBe(1);
    const officials = officialsOf(g).filter((o) => o.holder.name);
    expect(officials.length).toBeGreaterThan(5);
    expect(share(officials, ({ holder: h }) => personNote(g, h.name, h.nameIn, h.familyIn))).toBe(1);
  });

  it('names officials in the language their nation is governed in, except those who took office before it changed', () => {
    const { empire } = officialsOf(g).find((o) => o.holder.name && !o.holder.crown && o.empire.speech)!;
    const now = empire.speech!;
    const other = { ...g.languages!.find((l) => l.id === now.id)!, id: 'other', name: 'Other', tongue: pickTongue(new PRNG('elsewhere'), 'Lithoid') };
    const governed = (speech: typeof now) => officialsOf({ ...g, languages: [...g.languages!, other], empires: g.empires.map((e) => (e.id === empire.id ? { ...e, speech } : e)) })
      .filter((o) => o.empire.id === empire.id && o.holder.name && !o.holder.crown).map((o) => o.holder.nameIn);
    expect(new Set(governed({ ...now, id: 'other', since: -1000 }))).toEqual(new Set(['other']));
    expect(new Set(governed({ ...now, id: 'other', since: g.currentYear + 1, before: now.id }))).toEqual(new Set([now.id]));
  });

  it('leaves names that somebody typed, and those of older maps, without a meaning', () => {
    expect(starNote(g, { ...g.systems[0], name: 'Springfield' })).toBeUndefined();
    expect(starNote(g, { ...g.systems[0], nameIn: undefined })).toBeUndefined();
    expect(placeNote(g, { tongue: undefined }, 'Mount Doom')).toBeUndefined();
  });

  it('makes names as before for the languages of older maps, whose names have no meaning', () => {
    const old = { style: tongue.style, seed: 'k3x9' } as const;
    const names = (kind: NameKind) => Array.from({ length: 3 }, (_, i) => speak(new PRNG(`old${i}`), old, kind));
    expect([names('given'), names('family'), names('place')]).toMatchInlineSnapshot(`
      [
        [
          "Tsa",
          "Xatziixi",
          "Tsetatch",
        ],
        [
          "K'atchqar",
          "K'exik",
          "Xaqtli",
        ],
        [
          "Tsare",
          "Xatziixi",
          "Tsetatch",
        ],
      ]
    `);
    expect(names('given').some((n) => meaningOf(old, n, 'given'))).toBe(false);
  });

  it('keeps meanings when history is written again', () => {
    const again = regenerateHistory(g, 'NAMES-2', false);
    expect(share(again.systems, (s) => starNote(again, s))).toBeGreaterThan(0.99);
  });
});
