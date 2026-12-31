import { lenderTo, lent } from './companies';
import type { Cause, Empire, GovernmentSubType, NationFinance, Planet, ResourceBundle, StarSystem } from '../types/galaxy';
import { addUnrest, isNation, pushEvent, type EpochActions, type HistoryContext } from './context';
import { pairKey } from './util';
import { chronicleSeries } from './ages';
import { desert } from './armies';
import { blame, reasons, troublesOf } from './causes';
import { remotenessOf } from './distance';
import { coveted, GOODS, supplyGoods } from './goods';
import { possessive, shortNationName } from './narrative';
import { wayOf } from './language';
import { hashString } from './prng';
import { please } from './factions';
import { deed, moneyedPerson } from './figures';
import { standOf, stateFaith } from './religion';
import { openWarsOf } from './warfare';
import { clamp } from './util';

/**
 * Public money and private wealth. Nations tax what they can reach, spend what they feel they must,
 * and borrow the difference. Easy credit builds up in quiet times and comes down all at once, on
 * trading partners too. Figures are shares of yearly output unless they say otherwise.
 */

const cut = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** What a unit of each good is worth at normal prices. */
const WORTH: ResourceBundle = { food: 1, ore: 1.2, energy: 1.2, alloys: 3.2, munitions: 3.4, consumerGoods: 2.6 };

/** Tax that each kind of government aims for, and how far it lets rich and poor drift apart. */
const HABITS: Partial<Record<GovernmentSubType, { tax: number; gap: number }>> = {
  'Constitutional Republic': { tax: 0.24, gap: 0.36 },
  'Workers Union': { tax: 0.34, gap: 0.25 },
  'Elite Democracy': { tax: 0.2, gap: 0.42 },
  'Executive Directorate': { tax: 0.23, gap: 0.4 },
  'Theocratic Conclave': { tax: 0.21, gap: 0.39 },
  'Plutocratic Council': { tax: 0.15, gap: 0.51 },
  'Military Junta': { tax: 0.26, gap: 0.43 },
  'Vanguard Autocracy': { tax: 0.36, gap: 0.29 },
  'Divine Mandate': { tax: 0.24, gap: 0.45 },
  'Absolute Autocracy': { tax: 0.21, gap: 0.49 },
  'Electoral Empire': { tax: 0.18, gap: 0.45 },
  'Celestial Sultanate': { tax: 0.2, gap: 0.47 },
  'Trade Consortium': { tax: 0.13, gap: 0.46 },
  'Corporate Syndicate': { tax: 0.12, gap: 0.52 },
  'Venture Technocracy': { tax: 0.15, gap: 0.48 },
};
const habitsOf = (e: Empire) => HABITS[e.governmentSubType!] ?? { tax: 0.21, gap: 0.41 };

const UNITS = ['crown', 'mark', 'talent', 'standard', 'florin', 'ducat', 'dinar', 'scrip', 'note', 'credit', 'solar', 'thaler'];
const currencyOf = (e: Empire) => `${shortNationName(e.name)} ${UNITS[hashString(`${e.id}:${e.name}:money`) % UNITS.length]}`;

const hasMoney = (e: Empire) => isNation(e) && e.authority !== 'Gestalt';

/** Yearly output of a nation, in trillions of credits: goods made, and everything people do for each other. */
function outputOf(e: Empire): number {
  const made = e.economy?.production;
  const goods = made ? (Object.keys(WORTH) as (keyof ResourceBundle)[]).reduce((n, r) => n + made[r] * WORTH[r], 0) : 0;
  const people = e.population?.total ?? 1;
  const skill = 1 + (e.population?.education ?? 0.3) + Math.min(1.5, e.techLevel * 0.02);
  return Math.max(1, goods * 1.2 + people * (2 + 12 * (e.population?.prosperity ?? 0.4)) * skill);
}

const begin = (e: Empire): NationFinance => ({
  currency: currencyOf(e), gdp: cut(outputOf(e), 1), tax: habitsOf(e).tax * 0.7, revenue: 0.1, spending: 0.1, debt: 0, rate: 0.03, credit: 0.1,
  inflation: 0.01, inequality: habitsOf(e).gap - 0.05, selfRule: 0, output: 1, means: 1, log: [],
});

/** Shares of a nation's people who are poor, in the middle, and rich, from how income is spread and how much there is. */
export function classesOf(inequality: number, prosperity: number): { poor: number; middle: number; rich: number } {
  const poor = clamp(0.62 - prosperity * 0.72 + (inequality - 0.35) * 0.9, 0.03, 0.88);
  const rich = clamp(0.13 - inequality * 0.14 + prosperity * 0.05, 0.01, 0.14);
  return { poor, middle: 1 - poor - rich, rich };
}

/** How unevenly income is shared on one world: its nation's habits, bent by the work done there. */
export function gapOn(p: Planet, owner: Empire | undefined): number {
  const base = owner?.finance?.inequality ?? 0.3;
  const kind = p.specialty?.kind;
  const lean = kind === 'market' || kind === 'pleasure' || kind === 'chancery' ? 0.07 : kind === 'mining' || kind === 'penal' || kind === 'forge' || kind === 'hive' ? 0.04 : kind === 'garden' || kind === 'university' || kind === 'agri' ? -0.04 : 0;
  return clamp(base + lean + ((p.society?.unemployment ?? 0.05) - 0.05) * 0.35, 0.18, 0.72);
}

interface Books { e: Empire; f: NationFinance; atWar: boolean }

/** One generation of public finance for every nation that uses money. Runs before the economy, which it speeds up or slows down. */
export function stepFinance(ctx: HistoryContext, actions: EpochActions, year: number) {
  const chart = ctx.chart!;
  const journey = (a: Empire, b: Empire) => {
    const i = chart.at.get(b.capitalSystemId);
    return i === undefined ? Infinity : chart.from(a.capitalSystemId)[i];
  };
  const cutOff = supplyGoods(ctx, journey);
  const traffic = new Map<string, number>();
  for (const l of ctx.lanes.values()) for (const id of [l.from, l.to]) traffic.set(id, (traffic.get(id) ?? 0) + (l.traffic ?? 0));

  const books: Books[] = [];
  for (const e of ctx.empires) {
    const owned = [...(ctx.empireSystems.get(e.id) ?? [])].map((id) => ctx.systemById.get(id)!);
    const far = isNation(e) && owned.length ? remotenessOf(chart, e, owned) : null;
    if (!hasMoney(e) || !far) {
      e.finance = undefined;
      continue;
    }
    const f: NationFinance = { ...(e.finance ?? begin(e)), selfRule: cut(far.selfRule) };
    e.finance = f;
    const wars = openWarsOf(ctx, e.id);
    books.push({ e, f, atWar: wars.length > 0 });
    if ((f.slumpUntil ?? 0) <= year) f.slumpUntil = undefined;
    if ((f.shutOutUntil ?? 0) <= year) f.shutOutUntil = undefined;
    if (f.debt < 0.5 && !f.slumpUntil && !f.shutOutUntil) f.trouble = undefined;

    const was = f.gdp;
    f.gdp = cut(outputOf(e), 1);
    // A growing economy shrinks its old debts, and a shrinking one is left with them
    f.debt *= clamp(was / f.gdp, 0.6, 1.5);

    const creed = standOf(stateFaith(ctx, e), 'wealth'), brokers = (e.talents?.output ?? 0) * 8;
    // Taxes: raised in need, and never fully collected far from the capital
    const { tax, gap } = habitsOf(e);
    const want = tax + (e.ethics.includes('Egalitarian') ? 0.02 : 0) + (wars.length ? 0.06 : 0) + clamp(f.debt * (f.debt < 0 ? 0.14 : 0.05), -0.07, 0.08);
    f.tax = cut(f.tax + clamp(want - f.tax, -0.03, 0.035));
    f.revenue = cut(f.tax * (1 - f.selfRule * 0.6) * clamp(e.governance ?? 1, 0.6, 1.1) * (f.slumpUntil ? 0.88 : 1) + Math.min(0.012, pilgrimsTo(owned, e) / Math.max(1, e.population?.total ?? 1) / 25));

    // Spending follows habit, war, and distance, and is only cut when there is no other way
    const size = owned.length;
    const thrift = f.shutOutUntil ? 0.72 : f.debt > 0.9 ? 0.86 : f.debt < -0.35 ? 1.22 : f.debt < -0.15 ? 1.1 : 1;
    const strain = e.age?.kind === 'Dark' && e.age.until > year ? 0.02 : 0;
    f.spending = cut(
      // Services shrink to what the state can really collect
      (Math.min(tax * 0.74, f.revenue * 0.86) + Math.min(0.02, size * 0.0002)) * thrift + (e.ethics.includes('Militarist') ? 0.02 : e.ethics.includes('Pacifist') ? -0.008 : 0) +
      Math.min(0.11, wars.length * 0.055) + (e.raided ? 0.015 : 0) + (f.slumpUntil ? 0.012 : 0) + strain
    );

    // Lenders ask more of those who owe more, and nobody lends to a defaulter
    f.rate = cut(0.022 + Math.max(0, f.debt) * 0.022 + (wars.length ? 0.008 : 0) + (f.shutOutUntil ? 0.05 : 0) - brokers * 0.012 + (e.laws ? (1 - e.laws.level.justice) * 0.004 + Math.max(0, e.laws.crime - 0.3) * 0.02 : 0));
    const balance = f.revenue - f.spending - Math.max(0, f.debt) * f.rate;
    const printed = balance < 0 ? -balance * (f.shutOutUntil ? 0.9 : f.debt > 1.1 ? 0.45 : 0.1) : 0;
    f.debt = cut(clamp(f.debt + (balance + printed) * -25 * (balance > 0 && f.debt < 0 ? 0.3 : 0.75), -0.6, 3.2));
    const food = e.economy?.prices?.food ?? 100;
    f.inflation = cut(clamp(f.inflation * 0.35 + 0.006 + printed * 2.4 + clamp((food - 130) / 4000, 0, 0.03), 0, 0.6));

    // In quiet years people lend and borrow more than they should
    const trader = e.authority === 'Megacorp' || e.ethics.includes('Xenophile') ? 1.4 : 1;
    const calm = !wars.length && !f.slumpUntil && !f.shutOutUntil && (e.population?.prosperity ?? 0) >= 0.45;
    f.credit = cut(clamp(f.credit + (calm ? ctx.rng.range(0.015, 0.065) * trader * (1 + brokers + creed * 0.15) : -0.08), 0.02, 1));

    // War and disaster level fortunes; long peace lets them grow apart again
    const jobless = e.population?.unemployment ?? 0;
    const aim = gap + jobless * 0.25 + (e.laws ? (2 - e.laws.level.labor) * 0.02 - (e.laws.level.schooling - 1) * 0.015 : 0) + (wayOf(ctx.languages, e, 'inheritance')?.gap ?? 0) + creed * 0.02 + f.credit * 0.06 + (e.commerce ?? 0) * 0.5 + f.selfRule * 0.05 - (e.ethics.includes('Egalitarian') ? 0.04 : 0) + (e.ethics.includes('Authoritarian') ? 0.03 : 0) - (wars.length ? 0.07 : 0) - (f.slumpUntil ? 0.03 : 0);
    f.inequality = cut(clamp(f.inequality + (aim - f.inequality) * 0.22, 0.18, 0.7));

    f.output = cut((1 + f.credit * 0.07) * (f.slumpUntil ? 0.91 : 1) * (1 - Math.min(0.1, f.inflation * 0.35)));
    f.means = f.shutOutUntil ? 0.82 : f.slumpUntil ? 0.93 : f.debt > 1.4 ? 0.92 : 1;

    if (f.inequality > 0.5) addUnrest(e, (f.inequality - 0.5) * 22, 'A wide gap between rich and poor');
    if (f.tax > 0.33) addUnrest(e, (f.tax - 0.33) * 30, 'Heavy taxes');
    if (f.inflation > 0.08) addUnrest(e, Math.min(5, (f.inflation - 0.08) * 28), 'Rising prices', f.trouble);
    if (f.slumpUntil) addUnrest(e, 2, 'Hard times after a crash', f.trouble);
    if (food >= 170) addUnrest(e, Math.min(4, (food - 150) / 40), 'Food that people cannot afford');

    f.marketId = busiest(owned.flatMap((s) => s.planets.filter((p) => p.colonyEmpireId === e.id)), traffic, f.marketId);
    f.log = [...(e.finance.log ?? []), [year, f.gdp, f.debt, food] as [number, number, number, number]];
    if (f.log.length > 160) f.log = f.log.filter((_, i) => i % 2 === 1 || i > 80);

    const missing = cutOff.get(e.id)?.[0];
    if (missing) cutFrom(ctx, e, missing, year);
  }

  const fallen = new Map<string, { id: string; name: string }>();
  for (const b of books) settleDebts(ctx, b, books, fallen, year);
  for (const b of books) maybeCrash(ctx, b, books, fallen, year, journey);
  nameMarket(ctx, books, traffic, year);
}

/** The world through which most goods pass. A place that has been the main market stays so until another is clearly busier. */
function busiest(worlds: Planet[], traffic: Map<string, number>, present?: string): string | undefined {
  const score = (p: Planet) => ((traffic.get(p.systemId) ?? 0) + 1) * (p.populationBillions + 1) ** 0.3 * (p.specialty?.kind === 'market' ? 1.6 : 1) * (p.id === present ? 1.25 : 1);
  let best: Planet | undefined, most = 0;
  for (const p of worlds) {
    const n = p.populationBillions > 0 ? score(p) : 0;
    if (n > most) [best, most] = [p, n];
  }
  return best?.id;
}

const lately = (ctx: HistoryContext, empireId: string, like: RegExp, year: number, gap: number) => {
  for (let i = ctx.events.length - 1; i >= 0 && ctx.events[i].year > year - gap; i--) {
    const e = ctx.events[i];
    if (e.category === 'economy' && e.empireId === empireId && like.test(e.title)) return true;
  }
  return false;
};

/** Losing a good that cannot be had elsewhere. War is the usual reason. */
function cutFrom(ctx: HistoryContext, e: Empire, good: keyof typeof GOODS, year: number) {
  const name = GOODS[good].name.toLowerCase();
  const foe = openWarsOf(ctx, e.id)[0];
  const start = foe && ctx.events.find((x) => x.warId === foe.id);
  addUnrest(e, 2, `Lost its supply of ${name}`, start?.id);
  if (lately(ctx, e.id, /^Shortage/, year, 300) || !ctx.rng.chance(0.35)) return;
  pushEvent(ctx, year, 'economy', `Shortage of ${name} in ${e.name}`, ctx.phrases.pick('shortage', [
    `The last shipments of ${name} reached ${e.name} from abroad and were not followed by others. Industry turned to poorer substitutes.`,
    `${e.name} rationed ${name} after its foreign suppliers stopped selling. No source remained within its own borders.`,
    `Strategic reserves of ${name} in ${e.name} were exhausted. With commercial suppliers refusing contracts, officials began evaluating direct acquisition of foreign deposits.`,
  ]), { empireId: e.id, systemId: e.capitalSystemId, causes: reasons(start ? { text: `War with its suppliers and their allies`, event: start.id } : { text: 'No seller within reach' }) });
}

/** Pilgrims who come to a nation's holy places each year, in millions. They pay for beds, passage, and relics. */
const pilgrimsTo = (owned: StarSystem[], e: Empire) => owned.reduce((n, s) => n + s.planets.reduce((m, p) => m + (p.holy && p.colonyEmpireId === e.id ? p.holy.pilgrims : 0), 0), 0);

/** Before a state goes under, somebody with more to lose may pay. */
function rescue(ctx: HistoryContext, { e, f }: Books, all: Books[], causes: Cause[], year: number): boolean {
  const debts = Math.round(f.debt * 100);
  const partner = e.federationId ? all.filter((o) => o.e !== e && o.e.federationId === e.federationId && o.f.debt < 0.1).sort((a, b) => b.f.gdp - a.f.gdp)[0] : undefined;
  if (partner && ctx.rng.chance(0.5)) {
    const fed = ctx.federations.find((x) => x.id === e.federationId)!, sum = Math.min(f.gdp * f.debt * 0.45, partner.f.gdp * 0.3);
    f.debt = cut(f.debt - sum / f.gdp);
    partner.f.debt = cut(partner.f.debt + sum / partner.f.gdp);
    const pk = pairKey(e.id, partner.e.id);
    ctx.trustMap.set(pk, (ctx.trustMap.get(pk) ?? 0) + 8);
    const id = pushEvent(ctx, year, 'economy', `Rescue of the ${f.currency}`, ctx.phrases.pick('rescue', [
      `${e.name} owed ${debts}% of a year's output and could not pay. ${partner.e.name} took over part of the debt on behalf of ${fed.name}, and sent auditors with the money.`,
      `Emergency sessions of ${fed.name} produced a solvency package for ${possessive(e.name)} treasury. ${partner.e.name} underwrote the bulk of the bailout in exchange for direct budget oversight.`,
    ]), { empireId: e.id, secondaryEmpireId: partner.e.id, systemId: e.capitalSystemId, causes: [...causes.slice(0, 2), { text: `Membership of ${fed.name}` }] });
    blame(partner.e, `Paying the debts of ${shortNationName(e.name)}`, 2, id);
    return true;
  }
  const house = lenderTo(ctx, e);
  if (house && ctx.rng.chance(0.4)) {
    f.debt = cut(f.debt * 0.62);
    const id = pushEvent(ctx, year, 'economy', `${house.name} Pays the Debts of ${e.name}`, ctx.phrases.pick('house-lends', [
      `${e.name} owed ${debts}% of a year's output. ${house.name} paid the most urgent part of it, and in return collected the harbor dues of three systems for a generation.`,
      `Ministers of ${e.name} spent a night in the waiting room of ${house.name}. By morning the state was solvent, and the company wrote its own customs law.`,
    ]), { empireId: e.id, systemId: house.seatId, causes: [...causes.slice(0, 2), { text: 'A bank with more money than the treasury', ...(house.log[0]?.event && { event: house.log[0].event }) }] });
    lent(house, year, `Paid the debts of ${shortNationName(e.name)}`, id);
    return true;
  }
  const banker = moneyedPerson(ctx, e, year);
  if (!banker || !ctx.rng.chance(0.5)) return false;
  f.debt = cut(f.debt * 0.6);
  f.inequality = cut(Math.min(0.7, f.inequality + 0.05));
  const traders = e.factions?.find((x) => x.kind === 'Traders');
  if (traders) please(e, traders, 12);
  const id = pushEvent(ctx, year, 'economy', `${banker.name} Pays the Debts of ${e.name}`, ctx.phrases.pick('banker', [
    `With public debt at ${debts}% of a year's output, ${banker.name} bought ${possessive(e.name)} bonds at a third of their price and tore up the rest. The customs houses were leased to ${banker.name} in return.`,
    `Days before a sovereign default by ${e.name}, ${banker.name} covered the overdue debt service under undisclosed terms; mineral concessions across three systems transferred to private control that season.`,
  ]), { empireId: e.id, systemId: e.capitalSystemId, causes: [...causes.slice(0, 2), { text: `A private fortune larger than the treasury`, ...(banker.deeds[0]?.event && { event: banker.deeds[0].event }) }] });
  deed(banker, year, `Paid the debts of ${shortNationName(e.name)}, and named the terms`, id, 2);
  return true;
}

/** Why a treasury is empty. */
function whyBroke(ctx: HistoryContext, e: Empire, f: NationFinance): Cause[] {
  const war = openWarsOf(ctx, e.id)[0] ?? ctx.wars.filter((w) => w.endYear !== null && [w.aggressorId, w.defenderId].includes(e.id)).pop();
  const start = war && ctx.events.find((x) => x.warId === war.id);
  const recent = war && (war.endYear === null || f.log.length === 0 || war.endYear >= f.log[f.log.length - 1][0] - 100);
  return reasons(
    recent && start && { text: `The cost of ${war.name.replace(/^The /, 'the ')}`, event: start.id },
    !!f.trouble && { text: 'Earlier money troubles', event: f.trouble },
    f.selfRule >= 0.3 && { text: 'Provinces too far away to tax properly' },
    (e.governance ?? 1) < 0.95 && { text: 'Officials who kept part of the revenue' },
    { text: `Debts of ${Math.round(Math.max(0, f.debt) * 100)}% of yearly output` },
  );
}

function settleDebts(ctx: HistoryContext, { e, f }: Books, all: Books[], fallen: Map<string, { id: string; name: string }>, year: number) {
  if (f.shutOutUntil || f.debt < 1.25) return;
  const burden = (f.debt * f.rate) / Math.max(0.03, f.revenue);
  if (!ctx.rng.chance(clamp((burden - 0.25) * 0.9, 0.02, 0.6))) return;
  const causes = whyBroke(ctx, e, f);
  if (!rescue(ctx, { e, f, atWar: false }, all, causes, year)) goBankrupt(ctx, { e, f }, all, fallen, causes, year);
}

/** A nation stops paying, whatever the state of its books. */
export function forceDefault(ctx: HistoryContext, e: Empire, year: number) {
  if (!e.finance || !hasMoney(e)) return;
  const all = ctx.empires.filter((x) => x.finance && hasMoney(x)).map((x): Books => ({ e: x, f: (x.finance = { ...x.finance! }), atWar: false }));
  e.finance.debt = Math.max(1.3, e.finance.debt);
  goBankrupt(ctx, { e, f: e.finance }, all, new Map(), whyBroke(ctx, e, e.finance), year);
}

function goBankrupt(ctx: HistoryContext, { e, f }: Pick<Books, 'e' | 'f'>, all: Books[], fallen: Map<string, { id: string; name: string }>, causes: Cause[], year: number) {
  const burden = (f.debt * f.rate) / Math.max(0.03, f.revenue), owed = f.debt * f.gdp;
  // Those with savings and open trade are the ones who lent
  const lenders = all
    .filter((o) => o.e !== e && o.f.debt < 0.4 && ctx.contactedPairs.has(pairKey(e.id, o.e.id)) && !e.rivals.includes(o.e.id))
    .sort((a, b) => b.f.gdp * (0.5 - b.f.debt) - a.f.gdp * (0.5 - a.f.debt)).slice(0, 3);
  const names = lenders.map((o) => shortNationName(o.e.name)).join(' and ');
  const id = pushEvent(ctx, year, 'economy', `Default of ${e.name}`,
    `${ctx.phrases.pick('default', [
      `${e.name} stopped payment on its public debt, which had reached ${Math.round(f.debt * 100)}% of a year's output.`,
      `The treasury of ${e.name} announced that it would no longer honor its bonds. Debts stood at ${Math.round(f.debt * 100)}% of yearly output.`,
      `Interest had come to take ${Math.round(Math.min(0.95, burden) * 100)}% of the revenue of ${e.name}. It repudiated most of what it owed.`,
    ])} ${lenders.length ? `Lenders in ${names} took the largest losses.` : 'Most of the losses fell on its own citizens.'} The ${f.currency} lost most of its value abroad.${desert(ctx, e, year)}`,
    { empireId: e.id, ...(lenders[0] && { secondaryEmpireId: lenders[0].e.id }), systemId: e.capitalSystemId, causes });
  fallen.set(e.id, { id, name: e.name });
  f.debt = cut(f.debt * 0.35);
  f.shutOutUntil = year + ctx.rng.int(2, 4) * 25;
  f.trouble = id;
  f.credit = 0.03;
  f.inflation = cut(clamp(f.inflation + 0.09, 0, 0.6));
  addUnrest(e, 9, 'The state went bankrupt', id);
  for (const { e: o, f: g } of lenders) {
    g.debt = cut(clamp(g.debt + clamp((owed * 0.65) / lenders.length / g.gdp, 0, 0.45), -0.6, 3.2));
    ctx.trustMap.set(pairKey(e.id, o.id), (ctx.trustMap.get(pairKey(e.id, o.id)) ?? 0) - 12);
    blame(o, `Losses on loans to ${shortNationName(e.name)}`, 2, id);
  }
}

function maybeCrash(ctx: HistoryContext, { e, f, atWar }: Books, all: Books[], fallen: Map<string, { id: string; name: string }>, year: number, journey: (a: Empire, b: Empire) => number) {
  if (f.slumpUntil || fallen.has(e.id)) return;
  // Trouble arrives from the nations it trades with most
  let source: { id: string; name: string } | null = null;
  for (const o of all) {
    const hit = fallen.get(o.e.id);
    const trade = ctx.prevTradeVolume.get(pairKey(e.id, o.e.id)) ?? 0;
    if (!hit || (trade < 3 && !e.allies.includes(o.e.id)) || journey(e, o.e) > 900) continue;
    if (f.credit >= 0.3 && ctx.rng.chance(0.2 + f.credit * 0.4)) source = hit;
  }
  if (!source && !(f.credit > 0.5 && ctx.rng.chance((f.credit - 0.45) * 0.3 + (atWar ? 0.06 : 0)))) return;
  const market = ctx.habitablePlanets.find((h) => h.planet.id === f.marketId)?.planet.name;
  const at = market ?? 'the capital';
  const boom = f.log.length;
  const id = chronicleSeries(ctx, year, e, {
    kind: 'crash', category: 'economy', systemId: e.capitalSystemId,
    causes: reasons(source && { text: `The collapse in ${source.name}`, event: source.id }, { text: boom > 4 ? 'Years of easy credit' : 'Loans made too freely' }, atWar && { text: 'The strain of war on trade' }),
    once: () => [source ? `Panic in ${e.name}` : `Crash of ${e.name}`, source
      ? ctx.phrases.pick('panic', [
          `News of defaults in ${source.name} triggered margin calls across the exchanges on ${at}. Banks in ${e.name} recalled credit lines faster than borrowers could liquidate assets.`,
          `Merchant houses on ${at} held paper from ${source.name}. When it became worthless, ${possessive(e.name)} own lenders began to fail.`,
          `Depositors on ${at} heard what had happened in ${source.name} and asked for their money back. ${e.name} closed its banks for a season.`,
        ])
      : ctx.phrases.pick('crash', [
          `Shipping shares had risen on ${at} for a generation. When three freight lines failed in one year, credit across ${e.name} dried up.`,
          `Lenders on ${at} had financed colonies that never earned their keep. The write-offs closed half the banks of ${e.name}.`,
          `Speculators in ${e.name} had bought cargoes that existed only on paper. Prices on ${at} fell by two thirds within a year.`,
          `Dockyards in ${e.name} had built far more freighters than there was freight. The builders' banks went under first, and then their depositors.`,
        ])],
    many: (n, since) => [`Boom and Bust in ${e.name}`, ctx.phrases.pick('crashes', [
      `Banks failed ${n} times in ${e.name} between Year ${since} and Year ${year}. Each recovery was built on the same kind of loans as the last.`,
      `Between Year ${since} and Year ${year}, ${e.name} went through ${n} financial collapses. Savers on ${at} learned to keep their money in cargo.`,
      `Between Year ${since} and Year ${year}, ${e.name} suffered ${n} financial crashes, each followed by temporary credit controls that were loosened during subsequent expansions.`,
    ])],
  })!;
  fallen.set(e.id, { id, name: e.name });
  f.credit = 0.05;
  f.slumpUntil = year + ctx.rng.int(1, 3) * 25;
  f.debt = cut(f.debt + 0.22);
  f.trouble = id;
  addUnrest(e, 7, 'A crash that ruined savers', id);
}

/** The busiest market in the known galaxy, noted when it moves to another world. */
function nameMarket(ctx: HistoryContext, books: Books[], traffic: Map<string, number>, year: number) {
  let top: { p: Planet; e: Empire; n: number } | null = null;
  for (const { e, f } of books) {
    const p = ctx.habitablePlanets.find((h) => h.planet.id === f.marketId)?.planet;
    const n = p ? traffic.get(p.systemId) ?? 0 : 0;
    if (p && n > (top?.n ?? 60)) top = { p, e, n };
  }
  if (!top) return;
  const { p, e } = top;
  for (let i = ctx.events.length - 1, seen = 0; i >= 0; i--) {
    const x = ctx.events[i];
    if (!x.title.startsWith('Rise of the ') || !x.title.endsWith(' Exchange')) continue;
    // Markets change hands slowly, and the same one is only named once
    if (x.year > year - 200 || x.title === `Rise of the ${p.name} Exchange` || ++seen > 6) return;
  }
  const roads = ctx.majorRoutes.filter((r) => r.endedYear === null && r.systemIds.includes(p.systemId)).slice(0, 2).map((r) => r.name);
  pushEvent(ctx, year, 'economy', `Rise of the ${p.name} Exchange`, ctx.phrases.pick('exchange', [
    `More freight passed through ${p.name} than through any other world. Prices set there by ${possessive(e.name)} brokers were quoted across the galaxy.`,
    `Merchants from a dozen nations kept offices on ${p.name} in ${e.name}. What a cargo was worth there became what it was worth everywhere.`,
    `Insurers, lenders, and shippers gathered on ${p.name}, and ${e.name} lived well on their fees.`,
  ]), { empireId: e.id, systemId: p.systemId, causes: reasons(...roads.map((r) => ({ text: `Traffic on the ${r.replace(/^The /, '')}` })), roads.length === 0 && { text: 'Several busy lanes that meet there' }) });
}

/** Money changes hands when a war is lost. */
export function payReparations(won: Empire, lost: Empire, event: string) {
  if (lost.finance && won.finance) {
    const sum = Math.min(lost.finance.gdp * 0.3, won.finance.gdp * 0.4);
    lost.finance = { ...lost.finance, debt: cut(Math.min(3.2, lost.finance.debt + sum / lost.finance.gdp)), trouble: lost.finance.trouble ?? event };
    won.finance = { ...won.finance, debt: cut(Math.max(-0.6, won.finance.debt - sum / won.finance.gdp)) };
  }
  blame(lost, 'A lost war', 8, event);
}

/** The good a nation would go to war for, and the reasons it is short of money, for the entry that tells of it. */
export const wants = (a: Empire, d: Empire) => coveted(a, d)[0];
export const moneyTroubles = (e: Empire): Cause[] =>
  !e.finance ? [] : reasons(
    !!e.finance.shutOutUntil && { text: 'A bankrupt treasury', ...(e.finance.trouble && { event: e.finance.trouble }) },
    !!e.finance.slumpUntil && { text: 'Hard times after a crash', ...(e.finance.trouble && { event: e.finance.trouble }) },
    !e.finance.shutOutUntil && e.finance.debt > 1 && { text: 'Heavy public debt' });
export const ills = (e: Empire, most = 3) => reasons(troublesOf(e, most), moneyTroubles(e)).slice(0, most + 1);
