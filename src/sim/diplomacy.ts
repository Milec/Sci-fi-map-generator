import type { BorderDispute, Cause, Dealing, Empire, Figure, GalaxyData, HistoryEvent, Hostage, Pact, PactKind, Plot, PlotKind, StarSystem, WarRecord } from '../types/galaxy';
import { handOver } from './campaigns';
import { reasons } from './causes';
import { armsMakerIn, sharedTrade } from './companies';
import { addUnrest, isNation, pushEvent, type EpochActions, type HistoryContext } from './context';
import { dominantSpecies } from './culture';
import { die, heirOf, houseOf, houseTitle, lifeOf, personIn, presentAt } from './dynasties';
import { alive, deed, emerge, endLife } from './figures';
import { wants } from './finance';
import { GOODS } from './goods';
import { currentRuler, endReign, enthrone } from './leaders';
import { latest } from './motives';
import { shortNationName } from './narrative';
import { sinkAtDock } from './navy';
import { PRNG } from './prng';
import { hasTech, shareTechnology, toldLately } from './technology';
import { clamp, pairKey, round2, upper } from './util';
import { warBetween } from './warfare';

/**
 * What nations do about one another while they are not fighting: envoys, agreements, quarrels over single
 * stars, hostages, and everything they would deny. Wars start from what is written down here.
 */

export const PACTS: Record<PactKind, { label: string; about: string }> = {
  trade: { label: 'Trade agreement', about: 'Each buys from the other before looking elsewhere' },
  science: { label: 'Research exchange', about: 'Laboratories share what they work out' },
  peace: { label: 'Non-aggression pact', about: 'Neither attacks the other' },
  secret: { label: 'Secret alliance', about: 'Each joins the other in a war against one named nation' },
};
export const PLOTS: Record<PlotKind, string> = {
  sabotage: 'Sabotage', theft: 'Industrial espionage', bribery: 'Bribery of an official', incitement: 'Paid unrest', assassination: 'Assassination', leak: 'Leaked letters', piracy: 'Hired pirates',
};

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function envoyRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:envoys:${year}`) }));
  return s.rng;
}

export const inForce = (p: Pact) => p.until === undefined;
const dealingOf = (ctx: HistoryContext, a: string, b: string): Dealing => {
  const id = pairKey(a, b);
  let d = ctx.dealings.get(id);
  if (!d) ctx.dealings.set(id, (d = { id, sides: a < b ? [a, b] : [b, a], pacts: [], disputes: [], hostages: [] }));
  return d;
};
export const has = (d: Dealing | undefined, kind: PactKind) => d?.pacts.find((p) => p.kind === kind && inForce(p));
const openDispute = (d: Dealing | undefined) => d?.disputes.find((x) => x.until === undefined);
export const agreed = (dealings: Map<string, Dealing>, a: string, b: string) => !!has(dealings.get(pairKey(a, b)), 'trade');

/** What dealings between two nations add to what each thinks of the other. */
export function standing(dealings: Map<string, Dealing>, a: string, b: string): number {
  const d = dealings.get(pairKey(a, b));
  if (!d) return 0;
  const worth: Record<PactKind, number> = { trade: 3, science: 4, peace: 3, secret: 6 };
  return Math.round((d.embassy?.until === undefined && d.embassy ? 2 : 0) + d.pacts.filter(inForce).reduce((n, p) => n + worth[p.kind], 0) - (openDispute(d) ? 9 : 0));
}

/** How much likelier or less likely all this makes it that `a` attacks `b`. */
export function temper(ctx: HistoryContext, a: Empire, b: Empire, year: number): number {
  const d = ctx.dealings.get(pairKey(a.id, b.id)), dispute = openDispute(d);
  return 0.85 * (d?.embassy && d.embassy.until === undefined ? 0.9 : 1) * (has(d, 'peace') ? 0.4 : 1) *
    (dispute ? (dispute.claimant === a.id ? 1.55 : 1.15) : 1) *
    (d?.hostages.some((h) => h.until === undefined && h.from === a.id) ? 0.35 : 1) *
    (plotAgainst(ctx, a, b, year) ? 1.45 : 1) *
    // Shareholders dislike wars, except for those who sell the shells
    (sharedTrade(ctx.companies, ctx.systemById, a.id, b.id) ? 0.88 : 1) * (armsMakerIn(ctx, a.id) ? 1.07 : 1);
}

/** The last thing `b` was caught doing to `a`. */
const plotAgainst = (ctx: HistoryContext, a: Empire, b: Empire, year: number) =>
  ctx.plots.find((p) => p.against === a.id && p.by === b.id && p.exposed !== undefined && year - p.exposed <= 75);

/** Chance that a nation bound by a secret pact marches with `friend` against `foe`. */
export const sworn = (ctx: HistoryContext, e: string, friend: string, foe: string) => {
  const p = has(ctx.dealings.get(pairKey(e, friend)), 'secret');
  return p?.against === foe ? 0.8 : 0;
};

/** The last foreign plot against a nation that came to light, while people still talk about it. */
export const outrage = (ctx: HistoryContext, e: Empire, year: number) => ctx.plots.find((p) => p.against === e.id && p.exposed !== undefined && year - p.exposed <= 75);
/** How a nation stands with its neighbors on paper. */
export function paperwork(ctx: HistoryContext, id: string) {
  let pacts = 0, embassies = 0, disputes = 0, hostages = 0;
  for (const d of ctx.dealings.values()) {
    if (!d.sides.includes(id)) continue;
    pacts += d.pacts.filter((p) => inForce(p) && (p.kind !== 'secret' || p.exposed !== undefined)).length;
    if (d.embassy && d.embassy.until === undefined) embassies++;
    if (openDispute(d)) disputes++;
    hostages += d.hostages.filter((h) => h.until === undefined && h.from === id).length;
  }
  return { pacts, embassies, disputes, hostages };
}

/** What in the records of the two explains a war. */
export function warGrounds(ctx: HistoryContext, a: Empire, b: Empire, year: number): Cause[] {
  const d = ctx.dealings.get(pairKey(a.id, b.id)), x = openDispute(d), p = plotAgainst(ctx, a, b, year);
  const dead = d?.hostages.find((h) => h.from === a.id && h.how === 'killed' && year - h.until! <= 100);
  const driven = ctx.communities.find((c) => c.from === a.id && c.how === 'expelled' && !!c.event && year - c.until! <= 75 && ctx.systemById.get(c.systemId)?.empireId === b.id);
  const robbed = ctx.companies.find((c) => c.how === 'seized' && c.hostId === b.id && !!c.event && year - c.until! <= 75 && c.offices.some((o) => ctx.systemById.get(o)?.empireId === a.id));
  return reasons(
    !!x && { text: `The dispute over ${ctx.systemById.get(x.systemId)?.name}`, event: x.event },
    !!p && { text: `${PLOTS[p.kind]} by agents of ${shortNationName(b.name)}`, event: p.told },
    !!dead && { text: `The killing of ${dead.name}, held as a hostage`, event: dead.event },
    !!driven && { text: `The expulsion of their people from ${ctx.systemById.get(driven.systemId)?.planets.find((w) => w.id === driven.planetId)?.name ?? driven.name}`, event: driven.event },
    !!robbed && { text: `The seizure of ${robbed.name}, which had offices in ${shortNationName(a.name)}`, event: robbed.event },
  );
}
export const disputedStar = (ctx: HistoryContext, a: Empire, b: Empire): StarSystem | undefined => {
  const x = openDispute(ctx.dealings.get(pairKey(a.id, b.id)));
  return x && ctx.systemById.get(x.systemId);
};

// ---------------------------------------------------------------- when war comes

/** A declaration of war ends whatever was signed, sends envoys home, and decides what becomes of hostages. */
export function breakOff(ctx: HistoryContext, a: Empire, b: Empire, war: WarRecord, year: number, event?: string) {
  const rng = envoyRng(ctx, year);
  for (const x of [a.id, ...war.aggressorAllyIds]) for (const y of [b.id, ...war.defenderAllyIds]) {
    const d = ctx.dealings.get(pairKey(x, y));
    if (!d) continue;
    if (d.embassy && d.embassy.until === undefined) d.embassy.until = year;
    for (const p of d.pacts.filter(inForce)) {
      Object.assign(p, { until: year, how: `Broken when ${shortNationName(ctx.empireById.get(x)!.name)} attacked` });
      // Others remember who breaks a promise not to attack
      if (p.kind === 'peace') for (const other of ctx.empires) {
        const k = pairKey(other.id, x);
        if (other.id !== x && isNation(other) && ctx.contactedPairs.has(k)) ctx.trustMap.set(k, (ctx.trustMap.get(k) ?? 0) - 4);
      }
    }
    for (const h of d.hostages.filter((q) => q.until === undefined)) {
      const from = ctx.empireById.get(h.from)!, at = ctx.empireById.get(h.at)!;
      // Only the side that broke the peace put its own people in danger
      if (h.from !== x || !rng.chance(at.authority === 'Dictatorial' || at.ethics.includes('Militarist') ? 0.6 : 0.3)) continue;
      const id = pushEvent(ctx, year, 'diplomacy', `Killing of ${h.name}`, ctx.phrases.pick('hostage-killed', [
        `${h.name} had lived in ${shortNationName(at.name)} since Year ${h.since} as surety for the good conduct of ${from.name}. On the day of the declaration, guards came to the house and asked for them by name.`,
        `The peace of Year ${h.since} had placed ${h.name} in the keeping of ${at.name}. When ${from.name} attacked, the court of ${shortNationName(at.name)} carried out what the treaty allowed.`,
        `${from.name} went to war knowing that ${h.name} was still a guest of ${at.name}. The body was returned under a flag of truce.`,
      ]), { empireId: at.id, secondaryEmpireId: from.id, systemId: at.capitalSystemId, causes: [{ text: `${shortNationName(from.name)} broke the peace it had been given for`, ...(event && { event }) }] });
      sendHome(ctx, h, year, 'killed', id);
      addUnrest(from, 5, `The killing of ${h.name}`, id);
      ctx.warGrievances.set(d.id, Math.max(-55, (ctx.warGrievances.get(d.id) ?? 0) - 10));
    }
  }
  // Whoever marched because of a secret pact no longer has a secret
  for (const [side, foe] of [[[a.id, ...war.aggressorAllyIds], b.id], [[b.id, ...war.defenderAllyIds], a.id]] as [string[], string][]) {
    for (const e of side.slice(1)) {
      const p = has(ctx.dealings.get(pairKey(side[0], e)), 'secret');
      if (p?.against === foe && p.exposed === undefined) Object.assign(p, { exposed: year, told: event });
    }
  }
}

function sendHome(ctx: HistoryContext, h: Hostage, year: number, how: NonNullable<Hostage['how']>, event?: string) {
  Object.assign(h, { until: year, how, ...(event && { event }) });
  const house = houseOf(ctx, h.houseId), person = personIn(house, h.personId);
  if (person?.hostage) person.hostage.until = year;
  if (how !== 'killed') return;
  const fate = `Killed as a hostage in ${shortNationName(ctx.empireById.get(h.at)!.name)}`;
  if (house && person) die(ctx, house, person, year, fate);
  const f = ctx.figures.find((x) => x.id === h.figureId);
  if (f && alive(f, year)) endLife(f, year, fate);
}

/** Somebody whose life the losing side values, handed over when peace is signed. Returns the clause, or null. */
export function giveHostage(ctx: HistoryContext, won: Empire, lost: Empire, year: number): string | null {
  const rng = envoyRng(ctx, year), d = dealingOf(ctx, won.id, lost.id);
  if (won.authority === 'Gestalt' || lost.authority === 'Gestalt' || lost.overlordId || d.hostages.some((h) => h.until === undefined)) return null;
  if (!rng.chance(lost.authority === 'Imperial' ? 0.8 : 0.4)) return null;
  const ruler = currentRuler(lost), house = houseOf(ctx, ruler?.houseId), life = house ? lifeOf(ctx, house) : 0;
  const kin = house?.people.filter((p) => !p.origin && !p.moved && !p.rulerId && !p.hostage && presentAt(p, year) && p.until - year > 25 && year - p.born > 5 && year - p.born < life * 0.45).sort((x, y) => y.born - x.born)[0];
  const at = { from: lost.id, at: won.id, since: year, due: year + rng.int(2, 3) * 25 };
  if (house && kin) {
    const name = `${kin.name} of ${houseTitle(house)}`;
    kin.hostage = { at: won.id, since: year };
    d.hostages.push({ name, houseId: house.id, personId: kin.id, ...at });
    return `${upper(name)} went to live in ${shortNationName(won.name)} as a hostage, to come home in Year ${at.due}`;
  }
  const f = ctx.figures.filter((x) => x.empireId === lost.id && !x.captive && alive(x, year) && x.until - year > 15).sort((x, y) => y.fame - x.fame)[0];
  if (!f) return null;
  deed(f, year, `Handed to ${shortNationName(won.name)} as a hostage`);
  d.hostages.push({ name: f.name, figureId: f.id, ...at });
  return `${f.name} went to live in ${shortNationName(won.name)} as a hostage, to come home in Year ${at.due}`;
}

function tendHostages(ctx: HistoryContext, d: Dealing, year: number) {
  for (const h of d.hostages) {
    if (h.until !== undefined) continue;
    const from = ctx.empireById.get(h.from)!, at = ctx.empireById.get(h.at)!;
    const person = personIn(houseOf(ctx, h.houseId), h.personId), f = ctx.figures.find((x) => x.id === h.figureId);
    const died = person ? person.died : f?.died;
    if (died !== null && died !== undefined && died <= year) { sendHome(ctx, h, Math.max(h.since, died), 'died'); continue; }
    if (!isNation(from) || !isNation(at)) { sendHome(ctx, h, year, 'freed'); continue; }
    if (person?.rulerId) {
      const id = pushEvent(ctx, year, 'dynasty', `Return of ${person.name}`, ctx.phrases.pick('hostage-crowned', [
        `${h.name} had grown up in ${shortNationName(at.name)} as a hostage. Called home to rule ${from.name}, they brought back its language, its cooks, and an understanding with its court.`,
        `The next ruler of ${from.name} had to be fetched from the capital of ${at.name}, where ${h.name} had lived since Year ${h.since}. Neither court had planned for a hostage to inherit.`,
      ]), { empireId: from.id, secondaryEmpireId: at.id, systemId: from.capitalSystemId, causes: [{ text: `A hostage given to seal a peace in Year ${h.since}` }] });
      sendHome(ctx, h, year, 'crowned', id);
      ctx.trustMap.set(d.id, Math.min(35, (ctx.trustMap.get(d.id) ?? 0) + 14));
      ctx.warGrievances.set(d.id, (ctx.warGrievances.get(d.id) ?? 0) * 0.5);
    } else if (year >= h.due) {
      sendHome(ctx, h, year, 'returned');
      if (f) deed(f, year, `Came home from ${shortNationName(at.name)}`);
      ctx.trustMap.set(d.id, Math.min(35, (ctx.trustMap.get(d.id) ?? 0) + 5));
    }
  }
}

// ---------------------------------------------------------------- quarrels over single stars

interface Claim { system: StarSystem; holder: Empire; claimant: Empire; why: string; weight: number; event?: string }
/** Stars on the border that one side has some reason to call its own. */
function claimsOf(ctx: HistoryContext, holder: Empire, claimant: Empire): Claim[] {
  const out: Claim[] = [], theirs = ctx.empireSystems.get(claimant.id), good = wants(claimant, holder);
  for (const id of ctx.empireSystems.get(holder.id) ?? []) {
    const system = ctx.systemById.get(id)!;
    if (id === holder.capitalSystemId || system.empireId !== holder.id || !(ctx.adj.get(id) ?? []).some((n) => theirs?.has(n) && ctx.systemById.get(n)!.empireId === claimant.id)) continue;
    const add = (weight: number, why: string, event?: string) => out.push({ system, holder, claimant, why, weight, event });
    const war = ctx.wars.find((w) => w.endYear !== null && w.taken?.some((t) => t.systemId === id && t.from === claimant.id && t.by === holder.id && t.until === undefined));
    if (war) add(5, `${shortNationName(claimant.name)} lost it in ${war.name.replace(/^The /, 'the ')}`, ctx.events.find((e) => e.warId === war.id)?.id);
    const world = [...system.planets].sort((x, y) => y.populationBillions - x.populationBillions)[0], kind = world && dominantSpecies(world);
    if (kind && kind === claimant.speciesId && kind !== holder.speciesId) add(3, `Most people on ${world.name} are of the same species as ${shortNationName(claimant.name)}`);
    else if (world?.speech && claimant.speech && world.speech.id === claimant.speech.id && holder.speech?.id !== claimant.speech.id) add(2.5, `People on ${world.name} speak the language of ${shortNationName(claimant.name)}`);
    const holy = system.planets.find((p) => p.holy && claimant.stateFaithId && p.holy.faithIds.includes(claimant.stateFaithId) && !p.holy.faithIds.includes(holder.stateFaithId ?? ''));
    if (holy) add(3, `${holy.name} is holy to the state faith of ${shortNationName(claimant.name)}`);
    if (good && system.planets.some((p) => p.deposit === good)) add(3, `It has the ${GOODS[good].name.toLowerCase()} that ${shortNationName(claimant.name)} lacks`);
    add(0.25, 'Two surveys drew the border on different sides of it');
  }
  return out;
}

function quarrel(ctx: HistoryContext, d: Dealing, a: Empire, b: Empire, opinion: number, tension: number, year: number) {
  const rng = envoyRng(ctx, year);
  if (d.disputes.some((x) => x.until === undefined || year - x.until < 100) || !rng.chance((opinion >= 25 ? 0.012 : 0.05) * (1 + tension / 24))) return;
  const claims = [...claimsOf(ctx, a, b), ...claimsOf(ctx, b, a)];
  if (!claims.length) return;
  const c = rng.pickWeighted(claims.map((value) => ({ value, weight: value.weight }))), [h, m] = [shortNationName(c.holder.name), shortNationName(c.claimant.name)], star = c.system.name;
  const event = toldLately(ctx, /^The .+ Question$/, year, 25) ? undefined : pushEvent(ctx, year, 'diplomacy', `The ${star} Question`, `${ctx.phrases.pick('dispute', [
    `${c.claimant.name} laid a formal claim to ${star}, held by ${c.holder.name}.`,
    `New charts issued in ${m} showed ${star} inside its borders. ${c.holder.name}, which governed the system, demanded a correction and did not get one.`,
    `Patrols of ${m} began stopping ships at ${star}, which ${c.holder.name} had always regarded as its own.`,
    `At a conference called to settle fishing and salvage rights, the delegation of ${m} asked instead who had ever given ${star} to ${h}.`,
  ])} ${c.why}.`, { empireId: c.claimant.id, secondaryEmpireId: c.holder.id, systemId: c.system.id, causes: [{ text: c.why, ...(c.event && { event: c.event }) }] });
  d.disputes.push({ systemId: c.system.id, holder: c.holder.id, claimant: c.claimant.id, since: year, why: c.why, ...(event && { event }) });
}

function settleDispute(ctx: HistoryContext, actions: EpochActions, d: Dealing, x: BorderDispute, opinion: number, year: number) {
  const rng = envoyRng(ctx, year), system = ctx.systemById.get(x.systemId), holder = ctx.empireById.get(x.holder)!, claimant = ctx.empireById.get(x.claimant)!;
  const close = (how: BorderDispute['how'], text: string, event?: string) => Object.assign(x, { until: year, how, outcome: text, ...(event && { endEvent: event }) });
  if (!system || system.empireId !== holder.id) {
    close(system?.empireId === claimant.id ? 'taken' : 'dropped', system?.empireId === claimant.id ? `${shortNationName(claimant.name)} took it` : 'It passed to somebody else');
    return;
  }
  ctx.warGrievances.set(d.id, Math.max(-40, (ctx.warGrievances.get(d.id) ?? 0) - 1.5));
  const patient = opinion >= 0 ? 0.35 : opinion >= -20 ? 0.16 : 0.03;
  if (year - x.since >= 150 && rng.chance(0.4)) { close('dropped', 'Nobody pressed the claim any longer'); return; }
  if (!d.embassy || d.embassy.until !== undefined || !rng.chance(patient)) return;
  const [h, m] = [shortNationName(holder.name), shortNationName(claimant.name)], star = system.name;
  const spare = (ctx.empireSystems.get(holder.id)?.size ?? 0) > 4 && !system.isCapital, rich = !!claimant.finance && claimant.finance.debt < 0.6 && !claimant.finance.shutOutUntil;
  const how = rng.pickWeighted<'ceded' | 'bought' | 'shared' | 'kept'>([
    { value: 'ceded', weight: spare && !/Two surveys/.test(x.why) ? 1.4 : 0 }, { value: 'bought', weight: spare && rich && !!holder.finance ? 1.2 : 0 }, { value: 'shared', weight: 2 }, { value: 'kept', weight: 2 },
  ]);
  if (how === 'ceded' || how === 'bought') handOver(ctx, actions, system.id, holder.id, claimant.id);
  if (how === 'bought') {
    // A buyer with the larger economy feels the price less
    const price = 0.12, ratio = clamp(claimant.finance!.gdp / Math.max(0.1, holder.finance!.gdp), 0.3, 3);
    claimant.finance!.debt = round2(claimant.finance!.debt + price / Math.max(1, ratio));
    holder.finance!.debt = round2(holder.finance!.debt - price * Math.min(1.5, ratio));
  }
  if (how === 'ceded') addUnrest(holder, 5, `The loss of ${star}`);
  const text = {
    ceded: `Arbitrators gave it to ${m}`, bought: `${m} bought it`, shared: 'Both sides may dock and mine there, and neither may station warships', kept: `Arbitrators left it with ${h}`,
  }[how];
  const id = pushEvent(ctx, year, 'diplomacy', how === 'bought' ? `Purchase of ${star}` : `The ${star} Award`, {
    ceded: `After ${year - x.since} years of argument, arbitrators found for ${claimant.name}. The administration of ${h} left ${star} within the year, and took the street signs with it.`,
    bought: `${claimant.name} paid ${holder.name} for ${star} and everyone who lived there. The sum was published; what the inhabitants thought of it was not.`,
    shared: `${holder.name} and ${claimant.name} agreed that both could dock and mine at ${star}, and that neither would station warships there. ${h} kept the administration.`,
    kept: `Arbitrators found that ${star} belonged to ${holder.name}. ${claimant.name} accepted the ruling and asked for its legal costs.`,
  }[how], { empireId: how === 'kept' || how === 'shared' ? holder.id : claimant.id, secondaryEmpireId: how === 'kept' || how === 'shared' ? claimant.id : holder.id, systemId: system.id, causes: reasons({ text: `A dispute that began in Year ${x.since}`, event: x.event }, how === 'bought' && { text: `${h} needed the money` }) });
  close(how, text, id);
  ctx.trustMap.set(d.id, Math.min(35, (ctx.trustMap.get(d.id) ?? 0) + 5));
  ctx.warGrievances.set(d.id, (ctx.warGrievances.get(d.id) ?? 0) * 0.7);
}

// ---------------------------------------------------------------- what nobody admits to

const spyOf = (ctx: HistoryContext, e: Empire, year: number): Figure | undefined => ctx.figures.find((f) => f.role === 'spy' && f.empireId === e.id && !f.captive && alive(f, year));
/** 0..1; how good a nation is at this, and at catching others */
const craft = (ctx: HistoryContext, e: Empire, year: number) =>
  clamp(0.2 + (hasTech(e, 'deepCover') ? 0.35 : 0) + (e.ethics.includes('Xenophobe') ? 0.1 : 0) + (e.authority === 'Dictatorial' ? 0.12 : 0) + (spyOf(ctx, e, year) ? 0.15 : 0) - (e.ethics.includes('Pacifist') ? 0.1 : 0));

/** Records a plot, so that it can come out later. */
export function recordPlot(ctx: HistoryContext, p: Omit<Plot, 'id'>): Plot {
  const plot = { id: `plot-${ctx.plots.length}`, ...p };
  ctx.plots.push(plot);
  return plot;
}

/** The moment a victim learns who it was. */
function expose(ctx: HistoryContext, p: Plot, year: number) {
  const by = ctx.empireById.get(p.by)!, against = ctx.empireById.get(p.against)!, rng = envoyRng(ctx, year), d = dealingOf(ctx, by.id, against.id);
  const [b, a] = [shortNationName(by.name), shortNationName(against.name)], star = ctx.systemById.get(p.systemId)?.name ?? a;
  p.exposed = year;
  ctx.warGrievances.set(d.id, Math.max(-55, (ctx.warGrievances.get(d.id) ?? 0) - 9));
  ctx.trustMap.set(d.id, (ctx.trustMap.get(d.id) ?? 0) - 5);
  const f = ctx.figures.find((x) => x.id === p.agentId), expelled = d.embassy?.until === undefined && !!d.embassy;
  if (expelled) d.embassy!.until = year;
  let end = '';
  if (f && alive(f, year)) {
    if (rng.chance(0.45)) { endLife(f, year, `Executed for espionage in ${a}`); end = ` ${f.name}, who had run the operation, was caught at the border and shot.`; }
    else { deed(f, year, `Unmasked in ${a}, and got away`, undefined, 1); end = ` ${f.name}, who had run it, was already home.`; }
  }
  p.told = pushEvent(ctx, year, 'diplomacy', `The ${star} Affair`, `${p.year < year ? ctx.phrases.pick('plot-late', [
    `Investigators in ${a} reopened an old file in Year ${year} and found that ${p.text}. It had been the work of ${by.name}.`,
    `A retired officer of ${b} published a memoir in Year ${year}. Chapter nine described how, ${year - p.year} years earlier, ${p.text}.`,
    `Decoded cables showed that when ${p.text}, the orders and the money had come from ${by.name}.`,
  ]) : !p.worked ? ctx.phrases.pick('plot-failed', [
    `Police in ${a} announced that ${p.text}. The money, the maps, and the false papers had all come from ${by.name}.`,
    `It came out in open court that ${p.text}. Three of the accused gave the same address, which belonged to the embassy of ${by.name}.`,
    `${against.name} published the proof that ${p.text}, and that ${by.name} had given the order.`,
  ]) : ctx.phrases.pick('plot-caught', [
    `Security services in ${a} traced the money. It turned out that ${p.text}, and that ${by.name} had paid for all of it.`,
    `An agent of ${by.name} was arrested at ${star} with a list of names. The list explained why ${p.text}.`,
    `${against.name} called the diplomatic corps together and played them a recording. It left no doubt that ${p.text} on the orders of ${by.name}.`,
  ])}${end}${expelled ? ` ${a} closed the embassy and gave its staff two days to leave.` : ''}`, {
    empireId: against.id, secondaryEmpireId: by.id, systemId: p.systemId,
    causes: reasons(!!p.event && { text: upper(p.text), event: p.event }, { text: `Hostility between ${b} and ${a}`, event: latest(ctx, p.year, 200, (e: HistoryEvent) => e.warId !== undefined && /Treaty of|Begins$/.test(e.title) && [e.empireId, e.secondaryEmpireId].includes(by.id) && [e.empireId, e.secondaryEmpireId].includes(against.id))?.id }),
  });
}

/** A spy ring comes to light because somebody wanted it to. */
export function forceAffair(ctx: HistoryContext, by: Empire, against: Empire, year: number) {
  const p = recordPlot(ctx, { kind: 'incitement', by: by.id, against: against.id, year, systemId: against.capitalSystemId, worked: false, text: `a ring of agents had been paying strikers, clerks, and two members of the government of ${shortNationName(against.name)}` });
  expose(ctx, p, year);
  addUnrest(against, 5, 'Fear of spies', p.told);
}

function plot(ctx: HistoryContext, e: Empire, year: number) {
  const rng = envoyRng(ctx, year), skill = craft(ctx, e, year);
  if (e.authority === 'Gestalt' || e.overlordId || !rng.chance(0.015 + skill * 0.07)) return;
  const marks = Object.values(e.relations ?? {}).flatMap((r) => {
    const t = ctx.empireById.get(r.targetEmpireId);
    return t && isNation(t) && t.authority !== 'Gestalt' && !e.allies.includes(t.id) && r.opinion <= -12 && ctx.empireSystems.get(t.id)?.size ? [{ value: t, weight: 5 - r.opinion / 10 }] : [];
  });
  if (!marks.length) return;
  const t = rng.pickWeighted(marks), [b, a] = [shortNationName(e.name), shortNationName(t.name)], home = ctx.systemById.get(t.capitalSystemId)!;
  const offices = Object.entries(t.officials ?? {}).filter(([, o]) => o.name && o.loyalty > 20), ruler = currentRuler(t);
  const secret = [...ctx.dealings.values()].flatMap((d) => (d.sides.includes(t.id) ? d.pacts.filter((p) => p.kind === 'secret' && inForce(p) && p.exposed === undefined && p.against !== undefined).map((p) => ({ d, p })) : []))[0];
  const kind = rng.pickWeighted<PlotKind>([
    { value: 'sabotage', weight: 3 }, { value: 'bribery', weight: offices.length ? 2 : 0 }, { value: 'incitement', weight: 2 + (t.unrest ?? 0) / 12 },
    { value: 'assassination', weight: ruler ? 1 : 0 }, { value: 'leak', weight: secret ? 3 : 0 },
  ]);
  let agent = spyOf(ctx, e, year);
  if (!agent && rng.chance(0.4)) agent = emerge(ctx, e, 'spy', year) ?? undefined;
  const worked = rng.chance((kind === 'assassination' ? 0.25 : 0.5) + (skill - craft(ctx, t, year)) * 0.5);
  let systemId = home.id, text = '', event: string | undefined;
  const at = { empireId: t.id, systemId: home.id };
  if (kind === 'sabotage') {
    const sunk = worked ? sinkAtDock(ctx, t, year, 'Destroyed by an explosion at its moorings', rng.next()) : null;
    if (sunk) {
      systemId = sunk.at.id;
      text = `the ${sunk.ship.name} was blown up at its moorings at ${sunk.at.name}`;
      event = pushEvent(ctx, year, 'politics', `Loss of the ${sunk.ship.name}`, ctx.phrases.pick('sabotage-ship', [
        `The ${sunk.ship.name} was destroyed at its moorings at ${sunk.at.name}, with most of its crew ashore. ${t.name} blamed a fuel leak, and doubled the guard on every other dock.`,
        `An explosion tore the ${sunk.ship.name} open while it was taking on stores at ${sunk.at.name}. An inquiry found residue that no ship of ${a} carries.`,
      ]), { ...at, systemId, causes: [{ text: 'An explosion nobody could explain' }] });
      sunk.settle(event);
    } else {
      text = worked ? `the fuel reserves of ${a} burned for eleven days` : `somebody tried to burn the fuel reserves of ${a}`;
      if (worked) {
        for (const f of ctx.fleets) if (f.empireId === t.id) f.skill = round2(clamp((f.skill ?? 0.35) - 0.08));
        if (t.finance) t.finance.debt = round2(t.finance.debt + 0.06);
        addUnrest(t, 3, 'Fuel reserves lost to a fire');
      }
    }
  } else if (kind === 'bribery') {
    const [key, o] = rng.pick(offices);
    systemId = key.split('/')[1] ?? home.id;
    if (!ctx.systemById.has(systemId)) systemId = home.id;
    text = worked ? `${o.name}, a senior official of ${a}, took foreign money for years` : `${o.name}, a senior official of ${a}, was offered a fortune and reported it`;
    o.loyalty = clamp(o.loyalty + (worked ? -28 : 8), 0, 100);
  } else if (kind === 'incitement') {
    text = worked ? `strikes and riots across ${a} were paid for from abroad` : `agitators with foreign money tried to raise ${a} against its government`;
    if (worked) {
      addUnrest(t, 8, 'Riots that somebody paid for');
      const sore = t.factions?.filter((f) => !f.ruling).sort((x, y) => x.approval - y.approval)[0];
      if (sore) sore.approval = clamp(sore.approval - 12, 0, 100);
    }
  } else if (kind === 'assassination' && ruler) {
    const who = `${ruler.title} ${ruler.name}`;
    text = worked ? `${who} was murdered` : `somebody tried to murder ${who}`;
    if (worked) {
      const heir = heirOf(ctx, t, ruler, year);
      endReign(ctx, t, year, 'Assassinated');
      const next = enthrone(ctx, t, year, null, undefined, heir);
      event = pushEvent(ctx, year, 'dynasty', `Assassination of ${who}`, ctx.phrases.pick('assassinated', [
        `${who} was killed by a device in the podium at a public address. ${next.title} ${next.name} took office the same night, and the first order was to find out who had built it.`,
        `${who} was shot on the steps of a hospital opening in Year ${year}. The gunman did not live to be questioned, and ${next.title} ${next.name} did not believe that they had acted alone.`,
        `${who} fell ill at dinner and was dead by morning. The kitchen staff had all been hired in the last month. ${next.name} succeeded as ${next.title}.`,
      ]), { ...at, causes: [{ text: 'A killer whose paymaster was never named' }] });
      addUnrest(t, 9, `The murder of ${who}`, event);
    }
  } else if (secret) {
    text = `the secret treaty between ${secret.d.sides.map((id) => shortNationName(ctx.empireById.get(id)!.name)).join(' and ')} was copied and sold`;
    if (worked) reveal(ctx, secret.d, secret.p, year, `Letters stolen by agents of ${b}`);
  }
  if (agent) deed(agent, year, `${worked ? 'Behind' : 'Failed in'} an operation against ${a}: ${text}`, event, worked ? 2 : 0.5);
  const p = recordPlot(ctx, { kind, by: e.id, against: t.id, year, systemId, worked, text, ...(agent && { agentId: agent.id }), ...(event && { event }) });
  // A leak announces itself; the rest may stay buried for good
  if (kind !== 'leak' && rng.chance((worked ? 0.3 : 0.55) + craft(ctx, t, year) * 0.2)) expose(ctx, p, year);
}

function reveal(ctx: HistoryContext, d: Dealing, p: Pact, year: number, why: string) {
  const [a, b] = d.sides.map((id) => ctx.empireById.get(id)!), foe = ctx.empireById.get(p.against!)!;
  p.exposed = year;
  for (const e of [a, b]) {
    const k = pairKey(e.id, foe.id);
    ctx.warGrievances.set(k, Math.max(-55, (ctx.warGrievances.get(k) ?? 0) - 8));
  }
  p.told = pushEvent(ctx, year, 'diplomacy', `The ${ctx.systemById.get(a.capitalSystemId)!.name} Protocol`, ctx.phrases.pick('secret-out', [
    `A treaty that ${a.name} and ${b.name} had denied for ${year - p.since} years was printed in full in the capital of ${foe.name}. Its only article promised a joint attack on ${foe.name}.`,
    `${foe.name} obtained the text of a secret alliance between ${a.name} and ${b.name}, signed in Year ${p.since} and aimed at itself. Both signatories called it a forgery, and then renewed it.`,
  ]), { empireId: foe.id, secondaryEmpireId: a.id, systemId: a.capitalSystemId, causes: [{ text: why }, { text: `A pact signed in Year ${p.since}, out of fear of ${shortNationName(foe.name)}` }] });
}

// ---------------------------------------------------------------- the step

const lapse = (d: Dealing, year: number, how: string, which: (p: Pact) => boolean = () => true) => { for (const p of d.pacts) if (inForce(p) && which(p)) Object.assign(p, { until: year, how }); };

/** Nothing binds a nation that is gone. */
function bury(ctx: HistoryContext, d: Dealing, year: number) {
  const dead = d.sides.map((id) => ctx.empireById.get(id)).find((e) => !e || !isNation(e));
  const how = `Ended with ${dead ? shortNationName(dead.name) : 'one of its signatories'}`;
  if (d.embassy && d.embassy.until === undefined) d.embassy.until = year;
  lapse(d, year, how);
  for (const x of d.disputes) if (x.until === undefined) Object.assign(x, { until: year, how: 'dropped', outcome: how });
}
/** Closes the files of nations that fell after the year's diplomacy was done. */
export function closeFiles(ctx: HistoryContext, year: number) {
  for (const d of ctx.dealings.values()) if (d.sides.some((id) => { const e = ctx.empireById.get(id); return !e || !isNation(e); })) {
    tendHostages(ctx, d, year);
    bury(ctx, d, year);
  }
}

export function stepDiplomacy(ctx: HistoryContext, actions: EpochActions, year: number) {
  const rng = envoyRng(ctx, year);
  for (const key of [...ctx.contactedPairs].sort()) {
    const [a, b] = key.split('|').map((id) => ctx.empireById.get(id));
    if (!a || !b) continue;
    const known = ctx.dealings.get(key);
    if (known) tendHostages(ctx, known, year);
    if (!isNation(a) || !isNation(b)) {
      if (known) bury(ctx, known, year);
      continue;
    }
    if (warBetween(ctx, a.id, b.id)) continue;
    const ra = a.relations?.[b.id], rb = b.relations?.[a.id];
    if (!ra || !rb) continue;
    const opinion = (ra.opinion + rb.opinion) / 2, tension = Math.max(Math.abs(ra.factors.borderTension), Math.abs(rb.factors.borderTension)), bloc = actions.areInSameBloc(a, b);
    if (!known && opinion < -15) continue;
    const d = known ?? dealingOf(ctx, a.id, b.id), shut = d.embassy?.until;

    if ((!d.embassy || shut !== undefined) && opinion >= -15 && year - (shut ?? -100) >= 25 && rng.chance(0.45)) d.embassy = { since: year };
    const open = !!d.embassy && d.embassy.until === undefined;
    if (opinion < -35) lapse(d, year, 'Lapsed as relations soured', (p) => p.kind !== 'secret' && p.kind !== 'peace');
    lapse(d, year, 'Ran out', (p) => p.kind === 'peace' && p.term !== undefined && p.term <= year);
    for (const p of d.pacts) if (inForce(p) && p.kind === 'secret') {
      const foe = ctx.empireById.get(p.against!);
      if (!foe || !isNation(foe) || opinion < -25 || bloc) Object.assign(p, { until: year, how: !foe || !isNation(foe) ? 'Its enemy was gone' : bloc ? 'Replaced by an open alliance' : 'Quietly abandoned' });
      else if (p.exposed === undefined && rng.chance(0.03 + craft(ctx, foe, year) * 0.08)) reveal(ctx, d, p, year, `The agents of ${shortNationName(foe.name)}`);
    }

    if (has(d, 'science') && rng.chance(0.18)) shareTechnology(ctx, a, b, year, rng);
    const mind = a.authority === 'Gestalt' || b.authority === 'Gestalt';
    const sign = (kind: PactKind, more: Partial<Pact> = {}) => { const p: Pact = { kind, since: year, ...more }; d.pacts.push(p); if (d.pacts.length > 12) d.pacts.splice(d.pacts.findIndex((q) => !inForce(q)), 1); return p; };
    if (open && !bloc) {
      if (!mind && !has(d, 'trade') && opinion >= 4 && rng.chance(sharedTrade(ctx.companies, ctx.systemById, a.id, b.id) ? 0.55 : 0.33)) {
        const p = sign('trade');
        if (!toldLately(ctx, /^Trade Agreement of/, year, 75)) p.told = pushEvent(ctx, year, 'economy', `Trade Agreement of ${ctx.systemById.get(rng.pick([a, b]).capitalSystemId)!.name}`, ctx.phrases.pick('pact-trade', [
          `${a.name} and ${b.name} agreed to one set of tariffs, one form for customs, and one court for quarrels over cargo. Freight between them grew within the year.`,
          `After three rounds of talks, ${a.name} and ${b.name} opened their ports to each other's merchants. Smaller producers on both sides protested, and were bought out.`,
          `Envoys of ${a.name} and ${b.name} signed a trade agreement of four thousand pages, most of them about fruit.`,
        ]), { empireId: a.id, secondaryEmpireId: b.id, systemId: a.capitalSystemId, causes: reasons({ text: 'Embassies that had learned to work together' }, (ctx.prevTradeVolume.get(key) ?? 0) > 2 && { text: 'Trade that both wanted more of' }) });
      }
      if (!has(d, 'science') && opinion >= 14 && Math.min(a.techLevel, b.techLevel) >= 5 && rng.chance(0.12)) sign('science');
      if (!has(d, 'peace') && ra.borderContacts > 0 && opinion > -25 && opinion < 30 && tension >= 8 && rng.chance(a.ethics.concat(b.ethics).includes('Pacifist') ? 0.22 : 0.1)) {
        const term = year + rng.int(2, 4) * 25, p = sign('peace', { term });
        if (!toldLately(ctx, /^Non-Aggression Pact/, year, 100)) p.told = pushEvent(ctx, year, 'diplomacy', `Non-Aggression Pact of Year ${year}`, `${a.name} and ${b.name} promised not to attack each other before Year ${term}. ${ctx.phrases.pick('pact-peace', [
          'Both moved warships to other borders the same month.', 'Neither trusted the other, which was why both wanted it in writing.', 'Garrison towns on both sides held dances, and then lost half their customers.',
        ])}`, { empireId: a.id, secondaryEmpireId: b.id, systemId: a.capitalSystemId, causes: [{ text: 'A border that cost both of them too much to guard' }] });
      }
    }
    // Two that fear the same neighbor find each other, and tell nobody
    if (!mind && !bloc && opinion >= -14 && !has(d, 'secret') && rng.chance(0.3)) {
      const foe = ctx.empires.filter((x) => x !== a && x !== b && isNation(x) && (a.relations?.[x.id]?.opinion ?? 0) <= -18 && (b.relations?.[x.id]?.opinion ?? 0) <= -18 && !actions.areInSameBloc(a, x) && !actions.areInSameBloc(b, x))
        .sort((x, y) => y.fleetPower - x.fleetPower)[0];
      if (foe && foe.fleetPower > Math.min(a.fleetPower, b.fleetPower)) sign('secret', { against: foe.id });
    }

    for (const x of d.disputes) if (x.until === undefined) settleDispute(ctx, actions, d, x, opinion, year);
    if (!bloc) quarrel(ctx, d, a, b, opinion, tension, year);
    if (d.disputes.length > 6) d.disputes.splice(d.disputes.findIndex((x) => x.until !== undefined), 1);
  }

  for (const e of ctx.empires) if (isNation(e) && ctx.empireSystems.get(e.id)?.size) plot(ctx, e, year);
  // Old secrets come out one at a time, and most never do
  for (const p of ctx.plots) {
    if (p.exposed !== undefined || p.kind === 'leak' || p.year === year || year - p.year > 150) continue;
    const [by, against] = [ctx.empireById.get(p.by), ctx.empireById.get(p.against)];
    if (by && against && isNation(by) && isNation(against) && !warBetween(ctx, by.id, against.id) && rng.chance(0.05)) expose(ctx, p, year);
  }
}

// ---------------------------------------------------------------- reading it back

type Map1 = Pick<GalaxyData, 'empires' | 'systems' | 'dealings' | 'plots' | 'currentYear'>;
const called = (g: Pick<GalaxyData, 'empires'>, id?: string) => shortNationName(g.empires.find((e) => e.id === id)?.name ?? 'a nation nobody remembers');
export const dealingsWith = (g: Pick<GalaxyData, 'dealings'>, id: string) => (g.dealings ?? []).filter((d) => d.sides.includes(id));
export const plotsOf = (g: Pick<GalaxyData, 'plots'>, id: string) => (g.plots ?? []).filter((p) => p.by === id || p.against === id).sort((a, b) => b.year - a.year);
export const claimsOn = (g: Pick<GalaxyData, 'dealings'>, systemId: string) => (g.dealings ?? []).flatMap((d) => d.disputes).filter((x) => x.systemId === systemId && x.until === undefined);

export const pactText = (g: Map1, p: Pact) =>
  `${p.kind === 'secret' ? `Each joins the other in a war against ${called(g, p.against)}` : PACTS[p.kind].about}. Signed in Year ${p.since}${p.term && inForce(p) ? `, runs until Year ${p.term}` : ''}.${p.until !== undefined ? ` ${p.how ?? 'Ended'} (Year ${p.until}).` : ''}${p.kind === 'secret' ? (p.exposed !== undefined ? ` Made public in Year ${p.exposed}.` : ' Known to nobody else.') : ''}`;
export const disputeText = (g: Map1, x: BorderDispute) => ({
  what: `Held by ${called(g, x.holder)}, claimed by ${called(g, x.claimant)} since Year ${x.since}. ${x.why}.`,
  end: x.until === undefined ? undefined : `${x.outcome}, Year ${x.until}.`,
});
export const hostageText = (g: Map1, h: Hostage) => {
  const [from, at] = [called(g, h.from), called(g, h.at)];
  return `Sent from ${from} to ${at} in Year ${h.since}. ${{
    held: `Due home in Year ${h.due}.`, returned: `Came home in Year ${h.until}.`, killed: `Killed in Year ${h.until}, when ${from} broke the peace.`, died: `Died there in Year ${h.until}.`,
    freed: `Free since Year ${h.until}, when one of the two nations ended.`, crowned: `Called home in Year ${h.until} to rule.`,
  }[h.how ?? 'held']}`;
};
export const plotText = (g: Map1, p: Plot) => `${called(g, p.by)} against ${called(g, p.against)}. ${upper(p.text)}.`;
