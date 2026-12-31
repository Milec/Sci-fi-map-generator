import type { Army, CultureId, Empire, GovernmentAuthority, PhenomenonKind, Planet, PlanetBiome, Species, StarSystem, TroopKind, WorldFeatureId } from '../types/galaxy';
import { comfort } from './species';
import { wallsOf } from './specialties';
import { hasTech, techEffects } from './technology';
import { clamp, upper } from './util';

/** Who the soldiers are, how well they fight, and what a world does to anyone who lands on it. */

interface TroopDef {
  label: string;
  plural: string;
  about: string;
  /** Worth of one soldier in the open, in a city, and in the first hours of a landing */
  open: number;
  city: number;
  landing: number;
  /** Cost of keeping one, next to a line soldier */
  cost: number;
  /** Goes into the name, before the word for the unit */
  epithet: string;
}

export const TROOPS: Record<TroopKind, TroopDef> = {
  levy: { label: 'Levy', plural: 'Levies', about: 'Conscripts with a few weeks of drill and old weapons', open: 0.6, city: 0.65, landing: 0.55, cost: 0.5, epithet: 'Levy' },
  line: { label: 'Line infantry', plural: 'Line infantry', about: 'Trained regulars who hold ground and take it', open: 1, city: 1.05, landing: 1, cost: 1, epithet: '' },
  armor: { label: 'Armored troops', plural: 'Armored troops', about: 'Heavy vehicles and walkers, strong in open country and clumsy in streets', open: 1.6, city: 0.95, landing: 1, cost: 1.6, epithet: 'Armored' },
  assault: { label: 'Drop troops', plural: 'Drop troops', about: 'Trained to fall from orbit into defended ground', open: 1.15, city: 1.2, landing: 1.7, cost: 1.7, epithet: 'Drop' },
  guard: { label: 'Guards', plural: 'Guards', about: 'Picked soldiers who protect the capital and seldom leave it', open: 1.5, city: 1.6, landing: 1.2, cost: 2, epithet: '' },
  drones: { label: 'Combat machines', plural: 'Combat machines', about: 'Autonomous machines with a few living handlers', open: 1.2, city: 0.95, landing: 1.3, cost: 1.3, epithet: 'Drone' },
  brood: { label: 'War brood', plural: 'War broods', about: 'Bred for one campaign and spent without regret', open: 0.95, city: 1.05, landing: 1.1, cost: 0.7, epithet: '' },
};

/** Soldiers who are mostly metal cost a nation few lives. */
export const livesLost = (kind: TroopKind) => (kind === 'drones' ? 0.12 : 1);

/** What a people calls the largest body of soldiers it has. */
const UNITS_OF: Record<CultureId, string> = {
  roman: 'Legion', greek: 'Phalanx', russian: 'Druzhina', norse: 'Hird', german: 'Heer', welsh: 'Teulu', egyptian: 'Medjay', persian: 'Spah', arabic: 'Jund',
  turkish: 'Ordu', mongol: 'Tumen', indian: 'Sena', chinese: 'Jun', japanese: 'Shidan', maori: 'Taua', nahua: 'Xiquipilli', andean: 'Awqa', swahili: 'Jeshi',
};
const UNITS: Record<GovernmentAuthority, string> = {
  Imperial: 'Host', Dictatorial: 'Division', Democratic: 'Corps', Oligarchic: 'Brigade', Megacorp: 'Security Group', Gestalt: 'Brood',
};

const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
/** Such as "3rd Velar Drop Legion". */
export function armyName(emp: Empire, species: Species | undefined, kind: TroopKind, n: number, home: string, penal: boolean, culture?: CultureId): string {
  const unit = emp.authority === 'Gestalt' ? (species?.archetype === 'Machine' ? 'Array' : 'Brood') : culture ? UNITS_OF[culture] : UNITS[emp.authority ?? 'Oligarchic'];
  if (kind === 'guard') return `${home} Guard`;
  return [nth(n), home, penal ? 'Penal' : TROOPS[kind].epithet, unit].filter(Boolean).join(' ');
}

/** What kind of army a nation raises next, given those it has. */
export function nextKind(emp: Empire, species: Species | undefined, have: TroopKind[]): TroopKind {
  if (emp.authority === 'Gestalt') return species?.archetype === 'Machine' ? 'drones' : 'brood';
  const n = (k: TroopKind) => have.filter((x) => x === k).length, all = have.length + 1;
  if (!n('guard')) return 'guard';
  // Those who may not own a home are given a rifle and little else
  if (emp.techLevel < 5 || ((emp.laws?.level.labor ?? 2) === 0 && n('levy') / all < 0.4)) return 'levy';
  if ((species?.archetype === 'Machine' || hasTech(emp, 'droneSwarms') || hasTech(emp, 'autonomousFoundries')) && n('drones') / all < (species?.archetype === 'Machine' ? 0.7 : 0.3)) return 'drones';
  if (emp.techLevel >= 9 && n('assault') / all < (emp.ethics.includes('Militarist') ? 0.35 : 0.2)) return 'assault';
  if (emp.techLevel >= 7 && n('armor') / all < 0.3) return 'armor';
  return 'line';
}

/** How well a nation's soldiers fight, whatever they are: arms, schooling, supplies, and what they are told. */
export function troopQuality(emp: Empire): number {
  const fx = techEffects(emp), p = emp.population;
  return (
    (0.7 + Math.min(40, emp.techLevel) * 0.022) *
    (1 + fx.combat * 0.8) *
    (p ? 0.85 + p.education * 0.3 : 1) *
    clamp(emp.economy?.munitionsRatio ?? 1, 0.5, 1.1) *
    (emp.ethics.includes('Militarist') ? 1.12 : emp.ethics.includes('Pacifist') ? 0.9 : 1) *
    (emp.laws?.level.labor === 0 ? 0.92 : 1)
  );
}

const TERRAIN: Partial<Record<PlanetBiome, [number, string]>> = {
  Ecumenopolis: [1.55, 'Fighting from tower to tower, a level at a time'],
  Alpine: [1.35, 'Mountain passes that a few could hold'],
  Tropical: [1.28, 'Jungle in which every advance lost its way'],
  Relic: [1.25, 'Ruins that hid a defender behind every wall'],
  Ocean: [1.22, 'Water on all sides of every landing ground'],
  Molten: [1.2, 'Ground too hot to stand on'],
  Frozen: [1.18, 'Cold that killed as many as the guns'],
  Arctic: [1.15, 'Winter on the ice'],
  Toxic: [1.12, 'Air that no one could breathe'],
  Tomb: [1.1, 'Old ruins full of old poison'],
  Shattered: [1.15, 'Broken ground with no straight line across it'],
  Barren: [1.05, 'Sealed domes that nobody dared to breach'],
};

/** Places where a few can hide from many. */
const COVER: Partial<Record<WorldFeatureId, string>> = {
  hollowWorld: 'Caverns that no survey had ever mapped', stoneMaze: 'A maze its defenders had walked since childhood', tombCity: 'Tunnels under a dead city', greatCanyon: 'Canyon walls lined with guns',
  worldRidge: 'A single ridge between the landing grounds and the cities', skyMountain: 'Guns on the great mountain, above the clouds', coralLabyrinth: 'Channels that only local pilots could follow', mistWorld: 'Mist that hid every ambush',
  petrifiedForest: 'A stone forest that stopped every vehicle', floatingLands: 'Lands that could be reached only one at a time', buriedMachine: 'Machinery under the ground that jammed every signal',
};
/** What a world was going through when they landed on it. */
const BESET: Partial<Record<PhenomenonKind, string>> = {
  supervolcano: 'Ash that choked engines and lungs alike', iceAge: 'An ice age that no one had packed for', greatFlood: 'Floods that cut the invaders off from each other', centuryStorm: 'A storm that kept every transport on the ground',
  desertStorm: 'Sand that stripped the landing craft', quakes: 'Quakes that swallowed the landing grounds', sporeBloom: 'Spores that filled the field hospitals', meteorRain: 'Meteors that fell on both sides', crystalPlague: 'Crystal that grew through the parked vehicles', fieldFlip: 'A magnetic field that blinded every instrument',
};
const BEASTS = ['predators', 'leviathans', 'swarms', 'burrowers', 'icebeasts'];

export interface Ground {
  /** Multiplies the strength of the defenders */
  holds: number;
  /** Multiplies the strength of the attackers */
  comes: number;
  /** Whether most of the fighting is in streets */
  city: boolean;
  /** What helps the defenders most, and by how much */
  best: [number, string];
}
/** What the world itself does for each side. */
export function groundOf(p: Planet, sys: StarSystem, holderId: string, invaders: Species | undefined): Ground {
  const walls = p.specialty?.kind === 'fortress' ? wallsOf(sys, holderId) * 2.2 : 0;
  const [rough, story] = TERRAIN[p.biome] ?? [1, ''];
  const crowd = p.biome === 'Ecumenopolis' ? 1 : 1 + Math.min(0.25, p.populationBillions / 160);
  const heavy = p.gravityG > 1.5 ? 1 + Math.min(0.15, (p.gravityG - 1.5) * 0.15) : 1;
  const suits = comfort(invaders, p.biome);
  const c = p.character, cover = c?.features.map((id) => COVER[id]).find(Boolean), beset = c?.phenomenon && BESET[c.phenomenon.kind];
  const beasts = c?.life?.state === 'wild' && BEASTS.includes(c.life.kind) ? c.life : undefined, rubble = 1 + Math.min(0.2, (p.ruin ?? 0) * 0.25);
  // Those who were born here had the fever as children
  const fever = p.ecology?.fever;
  const options: [number, string][] = [
    [1 + walls, `The fortifications of ${p.name}`], [rough, story], [crowd, 'Cities that had to be cleared street by street'],
    [heavy, `Gravity of ${p.gravityG.toFixed(1)} g, which wore the invaders down`], [suits < 0.9 ? 1.1 : 1, 'A climate the invaders were not made for'],
    [cover ? 1.14 : 1, cover ?? ''], [beset ? 1.16 : 1, beset ?? ''], [rubble, 'Rubble from older wars, with a gun behind every wall'],
    [beasts ? 1.13 : 1, `The ${beasts?.name ?? ''}, which hunted both sides and knew the ground better than either`], [fever ? 1.15 : 1, `${upper(fever?.name ?? '')}, which filled more beds than the fighting did`],
  ];
  return {
    holds: rough * crowd * (1 + walls) * (cover ? 1.1 : 1) * rubble, comes: (Math.min(1.1, suits) / heavy) * (beset ? 0.9 : 1) * (beasts ? 0.95 : 1) * (fever ? 0.9 : 1), city: p.biome === 'Ecumenopolis' || p.populationBillions >= 25,
    best: options.reduce((a, b) => (b[0] > a[0] ? b : a)),
  };
}

/** Fighting worth of an army, before what its nation adds. */
export const worthOf = (a: Pick<Army, 'kind' | 'troops' | 'skill'>, how: 'open' | 'city' | 'landing', city = false) =>
  a.troops * (how === 'landing' ? (TROOPS[a.kind].landing + TROOPS[a.kind][city ? 'city' : 'open']) / 2 : TROOPS[a.kind][how]) * (0.75 + a.skill * 0.6);

/** What each soldier of a kind costs to keep, in munitions, alloys, food, and energy, for a billion. */
export const KEEP = { munitions: 9, alloys: 3.2, food: 2.4, energy: 2.2 } as const;

export const SKILLS = ['Raw', 'Trained', 'Seasoned', 'Veteran', 'Elite'] as const;
export const skillName = (skill: number) => SKILLS[Math.min(4, Math.floor(skill * 5))];
