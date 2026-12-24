import type { DeepTime, Empire, GalaxyData, HistorySnapshot, Nebula, Species, StarSystem, WildKind, WildRegion } from '../types/galaxy';
import { addUnrest, isNation, pushEvent, type EpochActions, type HistoryContext } from './context';
import { deathToll, plural } from './narrative';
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
    about: 'Thick gas blinds sensors here, and ships feel their way through at half speed.',
    barrier: 'Has to be charted before anyone can settle', reward: 'Worlds rich in energy',
  },
  'Dead Zone': {
    label: 'Dead zone', color: '#d8bd57', danger: 3,
    about: 'Radiation strips the crew from any ship that lingers.',
    barrier: 'Needs heavy shielding to settle', reward: 'Ore forged in dying stars',
  },
  Creatures: {
    label: 'Creature nests', color: '#4fcf9f', danger: 4,
    about: 'Something large lives between these stars, and it hunts.',
    barrier: 'Must be hunted down first', reward: 'A triumph that quiets unrest at home',
  },
  Guardians: {
    label: 'Precursor guardians', color: '#79c8f2', danger: 4.5,
    about: 'Machines left by a vanished people still defend what their makers left behind.',
    barrier: 'The guardians must be defeated', reward: 'Precursor technology',
  },
  Pirates: {
    label: 'Pirate haven', color: '#f0805f', danger: 3.5,
    about: 'Outlaws rule here and live off the trade of their neighbors. Left alone, they grow stronger.',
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
export function markWilds(ctx: HistoryContext, year: number) {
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

  if (!rng.chance(Math.max(0.08, Math.min(0.85, 0.35 + (emp.techLevel - w.difficulty) * 0.05 + techEffects(emp).frontier)))) {
    w.lostExpeditions++;
    if (w.kind !== 'Nebula') emp.fleetPower = Math.round(emp.fleetPower * 0.94);
    pushEvent(ctx, year, 'wilds', `Expedition Lost in ${name}`, lossStory(ctx, w, emp, name), place);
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
  pushEvent(ctx, year, 'wilds', title, winStory(ctx, w, emp, opened.length, done), place);
}

function lossStory(ctx: HistoryContext, w: WildRegion, emp: Empire, name: string): string {
  return ctx.phrases.pick(`wild-loss-${w.kind}`, {
    Nebula: [
      `${emp.name} sent survey ships into ${name}. One came out, on the far side, forty years later, with nobody aboard.`,
      `The beacons ${emp.name} laid in ${name} drifted out of place within a season. The ships that trusted them were not found.`,
      `Surveyors from ${emp.name} mapped ${w.dweller} in ${name} until their instruments went dark, one after another.`,
    ],
    'Dead Zone': [
      `The shields of the ${emp.name} pioneers held for nine days in ${name}. They had packed for ten years.`,
      `${emp.name} built a settlement in ${name}, in the glare of ${w.dweller}. The supply ship found the lights on and nobody left to turn them off.`,
      `Engineers of ${emp.name} swore their new plating could stand ${w.dweller}. Their names are on a wall now.`,
    ],
    Creatures: [
      `A hunting fleet from ${emp.name} went into ${name} after ${w.dweller}. What came back was wreckage, chewed.`,
      `${emp.name} lost a squadron in ${name}. The last recording is eleven seconds long, and most of it is ${w.dweller}.`,
      `Captains from ${emp.name} thought they were tracking ${w.dweller} through ${name}. It was the other way around.`,
    ],
    Guardians: [
      `${emp.name} crossed the line into ${name}. It met ${w.dweller}, and the battle lasted four minutes.`,
      `Every transmitter in the ${emp.name} fleet repeated one word as it entered ${name}. Scholars later translated it as "enough".`,
      `${emp.name} offered ${name} gifts, then threats, then a fleet. All three were returned as dust.`,
    ],
    Pirates: [
      `${emp.name} sent warships to clear ${name}. Half were ambushed, and the other half changed sides.`,
      `The fleet ${emp.name} sent against ${name} found every base empty, and its own supply depots burning on the way home.`,
      `An admiral of ${emp.name} was ransomed back by the ${w.dweller} of ${name}, without the fleet.`,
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
        `Pilots from ${emp.name} strung beacons through the edge of ${name}, and ${n} could be reached safely for the first time.`,
        `${emp.name} published charts of ${n} in ${name}. The rest of the page was left blank.`,
        `A century of patient surveying gave ${emp.name} a way through part of ${name}. ${n} opened to settlers.`,
      ],
      'Dead Zone': [
        `New shielding let crews from ${emp.name} work at the edge of ${name}. ${n} opened to settlers who did not mind living underground.`,
        `${emp.name} waited out the worst of ${w.dweller} and moved into ${n} of ${name}.`,
        `The ore in ${name} finally outweighed the funerals. ${emp.name} declared ${n} fit to settle.`,
      ],
      Creatures: [
        `Hunters from ${emp.name} drove the ${w.dweller} out of ${n}. They withdrew into ${name}, and waited.`,
        `${emp.name} learned what the ${w.dweller} were afraid of, and carried it into ${n} of ${name}.`,
      ],
      Guardians: [
        `${emp.name} silenced the outer line of ${name}. ${n} opened up, and the engineers went home with crates they would not discuss.`,
        `Part of ${name} stopped firing in mid-battle. ${emp.name} took ${n} and did not ask why.`,
      ],
      Pirates: [
        `${emp.name} burned the outer docks of ${name} and took back ${n}. The captains moved deeper in.`,
        `Patrols from ${emp.name} pushed the ${w.dweller} out of ${n}. Convoys still took the long way around.`,
      ],
    }[w.kind]);
  }
  return ctx.phrases.pick(`wild-win-${w.kind}`, {
    Nebula: [
      `The last blank space in ${name} was filled in by a survey crew from ${emp.name}. ${n} opened to settlers, and pilots complained that the fun was over.`,
      `${emp.name} lit a chain of beacons from one side of ${name} to the other. Children there grow up under a sky with no black in it.`,
    ],
    'Dead Zone': [
      `${emp.name} moved into the last ${n} of ${name}. The first thing the settlers built was a roof.`,
      `What was left of ${w.dweller} had faded enough by now. ${emp.name} took ${n}, and ${name} became an ordinary address.`,
    ],
    Creatures: [
      `The last of the ${w.dweller} died under the guns of ${emp.name}. ${n} opened to settlers. Some of the hunters asked to be buried there.`,
      `${emp.name} finished the ${w.dweller} of ${name}. A museum has one, and visitors never believe the scale.`,
      `When the guns stopped, ${name} was quiet for the first time in a million years. ${emp.name} claimed the right to ${n}.`,
    ],
    Guardians: [
      `${emp.name} broke ${w.dweller} and walked into ${name}. What the engineers found there put them a generation ahead of everyone else.`,
      `The guardians of ${name} asked ${emp.name} a question, and this time someone knew the answer. They powered down, and left the doors open.`,
    ],
    Pirates: [
      `Fleets of ${emp.name} stormed ${name}. The ${w.dweller} were offered a pardon or a trial, and most of them became customs officers.${age}`,
      `${emp.name} took ${name} in one night, guided by a pilot with a grudge. ${n} returned to the law.${age}`,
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
    emp.raided = Math.round(Math.min(0.15, (emp.raided ?? 0) + ((0.015 * size) / Math.sqrt(Math.max(1, land / 8))) * (1 - Math.min(0.6, techEffects(emp).warding))) * 1000) / 1000;
    if (rng.chance(0.3)) addUnrest(emp, 1.5);
  }
  if (!rng.chance(0.045)) return;
  const emp = ctx.empireById.get(rng.pick([...near.keys()]))!;
  const at = ctx.systemById.get(rng.pick([...near.get(emp.id)!.held]))!;
  const name = w.name.replace(/^The /, 'the ');
  pushEvent(ctx, year, 'wilds', `Raid on ${at.name}`, ctx.phrases.pick('raid', [
    `Raiders from ${name} emptied the warehouses of ${at.name} in an afternoon. ${emp.name} doubled the convoy escorts, and the price of everything they carried.`,
    `Three ore freighters left ${at.name} and arrived in ${name}. ${emp.name} heard about it from the insurers.`,
    `The ${w.dweller} of ${name} took ${at.name} for nine days, held a festival, and left before the fleet of ${emp.name} arrived.`,
    `Merchants of ${at.name} began paying ${name} for protection. It cost less than the taxes of ${emp.name}, and worked better.`,
    `A governor of ${emp.name} was kidnapped from ${at.name}. The ransom was a list of convoy routes.`,
  ]), { systemId: at.id, empireId: emp.id, quadrantId: at.quadrantId });
}

/** A frontier colony fails, and its star goes back to the wild. */
function overrun(ctx: HistoryContext, actions: EpochActions, w: WildRegion, near: Border, year: number): boolean {
  const { wildRng: rng } = ctx;
  const people = (s: StarSystem) => s.planets.reduce((n, p) => n + p.populationBillions, 0);
  const options = [...near].flatMap(([id, { held }]) =>
    (ctx.empireSystems.get(id)?.size ?? 0) < 6 ? [] : [...held].map((h) => ctx.systemById.get(h)!).filter((s) =>
      !s.isCapital && s.id !== ctx.empireById.get(id)!.capitalSystemId && !s.planets.some((p) => p.isHomeworld || (p.colonyEmpireId && p.colonyEmpireId !== id)) &&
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
  if (settled) addUnrest(emp, 2);
  // Not every failed outpost gets a line in the history books
  if (!rng.chance(settled ? 0.7 : 0.25)) return true;
  const name = w.name.replace(/^The /, 'the ');
  const lost = dead >= 0.5 ? ` ${dead >= 1 ? 'About ' : ''}${deathToll(dead).replace(/^h/, 'H')} people died there.` : '';
  pushEvent(ctx, year, 'wilds', settled ? `The Lost Colony of ${world.name}` : `${s.name} Goes Dark`, ctx.phrases.pick(`wild-lost-${w.kind}`, {
    Nebula: [
      `${name.replace(/^t/, 'T')} spread, as it does every few thousand years, and swallowed ${s.name}. ${emp.name} evacuated whom it could find.`,
      `Ships bound for ${s.name} began arriving elsewhere. ${emp.name} struck it from the charts.`,
      `The last message from ${s.name} said the stars were going out one by one. They were not. It was the gas.`,
    ],
    'Dead Zone': [
      `A flare from ${name} reached ${s.name} at midday. ${emp.name} never sent anyone back.`,
      `Children in ${s.name} were falling ill for a decade before ${emp.name} admitted that ${name} was growing.`,
      `${emp.name} abandoned ${s.name} when the shields cost more than the ore. ${w.name} took it back.`,
    ],
    Creatures: [
      `The ${w.dweller} came out of ${name} to feed. ${emp.name} lost ${s.name} between two supply runs.`,
      `${s.name} had stood beside ${name} for generations. Then something found that it was warm. ${emp.name} did not resettle it.`,
      `Ships from ${emp.name} reached ${s.name} to find the towns intact, the tables set, and the sky full of ${w.dweller}.`,
    ],
    Guardians: [
      `The guardians of ${name} gave ${s.name} a day to leave. ${emp.name} used most of it arguing.`,
      `Something in ${name} woke, moved its border one star outward, and went back to sleep. ${emp.name} lost ${s.name}.`,
    ],
    Pirates: [
      `The ${w.dweller} of ${name} came to ${s.name} to raid and stayed to govern. ${emp.name} wrote it off.`,
      `${s.name} threw out its governor and joined ${name}. ${emp.name} called it piracy, and the locals called it lower taxes.`,
    ],
  }[w.kind]) + lost, { systemId: s.id, empireId: emp.id, quadrantId: s.quadrantId });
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
  if (open >= Math.max(1, Math.round(ctx.systems.length / 180)) || !rng.chance(0.09)) return;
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
      `A band of ${w.dweller} found a way into ${inside} and did not share it. Within a decade ${at.name} had docks, a market, and a gallows.`,
      `Convoys of ${victim.name} had been vanishing near ${inside} for years. The ${w.dweller} behind it now flew a flag over ${at.name}.`,
      `Nobody could follow a ship into ${inside}, which suited the ${w.dweller} of ${at.name} very well.`,
    ]), { systemId: seed, empireId: victim.id, quadrantId: at.quadrantId });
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
    `Nobody came back to ${start.name} and the ${plural(land.length - 1, 'star')} around it. In time the ruins had new tenants: ${w.dweller}. Sailors call the region ${w.name.replace(/^The /, 'the ')}.`,
    `Maps still showed towns around ${start.name}. The people who went to look found ${w.dweller}, and gave the place a new name: ${w.name}.`,
  ]), { systemId: start.id, quadrantId: start.quadrantId });
}
