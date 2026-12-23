import type { Empire, GalaxyData, GovernmentSubType, HistorySnapshot, Planet, StarSystem, WorkSector } from '../types/galaxy';
import { currentRuler } from './leaders';
import { getSystemEmpires } from './ownership';
import { generateSyllableName, PRNG } from './prng';

/**
 * How each government divides its territory, and who runs each part.
 *
 * Everything here is worked out from the map as it stands, so it follows conquests and edits
 * without being stored. Only names the user typed are kept, in `GalaxyData.offices`.
 */

/** What decides where the internal borders run. */
type Basis =
  | { by: 'region'; region: 'superSectorId' | 'sectorId' | 'subSectorId' }
  /** Districts grown until each holds a similar number of people, or of systems */
  | { by: 'equal'; weight: 'people' | 'systems'; size: number }
  /** Lands around the places that matter most to this government; each system answers to the nearest */
  | { by: 'seats'; seat: SeatKind; size: number }
  /** Bands of lane distance from the capital */
  | { by: 'rings'; size: number }
  /** Slices running from the capital to the frontier */
  | { by: 'wedges'; size: number }
  /** Everything reached through the same lane out of the capital */
  | { by: 'branches'; size: number }
  | { by: 'species'; size: number }
  | { by: 'industry'; size: number };

type SeatKind = 'people' | 'learning' | 'wealth' | 'believers' | 'lanes' | 'deposits' | 'bases' | 'research';

interface Office {
  /** What the territory is called, such as "Duchy" */
  unit: string;
  units: string;
  /** One is chosen for each holder, such as "Duke" or "Duchess" */
  titles: string[];
  duty: string;
}

interface DivisionTier extends Office {
  basis: Basis;
}

type Tenure = 'inherited' | 'elected' | 'appointed' | 'none';

export interface AdministrationStyle {
  /** How the land is divided */
  land: string;
  /** How offices are filled */
  offices: string;
  tenure: Tenure;
  /** Typical years in office */
  term: number;
  /** From the largest divisions to the smallest */
  tiers: DivisionTier[];
  system: Office;
  world: Office;
  /** The division around the capital has no officeholder of its own */
  crownLand?: string;
}

const region = (r: 'superSectorId' | 'sectorId' | 'subSectorId'): Basis => ({ by: 'region', region: r });
const seats = (seat: SeatKind, size: number): Basis => ({ by: 'seats', seat, size });
const equal = (weight: 'people' | 'systems', size: number): Basis => ({ by: 'equal', weight, size });
const tier = (unit: string, units: string, titles: string | string[], basis: Basis, duty: string): DivisionTier => ({
  unit, units, titles: ([] as string[]).concat(titles), basis, duty,
});
const office = (unit: string, units: string, titles: string | string[], duty: string): Office => ({
  unit, units, titles: ([] as string[]).concat(titles), duty,
});

export const ADMINISTRATIONS: Record<GovernmentSubType, AdministrationStyle> = {
  // === DEMOCRATIC ===
  'Constitutional Republic': {
    land: 'Member states follow the old sector lines. Inside each one, districts are redrawn so that every representative speaks for a similar number of people.',
    offices: 'Every office is elected.',
    tenure: 'elected', term: 8,
    tiers: [
      tier('State', 'States', 'State Governor', region('sectorId'), 'Heads a member state with its own laws and courts'),
      tier('District', 'Districts', 'Representative', equal('people', 5), 'Speaks for the district in the national assembly'),
    ],
    system: office('Constituency', 'Constituencies', 'Commissioner', 'Runs shared services in one star system'),
    world: office('Municipality', 'Municipalities', 'Planetary Mayor', 'Governs one world'),
  },
  'Workers Union': {
    land: 'Territory belongs to industries before it belongs to places. Each system joins the union of the work most of its people do, wherever it lies, and neighbors form communes inside it.',
    offices: 'Workplaces elect delegates, who can be recalled at any time.',
    tenure: 'elected', term: 5,
    tiers: [
      tier('Union', 'Unions', 'General Delegate', { by: 'industry', size: 60 }, 'Plans the work of one industry across the nation'),
      tier('Commune', 'Communes', 'Commune Secretary', equal('systems', 6), 'Shares out housing, food, and labor among neighboring systems'),
    ],
    system: office('Council', 'Councils', 'Council Chair', 'Chairs the workers council of one star system'),
    world: office('Workplace', 'Workplaces', 'Shop Steward', 'Represents the workers of one world'),
  },
  'Elite Democracy': {
    land: 'Prefectures form around the best-educated worlds, so that every citizen lives within reach of an academy where the vote can be earned.',
    offices: 'Citizens who have earned the vote elect officials from those who passed the service examinations.',
    tenure: 'elected', term: 12,
    tiers: [
      tier('Prefecture', 'Prefectures', 'Prefect', seats('learning', 24), 'Oversees academies, examinations, and civic service'),
      tier('Precinct', 'Precincts', 'Tribune', equal('people', 6), 'Defends the rights of citizens and hears appeals'),
    ],
    system: office('Magistracy', 'Magistracies', 'Magistrate', 'Judges and administers one star system'),
    world: office('Ward', 'Wards', 'Proctor', 'Keeps the citizen rolls of one world'),
  },

  // === OLIGARCHIC ===
  'Executive Directorate': {
    land: 'The survey map is law. Directorates and departments follow super sector and sector lines exactly, with no regard for local custom.',
    offices: 'The board appoints directors and moves them on before they grow attached to a place.',
    tenure: 'appointed', term: 10,
    tiers: [
      tier('Directorate', 'Directorates', 'Regional Director', region('superSectorId'), 'Carries out the plan of the board across a super sector'),
      tier('Department', 'Departments', 'Department Head', region('sectorId'), 'Meets the targets set for a sector'),
    ],
    system: office('Bureau', 'Bureaus', 'Administrator', 'Manages one star system'),
    world: office('Office', 'Offices', 'Superintendent', 'Manages one world'),
  },
  'Theocratic Conclave': {
    land: 'Each archdiocese surrounds the world with the most faithful. Dioceses and parishes answer to the nearest holy seat.',
    offices: 'The conclave ordains its clergy for life.',
    tenure: 'appointed', term: 30,
    tiers: [
      tier('Archdiocese', 'Archdioceses', 'Archprelate', seats('believers', 26), 'Keeps the doctrine and sits in the conclave'),
      tier('Diocese', 'Dioceses', 'Prelate', seats('believers', 7), 'Ordains clergy and collects the tithe'),
    ],
    system: office('Abbey', 'Abbeys', 'Abbot', 'Leads the order that runs one star system'),
    world: office('Parish', 'Parishes', 'Rector', 'Tends to and governs one world'),
  },
  'Plutocratic Council': {
    land: 'The great merchant houses divide the nation between them. Each holds what lies closest to its richest world.',
    offices: 'Houses pass their seats down the family. Everyone below them is hired.',
    tenure: 'inherited', term: 34,
    tiers: [
      tier('House', 'Houses', 'Magnate', seats('wealth', 22), 'Heads a merchant house and holds its seat on the council'),
      tier('Estate', 'Estates', 'Factor', seats('wealth', 6), 'Runs the business of the house in one area'),
    ],
    system: office('Stewardship', 'Stewardships', 'Steward', 'Collects rents and tolls in one star system'),
    world: office('Holding', 'Holdings', 'Bailiff', 'Keeps order and accounts on one world'),
  },

  // === DICTATORIAL ===
  'Military Junta': {
    land: 'There are no provinces, only commands. Each district is the space that one fleet base can reach first.',
    offices: 'High command posts officers by rank and rotates them often, so that no one builds a private army.',
    tenure: 'appointed', term: 6,
    tiers: [
      tier('Military District', 'Military Districts', 'Marshal', seats('bases', 24), 'Commands every ship and soldier in the district'),
      tier('Garrison Zone', 'Garrison Zones', 'Colonel', seats('bases', 7), 'Holds a group of systems and its supply lines'),
    ],
    system: office('Post', 'Posts', 'Commandant', 'Commands the garrison of one star system'),
    world: office('Barracks', 'Barracks', 'Provost', 'Enforces martial law on one world'),
    crownLand: 'High command reserve',
  },
  'Vanguard Autocracy': {
    land: 'Rank depends on distance from the capital. Zones form bands around it, and the outer ones are trusted least and watched most.',
    offices: 'The party appoints commissars, and removes them without notice.',
    tenure: 'appointed', term: 7,
    tiers: [
      tier('Zone', 'Zones', 'Zone Secretary', { by: 'rings', size: 26 }, 'Speaks for the party across a whole band of the nation'),
      tier('Commissariat', 'Commissariats', 'Commissar', equal('systems', 7), 'Watches over loyalty, quotas, and the other officials'),
    ],
    system: office('Committee', 'Committees', 'Committee Chair', 'Chairs the party committee of one star system'),
    world: office('Cell', 'Cells', 'Cell Leader', 'Leads the party on one world'),
    crownLand: 'Direct party rule',
  },
  'Divine Mandate': {
    land: 'Marches run like rays from the holy capital to the frontier, so that every one of them touches both the shrine and the unbelievers.',
    offices: 'The prophet names each exarch in person, and only the prophet can remove one.',
    tenure: 'appointed', term: 22,
    tiers: [
      tier('March', 'Marches', 'Exarch', { by: 'wedges', size: 24 }, 'Leads pilgrims in and crusades out along one march'),
      tier('Inquisition', 'Inquisitions', 'Inquisitor', seats('believers', 7), 'Roots out heresy in a group of systems'),
    ],
    system: office('Shrine', 'Shrines', 'Confessor', 'Hears oaths and gives judgment in one star system'),
    world: office('Congregation', 'Congregations', 'Deacon', 'Leads the faithful of one world'),
    crownLand: 'The Holy See',
  },

  // === IMPERIAL ===
  'Absolute Autocracy': {
    land: 'Land is held from the throne in a strict chain. A duke holds a sector, a count a sub-sector, a baron a star system, and a governor a world.',
    offices: 'Titles pass from parent to child. Governors serve at the pleasure of their baron.',
    tenure: 'inherited', term: 34,
    tiers: [
      tier('Duchy', 'Duchies', ['Duke', 'Duchess'], region('sectorId'), 'Holds a sector and leads its levies to war'),
      tier('County', 'Counties', ['Count', 'Countess'], region('subSectorId'), 'Holds a sub-sector and its courts'),
    ],
    system: office('Barony', 'Baronies', ['Baron', 'Baroness'], 'Holds one star system and its stations'),
    world: office('Governorate', 'Governorates', 'Governor', 'Manages one world for the baron'),
    crownLand: 'Crown land',
  },
  'Electoral Empire': {
    land: 'Old realms that joined the empire by treaty keep their own borders. Each principality grew around a populous world, and its prince has a vote when the throne falls empty.',
    offices: 'Titles are inherited. The throne is not: the princes elect who takes it.',
    tenure: 'inherited', term: 34,
    tiers: [
      tier('Principality', 'Principalities', ['Elector-Prince', 'Elector-Princess'], seats('people', 34), 'Rules a sovereign realm within the empire and votes for the monarch'),
      tier('Landgraviate', 'Landgraviates', ['Landgrave', 'Landgravine'], seats('people', 8), 'Holds a group of systems for the prince'),
    ],
    system: office('Burgraviate', 'Burgraviates', ['Burgrave', 'Burgravine'], 'Holds the citadel of one star system'),
    world: office('Reeveship', 'Reeveships', 'Reeve', 'Manages one world for the burgrave'),
    crownLand: 'Imperial demesne',
  },
  'Celestial Sultanate': {
    land: 'Each people is ruled as a satrapy of its own, with its own customs and laws, for as long as the tribute arrives.',
    offices: 'The court appoints satraps from noble families. Beys inherit.',
    tenure: 'inherited', term: 26,
    tiers: [
      tier('Satrapy', 'Satrapies', 'Satrap', { by: 'species', size: 45 }, 'Rules one people and sends its tribute to the court'),
      tier('Beylik', 'Beyliks', 'Bey', seats('lanes', 8), 'Guards a junction of the lanes and taxes what passes'),
    ],
    system: office('Emirate', 'Emirates', ['Emir', 'Emira'], 'Holds one star system'),
    world: office('Wilayah', 'Wilayahs', 'Wali', 'Governs one world'),
    crownLand: 'Lands of the court',
  },

  // === MEGACORP ===
  'Trade Consortium': {
    land: 'Territory follows traffic. Every franchise zone surrounds a busy junction of the hyperlanes and covers the stars that ship through it.',
    offices: 'Managers are hired on contract and keep the post while the numbers are good.',
    tenure: 'appointed', term: 9,
    tiers: [
      tier('Franchise Zone', 'Franchise Zones', 'Regional President', seats('lanes', 22), 'Answers to the board for the profits of a trade zone'),
      tier('Market', 'Markets', 'Market Manager', seats('lanes', 6), 'Sets prices and schedules for a group of systems'),
    ],
    system: office('Branch', 'Branches', 'Branch Manager', 'Runs the exchange of one star system'),
    world: office('Franchise', 'Franchises', 'Franchisee', 'Pays for the right to run one world'),
  },
  'Corporate Syndicate': {
    land: 'Holdings are staked out around the richest ore and energy deposits. What lies between them is worth only the fuel to cross it.',
    offices: 'Bosses take their posts and keep them until someone stronger wants them.',
    tenure: 'appointed', term: 8,
    tiers: [
      tier('Extraction Holding', 'Extraction Holdings', 'Holding Boss', seats('deposits', 22), 'Controls a cluster of deposits and the private fleet guarding it'),
      tier('Concession', 'Concessions', 'Overseer', seats('deposits', 6), 'Meets the quota for a group of systems'),
    ],
    system: office('Claim', 'Claims', 'Fixer', 'Settles what needs settling in one star system'),
    world: office('Site', 'Sites', 'Foreman', 'Works one world'),
  },
  'Venture Technocracy': {
    land: 'Divisions gather around the worlds with the most researchers. Each owns the patents from its territory.',
    offices: 'Leaders are appointed on the strength of their results.',
    tenure: 'appointed', term: 11,
    tiers: [
      tier('Division', 'Divisions', 'Division Director', seats('research', 24), 'Funds a field of research and the space that pays for it'),
      tier('Campus', 'Campuses', 'Principal Investigator', seats('research', 6), 'Leads the laboratories of a group of systems'),
    ],
    system: office('Project', 'Projects', 'Project Lead', 'Runs one star system as a project with a budget'),
    world: office('Site', 'Sites', 'Site Manager', 'Runs one world'),
  },

  // === GESTALT ===
  'Neural Hive Mind': {
    land: 'The hive grows along the lanes like a root. Everything reached through the same lane out of the first nest is one brood.',
    offices: 'No one is appointed. Each node is a part of the same mind, grown where it was needed.',
    tenure: 'none', term: 400,
    tiers: [
      tier('Brood', 'Broods', 'Brood Queen', { by: 'branches', size: 34 }, 'Breeds drones for a whole limb of the hive'),
      tier('Nest', 'Nests', 'Synapse', equal('systems', 7), 'Carries thought between neighboring systems'),
    ],
    system: office('Node', 'Nodes', 'Relay Drone', 'Senses for the hive in one star system'),
    world: office('Hatchery', 'Hatcheries', 'Tender', 'Tends to the drones of one world'),
    crownLand: 'The Overmind',
  },
  'Machine Intelligence': {
    land: 'Territory is divided into clusters as close to equal in size as the lanes allow, because equal clusters are the easiest to schedule. They are numbered, not named.',
    offices: 'Each post is a process. If one fails, a copy resumes its work.',
    tenure: 'none', term: 400,
    tiers: [
      tier('Cluster', 'Clusters', 'Cluster Scheduler', equal('systems', 32), 'Balances work across about thirty systems'),
      tier('Array', 'Arrays', 'Array Controller', equal('systems', 8), 'Balances work across a handful of systems'),
    ],
    system: office('Server', 'Servers', 'Subroutine', 'Operates one star system'),
    world: office('Thread', 'Threads', 'Daemon', 'Operates one world'),
    crownLand: 'The core',
  },
  'Cybernetic Consensus': {
    land: 'Relays form where the most lanes meet, since that is where the most minds can hear each other. Every system joins the relay it hears best.',
    offices: 'Each choir chooses a voice to speak for it. The voice changes when the mood does.',
    tenure: 'elected', term: 4,
    tiers: [
      tier('Relay', 'Relays', 'Voice', seats('lanes', 24), 'Speaks for every linked mind in the relay'),
      tier('Choir', 'Choirs', 'Harmonizer', equal('people', 7), 'Settles disagreements before they are noticed'),
    ],
    system: office('Link', 'Links', 'Listener', 'Keeps one star system connected'),
    world: office('Circle', 'Circles', 'Speaker', 'Speaks for one world'),
  },
};

// ---- Working out the divisions ----

export interface OfficeName {
  name?: string;
  holder?: string;
}

export interface Holder {
  title: string;
  /** Empty for minds that have no names of their own */
  name: string;
  /** Why nobody but the ruler holds this office */
  crown?: string;
}

export interface Division {
  /** Also the key of the user's own names for it */
  id: string;
  empireId: string;
  tier: DivisionTier;
  name: string;
  holder: Holder;
  seatId: string;
  systemIds: string[];
  worlds: number;
  people: number;
  children: Division[];
}

export interface Administration {
  empire: Empire;
  style: AdministrationStyle;
  /** Tiers in use, largest first. A small nation has no need of the upper ones. */
  tiers: DivisionTier[];
  divisions: Division[];
}

type Galaxy = Pick<GalaxyData, 'systems' | 'hyperlanes' | 'empires' | 'species' | 'fleets' | 'currentYear' | 'offices'> &
  Pick<GalaxyData, 'superSectors' | 'sectors' | 'subSectors'>;

interface Land {
  galaxy: Galaxy;
  empire: Empire;
  byId: Map<string, StarSystem>;
  /** Lanes that stay inside the nation */
  links: Map<string, string[]>;
  worldsOf: (s: StarSystem) => Planet[];
  peopleOf: (s: StarSystem) => number;
  capitalId: string;
}

interface Part {
  ids: string[];
  /** Name of the territory itself, when the way it was drawn gives it one */
  label?: string;
  /** The label is the whole name rather than what follows "of" */
  whole?: boolean;
}

const dist = (a: StarSystem, b: StarSystem) => Math.hypot(a.x - b.x, a.y - b.y);

const LANE_WEIGHT = [0, 1, 3, 7, 12];

function seatScore(land: Land, kind: SeatKind): (s: StarSystem) => number {
  const { worldsOf, peopleOf, galaxy, empire } = land;
  const sum = (s: StarSystem, of: (p: Planet) => number) => worldsOf(s).reduce((n, p) => n + of(p), 0);
  /** Excellence first and size second, or every government would settle on the same crowded worlds */
  const best = (s: StarSystem, of: (p: Planet) => number, power: number) =>
    peopleOf(s) > 0 ? (sum(s, (p) => of(p) * p.populationBillions) / peopleOf(s)) ** power * peopleOf(s) ** 0.3 : 0;
  switch (kind) {
    case 'people':
      return peopleOf;
    case 'learning':
      return (s) => best(s, (p) => p.society?.education ?? 0.5, 6);
    case 'wealth':
      return (s) => best(s, (p) => p.society?.prosperity ?? 0.5, 6);
    case 'research':
      return (s) =>
        best(s, (p) => p.society?.jobs.research ?? 0.05, 1.5) *
        (1 + s.stations.filter((st) => st.type === 'ResearchArray' && st.empireId === empire.id).length);
    case 'believers':
      return (s) => best(s, (p) => (p.faithId && (!empire.stateFaithId || p.faithId === empire.stateFaithId) ? 1 : 0.1), 2);
    case 'deposits':
      return (s) => s.planets.reduce((n, p) => n + p.economy.capacity.ore + p.economy.capacity.energy, 0);
    case 'bases': {
      const docked = new Map<string, number>();
      for (const f of galaxy.fleets) if (f.empireId === empire.id) docked.set(f.systemId, (docked.get(f.systemId) ?? 0) + 4);
      return (s) =>
        (docked.get(s.id) ?? 0) +
        s.stations.filter((st) => st.empireId === empire.id && (st.type === 'Citadel' || st.type === 'Starport')).length * 2 +
        peopleOf(s) * 0.02;
    }
    case 'lanes': {
      const traffic = new Map<string, number>();
      for (const l of galaxy.hyperlanes) {
        for (const id of [l.from, l.to]) traffic.set(id, (traffic.get(id) ?? 0) + LANE_WEIGHT[l.tier ?? 1]);
      }
      return (s) => traffic.get(s.id) ?? 0;
    }
  }
}

/** The most important places, kept well apart from each other. The capital always comes first. */
function chooseSeats(land: Land, ids: string[], count: number, score: (s: StarSystem) => number): string[] {
  const all = ids.map((id) => land.byId.get(id)!);
  const values = new Map(all.map((s) => [s.id, score(s)]));
  const best = Math.max(1e-6, ...values.values());
  const first = ids.includes(land.capitalId)
    ? land.byId.get(land.capitalId)!
    : all.reduce((a, b) => (values.get(b.id)! > values.get(a.id)! ? b : a));
  const chosen = [first];
  const gap = new Map(all.map((s) => [s.id, dist(s, first)]));
  while (chosen.length < Math.min(count, all.length)) {
    const reach = Math.max(1e-6, ...gap.values());
    let pick: StarSystem | null = null;
    let top = -1;
    for (const s of all) {
      const room = gap.get(s.id)! / reach;
      if (room <= 0) continue;
      const v = (0.25 + values.get(s.id)! / best) * room ** 1.5;
      if (v > top) [top, pick] = [v, s];
    }
    if (!pick) break;
    chosen.push(pick);
    for (const s of all) gap.set(s.id, Math.min(gap.get(s.id)!, dist(s, pick)));
  }
  return chosen.map((s) => s.id);
}

/** Stars that no lane inside the nation reaches answer to the nearest division. */
function adoptStrays(land: Land, ids: string[], owner: Map<string, number>, seatIds: string[]) {
  for (const id of ids) {
    if (owner.has(id)) continue;
    const s = land.byId.get(id)!;
    let near = 0;
    seatIds.forEach((sid, i) => {
      if (dist(s, land.byId.get(sid)!) < dist(s, land.byId.get(seatIds[near])!)) near = i;
    });
    owner.set(id, near);
  }
}

const collect = (ids: string[], owner: Map<string, number>, count: number): Part[] =>
  Array.from({ length: count }, (_, i) => ({ ids: ids.filter((id) => owner.get(id) === i) })).filter((p) => p.ids.length > 0);

function aroundSeats(land: Land, ids: string[], seatIds: string[]): Part[] {
  const inside = new Set(ids);
  const owner = new Map(seatIds.map((id, i) => [id, i]));
  let edge = [...seatIds];
  while (edge.length > 0) {
    const next: string[] = [];
    for (const id of edge) {
      for (const n of land.links.get(id) ?? []) {
        if (!inside.has(n) || owner.has(n)) continue;
        owner.set(n, owner.get(id)!);
        next.push(n);
      }
    }
    edge = next;
  }
  adoptStrays(land, ids, owner, seatIds);
  return collect(ids, owner, seatIds.length);
}

/** Grows districts one star at a time, always letting the smallest choose next. */
function equalParts(land: Land, ids: string[], count: number, weigh: (s: StarSystem) => number): Part[] {
  const seatIds = chooseSeats(land, ids, count, () => 1);
  const inside = new Set(ids);
  const owner = new Map(seatIds.map((id, i) => [id, i]));
  const weight = seatIds.map((id) => weigh(land.byId.get(id)!));
  const edges = seatIds.map((id) => new Set((land.links.get(id) ?? []).filter((n) => inside.has(n) && !owner.has(n))));
  for (;;) {
    let grow = -1;
    edges.forEach((e, i) => {
      for (const id of e) if (owner.has(id)) e.delete(id);
      if (e.size > 0 && (grow < 0 || weight[i] < weight[grow])) grow = i;
    });
    if (grow < 0) break;
    const seat = land.byId.get(seatIds[grow])!;
    const take = [...edges[grow]].reduce((a, b) => (dist(land.byId.get(b)!, seat) < dist(land.byId.get(a)!, seat) ? b : a));
    owner.set(take, grow);
    weight[grow] += weigh(land.byId.get(take)!);
    for (const n of land.links.get(take) ?? []) if (inside.has(n) && !owner.has(n)) edges[grow].add(n);
  }
  adoptStrays(land, ids, owner, seatIds);
  return collect(ids, owner, seatIds.length);
}

/** Scraps too small to govern join the neighbor they share the most lanes with, or else the nearest. */
function mergeScraps(land: Land, parts: Part[], smallest: number): Part[] {
  const list = parts.map((p) => ({ ...p, ids: [...p.ids] }));
  for (;;) {
    if (list.length < 2) return list;
    const i = list.reduce((a, p, k) => (p.ids.length < list[a].ids.length ? k : a), 0);
    if (list[i].ids.length >= smallest) return list;
    const [scrap] = list.splice(i, 1);
    const mine = new Set(scrap.ids);
    const from = land.byId.get(scrap.ids[0])!;
    const ties = list.map((p) => p.ids.reduce((n, id) => n + (land.links.get(id) ?? []).filter((x) => mine.has(x)).length, 0));
    const gaps = list.map((p) => Math.min(...p.ids.map((id) => dist(land.byId.get(id)!, from))));
    const into = list.reduce((a, _, k) => (ties[k] > ties[a] || (ties[k] === ties[a] && gaps[k] < gaps[a]) ? k : a), 0);
    list[into].ids.push(...scrap.ids);
  }
}

function groupBy(ids: string[], key: (id: string) => string): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const id of ids) groups.set(key(id), [...(groups.get(key(id)) ?? []), id]);
  return groups;
}

function hopsFrom(land: Land, start: string, ids: string[]) {
  const inside = new Set(ids);
  const hops = new Map([[start, 0]]);
  const branch = new Map<string, string>();
  let edge = [start];
  while (edge.length > 0) {
    const next: string[] = [];
    for (const id of edge) {
      for (const n of land.links.get(id) ?? []) {
        if (!inside.has(n) || hops.has(n)) continue;
        hops.set(n, hops.get(id)! + 1);
        branch.set(n, branch.get(id) ?? n);
        next.push(n);
      }
    }
    edge = next;
  }
  return { hops, branch };
}

const INDUSTRIES: Record<WorkSector, string> = {
  farming: 'Farmers', extraction: 'Miners', industry: 'Machinists', research: 'Engineers', services: 'Transport', military: 'Shipwrights',
};
const BANDS = ['Inner', 'Middle', 'Outer', 'Frontier'];
/** Map north is up, where y is smallest */
const COMPASS = ['Eastern', 'Southeastern', 'Southern', 'Southwestern', 'Western', 'Northwestern', 'Northern', 'Northeastern'];

/** Breaks up a group that grew far beyond the usual size, such as a people who are nearly the whole nation. */
function splitLarge(land: Land, parts: Part[], size: number): Part[] {
  return parts.flatMap((p) => {
    const n = Math.round(p.ids.length / size);
    if (n < 2) return [p];
    return aroundSeats(land, p.ids, chooseSeats(land, p.ids, n, land.peopleOf)).map((x) => ({ ids: x.ids }));
  });
}

function divide(land: Land, ids: string[], basis: Basis): Part[] {
  const { galaxy, byId, capitalId } = land;
  if (basis.by === 'region') {
    const list = basis.region === 'superSectorId' ? galaxy.superSectors : basis.region === 'sectorId' ? galaxy.sectors : galaxy.subSectors;
    const parts = [...groupBy(ids, (id) => byId.get(id)![basis.region])].map(([key, group]): Part => ({
      ids: group,
      label: list.find((r) => r.id === key)?.name.replace(/ (Sub-)?Sector$/, ''),
    }));
    return mergeScraps(land, parts, basis.region === 'subSectorId' ? 1 : 3);
  }

  const count = Math.max(1, Math.round(ids.length / basis.size));
  switch (basis.by) {
    case 'equal':
      return equalParts(land, ids, count, basis.weight === 'people' ? (s) => land.peopleOf(s) + 0.05 : () => 1);
    case 'seats':
      return aroundSeats(land, ids, chooseSeats(land, ids, count, seatScore(land, basis.seat)));
    case 'rings': {
      const { hops } = hopsFrom(land, capitalId, ids);
      const home = byId.get(capitalId)!;
      const far = Math.max(0, ...hops.values()) + 1;
      const order = [...ids].sort((a, b) => (hops.get(a) ?? far) - (hops.get(b) ?? far) || dist(byId.get(a)!, home) - dist(byId.get(b)!, home));
      const n = Math.min(BANDS.length, count);
      return Array.from({ length: n }, (_, i): Part => ({
        ids: order.slice(Math.round((i * order.length) / n), Math.round(((i + 1) * order.length) / n)),
        label: `${n === 2 && i === 1 ? 'Outer' : BANDS[i]} Zone`,
        whole: true,
      }));
    }
    case 'wedges': {
      if (count < 2) return [{ ids }];
      const home = byId.get(capitalId)!;
      const n = Math.min(8, count);
      const angle = (id: string) => Math.atan2(byId.get(id)!.y - home.y, byId.get(id)!.x - home.x);
      const order = ids.filter((id) => id !== capitalId).sort((a, b) => angle(a) - angle(b));
      const used = new Set<string>();
      return Array.from({ length: n }, (_, i): Part => {
        const group = order.slice(Math.round((i * order.length) / n), Math.round(((i + 1) * order.length) / n));
        const mid = group.reduce((v, id) => ({ x: v.x + Math.cos(angle(id)), y: v.y + Math.sin(angle(id)) }), { x: 0, y: 0 });
        const point = COMPASS[(Math.round(Math.atan2(mid.y, mid.x) / (Math.PI / 4)) + 8) % 8];
        const fresh = !used.has(point);
        used.add(point);
        return { ids: i === 0 ? [capitalId, ...group] : group, ...(fresh && { label: `${point} March`, whole: true }) };
      });
    }
    case 'branches': {
      const { branch } = hopsFrom(land, capitalId, ids);
      const limbs = groupBy(ids.filter((id) => branch.has(id)), (id) => branch.get(id)!);
      const lost = ids.filter((id) => !branch.has(id) && id !== capitalId);
      const parts = [...limbs.values()].map((group): Part => ({ ids: group }));
      if (lost.length > 0) parts.push({ ids: lost });
      if (parts.length === 0) return [{ ids }];
      parts.reduce((a, b) => (b.ids.length > a.ids.length ? b : a)).ids.push(capitalId);
      return splitLarge(land, mergeScraps(land, parts, Math.min(5, ids.length)), basis.size * 1.4);
    }
    case 'species':
    case 'industry': {
      const shareOf = (p: Planet): Record<string, number> =>
        (basis.by === 'species' ? p.demographics : p.society?.jobs) ?? {};
      // A place belongs to the work it does more of than the rest of the nation, not to whatever is common everywhere
      const usual = new Map<string, number>();
      if (basis.by === 'industry') {
        for (const id of ids) {
          for (const p of land.worldsOf(byId.get(id)!)) {
            for (const [k, share] of Object.entries(shareOf(p))) usual.set(k, (usual.get(k) ?? 0) + share * p.populationBillions);
          }
        }
      }
      const top = (s: StarSystem): string => {
        const tally = new Map<string, number>();
        for (const p of land.worldsOf(s)) {
          for (const [k, share] of Object.entries(shareOf(p))) {
            tally.set(k, (tally.get(k) ?? 0) + (share * p.populationBillions) / Math.max(1e-6, usual.get(k) ?? 1));
          }
        }
        return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? '';
      };
      const groups = groupBy(ids, (id) => top(byId.get(id)!));
      // Stars where nobody lives go along with their neighbors
      const empty = groups.get('') ?? [];
      groups.delete('');
      if (groups.size === 0) return [{ ids }];
      const label = (key: string): Pick<Part, 'label' | 'whole'> =>
        basis.by === 'species'
          ? { label: `the ${galaxy.species.find((s) => s.id === key)?.name ?? 'Unknown'}` }
          : { label: `${INDUSTRIES[key as WorkSector]} Union`, whole: true };
      const parts = mergeScraps(land, [...groups].map(([key, group]): Part => ({ ids: group, ...label(key) })), Math.min(3, ids.length));
      const owner = new Map(parts.flatMap((p, i) => p.ids.map((id) => [id, i] as [string, number])));
      for (const id of empty) {
        const s = byId.get(id)!;
        const near = [...owner.keys()].filter((x) => !empty.includes(x)).reduce((a, b) => (dist(byId.get(b)!, s) < dist(byId.get(a)!, s) ? b : a));
        parts[owner.get(near)!].ids.push(id);
      }
      return basis.by === 'species' ? splitLarge(land, parts, basis.size) : parts;
    }
  }
}

// ---- Names ----

/** The same office keeps its line of holders whatever else changes on the map. */
function holderOf(land: Pick<Land, 'galaxy' | 'empire'>, style: AdministrationStyle, titles: string[], level: string, seat: string, id: string): Holder {
  const { galaxy, empire } = land;
  // Not the galaxy's seed: a player copy must show the same people without giving the seed away
  const line = `${empire.rulers?.[0]?.name ?? empire.foundedYear}:${level}:${seat}`;
  const family = new PRNG(`${line}:family`);
  const offset = family.int(0, style.term - 1);
  const rng = new PRNG(`${line}:${Math.floor((galaxy.currentYear + offset) / style.term)}`);
  const title = rng.pick(titles);
  const surname = generateSyllableName(style.tenure === 'inherited' ? family : rng);
  const made = style.tenure === 'none' ? '' : `${generateSyllableName(rng)} ${surname}`;
  return { title, name: galaxy.offices?.[id]?.holder ?? made };
}

const linkCache = new WeakMap<GalaxyData['hyperlanes'], Map<string, string[]>>();
function allLinks(lanes: GalaxyData['hyperlanes']): Map<string, string[]> {
  let map = linkCache.get(lanes);
  if (!map) {
    map = new Map();
    for (const l of lanes) {
      for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) {
        const list = map.get(a);
        if (list) list.push(b);
        else map.set(a, [b]);
      }
    }
    linkCache.set(lanes, map);
  }
  return map;
}

/**
 * The galaxy as far as its divisions are concerned, with the borders and rulers of an earlier year.
 * Snapshots do not record people world by world, so today's figures stand in for them.
 */
export function galaxyInYear(g: GalaxyData, year: number, snap: HistorySnapshot): GalaxyData {
  return {
    ...g,
    currentYear: year,
    systems: g.systems.map((s) => {
      const owner = snap.systemOwners[s.id] ?? null;
      return {
        ...s,
        empireId: owner,
        planets: s.planets.map((p) => ({ ...p, colonyEmpireId: p.populationBillions > 0 ? owner : null })),
        stations: s.stations.map((st) => ({ ...st, empireId: owner })),
      };
    }),
    empires: g.empires.map((e) => {
      const rulers = e.rulers?.filter((r) => r.accededYear <= year);
      return {
        ...e,
        capitalSystemId: snap.empireCapitals[e.id] ?? e.capitalSystemId,
        rulers: rulers?.map((r) => (r.endedYear !== null && r.endedYear > year ? { ...r, endedYear: null } : r)),
      };
    }),
    fleets: snap.fleets ?? [],
  };
}

const cache = new WeakMap<Galaxy, Map<string, Administration | null>>();

/** How a nation is divided and who runs it, or null when it holds nothing or is not a state at all. */
export function administrationOf(galaxy: Galaxy, empireId: string): Administration | null {
  let made = cache.get(galaxy);
  if (!made) cache.set(galaxy, (made = new Map()));
  if (!made.has(empireId)) made.set(empireId, build(galaxy, empireId));
  return made.get(empireId)!;
}

export const styleOf = (empire: Empire): AdministrationStyle =>
  ADMINISTRATIONS[empire.governmentSubType as GovernmentSubType] ?? ADMINISTRATIONS['Constitutional Republic'];

function build(galaxy: Galaxy, empireId: string): Administration | null {
  const empire = galaxy.empires.find((e) => e.id === empireId);
  if (!empire || empire.crisisId) return null;
  const held = galaxy.systems.filter((s) => getSystemEmpires(s).includes(empireId));
  if (held.length === 0) return null;

  const style = styleOf(empire);
  const byId = new Map(held.map((s) => [s.id, s]));
  const every = allLinks(galaxy.hyperlanes);
  const worldsOf = (s: StarSystem) => s.planets.filter((p) => p.colonyEmpireId === empireId);
  const people = new Map(held.map((s) => [s.id, worldsOf(s).reduce((n, p) => n + p.populationBillions, 0)]));
  const peopleOf = (s: StarSystem) => people.get(s.id) ?? 0;
  const land: Land = {
    galaxy, empire, byId, worldsOf, peopleOf,
    links: new Map(held.map((s) => [s.id, (every.get(s.id) ?? []).filter((id) => byId.has(id))])),
    capitalId: byId.has(empire.capitalSystemId) ? empire.capitalSystemId : held.reduce((a, b) => (peopleOf(b) > peopleOf(a) ? b : a)).id,
  };

  const everything = held.map((s) => s.id);
  // An office that would cover the whole nation is the ruler's own, so small nations skip it
  const tiers = style.tiers.filter((t) => divide(land, everything, t.basis).length > 1);
  const ruler = currentRuler(empire);
  const numbered = empire.governmentSubType === 'Machine Intelligence';

  const make = (ids: string[], depth: number, address: string): Division[] => {
    if (depth >= tiers.length) return [];
    const t = tiers[depth];
    const level = style.tiers.indexOf(t);
    const parts = divide(land, ids, t.basis);
    const score = t.basis.by === 'seats' ? seatScore(land, t.basis.seat) : peopleOf;
    return parts
      .map((part): Division => {
        const seat = part.ids.includes(land.capitalId)
          ? byId.get(land.capitalId)!
          : part.ids.map((id) => byId.get(id)!).reduce((a, b) => (score(b) > score(a) ? b : a));
        const id = `${empireId}/${level}/${seat.id}`;
        const holder = holderOf(land, style, t.titles, String(level), seat.id, id);
        if (depth === 0 && style.crownLand && seat.id === land.capitalId && ruler && !galaxy.offices?.[id]?.holder) {
          Object.assign(holder, { title: ruler.title, name: ruler.name, crown: style.crownLand });
        }
        const made =
          t.unit === 'House'
            ? `House ${holder.name.split(' ').pop()}`
            : part.whole
            ? part.label!
            : `${t.unit} of ${part.label ?? seat.name}`;
        return {
          id, empireId, tier: t, holder,
          name: galaxy.offices?.[id]?.name ?? made,
          seatId: seat.id,
          systemIds: part.ids,
          worlds: part.ids.reduce((n, x) => n + worldsOf(byId.get(x)!).length, 0),
          people: part.ids.reduce((n, x) => n + people.get(x)!, 0),
          children: [],
        };
      })
      .sort((a, b) => Number(b.seatId === land.capitalId) - Number(a.seatId === land.capitalId) || b.people - a.people || a.id.localeCompare(b.id))
      .map((d, i) => {
        const number = `${address}${i + 1}`;
        if (numbered && !galaxy.offices?.[d.id]?.name) d.name = `${t.unit} ${number}`;
        d.children = make(d.systemIds, depth + 1, `${number}-`);
        return d;
      });
  };

  return { empire, style, tiers, divisions: make(everything, 0, '') };
}

export interface ChainLink {
  id: string;
  unit: string;
  place: string;
  holder: Holder;
  duty: string;
  /** Where the map goes when this link is chosen */
  seatId: string;
}

/** Who holds one star system, or one world in it, for a nation. */
export function localOffice(galaxy: Galaxy, empire: Empire, system: StarSystem, world?: Planet): ChainLink {
  const style = styleOf(empire);
  const o = world ? style.world : style.system;
  const id = `${empire.id}/${world ? 'world' : 'system'}/${world?.id ?? system.id}`;
  return {
    id, unit: o.unit, duty: o.duty, seatId: system.id,
    place: galaxy.offices?.[id]?.name ?? (world ?? system).name,
    holder: holderOf({ galaxy, empire }, style, o.titles, world ? 'world' : 'system', world?.id ?? system.id, id),
  };
}

/** Everyone responsible for a star system, from the largest division down to the system itself. */
export function chainOfCommand(galaxy: Galaxy, empireId: string, system: StarSystem): ChainLink[] {
  const admin = administrationOf(galaxy, empireId);
  if (!admin) return [];
  const chain: ChainLink[] = [];
  let level = admin.divisions;
  while (level.length > 0) {
    const d = level.find((x) => x.systemIds.includes(system.id));
    if (!d) break;
    chain.push({ id: d.id, unit: d.tier.unit, place: d.name, holder: d.holder, duty: d.tier.duty, seatId: d.seatId });
    level = d.children;
  }
  return [...chain, localOffice(galaxy, admin.empire, system)];
}

export const holderText = (h: Holder) => (h.name ? `${h.title} ${h.name}` : h.title);
