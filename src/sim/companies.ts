import type { Company, CompanyKind, Empire, GalaxyData, GoodId, StarSystem } from '../types/galaxy';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { agreed } from './diplomacy';
import { deed, emerge, moneyedPerson } from './figures';
import { GOODS } from './goods';
import { plural, possessive, shortNationName, withArticle } from './narrative';
import { PRNG } from './prng';
import { toldLately } from './technology';
import { clamp, pairKey, round2, round3 } from './util';
import { warBetween } from './warfare';
import { arrive } from './migrants';

/**
 * Trading houses. They are chartered in one nation, open offices wherever it is safe and worth it, and
 * do not end when the nation does. What they earn helps every economy they work in, and whoever is
 * short of money knows where they keep theirs.
 */

export const COMPANY_KINDS: Record<CompanyKind, { label: string; what: string; names: string[] }> = {
  shipping: { label: 'Shipping line', what: 'Carries other people’s freight', names: ['# Lines', '# Freight', '# & Daughters', 'Far # Shipping'] },
  mining: { label: 'Mining house', what: 'Digs ore and sells it to foundries', names: ['# Extraction', '# Deep Mines', '# Ore & Metal'] },
  banking: { label: 'Bank', what: 'Lends to merchants, and to governments', names: ['Bank of #', '# Trust', 'House of #', '# & Partners'] },
  arms: { label: 'Arms maker', what: 'Sells weapons to anyone who can pay', names: ['# Armaments', '# Ordnance', '# Yards'] },
  goods: { label: 'Trading company', what: 'Deals in one rare good', names: ['# Company', '# Traders', 'Chartered Company of #'] },
  salvage: { label: 'Salvage company', what: 'Buys wrecks and sells what is in them', names: ['# Salvage', '# Recovery', '# Breakers'] },
};

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function marketRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:companies:${year}`) }));
  return s.rng;
}

export const trading = (c: Company) => c.until === undefined;
const note = (c: Company, year: number, text: string, event?: string) => { c.log.push({ year, text, ...(event && { event }) }); if (c.log.length > 14) c.log.splice(1, 1); };
const ownerOf = (ctx: HistoryContext, id: string): Empire | undefined => ctx.empireById.get(ctx.systemById.get(id)?.empireId ?? '');
const moneyed = (e: Empire | undefined): e is Empire => !!e && isNation(e) && !!e.finance;
const settled = (s: StarSystem | undefined) => !!s?.planets.some((p) => p.populationBillions > 0 && p.colonyEmpireId);

function close(c: Company, year: number, how: NonNullable<Company['how']>, text: string, event?: string) {
  Object.assign(c, { until: year, how, ...(event && { event }) });
  note(c, year, text, event);
}

/** A house large enough to pay a government's debts, and present enough to be asked. */
export const lenderTo = (ctx: HistoryContext, e: Empire) =>
  ctx.companies.filter((c) => trading(c) && c.kind === 'banking' && c.worth > 0.5 && [c.seatId, ...c.offices].some((id) => ctx.systemById.get(id)?.empireId === e.id)).sort((a, b) => b.worth - a.worth)[0];
export const lent = (c: Company, year: number, text: string, event: string) => { c.worth = round2(c.worth * 0.8); note(c, year, text, event); };

/** Companies that answer to a nation's courts, and those that only do business there. */
export const housesIn = (ctx: HistoryContext, id: string) => ctx.companies.filter((c) => trading(c) && c.hostId === id);
export const officesIn = (ctx: HistoryContext, id: string) => ctx.companies.filter((c) => trading(c) && c.offices.some((o) => ctx.systemById.get(o)?.empireId === id));
/** The house that brings a rare good into a nation, if one does. */
export const dealerIn = (ctx: HistoryContext, id: string, good: GoodId) => ctx.companies.find((c) => c.good === good && trading(c) && c.offices.some((o) => ctx.systemById.get(o)?.empireId === id));
/** A house with money and an office near enough to a frontier to pay for a look behind it. */
export const backerNear = (ctx: HistoryContext, id: string, near: Iterable<string>) => {
  const doors = new Set(near);
  return ctx.companies.filter((c) => trading(c) && (c.kind === 'mining' || c.kind === 'salvage' || c.kind === 'shipping') && c.worth > 0.15 && c.offices.some((o) => ctx.systemById.get(o)?.empireId === id && (c.hostId === id || doors.has(o)))).sort((a, b) => b.worth - a.worth)[0];
};
/** Money put into something that paid off, or did not. */
export const venture = (c: Company, year: number, text: string, paid: boolean, event: string) => { c.worth = round2(Math.max(0.01, c.worth * (paid ? 1.08 : 0.9))); note(c, year, text, event); };

/** Whether some company would lose money if these two fought. */
export const sharedTrade = (companies: Company[], systems: Map<string, StarSystem>, a: string, b: string) =>
  companies.some((c) => trading(c) && c.offices.some((id) => systems.get(id)?.empireId === a) && c.offices.some((id) => systems.get(id)?.empireId === b));
export const armsMakerIn = (ctx: HistoryContext, id: string) => ctx.companies.some((c) => trading(c) && c.kind === 'arms' && ctx.systemById.get(c.seatId)?.empireId === id);

/** A convoy is taken. Names the unlucky house, if one trades there. */
export function loseConvoy(ctx: HistoryContext, systemId: string, empireId: string, year: number, by: string, event: string): string {
  const hit = ctx.companies.filter((c) => trading(c) && (c.offices.includes(systemId) || ctx.systemById.get(c.seatId)?.empireId === empireId)).sort((a, b) => Number(b.offices.includes(systemId)) - Number(a.offices.includes(systemId)) || b.worth - a.worth)[0];
  if (!hit) return '';
  hit.worth = round2(hit.worth * 0.88);
  note(hit, year, `Lost a convoy to ${by}`, event);
  return ` The heaviest losses fell on ${hit.name}.`;
}

/** The largest company of a nation fails, for no better reason than that it was asked to. */
export function forceFailure(ctx: HistoryContext, e: Empire, year: number) {
  const c = housesIn(ctx, e.id).sort((a, b) => b.worth - a.worth)[0];
  if (!c) return;
  const event = pushEvent(ctx, year, 'economy', `Collapse of ${c.name}`, `An audit of ${c.name} in Year ${year} found that two sets of books had been kept for a generation, and that neither was correct. ${plural(c.offices.length, 'office')} closed in a week, and ${e.name} lost its largest employer.`,
    { empireId: e.id, systemId: c.seatId, causes: [{ text: 'Accounts that nobody had been allowed to read' }] });
  close(c, year, 'failed', 'Went bankrupt', event);
  if (e.finance) e.finance.debt = round2(e.finance.debt + Math.min(0.4, c.worth / e.finance.gdp));
  addUnrest(e, 8, `The failure of ${c.name}`, event);
}

export function stepCompanies(ctx: HistoryContext, year: number) {
  const rng = marketRng(ctx, year), traffic = new Map<string, number>();
  for (const l of ctx.lanes.values()) for (const id of [l.from, l.to]) traffic.set(id, (traffic.get(id) ?? 0) + (l.traffic ?? 0));
  for (const e of ctx.empires) delete e.commerce;
  const kin = new Set(ctx.communities.filter((c) => c.until === undefined).map((c) => `${c.systemId}|${c.from}`));

  for (const c of ctx.companies) {
    if (!trading(c)) continue;
    c.offices = c.offices.filter((id) => settled(ctx.systemById.get(id)) && moneyed(ownerOf(ctx, id)));
    let host = ownerOf(ctx, c.seatId);
    if (!moneyed(host) || !settled(ctx.systemById.get(c.seatId))) {
      // The head office goes, and the books go with it to wherever is left
      const to = c.offices.filter((id) => id !== c.seatId).sort((a, b) => (traffic.get(b) ?? 0) - (traffic.get(a) ?? 0))[0];
      if (!to) { close(c, year, 'failed', 'Closed when there was nowhere left to trade'); continue; }
      const old = ctx.systemById.get(c.seatId)?.name ?? 'its old seat';
      c.seatId = to;
      host = ownerOf(ctx, to)!;
      note(c, year, `Moved its head office from ${old} to ${ctx.systemById.get(to)!.name}`);
    }
    if (!c.offices.includes(c.seatId)) c.offices.push(c.seatId);
    if (host.id !== c.hostId) {
      c.hostId = host.id;
      note(c, year, `Came under the laws of ${shortNationName(host.name)}`);
    }
    const first = ctx.empireById.get(c.first.empireId);
    if (first?.status === 'Extinct' && c.outlived === undefined) {
      c.outlived = year;
      const event = !toldLately(ctx, / Outlives /, year, 100) && c.worth > 0.3 ? pushEvent(ctx, year, 'economy', `${c.name} Outlives ${first.name}`, ctx.phrases.pick('outlive', [
        `${first.name} had chartered ${c.name} in Year ${c.founded}. When the state ended, the clerks came to work the next morning, crossed out one letterhead, and ordered another.`,
        `The last government of ${first.name} owed ${c.name} money. The company wrote off the debt, kept the warehouses, and went on trading under the laws of ${host.name}.`,
        `Nothing of ${first.name} was left but its coins, its songs, and ${c.name}, which now paid its taxes to ${host.name}.`,
      ]), { empireId: host.id, systemId: c.seatId, causes: [{ text: `A company with offices in ${plural(c.offices.length, 'system')}` }, { text: `The end of ${shortNationName(first.name)}` }] }) : undefined;
      note(c, year, `Outlived ${shortNationName(first.name)}, which had chartered it`, event);
    }

    const f = host.finance!, war = ctx.wars.some((w) => w.endYear === null && [w.aggressorId, w.defenderId].includes(host!.id));
    const grow = 1.07 + c.offices.length * 0.018 + rng.range(-0.08, 0.1) + (war ? (c.kind === 'arms' ? 0.14 : -0.08) : c.kind === 'arms' ? -0.05 : 0) - (f.slumpUntil ? 0.24 : 0) - (host.raided ?? 0) * 1.2 + (c.kind === 'salvage' && war ? 0.06 : 0);
    const room = c.offices.reduce((n, id) => n + (ownerOf(ctx, id)?.finance?.gdp ?? 0) / Math.max(4, ctx.empireSystems.get(ownerOf(ctx, id)!.id)!.size), 0) * 0.35;
    // Countrymen abroad are the first customers, and the ones who pass on what the port is saying
    if (c.offices.some((id) => kin.has(`${id}|${c.first.empireId}`))) c.worth *= 1.012;
    c.worth = round2(Math.max(0.01, c.worth * (c.worth > room ? Math.min(0.94, grow) : grow)));
    c.peak = Math.max(c.peak, c.worth);

    if (f.slumpUntil && f.trouble && rng.chance(c.kind === 'banking' ? 0.13 : 0.05)) {
      const big = c.peak > 0.5 && !toldLately(ctx, /^Collapse of /, year, 50);
      const event = big ? pushEvent(ctx, year, 'economy', `Collapse of ${c.name}`, ctx.phrases.pick('company-fails', [
        `${c.name} had lent against cargo that did not exist. Its doors on ${ctx.systemById.get(c.seatId)!.name} stayed shut on the first day of the quarter, and ${plural(c.offices.length, 'branch office')} followed.`,
        `Creditors of ${c.name} met in a hired theater, because no office was large enough. They recovered a ninth of what they were owed.`,
        `${c.name} failed after ${year - c.founded} years in business. Small savers in ${shortNationName(host.name)} lost the most, as they usually did.`,
      ]), { empireId: host.id, systemId: c.seatId, causes: [{ text: `The crash in ${shortNationName(host.name)}`, event: f.trouble }] }) : undefined;
      close(c, year, 'failed', 'Went bankrupt', event);
      addUnrest(host, 2, `The failure of ${c.name}`, event);
      continue;
    }
    // Whoever cannot borrow any more looks at who still has money
    const greedy = host.authority === 'Dictatorial' || host.ethics.includes('Authoritarian') || host.ethics.includes('Egalitarian');
    if ((f.debt > 0.95 || f.shutOutUntil) && greedy && c.worth > 0.2 && rng.chance(0.14)) {
      const share = clamp(c.worth / f.gdp, 0.01, 0.35), ruler = shortNationName(host.name);
      f.debt = round2(f.debt - share);
      const event = toldLately(ctx, /^Seizure of /, year, 50) ? undefined : pushEvent(ctx, year, 'economy', `Seizure of ${c.name}`, ctx.phrases.pick('seizure', [
        `${host.name} could not pay its debts, and ${c.name} could. Troops occupied the head office at ${ctx.systemById.get(c.seatId)!.name} overnight, and the company’s accounts became the treasury’s.`,
        `A decree of Year ${year} declared ${c.name} the property of the people of ${ruler}. Its directors learned of it from the soldiers in the lobby.`,
      ]), { empireId: host.id, systemId: c.seatId, causes: reasons({ text: `Debts of ${Math.round(Math.max(0, f.debt + share) * 100)}% of yearly output`, event: f.trouble }) });
      close(c, year, 'seized', `Seized by ${host.name}`, event);
      // Other nations had offices, savings, and citizens in it too
      for (const id of new Set(c.offices.map((o) => ctx.systemById.get(o)!.empireId!))) if (id !== host.id) {
        const pk = pairKey(id, host.id);
        ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 4));
      }
      continue;
    }
    const rival = c.worth > 0.4 ? ctx.companies.find((o) => o !== c && trading(o) && o.hostId === c.hostId && o.worth < c.worth * 0.5 && year - o.founded >= 75) : undefined;
    if (rival && rng.chance(0.06)) {
      c.worth = round2(c.worth + rival.worth * 0.8);
      c.offices = [...new Set([...c.offices, ...rival.offices.filter((id) => settled(ctx.systemById.get(id)) && moneyed(ownerOf(ctx, id)))])].slice(0, 14);
      note(c, year, `Bought ${rival.name}`);
      close(rival, year, 'bought', `Bought by ${c.name}`);
    }

    if (c.offices.length < 14 && rng.chance(0.5)) {
      const abroad = ctx.empires.filter((e) => moneyed(e) && !warBetween(ctx, e.id, host!.id) && !e.ethics.includes('Xenophobe') && (e === host || agreed(ctx.dealings, e.id, host!.id) || (!!e.federationId && e.federationId === host!.federationId) || (e.relations?.[host!.id]?.opinion ?? -99) >= 12));
      const spots = abroad.flatMap((e) => [...(ctx.empireSystems.get(e.id) ?? [])]).filter((id) => !c.offices.includes(id) && (traffic.get(id) ?? 0) > 0 && settled(ctx.systemById.get(id)) && ownerOf(ctx, id)?.finance);
      if (spots.length) {
        const to = rng.pickWeighted(spots.map((value) => ({ value, weight: (traffic.get(value) ?? 0) ** 1.3 * (ownerOf(ctx, value) === host ? 1 : 1.6) })));
        const e = ownerOf(ctx, to)!, first = e !== host && !c.offices.some((id) => ownerOf(ctx, id) === e);
        c.offices.push(to);
        if (first) {
          note(c, year, `Opened an office at ${ctx.systemById.get(to)!.name} in ${shortNationName(e.name)}`);
          // Clerks, crews, and their families come with it
          const door = ctx.systemById.get(to)!.planets.filter((p) => p.colonyEmpireId === e.id && p.populationBillions > 0.2).sort((a, b) => b.populationBillions - a.populationBillions)[0];
          if (door) arrive(ctx, host, door, Math.min(0.05, door.populationBillions * 0.03), 'work', year);
        }
      }
    }
    for (const id of c.offices) {
      const e = ownerOf(ctx, id)!;
      e.commerce = round3(Math.min(0.06, (e.commerce ?? 0) + (id === c.seatId ? 0.012 : 0.004)));
    }
  }
  charter(ctx, year, traffic);
  if (ctx.companies.length > 160) ctx.companies = ctx.companies.filter((c) => trading(c) || c.event || c.outlived || c.peak > 1 || year - c.until! < 200);
}

/** Somebody with money, a harbor, and an idea. */
function charter(ctx: HistoryContext, year: number, traffic: Map<string, number>) {
  const rng = marketRng(ctx, year), nations = ctx.empires.filter(moneyed);
  let open = ctx.companies.filter(trading).length;
  for (const e of nations) {
    const f = e.finance!, own = [...(ctx.empireSystems.get(e.id) ?? [])].map((id) => ctx.systemById.get(id)!).filter((s) => s.empireId === e.id && settled(s));
    if (own.length < 3 || open >= Math.max(5, nations.length * 1.4) || ctx.companies.filter((c) => trading(c) && c.hostId === e.id).length >= 1 + own.length / 14) continue;
    if (!rng.chance((0.035 + f.credit * 0.14) * (e.authority === 'Megacorp' ? 1.7 : 1) * (e.ethics.includes('Egalitarian') ? 0.7 : 1))) continue;
    const market = own.find((s) => s.planets.some((p) => p.id === f.marketId)) ?? own[0], busy = [...own].sort((a, b) => (traffic.get(b.id) ?? 0) - (traffic.get(a.id) ?? 0)).slice(0, 4), seat = rng.chance(0.5) ? market : rng.pick(busy);
    const goods = (Object.entries(e.goods ?? {}) as [GoodId, { own: number }][]).filter(([, g]) => g.own > 0).map(([id]) => id);
    const kind = rng.pickWeighted<CompanyKind>([
      { value: 'shipping', weight: 3 }, { value: 'mining', weight: own.some((s) => s.planets.some((p) => p.specialty?.kind === 'mining')) ? 2.5 : 1.2 }, { value: 'banking', weight: 1 + f.credit * 3 },
      { value: 'arms', weight: e.ethics.includes('Militarist') ? 2.4 : 0.8 }, { value: 'goods', weight: goods.length * 2 }, { value: 'salvage', weight: ctx.warships.some((w) => w.wreck && ctx.systemById.get(w.wreck.systemId)?.empireId === e.id) ? 1.3 : 0.3 },
    ]);
    const good = kind === 'goods' ? rng.pick(goods) : undefined;
    const founder = (rng.chance(0.4) ? moneyedPerson(ctx, e, year) : undefined) ?? emerge(ctx, e, 'merchant', year, { system: seat, planet: seat.planets.find((p) => p.populationBillions > 0)! }) ?? undefined;
    const word = founder && rng.chance(0.7) ? founder.name.split(' ').pop()! : seat.name;
    const shape = rng.pick(COMPANY_KINDS[kind].names), name = shape.replace('#', good && !/of #/.test(shape) ? `${word} ${GOODS[good].name.replace(/(^|[ -])[a-z]/g, (x) => x.toUpperCase())}` : word);
    if (ctx.companies.some((c) => c.name === name)) continue;
    open++;
    const c: Company = {
      id: `co-${ctx.companies.length}-${year}`, name, kind, founded: year, seatId: seat.id, hostId: e.id, first: { systemId: seat.id, empireId: e.id }, offices: [seat.id],
      worth: round2(Math.max(0.02, f.gdp * 0.004)), peak: 0, log: [], ...(good && { good }), ...(founder && { founderId: founder.id }),
    };
    const event = rng.chance(0.4) && !toldLately(ctx, /^Charter of /, year, 100) ? pushEvent(ctx, year, 'economy', `Charter of ${name}`, `${ctx.phrases.pick('charter', [
      `${founder?.name ?? 'A group of investors'} obtained a charter from ${e.name} and hired forty clerks at ${seat.name}.`,
      `${e.name} granted ${name} the right to own ships, sign contracts, and be sued. It began in two rooms above a customs hall at ${seat.name}.`,
      `${name} opened at ${seat.name} with borrowed money and one ship.`,
    ])} ${kind === 'goods' ? `It meant to deal in ${GOODS[good!].name.toLowerCase()} and nothing else.` : `It was ${withArticle(COMPANY_KINDS[kind].label.toLowerCase())}, and there were older ones.`}`, {
      empireId: e.id, systemId: seat.id, causes: [{ text: `Easy credit and busy harbors in ${shortNationName(e.name)}` }],
    }) : undefined;
    note(c, year, `Chartered at ${seat.name} in ${shortNationName(e.name)}`, event);
    if (founder) deed(founder, year, `Founded ${name}`, event, 1);
    ctx.companies.push(c);
  }
}

// ---------------------------------------------------------------- reading it back

type Traded = Pick<GalaxyData, 'companies' | 'empires' | 'systems'>;
export const companyRank = (a: Company, b: Company) => Number(!trading(a)) - Number(!trading(b)) || b.worth - a.worth;
export const companiesIn = (g: Traded, empireId: string) => {
  const mine = new Set(g.systems.filter((s) => s.empireId === empireId).map((s) => s.id));
  return (g.companies ?? []).filter((c) => trading(c) && c.offices.some((id) => mine.has(id))).sort((a, b) => Number(mine.has(b.seatId)) - Number(mine.has(a.seatId)) || b.worth - a.worth);
};
export const companiesAt = (g: Pick<GalaxyData, 'companies'>, systemId: string) => (g.companies ?? []).filter((c) => trading(c) && c.offices.includes(systemId)).sort((a, b) => Number(b.seatId === systemId) - Number(a.seatId === systemId) || b.worth - a.worth);
export const worthText = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} quadrillion credits` : n >= 1 ? `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} trillion credits` : `${Math.max(1, Math.round(n * 1000)).toLocaleString('en-US')} billion credits`);
export const companyLine = (g: Traded, c: Company) => {
  const seat = g.systems.find((s) => s.id === c.seatId)?.name ?? 'a lost system', first = g.empires.find((e) => e.id === c.first.empireId);
  return trading(c)
    ? `${COMPANY_KINDS[c.kind].label} at ${seat}, worth ${worthText(c.worth)}, with ${plural(c.offices.length, 'office')}${c.outlived !== undefined && first ? `. Older than ${possessive(shortNationName(first.name))} end` : ''}`
    : `${COMPANY_KINDS[c.kind].label}, ${c.founded}–${c.until}. ${c.log.at(-1)?.text ?? ''}`;
};
