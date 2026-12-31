import { bandOf } from '../sim/pirates';
import { shipsOf, WARSHIPS, winsOf } from '../sim/navy';
import { inRuins } from '../sim/cities';
import { LIFE, PHENOMENA, POWERS } from '../sim/features';
import { ROLES } from '../sim/figures';
import { currentRuler } from '../sim/leaders';
import { shortNationName } from '../sim/narrative';
import { hashString, PRNG } from '../sim/prng';
import { LANE_TIERS, tierOf } from '../sim/roads';
import { WILD_KINDS, wildSystems } from '../sim/wilds';
import { shipDesign } from '../render/shipDesign';
import type { Empire, GalaxyData, StarSystem, WildRegion } from '../types/galaxy';
import { upper } from '../sim/util';

/** Tables of what travelers meet, filled with who really lives, trades, and fights there. */

export type EncounterPlace =
  | { kind: 'star' | 'nation' | 'wild'; id: string }
  | { kind: 'lane'; from: string; to: string };

export interface Encounter {
  from: number;
  to: number;
  text: string;
  danger: number;
  /** What it is about, such as `patrol-` and the id of a nation */
  topic: string;
}
export interface EncounterTable { title: string; about: string; rows: Encounter[] }

const DICE = 20;
export const the = (s: string) => (/^the /i.test(s) ? s.replace(/^The /, 'the ') : `the ${s}`);
const an = (s: string) => `${/^[aeiou]/i.test(s) ? 'An' : 'A'} ${s}`;
type Draft = { text: string; weight: number; danger: number; topic: string };

const WILD_MEETINGS: Record<WildRegion['kind'], (w: WildRegion) => [string, number, number][]> = {
  Nebula: (w) => [['Sensor static jams long-range comms while a massive hull signature drifts past at short range', 5, 2], [`Unidentified running lights inside ${w.name} matching course and burn`, 4, 2], ['A blind survey vessel drifting on thrusters, crew arguing over corrupted nav-charts', 4, 1], ['A clear pocket in the dust cloud with an old navigation beacon still transmitting', 3, 1], ['Static discharge arcs across the hull plating, knocking out a primary subsystem', 4, 3]],
  'Dead Zone': (w) => [[`A radiation surge from ${w.dweller}; one hour to reach hard cover or shield the hull`, 5, 4], ['A derelict freighter with dead crew still strapped into acceleration couches', 5, 3], ['A salvage tug with heavy lead plating offering contaminated survey charts for sale', 3, 1], ['A pressurized emergency shelter cut into an asteroid with working air scrubbers and limited rations', 2, 1], ['Gravimetric interference corrupts navigation sensors, generating false stellar contacts', 3, 3]],
  Creatures: (w) => [[`One of ${the(w.dweller)} stalking thermal exhaust signatures`, 5, 5], [`A breeding cluster of ${w.dweller} guarding a debris field`, 4, 4], ['The calcified skeletal remains of a colossal void organism drifting in orbit', 3, 1], ['A disabled hunting vessel with its drive housing torn open', 4, 2], [`Juvenile ${w.dweller} investigating the ship's drive plume`, 3, 3]],
  Guardians: (w) => [[`${upper(the(w.dweller))} broadcast an automated halt order in an archaic dialect`, 5, 4], ['A debris field of destroyed ships pushed into neat salvage grids by automated tugs', 4, 2], ['A crippled automated defense drone broadcasting a maintenance request', 2, 3], ['An inactive orbital ring-lock floating in deep space with active power couplings', 2, 3], ['A stealth research ship running cold while monitoring automated patrol patterns', 3, 1]],
  Pirates: (w) => [[`Three raider hulls out of ${w.name} demanding cargo jettison under weapon lock`, 6, 4], ['A fake distress buoy transmitting a looped SOS to lure ships into an ambush', 4, 4], ['A damaged raider corvette hailing for emergency medical supplies and a surgeon', 3, 3], ['A mobile black-market barge trading stripped parts and forged transponders', 3, 2], ['An armed toll picket demanding transit fees in fuel cells or hard currency', 4, 2]],
};

export function encounterTable(g: GalaxyData, place: EncounterPlace, roll = 0): EncounterTable {
  const systems = new Map(g.systems.map((s) => [s.id, s]));
  const nation = new Map(g.empires.map((e) => [e.id, e]));
  const wild = wildSystems(g);
  const drafts: Draft[] = [];
  const add = (topic: string, text: string, weight: number, danger: number) => {
    if (weight > 0 && !drafts.some((d) => d.text === text)) drafts.push({ topic, text, weight, danger });
  };
  let title = '', about = '';
  let around: StarSystem[] = [];
  const nations = new Map<Empire, number>();
  const holds = (id: string | null | undefined, w: number) => {
    const e = nation.get(id ?? '');
    if (e && e.status !== 'Extinct') nations.set(e, Math.max(nations.get(e) ?? 0, w));
  };
  const regions = new Set<WildRegion>();
  let traffic = 1;

  if (place.kind === 'wild') {
    const w = g.wilds?.find((x) => x.id === place.id);
    if (w) {
      regions.add(w);
      around = w.systemIds.flatMap((id) => systems.get(id) ?? []);
      title = w.name;
      about = WILD_KINDS[w.kind].about;
      traffic = 0.3;
      for (const l of g.hyperlanes) for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) if (w.systemIds.includes(a)) holds(systems.get(b)?.empireId, 0.3);
    }
  } else if (place.kind === 'nation') {
    const e = nation.get(place.id);
    if (e) {
      holds(e.id, 1);
      around = g.systems.filter((s) => s.empireId === e.id);
      title = e.name;
      about = `Anywhere in ${shortNationName(e.name)} space.`;
    }
  } else {
    const ends = place.kind === 'lane' ? [place.from, place.to] : [place.id];
    around = ends.flatMap((id) => systems.get(id) ?? []);
    title = around.map((s) => s.name).join(' to ');
    for (const s of around) {
      holds(s.empireId, 1);
      if (wild.has(s.id)) regions.add(wild.get(s.id)!);
    }
    const lanes = g.hyperlanes.filter((l) => (place.kind === 'lane' ? ends.includes(l.from) && ends.includes(l.to) : l.from === place.id || l.to === place.id));
    const tier = Math.max(1, ...lanes.map(tierOf));
    traffic = tier / 2;
    about = place.kind === 'lane' ? `Along the ${LANE_TIERS[tier as 1].label.toLowerCase()} between them.` : `In and around the ${title} system.`;
    for (const l of lanes) for (const id of [l.from, l.to]) holds(systems.get(id)?.empireId, 0.35);
  }
  const ids = new Set(around.map((s) => s.id));
  const claimed = around.some((s) => s.empireId);

  for (const w of regions) for (const [text, weight, danger] of WILD_MEETINGS[w.kind](w)) add(`wild-${danger}`, text, weight * (place.kind === 'wild' ? 1.4 : 1), danger);

  const wars = (g.wars ?? []).filter((w) => w.endYear === null);
  for (const [e, near] of nations) {
    const short = shortNationName(e.name);
    const foes = wars.flatMap((w) => (w.aggressorId === e.id || w.aggressorAllyIds.includes(e.id) ? [w.defenderId] : w.defenderId === e.id || w.defenderAllyIds.includes(e.id) ? [w.aggressorId] : [])).flatMap((id) => nation.get(id) ?? []);
    const [small, medium, big] = (['corvettes', 'destroyers', 'cruisers'] as const).map((r) => shipDesign(g, e, r));
    add(`patrol-${e.id}`, `${an(short)} patrol of ${small.className} corvettes running transponder checks${foes.length ? ' and hunting deserters' : ''}`, 5 * near, 2);
    if (small.inService + medium.inService + big.inService === 0) drafts.pop();
    const fleet = g.fleets.find((f) => f.empireId === e.id && f.route.some((id) => ids.has(id)));
    if (fleet) add(`fleet-${e.id}`, `${fleet.name} (${fleet.shipCount} warships) transiting the system under strict comms silence`, 3 * near, foes.length ? 4 : 2);
    const posted = g.armies?.find((a) => a.empireId === e.id && a.planetId && ids.has(a.systemId));
    const known = shipsOf(g, e.id).find((w) => fleet && w.fleetId === fleet.id);
    if (known) add(`ship-${e.id}`, `The ${known.name}, ${WARSHIPS[known.role].label.toLowerCase()} of ${short}, ${winsOf(known) ? `with ${winsOf(known)} kill marks painted under the bridge` : 'fresh from the yards and eager to stop somebody'}`, 2 * near, foes.length ? 4 : 2);
    if (posted) add(`army-${e.id}`, `Off-duty soldiers of the ${posted.name}, ${posted.status === 'Occupying' ? 'who hate this posting and carry their rifles everywhere' : posted.honors.length ? 'with old campaign badges and louder stories' : 'who have never seen a battle and talk of little else'}`, 4 * near, posted.status === 'Occupying' ? 3 : 1);
    if (foes[0]) {
      const theirs = shipDesign(g, foes[0], 'cruisers');
      add(`war-${e.id}`, `${an(theirs.className)} cruiser from ${shortNationName(foes[0].name)} conducting deep commerce raiding`, 5 * near, 5);
      add(`refugee-${e.id}`, `Overcrowded refugee transports fleeing the war with ${shortNationName(foes[0].name)}, short on water and reaction mass`, 4 * near, 1);
      add(`wreck-${e.id}`, `Hulk of ${an(medium.className).replace('A', 'a')} destroyer drifting with one escape pod bay blown open`, 3 * near, 2);
    }
    const banned = e.factions?.find((f) => (f.bannedUntil ?? 0) > g.currentYear);
    if (banned) add(`faction-${e.id}`, `A courier for ${banned.name} (outlawed in ${short}) carrying encrypted data drives`, 3 * near, 2);
    const loud = e.factions?.filter((f) => !f.ruling && f.approval < 40).sort((a, b) => b.support - a.support)[0];
    if (loud) add(`faction-${e.id}`, `Agitators from ${loud.name} distributing anti-government broadsheets at the docks`, 2.5 * near, 1);
    if ((g.dealings ?? []).some((d) => d.sides.includes(e.id) && d.embassy && d.embassy.until === undefined)) add(`envoy-${e.id}`, `A diplomatic courier of ${short} with sealed bags, a nervous escort, and a right to refuse inspection`, 1.5 * near, 1);
    const r = currentRuler(e);
    if (r) add(`court-${e.id}`, `An envoy of ${r.title} ${r.name} traveling under forged transponder papers`, 1.5 * near, 1);
    const faith = g.faiths?.find((f) => f.id === e.stateFaithId);
    if (faith) add(`faith-${faith.id}`, `Pilgrims of ${faith.name} broadcasting liturgy across open traffic channels`, 2.5 * near, 1);
    const laws = e.laws, money = e.finance;
    if (laws?.level.labor === 0) {
      add(`slaves-${e.id}`, `An escorted ${short} penal freighter hauling bonded laborers with sealed cargo airlocks`, 2.5 * near, 3);
      add(`slaves-${e.id}`, `A stolen ${short} lifeboat carrying escaped bonded laborers, running low on oxygen and maintaining radio silence`, 2 * near, 1);
    }
    if (laws?.movement) add(`cause-${e.id}`, `A chartered liner hired by ${laws.movement.name}, packed with delegates bound for the capital of ${short}`, 2 * near, 1);
    if ((laws?.crime ?? 0) > 0.4) add(`crime-${e.id}`, `A heavily armed boarding cutter broadcasting spoofed ${short} customs transponders`, 2.5 * near, 3);
    if (laws?.level.justice === 0) add(`police-${e.id}`, `${an(short)} state security boarding team running unannounced ID sweeps without judicial warrants`, 2 * near, 3);
    if (money && (money.shutOutUntil || money.debt > 1.1)) add(`debt-${e.id}`, `Unpaid ${short} naval crewmen offloading siphoned reaction mass and spare hull parts on the black market`, 2.5 * near, 2);
    add(`tax-${e.id}`, `${an(short)} customs cutter conducting aggressive cargo inspections`, 2 * near * traffic, 1);
  }

  const seen = new Set<string>();
  for (const r of g.tradeRoutes) {
    if (!r.path.some((id) => ids.has(id)) || seen.size >= 3 || seen.has(r.resource)) continue;
    seen.add(r.resource);
    const e = nation.get(r.fromEmpireId);
    if (e) add('trade', `${an(shipDesign(g, e, 'freighter').className)} freighter hauling ${r.resource} to ${systems.get(r.toSystemId)?.name ?? 'the frontier'}, short a flight engineer`, 4 * traffic, 1);
  }
  for (const d of g.dealings ?? []) for (const x of d.disputes) {
    if (x.until === undefined && ids.has(x.systemId)) add('dispute', `Patrols of ${shortNationName(nation.get(x.holder)?.name ?? 'one side')} and ${shortNationName(nation.get(x.claimant)?.name ?? 'the other')} shadowing each other, each ordering you to recognize its authority over ${systems.get(x.systemId)?.name}`, 5, 3);
  }
  for (const c of g.companies ?? []) {
    if (c.until !== undefined || !c.offices.some((id) => ids.has(id))) continue;
    add('firm', c.kind === 'salvage' ? `A tug of ${c.name} that claims every wreck within a day’s flight, including, it says, yours` : c.kind === 'arms' ? `An armored transport of ${c.name}, eager to sell and unwilling to be scanned` : c.kind === 'banking' ? `A courier of ${c.name} with four guards and a case chained to one of them` : `A convoy of ${c.name}, sailing under its own flag and nobody else’s`, 3, c.kind === 'arms' ? 2 : 1);
  }
  for (const w of regions) {
    const b = bandOf(g.bands, w), chief = g.figures?.find((f) => f.id === b?.captainId)?.name;
    if (b) add('band', `${b.name}${chief ? `, led by ${chief}` : ''}, offering a choice between the cargo and the airlock`, 6, 5);
  }
  for (const c of g.crises ?? []) {
    if (c.endYear !== null) continue;
    if (c.kind === 'Plague' && c.systemIds.some((id) => ids.has(id))) add('crisis', `A quarantined transport broadcasting plague beacons with ${c.name} aboard`, 5, 4);
    if (c.empireId && around.some((s) => s.empireId === c.empireId)) add('crisis', `A heavy strike group of ${the(c.name)} sweeping the system`, 7, 5);
  }
  for (const s of around) {
    for (const p of s.planets) {
      for (const w of p.populationBillions > 0 ? p.character?.powers ?? [] : []) {
        const act: Partial<Record<typeof w.kind, [string, number]>> = {
          crime: ['collecting protection fees from freighters', 3], smugglers: ['running dark with transponders disabled', 2], militia: ['boarding passing hulls to requisition supplies', 3], cult: ['recruiting stranded spacers at orbital docks', 2], union: ['picketing a corporate ore carrier', 2], natives: ['shadowing an orbital survey ship', 1],
        };
        const [doing, danger] = act[w.kind] ?? [`operating on ${POWERS[w.kind].label.toLowerCase()} business`, 1];
        add(`power-${w.kind}`, `Agents of ${w.name} from ${p.name}, ${doing}`, (1 + w.strength / 30) / Math.sqrt(around.length), danger);
      }
      const thin = Math.sqrt(around.length);
      if (p.populationBillions > 0) {
        if (p.occupied) add('occupied', `An orbital customs blockade above ${p.name}, with occupation troops sweeping holds for contraband weapons and encrypted comms gear`, 5 / thin, 3);
        if ((p.holy?.pilgrims ?? 0) >= 1) add('holy', `A passenger convoy carrying pilgrims to the ${p.holy!.name} on ${p.name}, clogging local orbital traffic control`, Math.min(5, 1.5 + p.holy!.pilgrims / 15) / thin, 1);
        const ruined = p.ruin ? p.cities?.find((c) => c.until === undefined && inRuins(c)) : undefined;
        if (ruined) add('ruin', `Unlicensed salvage rigs stripping reactor wiring and bulkheads from the ruined district of ${ruined.name} on ${p.name}`, 3 / thin, 2);
        if (p.character?.phenomenon) add('phenomenon', `Overloaded civilian shuttles evacuating ${p.name} ahead of ongoing ${PHENOMENA[p.character.phenomenon.kind].name.toLowerCase()}`, 3 / thin, 1);
      }
      const life = p.character?.life;
      if (life?.state === 'wild' && place.kind === 'star') add('life', `On ${p.name}: ${life.name}. ${LIFE[life.kind].what}`, 3, 3);
    }
  }
  for (const f of g.figures ?? []) {
    if (f.died !== null || f.until <= g.currentYear || f.captive || !ids.has(f.systemId)) continue;
    add(`figure-${f.id}`, `${f.name}, a well-known ${ROLES[f.role].label.toLowerCase()}, booking private transit under forged identity papers`, 2 / Math.sqrt(around.length), 1);
  }
  if (!claimed && place.kind !== 'wild') add('free', 'Armed independent prospectors claiming salvage rights to the belt', 4, 2);
  add('odd', 'An automated distress beacon looping an SOS from a wreck years old', 2, 2);
  add('odd2', 'An independent free trader swapping spare parts for current jump-lane telemetry', 3 * Math.max(0.6, traffic), 1);
  add('odd3', 'An adrift escape pod with depleted air tanks and an intact flight recorder', 2, 2);
  add('odd4', 'Clear space and routine traffic chatter; minor fuel-line maintenance needed', 3, 1);
  add('odd5', 'A coolant leak in the drive core forces an unscheduled stop at the nearest port', 3, 2);
  add('odd6', 'A jettisoned cargo canister tagged with a forged manifest matching a local syndicate', 1, 2);

  // Ten entries, likely ones first, no more than two of a kind
  const rng = new PRNG(hashString(`${g.config.seed}|${JSON.stringify(place)}|${roll}|encounters`));
  const chosen: Draft[] = [];
  const pool = [...drafts];
  while (chosen.length < 10 && pool.length) {
    const d = rng.pickWeighted(pool.map((value) => ({ value, weight: value.weight })));
    pool.splice(pool.indexOf(d), 1);
    if (chosen.filter((c) => c.topic === d.topic).length < 2) chosen.push(d);
  }
  chosen.sort((a, b) => b.weight - a.weight);
  const all = chosen.reduce((n, d) => n + d.weight, 0);
  const share = chosen.map((d) => Math.max(1, Math.round((d.weight / all) * DICE)));
  // Rounding must still fill the die exactly
  for (let off = share.reduce((a, b) => a + b, 0) - DICE, i = 0; off !== 0; i = (i + 1) % share.length) {
    if (off < 0) share[i]++, off++;
    else if (share[i] > 1) share[i]--, off--;
  }
  let at = 1;
  return { title, about, rows: chosen.map((d, i) => ({ from: at, to: (at += share[i]) - 1, text: d.text, danger: d.danger, topic: d.topic })) };
}

export const DANGER_WORDS = ['', 'Harmless', 'Tricky', 'Risky', 'Dangerous', 'Deadly'];
