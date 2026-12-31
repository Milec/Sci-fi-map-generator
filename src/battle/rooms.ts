import type { FloorKind } from './floors';

/** What kinds of rooms have to do with each other, and which of them nobody walks through to get somewhere else. */

/** Rooms fitted out for a job, with the same equipment on a farm world as aboard a ship */
export const TECHNICAL = new Set([
  'bridge', 'command', 'control', 'observatory', 'servers', 'washroom', 'laundry', 'medbay', 'surgery', 'lab', 'specimens', 'cryo', 'interrogation', 'life', 'tanks', 'reactor', 'engine', 'power', 'collectors', 'hydro', 'coldstore', 'suits', 'pods', 'hangar',
  'dock', 'airlock', 'brig', 'guard', 'cell', 'barracks', 'armory', 'guns', 'torpedoes', 'assembly', 'smelter', 'crusher', 'lobby', 'dealing', 'strongroom', 'papers', 'spoils', 'inspection',
]);

/** Rooms that share a door wherever they share a wall */
const PARTNERS = [
  'galley mess', 'galley bar', 'galley wardroom', 'galley coldstore', 'galley hearth', 'galley lounge', 'surgery medbay', 'medbay lab', 'cabin washroom', 'bunks washroom', 'barracks washroom', 'baths washroom', 'laundry washroom', 'barracks armory', 'bunks bunks', 'home washroom', 'hearth washroom', 'hearth bunks', 'hearth cabin', 'hearth coldstore',
  'home bunks', 'brig guard', 'cell guard', 'cell brig', 'cell command', 'brig interrogation', 'guns torpedoes', 'armory guard', 'office archive', 'office vault', 'office cabin', 'shop stores', 'shop office', 'bar stores', 'engine reactor', 'engine power', 'engine tanks', 'reactor control', 'reactor power', 'life tanks', 'life hydro', 'workshop stores',
  'workshop garage', 'workshop hangar', 'workshop assembly', 'assembly stores', 'assembly control', 'assembly cargo', 'smelter control', 'smelter assembly', 'smelter crusher', 'hangar suits', 'hangar stores', 'hangar tanks', 'airlock suits', 'dock suits', 'dock cargo', 'cargo cargo', 'bridge command', 'bridge control', 'command control', 'lab specimens', 'lab cryo',
  'chapel cabin', 'chapel crypt', 'chapel archive', 'throne cabin', 'throne council', 'casino bar', 'casino vault', 'mess lounge', 'archive servers', 'control servers', 'banking strongroom', 'banking office', 'dealing banking', 'dealing servers', 'auction showroom', 'auction spoils', 'auction office', 'legation office', 'legation archive', 'papers armory', 'papers control', 'spoils cargo', 'inspection office', 'inspection brig', 'inspection cargo', 'showroom office',
];
const pairs = new Set(PARTNERS.flatMap((p) => { const [a, b] = p.split(' '); return [`${a} ${b}`, `${b} ${a}`]; }));
export const partners = (a: string, b: string) => pairs.has(`${a} ${b}`);

/** Rooms with one door, that lead nowhere */
export const PRIVATE = new Set(['strongroom', 'papers', 'washroom', 'cabin', 'cell', 'vault', 'interrogation', 'armory', 'coldstore', 'pods', 'surgery', 'laundry', 'airlock', 'suits', 'brig', 'cryo', 'reactor', 'garage']);

/** What a floor is made of where everything is built in, or grown */
export const fittedFloor = (f: FloorKind, grown: boolean): FloorKind =>
  grown ? ((({ wood: 'organic', deck: 'organic', carpet: 'organic', marble: 'organic', stone: 'organic', brick: 'organic', concrete: 'organic', composite: 'organic' }) as Partial<Record<FloorKind, FloorKind>>)[f] ?? f)
    : ((({ wood: 'composite', marble: 'composite', stone: 'deck', brick: 'deck' }) as Partial<Record<FloorKind, FloorKind>>)[f] ?? f);

/** How much space a room asks for, next to others. */
export const needs = (name: string): number =>
  /washroom|laundry|cold store|vault/i.test(name) ? 0.6 : /escape pods|captain|cabin$|sensor|signals/i.test(name) ? 0.8 : /airlock/i.test(name) ? 0.95 : /reactor|garage|hangar|foundry|warehouse/i.test(name) ? 1.7 : /mess hall/i.test(name) ? 2.6 : /mess|berths|barracks|wardroom|battery/i.test(name) ? 1.45 : /galley|sick bay|cabins|life support/i.test(name) ? 1.1 : /stores|store$/i.test(name) ? 0.75 : 1;

/** The least length of hull a compartment is any good with. */
export const broad = (name: string): number => (/mess hall|barracks/i.test(name) ? 6 : /mess and galley/i.test(name) ? 5 : /berths|galley|sick bay|workshop/i.test(name) ? 4 : 3);
