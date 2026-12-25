import { FACTION_KINDS } from '../sim/factions';
import { GATEWAY_KINDS } from '../sim/beyond';
import { LIFE, MYSTERIES, PHENOMENA } from '../sim/features';
import { currentRuler } from '../sim/leaders';
import { shortNationName } from '../sim/narrative';
import { DISLOYAL } from '../sim/officials';
import { hashString, PRNG } from '../sim/prng';
import { wildSystems } from '../sim/wilds';
import type { GalaxyData, SpecialtyKind, StarSystem } from '../types/galaxy';
import { peopleOf } from './cast';
import { the } from './encounters';

/** Adventures for a group of players, taken from what is happening on the map. */

export type HookKind = 'Underworld' | 'Intrigue' | 'War' | 'Exploration' | 'Disaster' | 'Trade';
/** Stories that only a world with one task can tell. # is the world and @ its nation. */
const WORK_HOOKS: Partial<Record<SpecialtyKind, [HookKind, [string, string][]]>> = {
  agri: ['Trade', [['The empty silos', 'The granaries on # are full on paper. One of them has been opened, and there was nothing in it but dust. @ must not find out before the next harvest.']]],
  forge: ['Intrigue', [['A flaw in the steel', 'Every hull plate cast on # in the past ten years has the same hidden crack. One foundry clerk in @ knows who ordered it, and is running.']]],
  shipyard: ['Intrigue', [['One hull too many', 'The docks above # have launched fifty ships and been paid for forty-nine. @ would like to know where the other one went, and who is aboard.']]],
  arsenal: ['Underworld', [['Missing from the inventory', 'A crate has vanished from the deep magazines on #. The label says spare parts. The guards who signed for it have all been moved to other planets.']]],
  penal: ['Underworld', [['The wrong prisoner', 'Somebody on # is serving a sentence under another person’s name. The other person is a minister of @, and would like it to stay that way.'], ['One way in', 'The only person who knows the way through a sealed frontier is a prisoner on #. @ says that no such prisoner exists.']]],
  fortress: ['War', [['The gate that opens', 'A gate in the lower forts of # opens by itself, once a month, from the outside. @ wants it watched by people who are not on the payroll.']]],
  university: ['Exploration', [['The withdrawn thesis', 'A student on # proved something, and then every copy was withdrawn. The examiners will not discuss it. The student has booked passage to the frontier.']]],
  hospital: ['Intrigue', [['Patient zero', 'A patient on # carries the cure for something that has not broken out yet. Two nations want the patient moved. The doctors want to know how they found out.']]],
  shrine: ['Intrigue', [['The second relic', 'The holiest relic on # has turned up for sale two systems away. The one in the temple is still there. The priests of @ want both, and no questions.']]],
  pleasure: ['Underworld', [['The house always knows', 'Someone very important lost something very secret at the tables on #. It has to be won back by midnight, by people nobody would recognize.']]],
  market: ['Trade', [['The buyer from nowhere', 'One buyer has taken every auction on # for a week and collected none of the goods. The brokers of @ would like to know what is being hidden behind the noise.']]],
  chancery: ['Intrigue', [['A dead clerk’s signature', 'Orders are still leaving # under the seal of a clerk who died last spring. @ has been obeying them.']]],
  memorial: ['Exploration', [['A name too many', 'There is a new name on the oldest wall on #. The person it belongs to is alive, and has asked for protection.']]],
  mining: ['Exploration', [['The level that is not on the plans', 'Drills on # have broken into a tunnel that somebody else dug. The crews of @ will not go back down until it has been walked to the end.']]],
};

export const HOOK_KINDS: HookKind[] = ['Underworld', 'Intrigue', 'War', 'Exploration', 'Disaster', 'Trade'];

export interface Hook {
  id: string;
  kind: HookKind;
  title: string;
  text: string;
  twist: string;
  reward: string;
  systemId: string;
  /** 1 calm .. 5 deadly */
  danger: number;
}

const TWISTS: Record<HookKind, string[]> = {
  Underworld: ['The client is working for the other side.', 'Someone was promised the same job last week, and is still missing.', 'The one who has to be brought out does not want to leave.', 'The police already know, and are waiting to see who comes.'],
  Intrigue: ['The proof is real, but it was planted to be found.', 'The victim arranged the whole thing.', 'Both sides are being led by the same adviser.', 'The truth would start a war.'],
  War: ['The other side has an equally good reason.', 'A ceasefire was signed hours ago, and nobody here has heard.', 'The commander is taking orders from someone who died last month.', 'There are civilians where the map shows an armory.'],
  Exploration: ['The last expedition is still there, and has no wish to be rescued.', 'Something followed the first survey ship home.', 'The map was drawn by someone who wants visitors.', 'What is guarded there is a prisoner.'],
  Disaster: ['It is not natural.', 'Somebody is selling places on the ships.', 'The scientist who warned about it has been locked away.', 'The worst hit are being left behind on purpose.'],
  Trade: ['The cargo is alive.', 'The insurer has already paid out.', 'The buyer and the seller are the same person.', 'Two of the crates are not on the list.'],
};
const BEASTS = ['They are only defending their young.', 'Someone taught them to do this.', 'The one worth hunting is already dead, and its killer is still there.', 'They are smarter than the people who hired the hunters.'];
const REWARDS: Record<HookKind, string[]> = {
  Underworld: ['A debt owed by dangerous people', 'New papers, good anywhere', 'Cash, unmarked', 'A berth at a port that is on no chart'],
  Intrigue: ['The gratitude of someone powerful', 'A title, small but real', 'A pardon, signed and undated', 'A name that opens doors at court'],
  War: ['Salvage rights to whatever is left', 'A warship nobody will ask for back', 'Safe conduct through the front', 'A medal and a pension'],
  Exploration: ['First claim on whatever is found', 'A precursor relic', 'Charts worth more than a ship', 'A place in the history books'],
  Disaster: ['The thanks of millions', 'Land, once it is safe', 'Whatever is left behind', 'A governor’s favor'],
  Trade: ['A share of the profits', 'A trading license', 'A hold full of rare goods', 'A standing discount at every port of the line'],
};

export function hooksOf(g: GalaxyData, seed = 0): Hook[] {
  const out: Hook[] = [];
  const nation = new Map(g.empires.map((e) => [e.id, e]));
  const systemOf = new Map(g.systems.map((s) => [s.id, s]));
  const at = (id: string) => systemOf.get(id)?.name ?? 'the frontier';
  const neighbors = new Map<string, string[]>();
  for (const l of g.hyperlanes) for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) neighbors.set(a, [...(neighbors.get(a) ?? []), b]);

  /** One hook, whose wording depends only on what it is about and on the chosen seed */
  const add = (key: string, kind: HookKind, systemId: string | undefined, danger: number, make: (rng: PRNG) => [title: string, text: string], twists = TWISTS[kind]) => {
    if (!systemId || !systemOf.has(systemId)) return;
    const id = `${key}#${seed}`;
    const rng = new PRNG(hashString(`${g.config.seed}|hook|${id}`));
    rng.next();
    const [title, text] = make(rng);
    out.push({ id, kind, title, text, systemId, danger: Math.max(1, Math.min(5, Math.round(danger))), twist: rng.pick(twists), reward: rng.pick(REWARDS[kind]) });
  };
  const calls = (n: string) => n.replace(/^The /, 'the ');

  // Prisons and hidden bases of each nation, for stories that need one
  const moons = g.systems.flatMap((s) => s.planets.flatMap((p) => p.moons.filter((m) => m.use).map((m) => ({ s, p, m }))));

  for (const s of g.systems) for (const p of s.planets) {
    const c = p.character;
    if (!c) continue;
    const people = p.populationBillions > 0;
    for (const w of people ? c.powers ?? [] : []) {
      const jail = moons.find((x) => x.m.use === 'prison' && x.p.colonyEmpireId === p.colonyEmpireId);
      const rival = c.powers!.find((x) => x !== w);
      const owner = nation.get(p.colonyEmpireId ?? '');
      add(`power:${p.id}:${w.kind}`, w.kind === 'guild' ? 'Trade' : w.kind === 'scholars' ? 'Exploration' : 'Underworld', s.id, 1.5 + w.strength / 30, (rng) => {
        const pool: [string, string][] = [];
        if (rival) pool.push(
          ['Between two fires', `${w.name} and ${calls(rival.name)} are close to open war on ${p.name}. ${w.chief} wants outsiders to carry an offer of peace. ${rival.chief} wants the same outsiders to lose it.`],
          ['A seat at the table', `${w.chief} of ${calls(w.name)} will meet ${rival.chief} of ${calls(rival.name)} for the first time in years, and both want guards who belong to neither.`]);
        if (jail && ['union', 'crime', 'cult', 'militia', 'smugglers', 'natives'].includes(w.kind)) pool.push(['Out of the rock', `${w.name} on ${p.name} wants one of its own broken out of ${jail.m.useName ?? jail.m.name}, the prison on ${jail.m.name} in the ${jail.s.name} system.`], ['Out of the rock', `${w.name} on ${p.name} wants one of its own broken out of ${jail.m.useName ?? jail.m.name}, the prison on ${jail.m.name} in the ${jail.s.name} system.`]);
        const jobs: Record<string, [string, string]> = {
          crime: ['A favor for the family', `${w.chief} needs a locked crate moved off ${p.name} before the inspectors arrive, and needs it done by strangers.`],
          union: ['The foreman’s ledger', `A foreman on ${p.name} kept a second set of books. ${w.name} wants them, and so does the company.`],
          cult: ['The empty pews', `Families on ${p.name} say that relatives who joined ${calls(w.name)} do not answer letters. Three of them have been seen at night, walking in step.`],
          house: ['The wrong heir', `${w.chief} wants a distant cousin found before a court on ${p.name} reads the will. The cousin does not know there is a will.`],
          natives: ['What the drills woke', `${w.name} say that the new mine on ${p.name} is digging toward a place that must stay closed. The engineers have stopped replying to calls.`],
          guild: ['The price of grain', `Someone is buying every cargo bound for ${p.name}. ${w.name} wants to know who, before the markets open.`],
          militia: ['Guns for the ridge', `${w.name} on ${p.name} is short of weapons and long on enemies. ${w.chief} pays for ammunition, and pays more for instructors.`],
          scholars: ['A page is missing', `One page was cut from the oldest book on ${p.name}. ${w.chief} of ${calls(w.name)} thinks that the thief is already off the planet.`],
          hermits: ['The one who left', `Somebody walked out of ${calls(w.name)} on ${p.name} after forty years of silence, and has started to talk. ${w.chief} wants them found, gently.`],
          smugglers: ['One more passenger', `${w.chief} has a passenger to get off ${p.name}, and every lane out is being watched${owner ? ` by ${owner.name}` : ''}.`],
        };
        pool.push(jobs[w.kind] ?? jobs.crime);
        return rng.pick(pool);
      });
    }
    if (p.specialty && people) {
      const { kind: work, trouble, depth } = p.specialty;
      const job = WORK_HOOKS[work];
      const holder = nation.get(p.colonyEmpireId ?? '')?.name ?? 'Its nation';
      if (job && depth > 1) add(`work:${p.id}`, job[0], s.id, 1.5 + depth * 0.5, (rng) => {
        const [title, text] = rng.pick(job[1]);
        return [title, text.replace(/#/g, p.name).replace(/@/g, holder)];
      });
      if (trouble) add(`trouble:${p.id}`, 'Disaster', s.id, 3, (rng) => [`${trouble.name} on ${p.name}`, `${p.name} feeds, arms, or supplies half of ${holder}, and since Year ${trouble.since} it has done none of that. ${rng.pick(['Somebody caused this, and is still there.', 'A relief convoy needs an escort, and nobody will say what from.', 'The report on what happened has gone missing, along with the person who wrote it.'])}`]);
    }
    if (c.mystery && c.mystery.step < 3) {
      const m = MYSTERIES[c.mystery.kind];
      add(`mystery:${p.id}`, 'Exploration', s.id, 2.5, (rng) => [m.name, `${m.steps[c.mystery!.step] ?? m.steps[0]} ${rng.pick([`A team on ${p.name} needs people who can hold their nerve.`, `The last team sent to ${p.name} asked for more rope, and then for no more calls.`, `Two nations have sent ships to ${p.name}, and only one of them knows it.`])}`]);
    }
    if (c.phenomenon && people && c.phenomenon.until > g.currentYear && PHENOMENA[c.phenomenon.kind].deadly > 0) {
      const f = PHENOMENA[c.phenomenon.kind];
      add(`phenomenon:${p.id}`, 'Disaster', s.id, 3, (rng) => [`${f.name} on ${p.name}`, `${f.what} ${rng.pick([`One settlement refuses to leave, and its people have blocked the landing field.`, `The last ships off ${p.name} go in days, and there are not enough seats.`, `A laboratory in the worst of it holds something that must not be lost.`])}`]);
    }
    if (c.life?.state === 'wild' && ['predators', 'leviathans', 'mimics', 'burrowers', 'swarms'].includes(c.life.kind)) {
      add(`life:${p.id}`, 'Exploration', s.id, 3, (rng) => [`The ${c.life!.name} of ${p.name}`, `${LIFE[c.life!.kind].what}. ${rng.pick(['A collector will pay for one, alive.', `Something has driven them into the towns on ${p.name}.`, 'A hunting party went after the largest of them and has missed two calls home.'])}`], BEASTS);
    }
  }

  const wild = wildSystems(g);
  for (const w of new Set(wild.values())) {
    const near = [...new Set(w.systemIds.flatMap((id) => neighbors.get(id) ?? []))].map((id) => systemOf.get(id)).filter((s): s is StarSystem => !!s?.empireId);
    const neighbor = nation.get(near[0]?.empireId ?? '');
    const lair = systemOf.has(w.lairSystemId) ? w.lairSystemId : w.systemIds.find((id) => systemOf.has(id));
    const taken = peopleOf(g).find((x) => x.kind === 'official' && x.empireId === neighbor?.id);
    add(`wild:${w.id}`, w.kind === 'Pirates' ? 'Underworld' : 'Exploration', lair, w.kind === 'Nebula' ? 2 : w.kind === 'Pirates' ? 4 : 4.6, (rng) => {
      const lost = w.lostExpeditions > 0 ? ` ${w.lostExpeditions === 1 ? 'One expedition has' : `${w.lostExpeditions} expeditions have`} gone in and not come out.` : '';
      switch (w.kind) {
        case 'Pirates': return taken && rng.chance(0.6)
          ? ['A governor for ransom', `Pirates of ${the(w.name)} have taken ${taken.name}, ${taken.role}. ${neighbor!.name} will not pay, at least not officially.`]
          : ['Under the black flag', `A convoy vanished near ${the(w.name)}. Its owners do not want the ships back. They want the one passenger who was aboard.`];
        case 'Creatures': return rng.chance(0.5)
          ? ['The great hunt', `${neighbor ? `${neighbor.name} offers a fortune` : 'There is a fortune on offer'} to whoever clears ${the(w.dweller)} from ${the(w.name)}.${lost}`]
          : ['Egg thieves', `Someone is smuggling the young of ${the(w.dweller)} out of ${the(w.name)}, and the parents have begun to follow the ships.`];
        case 'Guardians': return ['What they still protect', `${the(w.dweller).replace('the', 'The')} of ${the(w.name)} let one ship pass last month, for the first time in history. Everyone wants to know what it was carrying.${lost}`];
        case 'Dead Zone': return ['Three hours of air', `A signal repeats from inside ${the(w.name)}, where nothing should be alive. The call sign belongs to a ship lost long ago.${lost}`];
        default: return ['Lights in the cloud', `Ships in ${the(w.name)} have reported running lights keeping pace with them, always just out of reach.${lost}`];
      }
    }, w.kind === 'Creatures' ? BEASTS : undefined);
  }

  for (const w of (g.wars ?? []).filter((x) => x.endYear === null)) {
    const [a, b] = [nation.get(w.aggressorId), nation.get(w.defenderId)];
    if (!a || !b) continue;
    const front = g.systems.filter((s) => s.empireId === b.id && (neighbors.get(s.id) ?? []).some((n) => systemOf.get(n)?.empireId === a.id));
    const spot = front.length ? new PRNG(`${w.id}|${seed}`).pick(front) : systemOf.get(b.capitalSystemId);
    add(`war:${w.id}`, 'War', spot?.id, 4, (rng) => rng.pick<[string, string]>([
      ['Behind the lines', `The ${w.name.replace(/^The /, '')} has reached ${spot?.name}. A pilot was shot down there with orders that must not be read by the wrong side.`],
      ['The last convoy', `${spot?.name} will fall within the week. ${b.name} needs someone to run the blockade with medicine, and to leave with a list of names.`],
      ['Deserters', `A crew has walked away from the ${w.name.replace(/^The /, '')} and taken its warship along. It is hiding near ${spot?.name}, and both sides are looking.`],
    ]));
  }

  for (const e of g.empires) {
    if (e.status === 'Extinct' || e.crisisId) continue;
    const realm = shortNationName(e.name);
    const r = currentRuler(e);
    for (const t of e.ties ?? []) {
      if (t.kind !== 'Rival') continue;
      add(`tie:${e.id}:${t.offices.join('|')}`, 'Intrigue', t.offices[0].split('/')[1], 2.5, (rng) => rng.pick<[string, string]>([
        ['Letters home', `${t.names[0]} wants letters stolen from the house of ${t.names[1]}, an old rival in the service of ${e.name}.`],
        ['A quiet duel', `${t.names[0]} and ${t.names[1]} have agreed to settle their quarrel in private. Each has asked for a second, and each has asked that second to cheat.`],
      ]));
    }
    for (const p of peopleOf(g)) {
      if (p.empireId !== e.id || p.kind !== 'official' || p.loyalty === undefined || p.loyalty >= DISLOYAL) continue;
      add(`traitor:${p.key}`, 'Intrigue', p.systemId, 3.5, (rng) => rng.pick<[string, string]>([
        ['Proof of treason', `${r ? `${r.title} ${r.name}` : `The court of ${realm}`} suspects that ${p.name}, ${p.role}, is planning to break away. Someone unknown there must find the proof.`],
        ['The banner in the attic', `${p.name}, ${p.role}, is quietly hiring crews and paying in advance. New flags have been ordered.`],
      ]));
    }
    for (const f of e.factions ?? []) {
      const banned = (f.bannedUntil ?? 0) > g.currentYear;
      if (!banned && (f.ruling || f.approval >= 28)) continue;
      add(`faction:${e.id}:${f.id}`, 'Intrigue', e.capitalSystemId, banned ? 3.5 : 2.5, () => banned
        ? ['The banned press', `${f.name} is outlawed in ${e.name}, but its papers still appear every morning on ${at(e.capitalSystemId)}. The printer needs to move, tonight.`]
        : ['The night before the strike', `${f.name} is about to shut down ${at(e.capitalSystemId)}. It wants ${FACTION_KINDS[f.kind].wants.toLowerCase()}. Somebody wants its leaders stopped before dawn.`]);
    }
    if (r && g.currentYear - r.accededYear <= 25 && r.formerOffice) {
      add(`throne:${e.id}`, 'Intrigue', e.capitalSystemId, 3, () => ['The one who should have ruled', `${r.name} has only just taken power in ${e.name}. A child of the last ruler is alive, and somebody on ${at(e.capitalSystemId)} is hiding them badly.`]);
    }
  }

  for (const c of (g.crises ?? []).filter((x) => x.endYear === null)) {
    const spot = [...c.systemIds, ...g.systems.filter((s) => c.empireId && s.empireId === c.empireId).map((s) => s.id), c.originSystemId][0];
    add(`crisis:${c.id}`, c.kind === 'Plague' ? 'Disaster' : 'War', spot, 5, () =>
      c.kind === 'Plague' ? ['Patient zero', `${c.name} began on a ship out of ${at(c.originSystemId)}. One of its crew never fell ill, and has since gone missing.`]
      : c.kind === 'Machine Revolt' ? ['The one that said no', `One machine refused to join ${c.name.replace(/^The /, 'the ')}. It wants to talk, and it is alone on ${at(spot)}.`]
      : ['Inside the swarm', `${c.name} moves as if something is steering it. A probe near ${at(spot)} found a hollow place at its center, and a heat signature in it.`]);
  }

  for (const gate of g.gateways ?? []) {
    add(`gate:${gate.id}`, 'Trade', gate.systemId, 2.5, () => ['Strangers at the edge', `Ships from ${gate.name} have stopped arriving at ${at(gate.systemId)}. ${GATEWAY_KINDS[gate.kind].about}. Someone has to go and look.`]);
  }
  for (const { s, p, m } of moons) {
    if (m.use === 'hidden') add(`base:${m.id}`, 'Intrigue', s.id, 4, () => ['A moon with too many ships', `Freighters land on ${m.name}, above ${p.name}, where the charts show nothing. The last person to ask about it was posted to a very distant office.`]);
    if (m.use === 'freeport') add(`port:${m.id}`, 'Underworld', s.id, 2, () => [`An auction at ${m.useName ?? m.name}`, `Something is for sale on ${m.name} in the ${s.name} system, and every bidder has asked for the same seat by the door.`]);
  }
  const busy = [...g.tradeRoutes].filter((r) => r.isInterEmpire && r.path.length > 2).sort((a, b) => b.amount - a.amount).slice(0, 25);
  for (const r of busy) {
    const middle = r.path[Math.floor(r.path.length / 2)];
    add(`trade:${r.id}`, 'Trade', middle, 2, (rng) => rng.pick<[string, string]>([
      ['Overdue', `A freighter carrying ${r.resource} from ${at(r.fromSystemId)} to ${at(r.toSystemId)} is nine days late. It was last seen at ${at(middle)}, heading the wrong way.`],
      ['The honest captain', `A captain at ${at(middle)} has found something in a load of ${r.resource} bound for ${at(r.toSystemId)}, and wants witnesses before opening it.`],
    ]));
  }
  return new PRNG(`${g.config.seed}|${seed}|order`).shuffle(out);
}

/** The nearest hooks first, with a mix of sources, since a settled region has far more unions than wars. */
export function nearestHooks(hooks: Hook[], far: Map<string, number>): Hook[] {
  const seen = new Map<string, number>();
  return hooks
    .map((h) => {
      const near = far.get(h.systemId) ?? 999;
      return { h, near };
    })
    .sort((a, b) => a.near - b.near)
    .map(({ h, near }) => {
      const source = h.id.split(':')[0];
      const again = seen.get(source) ?? 0;
      seen.set(source, again + 1);
      const told = seen.get(h.title) ?? 0;
      seen.set(h.title, told + 1);
      return { h, rank: near + again * 1.5 + told * 3 };
    })
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.h);
}
