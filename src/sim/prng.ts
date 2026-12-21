// Deterministic Mulberry32 PRNG + procedural sci-fi name generators

export class PRNG {
  private state: number;

  constructor(seed: string | number) {
    this.state = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
    if (this.state === 0) this.state = 0x9e3779b9;
  }

  /** Returns float in [0, 1) */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Box-Muller Gaussian N(0, 1) */
  gaussian(): number {
    const u1 = Math.max(1e-7, this.next());
    const u2 = this.next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  pickWeighted<T>(items: readonly { value: T; weight: number }[]): T {
    let total = 0;
    for (const item of items) total += item.weight;
    let r = this.next() * total;
    for (const item of items) {
      r -= item.weight;
      if (r <= 0) return item.value;
    }
    return items[items.length - 1].value;
  }

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SYLLABLES_A = [
  'Al', 'Ar', 'As', 'Bel', 'Cal', 'Cor', 'Cy', 'Del', 'Drak', 'El', 'Er', 'Fen',
  'Gal', 'Hel', 'Il', 'Ior', 'Kal', 'Kyr', 'Lor', 'Lyr', 'Mal', 'Mir', 'Nar', 'Nyx',
  'Or', 'Pel', 'Qir', 'Ral', 'Sar', 'Sol', 'Syl', 'Tal', 'Thal', 'Tor', 'Ul', 'Val',
  'Var', 'Vel', 'Vor', 'Xan', 'Yar', 'Zel', 'Zor', 'Aet', 'Cae', 'Eri', 'Oph', 'Vey',
];

const SYLLABLES_B = [
  'a', 'ae', 'an', 'ar', 'en', 'er', 'ia', 'il', 'in', 'io', 'is', 'on', 'or', 'os',
  'ra', 'ri', 'ul', 'un', 'ur', 'us', 'yn', 'eth', 'oth', 'ix', 'ax', 'ex', 'um',
];

const SYLLABLES_C = [
  'a', 'ae', 'an', 'ar', 'as', 'en', 'ia', 'is', 'on', 'or', 'os', 'um', 'us', ' Prime',
  ' Major', ' Minor', ' Reach', ' Drift', ' Verge', ' Expanse', ' Marches', ' Gulf',
];

const GALAXY_PREFIXES = [
  'Aether', 'Andromeda', 'Cassiopeia', 'Vela', 'Cygnus', 'Hyperion', 'Elysium',
  'Kestrel', 'Nereid', 'Ophiuchus', 'Sovereign', 'Tempest', 'Valhalla', 'Zephyr',
];

const GALAXY_SUFFIXES = ['Spiral', 'Expanse', 'Wheel', 'Drift', 'Cluster', 'Continuum', 'Maelstrom'];

const SUPER_SECTOR_TITLES = [
  'Dominion', 'Reach', 'Arm', 'Marches', 'Expanse', 'Veil', 'Coreward', 'Rimward',
  'Frontier', 'Bastion', 'Span', 'Corridor', 'Cradle', 'Halo',
];

const SECTOR_TITLES = [
  'Sector', 'Cluster', 'Nebula', 'Drift', 'Rift', 'Belt', 'Shoals', 'Passage', 'Basin', 'Hollow',
];

const SUB_SECTOR_TITLES = [
  'Sub-Sector', 'Pocket', 'Tangle', 'Verge', 'Haven', 'Crossing', 'Eddy', 'Spur', 'Enclave',
];

const NEBULA_TITLES = [
  'Shroud', 'Veil', 'Maw', 'Cradle', 'Furnace', 'Mists', 'Cauldron', 'Tempest', 'Bloom',
];

const EMPIRE_GOVERNMENTS = [
  'Star Republic', 'Imperium', 'Hegemony', 'Confederacy', 'Technocracy',
  'Ascendancy', 'Directorate', 'Commonwealth', 'Syndicate', 'Concordat',
  'Star Collective', 'Dominion', 'Federation', 'Sovereignty', 'Freeholds',
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function generateGalaxyName(rng: PRNG): string {
  return `The ${rng.pick(GALAXY_PREFIXES)} ${rng.pick(GALAXY_SUFFIXES)}`;
}

export function generateSyllableName(rng: PRNG, allowSuffix = false): string {
  const parts = rng.chance(0.55) ? 2 : 3;
  let name = rng.pick(SYLLABLES_A) + rng.pick(SYLLABLES_B);
  if (parts === 3) {
    name += rng.pick(SYLLABLES_B);
  }
  if (allowSuffix && rng.chance(0.22)) {
    name += rng.pick(SYLLABLES_C.slice(13));
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function generateStarName(rng: PRNG, used: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let candidate = generateSyllableName(rng, false);
    if (rng.chance(0.18)) {
      candidate += `-${rng.int(1, 99)}`;
    } else if (rng.chance(0.15)) {
      candidate += ` ${rng.pick(['Alpha', 'Beta', 'Gamma', 'Delta', 'Prime', 'Ultima'])}`;
    }
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
  const fallback = `HD-${rng.int(1000, 99999)}`;
  used.add(fallback);
  return fallback;
}

export function generateSuperSectorName(rng: PRNG): string {
  return `${generateSyllableName(rng)} ${rng.pick(SUPER_SECTOR_TITLES)}`;
}

export function generateSectorName(rng: PRNG): string {
  return `${generateSyllableName(rng)} ${rng.pick(SECTOR_TITLES)}`;
}

export function generateSubSectorName(rng: PRNG): string {
  return `${generateSyllableName(rng)} ${rng.pick(SUB_SECTOR_TITLES)}`;
}

export function generateNebulaName(rng: PRNG): string {
  return `${generateSyllableName(rng)} ${rng.pick(NEBULA_TITLES)}`;
}

export function generatePlanetName(starName: string, orbitIndex: number): string {
  return `${starName} ${ROMAN[orbitIndex] ?? orbitIndex + 1}`;
}

export function generateSpeciesName(rng: PRNG): string {
  const base = generateSyllableName(rng);
  const endings = ['i', 'an', 'ians', 'ari', 'oids', 'en', 'ites', 'ani'];
  return base.replace(/[aeiou]+$/i, '') + rng.pick(endings);
}

export function generateEmpireName(rng: PRNG, speciesName: string): { name: string; government: string } {
  const government = rng.pick(EMPIRE_GOVERNMENTS);
  const pattern = rng.int(0, 2);
  if (pattern === 0) return { name: `${speciesName} ${government}`, government };
  if (pattern === 1) return { name: `${government} of ${generateSyllableName(rng)}`, government };
  return { name: `United ${speciesName} ${government}`, government };
}

export function generateRandomSeed(): string {
  const prefixes = ['AETHER', 'NOVA', 'ORION', 'PULSAR', 'QUASAR', 'VEGA', 'LYRA', 'SOLARIS', 'DRACO'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const n = Math.floor(1000 + Math.random() * 9000);
  return `${p}-${n}`;
}
