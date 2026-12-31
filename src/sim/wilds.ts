import { backerNear, venture } from './companies';
import { menace, takePrize } from './pirates';
import { wentInto } from './figures';
import { bleed, honor, mournTroops } from './armies';
import { shipInto } from './navy';
import { given, latest, whyExpedition, whyWild } from './motives';
import type { DeepTime, Empire, GalaxyData, HistorySnapshot, Nebula, Species, StarSystem, WildKind, WildRegion } from '../types/galaxy';
import { addUnrest, isNation, pushEvent, type EpochActions, type HistoryContext } from './context';
import { deathToll, plural, shortNationName } from './narrative';
import { killPeople, movePeople, worldsOf } from './population';
import { generateSyllableName, type PRNG } from './prng';
import { techEffects } from './technology';

/**
 * Wild space: regions that keep settlers out. They are laid down before the first starflight, worn
 * away by expeditions, and grow back where a frontier fails, so that about as much of the galaxy
 * stays unclaimed as the user asked for.
 */

export const WILD_KINDS: Record<WildKind, { label: string; color: string; about: string; barrier: string; reward: string; danger: number }> = {
  Nebula: {
    label: 'Nebula', color: '#b79cf7', danger: 1.5,
    about: 'Dense ionized gas blinds long-range sensors, forcing ships onto low-speed visual and beacon transit.',
    barrier: 'Has to be charted before anyone can settle', reward: 'Worlds rich in energy',
  },
  'Dead Zone': {
    label: 'Dead zone', color: '#d8bd57', danger: 3,
    about: 'Hard stellar radiation strips unshielded crews and degrades ship electronics.',
    barrier: 'Needs heavy shielding to settle', reward: 'Ore forged in dying stars',
  },
  Creatures: {
    label: 'Creature nests', color: '#4fcf9f', danger: 4,
    about: 'Large void-adapted organisms nest along these hyperlanes and prey on transiting hulls.',
    barrier: 'Must be hunted down first', reward: 'A triumph that quiets unrest at home',
  },
  Guardians: {
    label: 'Precursor guardians', color: '#79c8f2', danger: 4.5,
    about: 'Automated precursor defense grids remain active around ancient installations.',
    barrier: 'The guardians must be defeated', reward: 'Precursor technology',
  },
  Pirates: {
    label: 'Pirate haven', color: '#f0805f', danger: 3.5,
    about: 'Armed raider syndicates operate from hidden docks and prey on neighboring freight lanes.',
    barrier: 'The haven must be stormed', reward: 'Safe trade for its neighbors',
  },
};

/** The most of a galaxy that can be asked to stay wild. */
export const MAX_WILD = 0.6;

const wildShare = (config: { wildSpace?: number }) => Math.max(0, Math.min(MAX_WILD, config.wildSpace ?? 0));

/** Stars in wild regions in `year`, before asking whether someone holds them anyway. */
function standing(wilds: WildRegion[], year: number): Map<string, WildRegion> {
  const at = new Map<string, WildRegion>();
  for (const w of wilds) {
    if (w.sinceYear > year) continue;
    for (const id of w.systemIds) if (w.until[id] === undefined || w.until[id] > year) at.set(id, w);
  }
  return at;
}

/** The wild region each unclaimed star belongs to, now or as recorded in a past epoch. */
export function wildSystems(g: GalaxyData, past?: HistorySnapshot | null): Map<string, WildRegion> {
  const at = standing(g.wilds ?? [], past ? past.year : g.currentYear);
  const known = new Map(g.systems.map((s) => [s.id, s]));
  for (const id of at.keys()) {
    const s = known.get(id);
    if (!s || (past ? past.systemOwners[id] : s.empireId)) at.delete(id);
  }
  return at;
}

// ---------------------------------------------------------------- before history

const TITLES: Record<Exclude<WildKind, 'Nebula'>, string[]> = {
  'Dead Zone': ['Waste', 'Silence', 'Pale', 'Ashes', 'Scour', 'Glare'],
  Creatures: ['Warrens', 'Nests', 'Hunting Grounds', 'Depths', 'Brood', 'Shallows'],
  Guardians: ['Vigil', 'Interdict', 'Watch', 'Cordon'],
  Pirates: ['Haven', 'Anchorage', 'Free Port', 'Den', 'Roost'],
};
const DWELLERS: Record<WildKind, string[]> = {
  Nebula: ['charged gas', 'shifting dust', 'ion storms'],
  'Dead Zone': ['a magnetar', 'an ancient supernova', 'a pair of pulsars', 'a shattered star'],
  Creatures: ['void leviathans', 'star wyrms', 'drift krakens', 'lantern rays', 'glass serpents', 'moon-eaters'],
  Guardians: ['the sentinel ships', 'a wall of silent warships', 'the machine wardens', 'an armed moon'],
  Pirates: ['deserters', 'smugglers', 'bankrupt captains', 'escaped convicts', 'masterless privateers'],
};
/** Technology level at which taming a region becomes likely */
const DIFFICULTY: Record<WildKind, [number, number]> = {
  Nebula: [7, 24], 'Dead Zone': [14, 34], Creatures: [9, 28], Guardians: [18, 40], Pirates: [8, 14],
};

function nameFor(rng: PRNG, kind: Exclude<WildKind, 'Nebula'>, used: Set<string>, root?: string): string {
  for (;;) {
    const name = `The ${root ?? generateSyllableName(rng)} ${rng.pick(TITLES[kind])}`;
    if (!used.has(name)) return name;
    root = undefined;
  }
}

/** Natural riches, which make taming a region worth the trouble. */
function enrich(kind: WildKind, systems: StarSystem[]) {
  const good = kind === 'Nebula' ? 'energy' : kind === 'Dead Zone' ? 'minerals' : null;
  if (!good) return;
  // A floor rather than a bonus, so that writing history anew on the same worlds does not add up
  for (const p of systems.flatMap((s) => s.planets)) p[good] = Math.max(p[good], 8);
}

export function layWilds(
  rng: PRNG, systems: StarSystem[], adj: Map<string, string[]>, nebulae: Nebula[], species: Species[], deepTime: DeepTime, wildSpace: number | undefined,
  /** Stars that must stay open, such as those with lanes that leave the map */
  gates: string[] = []
): WildRegion[] {
  const share = wildShare({ wildSpace });
  const budget = Math.round(systems.length * share * 1.15);
  if (budget < 3) return [];
  const byId = new Map(systems.map((s) => [s.id, s]));
  // Every people that will reach the stars needs somewhere to go once it does
  const homes = new Set(species.filter((s) => s.milestones && s.milestones.starflight !== null).map((s) => s.homeSystemId));
  const kept = new Set([...homes, ...gates].flatMap((id) => [id, ...(adj.get(id) ?? [])]));
  const taken = new Set<string>();
  const wilds: WildRegion[] = [];
  const names = new Set<string>();

  /** Stars that adding `id` would cut off from every home, or null if there are too many */
  const strandedBy = (id: string, room: number): string[] | null => {
    const cut: string[] = [];
    const seen = new Set<string>([id]);
    for (const start of adj.get(id) ?? []) {
      if (taken.has(start) || seen.has(start)) continue;
      const part = [start];
      seen.add(start);
      let home = false;
      for (let i = 0; i < part.length; i++) {
        if (homes.has(part[i])) home = true;
        for (const n of adj.get(part[i]) ?? []) if (!taken.has(n) && !seen.has(n)) { seen.add(n); part.push(n); }
      }
      if (!home) cut.push(...part);
    }
    return cut.length <= room ? cut : null;
  };

  const grow = (seed: StarSystem, size: number, reach = Infinity, from = seed as { x: number; y: number }): string[] => {
    const land: string[] = [];
    const edge = new Set([seed.id]);
    const far = (id: string) => Math.hypot(byId.get(id)!.x - from.x, byId.get(id)!.y - from.y);
    while (edge.size > 0 && land.length < size) {
      const id = [...edge].sort((a, b) => far(a) - far(b))[0];
      edge.delete(id);
      if (taken.has(id) || kept.has(id) || far(id) > reach) continue;
      const cut = strandedBy(id, Math.max(0, Math.min(6, budget - taken.size - 1)));
      // A pocket that nobody could reach becomes part of the wild too
      if (!cut || cut.some((c) => kept.has(c))) continue;
      for (const got of [id, ...cut]) {
        taken.add(got);
        land.push(got);
        for (const n of adj.get(got) ?? []) if (!taken.has(n)) edge.add(n);
      }
    }
    return land;
  };

  const add = (kind: WildKind, name: string, land: string[], seedId: string) => {
    names.add(name);
    wilds.push({
      id: `wild-${wilds.length}`, kind, name, dweller: rng.pick(DWELLERS[kind]), lairSystemId: land.includes(seedId) ? seedId : land[0],
      systemIds: land, until: {}, sinceYear: 0, endYear: null, difficulty: rng.int(...DIFFICULTY[kind]), lostExpeditions: 0,
    });
    enrich(kind, land.map((id) => byId.get(id)!));
  };

  const usual = Math.max(3, Math.min(16, systems.length * 0.021));
  const sizeOf = () => Math.min(budget - taken.size, Math.max(3, Math.round(usual * rng.range(0.55, 1.45))));
  const clouds = rng.shuffle([...nebulae]);
  const ruins = rng.shuffle(deepTime.precursor.ruinSystemIds.filter((id) => byId.has(id)));
  const stars = rng.shuffle([...systems]);
  // Dead stars make dead zones
  const dead = [...stars].sort((a, b) => Number(isDead(b)) - Number(isDead(a)));
  let guardians = Math.max(1, Math.round(budget / usual / 6));

  for (let tries = 0; tries < 120 && budget - taken.size >= 3; tries++) {
    let kind = rng.pickWeighted<WildKind>([
      { value: 'Nebula', weight: clouds.length > 0 ? 40 : 0 },
      { value: 'Dead Zone', weight: 28 },
      { value: 'Creatures', weight: 32 },
    ]);
    if (guardians > 0 && ruins.length > 0) kind = 'Guardians';
    if (kind === 'Nebula') {
      const cloud = clouds.pop()!;
      const inside = systems.filter((s) => !taken.has(s.id) && !kept.has(s.id) && Math.hypot(s.x - cloud.x, s.y - cloud.y) < cloud.radius);
      const seed = inside.sort((a, b) => Math.hypot(a.x - cloud.x, a.y - cloud.y) - Math.hypot(b.x - cloud.x, b.y - cloud.y))[0];
      const land = seed ? grow(seed, sizeOf(), cloud.radius * 1.1, cloud) : [];
      if (land.length >= 3 && !names.has(`The ${cloud.name}`)) add('Nebula', `The ${cloud.name}`, land, seed.id);
      else land.forEach((id) => taken.delete(id));
      continue;
    }
    const pool = kind === 'Guardians' ? ruins : null;
    const seed = pool ? byId.get(pool.pop()!)! : (kind === 'Dead Zone' ? dead : stars).find((s) => !taken.has(s.id) && !kept.has(s.id));
    if (!seed) break;
    // Whether or not it works out, do not begin here again
    stars.push(...stars.splice(stars.indexOf(seed), 1));
    dead.push(...dead.splice(dead.indexOf(seed), 1));
    const land = grow(seed, kind === 'Guardians' ? Math.min(sizeOf(), Math.ceil(usual * 0.7)) : sizeOf());
    if (land.length >= 3) {
      add(kind, nameFor(rng, kind, names, kind === 'Guardians' ? deepTime.precursor.name : undefined), land, seed.id);
      if (kind === 'Guardians') guardians--;
    } else land.forEach((id) => taken.delete(id));
  }
  return wilds;
}

const isDead = (s: StarSystem) => s.spectralClass === 'Neutron' || s.spectralClass === 'BlackHole';

// ---------------------------------------------------------------- during history

const FIRST_PIRATES = 250;

/** Brings `ctx.wild` up to date with who holds what. */
function markWilds(ctx: HistoryContext, year: number) {
  for (const w of ctx.wilds) {
    if (w.endYear !== null) continue;
    for (const id of w.systemIds) if (w.until[id] === undefined && ctx.systemById.get(id)?.empireId) w.until[id] = year;
    if (w.systemIds.every((id) => w.until[id] !== undefined)) w.endYear = year;
  }
  ctx.wild = standing(ctx.wilds, year);
}

export function stepWilds(ctx: HistoryContext, actions: EpochActions, year: number) {
  const share = wildShare(ctx.config);
  if (share === 0) return;
  const { wildRng: rng } = ctx;
  markWilds(ctx, year);
  const total = ctx.systems.length;
  const goal = Math.max(1, share * total);
  const wildNow = () => ctx.wild.size;

  for (const emp of ctx.empires) delete emp.raided;
  if (year > 0) {
    for (const w of rng.shuffle(ctx.wilds.filter((x) => x.endYear === null))) {
      const land = w.systemIds.filter((id) => ctx.wild.get(id) === w);
      const near = bordering(ctx, land);
      if (near.size === 0) continue;
      if (w.kind === 'Pirates') raid(ctx, w, near, land.length, year);

      // The wild takes land back where there is less of it than there should be
      const hunger = Math.max(0, Math.min(1, (goal * 1.12 - wildNow()) / (goal * 0.25)));
      const bold = w.kind === 'Creatures' || w.kind === 'Pirates' ? 0.05 : 0.02;
      if (rng.chance(Math.min(0.6, hunger * (0.24 + bold))) && overrun(ctx, actions, w, near, year)) continue;

      const room = Math.floor(wildNow() - goal * 0.9);
      if (room >= 1) expedition(ctx, actions, w, land, near, room, year);
    }
    if (year >= FIRST_PIRATES) foundHaven(ctx, year);
    if (wildNow() < goal * 0.95) returnToWild(ctx, Math.ceil(goal - wildNow()), year);
  }
  markWilds(ctx, year);
}

/** Nations beside a region, with the wild stars each could enter and the worlds each has at risk. */
function bordering(ctx: HistoryContext, land: string[]) {
  const near = new Map<string, { ways: Set<string>; held: Set<string> }>();
  for (const id of land) {
    for (const n of ctx.adj.get(id) ?? []) {
      const owner = ctx.systemById.get(n)?.empireId;
      if (!owner || !isNation(ctx.empireById.get(owner)!)) continue;
      const e = near.get(owner) ?? { ways: new Set(), held: new Set() };
      e.ways.add(id);
      e.held.add(n);
      near.set(owner, e);
    }
  }
  return near;
}
type Border = ReturnType<typeof bordering>;

/** Spreads from `start` over stars that pass `ok`, nearest first. */
function patch(ctx: HistoryContext, start: string[], size: number, ok: (id: string) => boolean): string[] {
  const out = start.filter(ok).slice(0, size);
  for (let i = 0; i < out.length; i++) {
    for (const n of ctx.adj.get(out[i]) ?? []) if (out.length < size && !out.includes(n) && ok(n)) out.push(n);
  }
  return out;
}

function expedition(ctx: HistoryContext, actions: EpochActions, w: WildRegion, land: string[], near: Border, room: number, year: number) {
  const { wildRng: rng } = ctx;
  if (!rng.chance(0.13)) return;
  const able = [...near.keys()].map((id) => ctx.empireById.get(id)!).filter((e) => e.techLevel >= w.difficulty - 7);
  if (able.length === 0) return;
  const emp = able.sort((a, b) => b.techLevel - a.techLevel || a.id.localeCompare(b.id))[0];
  const seat = ctx.systemById.get(w.lairSystemId) ?? ctx.systemById.get(land[0])!;
  const place = { systemId: seat.id, empireId: emp.id, quadrantId: seat.quadrantId };
  const name = w.name.replace(/^The /, 'the ');

  const backer = backerNear(ctx, emp.id, near.get(emp.id)!.ways);
  if (!rng.chance(Math.max(0.08, Math.min(0.85, 0.35 + (backer ? 0.06 : 0) + (emp.techLevel - w.difficulty) * 0.05 + techEffects(emp).frontier)))) {
    w.lostExpeditions++;
    if (w.kind !== 'Nebula') emp.fleetPower = Math.round(emp.fleetPower * 0.94);
    const causes = whyExpedition(ctx, emp, w, year, false, backer?.name);
    const id = pushEvent(ctx, year, 'wilds', `Expedition Lost in ${name}`, lossStory(ctx, w, emp, name), { ...place, causes });
    ctx.events[ctx.events.length - 1].description += wentInto(ctx, emp, w, id, year, false) + shipInto(ctx, emp, w, id, year, false) + (backer ? ` ${backer.name} had paid for half of it.` : '');
    if (backer) venture(backer, year, `Lost its stake in an expedition to ${name}`, false, id);
    return;
  }

  const ways = [...near.get(emp.id)!.ways];
  const fought = w.kind === 'Creatures' || w.kind === 'Guardians' || w.kind === 'Pirates';
  const won = land.length <= room;
  const size = Math.min(room, fought ? (won ? land.length : Math.max(2, Math.ceil(land.length / 2))) : rng.int(2, 5));
  // A region with one star left is no region
  const opened = fought && won ? land : patch(ctx, ways, land.length - size <= 1 && won ? land.length : size, (id) => ctx.wild.get(id) === w);
  for (const id of opened) {
    w.until[id] = year;
    ctx.wild.delete(id);
  }
  const done = opened.length === land.length;
  if (done) w.endYear = year;
  if (w.kind === 'Guardians') emp.techLevel++;
  if (w.kind === 'Creatures') addUnrest(emp, -6);
  if (fought) actions.markBattle(seat.id);
  const title =
    !done ? (fought ? `${w.name} Driven Back` : `${emp.name} Enters ${name}`)
    : w.kind === 'Creatures' ? `Last Hunt in ${name}`
    : w.kind === 'Guardians' ? `Fall of ${name}`
    : w.kind === 'Pirates' ? `Storming of ${name}`
    : w.kind === 'Nebula' ? `${w.name} Charted`
    : `${w.name} Opened`;
  const id = pushEvent(ctx, year, 'wilds', title, winStory(ctx, w, emp, opened.length, done), { ...place, causes: whyExpedition(ctx, emp, w, year, true, backer?.name) });
  ctx.events[ctx.events.length - 1].description += wentInto(ctx, emp, w, id, year, true) + shipInto(ctx, emp, w, id, year, true) + (backer ? ` ${backer.name} had paid for the ships, and sent surveyors in behind them.` : '');
  if (backer) venture(backer, year, `Paid for the expedition to ${name}, and got the first claims`, true, id);
  // Asteroid forts and old machines have to be cleared deck by deck
  if (w.kind === 'Pirates' || w.kind === 'Guardians') {
    const storm = ctx.armies.filter((a) => a.empireId === emp.id && a.kind !== 'guard').sort((a, b) => Number(b.kind === 'assault') - Number(a.kind === 'assault') || b.skill - a.skill)[0];
    if (storm) {
      mournTroops(ctx, emp, bleed([storm], 0.12));
      storm.skill = Math.min(1, storm.skill + 0.08);
      honor(storm, year, `${done ? 'Stormed' : 'Broke into'} ${w.name.replace(/^The /, 'the ')}`, true, id);
      ctx.events[ctx.events.length - 1].description += ` The ${storm.name} did the boarding.`;
    }
  }
}

function lossStory(ctx: HistoryContext, w: WildRegion, emp: Empire, name: string): string {
  return ctx.phrases.pick(`wild-loss-${w.kind}`, {
    Nebula: [
      `${emp.name} dispatched a survey flotilla into ${name}. A single derelict hull drifted out on the far side twelve years later with depleted life support and wiped flight recorders.`,
      `Navigation buoys laid by ${emp.name} inside ${name} drifted off-vector within a season due to shear currents. Three follow-on freighters missed their jump windows and were listed as lost.`,
      `Survey vessels from ${emp.name} attempted to chart ${w.dweller} inside ${name} until telemetry failed across the formation.`,
    ],
    'Dead Zone': [
      `Radiation baffling on the ${emp.name} pioneer convoy failed after six days inside ${name}, forcing an emergency abort with heavy crew casualties.`,
      `${emp.name} established a shielded outpost inside ${name} beneath the glare of ${w.dweller}. A follow-on supply tender found the habitat depressurized and the crew dead from acute dosing.`,
      `Heavy-plated survey hulls from ${emp.name} suffered cascading reactor and shielding failures near ${w.dweller}, costing the expedition three vessels and their crews.`,
    ],
    Creatures: [
      `A hunter-killer squadron from ${emp.name} entered ${name} to clear ${w.dweller}. Only damaged escape pods and sheared hull plating drifted back across the jump boundary.`,
      `${emp.name} lost a patrol squadron inside ${name}. Recovered flight recorders captured fourteen seconds of hull-breach alarms and proximity contacts with ${w.dweller}.`,
      `Escort captains from ${emp.name} tracked ${w.dweller} deep into ${name} before being bracketed and destroyed in an ambush along a narrow hyperlane.`,
    ],
    Guardians: [
      `A reconnaissance task force from ${emp.name} crossed the perimeter of ${name} and engaged ${w.dweller}; the formation was destroyed within four minutes.`,
      `Every vessel in the ${emp.name} survey group received a repeating narrow-band warning upon entering ${name} before automated defensive fire broke the formation.`,
      `${emp.name} transmitted diplomatic beacons, standoff probes, and finally a cruiser wing into ${name}. All were destroyed at maximum weapons range.`,
    ],
    Pirates: [
      `${emp.name} sent a punitive flotilla into ${name}. Raiders ambushed the lead cruisers at a jump choke point and forced the survivors to withdraw.`,
      `A fleet dispatched by ${emp.name} against ${name} found the forward anchorages evacuated while raider squadrons struck its unguarded fuel depots in the rear.`,
      `Raiding squadrons of ${w.dweller} from ${name} crippled a task force from ${emp.name} and ransomed its captured flag officer back to the admiralty.`,
    ],
  }[w.kind]);
}

function winStory(ctx: HistoryContext, w: WildRegion, emp: Empire, opened: number, done: boolean): string {
  const n = plural(opened, 'system');
  const name = w.name.replace(/^The /, 'the ');
  const age = w.sinceYear > 0 ? ` It had stood for ${(w.endYear ?? w.sinceYear) - w.sinceYear} years.` : '';
  if (!done) {
    return ctx.phrases.pick(`wild-part-${w.kind}`, {
      Nebula: [
        `Survey pilots from ${emp.name} anchored a chain of jump beacons along the rim of ${name}, opening ${n} to scheduled freight transit.`,
        `${emp.name} issued verified navigation charts for ${n} on the outer edge of ${name}, leaving the dense interior restricted.`,
        `Decades of methodical probe runs gave ${emp.name} a stable corridor into ${name}, opening ${n} to colonization.`,
      ],
      'Dead Zone': [
        `Improved radiation shielding allowed mining crews from ${emp.name} to operate on the margin of ${name}, opening ${n} to subsurface settlements.`,
        `${emp.name} mapped calmer orbital windows around ${w.dweller} and secured ${n} inside ${name}.`,
        `High-grade ore yields along the border of ${name} justified the heavy shielding costs, and ${emp.name} opened ${n} to licensed extraction.`,
      ],
      Creatures: [
        `Escort squadrons from ${emp.name} drove the ${w.dweller} out of ${n}, pushing their hunting range deeper into ${name}.`,
        `${emp.name} fielded acoustic deterrents against the ${w.dweller}, securing ${n} on the outer margin of ${name}.`,
      ],
      Guardians: [
        `Heavy cruisers from ${emp.name} disabled the outer defense platforms of ${name}, opening ${n} and recovering intact precursor components for naval research.`,
        `Following a sustained electronic-warfare push, the outer perimeter of ${name} went offline, letting ${emp.name} secure ${n}.`,
      ],
      Pirates: [
        `Strike squadrons from ${emp.name} destroyed the outer repair docks of ${name} and reclaimed ${n}, driving raider crews deeper into the sector.`,
        `Patrol fleets from ${emp.name} cleared ${w.dweller} from ${n}, though merchant convoys continued to travel under armed escort.`,
      ],
    }[w.kind]);
  }
  return ctx.phrases.pick(`wild-win-${w.kind}`, {
    Nebula: [
      `Surveyors from ${emp.name} finished charting the final pockets of ${name}, opening ${n} to standard commercial transit.`,
      `${emp.name} completed a continuous beacon corridor across ${name}, integrating the final ${n} into the regular hyperlane network.`,
    ],
    'Dead Zone': [
      `Engineers from ${emp.name} established shielded dome colonies across the final ${n} of ${name}, bringing the region under normal administration.`,
      `With hardened shielding now routine against ${w.dweller}, ${emp.name} annexed the remaining ${n} of ${name} for full-scale mining.`,
    ],
    Creatures: [
      `Naval hunter groups from ${emp.name} eliminated the last breeding pods of ${w.dweller} in ${name}, opening ${n} to civilian traffic.`,
      `${emp.name} cleared the remaining ${w.dweller} from ${name} after a costly multi-year campaign, securing ${n} for settlement.`,
      `Following the final sweep of ${name}, ${emp.name} declared the lanes clear of ${w.dweller} and opened ${n} to colony charters.`,
    ],
    Guardians: [
      `Combined fleets of ${emp.name} neutralized ${w.dweller} and breached the core installations of ${name}, capturing precursor systems that advanced imperial engineering.`,
      `Cryptanalysts attached to ${emp.name}'s expedition transmitted a valid stand-down code to the defenses of ${name}, securing intact precursor vaults without further hull losses.`,
    ],
    Pirates: [
      `Naval assault wings from ${emp.name} stormed the main anchorages of ${name}, dismantling the ${w.dweller} fleets and placing the ports under martial law.${age}`,
      `Using intelligence from a turned navigator, ${emp.name} raided ${name} in a single coordinated strike and returned ${n} to imperial jurisdiction.${age}`,
    ],
  }[w.kind]);
}

/** Pirates cost their neighbors output, and grow bolder every year nobody stops them. */
function raid(ctx: HistoryContext, w: WildRegion, near: Border, size: number, year: number) {
  const { wildRng: rng } = ctx;
  w.difficulty = Math.round((w.difficulty + 0.35) * 100) / 100;
  for (const id of near.keys()) {
    const emp = ctx.empireById.get(id)!;
    const land = ctx.empireSystems.get(id)!.size;
    emp.raided = Math.round(Math.min(0.15, (emp.raided ?? 0) + ((0.015 * size * menace(ctx, w)) / Math.sqrt(Math.max(1, land / 8))) * (1 - Math.min(0.6, techEffects(emp).warding))) * 1000) / 1000;
    if (rng.chance(0.3)) addUnrest(emp, 1.5, 'Raiders in the shipping lanes');
  }
  if (!rng.chance(0.045)) return;
  const emp = ctx.empireById.get(rng.pick([...near.keys()]))!;
  const at = ctx.systemById.get(rng.pick([...near.get(emp.id)!.held]))!;
  const name = w.name.replace(/^The /, 'the ');
  const event = pushEvent(ctx, year, 'wilds', `Raid on ${at.name}`, ctx.phrases.pick('raid', [
    `Raiders from ${name} overran orbital depots at ${at.name} and made off with bulk alloy stores, forcing ${emp.name} to double convoy escorts and raise freight insurance rates.`,
    `Three ore carriers departing ${at.name} were hijacked in transit and diverted to ${name}, triggering immediate insurance defaults across ${emp.name}.`,
    `Armed hulls of the ${w.dweller} from ${name} blockaded ${at.name} for six days, stripping fuel reserves and cargo bays before ${emp.name}'s relief squadron arrived.`,
    `Independent shippers at ${at.name} began paying transit tribute directly to ${name} after patrol cuts left ${emp.name} unable to guarantee lane security.`,
    `Raiders from ${name} captured a provincial administrator at ${at.name} and extorted classified convoy schedules from ${emp.name} as ransom.`,
  ]), { systemId: at.id, empireId: emp.id, quadrantId: at.quadrantId, causes: whyWild(ctx, w, year) });
  ctx.events[ctx.events.length - 1].description += takePrize(ctx, w, emp, at.id, event, year);
}

/** A frontier colony fails, and its star goes back to the wild. */
function overrun(ctx: HistoryContext, actions: EpochActions, w: WildRegion, near: Border, year: number): boolean {
  const { wildRng: rng } = ctx;
  const people = (s: StarSystem) => s.planets.reduce((n, p) => n + p.populationBillions, 0);
  // Traffic on the lanes that lead off the map keeps those stars open
  const gates = new Set(ctx.map.gateways?.map((g) => g.systemId));
  const options = [...near].flatMap(([id, { held }]) =>
    (ctx.empireSystems.get(id)?.size ?? 0) < 6 ? [] : [...held].map((h) => ctx.systemById.get(h)!).filter((s) =>
      !s.isCapital && !gates.has(s.id) && s.id !== ctx.empireById.get(id)!.capitalSystemId && !s.planets.some((p) => p.isHomeworld || (p.colonyEmpireId && p.colonyEmpireId !== id)) &&
      s.stations.every((st) => !st.empireId || st.empireId === id) && people(s) < 9)
  ).sort((a, b) => people(a) - people(b) || a.id.localeCompare(b.id));
  if (options.length === 0) return false;
  const s = options[0];
  const emp = ctx.empireById.get(s.empireId!)!;
  const settled = people(s) > 0;
  const world = [...s.planets].sort((a, b) => b.populationBillions - a.populationBillions)[0];
  const dead = abandon(ctx, actions, emp, s);
  if (!w.systemIds.includes(s.id)) w.systemIds.push(s.id);
  delete w.until[s.id];
  ctx.wild.set(s.id, w);
  if (settled) addUnrest(emp, 2, 'Colonies lost to the wild');
  // Not every failed outpost gets a line in the history books
  if (!rng.chance(settled ? 0.7 : 0.25)) return true;
  const name = w.name.replace(/^The /, 'the ');
  const lost = dead >= 0.5 ? ` ${dead >= 1 ? 'About ' : ''}${deathToll(dead).replace(/^h/, 'H')} people died there.` : '';
  pushEvent(ctx, year, 'wilds', settled ? `The Lost Colony of ${world.name}` : `${s.name} Goes Dark`, ctx.phrases.pick(`wild-lost-${w.kind}`, {
    Nebula: [
      `${name.replace(/^t/, 'T')} shifted along a periodic density front, enveloping ${s.name} in blind gas; ${emp.name} evacuated surviving crews as beacon locks failed.`,
      `Repeated jump miscalculations cut ${s.name} off from scheduled freighters. ${emp.name} evacuated the remaining staff and struck the system from commercial charts.`,
      `Dense dust fronts from ${name} severed long-range telemetry to ${s.name}, forcing ${emp.name} to abandon its stations there.`,
    ],
    'Dead Zone': [
      `A severe radiation flare out of ${name} overwhelmed surface shielding at ${s.name}, forcing ${emp.name} to evacuate survivors and write off the system.`,
      `Rising radiation sickness across ${s.name} forced ${emp.name} to admit the hazard perimeter of ${name} was expanding, prompting a full withdrawal.`,
      `${emp.name} closed its mines in ${s.name} when shielding maintenance exceeded ore revenues, leaving the system to ${name}.`,
    ],
    Creatures: [
      `Migrating ${w.dweller} pushed out of ${name} into ${s.name}, destroying orbital depots and forcing ${emp.name} to abandon the system between supply runs.`,
      `After generations on the edge of ${name}, ${s.name} suffered repeated attacks on its freight lanes by ${w.dweller}, and ${emp.name} withdrew its remaining garrisons.`,
      `Relief ships from ${emp.name} reached ${s.name} to find orbital docks shredded, distress beacons dead, and ${w.dweller} swarming the inner system.`,
    ],
    Guardians: [
      `Automated patrols from ${name} broadcast a twenty-four-hour evacuation ultimatum over ${s.name} before opening fire on ${emp.name}'s stations.`,
      `Defense grids inside ${name} expanded their interdiction radius by one jump, destroying orbital relays in ${s.name} and forcing ${emp.name} to pull back.`,
    ],
    Pirates: [
      `The ${w.dweller} of ${name} occupied the orbital docks of ${s.name} and expelled imperial tax officials, forcing ${emp.name} to write off the frontier system.`,
      `After years of neglect and heavy levies, local syndicates in ${s.name} ousted ${emp.name}'s governor and opened the docks to ${name}.`,
    ],
  }[w.kind]) + lost, { systemId: s.id, empireId: emp.id, quadrantId: s.quadrantId, causes: [...whyWild(ctx, w, year), { text: 'A small colony at the edge of settled space' }] });
  return true;
}

/** Empties a system. Whoever cannot get away in time is counted among the dead. */
function abandon(ctx: HistoryContext, actions: EpochActions, emp: Empire, s: StarSystem): number {
  const haven = worldsOf(ctx, emp).filter((p) => !s.planets.includes(p)).sort((a, b) => b.populationBillions - a.populationBillions)[0];
  let dead = 0;
  for (const p of s.planets) {
    if (p.colonyEmpireId !== emp.id) continue;
    if (haven) for (let i = 0; i < 4; i++) movePeople(p, haven, p.populationBillions);
    dead += killPeople(p, p.populationBillions, 'hardship');
    p.colonyEmpireId = null;
    p.populationBillions = 0;
    p.biosphere = p.habitability >= 40 ? 'Complex' : 'None';
    p.techAge = 'None';
    p.demographics = undefined;
    p.society = undefined;
    p.settledYear = undefined;
    p.faithId = null;
  }
  s.stations = [];
  s.empireId = null;
  s.isCapital = false;
  actions.syncSystem(s);
  return dead;
}

/** Outlaws gather in a corner of wild space close to somebody's trade. */
function foundHaven(ctx: HistoryContext, year: number) {
  const { wildRng: rng } = ctx;
  const open = ctx.wilds.filter((w) => w.kind === 'Pirates' && w.endYear === null).length;
  // Where nobody keeps order, there is always somebody with a ship and nothing to lose
  const nations = ctx.empires.filter((e) => isNation(e) && e.laws), lawless = nations.reduce((n, e) => n + e.laws!.crime, 0) / Math.max(1, nations.length);
  if (open >= Math.max(1, Math.round(ctx.systems.length / 180)) || !rng.chance(0.045 + lawless * 0.18)) return;
  const hosts = ctx.wilds.filter((w) => w.endYear === null && (w.kind === 'Nebula' || w.kind === 'Dead Zone'));
  for (const host of rng.shuffle(hosts)) {
    const land = host.systemIds.filter((id) => ctx.wild.get(id) === host);
    const near = bordering(ctx, land);
    if (land.length < 6 || near.size === 0) continue;
    const seed = rng.pick([...new Set([...near.values()].flatMap((n) => [...n.ways]))]);
    const taken = patch(ctx, [seed], rng.int(3, Math.max(3, Math.min(5, Math.floor(land.length / 2)))), (id) => ctx.wild.get(id) === host);
    if (taken.length < 3) continue;
    for (const id of taken) host.until[id] = year;
    const w = settle(ctx, 'Pirates', taken, year);
    const at = ctx.systemById.get(seed)!;
    const victim = ctx.empireById.get([...near.keys()][0])!;
    const inside = host.name.replace(/^The /, 'the ');
    pushEvent(ctx, year, 'wilds', `${w.name} Is Founded`, ctx.phrases.pick('haven', [
      `A syndicate of ${w.dweller} charted a hidden approach into ${inside}, establishing repair slips, black-market depots, and defense batteries at ${at.name} within a decade.`,
      `After years of unexplained freighter losses by ${victim.name} near ${inside}, reconnaissance confirmed that ${w.dweller} had fortified ${at.name} as a permanent raiding base.`,
      `Sensor interference inside ${inside} shielded ${at.name} from patrol sweeps, allowing ${w.dweller} to turn the system into an armed sanctuary.`,
    ]), { systemId: seed, empireId: victim.id, quadrantId: at.quadrantId, causes: [{ text: `${host.name}, where patrols could not follow` }, { text: `Rich convoys passing through ${victim.name}` }, ...((victim.laws?.crime ?? 0) > 0.3 ? [{ text: `Crews who had learned the trade in the ports of ${shortNationName(victim.name)}` }] : [])] });
    return;
  }
}

function settle(ctx: HistoryContext, kind: Exclude<WildKind, 'Nebula'>, land: string[], year: number): WildRegion {
  const { wildRng: rng } = ctx;
  const w: WildRegion = {
    id: `wild-${ctx.wilds.length}`, kind, name: nameFor(rng, kind, new Set(ctx.wilds.map((x) => x.name))), dweller: rng.pick(DWELLERS[kind]),
    lairSystemId: land[0], systemIds: land, until: {}, sinceYear: year, endYear: null, lostExpeditions: 0,
    // Newcomers are a match for the nations of their day
    difficulty: Math.max(rng.int(...DIFFICULTY[kind]), Math.max(0, ...ctx.empires.filter(isNation).map((e) => e.techLevel)) - rng.int(2, 8)),
  };
  ctx.wilds.push(w);
  for (const id of land) ctx.wild.set(id, w);
  return w;
}

/** Stars that lost their nation and were never claimed again go wild for good. */
function returnToWild(ctx: HistoryContext, missing: number, year: number) {
  const { wildRng: rng } = ctx;
  if (!rng.chance(0.5)) return;
  const forsaken = (id: string) => {
    const s = ctx.systemById.get(id)!;
    return s.empireId === null && s.discoveredYear !== null && !ctx.wild.has(id) && !s.planets.some((p) => p.biosphere === 'Sapient' || p.biosphere === 'PreFTL');
  };
  const start = rng.shuffle(ctx.systems.filter((s) => forsaken(s.id)))[0];
  if (!start) return;
  const land = patch(ctx, [start.id], Math.min(9, Math.max(3, missing)), forsaken);
  if (land.length < 3) return;
  const w = settle(ctx, rng.pick(['Creatures', 'Pirates', 'Dead Zone'] as const), land, year);
  pushEvent(ctx, year, 'wilds', `${w.name} Reclaimed by the Wild`.replace(/^The .* Reclaimed/, `${start.name} Reclaimed`), ctx.phrases.pick('rewild', [
    `No state resettled ${start.name} or the ${plural(land.length - 1, 'system')} around it after the collapse. Over the decades, ${w.dweller} moved into the abandoned space; charts now mark the zone as ${w.name.replace(/^The /, 'the ')}.`,
    `Old navigation directories still listed depots around ${start.name}, but survey ships found only ${w.dweller} and designated the region ${w.name}.`,
  ]), {
    systemId: start.id, quadrantId: start.quadrantId,
    causes: [given('Its last owners were gone', latest(ctx, year, 800, (e) => land.includes(e.systemId ?? '') && ['catastrophe', 'crisis', 'war', 'wilds'].includes(e.category)))],
  });
}
