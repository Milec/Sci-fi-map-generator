import type { Empire, Figure, GalaxyData, HistoryEvent, MilitaryFleet, StarSystem, TechnologyId, WarRecord, Warship, WarshipRole, WildRegion } from '../types/galaxy';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { nameSource } from './etymology';
import { ills } from './finance';
import { nationTongue } from './language';
import { currentRuler } from './leaders';
import { given } from './motives';
import { plural, shortNationName } from './narrative';
import { hashString, PRNG } from './prng';
import { wordFor } from './tongue';
import { learnFromAfar } from './technology';
import { pairKey, upper } from './util';
import { note } from './worlds';
import { housesIn } from './companies';

/**
 * The ships a navy is known by. Every fleet has a flagship, laid down in a real yard, and a large navy has a few
 * more that people know by name. They are refitted, fight, change hands, and end somewhere, and what is left of
 * them stays there to be found. Chance here has its own source.
 */

export const WARSHIPS: Record<WarshipRole, { label: string; years: number; weight: number }> = {
  flagship: { label: 'Dreadnought', years: 150, weight: 5 },
  battleships: { label: 'Battleship', years: 125, weight: 4 },
  cruisers: { label: 'Cruiser', years: 100, weight: 3 },
  destroyers: { label: 'Destroyer', years: 80, weight: 2 },
  corvettes: { label: 'Corvette', years: 65, weight: 1 },
};

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function navyRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:navy:${year}`) }));
  return s.rng;
}

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const round2 = (n: number) => Math.round(n * 100) / 100;
export const serving = (w: Warship) => !w.ended;
export const winsOf = (w: Pick<Warship, 'log'>) => w.log.filter((l) => l.won).length;
/** The best known first. */
export const shipRank = (a: Warship, b: Warship) => winsOf(b) - winsOf(a) || WARSHIPS[b.role].weight - WARSHIPS[a.role].weight || a.built - b.built || a.id.localeCompare(b.id);
export const shipsOf = (g: { warships?: Warship[] }, empireId: string) => (g.warships ?? []).filter((w) => w.empireId === empireId && serving(w)).sort(shipRank);

const log = (w: Warship, year: number, text: string, more: { won?: boolean; event?: string } = {}) => {
  w.log.push({ year, text, ...more });
  // The laying down and the end are always kept, and defeats are forgotten before victories
  if (w.log.length > 14) w.log.splice(Math.max(1, w.log.findIndex((l, i) => i > 0 && !l.won)), 1);
};
/** A ship leaves its fleet, which sails on without a flagship if this was it. */
const leave = (ctx: HistoryContext, w: Warship) => {
  for (const f of ctx.fleets) if (f.flagshipId === w.id) f.flagshipId = undefined;
  w.fleetId = undefined;
};
const end = (w: Warship, year: number, how: NonNullable<Warship['ended']>['how'], text: string, event?: string) => {
  w.ended = { year, how, text, ...(event && { event }) };
  w.fleetId = undefined;
};

/** How much better or worse than usual a nation's crews are, for the weight of its fleets in battle. */
export const seamanship = (e: Pick<Empire, 'crews'>) => 1 + clamp((e.crews ?? 0.35) - 0.35, -0.25, 0.65) * 0.22;
export const crewWord = (skill = 0.35) => (skill < 0.25 ? 'Raw' : skill < 0.42 ? 'Trained' : skill < 0.6 ? 'Experienced' : skill < 0.78 ? 'Veteran' : 'Elite');

// ---------------------------------------------------------------- building

const VIRTUES = ['resolute', 'vigilant', 'dauntless', 'constant', 'intrepid', 'steadfast', 'indomitable', 'defiant', 'relentless', 'unbroken'];
const WORDS = ['storm', 'flame', 'wind', 'dawn', 'dusk', 'winter', 'thunder', 'shadow', 'claw', 'horn', 'hunter', 'keeper', 'oath', 'mountain', 'ember', 'wing', 'star', 'moon'];
const roman = (n: number) => ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX'][n] ?? ` ${n}`;

/** Navies name ships for victories, for the dead, for old ships, for cities, and for things they would like to be. */
function christen(ctx: HistoryContext, emp: Empire, rng: PRNG, year: number): Pick<Warship, 'name' | 'nameIn' | 'meaning' | 'after'> {
  const mine = ctx.warships.filter((w) => w.empireId === emp.id || w.builtBy === emp.id);
  const free = (name: string) => !ctx.warships.some((w) => w.name === name && (serving(w) || w.empireId === emp.id));
  const species = ctx.species.find((s) => s.id === emp.speciesId), tongue = nationTongue(ctx.languages, emp, species);
  const options: { value: () => Pick<Warship, 'name' | 'nameIn' | 'meaning' | 'after'> | null; weight: number }[] = [
    { weight: 5, value: () => {
      const word = rng.pick(WORDS);
      return tongue ? { name: upper(wordFor(tongue, word)), nameIn: nameSource(ctx.languages, emp, species), meaning: word } : { name: upper(word) };
    } },
    { weight: 3, value: () => ({ name: upper(rng.pick(VIRTUES)) }) },
    { weight: 3, value: () => {
      const won = ctx.events.filter((e) => e.battle && e.empireId === emp.id && year - e.year < 300 && year > e.year);
      const e = won.length ? rng.pick(won) : null, star = e && ctx.systemById.get(e.systemId ?? '');
      return star ? { name: star.name, after: `the victory at ${star.name} in Year ${e.year}` } : null;
    } },
    { weight: 3, value: () => {
      const dead = ctx.figures.filter((f) => f.empireId === emp.id && f.role !== 'rebel' && f.died !== null && f.died <= year && year - f.died < 400 && f.fame >= 2);
      const f = dead.length ? rng.pickWeighted(dead.map((value) => ({ value, weight: value.fame * (value.role === 'general' ? 3 : 1) }))) : null;
      return f ? { name: f.name, nameIn: undefined, after: `${f.name}, who died in Year ${f.died}` } : null;
    } },
    { weight: 2.5, value: () => {
      const old = mine.filter((w) => w.ended && winsOf(w) > 0 && !/ [IVX]+$/.test(w.name)).sort(shipRank)[0];
      if (!old) return null;
      const n = 1 + mine.filter((w) => w.name === old.name || w.name.startsWith(`${old.name} `)).length;
      return { name: old.name + roman(n), nameIn: old.nameIn, meaning: old.meaning, after: `an earlier ${old.name}, ${old.ended!.how === 'destroyed' ? 'lost' : 'retired'} in Year ${old.ended!.year}` };
    } },
    { weight: 2, value: () => {
      const cities = [...(ctx.empireSystems.get(emp.id) ?? [])].flatMap((id) => ctx.systemById.get(id)!.planets).filter((p) => p.colonyEmpireId === emp.id).flatMap((p) => (p.cities ?? []).filter((c) => c.until === undefined).slice(0, 1));
      const c = cities.length ? rng.pick(cities) : null;
      return c ? { name: c.name, nameIn: c.nameIn, after: 'the city of the same name' } : null;
    } },
    { weight: emp.authority === 'Imperial' || emp.authority === 'Dictatorial' ? 2.5 : 0.4, value: () => {
      const r = emp.rulers?.length ? rng.pick(emp.rulers.slice(-4)) : null;
      return r ? { name: `${r.title} ${r.name.split(' ')[0]}`, after: `${r.title} ${r.name}` } : null;
    } },
  ];
  for (let i = 0; i < 14; i++) {
    const made = rng.pickWeighted(options)();
    if (made && free(made.name)) return made;
  }
  return { name: `${upper(rng.pick(VIRTUES))}${roman(2 + mine.length % 8)}` };
}

interface Yard { systemId: string; planetId?: string; name: string }
/** Hulls are built where there are slips: shipyard worlds first, then starports and moon yards, then over the capital. */
function yardsOf(ctx: HistoryContext, emp: Empire): { value: Yard; weight: number }[] {
  const out: { value: Yard; weight: number }[] = [], makers = housesIn(ctx, emp.id).filter((c) => c.kind === 'arms');
  for (const id of ctx.empireSystems.get(emp.id) ?? []) {
    const s = ctx.systemById.get(id)!;
    for (const p of s.planets) {
      if (p.colonyEmpireId !== emp.id || p.occupied) continue;
      if (p.specialty?.kind === 'shipyard') out.push({ value: { systemId: id, planetId: p.id, name: `the yards of ${p.name}` }, weight: 12 * (0.4 + p.specialty.depth) });
      const m = p.moons.find((x) => x.use === 'shipyard');
      if (m) out.push({ value: { systemId: id, planetId: p.id, name: `${m.useName ?? 'the yard'} on ${m.name}` }, weight: 4 });
    }
    // Arms makers build for whoever rules the ground their yards stand on
    const maker = makers.find((c) => c.seatId === id);
    if (maker) out.push({ value: { systemId: id, name: `the yards of ${maker.name}` }, weight: 4 + Math.min(4, maker.worth * 2) });
    const port = s.stations.find((st) => st.type === 'Starport' && st.empireId === emp.id);
    if (port) out.push({ value: { systemId: id, name: port.name }, weight: 3 });
  }
  const home = ctx.systemById.get(emp.capitalSystemId);
  if (!out.length && home) out.push({ value: { systemId: home.id, name: `the slips above ${home.name}` }, weight: 1 });
  return out;
}

const WEAPONS: [TechnologyId, string][] = [
  ['shieldLattices', 'shield lattices'], ['seekingMunitions', 'seeking missiles'], ['phasedLances', 'phased lances'], ['droneSwarms', 'drone bays'], ['titanHulls', 'a lengthened hull'],
  ['swarmScreens', 'swarm screens'], ['antimatterCells', 'antimatter cells'], ['coldRunning', 'cold-running engines'], ['gravityLances', 'gravity lances'], ['mendingAlloys', 'self-mending plate'],
  ['realityAnchors', 'reality anchors'], ['singularityEngines', 'singularity engines'], ['foresightEngines', 'foresight engines'], ['starbreakers', 'a starbreaker'],
];
const armsOf = (e: Empire) => WEAPONS.flatMap(([id, what]) => { const t = e.technologies?.find((x) => x.id === id); return t ? [{ year: t.year, what }] : []; });

const largest = (f: MilitaryFleet): WarshipRole =>
  f.ships.battleships ? 'battleships' : f.ships.cruisers ? 'cruisers' : f.ships.destroyers ? 'destroyers' : 'corvettes';

function layDown(ctx: HistoryContext, emp: Empire, role: WarshipRole, year: number, rng: PRNG): Warship | null {
  const yards = yardsOf(ctx, emp);
  if (!yards.length) return null;
  const yard = rng.pickWeighted(yards), spec = WARSHIPS[role];
  const w: Warship = {
    id: `ship-${ctx.shipCount++}`, ...christen(ctx, emp, rng, year), role, empireId: emp.id, builtBy: emp.id, built: year, tech: emp.techLevel,
    yard: yard.name, yardId: yard.systemId, until: year + Math.round((spec.years * rng.range(0.6, 1.4)) / 25) * 25, log: [],
  };
  log(w, year, `Launched from ${yard.name}`);
  ctx.warships.push(w);
  if (yard.planetId && spec.weight >= 4) {
    const p = ctx.systemById.get(yard.systemId)!.planets.find((x) => x.id === yard.planetId);
    if (p?.character) note(p, year, `The ${spec.label.toLowerCase()} ${w.name} was launched here.`);
  }
  return w;
}

/** A neighbour's great ship is a reason to build a greater one. */
function tellLaunch(ctx: HistoryContext, emp: Empire, w: Warship, year: number, rng: PRNG) {
  const rival = emp.rivals.map((id) => ctx.empireById.get(id)).find((e) => e && isNation(e) && shipsOf(ctx, e.id).some((x) => x.role === 'flagship'));
  const theirs = rival && shipsOf(ctx, rival.id).find((x) => x.role === 'flagship')!;
  const first = !ctx.warships.some((x) => x !== w && x.role === 'flagship');
  if (!first && !(theirs ? rng.chance(0.4) : rng.chance(0.15))) return;
  const id = pushEvent(ctx, year, 'technology', `Launch of the ${w.name}`, `${ctx.phrases.pick('launch', [
    `${emp.name} launched the ${w.name} from ${w.yard}. It took ${rng.int(9, 24)} years to build and needed a crew of several thousand.`,
    `The ${w.name}, the largest ship ${emp.name} had yet built, left ${w.yard} for trials in Year ${year}.`,
    `Tugs drew the ${w.name} out of ${w.yard} in front of the assembled government of ${emp.name}.`,
  ])}${first ? ' No nation had built a ship of that size before.' : ''}${w.after ? ` It was named for ${w.after}.` : ''}${theirs ? ` ${shortNationName(rival!.name)} already had the ${theirs.name}.` : ''}`,
  { empireId: emp.id, systemId: w.yardId, ...(rival && { secondaryEmpireId: rival.id }), causes: reasons(theirs && { text: `The ${theirs.name}, flagship of ${shortNationName(rival!.name)}`, event: theirs.told }, !theirs && { text: 'Yards able to build hulls of that size' }) });
  w.told = id;
  if (rival) {
    const pk = pairKey(emp.id, rival.id);
    ctx.warGrievances.set(pk, Math.max(-50, (ctx.warGrievances.get(pk) ?? 0) - 3));
  }
}

// ---------------------------------------------------------------- battle

/** The fleet that was there: the commander's own, or else the one kept for attack. */
function fleetAt(ctx: HistoryContext, emp: Empire, leader: Figure | null): MilitaryFleet | undefined {
  const own = ctx.fleets.filter((f) => f.empireId === emp.id && f.role !== 'TradeEscort');
  return own.find((f) => leader && f.leaderId === leader.id) ?? own.find((f) => f.role === 'StrikeForce') ?? own.sort((a, b) => b.power - a.power)[0];
}
const shipIn = (ctx: HistoryContext, f: MilitaryFleet | undefined) => ctx.warships.find((w) => f && w.id === f.flagshipId && serving(w));

/** Where a hull comes to rest: adrift in the system, or down on one of its worlds. */
function wreckAt(ctx: HistoryContext, w: Warship, systemId: string, rng: PRNG) {
  const s = ctx.systemById.get(systemId);
  if (!s) return;
  const solid = s.planets.filter((p) => p.biome !== 'GasGiant' && p.biome !== 'IceGiant');
  const down = solid.length && rng.chance(0.35) ? rng.pick(solid) : undefined;
  w.wreck = { systemId, ...(down && { planetId: down.id }) };
}
export const wreckPlace = (g: Pick<GalaxyData, 'systems'>, w: Warship): string => {
  const s = g.systems.find((x) => x.id === w.wreck?.systemId), p = s?.planets.find((x) => x.id === w.wreck?.planetId);
  return p ? `on ${p.name}` : s ? `adrift at ${s.name}` : 'at an unknown place';
};

/** Credits and losses after a battle. Returns what an account of it should say about the ships. */
export function engage(ctx: HistoryContext, led: { victor: Figure | null; loser: Figure | null }, victor: Empire, loser: Empire, event: HistoryEvent, war: WarRecord, year: number): string {
  const rng = navyRng(ctx, year), title = event.title.replace(/^The /, 'the '), at = event.battle?.place ?? 'the front';
  const named = /^(?:the|a) /.test(title) ? title : `the ${title}`;
  const [vf, lf] = [fleetAt(ctx, victor, led.victor), fleetAt(ctx, loser, led.loser)], [vs, ls] = [shipIn(ctx, vf), shipIn(ctx, lf)];
  let out = '';
  if (vf) {
    vf.skill = round2(clamp((vf.skill ?? 0.35) + 0.12));
    vf.record = [(vf.record?.[0] ?? 0) + 1, vf.record?.[1] ?? 0];
    honor(vf, year, `Won ${named}`, true, event.id);
  }
  if (lf) {
    lf.skill = round2(clamp((lf.skill ?? 0.35) + (event.battle?.result === 'sweep' ? -0.08 : 0.03)));
    lf.record = [lf.record?.[0] ?? 0, (lf.record?.[1] ?? 0) + 1];
    honor(lf, year, `Lost ${named}`, false, event.id);
  }
  if (ls) {
    const died = !!led.loser && led.loser.died === year && !!led.loser.fate?.startsWith('Killed'), what = WARSHIPS[ls.role].label.toLowerCase();
    if (rng.chance(died ? 0.8 : event.battle?.result === 'sweep' ? 0.4 : 0.22)) {
      const taken = !died && rng.chance(0.25);
      if (taken) {
        log(ls, year, `Captured by ${victor.name} at ${at}`, { event: event.id });
        ls.empireId = victor.id;
        leave(ctx, ls);
        ls.until += 25;
        out += ` The ${what} ${ls.name} was boarded and taken, and later served ${shortNationName(victor.name)}.`;
      } else {
        end(ls, year, 'destroyed', `Lost at ${at} in ${war.name.replace(/^The /, 'the ')}${died ? `, with ${led.loser!.name} aboard` : ''}`, event.id);
        log(ls, year, `Lost at ${at}`, { event: event.id });
        if (event.systemId) wreckAt(ctx, ls, event.systemId, rng);
        out += ` The ${what} ${ls.name}, ${year - ls.built >= 25 ? `launched in Year ${ls.built}` : 'then new'}, was lost${died ? ` with ${led.loser!.name} aboard` : rng.chance(0.4) ? ' with most of its crew' : ''}.`;
      }
      addUnrest(loser, Math.min(5, 1.5 + winsOf(ls)), `The loss of the ${ls.name}`, event.id);
    } else log(ls, year, `Withdrew from ${named}`, { event: event.id });
  }
  if (vs) {
    log(vs, year, `Won ${named}`, { won: true, event: event.id });
    if (rng.chance(0.07)) {
      end(vs, year, 'destroyed', `Lost in the victory at ${at}`, event.id);
      if (event.systemId) wreckAt(ctx, vs, event.systemId, rng);
      out += ` The victors lost the ${vs.name}.`;
    }
  }
  return out;
}
export const honor = (f: MilitaryFleet, year: number, text: string, won: boolean, event?: string) => {
  f.honors = [...(f.honors ?? []), { year, text, won, ...(event && { event }) }];
  if (f.honors.length > 10) f.honors.splice(Math.max(0, f.honors.findIndex((h) => !h.won)), 1);
};

/** Yards that leave take the ships they built with them, if the crews agree. Returns the ships that went. */
export function shipsChooseSides(ctx: HistoryContext, emp: Empire, rebel: Empire, land: Set<string>, year: number): Warship[] {
  const over = ctx.warships.filter((w) => serving(w) && w.empireId === emp.id && hashString(`${w.id}:${rebel.id}`) % 100 < (land.has(w.yardId) ? 60 : 8));
  for (const w of over) {
    w.empireId = rebel.id;
    leave(ctx, w);
    log(w, year, `Raised the flag of ${rebel.name}`);
  }
  return over;
}

/** Destroys a named ship in port. `roll` decides which; `settle` files the event once it has been told. */
export function sinkAtDock(ctx: HistoryContext, emp: Empire, year: number, text: string, roll: number) {
  const here = ctx.warships.filter((w) => w.empireId === emp.id && serving(w));
  if (!here.length) return null;
  const ship = here[Math.floor(roll * here.length)], at = ctx.systemById.get(ctx.fleets.find((f) => f.id === ship.fleetId)?.systemId ?? ship.yardId) ?? ctx.systemById.get(emp.capitalSystemId)!;
  leave(ctx, ship);
  return { ship, at, settle: (event: string) => { log(ship, year, text, { event }); end(ship, year, 'destroyed', text, event); } };
}

/** What a treaty takes from a beaten navy. Returns the words for it, or ''. */
export function surrenderShips(ctx: HistoryContext, won: Empire, lost: Empire, year: number): string {
  const [w] = shipsOf(ctx, lost.id).filter((x) => WARSHIPS[x.role].weight >= 3);
  if (!w) return '';
  if (navyRng(ctx, year).chance(0.45)) {
    log(w, year, `Handed to ${won.name} under the peace`);
    w.empireId = won.id;
    leave(ctx, w);
    return `, and gave up the ${w.name}`;
  }
  end(w, year, 'scrapped', `Broken up under the terms of peace with ${won.name}`);
  return `, and broke up the ${w.name} at its own expense`;
}

/** Ships go into the wild with the explorers, and do not always come out. */
export function shipInto(ctx: HistoryContext, emp: Empire, wild: WildRegion, event: string, year: number, won: boolean): string {
  const rng = navyRng(ctx, year), ship = rng.pick([undefined, ...shipsOf(ctx, emp.id).filter((w) => WARSHIPS[w.role].weight <= 3 || wild.kind === 'Creatures' || wild.kind === 'Guardians')]), name = wild.name.replace(/^The /, 'the ');
  if (!ship) return '';
  if (won) {
    log(ship, year, `Went into ${name} and came back`, { won: wild.kind !== 'Nebula' && wild.kind !== 'Dead Zone', event });
    return ` The ${ship.name} was the first warship through.`;
  }
  end(ship, year, 'vanished', `Went into ${name} and was not seen again`, event);
  const inside = wild.systemIds.filter((id) => wild.until[id] === undefined);
  if (inside.length) wreckAt(ctx, ship, rng.pick(inside), rng);
  return ` The ${WARSHIPS[ship.role].label.toLowerCase()} ${ship.name} was among the ships that never reported again.`;
}

// ---------------------------------------------------------------- each epoch

export function stepNavy(ctx: HistoryContext, year: number) {
  const rng = navyRng(ctx, year), fleets = new Map<string, MilitaryFleet[]>();
  for (const f of ctx.fleets) fleets.set(f.empireId, [...(fleets.get(f.empireId) ?? []), f]);
  for (const emp of ctx.empires) {
    const mine = fleets.get(emp.id);
    if (!mine) { if (emp.crews !== undefined) emp.crews = undefined; continue; }
    if (emp.crisisId) continue;
    crewFleets(ctx, emp, mine, year, rng);
    if (isNation(emp) && emp.authority !== 'Gestalt') grumble(ctx, emp, year, rng);
  }
  for (const w of ctx.warships) {
    if (!serving(w)) continue;
    const e = ctx.empireById.get(w.empireId);
    if (!e || e.status === 'Extinct' || !fleets.has(w.empireId)) masterless(ctx, w, e, year, rng);
  }
  salvage(ctx, year, rng);
  // Ships that did nothing in particular are forgotten once they are gone
  if (ctx.warships.some((w) => forgotten(w, year))) ctx.warships = ctx.warships.filter((w) => !forgotten(w, year));
}
const forgotten = (w: Warship, year: number) => !!w.ended && !w.wreck && !w.told && winsOf(w) === 0 && w.log.length < 5 && year - w.ended.year >= 50 && w.ended.how !== 'mutinied';

function crewFleets(ctx: HistoryContext, emp: Empire, fleets: MilitaryFleet[], year: number, rng: PRNG) {
  const taught = clamp(0.24 + (emp.population?.education ?? 0.5) * 0.14 + (emp.ethics.includes('Militarist') ? 0.07 : 0) - ((emp.economy?.fleetMaintenanceRatio ?? 1) < 0.85 ? 0.08 : 0));
  for (const f of fleets) {
    f.founded ??= year;
    const s = f.skill ?? taught;
    // Veterans retire within a generation, and what they knew goes with them
    f.skill = round2(s + (taught - s) * 0.35);
    f.leaderId = undefined;
  }
  const weight = fleets.reduce((n, f) => n + f.navalUsage, 0);
  emp.crews = round2(fleets.reduce((n, f) => n + f.skill! * f.navalUsage, 0) / Math.max(1, weight));

  // Admirals: whoever is best known has the main fleet, and others go where their soldiers are
  const generals = ctx.figures.filter((f) => f.empireId === emp.id && f.role === 'general' && !f.captive && (f.died === null || f.died > year)).sort((a, b) => b.fame - a.fame);
  for (const [i, g] of generals.entries()) {
    const army = ctx.armies.find((a) => a.leaderId === g.id), carried = fleets.find((f) => f.id === army?.fleetId && !f.leaderId);
    const to = carried ?? (i === 0 ? fleets.find((f) => f.role === 'StrikeForce' && !f.leaderId) ?? fleets.find((f) => !f.leaderId) : undefined);
    if (!to) continue;
    to.leaderId = g.id;
    if (army && !carried) army.leaderId = undefined;
  }

  let ships = shipsOf(ctx, emp.id);
  const arms = armsOf(emp);
  for (const w of ships) {
    const news = arms.filter((a) => a.year > (w.refit ?? w.built) && a.year <= year);
    if (w.until <= year) {
      const wins = winsOf(w), home = ctx.systemById.get(emp.capitalSystemId);
      if (wins >= 2 && home) {
        end(w, year, 'museum', `Preserved as a museum above ${home.name}`);
        addUnrest(emp, -2);
      } else {
        const friend = emp.vassalIds?.map((id) => ctx.empireById.get(id)).find((e) => e && isNation(e) && e.techLevel < emp.techLevel - 2);
        if (friend && rng.chance(0.4)) {
          w.empireId = friend.id;
          w.until = year + 50;
          leave(ctx, w);
          log(w, year, `Sold to ${friend.name}`);
        } else end(w, year, 'scrapped', `Broken up at ${w.yard} after ${year - w.built} years`);
      }
    } else if (news.length && (emp.finance?.means ?? 1) > 0.75 && rng.chance(0.5)) {
      w.refit = year;
      w.until += 25;
      log(w, year, `Refitted with ${news.at(-1)!.what}`);
    }
  }
  ships = ships.filter((w) => serving(w) && w.empireId === emp.id);

  const want = Math.min(8, fleets.length + Math.min(3, Math.floor(weight / 110)));
  let slips = !ctx.warships.some((w) => w.builtBy === emp.id) ? want : (emp.finance?.shutOutUntil ?? 0) > year ? 0 : 2;
  for (; ships.length < want && slips > 0; slips--) {
    const lead = emp.techLevel >= 9 && !ships.some((w) => w.role === 'flagship') && fleets.some((f) => f.ships.battleships >= 2);
    const w = layDown(ctx, emp, lead ? 'flagship' : largest(fleets[ships.length % fleets.length]), year, rng);
    if (!w) break;
    if (w.role === 'flagship') tellLaunch(ctx, emp, w, year, rng);
    ships.push(w);
  }
  // The strongest ship leads the strongest fleet, and the rest are shared out
  ships.sort((a, b) => WARSHIPS[b.role].weight - WARSHIPS[a.role].weight || shipRank(a, b));
  const order = [...fleets].sort((a, b) => Number(!!b.leaderId) - Number(!!a.leaderId) || b.navalUsage - a.navalUsage);
  for (const f of fleets) f.flagshipId = undefined;
  ships.forEach((w, i) => {
    const f = order[i % order.length];
    w.fleetId = f.id;
    f.flagshipId ??= w.id;
  });
}

/** Crews that are not paid, or are sent against their own people, take the ship. */
function grumble(ctx: HistoryContext, emp: Empire, year: number, rng: PRNG) {
  const unpaid = (emp.finance?.shutOutUntil ?? 0) > year || (emp.economy?.fleetMaintenanceRatio ?? 1) < 0.65, unrest = emp.unrest ?? 0;
  if (!rng.chance((unpaid ? 0.02 : 0) + Math.max(0, unrest - 14) * 0.0022)) return;
  const ships = shipsOf(ctx, emp.id);
  if (ships.length) mutinyAboard(ctx, emp, rng.pick(ships), year, unpaid);
}
export function mutinyAboard(ctx: HistoryContext, emp: Empire, w: Warship, year: number, unpaid = (emp.finance?.shutOutUntil ?? 0) > year) {
  const rng = navyRng(ctx, year), what = WARSHIPS[w.role].label.toLowerCase(), fleet = ctx.fleets.find((f) => f.id === w.fleetId);
  const place = ctx.systemById.get(fleet?.systemId ?? emp.capitalSystemId), ruler = currentRuler(emp);
  const why = unpaid ? rng.pick(['had not been paid for two years', 'was paid in notes that no port would take']) : rng.pick(['refused to fire on a rioting city', 'refused to sail against its own province', 'had been kept aboard for nine years']);
  const turn = rng.pickWeighted([{ value: 'crushed' as const, weight: 3 }, { value: 'rogue' as const, weight: 3 }, { value: 'met' as const, weight: ruler ? 2.5 : 1 }]);
  const tail = {
    crushed: ` Marines retook the ship within weeks. ${rng.int(12, 90)} of the crew were shot, and the ${w.name} never lost the name for bad luck.`,
    rogue: ` It ran for open space with its transponder off, and preyed on convoys for years afterwards.`,
    met: ` ${ruler ? `${ruler.title} ${ruler.name}` : 'The government'} gave in to every demand, and no one was charged.`,
  }[turn];
  const id = pushEvent(ctx, year, 'politics', `Mutiny on the ${w.name}`, `${ctx.phrases.pick('ship-mutiny', [
    `The crew of the ${what} ${w.name}, which ${why}, locked its officers in the forward hold at ${place?.name ?? 'anchor'}.`,
    `The ${what} ${w.name} stopped answering signals at ${place?.name ?? 'anchor'}. Its crew ${why}, and had taken the bridge.`,
    `A petition from the lower decks of the ${w.name} was refused, and by the next watch the crew, which ${why}, held the ship.`,
  ])}${tail}`, { empireId: emp.id, systemId: place?.id ?? emp.capitalSystemId, causes: reasons(unpaid && given('Crews that had not been paid', ctx.events.find((e) => e.id === emp.finance?.trouble)), ills(emp, 2)) });
  if (fleet) fleet.skill = round2(clamp((fleet.skill ?? 0.35) - 0.08));
  log(w, year, 'Seized by its crew', { event: id });
  if (turn === 'rogue') {
    leave(ctx, w);
    end(w, year, 'mutinied', `Taken by its own crew, who turned to piracy`, id);
    addUnrest(emp, 3, `The mutiny on the ${w.name}`, id);
  } else addUnrest(emp, turn === 'met' ? -4 : 4, `The mutiny on the ${w.name}`, id);
}

/** When a state is gone, its ships still have to go somewhere. */
function masterless(ctx: HistoryContext, w: Warship, e: Empire | undefined, year: number, rng: PRNG) {
  const fall = e && [...ctx.events].reverse().find((x) => x.year >= (e.collapsedYear ?? year) - 25 && x.empireId === e.id && x.secondaryEmpireId && /Annexation|Conquest|Absor/.test(x.title));
  const taker = ctx.empireById.get(fall?.secondaryEmpireId ?? ''), name = e?.name ?? 'its nation', home = ctx.systemById.get(e?.capitalSystemId ?? w.yardId);
  const turn = rng.pickWeighted([{ value: 'taken', weight: taker && isNation(taker) ? 4 : 0 }, { value: 'scuttled', weight: 2 }, { value: 'vanished', weight: 1.6 }, { value: 'sold', weight: 2.5 }]);
  if (turn === 'taken') {
    log(w, year, `Taken over by ${taker!.name} when ${name} fell`);
    w.empireId = taker!.id;
    leave(ctx, w);
  } else if (turn === 'scuttled') {
    end(w, year, 'scuttled', `Scuttled by its crew ${home ? `above ${home.name} ` : ''}when ${name} fell`, fall?.id);
    if (home) wreckAt(ctx, w, home.id, rng);
  } else if (turn === 'vanished') {
    end(w, year, 'vanished', `Left port the night ${name} fell and was not seen again`, fall?.id);
    const far = ctx.systems.filter((s) => !s.empireId);
    if (far.length) wreckAt(ctx, w, rng.pick(far).id, rng);
  } else end(w, year, 'scrapped', `Sold for scrap when ${name} fell`, fall?.id);
}

/** Old hulls are found by survey crews, salvagers, and children. */
function salvage(ctx: HistoryContext, year: number, rng: PRNG) {
  if (!rng.chance(0.3)) return;
  const lost = ctx.warships.filter((w) => w.wreck && !w.wreck.found && w.ended && year - w.ended.year >= 100 && (w.ended.how === 'vanished' || winsOf(w) > 0) && ctx.empireById.get(ctx.systemById.get(w.wreck.systemId)?.empireId ?? ''));
  if (!lost.length) return;
  const w = rng.pick(lost), s = ctx.systemById.get(w.wreck!.systemId) as StarSystem, by = ctx.empireById.get(s.empireId!)!;
  if (!isNation(by)) return;
  const owner = ctx.empireById.get(w.empireId), kin = owner?.id === by.id || (owner?.speciesId === by.speciesId && owner?.status === 'Extinct'), age = year - w.ended!.year, what = WARSHIPS[w.role].label.toLowerCase();
  const ahead = !kin && w.tech > by.techLevel + 2, art = ahead ? learnFromAfar(ctx, by, year, rng) : null;
  const p = s.planets.find((x) => x.id === w.wreck!.planetId), living = owner && owner.id !== by.id && isNation(owner);
  const id = pushEvent(ctx, year, 'culture', `Finding of the ${w.name}`, `${ctx.phrases.pick('wreck-found', [
    `${p ? `Surveyors on ${p.name}` : `A survey crew at ${s.name}`} identified a hull as the ${w.name}, a ${what} of ${owner?.name ?? 'an unknown navy'} that had been missing for ${age} years.`,
    `The ${what} ${w.name} was found ${p ? `half buried on ${p.name}` : `drifting far out at ${s.name}`}, ${age} years after ${owner?.name ?? 'its navy'} lost it. Its log was still readable.`,
    `Salvagers ${p ? `on ${p.name}` : `at ${s.name}`} cut into a wreck and found the nameplate of the ${w.name}, lost ${age} years earlier.`,
  ])}${kin ? ` The dead were brought home, and ${plural(rng.int(2, 9), 'day')} of mourning followed.` : art ? ` Engineers of ${by.name} learned ${art} from what was left of it.` : living ? ` ${by.name} returned the remains of the crew to ${owner.name}, which had not expected it.` : ' Collectors paid well for what could be carried off.'}`,
  { empireId: by.id, ...(living && { secondaryEmpireId: owner.id }), systemId: s.id, causes: reasons({ text: `The loss of the ${w.name} in Year ${w.ended!.year}`, event: w.ended!.event }) });
  w.wreck!.found = { year, by: by.id, event: id };
  if (kin) addUnrest(by, -3);
  if (living) ctx.trustMap.set(pairKey(by.id, owner.id), Math.min(35, (ctx.trustMap.get(pairKey(by.id, owner.id)) ?? 0) + 6));
  if (p?.character) note(p, year, `The wreck of the ${w.name} was found here.`);
}

/** Someone who made their name at sea is asked to name the next ship; kept for the commanders' own stories. */
export const shipOfLeader = (g: Pick<GalaxyData, 'fleets' | 'warships'>, id: string) => { const f = g.fleets.find((x) => x.leaderId === id); return { fleet: f, ship: f && g.warships?.find((w) => w.id === f.flagshipId) }; };
