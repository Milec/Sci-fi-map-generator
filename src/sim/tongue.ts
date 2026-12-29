import type { Archetype, CultureId, SoundShift, Tongue, TongueStyle } from '../types/galaxy';
import { cultureOf, CULTURES, type Culture } from './cultures';
import { generateSyllableName, hashString, PRNG } from './prng';
import { upper } from './util';

/** Languages. Each has its own sounds, and every name in it is made from those sounds. */

interface Sounds {
  onsets: string[];
  vowels: string[];
  codas: string[];
  /** Chance that a syllable ends in a consonant */
  closed: number;
  /** Endings that mark a family name */
  family: string[];
  /** Endings that turn a root into the name of a people */
  people: string[];
}

export const TONGUE_STYLES: Record<TongueStyle, { label: string; note: string } & Sounds> = {
  flowing: {
    label: 'Flowing', note: 'Liquid consonants and long vowels',
    onsets: ['l', 'r', 'm', 'n', 'v', 's', 'y', 'f', 'el', 'th', 'w', 'al'], vowels: ['a', 'e', 'i', 'o', 'ae', 'ia', 'ei', 'ua'], codas: ['n', 'l', 'r', 's', 'th', 'm'],
    closed: 0.3, family: ['iel', 'ane', 'eth', 'ora', 'ivar'], people: ['i', 'ani', 'ari', 'en'],
  },
  harsh: {
    label: 'Harsh', note: 'Hard stops and heavy endings',
    onsets: ['k', 'g', 'kr', 'dr', 'gr', 't', 'z', 'kh', 'br', 'v', 'd', 'r'], vowels: ['a', 'o', 'u', 'e', 'au'], codas: ['k', 'g', 'rk', 'z', 'th', 'r', 'gg', 'sk'],
    closed: 0.45, family: ['ak', 'gor', 'uz', 'rod', 'kesh'], people: ['ar', 'ak', 'i', 'ur'],
  },
  clipped: {
    label: 'Clipped', note: 'Short, light syllables',
    onsets: ['t', 'k', 'p', 'b', 'd', 'tw', 'pr', 'f', 'j', 'r', 'l', 'tr'], vowels: ['i', 'e', 'a', 'ee', 'o'], codas: ['t', 'k', 'p', 'n', 'l', 'ck'],
    closed: 0.5, family: ['ip', 'et', 'wick', 'per', 'ril'], people: ['i', 'its', 'een', 'ari'],
  },
  sibilant: {
    label: 'Sibilant', note: 'Hisses and whispers',
    onsets: ['s', 'sh', 'z', 'x', 'sth', 'h', 'v', 'sy', 'l', 'th', 'zh', 'r'], vowels: ['i', 'e', 'a', 'u', 'ie'], codas: ['s', 'sh', 'th', 'ss', 'x', 'r'],
    closed: 0.42, family: ['issa', 'azh', 'eth', 'ush', 'ixis'], people: ['i', 'ith', 'esh', 'iss'],
  },
  resonant: {
    label: 'Resonant', note: 'Low, humming sounds',
    onsets: ['m', 'n', 'b', 'd', 'w', 'h', 'g', 'mb', 'nd', 'l', 'gh', 'v'], vowels: ['o', 'u', 'a', 'oo', 'ou', 'e'], codas: ['m', 'n', 'ng', 'l', 'mb', 'r'],
    closed: 0.6, family: ['umo', 'ond', 'awe', 'undu', 'olm'], people: ['u', 'om', 'an', 'uri'],
  },
  clicking: {
    label: 'Clicking', note: 'Clicks written with x, q, and an apostrophe',
    onsets: ['k', 'tk', 'ch', 'x', 'q', 'tz', 't', 'k\'', 'r', 'zk', 'ts', 'ix'], vowels: ['i', 'a', 'e', 'ii', 'o'], codas: ['k', 'x', 'tch', 'q', 't', 'r'],
    closed: 0.5, family: ['ikt', 'ax', 'tli', 'ek', 'qar'], people: ['i', 'ix', 'ak', 'iri'],
  },
  open: {
    label: 'Open', note: 'Even syllables that end in vowels',
    onsets: ['t', 'l', 'm', 'k', 'h', 'n', 'p', 'w', 's', 'r', 'y', 'f'], vowels: ['a', 'e', 'i', 'o', 'u', 'ai', 'ao', 'ou'], codas: ['n'],
    closed: 0.06, family: ['kai', 'loa', 'nui', 'ama', 'uto'], people: ['a', 'ai', 'ano', 'i'],
  },
  coded: {
    label: 'Coded', note: 'Designations with numbers',
    onsets: ['v', 'k', 't', 'n', 'd', 'r', 's', 'z', 'ax', 'or', 'm', 'c'], vowels: ['e', 'a', 'i', 'o', 'u'], codas: ['x', 'n', 'r', 'k', 's', 'l', 't'],
    closed: 0.75, family: ['ex', 'on', 'ar', 'is', 'om'], people: ['ons', 'ex', 'i', 'ars'],
  },
};

/** Tongues that each body plan is likely to have. */
const USUAL: Record<Archetype, TongueStyle[]> = {
  Human: ['flowing', 'harsh', 'clipped', 'open', 'resonant'],
  Humanoid: ['flowing', 'harsh', 'clipped', 'open', 'resonant'],
  Avian: ['clipped', 'flowing', 'open', 'clicking'],
  Reptilian: ['sibilant', 'harsh', 'sibilant', 'resonant'],
  Molluscoid: ['open', 'resonant', 'flowing', 'sibilant'],
  Fungoid: ['resonant', 'open', 'flowing', 'sibilant'],
  Lithoid: ['harsh', 'resonant', 'harsh', 'clipped'],
  Machine: ['coded', 'coded', 'clipped', 'harsh'],
  Insectoid: ['clicking', 'sibilant', 'clicking', 'clipped'],
};

export const pickTongue = (rng: PRNG, archetype: Archetype): Tongue => ({ style: rng.pick(USUAL[archetype]), seed: rng.int(1, 0x7fffffff).toString(36), lexicon: true });

/** A language with the words and names of a culture from Earth. */
export const tongueOf = (culture: CultureId, seed: string): Tongue => ({ style: CULTURES[culture].style, seed, culture, lexicon: true });

interface Inventory extends Sounds {
  /** Chances of each number of syllables in a word, and in the longer sounds of older maps */
  lengths: { value: number; weight: number }[];
  before: { value: number; weight: number }[];
}

const cache = new Map<string, Inventory>();

/** The part of its style's sounds that this language uses. */
function soundsOf(t: Tongue): Inventory {
  const key = `${t.style}:${t.seed}`;
  let made = cache.get(key);
  if (made) return made;
  if (cache.size > 400) cache.clear();
  const all = TONGUE_STYLES[t.style] ?? TONGUE_STYLES.flowing;
  const rng = new PRNG(`${key}:sounds`);
  const some = (list: string[], share: number) => rng.shuffle([...list]).slice(0, Math.max(1, Math.round(list.length * share)));
  const long = rng.next();
  made = {
    onsets: some(all.onsets, 0.66), vowels: some(all.vowels, 0.62), codas: some(all.codas, 0.6),
    closed: all.closed * rng.range(0.7, 1.25), family: some(all.family, 0.4), people: some(all.people, 0.25),
    lengths: [{ value: 1, weight: 2.4 - long }, { value: 2, weight: 0.7 + long }],
    before: [{ value: 1, weight: 0.7 - long * 0.5 }, { value: 2, weight: 2 }, { value: 3, weight: 0.3 + long * 1.1 }],
  };
  cache.set(key, made);
  return made;
}

/** Fragments that mean something unfortunate in English. */
const UNFIT = /fag|nig|cunt|shit|fuk|fuck|kike|spic|coon|cum|rape|tit|dick|cock|puss|slut|anus|arse|ass$|^ass|poo|piss|nazi|jap|gook|homo|wank|twat|pedo|penis|semen|turd|hitler|jizz|jiz|boob|bum|fart|dago|negr|kaka|caca|tard/i;

/** Too many consonants in a row to say; pairs such as "sh" count as one. */
const CLUMSY = /(?:[tskcgzp]h|ng|tch|[^aeiouy']){4}|(?:^|[aeiou])([tskz]h)\1|(.{2,3})\2\2/;
const tidy = (word: string) => word.replace(/([^aeiou'])\1+/g, '$1$1').replace(/([aeiou])\1{2,}/g, '$1$1').replace(/[aeiou]{4,}/g, (v) => v.slice(0, 3)).replace(/'$/, '');

/** Sound changes, each of which happens to every word that fits it. That is why words of related languages match. */
const SHIFTS: Record<SoundShift, [note: string, change: (w: string) => string]> = {
  pf: ['“p” turned into “f”', (w) => w.replace(/p(?!h)/g, 'f')],
  tth: ['“t” between or before vowels turned into “th”', (w) => w.replace(/t(?=[aeiou])/g, 'th')],
  kh: ['“k” between vowels faded to “h”', (w) => w.replace(/(?<=[aeiou])k(?=[aeiou])/g, 'h')],
  bv: ['“b” turned into “v”', (w) => w.replace(/b/g, 'v')],
  dz: ['“d” before “e” and “i” turned into “z”', (w) => w.replace(/d(?=[ei])/g, 'z')],
  gy: ['“g” before “e” and “i” turned into “y”', (w) => w.replace(/g(?=[ei])/g, 'y')],
  kch: ['“k” before “e” and “i” turned into “ch”', (w) => w.replace(/k(?=[ei])/g, 'ch')],
  vw: ['“v” turned into “w”', (w) => w.replace(/v(?=[aeiou])/g, 'w')],
  rl: ['“r” between vowels turned into “l”', (w) => w.replace(/(?<=[aeiou])r(?=[aeiou])/g, 'l')],
  sh: ['“s” at the start of words faded to “h”', (w) => w.replace(/^s(?=[aeiou])/, 'h')],
  ending: ['Vowels at the end of words fell away', (w) => w.replace(/(?<=[aeiou][^aeiou]{1,2})[aeiou]$/, '')],
  ao: ['“a” in the first syllable turned into “o”', (w) => w.replace(/^([^aeiou]*)a(?![aeiou])/, '$1o')],
  ou: ['“o” turned into “u”', (w) => w.replace(/(?<![aeiou])o(?![aeiou])/g, 'u')],
  ei: ['“e” turned into “i”', (w) => w.replace(/(?<![aeiou])e(?![aeiou])/g, 'i')],
  merge: ['Pairs of vowels merged into one', (w) => w.replace(/ae|ai/g, 'e').replace(/au|ao|ou|ua/g, 'o').replace(/ei|ie|ia/g, 'i')],
  zs: ['“z” turned into “s”', (w) => w.replace(/z(?!h)/g, 's')],
  mn: ['“m” at the end of words turned into “n”', (w) => w.replace(/m$/, 'n')],
  lw: ['“l” after vowels turned into “w”', (w) => w.replace(/(?<=[aeo])l(?![aeioul])/g, 'w')],
};
const shifted = (word: string, shifts: SoundShift[] = []) =>
  shifts.reduce((w, id) => {
    const next = SHIFTS[id] ? tidy(SHIFTS[id][1](w)) : w;
    return next.length < 2 || UNFIT.test(next) || CLUMSY.test(next) ? w : next;
  }, word);

/** The same language after centuries on its own: a few of its sounds have changed in every word that has them. */
export function driftTongue(rng: PRNG, t: Tongue): { tongue: Tongue; change: string } {
  const words = t.lexicon ? LEXICON.slice(0, 40).map((m) => wordFor(t, m)) : Array.from({ length: 24 }, (_, i) => root(new PRNG(`${t.style}:${t.seed}:sample${i}`), t));
  const useful = (Object.keys(SHIFTS) as SoundShift[]).filter((id) => !t.shifts?.includes(id) && words.filter((w) => shifted(w, [id]) !== w).length >= (t.lexicon ? 5 : 3));
  const chosen = rng.shuffle(useful).slice(0, 3);
  return { tongue: { ...t, shifts: [...(t.shifts ?? []), ...chosen] }, change: chosen.length ? SHIFTS[chosen[0]][0] + (chosen[1] ? `, and ${SHIFTS[chosen[1]][0].charAt(0).toLowerCase()}${SHIFTS[chosen[1]][0].slice(1)}` : '') : 'Only its words and customs differ' };
}
export const shiftNotes = (t: Tongue) => (t.shifts ?? []).map((id) => SHIFTS[id][0]);

/** The words that names are made of, by what they mean in English. */
const QUALITIES = 'red white black golden green blue silver grey bright dark cold burning quiet loud swift slow deep high long old young first last lone great gentle strong iron stone wise brave proud true hidden lost free sharp laughing singing wandering waking sleeping patient bitter sweet twin hollow'.split(' ');
const THINGS = 'star river hand eye voice heart blade flame storm wind song dream moon sun dawn dusk winter rain thunder shadow root tree flower seed wing claw horn bone hunter walker keeper maker singer child friend gift oath path gate mountain ember'.split(' ');
const PLACES = 'home water shore hill mountain valley river lake harbor gate road field garden forest island bay bridge well market tower wall stone hearth crossing rest landing star light sky edge heart cliff'.split(' ');
const TRADES = 'forge hill river ship sea field law house bridge gate tower forest blade stone salt loom harvest book bell road anchor lamp wheel spring plow net mine orchard'.split(' ');
const SAYING = 'speech tongue word voice'.split(' ');
const MEANINGS = ['star', 'home', 'water', 'war', 'friend', 'stranger', 'ship', 'death', 'child', 'law'] as const;
const LEXICON = [...new Set<string>([...MEANINGS, ...THINGS, ...PLACES, ...TRADES, ...QUALITIES, ...SAYING])];

/** A new word in the sounds of the first ancestor. */
function coin(rng: PRNG, t: Tongue): string {
  const s = soundsOf(t);
  for (let attempt = 0; ; attempt++) {
    const n = rng.pickWeighted(attempt > 12 ? [{ value: 2, weight: 1 }] : s.lengths);
    let word = '';
    for (let i = 0; i < n; i++) {
      word += rng.pick(s.onsets) + rng.pick(s.vowels);
      if (rng.chance(n === 1 ? Math.min(0.9, s.closed + 0.4) : s.closed * (i === n - 1 ? 0.8 : 0.4))) word += rng.pick(s.codas);
    }
    word = tidy(word);
    if (word.length >= 2 && word.length <= 6 && !CLUMSY.test(word) && !UNFIT.test(word)) return word;
    if (attempt > 60) return 'ara';
  }
}

interface Lexicon {
  words: Map<string, string>;
  /** Whether "red river" is said "river red" */
  after: boolean;
  culture?: Culture;
}
const lexicons = new Map<string, Lexicon>();
/** The words of a language and of all its descendants, before any sound changes. */
function lexiconOf(t: Tongue): Lexicon {
  const key = `${t.style}:${t.seed}:${t.culture ?? ''}`, culture = cultureOf(t.culture);
  let made = lexicons.get(key);
  if (made) return made;
  if (lexicons.size > 200) lexicons.clear();
  const rng = new PRNG(`${t.style}:${t.seed}:words`), words = new Map<string, string>(), used = new Set<string>();
  made = { words, after: rng.chance(0.4), culture };
  if (culture) {
    made.after = !!culture.after;
    for (const [meaning, word] of culture.words) used.add(word), words.set(meaning, word);
  }
  for (const meaning of LEXICON) {
    if (words.has(meaning)) continue;
    let word = coin(rng, t);
    for (let i = 0; i < 30 && used.has(word); i++) word = coin(rng, t);
    used.add(word);
    words.set(meaning, word);
  }
  lexicons.set(key, made);
  return made;
}

/** Joins an ending without doubling its vowel. */
const join = (word: string, ending: string) => (/[aeiou]$/.test(word) && /^[aeiou]/.test(ending) ? word.replace(/[aeiou]+$/, '') : word) + ending;

export type NameKind = 'given' | 'family' | 'place' | 'people' | 'speech';

/** Everyday English words, which would make a sentence about somebody hard to read */
const WORDS = new Set('her his him she the they them you our its this that these those who was were are not and but for from with out all any has had have war sun moon man men hero dead die kill hate lie lose moron mom dad son heir house home star ship new old none nun here there then than when will would did does may can one two ten year sea sir king zoo gun guns gas bun buns shoe sheet thin thing van vans rat rats'.split(' '));

const LONGEST = 11, LONGEST_REAL = 13;
/** The finished word, or null when it is too long, too clumsy, or already means something in English. */
function finished(t: Tongue, base: string): string | null {
  const word = shifted(tidy(base), t.shifts);
  return word.length < 3 || word.length > (t.culture ? LONGEST_REAL : LONGEST) || CLUMSY.test(word) || UNFIT.test(word) || WORDS.has(word) ? null : upper(word);
}
const both = (x: Lexicon, quality: string, thing: string) =>
  x.after ? join(x.words.get(thing)!, x.words.get(quality)!) : join(x.words.get(quality)!, x.words.get(thing)!);
const title = (text: string) => text.split(' ').map((w) => (w === 'of' || w === 'the' ? w : upper(w))).join(' ');

/** How names of each kind are made: from one word, from two, or from one with an ending. */
const PATTERNS: Record<NameKind, { single: number; nouns: string[]; qualities: string[]; ending?: 'family' | 'people'; gloss: (words: string) => string }> = {
  given: { single: 0.3, nouns: THINGS, qualities: QUALITIES, gloss: (w) => w },
  family: { single: 0.6, nouns: TRADES, qualities: QUALITIES, ending: 'family', gloss: (w) => `of the ${w}` },
  place: { single: 0.08, nouns: PLACES, qualities: QUALITIES, gloss: (w) => w },
  people: { single: 1, nouns: [...new Set([...THINGS, ...PLACES])], qualities: [], ending: 'people', gloss: (w) => `people of the ${w}` },
  speech: { single: 0, nouns: SAYING, qualities: ['true', 'first', 'old', 'bright', 'great', 'free', 'gentle', 'proud', 'wise', 'high'], gloss: (w) => w },
};
const one = (t: Tongue, noun: string, ending?: string) => {
  const word = lexiconOf(t).words.get(noun)!;
  return finished(t, ending ? join(word, ending) : word);
};

type Names = [name: string, meaning: string][];
/** Two real words made into one, as the culture does it. */
function compound(c: Culture, quality: string, noun: string): string {
  const [first, last] = c.after ? [noun, quality] : [quality, noun];
  const stem = c.stems.get(first)!, word = c.words.get(last)!;
  return stem + (c.link && !/[aeiou]$/.test(stem) && !/^[aeiou]/.test(word) ? c.link : '') + word;
}
const culturalNames = new Map<string, { weight: number; names: Names }[]>();
/** Every name of a kind in a language with a culture from Earth, sorted by how it is made. */
function namesOfCulture(t: Tongue, c: Culture, kind: NameKind): { weight: number; names: Names }[] {
  const key = `${t.culture}:${t.shifts?.join('.') ?? ''}:${kind}`;
  let made = culturalNames.get(key);
  if (made) return made;
  const p = PATTERNS[kind];
  const nouns = [...p.nouns, ...(kind === 'place' ? ['city', 'fort'] : [])].filter((n) => c.words.has(n));
  const qualities = (kind === 'speech' ? p.qualities : [...QUALITIES, 'new', 'holy', 'royal', 'beautiful']).filter((q) => c.words.has(q));
  const real = (list: Names): Names => list.map(([name, meaning]) => [upper(shifted(name.toLowerCase(), t.shifts)), meaning]);
  const spell = (list: [string, string][]): Names => list.flatMap(([base, meaning]): Names => { const name = finished(t, base); return name ? [[name, upper(title(meaning))]] : []; });
  const ended = (ends: string[], gloss: (noun: string) => string) => spell(nouns.flatMap((n) => ends.map((e): [string, string] => [join(c.stems.get(n)!, e), gloss(n)])));
  const pairs = () => spell(qualities.flatMap((q) => nouns.filter((n) => n !== q).map((n): [string, string] => [compound(c, q, n), `${q} ${n}`])));
  const { child } = c.family;
  made = (
    kind === 'given' ? [{ weight: 1, names: real(c.men) }, { weight: 1, names: real(c.women) }]
    : kind === 'family' ? [
      { weight: 1.4, names: real(c.family.list) },
      { weight: child ? 1 : 0, names: child ? spell(c.men.filter(([n]) => !/[aeiou]$/i.test(n) || !/^[aeiou]/.test(child)).map(([n]) => [join(n.toLowerCase().replace(c.drop ?? /$^/, ''), child).replace(/s{3}/, 'ss'), `child of ${n}`])) : [] },
      { weight: 1, names: ended(c.family.ends, p.gloss) },
      { weight: c.family.pair ? 1 : 0, names: c.family.pair ? pairs() : [] },
    ]
    : kind === 'people' ? [{ weight: 1, names: ended(c.people, p.gloss) }]
    : [{ weight: p.single, names: spell(nouns.map((n) => [c.words.get(n)!, n])) }, { weight: 1, names: pairs() }]
  ).filter((g) => g.weight > 0 && g.names.length > 0);
  if (culturalNames.size > 160) culturalNames.clear();
  culturalNames.set(key, made);
  return made;
}

/** Which form of a title suits someone with this name, in cultures whose names tell. */
export function titleForm(t: Tongue | undefined, given: string): 0 | 1 | undefined {
  const c = cultureOf(t?.culture);
  if (!c) return undefined;
  const [men, women] = namesOfCulture(t!, c, 'given').map((g) => g.names.some(([n]) => n === given));
  return men === women ? undefined : women ? 1 : 0;
}

/** A name in the language, or in the common mix of sounds when there is none (older saves). Always one word. */
export function speak(from: PRNG, tongue: Tongue | undefined, kind: NameKind): string {
  if (!tongue) return generateSyllableName(from);
  if (!tongue.lexicon) return speakInSounds(from, tongue, kind);
  // One draw a name, however many tries it takes, so how names are made never changes what happens next
  const rng = new PRNG(from.next() * 2 ** 32);
  const culture = cultureOf(tongue.culture);
  if (culture) return rng.pick(rng.pickWeighted(namesOfCulture(tongue, culture, kind).map((g) => ({ value: g.names, weight: g.weight }))))[0];
  const p = PATTERNS[kind], endings = p.ending && soundsOf(tongue)[p.ending];
  for (let i = 0; i < 60; i++) {
    const single = rng.chance(p.single), noun = rng.pick(p.nouns), quality = p.qualities.length ? rng.pick(p.qualities) : '', ending = endings && rng.pick(endings);
    if (noun === quality) continue;
    const name = single ? one(tongue, noun, ending) : finished(tongue, both(lexiconOf(tongue), quality, noun));
    if (!name) continue;
    return kind === 'given' && single && tongue.style === 'coded' && rng.chance(0.8) ? `${name}-${rng.int(2, 99)}` : name;
  }
  return 'Aranel';
}

/** A family name that does not repeat the given one. */
export function speakFamily(rng: PRNG, tongue: Tongue | undefined, given: string): string {
  if (!tongue?.lexicon) return speak(rng, tongue, 'family');
  const own = new PRNG(rng.next() * 2 ** 32), name = speak(own, tongue, 'family');
  return name === given ? speak(own, tongue, 'family') : name;
}

const known = new Map<string, Map<string, string>>();
/** Every name of a kind that the language can form, with its English meaning. */
function namesIn(t: Tongue, kind: NameKind): Map<string, string> {
  const key = `${t.style}:${t.seed}:${t.culture ?? ''}:${t.shifts?.join('.') ?? ''}:${kind}`;
  let all = known.get(key);
  if (all) return all;
  if (known.size > 160) known.clear();
  const p = PATTERNS[kind], x = lexiconOf(t);
  all = new Map();
  const add = (name: string | null, words: string) => { if (name && !all!.has(name)) all!.set(name, upper(title(p.gloss(words)))); };
  if (x.culture) for (const g of namesOfCulture(t, x.culture, kind)) for (const [name, meaning] of g.names) if (!all.has(name)) all.set(name, meaning);
  if (x.culture) return known.set(key, all), all;
  if (p.single) for (const noun of p.nouns) for (const ending of p.ending ? soundsOf(t)[p.ending] : [undefined]) add(one(t, noun, ending), noun);
  for (const quality of p.qualities) for (const noun of p.nouns) if (quality !== noun) add(finished(t, both(x, quality, noun)), `${quality} ${noun}`);
  known.set(key, all);
  return all;
}

/** What a name means in English, when it is one that this language makes. */
export function meaningOf(t: Tongue, name: string, kind: NameKind): string | undefined {
  if (!t.lexicon) return undefined;
  const [, word, number] = /^(.*?)(?:-(\d+))?$/.exec(name)!;
  const meaning = namesIn(t, kind).get(word);
  return meaning && (number ? `${meaning} ${number}` : meaning);
}

/** What the language calls itself. */
export const tongueName = (t: Tongue) => speak(new PRNG(`${t.style}:${t.seed}:self`), t, t.lexicon ? 'speech' : 'place');

/** The word for any English one. Words outside the usual list are made up on the spot, always the same way. */
export const wordFor = (t: Tongue, english: string) => {
  const meaning = english.toLowerCase();
  return shifted(lexiconOf(t).words.get(meaning) ?? coin(new PRNG(hashString(`${t.style}:${t.seed}:${meaning}`)), t), t.shifts);
};

/** A few words of it, always the same ones. */
export function vocabulary(t: Tongue): [meaning: string, word: string][] {
  if (t.lexicon) return MEANINGS.map((m) => [m, wordFor(t, m)]);
  const used = new Set<string>();
  return MEANINGS.map((m) => {
    const rng = new PRNG(hashString(`${t.style}:${t.seed}:${m}`));
    let word = root(rng, t).toLowerCase();
    while (used.has(word)) word = root(rng, t, 2).toLowerCase();
    used.add(word);
    return [m, word];
  });
}

/*
 * How names were made before languages had words. Cities, months, and officials are worked out each time
 * a map is opened, so maps from then still need it for theirs to stay the same.
 */
function root(rng: PRNG, t: Tongue, least = 1): string {
  const s = soundsOf(t);
  for (let attempt = 0; ; attempt++) {
    const n = Math.max(least, rng.pickWeighted(s.before));
    let word = '';
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      word += rng.pick(s.onsets) + rng.pick(s.vowels);
      if (rng.chance(last || n === 1 ? Math.min(0.95, s.closed + (n === 1 ? 0.45 : 0.1)) : s.closed * 0.45)) word += rng.pick(s.codas);
    }
    word = tidy(word);
    const rough = CLUMSY.test(word) || word.length < 3 || word.length > 9 || UNFIT.test(word);
    if (!rough || attempt > 30) return rough ? 'Aran' : shifted(word, t.shifts);
  }
}

function speakInSounds(rng: PRNG, tongue: Tongue, kind: NameKind): string {
  let name = say(rng, tongue, kind);
  for (let i = 0; i < 8 && WORDS.has(name.toLowerCase()); i++) name = say(rng, tongue, kind);
  return name;
}
function say(rng: PRNG, tongue: Tongue, kind: NameKind): string {
  const s = soundsOf(tongue);
  if (kind === 'people') return clean(upper(join(root(rng, tongue, 1), rng.pick(s.people))));
  if (kind === 'family') return clean(upper(rng.chance(0.55) ? join(root(rng, tongue), rng.pick(s.family)) : root(rng, tongue, 2)));
  if (kind === 'given' && tongue.style === 'coded' && rng.chance(0.6)) return `${upper(root(rng, tongue))}-${rng.int(2, 99)}`;
  return upper(root(rng, tongue, kind === 'place' ? 2 : 1));
}
const clean = (name: string) => (UNFIT.test(name) ? 'Aranel' : tidy(name));

