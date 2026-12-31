import { hashString } from '../sim/prng';
import { companiesAt, COMPANY_KINDS, trading, worthText } from '../sim/companies';
import { dealingsWith, disputeText, PLOTS } from '../sim/diplomacy';
import { communitiesOn, WHY_CAME } from '../sim/migrants';
import { headcount, plural, shortNationName } from '../sim/narrative';
import { upper } from '../sim/util';
import { speak } from '../sim/tongue';
import { hex } from '../render/plan';
import { shipDesign } from '../render/shipDesign';
import type { BorderDispute, Community, Company, GalaxyData, Hostage, PirateBand, Planet, PlanetBiome, Plot, PlotKind, StarSystem, WildRegion } from '../types/galaxy';
import { branchOf, buildingOn, HOUSES, type Building } from './buildings';
import { inOrbit, map, nationOf, onWorld, ownerOf, pickOf, setting, starOf, styleOf, toneOf, type Group } from './common';
import type { Named } from './land';
import type { BattleMap } from './maps';
import { rgb, scale } from './tile';

/**
 * Battle maps for people with business far from home: companies, diplomats, migrants, pirates, and spies.
 * They build the way they do at home, whoever owns the ground.
 */

const hue = (h: number, s: number, l: number) => `#${[0, 8, 4].map((n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('')}`;
/** A company's own color, on its flags, floors, and ships */
export const livery = (c: Pick<Company, 'id'>): string => { const h = hashString(`${c.id}|livery`); return hue(h % 360, 0.34 + (h % 7) * 0.03, 0.36 + (h % 5) * 0.03); };
/** The world of a star where business is done */
export const mainWorld = (s: StarSystem | undefined): Planet | undefined => s && [...s.planets].sort((a, b) => b.populationBillions - a.populationBillions).find((p) => p.populationBillions > 0);
const figure = (g: GalaxyData, id: string | undefined) => g.figures?.find((f) => f.id === id);

/** What a company has at a star: its head office, or a branch. */
export function officeMap(g: GalaxyData, c: Company, systemId: string, biome?: PlanetBiome, id = `firm-${c.id}`): BattleMap | null {
  const system = starOf(g, systemId), planet = mainWorld(system) ?? system?.planets.find((p) => !/Giant/.test(p.biome)), head = c.seatId === systemId, shut = !trading(c);
  if (!planet) return null;
  const works = head ? HOUSES[c.kind] : branchOf(c.kind), founder = figure(g, c.founderId), about = shut ? `Shuttered since Year ${c.until}` : head ? `${COMPANY_KINDS[c.kind].what}. Worth ${worthText(c.worth)}` : `One of ${plural(c.offices.length, 'office')}`;
  const facts: [string, string][] = [['Company', c.name], ['Founded', `Year ${c.founded}${founder ? `, by ${founder.name}` : ''}`]];
  // It builds in the manner of the people who founded it
  return map(id, head ? `${COMPANY_KINDS[c.kind].label}: ${c.name}` : `Office of ${c.name}`, onWorld(g, id, planet, { title: `${head ? 'Head office' : 'Office'} of ${c.name}, ${planet.name}`, about, empire: nationOf(g, c.first.empireId) ?? ownerOf(g, planet), tint: livery(c), tone: works.tone, wear: shut ? 0.85 : undefined, facts }, biome), { kind: 'works', works }, shut ? {} : { state: c.kind === 'arms' && head ? 'held' : undefined });
}
/** A company's freighter, or the tug or armed transport that does its work */
export function companyShip(g: GalaxyData, c: Company, at?: StarSystem): BattleMap | null {
  const system = at ?? starOf(g, c.seatId), e = nationOf(g, c.first.empireId) ?? nationOf(g, c.hostId);
  if (!e) return null;
  const d = shipDesign(g, e, 'freighter');
  return map(`ship-${c.id}`, c.kind === 'salvage' ? 'Salvage ship' : c.kind === 'arms' ? 'Armed transport' : c.kind === 'banking' ? 'Courier' : 'Freighter', inOrbit(setting(g, `${c.id}|ship`, system, { title: `Ship of ${c.name}`, about: `A ${d.className} freighter in company colors. ${COMPANY_KINDS[c.kind].what}`, empire: e, tint: livery(c), wear: c.kind === 'banking' ? 0.08 : c.kind === 'salvage' ? 0.6 : 0.3, facts: [['Company', c.name]] }), system), { kind: 'ship', role: 'freighter', deck: 'whole' });
}
const DOING: Record<Company['kind'], [Building, string]> = { shipping: ['warehouse', 'Company warehouse'], mining: ['minehead', 'Company mine'], banking: ['archive', 'Records house'], arms: ['plant', 'Weapons works'], goods: ['warehouse', 'Company warehouse'], salvage: ['dock', 'Breakers’ yard'] };
export function companyMaps(g: GalaxyData, c: Company): Group[] {
  const planet = mainWorld(starOf(g, c.seatId)), head = officeMap(g, c, c.seatId), out: BattleMap[] = head ? [head] : [], [kind, label] = DOING[c.kind];
  if (planet) out.push({ ...buildingOn(g, planet, `works-${c.id}`, kind, { title: `${label} of ${c.name}`, about: c.log.at(-1)?.text ?? '', tint: livery(c), facts: [['Company', c.name]], wear: trading(c) ? undefined : 0.85 }), label });
  const ship = trading(c) ? companyShip(g, c) : null;
  if (ship) out.push(ship);
  const away = c.offices.filter((id) => id !== c.seatId).slice(0, 8).flatMap((id) => { const m = officeMap(g, c, id, undefined, `office-${id}`); return m ? [{ ...m, label: starOf(g, id)!.name }] : []; });
  return [...(out.length ? [{ title: c.name, maps: out }] : []), ...(away.length ? [{ title: 'Offices elsewhere', maps: away }] : [])];
}

// ---------------------------------------------------------------- diplomats

/** The embassy of one nation in the capital of another. */
export function embassyMap(g: GalaxyData, planet: Planet, hostId: string, guestId: string, since: number, until?: number, biome?: PlanetBiome): BattleMap | null {
  const guest = nationOf(g, guestId), host = nationOf(g, hostId);
  if (!guest || !host) return null;
  const name = shortNationName(guest.name);
  return { ...buildingOn(g, planet, `embassy-${guest.id}`, 'embassy', { title: `Embassy of ${name}, ${planet.name}`, about: until === undefined ? `Open since Year ${since}. The law of ${shortNationName(host.name)} stops at the gate` : `Closed since Year ${until}. A caretaker, and dust sheets`, empire: guest, wear: until === undefined ? undefined : 0.7, facts: [['Accredited to', host.name]] }, biome), label: `Embassy of ${name}` };
}
export function embassiesAt(g: GalaxyData, planet: Planet, biome?: PlanetBiome): BattleMap[] {
  const host = ownerOf(g, planet);
  if (!host || host.capitalSystemId !== planet.systemId || mainWorld(starOf(g, planet.systemId))?.id !== planet.id) return [];
  return dealingsWith(g, host.id).filter((d) => d.embassy).sort((a, b) => Number(a.embassy!.until !== undefined) - Number(b.embassy!.until !== undefined) || a.embassy!.since - b.embassy!.since).slice(0, 5)
    .flatMap((d) => embassyMap(g, planet, host.id, d.sides.find((x) => x !== host.id)!, d.embassy!.since, d.embassy!.until, biome) ?? []);
}
/** Where talks between two nations are held. */
export function summitMap(g: GalaxyData, aId: string, bId: string, key: string, about: string): BattleMap | null {
  const a = nationOf(g, aId), b = nationOf(g, bId), planet = mainWorld(starOf(g, a?.capitalSystemId ?? '')) ?? mainWorld(starOf(g, b?.capitalSystemId ?? ''));
  return a && b && planet ? buildingOn(g, planet, `summit-${key}`, 'summit', { title: `Talks between ${shortNationName(a.name)} and ${shortNationName(b.name)}`, about, facts: [['Guests', b.name]] }) : null;
}
/** Where somebody is kept so that a peace will be. */
export function hostageMap(g: GalaxyData, h: Hostage): BattleMap | null {
  const at = nationOf(g, h.at), from = nationOf(g, h.from), planet = mainWorld(starOf(g, at?.capitalSystemId ?? ''));
  return at && planet ? { ...buildingOn(g, planet, `hostage-${h.since}-${h.from}`, 'gilded', { title: `House where ${h.name} is kept`, about: `Sent by ${shortNationName(from?.name ?? 'a lost nation')} in Year ${h.since}, and due home in Year ${h.due}`, facts: [['Hostage', h.name]] }), label: `House of ${h.name}` } : null;
}

/** A star that two nations call theirs: the post on the ground, and the patrols above it. */
export function disputeMaps(g: GalaxyData, x: BorderDispute): BattleMap[] {
  const system = starOf(g, x.systemId), holder = nationOf(g, x.holder), claimant = nationOf(g, x.claimant), out: BattleMap[] = [];
  if (!system || !holder || !claimant) return out;
  const planet = mainWorld(system) ?? system.planets.find((p) => !/Giant/.test(p.biome)), about = disputeText(g, x).what, facts: [string, string][] = [['Claimed by', claimant.name]];
  if (planet) out.push({ ...buildingOn(g, planet, `border-${x.claimant}`, 'customs', { title: `Border post on ${planet.name}`, about, empire: holder, facts }), state: 'held' });
  out.push(map(`patrols-${x.claimant}`, 'Two patrols', { ...inOrbit(setting(g, `${system.id}|${x.claimant}|patrols`, system, { title: `Standoff over ${system.name}`, about, empire: holder, facts }), system, planet) }, { kind: 'boarding', role: 'corvettes', theirs: 'corvettes', other: setting(g, `${system.id}|${x.claimant}|theirs`, system, { title: '', about: '', empire: claimant }) }));
  return out;
}

// ---------------------------------------------------------------- spies

/** What kind of place each kind of plot is carried out in */
const AIMED: Record<PlotKind, Building> = { sabotage: 'dock', theft: 'lab', bribery: 'villa', incitement: 'union', assassination: 'hall', leak: 'archive', piracy: 'warehouse' };
export function plotMaps(g: GalaxyData, p: Plot): BattleMap[] {
  const planet = mainWorld(starOf(g, p.systemId)), agent = figure(g, p.agentId);
  if (!planet) return [];
  const told = p.exposed !== undefined ? `Found in Year ${p.exposed}` : 'Nobody has found it yet', facts: [string, string][] = [['Operation', PLOTS[p.kind]], ...(agent ? [['Run by', agent.name] as [string, string]] : [])];
  return [
    { ...buildingOn(g, planet, `cell-${p.id}`, 'safehouse', { title: `Safe house on ${planet.name}`, about: `${told}. From here, ${p.text}`, facts, wear: p.exposed !== undefined ? 0.75 : 0.55 }), label: 'Safe house' },
    { ...buildingOn(g, planet, `target-${p.id}`, AIMED[p.kind], { title: `Scene of the operation of Year ${p.year}`, about: upper(p.text), facts }), label: `Target: ${PLOTS[p.kind].toLowerCase()}` },
  ];
}

// ---------------------------------------------------------------- people far from home

const QUARTER: Named[][] = [
  [['Home kitchen'], ['Dining room canteen']], [['Money transfer office', 'Part of every wage goes home'], ['Strong room']], [['Tea house bar', 'News from home, a month old'], ['Kitchen']], [['Lodging house bunks', 'Nine beds, three shifts'], ['Washroom'], ['Kitchen']], [['Tailor workshop'], ['Stock room store']],
  [['Hiring office', 'Work by the day, paid by the day']], [['Grocer’s shop', 'Things nobody else here would eat'], ['Cold store']], [['Language school class'], ['Office']], [['Barber shop', 'Also letters, teeth, and advice']], [['Community great hall', 'Weddings, wakes, and committee meetings'], ['Kitchen']], [['Pawn shop'], ['Strong room']],
];
/** The streets a community lives in, and what it has built for itself there. */
export function communityMaps(g: GalaxyData, c: Community, biome?: PlanetBiome): BattleMap[] {
  const planet = starOf(g, c.systemId)?.planets.find((p) => p.id === c.planetId), from = nationOf(g, c.from);
  if (!planet || !from) return [];
  const host = ownerOf(g, planet), rng = pickOf(`${c.id}|quarter`), faith = g.faiths?.find((f) => f.id === c.faithId), tongue = g.languages?.find((l) => l.id === c.languageId)?.tongue, word = () => (tongue ? speak(rng, tongue, 'family') : '');
  const home = shortNationName(from.name), poor = host?.laws?.level.citizenship === 0 || c.why !== 'work', gone = c.until !== undefined, last = g.config.historyYears, wild = c.log.some((l) => /riot/i.test(l.text) && last - l.year <= 50);
  const facts: [string, string][] = [['Came from', from.name], ['People', upper(headcount(gone ? c.peak : c.people))]], look = { empire: from, tone: poor ? 'poor' as const : toneOf(planet) === 'rich' ? 'plain' as const : toneOf(planet), facts, wear: gone ? 0.85 : undefined };
  const shops = rng.shuffle([...QUARTER]).map((plan) => plan.map(([name, note], i): Named => [name, i || !tongue || !rng.chance(0.6) ? note : `${word()}${note ? `: ${note[0].toLowerCase()}${note.slice(1)}` : ''}`]));
  if (faith) shops.push([[`Chapel of ${faith.name}`, 'Built before the streets were paved'], ['Office']]);
  const color = rgb(hex(from.color, '#c79a3c')), cloth = [color, scale(color, 0.55), rgb('#d8a23c')], out: BattleMap[] = [
    map(`quarter-${c.id}`, gone ? `Emptied quarter: ${c.name}` : c.name, onWorld(g, `quarter-${c.id}`, planet, { title: `${c.name}, ${planet.name}`, about: gone ? `Empty since Year ${c.until}. ${c.log.at(-1)?.text ?? ''}` : `People who came from ${home} ${WHY_CAME[c.why]}`, ...look }, biome), { kind: 'town', town: { level: planet.populationBillions > 0.02 ? 'metropolis' : 'town', shops, crossing: true, tone: look.tone, stalls: gone ? 0 : 5, cloth: gone ? undefined : cloth } }, { state: wild ? 'fought' : 'quiet' }),
  ];
  if (gone) return out;
  if (c.exiled !== undefined || c.legion) out.push({ ...buildingOn(g, planet, `exiles-${c.id}`, 'exilehall', { title: `Exiles’ hall, ${c.name}`, about: c.legion ? `Where the ${c.legion} signs its volunteers` : `Their nation was gone by Year ${c.exiled}. They still hold elections`, ...look }, biome), label: 'Exiles’ hall' });
  if (c.why === 'war' && last - c.since <= 75 && !/Giant/.test(planet.biome)) out.push(map(`camp-${c.id}`, 'Refugee camp', onWorld(g, `camp-${c.id}`, planet, { title: `Camp of refugees from ${home}`, about: 'It was meant to stand for one winter', ...look, tone: 'poor', wear: 0.6 }, biome), { kind: 'wild', what: 'camp', who: 'squatters' }));
  return out;
}

// ---------------------------------------------------------------- pirates

const HAVEN: Named[] = [
  ['Black market concourse', 'Everything here belonged to somebody'], ['Prize hold', 'Sorted by how hard it is to sell'], ['Ransom cells', 'Clean, because damaged people fetch less'], ['Repair hangar', 'Three ships being made into two'], ['Tavern bar', 'Weapons on the hook by the door'],
  ['Crew bunks'], ['Galley'], ['Surgeon’s medbay', 'Sober until noon'], ['Gun battery', 'Pointed at the way in'], ['Life support', 'Held together with tape'], ['Reactor'], ['Washroom'],
];
/** Who sails from a haven, what they sail in, and what they have taken. */
export function bandMaps(g: GalaxyData, b: PirateBand, w: WildRegion | undefined, decks: (id: string) => BattleMap[]): BattleMap[] {
  const system = starOf(g, w?.lairSystemId ?? w?.systemIds[0] ?? ''), captain = figure(g, b.captainId), chief = captain && captain.died === null ? captain.name : undefined, gone = b.until !== undefined;
  if (!system) return [];
  // They live in whatever was nearest, and paint it
  const near = [...g.empires].filter((e) => e.status !== 'Extinct').map((e) => { const s = starOf(g, e.capitalSystemId); return { e, d: s ? Math.hypot(s.x - system.x, s.y - system.y) : 1e9 }; }).sort((x, y) => x.d - y.d)[0]?.e ?? null, tint = hue(hashString(b.id) % 40, 0.6, 0.38), them = { name: b.name, note: chief ? `Under ${chief}` : 'Between captains, and touchy about it' };
  const facts: [string, string][] = [['Crew', b.name], ...(chief ? [['Captain', chief] as [string, string]] : []), ['Ships', String(b.ships)], ['Great raids', String(b.prizes)]], look = { tint, style: styleOf(g, near), wear: gone ? 0.95 : 0.68, facts };
  const rooms: Named[] = [HAVEN[0], [`${chief ? 'Captain’s' : 'Empty'} cabin`, chief ? `${chief} sleeps with the lights on` : 'Three people have moved in, and out again'], ...HAVEN.slice(1).map(([n, t]): Named => [n, n === 'Prize hold' && b.prizes ? `From ${plural(b.prizes, 'great raid')}, sorted by how hard it is to sell` : t])];
  const out: BattleMap[] = [map('haven', 'Pirate haven', inOrbit(setting(g, `${b.id}|haven`, system, { title: `Haven of ${b.name.replace(/^The /, 'the ')}`, about: gone ? `Stormed or abandoned, Year ${b.until}` : b.log.at(-1)?.text ?? 'No beacon, and no questions', ...look }), system), { kind: 'station', station: { label: 'Haven', layout: hashString(b.id) % 2 ? 'wheel' : 'spine', rooms: rooms.map(([n, t]) => [n, t ?? '']), outside: 'tank' } }, { others: them })];
  for (const s of (g.warships ?? []).filter((x) => x.bandId === b.id && !x.wreck)) for (const m of decks(s.id).slice(0, 2)) out.push({ ...m, id: `${s.id}/${m.id}`, label: `The ${s.name}: ${m.label.toLowerCase()}`, set: { ...m.set, tint: hex(tint, tint), wear: 0.6, facts: [...facts, ...m.set.facts] }, others: them });
  return out;
}

// ---------------------------------------------------------------- everything of the kind on one world

/** Offices, embassies, quarters, and secrets on the main world of a star. */
export function affairsOn(g: GalaxyData, planet: Planet): Group[] {
  const system = starOf(g, planet.systemId), main = mainWorld(system)?.id === planet.id, last = g.config.historyYears, out: Group[] = [], add = (title: string, maps: (BattleMap | null)[]) => { const all = maps.filter((m) => !!m); if (all.length) out.push({ title, maps: all }); };
  if (main) add(`Companies on ${planet.name}`, companiesAt(g, planet.systemId).slice(0, 5).map((c) => officeMap(g, c, planet.systemId)));
  add(`Communities on ${planet.name}`, communitiesOn(g, planet.id).slice(0, 3).flatMap((c) => communityMaps(g, c)));
  if (!main) return out;
  const host = ownerOf(g, planet), capital = !!host && host.capitalSystemId === planet.systemId, dealings = host ? dealingsWith(g, host.id) : [];
  add(`Diplomacy on ${planet.name}`, [...embassiesAt(g, planet), ...(capital ? dealings.flatMap((d) => d.hostages).filter((h) => h.until === undefined && h.at === host.id).map((h) => hostageMap(g, h)) : []), ...dealings.flatMap((d) => d.disputes).filter((x) => x.systemId === planet.systemId && x.until === undefined).flatMap((x) => disputeMaps(g, x))]);
  add(`Plots on ${planet.name}`, (g.plots ?? []).filter((p) => p.systemId === planet.systemId && last - p.year <= 150).slice(-2).flatMap((p) => plotMaps(g, p)));
  return out;
}
