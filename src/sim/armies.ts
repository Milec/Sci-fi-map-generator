import type { Army, Empire, GalaxyData, Figure, Language, MilitaryFleet, Planet, Species, StarSystem, WarRecord } from '../types/galaxy';
import type { HistoryContext } from './context';
import { hashString, PRNG } from './prng';
import { killPeople } from './population';
import { armyName, livesLost, nextKind, troopQuality, worthOf } from './troops';
import { techEffects } from './technology';
import { clamp, round2, round3 } from './util';

/**
 * The armies themselves. Of everyone in service, about a third serve in field armies, rather more
 * hold the worlds of the nation, and the rest crew its ships. Armies are raised on real worlds,
 * are always somewhere, and go to war only as far as the fleets can carry them.
 */

const FIELD = 0.35, GARRISON = 0.45;
/** Billions of soldiers that one point of naval weight can carry. */
const LIFT = 0.012;
/** Losses below this share of full strength end an army. */
export const BROKEN = 0.12;
const fine = (n: number) => Math.round(n * 1e5) / 1e5;

export interface Deployment {
  empires: Empire[];
  systems: StarSystem[];
  species: Species[];
  fleets: MilitaryFleet[];
  armies: Army[];
  adj: Map<string, string[]>;
  wars: WarRecord[];
  figures: Figure[];
  languages: Language[];
  year: number;
  seed: string;
}
interface Post { planet: Planet; system: StarSystem; border: boolean }

const fights = (e: Empire) => e.status !== 'Extinct' && !e.crisisId;
export const liftOf = (emp: Empire, fleets: MilitaryFleet[]) =>
  fine(fleets.reduce((n, f) => n + (f.empireId === emp.id ? f.navalUsage : 0), 0) * LIFT * (1 + techEffects(emp).naval));

/** Takes an army off whatever carries or houses it and puts it on a world. */
export function quarter(a: Army, p: Planet) {
  a.fleetId = undefined;
  a.planetId = p.id;
  a.systemId = p.systemId;
  a.status = p.occupied ? 'Occupying' : a.troops < a.full * 0.6 ? 'Recovering' : 'Garrison';
}
export function embark(a: Army, f: MilitaryFleet) {
  a.planetId = undefined;
  a.fleetId = f.id;
  a.systemId = f.systemId;
  a.status = 'Embarked';
}

/** Those who can be sent abroad, best first, as many as the ships can carry. */
export function expedition(armies: Army[], emp: Empire, lift: number): Army[] {
  const out: Army[] = [];
  let room = lift;
  const ready = armies.filter((a) => a.empireId === emp.id && a.kind !== 'guard' && a.status !== 'Occupying' && a.troops > a.full * 0.25);
  for (const a of ready.sort((x, y) => worthOf(y, 'landing') / y.troops - worthOf(x, 'landing') / x.troops || x.id.localeCompare(y.id))) {
    if (room <= 0) break;
    out.push(a);
    room -= a.troops;
  }
  return out;
}

/**
 * Musters, trains, and stations the armies of every nation. `grow` is false after a change made by hand,
 * when no time has passed: armies then only move off worlds that their nation no longer holds.
 */
export function deployArmies(d: Deployment, grow = true) {
  const owners = new Map<string, Post[]>();
  for (const s of d.systems) {
    const near = (d.adj.get(s.id) ?? []).map((id) => id);
    for (const p of s.planets) {
      if (!p.colonyEmpireId || p.populationBillions <= 0) {
        if (p.garrison !== undefined) p.garrison = undefined;
        continue;
      }
      const list = owners.get(p.colonyEmpireId) ?? owners.set(p.colonyEmpireId, []).get(p.colonyEmpireId)!;
      list.push({ planet: p, system: s, border: near.some((id) => foreign(d, id, p.colonyEmpireId!)) || (s.empireId !== p.colonyEmpireId) });
    }
  }
  const kept: Army[] = [];
  for (const emp of d.empires) {
    const posts = owners.get(emp.id) ?? [];
    if (!fights(emp) || posts.length === 0) {
      emp.forces = undefined;
      for (const { planet: p } of posts) p.garrison = undefined;
      continue;
    }
    kept.push(...musterNation(d, emp, posts, grow));
  }
  d.armies.length = 0;
  d.armies.push(...kept);
}

const lookups = new WeakMap<StarSystem[], Map<string, StarSystem>>();
function foreign(d: Deployment, id: string, mine: string): boolean {
  let at = lookups.get(d.systems);
  if (!at) lookups.set(d.systems, (at = new Map(d.systems.map((s) => [s.id, s]))));
  const owner = at.get(id)?.empireId;
  return !!owner && owner !== mine;
}

function musterNation(d: Deployment, emp: Empire, posts: Post[], grow: boolean): Army[] {
  const rng = new PRNG(`${d.seed}:armies:${emp.id}:${d.year}`), species = d.species.find((s) => s.id === emp.speciesId);
  const people = posts.reduce((n, w) => n + w.planet.populationBillions, 0);
  const service = Math.max(emp.population?.inService ?? 0, people * 0.004);
  const warring = d.wars.some((w) => w.endYear === null && [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].includes(emp.id));
  // A treaty that limits the fleet limits the army with it, and soldiers who are not paid go home
  const paid = (emp.fleetLimit?.share ?? 1) * ((emp.finance?.shutOutUntil ?? 0) > d.year ? 0.7 : 1);
  const wantField = service * FIELD * paid, wantGarrison = service * GARRISON * (0.5 + paid / 2);
  const world = new Map(posts.map((w) => [w.planet.id, w]));
  const capital = posts.filter((w) => w.system.id === emp.capitalSystemId).sort(byPeople)[0] ?? [...posts].sort(byPeople)[0];
  const mine = d.armies.filter((a) => a.empireId === emp.id);
  const first = !emp.forces || (!grow && !mine.length && emp.forces.field > 0);
  let count = Math.max(emp.forces?.count ?? 0, mine.length);

  if (grow || first) {
    const want = clamp(Math.round(0.8 + 1.15 * Math.sqrt(posts.length)), 1, 12);
    const culture = d.languages.find((l) => l.id === emp.speech?.id)?.tongue.culture ?? species?.tongue?.culture;
    for (let left = first ? want : 2; left > 0 && mine.length < want; left--) {
      const kind = nextKind(emp, species, mine.map((a) => a.kind));
      const home = kind === 'guard' ? capital : rng.pickWeighted(posts.map((value) => ({ value, weight: (value.planet.populationBillions + 0.05) ** 0.7 * (value.planet.occupied ? 0.05 : 1) * ({ fortress: 4, arsenal: 2.5, penal: 2.5 }[value.planet.specialty?.kind as string] ?? 1) })));
      count++;
      const penal = home.planet.specialty?.kind === 'penal' && kind !== 'guard' && emp.authority !== 'Gestalt';
      const a: Army = {
        id: `army-${emp.id}-${count}`, empireId: emp.id, kind: penal ? 'levy' : kind, name: armyName(emp, species, penal ? 'levy' : kind, count, home.system.name, penal, culture),
        troops: 0, full: 0, skill: round2(clamp(0.12 + (emp.population?.education ?? 0.5) * 0.25 + (kind === 'guard' ? 0.2 : 0))), raised: d.year, homeId: home.planet.id,
        status: 'Garrison', systemId: home.system.id, planetId: home.planet.id, honors: [],
      };
      // Two capitals can have stood in one place
      if (d.armies.some((x) => x.name === a.name)) a.name = `New ${a.name}`;
      mine.push(a);
    }
    // Peace is paid for with the newest regiments, and the ones with a past are kept
    while (mine.length > want + 2) mine.splice(mine.indexOf([...mine].filter((a) => a.kind !== 'guard').sort((a, b) => a.honors.length - b.honors.length || b.raised - a.raised)[0]), 1);
    const shares = { levy: 1.4, brood: 1.5, drones: 1, line: 1, armor: 0.8, assault: 0.7, guard: 0.5 }, all = mine.reduce((n, a) => n + shares[a.kind], 0);
    for (const a of mine) {
      a.full = fine((wantField * shares[a.kind]) / all);
      const before = a.troops, fill = a.raised === d.year ? (first ? 1 : 0.6) : 0.2 + 0.45 * (emp.population?.reserves ?? 1);
      a.troops = fine(Math.min(a.full, before + a.full * fill));
      // Veterans retire, and recruits take their places
      const drilled = 0.3 + (emp.population?.education ?? 0.5) * 0.12 + (emp.ethics.includes('Militarist') ? 0.06 : 0) + (a.kind === 'guard' ? 0.15 : 0);
      if (a.raised !== d.year) {
        const raw = Math.max(0, a.troops - before) / Math.max(1e-9, a.troops);
        a.skill = round2(clamp((a.skill + (drilled - a.skill) * 0.3) * (1 - raw * 0.4) + 0.15 * raw * 0.4));
        // Old weapons are replaced when the nation can build better ones
        if (a.kind === 'levy' && emp.techLevel >= 7 && (emp.laws?.level.labor ?? 2) > 0 && !/Penal/.test(a.name)) a.kind = 'line', (a.name = a.name.replace(' Levy ', ' '));
      }
    }
  }

  // Commanders: the best known lead those who will see the most of the war
  const generals = d.figures.filter((f) => f.empireId === emp.id && f.role === 'general' && !f.captive && (f.died === null || f.died > d.year)).sort((a, b) => b.fame - a.fame);
  const lift = liftOf(emp, d.fleets);
  const fleets = d.fleets.filter((f) => f.empireId === emp.id && f.role !== 'TradeEscort').sort((a, b) => b.navalUsage - a.navalUsage);
  const byId = new Map(fleets.map((f) => [f.id, f]));
  const aboard = new Set(grow || first ? expedition(mine, emp, warring ? lift : lift * 0.35) : mine.filter((a) => a.fleetId && byId.has(a.fleetId)));
  const load = new Map(fleets.map((f) => [f.id, 0]));
  for (const a of mine) if (!fleets.length || !aboard.has(a)) aboard.delete(a);
  for (const a of aboard) {
    const f = (a.fleetId && !grow && byId.get(a.fleetId)) || fleets.reduce((x, y) => (load.get(y.id)! / y.navalUsage < load.get(x.id)! / x.navalUsage ? y : x));
    load.set(f.id, load.get(f.id)! + a.troops);
    embark(a, f);
  }
  const ashore = mine.filter((a) => !aboard.has(a)), taken = new Set<string>();
  const need = posts.filter((w) => w.planet.occupied).sort(byPeople);
  for (const a of ashore) {
    const here = a.planetId ? world.get(a.planetId) : undefined;
    if (a.kind === 'guard') { quarter(a, capital.planet); taken.add(capital.planet.id); continue; }
    if (here?.planet.occupied && !taken.has(here.planet.id)) { quarter(a, here.planet); taken.add(here.planet.id); }
  }
  const borders = posts.filter((w) => w.border && !w.planet.occupied).sort((a, b) => valueOf(b.planet) - valueOf(a.planet));
  for (const a of ashore) {
    if (a.planetId && taken.has(a.planetId) && world.has(a.planetId) && (a.kind === 'guard' || a.status === 'Occupying')) continue;
    const here = a.planetId ? world.get(a.planetId) : undefined;
    const to = need.find((w) => !taken.has(w.planet.id)) ?? (here && !taken.has(here.planet.id) && (here.border || !warring) ? here : undefined) ??
      borders.find((w) => !taken.has(w.planet.id)) ?? here ?? world.get(a.homeId) ?? capital;
    quarter(a, to.planet);
    taken.add(to.planet.id);
  }
  for (const a of mine) a.leaderId = undefined;
  [...mine].sort((a, b) => Number(b.status === 'Embarked') - Number(a.status === 'Embarked') || worthOf(b, 'landing') - worthOf(a, 'landing') || a.id.localeCompare(b.id)).slice(0, generals.length).forEach((a, i) => (a.leaderId = generals[i].id));

  // Everyone else keeps watch where they are most likely to be needed
  const weigh = ({ planet: p, border, system }: Post) => (p.populationBillions + 0.2) ** 0.75 * (system.id === emp.capitalSystemId ? 2.2 : 1) * (p.specialty?.kind === 'fortress' ? 3.5 : 1) * (border ? 1.6 : 1) * (p.occupied ? 2.2 : 1);
  const total = posts.reduce((n, w) => n + weigh(w), 0);
  let garrisons = 0;
  for (const w of posts) {
    const goal = (wantGarrison * weigh(w)) / total, now = w.planet.garrison;
    if (now === undefined) w.planet.garrison = fine(goal);
    else if (grow) w.planet.garrison = fine(now + (goal - now) * 0.6);
    garrisons += w.planet.garrison!;
  }
  const field = mine.reduce((n, a) => n + a.troops, 0);
  emp.forces = { field: fine(field), garrisons: fine(garrisons), lift, readiness: round2(clamp((field + garrisons) / Math.max(1e-6, wantField + wantGarrison))), count };
  return mine;
}
const byPeople = (a: Post, b: Post) => b.planet.populationBillions - a.planet.populationBillions || a.planet.id.localeCompare(b.planet.id);
const valueOf = (p: Planet) => p.populationBillions + (p.specialty ? 6 * p.specialty.depth : 0);

export const deploymentOf = (ctx: HistoryContext, year: number): Deployment => ({
  empires: ctx.empires, systems: ctx.systems, species: ctx.species, fleets: ctx.fleets, armies: ctx.armies, adj: ctx.adj, wars: ctx.wars,
  figures: ctx.figures, languages: ctx.languages, year, seed: ctx.config.seed,
});

/** Armies quartered on a world. */
export const armiesOn = (armies: Army[], planetId: string) => armies.filter((a) => a.planetId === planetId);
export const troopsOn = (armies: Army[], p: Planet) => (p.garrison ?? 0) + armiesOn(armies, p.id).reduce((n, a) => n + a.troops, 0);

/** How closely a world is watched: 1 is about what it takes to keep a restless one quiet. */
export const holdOn = (armies: Army[], p: Planet) => (p.populationBillions > 0 ? troopsOn(armies, p) / (p.populationBillions * 0.006) : 0);

/** What one nation could land, against what would be waiting for it. Near 1 when neither side has reason to think twice. */
export function landOdds(ctx: Pick<HistoryContext, 'armies' | 'fleets'>, emp: Empire, other: Empire): number {
  if (!emp.forces || !other.forces) return 1;
  const ours = expedition(ctx.armies, emp, liftOf(emp, ctx.fleets)).reduce((n, a) => n + worthOf(a, 'landing'), 0) * troopQuality(emp);
  const theirs = (other.forces.field + other.forces.garrisons) * troopQuality(other);
  return clamp(1.05 * ((ours + 1e-4) / (theirs * 0.3 + 1e-4)) ** 0.2, 0.75, 1.3);
}

/** Counts who is still under arms once desertions, mutinies, and palace fights are over. */
export function countTroops(ctx: Pick<HistoryContext, 'armies' | 'empires'>) {
  const field = new Map<string, number>();
  for (const a of ctx.armies) field.set(a.empireId, (field.get(a.empireId) ?? 0) + a.troops);
  for (const e of ctx.empires) if (e.forces) e.forces = { ...e.forces, field: fine(field.get(e.id) ?? 0) };
}

/** Soldiers whose pay has stopped sell what they were issued. Returns a sentence about it, or ''. */
export function desert(ctx: HistoryContext, emp: Empire, year: number): string {
  const rng = new PRNG(`${ctx.config.seed}:armies:unpaid:${emp.id}:${year}`), mine = ctx.armies.filter((a) => a.empireId === emp.id);
  for (const a of mine) if (a.kind !== 'guard' && a.kind !== 'drones') a.troops = fine(a.troops * rng.range(0.6, 0.9));
  const worst = mine.filter((a) => a.kind !== 'guard' && a.kind !== 'drones' && a.systemId !== emp.capitalSystemId).sort((a, b) => a.skill - b.skill)[0];
  if (!worst || mine.length < 3 || !rng.chance(0.45)) return '';
  disband(ctx, [worst]);
  if (emp.laws) emp.laws = { ...emp.laws, crime: round3(Math.min(0.85, emp.laws.crime + 0.05)) };
  return ` ${rng.pick([
    `The ${worst.name}, unpaid for ${rng.int(7, 20)} months, sold its transports and went home.`,
    `The ${worst.name} was disbanded because nobody could pay it. Much of its equipment turned up in the hands of smugglers.`,
    `Officers of the ${worst.name} opened its own armory to creditors. It never mustered again.`,
  ])}`;
}

/** The best known army of a nation throws out its officers. Returns it, as it was, or null when there is none. */
/** Raises one army outside the usual count, from people with a reason of their own to fight. */
export function enlist(ctx: HistoryContext, emp: Empire, home: Planet, name: string, troops: number, skill: number, year: number): Army {
  const count = (emp.forces!.count ?? 0) + 1;
  const a: Army = { id: `army-${emp.id}-${count}`, empireId: emp.id, kind: 'line', name, troops: fine(troops), full: fine(troops), skill, raised: year, homeId: home.id, status: 'Garrison', systemId: home.systemId, planetId: home.id, honors: [] };
  emp.forces = { ...emp.forces!, count, field: fine(emp.forces!.field + troops) };
  ctx.armies.push(a);
  return a;
}

export function mutiny(ctx: HistoryContext, emp: Empire): Army | null {
  const a = ctx.armies.filter((x) => x.empireId === emp.id && x.kind !== 'guard').sort(armyRank)[0];
  if (!a) return null;
  disband(ctx, [a]);
  for (const x of ctx.armies) if (x.empireId === emp.id && x.kind !== 'guard') x.troops = fine(x.troops * 0.8);
  return a;
}

/** Soldiers who will not come home, taken from the families that sent them. Returns the dead, in billions. */
export function mournTroops(ctx: HistoryContext, emp: Empire, dead: number, war?: WarRecord): number {
  const p = emp.population;
  if (!p || dead <= 0) return 0;
  const worlds = [...(ctx.empireSystems.get(emp.id) ?? [])].flatMap((id) => ctx.systemById.get(id)!.planets).filter((w) => w.colonyEmpireId === emp.id && w.populationBillions > 0);
  const people = worlds.reduce((n, w) => n + w.populationBillions, 0);
  let lost = 0;
  if (people > 0) for (const w of worlds) lost += killPeople(w, (dead * w.populationBillions) / people, 'war');
  emp.population = { ...p, warDead: round2(p.warDead + lost), reserves: round3(Math.max(0.15, p.reserves * (1 - Math.min(0.5, dead / Math.max(1e-6, p.inService)) * 0.9))) };
  if (war) war.deathsBillions = round2((war.deathsBillions ?? 0) + lost);
  return lost;
}

/** Takes losses, spread evenly. Returns the lives lost, for those that were alive. */
export function bleed(list: Army[], share: number): number {
  let dead = 0;
  for (const a of list) {
    const lost = a.troops * share;
    a.troops = fine(a.troops - lost);
    dead += lost * livesLost(a.kind);
  }
  return dead;
}

/** The soldiers a ruler sleeps behind, and what they did on the night it mattered. */
export function guardAt(ctx: HistoryContext, emp: Empire, year: number, killed: boolean, ruler: string): string {
  const guard = ctx.armies.find((a) => a.empireId === emp.id && a.kind === 'guard');
  if (!guard) return '';
  const loyal = hashString(`${guard.id}:${year}`) % 3 === 0;
  honor(guard, year, loyal ? `Fought for ${ruler} to the end` : `Stood aside when ${ruler} fell`, false);
  if (loyal) guard.troops *= 0.5;
  return loyal ? ` The ${guard.name} fought in the palace until its ammunition was gone.` : ` The ${guard.name} ${killed ? 'had left its posts an hour earlier' : 'stayed in its barracks'}.`;
}

export const honor = (a: Army, year: number, text: string, won: boolean, event?: string) => {
  a.honors.push({ year, text, won, ...(event && { event }) });
  // An old army remembers its victories longest
  if (a.honors.length > 12) a.honors.splice(Math.max(0, a.honors.findIndex((h) => !h.won)), 1);
};
export const disband = (ctx: HistoryContext, gone: Army[]) => {
  for (const a of gone) { const i = ctx.armies.indexOf(a); if (i >= 0) ctx.armies.splice(i, 1); }
};

/** Provinces that leave take their garrisons with them, and any army quartered or raised there chooses a side. */
export function chooseSides(ctx: HistoryContext, emp: Empire, rebel: Empire, land: Set<string>, year: number): Army[] {
  const homes = new Set([...land].flatMap((id) => ctx.systemById.get(id)!.planets.map((p) => p.id)));
  const over: Army[] = [];
  for (const a of ctx.armies) {
    if (a.empireId !== emp.id || a.kind === 'guard') continue;
    const native = homes.has(a.homeId), there = !!a.planetId && homes.has(a.planetId);
    if (!native && !there) continue;
    const mind = hashString(`${a.id}:${rebel.id}`) % 100;
    if (mind < (native && there ? 95 : native ? 55 : 45)) {
      a.empireId = rebel.id;
      a.fleetId = undefined;
      honor(a, year, `Went over to ${rebel.name}`, false);
      over.push(a);
    }
  }
  if (over.length) rebel.forces = { field: 0, garrisons: 0, lift: 0, readiness: 1, count: over.length };
  return over;
}

/** A world is lost to something that takes no prisoners. Returns the armies that died there. */
export function overrun(ctx: HistoryContext, p: Planet): Army[] {
  const there = armiesOn(ctx.armies, p.id);
  p.garrison = undefined;
  disband(ctx, there);
  return there;
}


// ---------------------------------------------------------------- showing them

export const armyWorld = (g: Pick<GalaxyData, 'systems'>, id: string | undefined) => {
  for (const s of g.systems) for (const p of s.planets) if (p.id === id) return p;
  return undefined;
};
/** "aboard the 1st Fleet at Vega", "holding Vega III", for lists and pages. */
export function whereIs(g: Pick<GalaxyData, 'systems' | 'fleets'>, a: Army): string {
  const star = g.systems.find((s) => s.id === a.systemId)?.name, on = armyWorld(g, a.planetId)?.name;
  if (a.status === 'Embarked') return `aboard the ${(g.fleets.find((f) => f.id === a.fleetId)?.name ?? 'fleet').replace(/^The /, '')}${star ? ` at ${star}` : ''}`;
  if (!on) return star ? `at ${star}` : 'in reserve';
  return `${{ Garrison: 'stationed on', Occupying: 'holding occupied', Recovering: 'rebuilding on' }[a.status]} ${on}`;
}
/** The best known first. */
export const armyRank = (a: Army, b: Army) => b.honors.filter((h) => h.won).length - a.honors.filter((h) => h.won).length || b.troops - a.troops || a.id.localeCompare(b.id);
