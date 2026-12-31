import { hardest } from '../sim/landings';
import { formatPeople } from '../sim/util';
import { featureSite, lifeSite, moodOf, mysterySite, phenomenonSite, scarSite, type Site } from './world';
import type { ScarKind } from '../sim/features';
import { cultureOf } from '../sim/cultures';
import { cityCount, cityShares, inRuins } from '../sim/cities';
import { appearanceOf, LIFE, moonWorld, MYSTERIES, PHENOMENA, POWERS } from '../sim/features';
import { shortNationName } from '../sim/narrative';
import { hashString, PRNG } from '../sim/prng';
import { SURFACE_H, SURFACE_W, TERRAIN_KEYS, type Place, type Surface, type Terrain } from '../sim/surface';
import { SPECTRAL_META } from '../sim/systems';
import { speak } from '../sim/tongue';
import { WILD_KINDS } from '../sim/wilds';
import type { Encounter, EncounterPlace } from '../gm/encounters';
import type { Hook } from '../gm/hooks';
import { buildStyle, hex, type BuildStyle } from '../render/plan';
import { shipDesign, yardOf, type ShipRole } from '../render/shipDesign';
import { moonBasePlan, stationKind, stationPlan } from '../render/stationPlan';
import type { Empire, GalaxyData, HistoryEvent, LocalPowerKind, Moon, Planet, PlanetBiome, SpaceStation, SpecialtyKind, StarSystem, Warship, WildRegion } from '../types/galaxy';
import { cityLand, homeOf, levelOf, type Era, type Level } from './home';
import type { Camper } from './country';
import type { BattleMap, Make } from './maps';
import type { Named, Works } from './land';
import type { Setting } from './setting';
import type { RGB } from './tile';
import type { Works as Station } from './stations';
import { DECKS, decksOf } from './decks';

/**
 * Which battle maps a place of the galaxy offers, and what is known about it that shows on them: who built it,
 * how rich or ruined it is, what grows around it, and the star above.
 */

type Tone = Works['tone'];
const NOBODY = '#7f8b9c';
const pickOf = (seed: string) => new PRNG(hashString(seed));
const nationOf = (g: GalaxyData, id: string | null | undefined): Empire | null => g.empires.find((e) => e.id === id) ?? null;
const styleOf = (g: GalaxyData, e: Empire | null): BuildStyle => buildStyle(g.species.find((s) => s.id === e?.speciesId), e);
const starOf = (g: GalaxyData, id: string) => g.systems.find((s) => s.id === id);
const tones: Record<Tone, number> = { rich: 0.08, plain: 0.35, poor: 0.62 };

// ---------------------------------------------------------------- the ground

/** What the map of the world shows at a place, as ground to stand on. */
const GROUND: Partial<Record<Terrain, PlanetBiome>> = {
  forest: 'Continental', jungle: 'Tropical', taiga: 'Alpine', tundra: 'Tundra', ice: 'Arctic', seaIce: 'Arctic', grass: 'Continental', scrub: 'Savanna', desert: 'Desert', mountain: 'Alpine',
  ash: 'Tomb', acid: 'Toxic', haze: 'Toxic', crag: 'Toxic', lava: 'Molten', basalt: 'Molten', cinder: 'Molten', dust: 'Barren', regolith: 'Barren', frost: 'Frozen', crust: 'Frozen',
};
/** Worlds that look alike everywhere, whatever the map says */
const WHOLE = new Set<PlanetBiome>(['Ecumenopolis', 'Gaia', 'Relic', 'Tomb', 'GasGiant', 'IceGiant', 'Shattered', 'Barren', 'BarrenCold', 'Frozen', 'Molten', 'Toxic']);

function groundAt(planet: Planet, surface: Surface | null, place: Pick<Place, 'lat' | 'lon'> | null): PlanetBiome {
  if (!surface || !place || WHOLE.has(planet.biome)) return planet.biome;
  const votes = new Map<PlanetBiome, number>();
  for (let r = 0; r < 5; r++) for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2, lat = place.lat + Math.sin(a) * r, lon = place.lon + (Math.cos(a) * r) / Math.max(0.2, Math.cos((place.lat * Math.PI) / 180));
    const x = Math.floor(((((lon + 180) % 360) + 360) % 360 / 360) * SURFACE_W) % SURFACE_W, y = Math.max(0, Math.min(SURFACE_H - 1, Math.floor(((90 - lat) / 180) * SURFACE_H)));
    const b = GROUND[TERRAIN_KEYS[surface.terrain[y * SURFACE_W + x]]];
    if (b) votes.set(b, (votes.get(b) ?? 0) + 1 / (r + 1));
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? planet.biome;
}

function landOf(planet: Planet, biome = planet.biome): NonNullable<Setting['land']> {
  const a = appearanceOf(planet), flora = a.flora && !['Arctic', 'Frozen', 'Barren', 'BarrenCold', 'Molten', 'Shattered'].includes(biome) ? (a.flora.map((v) => v / 255) as unknown as RGB) : undefined;
  return { biome, flora, wet: Math.max(0.35, Math.min(1.7, 0.5 + planet.hydrospherePct / 80)) * a.wet || 1, airless: planet.atmosphere === 'None' || planet.atmosphere === 'Trace' };
}

/** What a world looks like from a window in orbit */
const FROM_ORBIT: Record<PlanetBiome, string> = {
  Desert: '#c99a5c', Arid: '#b8824e', Savanna: '#a99a54', Ocean: '#2f6fa8', Continental: '#4a7f8c', Tropical: '#3d8a5c', Arctic: '#c4dbe6', Alpine: '#8ea4a8', Tundra: '#8d9488', Gaia: '#4aa58a', Tomb: '#7a705f', Relic: '#7d8a74', Ecumenopolis: '#5b6480',
  Molten: '#c4562a', Toxic: '#9aa03a', Barren: '#8b8178', BarrenCold: '#9aa0a6', Frozen: '#b9d6e6', GasGiant: '#c99a6c', IceGiant: '#7fbfd0', Shattered: '#7a6a66',
};

// ---------------------------------------------------------------- settings

interface Look { title: string; about: string; empire?: Empire | null; tone?: Tone; wear?: number; style?: BuildStyle; tint?: string; facts?: [string, string][] }

function setting(g: GalaxyData, seed: string, system: StarSystem | undefined, l: Look): Setting {
  const e = l.empire ?? null;
  return {
    seed: `${g.config.seed}|${seed}`, title: l.title, about: l.about, facts: [...(e ? [['Held by', e.name] as [string, string]] : []), ...(l.facts ?? [])],
    yard: e ? yardOf(e) : undefined, style: l.style ?? styleOf(g, e), tint: hex(l.tint ?? e?.color, NOBODY), wear: l.wear ?? tones[l.tone ?? 'plain'], time: 'day', sun: system ? SPECTRAL_META[system.spectralClass].color : undefined,
  };
}
const onWorld = (g: GalaxyData, seed: string, planet: Planet, l: Look, biome?: PlanetBiome): Setting => ({ ...setting(g, `${planet.id}|${seed}`, starOf(g, planet.systemId), l), land: landOf(planet, biome), mood: moodOf(planet) });
/** The place something a world is known for looks like from close by. */
function siteMap(g: GalaxyData, planet: Planet, s: Site | null, at = '', biome?: PlanetBiome, more: Partial<Look> = {}): BattleMap[] {
  if (!s) return [];
  const empire = ownerOf(g, planet), id = `${at}${s.id}`;
  // A mind of many bodies goes on no pilgrimages
  const of = s.of.who === 'shrine' && empire?.authority === 'Gestalt' ? { ...s.of, who: 'survey' as const } : s.of;
  return [map(id, s.label, { ...onWorld(g, id, planet, { title: s.title, about: s.about, empire, wear: 0.45, ...more }, biome), time: s.time }, { kind: 'wonder', of }, { state: of.who === 'guard' ? 'held' : 'quiet' })];
}
/** What a disaster or a war left behind. */
function scarMaps(g: GalaxyData, planet: Planet, s: { kind: ScarKind; year: number }, at = '', biome?: PlanetBiome): BattleMap[] {
  const empire = ownerOf(g, planet);
  if (s.kind !== 'front') return siteMap(g, planet, scarSite(planet, s.kind, !!empire), at, biome);
  return /Giant/.test(biome ?? planet.biome) ? [] : [map(`${at}scar-front`, 'Old front line', onWorld(g, `${at}scar-front`, planet, { title: `Old front line on ${planet.name}`, about: `Nobody has farmed here since the fighting of Year ${s.year}`, empire, wear: 0.95 }, biome), { kind: 'wild', what: 'battle' })];
}
const inOrbit = (s: Setting, system: StarSystem | undefined, planet?: Planet): Setting => {
  const p = planet ?? system?.planets.find((x) => x.populationBillions > 0) ?? system?.planets[0];
  return p ? { ...s, planet: FROM_ORBIT[p.biome] } : s;
};
const map = (id: string, label: string, set: Setting, make: Make, more: Partial<BattleMap> = {}): BattleMap => ({ id, label, set, make, ...more });
/** The same map found in another state, or with someone else in it */
export const meeting = (m: BattleMap, name: string, note: string, state: BattleMap['state'] = 'quiet'): BattleMap => ({ ...m, others: { name, note }, state });

// ---------------------------------------------------------------- what people build

const works = (heart: Named, rooms: Named[], yard: string[], around: Works['around'], more: Partial<Works> = {}): Works => ({ heart, rooms: [...rooms, ['Washroom']], yard, around, tone: 'plain', ...more });
const BUILDINGS = {
  plant: works(['Assembly hall', 'Line robots that do not stop for people'], [['Machine workshop', 'Spare arms and cutting tools'], ['Line control room', 'Every machine on the floor answers to it'], ['Parts store'], ['Shift office', 'Rosters, fines, and a safe'], ['Canteen'], ['Locker stores']], ['truck', 'container', 'container', 'container', 'tank', 'crate', 'barrels', 'orepile'], 'fence', { sheds: [['Guard post'], ['Power house generator', 'Cut this and the line stops']] }),
  foundry: works(['Furnace hall', 'Heat, noise, and open crucibles'], [['Casting floor foundry', 'Molds still cooling'], ['Ore crusher'], ['Furnace control room', 'Behind thick glass'], ['Slag store'], ['Shift office'], ['Canteen']], ['orepile', 'orepile', 'orepile', 'container', 'truck', 'tank', 'pipes', 'barrels'], 'fence', { size: [28, 15], sheds: [['Coolant plant'], ['Workshop']] }),
  power: works(['Reactor hall', 'Shielded, and hotter than the gauges say'], [['Capacitor bank', 'Do not touch the cages'], ['Grid control room', 'Lights of a whole province'], ['Coolant pumps'], ['Workshop'], ['Crew berths'], ['Office']], ['solar', 'solar', 'solar', 'solar', 'tank', 'pipes', 'dish', 'floodlight'], 'fence', { sheds: [['Guard post'], ['Transformer power house']] }),
  lab: works(['Main laboratory', 'Several benches cleared in a hurry'], [['Specimen vault', 'Labels turned to the wall'], ['Data archive servers'], ['Clean room lab', 'Suits required'], ['Office of the director'], ['Lecture hall'], ['Canteen'], ['Store']], ['dish', 'dish', 'rover', 'tank', 'container', 'bench', 'lamppost'], 'fence', { tone: 'rich' }),
  base: works(['Command center', 'Maps, screens, and one very secure line'], [['Barracks', 'Bunks for forty'], ['Armory', 'Two locks, two officers'], ['Infirmary'], ['Mess hall'], ['Kitchen'], ['Brig'], ['Supply store']], ['rover', 'rover', 'floodlight', 'floodlight', 'sandbags', 'sandbags', 'sandbags', 'container'], 'wall', { sheds: [['Guard post'], ['Guard post'], ['Motor garage']] }),
  dock: works(['Slipway hangar', 'A hull on the blocks, plates half on'], [['Plate mill', 'Presses the length of a house'], ['Drafting workshop'], ['Engine test lab'], ['Foreman’s office'], ['Fuel store'], ['Canteen']], ['container', 'container', 'truck', 'robotarm', 'tank', 'tank', 'hullplate', 'hullplate', 'crate'], 'fence', { size: [30, 15], sheds: [['Guard post'], ['Welding workshop']] }),
  depot: works(['Munitions magazine', 'Racked torpedoes and a strict rule about sparks'], [['Small arms armory'], ['Bonded vault'], ['Loading control room'], ['Guard barracks'], ['Cargo store'], ['Office']], ['container', 'container', 'container', 'truck', 'truck', 'sandbags', 'crate', 'floodlight'], 'wall', { sheds: [['Guard post'], ['Guard post']] }),
  prison: works(['Cell block A', 'Doors that all open from one desk'], [['Cell block B', 'Long sentences'], ['Solitary block'], ['Control tower', 'Sees every door'], ['Guard barracks'], ['Visitors’ office'], ['Mess hall'], ['Kitchen'], ['Infirmary']], ['floodlight', 'floodlight', 'floodlight', 'rover', 'bench', 'container'], 'wall', { size: [28, 14], sheds: [['Guard post'], ['Guard post']] }),
  archive: works(['Records archive', 'Shelves to the ceiling, and one missing volume'], [['Registry office', 'Forms in triplicate'], ['Server room'], ['Reading library'], ['Sealed vault', 'Opened by order only'], ['Court office'], ['Clerks’ canteen']], ['bench', 'bench', 'statue', 'plant', 'rover', 'lamppost'], 'none', { tone: 'rich' }),
  ward: works(['Main ward', 'Beds in rows, some behind curtains'], [['Surgery', 'Autodoc and two tables'], ['Isolation ward', 'Sealed from outside'], ['Medicine vault'], ['Laboratory'], ['Doctors’ office'], ['Kitchen'], ['Water plant']], ['rover', 'rover', 'bench', 'plant', 'tank', 'lamppost'], 'none', { tone: 'rich' }),
  core: works(['Processor core', 'It has noticed you'], [['Server gallery'], ['Capacitor bank'], ['Coolant plant'], ['Drone workshop'], ['Sensor control'], ['Parts store']], ['mast', 'mast', 'dish', 'dish', 'tank', 'pipes', 'solar'], 'fence'),
  temple: works(['Great sanctuary', 'Quiet enough to hear a coat brush the pews'], [['Side chapel'], ['Reliquary', 'What the pilgrims come for'], ['Scriptorium library'], ['Pilgrim hostel bunks'], ['Refectory'], ['Quarters of the clergy']], ['statue', 'statue', 'brazier', 'brazier', 'bench', 'bench', 'well', 'plant'], 'wall', { tone: 'rich' }),
  resort: works(['Grand atrium concourse', 'Fountains, music, and nobody looking up'], [['Casino floor', 'The house wins'], ['Thermal baths'], ['Private suite'], ['Corner suite', 'Booked under another name'], ['Cocktail bar'], ['Kitchen'], ['Security office']], ['fountain', 'plant', 'plant', 'bench', 'bench', 'rover', 'stall', 'lamppost'], 'none', { tone: 'rich' }),
  hall: works(['Audience hall', 'One raised seat and a great deal of floor'], [['Council chamber of state'], ['Private quarters'], ['Office of the secretary'], ['Guard room'], ['Archive'], ['Kitchen'], ['Lounge']], ['statue', 'fountain', 'bench', 'bench', 'plant', 'plant', 'rover', 'lamppost'], 'wall', { tone: 'rich', size: [28, 15] }),
  villa: works(['Reception lounge', 'Old furniture and older portraits'], [['Private quarters'], ['Study library'], ['Kitchen'], ['Wine store'], ['Guard room'], ['Winter garden']], ['fountain', 'plant', 'plant', 'bench', 'statue', 'rover'], 'wall', { tone: 'rich', size: [22, 13] }),
  tavern: works(['Tavern bar', 'Everyone here is waiting for someone'], [['Kitchen'], ['Back room casino', 'Cards, and a second door'], ['Guest cabin'], ['Guest cabin'], ['Cellar store'], ['Owner’s office']], ['stall', 'bench', 'barrels', 'woodcrate', 'rover', 'rover', 'lamppost'], 'none', { size: [22, 13] }),
  school: works(['Lecture hall', 'Tiered desks and a covered board'], [['Classroom'], ['Library archive'], ['Laboratory'], ['Office of the dean'], ['Common lounge'], ['Dormitory']], ['bench', 'bench', 'statue', 'plant', 'plant', 'dish', 'lamppost'], 'none', { tone: 'rich' }),
  union: works(['Union great hall', 'Banners, benches, and a printing press'], [['Committee office'], ['Strike fund vault'], ['Print workshop'], ['Canteen'], ['Store']], ['bench', 'barrels', 'crate', 'truck', 'brazier', 'barricade'], 'none', { size: [24, 13] }),
  den: works(['Counting room casino', 'Money on the table and guns under it'], [['Boss’s office'], ['Holding cell', 'Soundproofed'], ['Contraband store'], ['Guard room'], ['Lounge bar'], ['Escape garage', 'Engine always warm']], ['container', 'container', 'barrels', 'rover', 'crate', 'crate'], 'fence', { tone: 'poor', size: [24, 13] }),
  refuge: works(['Meeting hall chapel'], [['Kitchen'], ['Bunk room'], ['Garden house', 'Food for a hard year'], ['Workshop'], ['Store']], ['well', 'crop', 'crop', 'woodcrate', 'haystack', 'campfire', 'bench'], 'fence', { tone: 'poor', size: [20, 12] }),
  warehouse: works(['Main warehouse', 'Stacked containers and blind corners'], [['Loading dock'], ['Bonded vault'], ['Customs office'], ['Guard room'], ['Cold store'], ['Garage']], ['container', 'container', 'container', 'container', 'truck', 'truck', 'crate', 'barrels'], 'fence', { size: [28, 14] }),
  minehead: works(['Pit head crusher', 'The lift cage goes down from here'], [['Shift office', 'Lamps out, lamps in'], ['Drill workshop'], ['Bunkhouse'], ['Canteen'], ['Blasting magazine'], ['Infirmary']], ['orepile', 'orepile', 'orepile', 'minecart', 'truck', 'container', 'drill', 'barrels'], 'fence', { sheds: [['Guard post'], ['Power house generator']] }),
  granary: works(['Granary', 'Dust that would burn if anyone let it'], [['Packing mill'], ['Weighing office'], ['Seed vault'], ['Machine garage'], ['Bunk room']], ['silo', 'silo', 'silo', 'silo', 'truck', 'haystack', 'haystack', 'container'], 'fence', { sheds: [['Workshop']] }),
} satisfies Record<string, Works>;
type Building = keyof typeof BUILDINGS;
const LABELS: Record<Building, string> = {
  plant: 'Factory', foundry: 'Foundry', power: 'Power station', lab: 'Laboratory', base: 'Fortress', dock: 'Shipyard', depot: 'Munitions depot', prison: 'Prison', archive: 'Archive', ward: 'Hospital', core: 'Machine core', temple: 'Temple', resort: 'Resort', hall: 'Seat of government', villa: 'Villa', tavern: 'Tavern',
  school: 'Academy', union: 'Union hall', den: 'Hideout', refuge: 'Commune', warehouse: 'Warehouse', minehead: 'Pit head', granary: 'Granaries',
};

const SHOPS: Named[][] = [
  [['Tavern bar', 'Loud until late'], ['Kitchen'], ['Washroom'], ['Cellar store']], [['General shop'], ['Stock room store']], [['Repair workshop', 'Fixes anything, asks nothing'], ['Garage']], [['Clinic', 'Open to anyone who can pay'], ['Doctor’s office']],
  [['Pawn shop'], ['Vault']], [['Town office'], ['Archive']], [['Small chapel']], [['Bath house']], [['Bakery kitchen'], ['Shop']], [['Gun shop armory'], ['Back room store']], [['Dockers’ hostel bunks'], ['Canteen'], ['Washroom']], [['Notary office'], ['Private room']],
];

const POWER_SITES: Record<LocalPowerKind, Building> = { crime: 'den', union: 'union', cult: 'temple', house: 'villa', natives: 'refuge', guild: 'warehouse', militia: 'base', scholars: 'school', hermits: 'refuge', smugglers: 'den' };
const TASKS: Partial<Record<SpecialtyKind, Building>> = {
  agri: 'granary', mining: 'minehead', reactor: 'power', forge: 'foundry', factory: 'plant', shipyard: 'dock', arsenal: 'depot', fortress: 'base', penal: 'prison', chancery: 'archive', university: 'school', hospital: 'ward', nexus: 'core', shrine: 'temple', pleasure: 'resort', garden: 'refuge',
};

/** A row of names for taverns and shops, in the language of the place. */
function named(planet: Planet, key: string) {
  const rng = pickOf(`${planet.id}|${key}|signs`), own = cultureOf(planet.tongue?.culture);
  const word = () => speak(rng, planet.tongue, 'family');
  return { word, inn: () => `${rng.pick(['The', 'Old', 'The'])} ${rng.pick(['Rusty', 'Drowned', 'Crooked', 'Quiet', 'Broken', 'Last', 'Lucky'])} ${rng.pick(['Anchor', 'Lamp', 'Spanner', 'Beacon', 'Kettle', 'Airlock', 'Bell'])}`, market: own ? own.places.market : 'Market', rng };
}

const toneOf = (p: Planet): Tone => { const v = p.society?.prosperity ?? (p.populationBillions > 0 ? 0.4 : 0.3); return v > 0.62 ? 'rich' : v < 0.34 ? 'poor' : 'plain'; };

export interface Group { title: string; maps: BattleMap[] }

const OLD_SHOPS: Named[][] = [
  [['Alehouse bar', 'Loud until the lamps burn low'], ['Kitchen'], ['Cellar store']], [['Smithy workshop', 'Hot work, and always behind'], ['Tool store']], [['Potter’s workshop'], ['Drying store']], [['Shrine chapel', 'Offerings from this morning']], [['Weaver’s workshop'], ['Bedroom']],
  [['Granary store', 'Watched day and night']], [['Healer’s kitchen', 'Bundles of herbs from every beam'], ['Bedroom']], [['Bakery kitchen'], ['Shop']], [['Elder’s office', 'Disputes, tallies, and taxes'], ['Archive']], [['Watch armory'], ['Bunks']],
];
const ERAS: Record<string, Era | undefined> = { Stone: 'stone', Bronze: 'early', Industrial: 'steam' };
/** People born on a world that nobody has settled from outside */
const nativesOf = (p: Planet) => (p.populationBillions <= 0 && p.nativeSpeciesId !== null && p.techAge !== 'None' && !p.cities?.some((c) => c.until === undefined) ? { age: p.techAge, era: ERAS[p.techAge] } : null);
/** The size of the largest settlement of a world */
const largestOn = (p: Planet): Level => levelHere(p, cityShares(Math.max(1, p.cities?.filter((x) => x.until === undefined).length || cityCount(p)), p.biome === 'Ecumenopolis')[0] * p.populationBillions);
const levelHere = (p: Planet, people: number, capital = true): Level => { const n = nativesOf(p); return !n ? levelOf(people) : n.age === 'Stone' ? 'village' : n.age === 'Bronze' ? 'town' : n.age === 'Industrial' ? 'city' : capital ? 'metropolis' : 'city'; };
/** Gives a map the ground of a place of that size, built by whoever lives there. */
const settled = (p: Planet, m: BattleMap, level: Level): BattleMap => {
  const n = nativesOf(p), land = m.set.land && (n ? { ...m.set.land, era: n.era, native: true } : m.set.land);
  return !land ? m : { ...m, set: { ...m.set, style: n?.era ? 'built' : m.set.style, land: m.make.kind === 'town' ? land : cityLand(land, level) }, make: m.make.kind === 'town' ? { ...m.make, town: { ...m.make.town, level, walled: n?.age === 'Bronze' } } : m.make };
};

// ---------------------------------------------------------------- worlds

const ownerOf = (g: GalaxyData, p: Planet) => nationOf(g, p.colonyEmpireId);
/** Ships that fly here: those of the nation, or of whoever is nearest */
const shipsHere = (g: GalaxyData, system: StarSystem | undefined): Empire | null => {
  const own = nationOf(g, system?.empireId);
  if (own || !system) return own;
  return [...g.empires].filter((e) => e.status !== 'Extinct').map((e) => { const c = starOf(g, e.capitalSystemId); return { e, d: c ? Math.hypot(c.x - system.x, c.y - system.y) : 1e9 }; }).sort((a, b) => a.d - b.d)[0]?.e ?? null;
};
const buildingOn = (g: GalaxyData, planet: Planet, key: string, kind: Building, l: Partial<Look>, biome?: PlanetBiome): BattleMap => {
  const W: Works = BUILDINGS[kind], tone: Tone = l.tone ?? W.tone;
  return map(key, LABELS[kind], onWorld(g, key, planet, { title: `${LABELS[kind]} on ${planet.name}`, about: '', empire: ownerOf(g, planet), tone, ...l }, biome), { kind: 'works', works: { ...W, tone } });
};

function crashOn(g: GalaxyData, planet: Planet, biome?: PlanetBiome, key = 'crash', role?: ShipRole, from?: Empire | null, party = false): BattleMap {
  const rng = pickOf(`${planet.id}|${key}|ship`), e = from ?? shipsHere(g, starOf(g, planet.systemId)), what = role ?? rng.pick<ShipRole>(['corvettes', 'freighter', 'corvettes']);
  const name = e ? shipDesign(g, e, what).className : 'Unmarked';
  const site = map(key, 'Crash site', { ...onWorld(g, key, planet, { title: `Crash site on ${planet.name}`, about: `${name} ${what === 'freighter' ? 'freighter' : 'corvette'}${e ? ` of ${shortNationName(e.name)}` : ''}, down hard and still burning`, empire: e, wear: 0.9 }, biome) }, { kind: 'crash', role: what });
  // Anyone could have come down here, the players among them
  const own = g.party?.ship;
  return { ...site, ship: own ? { of: own, title: `${own.name} down on ${planet.name}`, about: `${own.name}, the ship of ${g.party!.name.replace(/^The /, 'the ')}, at the end of its own furrow`, first: party && g.party!.systemId === planet.systemId } : g.playerCopy ? undefined : null };
}
/** The players' ship, down on any world of a system. */
export const crashMaps = (g: GalaxyData, system: StarSystem): Group[] => [{ title: `Crash landing in the ${system.name} system`, maps: system.planets.map((p) => ({ ...crashOn(g, p, undefined, 'crash', undefined, undefined, true), id: `crash|${p.id}`, label: p.name })) }];

/** Who has pitched their tents there. */
const CAMPS: Record<Camper, [label: string, about: string]> = {
  survey: ['Survey camp', 'Instruments, samples, and tents in good order'], patrol: ['Patrol camp', 'Tents in rows, and sentries on the way in'], traders: ['Traders’ camp', 'Wagons drawn up around a fire'], squatters: ['Squatters’ camp', 'People who are on nobody’s list'],
  raiders: ['Raiders’ camp', 'Well away from the road, and close enough to watch it'], hunters: ['Hunting camp', 'Hides on racks, and a fire kept in'], lost: ['Abandoned camp', 'Surveyors who should have reported in long ago'],
};
/** Open country and everything that can happen there, on any world. */
function country(g: GalaxyData, planet: Planet, biome?: PlanetBiome, at = '', where = planet.name): BattleMap[] {
  const e = ownerOf(g, planet), rng = pickOf(`${planet.id}|${at}|country`), sky = planet.biome === 'GasGiant' || planet.biome === 'IceGiant';
  const on = (key: string, title: string, about: string, more: Partial<Look> = {}) => onWorld(g, `${at}${key}`, planet, { title, about, empire: e, ...more }, biome);
  const life = planet.character?.life;
  const land = landOf(planet, biome), who = rng.pick<Camper>(land.era ? ['hunters', 'hunters', 'traders', 'patrol'] : homeOf(land) === 'sealed' ? ['survey', 'survey', 'patrol', 'raiders', 'lost'] : ['survey', 'patrol', 'traders', 'squatters', 'raiders', 'hunters', 'lost']);
  const [label, note] = SMALL[homeOf(land)].outpost, post = map(`${at}outpost`, label, on('outpost', `${label} on ${where}`, note, { wear: 0.45 }), { kind: 'town', town: { level: 'outpost', shops: SHOPS, crossing: false, tone: 'plain', stalls: 0 } });
  if (sky) return [
    ...(planet.populationBillions > 0 ? [] : [post]),
    map(`${at}landing`, 'Sky platform', on('landing', `Platform over ${where}`, 'A landing deck in the upper clouds'), { kind: 'wild', what: 'landing' }),
    map(`${at}works`, 'Gas works', on('works', `Gas works above ${where}`, 'Collectors, tanks, and a long way down'), { kind: 'works', works: { ...BUILDINGS.power, around: 'none' } }),
    crashOn(g, planet, biome, `${at}crash`, undefined, undefined, true),
  ];
  // A world that is one city has no country: what happens outside a building happens above the streets or below them
  if ((biome ?? planet.biome) === 'Ecumenopolis') return [
    map(`${at}wilds`, 'Rooftops', on('wilds', `Rooftops of ${where}`, 'Planks, footbridges, and a very long way down'), { kind: 'wild', what: 'wilds' }),
    map(`${at}ambush`, 'Ambush on the skyway', on('ambush', `Skyway across ${where}`, 'An elevated road, with nothing beside it but air'), { kind: 'wild', what: 'ambush' }),
    map(`${at}landing`, 'Landing platform', on('landing', `Landing platform on ${where}`, 'A pad between towers, and one way off it'), { kind: 'wild', what: 'landing' }),
    crashOn(g, planet, biome, `${at}crash`, undefined, undefined, true),
    map(`${at}camp`, 'Squatters’ camp', on('camp', `Camp in the lower levels of ${where}`, rng.pick(['Tents between the columns, and one watch awake', 'People who are on nobody’s list'])), { kind: 'wild', what: 'camp' }),
    map(`${at}cave`, 'Service levels', on('cave', `Service levels under ${where}`, 'Pumps, pipes, and a platform where no tram stops'), { kind: 'cave', what: 'cave' }),
    ...(life && life.state !== 'extinct' ? [map(`${at}nest`, `Nest of the ${LIFE[life.kind].noun}`, on('nest', `Nest of the ${life.name}`, 'They came up through the drains, and stayed'), { kind: 'cave', what: 'nest' })] : []),
  ];
  return [
    map(`${at}wilds`, 'Open country', on('wilds', `Open country on ${where}`, 'Nobody for a day’s walk in any direction'), { kind: 'wild', what: 'wilds' }),
    map(`${at}camp`, ...((c) => [c[0], on('camp', `${c[0]} on ${where}`, c[1])] as const)(CAMPS[who]), { kind: 'wild', what: 'camp', who }),
    map(`${at}ambush`, 'Ambush on the road', on('ambush', `Road across ${where}`, 'The one road, and cover on both sides of it'), { kind: 'wild', what: 'ambush' }),
    map(`${at}landing`, 'Landing site', on('landing', `Landing site on ${where}`, 'Level ground, and nobody close enough to hear it'), { kind: 'wild', what: 'landing' }),
    crashOn(g, planet, biome, `${at}crash`, undefined, undefined, true),
    map(`${at}cave`, 'Cave', on('cave', `Cave under ${where}`, 'Dry in places'), { kind: 'cave', what: 'cave' }),
    ...(planet.populationBillions > 0 && !at ? [] : [post]),
    ...(life && life.state !== 'extinct' ? [map(`${at}nest`, `Nest of the ${LIFE[life.kind].noun}`, on('nest', `Nest of the ${life.name}`, LIFE[life.kind].what), life.kind === 'burrowers' || life.kind === 'swarms' ? { kind: 'cave', what: 'nest' } : { kind: 'wild', what: 'nest', life: life.kind })] : []),
  ];
}

const MYSTERY_ROOMS: Named[] = [['Hall of plates', 'Diagrams nobody has read'], ['Dry crypt'], ['Machine workshop', 'Cold, and spotless'], ['Star archive']];
const RELIEF: Named[] = [['Relief ward', 'Set up in the only roof still whole'], ['Kitchen'], ['Store'], ['Bunk room'], ['Office']];
function mysteryOf(g: GalaxyData, planet: Planet, biome?: PlanetBiome): BattleMap | null {
  const m = planet.character?.mystery;
  if (!m) return null;
  const d = MYSTERIES[m.kind], set = onWorld(g, `mystery`, planet, { title: `${d.name} on ${planet.name}`, about: m.answer ?? d.steps[Math.min(2, m.step)], wear: 0.5, style: 'carved' }, biome);
  switch (m.kind) {
    case 'ship': return map('mystery', d.name, { ...set, style: 'winged', wear: 0.9 }, { kind: 'crash', role: 'freighter' });
    case 'city': return map('mystery', d.name, { ...set, style: 'built', wear: 0.6 }, { kind: 'town', town: { shops: SHOPS.slice(0, 6), crossing: true, square: true, tone: 'rich', stalls: 0 } });
    case 'garden': return map('mystery', d.name, set, { kind: 'works', works: { ...BUILDINGS.temple, heart: ['Walled garden', 'Everything in it is in flower'], rooms: [['Seed vault'], ['Side chapel'], ['Water plant'], ['Specimen store']] } });
    case 'signal': case 'map': case 'door': return { ...siteMap(g, planet, mysterySite(planet, !!ownerOf(g, planet)), '', biome, { wear: 0.5 })[0], id: 'mystery' };
    default: return map('mystery', d.name, set, { kind: 'vault', heart: [d.name.replace(/^The /, ''), 'What all of this was built around'], guard: ['Guardian hall', 'They were left to watch the door'], wings: MYSTERY_ROOMS });
  }
}

/** Battle maps of a whole world, for when no single place has been picked. */
export function worldMaps(g: GalaxyData, planet: Planet): Group[] {
  const e = ownerOf(g, planet), tone = toneOf(planet), lives = planet.populationBillions > 0 || (planet.cities ?? []).some((c) => c.until === undefined), c = planet.character, out: Group[] = [];
  const signs = named(planet, 'world'), city = planet.cities?.find((x) => x.until === undefined), town = city?.name ?? planet.name;
  if (lives || nativesOf(planet)) out.push({ title: `Settlements on ${planet.name}`, maps: townMaps(g, planet, town, largestOn(planet), undefined, city && inRuins(city) ? 0.85 : undefined) });
  if (lives && planet.biome !== 'Ecumenopolis') out.push({ title: `Smaller places on ${planet.name}`, maps: smallPlaces(g, planet, largestOn(planet)) });
  const task = planet.specialty && TASKS[planet.specialty.kind], sites: BattleMap[] = [];
  if (task) sites.push(buildingOn(g, planet, 'task', task, {}));
  if (planet.specialty?.kind === 'brood' || planet.specialty?.kind === 'hive') sites.push(map('brood', 'Brood chambers', onWorld(g, 'brood', planet, { title: `Brood chambers on ${planet.name}`, about: 'Warm, wet, and never quite dark', empire: e, style: 'grown' }), { kind: 'cave', what: 'nest' }));
  if (lives) {
    if (task !== 'granary' && planet.biome === 'Ecumenopolis') sites.push(map('farm', 'Vertical farm', onWorld(g, 'farm', planet, { title: `${signs.word()} vertical farm, ${planet.name}`, about: 'One growing hall of many, stacked to the roof of the city', empire: e, tone }), { kind: 'farm', crop: cropOf(g, planet) }));
    else if (task !== 'granary') sites.push(map('farm', 'Farm', onWorld(g, 'farm', planet, { title: `${signs.word()} farm, ${planet.name}`, about: 'Fields, a barn, and one road in', empire: e, tone: 'poor' }), { kind: 'farm', crop: cropOf(g, planet) }));
    if (task !== 'plant') sites.push(buildingOn(g, planet, 'plant', 'plant', { tone }));
    if (task !== 'minehead' && planet.minerals >= 5 && planet.biome !== 'Ecumenopolis') sites.push(buildingOn(g, planet, 'minehead', 'minehead', { tone }));
    sites.push(map('port', 'Spaceport', onWorld(g, 'port', planet, { title: `Spaceport of ${town}`, about: 'Three pads and a terminal', empire: e, tone }), { kind: 'port' }));
    if (e && task !== 'base') sites.push(buildingOn(g, planet, 'base', 'base', { title: `Garrison on ${planet.name}`, about: postedOn(g, planet) ? `Quarters of the ${postedOn(g, planet)!.name}` : `Held by ${planet.garrison ? `part of the ${formatPeople(planet.garrison)} ` : ''}soldiers of ${shortNationName(e.name)}` }));
    if (planet.holy) sites.push(buildingOn(g, planet, 'holy', 'temple', { title: `${planet.holy.name} on ${planet.name}`, about: 'A place of pilgrimage' }));
  }
  if (planet.minerals >= 4 && !/Giant/.test(planet.biome)) sites.push(map('mine', 'Mine galleries', onWorld(g, 'mine', planet, { title: `Mine galleries under ${planet.name}`, about: 'Rails, props, and lamps that flicker', empire: e, wear: 0.6 }), { kind: 'cave', what: 'mine' }));
  if (sites.length) out.push({ title: 'Works and buildings', maps: sites });
  // What the world is known for comes before what is wrong with it
  const known = [...(c?.features ?? []).flatMap((f) => siteMap(g, planet, featureSite(planet, f, !!e))), ...(c?.scars ?? []).flatMap((s) => scarMaps(g, planet, s)), ...siteMap(g, planet, lifeSite(planet, !!e))];
  if (known.length) out.push({ title: `Known for`, maps: known.filter((m, i) => known.findIndex((x) => x.id === m.id) === i) });
  const odd: BattleMap[] = [];
  for (const w of c?.powers ?? []) odd.push(strongholdOf(g, planet, w));
  const m = mysteryOf(g, planet);
  if (m) odd.push(m);
  if (planet.biome === 'Relic' || planet.biome === 'Tomb' || planet.character?.features.some((f) => /ruin|vault|tomb|relic|monolith|arch/i.test(f))) odd.push(ruinOf(g, planet, 'old', true));
  if (planet.cities?.some((x) => x.until !== undefined) || (planet.ruin ?? 0) > 0) odd.push(ruinOf(g, planet, 'fallen', false));
  if (c?.phenomenon) odd.push(...siteMap(g, planet, phenomenonSite(planet, c.phenomenon.kind, !!e), '', undefined, { wear: 0.8 }).map((x) => ({ ...x, id: 'phenomenon' })));
  if (c?.phenomenon && lives && PHENOMENA[c.phenomenon.kind].deadly > 0) odd.push(map('relief', 'Relief station', onWorld(g, 'relief', planet, { title: `${PHENOMENA[c.phenomenon.kind].name} on ${planet.name}`, about: PHENOMENA[c.phenomenon.kind].what, empire: e, wear: 0.9 }), { kind: 'ruin', rooms: RELIEF, old: false }));
  if (odd.length) out.push({ title: 'Trouble and secrets', maps: odd });
  out.push({ title: planet.biome === 'Ecumenopolis' ? 'Above and below the streets' : 'Open country', maps: country(g, planet) });
  return out;
}

const cropOf = (g: GalaxyData, planet: Planet) => g.crops?.find((x) => x.id === planet.ecology?.crop)?.name.toLowerCase() ?? 'grain';

function ruinOf(g: GalaxyData, planet: Planet, key: string, old: boolean, biome?: PlanetBiome, title?: string, about?: string): BattleMap {
  const gone = planet.cities?.find((x) => x.until !== undefined);
  return map(key, old ? 'Ancient ruin' : 'Ruined quarter', onWorld(g, key, planet, { title: title ?? (old ? `Ruin on ${planet.name}` : gone ? `Ruins of ${gone.name}` : `Ruined quarter on ${planet.name}`), about: about ?? (old ? 'Older than anyone who lives here now' : gone ? `Abandoned in Year ${gone.until}` : 'Nobody has paid to rebuild it'), empire: old ? null : ownerOf(g, planet), style: old ? 'carved' : undefined, wear: 0.95 }, biome),
    { kind: 'ruin', old, rooms: old ? [['Great hall'], ['Chapel'], ['Archive'], ['Quarters'], ['Kitchen'], ['Store'], ['Office']] : [['Main hall concourse'], ['Clinic'], ['Shop'], ['Office'], ['Bunk room'], ['Store'], ['Kitchen']] });
}

function strongholdOf(g: GalaxyData, planet: Planet, w: NonNullable<NonNullable<Planet['character']>['powers']>[number], biome?: PlanetBiome): BattleMap {
  const kind = POWER_SITES[w.kind], tint = `#${POWERS[w.kind].hue.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return { ...buildingOn(g, planet, `power-${w.kind}`, kind, { title: `Seat of ${w.name}`, about: `${POWERS[w.kind].label} led by ${w.chief}`, tint }, biome), label: w.name };
}

/** What the smaller sizes of settlement are called, and how they strike a visitor, by how people live */
const SMALL: Record<ReturnType<typeof homeOf>, Record<'outpost' | 'village' | 'town', [label: string, about: string]>> = {
  open: { outpost: ['Outpost', 'A fence, a mast, and a supply shuttle once a month'], village: ['Village', 'A green, a few dozen people, and no secrets'], town: ['Country town', 'One street, and everyone on it knows a stranger'] },
  dry: { outpost: ['Desert outpost', 'Mud walls, solar panels, and a water tally on the door'], village: ['Well village', 'It is here because the well is'], town: ['Caravan town', 'Shade is charged for by the hour'] },
  cold: { outpost: ['Ice station', 'Nobody steps outside alone'], village: ['Winter village', 'Woodpiles up to the windows, and vegetables under glass'], town: ['Northern town', 'The road is cleared twice a day'] },
  jungle: { outpost: ['Jungle platform', 'Raised above the floods, most years'], village: ['Stilt village', 'Boards from door to door, and mud under them'], town: ['River town', 'Cut out of the trees, which want it back'] },
  ruins: { outpost: ['Survey post', 'Built from what was lying around, which is older than anyone'], village: ['Village among ruins', 'Every wall here was part of something else'], town: ['Town among ruins', 'Dig a cellar and you find another cellar'] },
  sea: { outpost: ['Sea platform', 'Two floats, a generator, and the horizon'], village: ['Floating village', 'Decks lashed together, and nets on every rail'], town: ['Floating town', 'Everything arrives by boat, including the neighbors'] },
  sky: { outpost: ['Cloud station', 'One pad, two huts, and nothing underneath'], village: ['Cloud village', 'Decks held up by gas and good maintenance'], town: ['Cloud town', 'Children learn about railings first'] },
  sealed: { outpost: ['Sealed outpost', 'A few modules, and air for a week'], village: ['Habitat', 'Modules, tubes, and one dome of green'], town: ['Domed town', 'An arcade under glass, and airlocks at every end of it'] },
};
/** Settlements too small for the map of a world. */
function smallPlaces(g: GalaxyData, planet: Planet, largest: Level): BattleMap[] {
  const e = ownerOf(g, planet), signs = named(planet, 'country'), shops = signs.rng.shuffle([...SHOPS]), tone = toneOf(planet), order: Level[] = ['outpost', 'village', 'town', 'city', 'metropolis'];
  return (['town', 'village', 'outpost'] as const).filter((k) => order.indexOf(k) < order.indexOf(largest)).map((k) => {
    const [label, about] = SMALL[homeOf(landOf(planet))][k];
    return map(`small-${k}`, label, onWorld(g, `small-${k}`, planet, { title: `${label} of ${signs.word()}, ${planet.name}`, about, empire: e, tone: k === 'town' ? tone : 'poor' }), { kind: 'town', town: { level: k, shops, crossing: k === 'town', tone: k === 'town' || tone !== 'rich' ? tone : 'plain', stalls: 2 } });
  });
}

/** The cities of a hive world leave no open ground between them. */
const crowd = (planet: Planet, m: BattleMap): BattleMap => (planet.specialty?.kind === 'hive' && m.set.land ? { ...m, set: { ...m.set, land: { ...m.set.land, city: true } } } : m);
/** Streets, squares, and rooms of one city. */
function townMaps(g: GalaxyData, planet: Planet, name: string, level: Level, biome?: PlanetBiome, wear?: number, capital = false, key = ''): BattleMap[] {
  const e = ownerOf(g, planet), tone = toneOf(planet), signs = named(planet, name), rng = signs.rng, inn = signs.inn(), facts: [string, string][] = planet.occupied ? [['Occupied by', nationOf(g, planet.colonyEmpireId)?.name ?? 'an enemy army']] : [];
  const natives = nativesOf(planet), dim = natives?.era === 'stone' || natives?.era === 'early', shops = rng.shuffle([...(dim ? OLD_SHOPS : SHOPS)]), home = homeOf({ ...landOf(planet, biome), native: !!natives });
  if (!dim) shops.unshift([['Tavern bar', `${inn}: loud until late`], ['Kitchen']]);
  const small = level === 'outpost' || level === 'village' || level === 'town' ? SMALL[home][level] : null, squares = !small || (level === 'town' && !['sea', 'sky', 'sealed'].includes(home)), inns = !dim && level !== 'outpost';
  const on = (k: string, l: Partial<Look> & { title: string; about: string }) => onWorld(g, `${key}${name}|${k}`, planet, { empire: e, tone, wear, facts, ...l }, biome);
  const state: BattleMap['state'] = planet.occupied ? 'held' : 'quiet';
  return [
    map(`${key}street`, natives?.age === 'Stone' ? 'Camp' : natives?.age === 'Bronze' ? 'Walled town' : small?.[0] ?? 'Street', on('street', { title: natives?.era || small ? name : `Street in ${name}`, about: natives?.age === 'Stone' ? 'Huts around a fire that never goes out' : natives?.age === 'Bronze' ? 'Inside the gate, on the one street that is wide enough for a cart' : small?.[1] ?? `${planet.name}${tone === 'poor' ? ', where the paving ends early' : ''}` }), { kind: 'town', town: { shops, crossing: true, tone, stalls: 2 } }, { state }),
    ...(squares ? [map(`${key}market`, 'Market square', on('market', { title: `${signs.word()} ${signs.market}, ${name}`, about: 'Stalls, strangers, and too many ways out' }), { kind: 'town', town: { shops, crossing: false, square: true, tone, stalls: 2 } }, { state })] : []),
    ...(small ? [] : [map(`${key}back`, 'Back streets', on('back', { title: `Back streets of ${name}`, about: 'Dense, dark, and watched from windows', tone: 'poor', wear: Math.max(0.6, wear ?? 0) }), { kind: 'town', town: { shops: shops.slice(3), crossing: true, tone: 'poor', stalls: 4 } })]),
    ...(!inns ? [] : [{ ...buildingOn(g, planet, `${key}tavern`, 'tavern', { title: `${inn}, ${name}`, about: 'A tavern with rooms upstairs and a door in the cellar', tone, wear }, biome) }]),
    ...(!inns || level === 'village' ? [] : [{ ...buildingOn(g, planet, `${key}warehouse`, 'warehouse', { title: `Warehouse in ${name}`, about: 'Cargo that arrived without papers', tone, wear }, biome) }]),
    ...(tone === 'rich' && !small ? [buildingOn(g, planet, `${key}villa`, 'villa', { title: `${signs.word()} villa, ${name}`, about: 'High walls and very good locks', wear }, biome)] : []),
    ...(capital && e ? [buildingOn(g, planet, `${key}hall`, 'hall', { title: `Seat of ${shortNationName(e.name)}, ${name}`, about: 'Where the nation is governed from', wear }, biome)] : []),
  ].map((m) => crowd(planet, settled(planet, m, level)));
}

// ---------------------------------------------------------------- one place on a planet map

const PLACE_BUILDING: Partial<Record<Place['kind'], Building>> = { mine: 'minehead', power: 'power', lab: 'lab', base: 'base', foundry: 'foundry', plant: 'plant', dock: 'dock', depot: 'depot', prison: 'prison', archive: 'archive', ward: 'ward', core: 'core', temple: 'temple', resort: 'resort', silo: 'granary' };

/** Wonders with a way in */
const BENEATH = new Set<string>(['sleepingGate', 'buriedMachine', 'stoneMaze', 'blackMonolith', 'skyGlyphs', 'faceMountains', 'tombCity', 'frozenArchive', 'hollowWorld']);
export function placeMaps(g: GalaxyData, planet: Planet, surface: Surface | null, place: Place): Group[] {
  const biome = groundAt(planet, surface, place), key = `${place.id}|`, title = place.name, about = place.note, e = ownerOf(g, planet), kind = PLACE_BUILDING[place.kind];
  const on = (k: string, l: Partial<Look> = {}) => onWorld(g, key + k, planet, { title, about, empire: e, ...l }, biome), here: BattleMap[] = [];
  const outside: Group = { title: 'Around it', maps: country(g, planet, biome, key, place.name) };
  if (place.kind === 'city' || place.kind === 'capital') {
    const past = place.city === undefined ? undefined : planet.cities?.[place.city], hurt = past ? inRuins(past) : undefined;
    const maps = townMaps(g, planet, place.name, levelHere(planet, place.people ?? 0, place.kind === 'capital'), biome, hurt ? 0.8 : undefined, place.kind === 'capital' && e?.capitalSystemId === planet.systemId, key);
    if (hurt) maps.push(ruinOf(g, planet, `${key}ruined`, false, biome, `Ruins in ${place.name}`, `Left as they fell in Year ${hurt.year}`));
    return [{ title: place.name, maps }, outside];
  }
  if (kind) here.push({ ...buildingOn(g, planet, `${key}site`, kind, { title, about }, biome) });
  if (place.kind === 'mine') here.push(map(`${key}galleries`, 'Galleries', on('galleries', { title: `${title}, below ground`, wear: 0.6 }), { kind: 'cave', what: 'mine' }));
  if (place.kind === 'silo') here.push(map(`${key}farm`, biome === 'Ecumenopolis' ? 'Vertical farm' : 'Farm', on('farm', { title: `Farm near ${title}`, tone: 'poor' }), { kind: 'farm', crop: cropOf(g, planet) }));
  if (place.kind === 'spaceport') here.push(map(`${key}port`, 'Spaceport', on('port'), { kind: 'port' }));
  if (place.kind === 'market') here.push(map(`${key}market`, 'Trading square', on('market'), { kind: 'town', town: { shops: SHOPS, crossing: false, square: true, tone: toneOf(planet), stalls: 5, level: homeOf(landOf(planet, biome)) === 'sealed' ? 'metropolis' : 'town' } }), { ...buildingOn(g, planet, `${key}warehouse`, 'warehouse', { title: `Warehouse of ${title}`, about }, biome) });
  if (place.kind === 'graves') here.push(map(`${key}graves`, 'Graves', on('graves'), { kind: 'wild', what: 'graves' }));
  if (place.kind === 'nest') here.push(map(`${key}nest`, 'Chambers', on('nest', { style: 'grown' }), { kind: 'cave', what: 'nest' }));
  if (place.kind === 'ruin') here.push(ruinOf(g, planet, `${key}ruin`, /precursor|ancient|old/i.test(about) || !planet.cities?.some((c) => c.until !== undefined), biome, title, about), map(`${key}dig`, 'Excavation', on('dig'), { kind: 'wild', what: 'dig' }));
  if (place.kind === 'mystery') { const m = mysteryOf(g, planet, biome); if (m) here.push(m); here.push(map(`${key}dig`, 'Expedition camp', on('dig', { title: `Camp at ${title}` }), { kind: 'wild', what: 'dig' })); }
  if (place.kind === 'stronghold') { const w = planet.character?.powers?.find((x) => `power-${x.kind}` === place.id || x.name === place.name); if (w) here.push(strongholdOf(g, planet, w, biome)); }
  if (place.kind === 'life') here.push(...siteMap(g, planet, lifeSite(planet, !!e), key, biome), map(`${key}nest`, 'Nest', on('nest'), { kind: 'wild', what: 'nest', life: planet.character?.life?.kind }));
  const scar = place.kind === 'scar' && planet.character?.scars?.find((s) => place.id.includes(`scar-${s.kind}`));
  if (scar) here.push(...scarMaps(g, planet, scar, key, biome));
  const now = planet.character?.phenomenon;
  if (place.kind === 'event' && now) here.push(...siteMap(g, planet, phenomenonSite(planet, now.kind, !!e), key, biome, { wear: 0.8 }), ...(planet.populationBillions > 0 ? [map(`${key}event`, 'Relief station', on('event', { wear: 0.95 }), { kind: 'ruin', old: false, rooms: RELIEF })] : []));
  const feature = place.kind === 'wonder' && planet.character?.features.find((f) => place.id.includes(`wonder-${f}`));
  if (feature) here.push(...siteMap(g, planet, featureSite(planet, feature, !!e), key, biome));
  if (place.kind === 'wonder' && place.look === 'wreck') here.push(map(`${key}wreck`, 'Wreck', on('wreck', { wear: 0.95 }), { kind: 'crash', role: 'freighter' }));
  if (feature && BENEATH.has(feature)) here.push(map(`${key}vault`, 'Beneath it', on('vault', { style: 'carved', wear: 0.5 }), { kind: 'vault', heart: ['Inner chamber'], guard: ['Guardian hall'], wings: MYSTERY_ROOMS }));
  return here.length ? [{ title, maps: here }, outside] : [{ title, maps: outside.maps }];
}

/** What stands behind a number on a city map. The ids are those of the city plan. */
const QUARTERS: Record<string, Building | 'market' | 'street' | 'back' | 'port' | 'ruin' | 'park'> = {
  seat: 'hall', market: 'market', old: 'street', ruin: 'ruin', new: 'street', port: 'warehouse', temple: 'temple', space: 'port', academy: 'school', garrison: 'base', aliens: 'back', works: 'plant', park: 'park', poor: 'back', monument: 'market', inn: 'tavern',
};
export function quarterMap(...of: Parameters<typeof quarterOf>): BattleMap | null {
  const m = quarterOf(...of);
  return m && crowd(of[1], ['wild', 'port', 'ruin'].includes(m.make.kind) ? m : settled(of[1], m, levelHere(of[1], of[3].people ?? 0, of[3].kind === 'capital')));
}
function quarterOf(g: GalaxyData, planet: Planet, surface: Surface | null, city: Place, spot: { id: string; name: string; note: string }): BattleMap | null {
  const id = spot.id.split('/').at(-1)!, biome = groundAt(planet, surface, city), what = QUARTERS[id], look = { title: `${spot.name}, ${city.name}`, about: spot.note, empire: ownerOf(g, planet), tone: toneOf(planet) }, on = () => onWorld(g, spot.id, planet, look, biome);
  const power = /^power(\d)$/.exec(id), w = power && planet.character?.powers?.[Number(power[1])];
  if (w) return { ...strongholdOf(g, planet, w, biome) };
  if (!what) return null;
  if (what === 'port') return map(spot.id, 'Spaceport', on(), { kind: 'port' });
  if (what === 'park' && (biome ?? planet.biome) === 'Ecumenopolis') return map(spot.id, 'Gardens', { ...on(), wear: 0.1 }, { kind: 'town', town: { shops: SHOPS.slice(0, 6), crossing: false, square: true, tone: 'rich', stalls: 0 } });
  if (what === 'park') return map(spot.id, 'Gardens', on(), { kind: 'wild', what: 'wilds' });
  if (what === 'ruin') return ruinOf(g, planet, spot.id, false, biome, look.title, look.about);
  if (what === 'market' || what === 'street' || what === 'back') return map(spot.id, spot.name, { ...on(), wear: tones[what === 'back' ? 'poor' : look.tone] }, { kind: 'town', town: { shops: pickOf(spot.id).shuffle([...SHOPS]), crossing: what !== 'market', square: what === 'market', tone: what === 'back' ? 'poor' : look.tone, stalls: what === 'back' ? 4 : 2 } });
  return { ...buildingOn(g, planet, spot.id, what, { ...look, tone: BUILDINGS[what].tone }, biome), label: spot.name };
}

// ---------------------------------------------------------------- space

const rooms = (spots: { name: string; note: string; main?: boolean }[]): Station['rooms'] => [...spots].sort((a, b) => Number(!!b.main) - Number(!!a.main)).map((s) => [s.name, s.note]);
const OUTSIDE: Partial<Record<SpaceStation['type'], string>> = { EnergyHarvester: 'solar', DysonSwarm: 'solar', ResearchArray: 'dish', MiningHub: 'tank', JumpGate: 'mast' };

export function stationMaps(g: GalaxyData, system: StarSystem, st: SpaceStation): Group[] {
  const plan = stationPlan(g, system, st), kind = stationKind(st.type), e = nationOf(g, st.empireId), over = system.planets.find((p) => p.id === st.targetPlanetId);
  const look: Look = { title: st.name, about: plan.subtitle, empire: e }, set = inOrbit(setting(g, st.id, system, look), system, over), station: Station = { ...kind, rooms: rooms(plan.spots), outside: OUTSIDE[st.type] };
  const visitor = shipsHere(g, system), ship = visitor && shipDesign(g, visitor, 'corvettes');
  return [{ title: st.name, maps: [
    map('decks', 'All decks', set, { kind: 'station', station }),
    map('derelict', 'Abandoned', { ...set, seed: `${set.seed}|derelict`, title: `${st.name}, abandoned`, about: 'Power failing, and nobody answering', wear: 0.95 }, { kind: 'station', station }),
    ...(visitor && ship ? [map('docked', 'Ship at the dock', inOrbit(setting(g, `${st.id}|docked`, system, { title: `${ship.className} corvette at ${st.name}`, about: `Docked under the flag of ${shortNationName(visitor.name)}`, empire: visitor }), system, over), { kind: 'ship', role: 'corvettes', deck: 'whole' })] : []),
    ...(st.type === 'MiningHub' ? [map('rocks', 'Claimed rock', inOrbit(setting(g, `${st.id}|rocks`, system, { title: `Diggings near ${st.name}`, about: 'Drilled hollow, and tethered to a tug', empire: e }), system, over), { kind: 'rocks', what: 'mine' })] : []),
  ] }];
}

export function baseMaps(g: GalaxyData, planet: Planet, moon: Moon): Group[] {
  const world = moonWorld(moon, planet), out: Group[] = [], plan = moonBasePlan(g, planet, moon), e = ownerOf(g, planet), sky = starOf(g, planet.systemId);
  const on = (k: string, l: Look): Setting => ({ ...setting(g, `${moon.id}|${k}`, sky, l), land: landOf(world), mood: moodOf(world) });
  if (plan) out.push({ title: plan.title, maps: [
    map('base', 'Whole base', on('base', { title: plan.title, about: plan.subtitle, empire: e }), { kind: 'station', station: { label: 'Base', layout: 'spine', rooms: rooms(plan.spots) } }),
    ...(moon.use === 'mine' ? [map('galleries', 'Galleries', on('galleries', { title: `Under ${plan.title}`, about: 'Cut by hand, by the look of it', empire: e, wear: 0.6 }), { kind: 'cave', what: 'mine' } as Make)] : []),
  ] });
  if (moon.feature) out.push({ title: `Known for`, maps: siteMap(g, world, featureSite(world, moon.feature, !!e), '') });
  out.push({ title: `Open ground on ${moon.name}`, maps: country(g, { ...world, colonyEmpireId: planet.colonyEmpireId }) });
  return out;
}

const ROLE_NAMES: Record<ShipRole, string> = { flagship: 'flagship', battleships: 'battleship', cruisers: 'cruiser', destroyers: 'destroyer', corvettes: 'corvette', freighter: 'freighter' };
/** A ship of a nation, deck by deck, and what can become of it. */
export function shipMaps(g: GalaxyData, e: Empire, role: ShipRole, at?: StarSystem): Group[] {
  const system = at ?? starOf(g, e.capitalSystemId), d = shipDesign(g, e, role), name = `${d.className} ${ROLE_NAMES[role]}`, note = `${d.job}. ${d.lengthM.toLocaleString('en-US')} m long, crew of ${d.crew.toLocaleString('en-US')}`;
  const look = (title: string, about: string, wear?: number): Setting => setting(g, `${e.id}|${role}`, system, { title, about, empire: e, wear: wear ?? 0.25 }), decks = decksOf(role);
  const foe = (g.wars ?? []).filter((w) => w.endYear === null && (w.aggressorId === e.id || w.defenderId === e.id)).map((w) => nationOf(g, w.aggressorId === e.id ? w.defenderId : w.aggressorId))[0] ?? g.empires.find((x) => x.id !== e.id && x.status !== 'Extinct') ?? null;
  const world = system?.planets.find((p) => !/Giant/.test(p.biome) && p.populationBillions === 0) ?? system?.planets.find((p) => !/Giant/.test(p.biome)), out: Group[] = [];
  out.push({ title: name, maps: decks.map((k) => map(k, DECKS[k].label, { ...look(decks.length > 1 ? `${name}: ${DECKS[k].label.toLowerCase()}` : name, decks.length > 1 ? DECKS[k].note : note), facts: [['Held by', e.name], ['Length', `${d.lengthM.toLocaleString('en-US')} m`], ['Crew', d.crew.toLocaleString('en-US')]] }, { kind: 'ship', role, deck: k })) });
  const then: BattleMap[] = [];
  if (foe && role !== 'flagship') { const theirs: ShipRole = role === 'freighter' ? 'corvettes' : 'freighter', small: ShipRole = role === 'freighter' ? 'freighter' : 'corvettes'; then.push(map('boarding', 'Boarding action', { ...look(`${d.className} boarded`, `Locked to a ship of ${shortNationName(foe.name)}`), seed: `${g.config.seed}|${e.id}|${role}|boarding` }, { kind: 'boarding', role: small, theirs, other: setting(g, `${foe.id}|boarding`, system, { title: '', about: '', empire: foe, wear: 0.4 }) })); }
  then.push(map('derelict', 'Derelict', { ...look(`Derelict ${name}`, 'Adrift for years, with some of the air still in it', 0.95), seed: `${g.config.seed}|${e.id}|${role}|derelict` }, { kind: 'ship', role, deck: decks[0] }));
  if (world) then.push(crashOn(g, world, undefined, `crash-${role}`, role === 'freighter' ? 'freighter' : 'corvettes', e));
  out.push({ title: 'What can become of it', maps: then });
  return out;
}

/** One ship that has a name: as it sails now, or where it came to rest. */
export function namedShipMaps(g: GalaxyData, w: Warship): Group[] {
  const e = nationOf(g, w.builtBy), system = starOf(g, w.wreck?.systemId ?? g.fleets.find((f) => f.id === w.fleetId)?.systemId ?? w.yardId), planet = system?.planets.find((p) => p.id === w.wreck?.planetId);
  if (!e || (w.ended && !w.wreck)) return [];
  const facts: [string, string][] = [['Launched', `Year ${w.built}`], ...(w.ended ? [['Lost', `Year ${w.ended.year}`] as [string, string]] : [])], old = `${w.ended?.text ?? ''}, Year ${w.ended?.year ?? ''}`, seed = `${g.config.seed}|${w.id}`;
  const out: BattleMap[] = [];
  if (planet && !/Giant/.test(planet.biome)) out.push({ ...crashOn(g, planet, undefined, w.id, w.role, e), id: 'down', label: 'Where it came down' });
  const inside = shipMaps(g, e, w.role, system)[0].maps;
  out.push(...inside.map((m) => ({ ...m, set: { ...m.set, seed, facts, title: inside.length > 1 ? `${w.name}: ${m.label.toLowerCase()}` : w.name, about: w.ended ? old : m.set.about, wear: w.ended ? 0.95 : m.set.wear } })));
  if (w.wreck) out.push(map('field', 'Wreckage around it', inOrbit({ ...setting(g, `${w.id}|field`, system, { title: `Wreck of the ${w.name}`, about: old, empire: e, wear: 0.95 }), facts }, system), { kind: 'rocks', what: 'wreck' }));
  return [{ title: w.wreck ? `Wreck of the ${w.name}` : `The ${w.name}`, maps: out.map((m) => (m.id === 'down' ? { ...m, ship: null, set: { ...m.set, title: `Wreck of the ${w.name}`, about: old, facts } } : m)) }];
}

const WILD_ROOMS: Named[] = [['North crypt'], ['South crypt'], ['Star archive'], ['Chapel of the makers']];
export function wildMaps(g: GalaxyData, w: WildRegion, at?: StarSystem): Group[] {
  const system = at ?? starOf(g, w.lairSystemId) ?? starOf(g, w.systemIds[0]), planet = system?.planets.find((p) => !/Giant/.test(p.biome)), e = shipsHere(g, system), out: BattleMap[] = [], about = WILD_KINDS[w.kind].about;
  const space = (k: string, l: Partial<Look> = {}) => inOrbit(setting(g, `${w.id}|${system?.id}|${k}`, system, { title: w.name, about, ...l }), system);
  const ground = (k: string, l: Partial<Look> = {}) => (planet ? onWorld(g, `${w.id}|${k}`, planet, { title: `${w.name}: ${planet.name}`, about, ...l }) : null);
  const add = (id: string, label: string, set: Setting | null, make: Make, foe?: [string, string], state?: BattleMap['state']) => { if (set) out.push(map(id, label, set, make, { others: foe && { name: foe[0], note: foe[1] }, state })); };
  const them = w.dweller.replace(/^\S/, (c) => c.toUpperCase());
  if (w.kind === 'Creatures') { add('lair', 'Lair', ground('lair', { title: `Lair of the ${w.dweller}`, style: 'grown' }), { kind: 'cave', what: 'nest' }, [them, 'Awake']); add('nest', 'Nesting ground', ground('nest'), { kind: 'wild', what: 'nest' }, [them, 'Feeding']); }
  if (w.kind === 'Guardians') { add('vault', 'Guarded vault', ground('vault', { style: 'carved', wear: 0.4 }), { kind: 'vault', heart: ['Vault of the makers', 'Still sealed, and still lit'], guard: ['Guardian hall', them], wings: WILD_ROOMS }, [them, 'They wake when the door does']); add('ruin', 'Ruin', ground('ruin', { style: 'carved' }), { kind: 'ruin', old: true, rooms: [['Great hall'], ['Archive'], ['Chapel'], ['Quarters'], ['Store']] }, [them, 'Patrolling']); }
  if (w.kind === 'Pirates') { add('den', 'Hideout', ground('den', { title: `Hideout in ${w.name}`, wear: 0.7 }), { kind: 'cave', what: 'hideout' }, [them, 'Counting the last haul'], 'held'); add('ambush', 'Ambush among rocks', space('ambush', { tint: '#9a4a3a' }), { kind: 'rocks', what: 'pirates' }); add('ship', 'Raider', space('ship', { title: `Raider out of ${w.name}`, tint: '#9a4a3a', wear: 0.75, style: e ? styleOf(g, e) : 'built' }), { kind: 'ship', role: 'corvettes', deck: 'whole' }, [them, 'At battle stations']); }
  if (w.kind === 'Nebula' || w.kind === 'Dead Zone') { add('hulk', 'Drifting hulk', space('hulk', { title: `Hulk in ${w.name}`, about: 'No beacon, no answer', empire: e, wear: 0.95 }), { kind: 'ship', role: 'freighter', deck: 'whole' }, w.kind === 'Dead Zone' ? ['Something aboard', 'The motion sensor says two'] : ['Survivors', 'They have stopped trusting rescuers']); add('camp', 'Lost survey', ground('camp', { title: `Lost survey camp, ${w.name}` }), { kind: 'wild', what: 'camp', who: 'lost' }); }
  add('wreck', 'Wreckage', space('wreck', { title: `Wreckage in ${w.name}`, empire: e }), { kind: 'rocks', what: 'wreck' });
  if (planet) out.push(crashOn(g, planet, undefined, `${w.id}|crash`));
  return [{ title: w.name, maps: out }];
}

/** Everything around one star that has a map, so that one can be found without knowing where to look. */
export function starMaps(g: GalaxyData, system: StarSystem): Group[] {
  const out: Group[] = [], wild = g.wilds?.find((w) => w.systemIds.includes(system.id) && w.until[system.id] === undefined && w.endYear === null);
  if (wild) out.push(...wildMaps(g, wild, system));
  for (const p of [...system.planets].sort((a, b) => b.populationBillions - a.populationBillions)) {
    out.push(...worldMaps(g, p).map((x) => ({ title: x.title.includes(p.name) ? x.title : `${p.name}: ${x.title.toLowerCase()}`, maps: x.maps.map((m) => ({ ...m, id: `${p.id}/${m.id}` })) })));
    for (const m of p.moons) if (m.use) out.push(...baseMaps(g, p, m).slice(0, 1).map((x) => ({ ...x, maps: x.maps.map((b) => ({ ...b, id: `${m.id}/${b.id}` })) })));
  }
  for (const st of system.stations) out.push(...stationMaps(g, system, st).map((x) => ({ ...x, maps: x.maps.map((m) => ({ ...m, id: `${st.id}/${m.id}` })) })));
  const e = shipsHere(g, system);
  if (e) out.push({ title: `Ships of ${shortNationName(e.name)}`, maps: (['corvettes', 'freighter', 'cruisers'] as ShipRole[]).flatMap((r) => shipMaps(g, e, r, system).flatMap((x) => x.maps.filter((m) => r !== 'cruisers' || m.id === 'command').map((m) => ({ ...m, id: `${r}/${m.id}`, label: `${ROLE_NAMES[r][0].toUpperCase()}${ROLE_NAMES[r].slice(1)}: ${m.label.toLowerCase()}` })))) });
  for (const w of (g.warships ?? []).filter((x) => x.wreck?.systemId === system.id)) out.push(...namedShipMaps(g, w).map((x) => ({ ...x, maps: x.maps.map((m) => ({ ...m, id: `${w.id}/${m.id}` })) })));
  out.push({ title: 'Open space', maps: [
    map('rocks', 'Asteroid diggings', inOrbit(setting(g, `${system.id}|rocks`, system, { title: `Rocks off ${system.name}`, about: 'Claimed, drilled, and disputed', empire: nationOf(g, system.empireId) }), system), { kind: 'rocks', what: 'mine' }),
    map('wreck', 'Wreckage', inOrbit(setting(g, `${system.id}|wreck`, system, { title: `Wreckage off ${system.name}`, about: 'Fresh enough to be worth the risk', empire: e }), system), { kind: 'rocks', what: 'wreck' }),
  ] });
  return out;
}

// ---------------------------------------------------------------- the game master's tables

const first = (x: Group[], id?: string) => { const all = x.flatMap((y) => y.maps); return all.find((m) => m.id === id || m.id.endsWith(`/${id}`)) ?? all[0]; };

/** The map on which a meeting from the encounter table is played. */
export function encounterMap(g: GalaxyData, place: EncounterPlace, row: Encounter): BattleMap | null {
  const wild = place.kind === 'wild' ? g.wilds?.find((w) => w.id === place.id) : undefined, e0 = place.kind === 'nation' ? nationOf(g, place.id) : null;
  const system = starOf(g, place.kind === 'star' ? place.id : place.kind === 'lane' ? place.from : wild?.lairSystemId ?? e0?.capitalSystemId ?? '');
  const [kind, ...rest] = row.topic.split('-'), key = rest.join('-'), e = nationOf(g, key) ?? e0 ?? shipsHere(g, system), hot: BattleMap['state'] = row.danger >= 4 ? 'fought' : 'quiet';
  const at = (m: BattleMap | undefined | null, who: string, note = '', state: BattleMap['state'] = 'quiet') => (m ? { ...meeting({ ...m, set: { ...m.set, seed: `${m.set.seed}|${hashString(row.text)}`, about: row.text } }, who, note, state), id: `meet-${hashString(row.text)}` } : null);
  const ship = (role: ShipRole, id: string, who: string, note = '', state?: BattleMap['state']) => at(e && first(shipMaps(g, e, role, system), id), who, note, state);
  const worlds = system?.planets ?? [], home = worlds.find((p) => p.populationBillions > 0), solid = worlds.find((p) => !/Giant/.test(p.biome));
  switch (kind) {
    case 'wild': {
      const w = wild ?? g.wilds?.find((x) => x.systemIds.includes(system?.id ?? '')), maps = w ? wildMaps(g, w, system).flatMap((x) => x.maps) : [];
      const text = row.text.toLowerCase(), want = /hull|vessel|ship|freighter|tug|barge|hulk|derelict|corvette/.test(text) ? ['hulk', 'ship', 'wreck'] : /field|debris|skelet|wreck/.test(text) ? ['wreck', 'nest'] : ['lair', 'vault', 'ambush', 'camp', 'nest'];
      return at(want.map((k) => maps.find((m) => m.id === k)).find((m) => !!m) ?? maps[0], w?.dweller.replace(/^\S/, (c) => c.toUpperCase()) ?? 'Whoever is out there', '', hot);
    }
    case 'patrol': case 'police': case 'tax': return ship('corvettes', 'whole', 'Boarding party', 'They ask for papers first');
    case 'fleet': return ship('cruisers', 'command', 'Bridge guard', 'Told to let nobody through');
    case 'war': return ship('corvettes', 'boarding', 'Enemy marines', 'Coming through the lock', 'held');
    case 'refugee': case 'faith': case 'cause': case 'figure': case 'court': case 'trade': case 'slaves': case 'holy': return ship('freighter', 'whole', kind === 'slaves' ? 'Overseers' : kind === 'trade' ? 'Crew' : 'Passengers', 'More of them than the manifest says');
    case 'firm': return ship('freighter', 'whole', 'Company crew', 'They have done this run before');
    case 'band': return ship('freighter', 'boarding', 'Pirates', 'Through the cargo lock', 'held');
    case 'crime': case 'debt': return ship('freighter', 'boarding', 'Boarders', 'Their transponder lies', 'held');
    case 'wreck': return ship('destroyers', 'derelict', 'Survivors', 'Holed up behind the last tight door', 'fought');
    case 'faction': return home ? at(first(worldMaps(g, home), 'warehouse'), 'Couriers', 'Waiting for the signal') : ship('corvettes', 'whole', 'Couriers');
    case 'crisis': return ship('corvettes', 'derelict', 'What came aboard', '', 'fought');
    case 'power': { const p = worlds.find((x) => x.character?.powers?.some((w) => w.kind === key)) ?? g.systems.filter((s) => s.empireId === e?.id).flatMap((s) => s.planets).find((x) => x.character?.powers?.some((w) => w.kind === key)), w = p?.character?.powers?.find((x) => x.kind === key); return p && w ? at(strongholdOf(g, p, w), w.name, `Under ${w.chief}`) : null; }
    case 'occupied': return home ? at(first(worldMaps(g, home), 'street'), 'Occupation troops', 'A checkpoint at the crossing', 'held') : null;
    case 'ruin': return home ? at(first(worldMaps(g, home), 'fallen'), 'Salvagers', 'Armed, and here first') : null;
    case 'phenomenon': return home ? at(first(worldMaps(g, home), 'port'), 'The crowd', 'There are not enough seats', 'held') : null;
    case 'life': { const p = worlds.find((x) => x.character?.life?.state === 'wild'); return p ? at(first(worldMaps(g, p), 'nest'), p.character!.life!.name.replace(/^\S/, (c) => c.toUpperCase()), 'Upwind, for now') : null; }
    case 'free': return at(system && first(starMaps(g, system), 'rocks'), 'Prospectors', 'They have a claim, and rifles');
    case 'odd3': return solid ? at(crashOn(g, solid, undefined, 'pod'), 'Whoever got here first') : at(system && first(starMaps(g, system), 'wreck'), 'Whoever got here first');
    case 'odd': case 'odd6': return at(system && first(starMaps(g, system), 'wreck'), 'Scavengers', 'Hiding behind the largest rock');
    case 'odd5': case 'odd4': return home ? at(first(worldMaps(g, home), 'port'), 'Dock crew', 'Glad of the work') : ship('freighter', 'whole', 'Trouble in the engine room');
    default: return ship('freighter', 'whole', 'Crew');
  }
}

/** The map on which an adventure comes to a head. Its id says what it is about. */
export function hookMap(g: GalaxyData, hook: Pick<Hook, 'id' | 'title' | 'text' | 'systemId'> & { danger?: number }): BattleMap | null {
  const [kind, a, b] = hook.id.replace(/#.*$/, '').split(':'), system = starOf(g, hook.systemId);
  if (!system) return null;
  const every = system.planets, planet = every.find((p) => p.id === a), home = planet ?? every.find((p) => p.populationBillions > 0), e = nationOf(g, a) ?? nationOf(g, system.empireId) ?? shipsHere(g, system);
  const at = (m: BattleMap | undefined | null, who = 'Opposition', note = '', state: BattleMap['state'] = 'quiet'): BattleMap | null => (m ? { ...meeting({ ...m, set: { ...m.set, seed: `${m.set.seed}|${hook.id}`, facts: [['Adventure', hook.title], ...m.set.facts] } }, who, note, state), id: `hook-${hashString(hook.id)}` } : null);
  const world = (id: string, p = home) => (p ? first(worldMaps(g, p), id) : undefined), any = () => first(starMaps(g, system)), ship = (role: ShipRole, id: string) => e && first(shipMaps(g, e, role, system), id);
  switch (kind) {
    case 'power': { const w = planet?.character?.powers?.find((x) => x.kind === b); return at(planet && w ? strongholdOf(g, planet, w) : any(), w?.name, w && `Under ${w.chief}`); }
    case 'work': return at(world('task') ?? any(), 'Guards', 'On a fixed round');
    case 'trouble': case 'phenomenon': return at(world('phenomenon') ?? any(), 'Desperate people', 'Not enemies yet', 'held');
    case 'mystery': return at(world('mystery') ?? any(), 'What was sealed in');
    case 'life': return at(world('nest') ?? any(), planet?.character?.life?.name.replace(/^\S/, (c) => c.toUpperCase()));
    case 'wild': { const w = g.wilds?.find((x) => x.id === a); return at(w ? first(wildMaps(g, w, system)) : any(), w?.dweller.replace(/^\S/, (c) => c.toUpperCase())); }
    case 'war': return at(world('street') ?? ship('corvettes', 'boarding'), 'Enemy soldiers', 'Dug in', 'fought');
    case 'occupied': return at(world('street') ?? any(), 'Occupation troops', 'A checkpoint at the crossing', 'held');
    case 'tie': case 'traitor': case 'throne': case 'lost': case 'exile': return at(world('villa') ?? world('tavern') ?? any(), 'Household guard', 'Loyal to someone else');
    case 'faction': case 'cause': case 'tongue': case 'crime': return at(world('warehouse') ?? any(), 'Lookouts', 'One on each door');
    case 'runaway': case 'trade': return at(ship('freighter', 'boarding'), 'Hunters', 'Paid by the head', 'held');
    case 'debt': case 'good': return at(world('port') ?? any(), 'Bailiffs', 'With papers, and guns');
    case 'holy': return at(world('holy') ?? any(), 'Wardens of the shrine');
    case 'ruin': return at(world('fallen') ?? any(), 'Salvagers', 'Armed, and here first');
    case 'crisis': return at(world('street') ?? ship('corvettes', 'derelict'), 'What brought the ruin', '', 'fought');
    case 'dispute': return at(world('street') ?? any(), 'Two patrols', 'Each says the other is trespassing', 'held');
    case 'hostage': return at(world('villa') ?? any(), 'The household guard', 'Polite, and everywhere');
    case 'firm': return at(world('warehouse') ?? any(), 'Company guards', 'Paid to not answer questions');
    case 'exiles': return at(world('street') ?? any(), 'Neighbors', 'They notice strangers');
    case 'band': { const w = g.wilds?.find((x) => x.id === g.bands?.find((b) => b.id === a)?.regionId); return at(w ? first(wildMaps(g, w, system)) : any(), 'The crew', 'Between you and the way out'); }
    case 'pact': case 'plot': return at(world('warehouse') ?? any(), 'Agents', 'Here for the same papers');
    case 'wreck': case 'rogue': { const w = g.warships?.find((x) => x.id === a); return at(w ? first(namedShipMaps(g, w), w.wreck?.planetId ? 'down' : undefined) ?? ship('corvettes', 'derelict') : any(), kind === 'wreck' ? 'Rival salvagers' : 'The crew that took it', kind === 'wreck' ? 'Here first, and armed' : 'They will hang if they surrender'); }
    case 'gate': { const st = system.stations.find((s) => s.type === 'JumpGate') ?? system.stations[0]; return at(st ? first(stationMaps(g, system, st), 'derelict') : ship('corvettes', 'derelict'), 'Nobody, so far'); }
    case 'base': case 'port': { const p = every.find((x) => x.moons.some((m) => m.id === a)), m = p?.moons.find((x) => x.id === a); return at(p && m ? first(baseMaps(g, p, m)) : any(), kind === 'base' ? 'Garrison' : 'Door staff'); }
    default: return at(world('tavern') ?? any());
  }
}

const postedOn = (g: GalaxyData, p: Planet) => g.armies?.find((a) => a.planetId === p.id);

/** Where a battle of the chronicle was fought: on the streets of the world that fell, or ship to ship above it. */
export function clashMaps(g: GalaxyData, e: HistoryEvent): Group[] {
  const b = e.battle, system = starOf(g, e.systemId ?? '');
  if (!b || !system) return [];
  const winner = nationOf(g, e.empireId), loser = nationOf(g, e.secondaryEmpireId), attacker = winner?.id === b.attackerId ? winner : loser, holder = attacker === winner ? loser : winner;
  const land = hardest((b.ground ?? []).filter((f) => f.days > 0));
  const planet = system.planets.find((p) => p.id === land?.planetId || (!land && p.name === b.place)) ?? [...system.planets].sort((x, y) => y.populationBillions - x.populationBillions).find((p) => p.populationBillions > 0) ?? system.planets.find((p) => !/Giant/.test(p.biome));
  const about = `${e.title}, Year ${e.year}${b.siegeDays ? `, after ${b.siegeDays} days of siege` : ''}`, facts: [string, string][] = [['Won by', winner?.name ?? 'Unknown'], ['Lost by', loser?.name ?? 'Unknown'], ...(land ? [['Landed', `${formatPeople(land.landed)}${land.attackers?.[0] ? `, led by the ${land.attackers[0]}` : ''}`], ['Defended by', `${formatPeople(land.defended)}${land.defenders?.[0] ? `, with the ${land.defenders[0]}` : ''}`]] as [string, string][] : [])], out: BattleMap[] = [];
  const fought = (m: BattleMap | undefined, id: string, label: string) => { if (m) out.push({ ...m, id, label, state: 'fought', set: { ...m.set, seed: `${m.set.seed}|${e.id}`, about, facts, wear: Math.max(0.6, m.set.wear) } }); };
  const ground = planet ? worldMaps(g, { ...planet, colonyEmpireId: holder?.id ?? planet.colonyEmpireId, occupied: undefined }).flatMap((x) => x.maps) : [];
  if (attacker && holder) out.push(map('boarding', 'Boarding action', { ...setting(g, `${e.id}|boarding`, system, { title: `${e.title}: boarding action`, about, empire: holder, wear: 0.6 }), facts }, { kind: 'boarding', role: 'corvettes', theirs: 'corvettes', other: setting(g, `${e.id}|other`, system, { title: '', about: '', empire: attacker, wear: 0.5 }) }, { state: 'fought' }));
  fought(ground.find((m) => m.id === 'street'), 'street', 'Fighting in the streets');
  fought(ground.find((m) => m.id === 'base'), 'base', 'Assault on the garrison');
  if (planet && !/Giant/.test(planet.biome)) out.push(map('field', 'Battlefield', { ...onWorld(g, `${e.id}|field`, planet, { title: `${e.title}: the field`, about, empire: holder, wear: 0.9 }), facts }, { kind: 'wild', what: 'battle' }));
  out.push(map('wreck', 'Wreckage in orbit', inOrbit({ ...setting(g, `${e.id}|wreck`, system, { title: `${e.title}: wreckage`, about, empire: loser, wear: 0.95 }), facts }, system, planet), { kind: 'rocks', what: 'wreck' }));
  return [{ title: e.title, maps: b.siegeDays ? [...out.filter((m) => m.id !== 'boarding'), ...out.filter((m) => m.id === 'boarding')] : out }];
}

/** Battle maps for a page of the codex, by its key. */
export function pageMaps(g: GalaxyData, key: string, war?: HistoryEvent[]): Group[] {
  const cut = key.indexOf(':'), kind = key.slice(0, cut), id = key.slice(cut + 1), system = starOf(g, id);
  if (kind === 'system') return system ? starMaps(g, system) : [];
  if (kind === 'world') { const p = g.systems.flatMap((s) => s.planets).find((x) => x.id === id); return p ? worldMaps(g, p) : []; }
  if (kind === 'wild') { const w = g.wilds?.find((x) => x.id === id); return w ? wildMaps(g, w) : []; }
  if (kind === 'ship') { const w = g.warships?.find((x) => x.id === id); return w ? namedShipMaps(g, w) : []; }
  if (kind === 'war') return (war ?? []).filter((e) => e.battle).slice(-12).flatMap((e) => clashMaps(g, e).map((x) => ({ title: `${x.title}, Year ${e.year}`, maps: x.maps.map((m) => ({ ...m, id: `${e.id}/${m.id}` })) })));
  if (kind === 'nation') {
    const e = nationOf(g, id), home = e && starOf(g, e.capitalSystemId), planet = home?.planets.filter((p) => p.colonyEmpireId === id).sort((a, b) => b.populationBillions - a.populationBillions)[0];
    if (!e || e.status === 'Extinct') return [];
    return [...(planet ? [{ title: `Capital, ${home!.name}`, maps: townMaps(g, planet, planet.cities?.find((c) => c.until === undefined)?.name ?? planet.name, largestOn(planet), undefined, undefined, true) }] : []), ...(['flagship', 'cruisers', 'corvettes', 'freighter'] as ShipRole[]).flatMap((r) => shipMaps(g, e, r).map((x) => ({ title: x.title === 'What can become of it' ? `${ROLE_NAMES[r]}: ${x.title.toLowerCase()}` : x.title, maps: x.maps.map((m) => ({ ...m, id: `${r}/${m.id}` })) })))];
  }
  return [];
}
