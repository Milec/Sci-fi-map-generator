import { administrationOf } from '../sim/administration';
import { FACTION_KINDS } from '../sim/factions';
import { POWERS } from '../sim/features';
import { currentRuler } from '../sim/leaders';
import { shortNationName } from '../sim/narrative';
import { DISLOYAL } from '../sim/officials';
import { hashString, PRNG } from '../sim/prng';
import type { Empire, GalaxyData, LocalPower, Persona, Planet } from '../types/galaxy';

/** The people of the map as characters: who they are comes from history, what they hide from their situation. */

export interface Person {
  key: string;
  name: string;
  /** "Duke of the Sarun Reach" */
  role: string;
  kind: 'ruler' | 'official' | 'power';
  empireId: string | null;
  systemId: string;
  /** Known facts that shape them, readable as they stand */
  facts: string[];
  loyalty?: number;
  trait?: string;
  power?: LocalPower;
  planet?: Planet;
}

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
        key: `ruler:${r.id}`, name: r.name, role: `${r.title} of ${e.name}`, kind: 'ruler', empireId: e.id, systemId: e.capitalSystemId, trait: r.traits[0],
        facts: [`In power since Year ${r.accededYear}`, ...(r.house ? [`House ${r.house.replace(/^House /, '')}`] : []), ...(r.formerOffice ? [`Rose from ${r.formerOffice}`] : []), ...(r.faction ? [`Backed by ${r.faction}`] : [])],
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
        trait: d.holder.trait, loyalty: post?.loyalty,
        facts: [`Serves ${e.name}`, ...(side ? [`Member of ${side.name}`] : []), ...ties],
      });
    }
  }
  for (const s of g.systems) for (const p of s.planets) for (const w of p.character?.powers ?? []) {
    if (!(p.populationBillions > 0)) continue;
    people.push({
      key: `power:${p.id}:${w.kind}`, name: w.chief, role: `Leads ${w.name} on ${p.name}`, kind: 'power', empireId: p.colonyEmpireId, systemId: s.id, power: w, planet: p, trait: w.kind,
      facts: [POWERS[w.kind].label, w.strength >= 75 ? `Runs ${p.name} in all but name` : w.strength >= 45 ? 'Too strong to ignore' : 'Growing, but still small', ...(p.colonyEmpireId ? [`Under the flag of ${nation.get(p.colonyEmpireId)?.name}`] : [])],
    });
  }
  cache.set(g, people);
  return people;
}

const MANNERS = [
  'Never sits with their back to a door', 'Answers questions with a story, and the story is the answer', 'Laughs a moment too late', 'Speaks so softly that rooms go quiet',
  'Remembers every name and every debt', 'Always eating, never offers', 'Wears mourning, and will not say for whom', 'Collects clocks from dead worlds',
  'Polite until interrupted', 'Writes everything down, then burns it', 'Touches the wall before entering a room', 'Treats servants better than guests',
  'Tests strangers with a small lie', 'Has not slept properly in years, and it shows', 'Quotes a poet nobody else has heard of', 'Keeps an ugly, beloved animal at hand',
  'Hums when angry', 'Pays for everything in coin', 'Stares at the stars whenever one is in view', 'Apologizes often and means it never',
];

const GOALS: Record<string, string[]> = {
  Conqueror: ['One more war, and a place in the history books', 'To take back every world their predecessors lost'],
  Peacemaker: ['A treaty that outlives them', 'To disarm the fleet before it disarms the state'],
  Reformer: ['To break the old families, whatever it costs', 'A code of laws that binds even the ruler'],
  Tyrant: ['To name every enemy, and then remove them', 'To be obeyed even after death'],
  Scholar: ['To read what the precursors wrote about the end', 'To finish one book'],
  Builder: ['A monument visible from the next star', 'To settle a world nobody else would dare to'],
  Zealot: ['To make the faithful one people under one law', 'To see the holy sites in the right hands'],
  Merchant: ['To own the lanes, not the worlds', 'To pay off a loan nobody else knows about'],
  Strategist: ['To win the next war before it is declared', 'To replace the generals with better ones'],
  Inept: ['To be taken seriously', 'To get through the year'],
  Able: ['A larger office, earned fairly', 'To finish the works begun here, whoever rules'],
  Loyal: ['To unmask the traitors around the throne', 'To hand the office on clean'],
  Ambitious: ['The throne', 'To marry, bribe, or bury a way to the top'],
  Corrupt: ['To be rich and far away before the auditors come', 'To keep one shipment from being counted'],
  Beloved: ['To spare this land from the next war', 'To bring the exiles home'],
  Martial: ['A command at the front', 'To arm the frontier against orders'],
  Cruel: ['To find whoever wrote the pamphlets', 'To be feared by the court as well as the streets'],
  Devout: ['To build a temple at the edge of the map', 'To have a heretic removed from high office'],
  crime: ['To go legitimate, once the last job is done', 'To own the spaceport'],
  union: ['A strike that no nation can ignore', 'To free the leaders taken after the last one'],
  cult: ['To be present when the sky opens', 'To convert someone important'],
  house: ['To regain an estate lost four generations ago', 'A marriage that makes the family untouchable'],
  natives: ['To close the mines on the burial grounds', 'To be asked, for once'],
  guild: ['To corner one good before the next war', 'To ruin a single competitor, slowly'],
  militia: ['Ships. Any ships', 'To be recognized as an army'],
  scholars: ['To dig where digging is forbidden', 'To publish what the state has sealed'],
  hermits: ['To keep a promise made to the dead', 'To be forgotten by the tax office'],
  smugglers: ['A lane that is on nobody’s chart', 'To get one last person out'],
};

const SECRETS = [
  'Is not who the records say; the real one died years ago', 'Has a child nobody knows about, in the care of an enemy', 'Is dying, and has told only one person',
  'Pays blackmail every month to someone they have never met', 'Once saved the life of the person now plotting against them', 'Sold a fleet’s course to the enemy, and ships were lost for it',
  'Hears a voice from the old ruins, and has begun to take its advice', 'Keeps a sealed precursor device in a private vault', 'Cannot read, and hides it brilliantly',
  'Is protecting the murderer everyone is looking for', 'Has already packed', 'Was born on the other side, and still writes home', 'Knows where the missing ship went, because they sent it',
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
    if (p.loyalty !== undefined && p.loyalty < DISLOYAL) goal = `To break away from ${realm} and take ${p.role.split(' of ').slice(1).join(' of ')} along`;
    const rival = p.facts.find((f) => f.startsWith('Rival of '));
    if (rival) real.push(`Has hired someone to ruin ${rival.slice(9)}`);
    if (p.loyalty !== undefined && p.loyalty < 45) real.push(`Sends letters to an enemy of ${realm}, in case things go badly`);
    const outlawed = emp.factions?.find((f) => (f.bannedUntil ?? 0) > g.currentYear);
    if (outlawed) real.push(`Shelters members of ${outlawed.name}, which is outlawed`);
  }
  if (p.kind === 'ruler' && emp) {
    const angry = emp.factions?.filter((f) => !f.ruling && f.approval < 30).sort((a, b) => a.approval - b.approval)[0];
    if (angry) goal = rng.chance(0.5) ? `To break ${angry.name} before it breaks the state` : goal;
    const traitor = Object.values(emp.officials ?? {}).filter((o) => o.name && o.loyalty < DISLOYAL).sort((a, b) => a.loyalty - b.loyalty)[0];
    if (traitor) real.push(`Knows that ${traitor.name} is disloyal, and is waiting for proof`);
    const war = g.wars?.find((w) => w.endYear === null && [w.aggressorId, w.defenderId].includes(emp.id));
    if (war) real.push(`Has opened secret peace talks to end the ${war.name.replace(/^The /, '')}`);
    if ((g.snapshots[g.snapshots.length - 5]?.empirePopulations?.[emp.id] ?? 0) > (emp.population?.total ?? Infinity)) real.push('Has seen the census, and had it changed');
  }
  if (p.power && p.planet) {
    const mystery = p.planet.character?.mystery;
    const other = p.planet.character?.powers?.find((x) => x.kind !== p.power!.kind);
    if (other) real.push(`Meets the head of ${other.name} in private, though their people are enemies`);
    if (mystery && mystery.step < 3) real.push('Has already been inside the site everyone else is only studying');
    const side = POWERS[p.power.kind].side;
    const faction = emp?.factions?.find((f) => f.kind === side);
    if (faction) real.push(`Is paid by ${faction.name}, ${FACTION_KINDS[side].label.toLowerCase().replace(/^(?!the )/, 'the ')} in the capital`);
  }
  if (real.length && rng.chance(0.65)) secret = rng.pick(real);
  return { manner, goal, secret, ...g.cast?.[p.key] };
}

export const nationOf = (g: GalaxyData, id: string | null): Empire | undefined => g.empires.find((e) => e.id === id);
