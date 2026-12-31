import { PRNG } from './prng';
import type { Company, Empire, Ethic, FactionKind, LawKey, NationFaction, OfficialTrait, Planet, Plot, RulerTrait, StarSystem } from '../types/galaxy';
import { SPECIALTIES } from './specialties';
import { blame, reasons } from './causes';
import { ills } from './finance';
import { chronicleSeries, inAge } from './ages';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation } from './context';
import { FEATURES, POWERS } from './features';
import { currentRuler, rulerHas } from './leaders';
import { plural } from './narrative';
import { landName, personOf, type Province, provincesOf, sentence } from './officials';
import { hashString } from './prng';
import { standOf, stateFaith } from './religion';
import { aggressorSide, openWarsOf } from './warfare';
import { clamp, percent } from './util';
import { housesIn } from './companies';
import { outrage, paperwork, PLOTS } from './diplomacy';
import { guestShare } from './migrants';

/**
 * Parties, sects, and cliques within a nation.
 *
 * Every world leans toward whichever factions speak to its circumstances, and officials join the
 * one that suits their character and the people they govern. A faction that is ignored for long
 * enough costs the nation its stability, and may strike, plot, or take up arms.
 */

interface KindInfo {
  label: string;
  wants: string;
  /** What a government of theirs changes */
  rule: string;
  ethic?: Ethic;
  opposes: FactionKind[];
  first: string[];
  last: string[];
}

export const FACTION_KINDS: Record<FactionKind, KindInfo> = {
  Hawks: {
    label: 'War hawks', wants: 'Military expansion and decisive campaigns', rule: 'More likely to start wars', ethic: 'Militarist', opposes: ['Doves'],
    first: ['Iron', 'Spear', 'Vanguard', 'Red Banner', 'Thunder', 'Bastion'], last: ['League', 'Lodge', 'Legion', 'Front', 'Brotherhood'],
  },
  Doves: {
    label: 'Peace party', wants: 'Diplomatic settlement and lower defense budgets', rule: 'Less likely to start wars', ethic: 'Pacifist', opposes: ['Hawks'],
    first: ['Quiet Harbor', 'White Lantern', 'Still Water', 'Olive', 'Homecoming', 'Open Hand'], last: ['Movement', 'Circle', 'Assembly', 'Society', 'Appeal'],
  },
  Faithful: {
    label: 'The faithful', wants: 'State enforcement of a single official faith', rule: 'Spreads the state faith faster', ethic: 'Spiritualist', opposes: ['Technologists'],
    first: ['Candle', 'Covenant', 'Pilgrim', 'Hallowed', 'Vigil', 'Seventh Bell'], last: ['Synod', 'Fellowship', 'Order', 'Congregation', 'Union'],
  },
  Technologists: {
    label: 'Technologists', wants: 'Research funding, technical schools, and secular policy', rule: 'Faster research', ethic: 'Materialist', opposes: ['Faithful'],
    first: ['Lattice', 'New Reason', 'Meridian', 'Prism', 'Clear Signal', 'Theorem'], last: ['Institute', 'Club', 'Caucus', 'Foundation', 'Society'],
  },
  Populists: {
    label: 'Populists', wants: 'Full employment, wage protection, and broader representation', rule: 'Calms unrest', ethic: 'Egalitarian', opposes: ['Traditionalists'],
    first: ['Commoners', 'Dockside', 'Bread and Air', 'Level', 'Foundry', 'Lower Decks'], last: ['Party', 'Union', 'Congress', 'Rally', 'Movement'],
  },
  Traditionalists: {
    label: 'Traditionalists', wants: 'Social hierarchy, strict border controls, and continuity of rule', rule: 'Keeps officials loyal', ethic: 'Authoritarian', opposes: ['Populists', 'Traders'],
    first: ['Old Hearth', 'Founders', 'High Table', 'Ancestral', 'Laurel', 'First Families'], last: ['League', 'Chamber', 'Party', 'Guard', 'Council'],
  },
  Traders: {
    label: 'Open traders', wants: 'Open borders, low tariffs, and stable trade lanes', rule: 'Better relations with other nations', ethic: 'Xenophile', opposes: ['Traditionalists'],
    first: ['Open Lanes', 'Golden Scale', 'Far Market', 'Free Port', 'Caravan', 'Ledger'], last: ['Guild', 'Compact', 'Exchange', 'Party', 'Alliance'],
  },
  Autonomists: {
    label: 'Autonomists', wants: 'Provincial self-government and lower central levies', rule: 'Gives officials more freedom, which they repay with loyalty', opposes: [],
    first: ['Outer Worlds', 'Home Rule', 'Frontier', 'Free Provinces', 'Rimward', 'Own Skies'], last: ['League', 'Movement', 'Assembly', 'Front', 'Bloc'],
  },
};

export const FACTION_KIND_IDS = Object.keys(FACTION_KINDS) as FactionKind[];

const RULER_SIDE: Partial<Record<RulerTrait, FactionKind>> = {
  Conqueror: 'Hawks', Strategist: 'Hawks', Peacemaker: 'Doves', Zealot: 'Faithful', Scholar: 'Technologists',
  Reformer: 'Populists', Tyrant: 'Traditionalists', Merchant: 'Traders',
};
const OFFICIAL_SIDE: Record<OfficialTrait, Partial<Record<FactionKind, number>>> = {
  Able: { Technologists: 1.8, Traders: 1.6 }, Loyal: {}, Ambitious: { Autonomists: 1.9, Hawks: 1.4 },
  Corrupt: { Traders: 1.7, Traditionalists: 1.5 }, Beloved: { Populists: 2.4, Doves: 1.4 }, Martial: { Hawks: 2.8 },
  Cruel: { Traditionalists: 2.4 }, Devout: { Faithful: 4.5 },
};

/** What a faction thinks of a government that does nothing for it or against it. Nobody founds a party because they are satisfied. */
const BASE = 44;

const unit = (key: string) => (hashString(key) % 1000) / 1000;
/** How far each town differs from what its circumstances suggest. The same every time, so it is worked out once. */
const tempers = new Map<string, number[]>();
function temperOf(p: Planet): number[] {
  let own = tempers.get(p.id);
  if (!own) {
    if (tempers.size > 20_000) tempers.clear();
    tempers.set(p.id, (own = FACTION_KIND_IDS.map((k) => 0.55 + unit(`${p.id}:${k}`) * 0.9)));
  }
  return own;
}
const opposed = (a: FactionKind, b: FactionKind) => FACTION_KINDS[a].opposes.includes(b);

const rulingFaction = (emp: Pick<Empire, 'factions'>) => emp.factions?.find((f) => f.ruling);
export const ruledBy = (emp: Empire, kind: FactionKind) => rulingFaction(emp)?.kind === kind;
const outlawed = (f: NationFaction, year: number) => (f.bannedUntil ?? 0) > year;

/** How strongly one world is drawn to each kind of faction, before asking which of them exist. */
function leanings(emp: Empire, p: Planet, sys: StarSystem, capital: StarSystem | undefined): Record<FactionKind, number> {
  const has = (e: Ethic) => (emp.ethics.includes(e) ? 1 : 0);
  const s = p.society;
  const foreign = 1 - (p.demographics?.[emp.speciesId] ?? 1);
  const far = capital ? Math.min(1, Math.hypot(sys.x - capital.x, sys.y - capital.y) / 450) : 0;
  const poor = Math.max(0, 0.62 - (s?.prosperity ?? 0.5));
  const lean: Record<FactionKind, number> = {
    Hawks: 0.35 + has('Militarist') * 0.9 + (s?.jobs.military ?? 0) * 4,
    Doves: 0.3 + has('Pacifist') * 0.9 + (s?.elders ?? 0.1) * 0.8,
    Faithful: (p.faithId ? 0.35 : 0.05) + has('Spiritualist') * 0.9 + (p.faithId && p.faithId === emp.stateFaithId ? 0.2 : 0),
    Technologists: 0.1 + has('Materialist') * 0.8 + (s?.education ?? 0.4) * 0.4 + (s?.jobs.research ?? 0) * 2.5,
    Populists: 0.3 + has('Egalitarian') * 0.7 + (s?.unemployment ?? 0) * 5 + poor * 2.2,
    Traditionalists: 0.25 + has('Authoritarian') * 0.7 + has('Xenophobe') * 0.6 + (emp.authority === 'Imperial' ? 0.25 : 0),
    Traders: 0.2 + has('Xenophile') * 0.8 + (emp.authority === 'Megacorp' ? 0.6 : 0) + (s?.prosperity ?? 0.5) * 0.4 + sys.stations.length * 0.05,
    Autonomists: sys.id === emp.capitalSystemId ? 0 : far * 0.7 + foreign * 1.6 + (emp.stateFaithId && p.faithId && p.faithId !== emp.stateFaithId ? 0.4 : 0),
  };
  // Local powers speak for a side, and some places put ideas in people's heads
  for (const w of p.character?.powers ?? []) lean[POWERS[w.kind].side] += w.strength * 0.011;
  const side = p.specialty && SPECIALTIES[p.specialty.kind].lean;
  if (side) lean[side] += 0.35;
  for (const id of p.character?.features ?? []) if (FEATURES[id]?.lean) lean[FEATURES[id].lean!] += 0.2;
  // No two towns vote alike
  // Whoever pays the wages of a port has friends in it
  if (sys.stations.some((s) => s.type === 'Starport') && emp.commerce) lean.Traders += Math.min(0.3, emp.commerce * 6);
  const temper = temperOf(p);
  FACTION_KIND_IDS.forEach((k, i) => { lean[k] *= temper[i]; });
  return lean;
}

/** The share of a world behind each faction of its nation. The rest of its people take no side. */
export function worldBacking(emp: Empire, p: Planet, sys: StarSystem, capital: StarSystem | undefined): { faction: NationFaction; share: number }[] {
  if (!emp.factions?.length) return [];
  const lean = leanings(emp, p, sys, capital);
  const pull = emp.factions.map((f) => lean[f.kind] * f.appeal);
  const total = pull.reduce((a, b) => a + b, 0) + 0.9;
  return emp.factions.map((faction, i) => ({ faction, share: pull[i] / total })).sort((a, b) => b.share - a.share);
}

/** The faction an official belongs to, or null for those who keep out of it. Nobody changes sides while their faction lasts. */
export function sideOf(emp: Empire, d: Province['division'], systemById: Map<string, StarSystem>, before?: { name: string; faction?: string }): string | undefined {
  const { name, trait } = d.holder;
  if (!trait || !emp.factions?.length) return undefined;
  if (before?.name === name) return before.faction && emp.factions.some((f) => f.id === before.faction) ? before.faction : undefined;
  if (unit(`${name}:neutral`) < 0.22) return undefined;
  const capital = systemById.get(emp.capitalSystemId);
  const score = new Map<string, number>();
  for (const id of d.systemIds) {
    const sys = systemById.get(id)!;
    for (const p of sys.planets) {
      if (p.colonyEmpireId !== emp.id || p.populationBillions <= 0) continue;
      for (const { faction, share } of worldBacking(emp, p, sys, capital)) score.set(faction.id, (score.get(faction.id) ?? 0) + share * p.populationBillions);
    }
  }
  const drawn = emp.factions.map((f) => ({
    id: f.id,
    n: (score.get(f.id) ?? 0) * (OFFICIAL_SIDE[trait][f.kind] ?? 1) * (trait === 'Loyal' && f.ruling ? 3 : 1) * (0.6 + unit(`${name}:${f.id}`) * 0.8),
  }));
  return drawn.sort((a, b) => b.n - a.n)[0]?.id;
}

/** Who carries a demand for better laws into the capital, and who stands in its way. */
const LAW_SIDES: Record<LawKey, { for: FactionKind[]; against: FactionKind[] }> = {
  labor: { for: ['Populists', 'Faithful'], against: ['Traditionalists', 'Traders'] },
  ranks: { for: ['Populists', 'Technologists'], against: ['Traditionalists'] },
  citizenship: { for: ['Traders', 'Autonomists', 'Populists'], against: ['Traditionalists'] },
  schooling: { for: ['Technologists', 'Populists'], against: ['Traditionalists'] },
  justice: { for: ['Traders', 'Populists', 'Autonomists'], against: ['Hawks', 'Traditionalists'] },
};
/** The balance of a nation's factions on a law, from about -0.6 to 0.6, and the largest one that wants it changed. */
export function sidesOn(emp: Empire, key: LawKey): { weight: number; backer?: NationFaction; foe?: NationFaction } {
  const on = (kinds: FactionKind[]) => (emp.factions ?? []).filter((f) => kinds.includes(f.kind)).sort((a, b) => b.support - a.support);
  const yes = on(LAW_SIDES[key].for), no = on(LAW_SIDES[key].against);
  const sum = (list: NationFaction[]) => list.reduce((n, f) => n + f.support * (f.ruling ? 1.5 : 1), 0);
  return { weight: sum(yes) - sum(no), backer: yes[0], foe: no[0] };
}

/** What membership does to an official's loyalty to the ruler. */
export function partyLoyalty(emp: Empire, faction: string | undefined): number {
  const shift = ruledBy(emp, 'Traditionalists') ? 4 : ruledBy(emp, 'Autonomists') ? 7 : 0;
  const f = emp.factions?.find((x) => x.id === faction);
  return shift + (f ? clamp((f.approval - 50) * 0.36, -17, 12) + (f.ruling ? 6 : 0) : 0);
}

/** How much a faction matters: mostly its followers, partly the offices its members hold. */
function powerOf(f: NationFaction, provinces: Province[]): number {
  const held = provinces.reduce((n, p) => n + (p.faction === f.id ? p.people : 0), 0);
  return f.support * 0.7 + held * 0.3;
}

/** Everything a faction likes and dislikes about the present state of affairs. */
function grievances(ctx: HistoryContext, emp: Empire, f: NationFaction, facts: Facts, year: number): [string, number][] {
  const list: [string, number][] = [];
  const add = (why: string, n: number) => { if (Math.round(n) !== 0) list.push([why, Math.round(n)]); };
  const info = FACTION_KINDS[f.kind];
  const ruling = rulingFaction(emp);
  if (f.ruling) add('Holds power', 18);
  else if (ruling && opposed(f.kind, ruling.kind)) add(`Opponents in power: ${ruling.name}`, -15);
  const waited = year - (f.lastRuled ?? f.since);
  if (!f.ruling && waited >= 75) add(f.lastRuled === undefined ? `Shut out of power for ${waited} years` : `Out of power for ${waited} years`, -Math.min(16, waited / 18));
  if (outlawed(f, year)) add('Outlawed', -30);
  if (info.ethic && emp.ethics.includes(info.ethic)) add('Shares the values of the state', 9);
  else if (info.opposes.some((k) => FACTION_KINDS[k].ethic && emp.ethics.includes(FACTION_KINDS[k].ethic!))) add('Rejects the values of the state', -11);
  if (Math.abs(f.favor) >= 3) add(f.favor > 0 ? 'Remembers recent concessions' : 'Remembers recent insults', f.favor);

  const { wars, losing, winning, exhaustion, foreign, dissent, prosperity, unemployment } = facts;
  // Everyone has a view on the law, and it is seldom the same one
  const law = emp.laws?.level, crime = emp.laws?.crime ?? 0;
  if (emp.laws?.movement && emp.laws.movement.backer === f.name) add(`Its cause is unheard: ${emp.laws.movement.name}`, -4 - emp.laws.movement.strength / 9);
  if (facts.warming > 3 && (f.kind === 'Populists' || f.kind === 'Technologists' || f.kind === 'Traditionalists')) add('Worlds that grow hotter each decade', -Math.min(9, facts.warming * 1.4));
  if (crime > 0.4) add('Crime out of control', -(crime - 0.3) * 30);
  switch (f.kind) {
    case 'Hawks': {
      if (winning) add('A war is being won', 14);
      if (losing) add('A war is being lost', -16);
      if ((emp.talents?.attack ?? 0) >= 0.1) add('A commander worth following', 3);
      if (emp.forces && emp.forces.readiness < 0.65) add('Armies left under strength', -9);
      if (facts.crews > 0.6) add('Crews that other navies fear', 4);
      else if (facts.crews < 0.25) add('Warships with untrained crews', -5);
      if (facts.plot && wars === 0) add(`No answer to ${PLOTS[facts.plot.kind].toLowerCase()} from abroad`, -8);
      if (facts.paper.hostages) add('Hostages held abroad', -4);
      if (facts.paper.disputes && wars === 0) add('A disputed star left to others', -5);
      const quiet = year - facts.lastWar;
      if (wars === 0 && quiet >= 100) add(`No war for ${quiet} years`, -Math.min(20, quiet / 16));
      break;
    }
    case 'Doves':
      if (wars > 0) add(wars > 1 ? `${wars} wars at once` : 'A war is being fought', -13 - wars * 4 - exhaustion / 8);
      else add('Peace', 11);
      if (facts.paper.embassies > 1) add(`${facts.paper.embassies} open embassies`, Math.min(6, facts.paper.embassies * 1.5));
      if (facts.houses.some((c) => c.kind === 'arms')) add(`Arms makers such as ${facts.houses.find((c) => c.kind === 'arms')!.name}`, -5);
      break;
    case 'Faithful':
      if (!emp.stateFaithId) add('No official faith', -14);
      else add(dissent > 0.15 ? 'Other faiths are tolerated' : 'One faith for all', dissent > 0.15 ? -dissent * 34 : 10);
      if (emp.technologies?.some((t) => t.id === 'syntheticMinds')) add('Machines that think', facts.creed.machines > 0 ? 3 : facts.creed.machines < 0 ? -14 : -7);
      if (facts.creed.persons > 0 && law && law.labor < 2) add('Owned people, whom the faith calls equal', -9);
      if (wars > 0 && facts.creed.war < 0) add('A war that the faith condemns', -9);
      if (facts.holyLost) add(`The ${facts.holyLost} is in foreign hands`, -10);
      else if (facts.holyHeld) add(`Keeps the ${facts.holyHeld}`, 7);
      break;
    case 'Technologists':
      add((emp.population?.education ?? 0.5) >= 0.6 ? 'Good schools' : 'Poor schools', clamp(((emp.population?.education ?? 0.5) - 0.6) * 45, -16, 12));
      if (inAge(emp, 'Dark', year)) add('Knowledge is being lost', -22);
      if (inAge(emp, 'Golden', year)) add('A golden age', 12);
      if (rulerHas(emp, 'Zealot')) add('A zealot rules', -10);
      if (law && law.schooling !== 1) add(law.schooling === 2 ? 'Free schools' : 'Schools for the few', law.schooling === 2 ? 5 : -7);
      if (law?.ranks === 0) add('Castes keep talent out', -6);
      break;
    case 'Populists':
      add(prosperity >= 0.6 ? 'Decent living standards' : 'Poor living standards', clamp((prosperity - 0.6) * 75, -22, 12));
      if ((emp.finance?.inequality ?? 0) > 0.45) add('A wide gap between rich and poor', -Math.min(18, (emp.finance!.inequality - 0.42) * 110));
      if ((emp.finance?.tax ?? 0) > 0.32) add('Heavy taxes', -8);
      if (unemployment > 0.06) add('Too few jobs', -Math.min(16, unemployment * 90));
      if (facts.rich > 0.12) add(`${facts.houses[0]?.name ?? 'Companies'} grew rich`, -Math.min(9, facts.rich * 40));
      if (facts.seized) add(`${facts.seized.name} belongs to the people now`, 6);
      if (rulerHas(emp, 'Tyrant')) add('A tyrant rules', -13);
      if (rulerHas(emp, 'Reformer')) add('A reformer rules', 11);
      if (emp.authority === 'Democratic') add('Free elections', 6);
      if (law && law.labor < 2) add(law.labor === 0 ? 'Slavery' : 'Workers bound to their debts', law.labor === 0 ? -11 : -5);
      if (law?.citizenship === 0) add('No voice without property', -7);
      if (law?.justice === 0) add('Arrests without charge', -5);
      break;
    case 'Traditionalists':
      if (foreign > 0.12) add('Too many foreigners', -Math.min(20, foreign * 38));
      else add('Few foreigners', 7);
      if (law) add(law.ranks === 2 ? 'Old ranks abolished' : 'Old ranks respected', law.ranks === 2 ? -6 : law.ranks === 1 ? 3 : 7);
      if (facts.guests > 0.01) add('Foreign quarters in the cities', -Math.min(10, 2 + facts.guests * 90));
      if (law?.citizenship === 2 && foreign > 0.05) add('Citizenship for anyone who asks', -5);
      if (rulerHas(emp, 'Reformer')) add('A reformer rules', -11);
      if (rulerHas(emp, 'Inept')) add('An inept ruler shames the state', -9);
      if (inAge(emp, 'Dark', year)) add('Standards have collapsed', -9);
      break;
    case 'Traders':
      if (emp.allies.length) add(plural(emp.allies.length, 'ally', 'allies'), Math.min(12, emp.allies.length * 4));
      if (emp.rivals.length) add('Hostile neighbors', -Math.min(14, emp.rivals.length * 4));
      if (wars > 0) add('War closes markets', -10);
      if (emp.raided) add('Pirates raid the lanes', -8);
      if (facts.houses.length) add(plural(facts.houses.length, 'trading house'), Math.min(8, facts.houses.length * 3));
      if (facts.paper.pacts) add(plural(facts.paper.pacts, 'pact'), Math.min(7, facts.paper.pacts * 2));
      if (facts.seized) add(`The seizure of ${facts.seized.name}`, -13);
      if (law && law.justice !== 1) add(law.justice === 2 ? 'Courts that enforce contracts' : 'Judges who answer to the ruler', law.justice === 2 ? 5 : -6);
      if (emp.finance?.shutOutUntil) add('Foreign credit markets shut after default', -9);
      if (emp.economy?.fiscalHealth === 'Surplus') add('Full treasury', 6);
      if (emp.economy?.fiscalHealth === 'Deficit') add('Empty treasury', -10);
      break;
    case 'Autonomists':
      {
        const far = emp.finance?.selfRule ?? facts.size / 300;
        add(far >= 0.12 ? 'Orders take too long to arrive' : 'Ruled from the capital', -Math.min(22, 4 + far * 45));
      }
      if (emp.authority === 'Democratic') add('Provinces have a voice', 9);
      if (law?.justice === 1) add('Districts keep their own law', 5);
      if (emp.speech?.ban) add('A language banned', -9);
      if (emp.authority === 'Imperial' || emp.authority === 'Dictatorial') add('Orders come from the throne', -7);
      if (foreign > 0.2) add('Governed by another species', -foreign * 16);
      break;
  }
  if (emp.economy && emp.economy.net.food < 0) add('Hunger', -8);
  return list.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

interface Facts {
  size: number; wars: number; winning: boolean; losing: boolean; exhaustion: number; lastWar: number;
  foreign: number; dissent: number; prosperity: number; unemployment: number;
  /** How far industry has warmed its worlds, in degrees, by where people live */
  warming: number;
  /** Newcomers from other nations, companies, and what foreign powers have been caught at */
  guests: number; houses: Company[]; rich: number; plot?: Plot; paper: ReturnType<typeof paperwork>; crews: number; seized?: Company;
  /** What the state creed teaches, and the holy worlds it cares about */
  creed: { persons: number; war: number; machines: number }; holyLost?: string; holyHeld?: string;
}

function nameFaction(ctx: HistoryContext, emp: Empire, kind: FactionKind): string {
  const info = FACTION_KINDS[kind];
  const taken = new Set(emp.factions?.map((f) => f.name));
  for (let i = 0; i < 6; i++) {
    const name = `${ctx.rng.pick(info.first)} ${ctx.rng.pick(info.last)}`;
    if (!taken.has(name)) return name;
  }
  return `New ${ctx.rng.pick(info.first)} ${ctx.rng.pick(info.last)}`;
}

/** Counts followers, starts and ends factions, and settles what each thinks of the government. */
function takeStock(ctx: HistoryContext, emp: Empire, year: number) {
  const { rng } = ctx;
  const capital = ctx.systemById.get(emp.capitalSystemId);
  const owned = ctx.empireSystems.get(emp.id)!;
  const appealOf = new Map(emp.factions?.map((f) => [f.kind, f.appeal]));
  const present = new Set(emp.factions?.map((f) => f.kind));
  const backers = new Map<FactionKind, number>();
  const interest = new Map<FactionKind, number>();
  let people = 0, foreign = 0, dissent = 0, warmth = 0;
  for (const id of owned) {
    const sys = ctx.systemById.get(id)!;
    for (const p of sys.planets) {
      const n = p.populationBillions;
      if (p.colonyEmpireId !== emp.id || n <= 0) continue;
      people += n;
      warmth += n * (p.climate?.warming ?? 0);
      foreign += n * (1 - (p.demographics?.[emp.speciesId] ?? 1));
      if (emp.stateFaithId && p.faithId !== emp.stateFaithId) dissent += n;
      const lean = leanings(emp, p, sys, capital);
      let all = 0, real = 0.9;
      for (const k of FACTION_KIND_IDS) {
        all += lean[k];
        if (present.has(k)) real += lean[k] * appealOf.get(k)!;
      }
      for (const k of FACTION_KIND_IDS) {
        interest.set(k, (interest.get(k) ?? 0) + (lean[k] / all) * n);
        if (present.has(k)) backers.set(k, (backers.get(k) ?? 0) + ((lean[k] * appealOf.get(k)!) / real) * n);
      }
    }
  }
  if (people <= 0) return void (emp.factions = undefined);

  const open = openWarsOf(ctx, emp.id), houses = housesIn(ctx, emp.id);
  const side = open.map((w) => ({ score: aggressorSide(w).includes(emp.id) ? w.score : -w.score, worn: aggressorSide(w).includes(emp.id) ? w.aggressorExhaustion : w.defenderExhaustion }));
  const creed = stateFaith(ctx, emp), sites = creed ? ctx.habitablePlanets.filter(({ planet: p }) => p.holy?.faithIds.includes(creed.id)) : [];
  const facts: Facts = {
    creed: { persons: standOf(creed, 'persons'), war: standOf(creed, 'war'), machines: standOf(creed, 'machines') },
    holyHeld: sites.find(({ planet: p }) => p.colonyEmpireId === emp.id)?.planet.holy!.name,
    holyLost: sites.find(({ planet: p }) => p.colonyEmpireId && emp.rivals.includes(p.colonyEmpireId))?.planet.holy!.name,
    size: owned.size, wars: open.length, winning: side.some((s) => s.score >= 12), losing: side.some((s) => s.score <= -12), exhaustion: Math.max(0, ...side.map((s) => s.worn)),
    lastWar: ctx.wars.reduce((y, w) => (aggressorSide(w).includes(emp.id) || w.defenderId === emp.id ? Math.max(y, w.endYear ?? year) : y), emp.foundedYear),
    guests: guestShare(ctx, emp), houses, rich: houses.reduce((n, c) => n + c.worth, 0) / Math.max(1, emp.finance?.gdp ?? 1), plot: outrage(ctx, emp, year), paper: paperwork(ctx, emp.id), crews: emp.crews ?? 0.4,
    seized: ctx.companies.find((c) => c.hostId === emp.id && c.how === 'seized' && year - c.until! <= 75),
    foreign: foreign / people, warming: warmth / people, dissent: dissent / people, prosperity: emp.population?.prosperity ?? 0.5, unemployment: emp.population?.unemployment ?? 0,
  };

  let list = (emp.factions ?? []).map((f): NationFaction => {
    const mood = grievances(ctx, emp, f, facts, year);
    const aim = clamp(BASE + mood.reduce((n, [, x]) => n + x, 0), 0, 100);
    const banned = outlawed(f, year);
    return {
      ...f,
      support: Math.round(((backers.get(f.kind) ?? 0) / people) * 1000) / 1000,
      approval: Math.round(f.approval + (aim - f.approval) * 0.55),
      mood: mood.slice(0, 5),
      favor: Math.round(f.favor * 0.75 * 10) / 10,
      // Movements swell and tire. A ban thins the ranks, and being in power disappoints
      appeal: Math.round(clamp(f.appeal * rng.range(0.88, 1.14) * (banned ? 0.88 : f.ruling ? 0.965 : 1.012), 0.3, 2.2) * 100) / 100,
      bannedUntil: banned ? f.bannedUntil : undefined,
    };
  });
  list = list.filter((f) => f.ruling || f.support >= 0.04 || rng.chance(0.6));
  emp.factions = list;

  const want = clamp(2 + Math.floor(owned.size / 14), 2, 5);
  const next = FACTION_KIND_IDS.filter((k) => !list.some((f) => f.kind === k))
    .map((value) => ({ value, weight: (interest.get(value)! / people) ** 2 }))
    .filter((x) => x.weight > 0.004);
  const founding = list.length === 0;
  while (next.length > 0 && emp.factions.length < want && (founding || emp.factions.length < 2 || rng.chance(0.25))) {
    const kind = rng.pickWeighted(next);
    next.splice(next.findIndex((x) => x.value === kind), 1);
    const fresh: NationFaction = {
      id: `${emp.id}-f${emp.factionCount ?? 0}`, kind, name: nameFaction(ctx, emp, kind), since: year,
      support: Math.round((interest.get(kind)! / people) * 700) / 1000, approval: 50, mood: [], appeal: founding ? 1 : 0.8, favor: 0,
    };
    emp.factionCount = (emp.factionCount ?? 0) + 1;
    emp.factions = [...emp.factions, fresh];
  }
}

const setFaction = (emp: Empire, id: string, change: Partial<NationFaction>) => {
  emp.factions = emp.factions!.map((f) => (f.id === id ? { ...f, ...change } : f));
};
export const please = (emp: Empire, f: NationFaction, by: number) =>
  setFaction(emp, f.id, { favor: clamp(f.favor + by, -30, 34), approval: clamp(f.approval + by * 0.6, 0, 100) });

/** Every ruler owes the post to somebody. */
function seatRuler(ctx: HistoryContext, emp: Empire, year: number, rng = ctx.rng) {
  const ruler = currentRuler(emp);
  if (!ruler || !emp.factions?.length || (ruler.faction && rulingFaction(emp))) return;
  const before = rulingFaction(emp);
  const legal = emp.factions.filter((f) => !outlawed(f, year));
  const pool = legal.length > 0 ? legal : emp.factions;
  const kinds = ruler.traits.map((t) => RULER_SIDE[t]);
  const elected = emp.authority === 'Democratic' || emp.authority === 'Oligarchic' || emp.authority === 'Megacorp';
  const winner = pool.find((f) => f.id === emp.plotters) ?? pool.find((f) => f.kind === kinds[0]) ?? rng.pickWeighted(
    pool.map((value) => ({ value, weight: 0.02 + value.support ** (elected ? 2 : 1) * (kinds.includes(value.kind) ? 3 : 1) * (value.ruling ? 1.3 : 1) }))
  );
  emp.plotters = undefined;
  ruler.faction = winner.name;
  emp.factions = emp.factions.map((f) => ({ ...f, ruling: f.id === winner.id || undefined, lastRuled: f.id === winner.id || f.ruling ? year : f.lastRuled, bannedUntil: f.id === winner.id ? undefined : f.bannedUntil }));
  if (!before || before.id === winner.id || !opposed(before.kind, winner.kind)) return;
  // Losing to an opponent hurts; losing to anyone else is politics
  please(emp, before, -10);
  const who = `${ruler.title} ${ruler.name}`;
  chronicleSeries(ctx, year, emp, {
    kind: 'government', category: 'politics', systemId: emp.capitalSystemId, causes: reasons({ text: `${percent(winner.support)} of the people behind the ${winner.name}` }, before.lastRuled !== undefined && { text: `The record of the ${before.name} in office` }, ills(emp, 2)),
    once: () => [`Rise of the ${winner.name} in ${emp.name}`, ctx.phrases.pick('new-government', [
      `${who} formed a government backed by the ${winner.name}, dismissing senior ministers of the ${before.name} within twenty-four hours.`,
      `After years of unchallenged rule by the ${before.name}, ${who} brought the ${winner.name} to power and moved immediately to repeal its predecessor's flagship statutes.`,
      `Backed by ${who}, the ${winner.name} took control of the cabinet on a platform of ${FACTION_KINDS[winner.kind].wants.toLowerCase()}, pushing the ${before.name} into formal opposition.`,
    ])],
    many: (n, since) => [`Age of Party Strife in ${emp.name}`, ctx.phrases.pick('new-governments', [
      `Control of ${emp.name} swung between rival blocs ${n} times between Year ${since} and Year ${year}, with each incoming administration reversing the decrees of the last. By Year ${year}, the ${winner.name} held office under ${who}.`,
      `${n} successive governments in ${Math.max(25, year - since)} years purged the ministries of their rivals. By Year ${year}, the ${winner.name} held the capital and the ${before.name} was forced into opposition.`,
    ])],
  });
}

/** The strongest faction with a serious complaint, and how dangerous it is from 0 to 1. */
export function malcontents(ctx: HistoryContext, emp: Empire): { faction: NationFaction; power: number; anger: number; provinces: Province[] } | null {
  const provinces = ctx.provinces.get(emp.id) ?? [];
  const [worst] = (emp.factions ?? [])
    .filter((f) => !f.ruling && f.approval < 34)
    .map((faction) => ({ faction, power: powerOf(faction, provinces), anger: (40 - faction.approval) / 40 }))
    .sort((a, b) => b.power * b.anger - a.power * a.anger);
  return worst ? { ...worst, provinces: provincesOf(ctx, emp).filter((p) => p.faction === worst.faction.id) } : null;
}

/** The nation moves toward what a faction believes. Returns what was given up, if anything had to be. */
export function adoptValues(emp: Empire, kind: FactionKind): string {
  const { ethic, opposes } = FACTION_KINDS[kind];
  if (!ethic || emp.ethics.includes(ethic)) return '';
  const contrary = new Set<Ethic>(opposes.flatMap((k) => FACTION_KINDS[k].ethic ?? []));
  if (ethic === 'Xenophile') contrary.add('Xenophobe');
  // Traders dislike the old order, but only its fear of strangers rules theirs out
  if (kind === 'Traders') contrary.delete('Authoritarian');
  const old = emp.ethics.find((e) => contrary.has(e));
  if (!old) return '';
  emp.ethics = emp.ethics.map((e) => (e === old ? ethic : e));
  return ` ${emp.name} formally abandoned its ${old.toLowerCase()} doctrine in favor of ${ethic.toLowerCase()} state policy.`;
}

/** An unhappy faction makes its move, and the government answers. */
function confront(ctx: HistoryContext, actions: EpochActions, emp: Empire, year: number) {
  const { rng } = ctx;
  const foe = malcontents(ctx, emp);
  if (!foe || foe.power < 0.1) return;
  const { faction: f, power, anger } = foe;
  const at = { category: 'politics' as const, systemId: emp.capitalSystemId };
  const size = ctx.empireSystems.get(emp.id)?.size ?? 0;
  const ruler = currentRuler(emp);
  const who = ruler ? `${ruler.title} ${ruler.name}` : 'the government';

  // Members who hold land can do more than shout
  const lead = foe.provinces.filter((p) => p.loyalty! < 45).sort((a, b) => a.loyalty! - b.loyalty!)[0];
  const crowded = ctx.empires.filter(isNation).length >= ctx.maxNativeEmpires + 5;
  if (lead && size >= 10 && !crowded && f.approval < 24 && rng.chance(0.033 + power * anger * 0.17)) {
    const rebel = actions.secede(emp, 0.42, 'Civil War', lead);
    if (rebel) {
      adoptValues(rebel, f.kind);
      rebel.factions = [{ ...f, id: `${rebel.id}-f0`, since: year, support: 0.4, approval: 78, favor: 20, mood: [], ruling: true, bannedUntil: undefined }];
      rebel.factionCount = 1;
      const chief = currentRuler(rebel);
      if (chief) chief.faction = f.name;
      // The movement at home loses its strongholds and its good name
      setFaction(emp, f.id, { appeal: Math.max(0.3, f.appeal * 0.55), favor: 0 });
      let i = ctx.events.length - 1;
      while (i >= 0 && !(ctx.events[i].empireId === rebel.id && ctx.events[i].category === 'schism')) i--;
      if (i >= 0) {
        const why = f.mood.find(([, n]) => n < 0)?.[0];
        ctx.events[i] = { ...ctx.events[i], description: `${ctx.events[i].description} The rising was organized by the ${f.name} after prolonged conflict with ${emp.name}${why ? ` (${why.charAt(0).toLowerCase()}${why.slice(1)})` : ''}.` };
      }
      return;
    }
  }

  if (outlawed(f, year) || !rng.chance(0.1 + power * anger * 0.5)) return;
  const wants = FACTION_KINDS[f.kind].wants.toLowerCase();
  const yields = (rulerHas(emp, 'Reformer') ? 0.35 : 0) + (rulerHas(emp, 'Tyrant') ? -0.35 : 0) +
    ({ Democratic: 0.55, Oligarchic: 0.42, Megacorp: 0.45, Imperial: 0.28, Dictatorial: 0.2, Gestalt: 0 }[emp.authority ?? 'Oligarchic']);
  if (rng.chance(yields)) {
    const changed = rng.chance(0.45) ? adoptValues(emp, f.kind) : '';
    // What the street has been asking for becomes the price of quiet
    const cause = emp.laws?.movement;
    if (cause && cause.backer === f.name) emp.laws = { ...emp.laws!, movement: { ...cause, strength: Math.min(100, cause.strength + 30) } };
    please(emp, f, 30);
    const boss = rulingFaction(emp);
    if (boss) please(emp, boss, -12);
    chronicleSeries(ctx, year, emp, {
      kind: 'concession', ...at, causes: ills(emp),
      once: () => [`Concessions to the ${f.name}`, ctx.phrases.pick('concession', [
        `Mass demonstrations organized by the ${f.name} paralyzed the capital of ${emp.name} until ${who} opened negotiations, conceding key demands on ${wants}.${changed}`,
        `Despite prior pledges not to negotiate, ${who} met with delegates of the ${f.name} for six days of closed talks and enacted most of their platform.${changed}`,
        `Under sustained pressure from the ${f.name}, ${who} yielded first on municipal appointments and then on major policy statutes.${changed}`,
        `When ${who} offered the ${f.name} three cabinet posts in ${emp.name}, its delegates demanded five; facing a general shutdown in the capital, the government complied.${changed}`,
      ])],
      many: (n, since) => [`Years of Concession in ${emp.name}`, `Between Year ${since} and Year ${year}, ${emp.name} made major policy concessions to restive factions ${n} times to avert paralysis, most recently to the ${f.name}.${changed}`],
    });
    return;
  }

  please(emp, f, -12);
  const harsh = emp.authority === 'Imperial' || emp.authority === 'Dictatorial' || rulerHas(emp, 'Tyrant');
  if (harsh && rng.chance(0.6)) {
    setFaction(emp, f.id, { bannedUntil: year + rng.int(3, 7) * 25 });
    addUnrest(emp, 4 + power * 14, `The ban on the ${f.name}`);
    const ally = foe.provinces[0];
    chronicleSeries(ctx, year, emp, {
      kind: 'ban', ...at, causes: ills(emp),
      once: () => [`Outlawing of the ${f.name}`, ctx.phrases.pick('ban', [
        `${sentence(who)} proscribed the ${f.name} as a seditious organization in ${emp.name}, sealing its offices overnight and driving its organizers underground.`,
        `After the ${f.name} pressed demands for ${wants}, ${who} suspended its charter and ordered the arrest of its steering committee.`,
        `${emp.name} criminalized membership in the ${f.name} and seized its assets; security audits subsequently removed two senior appellate judges named on its rolls.`,
      ]) + (ally ? ` ${sentence(personOf(ally.division))} of ${landName(ally.division)} belonged to it, and was watched from then on.` : '')],
      many: (n, since) => [`Purges in ${emp.name}`, `From Year ${since} to Year ${year}, ${emp.name} outlawed opposition factions ${n} times. The ${f.name} was the latest to be banned, though underground networks persisted across the provinces.`],
    });
    return;
  }
  // Paralysis is felt in the accounts of the same season
  emp.strikeYear = year;
  const causes = ills(emp);
  addUnrest(emp, 3 + power * 16, `Strikes by the ${f.name}`);
  const id = chronicleSeries(ctx, year, emp, {
    kind: 'strike', ...at, causes,
    once: () => [ctx.phrases.pick('strike-title', [`General Strike in ${emp.name}`, `March of the ${f.name} in ${emp.name}`]), ctx.phrases.pick('strike', [
      `The ${f.name} called a coordinated walkout that halted docks, refineries, and shipyards across ${emp.name}. ${sentence(who)} declined to meet its strike committee.`,
      `For an entire fiscal quarter, freight and administrative operations across ${emp.name} stalled under pressure from the ${f.name}, which demanded ${wants} and settled only for formal legislative pledges.`,
      `Delegations from the ${f.name} converged on the capital of ${emp.name} from three outer provinces, staging week-long blockades outside government ministries while ${who} refused comment.`,
      `Provincial tax receipts collapsed across ${emp.name} wherever the ${f.name} held local councils, leaving the treasury in shortfall as ${who} ordered an audit of local collectors.`,
    ])],
    many: (n, since) => [`Years of Protest in ${emp.name}`, `${emp.name} experienced ${n} major strikes and coordinated protests between Year ${since} and Year ${year}, most recently led by the ${f.name} over ${wants}.`],
  });
  blame(emp, `Strikes by the ${f.name}`, 0, id);
}

/** Factions that all agree on nothing except the danger of going on like this. */
function reconcile(ctx: HistoryContext, emp: Empire, year: number) {
  if ((emp.factionStrain ?? 0) < 12 || rulerHas(emp, 'Tyrant') || !ctx.rng.chance(rulerHas(emp, 'Reformer') ? 0.12 : 0.035)) return;
  const names = [...emp.factions!].sort((a, b) => b.support - a.support).slice(0, 2).map((f) => `the ${f.name}`);
  for (const f of emp.factions!) please(emp, f, 20);
  const was = ills(emp);
  addUnrest(emp, -10);
  chronicleSeries(ctx, year, emp, {
    kind: 'compact', category: 'politics', systemId: emp.capitalSystemId, causes: reasons({ text: 'Fear of what would happen without one' }, was),
    once: () => [`The Great Compact of ${emp.name}`, ctx.phrases.pick('compact', [
      `${sentence(names.join(' and '))} ratified a power-sharing charter for the first time in decades, establishing formal cabinet quotas and cooling tensions across ${emp.name}.`,
      `Faction leaders across ${emp.name} held a month-long closed constitutional conference, emerging with a binding compromise on budgets and provincial representation.`,
      `With provincial militias mobilizing across ${emp.name}, ${names.join(' and ')} signed a binding parliamentary pact setting procedural limits on future disputes.`,
    ])],
    many: (n) => [`The Compacts of ${emp.name}`, `By Year ${year}, the rival factions of ${emp.name} had ratified ${n} successive power-sharing compacts, with ${names.join(' and ')} committing to the latest terms amid lingering distrust.`],
  });
}

/** Points of stability lost to discontent, more when a nation is split into opposing camps. */
export function strainOf(emp: Empire, provinces: Province[]): number {
  let strain = 0;
  const list = emp.factions ?? [];
  for (const f of list) {
    const gap = (50 - f.approval) / 50;
    strain += powerOf(f, provinces) * (gap > 0 ? gap * 120 : gap * 7);
    for (const o of list) if (o.id > f.id && opposed(f.kind, o.kind)) strain += Math.min(f.support, o.support) * 16;
  }
  return Math.round(clamp(strain, 0, 40) * 10) / 10;
}

/** The politics of every nation for the epoch ending in `year`. */
export function stepFactions(ctx: HistoryContext, actions: EpochActions, year: number) {
  for (const emp of [...ctx.empires]) {
    // One mind has nobody to disagree with, and a nation of a single system can hold its arguments in person
    if (!isNation(emp) || emp.authority === 'Gestalt' || (ctx.empireSystems.get(emp.id)?.size ?? 0) < 3) {
      emp.factions = undefined;
      emp.factionStrain = undefined;
      continue;
    }
    // Judge the government of the day, then let new nations form their first one
    seatRuler(ctx, emp, year);
    takeStock(ctx, emp, year);
    if (!emp.factions?.length) continue;
    seatRuler(ctx, emp, year);
    confront(ctx, actions, emp, year);
    reconcile(ctx, emp, year);
    if (ruledBy(emp, 'Populists')) addUnrest(emp, -1.5);
    emp.factionStrain = strainOf(emp, ctx.provinces.get(emp.id) ?? []);
    addUnrest(emp, emp.factionStrain * 0.12, 'Factions at odds');
  }
}

/** Nations founded during this epoch have a government at once, like their first ruler. */
export function seatFirstParties(ctx: HistoryContext, year: number) {
  const rng = new PRNG(`${ctx.config.seed}:parties:${year}`);
  for (const emp of ctx.empires) if (isNation(emp) && emp.factions?.length && !rulingFaction(emp)) seatRuler(ctx, emp, year, rng);
}

/** How much more a kind of ruler is wanted when a strong faction stands behind it. */
export function factionVoice(emp: Empire, trait: RulerTrait): number {
  const f = emp.factions?.find((x) => x.kind === RULER_SIDE[trait]);
  return f ? 1 + f.support * 5 : 1;
}
