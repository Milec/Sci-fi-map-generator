import type { Cause, Empire, Language, NameSource, Planet, Species, StarSystem, Tongue, WayKey } from '../types/galaxy';
import { cultureOf } from './cultures';
import { holdOn } from './armies';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { newsDays, selfRule } from './distance';
import type { WorldEffects } from './features';
import { because, birthOf, latest } from './motives';
import { plural } from './narrative';
import { getSystemEmpires } from './ownership';
import { hashString, PRNG } from './prng';
import { dominantSpecies } from './culture';
import { driftTongue, meaningOf, pickTongue, speak, tongueName } from './tongue';
import { clamp, pairKey } from './util';
import { note } from './worlds';

/**
 * Languages and the peoples who speak them. Speech drifts apart wherever people stop talking to
 * each other: across a border, or months from the capital. Rulers press their own language on
 * those they govern, traders settle on one that all of them half know, and small ones die.
 */

const MOST_LIVING = 70;

// ---------------------------------------------------------------- ways of life

interface Way {
  text: string;
  fx?: Partial<WorldEffects>;
  /** How readily strangers are taken in, which shapes what people think of citizenship */
  open?: number;
  /** What it does to the gap between rich and poor */
  gap?: number;
  /** Who inherits, where that is not the eldest */
  heir?: 'youngest' | 'any';
}
export const WAYS: Record<WayKey, { label: string; of: Way[] }> = {
  law: { label: 'Justice', of: [
    { text: 'A written code, the same for everyone', fx: { calm: 0.02 } }, { text: 'Judges follow earlier rulings', fx: { prosperity: 0.006 } },
    { text: 'The family of a victim sets the price', fx: { calm: -0.03 } }, { text: 'Elders decide each case in public' },
    { text: 'Juries drawn by lot from the district', fx: { calm: 0.02 } }, { text: 'Guilds judge their own members', fx: { industry: 0.015 } },
    { text: 'The head of a household answers for everyone in it' }, { text: 'Citizens vote in the square on every serious case', fx: { calm: 0.01 } }, { text: 'Judges must first pass a state examination', fx: { research: 0.01 } },
    { text: 'Quarrels may be settled by single combat', fx: { calm: -0.03 } }, { text: 'An assembly of all free adults meets once a year to judge' },
  ] },
  inheritance: { label: 'Inheritance', of: [
    { text: 'The eldest child takes everything', gap: 0.03, fx: { calm: -0.02 } }, { text: 'All children share equally', gap: -0.025, heir: 'any', fx: { prosperity: 0.004 } }, { text: 'The youngest child, who stayed to care for the parents', heir: 'youngest' },
    { text: 'Property passes through the mother’s line' }, { text: 'Land belongs to the clan and is never inherited', gap: -0.02, fx: { food: 0.015 } }, { text: 'Half goes to the community', gap: -0.035, fx: { calm: 0.02 } },
    { text: 'Whoever the will names, related or not', heir: 'any' }, { text: 'Adopted heirs rank with those born to the family', fx: { calm: 0.01 } },
  ] },
  marriage: { label: 'Marriage', of: [
    { text: 'For life, by contract between two families' }, { text: 'For seven years, renewed if both agree' }, { text: 'Group households of four to eight adults', fx: { housing: 0.02 } },
    { text: 'No ceremony, only a shared address' }, { text: 'Couples marry only after their first child' }, { text: 'Each spouse keeps a separate home' },
    { text: 'Arranged by a matchmaker, who is fined if it fails' }, { text: 'Sealed by sharing bread and salt' }, { text: 'Sworn in seven steps around a fire' },
  ] },
  dead: { label: 'The dead', of: [
    { text: 'Burned, with the ashes kept in the home' }, { text: 'Buried under a tree that carries their name' }, { text: 'Sent into the star' },
    { text: 'Laid in open towers for wild animals' }, { text: 'Kept in vaults and visited every year' }, { text: 'Given to medicine, and never named again', fx: { research: 0.01 } },
    { text: 'Sent downriver in a burning boat' }, { text: 'Buried under a mound with everything they owned' }, { text: 'Embalmed, with a painted face over their own' }, { text: 'Greeted every morning at a shrine in the home' },
  ] },
  strangers: { label: 'Strangers', of: [
    { text: 'Must be fed for three days before anyone asks their name', open: 0.2, fx: { calm: 0.01 } }, { text: 'May trade at the port but not enter the city', open: -0.25 }, { text: 'Need a local sponsor who answers for their debts', open: -0.1 },
    { text: 'Are addressed only through an interpreter', open: -0.2 }, { text: 'Can become citizens after ten years of work', open: 0.35, fx: { industry: 0.01 } }, { text: 'Pay a tax for each night they stay', open: -0.1 },
    { text: 'Are owed a meal, a bath, and a gift when they leave', open: 0.2, fx: { calm: 0.01 } }, { text: 'Are met at the door with bread and salt', open: 0.15 }, { text: 'Live in a quarter of their own, under their own judges' }, { text: 'Must drink with the host before any business is mentioned' },
  ] },
  work: { label: 'Work', of: [
    { text: 'Four days of work, then two of rest' }, { text: 'Work stops for a month at the harvest', fx: { food: 0.01 } }, { text: 'Children learn the trade of a parent', fx: { industry: 0.01 } },
    { text: 'Everyone owes one year in ten to public works', fx: { industry: 0.015 } }, { text: 'Direct fees for teaching or medical care are prohibited', fx: { research: 0.01 } }, { text: 'Night work is forbidden by law' },
    { text: 'The city closes for public games eight times a year' }, { text: 'Everyone works, then bathes together, every day' }, { text: 'Shops shut through the hottest hours' }, { text: 'Officials step down from office at sixty', fx: { calm: 0.01 } }, { text: 'Neighbors build each new house together', fx: { housing: 0.01 } },
  ] },
};
export const WAY_KEYS = Object.keys(WAYS) as WayKey[];
/** The customs of a people, ready to print. */
export const waysOf = (l: Language) => WAY_KEYS.map((key) => ({ key, label: WAYS[key].label, text: WAYS[key].of[l.ways[key] % WAYS[key].of.length].text }));

/** The custom that a nation's own language carries with it. */
export function wayOf(languages: Language[] | undefined, e: Pick<Empire, 'speech'>, key: WayKey): Way | undefined {
  const l = languages?.find((x) => x.id === e.speech?.id), of = WAYS[key].of;
  return l && of[l.ways[key] % of.length];
}

/** Share of customs that two nations have in common. Zero where both speak the same language, which counts by itself. */
export function sharedWays(languages: Language[], a: Pick<Empire, 'speech'>, b: Pick<Empire, 'speech'>): number {
  if (!a.speech || !b.speech || a.speech.id === b.speech.id) return 0;
  const x = languages.find((l) => l.id === a.speech!.id), y = languages.find((l) => l.id === b.speech!.id);
  return x && y ? WAY_KEYS.filter((k) => x.ways[k] === y.ways[k]).length / WAY_KEYS.length : 0;
}

// ---------------------------------------------------------------- families

export const familyOf = (l: Language, all: Language[]) => all.find((x) => x.id === l.root) ?? l;
export const isLiving = (l: Language) => l.until === undefined;
/** From the first ancestor down to the language itself. */
export function lineage(l: Language, all: Language[]): Language[] {
  const out = [l];
  for (let at = l; at.parent && out.length < 20; ) {
    const up = all.find((x) => x.id === at.parent);
    if (!up) break;
    out.unshift((at = up));
  }
  return out;
}
/** The language a nation is governed in, or that of its founders in older saves. */
export const nationTongue = (languages: Language[] | undefined, emp: Empire | undefined, species: Species | undefined): Tongue | undefined =>
  languages?.find((l) => l.id === emp?.speech?.id)?.tongue ?? species?.tongue;
/** How a people writes a year. */
export const reckon = (l: Language, year: number) => `Year ${(year - l.era.from).toLocaleString('en-US')} from ${l.era.what}`;

const FIRSTS = ['the first city', 'the first harvest ever counted', 'the first king', 'the great flood', 'the first written law', 'the year the sky fell', 'the unification', 'the first voyage'];

function addLanguage(ctx: HistoryContext, l: Omit<Language, 'id' | 'name' | 'peak'>, name: string): Language {
  const taken = new Set(ctx.languages.map((x) => x.name));
  const home = (ctx.systemById.get(l.homeId)?.name ?? '').split(/[-\s]/)[0];
  const own = [name, `${home} ${name}`, `New ${name}`, `High ${name}`].find((n) => !taken.has(n)) ?? `${name} ${ctx.languages.length}`;
  const made: Language = { id: `lang-${ctx.languages.length}`, name: own, peak: 0, ...l };
  ctx.languages.push(made);
  return made;
}

/** The language a species spoke before it left home, first written down when needed. */
function rootOf(ctx: HistoryContext, sp: Species): Language {
  let at = sp;
  for (let i = 0; at.parentSpeciesId && i < 12; i++) at = ctx.species.find((s) => s.id === at.parentSpeciesId) ?? { ...at, parentSpeciesId: undefined };
  const known = ctx.languages.find((l) => l.speciesId === at.id && !l.parent);
  if (known) return known;
  const rng = new PRNG(`${at.id}:${at.name}:speech`);
  const tongue = at.tongue ?? pickTongue(rng, at.archetype);
  const since = at.milestones?.agriculture ?? at.emergedYear;
  const culture = cultureOf(tongue.culture);
  const made = addLanguage(ctx, {
    tongue, root: '', since, speciesId: at.id, homeId: at.homeSystemId, loans: [],
    ways: Object.fromEntries(WAY_KEYS.map((k) => { const any = rng.int(0, WAYS[k].of.length - 1); return [k, culture?.ways[k] ?? any]; })) as Language['ways'],
    era: { from: Math.round(Math.max(since, -rng.int(9, 88) * 100 - rng.int(0, 99))), what: rng.pick(culture?.eras ?? FIRSTS) },
  }, tongueName(tongue));
  made.root = made.id;
  return made;
}

// ---------------------------------------------------------------- one generation

interface World { planet: Planet; system: StarSystem; emp: Empire; days: number }

export function stepLanguages(ctx: HistoryContext, year: number) {
  const rng = new PRNG(`${ctx.config.seed}:speech:${year}`);
  const byId = new Map(ctx.languages.map((l) => [l.id, l]));
  const worlds: World[] = [];
  // People under an invader still talk to each other
  const occupied = new Map<string, number>();
  for (const system of ctx.systems) {
    for (const planet of system.planets) {
      if (planet.populationBillions <= 0) {
        if (planet.speech) planet.speech = undefined;
        continue;
      }
      const emp = planet.colonyEmpireId ? ctx.empireById.get(planet.colonyEmpireId) : undefined;
      if (!emp || !isNation(emp)) {
        if (planet.speech) occupied.set(planet.speech.id, (occupied.get(planet.speech.id) ?? 0) + planet.populationBillions);
        continue;
      }
      if (!planet.speech || !byId.has(planet.speech.id)) {
        const sp = ctx.species.find((s) => s.id === dominantSpecies(planet));
        const own = byId.get(emp.speech?.id ?? '');
        const root = rootOf(ctx, sp ?? ctx.species.find((s) => s.id === emp.speciesId)!);
        const l = own && (!sp || !isLiving(root) || sp.id === emp.speciesId || familyOf(own, ctx.languages) === root) ? own : root;
        byId.set(l.id, l);
        planet.speech = { id: l.id, since: year, apart: 0, ruler: emp.id, ruled: year, fx: {} };
        planet.tongue ??= l.tongue;
      } else if (planet.speech.ruler !== emp.id) planet.speech = { ...planet.speech, ruler: emp.id, ruled: year };
      worlds.push({ planet, system, emp, days: ctx.chart ? newsDays(ctx.chart, emp, system.id) : 0 });
    }
  }
  chooseOfficial(ctx, rng, worlds, year);
  drift(ctx, rng, worlds, year);
  press(ctx, rng, worlds, year);
  if (year % 100 === 0) chooseTradeTongue(ctx, rng, worlds, year);
  borrow(ctx, rng, worlds, year);
  settle(ctx, worlds, occupied, year);
}

const share = (list: World[], of: (w: World) => boolean) => {
  let all = 0, some = 0;
  for (const w of list) {
    all += w.planet.populationBillions;
    if (of(w)) some += w.planet.populationBillions;
  }
  return some / Math.max(0.01, all);
};
const groupBy = (worlds: World[], key: (w: World) => string | null) => {
  const out = new Map<string, World[]>();
  for (const w of worlds) {
    const k = key(w);
    if (k !== null) out.set(k, [...(out.get(k) ?? []), w]);
  }
  return out;
};
const largest = (list: World[]) => list.reduce((a, b) => (b.planet.populationBillions > a.planet.populationBillions ? b : a));

/** Every nation is governed in one language, normally that of its capital. */
function chooseOfficial(ctx: HistoryContext, rng: PRNG, worlds: World[], year: number) {
  for (const [id, own] of groupBy(worlds, (w) => w.emp.id)) {
    const emp = ctx.empireById.get(id)!;
    const spoken = groupBy(own, (w) => w.planet.speech!.id);
    const name = (l: string) => ctx.languages.find((x) => x.id === l)!;
    if (!emp.speech) {
      const seat = own.filter((w) => w.system.id === emp.capitalSystemId);
      const l = name(largest(seat.length ? seat : own).planet.speech!.id);
      emp.speech = { id: l.id, root: l.root, since: year };
      continue;
    }
    const old = name(emp.speech.id);
    if (share(own, (w) => w.planet.speech!.id === old.id) > 0.12) continue;
    const [top, list] = [...spoken].sort((a, b) => share(own, (w) => w.planet.speech!.id === b[0]) - share(own, (w) => w.planet.speech!.id === a[0]))[0];
    if (share(own, (w) => w.planet.speech!.id === top) < 0.55 || !rng.chance(0.2)) continue;
    const l = name(top);
    emp.speech = { id: l.id, root: l.root, since: year, before: old.id };
    pushEvent(ctx, year, 'culture', `${emp.name} Adopts ${l.name}`, ctx.phrases.pick('official', [
      `Courts in ${emp.name} had conducted proceedings in ${old.name} long after most residents stopped speaking it. In Year ${year}, statutes and court records shifted to ${l.name}.`,
      `${emp.name} replaced ${old.name} with ${l.name} in its schools and ministries. Two generations of civil servants had to sit their examinations again.`,
    ]), { empireId: emp.id, systemId: list[0].system.id, causes: [{ text: `${Math.round(share(own, (w) => w.planet.speech!.id === top) * 100)}% of its people already spoke ${l.name}` }] });
  }
}

/** Speech that is not heard from the center for centuries becomes a language of its own. */
function drift(ctx: HistoryContext, rng: PRNG, worlds: World[], year: number) {
  for (const [id, speakers] of groupBy(worlds, (w) => w.planet.speech!.id)) {
    const l = ctx.languages.find((x) => x.id === id)!;
    // The center moves when nobody there speaks the language any more
    if (!speakers.some((w) => w.system.id === l.homeId)) {
      const next = largest(speakers);
      l.homeId = next.system.id;
      for (const w of speakers) if (w.emp === next.emp) w.planet.speech = { ...w.planet.speech!, apart: Math.max(0, w.planet.speech!.apart - 300) };
    }
    const home = ctx.systemById.get(l.homeId)!;
    const center = speakers.find((w) => w.system.id === l.homeId)!.emp;
    const seat = { capitalSystemId: home.id };
    const groups = groupBy(speakers, (w) => {
      const far = selfRule(ctx.chart ? newsDays(ctx.chart, { ...seat, technologies: w.emp.technologies }, w.system.id) : 0);
      const s = w.planet.speech!;
      // A hive has one mind, and so one speech
      if (w.emp.authority === 'Gestalt') return null;
      const same = w.emp === center, friends = !same && (w.emp.allies.includes(center.id) || w.emp.overlordId === center.id || center.overlordId === w.emp.id || (!!w.emp.federationId && w.emp.federationId === center.federationId));
      const gain = same ? 38 * far - 9 : (friends ? 14 : 27) * (0.65 + far);
      w.planet.speech = { ...s, apart: Math.round(clamp(s.apart + gain, 0, 4000)) };
      return same && far < 0.28 ? null : w.emp.id;
    });
    if (ctx.languages.filter(isLiving).length >= MOST_LIVING) continue;
    for (const [empId, group] of groups) {
      const people = group.reduce((n, w) => n + w.planet.populationBillions, 0);
      const apart = group.reduce((n, w) => n + w.planet.speech!.apart * w.planet.populationBillions, 0) / people;
      if (people < 1.5 || apart < 480 || !rng.chance(0.13)) continue;
      const seat = largest(group), emp = ctx.empireById.get(empId)!;
      const { tongue, change } = driftTongue(rng, l.tongue);
      const ways = { ...l.ways };
      for (const k of rng.shuffle([...WAY_KEYS]).slice(0, 2)) ways[k] = rng.int(0, WAYS[k].of.length - 1);
      const born = emp !== center && rng.chance(0.6) ? birthOf(ctx, emp) : undefined;
      const made = addLanguage(ctx, {
        tongue, parent: l.id, root: l.root, since: year, speciesId: l.speciesId, homeId: seat.system.id, ways, change,
        loans: l.loans.slice(-2), era: born ? { from: emp.foundedYear, what: `the founding of ${emp.name}` } : l.era,
      }, tongueName(tongue));
      for (const w of group) w.planet.speech = { ...w.planet.speech!, id: made.id, since: year, apart: 0 };
      if (emp.speech?.id === l.id && share(worlds.filter((w) => w.emp === emp), (w) => w.planet.speech!.id === made.id) > 0.5) emp.speech = { id: made.id, root: made.root, since: year, before: l.id };
      if (people < 5) {
        note(seat.planet, year, `The speech of its people was recognized as a language, ${made.name}.`);
        continue;
      }
      pushEvent(ctx, year, 'culture', `${made.name} Becomes a Language`, ctx.phrases.pick('language', [
        `Travelers from ${home.name} could no longer follow spoken exchanges on ${seat.planet.name}. Linguists in ${emp.name} ceased classifying the local dialect as degraded ${l.name} and published the first formal grammar of ${made.name}.`,
        `Schools on ${seat.planet.name} had maintained written ${l.name} despite widespread divergence in everyday speech. In Year ${year}, ${emp.name} adopted the spoken vernacular into the curriculum under the name ${made.name}.`,
        `A treaty between ${emp.name} and its neighbors had to be translated from ${l.name} into ${made.name}, which until then had been thought of as an accent.`,
      ]) + ` ${change}.`, {
        empireId: emp.id, systemId: seat.system.id, quadrantId: seat.system.quadrantId,
        causes: reasons(
          emp !== center ? because(birthOf(ctx, emp), `Centuries under a different flag from ${home.name}`) ?? { text: `Centuries under a different flag from ${home.name}` } : { text: `News from ${home.name} takes ${plural(Math.round(newsDays(ctx.chart!, { capitalSystemId: home.id, technologies: emp.technologies }, seat.system.id)), 'day')}` },
          { text: `About ${Math.round(apart / 50) * 50} years of growing apart` },
        ),
      });
    }
  }
}

/** Rulers press their language on others, by schooling, by law, or by wearing them down. */
function press(ctx: HistoryContext, rng: PRNG, worlds: World[], year: number) {
  for (const [id, own] of groupBy(worlds, (w) => w.emp.id)) {
    const emp = ctx.empireById.get(id)!;
    const l = ctx.languages.find((x) => x.id === emp.speech!.id)!;
    const has = (e: Empire['ethics'][number]) => emp.ethics.includes(e);
    if (emp.speech!.ban && emp.speech!.ban.until <= year) emp.speech = { ...emp.speech!, ban: undefined };
    const strangers = groupBy(own.filter((w) => w.planet.speech!.id !== l.id), (w) => w.planet.speech!.id);
    if (!strangers.size) continue;
    const [most, them] = [...strangers].sort((a, b) => share(own, (w) => w.planet.speech!.id === b[0]) - share(own, (w) => w.planet.speech!.id === a[0]))[0];
    if (!emp.speech!.ban && (has('Xenophobe') || has('Authoritarian')) && share(own, (w) => w.planet.speech!.id === most) > 0.1 && rng.chance(has('Xenophobe') ? 0.035 : 0.012)) {
      const other = ctx.languages.find((x) => x.id === most)!, at = largest(them);
      const event = pushEvent(ctx, year, 'culture', `${other.name} Banned in ${emp.name}`, ctx.phrases.pick('ban', [
        `Signs, schoolbooks, and prayers in ${other.name} became illegal across ${emp.name}. On ${at.planet.name}, families taught it to their children at night.`,
        `${emp.name} closed the last school that taught in ${other.name} and fined parents who gave their children ${other.name} names. Attendance at school on ${at.planet.name} fell by half.`,
      ]), {
        empireId: emp.id, systemId: at.system.id, quadrantId: at.system.quadrantId,
        causes: reasons({ text: `${Math.round(share(own, (w) => w.planet.speech!.id === most) * 100)}% of its people spoke ${other.name}` }, because(latest(ctx, year, 500, (e) => e.empireId === emp.id && e.category === 'war' && them.some((w) => w.system.id === e.systemId)), 'The conquest that brought them in')),
      });
      emp.speech = { ...emp.speech!, ban: { id: most, until: year + rng.pick([75, 100, 150]) } };
      addUnrest(emp, 2.5, `The ban on ${other.name}`, event);
    }
    for (const w of own) {
      const s = w.planet.speech!;
      if (s.id === l.id || year - s.ruled < 150) continue;
      const old = ctx.languages.find((x) => x.id === s.id)!;
      const kin = old.root === l.root;
      const chance = 0.04 * (kin ? 1.7 : 1) * (dominantSpecies(w.planet) === emp.speciesId ? 1.5 : 0.6) * (has('Xenophobe') ? 1.6 : has('Xenophile') || has('Egalitarian') ? 0.5 : 1)
        * (emp.speech!.ban?.id === old.id ? 2.2 : 1) * [0.75, 1, 1.35][emp.laws?.level.schooling ?? 1] * (1 - selfRule(w.days)) * (1 / (1 + w.planet.populationBillions / 25)) * (old.trade && !old.trade.until ? 0.4 : 1)
        // Orders are given in one language, and soldiers marry where they are stationed
        * (1 + clamp((holdOn(ctx.armies, w.planet) - 1) * 0.2, 0, 0.5));
      if (!rng.chance(chance)) continue;
      w.planet.speech = { ...s, id: l.id, since: year, apart: 0, before: old.id };
      note(w.planet, year, `Most children now grew up speaking ${l.name} rather than ${old.name}.`);
      if (!kin && rng.chance(0.4)) rename(ctx, rng, w, l, old, year);
    }
    // Names that conquerors gave can be undone by those who take the stars back
    for (const w of own) {
      const past = w.system.formerNames?.at(-1);
      if (past && w.system.formerNames!.length < 3 && year - past.until >= 100 && ctx.languages.find((x) => x.id === past.languageId)?.root === l.root && ctx.languages.find((x) => x.id === past.givenIn)?.root !== l.root && rng.chance(0.15)) restore(ctx, w, past.name, l, year);
    }
  }
}

function giveName(w: World, name: string, nameIn: NameSource | undefined, from: Language, to: Language, year: number) {
  const { system } = w;
  const old = system.name;
  const own = (text: string) => (text === old || text.startsWith(`${old} `) ? name + text.slice(old.length) : text);
  system.formerNames = [...(system.formerNames ?? []), { name: old, until: year, languageId: from.id, givenIn: to.id, nameIn: system.nameIn }];
  system.name = name;
  system.nameIn = nameIn;
  for (const p of system.planets) {
    p.name = own(p.name);
    p.moons = p.moons.map((m) => ({ ...m, name: own(m.name) }));
  }
  system.stations = system.stations.map((s) => ({ ...s, name: own(s.name) }));
}
const calledAlready = (ctx: HistoryContext, name: string) => ctx.systems.some((s) => s.name === name || s.formerNames?.some((f) => f.name === name));

/** A star that has been governed in another language long enough is written down under another name. */
function rename(ctx: HistoryContext, rng: PRNG, w: World, l: Language, old: Language, year: number) {
  if (w.system.locked || (w.system.formerNames?.length ?? 0) >= 3 || getSystemEmpires(w.system).length > 1) return;
  const before = w.system.name;
  let name = '';
  for (let i = 0; i < 12 && (!name || calledAlready(ctx, name)); i++) name = speak(rng, l.tongue, 'place');
  if (calledAlready(ctx, name)) return;
  giveName(w, name, l.id, old, l, year);
  const means = `, “${meaningOf(l.tongue, name, 'place')}”`;
  note(w.planet, year, `${before} was renamed ${name} in ${l.name}.`);
  if (w.planet.populationBillions < 4) return;
  pushEvent(ctx, year, 'culture', `${before} Becomes ${name}`, ctx.phrases.pick('rename', [
    `${w.emp.name} struck ${before} from its charts and wrote ${name}${means}, in its place. Old maps with the ${old.name} name were still sold under the counter for a century.`,
    `Harbor signs that said ${before} came down in a single week. ${w.emp.name} fined pilots who went on using the ${old.name} name on open channels.`,
    `By Year ${year}, too few residents at ${before} spoke ${old.name} to maintain the original toponym. ${w.emp.name} officially renamed the system ${name}${means} in ${l.name}.`,
  ]), { empireId: w.emp.id, systemId: w.system.id, quadrantId: w.system.quadrantId, causes: tookIt(ctx, w, year) });
}
const tookIt = (ctx: HistoryContext, w: World, year: number): Cause[] =>
  reasons(because(latest(ctx, year, 1200, (e) => e.systemId === w.system.id && e.empireId === w.emp.id && (e.category === 'war' || e.category === 'politics')), `Its capture by ${w.emp.name}`), { text: `${year - w.planet.speech!.ruled} years of rule in another language` });

function restore(ctx: HistoryContext, w: World, name: string, l: Language, year: number) {
  const given = w.system.name;
  if (w.system.locked || ctx.systems.some((s) => s.name === name)) return;
  const last = w.system.formerNames!.at(-1)!;
  giveName(w, name, last.nameIn, ctx.languages.find((x) => x.id === last.givenIn) ?? l, l, year);
  note(w.planet, year, `${given} took back its older name, ${name}.`);
  if (w.planet.populationBillions < 3) return;
  pushEvent(ctx, year, 'culture', `${name} Regains Its Name`, `The star had been called ${given} since Year ${last.until}. ${w.emp.name}, whose people never stopped using the old name at home, restored it on every chart.`, {
    empireId: w.emp.id, systemId: w.system.id, quadrantId: w.system.quadrantId, causes: [{ text: `Rule by people who speak ${l.name}` }],
  });
}

/** Merchants from many nations settle on the language of whoever trades most, or on a rough mix of two. */
function chooseTradeTongue(ctx: HistoryContext, rng: PRNG, worlds: World[], year: number) {
  const nations = [...new Set(worlds.map((w) => w.emp))];
  const weight = new Map<string, number>();
  let all = 0;
  const add = (id: string, n: number) => {
    const l = ctx.empireById.get(id)?.speech?.id;
    if (!l) return;
    weight.set(l, (weight.get(l) ?? 0) + n);
    all += n;
  };
  for (const e of nations) add(e.id, (e.population?.total ?? 1) * 0.02 * (1 + (e.techLevel ?? 1) / 30));
  for (const [key, volume] of ctx.prevTradeVolume) for (const id of key.split('|')) add(id, volume);
  if (all <= 0 || nations.length < 4 || weight.size < 3) return;
  const now = ctx.languages.find((l) => l.trade && l.trade.until === undefined);
  const [first, second] = [...weight].sort((a, b) => b[1] - a[1]);
  if (now) {
    const backers = (weight.get(now.id) ?? 0) + (now.parent && now.mixed ? weight.get(now.parent) ?? 0 : 0);
    if (backers / all > 0.09 || !rng.chance(0.35)) return;
    now.trade = { ...now.trade!, until: year };
    pushEvent(ctx, year, 'culture', `${now.name} Falls Silent in the Ports`, `For ${year - now.trade.since} years a captain who spoke ${now.name} could do business anywhere. The nations behind it had faded, and young pilots no longer saw the point of learning it.`, {
      systemId: now.homeId, causes: [{ text: 'The decline of the nations that carried it' }],
    });
    return;
  }
  if (first[1] / all < 0.24 || !rng.chance(0.4)) return;
  let l = ctx.languages.find((x) => x.id === first[0])!;
  const other = ctx.languages.find((x) => x.id === second[0])!;
  const mix = l.root !== other.root && second[1] / first[1] > 0.55 && rng.chance(0.6);
  if (mix) {
    const words = rng.shuffle(['star', 'ship', 'friend', 'stranger', 'water', 'law']).slice(0, 4);
    l = addLanguage(ctx, {
      tongue: driftTongue(rng, l.tongue).tongue, parent: l.id, root: l.root, since: year, speciesId: l.speciesId, homeId: l.homeId, ways: l.ways, era: l.era, mixed: other.id,
      loans: words.map((meaning) => ({ meaning, from: other.id, year })),
    }, `Lane ${l.name}`);
  }
  l.trade = { since: year };
  const users = nations.filter((e) => e.speech?.id === l.id || e.speech?.id === l.parent);
  pushEvent(ctx, year, 'culture', `${l.name} Becomes the Trade Language`, mix
    ? `Dockhands speaking ${ctx.languages.find((x) => x.id === l.parent)!.name} and ${other.name} developed a working pidgin across shared ports. By Year ${year} it had standardized as ${l.name} and entered commercial contracts.`
    : ctx.phrases.pick('trade-tongue', [
      `Pilots, brokers, and customs officers across ${plural(nations.length, 'nation')} adopted ${l.name} as the standard working language for interstellar shipping.`,
      `Cargo manifests in ${l.name} were accepted at every major port by Year ${year}. Merchant houses in ${plural(nations.length, 'nation')} made it standard training for junior staff.`,
    ]), { systemId: l.homeId, empireId: users[0]?.id, causes: [{ text: `${Math.round((first[1] / all) * 100)}% of trade passed through nations that spoke ${mix ? ctx.languages.find((x) => x.id === l.parent)!.name : l.name}` }] });
}

/** Words follow power, goods, and creeds; so, more slowly, do customs. */
function borrow(ctx: HistoryContext, rng: PRNG, worlds: World[], year: number) {
  const trade = ctx.languages.find((l) => l.trade && l.trade.until === undefined);
  for (const [id, speakers] of groupBy(worlds, (w) => w.planet.speech!.id)) {
    const l = ctx.languages.find((x) => x.id === id)!;
    const seat = speakers.find((w) => w.system.id === l.homeId) ?? speakers[0];
    const ruler = largest(speakers).emp;
    // Words and fashions come from wherever the best songs do
    const admired = ctx.empires.filter((e) => (e.esteem ?? 0) >= 3 && isNation(e) && e.speech && e.speech.id !== l.id && ctx.contactedPairs.has(pairKey(e.id, ruler.id))).sort((a, b) => b.esteem! - a.esteem!)[0];
    if (rng.chance(0.06) && l.loans.length < 5) {
      const spoken = new Set(speakers.map((w) => w.planet.id));
      const next = ctx.communities.filter((c) => c.until === undefined && c.languageId && c.languageId !== l.id && c.people > 0.1 && spoken.has(c.planetId)).sort((a, b) => b.people - a.people)[0];
      const faith = ctx.faiths.find((f) => f.id === seat.planet.faithId);
      const [from, meanings] = rng.pick<[string | undefined, string[]]>([
        [ruler.speech?.id, ['law', 'war']], [trade?.id, ['ship', 'friend', 'stranger']], [ctx.empireById.get(faith?.founderEmpireId ?? '')?.speech?.id, ['death', 'star']],
        ...(admired ? [[admired.speech!.id, ['home', 'friend', 'child']] as [string, string[]]] : []),
        // Children learn words from the children next door
        ...(next?.languageId ? [[next.languageId, ['friend', 'home', 'stranger']] as [string, string[]]] : []),
      ]);
      const meaning = rng.pick(meanings);
      if (from && from !== l.id && from !== l.parent && !l.loans.some((x) => x.meaning === meaning)) l.loans = [...l.loans, { meaning, from, year }];
    }
    if (rng.chance(admired ? 0.022 : 0.014)) {
      const key = rng.pick(WAY_KEYS);
      const model = ruler.speech && ruler.speech.id !== l.id ? ruler.speech.id : admired?.speech!.id;
      const over = model ? ctx.languages.find((x) => x.id === model) : undefined;
      const to = over ? over.ways[key] : rng.int(0, WAYS[key].of.length - 1);
      if (to !== l.ways[key]) {
        l.ways = { ...l.ways, [key]: to };
        l.changes = [...(l.changes ?? []), { key, year, from: over?.id }].slice(-6);
      }
    }
    // A new creed or a new state sometimes starts the count of years again
    const creed = ctx.faiths.find((f) => f.id === seat.emp.stateFaithId && f.kind === 'Religion');
    if (creed && seat.emp.ethics.includes('Spiritualist') && creed.foundedYear > l.era.from && rng.chance(0.02)) l.era = { from: creed.foundedYear, what: `the founding of ${creed.name.replace(/^The /, 'the ')}` };
  }
}

/** Counts speakers, buries dead languages, and works out what speech does for each world. */
function settle(ctx: HistoryContext, worlds: World[], count: Map<string, number>, year: number) {
  const trade = ctx.languages.find((l) => l.trade && l.trade.until === undefined);
  for (const w of worlds) {
    const s = w.planet.speech!, official = w.emp.speech!;
    count.set(s.id, (count.get(s.id) ?? 0) + w.planet.populationBillions);
    const l = ctx.languages.find((x) => x.id === s.id)!;
    const foreign = s.id !== official.id;
    const learned = foreign && year - s.ruled >= 75 ? official.id : trade && trade.id !== s.id && w.planet.populationBillions > 2 && hashString(`${w.planet.id}:port`) % 10 < 5 ? trade.id : undefined;
    const fx: Partial<WorldEffects> = {};
    const add = (more: Partial<WorldEffects> | undefined, by = 1) => {
      for (const [k, v] of Object.entries(more ?? {}) as [keyof WorldEffects, number][]) fx[k] = Math.round(((fx[k] ?? 0) + v * by) * 1000) / 1000;
    };
    if (w.emp.authority !== 'Gestalt') for (const k of WAY_KEYS) add(WAYS[k].of[l.ways[k]]?.fx);
    if (foreign && w.emp.authority !== 'Gestalt') add({ calm: -(l.root === official.root ? 0.04 : 0.1) * (learned === official.id ? 0.6 : 1) * (official.ban?.id === s.id ? 2.5 : 1) });
    if (trade && (s.id === trade.id || learned === trade.id)) add({ prosperity: 0.012 });
    for (const k of Object.keys(fx) as (keyof WorldEffects)[]) if (!fx[k]) delete fx[k];
    w.planet.speech = { ...s, second: learned, fx };
  }
  for (const l of ctx.languages) {
    const n = count.get(l.id) ?? 0;
    l.peak = Math.max(l.peak, Math.round(n * 10) / 10);
    if (n > 0) l.until = undefined;
    // Nobody is raised in a trade mixture, so it lives as long as the ports use it
    else if (l.until === undefined && !(l.trade && l.trade.until === undefined)) {
      l.until = year;
      if (l.peak < 4 || l.mixed) continue;
      const heirs = ctx.languages.filter((x) => x.parent === l.id && isLiving(x));
      pushEvent(ctx, year, 'culture', `The Last Speaker of ${l.name}`, ctx.phrases.pick('last-speaker', [
        `The last native speaker of ${l.name} died at ${ctx.systemById.get(l.homeId)?.name ?? 'home'} in Year ${year}, leaving behind archival recordings compiled by field linguists.`,
        `${l.name} was once the primary language of ${Math.round(l.peak)} billion people. Its final native speaker died in Year ${year}, ending its spoken transmission.`,
      ]) + (heirs.length ? ` ${heirs.map((h) => h.name).slice(0, 3).join(', ')} still ${heirs.length > 1 ? 'descend' : 'descends'} from it.` : ''), {
        systemId: l.homeId, causes: reasons(because(latest(ctx, year, 600, (e) => e.title.startsWith(`${l.name} Banned in`)), 'A ban on speaking it'), { text: 'Children raised in the language of their rulers' }),
      });
    }
  }
}
