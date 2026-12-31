import type { Cause, Empire, GalacticCrisis, HistoryEvent, LocalPower, Planet, SpecialtyKind, StarSystem, WildRegion } from '../types/galaxy';
import { isNation, type HistoryContext } from './context';
import { reasons } from './causes';
import { ills } from './finance';
import { GOODS } from './goods';
import { currentRuler, rulerHas } from './leaders';
import { shortNationName } from './narrative';
import { percent } from './util';
import { openWarsOf } from './warfare';

/**
 * Reasons for what people do, read from the state of the galaxy at the moment they do it. Nothing
 * here changes anything or uses chance.
 */

type Log = Pick<HistoryContext, 'events'>;
type Maybe = Cause | undefined | false;

/** The latest event that passes, no more than `span` years old. */
export function latest(ctx: Log, year: number, span: number, test: (e: HistoryEvent) => boolean): HistoryEvent | undefined {
  for (let i = ctx.events.length - 1; i >= 0 && ctx.events[i].year >= year - span; i--) if (test(ctx.events[i])) return ctx.events[i];
}

/** A reason that only counts if the event behind it is on record. */
export const because = (event: HistoryEvent | undefined, text: string): Maybe => event && { text, event: event.id };
/** A reason that holds either way, with the event behind it if there is one. */
export const given = (text: string, event?: HistoryEvent): Cause => ({ text, ...(event && { event: event.id }) });

const about = (e: HistoryEvent, emp: Empire) => e.empireId === emp.id || e.secondaryEmpireId === emp.id;
const the = (name: string) => name.replace(/^The /, 'the ');

/** The latest event of its own that a nation is remembered for, by title. */
export const ownEvent = (ctx: Log, emp: Empire, year: number, span: number, like: RegExp) => latest(ctx, year, span, (e) => about(e, emp) && like.test(e.title));

/** When and how a nation came to be. */
export const birthOf = (ctx: Log, emp: Empire) => ctx.events.find((e) => e.empireId === emp.id && (e.category === 'ftl' || e.category === 'schism'));

/** What is in short supply, with the event that shows it best. */
export function needs(ctx: Log, emp: Empire, year: number, most = 2): Cause[] {
  const net = emp.economy?.net;
  if (!net) return [];
  return reasons(
    net.food < 4 && given('Too little food at home', ownEvent(ctx, emp, year, 100, /^Famine|^Hungry Years/)),
    net.ore < 3 && { text: 'Foundries short of ore' },
    net.energy < 3 && { text: 'Not enough energy at home' },
  ).slice(0, most);
}

/** Wild land that was opened not long ago. */
const opened = (ctx: HistoryContext, system: StarSystem, year: number): Maybe => {
  const w = ctx.wilds.find((x) => x.until[system.id] !== undefined && year - x.until[system.id] <= 200);
  return !!w && given(`${w.name} had been opened to settlers`, latest(ctx, year, 200, (e) => e.category === 'wilds' && w.systemIds.includes(e.systemId ?? '') && !/Lost|Raid/.test(e.title)));
};

/** Why settlers chose a system. */
export function whySettle(ctx: HistoryContext, emp: Empire, system: StarSystem, world: Planet, year: number): Cause[] {
  const near = new Set(ctx.adj.get(system.id) ?? []);
  const deposit = world.deposit ?? system.planets.find((p) => p.deposit)?.deposit;
  const step = latest(ctx, year, 600, (e) => e.empireId === emp.id && near.has(e.systemId ?? '') && (e.category === 'colonization' || e.category === 'ftl' || e.category === 'schism'));
  const road = ctx.majorRoutes.find((r) => r.endedYear === null && r.systemIds.includes(system.id));
  const why = reasons(
    needs(ctx, emp, year),
    !!deposit && { text: `${GOODS[deposit].name} found there` },
    opened(ctx, system, year),
    because(step, `One jump from ${ctx.systemById.get(step?.systemId ?? '')?.name}`),
    emp.age?.kind === 'Golden' && emp.age.until > year && given('Money and confidence to spare', ownEvent(ctx, emp, year, 300, /^Golden Age of/)),
    !!road && given(`A place on the ${the(road.name).replace(/^the /, '')}`, latest(ctx, year, 600, (e) => e.category === 'trade' && e.title.includes(road.name))),
    rulerHas(emp, 'Builder') && { text: `${currentRuler(emp)?.title} ${currentRuler(emp)?.name} paid for new colonies` },
  );
  return why.length ? why.slice(0, 3) : [{ text: `Good land, ${world.habitability}% habitable` }];
}

/** Why a nation builds something great. */
export function whyBuild(ctx: HistoryContext, emp: Empire, year: number, purpose: string): Cause[] {
  const ruler = currentRuler(emp);
  return reasons(
    { text: purpose },
    rulerHas(emp, 'Builder') && !!ruler && { text: `${ruler.title} ${ruler.name} wanted to be remembered for building` },
    because(ownEvent(ctx, emp, year, 300, /^Golden Age of|^Rise of a Superpower|^First Mastery of (Arcologies|Mega)/), 'The wealth and skill of the years before'),
  );
}

/** How a nation came to hold so much: the wars it won and what it took in them. */
export function whyLarge(ctx: HistoryContext, emp: Empire, year: number): Cause[] {
  const won = ctx.wars.filter((w) => w.endYear !== null && year - w.endYear <= 600 && ((w.result === 'Aggressor victory' && w.aggressorId === emp.id) || (w.result === 'Defender victory' && w.defenderId === emp.id))).slice(-3);
  return reasons(
    won.map((w) => given(`Victory in ${the(w.name)}`, ctx.events.find((e) => e.warId === w.id && e.title.startsWith('Treaty of')))),
    because(ownEvent(ctx, emp, year, 400, /^Golden Age of/), 'A golden age'),
    !won.length && { text: `${year - emp.foundedYear} years of steady settlement` },
  );
}

/** Why a region of wild space is as it is, seen by those who suffer from it. */
export function whyWild(ctx: HistoryContext, w: WildRegion, year: number): Cause[] {
  const story = w.sinceYear > 0 ? ctx.events.find((e) => e.category === 'wilds' && e.year === w.sinceYear && w.systemIds.includes(e.systemId ?? '')) : undefined;
  const lost = latest(ctx, year, 300, (e) => e.category === 'wilds' && e.title.startsWith('Expedition Lost') && e.title.includes(the(w.name)));
  return reasons(
    given(w.kind === 'Pirates' ? `No fleet had cleared ${the(w.name)} in ${year - Math.max(0, w.sinceYear)} years` : `The ${w.dweller} of ${the(w.name)}`.replace('The the', 'The'), story),
    because(lost, 'An earlier expedition that never came back'),
  );
}

/** What lets an expedition succeed or fail. */
export function whyExpedition(ctx: HistoryContext, emp: Empire, w: WildRegion, year: number, won: boolean, backer?: string): Cause[] {
  const before = latest(ctx, year, 500, (e) => e.category === 'wilds' && e.title.includes(the(w.name)));
  const harm = latest(ctx, year, 150, (e) => e.empireId === emp.id && e.category === 'wilds' && /^Raid on|^The Lost Colony|Goes Dark$/.test(e.title));
  return reasons(
    !!backer && { text: `Money from ${backer}` },
    because(harm, `Losses that ${shortNationName(emp.name)} would not put up with`),
    before !== harm && because(before, before && /^Expedition Lost/.test(before.title) ? 'What the last expedition had learned' : 'Earlier dealings with the region'),
    won ? { text: `Ships and shielding equal to ${the(w.name)}` } : emp.techLevel < w.difficulty && { text: 'Equipment that was not up to the task' },
    !won && emp.techLevel >= w.difficulty && { text: 'Dangers that were not on any chart' },
  );
}

/** The first event of a crisis, which everything after it follows from. */
export const onsetOf = (ctx: Log, c: GalacticCrisis) => ctx.events.find((e) => e.category === 'crisis' && e.year >= c.startYear && e.title.includes(the(c.name).replace(/^the /, '')));

/** Why one group has so much hold over a world. */
export function whyPower(ctx: HistoryContext, p: Planet, emp: Empire, power: LocalPower, year: number): Cause[] {
  const s = p.society;
  const c = p.character;
  const plight = latest(ctx, year, 200, (e) => e.systemId === p.systemId && ['worlds', 'catastrophe', 'economy', 'war'].includes(e.category));
  return reasons(
    !!s && s.unemployment > 0.09 && ['crime', 'union', 'smugglers', 'cult'].includes(power.kind) && { text: `${percent(s.unemployment)} of adults without work on ${p.name}` },
    !!s && s.prosperity < 0.45 && { text: `Poverty on ${p.name}` },
    power.kind === 'union' && !!s && s.jobs.extraction + s.jobs.industry > 0.35 && { text: 'A world of miners and factory hands' },
    power.kind === 'natives' && { text: 'A people ruled from another star' },
    power.kind === 'house' && { text: `Land that ${power.name} has held since Year ${power.since}` },
    (power.kind === 'crime' || power.kind === 'smugglers') && !!emp.raided && { text: 'Trade made dangerous by raiders' },
    power.kind === 'cult' && !!c?.mystery && c.mystery.step > 0 && { text: 'An unexplained planetary anomaly' },
    because(plight, 'Hard times on the planet'),
    (emp.governance ?? 1) < 0.75 && { text: `A government that was hardly present on ${p.name}` },
  ).slice(0, 3);
}

/** Why a nation gives a whole world over to one task. */
export function whyWorkOf(ctx: HistoryContext, p: Planet, emp: Empire, kind: SpecialtyKind, year: number): Cause[] {
  const war = openWarsOf(ctx, emp.id)[0];
  const start = war && ctx.events.find((e) => e.warId === war.id);
  const net = emp.economy?.net;
  const short = (good: 'food' | 'ore' | 'energy' | 'alloys' | 'consumerGoods' | 'munitions', text: string) => !!net && net[good] < Math.max(3, (emp.economy?.production[good] ?? 0) * 0.12) && { text };
  const s = p.society;
  const has = (e: Empire['ethics'][number]) => emp.ethics.includes(e);
  const wants: Partial<Record<SpecialtyKind, Maybe[]>> = {
    agri: [short('food', 'A nation short of food'), { text: 'Fields better than anywhere else it held' }],
    mining: [short('ore', 'Foundries short of ore'), { text: 'Rich seams close to the surface' }],
    reactor: [short('energy', 'Not enough energy at home'), { text: 'Energy there for the taking' }],
    forge: [short('alloys', 'Shipyards waiting for alloys'), { text: 'Many hands and heavy industry in one place' }],
    factory: [short('consumerGoods', 'Bare shelves across the nation'), { text: 'Many hands and few other jobs' }],
    shipyard: [!!war && given(`The needs of ${the(war.name)}`, start), { text: 'Docks and crews already in place' }],
    arsenal: [!!war && given(`The needs of ${the(war.name)}`, start), short('munitions', 'Magazines running low')],
    fortress: [!!war && given(`The needs of ${the(war.name)}`, start), emp.rivals.length > 0 && { text: 'A rival across the border' }],
    penal: [(emp.unrest ?? 0) > 12 && { text: 'More prisoners than its jails could hold' }, has('Authoritarian') && { text: 'A government with little patience' }, { text: 'A remote world unsuitable for voluntary settlement' }],
    market: [{ text: 'A crossing of busy lanes' }], chancery: [{ text: 'More provinces than one capital could keep track of' }],
    university: [!!s && s.education > 0.6 && { text: 'Good schools to build on' }, has('Materialist') && { text: 'Faith in research' }],
    hospital: [because(latest(ctx, year, 300, (e) => e.category === 'crisis' && /Fever|Blight|Wasting|Pox|Rot/.test(e.title)), 'Memories of a plague'), { text: 'Doctors in numbers' }],
    shrine: [has('Spiritualist') && { text: 'A devout nation' }, { text: 'A place the faithful already came to' }],
    pleasure: [{ text: `A fine climate and people with money` }], garden: [{ text: 'Land worth more untouched' }],
    memorial: [because(latest(ctx, year, 500, (e) => e.systemId === p.systemId && (e.category === 'war' || e.category === 'catastrophe')), 'What had happened there')],
    hive: [{ text: 'Far more people than work for them' }],
  };
  return reasons(...(wants[kind] ?? []));
}

/** Why a first meeting between two nations went the way it did. */
export function whyMeeting(ctx: HistoryContext, a: Empire, b: Empire, mood: 'friendly' | 'hostile' | 'neutral', year: number): Cause[] {
  const shared = a.ethics.filter((e) => b.ethics.includes(e));
  const reached = latest(ctx, year, 150, (e) => e.category === 'colonization' && (e.empireId === a.id || e.empireId === b.id));
  return reasons(
    mood === 'friendly' && shared.length > 0 && { text: `Both were ${shared[0].toLowerCase()} nations` },
    mood === 'hostile' && a.ethics.concat(b.ethics).includes('Xenophobe') && { text: 'A distrust of all outsiders' },
    mood === 'hostile' && shared.includes('Militarist') && { text: 'Two armed nations with one frontier' },
    because(reached, 'Colonies that brought their borders together'),
  );
}

/** Nations that two or more others fear. */
export function commonFear(ctx: HistoryContext, members: Empire[]): Empire | undefined {
  return ctx.empires.find((e) => isNation(e) && !members.includes(e) && members.filter((m) => m.rivals.includes(e.id)).length >= 2);
}

/** Why nations come together. */
export function whyTogether(ctx: HistoryContext, members: Empire[], year: number): Cause[] {
  const feared = commonFear(ctx, members);
  const pact = latest(ctx, year, 400, (e) => e.category === 'diplomacy' && /^Concord|^Commercial Alliance|^Grand Coalition/.test(e.title) && members.some((m) => m.id === e.empireId) && members.some((m) => m.id === e.secondaryEmpireId));
  return reasons(
    !!feared && given(`A common fear of ${feared.name}`, ownEvent(ctx, feared, year, 300, /^Rise of a Superpower|Begins$|^Galactic Hegemon/)),
    because(pact, 'An older treaty between them'),
    { text: members.length === 2 ? 'Years of trust and trade' : 'Good relations on every border' },
  );
}

/** What wears an old nation out. */
export const whyWeary = (ctx: HistoryContext, emp: Empire, year: number): Cause[] => reasons(
  { text: `${year - (emp.renewedYear ?? emp.foundedYear)} years without a fresh start` },
  because(ownEvent(ctx, emp, year, 400, /Secession$|^Dark Age|^Treaty of|^The Lost Generation/), 'Losses it never made good'),
  ills(emp, 1),
);
