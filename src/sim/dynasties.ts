import { nameSource } from './etymology';
import { nationTongue, wayOf } from './language';
import type { Empire, House, NameSource, Person, Ruler, RulerTrait, Species } from '../types/galaxy';
import { chronicleSeries } from './ages';
import type { HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { pairKey } from './util';
import { currentRuler, traitWeights } from './leaders';
import { shortNationName } from './narrative';
import { landName, personOf, provincesOf } from './officials';
import { speak } from './tongue';
import { warBetween } from './warfare';

/**
 * Families that hold power: who was born to whom, who married whom, and who is next in line.
 *
 * Empires and kingdoms always have a ruling house. A dictator may found a family that keeps the
 * office, and now and then an elected nation has one that keeps winning. A person's year of death
 * (`until`) is decided at birth, as the end of a reign is, and only recorded once it has passed.
 */

/** Years after losing power before a family stops being a contender. */
const REMEMBERED = 300;
/** People kept per family before old side branches are forgotten */
const CROWDED = 240;

export function lifespan(sp: Species | undefined): number {
  if (sp?.traits.includes('Long-Lived')) return 210;
  if (sp?.archetype === 'Machine' || sp?.archetype === 'Lithoid') return 160;
  if (sp?.traits.includes('Cybernetic')) return 135;
  return 95;
}

const speciesOf = (ctx: HistoryContext, id: string) => ctx.species.find((s) => s.id === id);
export const lifeOf = (ctx: HistoryContext, h: House) => lifespan(speciesOf(ctx, h.speciesId));
export const houseOf = (ctx: Pick<HistoryContext, 'houses'>, id?: string) => (id ? ctx.houses.find((h) => h.id === id) : undefined);
export const personIn = (h: House | undefined, id?: string) => (id ? h?.people.find((p) => p.id === id) : undefined);

/** "House Vael", but "the Vael family" where power is not inherited by law. */
export const houseTitle = (h: Pick<House, 'name' | 'kind'>) => (h.kind === 'royal' ? `House ${h.name}` : `the ${h.name} family`);

/** Alive, and somebody knows where they are. */
export const presentAt = (p: Person, year: number) =>
  p.born <= year && (p.died === null || p.died > year) && !(p.lost !== undefined && p.lost <= year && p.returned === undefined);
/** Born to the family rather than married into it, and still part of it. */
const ofBlood = (p: Person) => !p.origin && !p.moved;
export const adult = (p: Person, life: number, year: number) => year - p.born >= life * 0.19;
export const childrenOf = (h: House, id: string) => h.people.filter((p) => p.parents?.includes(id)).sort((a, b) => a.born - b.born);
const siblingsOf = (h: House, p: Person) => (p.parents ? h.people.filter((q) => q !== p && !q.origin && q.parents?.some((x) => p.parents!.includes(x))) : []);
const isHereditary = (e: Empire) => e.authority === 'Imperial';

/** The laws by which each kind of throne passes on. */
export const HEIR_LAW: Record<string, string> = {
  'Absolute Autocracy': 'The eldest child inherits, then the next in line.',
  'Electoral Empire': 'Electors choose a ruler from the great houses.',
  'Celestial Sultanate': 'The family backs its most capable member, and siblings compete.',
};
/** What the custom of the country makes of that law, where it says something else. */
export const HEIR_CUSTOM = { youngest: 'By the custom of its people the youngest child comes first.', any: 'By the custom of its people any child may be named.' };

/** The living line of succession, closest first: children and their children, then brothers and sisters, then cousins. */
function lineOf(h: House, from: Person, year: number): Person[] {
  const line: Person[] = [], seen = new Set<string>([from.id]);
  const down = (p: Person) => {
    for (const c of childrenOf(h, p.id)) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      if (ofBlood(c) && presentAt(c, year)) line.push(c);
      // Whoever has gone to another house gave up the claim for their children too
      if (!c.moved) down(c);
    }
  };
  let at: Person | undefined = from;
  while (at) {
    down(at);
    const up: Person | undefined = h.people.find((p) => !p.origin && at!.parents?.includes(p.id));
    if (up && !seen.has(up.id)) seen.add(up.id);
    at = up;
  }
  return line;
}

export interface Heir { house: House; person: Person }

/** Who should follow `ruler`, by the law of the land. */
export function heirOf(ctx: HistoryContext, emp: Empire, ruler: Ruler, year: number): Heir | null {
  const house = houseOf(ctx, ruler.houseId);
  const old = personIn(house, ruler.personId);
  if (!house || !old) return null;
  const life = lifeOf(ctx, house), line = lineOf(house, old, year);
  if (line.length === 0) return null;
  if (!isHereditary(emp)) {
    const ready = line.filter((p) => adult(p, life, year) && p.parents?.includes(old.id));
    return ready.length ? { house, person: ready[0] } : null;
  }
  if (emp.governmentSubType === 'Celestial Sultanate' || emp.governmentSubType === 'Electoral Empire') {
    const close = line.slice(0, 5).filter((p) => adult(p, life, year));
    if (close.length) return { house, person: [...close].sort((a, b) => MERIT[b.trait] - MERIT[a.trait])[0] };
  }
  const custom = wayOf(ctx.languages, emp, 'inheritance')?.heir, children = line.filter((p) => p.parents?.includes(old.id));
  if (custom && children.length > 1) {
    if (custom === 'youngest') return { house, person: children.at(-1)! };
    const grown = children.filter((p) => adult(p, life, year));
    if (grown.length) return { house, person: grown.sort((a, b) => MERIT[b.trait] - MERIT[a.trait])[0] };
  }
  return { house, person: line[0] };
}

const MERIT: Record<RulerTrait, number> = {
  Strategist: 9, Builder: 8, Scholar: 7, Reformer: 6, Merchant: 5, Conqueror: 4, Peacemaker: 3, Zealot: 2, Tyrant: 1, Inept: 0,
};

/** The best placed adult of a family that once held power here. */
export function pretenderOf(ctx: HistoryContext, emp: Empire, year: number): Heir | null {
  for (const house of [...ctx.houses].reverse()) {
    if (house.empireId !== emp.id || house.status !== 'Out of power') continue;
    const life = lifeOf(ctx, house);
    const person = house.people.filter((p) => ofBlood(p) && presentAt(p, year) && adult(p, life, year) && year - p.born < life * 0.8).sort((a, b) => a.born - b.born)[0];
    if (person) return { house, person };
  }
  return null;
}

/** A family that lost power here but still has living members. */
export const outOfPower = (ctx: HistoryContext, emp: Empire): House | undefined => {
  for (let i = ctx.houses.length - 1; i >= 0; i--) if (ctx.houses[i].empireId === emp.id && ctx.houses[i].status === 'Out of power') return ctx.houses[i];
  return undefined;
};
/** Whether that family still holds a world of its own, from which it could return. */
export const hasStronghold = (ctx: HistoryContext, emp: Empire): boolean => {
  const h = outOfPower(ctx, emp);
  return !!h && ctx.habitablePlanets.some(({ planet: p }) => p.colonyEmpireId === emp.id && p.character?.powers?.some((w) => w.houseId === h.id));
};

/** An adult of the ruling family who is free to take a command. */
export function spareKin(ctx: HistoryContext, emp: Empire, year: number, pick: (n: number) => number): Heir | null {
  const ruler = currentRuler(emp), house = houseOf(ctx, ruler?.houseId);
  if (!house) return null;
  const life = lifeOf(ctx, house);
  const free = house.people.filter((p) => ofBlood(p) && p.id !== ruler!.personId && !p.rulerId && presentAt(p, year) && adult(p, life, year) && year - p.born < life * 0.6 && p.until > year + 5);
  return free.length ? { house, person: free[pick(free.length)] } : null;
}

/** An adult relative who could take the throne instead of `heir`. */
export function rivalOf(ctx: HistoryContext, house: House, old: Person, heir: Person | undefined, year: number): Heir | null {
  const life = lifeOf(ctx, house);
  const person = [...childrenOf(house, old.id), ...siblingsOf(house, old)].find((p) => p !== heir && ofBlood(p) && presentAt(p, year) && adult(p, life, year));
  return person ? { house, person } : null;
}

/** Descendants of `house` through someone who married into the ruling house of another nation. */
export function kinAbroad(ctx: HistoryContext, house: House, year: number): Heir[] {
  return house.people.flatMap((p) => {
    const host = houseOf(ctx, p.moved?.houseId);
    if (!host || host.status !== 'Ruling' || host.empireId === house.empireId) return [];
    const nation = ctx.empireById.get(host.empireId);
    if (!nation || !isNation(nation)) return [];
    const life = lifeOf(ctx, host), ruler = currentRuler(nation);
    const heirs = childrenOf(host, p.moved!.personId)
      .flatMap((c) => [c, ...childrenOf(host, c.id)])
      .filter((c) => ofBlood(c) && presentAt(c, year) && adult(c, life, year) && c.id !== ruler?.personId);
    // The eldest stays home to inherit there
    const person = heirs[1] ?? heirs[0];
    return person ? [{ house: host, person }] : [];
  });
}

/** Whether the ruling family of `a` has a claim by descent to the throne of `d`. */
export function claimOn(ctx: HistoryContext, a: Empire, d: Empire): Heir | null {
  if (!isHereditary(a) || !isHereditary(d)) return null;
  const house = houseOf(ctx, currentRuler(d)?.houseId);
  const year = (currentRuler(a)?.accededYear ?? 0) + 1;
  return house ? kinAbroad(ctx, house, Math.max(year, currentRuler(d)!.accededYear)).find((k) => k.house.empireId === a.id) ?? null : null;
}

// ---------------------------------------------------------------- births, deaths, and marriages

function newPerson(house: House, p: Omit<Person, 'id' | 'died'>): Person {
  const person: Person = { id: `${house.id}-${house.count++}`, died: null, ...p };
  house.people.push(person);
  return person;
}

/** The year somebody born in `born` will die, if nothing else kills them first. */
function fateOf(ctx: HistoryContext, born: number, life: number, past = 0): number {
  const rng = ctx.houseRng, r = rng.next();
  const age = r < 0.06 ? rng.range(0.01, 0.16) : r < 0.18 ? rng.range(0.18, 0.55) : rng.range(0.66, 1.08);
  return born + Math.max(past + 1, Math.round(age * life));
}

const PRIVATE_LIVES = [
  'fleet officer', 'physician', 'station engineer', 'judge', 'shipyard owner', 'university lecturer', 'pilot', 'broadcaster', 'banker', 'surveyor', 'diplomat', 'mine owner',
];

function marry(ctx: HistoryContext, house: House, p: Person, spouse: Omit<Person, 'id' | 'died' | 'trait'> & { trait?: RulerTrait }): Person {
  const s = newPerson(house, { trait: ctx.houseRng.pick(Object.keys(MERIT) as RulerTrait[]), ...spouse, spouseIds: [p.id] });
  p.spouseIds = [...(p.spouseIds ?? []), s.id];
  return s;
}

/** The language that the family's new names come from. */
const sourceFor = (ctx: HistoryContext, h: House) => nameSource(ctx.languages, ctx.empireById.get(h.empireId), speciesOf(ctx, h.speciesId));
const givenName = (ctx: HistoryContext, h: House) => speak(ctx.houseRng, nationTongue(ctx.languages, ctx.empireById.get(h.empireId), speciesOf(ctx, h.speciesId)), 'given');
const familyName = (ctx: HistoryContext, h: House) => speak(ctx.houseRng, nationTongue(ctx.languages, ctx.empireById.get(h.empireId), speciesOf(ctx, h.speciesId)), 'family');

function privateSpouse(ctx: HistoryContext, house: House, p: Person, year: number) {
  const { houseRng: rng } = ctx, life = lifeOf(ctx, house);
  const born = p.born + Math.round(rng.range(-0.05, 0.05) * life), work = rng.pick(PRIVATE_LIVES);
  return marry(ctx, house, p, {
    name: `${givenName(ctx, house)} ${familyName(ctx, house)}`, nameIn: sourceFor(ctx, house), born, until: fateOf(ctx, born, life, year - born), origin: work, wedYear: year,
  });
}

function bear(ctx: HistoryContext, emp: Empire, house: House, p: Person, spouse: Person, born: number, past = 0): Person {
  const rng = ctx.houseRng, life = lifeOf(ctx, house);
  // Children are often named after somebody, and often take after somebody
  const elders = house.people.filter((q) => !q.origin && q.rulerId && q.id !== p.id && born - q.born < life * 5);
  const taken = new Set(childrenOf(house, p.id).map((c) => c.name));
  const namesake = elders.length && rng.chance(0.25) ? rng.pick(elders) : undefined;
  let name = namesake?.name ?? givenName(ctx, house);
  for (let i = 0; taken.has(name) && i < 5; i++) name = givenName(ctx, house);
  const nameIn = namesake?.name === name ? namesake.nameIn : sourceFor(ctx, house);
  const trait = rng.chance(0.3) ? p.trait : rng.chance(0.15) ? spouse.trait : rng.pickWeighted(traitWeights(emp));
  return newPerson(house, { name, nameIn, born, until: fateOf(ctx, born, life, past), parents: [p.id, spouse.id], trait });
}

/** Children born to a couple within (from, to]. */
function births(ctx: HistoryContext, emp: Empire, house: House, p: Person, spouse: Person, from: number, to: number, alive: boolean) {
  const life = lifeOf(ctx, house), rng = ctx.houseRng;
  const lo = Math.max(from, spouse.wedYear ?? from, p.born + Math.round(life * 0.2)), hi = Math.min(to, p.until - 1, spouse.until - 1, (p.returned === undefined && p.lost) || to, (spouse.returned === undefined && spouse.lost) || to, p.born + Math.round(life * 0.52), spouse.born + Math.round(life * 0.52));
  if (hi <= lo) return;
  const expected = ((hi - lo) / (life * 0.3)) * (childrenOf(house, p.id).length ? 2.8 : 4.2);
  const n = Math.floor(expected + rng.next());
  for (let i = 0; i < n; i++) {
    const born = rng.int(lo + 1, hi);
    bear(ctx, emp, house, p, spouse, born, alive ? to - born : 0);
  }
}

/**
 * Births are written down for a whole epoch at once, so a death or disappearance dated within it takes back
 * the children that would have followed. One already on a throne or in another family is born by then instead.
 */
export function takeBack(house: House, p: Person, year: number) {
  const later = childrenOf(house, p.id).filter((c) => c.born > year);
  if (!later.length) return;
  const kept = later.filter((c) => c.rulerId || c.moved || c.kin || c.spouseIds);
  for (const c of kept) c.born = year;
  house.people = house.people.filter((c) => !later.includes(c) || kept.includes(c));
}

/** Sets a death and, for people recorded in two families, sets it in both. */
export function die(ctx: HistoryContext, house: House, p: Person, year: number, fate?: string) {
  if (p.died !== null) return;
  p.died = Math.max(p.born, year);
  p.until = p.died;
  if (fate) p.fate = fate;
  takeBack(house, p, p.died);
  const link = p.moved ?? p.kin, home = houseOf(ctx, link?.houseId), twin = personIn(home, link?.personId);
  if (home && twin && twin.died === null) {
    twin.died = p.died;
    twin.until = p.died;
    twin.fate = p.fate;
    takeBack(home, twin, p.died);
  }
}

interface Founder { nameIn?: NameSource; familyIn?: NameSource; name: string; house: string; trait: RulerTrait; until: number; born?: number }

/** Starts the record of a family with its founder, who usually has a spouse and children already. */
export function foundHouse(ctx: HistoryContext, emp: Empire, year: number, founder: Founder, more: Partial<House> = {}): Heir {
  const house: House = {
    id: `h-${ctx.houseCount++}`, name: founder.house, nameIn: founder.familyIn ?? founder.nameIn, empireId: emp.id, speciesId: emp.speciesId, foundedYear: year,
    kind: isHereditary(emp) ? 'royal' : emp.authority === 'Dictatorial' ? 'ruling' : 'political',
    status: 'Ruling', endedYear: null, people: [], count: 0, feuds: [], ...more,
  };
  // Somebody with the name of a family already on record belongs to it, even if only distantly
  const known = ctx.houses.find((h) => h.empireId === emp.id && h.name === house.name && h.speciesId === house.speciesId);
  if (known) ctx.houseCount--;
  else ctx.houses.push(house);
  return settle(ctx, emp, known ?? house, year, founder);
}

function settle(ctx: HistoryContext, emp: Empire, house: House, year: number, founder: Founder): Heir {
  const rng = ctx.houseRng, life = lifeOf(ctx, house);
  const born = founder.born ?? year - Math.round(rng.range(0.28, 0.46) * life);
  const person = newPerson(house, { name: founder.name, nameIn: founder.nameIn, born, until: Math.max(founder.until, year + 1), trait: founder.trait });
  if (rng.chance(0.93)) {
    const wed = born + Math.round(life * rng.range(0.2, 0.27));
    const spouse = privateSpouse(ctx, house, person, Math.min(wed, year));
    spouse.until = Math.max(spouse.until, year + 1);
    births(ctx, emp, house, person, spouse, wed, year, true);
  }
  return { house, person };
}

/** Somebody leaves their family's home nation to rule another, and their descendants form a house of their own. */
export function branchHouse(ctx: HistoryContext, emp: Empire, heir: Heir, year: number): Heir {
  const stem = heir.house.name.split('-')[0];
  const place = (ctx.systemById.get(emp.capitalSystemId)?.name ?? familyName(ctx, heir.house)).split(' ')[0].replace(/[^\p{L}']/gu, '');
  let name = `${stem}-${place}`;
  if (ctx.houses.some((h) => h.name === name)) name = `${stem}-${familyName(ctx, heir.house)}`;
  const { person: old } = heir;
  const made = foundHouse(ctx, emp, year, { name: old.name, nameIn: old.nameIn, familyIn: heir.house.nameIn, house: name, trait: old.trait, until: old.until, born: old.born }, {
    speciesId: heir.house.speciesId, branchOf: heir.house.id, foundedYear: year,
  });
  // A spouse invented for a founder does not fit somebody who was a child of a known family
  made.house.people = [made.person];
  made.person.spouseIds = undefined;
  made.person.kin = { houseId: heir.house.id, personId: old.id };
  old.moved = { houseId: made.house.id, personId: made.person.id };
  return made;
}

/** Records that someone rules, and that whoever ruled before them no longer does. */
export function seat(ctx: HistoryContext, emp: Empire, ruler: Ruler, heir: Heir, year: number) {
  const { house, person } = heir;
  ruler.houseId = house.id;
  ruler.personId = person.id;
  person.rulerId = ruler.id;
  for (const h of ctx.houses) {
    if (h !== house && h.empireId === emp.id && h.status === 'Ruling') { h.status = 'Out of power'; h.outSince = year; }
  }
  house.status = 'Ruling';
  house.outSince = undefined;
  house.endedYear = null;
  // Too young to govern: somebody else signs the orders for a while
  const life = lifeOf(ctx, house), age = year - person.born;
  if (isHereditary(emp) && age < life * 0.18) {
    const parent = house.people.find((p) => person.parents?.includes(p.id) && presentAt(p, year));
    const elder = parent ?? siblingsOf(house, house.people.find((p) => person.parents?.includes(p.id) && !p.origin) ?? person).find((p) => presentAt(p, year) && adult(p, life, year));
    const province = elder ? undefined : provincesOf(ctx, emp).find((p) => p.division.holder.name);
    ruler.regent = elder ? elder.name.split(' ')[0] : province ? personOf(province.division) : 'a council of ministers';
    ruler.regentUntil = person.born + Math.round(life * 0.18);
    addUnrest(emp, 5, 'A child on the throne');
    pushEvent(ctx, Math.ceil(year / 25) * 25, 'dynasty', `Regency in ${emp.name}`, ctx.phrases.pick('regency', [
      `${person.name} inherited the throne of ${emp.name} aged ${age}. ${elder ? `${ruler.regent}, ${parent ? 'a parent' : 'a close relative'},` : capital(ruler.regent)} governed as regent until Year ${ruler.regentUntil}.`,
      `The succession law of ${emp.name} put a ${age}-year-old on the throne in Year ${year}. ${capital(ruler.regent)} held the seals and the fleet codes during the minority of ${person.name}.`,
      `${person.name} was ${age} when the crown of ${emp.name} passed down. The regency under ${ruler.regent} governed until Year ${ruler.regentUntil} amid persistent resistance from provincial ministries.`,
    ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: [{ text: `The last ruler died when the heir was ${age}` }, { text: 'A law that let children inherit' }] });
  }
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function openFeud(ctx: HistoryContext, a: House, b: House, year: number, cause: string) {
  if (a === b || a.feuds.some((f) => f.houseId === b.id && f.endedYear === undefined)) return;
  a.feuds.push({ houseId: b.id, since: year, cause });
  b.feuds.push({ houseId: a.id, since: year, cause });
}

function closeFeud(a: House, b: House, year: number) {
  for (const [x, y] of [[a, b], [b, a]]) for (const f of x.feuds) if (f.houseId === y.id) f.endedYear ??= year;
}

/** What happens to a family when its ruler is driven out. */
export function purge(ctx: HistoryContext, house: House, year: number, share: number) {
  for (const p of house.people) {
    if (!presentAt(p, year) || p.moved || !ctx.houseRng.chance(share)) continue;
    // Some of those reported dead were never found
    if (!p.origin && ctx.houseRng.chance(0.25)) vanish(ctx, house, p, year);
    else die(ctx, house, p, year, 'Killed when the family lost power');
  }
}

const HIDING = ['a contract pilot', 'a clinic technician', 'a dock worker', 'a farm manager', 'a mercenary', 'a schoolteacher', 'a mining surveyor'];

function vanish(ctx: HistoryContext, house: House, p: Person, year: number) {
  const { houseRng: rng } = ctx;
  p.lost = year;
  takeBack(house, p, year);
  const lives = rng.chance(0.55);
  const refuge = rng.pick(ctx.systems).name;
  p.secret = lives
    ? rng.pick([
        `Alive. ${p.name} works as ${rng.pick(HIDING)} at ${refuge} under another name.`,
        `Alive. ${p.name} was taken to ${refuge} by a member of the household staff and was never told the whole story.`,
        `Alive. ${p.name} left by choice, and paid well at ${refuge} for new papers.`,
      ])
    : rng.pick([
        `Dead. The transport was destroyed near ${refuge}, and the wreck was found but not reported.`,
        `Dead. Agents of the court carried out the killing at ${refuge} and sealed the file.`,
      ]);
  if (!lives) p.until = Math.min(p.until, year);
}

/** Marriages, births, deaths, disappearances, and quarrels in every family during the epoch ending in `year`. */
export function stepDynasties(ctx: HistoryContext, year: number) {
  const rng = ctx.houseRng, from = year - 25;

  for (const emp of ctx.empires) {
    // Galaxies saved before families were recorded start with whoever rules now
    const r = isNation(emp) && isHereditary(emp) ? currentRuler(emp) : undefined;
    if (r && !r.houseId) seat(ctx, emp, r, foundHouse(ctx, emp, r.accededYear, { name: r.name.split(' ')[0], nameIn: r.nameIn, familyIn: r.familyIn, house: r.house ?? shortNationName(emp.name), trait: r.traits[0], until: r.naturalEnd }), r.accededYear);
  }

  for (const house of ctx.houses) {
    if (house.endedYear !== null) {
      // Nothing new is recorded of a family that has ended, but its last members still die
      for (const p of house.people) if (p.died === null && p.until <= year) die(ctx, house, p, p.until);
      continue;
    }
    const emp = ctx.empireById.get(house.empireId)!;
    const life = lifeOf(ctx, house);
    const ruler = currentRuler(emp);
    const head = personIn(house, ruler?.houseId === house.id ? ruler.personId : undefined);
    if (house.status === 'Ruling' && !head) { house.status = 'Out of power'; house.outSince = year; }

    const blood = house.people.filter((p) => ofBlood(p) && presentAt(p, from));
    const lead = head ?? blood.sort((a, b) => a.born - b.born)[0];
    // Only those near the throne have their marriages and children written down
    const near = lead ? new Set([lead, ...childrenOf(house, lead.id), ...childrenOf(house, lead.id).slice(0, 3).flatMap((c) => childrenOf(house, c.id)), ...(blood.length > 9 ? [] : siblingsOf(house, lead))]) : new Set<Person>();
    for (const p of [...near]) {
      if (!ofBlood(p) || !presentAt(p, from) || p.until <= from) continue;
      const age = year - p.born;
      const spouse = p.spouseIds?.map((id) => personIn(house, id)).find((s) => s && presentAt(s, from) && s.until > from);
      if (!spouse && age >= life * 0.21 && age < life * (childrenOf(house, p.id).length ? 0.38 : 0.55) && p.until > year && presentAt(p, year) && rng.chance(p === lead || p.parents?.includes(lead!.id) ? 0.8 : 0.4)) {
        const wed = Math.max(from + 1, p.born + Math.round(life * rng.range(0.2, 0.26)));
        const s = findMatch(ctx, emp, house, p, Math.min(wed, year), p === lead || lineOf(house, lead!, year)[0] === p);
        births(ctx, emp, house, p, s, from, year, false);
      } else if (spouse) births(ctx, emp, house, p, spouse, from, year, false);

      if (p !== head && !p.rulerId && p.until > year && age > life * 0.05 && age < life * 0.4 && rng.chance(0.008)) {
        const when = rng.int(from + 1, year);
        if (when <= p.born) continue;
        vanish(ctx, house, p, when);
        if (house.status === 'Ruling' && house.kind === 'royal') pushEvent(ctx, year, 'dynasty', `Disappearance of ${p.name} ${house.name}`, ctx.phrases.pick('vanished', [
          `${p.name}, ${place(house, p, head)}, boarded a courier in Year ${when} that never reached its next port. ${emp.name} closed the search after two years.`,
          `The escort of ${p.name}, ${place(house, p, head)}, stopped reporting in Year ${when}. Investigators found an empty residence and an edited security log.`,
          `${p.name}, ${place(house, p, head)}, was last recorded passing through a transit station in Year ${when}. No remains were ever identified.`,
        ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: house.feuds.some((f) => f.endedYear === undefined) ? [{ text: 'A family with living enemies' }] : undefined });
      }
    }

    for (const p of house.people) {
      if (p.died !== null || p.until > year || p === head) continue;
      const age = p.until - p.born;
      die(ctx, house, p, p.until, p.fate ?? (p.lost !== undefined ? undefined : age < life * 0.16 ? 'Died in childhood' : age < life * 0.58 ? rng.pick(['Died in an accident', 'Died of illness', 'Killed on fleet service', 'Died in a decompression accident']) : undefined));
    }

    returnOfTheLost(ctx, emp, house, head, year);

    if (!house.people.some((p) => ofBlood(p) && presentAt(p, year)) && house.status !== 'Ruling') {
      house.status = 'Extinct';
      house.endedYear = Math.max(...house.people.filter((p) => !p.origin).map((p) => p.died ?? p.lost ?? year));
    } else if (house.status === 'Out of power' && year - (house.outSince ?? year) >= REMEMBERED) {
      house.status = 'Faded';
      house.endedYear = year;
    }
    if (house.people.length > CROWDED) forget(house, year - life * 5);
  }
  stepFeuds(ctx, year);
}

/** "second in line to the throne" and the like. */
function place(house: House, p: Person, head?: Person): string {
  if (!head) return `of ${houseTitle(house)}`;
  const i = lineOf(house, head, p.lost !== undefined ? p.lost - 1 : head.born).indexOf(p);
  return i === 0 ? 'heir to the throne' : i === 1 ? 'second in line to the throne' : i === 2 ? 'third in line to the throne' : `of ${houseTitle(house)}`;
}

function findMatch(ctx: HistoryContext, emp: Empire, house: House, p: Person, year: number, first: boolean): Person {
  const rng = ctx.houseRng, life = lifeOf(ctx, house);
  if (house.kind !== 'political' && house.status === 'Ruling' && isNation(emp) && rng.chance(0.4)) {
    const matches = ctx.houses.flatMap((h) => {
      const other = ctx.empireById.get(h.empireId)!;
      const key = pairKey(emp.id, other.id);
      // A family that lost power at home still has children to marry, and followers to bring
      const atHome = other === emp && h !== house && h.status === 'Out of power';
      if (!atHome && (h === house || h.status !== 'Ruling' || h.kind === 'political' || !isNation(other) || !ctx.contactedPairs.has(key) || warBetween(ctx, emp.id, other.id))) return [];
      // An heir marries someone they can have children with
      if (first && h.speciesId !== house.speciesId) return [];
      const ruler = atHome ? null : currentRuler(other), top = personIn(h, ruler?.personId);
      const next = top && lineOf(h, top, year)[0], span = lifeOf(ctx, h);
      const person = h.people.find((q) => ofBlood(q) && presentAt(q, year) && q.until > year && q !== top && q !== next && !q.spouseIds && adult(q, span, year) && year - q.born < span * 0.45 && !q.rulerId);
      return person ? [{ value: { h, other, person }, weight: (atHome ? 8 : 12 + Math.max(-10, ctx.trustMap.get(key) ?? 0)) + (h.speciesId === house.speciesId ? 14 : 0) }] : [];
    });
    if (matches.length) {
      const { h, other, person } = rng.pickWeighted(matches);
      const key = pairKey(emp.id, other.id);
      const spouse = marry(ctx, house, p, {
        name: person.name, nameIn: person.nameIn, born: person.born, until: person.until, trait: person.trait, wedYear: year,
        origin: other === emp ? `House ${h.name}` : `House ${h.name} of ${other.name}`, kin: { houseId: h.id, personId: person.id },
      });
      person.moved = { houseId: house.id, personId: spouse.id };
      if (other !== emp) ctx.trustMap.set(key, Math.min(35, (ctx.trustMap.get(key) ?? 0) + 14));
      const feud = house.feuds.some((f) => f.houseId === h.id && f.endedYear === undefined);
      closeFeud(house, h, year);
      if (h.speciesId !== house.speciesId) spouse.childless = true;
      const [a, b] = [shortNationName(emp.name), shortNationName(other.name)];
      if (other === emp) {
        addUnrest(emp, -4);
        chronicleSeries(ctx, year, emp, {
          kind: 'home-marriage', category: 'dynasty', systemId: emp.capitalSystemId,
          causes: [{ text: feud ? 'A feud both houses wanted to end' : `A family that lost power in Year ${h.outSince ?? year} and still had followers` }],
          once: () => [`Marriage of Houses ${house.name} and ${h.name}`, ctx.phrases.pick('home-marriage', [
            `House ${h.name} had ruled ${a} until Year ${h.outSince ?? year}. In Year ${year} ${person.name} of that house married ${p.name} of House ${house.name}, and its old followers came back to the capital.`,
            `${p.name} of House ${house.name} married ${person.name} of House ${h.name} in Year ${year}. The two families had taken power in ${a} from each other, and sat on opposite sides of the hall.`,
          ])],
          many: (n, since) => [`Reconciliations of ${emp.name}`, ctx.phrases.pick('home-marriages', [
            `Between Year ${since} and Year ${year}, House ${house.name} married ${n} times into families that had once ruled ${a}. The latest match was ${p.name} with ${person.name} of House ${h.name}.`,
          ])],
        });
        return spouse;
      }
      chronicleSeries(ctx, year, emp, {
        kind: 'marriage', category: 'dynasty', systemId: emp.capitalSystemId,
        causes: [{ text: feud ? 'A feud both houses wanted to end' : `Two courts on good terms` }],
        once: () => [`Marriage of Houses ${house.name} and ${h.name}`, ctx.phrases.pick('marriage', [
          `${p.name} of House ${house.name} married ${person.name} of House ${h.name} in Year ${year}. The contract tied the courts of ${a} and ${b} together${feud ? ' and closed an old feud' : ', and gave any children a claim to both thrones'}.`,
          `${a} and ${b} sealed a treaty in Year ${year} with the marriage of ${p.name} and ${person.name}.${feud ? ' It also ended the feud between their houses.' : ' Trade delegations signed the same week.'}`,
          `${person.name} of House ${h.name} left ${b} in Year ${year} to marry ${p.name} of House ${house.name}.${feud ? ' Both houses withdrew their old grievances.' : ' The dowry included docking rights.'}`,
        ])],
        many: (n, since) => [`Royal Marriages of ${emp.name}`, ctx.phrases.pick('marriages', [
          `House ${house.name} arranged ${n} foreign marriages between Year ${since} and Year ${year}, the latest between ${p.name} and ${person.name} of House ${h.name} in ${b}.`,
          `From Year ${since} on, ${a} secured its borders through ${n} marriage contracts. The latest joined ${p.name} to ${person.name} of ${b} in Year ${year}.`,
        ])],
      });
      return spouse;
    }
  }
  const officials = house.status === 'Ruling' && rng.chance(0.4) ? provincesOf(ctx, emp).filter((x) => x.division.holder.name && emp.officials?.[x.key]) : [];
  if (officials.length) {
    const o = rng.pick(officials), family = o.division.holder.name.split(' ').pop()!;
    const record = emp.officials![o.key];
    record.loyalty = Math.min(100, record.loyalty + 18);
    const born = p.born + Math.round(rng.range(-0.05, 0.05) * life);
    return marry(ctx, house, p, {
      name: `${givenName(ctx, house)} ${family}`, nameIn: sourceFor(ctx, house), familyIn: o.division.holder.nameIn, born, until: fateOf(ctx, born, life, year - born), wedYear: year,
      origin: `family of ${personOf(o.division)}, who ran ${landName(o.division)}`,
    });
  }
  return privateSpouse(ctx, house, p, year);
}

/** Years later somebody appears who says they are the missing child. Only the game master learns whether it is true. */
function returnOfTheLost(ctx: HistoryContext, emp: Empire, house: House, head: Person | undefined, year: number) {
  const rng = ctx.houseRng, life = lifeOf(ctx, house);
  if (house.status !== 'Ruling' || house.kind !== 'royal' || !head || !isNation(emp)) return;
  const p = house.people.find((x) => x.lost !== undefined && x.claimant === undefined && year - x.lost >= 15 && year - x.born < life * 0.75 && year - x.born > life * 0.2);
  if (!p || !rng.chance(0.3)) return;
  p.claimant = year;
  const real = p.secret?.startsWith('Alive') && p.until > year;
  const accepted = rng.chance(0.4);
  p.secret = real ? 'The claimant was genuine.' : 'The claimant was an impostor who had studied the family records.';
  const at = { empireId: emp.id, systemId: emp.capitalSystemId };
  if (accepted) {
    p.returned = year;
    p.died = null;
    p.until = real ? p.until : fateOf(ctx, p.born, life, year - p.born);
    p.fate = undefined;
  } else {
    p.died = year;
    p.until = year;
    p.fate = 'A claimant to the name was tried and executed';
    addUnrest(emp, 8, 'The execution of a claimant');
  }
  pushEvent(ctx, year, 'dynasty', `The ${p.name} Claimant`, accepted
    ? ctx.phrases.pick('claimant-yes', [
        `Someone claiming to be ${p.name} of House ${house.name}, missing since Year ${p.lost}, reached the capital of ${emp.name} in Year ${year}. The court ran genetic tests, sealed the results, and restored the claimant to the line of succession.`,
        `${year - p.lost!} years after ${p.name} disappeared, a claimant presented private house authentication codes to the court of ${emp.name}. House ${house.name} recognized the claim while sealing independent genetic review reports.`,
      ])
    : ctx.phrases.pick('claimant-no', [
        `A claimant calling themselves ${p.name}, lost since Year ${p.lost}, drew crowds across ${emp.name} in Year ${year}. House ${house.name} had them tried for fraud and executed, and the trial records were classified.`,
        `Someone using the name of ${p.name} raised a following in the outer systems of ${emp.name} in Year ${year}. The court declared them an impostor. Riots followed the execution.`,
      ]), { ...at, causes: [{ text: `The disappearance of ${p.name} in Year ${p.lost}`, event: ctx.events.find((e) => e.title.startsWith(`Disappearance of ${p.name} ${house.name}`))?.id }] });
}

function stepFeuds(ctx: HistoryContext, year: number) {
  const rng = ctx.houseRng;
  for (const a of ctx.houses) {
    for (const f of a.feuds) {
      // Each quarrel is on file with both families, and acted on once
      if (f.endedYear !== undefined || a.id > f.houseId) continue;
      const b = houseOf(ctx, f.houseId)!;
      if (a.endedYear !== null || b.endedYear !== null || (year - f.since > 125 && rng.chance(0.15))) { closeFeud(a, b, year); continue; }
      const [ea, eb] = [ctx.empireById.get(a.empireId)!, ctx.empireById.get(b.empireId)!];
      if (ea === eb) addUnrest(ea, a.status === 'Ruling' || b.status === 'Ruling' ? 2 : 0, 'Feuding houses');
      else {
        const key = pairKey(ea.id, eb.id);
        if (ctx.contactedPairs.has(key)) ctx.trustMap.set(key, Math.max(-25, (ctx.trustMap.get(key) ?? 0) - 4));
      }
      if (!rng.chance(0.07)) continue;
      const [by, of] = rng.chance(0.5) ? [a, b] : [b, a];
      const nation = ctx.empireById.get(of.empireId)!;
      const ruler = currentRuler(nation);
      const victim = of.people.filter((p) => ofBlood(p) && presentAt(p, year) && p.id !== ruler?.personId && adult(p, lifeOf(ctx, of), year))[0];
      if (!victim || !isNation(nation)) continue;
      die(ctx, of, victim, year, `Killed on the orders of ${houseTitle(by)}`);
      addUnrest(nation, 4, 'Feuding houses');
      chronicleSeries(ctx, year, nation, {
        kind: 'feud', category: 'dynasty', systemId: nation.capitalSystemId, causes: [{ text: `A quarrel since Year ${f.since} over ${f.cause}` }],
        once: () => [`The Killing of ${victim.name} ${of.name}`, ctx.phrases.pick('feud', [
          `${victim.name} of ${houseTitle(of)} was shot at a transit terminal in Year ${year}. The order was traced to ${houseTitle(by)}, whose quarrel with the family dated from Year ${f.since}: ${f.cause}.`,
          `A sabotaged airlock killed ${victim.name} of ${houseTitle(of)} in Year ${year}. ${capital(houseTitle(by))} denied involvement. The two families had been enemies since Year ${f.since}, over ${f.cause}.`,
        ])],
        many: (n, since) => [`Blood Feuds in ${nation.name}`, `Between Year ${since} and Year ${year}, ${n} members of leading families in ${nation.name} were killed in private feuds. The latest was ${victim.name} of ${houseTitle(of)}, killed on the orders of ${houseTitle(by)}.`],
      });
    }
  }
}

/** Drops side branches that ended long ago, so that very old families do not fill the map file. */
function forget(house: House, before: number) {
  const byId = new Map(house.people.map((p) => [p.id, p]));
  const keep = new Set<string>();
  const hold = (id: string) => {
    if (keep.has(id)) return;
    keep.add(id);
    for (const parent of byId.get(id)?.parents ?? []) if (byId.has(parent)) hold(parent);
  };
  for (const p of house.people) if (p.rulerId || p.moved || p.kin || p.died === null || p.died > before) hold(p.id);
  // Spouses are kept with whoever is
  for (const p of house.people) if (p.origin && p.spouseIds?.some((id) => keep.has(id) && byId.get(id)?.rulerId)) keep.add(p.id);
  house.people = house.people.filter((p) => keep.has(p.id));
}

/** Brings the record in line with the nations that are left: no families without one, no thrones in fallen states, no links to nowhere. */
export function trimHouses(houses: House[] | undefined, empires: Pick<Empire, 'id' | 'status'>[], year: number): House[] | undefined {
  if (!houses) return undefined;
  const nations = new Map(empires.map((e) => [e.id, e]));
  const left = houses.filter((h) => nations.has(h.empireId));
  const ids = new Set(left.map((h) => h.id));
  const adrift = (link?: { houseId: string }) => !!link && !ids.has(link.houseId);
  return left.map((h) => {
    const fell = h.status === 'Ruling' && nations.get(h.empireId)!.status === 'Extinct';
    const loose = h.feuds.some(adrift) || (h.branchOf && !ids.has(h.branchOf)) || h.people.some((p) => adrift(p.kin) || adrift(p.moved));
    if (!fell && !loose) return h;
    return {
      ...h, ...(fell && { status: 'Out of power' as const, outSince: year }),
      branchOf: h.branchOf && ids.has(h.branchOf) ? h.branchOf : undefined,
      feuds: h.feuds.filter((f) => !adrift(f)),
      people: h.people.map((p) => (adrift(p.kin) || adrift(p.moved) ? { ...p, kin: adrift(p.kin) ? undefined : p.kin, moved: adrift(p.moved) ? undefined : p.moved } : p)),
    };
  });
}
