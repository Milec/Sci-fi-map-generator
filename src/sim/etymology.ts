import type { City, Empire, GalaxyData, House, Language, NameSource, Person, Planet, Ruler, Species, StarSystem, Tongue } from '../types/galaxy';
import { meaningOf, titleForm, tongueName, type NameKind } from './tongue';
import { isOrdinal } from './narrative';
import { upper } from './util';

/**
 * Which language a name comes from and what it means in English. Meanings are read from the name
 * itself, so one that the user typed has none, and none can be out of date.
 */

type Named = Pick<GalaxyData, 'languages' | 'species'>;

export interface NameNote {
  language: string;
  /** Codex key of the language, when it has a page */
  languageId?: string;
  meaning: string;
}

const same = (a: Tongue | undefined, b: Tongue) => a?.style === b.style && a.seed === b.seed && a.culture === b.culture && (a.shifts?.join() ?? '') === (b.shifts?.join() ?? '');

interface Source { label: string; id?: string; tongue: Tongue }
/** Names given before anyone kept a list of languages point at the species that gave them. */
function sourceOf(g: Named, from: NameSource | undefined): Source | undefined {
  if (!from) return undefined;
  if (typeof from !== 'string') return from.tongue && { label: from.name, tongue: from.tongue };
  const l = g.languages?.find((x) => x.id === from);
  if (l) return { label: l.name, id: l.id, tongue: l.tongue };
  const tongue = g.species.find((s) => s.id === from)?.tongue;
  return tongue && ofTongue(g, tongue);
}
function ofTongue(g: Named, tongue: Tongue): Source {
  const l = g.languages?.find((x) => !x.mixed && same(x.tongue, tongue));
  return { label: l?.name ?? tongueName(tongue), id: l?.id, tongue };
}

const note = (s: Source, meaning: string): NameNote => ({ language: s.label, languageId: s.id, meaning });
const read = (s: Source | undefined, name: string, ...kinds: NameKind[]): NameNote | undefined => {
  if (!s) return undefined;
  for (const kind of kinds) {
    const meaning = meaningOf(s.tongue, name, kind);
    if (meaning) return note(s, meaning);
  }
  return undefined;
};

/** `Gruvauz for “Bright River”` */
export const noteText = (n: NameNote) => `${n.language} for “${n.meaning}”`;

/** What to save with a name made in a nation's language. */
export const nameSource = (languages: Language[] | undefined, emp: Empire | undefined, species: Species | undefined): string | undefined =>
  languages?.find((l) => l.id === emp?.speech?.id)?.id ?? (species?.tongue && species.id);

/** Whether a given name is a woman's, in languages whose names tell. */
export function isWoman(g: Named, name: string, from: NameSource | undefined): boolean | undefined {
  const form = titleForm(sourceOf(g, from)?.tongue, name.split(' ')[0]);
  return form === undefined ? undefined : form === 1;
}

const REGNAL = /^[IVXL]+$/;
/** A given name, a family name, or both, which may come from different languages. */
export function personNote(g: Named, name: string, given: NameSource | undefined, family = given): NameNote | undefined {
  const words = name.split(' ');
  // Minds of many bodies number their speakers, as in "Guzi Fifth"
  if (isOrdinal(words.at(-1)!)) return read(sourceOf(g, given), words.at(-2) ?? '', 'people', 'place');
  const [first, last] = words.filter((w, i) => i === 0 || !REGNAL.test(w));
  const a = read(sourceOf(g, given), first ?? '', 'given');
  const b = last ? familyNote(g, last, family) : undefined;
  if (!a || !b) return a ?? b;
  return {
    language: a.language === b.language ? a.language : `${a.language} and ${b.language}`,
    languageId: a.languageId,
    meaning: /^(?:Of|From|By) /.test(b.meaning) ? `${a.meaning} ${b.meaning.charAt(0).toLowerCase()}${b.meaning.slice(1)}`
      : `${a.meaning}, ${b.meaning.replace(/^(?:Son|Child|Daughter) of/, (x) => x.toLowerCase())}`,
  };
}
/** Branches of a family add a place to its name, as in "Brokuz-Krudo". */
export const familyNote = (g: Named, name: string, from: NameSource | undefined) => read(sourceOf(g, from), name.split('-')[0], 'family');

export const rulerNote = (g: GalaxyData, e: Empire, r: Ruler) => personNote(g, r.name, r.nameIn ?? e.speciesId, r.familyIn ?? r.nameIn ?? e.speciesId);
export const memberNote = (g: GalaxyData, h: House, p: Person) => personNote(g, p.name, p.nameIn ?? h.speciesId, p.familyIn ?? p.nameIn ?? h.speciesId);
export const houseNote = (g: GalaxyData, h: House) => familyNote(g, h.name, h.nameIn ?? h.speciesId);

/** What a star is called, or what it was called before. */
export const starNote = (g: Named, s: Pick<StarSystem, 'name' | 'nameIn'>) => read(sourceOf(g, s.nameIn), s.name, 'place');

/** Peoples that split from another keep its name, as in "Tidal Tsiqak", even once their own speech has changed. */
export function peopleNote(g: Named, s: Species): NameNote | undefined {
  const word = s.name.split(' ').at(-1)!;
  for (let at: Species | undefined = s, n = 0; at && n < 6; at = g.species.find((x) => x.id === at!.parentSpeciesId), n++) {
    const found = at.tongue && read(ofTongue(g, at.tongue), word, 'people');
    if (found) return found;
  }
  return undefined;
}

/** Nations are named after their people or after a place. */
export function nationNote(g: Named, e: Empire): NameNote | undefined {
  const sp = g.species.find((s) => s.id === e.speciesId);
  if (!sp?.tongue) return undefined;
  if (e.name.includes(sp.name)) return peopleNote(g, sp);
  const word = / of (?:the )?(\S+)$/.exec(e.name)?.[1] ?? e.name.split(' ')[0];
  return read(ofTongue(g, sp.tongue), word, 'place');
}

/** Regional and mixed languages may keep the name of the one they came from. */
export const languageNote = (g: Pick<GalaxyData, 'languages'>, l: Language) => {
  const word = l.name.split(' ').at(-1)!, parent = g.languages?.find((x) => x.id === l.parent);
  return meaningOf(l.tongue, word, 'speech') ?? (parent && meaningOf(parent.tongue, word, 'speech'));
};

const TITLES = / (?:Landing|Port|Gate|Hold|Reach)$/;
/** A city, named by whoever founded it or took it over. */
export const cityNote = (g: Named, c: Pick<City, 'name' | 'nameIn'>) => {
  const found = read(sourceOf(g, c.nameIn), c.name.replace(TITLES, '').split(' ')[0], 'place', 'family');
  return found && { ...found, meaning: upper(found.meaning) };
};
/** A continent, sea, or city, which carry the words of whoever settled the world. */
export function placeNote(g: Named, p: Pick<Planet, 'tongue'>, name: string): NameNote | undefined {
  if (!p.tongue) return undefined;
  const s = ofTongue(g, p.tongue), plain = name.replace(TITLES, '');
  const found = read(s, plain.replace(/^(?:The|Great|Lake|Mount|Fallen|(?:The )?[A-Z][a-z]+ of) /, '').split(' ')[0], 'place', 'family');
  return found && { ...found, meaning: upper(found.meaning) };
}
