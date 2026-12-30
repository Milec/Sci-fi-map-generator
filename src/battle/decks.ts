import { hashString, PRNG } from '../sim/prng';
import type { ShipRole } from '../render/shipDesign';
import type { Setting } from './setting';

/** What is on board: which compartments a deck has, in what order from bow to stern, and how people get from one to the next. */

export type Deck = 'whole' | 'command' | 'gun' | 'crew' | 'hangar' | 'engine';
export const DECKS: Record<Deck, { label: string; note: string }> = {
  whole: { label: 'Whole ship', note: 'Every compartment of the main deck' },
  command: { label: 'Command deck', note: 'Bridge, officers, and signals' },
  gun: { label: 'Gun deck', note: 'Batteries, magazines, and damage control' },
  crew: { label: 'Crew deck', note: 'Berths, mess, and sick bay' },
  hangar: { label: 'Hangar deck', note: 'Small craft and marines' },
  engine: { label: 'Engineering deck', note: 'Reactors, drives, and life support' },
};
export const decksOf = (role: ShipRole): Deck[] => (role === 'corvettes' || role === 'freighter' ? ['whole'] : role === 'destroyers' ? ['command', 'gun', 'engine'] : ['command', 'gun', 'crew', 'hangar', 'engine']);

/** A stretch of a ship: one compartment across the whole beam, or some on either side of the way through, and perhaps between two of them. */
export type Stretch = { full: string; weight: number } | { full?: undefined; port: string[]; star: string[]; mid: string[]; /** A passage from side to side, and how far along */ cross?: number; weight: number };
/** `lane` is how far the passage lies off the middle; a `twin` has two of them, with compartments in between */
export interface Fit { length: number; beam: number; nose: string; noseLong: number; stern: string; sternLong: number; lane: number; twin: boolean; stretches: Stretch[]; hidden?: string; /** Settles whatever is left to chance when it is built */ seed: number }

/** Where along the ship something belongs, 0 at the bow and 1 at the stern. */
type Berth = [name: string, at: number];
interface Pattern { length: number; beam: number; nose: string[]; stern: string[]; must: Berth[]; may: Berth[]; full: Berth[]; fulls: [least: number, most: number]; rooms: [least: number, most: number] }

const PATTERNS: Record<string, Pattern> = {
  corvettes: {
    length: 34, beam: 9, nose: ['Bridge'], stern: ['Engine room', 'Drive room, main engine'], rooms: [7, 9], fulls: [0, 1],
    must: [['Crew berths', 0.45], ['Mess', 0.5], ['Airlock', 0.55], ['Armory', 0.6]],
    may: [["Captain's cabin", 0.1], ['Sensor station', 0.15], ['Sick bay', 0.6], ['Stores', 0.8], ['Signals room', 0.2], ['Workshop', 0.85], ['Life support', 0.8], ['Brig', 0.7], ['Torpedo room', 0.35], ["Officers' cabin", 0.2], ['Fuel stores', 0.9]],
    full: [['Drone hangar', 0.65], ['Marine barracks', 0.4], ['Wardroom', 0.3], ['Torpedo magazine', 0.35]],
  },
  freighter: {
    length: 44, beam: 9, nose: ['Bridge'], stern: ['Engine room', 'Drive room, main engine'], rooms: [4, 6], fulls: [1, 3],
    must: [['Crew berths', 0.1], ['Galley', 0.15], ['Airlock', 0.5]],
    may: [['Workshop', 0.85], ["Captain's cabin", 0.05], ['Purser’s office', 0.2], ['Cold store', 0.7], ['Life support', 0.9], ['Sick bay', 0.2], ['Passenger cabins', 0.15], ['Bonded vault', 0.5], ['Fuel stores', 0.95]],
    full: [['Main hold', 0.5], ['Forward hold', 0.35], ['Aft hold', 0.7], ['Vehicle garage', 0.6]],
  },
  command: {
    length: 44, beam: 10, nose: ['Bridge', 'Flag bridge'], stern: ['Reactor control', 'Damage control, command'], rooms: [9, 13], fulls: [0, 1],
    must: [["Captain's cabin", 0.2], ['Signals room', 0.15], ['Airlock', 0.6], ['Security post', 0.65]],
    may: [['Flag office', 0.1], ['Chart archive', 0.2], ['Wardroom', 0.4], ['Computer core', 0.45], ["Officers' cabins", 0.8], ['Armory', 0.85], ['Interrogation room', 0.7], ['Sensor station', 0.1], ['Brig', 0.75], ['Listening post', 0.3], ["Officers' galley", 0.5], ['Records office', 0.35], ['Admiral’s suite', 0.3]],
    full: [['Council chamber', 0.35], ['Combat information center, command', 0.3], ['Grand wardroom lounge', 0.5]],
  },
  gun: {
    length: 44, beam: 10, nose: ['Fire control room', 'Forward gun control'], stern: ['Capacitor hall', 'Aft magazine'], rooms: [10, 13], fulls: [0, 1],
    must: [['Forward port battery', 0.1], ['Forward starboard battery', 0.1], ['Aft port battery', 0.85], ['Aft starboard battery', 0.85], ['Magazine', 0.4], ['Airlock', 0.65]],
    may: [['Midships port battery', 0.5], ['Midships starboard battery', 0.5], ['Torpedo room', 0.35], ['Damage control workshop', 0.65], ['Gunners’ berths', 0.6], ['Capacitor bank', 0.45], ['Coolant pumps', 0.7], ['Small arms armory', 0.3], ['Dressing station, sick bay', 0.55], ['Spare parts store', 0.75]],
    full: [['Main magazine', 0.5], ['Torpedo gallery', 0.25], ['Spinal gun breech', 0.4]],
  },
  crew: {
    length: 44, beam: 10, nose: ['Observation lounge', 'Recreation lounge', 'Forward berths'], stern: ['Life support', 'Water and air plant'], rooms: [9, 13], fulls: [0, 1],
    must: [['Port berths', 0.15], ['Starboard berths', 0.15], ['Mess hall', 0.35], ['Galley', 0.35], ['Airlock', 0.65]],
    may: [['Infirmary', 0.55], ['Laundry stores', 0.6], ['Chapel', 0.7], ['Crew berths', 0.85], ['Hydroponics', 0.85], ['Classroom', 0.5], ['Bar', 0.45], ['Baths', 0.6], ['Library archive', 0.5], ['Petty officers’ cabins', 0.2], ['Surgery', 0.5], ['Ship’s shop', 0.4]],
    full: [['Great mess hall', 0.4], ['Garden deck', 0.6], ['Drill barracks', 0.5]],
  },
  hangar: {
    length: 44, beam: 11, nose: ['Flight control'], stern: ['Launch bay hangar', 'Repair hangar'], rooms: [5, 8], fulls: [1, 2],
    must: [["Pilots' berths", 0.1], ['Marine barracks', 0.15], ['Airlock', 0.6], ['Armory', 0.6]],
    may: [['Repair workshop', 0.85], ['Fuel stores', 0.85], ['Briefing classroom', 0.1], ['Torpedo magazine', 0.75], ['Suit stores', 0.5], ['Parts store', 0.8], ['Drone workshop', 0.7], ['Sick bay', 0.3]],
    full: [['Hangar', 0.45], ['Vehicle garage', 0.35], ['Forward hangar', 0.3]],
  },
  engine: {
    length: 44, beam: 10, nose: ['Engine control'], stern: ['Drive room, main engines', 'Main engine room'], rooms: [6, 9], fulls: [1, 1],
    must: [['Workshop', 0.15], ['Airlock', 0.6], ['Fuel stores', 0.65], ['Port power room', 0.85], ['Starboard power room', 0.85]],
    may: [['Coolant pumps, life support', 0.1], ['Capacitor bank', 0.7], ['Engineers’ berths', 0.2], ['Parts store', 0.3], ['Water plant', 0.3], ['Sensor station', 0.2], ['Damage control office', 0.25], ['Shield emitter', 0.75]],
    full: [['Reactor hall', 0.45], ['Twin reactor hall', 0.45]],
  },
};

/** Ships of one class have one plan, whoever meets them and wherever. Another layout is another class. */
const classOf = (set: Setting, role: ShipRole) => `${set.yard ?? set.seed}|${role}|${set.yard ? /~\d+/.exec(set.seed)?.[0] ?? '' : ''}`;

export interface Wish { length?: number; beam?: number; /** On which side the airlock has to be */ lock?: 'port' | 'star' }
export function fitOut(set: Setting, role: ShipRole, deck: Deck = 'whole', wish: Wish = {}): Fit {
  const small = role === 'corvettes' || role === 'freighter' || deck === 'whole', P = PATTERNS[deck === 'whole' ? (role === 'freighter' ? 'freighter' : 'corvettes') : deck];
  // All decks of one ship are as long and as wide as each other
  const ship = new PRNG(hashString(`${classOf(set, role)}|size`)), rng = new PRNG(hashString(`${classOf(set, role)}|${deck}|fit`));
  const length = wish.length ?? P.length + ship.int(-3, small ? 5 : 4), beam = wish.beam ?? P.beam + (small ? ship.int(0, 1) : ship.int(0, 1)), twin = beam >= 10 && !wish.beam && ship.chance(0.45), lane = twin ? 0 : ship.pick([0, 0, -1, 1, 2, -2]);
  const near = (list: Berth[]) => list.map(([name, at]) => ({ name, at: at + rng.range(-0.13, 0.13) })), n = Math.max(P.must.length, rng.int(...P.rooms) - (wish.length && wish.length < P.length - 6 ? 2 : 0));
  const rooms = near([...P.must, ...rng.shuffle([...P.may]).slice(0, n - P.must.length)]).sort((a, b) => a.at - b.at), fulls = near(rng.shuffle([...P.full]).slice(0, rng.int(...P.fulls))).sort((a, b) => a.at - b.at);
  const stretches: Stretch[] = [];
  let left = rooms;
  const sides = (list: { name: string }[]) => {
    if (!list.length) return;
    // One alone has the whole beam to itself, unless it is only a way out
    if (list.length === 1) { if (!/lock|port|starboard/i.test(list[0].name)) { stretches.push({ full: list[0].name, weight: 1 }); return; } list = [...list, { name: 'Stores' }]; }
    const port: string[] = [], star: string[] = [], mid: string[] = [];
    // Compartments named for a side are on it, and the rest go where there is less
    for (const { name } of list) {
      if (/port/i.test(name) || (name === 'Airlock' && wish.lock === 'port')) port.push(name); else if (/starboard/i.test(name) || (name === 'Airlock' && wish.lock === 'star')) star.push(name);
      else if (twin && mid.length * 1.5 <= Math.min(port.length, star.length) + 0.5 && !/lock|gun|batter|torpedo/i.test(name) && rng.chance(0.8)) mid.push(name);
      else (port.length === star.length ? rng.pick([port, star]) : port.length < star.length ? port : star).push(name);
    }
    if (!port.length && star.length > 1) port.push(star.pop()!);
    if (!star.length && port.length > 1) star.push(port.pop()!);
    stretches.push({ port, star, mid, cross: Math.min(port.length, star.length) > 1 && !wish.beam && rng.chance(0.5) ? rng.range(0.3, 0.7) : undefined, weight: Math.max(port.length, star.length, mid.length, 1) });
  };
  for (const f of fulls) { const before = left.filter((r) => r.at < f.at); left = left.filter((r) => r.at >= f.at); if (before.length === 1 && left.length) left = [...before, ...left]; else sides(before); stretches.push({ full: f.name, weight: /hold|hangar|hall|garage/i.test(f.name) ? rng.range(1.7, 2.3) : 1.4 }); }
  sides(left);
  const hidden = role === 'freighter' ? rng.chance(0.5) : rng.chance(0.2);
  return { length, beam, nose: rng.pick(P.nose), noseLong: rng.int(5, 7), stern: rng.pick(P.stern), sternLong: rng.int(6, 8), lane, twin, stretches, hidden: hidden ? (role === 'freighter' ? 'Smugglers’ hold' : 'Hidden cabin') : undefined, seed: rng.int(1, 1e9) };
}
