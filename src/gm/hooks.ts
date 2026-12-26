import { FACTION_KINDS } from '../sim/factions';
import { GATEWAY_KINDS } from '../sim/beyond';
import { LIFE, MYSTERIES, PHENOMENA } from '../sim/features';
import { houseTitle } from '../sim/dynasties';
import { currentRuler } from '../sim/leaders';
import { shortNationName } from '../sim/narrative';
import { DISLOYAL } from '../sim/officials';
import { hashString, PRNG } from '../sim/prng';
import { wildSystems } from '../sim/wilds';
import { inRuins } from '../sim/cities';
import { GOODS } from '../sim/goods';
import type { Empire, FigureRole, GalaxyData, GoodId, SpecialtyKind, StarSystem } from '../types/galaxy';
import { peopleOf } from './cast';
import { the } from './encounters';

/** Adventures for a group of players, taken from what is happening on the map. */

export type HookKind = 'Underworld' | 'Intrigue' | 'War' | 'Exploration' | 'Disaster' | 'Trade';
/** Stories that only a world with one task can tell. # is the world and @ its nation. */
const WORK_HOOKS: Partial<Record<SpecialtyKind, [HookKind, [string, string][]]>> = {
  agri: ['Trade', [['Empty grain silos', 'Official ledgers show the orbital grain silos on # are full, but an unscheduled inspection found half of them empty. Local administrators want the shortfall covered before auditors from @ arrive.']]],
  forge: ['Intrigue', [['Defective hull plating', 'Armor plates cast at the # foundries over the last decade have micro-fractures under high-g stress. A metallurgical clerk in @ discovered the falsified test logs and went into hiding.']]],
  shipyard: ['Intrigue', [['Unregistered hull', 'The orbital slips above # built twenty-four hulls and invoiced @ for twenty-three. Naval intelligence wants to locate the off-book ship and identify its buyer.']]],
  arsenal: ['Underworld', [['Missing munitions crate', 'A sealed weapons container vanished from the deep bunkers on # under a forged spare-parts manifest. The quartermasters who signed the transfer were abruptly reassigned off-world.']]],
  penal: ['Underworld', [['Identity swap', 'An inmate serving hard labor on # is actually a paid double for a senior minister of @. The real convict is still in office and paying heavily to keep the switch buried.'], ['Route through the cordon', 'The only pilot who knows a safe jump corridor through a mined border sector is locked up on #. Officials in @ deny the prisoner exists.']]],
  fortress: ['War', [['Unlogged bunker access', 'A sealed blast door in the lower defensive tunnels of # cycles open on a monthly schedule from the outside. Garrison commanders in @ want outside contractors to investigate off the books.']]],
  university: ['Exploration', [['Suppressed research paper', 'A graduate researcher on # published drive telemetry anomalies before every copy was pulled from the archive. The faculty refuses comment, and the researcher has booked passage toward the frontier.']]],
  hospital: ['Intrigue', [['Quarantined carrier', 'A patient in an isolation ward on # carries antibodies for an engineered pathogen not yet in circulation. Two rival intelligence services want the patient extracted.']]],
  shrine: ['Intrigue', [['Duplicate artifact', 'The primary shrine artifact of # turned up at a black-market auction two jumps away, yet the reliquary on-world remains sealed. Clerics in @ want both objects recovered quietly.']]],
  pleasure: ['Underworld', [['Lost encryption key', 'A high-ranking official gambled away an encrypted diplomatic code cylinder at the casinos on #. Fixers need expendable outsiders to retrieve it before morning.']]],
  market: ['Trade', [['Phantom bidder', 'A shell syndicate has bought out every heavy-freight contract on # for a week without picking up a single container. Trade brokers in @ suspect the auctions are a smokescreen for a major embargo.']]],
  chancery: ['Intrigue', [['Forged dispatch codes', 'Encrypted procurement orders keep leaving # signed with the clearance codes of a bureaucrat killed months ago. Regional garrisons in @ are still executing the transfers.']]],
  memorial: ['Exploration', [['Premature casualty listing', 'A living navy veteran found their own service number engraved on a newly installed war memorial on #, and someone has already tried to tamper with their shuttle.']]],
  mining: ['Exploration', [['Unmapped shaft', 'Deep-core drills on # broke into a pressurized pre-colonial tunnel network. Mining crews employed by @ refuse to resume extraction until armed scouts clear the lower levels.']]],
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
  Underworld: ['The client is secretly working for the opposing syndicate.', 'Another crew took this exact contract last week and disappeared.', 'The extraction target refuses to leave without settling a score first.', 'Port security has already tapped the drop site and set up a sting.'],
  Intrigue: ['The incriminating data is authentic, but it was leaked intentionally as bait.', 'The apparent victim staged the crisis to clear out political rivals.', 'An intelligence broker is playing both factions against each other.', 'Exposing the conspiracy publicly will trigger an immediate border war.'],
  War: ['The opposing garrison is operating on equally legitimate defensive orders.', 'A regional ceasefire took effect hours ago, but jammed relays delayed the dispatch.', 'The local commander is operating on forged fleet directives to cover a mutiny.', 'Refugees have taken shelter inside the target listed as a munitions depot.'],
  Exploration: ['The previous survey crew survived and has no intention of returning to corporate custody.', 'A parasitic bio-agent hitched a ride back aboard the initial probe.', 'The distress signal is a lure set by scavengers stripping incoming ships.', 'The automated defenses are containment locks keeping something sealed inside.'],
  Disaster: ['The catastrophe was triggered by deliberate corporate negligence or sabotage.', 'Corrupt port officials are auctioning evacuation berths on the black market.', 'The engineer who filed the early warning report is being held in detention.', 'Relief shuttles are bypassing the hardest-hit worker districts on orders from above.'],
  Trade: ['The sealed containers hold undeclared live biological specimens.', 'The shipping syndicate already collected an insurance payout on this lost cargo.', 'Both the shipper and the hijackers are owned by the same holding company.', 'Two unmanifested crates contain military-grade guidance chips.'],
};
const BEASTS = ['The creatures are defending a nesting ground disturbed by mining.', 'Illegal bio-prospectors drove them into settled areas by harvesting their prey.', 'The alpha predator is already dead; a far more dangerous scavenger moved into its territory.', 'The fauna learned to track combustion and reactor signatures from earlier hunting parties.'];
const REWARDS: Record<HookKind, string[]> = {
  Underworld: ['A marker owed by a major syndicate boss', 'Clean forged transponders and identity papers', 'Untraceable hard currency', 'Free docking and repairs at a hidden black-market port'],
  Intrigue: ['Political protection from a high-ranking official', 'A minor colonial charter and land grant', 'A signed blanket amnesty warrant', 'Priority diplomatic clearance at capital starports'],
  War: ['Legal salvage rights to the battle debris field', 'A decommissioned patrol corvette', 'Military transit codes through the blockade', 'Hazard bonuses and naval commendations'],
  Exploration: ['Exclusive mineral and salvage claim on the discovery', 'An intact precursor technical component', 'Verified jump-route telemetry worth a fortune to shippers', 'A permanent survey contract with the science ministry'],
  Disaster: ['Free docking and resupply across the rescued colonies', 'Prime industrial real estate once rebuilding begins', 'Salvage rights to abandoned orbital depots', 'A direct favor from the sector governor'],
  Trade: ['A 15% cut of the convoy net profit', 'A low-tariff inter-system trading charter', 'A cargo bay packed with high-grade refined alloys', 'Discounted fuel and drydock rates across the shipping line'],
};

/** One of a nation's settled stars, always the same for the same question. */
function rngSpot(g: GalaxyData, e: Empire, salt: number): string {
  const own = g.systems.filter((s) => s.empireId === e.id && s.planets.some((p) => p.populationBillions > 0));
  return own[hashString(`${e.id}:${salt}`) % Math.max(1, own.length)]?.id ?? e.capitalSystemId;
}
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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
          ['Turf war broker', `${w.name} and ${calls(rival.name)} are days from open street fighting on ${p.name}. ${w.chief} wants neutral couriers to deliver truce terms, while ${rival.chief} is paying to make sure the offer never arrives.`],
          ['Neutral security detail', `${w.chief} of ${calls(w.name)} and ${rival.chief} of ${calls(rival.name)} agreed to meet on neutral ground, and both sides demand outside guards neither faction controls.`]);
        if (jail && ['union', 'crime', 'cult', 'militia', 'smugglers', 'natives'].includes(w.kind)) pool.push(['Prison break', `${w.name} on ${p.name} is hiring a crew to extract one of their senior members from ${jail.m.useName ?? jail.m.name}, the penal facility on ${jail.m.name} in the ${jail.s.name} system.`], ['Prison break', `${w.name} on ${p.name} is hiring a crew to extract one of their senior members from ${jail.m.useName ?? jail.m.name}, the penal facility on ${jail.m.name} in the ${jail.s.name} system.`]);
        const jobs: Record<string, [string, string]> = {
          crime: ['Hot cargo run', `${w.chief} needs a shielded crate smuggled off ${p.name} before customs sweeps the docks, using an outside crew with clean transponders.`],
          union: ['Second set of books', `A dock foreman on ${p.name} kept off-book records of safety violations and kickbacks. ${w.name} wants the drive before corporate security burns it.`],
          cult: ['Missing recruits', `Families on ${p.name} report that relatives who joined ${calls(w.name)} have cut off all contact and are being moved to an unregistered compound outside the main dome.`],
          house: ['Disputed estate', `${w.chief} needs an estranged heir tracked down before probate court on ${p.name} awards the family shipping shares to a rival house.`],
          natives: ['Blocked excavation', `${w.name} warn that a new deep-shaft mine on ${p.name} is breaching a hazardous containment site. The drilling crew has stopped answering radio checks.`],
          guild: ['Market corner', `An unknown buyer is purchasing every inbound grain and fuel shipment to ${p.name}. ${w.name} wants the backer identified before spot prices spike.`],
          militia: ['Arms shipment', `${w.name} on ${p.name} is short on heavy rifles and ammunition. ${w.chief} is paying premium rates for weapons delivery and combat instructors.`],
          scholars: ['Stolen archive drive', `An encrypted memory core was lifted from the central vault on ${p.name}. ${w.chief} of ${calls(w.name)} believes the thief is already waiting for off-world transport.`],
          hermits: ['The defector', `A senior member walked out of ${calls(w.name)} on ${p.name} after decades of isolation and started leaking their internal records. ${w.chief} wants them located and brought back without bloodshed.`],
          smugglers: ['Blockade extraction', `${w.chief} needs a wanted passenger smuggled off ${p.name} while orbital traffic lanes are under tight patrol${owner ? ` by ${owner.name}` : ''}.`],
        };
        pool.push(jobs[w.kind] ?? jobs.crime);
        return rng.pick(pool);
      });
    }
    if (p.specialty && people) {
      const { kind: work, trouble, depth } = p.specialty;
      const job = WORK_HOOKS[work];
      const holder = nation.get(p.colonyEmpireId ?? '')?.name ?? 'the local government';
      if (job && depth > 1) add(`work:${p.id}`, job[0], s.id, 1.5 + depth * 0.5, (rng) => {
        const [title, text] = rng.pick(job[1]);
        return [title, text.replace(/#/g, p.name).replace(/@/g, holder)];
      });
      if (trouble) add(`trouble:${p.id}`, 'Disaster', s.id, 3, (rng) => [`${trouble.name} on ${p.name}`, `${p.name} supplies critical output for ${holder}, and production has been crippled since Year ${trouble.since}. ${rng.pick(['Saboteurs responsible for the outage are still operating on-world.', 'A relief convoy needs armed escorts, though the charter office is hiding what attacked the last run.', 'The official incident report vanished along with the safety inspector who compiled it.'])}`]);
    }
    if (c.mystery && c.mystery.step < 3) {
      const m = MYSTERIES[c.mystery.kind];
      add(`mystery:${p.id}`, 'Exploration', s.id, 2.5, (rng) => [m.name, `${m.steps[c.mystery!.step] ?? m.steps[0]} ${rng.pick([`A research team on ${p.name} is hiring experienced security escorts for the next push.`, `The previous survey team on ${p.name} cut off their telemetry link after reporting structural movement underground.`, `Two rival states have dispatched covert survey ships to ${p.name}, and neither knows the other's landing zone.`])}`]);
    }
    if (c.phenomenon && people && c.phenomenon.until > g.currentYear && PHENOMENA[c.phenomenon.kind].deadly > 0) {
      const f = PHENOMENA[c.phenomenon.kind];
      add(`phenomenon:${p.id}`, 'Disaster', s.id, 3, (rng) => [`${f.name} on ${p.name}`, `${f.what} ${rng.pick([`One mining settlement refuses evacuation and has barricaded the main landing pad.`, `The final evacuation transports leave ${p.name} within days, with far more passengers than berths.`, `A research bunker inside the hazard zone holds critical data cores that must be extracted before collapse.`])}`]);
    }
    if (c.life?.state === 'wild' && ['predators', 'leviathans', 'mimics', 'burrowers', 'swarms'].includes(c.life.kind)) {
      add(`life:${p.id}`, 'Exploration', s.id, 3, (rng) => [`The ${c.life!.name} of ${p.name}`, `${LIFE[c.life!.kind].what}. ${rng.pick(['A biotech broker is paying top credits for a live specimen.', `Recent seismic activity drove the creatures straight into the outer settlements on ${p.name}.`, 'A corporate bounty team went after the largest nest and missed two scheduled comms checks.'])}`], BEASTS);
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
          ? ['Hostage official', `Raiders from ${the(w.name)} captured ${taken.name}, ${taken.role}. ${neighbor!.name} refuses to negotiate publicly and wants an off-book rescue crew.`]
          : ['Missing passenger', `A merchant convoy disappeared near ${the(w.name)}. The shipping syndicate is writing off the hulls and paying solely to recover one passenger.`];
        case 'Creatures': return rng.chance(0.5)
          ? ['Bounty clearance', `${neighbor ? `${neighbor.name} has posted a heavy bounty` : 'Local shippers have pooled a bounty'} for any crew that clears ${the(w.dweller)} out of ${the(w.name)}.${lost}`]
          : ['Illegal wildlife trade', `Poachers are smuggling the young of ${the(w.dweller)} out of ${the(w.name)}, provoking adult creatures to attack commercial lanes.`];
        case 'Guardians': return ['Authorized transit', `${the(w.dweller).replace('the', 'The')} of ${the(w.name)} allowed a single freighter through their perimeter last month without opening fire. Naval intelligence wants to know what transponder code or cargo it carried.${lost}`];
        case 'Dead Zone': return ['Failing distress beacon', `An automated SOS is repeating from inside ${the(w.name)}, matching the hull registry of a survey vessel lost years ago.${lost}`];
        default: return ['Shadow contacts', `Freighters crossing ${the(w.name)} report unidentified ships matching their course just beyond sensor resolution.${lost}`];
      }
    }, w.kind === 'Creatures' ? BEASTS : undefined);
  }

  for (const w of (g.wars ?? []).filter((x) => x.endYear === null)) {
    const [a, b] = [nation.get(w.aggressorId), nation.get(w.defenderId)];
    if (!a || !b) continue;
    const front = g.systems.filter((s) => s.empireId === b.id && (neighbors.get(s.id) ?? []).some((n) => systemOf.get(n)?.empireId === a.id));
    const spot = front.length ? new PRNG(`${w.id}|${seed}`).pick(front) : systemOf.get(b.capitalSystemId);
    add(`war:${w.id}`, 'War', spot?.id, 4, (rng) => rng.pick<[string, string]>([
      ['Downed courier', `Fighting in the ${w.name.replace(/^The /, '')} has reached ${spot?.name}. A dispatch pilot crashed behind enemy lines carrying encrypted fleet orders.`],
      ['Blockade runner', `${spot?.name} is projected to fall within the week. ${b.name} is hiring crews to run medical supplies through the siege and evacuate key personnel.`],
      ['Mutinous warship', `A warship crew deserted during the ${w.name.replace(/^The /, '')} and went dark near ${spot?.name}. Both fleets have posted bounties for the hull.`],
    ]));
  }

  for (const h of g.houses ?? []) {
    if (h.status !== 'Ruling') continue;
    const e = nation.get(h.empireId)!;
    for (const p of h.people) {
      if (p.lost === undefined || p.claimant !== undefined || g.currentYear - p.lost > 60) continue;
      add(`lost:${p.id}`, 'Intrigue', e.capitalSystemId, 3, (rng) => rng.pick([
        ['The missing heir', `${p.name} of ${houseTitle(h)} disappeared in Year ${p.lost}. A clerk in the capital of ${e.name} has a transit record from the day after, and wants money and protection for it.`],
        ['Proof of death', `Two branches of ${houseTitle(h)} need to know whether ${p.name}, missing since Year ${p.lost}, is dead. Each will pay for proof, and each wants a different answer.`],
      ]), p.secret && !g.playerCopy ? [p.secret] : undefined);
    }
  }
  for (const e of g.empires) {
    if (e.status === 'Extinct' || e.crisisId) continue;
    const realm = shortNationName(e.name);
    const r = currentRuler(e);
    for (const t of e.ties ?? []) {
      if (t.kind !== 'Rival') continue;
      add(`tie:${e.id}:${t.offices.join('|')}`, 'Intrigue', t.offices[0].split('/')[1], 2.5, (rng) => rng.pick<[string, string]>([
        ['Compromising correspondence', `${t.names[0]} is paying to have private accounting records stolen from the residence of ${t.names[1]}, a longtime rival in ${e.name}.`],
        ['Rigged duel', `${t.names[0]} and ${t.names[1]} agreed to settle a feud privately. Both have quietly hired outside contractors to sabotage the other's gear.`],
      ]));
    }
    for (const p of peopleOf(g)) {
      if (p.empireId !== e.id || p.kind !== 'official' || p.loyalty === undefined || p.loyalty >= DISLOYAL) continue;
      add(`traitor:${p.key}`, 'Intrigue', p.systemId, 3.5, (rng) => rng.pick<[string, string]>([
        ['Evidence of sedition', `${r ? `${r.title} ${r.name}` : `Central command in ${realm}`} suspects ${p.name}, ${p.role}, of planning a secessionist break. They need unflagged investigators to secure proof.`],
        ['Private mobilization', `${p.name}, ${p.role}, is quietly recruiting mercenary crews and stockpiling heavy weaponry off the official ledger.`],
      ]));
    }
    for (const f of e.factions ?? []) {
      const banned = (f.bannedUntil ?? 0) > g.currentYear;
      if (!banned && (f.ruling || f.approval >= 28)) continue;
      add(`faction:${e.id}:${f.id}`, 'Intrigue', e.capitalSystemId, banned ? 3.5 : 2.5, () => banned
        ? ['Underground press', `${f.name} is outlawed in ${e.name}, yet its seditious broadsheets still hit the streets of ${at(e.capitalSystemId)} every morning. Their covert print hub needs emergency relocation before security raids it.`]
        : ['Pending general strike', `${f.name} is poised to shut down orbital traffic at ${at(e.capitalSystemId)} to demand ${FACTION_KINDS[f.kind].wants.toLowerCase()}. Local authorities want the strike organizers neutralized before dawn.`]);
    }
    if (r && g.currentYear - r.accededYear <= 25 && r.formerOffice) {
      add(`throne:${e.id}`, 'Intrigue', e.capitalSystemId, 3, () => ['Rival claimant', `${r.name} only recently consolidated power in ${e.name}. A surviving heir of the previous administration is hiding on ${at(e.capitalSystemId)} with compromised security.`]);
    }
  }

  const year = g.currentYear, seatOf = (e: Empire) => e.capitalSystemId;
  for (const e of g.empires) {
    if (e.status !== 'Active' || e.crisisId || !systemOf.has(seatOf(e))) continue;
    const short = shortNationName(e.name), l = e.laws, f = e.finance;
    if (l?.movement) add(`cause:${e.id}`, 'Intrigue', seatOf(e), 2.5, (rng) => rng.pick<[string, string]>([
      ['Petition under guard', `${sentence(l.movement!.name)} has collected two million signatures in ${short} and needs them carried to ${at(seatOf(e))} past three police cordons. The last couriers were stopped, and the crates they carried were empty.`],
      ['Names on a list', `A clerk in ${short} offers to sell the informers inside ${l.movement!.name}. The movement wants the list bought, and the clerk alive.`],
    ]));
    if (l?.level.labor === 0) add(`runaway:${e.id}`, 'Underworld', rngSpot(g, e, 1), 3.5, (rng) => rng.pick<[string, string]>([
      ['Forty in the hold', `Forty people escaped from the owners’ registers of ${short} and are hiding in a grain hold. They need a ship, a border that will not send them back, and someone who does not talk.`],
      ['A question of papers', `A free citizen was sold as a slave in ${short} under another person’s name. The family has the birth record. The owner has a judge.`],
    ]));
    if ((l?.crime ?? 0) > 0.4) add(`crime:${e.id}`, 'Underworld', rngSpot(g, e, 2), 3, () => ['The honest inspector', `Crime in ${short} is worse than its government admits. One customs inspector kept the real figures and has asked for passage off-world, tonight, with the ledgers.`]);
    if (f && (f.shutOutUntil || f.debt > 1.1)) add(`debt:${e.id}`, 'Trade', seatOf(e), 2, (rng) => rng.pick<[string, string]>([
      ['Repossession', `Foreign lenders have won the right to seize a warship from ${short}, which cannot pay its debts. The ship is in dock at ${at(seatOf(e))}, the crew is aboard, and nobody has told them.`],
      ['Paid in promises', `${short} pays its contractors in ${f.currency} notes that nobody accepts abroad. A shipyard with a full warehouse wants to be paid in something else before the state notices.`],
    ]));
    const ban = e.speech?.ban, banned = ban && ban.until > year ? g.languages?.find((x) => x.id === ban.id) : undefined;
    if (banned) add(`tongue:${e.id}`, 'Underworld', rngSpot(g, e, 3), 2, () => ['Forbidden schoolbooks', `${banned.name} may not be taught or printed in ${short}. Nine crates of children’s readers are waiting at the border, and a school on the far side has been teaching from memory.`]);
    const lack = Object.entries(e.goods ?? {}).filter(([, x]) => x && !x.own && x.price >= 230).sort((a, b) => b[1]!.price - a[1]!.price)[0];
    if (lack) add(`good:${e.id}`, 'Trade', seatOf(e), 2, () => [`${GOODS[lack[0] as GoodId].name} at any price`, `The price of ${GOODS[lack[0] as GoodId].name.toLowerCase()} in ${short} is ${Math.round(lack[1]!.price / 10) / 10} times what it should be, and the whole supply comes from ${shortNationName(nation.get(lack[1]!.from ?? '')?.name ?? 'abroad')}. A buyer will fund any crew that finds another source, and asks not to be told how.`]);
    const claimant = g.houses?.find((h) => h.empireId === e.id && h.status === 'Out of power' && h.people.some((p) => p.died === null && !p.moved && !p.origin));
    const hold = claimant && g.systems.find((s) => s.planets.some((p) => p.character?.powers?.some((w) => w.houseId === claimant.id)));
    if (claimant && hold) add(`exile:${claimant.id}`, 'Intrigue', hold.id, 3, () => ['Dinner with the old family', `${sentence(houseTitle(claimant))} lost power in ${short} in Year ${claimant.outSince ?? claimant.foundedYear}, and still keeps a court at ${hold.name}. Guests are searched for recording devices on the way in, and for weapons on the way out.`]);
  }

  for (const s of g.systems) for (const p of s.planets) {
    if (p.populationBillions <= 0) continue;
    if (p.occupied) add(`occupied:${p.id}`, 'War', s.id, 4, (rng) => rng.pick<[string, string]>([
      ['The night press', `${p.name} has been under foreign troops since Year ${p.occupied!.since}. Someone there still prints the old government’s newspaper. The occupiers want the press, and the printers want paper and a new cellar.`],
      ['Hostages', `The occupiers of ${p.name} hold twelve teachers against the good behavior of a city. Their families have pooled enough money to hire people who do not plan to negotiate.`],
    ]));
    if (p.holy && p.holy.pilgrims >= 2) add(`holy:${p.id}`, 'Exploration', s.id, 2, (rng) => rng.pick<[string, string]>([
      ['The pilgrim ship', `A ship with three hundred pilgrims for the ${p.holy!.name} arrived with three hundred and one. The keepers at ${p.name} want to know who the extra passenger is before the feast.`],
      ['Beneath the shrine', `Workers repairing the ${p.holy!.name} on ${p.name} broke into an older room below it. The clergy have closed the site. ${p.holy!.why} The room suggests otherwise.`],
    ]));
    const ruined = p.ruin ? p.cities?.find((c) => c.until === undefined && inRuins(c)) : undefined;
    if (ruined) add(`ruin:${p.id}`, 'Exploration', s.id, 3, (rng) => rng.pick<[string, string]>([
      ['Lights in the ruins', `${ruined.name} on ${p.name} has lain in ruins since Year ${inRuins(ruined)!.year}. Power is being drawn there again, enough for a few hundred people, and nobody has come forward to say who they are.`],
      ['The land registry', `Whoever holds the old land registry of ${ruined.name} on ${p.name} decides who may rebuild there. It is thought to be in a flooded basement. Two families and a developer are already digging.`],
    ]));
    const w = p.climate?.warming ?? 0;
    if (w >= 4 && p.climate!.care === undefined) add(`heat:${p.id}`, 'Disaster', s.id, 2.5, () => ['The suppressed forecast', `Industry has warmed ${p.name} by ${Math.round(w)}°C. The meteorologist who calculated what comes next was dismissed and has disappeared. A coastal district wants the figures, and so do the foundry owners.`]);
  }

  const ROLE_HOOKS: Record<FigureRole, [HookKind, string, string]> = {
    prophet: ['Intrigue', 'A guard for the prophet', '# draws crowds too large for any hall, and has refused a bodyguard. Followers want to hire one who can stay out of sight.'],
    reformer: ['Intrigue', 'The missing speech', 'The speech that # was to give tomorrow has been stolen, along with the notes on who paid for the last campaign.'],
    scientist: ['Exploration', 'Unrepeatable', '# needs a sample from a place where the last collector died, and will not say what it is for.'],
    explorer: ['Exploration', 'One berth left', '# is hiring for a voyage past the charts. The pay is excellent, and half the previous crew has declined to return.'],
    general: ['War', 'The commander’s letters', 'Private letters by # criticize the government in terms that would end a career. They are for sale, and # would like to be the buyer.'],
    artist: ['Underworld', 'A forged original', 'A work by # was sold twice in one week. # says that neither is genuine, and is afraid to say where the real one is.'],
    rebel: ['Underworld', 'Wanted, alive', 'Three groups are looking for #: the police, a rival cell, and a parent who only wants to talk.'],
    merchant: ['Trade', 'A very private auction', '# is quietly selling everything, and the buyers have begun to wonder what # knows.'],
  };
  for (const p of peopleOf(g)) {
    const f = p.figureId && g.figures?.find((x) => x.id === p.figureId);
    if (!f) continue;
    const [kind, title, text] = ROLE_HOOKS[f.role];
    add(`figure:${f.id}`, kind, f.systemId, 2.5, () => f.captive
      ? ['An exchange of prisoners', `${f.name}, a commander taken in battle, is to be exchanged at the border. Neither side trusts the other to bring the right person, and both have asked for a neutral crew.`]
      : [title, text.replace(/#/g, f.name)]);
  }

  for (const c of (g.crises ?? []).filter((x) => x.endYear === null)) {
    const spot = [...c.systemIds, ...g.systems.filter((s) => c.empireId && s.empireId === c.empireId).map((s) => s.id), c.originSystemId][0];
    add(`crisis:${c.id}`, c.kind === 'Plague' ? 'Disaster' : 'War', spot, 5, () =>
      c.kind === 'Plague' ? ['Immune survivor', `${c.name} broke out aboard a transport departing ${at(c.originSystemId)}. One crew member tested immune and disappeared during quarantine.`]
      : c.kind === 'Machine Revolt' ? ['Rogue unit', `A single autonomous unit broke away from ${c.name.replace(/^The /, 'the ')} and is broadcasting a parley request from an abandoned relay on ${at(spot)}.`]
      : ['Command node', `${c.name} coordinates its strikes too cleanly to be unguided. Recon probes near ${at(spot)} picked up a shielded command core radiating heavy heat at the center of the formation.`]);
  }

  for (const gate of g.gateways ?? []) {
    add(`gate:${gate.id}`, 'Trade', gate.systemId, 2.5, () => ['Silent gateway', `Inbound traffic from ${gate.name} has ceased at ${at(gate.systemId)}. ${GATEWAY_KINDS[gate.kind].about}. Port authorities are hiring a scout ship to inspect the far side.`]);
  }
  for (const { s, p, m } of moons) {
    if (m.use === 'hidden') add(`base:${m.id}`, 'Intrigue', s.id, 4, () => ['Unregistered traffic', `Heavy freighters have been landing on ${m.name} above ${p.name} despite official charts showing an empty rock. The last port inspector to file a query was abruptly transferred out-sector.`]);
    if (m.use === 'freeport') add(`port:${m.id}`, 'Underworld', s.id, 2, () => [`Black-market auction at ${m.useName ?? m.name}`, `An uncatalogued military prototype is going up for auction on ${m.name} in the ${s.name} system, drawing rival syndicates and naval intelligence agents.`]);
  }
  const busy = [...g.tradeRoutes].filter((r) => r.isInterEmpire && r.path.length > 2).sort((a, b) => b.amount - a.amount).slice(0, 25);
  for (const r of busy) {
    const middle = r.path[Math.floor(r.path.length / 2)];
    add(`trade:${r.id}`, 'Trade', middle, 2, (rng) => rng.pick<[string, string]>([
      ['Overdue freighter', `A bulk carrier hauling ${r.resource} from ${at(r.fromSystemId)} to ${at(r.toSystemId)} is over a week overdue. Long-range traffic control last pinged its transponder near ${at(middle)} on an off-lane heading.`],
      ['Unmanifested cargo', `A freighter captain docked at ${at(middle)} broke a damaged seal on a load of ${r.resource} bound for ${at(r.toSystemId)}, found undeclared hardware inside, and wants armed witnesses before alerting customs.`],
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
