import { COMPANY_KINDS, trading } from '../sim/companies';
import { atLarge } from '../sim/pirates';
import { WARSHIPS, wreckPlace } from '../sim/navy';
import { FACTION_KINDS } from '../sim/factions';
import { GATEWAY_KINDS } from '../sim/beyond';
import { LIFE, MYSTERIES, PHENOMENA } from '../sim/features';
import { houseTitle } from '../sim/dynasties';
import { currentRuler } from '../sim/leaders';
import { shortNationName, withArticle } from '../sim/narrative';
import { upper } from '../sim/util';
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
    const army = g.armies?.filter((x) => x.empireId === a.id && x.status === 'Embarked').sort((x, y) => y.honors.length - x.honors.length)[0];
    const spot = front.length ? new PRNG(`${w.id}|${seed}`).pick(front) : systemOf.get(b.capitalSystemId);
    add(`war:${w.id}`, 'War', spot?.id, 4, (rng) => rng.pick<[string, string]>([
      ['Downed courier', `Fighting in the ${w.name.replace(/^The /, '')} has reached ${spot?.name}. A dispatch pilot crashed behind enemy lines carrying encrypted fleet orders.`],
      ['Blockade runner', `${spot?.name} is projected to fall within the week. ${b.name} is hiring crews to run medical supplies through the siege and evacuate key personnel.`],
      ...(army ? [['Deserters', `A company of the ${army.name} walked away from its lines with its weapons and hid near ${spot?.name}. ${shortNationName(a.name)} wants them back, ${shortNationName(b.name)} wants what they know, and they want a ship out.`] as [string, string]] : []),
      ['Mutinous warship', `A warship crew deserted during the ${w.name.replace(/^The /, '')} and went dark near ${spot?.name}. Both fleets have posted bounties for the hull.`],
    ]));
  }

  for (const h of g.houses ?? []) {
    if (h.status !== 'Ruling') continue;
    const e = nation.get(h.empireId)!;
    for (const p of h.people) {
      if (p.lost === undefined || p.claimant !== undefined || g.currentYear - p.lost > 60) continue;
      add(`lost:${p.id}`, 'Intrigue', e.capitalSystemId, 3, (rng) => rng.pick([
        ['Missing heir', `${p.name} of ${houseTitle(h)} vanished in Year ${p.lost}. A port clerk in the capital of ${e.name} pulled a departure manifest logged the next day and is offering the file in exchange for credits and safe off-world passage.`],
        ['Succession dispute', `Rival branches of ${houseTitle(h)} are contesting the estate of ${p.name}, missing since Year ${p.lost}. Both factions are hiring independent investigators to locate the heir or recover verified biometric proof of death.`],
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
      ['Sealed charter courier', `${sentence(l.movement!.name)} compiled encrypted reform petitions across ${short} and needs the data cores delivered to the assembly at ${at(seatOf(e))} through orbital security checkpoints. The previous courier shuttle was intercepted and its cargo bay found stripped.`],
      ['Informant roster', `A ministry clerk in ${short} is offering an encrypted roster of undercover informants operating inside ${l.movement!.name}. Movement organizers need an outside crew to verify the file and extract the clerk safely.`],
    ]));
    if (l?.level.labor === 0) add(`runaway:${e.id}`, 'Underworld', rngSpot(g, e, 1), 3.5, (rng) => rng.pick<[string, string]>([
      ['Escaped laborers', `A group of escaped bonded laborers slipped off the corporate registers of ${short} and are sheltering inside a decommissioned bulk-freighter hold. Sympathizers need a fast ship with forged transit manifests to get them across an independent border.`],
      ['Falsified indenture', `A free citizen of ${short} was seized and entered into the bonded-labor rolls under forged biometric papers. Relatives have the original registry logs and are hiring outside fixers to extract the captive before transfer off-world.`],
    ]));
    if ((l?.crime ?? 0) > 0.4) add(`crime:${e.id}`, 'Underworld', rngSpot(g, e, 2), 3, () => ['Whistleblower extraction', `Syndicate bribery inside ${short} port authorities has gutted official crime reporting. A senior customs auditor compiled an unredacted ledger of payoffs and needs immediate covert extraction off-world.`]);
    if (f && (f.shutOutUntil || f.debt > 1.1)) add(`debt:${e.id}`, 'Trade', seatOf(e), 2, (rng) => rng.pick<[string, string]>([
      ['Vessel seizure warrant', `Foreign creditors obtained an admiralty lien against a naval vessel of ${short} over defaulted sovereign loans. The ship is moored at ${at(seatOf(e))} with a full crew aboard, and bailiffs are hiring armed contractors to enforce the impoundment.`],
      ['Scrip settlement', `Contractors in ${short} are being paid in devalued ${f.currency} scrip rejected at foreign refueling depots. A drydock consortium with surplus hull plating wants a broker to trade its stock off-world for hard currency before customs freezes the yard.`],
    ]));
    const ban = e.speech?.ban, banned = ban && ban.until > year ? g.languages?.find((x) => x.id === ban.id) : undefined;
    if (banned) add(`tongue:${e.id}`, 'Underworld', rngSpot(g, e, 3), 2, () => ['Contraband archive run', `Public instruction and media in ${banned.name} are outlawed across ${short}. An underground network needs crates of offline educational slates and language drives smuggled past border customs to local schools.`]);
    const lack = Object.entries(e.goods ?? {}).filter(([, x]) => x && !x.own && x.price >= 230).sort((a, b) => b[1]!.price - a[1]!.price)[0];
    if (lack) add(`good:${e.id}`, 'Trade', seatOf(e), 2, () => [`${GOODS[lack[0] as GoodId].name} supply run`, `Spot prices for ${GOODS[lack[0] as GoodId].name.toLowerCase()} in ${short} have reached ${Math.round(lack[1]!.price / 10) / 10} times standard market value, with all legal imports controlled by ${shortNationName(nation.get(lack[1]!.from ?? '')?.name ?? 'foreign brokers')}. An industrial syndicate is underwriting any crew that secures an alternative bulk shipment.`]);
    const claimant = g.houses?.find((h) => h.empireId === e.id && h.status === 'Out of power' && h.people.some((p) => p.died === null && !p.moved && !p.origin));
    const hold = claimant && g.systems.find((s) => s.planets.some((p) => p.character?.powers?.some((w) => w.houseId === claimant.id)));
    if (claimant && hold) add(`exile:${claimant.id}`, 'Intrigue', hold.id, 3, () => ['Exiled house summit', `${sentence(houseTitle(claimant))} was ousted from power in ${short} in Year ${claimant.outSince ?? claimant.foundedYear} and maintains an armed compound at ${hold.name}. Their leadership is summoning outside brokers for a closed-door meeting under strict counter-surveillance sweeps.`]);
  }

  for (const s of g.systems) for (const p of s.planets) {
    if (p.populationBillions <= 0) continue;
    if (p.occupied) add(`occupied:${p.id}`, 'War', s.id, 4, (rng) => rng.pick<[string, string]>([
      ['Clandestine relay', `${p.name} has been under military occupation since Year ${p.occupied!.since}, yet a resistance cell keeps broadcasting uncensored bulletins over hijacked orbital comsats. Occupation security wants the transmitter located, while the operators need spare parts and a new relay site.`],
      ['Detained civilians', `Occupation authorities on ${p.name} are holding local civic administrators in a fortified detention block to deter sabotage. Their relatives have pooled funds to hire an extraction crew for a direct raid.`],
    ]));
    if (p.holy && p.holy.pilgrims >= 2) add(`holy:${p.id}`, 'Exploration', s.id, 2, (rng) => rng.pick<[string, string]>([
      ['Unmanifested passenger', `A chartered liner carrying pilgrims to the ${p.holy!.name} docked at ${p.name} with an extra passenger missing from the departure manifest. Shrine security wants the stowaway identified before the main assembly opens.`],
      ['Subsurface vault', `Structural crews repairing the ${p.holy!.name} on ${p.name} broke into a sealed pre-colonial chamber below the foundations. ${p.holy!.why} Clerical authorities closed the complex after sensors detected inscriptions contradicting the official chronicle.`],
    ]));
    const ruined = p.ruin ? p.cities?.find((c) => c.until === undefined && inRuins(c)) : undefined;
    if (ruined) add(`ruin:${p.id}`, 'Exploration', s.id, 3, (rng) => rng.pick<[string, string]>([
      ['Unlogged power draw', `The ruined sector of ${ruined.name} on ${p.name} has been abandoned since Year ${inRuins(ruined)!.year}, yet orbital thermal scans show an active fusion tap feeding a concealed hab-block. Local authorities are hiring scouts to determine who moved in.`],
      ['Salvage deed vault', `Rebuilding rights for the ruined district of ${ruined.name} on ${p.name} depend on the pre-collapse municipal land archive, believed intact inside a flooded subterranean server vault. Rival corporate developers have already deployed armed salvage crews to the site.`],
    ]));
    const w = p.climate?.warming ?? 0;
    if (w >= 4 && p.climate!.care === undefined) add(`heat:${p.id}`, 'Disaster', s.id, 2.5, () => ['Suppressed climate telemetry', `Unchecked industrial emissions have raised mean surface temperatures on ${p.name} by ${Math.round(w)}°C. The atmospheric specialist who modeled the upcoming agricultural collapse was fired and vanished; both coastal municipalities and the smelting consortium are paying to recover the data drive.`]);
  }

  const ROLE_HOOKS: Record<FigureRole, [HookKind, string, string]> = {
    prophet: ['Intrigue', 'Covert protection detail', '# refuses official security despite repeated assassination threats during public rallies. Senior aides are hiring low-profile contractors to run counter-surveillance and sweep venues ahead of scheduled appearances.'],
    reformer: ['Intrigue', 'Stolen campaign ledger', 'A locked datapad containing the donor roster and funding records of # was lifted from a secure suite ahead of an assembly vote. Aides for # need the drive recovered before state prosecutors subpoena it.'],
    scientist: ['Exploration', 'Hazard-zone retrieval', '# is offering high hazard pay for a field team to recover biological samples from a sealed quarantine sector where the previous survey team died. # will not disclose the project sponsor or the specimen profile.'],
    explorer: ['Exploration', 'Deep-survey charter', '# is recruiting rated crew for an unmapped frontier survey beyond standard jump beacons. Hazard pay is double scale, though most veterans from the previous expedition refused to sign on again.'],
    general: ['War', 'Compromised comms log', 'Encrypted dispatches in which # accuses the admiralty of falsifying casualty figures have surfaced with an information broker. # is hiring outside cutouts to buy or seize the drive before military intelligence traces it.'],
    artist: ['Underworld', 'Counterfeit originals', 'Two separate auction houses just sold authenticated works attributed to #, who claims both pieces are high-grade forgeries. # wants an investigator to trace the counterfeit ring without exposing where the real work is stored.'],
    rebel: ['Underworld', 'Extraction race', 'Insurgent leader # has gone dark after a blown safehouse raid. State security has issued a capture warrant while a rival resistance faction is paying for their location first.'],
    pirate: ['Underworld', 'A captain’s invitation', '# wants to meet, unarmed, on a moon that both sides can see coming. # says there is a traitor in the crew and that only strangers can be trusted to find out who.'],
    spy: ['Intrigue', 'Dead drop', '# has missed two scheduled contacts and left a locker key with a bartender. The service that employs # wants the locker emptied before the local police think to ask about it.'],
    merchant: ['Trade', 'Sudden asset liquidation', 'Shipping magnate # is quietly offloading freighter hulls, orbital leases, and bulk inventory well below market value. Competing syndicates are hiring investigators to find out what impending crisis or embargo triggered the sell-off.'],
  };
  for (const p of peopleOf(g)) {
    const f = p.figureId && g.figures?.find((x) => x.id === p.figureId);
    if (!f) continue;
    const [kind, title, text] = ROLE_HOOKS[f.role];
    add(`figure:${f.id}`, kind, f.systemId, 2.5, () => f.captive
      ? ['Border prisoner exchange', `${f.name}, a senior officer captured in combat, is scheduled for a prisoner swap at a neutral border station. Both governments distrust the other's security details and have jointly contracted an independent crew to verify identities and oversee the transfer.`]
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
  // A named ship that came to rest, and the stories told about one still flying
  for (const w of g.warships ?? []) {
    const from = shortNationName(nation.get(w.empireId)?.name ?? 'an unknown navy'), what = WARSHIPS[w.role].label.toLowerCase();
    if (w.wreck && systemOf.has(w.wreck.systemId)) {
      const lost = w.ended?.how === 'vanished' && !w.wreck.found;
      add(`wreck:${w.id}`, 'Exploration', w.wreck.systemId, lost ? 4 : 2, (rng) => lost
        ? ['The missing ship', `The ${what} ${w.name} left port in Year ${w.ended!.year} and was never heard from again. A prospector is selling a position fix ${wreckPlace(g, w)}, and an old transponder code that ${from} still pays for.`]
        : rng.pick<[string, string]>([
          ['Salvage claim', `The wreck of the ${w.name} lies ${wreckPlace(g, w)}. Its reactor is worth a fortune, and two crews have already filed for it.`],
          ['Bring them home', `Families in ${from} have raised money to recover the logs and the dead of the ${w.name}, lost in Year ${w.ended?.year}. Salvagers at ${at(w.wreck!.systemId)} want them to stay away.`],
        ]));
    } else if (w.ended?.how === 'mutinied' && g.currentYear - w.ended.year <= 75) {
      add(`rogue:${w.id}`, 'Underworld', w.yardId, 4, () => ['Price on a hull', `The ${what} ${w.name} has sailed under no flag since its crew took it in Year ${w.ended!.year}. ${from} offers a pardon and a fortune to whoever brings it back in one piece.`]);
    }
  }
  // Quarrels between governments that somebody else could settle, or make worse
  for (const d of g.dealings ?? []) {
    for (const x of d.disputes) {
      if (x.until !== undefined || !systemOf.has(x.systemId)) continue;
      const [h, c] = [x.holder, x.claimant].map((id) => shortNationName(nation.get(id)?.name ?? 'a neighbor'));
      add(`dispute:${x.systemId}`, 'Intrigue', x.systemId, 4, (rng) => rng.pick<[string, string]>([
        ['The first survey', `${c} claims ${at(x.systemId)}, which ${h} governs. An antiquarian says that the original survey beacon still floats in the outer system, with a date on it that would settle the matter. Both governments have heard.`],
        ['Neutral witnesses', `${h} and ${c} have agreed to a count of who lives at ${at(x.systemId)} and whom they feel loyal to. The commission needs escorts that neither side can complain about.`],
      ]));
    }
    for (const x of d.hostages) {
      if (x.until !== undefined) continue;
      const [from, host] = [nation.get(x.from), nation.get(x.at)];
      if (from && host) add(`hostage:${host.id}/${x.since}`, 'Intrigue', host.capitalSystemId, 3.5, (rng) => rng.pick<[string, string]>([
        ['A guest who cannot leave', `${x.name} has lived in ${shortNationName(host.name)} as a hostage since Year ${x.since} and is due home in Year ${x.due}. A faction in ${shortNationName(from.name)} would like them back now, and another would rather they never came.`],
        ['Letters home', `${x.name}, held in ${shortNationName(host.name)} to keep ${shortNationName(from.name)} at peace, has found a way to send letters that the censors do not read. The last one asked for a pilot.`],
      ]));
    }
    for (const p of d.pacts) {
      if (p.kind !== 'secret' || p.until !== undefined || p.exposed !== undefined) continue;
      const [a, b] = d.sides.map((id) => nation.get(id));
      if (a && b) add(`pact:${d.id}/${p.since}`, 'Intrigue', a.capitalSystemId, 3, () => ['Two copies', `${shortNationName(a.name)} and ${shortNationName(b.name)} have a secret alliance against ${shortNationName(nation.get(p.against!)?.name ?? 'a neighbor')}. There were only ever two copies of the text. One was in a courier bag that has just gone missing at ${at(a.capitalSystemId)}.`]);
    }
  }
  for (const p of g.plots ?? []) {
    if (p.exposed !== undefined || g.currentYear - p.year > 75 || !systemOf.has(p.systemId)) continue;
    const [by, against] = [p.by, p.against].map((id) => shortNationName(nation.get(id)?.name ?? 'a neighbor'));
    add(`plot:${p.id}`, 'Intrigue', p.systemId, 3, (rng) => rng.pick<[string, string]>([
      ['Who gave the order', `In Year ${p.year}, ${p.text}. ${against} never learned who was behind it. A dying technician at ${at(p.systemId)} says it was ${by}, and has kept the receipts.`],
      ['Loose ends', `Somebody is killing the last people who know why, in Year ${p.year}, ${p.text}. The next name on the list has offered everything they own for a berth on a fast ship.`],
    ]));
  }
  for (const c of (g.companies ?? []).filter(trading)) {
    const what = COMPANY_KINDS[c.kind].label.toLowerCase(), old = c.outlived !== undefined && shortNationName(nation.get(c.first.empireId)?.name ?? 'a dead nation');
    add(`firm:${c.id}`, 'Trade', c.seatId, 2.5, (rng) => rng.pick<[string, string]>([
      ...(old ? [['A very old contract', `${c.name} was chartered by ${old}, which no longer exists. A clerk at ${at(c.seatId)} has found a clause that would hand the whole company to the heirs of its last government. The directors would like the paper, and the clerk, to disappear.`] as [string, string]] : []),
      ['Quarterly audit', `${c.name}, ${withArticle(what)}, has an office at ${at(rng.pick(c.offices))} that reports excellent profits and has not answered a message in a month. Head office wants somebody to knock.`],
      ['Hostile terms', `${c.name} is hiring escorts at twice the usual rate and will not say what is in the crates. A competitor is offering three times the rate for the same answer.`],
    ]));
  }
  for (const b of (g.bands ?? []).filter(atLarge)) {
    const w = g.wilds?.find((x) => x.id === b.regionId), chief = g.figures?.find((f) => f.id === b.captainId)?.name ?? 'their captain', patron = nation.get(b.patronId ?? '');
    if (!w || !systemOf.has(w.lairSystemId)) continue;
    add(`band:${b.id}`, 'Underworld', w.lairSystemId, 4, (rng) => rng.pick<[string, string]>([
      ...(patron ? [['Paid in new notes', `${upper(the(b.name))} have started to pay their debts in crisp notes from ${shortNationName(patron.name)}. Somebody in a neighboring government would pay well for proof, and somebody else would pay to have the proof burned.`] as [string, string]] : []),
      ['Ransom run', `${chief} of ${the(b.name)} holds the crew of a freighter in ${the(w.name)}. The family has the money, and needs someone brave or stupid enough to carry it in.`],
      ['An election', `The crews of ${the(b.name)} are about to vote on whether ${chief} stays captain. Both sides are recruiting, and strangers with a ship get a vote.`],
    ]));
  }
  for (const c of (g.communities ?? []).filter((x) => x.until === undefined && x.people >= 0.1).sort((a, b) => b.people - a.people).slice(0, 40)) {
    if (!systemOf.has(c.systemId)) continue;
    const from = shortNationName(nation.get(c.from)?.name ?? 'a dead nation'), world = systemOf.get(c.systemId)!.planets.find((p) => p.id === c.planetId)?.name ?? at(c.systemId);
    add(`exiles:${c.id}`, 'Intrigue', c.systemId, 2.5, (rng) => c.exiled !== undefined
      ? rng.pick<[string, string]>([['Government of nowhere', `In ${c.name}, on ${world}, eleven elderly people still meet as the cabinet of ${from}. One of them really does have the codes to something, and has begun to forget who may be told.`], ['The last archive', `The people of ${c.name} on ${world} saved the state papers of ${from} when it fell. Somebody is setting fire to the houses where they are kept, one at a time.`]])
      : rng.pick<[string, string]>([['Money for home', `Everyone in ${c.name}, on ${world}, sends money to ${from} through the same shopkeeper. The last three transfers never arrived, and the shopkeeper has bought a ship.`], ['Neither here nor there', `A young person from ${c.name} on ${world} is wanted in ${from} for a crime that ${world} does not consider one. Two ships have come to collect, and only one has papers.`]]));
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
