import type { Empire, HistoryEvent, Planet, StarSystem, TreatyClause, WarRecord } from '../types/galaxy';
import { giveHostage } from './diplomacy';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { reasons } from './causes';
import { given, latest } from './motives';
import { isBattle, ordinalWord, plural, shortNationName } from './narrative';
import { armiesOn, disband, honor, mournTroops, troopsOn } from './armies';
import { fightNote } from './landings';
import { surrenderShips } from './navy';
import { killPeople } from './population';
import { heldHolyWorld } from './religion';
import { wallsOf } from './specialties';
import { PRNG } from './prng';
import { clamp, formatPeople, pairKey } from './util';

/**
 * What happens to a place between the battle for it and the peace: sieges, occupation, and risings,
 * and the clauses of the treaty that settles who keeps what.
 */

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function warRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:campaigns:${year}`) }));
  return s.rng;
}

// ---------------------------------------------------------------- sieges

/** Days that a strong place holds out, or 0 if there was nothing to besiege. `ratio` is how far the attacker outmatches it. */
export function layBesiege(ctx: HistoryContext, war: WarRecord, at: StarSystem, holder: Empire, ratio: number, year: number): number {
  const most = Math.max(0, ...at.planets.map((p) => (p.colonyEmpireId === holder.id ? p.populationBillions : 0)));
  const walls = wallsOf(at, holder.id);
  if (!(at.id === holder.capitalSystemId || walls > 0 || most >= 14) || ratio > 4) return 0;
  const rng = warRng(ctx, year), days = Math.round((rng.range(60, 420) * (1 + walls * 2)) / Math.max(1, ratio - 0.2));
  if (days >= 150) {
    // Hunger does more than the guns
    for (const p of at.planets) if (p.colonyEmpireId === holder.id) war.deathsBillions = (war.deathsBillions ?? 0) + killPeople(p, p.populationBillions * Math.min(0.06, days / 12000), 'war');
    addUnrest(holder, 2, `The siege of ${at.name}`);
  }
  return days;
}

export const siegeText = (days: number, place: string) =>
  days <= 0 ? '' : days < 90 ? ` ${place} surrendered after a siege of ${days} days.` : days < 365 ? ` The siege of ${place} lasted ${days} days, and rations were cut four times.` : ` ${place} held out for ${(days / 365).toFixed(1)} years before food reserves collapsed and the garrison capitulated.`;

// ---------------------------------------------------------------- occupation

/** Notes that an army holds a place it has not yet been given by treaty. */
export function occupy(war: WarRecord, taken: StarSystem[], from: Empire, by: Empire, year: number) {
  war.taken ??= [];
  for (const s of taken) {
    // Taking back what the enemy took is not an occupation
    const back = war.taken.find((t) => t.systemId === s.id && t.until === undefined);
    if (back) back.until = year;
    const freed = back?.from === by.id;
    if (!freed) war.taken.push({ systemId: s.id, from: back?.from ?? from.id, by: by.id, year });
    for (const p of s.planets) {
      if (p.colonyEmpireId === by.id && p.populationBillions > 0) p.occupied = freed ? undefined : { warId: war.id, from: back?.from ?? from.id, since: year };
    }
  }
}
const heldNow = (ctx: HistoryContext, war: WarRecord) =>
  (war.taken ?? []).filter((t) => t.until === undefined && ctx.systemById.get(t.systemId)?.empireId === t.by);

/** Gives a star, with everything of one nation's in it, to another. */
export function handOver(ctx: HistoryContext, actions: EpochActions, systemId: string, from: string, to: string) {
  const s = ctx.systemById.get(systemId)!;
  for (const p of s.planets) if (p.colonyEmpireId === from) {
    p.colonyEmpireId = to;
    p.garrison = undefined;
  }
  for (const st of s.stations) if (st.empireId === from) st.empireId = to;
  if (s.empireId === from) {
    s.empireId = to;
    s.isCapital = false;
  }
  actions.syncSystem(s);
}

/** Occupied people are watched, taxed, and resisted by. Sometimes they throw the garrison out. */
export function stepOccupations(ctx: HistoryContext, actions: EpochActions, year: number) {
  const rng = warRng(ctx, year), open = new Set(ctx.wars.filter((w) => w.endYear === null).map((w) => w.id));
  for (const e of ctx.empires) if (e.fleetLimit && e.fleetLimit.until <= year) e.fleetLimit = undefined;
  for (const s of ctx.systems) for (const p of s.planets) if (p.occupied && !open.has(p.occupied.warId)) p.occupied = undefined;
  for (const war of ctx.wars) {
    if (war.endYear !== null) continue;
    const held = heldNow(ctx, war).filter((t) => t.year < year);
    const garrisons = new Map<string, number>();
    for (const t of held) garrisons.set(t.by, (garrisons.get(t.by) ?? 0) + 1);
    for (const [id, n] of garrisons) addUnrest(ctx.empireById.get(id)!, Math.min(4, n * 0.5), `Garrisons in ${plural(n, 'occupied system')}`, ctx.events.find((e) => e.warId === war.id)?.id);
    for (const t of held) {
      const from = ctx.empireById.get(t.from), by = ctx.empireById.get(t.by)!, s = ctx.systemById.get(t.systemId)!;
      if (!from || !isNation(from) || !isNation(by) || (ctx.empireSystems.get(by.id)?.size ?? 0) < 3) continue;
      const near = (ctx.adj.get(s.id) ?? []).some((n) => ctx.empireSystems.get(from.id)?.has(n));
      const people = s.planets.reduce((n, p) => n + (p.occupied ? p.populationBillions : 0), 0);
      if (!near || people < 1) continue;
      // How many of them there are to each person they watch decides who dares what
      const watch = s.planets.filter((p) => p.occupied), troops = watch.reduce((n, p) => n + troopsOn(ctx.armies, p), 0), hold = troops / (people * 0.006);
      if (!rng.chance(clamp(0.13 - hold * 0.05, 0.015, 0.13))) {
        if (hold > 1 && people >= 8 && rng.chance(0.03)) crush(ctx, war, s, watch, by, from, year, year - t.year, rng);
        continue;
      }
      const lost = watch.flatMap((p) => armiesOn(ctx.armies, p.id)).filter((a) => a.empireId === by.id);
      mournTroops(ctx, by, troops * 0.3, war);
      handOver(ctx, actions, s.id, by.id, from.id);
      t.until = year;
      for (const p of s.planets) p.occupied = undefined;
      // An army that lets this happen is seldom sent out again
      for (const a of lost) a.troops *= 0.4;
      const broken = lost.filter((a) => a.troops < a.full * 0.2);
      disband(ctx, broken);
      war.score = Math.max(-100, Math.min(100, war.score + (by.id === war.aggressorId || war.aggressorAllyIds.includes(by.id) ? -6 : 6)));
      pushEvent(ctx, year, 'war', `The ${s.name} Rising`, ctx.phrases.pick('rising', [
        `Dock crews at ${s.name} locked the garrison of ${by.name} into its own barracks and signaled the fleet of ${from.name}. The occupation had lasted ${year - t.year} years.`,
        `${year - t.year} years of curfew at ${s.name} ended in one night. By morning the flag of ${from.name} was back on the harbor tower.`,
        `The resistance at ${s.name} had been printing maps of every guard post for years. When it rose, the garrison of ${by.name} held out for less than a week.`,
      ]) + (broken[0] ? ` The ${broken[0].name} was disarmed and never raised again.` : ''), { empireId: from.id, secondaryEmpireId: by.id, systemId: s.id, quadrantId: s.quadrantId, warId: war.id, causes: reasons(given(`Its capture by ${shortNationName(by.name)}`, latest(ctx, year, 1000, (e) => e.warId === war.id && e.systemId === s.id && isBattle(e))), { text: `${year - t.year} years under a garrison` }) });
    }
  }
}

/** A rising that met more soldiers than it had counted on. */
function crush(ctx: HistoryContext, war: WarRecord, s: StarSystem, watch: Planet[], by: Empire, from: Empire, year: number, held: number, rng: PRNG) {
  const world = [...watch].sort((a, b) => b.populationBillions - a.populationBillions)[0], army = armiesOn(ctx.armies, world.id)[0];
  const dead = killPeople(world, world.populationBillions * rng.range(0.004, 0.02), 'war');
  war.deathsBillions = Math.round(((war.deathsBillions ?? 0) + dead) * 100) / 100;
  const who = army ? `the ${army.name}` : `the garrison of ${by.name}`;
  const id = pushEvent(ctx, year, 'war', `Rising Crushed on ${world.name}`, ctx.phrases.pick('crushed', [
    `Dockers and students on ${world.name} held four districts for nine days before ${who} retook them, building by building. ${formatPeople(dead)} people died.`,
    `The rising on ${world.name} was betrayed a week early. ${who.charAt(0).toUpperCase()}${who.slice(1)} was waiting, and ${formatPeople(dead)} people were killed in the reprisals.`,
    `${formatPeople(dead)} people died when ${who} shelled the quarters of ${world.name} that had raised the colors of ${from.name}.`,
  ]), { empireId: by.id, secondaryEmpireId: from.id, systemId: s.id, quadrantId: s.quadrantId, warId: war.id, causes: reasons({ text: `${held} years under a garrison` }, { text: `${formatPeople(troopsOn(ctx.armies, world))} soldiers on the streets` }) });
  if (army) honor(army, year, `Crushed the rising on ${world.name}`, true, id);
  addUnrest(by, 2, `Killings on ${world.name}`, id);
}

// ---------------------------------------------------------------- peace

export interface Peace { clauses: TreatyClause[]; kept: number; returned: number; quiet: number }
/**
 * Writes the clauses of a treaty and carries them out. `won` is null when nobody did.
 * `main` is what the victor asked for, when that was something other than land.
 */
export function drawUpPeace(ctx: HistoryContext, actions: EpochActions, war: WarRecord, won: Empire | null, lost: Empire, main: string | null, year: number): Peace {
  const rng = warRng(ctx, year), clauses: TreatyClause[] = [];
  const name = (id: string) => shortNationName(ctx.empireById.get(id)!.name);
  const winners = won && (won.id === war.aggressorId ? [war.aggressorId, ...war.aggressorAllyIds] : [war.defenderId, ...war.defenderAllyIds]);
  const land = war.goal === 'Conquest' || war.goal === 'Resource' || war.goal === 'Trade Route' || war.goal === 'Holy War' || war.goal === 'Reunification' || war.goal === 'Independence';
  // A stalemate either restores the old borders or accepts the new ones
  const restore = !won && rng.chance(0.5);
  const giveBack: typeof war.taken = [], keep: typeof war.taken = [];
  for (const t of heldNow(ctx, war)) {
    const from = ctx.empireById.get(t.from);
    const able = from && isNation(from) && (ctx.empireSystems.get(t.by)?.size ?? 0) > 1;
    const back = winners ? !winners.includes(t.by) || (won!.id === war.aggressorId && !land && rng.chance(0.7)) : restore;
    (able && back ? giveBack : keep).push(t);
  }
  const list = (ts: NonNullable<typeof war.taken>) => {
    const names = ts.map((t) => ctx.systemById.get(t.systemId)!.name);
    return names.length > 4 ? `${names.slice(0, 3).join(', ')}, and ${names.length - 3} more` : names.join(', ').replace(/, ([^,]+)$/, ' and $1');
  };
  const group = (ts: NonNullable<typeof war.taken>, by: (t: (typeof ts)[number]) => string) => [...new Set(ts.map(by))].map((k) => ts.filter((t) => by(t) === k));
  if (main) clauses.push({ kind: 'main', text: main });
  for (const ts of group(keep, (t) => `${t.from}|${t.by}`)) {
    if (ts[0].from === ts[0].by || !ctx.empireById.has(ts[0].from)) continue;
    clauses.push({ kind: 'cession', text: `${name(ts[0].from)} gave up its claim to ${list(ts)}, held by ${name(ts[0].by)}`, systemIds: ts.map((t) => t.systemId) });
  }
  for (const ts of group(giveBack, (t) => `${t.from}|${t.by}`)) {
    for (const t of ts) {
      handOver(ctx, actions, t.systemId, t.by, t.from);
      t.until = year;
    }
    clauses.push({ kind: 'return', text: `${name(ts[0].by)} withdrew from ${list(ts)}, which went back to ${name(ts[0].from)}`, systemIds: ts.map((t) => t.systemId) });
  }
  let quiet = 0;
  if (won) {
    const w = shortNationName(won.name), l = shortNationName(lost.name);
    if (!main?.includes('reparations')) clauses.push({ kind: 'reparations', text: `${l} paid ${w} for the cost of the war` });
    if (!lost.overlordId && ((ctx.empireSystems.get(lost.id)?.size ?? 0) >= 8 && (war.goal === 'Containment' || rng.chance(0.35)))) {
      const until = year + rng.int(2, 4) * 25;
      lost.fleetLimit = { share: 0.65, until, by: won.id };
      clauses.push({ kind: 'fleets', text: `${l} kept no more than two thirds of its fleet until Year ${until}${surrenderShips(ctx, won, lost, year)}`, until });
    }
    const holy = heldHolyWorld(ctx, won, lost);
    if (holy) {
      ctx.warGrievances.set(pairKey(won.id, lost.id), (ctx.warGrievances.get(pairKey(won.id, lost.id)) ?? 0) * 0.7);
      addUnrest(won, -4);
      clauses.push({ kind: 'pilgrims', text: `Pilgrims from ${w} could visit the ${holy.holy.name} freely` });
    }
    if ((won.authority === 'Megacorp' || war.goal === 'Trade Route' || war.goal === 'Resource') && !lost.overlordId) {
      ctx.trustMap.set(pairKey(won.id, lost.id), Math.min(35, (ctx.trustMap.get(pairKey(won.id, lost.id)) ?? 0) + 6));
      clauses.push({ kind: 'trade', text: `Harbors of ${l} were opened to the merchants of ${w}, free of toll` });
    }
  } else if (rng.chance(0.4)) {
    quiet = 50;
    clauses.push({ kind: 'border', text: 'Neither side could keep warships within one jump of the border' });
  }
  const kept = won && giveHostage(ctx, won, lost, year);
  if (kept) clauses.push({ kind: 'hostage', text: kept });
  const freed = ctx.figures.filter((f) => f.captive === war.id);
  for (const f of freed) {
    f.captive = undefined;
    if (f.died === null || f.died > year) f.deeds.push({ year, text: 'Released when peace was signed' });
  }
  const alive = freed.filter((f) => f.died === null || f.died > year);
  if (alive.length) clauses.push({ kind: 'prisoners', text: `Prisoners went home, ${alive.map((f) => f.name).join(' and ')} among them` });
  return { clauses, kept: keep.filter((t) => winners?.includes(t.by) && !winners.includes(t.from)).length, returned: giveBack.length, quiet };
}

// ---------------------------------------------------------------- telling it

export interface Campaign {
  name: string;
  /** Nation on the attack */
  by: string;
  from: number;
  to: number;
  battles: HistoryEvent[];
  leaderId?: string;
  taken: number;
}
const surname = (n: string) => n.split(' ').filter((w) => !/^[IVXL]+$/.test(w)).at(-1)!;
/** Splits a war into the offensives it was fought in: one attacker, one commander, no long pause. */
export function campaignsOf(events: HistoryEvent[], leaders: Map<string, { name: string }>, systems: Map<string, StarSystem>): Campaign[] {
  const out: Campaign[] = [];
  for (const e of events) {
    if (!isBattle(e) || !e.battle) continue;
    const { attackerId: by } = e.battle, led = e.battle.leaders?.[by === e.empireId ? 0 : 1] ?? undefined;
    const last = out.filter((c) => c.by === by).at(-1);
    const same = last && e.year - last.to <= 25 && (!led || !last.leaderId || led === last.leaderId) && last.battles.length < 8;
    const c: Campaign = same ? last : { name: '', by, from: e.year, to: e.year, battles: [], taken: 0 };
    if (!same) out.push(c);
    c.battles.push(e);
    c.to = e.year;
    c.leaderId ??= led;
    if (by === e.empireId) c.taken += e.battle.systemsTaken;
  }
  const used = new Map<string, number>();
  for (const c of out) {
    const leader = c.leaderId && leaders.get(c.leaderId);
    const place = systems.get((c.battles.find((e) => e.empireId === c.by) ?? c.battles[0]).systemId ?? '')?.name ?? 'Border';
    const base = leader ? `${surname(leader.name)}’s Campaign` : `${place} Offensive`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    c.name = n > 1 ? `${ordinalWord(n)} ${base}` : base;
  }
  return out;
}
/** What a battle was fought with, in a few words. */
export function battleNote(e: HistoryEvent): string {
  const b = e.battle;
  if (!b) return '';
  return [
    b.forces && `${b.forces[0].toLocaleString('en-US')} against ${b.forces[1].toLocaleString('en-US')} in fleet power`,
    b.siegeDays && `a siege of ${b.siegeDays} days`,
    ...(b.ground ?? []).slice(0, 2).map(fightNote),
    b.supplyDays !== undefined && b.supplyDays >= 20 && `attackers ${b.supplyDays} days from their docks`,
  ].filter(Boolean).join(', ');
}
