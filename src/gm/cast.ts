import { shipOfLeader } from '../sim/navy';
import { administrationOf } from '../sim/administration';
import { whereIs } from '../sim/armies';
import { FACTION_KINDS } from '../sim/factions';
import { noteText, personNote, rulerNote, type NameNote } from '../sim/etymology';
import { POWERS } from '../sim/features';
import { currentRuler } from '../sim/leaders';
import { ROLES } from '../sim/figures';
import { houseTitle } from '../sim/dynasties';
import { the } from '../sim/religion';
import { shortNationName } from '../sim/narrative';
import { DISLOYAL } from '../sim/officials';
import { hashString, PRNG } from '../sim/prng';
import type { Empire, GalaxyData, LocalPower, NameSource, Persona, Planet } from '../types/galaxy';

/** The people of the map as characters: who they are comes from history, what they hide from their situation. */

export interface Person {
  key: string;
  name: string;
  /** "Duke of the Sarun Reach" */
  role: string;
  kind: 'ruler' | 'official' | 'power' | 'figure';
  empireId: string | null;
  systemId: string;
  /** Known facts that shape them, readable as they stand */
  facts: string[];
  loyalty?: number;
  trait?: string;
  /** The language their name comes from */
  nameIn?: NameSource;
  /** Portrait of a ruler, whose family is on record */
  rulerId?: string;
  figureId?: string;
  power?: LocalPower;
  planet?: Planet;
}

const meant = (n: NameNote | undefined) => (n ? [`Name: ${noteText(n)}`] : []);
const cache = new WeakMap<GalaxyData, Person[]>();

export function peopleOf(g: GalaxyData): Person[] {
  const made = cache.get(g);
  if (made) return made;
  const people: Person[] = [];
  const nation = new Map(g.empires.map((e) => [e.id, e]));
  const known = new Set(g.systems.map((s) => s.id));
  for (const e of g.empires) {
    if (e.status === 'Extinct' || e.crisisId) continue;
    const r = currentRuler(e);
    if (r && known.has(e.capitalSystemId)) {
      people.push({
        key: `ruler:${r.id}`, name: r.name, role: `${r.title} of ${e.name}`, kind: 'ruler', empireId: e.id, systemId: e.capitalSystemId, trait: r.traits[0], rulerId: r.id,
        facts: [...meant(rulerNote(g, e, r)), `In power since Year ${r.accededYear}`, ...(r.house ? [`House ${r.house.replace(/^House /, '')}`] : []), ...(r.formerOffice ? [`Rose from ${r.formerOffice}`] : []), ...(r.faction ? [`Backed by ${r.faction}`] : [])],
      });
    }
    if (!e.officials) continue;
    for (const d of administrationOf(g, e.id)?.divisions ?? []) {
      if (!d.holder.name || d.holder.crown || !known.has(d.seatId)) continue;
      const office = d.id.split('/').slice(1).join('/');
      const post = e.officials[office];
      const ties = (e.ties ?? []).filter((t) => t.offices.includes(office)).map((t) => {
        const other = t.names[t.offices[0] === office ? 1 : 0];
        return t.kind === 'Rival' ? `Rival of ${other}` : t.kind === 'Kin' ? `Related to ${other}` : `Friend of ${other}`;
      });
      const side = e.factions?.find((f) => f.id === post?.faction);
      people.push({
        key: `office:${d.id}:${d.holder.name}`, name: d.holder.name, role: `${d.holder.title} of ${/ of /.test(d.name) ? `the ${d.name}` : d.name}`, kind: 'official', empireId: e.id, systemId: d.seatId,
        trait: d.holder.trait, nameIn: d.holder.nameIn, loyalty: post?.loyalty,
        facts: [...meant(personNote(g, d.holder.name, d.holder.nameIn, d.holder.familyIn)), `Serves ${e.name}`, ...(side ? [`Member of ${side.name}`] : []), ...ties],
      });
    }
  }
  for (const s of g.systems) for (const p of s.planets) for (const w of p.character?.powers ?? []) {
    if (!(p.populationBillions > 0)) continue;
    people.push({
      key: `power:${p.id}:${w.kind}`, name: w.chief, role: `Leads ${w.name} on ${p.name}`, kind: 'power', empireId: p.colonyEmpireId, systemId: s.id, power: w, planet: p, trait: w.kind,
      facts: [POWERS[w.kind].label, w.strength >= 75 ? `Controls ${p.name} in practice` : w.strength >= 45 ? 'Major local power' : 'Small local faction', ...(p.colonyEmpireId ? [`Subject to ${nation.get(p.colonyEmpireId)?.name}`] : [])],
    });
  }
  for (const f of g.figures ?? []) {
    const e = nation.get(f.empireId), home = g.systems.find((s) => s.id === f.systemId);
    if (f.died !== null || f.until <= g.currentYear || !home || !e || e.status === 'Extinct') continue;
    const captor = g.wars?.find((w) => w.id === f.captive), faith = g.faiths?.find((x) => x.id === f.faithId), house = g.houses?.find((h) => h.id === f.kin?.houseId), led = g.armies?.find((a) => a.leaderId === f.id), aboard = shipOfLeader(g, f.id);
    people.push({
      key: `figure:${f.id}`, name: f.name, role: `${ROLES[f.role].label} from ${home.name}`, kind: 'figure', empireId: e.id, systemId: f.systemId, trait: f.role, figureId: f.id,
      facts: [
        ...meant(personNote(g, f.name, f.nameIn ?? f.speciesId)), f.trait, `Aged ${g.currentYear - f.born}`, ...(house ? [`Member of ${houseTitle(house)}`] : []), ...(faith ? [`Teaches ${the(faith)}`] : []), ...(aboard?.fleet ? [`Commands the ${aboard.fleet.name.replace(/^The /, '')}${aboard.ship ? ` from the ${aboard.ship.name}` : ''}`] : []), ...(led ? [`Leads the ${led.name}, ${whereIs(g, led)}`] : []),
        ...(captor ? [`Prisoner of ${captor.name.replace(/^The /, 'the ')}`] : []), ...f.deeds.slice(-2).map((d) => `${d.text} (Year ${d.year})`),
      ],
    });
  }
  cache.set(g, people);
  return people;
}

const MANNERS = [
  'Always sits facing the exit with a holdout pistol within reach', 'Checks a battered slate for market prices mid-conversation', 'Speaks in clipped naval shorthand and expects brief answers', 'Refuses to meet without a signal jammer running on the table',
  'Keeps a detailed ledger of favors and unpaid debts', 'Chain-smokes cheap synthetic cigarettes through meetings', 'Wears an outdated service jacket with the rank insignia stripped off', 'Carries a worn radiation dosimeter clipped to their collar',
  'Polite while negotiating, blunt the moment terms are rejected', 'Dictates notes into an encrypted recorder after every meeting', 'Inspects airlock seals and security cameras on entering any room', 'Pays dockhands and couriers generously to stay informed',
  'Verifies credentials with a direct call to the port authority', 'Works on stim-patches and has a persistent low-g tremor', 'Quotes salvage law and shipping charters to win arguments', 'Never travels without two armed contractors waiting outside',
  'Taps a scarred prosthetic knuckle against the table when impatient', 'Deals only in physical bearer chits or untraceable hard currency', 'Keeps a spare breather mask and vacuum suit stashed near their desk', 'Agrees to demands in public while delaying every signature in private',
];

const GOALS: Record<string, string[]> = {
  Conqueror: ['Launch another border campaign to secure strategic shipyards', 'Retake the border systems lost under previous leadership'],
  Peacemaker: ['Secure a binding border treaty that survives the next election', 'Cut naval appropriations before the admiralty dominates the government'],
  Reformer: ['Strip the old noble houses of their tax exemptions and monopolies', 'Pass an anti-corruption statute that applies to senior ministers'],
  Tyrant: ['Compile a complete list of political opponents and purge them', 'Centralize all fleet and police commands under personal authority'],
  Scholar: ['Translate the precursor telemetry logs from the outer ruins', 'Publish a definitive survey of the frontier before funding is cut'],
  Builder: ['Complete an orbital ringyard that anchors regional trade', 'Establish a permanent pressurized colony on a hostile frontier world'],
  Zealot: ['Enforce uniform religious law across every colony world', 'Place every major shrine and pilgrimage route under church guard'],
  Merchant: ['Control the jump-lane fueling depots and transit tariffs', 'Pay off an off-book consortium loan before the debt is called in'],
  Strategist: ['Position forward supply depots before hostilities break out', 'Replace politically appointed admirals with combat-tested officers'],
  Inept: ['Hold onto office until pension eligibility kicks in', 'Keep budget shortfalls out of the quarterly audit'],
  Able: ['Earn promotion to a sector-level administrative post', 'Finish the infrastructure upgrades currently stalled in committee'],
  Loyal: ['Expose the officers leaking fleet patrol schedules to foreign agents', 'Leave the office solvent and free of scandal'],
  Ambitious: ['Secure succession to the highest office in the state', 'Buy, blackmail, or outmaneuver every rival for cabinet rank'],
  Corrupt: ['Move embezzled port tariffs offshore before the auditors arrive', 'Divert a high-value military supply shipment onto the black market'],
  Beloved: ['Keep the local sector out of the coming border mobilization', 'Negotiate amnesty to bring political exiles back home'],
  Martial: ['Transfer out of desk duty to a frontline battlecruiser command', 'Stockpile heavy weapons along the frontier despite central orders'],
  Cruel: ['Track down the underground press distributing anti-regime leaflets', 'Make an example of dockside agitators to discourage future strikes'],
  Devout: ['Fund a fortified mission station on the outer frontier', 'Remove secular officials from the ruling council'],
  crime: ['Launder syndicate capital into legitimate orbital freight lines', 'Take control of the starport customs and cargo inspection bays'],
  union: ['Organize a sector-wide dockworker strike to force safety reforms', 'Force the release of union stewards arrested during the last walkout'],
  cult: ['Prepare the congregation for an expected orbital signal event', 'Recruit a senior port official or fleet officer into the inner circle'],
  house: ['Reclaim ancestral mining concessions seized generations ago', 'Broker a dynastic merger to consolidate orbital shipping rights'],
  natives: ['Shut down strip-mining operations encroaching on protected lands', 'Force the colonial governor to recognize local territorial sovereignty'],
  guild: ['Corner the regional market in reactor fuel before conflict erupts', 'Drive a rival shipping house into bankruptcy through price wars'],
  militia: ['Acquire surplus patrol gunboats and anti-orbital launchers', 'Win formal recognition as the planetary defense force'],
  scholars: ['Obtain excavation permits for a restricted precursor vault', 'Leak suppressed geological survey data sealed by the ministry'],
  hermits: ['Maintain a sealed archive entrusted to the order decades ago', 'Keep the settlement off colonial tax and conscription rolls'],
  prophet: ['Establish a covert mission on a colony world where the sect is banned', 'Install a loyal successor before the governing synod appoints a rival'],
  reformer: ['Secure legislative backing from an untouchable senior minister', 'Keep the reform coalition from fracturing into militant splinter cells'],
  scientist: ['Reproduce anomalous drive-test readings before the funding board audits the lab', 'Smuggle classified experimental telemetry out of ministry control for open publication'],
  explorer: ['Secure charter backing for a deep-range survey beyond the mapped jump lanes', 'Locate the black-box beacon of the previous survey ship lost on the frontier'],
  general: ['Secure an honorable retirement before military prosecutors open a court-martial', 'Force a decisive border offensive before peace talks mothball the battlefleet'],
  artist: ['Complete a banned documentary chronicle suppressed by its former corporate sponsor', 'Record eyewitness testimonies from colony survivors before the archive is sealed'],
  rebel: ['Break captured cell operatives out of orbital detention before their execution dates', 'Secure an arms pipeline of surplus military gear from a neighboring border polity'],
  pirate: ['Take one prize large enough to retire on', 'Find out which of the crew is talking to the navy'],
  spy: ['Get one agent home before the network that hid them is rolled up', 'Find out who on their own side sold the last operation'],
  merchant: ['Buy up distressed sovereign debt to gain leverage over state port concessions', 'Broker a corporate alliance with an entrenched aristocratic shipping house'],
  smugglers: ['Map an unmonitored jump route bypassing customs checkpoints', 'Extract a high-profile defector before port security locks down'],
};

const SECRETS = [
  'Assumed the identity of a dead predecessor after a forged crew transfer', 'Has an estranged family member living under hostile jurisdiction', 'Suffers from terminal radiation sickness known only to a private medic',
  'Pays monthly hush money to an anonymous blackmailer via dead drops', 'Owes their survival in an old border skirmish to their chief rival', 'Sold encrypted fleet patrol schedules that led to an ambush',
  'Secretly funds an unauthorized expedition into restricted precursor ruins', 'Keeps an unregistered precursor artifact locked in a shielded vault', 'Falsified their service record and credentials to obtain their current post',
  'Is shielding a wanted corporate assassin from planetary security', 'Has forged transit papers and a fueled shuttle waiting at a private pad', 'Was born in a rival polity and still maintains encrypted contact with family there', 'Ordered the disappearance of a missing survey ship to cover up its findings',
];

export function personaOf(g: GalaxyData, p: Person): Persona {
  const rng = new PRNG(hashString(`${p.key}|persona`));
  const emp = g.empires.find((e) => e.id === p.empireId);
  const manner = rng.pick(MANNERS);
  let goal = rng.pick(GOALS[p.trait ?? ''] ?? GOALS.Able);
  let secret = rng.pick(SECRETS);
  // What is really going on comes before invention
  const real: string[] = [];
  if (p.kind === 'official' && emp) {
    const realm = shortNationName(emp.name);
    if (p.loyalty !== undefined && p.loyalty < DISLOYAL) goal = `Secede from ${realm} with ${p.role.split(' of ').slice(1).join(' of ')}`;
    const rival = p.facts.find((f) => f.startsWith('Rival of '));
    if (rival) real.push(`Has hired fixers to discredit or eliminate ${rival.slice(9)}`);
    if (p.loyalty !== undefined && p.loyalty < 45) real.push(`Passes encrypted dispatches to a rival of ${realm} as a fallback plan`);
    const outlawed = emp.factions?.find((f) => (f.bannedUntil ?? 0) > g.currentYear);
    if (outlawed) real.push(`Shelters members of ${outlawed.name} despite its ban`);
  }
  if (p.kind === 'ruler' && emp) {
    const angry = emp.factions?.filter((f) => !f.ruling && f.approval < 30).sort((a, b) => a.approval - b.approval)[0];
    if (angry) goal = rng.chance(0.5) ? `Dismantle ${angry.name} before its agitation triggers a coup` : goal;
    const traitor = Object.values(emp.officials ?? {}).filter((o) => o.name && o.loyalty < DISLOYAL).sort((a, b) => a.loyalty - b.loyalty)[0];
    if (traitor) real.push(`Knows ${traitor.name} is disloyal and is gathering evidence for an arrest`);
    const war = g.wars?.find((w) => w.endYear === null && [w.aggressorId, w.defenderId].includes(emp.id));
    if (war) real.push(`Has opened back-channel peace talks to end the ${war.name.replace(/^The /, '')}`);
    if ((g.snapshots[g.snapshots.length - 5]?.empirePopulations?.[emp.id] ?? 0) > (emp.population?.total ?? Infinity)) real.push('Falsified the latest census to hide severe population losses');
  }
  if (p.power && p.planet) {
    const mystery = p.planet.character?.mystery;
    const other = p.planet.character?.powers?.find((x) => x.kind !== p.power!.kind);
    if (other) real.push(`Meets privately with the leader of ${other.name} despite open hostility between their groups`);
    if (mystery && mystery.step < 3) real.push('Has already sent a team inside the restricted site everyone else is still surveying');
    const side = POWERS[p.power.kind].side;
    const faction = emp?.factions?.find((f) => f.kind === side);
    if (faction) real.push(`Takes covert funding from ${faction.name}, ${FACTION_KINDS[side].label.toLowerCase().replace(/^(?!the )/, 'the ')} in the capital`);
  }
  const figure = p.figureId ? g.figures?.find((f) => f.id === p.figureId) : undefined;
  if (figure && emp) {
    const realm = shortNationName(emp.name), m = emp.laws?.movement;
    if (m?.leaderId === figure.id) goal = `Push the platform of ${m.name} through the legislature before ${realm} authorities outlaw the movement`;
    if (figure.captive) goal = 'Smuggle an encrypted dispatch past prison censors to allied command';
    if (figure.role === 'general' && (emp.unrest ?? 0) >= 12) real.push(`Met privately with senior fleet officers discussing a military takeover in ${realm}`);
    if (figure.role === 'merchant' && (emp.finance?.debt ?? 0) > 0.8) real.push(`Holds enough sovereign debt bonds of ${realm} to trigger an immediate credit default`);
    const about = figure.works?.map((w) => g.events.find((e) => e.id === w.about)?.title).filter(Boolean).pop();
    if (about) real.push(`Withheld classified evidence regarding the ${about.replace(/^The /, '')} from the published record`);
  }
  if (p.kind === 'ruler' && emp) {
    const realm = shortNationName(emp.name);
    if ((emp.finance?.debt ?? 0) > 1.1) real.push(`Received an internal treasury audit showing ${realm} will default on next year's bond payments`);
    if (emp.laws?.movement) real.push(`Runs an intelligence asset inside the leadership of ${emp.laws.movement.name}`);
  }
  if (p.kind === 'official' && emp?.laws?.level.labor === 0) real.push('Clears escaped bonded laborers through customs checkpoints in exchange for bribes');
  if (real.length && rng.chance(0.65)) secret = rng.pick(real);
  return { manner, goal, secret, ...g.cast?.[p.key] };
}

export const nationOf = (g: GalaxyData, id: string | null): Empire | undefined => g.empires.find((e) => e.id === id);
