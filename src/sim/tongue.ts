import type { Archetype, SoundShift, Tongue, TongueStyle } from '../types/galaxy';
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
  Humanoid: ['flowing', 'harsh', 'clipped', 'open', 'resonant'],
  Avian: ['clipped', 'flowing', 'open', 'clicking'],
  Reptilian: ['sibilant', 'harsh', 'sibilant', 'resonant'],
  Molluscoid: ['open', 'resonant', 'flowing', 'sibilant'],
  Fungoid: ['resonant', 'open', 'flowing', 'sibilant'],
  Lithoid: ['harsh', 'resonant', 'harsh', 'clipped'],
  Machine: ['coded', 'coded', 'clipped', 'harsh'],
  Insectoid: ['clicking', 'sibilant', 'clicking', 'clipped'],
};

export const pickTongue = (rng: PRNG, archetype: Archetype): Tongue => ({ style: rng.pick(USUAL[archetype]), seed: rng.int(1, 0x7fffffff).toString(36) });

interface Inventory extends Sounds {
  /** Chances of one, two, and three syllables */
  lengths: { value: number; weight: number }[];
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
    lengths: [{ value: 1, weight: 0.7 - long * 0.5 }, { value: 2, weight: 2 }, { value: 3, weight: 0.3 + long * 1.1 }],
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
  pf: ['P turned into f', (w) => w.replace(/p(?!h)/g, 'f')],
  tth: ['T between or before vowels turned into th', (w) => w.replace(/t(?=[aeiou])/g, 'th')],
  kh: ['K between vowels faded to h', (w) => w.replace(/(?<=[aeiou])k(?=[aeiou])/g, 'h')],
  bv: ['B turned into v', (w) => w.replace(/b/g, 'v')],
  dz: ['D before e and i turned into z', (w) => w.replace(/d(?=[ei])/g, 'z')],
  gy: ['G before e and i turned into y', (w) => w.replace(/g(?=[ei])/g, 'y')],
  kch: ['K before e and i turned into ch', (w) => w.replace(/k(?=[ei])/g, 'ch')],
  vw: ['V turned into w', (w) => w.replace(/v(?=[aeiou])/g, 'w')],
  rl: ['R between vowels turned into l', (w) => w.replace(/(?<=[aeiou])r(?=[aeiou])/g, 'l')],
  sh: ['S at the start of words faded to h', (w) => w.replace(/^s(?=[aeiou])/, 'h')],
  ending: ['Vowels at the end of words fell away', (w) => w.replace(/(?<=[aeiou][^aeiou]{1,2})[aeiou]$/, '')],
  ao: ['A in the first syllable turned into o', (w) => w.replace(/^([^aeiou]*)a(?![aeiou])/, '$1o')],
  ou: ['O turned into u', (w) => w.replace(/(?<![aeiou])o(?![aeiou])/g, 'u')],
  ei: ['E turned into i', (w) => w.replace(/(?<![aeiou])e(?![aeiou])/g, 'i')],
  merge: ['Pairs of vowels merged into one', (w) => w.replace(/ae|ai/g, 'e').replace(/au|ao|ou|ua/g, 'o').replace(/ei|ie|ia/g, 'i')],
  zs: ['Z turned into s', (w) => w.replace(/z(?!h)/g, 's')],
  mn: ['M at the end of words turned into n', (w) => w.replace(/m$/, 'n')],
  lw: ['L after vowels turned into w', (w) => w.replace(/(?<=[aeo])l(?![aeioul])/g, 'w')],
};
const shifted = (word: string, shifts: SoundShift[] = []) =>
  shifts.reduce((w, id) => {
    const next = SHIFTS[id] ? tidy(SHIFTS[id][1](w)) : w;
    return next.length < 2 || UNFIT.test(next) || CLUMSY.test(next) ? w : next;
  }, word);

/** The same language after centuries on its own: a few of its sounds have changed in every word that has them. */
export function driftTongue(rng: PRNG, t: Tongue): { tongue: Tongue; change: string } {
  const words = Array.from({ length: 24 }, (_, i) => root(new PRNG(`${t.style}:${t.seed}:sample${i}`), t));
  const useful = (Object.keys(SHIFTS) as SoundShift[]).filter((id) => !t.shifts?.includes(id) && words.filter((w) => shifted(w, [id]) !== w).length >= 3);
  const chosen = rng.shuffle(useful).slice(0, 3);
  return { tongue: { ...t, shifts: [...(t.shifts ?? []), ...chosen] }, change: chosen.length ? SHIFTS[chosen[0]][0] + (chosen[1] ? `, and ${SHIFTS[chosen[1]][0].charAt(0).toLowerCase()}${SHIFTS[chosen[1]][0].slice(1)}` : '') : 'Only its words and customs differ' };
}
export const shiftNotes = (t: Tongue) => (t.shifts ?? []).map((id) => SHIFTS[id][0]);

function root(rng: PRNG, t: Tongue, least = 1): string {
  const s = soundsOf(t);
  for (let attempt = 0; ; attempt++) {
    const n = Math.max(least, rng.pickWeighted(s.lengths));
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

/** Joins an ending without doubling its vowel. */
const join = (word: string, ending: string) => (/[aeiou]$/.test(word) && /^[aeiou]/.test(ending) ? word.replace(/[aeiou]+$/, '') : word) + ending;

export type NameKind = 'given' | 'family' | 'place' | 'people';

/** Everyday English words, which would make a sentence about somebody hard to read */
const WORDS = new Set('her his him she the they them you our its this that these those who was were are not and but for from with out all any has had have war sun moon man men hero dead die kill hate lie lose moron mom dad son heir house home star ship new old none nun here there then than when will would did does may can one two ten year sea sir king zoo gun guns gas bun buns shoe sheet thin thing van vans rat rats'.split(' '));

/** A name in the language, or in the common mix of sounds when there is none (older saves). Always one word. */
export function speak(rng: PRNG, tongue: Tongue | undefined, kind: NameKind): string {
  if (!tongue) return generateSyllableName(rng);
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

/** What the language calls itself. */
export const tongueName = (t: Tongue) => speak(new PRNG(`${t.style}:${t.seed}:self`), t, 'place');

const MEANINGS = ['star', 'home', 'water', 'war', 'friend', 'stranger', 'ship', 'death', 'child', 'law'] as const;

/** A few words of it, always the same ones. */
export function vocabulary(t: Tongue): [meaning: string, word: string][] {
  const used = new Set<string>();
  return MEANINGS.map((m) => {
    const rng = new PRNG(hashString(`${t.style}:${t.seed}:${m}`));
    let word = root(rng, t).toLowerCase();
    while (used.has(word)) word = root(rng, t, 2).toLowerCase();
    used.add(word);
    return [m, word];
  });
}
