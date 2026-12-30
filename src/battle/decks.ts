import { hashString, PRNG } from '../sim/prng';
import type { ShipRole } from '../render/shipDesign';
import type { Setting } from './setting';
import { broad, needs } from './rooms';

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
export const decksOf = (role: ShipRole): Deck[] => (role === 'corvettes' || role === 'freighter' ? ['whole'] : role === 'destroyers' ? ['command', 'gun', 'crew', 'engine'] : ['command', 'gun', 'crew', 'hangar', 'engine']);

/** A stretch of a ship: one compartment across the whole beam, or some on either side of the way through, and perhaps between two of them. `after` is aft of the lifts. */
export type Stretch = ({ full: string } | { full?: undefined; port: string[]; star: string[]; mid: string[]; /** A passage from side to side, and how far along */ cross?: number }) & { weight: number; after?: boolean };
/** `lane` is how far the passage lies off the middle; a `twin` has two of them, with compartments in between */
export interface Fit { length: number; beam: number; nose: string; noseLong: number; stern: string; sternLong: number; lane: number; twin: boolean; stretches: Stretch[]; /** Where the lifts are, on every deck of a ship that has more than one */ lobby?: number; hidden?: string; /** Settles whatever is left to chance when it is built */ seed: number }

/** Where along the ship something belongs, 0 at the bow and 1 at the stern. What belongs together is joined by a bar. */
type Berth = [name: string, at: number];
interface Pattern { length: number; beam: number; nose: string[]; stern: string[]; /** What nobody can fly without */ must: Berth[]; may: Berth[]; full: Berth[]; fulls: [least: number, most: number]; extra: [least: number, most: number] }

const PATTERNS: Record<string, Pattern> = {
  corvettes: {
    length: 38, beam: 9, nose: ['Bridge'], stern: ['Engine room', 'Drive room, main engine'], extra: [0, 2], fulls: [0, 1],
    must: [["Captain's cabin", 0.08], ['Crew berths|Washroom', 0.3], ['Mess and galley', 0.5], ['Sick bay', 0.4], ['Airlock', 0.6], ['Armory', 0.65], ['Escape pods', 0.7], ['Life support', 0.88], ['Stores', 0.75]],
    may: [['Sensor station', 0.05], ['Signals room', 0.1], ['Workshop', 0.92], ['Brig', 0.7], ['Torpedo room', 0.15], ["Officers' cabin", 0.12]],
    full: [['Drone hangar', 0.72], ['Marine barracks', 0.4], ['Wardroom', 0.3], ['Torpedo magazine', 0.3]],
  },
  freighter: {
    length: 50, beam: 9, nose: ['Bridge'], stern: ['Engine room', 'Drive room, main engine'], extra: [0, 2], fulls: [1, 2],
    must: [["Captain's cabin", 0.05], ['Crew berths|Washroom', 0.12], ['Mess and galley', 0.2], ['Sick bay', 0.25], ['Airlock', 0.5], ['Escape pods', 0.3], ['Life support', 0.92], ['Workshop', 0.88]],
    may: [['Purser’s office', 0.1], ['Cold store', 0.22], ['Passenger cabins', 0.15], ['Bonded vault', 0.6], ['Fuel stores', 0.95], ['Stores', 0.85]],
    full: [['Main hold', 0.55], ['Aft hold', 0.75], ['Vehicle garage', 0.65]],
  },
  command: {
    length: 46, beam: 10, nose: ['Bridge', 'Flag bridge'], stern: ['Reactor control', 'Damage control, command'], extra: [1, 4], fulls: [0, 1],
    must: [["Captain's cabin", 0.06], ['Signals room', 0.1], ["Officers' galley|Wardroom", 0.4], ["Officers' cabins|Washroom", 0.8], ['Airlock', 0.62], ['Security post', 0.68], ['Escape pods', 0.75]],
    may: [['Flag office', 0.1], ['Chart archive', 0.2], ['Computer core', 0.3], ['Armory', 0.85], ['Interrogation room', 0.72], ['Sensor station', 0.1], ['Listening post', 0.3], ['Records office', 0.35], ['Admiral’s suite', 0.25]],
    full: [['Council chamber', 0.3], ['Combat information center, command', 0.25]],
  },
  gun: {
    length: 46, beam: 10, nose: ['Fire control room', 'Forward gun control'], stern: ['Capacitor hall', 'Aft magazine'], extra: [1, 3], fulls: [0, 1],
    must: [['Forward port battery', 0.1], ['Forward starboard battery', 0.1], ['Magazine', 0.3], ['Damage control workshop', 0.35], ['Aft port battery', 0.85], ['Aft starboard battery', 0.85], ['Airlock', 0.62], ['Washroom', 0.65], ['Escape pods', 0.7]],
    may: [['Torpedo room', 0.3], ['Gunners’ berths', 0.6], ['Capacitor bank', 0.45], ['Coolant pumps', 0.7], ['Small arms armory', 0.3], ['Dressing station, sick bay', 0.7], ['Spare parts store', 0.75]],
    full: [['Main magazine', 0.3], ['Spinal gun breech', 0.3]],
  },
  crew: {
    length: 46, beam: 10, nose: ['Observation lounge', 'Recreation lounge'], stern: ['Life support', 'Water and air plant'], extra: [0, 3], fulls: [0, 1],
    must: [['Port berths|Port washroom', 0.12], ['Starboard berths|Starboard washroom', 0.12], ['Galley|Mess hall', 0.66], ['Sick bay|Surgery', 0.72], ['Laundry', 0.3], ['Airlock', 0.8], ['Escape pods', 0.85], ['Stores', 0.9]],
    may: [['Chapel', 0.7], ['Hydroponics', 0.92], ['Classroom', 0.35], ['Library archive', 0.3], ['Petty officers’ cabins', 0.2], ['Ship’s shop', 0.38]],
    full: [['Garden deck', 0.88], ['Drill deck', 0.3]],
  },
  hangar: {
    length: 46, beam: 11, nose: ['Flight control'], stern: ['Launch bay hangar', 'Repair hangar'], extra: [0, 2], fulls: [1, 1],
    must: [["Pilots' berths|Washroom", 0.15], ['Marine barracks|Armory', 0.2], ['Ready room', 0.1], ['Repair workshop', 0.85], ['Airlock', 0.8], ['Fuel stores', 0.9], ['Escape pods', 0.35]],
    may: [['Torpedo magazine', 0.75], ['Parts store', 0.85], ['Drone workshop', 0.8], ['Dressing station, sick bay', 0.3]],
    full: [['Hangar', 0.65], ['Main hangar', 0.65]],
  },
  engine: {
    length: 46, beam: 10, nose: ['Engine control'], stern: ['Drive room, main engines', 'Main engine room'], extra: [0, 2], fulls: [1, 1],
    must: [['Workshop', 0.2], ['Parts store', 0.25], ['Life support', 0.1], ['Fuel stores', 0.8], ['Port power room', 0.92], ['Starboard power room', 0.92], ['Airlock', 0.75], ['Washroom', 0.3], ['Escape pods', 0.35]],
    may: [['Coolant pumps', 0.15], ['Capacitor bank', 0.8], ['Engineers’ berths', 0.3], ['Water plant', 0.3], ['Damage control office', 0.25], ['Shield emitter', 0.8]],
    full: [['Reactor hall', 0.6], ['Twin reactor hall', 0.6]],
  },
};

const weigh = (list: string[]) => list.reduce((n, a) => n + needs(a), 0);

/** Ships of one class have one plan, whoever meets them and wherever. Another layout is another class. */
const classOf = (set: Setting, role: ShipRole) => `${set.yard ?? set.seed}|${role}|${set.yard ? /~\d+/.exec(set.seed)?.[0] ?? '' : ''}`;

export interface Wish { length?: number; beam?: number; /** On which side the airlock has to be */ lock?: 'port' | 'star' }
export function fitOut(set: Setting, role: ShipRole, deck: Deck = 'whole', wish: Wish = {}): Fit {
  const small = role === 'corvettes' || role === 'freighter' || deck === 'whole', P = PATTERNS[deck === 'whole' ? (role === 'freighter' ? 'freighter' : 'corvettes') : deck];
  // All decks of one ship are as long and as wide as each other, with the lifts in the same place
  const ship = new PRNG(hashString(`${classOf(set, role)}|size`)), rng = new PRNG(hashString(`${classOf(set, role)}|${deck}|fit`));
  const tight = !!wish.length && wish.length < P.length, full = tight ? (role === 'freighter' ? 1 : 0) : rng.int(...P.fulls);
  const length = wish.length ?? P.length + ship.int(-1, 4) + (small && full > P.fulls[0] ? 6 : 0), beam = wish.beam ?? P.beam + ship.int(0, 1), twin = !small && beam >= 10 && ship.chance(0.45), lane = twin ? 0 : ship.pick([0, 0, -1, 1, 2, -2]), lobby = small ? undefined : ship.range(0.44, 0.56);
  const near = (list: Berth[]) => list.map(([name, at]) => ({ name, at: at + rng.range(-0.09, 0.09) }));
  const rooms = near([...P.must, ...rng.shuffle([...P.may]).slice(0, tight ? 0 : rng.int(...P.extra))]).sort((a, b) => a.at - b.at), fulls = near(rng.shuffle([...P.full]).slice(0, full)).sort((a, b) => a.at - b.at);
  const stretches: Stretch[] = [];
  const sides = (list: { name: string }[], after?: boolean) => {
    if (!list.length) return;
    // One alone has the whole beam to itself if it can use it, and shares with a storeroom if it cannot
    if (list.length === 1) { if (/^(?!port|starboard)[^|]*(mess|workshop|barracks|hold|hangar|hall)$/i.test(list[0].name)) { stretches.push({ full: list[0].name, weight: 1, after }); return; } list = [...list, { name: /^stores$/i.test(list[0].name) ? 'Cold store' : 'Stores' }]; }
    const port: string[] = [], star: string[] = [], mid: string[] = [];
    // Compartments named for a side are on it, and the rest go where there is more space left. What works together stays together.
    for (const { name } of [...list].sort((a, b) => Number(/port|starboard/i.test(b.name)) - Number(/port|starboard/i.test(a.name)))) {
      const both = name.split('|'), lock = name === 'Airlock' ? wish.lock : undefined;
      if (rng.chance(0.5)) both.reverse();
      if (/port/i.test(name) || lock === 'port') port.push(...both); else if (/starboard/i.test(name) || lock === 'star') star.push(...both);
      else if (twin && both.length === 1 && weigh(mid) * 1.5 <= Math.min(weigh(port), weigh(star)) + 0.5 && !/lock|gun|batter|torpedo|pods|captain/i.test(name) && rng.chance(0.8)) mid.push(name);
      else (Math.abs(weigh(port) - weigh(star)) < 0.2 ? rng.pick([port, star]) : weigh(port) < weigh(star) ? port : star).push(...both);
    }
    const from = (side: string[]) => (a: string, b: string) => { const at = (n: string) => list.findIndex((r) => r.name.split('|').includes(n)); return at(a) - at(b) || side.indexOf(a) - side.indexOf(b); };
    port.sort(from([...port])); star.sort(from([...star]));
    if (!port.length && star.length > 1) port.push(star.pop()!);
    if (!star.length && port.length > 1) star.push(port.pop()!);
    stretches.push({ port, star, mid, cross: small && Math.min(port.length, star.length) > 2 && !tight && rng.chance(0.4) ? rng.range(0.35, 0.65) : undefined, weight: Math.max(weigh(port), weigh(star), weigh(mid), 1), after });
  };
  const nose = rng.pick(P.nose), noseLong = rng.int(6, 7), stern = rng.pick(P.stern), sternLong = rng.int(7, 8);
  if (lobby) {
    // What finds no space on one side of the lifts goes to the other, beginning with what is nearest to them
    const space = [length * lobby - 5 - noseLong, length * (1 - lobby) - 5 - sternLong], aft = (r: { at: number }) => Number(r.at >= lobby), sum = (list: { name: string }[]) => list.reduce((n, r) => n + r.name.split('|').reduce((m, a) => m + broad(a), 0), 0);
    const over = (k: number) => sum(rooms.filter((r) => aft(r) === k)) - 2 * (space[k] - 5 * fulls.filter((r) => aft(r) === k).length);
    // First whatever is only there because there was space for it
    for (let i = rooms.length - 1; i >= 0 && over(0) + over(1) > -4; i--) if (P.may.some(([n]) => n === rooms[i].name)) rooms.splice(i, 1);
    for (let i = fulls.length - 1; i >= 0 && over(0) + over(1) > 1; i--) if (!/hold|hangar|reactor/i.test(fulls[i].name)) fulls.splice(i, 1);
    for (let i = 0; i < 6; i++) {
      const k = over(0) > over(1) ? 0 : 1;
      if (over(k) <= 0 || over(1 - k) >= over(k) - 4) break;
      const move = rooms.filter((r) => aft(r) === k).sort((a, b) => Math.abs(a.at - lobby) - Math.abs(b.at - lobby)).find((r) => !/battery/i.test(r.name));
      if (!move) break;
      move.at = k ? lobby - 0.001 * (i + 1) : lobby + 0.001 * i;
      rooms.sort((a, b) => a.at - b.at);
    }
  }
  // Fore of the lifts, and aft of them
  for (const after of lobby ? [false, true] : [undefined]) {
    const here = <T extends { at: number }>(list: T[]) => list.filter((r) => after === undefined || r.at >= lobby! === after);
    let left = here(rooms);
    for (const f of here(fulls)) { const before = left.filter((r) => r.at < f.at); left = left.filter((r) => r.at >= f.at); if (before.length === 1 && left.length) left = [...before, ...left]; else sides(before, after); stretches.push({ full: f.name, weight: /hold|hangar|reactor|garage/i.test(f.name) ? rng.range(2.2, 2.9) : 1.6, after }); }
    sides(left, after);
  }
  const hidden = role === 'freighter' ? rng.chance(0.5) : rng.chance(0.2);
  return { length, beam, nose, noseLong, stern, sternLong, lane, twin, stretches, lobby, hidden: hidden ? (role === 'freighter' ? 'Smugglers’ hold' : 'Hidden cabin') : undefined, seed: rng.int(1, 1e9) };
}
