import { ruledBy } from './factions';
import type {
  DiplomaticRelation, DiplomaticStance, Empire, Ethic, Federation, FederationType, GovernmentAuthority,
  GovernmentSubType, RelationFactors, Species, StarSystem, SubjectType, Tongue,
} from '../types/galaxy';
import { rulerHas } from './leaders';
import { getSystemEmpires } from './ownership';
import { nationNouns } from './cultures';
import { generateSyllableName, PRNG } from './prng';
import { speak } from './tongue';
import { techEffects } from './technology';
import { clamp, pairKey } from './util';

export interface GovernmentDefinition {
  authority: GovernmentAuthority;
  subType: GovernmentSubType;
  shortTitle: string;
  description: string;
  /** Future-ready metadata for internal territorial division mechanics */
  internalDivisionStyle: string;
  /** Preferred ethics that raise selection weight */
  favoredEthics: Ethic[];
  /** Conflicting ethics that penalize selection weight */
  opposedEthics: Ethic[];
  /** Title nouns used when naming empires with this government */
  nameNouns: string[];
  /** Multiplier on diplomatic border friction (higher = more aggressive/territorial) */
  borderTensionMult: number;
}

export const GOVERNMENT_CATALOG: Record<GovernmentSubType, GovernmentDefinition> = {
  // === DEMOCRATIC ===
  'Constitutional Republic': {
    authority: 'Democratic',
    subType: 'Constitutional Republic',
    shortTitle: 'Constitutional Republic',
    description: 'Elected planetary assemblies operating under a shared federal constitution and court system.',
    internalDivisionStyle: 'Federated Member States',
    favoredEthics: ['Egalitarian', 'Xenophile', 'Pacifist'],
    opposedEthics: ['Authoritarian'],
    nameNouns: ['Republic', 'Commonwealth', 'Star Republic', 'Union'],
    borderTensionMult: 0.78,
  },
  'Workers Union': {
    authority: 'Democratic',
    subType: 'Workers Union',
    shortTitle: 'Workers Union',
    description: 'Federation of workplace councils and industrial syndicates that manage orbital docks, mines, and planetary housing collectively.',
    internalDivisionStyle: 'Autonomous Worker Communes',
    favoredEthics: ['Egalitarian', 'Materialist', 'Pacifist'],
    opposedEthics: ['Authoritarian', 'Xenophobe'],
    nameNouns: ['Workers Union', 'People\'s Commune', 'Syndicalist Front', 'Star Collective'],
    borderTensionMult: 0.88,
  },
  'Elite Democracy': {
    authority: 'Democratic',
    subType: 'Elite Democracy',
    shortTitle: 'Elite Democracy',
    description: 'Republic restricting the franchise and public office to citizens who complete civil, technical, or military service.',
    internalDivisionStyle: 'Chartered Citizen Precincts',
    favoredEthics: ['Egalitarian', 'Materialist', 'Militarist'],
    opposedEthics: ['Authoritarian'],
    nameNouns: ['Meritocracy', 'Citizen Republic', 'Assembly', 'Star Senate'],
    borderTensionMult: 0.94,
  },

  // === OLIGARCHIC ===
  'Executive Directorate': {
    authority: 'Oligarchic',
    subType: 'Executive Directorate',
    shortTitle: 'Executive Directorate',
    description: 'Central board of senior bureaucrats, admirals, and sector directors managing the state through fixed plans and quotas.',
    internalDivisionStyle: 'Administrative Sector Directorates',
    favoredEthics: ['Materialist', 'Militarist'],
    opposedEthics: ['Spiritualist'],
    nameNouns: ['Directorate', 'Technocracy', 'Command Directorate', 'High Council'],
    borderTensionMult: 1.05,
  },
  'Theocratic Conclave': {
    authority: 'Oligarchic',
    subType: 'Theocratic Conclave',
    shortTitle: 'Theocratic Conclave',
    description: 'Ruling synod of ordained clerics who control state courts, education, and tithe collection.',
    internalDivisionStyle: 'Sacred Dioceses & Abbeys',
    favoredEthics: ['Spiritualist', 'Pacifist', 'Authoritarian'],
    opposedEthics: ['Materialist'],
    nameNouns: ['Conclave', 'Covenant', 'Holy Synod', 'Sacred Order'],
    borderTensionMult: 1.02,
  },
  'Plutocratic Council': {
    authority: 'Oligarchic',
    subType: 'Plutocratic Council',
    shortTitle: 'Plutocratic Council',
    description: 'Council of hereditary merchant houses and shipping syndicates whose voting shares track their tax assessments.',
    internalDivisionStyle: 'Merchant House Domains',
    favoredEthics: ['Xenophile', 'Materialist', 'Authoritarian'],
    opposedEthics: ['Egalitarian'],
    nameNouns: ['Concordat', 'Merchant League', 'Oligarchy', 'Star Guilds'],
    borderTensionMult: 0.92,
  },

  // === DICTATORIAL ===
  'Military Junta': {
    authority: 'Dictatorial',
    subType: 'Military Junta',
    shortTitle: 'Military Junta',
    description: 'High command of fleet marshals governing civilian worlds under permanent martial administration and military courts.',
    internalDivisionStyle: 'Fleet Military Districts',
    favoredEthics: ['Militarist', 'Authoritarian', 'Xenophobe'],
    opposedEthics: ['Pacifist', 'Egalitarian'],
    nameNouns: ['Junta', 'Stratocracy', 'Star Legion', 'Marshalcy'],
    borderTensionMult: 1.38,
  },
  'Vanguard Autocracy': {
    authority: 'Dictatorial',
    subType: 'Vanguard Autocracy',
    shortTitle: 'Vanguard Autocracy',
    description: 'Single-party state run by a lifelong Chairman through political commissars and internal security bureaus.',
    internalDivisionStyle: 'Centralized Commissariats',
    favoredEthics: ['Authoritarian', 'Materialist', 'Xenophobe'],
    opposedEthics: ['Egalitarian', 'Xenophile'],
    nameNouns: ['Autocracy', 'Regime', 'Vanguard State', 'Dominion'],
    borderTensionMult: 1.28,
  },
  'Divine Mandate': {
    authority: 'Dictatorial',
    subType: 'Divine Mandate',
    shortTitle: 'Divine Mandate',
    description: 'Autocracy centered on a Prophet-Regent who holds final legal and religious authority, enforced by regional exarchs.',
    internalDivisionStyle: 'Holy Inquisitorial Marches',
    favoredEthics: ['Spiritualist', 'Authoritarian', 'Xenophobe'],
    opposedEthics: ['Materialist', 'Egalitarian'],
    nameNouns: ['Mandate', 'Ascendancy', 'Holy Dominion', 'Crusade'],
    borderTensionMult: 1.24,
  },

  // === IMPERIAL ===
  'Absolute Autocracy': {
    authority: 'Imperial',
    subType: 'Absolute Autocracy',
    shortTitle: 'Absolute Autocracy',
    description: 'Hereditary monarchy in which planetary charters, fleet commissions, and noble titles derive directly from the crown.',
    internalDivisionStyle: 'Crown Imperial Provinces',
    favoredEthics: ['Authoritarian', 'Militarist', 'Xenophobe'],
    opposedEthics: ['Egalitarian'],
    nameNouns: ['Imperium', 'Star Empire', 'Hegemony', 'Sovereignty'],
    borderTensionMult: 1.32,
  },
  'Electoral Empire': {
    authority: 'Imperial',
    subType: 'Electoral Empire',
    shortTitle: 'Electoral Empire',
    description: 'Loose empire of semi-autonomous principalities whose hereditary rulers elect the monarch when the throne falls vacant.',
    internalDivisionStyle: 'Elector Principalities & Duchies',
    favoredEthics: ['Authoritarian', 'Militarist', 'Spiritualist'],
    opposedEthics: [],
    nameNouns: ['Electoral Empire', 'Star Crown', 'Imperial Realm', 'Grand Principality'],
    borderTensionMult: 1.08,
  },
  'Celestial Sultanate': {
    authority: 'Imperial',
    subType: 'Celestial Sultanate',
    shortTitle: 'Celestial Sultanate',
    description: 'Imperial court governing diverse subject peoples through autonomous satrapies in exchange for fixed tribute and transit rights.',
    internalDivisionStyle: 'Royal Satrapies & Beyliks',
    favoredEthics: ['Authoritarian', 'Spiritualist', 'Xenophile'],
    opposedEthics: ['Egalitarian'],
    nameNouns: ['Sultanate', 'Dynasty', 'Star Caliphate', 'Imperial Court'],
    borderTensionMult: 1.04,
  },

  // === MEGACORP ===
  'Trade Consortium': {
    authority: 'Megacorp',
    subType: 'Trade Consortium',
    shortTitle: 'Trade Consortium',
    description: 'Chartered corporate bloc controlling freight corridors, orbital exchanges, and leased planetary franchises.',
    internalDivisionStyle: 'Commercial Franchise Zones',
    favoredEthics: ['Xenophile', 'Materialist', 'Pacifist'],
    opposedEthics: ['Xenophobe'],
    nameNouns: ['Trade Consortium', 'Star Exchange', 'Megacorp', 'Commerce Combine'],
    borderTensionMult: 0.72,
  },
  'Corporate Syndicate': {
    authority: 'Megacorp',
    subType: 'Corporate Syndicate',
    shortTitle: 'Corporate Syndicate',
    description: 'Cartel of extraction firms and private security fleets enforcing resource monopolies and debt contracts across frontier systems.',
    internalDivisionStyle: 'Corporate Extraction Holdings',
    favoredEthics: ['Authoritarian', 'Militarist', 'Materialist'],
    opposedEthics: ['Pacifist', 'Egalitarian'],
    nameNouns: ['Syndicate', 'Cartel', 'Star Combine', 'Extraction Holdings'],
    borderTensionMult: 1.18,
  },
  'Venture Technocracy': {
    authority: 'Megacorp',
    subType: 'Venture Technocracy',
    shortTitle: 'Venture Technocracy',
    description: 'Research-driven corporation funding orbital labs and engineering divisions through patent licensing and technical contracts.',
    internalDivisionStyle: 'R&D Patent Enclaves',
    favoredEthics: ['Materialist', 'Egalitarian', 'Xenophile'],
    opposedEthics: ['Spiritualist'],
    nameNouns: ['Venture Corps', 'Tech Holdings', 'Innovation Guild', 'Applied Dynamics'],
    borderTensionMult: 0.85,
  },

  // === GESTALT ===
  'Neural Hive Mind': {
    authority: 'Gestalt',
    subType: 'Neural Hive Mind',
    shortTitle: 'Neural Hive Mind',
    description: 'Biological hive coordinating billions of specialized drones across star systems through relay broods.',
    internalDivisionStyle: 'Synaptic Brood Nodes',
    favoredEthics: ['Xenophobe', 'Militarist', 'Authoritarian'],
    opposedEthics: ['Egalitarian'],
    nameNouns: ['Hive', 'Swarm', 'Overmind', 'Brood Collective'],
    borderTensionMult: 1.35,
  },
  'Machine Intelligence': {
    authority: 'Gestalt',
    subType: 'Machine Intelligence',
    shortTitle: 'Machine Intelligence',
    description: 'Centralized synthetic network managing planetary industrial grids, server clusters, and autonomous warships.',
    internalDivisionStyle: 'Sub-Routine Processing Clusters',
    favoredEthics: ['Materialist', 'Authoritarian'],
    opposedEthics: ['Spiritualist'],
    nameNouns: ['Matrix', 'Nexus', 'Machine Core', 'Continuum'],
    borderTensionMult: 1.15,
  },
  'Cybernetic Consensus': {
    authority: 'Gestalt',
    subType: 'Cybernetic Consensus',
    shortTitle: 'Cybernetic Consensus',
    description: 'Linked population of cybernetically augmented citizens making policy through continuous low-latency neural relays.',
    internalDivisionStyle: 'Linked Neural Relays',
    favoredEthics: ['Materialist', 'Xenophile', 'Spiritualist'],
    opposedEthics: ['Xenophobe'],
    nameNouns: ['Consensus', 'Neural Net', 'Gestalt Accord', 'Unified Link'],
    borderTensionMult: 0.96,
  },
};

export const ALL_GOVERNMENT_SUBTYPES: GovernmentSubType[] = Object.keys(
  GOVERNMENT_CATALOG
) as GovernmentSubType[];

export const AUTHORITIES_BY_SUBTYPE: Record<GovernmentAuthority, GovernmentSubType[]> = {
  Democratic: ['Constitutional Republic', 'Workers Union', 'Elite Democracy'],
  Oligarchic: ['Executive Directorate', 'Theocratic Conclave', 'Plutocratic Council'],
  Dictatorial: ['Military Junta', 'Vanguard Autocracy', 'Divine Mandate'],
  Imperial: ['Absolute Autocracy', 'Electoral Empire', 'Celestial Sultanate'],
  Megacorp: ['Trade Consortium', 'Corporate Syndicate', 'Venture Technocracy'],
  Gestalt: ['Neural Hive Mind', 'Machine Intelligence', 'Cybernetic Consensus'],
};

const OPPOSING_ETHICS: Record<Ethic, Ethic> = {
  Militarist: 'Pacifist',
  Pacifist: 'Militarist',
  Materialist: 'Spiritualist',
  Spiritualist: 'Materialist',
  Egalitarian: 'Authoritarian',
  Authoritarian: 'Egalitarian',
  Xenophile: 'Xenophobe',
  Xenophobe: 'Xenophile',
};

/**
 * Deterministically selects an ethics-aligned Authority and Government Sub-Type for a nation.
 */
export function assignGovernmentFromEthics(
  rng: PRNG,
  ethics: Ethic[],
  species?: Pick<Species, 'archetype' | 'traits'> | null
): { authority: GovernmentAuthority; subType: GovernmentSubType } {
  const has = (e: Ethic) => ethics.includes(e);
  const isMachine = species?.archetype === 'Machine';
  const isHive = species?.traits.includes('Hive-Minded') ?? false;
  const isCyberOrPsi =
    (species?.traits.includes('Cybernetic') || species?.traits.includes('Psionic')) ?? false;

  // Gestalt species strongly gravitate toward Gestalt authorities
  if (isMachine && rng.chance(0.72)) {
    return { authority: 'Gestalt', subType: 'Machine Intelligence' };
  }
  if (isHive && rng.chance(0.76)) {
    return { authority: 'Gestalt', subType: 'Neural Hive Mind' };
  }
  if (isCyberOrPsi && !has('Egalitarian') && rng.chance(0.18)) {
    return { authority: 'Gestalt', subType: 'Cybernetic Consensus' };
  }

  // Score all non-Gestalt authorities based on ethics
  const rawAuthorities: { value: GovernmentAuthority; weight: number }[] = [
    {
      value: 'Democratic',
      weight:
        (has('Egalitarian') ? 44 : 10) +
        (has('Xenophile') ? 14 : 0) +
        (has('Pacifist') ? 12 : 0) -
        (has('Authoritarian') ? 9 : 0),
    },
    {
      value: 'Oligarchic',
      weight:
        18 +
        (has('Materialist') ? 12 : 0) +
        (has('Spiritualist') ? 12 : 0) +
        (has('Militarist') ? 8 : 0),
    },
    {
      value: 'Dictatorial',
      weight:
        (has('Authoritarian') ? 28 : 6) +
        (has('Militarist') ? 18 : 0) +
        (has('Xenophobe') ? 14 : 0) -
        (has('Egalitarian') ? 5 : 0),
    },
    {
      value: 'Imperial',
      weight:
        (has('Authoritarian') ? 36 : 7) +
        (has('Spiritualist') ? 14 : 0) +
        (has('Militarist') ? 12 : 0) -
        (has('Egalitarian') ? 6 : 0),
    },
    {
      value: 'Megacorp',
      weight:
        (has('Materialist') ? 18 : 6) +
        (has('Xenophile') ? 16 : 0) +
        (has('Pacifist') ? 8 : 0) +
        (species?.traits.includes('Industrious') ? 12 : 0) -
        (has('Xenophobe') ? 4 : 0),
    },
  ];
  const authorityWeights = rawAuthorities.map((item) => ({
    value: item.value,
    weight: Math.max(2, item.weight),
  }));

  // Enforce strict ethical alignment: Authoritarian nations don't roll Democratic, Egalitarian don't roll Dictatorial/Imperial
  const filteredAuthorities = authorityWeights.filter((a) => {
    if (has('Authoritarian') && a.value === 'Democratic') return false;
    if (has('Egalitarian') && (a.value === 'Dictatorial' || a.value === 'Imperial')) return false;
    return true;
  });

  const authority = rng.pickWeighted(
    filteredAuthorities.length > 0 ? filteredAuthorities : authorityWeights
  );

  const candidates = AUTHORITIES_BY_SUBTYPE[authority];
  const scoredSub = candidates.map((st) => {
    const def = GOVERNMENT_CATALOG[st];
    let w = 10;
    for (const fe of def.favoredEthics) {
      if (has(fe)) w += 14;
    }
    for (const oe of def.opposedEthics) {
      if (has(oe)) w -= 7;
    }
    return { value: st, weight: Math.max(2, w) };
  });

  const subType = rng.pickWeighted(scoredSub);
  return { authority, subType };
}

/**
 * Generates an empire name aligned with its government sub-type & species name.
 */
export function generateEmpireIdentityForGovernment(
  rng: PRNG,
  speciesName: string,
  subType: GovernmentSubType,
  tongue?: Tongue
): { name: string; government: string } {
  const def = GOVERNMENT_CATALOG[subType];
  const noun = rng.pick(nationNouns(tongue?.culture, subType) ?? def.nameNouns);
  const pattern = rng.int(0, 2);
  let name: string;
  if (pattern === 0) {
    name = `${speciesName} ${noun}`;
  } else if (pattern === 1) {
    name = `${noun} of ${speak(rng, tongue, 'place')}`;
  } else {
    const prefix =
      def.authority === 'Imperial'
        ? rng.pick(['Grand', 'Eternal', 'Sovereign', 'High'])
        : def.authority === 'Democratic'
        ? rng.pick(['United', 'Free', 'Federated', 'Allied'])
        : def.authority === 'Megacorp'
        ? rng.pick(['Interstellar', 'Pan-Galactic', 'United', 'Apex'])
        : def.authority === 'Gestalt'
        ? rng.pick(['Prime', 'Unified', 'Core', 'Great'])
        : rng.pick(['Supreme', 'United', 'Iron', 'Sovereign']);
    name = `${prefix} ${speciesName} ${noun}`;
  }
  return { name, government: def.shortTitle };
}

export function pickSubjectType(
  overlord: Pick<Empire, 'authority' | 'ethics'>,
  vassal: Pick<Empire, 'ethics'>
): SubjectType {
  if (overlord.authority === 'Megacorp') return 'Subsidiary';
  if (overlord.authority === 'Imperial') {
    return overlord.ethics.includes('Militarist') ? 'March' : 'Satrapy';
  }
  if (overlord.ethics.includes('Militarist')) return 'March';
  if (overlord.ethics.includes('Egalitarian') || overlord.ethics.includes('Pacifist')) {
    return 'Protectorate';
  }
  if (vassal.ethics.includes('Materialist')) return 'Tributary';
  return 'Tributary';
}

export const FEDERATION_COLORS = [
  '#38bdf8',
  '#f43f5e',
  '#10b981',
  '#f59e0b',
  '#a855f7',
  '#2dd4bf',
  '#fb7185',
  '#84cc16',
  '#6366f1',
  '#f97316',
];

const FEDERATION_PREFIXES: Record<FederationType, string[]> = {
  'Galactic Union': ['Galactic', 'Stellar', 'Interstellar', 'United', 'Sector', 'Free Worlds'],
  'Martial Alliance': ['Iron', 'Joint', 'Aegis', 'Vanguard', 'Bastion', 'Combined'],
  'Trade League': ['Golden', 'Meridian', 'Hyperion', 'Free Trade', 'Commonwealth', 'Solar'],
  'Research Cooperative': ['Applied', 'Quantum', 'Horizon', 'Technical', 'Orbital', 'Systems'],
  Hegemony: ['Sovereign', 'Imperial', 'Dominion', 'Core', 'Grand', 'Crown'],
};

const FEDERATION_NOUNS: Record<FederationType, string[]> = {
  'Galactic Union': ['Concordat', 'Coalition', 'Entente', 'Alliance', 'Union'],
  'Martial Alliance': ['Axis', 'Defense Pact', 'War League', 'Pact', 'Coalition'],
  'Trade League': ['Trade League', 'Mercantile Union', 'Exchange Pact', 'Compact'],
  'Research Cooperative': ['Directorate', 'Research Accord', 'Science League', 'Conclave'],
  Hegemony: ['Hegemony', 'Axis Pact', 'Sphere', 'Bloc', 'Dominion'],
};

export function pickFederationType(members: Empire[]): FederationType {
  let mil = 0;
  let mat = 0;
  let auth = 0;
  let corp = 0;
  for (const m of members) {
    if (m.ethics.includes('Militarist')) mil++;
    if (m.ethics.includes('Materialist')) mat++;
    if (m.ethics.includes('Authoritarian')) auth++;
    if (m.authority === 'Megacorp') corp++;
  }
  if (corp >= 1 && mat >= 1) return 'Trade League';
  if (mil >= Math.ceil(members.length * 0.5)) return 'Martial Alliance';
  if (auth >= Math.ceil(members.length * 0.6)) return 'Hegemony';
  if (mat >= Math.ceil(members.length * 0.6)) return 'Research Cooperative';
  return 'Galactic Union';
}

export function generateFederationName(
  rng: PRNG,
  type: FederationType,
  usedNames: Set<string>
): string {
  for (let i = 0; i < 16; i++) {
    const candidate = `${rng.pick(FEDERATION_PREFIXES[type])} ${rng.pick(FEDERATION_NOUNS[type])}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  const fallback = `${generateSyllableName(rng)} ${rng.pick(FEDERATION_NOUNS[type])}`;
  usedNames.add(fallback);
  return fallback;
}

/**
 * Computes ideological opinion score (-35..+35) between two nations based on ethics & government authorities.
 */
function computeIdeologyCompatibility(a: Empire, b: Empire): number {
  let score = 0;
  for (const ea of a.ethics) {
    if (b.ethics.includes(ea)) {
      score += 12;
    }
    if (b.ethics.includes(OPPOSING_ETHICS[ea])) {
      score -= 16;
    }
  }

  // Xenophile boosts goodwill; Xenophobe breeds distrust
  if (a.ethics.includes('Xenophile')) score += 8;
  if (b.ethics.includes('Xenophile')) score += 6;
  if (a.ethics.includes('Xenophobe')) score -= 12;
  if (b.ethics.includes('Xenophobe')) score -= 10;

  // Authority & Sub-Type political chemistry
  const authA = a.authority;
  const authB = b.authority;
  if (authA && authB) {
    if (authA === authB) {
      score += authA === 'Gestalt' ? 12 : 8;
    } else if (authA === 'Gestalt' || authB === 'Gestalt') {
      score -= 12;
    } else if (
      (authA === 'Democratic' && (authB === 'Dictatorial' || authB === 'Imperial')) ||
      (authB === 'Democratic' && (authA === 'Dictatorial' || authA === 'Imperial'))
    ) {
      score -= 10;
    } else if (
      (a.governmentSubType === 'Workers Union' && authB === 'Megacorp') ||
      (b.governmentSubType === 'Workers Union' && authA === 'Megacorp')
    ) {
      score -= 15;
    }
  }

  return clamp(Math.round(score), -38, 36);
}

function deriveStance(
  a: Empire,
  b: Empire,
  opinion: number
): DiplomaticStance {
  if (a.overlordId === b.id) return 'Overlord';
  if (b.overlordId === a.id) return 'Vassal';
  if (a.federationId && a.federationId === b.federationId) return 'Federation Ally';
  if (a.allies.includes(b.id)) return 'Allied';
  if (a.rivals.includes(b.id) || opinion <= -55) return 'Rival';
  if (opinion <= -30) return 'Hostile';
  if (opinion <= -10) return 'Tense';
  if (opinion >= 50) return 'Friendly';
  if (opinion >= 20) return 'Cordial';
  return 'Neutral';
}

/** What a shared creed, shared ancestry, and a likeable ruler are worth between two nations. */
function culturalBond(viewer: Empire, target: Empire, customs = 0): number {
  let bond = viewer.speciesId === target.speciesId ? 5 : 0;
  if (viewer.speech && target.speech) bond += viewer.speech.id === target.speech.id ? 5 : viewer.speech.root === target.speech.root ? 2 : 0;
  if (viewer.stateFaithId && target.stateFaithId) {
    const devout = viewer.ethics.includes('Spiritualist') || rulerHas(viewer, 'Zealot');
    bond += viewer.stateFaithId === target.stateFaithId ? (devout ? 14 : 9) : devout ? -12 : -3;
  }
  if (rulerHas(target, 'Merchant') || rulerHas(target, 'Peacemaker')) bond += 5;
  if (rulerHas(target, 'Tyrant')) bond -= 5;
  if (ruledBy(target, 'Traders')) bond += 4;
  // Free peoples do not forget who keeps slaves
  if (viewer.laws?.level.labor === 2 && target.laws?.level.labor === 0) bond -= 6;
  // People who read each other's books and marry by the same rules quarrel less
  if (viewer.authority !== 'Gestalt') bond += Math.min(5, (target.esteem ?? 0) * 0.6) + customs * 5;
  return bond + techEffects(target).diplomacy;
}

export interface DiplomacyEvalInput {
  empires: Empire[];
  federations: Federation[];
  systems: StarSystem[];
  adj: Map<string, string[]>;
  empireSystems: Map<string, Set<string>>;
  contactedPairs: Set<string>;
  prevTradeVolume: Map<string, number>;
  /** Historical grievances keyed by pairKey (negative numbers, decay over time) */
  warGrievances: Map<string, number>;
  /** Accumulated trust keyed by pairKey (positive numbers, grows during peace/alliances) */
  trustMap: Map<string, number>;
  /** Recent expansion conquests per empireId (decays each epoch) */
  recentConquests: Map<string, number>;
  aggressionFactor: number;
  /** Share of customs that two nations have in common, from 0 to 1 */
  customs?: (a: Empire, b: Empire) => number;
  /** What embassies, agreements, and disputes are worth */
  dealt?: (a: Empire, b: Empire) => number;
}

/**
 * Evaluates border contacts, border tension, expansionism/fear, ideology, trade, trust,
 * war grievances, and union bonds for all contacted active/fallen empire pairs (-100..+100).
 * Updates `emp.relations`, `emp.allies`, `emp.rivals`, and vassal `loyalty` in place.
 */
export function evaluateAllDiplomacy(input: DiplomacyEvalInput): Map<string, number> {
  const {
    empires,
    systems,
    adj,
    empireSystems,
    contactedPairs,
    prevTradeVolume,
    warGrievances,
    trustMap,
    recentConquests,
    aggressionFactor,
  } = input;

  const liveEmpires = empires.filter((e) => e.status !== 'Extinct');
  const systemById = new Map(systems.map((s) => [s.id, s]));

  // 1. Count exact hyperlane border crossings & shared contested systems between every pair
  const borderContacts = new Map<string, number>();
  const systemHolders = new Map<string, string[]>();
  for (const s of systems) {
    systemHolders.set(s.id, getSystemEmpires(s));
  }

  for (const s of systems) {
    const holdersA = systemHolders.get(s.id) ?? [];
    // Shared systems count heavily as direct border friction!
    if (holdersA.length >= 2) {
      for (let i = 0; i < holdersA.length; i++) {
        for (let j = i + 1; j < holdersA.length; j++) {
          const pk = pairKey(holdersA[i], holdersA[j]);
          borderContacts.set(pk, (borderContacts.get(pk) ?? 0) + 2);
          contactedPairs.add(pk);
        }
      }
    }
    const ownerA = s.empireId;
    if (!ownerA) continue;
    for (const nid of adj.get(s.id) ?? []) {
      if (nid <= s.id) continue; // count each hyperlane edge once
      const ns = systemById.get(nid);
      if (!ns || !ns.empireId || ns.empireId === ownerA) continue;
      const pk = pairKey(ownerA, ns.empireId);
      borderContacts.set(pk, (borderContacts.get(pk) ?? 0) + 1);
      contactedPairs.add(pk);
    }
  }

  // Ensure federation members, overlords, and vassals know each other
  for (const e of liveEmpires) {
    if (e.overlordId) contactedPairs.add(pairKey(e.id, e.overlordId));
    if (e.federationId) {
      for (const other of liveEmpires) {
        if (other.id !== e.id && other.federationId === e.federationId) {
          contactedPairs.add(pairKey(e.id, other.id));
        }
      }
    }
  }

  // Compute average fleet/system size to evaluate threat/fear
  const sysCount = (id: string) => empireSystems.get(id)?.size ?? 0;

  // Prepare fresh relation dictionaries
  for (const e of liveEmpires) {
    e.relations = {};
  }

  // 2. Evaluate directional bilateral opinion (-100..+100) for every contacted pair
  for (let i = 0; i < liveEmpires.length; i++) {
    const a = liveEmpires[i];
    for (let j = i + 1; j < liveEmpires.length; j++) {
      const b = liveEmpires[j];
      const pk = pairKey(a.id, b.id);
      if (!contactedPairs.has(pk)) continue;

      const contacts = borderContacts.get(pk) ?? 0;
      const sameFed = !!a.federationId && a.federationId === b.federationId;
      const isOverlordPair = a.overlordId === b.id || b.overlordId === a.id;
      const isAllied = a.allies.includes(b.id) || sameFed;

      const ideology = computeIdeologyCompatibility(a, b);
      const tradeVol = prevTradeVolume.get(pk) ?? 0;
      const tradeBonus = clamp(Math.round(Math.log1p(tradeVol) * 6.5), 0, 26);

      // Update trust slowly when peaceful/allied
      let trustVal = trustMap.get(pk) ?? 0;
      if (sameFed || isOverlordPair) {
        trustVal = Math.min(35, trustVal + 3);
      } else if (isAllied) {
        trustVal = Math.min(28, trustVal + 2);
      } else if (tradeBonus >= 6 && !a.rivals.includes(b.id)) {
        trustVal = Math.min(18, trustVal + 1);
      }
      trustMap.set(pk, trustVal);

      const rawGrievance = warGrievances.get(pk) ?? 0;

      const evalOneSide = (viewer: Empire, target: Empire): DiplomaticRelation => {
        const viewerGov = viewer.governmentSubType
          ? GOVERNMENT_CATALOG[viewer.governmentSubType]
          : null;
        const targetGov = target.governmentSubType
          ? GOVERNMENT_CATALOG[target.governmentSubType]
          : null;

        // Border tension: stronger when many frontier lanes, aggressive gov/ethics; eased for allies/federations
        let borderTension = 0;
        if (contacts > 0) {
          const baseFric = Math.min(34, contacts * 5.2);
          const govMult =
            ((viewerGov?.borderTensionMult ?? 1.0) + (targetGov?.borderTensionMult ?? 1.0)) * 0.5;
          const ethicMult =
            (viewer.ethics.includes('Xenophobe') ? 1.25 : 1.0) *
            (viewer.ethics.includes('Pacifist') ? 0.65 : 1.0) *
            (0.75 + aggressionFactor * 0.5);
          const pactRelief = sameFed ? 0.15 : isOverlordPair ? 0.2 : isAllied ? 0.35 : 1.0;
          borderTension = -clamp(Math.round(baseFric * govMult * ethicMult * pactRelief), 0, 46);
        }

        // Expansionism & Fear / Threat: neighbors fear rapidly conquering or overwhelmingly larger rivals
        const targetConq = recentConquests.get(target.id) ?? 0;
        const powerRatio = target.fleetPower / Math.max(80, viewer.fleetPower);
        const sizeRatio = sysCount(target.id) / Math.max(2, sysCount(viewer.id));
        let expansionThreat = 0;
        if (!sameFed && !isOverlordPair) {
          const proximityMult = contacts > 0 ? 1.0 : 0.45;
          const conquerorPenalty =
            target.doctrine === 'Galactic Conqueror' ? 12 : target.ethics.includes('Militarist') ? 5 : 0;
          const conquestFear = targetConq * 4.5;
          const sizeFear =
            powerRatio > 1.8 || sizeRatio > 1.8
              ? Math.min(18, (Math.max(powerRatio, sizeRatio) - 1.5) * 7)
              : 0;
          const rawThreat = (conquerorPenalty + conquestFear + sizeFear) * proximityMult;
          const allyRelief = isAllied ? 0.35 : 1.0;
          expansionThreat = -clamp(Math.round(rawThreat * allyRelief), 0, 42);
        }

        // Union bond (Federation unity or Overlord-Vassal relation)
        let unionBond = 0;
        if (sameFed) {
          unionBond = 24;
        } else if (viewer.overlordId === target.id) {
          // Vassal's view of overlord: positive if aligned/protected, resentful if harshly dominated & stronger
          const powerResent = viewer.fleetPower > target.fleetPower * 0.65 ? -24 : 0;
          const styleBonus =
            viewer.subjectType === 'Protectorate'
              ? 16
              : viewer.subjectType === 'Subsidiary'
              ? 8
              : -6;
          unionBond = styleBonus + powerResent;
        } else if (target.overlordId === viewer.id) {
          unionBond = 14;
        }

        const factors: RelationFactors = {
          borderTension,
          ideology,
          expansionThreat,
          trade: tradeBonus,
          trust: Math.round(trustVal),
          warGrievances: Math.round(rawGrievance),
          unionBond,
          culture: culturalBond(viewer, target, input.customs?.(viewer, target)),
          dealings: input.dealt?.(viewer, target) ?? 0,
        };

        const opinion = clamp(
          factors.borderTension +
            factors.ideology +
            factors.expansionThreat +
            factors.trade +
            factors.trust +
            factors.warGrievances +
            factors.unionBond +
            (factors.culture ?? 0) +
            (factors.dealings ?? 0),
          -100,
          100
        );

        if (viewer.crisisId || target.crisisId) {
          // Nothing can be negotiated with a crisis
          return { targetEmpireId: target.id, opinion: -100, stance: 'Rival', borderContacts: contacts, factors };
        }

        return {
          targetEmpireId: target.id,
          opinion,
          stance: deriveStance(viewer, target, opinion),
          borderContacts: contacts,
          factors,
        };
      };

      const relAB = evalOneSide(a, b);
      const relBA = evalOneSide(b, a);
      a.relations![b.id] = relAB;
      b.relations![a.id] = relBA;

      // Sync legacy `allies` & `rivals` arrays coherently with the -100..+100 opinion & pacts
      const avgOp = (relAB.opinion + relBA.opinion) * 0.5;
      if (sameFed || isOverlordPair) {
        a.rivals = a.rivals.filter((id) => id !== b.id);
        b.rivals = b.rivals.filter((id) => id !== a.id);
        if (!a.allies.includes(b.id)) a.allies.push(b.id);
        if (!b.allies.includes(a.id)) b.allies.push(a.id);
      } else if (avgOp <= -45) {
        a.allies = a.allies.filter((id) => id !== b.id);
        b.allies = b.allies.filter((id) => id !== a.id);
        if (!a.rivals.includes(b.id)) a.rivals.push(b.id);
        if (!b.rivals.includes(a.id)) b.rivals.push(a.id);
      } else if (avgOp >= 38 && !a.rivals.includes(b.id)) {
        if (!a.allies.includes(b.id)) a.allies.push(b.id);
        if (!b.allies.includes(a.id)) b.allies.push(a.id);
      } else if (avgOp >= -12 && a.rivals.includes(b.id) && rawGrievance > -10) {
        // Thawing rivalry
        a.rivals = a.rivals.filter((id) => id !== b.id);
        b.rivals = b.rivals.filter((id) => id !== a.id);
      }

      // Refresh stance after allies/rivals sync
      relAB.stance = deriveStance(a, b, relAB.opinion);
      relBA.stance = deriveStance(b, a, relBA.opinion);
    }
  }

  // 3. Update vassal loyalty (-100..+100) from opinion toward overlord & relative strength
  for (const e of liveEmpires) {
    if (e.overlordId) {
      const ov = liveEmpires.find((x) => x.id === e.overlordId);
      if (!ov) {
        e.overlordId = null;
        e.subjectType = null;
        e.loyalty = undefined;
      } else {
        const op = e.relations?.[ov.id]?.opinion ?? 0;
        const relFleet = e.fleetPower / Math.max(100, ov.fleetPower);
        const strengthPenalty = relFleet > 0.55 ? Math.round((relFleet - 0.55) * 65) : 0;
        e.loyalty = clamp(Math.round(op + 18 - strengthPenalty), -100, 100);
      }
    }
  }

  return borderContacts;
}
