import type { Community, Empire, GalaxyData, Planet } from '../types/galaxy';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { headcount, shortNationName } from './narrative';
import { movePeople, worldsOf } from './population';
import { PRNG } from './prng';
import { toldLately } from './technology';
import { clamp, pairKey, round2, round3, upper } from './util';
import { enlist } from './armies';
import { warBetween } from './warfare';

/**
 * People who live in one nation and come from another. They send money home, keep a language alive, make
 * their new country think twice about a war, and are the first to be blamed when things go wrong.
 */

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function roadRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:migrants:${year}`) }));
  return s.rng;
}
export const present = (c: Community) => c.until === undefined;
const end = (c: Community, year: number, how: NonNullable<Community['how']>, event?: string) => Object.assign(c, { until: year, how, ...(event && { event }) });
const note = (c: Community, year: number, text: string, event?: string) => { c.log.push({ year, text, ...(event && { event }) }); if (c.log.length > 8) c.log.splice(1, 1); };

/** People from one nation settle on a world of another. */
export function arrive(ctx: HistoryContext, from: Empire, to: Planet, billions: number, why: Community['why'], year: number) {
  if (billions < 0.03 || !to.colonyEmpireId || to.colonyEmpireId === from.id || from.authority === 'Gestalt') return;
  const here = ctx.communities.find((c) => c.planetId === to.id && c.from === from.id && present(c));
  if (here) {
    here.people = round3(Math.min(here.people + billions, to.populationBillions * 0.6));
    here.peak = Math.max(here.peak, here.people);
    return;
  }
  const name = shortNationName(from.name), rng = roadRng(ctx, year);
  const c: Community = {
    id: `com-${ctx.communityCount++}`, name: rng.pick([`Little ${name}`, `${name} Quarter`, `${name} Docks`, `New ${name}`, `${name} Hill`]), planetId: to.id, systemId: to.systemId, from: from.id, since: year, why,
    people: round3(billions), peak: round3(billions), log: [],
    ...(from.speciesId && { speciesId: from.speciesId }), ...(from.speech && { languageId: from.speech.id }), ...(from.stateFaithId && { faithId: from.stateFaithId }),
  };
  note(c, year, why === 'war' ? `Refugees from ${name} were given tents, and then streets` : why === 'work' ? `Workers from ${name} rented the cheapest streets near the port` : `People from ${name} arrived with what they could carry`);
  ctx.communities.push(c);
}

/** A sacked world empties across the nearest open border. */
export function flee(ctx: HistoryContext, world: Planet, victim: Empire, year: number) {
  const rng = roadRng(ctx, year);
  const open = Object.values(victim.relations ?? {}).filter((r) => r.opinion >= -10 && r.borderContacts > 0).map((r) => ctx.empireById.get(r.targetEmpireId)!)
    .filter((e) => e && isNation(e) && e.authority !== 'Gestalt' && !e.ethics.includes('Xenophobe') && !warBetween(ctx, e.id, victim.id));
  if (!open.length) return;
  const camps = worldsOf(ctx, rng.pick(open));
  if (!camps.length) return;
  const to = rng.pick(camps);
  arrive(ctx, victim, to, movePeople(world, to, Math.min(to.populationBillions * 0.15, world.populationBillions * rng.range(0.02, 0.08))), 'war', year);
}

/** Newcomers on each world, the largest community first. */
export function guestBook(ctx: Pick<HistoryContext, 'communities'>): Map<string, Community[]> {
  const book = new Map<string, Community[]>();
  for (const c of ctx.communities) if (present(c)) book.set(c.planetId, [...(book.get(c.planetId) ?? []), c]);
  for (const list of book.values()) list.sort((a, b) => b.people - a.people);
  return book;
}
/** The communities living under one nation. */
export const guestsOf = (ctx: HistoryContext, e: Empire): Community[] =>
  ctx.communities.filter((c) => present(c) && ctx.systemById.get(c.systemId)?.planets.some((p) => p.id === c.planetId && p.colonyEmpireId === e.id));
/** The share of a nation's people who came from another. */
export const guestShare = (ctx: HistoryContext, e: Empire): number =>
  Math.min(1, guestsOf(ctx, e).reduce((n, c) => n + c.people, 0) / Math.max(0.5, e.population?.total ?? 1));

/** A new state on the soil of a dead one. Those who kept its flag abroad decide whether to come home. */
export function homecoming(ctx: HistoryContext, risen: Empire, land: Set<string>, year: number): string {
  const lost = new Set(ctx.empires.filter((e) => e.status === 'Extinct' && land.has(e.capitalSystemId)).map((e) => e.id));
  const home = lost.size && risen.authority !== 'Gestalt' ? worldsOf(ctx, risen).sort((a, b) => b.populationBillions - a.populationBillions)[0] : undefined;
  if (!home) return '';
  let back = 0, flag = '';
  for (const c of ctx.communities) {
    const world = present(c) && c.exiled !== undefined && lost.has(c.from) && ctx.systemById.get(c.systemId)?.planets.find((p) => p.id === c.planetId);
    if (!world || world.colonyEmpireId === risen.id) continue;
    const n = movePeople(world, home, c.people * 0.6);
    c.people = round3(c.people - n);
    back += n;
    flag = shortNationName(ctx.empireById.get(c.from)!.name);
    note(c, year, `Most of them sailed home when ${risen.name} was founded on their old worlds`);
  }
  return back > 0.02 ? ` ${upper(headcount(back))} exiles of ${flag}, some of whose families had been abroad for generations, came home to it.` : '';
}

/** Hunger spares nobody for having come from elsewhere: no community outnumbers what is left of its world. */
export function recount(ctx: HistoryContext) {
  for (const c of ctx.communities) {
    const world = present(c) && ctx.systemById.get(c.systemId)?.planets.find((p) => p.id === c.planetId);
    if (world && c.people > world.populationBillions * 0.6) c.people = round3(world.populationBillions * 0.6);
  }
}

/** What shared families add to how two nations see each other. */
export function kinship(communities: Community[], owner: (systemId: string) => string | null | undefined, a: string, b: string): number {
  let n = 0;
  for (const c of communities) if (present(c) && (c.from === a || c.from === b) && owner(c.systemId) === (c.from === a ? b : a)) n += Math.min(2, 0.6 + c.people);
  return Math.min(6, Math.round(n));
}

export function stepMigrants(ctx: HistoryContext, year: number) {
  const rng = roadRng(ctx, year), sent = new Map<Empire, number>();
  for (const c of ctx.communities) {
    if (!present(c)) continue;
    const system = ctx.systemById.get(c.systemId), world = system?.planets.find((p) => p.id === c.planetId), host = ctx.empireById.get(world?.colonyEmpireId ?? ''), from = ctx.empireById.get(c.from)!;
    if (!world || !host || world.populationBillions <= 0.05) { end(c, year, 'lost'); continue; }
    if (host === from) { note(c, year, `Their old nation took the world they had moved to`); end(c, year, 'joined'); continue; }
    if (!isNation(host)) continue;
    const alone = from.status === 'Extinct', rights = host.laws?.level.citizenship ?? 1, cold = host.ethics.includes('Xenophobe'), war = warBetween(ctx, host.id, from.id), [h, f] = [shortNationName(host.name), shortNationName(from.name)];
    // Citizens blend in. People who are kept apart stay a people
    c.people = round3(Math.min(world.populationBillions * 0.6, c.people * (1 - 0.07 - rights * 0.025 + (cold ? 0.05 : 0) + (alone ? 0.03 : 0))));
    if (c.people < 0.03) { note(c, year, 'Their grandchildren no longer call themselves anything else'); end(c, year, 'blended'); continue; }
    if (alone && !c.exiled) {
      c.exiled = year;
      note(c, year, `Raised the flag of ${f} on the day it stopped existing`);
    }
    if (!alone) sent.set(from, (sent.get(from) ?? 0) + c.people);
    if (c.people > world.populationBillions * 0.12 && world.speech && !world.speech.second && c.languageId && c.languageId !== world.speech.id && ctx.languages.some((l) => l.id === c.languageId && l.until === undefined)) {
      world.speech = { ...world.speech, second: c.languageId };
      note(c, year, `Their language could be heard in every shop on ${world.name}`);
    }
    if (alone) {
      // Those who left remember longest, and pay for what others dare
      const lord = ctx.empireById.get(ctx.systemById.get(from.capitalSystemId)?.empireId ?? '');
      if (lord && isNation(lord) && lord !== host && c.people > 0.1 && rng.chance(0.07)) {
        addUnrest(lord, 3.5, `Money from the exiles of ${f}`);
        note(c, year, `Sent money and rifles to those who still resisted ${shortNationName(lord.name)}`);
      }
      // And fight for whoever is fighting the right enemy
      const cause = lord && lord !== host && c.people > 0.15 && !c.legion ? warBetween(ctx, host.id, lord.id) : undefined;
      if (cause && host.authority !== 'Gestalt' && host.forces) {
        c.legion = `Free ${f} Legion`;
        if (ctx.armies.some((a) => a.name === c.legion)) continue;
        const troops = Math.min(c.people * 0.02, Math.max(0.0005, host.forces.field * 0.25));
        enlist(ctx, host, world, c.legion, troops, 0.4, year);
        note(c, year, `Raised the ${c.legion} to fight ${shortNationName(lord!.name)} for ${h}`);
      }
    }

    const jobs = host.population?.unemployment ?? 0, angry = (war ? 0.09 : 0) + (cold ? 0.035 : 0) + Math.max(0, jobs - 0.08) * 0.3 + Math.max(0, (host.unrest ?? 0) - 10) * 0.0012 - rights * 0.008;
    if (c.people < 0.08 || !rng.chance(clamp(angry, 0, 0.2))) continue;
    const drive = (cold || war) && host.authority !== 'Democratic' && rng.chance(0.5), home = !alone ? worldsOf(ctx, from).sort((a, b) => a.populationBillions - b.populationBillions)[0] : undefined;
    const causes = reasons(!!war && { text: `War between ${h} and ${f}`, event: ctx.events.find((e) => e.warId === war.id)?.id }, jobs > 0.08 && { text: `${Math.round(jobs * 100)}% of adults without work in ${h}` }, cold && { text: `A government in ${h} that wanted fewer foreigners` }, { text: `${upper(headcount(c.people))} living in ${c.name}` });
    const pk = pairKey(host.id, from.id), told = !toldLately(ctx, /^(Expulsion from|Riots in) /, year, 50);
    if (drive) {
      const n = home ? movePeople(world, home, c.people) : 0;
      const event = told || n > 1 ? pushEvent(ctx, year, 'population', `Expulsion from ${world.name}`, ctx.phrases.pick('expelled', [
        `${host.name} gave everyone of ${f} descent on ${world.name} thirty days to leave. ${home ? `Transports to ${home.name} left with standing room only` : 'There was no nation left to send them to, so they were put on ships without a destination'}. Some of them had been born there.`,
        `Soldiers cleared ${c.name} street by street. ${upper(headcount(c.people))} were registered, searched, and put aboard. Their houses were auctioned by the end of the week.`,
      ]), { empireId: host.id, ...(!alone && { secondaryEmpireId: from.id }), systemId: c.systemId, causes }) : undefined;
      note(c, year, `Driven out by ${host.name}`, event);
      end(c, year, 'expelled', event);
      if (!alone) ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 7));
    } else {
      const event = told ? pushEvent(ctx, year, 'population', `Riots in ${c.name}`, ctx.phrases.pick('riots', [
        `A quarrel over wages at the docks of ${world.name} ended with ${c.name} on fire. The police of ${h} arrived the next morning and arrested the people whose shops had burned.`,
        `Crowds marched on ${c.name}, on ${world.name}, after a rumor that turned out to be about somebody else. ${c.people > 0.5 ? 'Two hundred and six' : 'Eleven'} people were killed before it rained.`,
        `The residents of ${c.name} stopped work after a killing on ${world.name}. Without them there was no bread, and the city learned how much they had been doing.`,
      ]), { empireId: host.id, ...(!alone && { secondaryEmpireId: from.id }), systemId: c.systemId, causes }) : undefined;
      note(c, year, `Attacked by their neighbors`, event);
      addUnrest(host, 2.5, `Riots on ${world.name}`, event);
      if (!alone) ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 2));
    }
  }
  // Several peoples can share a world, but its own always outnumber them
  const guests = new Map<string, number>();
  for (const c of ctx.communities) if (present(c)) guests.set(c.planetId, (guests.get(c.planetId) ?? 0) + c.people);
  for (const c of ctx.communities) if (present(c)) {
    const most = ctx.systemById.get(c.systemId)!.planets.find((p) => p.id === c.planetId)!.populationBillions * 0.6, all = guests.get(c.planetId)!;
    if (all > most) c.people = round3((c.people * most) / all);
  }
  // Wages sent home keep villages, and treasuries, alive
  for (const [e, people] of sent) if (e.finance) {
    e.remittances = Math.round(Math.min(0.03, (people / Math.max(1, e.population?.total ?? 1)) * 0.12) * 10000) / 10000;
    e.finance.debt = round2(e.finance.debt - e.remittances);
  }
  for (const e of ctx.empires) if (!sent.has(e)) delete e.remittances;
  const kept = ctx.communities.filter((c) => present(c) || !!c.event || (c.peak >= 0.5 && year - c.until! < 300));
  if (kept.length > 220) kept.sort((a, b) => Number(present(b)) - Number(present(a)) || b.peak - a.peak).splice(220);
  ctx.communities = kept;
}

// ---------------------------------------------------------------- reading it back

type Peopled = Pick<GalaxyData, 'communities' | 'empires' | 'systems'>;
const called = (g: Pick<GalaxyData, 'empires'>, id: string) => shortNationName(g.empires.find((e) => e.id === id)?.name ?? 'a nation nobody remembers');
export const communitiesOn = (g: Pick<GalaxyData, 'communities'>, planetId: string) => (g.communities ?? []).filter((c) => c.planetId === planetId && present(c)).sort((a, b) => b.people - a.people);
export const abroadFrom = (g: Pick<GalaxyData, 'communities'>, empireId: string) => (g.communities ?? []).filter((c) => c.from === empireId && present(c)).sort((a, b) => b.people - a.people);
export const newcomersIn = (g: Peopled, empireId: string) => {
  const mine = new Set(g.systems.flatMap((s) => s.planets.filter((p) => p.colonyEmpireId === empireId).map((p) => p.id)));
  return (g.communities ?? []).filter((c) => mine.has(c.planetId) && present(c)).sort((a, b) => b.people - a.people);
};
export const WHY_CAME: Record<Community['why'], string> = { work: 'for work', war: 'as refugees from war', hardship: 'to escape hard times' };
export const communityText = (g: Peopled, c: Community) =>
  `${upper(headcount(c.people))} people who came from ${called(g, c.from)} ${WHY_CAME[c.why]}, from Year ${c.since} on.${c.exiled !== undefined ? ` Their nation was gone by Year ${c.exiled}, and they still fly its flag.` : ''}`;
