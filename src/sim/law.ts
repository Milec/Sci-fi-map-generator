import type { Empire, Ethic, LawKey, LawLevel, NationLaws } from '../types/galaxy';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type EpochActions, type HistoryContext } from './context';
import { please, ruledBy, sidesOn } from './factions';
import { deed, emerge, endLife } from './figures';
import { ills } from './finance';
import { wayOf } from './language';
import { currentRuler, rulerHas } from './leaders';
import { shortNationName } from './narrative';
import { PRNG } from './prng';
import { clamp } from './util';
import { housesIn } from './companies';
import { guestShare } from './migrants';

/**
 * Who counts as a person before the law, who must work for whom, and who learns to read. Laws follow
 * what a people believes, but slowly: somebody has to ask, and somebody has to give way. Levels run
 * from 0, the harshest, to 2.
 */

export interface LawEffects { output: number; education: number; research: number; crime: number; unrest: number }
interface Level { name: string; text: string; fx: Partial<LawEffects> }
interface LawDef {
  label: string;
  of: [Level, Level, Level];
  /** What the people who want more of it call themselves, and what they say */
  movements: string[];
  complaint: string[];
  /** Chronicle titles for each step up and each step down */
  up: string[];
  down: string[];
}

export const LAWS: Record<LawKey, LawDef> = {
  labor: {
    label: 'Labor',
    of: [
      { name: 'Slavery', text: 'People can be owned, sold, and inherited', fx: { output: 0.06, education: -0.08, research: -0.04, crime: 0.03, unrest: 1.1 } },
      { name: 'Bonded labor', text: 'Tenants and debtors may not leave their work', fx: { output: 0.03, education: -0.03, research: -0.01, unrest: 0.45 } },
      { name: 'Free labor', text: 'Workers are free to leave employment', fx: {} },
    ],
    movements: ['Abolition Society', 'Broken Chain', 'League of the Unowned', 'Open Gate Movement'],
    complaint: ['People bought and sold', 'Workers bound to their debts'],
    up: ['The Manumission Edict of', 'The End of Bonded Labor in'],
    down: ['Slavery Returns to', 'Debt Labor Returns to'],
  },
  ranks: {
    label: 'Rank',
    of: [
      { name: 'Castes', text: 'Birth determines occupation, marriage, and legal status', fx: { research: -0.05, education: -0.02, crime: -0.03, unrest: 0.55 } },
      { name: 'Privileged classes', text: 'Titles and wealth carry legal rights', fx: { unrest: 0.1 } },
      { name: 'Equal rank', text: 'All citizens hold equal standing before the law', fx: { research: 0.02 } },
    ],
    movements: ['Level Table Society', 'One Name League', 'Common Blood Movement', 'Society for Plain Address'],
    complaint: ['Ranks fixed at birth', 'Privileges for the titled'],
    up: ['The Breaking of the Castes in', 'The Equality Act of'],
    down: ['The Registry of Castes in', 'Privileges Restored in'],
  },
  citizenship: {
    label: 'Citizenship',
    of: [
      { name: 'Property holders', text: 'Only those who own land or ships are citizens', fx: { unrest: 0.6 } },
      { name: 'By descent', text: 'Citizens are the children of citizens', fx: { unrest: 0.15 } },
      { name: 'By birth or oath', text: 'Everyone born here, or who swears the oath, is a citizen', fx: { research: 0.02 } },
    ],
    movements: ['Franchise League', 'Children of the Port', 'Oath Movement', 'Union of Residents'],
    complaint: ['No voice without property', 'Families without citizenship for generations'],
    up: ['The Franchise Reform of', 'The Citizenship Act of'],
    down: ['The Property Test in', 'The Descent Law of'],
  },
  schooling: {
    label: 'Schooling',
    of: [
      { name: 'For the few', text: 'Education is private and limited to affluent households', fx: { output: 0.01, education: -0.09, unrest: 0.1 } },
      { name: 'Paid schools', text: 'Municipal schools operate on household tuition fees', fx: {} },
      { name: 'Free schools', text: 'Public education is funded by the state for all children', fx: { output: -0.012, education: 0.08 } },
    ],
    movements: ['Common Schools League', 'Open Book Society', 'Night School Union', 'Teachers’ Assembly'],
    complaint: ['Children kept from school', 'Schools that only some can pay for'],
    up: ['The School Law of', 'The Free Schools of'],
    down: ['The Closing of the Schools in', 'School Fees Return to'],
  },
  justice: {
    label: 'Courts',
    of: [
      { name: 'The ruler’s word', text: 'Executive officials adjudicate disputes with no independent review', fx: { crime: -0.05, unrest: 0.5 } },
      { name: 'Local custom', text: 'Each district keeps its own law', fx: { crime: 0.05 } },
      { name: 'Independent courts', text: 'Statutory law applies uniformly, including to state officials', fx: { output: 0.01 } },
    ],
    movements: ['Charter Movement', 'Written Law Society', 'Committee for Open Trials', 'Petition of the Thousand'],
    complaint: ['Arrests without charge', 'A different law in every district'],
    up: ['The Charter of', 'The Law Courts of'],
    down: ['The Suspension of the Courts in', 'The Purge of the Judges in'],
  },
};
export const LAW_KEYS = Object.keys(LAWS) as LawKey[];

type Lean = { base: number; schooled: number; stand?: number; ethics: Partial<Record<Ethic, number>>; rule: Partial<Record<NonNullable<Empire['authority']>, number>> };
/** What a nation of each character comes to think right, on the same scale as the laws themselves. */
const LEANS: Record<LawKey, Lean> = {
  labor: { base: 0.75, schooled: 0.8, stand: 0.35, ethics: { Egalitarian: 0.9, Authoritarian: -0.75, Militarist: -0.25, Materialist: 0.1 }, rule: { Democratic: 0.4, Imperial: -0.35, Megacorp: -0.4 } },
  ranks: { base: 0.6, schooled: 0.7, stand: 0.45, ethics: { Egalitarian: 0.9, Authoritarian: -0.6, Spiritualist: -0.25 }, rule: { Democratic: 0.5, Imperial: -0.6, Megacorp: 0.1 } },
  citizenship: { base: 0.7, schooled: 0.5, stand: 0.2, ethics: { Xenophile: 0.9, Xenophobe: -0.7, Egalitarian: 0.35, Authoritarian: -0.3 }, rule: { Democratic: 0.4, Megacorp: -0.4 } },
  schooling: { base: 0.35, schooled: 1.2, ethics: { Materialist: 0.5, Egalitarian: 0.5, Authoritarian: -0.2 }, rule: { Democratic: 0.2, Megacorp: -0.35 } },
  justice: { base: 0.7, schooled: 0.6, ethics: { Egalitarian: 0.5, Authoritarian: -0.6, Pacifist: 0.2 }, rule: { Democratic: 0.6, Dictatorial: -0.6, Imperial: -0.2, Megacorp: 0.2 } },
};

export const hasLaws = (e: Empire) => e.authority !== 'Gestalt' && !e.crisisId;

/** What a nation owes its soldiers, from 0 to 0.3: how many it has lost, and how many serve. */
const servedIn = (e: Empire) => (e.population ? Math.min(0.2, (e.population.warDead / Math.max(5, e.population.total)) * 0.8) + Math.min(0.1, (e.population.inService / Math.max(1, e.population.total)) * 4) : 0);

function ideal(ctx: HistoryContext, e: Empire, key: LawKey, year: number): number {
  const l = LEANS[key], faith = l.stand && ctx.faiths.find((f) => f.id === e.stateFaithId);
  let n = l.base + ((e.population?.education ?? 0.3) - 0.35) * l.schooled + Math.min(0.55, e.techLevel * 0.014);
  for (const x of e.ethics) n += l.ethics[x] ?? 0;
  n += (e.authority && l.rule[e.authority]) ?? 0;
  if (faith) n += (faith.doctrine?.stands.persons ?? 0) * l.stand!;
  if (ruledBy(e, 'Populists')) n += 0.25;
  if (ruledBy(e, 'Traditionalists')) n -= 0.25;
  // Those who were asked to die for a state expect to have a say in it
  if (key !== 'schooling') n += servedIn(e) * (key === 'justice' ? 0.5 : 1);
  if (key === 'citizenship') n += (wayOf(ctx.languages, e, 'strangers')?.open ?? 0) + Math.min(0.4, guestShare(ctx, e) * 6);
  // Companies pay for lawyers, and for lawmakers. They want contracts kept and wages low
  const rich = key !== 'labor' && key !== 'justice' ? 0 : housesIn(ctx, e.id).reduce((sum, c) => sum + c.worth, 0) / Math.max(1, e.finance?.gdp ?? 1);
  if (key === 'labor') n -= Math.min(0.25, rich * 1.2);
  if (key === 'justice') n += Math.min(0.25, rich * 1.2);
  // Nobody asks for a warrant in the year that a spy ring is found
  if (key === 'justice') n -= ctx.plots.some((p) => p.against === e.id && p.exposed !== undefined && year - p.exposed <= 50) ? 0.35 : 0;
  // Partners in a federation compare their laws, and the harsher ones have to explain themselves
  if (e.federationId) {
    const peers = ctx.empires.filter((x) => x !== e && x.federationId === e.federationId && x.laws);
    if (peers.length) n += clamp(peers.reduce((sum, x) => sum + x.laws!.level[key], 0) / peers.length - (e.laws?.level[key] ?? 1), -1, 1) * 0.3;
  }
  return n;
}

/** The laws of a nation that never wrote down where they came from. */
function begin(ctx: HistoryContext, e: Empire, rng: PRNG, year: number): NationLaws {
  const level = Object.fromEntries(LAW_KEYS.map((k) => [k, clamp(Math.round(ideal(ctx, e, k, year) - 0.2 + rng.range(-0.55, 0.45)), 0, 2)])) as Record<LawKey, LawLevel>;
  return { level, since: {}, crime: 0.15, log: [], from: year };
}

/** Everything the laws of a nation do to it, crime included. */
export function lawEffects(laws: NationLaws): LawEffects {
  const sum: LawEffects = { output: -laws.crime * 0.1, education: 0, research: 0, crime: 0, unrest: Math.max(0, laws.crime - 0.4) * 6 };
  for (const k of LAW_KEYS) {
    const fx = LAWS[k].of[laws.level[k]].fx;
    for (const x in fx) sum[x as keyof LawEffects] += fx[x as keyof LawEffects]!;
  }
  return sum;
}
const cut = (n: number) => Math.round(n * 1000) / 1000;

export function stepLaws(ctx: HistoryContext, actions: EpochActions, year: number) {
  const rng = new PRNG(`${ctx.config.seed}:laws:${year}`);
  for (const e of [...ctx.empires]) {
    if (!isNation(e) || !hasLaws(e)) {
      e.laws = undefined;
      continue;
    }
    const laws: NationLaws = e.laws ? { ...e.laws, level: { ...e.laws.level }, since: { ...e.laws.since } } : begin(ctx, e, rng, year);
    e.laws = laws;
    const fx = lawEffects(laws), f = e.finance;

    // Crime grows out of want, distance, and officials who take their share
    const aim = 0.1 + Math.max(0, (f?.inequality ?? 0.4) - 0.33) * 0.9 + (e.population?.unemployment ?? 0.05) * 1.1 + (f?.selfRule ?? 0) * 0.22 +
      (f?.slumpUntil ? 0.08 : 0) + (e.raided ? 0.03 : 0) + (laws.level.citizenship < 2 ? Math.min(0.08, guestShare(ctx, e) * (2 - laws.level.citizenship)) : 0) + underworldOf(ctx, e) * 0.3 + clamp(1 - (e.governance ?? 1), 0, 0.3) * 0.5 - ((e.population?.prosperity ?? 0.5) - 0.5) * 0.25 + fx.crime;
    laws.crime = cut(clamp(laws.crime + (clamp(aim, 0.02, 0.85) - laws.crime) * 0.3));
    laws.fx = { output: cut(fx.output), education: cut(fx.education), research: cut(fx.research) };

    const foreign = 1 - (e.population ? shareOfFounders(ctx, e) : 1);
    if (laws.level.citizenship < 2) addUnrest(e, foreign * (2 - laws.level.citizenship) * 0.9, 'Foreigners without rights');
    if (laws.level.labor < 2) addUnrest(e, LAWS.labor.of[laws.level.labor].fx.unrest!, LAWS.labor.complaint[laws.level.labor], laws.event?.labor);
    addUnrest(e, fx.unrest - (LAWS.labor.of[laws.level.labor].fx.unrest ?? 0), 'Unjust laws');

    if (laws.movement) press(ctx, actions, e, laws, rng, year);
    else if (year - laws.from >= 75) stir(ctx, e, laws, rng, year);
  }
}

/** The part of a nation living under crime families and smugglers, by how strong those are. */
function underworldOf(ctx: HistoryContext, e: Empire): number {
  let all = 0, under = 0;
  for (const id of ctx.empireSystems.get(e.id) ?? []) {
    for (const p of ctx.systemById.get(id)!.planets) {
      if (p.colonyEmpireId !== e.id) continue;
      all += p.populationBillions;
      for (const w of p.character?.powers ?? []) if (w.kind === 'crime' || w.kind === 'smugglers') under += (p.populationBillions * w.strength) / 100;
    }
  }
  return all ? Math.min(1, under / all) : 0;
}

function shareOfFounders(ctx: HistoryContext, e: Empire): number {
  let all = 0, own = 0;
  for (const id of ctx.empireSystems.get(e.id) ?? []) {
    for (const p of ctx.systemById.get(id)!.planets) {
      if (p.colonyEmpireId !== e.id) continue;
      all += p.populationBillions;
      own += p.populationBillions * (p.demographics?.[e.speciesId] ?? 1);
    }
  }
  return all ? own / all : 1;
}

/** Either somebody begins to ask for better laws, or a government with other ideas takes one away. */
function stir(ctx: HistoryContext, e: Empire, laws: NationLaws, rng: PRNG, year: number) {
  const gaps = LAW_KEYS.map((key) => ({ key, gap: ideal(ctx, e, key, year) - laws.level[key] }));
  const want = gaps.filter((x) => laws.level[x.key] < 2 && x.gap > 0.55).sort((a, b) => b.gap - a.gap)[0];
  if (want && rng.chance(0.04 + want.gap * 0.07 + sidesOn(e, want.key).weight * 0.08 + Math.min(0.08, (e.unrest ?? 0) * 0.004))) {
    const leader = rng.chance(0.65) ? emerge(ctx, e, 'reformer', year) : null;
    laws.movement = { key: want.key, name: `the ${rng.pick(LAWS[want.key].movements)}`, since: year, strength: 14, leaderId: leader?.id, backer: sidesOn(e, want.key).backer?.name };
    if (leader) deed(leader, year, `Founded ${laws.movement.name} in ${e.name}`);
    return;
  }
  // Prisoners of war are the usual reason that slavery comes back
  const taken = ctx.recentConquests.get(e.id) ?? 0;
  const lost = gaps.filter((x) => {
    const pull = -x.gap + (x.key === 'labor' ? Math.min(0.5, taken * 0.06) : 0) + (rulerHas(e, 'Tyrant') ? 0.3 : 0);
    return laws.level[x.key] > 0 && pull > 0.75 && year - (laws.since[x.key] ?? -999) >= 125;
  })[0];
  if (!lost || !rng.chance(rulerHas(e, 'Reformer') ? 0.02 : 0.09)) return;
  const { key } = lost, to = (laws.level[key] - 1) as LawLevel, ruler = currentRuler(e);
  const who = ruler ? `${ruler.title} ${ruler.name}` : `The government of ${e.name}`, name = shortNationName(e.name);
  const why = reasons(key === 'labor' && taken >= 3 && { text: 'Surplus war prisoners and strained ration budgets' }, !!ruler && rulerHas(e, 'Tyrant') && { text: `The rule of ${ruler.title} ${ruler.name}` }, { text: 'An administration opposed to existing statutory protections' }, moneyShort(e));
  enact(ctx, e, laws, key, to, year, `${LAWS[key].down[to]} ${name}`, ctx.phrases.pick(`law-lost-${key}`, LOST[key](who, e.name)), why);
  addUnrest(e, 4, LAWS[key].complaint[to], laws.event?.[key]);
}
const moneyShort = (e: Empire) => (e.finance?.debt ?? 0) > 1 && { text: 'An empty treasury' };

const LOST: Record<LawKey, (who: string, nation: string) => string[]> = {
  labor: (who, n) => [
    `${who} signed the labor decree into force. Defaulting debtors, war prisoners, and their dependents were registered as chattel across ${n}.`,
    `After decades of lobbying by extraction syndicates, ${who} authorized chattel labor under a public-order statute. Public labor auctions opened across ${n} within a month.`,
  ],
  ranks: (who, n) => [
    `${who} ordered a mandatory occupational census across ${n}, fixing hereditary trade registries by household lineage.`,
    `Dormant aristocratic charters were restored to legal force in ${n} under ${who}, reinstating statutory rank distinctions.`,
  ],
  citizenship: (who, n) => [
    `${who} revised the franchise statutes of ${n}, removing roughly a third of registered residents from the voting rolls.`,
    `Registry offices in ${n} instituted new documentation requirements under ${who}, disqualifying resident families who lacked historical land or lineage filings.`,
  ],
  schooling: (who, n) => [
    `${who} repealed the education levy in ${n} and closed state-run schools, leaving instruction to private academies.`,
    `${who} ordered the closure of public academies across ${n}, citing budget deficits and political agitation among students.`,
  ],
  justice: (who, n) => [
    `After appellate courts in ${n} struck down four executive orders in a single year, ${who} dismissed the sitting judiciary and placed the bench under ministry oversight.`,
    `${who} suspended civil court proceedings across ${n} under emergency decree, transferring jurisdiction to executive tribunals indefinitely.`,
  ],
};
const WON: Record<LawKey, (movement: string, nation: string) => string[]> = {
  labor: (m, n) => [
    `Debt and ownership registers were destroyed across ${n} after the administration yielded to sustained pressure from ${m} and enacted emancipation.`,
    `The emancipation statute in ${n} compensated former owners out of treasury bonds while granting freed workers legal status without land or stipends.`,
    `After decades of organizing by ${m}, forced labor was abolished in ${n}. Within a decade, extraction operations across the state had converted to wage contracts or shut down.`,
  ],
  ranks: (m, n) => [
    `Following a broad petition campaign by ${m}, ${n} repealed legal restrictions on inter-caste marriage and occupational mobility.`,
    `Hereditary estates in ${n} retained their private holdings, but statutory seats and legal exemptions were abolished under the new code.`,
  ],
  citizenship: (m, n) => [
    `Registry offices across ${n} processed naturalization filings for months as long-term resident workers and their descendants enrolled as full citizens.`,
    `${cap(m)} delivered over eight million verified signatures to the capital of ${n}, forcing the assembly to expand the citizenship rolls.`,
  ],
  schooling: (m, n) => [
    `${cap(m)} had operated informal literacy schools across ${n} for a generation; the new statute brought those classes into a funded public school system.`,
    `The new education act required every district in ${n} above a minimum population threshold to maintain a funded school, though teacher shortages persisted for the first decade.`,
  ],
  justice: (m, n) => [
    `The codified statutes of ${n} were published across every provincial court and port authority, establishing independent judicial review over state agencies.`,
    `Under the new judicial charter of ${n}, state officials became subject to civil summons and prosecution in open court, ending executive immunity.`,
  ],
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function enact(ctx: HistoryContext, e: Empire, laws: NationLaws, key: LawKey, to: LawLevel, year: number, title: string, text: string, causes: ReturnType<typeof reasons>): string {
  laws.level[key] = to;
  laws.since[key] = year;
  const id = pushEvent(ctx, year, 'politics', title, text, { empireId: e.id, systemId: e.capitalSystemId, causes });
  laws.event = { ...laws.event, [key]: id };
  laws.log = [...laws.log, { key, to, year, event: id }].slice(-24);
  return id;
}

/** A nation gives up the harshest of its laws, whoever asked for it. */
export function reform(ctx: HistoryContext, e: Empire, year: number): boolean {
  if (!e.laws) return false;
  const key = [...LAW_KEYS].sort((a, b) => e.laws!.level[a] - e.laws!.level[b])[0], level = e.laws.level[key];
  if (level === 2) return false;
  const laws: NationLaws = { ...e.laws, level: { ...e.laws.level }, since: { ...e.laws.since } }, m = laws.movement?.key === key ? laws.movement.name : 'the reform societies';
  e.laws = laws;
  enact(ctx, e, laws, key, (level + 1) as LawLevel, year, `${LAWS[key].up[level]} ${shortNationName(e.name)}`, ctx.phrases.pick(`law-won-${key}`, WON[key](m, e.name)), [{ text: LAWS[key].complaint[level] }]);
  if (laws.movement?.key === key) laws.movement = undefined;
  addUnrest(e, -6);
  return true;
}

/** A movement gathers strength until the government gives way or strikes. */
function press(ctx: HistoryContext, actions: EpochActions, e: Empire, laws: NationLaws, rng: PRNG, year: number) {
  const m = { ...laws.movement! }, level = laws.level[m.key], gap = ideal(ctx, e, m.key, year) - level;
  laws.movement = m;
  const sides = sidesOn(e, m.key), { backer, foe } = sides;
  m.backer = backer?.name;
  const leader = ctx.figures.find((f) => f.id === m.leaderId), led = leader && (leader.died === null || leader.died > year);
  m.strength = cut(clamp(
    m.strength + 4 + gap * 9 + ((e.population?.education ?? 0.4) - 0.4) * 14 + (e.unrest ?? 0) * 0.35 + (led ? 4 : 0) +
    sides.weight * 14 + (backer?.ruling ? 6 : foe?.ruling ? -6 : 0) + (rulerHas(e, 'Reformer') ? 14 : rulerHas(e, 'Tyrant') ? -10 : 0) + rng.range(-10, 9), 0, 100));
  // One put down three times has nobody left to lead it
  if (m.strength <= 3 || (m.tries ?? 0) >= 3 || (gap < 0 && rng.chance(0.4))) {
    laws.movement = undefined;
    return;
  }
  if (m.strength < 62) return;

  const name = shortNationName(e.name), law = LAWS[m.key], ruler = currentRuler(e);
  const give = 0.42 + (e.ethics.includes('Egalitarian') ? 0.2 : 0) + (e.authority === 'Democratic' ? 0.18 : 0) + (rulerHas(e, 'Reformer') ? 0.3 : 0) - (rulerHas(e, 'Tyrant') ? 0.3 : 0) -
    (e.ethics.includes('Authoritarian') ? 0.15 : 0) + (m.strength - 62) * 0.008 + (backer?.ruling ? 0.15 : foe?.ruling ? -0.12 : 0);
  const veterans = servedIn(e) >= 0.11 && m.key !== 'schooling';
  const causes = reasons({ text: `${year - m.since} years of agitation by ${m.name}`, ...(m.event && { event: m.event }) }, { text: law.complaint[level], ...(laws.event?.[m.key] && { event: laws.event[m.key] }) }, !!backer && { text: `The ${backer.name} took up the cause in the capital` }, veterans && { text: 'Veterans who thought they had earned it' }, ills(e, 2));
  if (rng.chance(give)) {
    const to = (level + 1) as LawLevel;
    const id = enact(ctx, e, laws, m.key, to, year, `${law.up[level]} ${name}`, ctx.phrases.pick(`law-won-${m.key}`, WON[m.key](m.name, e.name)), causes);
    addUnrest(e, -8);
    if (backer) please(e, backer, 14);
    if (foe) please(e, foe, -9);
    if (led) deed(leader, year, `Saw ${m.name} win: ${law.of[to].name.toLowerCase()} became law in ${name}`, id, 3);
    laws.movement = undefined;
    return;
  }

  // Refused. People who are owned have the least to lose
  const slaves = m.key === 'labor' && level === 0;
  const where = led ? ctx.systemById.get(leader.systemId) : ctx.systemById.get(e.capitalSystemId);
  const place = where?.name ?? name, force = ruler ? `${ruler.title} ${ruler.name}` : e.name;
  if (slaves && rng.chance(0.55)) {
    const id = pushEvent(ctx, year, 'politics', `The Great Slave Revolt of ${name}`, ctx.phrases.pick('slave-revolt', [
      `The revolt began among extraction crews at ${place}. Within months, estate managers across ${e.name} had evacuated to orbital stations while regular troops held only the major spaceports.`,
      `Tens of thousands of bonded smelter workers walked off shift simultaneously at ${place}. When ${force} dispatched naval squadrons to restore order, several escort crews mutinied.`,
    ]), { empireId: e.id, systemId: where?.id, causes });
    m.event = id;
    addUnrest(e, 13, 'The slave revolt', id);
    if (led) deed(leader, year, `Led the slave revolt in ${name}`, id, 4);
    const free = rng.chance(0.4) ? actions.secede(e, 0.3, 'Secession') : null;
    if (free) {
      if (hasLaws(free)) free.laws = { ...laws, level: { ...laws.level, labor: 2 }, since: { labor: year }, event: { labor: id }, movement: undefined, log: [{ key: 'labor', to: 2, year, event: id }], from: year };
      if (led && ctx.empireSystems.get(free.id)?.has(leader.systemId)) leader.empireId = free.id;
      m.strength = 30;
    } else if (rng.chance(0.35)) {
      enact(ctx, e, laws, 'labor', 1, year, `${law.up[0]} ${name}`, `Unable to reassert control over the insurgent districts, ${force} issued an emancipation decree commuting chattel status to bonded labor across ${e.name}.`, reasons({ text: 'The slave revolt', event: id }));
      laws.movement = undefined;
    } else {
      m.strength = 24;
      if (led) endLife(leader, year, `Killed when ${place} was retaken`);
    }
    return;
  }
  const id = pushEvent(ctx, year, 'politics', `The Suppression of ${m.name} in ${name}`, ctx.phrases.pick('suppressed', [
    `${force} proscribed ${m.name} as a seditious organization, arresting its organizers, legal counsel, and publishers under emergency detention orders.`,
    `Security forces opened fire on a demonstration at ${place}. Official casualty figures from ${e.name} listed nineteen dead, while ${m.name} documented several hundred fatalities and disappearances.`,
    `After ${m.name} submitted a mass reform petition to the capital of ${e.name}, ${force} ordered an audit of the signatories and dismissed participating civil employees.`,
  ]), { empireId: e.id, systemId: where?.id, causes });
  m.event = id;
  m.strength = cut(m.strength * 0.25);
  m.tries = (m.tries ?? 0) + 1;
  addUnrest(e, 6, `The suppression of ${m.name}`, id);
  if (backer) please(e, backer, -11);
  if (foe) please(e, foe, 6);
  if (led) {
    deed(leader, year, `Stood trial for ${m.name}`, id, 2);
    if (rng.chance(0.35)) endLife(leader, year, `Died in a prison of ${name}`);
  }
}

// ---------------------------------------------------------------- who stands where

export interface Stratum { name: string; share: number; note: string }

/** The layers of a society, from the top, worked out from its laws, its wealth, and the work people do. */
export function strataOf(e: Empire): Stratum[] {
  const laws = e.laws, p = e.population;
  if (!laws || !p) return [];
  const gap = clamp(((e.finance?.inequality ?? 0.4) - 0.2) * 2);
  const { labor, ranks, citizenship } = laws.level;
  const bound = labor === 2 ? 0 : clamp((labor === 0 ? 0.16 : 0.24) + gap * 0.12 - (p.education - 0.4) * 0.15 + (p.jobs.extraction + p.jobs.farming) * 0.1, 0.05, 0.42);
  const top = ranks === 2 ? 0 : 0.01 + (1 - gap) * 0.015;
  const holy = e.authority === 'Imperial' || e.ethics.includes('Spiritualist');
  const free = 1 - bound - top;
  const out: Stratum[] = [];
  if (ranks === 0) {
    const war = clamp(p.jobs.military * 1.6, 0.02, 0.15), wise = clamp(p.jobs.research * 0.8, 0.02, 0.14), trade = free * 0.22;
    out.push({ name: holy ? 'Highborn' : 'First caste', share: top, note: 'Hold executive office, title to land, and separate judicial standing' });
    const learned = { name: e.ethics.includes('Spiritualist') ? 'Clerical caste' : 'Learned caste', share: wise, note: 'Keep the records, the schools, and the rites' };
    const arms = { name: 'Warrior caste', share: war, note: 'Staff the armed forces under hereditary service obligations' };
    out.push(...(e.ethics.includes('Militarist') ? [arms, learned] : [learned, arms]));
    out.push({ name: 'Trading caste', share: trade, note: 'May own ships but not land' }, { name: 'Laboring caste', share: Math.max(0.05, free - war - wise - trade), note: 'Farm, dig, and build' });
  } else {
    if (ranks === 1) out.push({ name: e.authority === 'Megacorp' ? 'Shareholders' : e.authority === 'Imperial' ? 'Nobility' : 'Leading families', share: top, note: e.authority === 'Megacorp' ? 'Vote by the shares they hold' : 'Exempt from land taxes and tried in peer courts' });
    const voters = citizenship === 2 ? free : citizenship === 1 ? free * 0.82 : free * clamp(0.38 - gap * 0.2, 0.1, 0.4);
    out.push({ name: 'Citizens', share: voters, note: citizenship === 0 ? 'Own land or ships, and so may vote or petition' : e.authority === 'Democratic' ? 'Vote and hold office' : 'Hold office and own land' });
    if (free - voters > 0.01) out.push({ name: citizenship === 0 ? 'Commoners' : 'Residents', share: free - voters, note: citizenship === 0 ? 'Legally free and taxed, but barred from voting or holding office' : 'Legally free residents without voting rights' });
  }
  if (bound) out.push(labor === 0 ? { name: 'Slaves', share: bound, note: 'Owned by others, in mines, fields, and houses' } : { name: 'Bonded workers', share: bound, note: 'Tied to an estate, a mine, or a debt' });
  return out;
}

export const crimeWord = (c: number) => (c < 0.12 ? 'Rare' : c < 0.22 ? 'Low' : c < 0.34 ? 'Ordinary' : c < 0.48 ? 'High' : 'Out of control');
/** One figure for how free people are, from 0 to 100. */
export const freedomOf = (laws: NationLaws) => Math.round((LAW_KEYS.reduce((n, k) => n + laws.level[k] * (k === 'labor' ? 2 : 1), 0) / 12) * 100);
