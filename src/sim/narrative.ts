import type { HistoryEvent, PlanetBiome } from '../types/galaxy';
import { hashString } from './prng';

/** Human-readable biome name ("GasGiant" -> "Gas Giant"). */
export function biomeLabel(biome: string): string {
  if (biome === 'BarrenCold') return 'Cold Barren';
  return splitWords(biome);
}

/** Spaces out a name such as "JumpGate". */
export const splitWords = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2');

/** "A"/"an" + noun. */
export function withArticle(noun: string): string {
  return `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
}

/** Where life plausibly begins on each kind of world. */
const LIFE_CRADLE: Partial<Record<PlanetBiome, string>> = {
  Desert: 'in the sheltered oases',
  Arid: 'in the seasonal salt lakes',
  Savanna: 'in the muddy waterholes',
  Ocean: 'around the hydrothermal vents',
  Continental: 'in the warm shallow seas',
  Tropical: 'in the steaming tidal lagoons',
  Arctic: 'in the dark water beneath the ice',
  Alpine: 'in the high glacial lakes',
  Tundra: 'in the thawing permafrost pools',
  Gaia: 'in the mild, mineral-rich seas',
  Tomb: 'in the irradiated mudflats',
  Relic: 'in the flooded ruins',
  Ecumenopolis: 'in the undercity reservoirs',
};

export function lifeCradle(biome: PlanetBiome): string {
  return LIFE_CRADLE[biome] ?? 'in the deep crustal aquifers';
}

const ORDINALS = [
  '', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth',
  'Eleventh', 'Twelfth',
];

export const isOrdinal = (word: string) => ORDINALS.includes(word) || /^\d+(?:st|nd|rd|th)$/.test(word);

export function ordinalWord(n: number): string {
  if (n < ORDINALS.length) return ORDINALS[n];
  const tens = n % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

/**
 * Numbers repeated names in the order they happen: "Battle of Iorin", then
 * "Second Battle of Iorin". Records the returned name in `used`.
 */
export function ordinalName(base: string, used: Set<string>): string {
  let name = base;
  // "The Orix Swarm" repeats as "The Second Orix Swarm"
  const [, the, rest] = base.match(/^(The )?(.*)$/)!;
  for (let n = 2; used.has(name); n++) name = `${the ?? ''}${ordinalWord(n)} ${rest}`;
  used.add(name);
  return name;
}

const NAME_PREFIXES = new Set([
  'The', 'Grand', 'Eternal', 'Sovereign', 'High', 'United', 'Free', 'Federated', 'Allied',
  'Interstellar', 'Pan-Galactic', 'Apex', 'Prime', 'Unified', 'Core', 'Great', 'Supreme', 'Iron', 'New',
]);

/** Distinctive part of a nation's name: "Assembly of Nyxumun" -> "Nyxumun". */
export function shortNationName(name: string): string {
  const of = name.lastIndexOf(' of ');
  if (of >= 0) return name.slice(of + 4).replace(/^the /i, '');
  const words = name.split(/\s+/).filter(Boolean);
  while (words.length > 1 && NAME_PREFIXES.has(words[0])) words.shift();
  return words[0] ?? name;
}

/**
 * Chooses among alternative phrasings by cycling through each bank, so neighbouring entries
 * never share a sentence. It is separate from the simulation PRNG: rewording an entry must
 * not change which history a seed produces.
 */
export class Phrasebook {
  private cursors = new Map<string, number>();

  constructor(private seed: string) {}

  pick<T>(bank: string, options: readonly T[]): T {
    const cur = this.cursors.get(bank) ?? hashString(`${this.seed}:${bank}`) % options.length;
    this.cursors.set(bank, cur + 1);
    return options[cur % options.length];
  }
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const possessive = (name: string) => `${name}${name.endsWith('s') ? "'" : "'s"}`;

/** "about 32 billion people", without ever claiming that nobody died. */
export const deathToll = (billions: number) =>
  billions >= 1 ? `${Math.round(billions)} billion` : 'hundreds of millions of';

/** How many people live somewhere, in words: "336 billion" or "1.4 trillion". */
export const headcount = (billions: number) =>
  billions >= 1000 ? `${(billions / 1000).toFixed(1)} trillion` : billions >= 1 ? `${Math.round(billions)} billion` : `${Math.max(1, Math.round(billions * 1000))} million`;

export const WAR_EPITHETS = [
  'Border', 'Tariff', 'Iron', 'Blockade', 'Coalition', 'Succession', 'Frontier', 'Corridor',
  'Salt', 'Relay', 'Dockyard', 'Tribute', 'Winter', 'Partition', 'Embargo', 'Transit',
];

/** A fight, as opposed to the declaration that began the war. Older saves only logged fights. */
export const isBattle = (e: HistoryEvent) =>
  e.category === 'war' && (!!e.battle || !e.warId) && !e.title.includes('War of Independence');

/**
 * Writes a date on either side of the first starflight: "Year 1250", or for deep time
 * "3.1 billion years before Year 0". `short` fits a narrow column.
 */
export function formatYear(year: number, short = false): string {
  if (year >= 0) return `${short ? 'Yr' : 'Year'} ${year}`;
  const n = -year;
  const span =
    n >= 1e9
      ? `${(n / 1e9).toFixed(1)} billion`
      : n >= 1e6
      ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million`
      : n.toLocaleString('en-US');
  return short ? `${span} yrs` : `${span} years before Year 0`;
}

export type BattleResult = 'sweep' | 'annex' | 'foothold' | 'repulse';
type Told = BattleResult | 'grounded';

export interface BattleFacts {
  year: number;
  result: BattleResult;
  victor: { id: string; name: string };
  loser: { id: string; name: string };
  systemId: string;
  systemName: string;
  /** Planet or station seized in a foothold battle */
  prize?: string;
  systemsTaken: number;
  /** Systems the loser still holds after the battle */
  loserRemaining: number;
  tookCapital?: boolean;
  /** The attackers won in space and then failed on the ground: the title such a battle goes by */
  grounded?: string;
  motive?: 'food' | 'ore' | 'conquest';
}

function years(n: number): string {
  return `${n} years`;
}

/** Places the battle in the running story of the two nations and the contested system. */
function battleContext(book: Phrasebook, f: BattleFacts, events: readonly HistoryEvent[]): string {
  const v = shortNationName(f.victor.name);
  const l = shortNationName(f.loser.name);
  const past = events.filter(
    (e) =>
      isBattle(e) &&
      ((e.empireId === f.victor.id && e.secondaryEmpireId === f.loser.id) ||
        (e.empireId === f.loser.id && e.secondaryEmpireId === f.victor.id))
  );
  const lastHere = [...events].reverse().find((e) => isBattle(e) && e.systemId === f.systemId);
  const last = past[past.length - 1];

  if (f.tookCapital) {
    return f.loserRemaining > 0
      ? book.pick('ctx-capital', [
          `The capital itself was lost, and the government of ${l} fled to its remaining worlds.`,
          `${l} lost its homeworld and central command infrastructure.`,
        ])
      : `The capital itself was lost, and with it the state.`;
  }
  if (!last) {
    return book.pick('ctx-first', [
      `It was the first fleet engagement between the two powers.`,
      `Until that day ${v} and ${l} had never met in open battle.`,
      `Diplomatic channels between ${v} and ${l} closed the same week.`,
    ]);
  }

  const options: string[] = [];
  let streak = 1;
  for (let i = past.length - 1; i >= 0 && past[i].empireId === f.victor.id; i--) streak++;
  const gap = f.year - last.year;
  const atLast = last.battle?.place;

  if (last.empireId === f.loser.id && atLast) {
    options.push(
      gap > 0
        ? `The result avenged the defeat at ${atLast} ${years(gap)} before.`
        : `It came within months of ${l}'s own success at ${atLast}.`
    );
  }
  if (streak >= 3) {
    options.push(
      `It was the ${ordinalWord(streak).toLowerCase()} straight victory for ${v} over the same enemy.`
    );
  }
  if (lastHere && lastHere.year < f.year) {
    options.push(
      `${f.systemName} had last seen fighting in Year ${lastHere.year}, and its wreck fields had never been cleared.`,
      `Crews steered through debris left from the fighting of Year ${lastHere.year}.`
    );
  }
  if (gap >= 100) options.push(`The offensive broke ${years(gap)} of armed stalemate along the border.`);
  if (f.result !== 'repulse') {
    if (f.loserRemaining <= 5 && f.loserRemaining > 0) {
      options.push(
        `${l} was left with only ${f.loserRemaining} ${f.loserRemaining === 1 ? 'system' : 'systems'}.`
      );
    } else if (f.loserRemaining > 40) {
      options.push(`${l} still held ${f.loserRemaining} systems and could afford the loss.`);
    }
    if (f.motive === 'food') options.push(`Hungry worlds behind the lines were fed from the captured granaries.`);
    if (f.motive === 'ore') options.push(`The captured ore fields went straight to the shipyards of ${v}.`);
  }
  options.push(
    `It was the ${ordinalWord(past.length + 1).toLowerCase()} battle between the two since Year ${past[0].year}.`
  );
  return book.pick('ctx', options);
}

const BATTLE_LINES: Record<Told, ((f: BattleFacts, v: string, l: string) => string)[]> = {
  sweep: [
    (f, _v, l) => `${f.victor.name} broke through at ${f.systemName} and overran ${f.systemsTaken} systems before ${l} could form a new line.`,
    (f) => `The defenses of ${f.loser.name} collapsed at ${f.systemName}; ${f.systemsTaken} systems changed hands in a single campaign.`,
    (f, v) => `Striking along several hyperlanes at once, ${f.victor.name} took ${f.systemsTaken} systems from ${f.loser.name}, with ${f.systemName} the first to raise the colors of ${v}.`,
    (f, _v, l) => `A feint drew the fleets of ${f.loser.name} away from ${f.systemName}. By the time they returned, ${f.victor.name} held ${f.systemsTaken} of ${l}'s systems.`,
    (f) => `${f.victor.name} won the battle for ${f.systemName} in days and spent the following years occupying ${f.systemsTaken} systems that ${f.loser.name} could no longer defend.`,
    (f, v) => `Garrisons of ${f.loser.name} surrendered one after another once ${f.systemName} fell, handing ${v} ${f.systemsTaken} systems.`,
    (f) => `Supply convoys to ${f.systemName} were cut first. Starved of munitions, ${f.loser.name} yielded ${f.systemsTaken} systems to ${f.victor.name}.`,
  ],
  annex: [
    (f) => `${f.victor.name} drove the garrison of ${f.loser.name} out of ${f.systemName} and annexed the system.`,
    (f, _v, l) => `After a long blockade, ${f.systemName} opened its ports to ${f.victor.name}, and ${l} wrote the system off.`,
    (f) => `The home squadron of ${f.loser.name} was destroyed in orbit, leaving ${f.systemName} to ${f.victor.name}.`,
    (f, v) => `${f.victor.name} landed troops on every settled world in ${f.systemName}. ${f.loser.name} never dislodged them, and the system passed to ${v}.`,
    (f) => `Outnumbered, the defenders of ${f.systemName} negotiated safe passage home to ${f.loser.name} and left the system to ${f.victor.name}.`,
    (f, _v, l) => `A night attack on the ${f.systemName} hyperlane gave ${f.victor.name} control of the system at modest cost, to the fury of ${l}.`,
  ],
  foothold: [
    (f) => `${f.victor.name} seized ${f.prize} but could not clear the rest of ${f.systemName}, which it now shares uneasily with ${f.loser.name}.`,
    (f, _v, l) => `Months of close fighting in ${f.systemName} ended with ${f.prize} in the hands of ${f.victor.name} and ${l} dug in across the system.`,
    (f) => `${f.loser.name} held most of ${f.systemName}, yet lost ${f.prize} to a determined landing by ${f.victor.name}.`,
    (f, v) => `The front froze inside ${f.systemName} itself: ${v} kept ${f.prize}, and patrols of ${f.loser.name} still circle within sight of it.`,
  ],
  repulse: [
    (f) => `${f.loser.name} came for ${f.systemName} in force and was turned back by the fleets of ${f.victor.name}.`,
    (f, v) => `Minefields and fortress guns broke the assault of ${f.loser.name} on ${f.systemName}, and ${v} kept the system.`,
    (f, _v, l) => `The invasion fleet of ${f.loser.name} outran its supplies at ${f.systemName}. ${f.victor.name} counterattacked, and ${l} withdrew.`,
    (f) => `Badly mauled but unbroken, ${f.victor.name} held ${f.systemName} until ${f.loser.name} called off the attack.`,
    (f, _v, l) => `${f.victor.name} had read the enemy's signals. The ships of ${f.loser.name} emerged at ${f.systemName} into a prepared ambush, and few of ${l}'s captains made it home.`,
    (f, v) => `Reserves rushed in from neighboring systems saved ${f.systemName} for ${v} and sent ${f.loser.name} into retreat.`,
  ],
  grounded: [
    (f) => `${f.loser.name} won the battle in orbit at ${f.systemName} and lost the one that mattered. ${f.victor.name} kept the system.`,
    (f, v) => `The warships of ${f.loser.name} cleared the sky over ${f.systemName}, but its soldiers could not take the ground from ${v}.`,
    (f, _v, l) => `${f.victor.name} lost its squadron at ${f.systemName} and kept its worlds. With no foothold below, the fleet of ${l} went home.`,
    (f) => `Control of the orbit did not give ${f.loser.name} control of ${f.systemName}, where ${f.victor.name} had prepared for a long defense.`,
  ],
};

export function describeBattle(
  book: Phrasebook,
  f: BattleFacts,
  events: readonly HistoryEvent[]
): string {
  const told = f.grounded ? 'grounded' : f.result, line = book.pick(`battle-${told}`, BATTLE_LINES[told]);
  const v = shortNationName(f.victor.name);
  const l = shortNationName(f.loser.name);
  return `${line(f, v, l)} ${battleContext(book, f, events)}`;
}

export function battleTitle(f: BattleFacts): string {
  if (f.grounded) return f.grounded;
  if (f.result === 'foothold') return `Siege of ${f.prize}`;
  if (f.result === 'sweep' && f.systemsTaken >= 3) return `Breakthrough at ${f.systemName}`;
  if (f.result !== 'repulse' && f.motive === 'food') return `Grain Raid on ${f.systemName}`;
  if (f.result !== 'repulse' && f.motive === 'ore') return `Ore Raid on ${f.systemName}`;
  return `Battle of ${f.systemName}`;
}
