import type { Army, Empire, GroundFight, HistoryEvent, Planet, StarSystem, WarRecord } from '../types/galaxy';
import { armiesOn, bleed, BROKEN, disband, expedition, honor, liftOf, mournTroops, quarter } from './armies';
import type { HistoryContext } from './context';
import { supplied } from './distance';
import { plural, shortNationName, type Phrasebook } from './narrative';
import { PRNG } from './prng';
import { groundOf, troopQuality, worthOf } from './troops';
import { clamp, formatPeople } from './util';
import { techEffects } from './technology';

/**
 * What follows once the sky above a world is won. Ships can starve a world or burn it, but only
 * soldiers can hold it, so every settled world has to be landed on, and may well throw them out.
 */

/** Share of a people who will take up whatever is at hand, and how much each of them is worth. */
const MILITIA = 0.007, MILITIA_WORTH = 0.4;
/** Those who know the ground, and have had years to dig into it, are worth this many who come down on it. */
const DUG_IN = 1.15;

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function groundRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:landings:${year}`) }));
  return s.rng;
}

/** Everyone who will defend a world, in billions, and what they are worth together. */
export function defendersOf(ctx: Pick<HistoryContext, 'armies' | 'species'>, p: Planet, sys: StarSystem, holder: Empire, invader: Empire) {
  const ground = groundOf(p, sys, holder.id, ctx.species.find((s) => s.id === invader.speciesId));
  const armies = armiesOn(ctx.armies, p.id).filter((a) => a.empireId === holder.id), garrison = p.garrison ?? 0;
  // People who never wanted this government will not die for it, nor against their own kind
  const kin = p.demographics?.[invader.speciesId] ?? 0, creed = p.faithId && p.faithId === invader.stateFaithId && p.faithId !== holder.stateFaithId ? 0.35 : 0;
  const will = clamp(1.15 - (holder.unrest ?? 0) / 50 - (p.occupied ? 0.7 : 0) - (invader.speciesId !== holder.speciesId ? kin * 0.5 : 0) - creed, 0.1, 1.15);
  const militia = p.populationBillions * MILITIA * will * (holder.authority === 'Gestalt' ? 1.6 : 1);
  const quality = troopQuality(holder) * (1 + techEffects(holder).defense * 0.5 + (holder.talents?.attack ?? 0));
  const worth = (armies.reduce((n, a) => n + worthOf(a, ground.city ? 'city' : 'open'), 0) + garrison * 0.85 + militia * MILITIA_WORTH) * quality * ground.holds * DUG_IN * (0.8 + will * 0.2);
  return { ground, armies, garrison, militia, will, worth, heads: armies.reduce((n, a) => n + a.troops, garrison + militia) };
}

export interface Landing {
  /** Lands on every world the enemy holds in a system. Stops at the first that cannot be taken there */
  land(sys: StarSystem, siegeDays?: number): { taken: Planet[]; held: Planet[] };
  fights: GroundFight[];
  /** The armies that took part, on either side, and still exist */
  honors(eventId: string): void;
  /** Armies that were destroyed */
  lost: { army: Army; side: 'attacker' | 'defender' }[];
}

/** Gathers the soldiers for an offensive on one side, and hurries those who can still arrive on the other. */
export function openLanding(ctx: HistoryContext, war: WarRecord, emp: Empire, other: Empire, at: StarSystem, ratio: number, farDays: number, year: number): Landing {
  const rng = groundRng(ctx, year);
  const force = expedition(ctx.armies, emp, liftOf(emp, ctx.fleets));
  const helped = Math.sqrt(clamp(ratio, 0.8, 4));
  const quality = troopQuality(emp) * (1 + techEffects(emp).attack * 0.5 + (emp.talents?.attack ?? 0)) * supplied(farDays / 0.6) * (1.1 + 0.12 * helped);
  const fights: GroundFight[] = [], lost: Landing['lost'] = [], fought = new Map<Army, { side: 'attacker' | 'defender'; won: boolean; at: string }>();
  // Warning comes weeks before the fleet does, so nearby armies are thrown into its path
  const post = [...at.planets].filter((p) => p.colonyEmpireId === other.id && p.populationBillions > 0).sort((a, b) => b.populationBillions - a.populationBillions)[0];
  const days = ctx.chart?.from(at.id), index = ctx.chart?.at;
  if (post) for (const a of ctx.armies) {
    if (a.empireId !== other.id || a.planetId === post.id || a.status === 'Occupying' || (a.kind === 'guard' && at.id !== other.capitalSystemId)) continue;
    const away = days?.[index?.get(a.systemId) ?? -1] ?? Infinity;
    if (away <= 90 && rng.chance(0.5)) quarter(a, post);
  }

  const land = (sys: StarSystem, siegeDays = 0) => {
    const taken: Planet[] = [], held: Planet[] = [];
    const worlds = sys.planets.filter((p) => p.colonyEmpireId === other.id && p.populationBillions > 0).sort((a, b) => b.populationBillions - a.populationBillions);
    for (const p of worlds) {
      const d = defendersOf(ctx, p, sys, other, emp), hunger = 1 - Math.min(0.35, siegeDays / 1400);
      const guess = d.worth * hunger * rng.range(0.6, 1.25);
      // No more go down than the task seems to need
      const sent: Army[] = [];
      let worth = 0;
      for (const a of force) {
        if (worth >= guess * 1.7) break;
        if (a.troops < a.full * BROKEN) continue;
        sent.push(a);
        worth += worthOf(a, 'landing', d.ground.city) * quality * d.ground.comes;
      }
      const landed = sent.reduce((n, a) => n + a.troops, 0);
      const entry = (result: GroundFight['result'], more: Partial<GroundFight>): GroundFight => ({
        planetId: p.id, planet: p.name, result, days: 0, landed: tiny(landed), defended: tiny(d.heads), attackerDead: 0, defenderDead: 0, why: '',
        ...(sent.length && { attackers: sent.slice(0, 4).map((a) => a.name) }), ...(d.armies.length && { defenders: d.armies.slice(0, 4).map((a) => a.name) }), ...more,
      });
      if (!sent.length || worth < guess * 0.65) {
        fights.push(entry('bypassed', { landed: 0, attackers: undefined, why: force.length ? 'A garrison too strong for the troops at hand' : 'Not enough troop ships to attempt a landing' }));
        held.push(p);
        continue;
      }
      const r = (worth * rng.range(0.7, 1.3)) / Math.max(1e-9, d.worth * hunger);
      const settle = () => {
        const share = Math.min(0.12, (p.populationBillions * 0.004 + 0.0004) / Math.max(1e-9, landed));
        p.garrison = tiny(sent.reduce((n, a) => { const left = a.troops * share; a.troops = tiny(a.troops - left); return n + left; }, 0));
        taken.push(p);
      };
      if (r > 5 && !d.armies.length && (d.will < 0.55 || p.populationBillions < 6) && rng.chance(0.65)) {
        fights.push(entry('yielded', { days: rng.int(1, 9), why: d.will < 0.55 ? 'People who would not fight for the old flag' : 'A garrison that saw no use in dying' }));
        settle();
        continue;
      }
      const won = r > 1, close = Math.abs(Math.log(r));
      const length = Math.round(clamp(rng.range(14, 34) * (1 + Math.log10(1 + (landed + d.heads) * 1000) * 0.9) * clamp(1.3 / (0.3 + close), 0.45, 4), 3, 1600));
      const attackerDead = bleed(sent, won ? clamp(0.2 / r ** 1.1 + 0.02, 0.03, 0.32) : clamp(0.62 - r * 0.25, 0.35, 0.6));
      const soldierShare = won ? rng.range(0.3, 0.5) : clamp(0.28 * r, 0.04, 0.35);
      const defenderDead = bleed(d.armies, soldierShare) + (d.garrison + d.militia) * soldierShare;
      mournTroops(ctx, emp, attackerDead, war);
      mournTroops(ctx, other, defenderDead, war);
      const why = won
        ? r > 2.4 ? 'Numbers the defenders could not match' : siegeDays > 200 ? 'Hunger behind the lines' : quality > troopQuality(other) * 1.35 ? 'Better arms and training' : d.will < 0.6 ? 'Defenders with little to fight for' : sent.some((a) => a.kind === 'assault') ? 'Drop troops behind the lines on the first day' : 'Reserves that came down in time'
        : d.ground.best[0] >= 1.15 ? d.ground.best[1] : farDays > 120 ? `Supplies that had to come ${Math.round(farDays)} days` : d.armies.length ? `The stand of the ${d.armies[0].name}` : 'A people in arms';
      fights.push(entry(won ? 'taken' : 'held', { days: length, attackerDead: tiny(attackerDead), defenderDead: tiny(defenderDead), why }));
      for (const a of sent) { a.skill = clamp(a.skill + (won ? 0.09 : 0.05)); fought.set(a, { side: 'attacker', won, at: p.name }); }
      for (const a of d.armies) { a.skill = clamp(a.skill + (won ? 0.05 : 0.1)); fought.set(a, { side: 'defender', won: !won, at: p.name }); }
      const fall = (list: Army[], side: 'attacker' | 'defender') => {
        const gone = list.filter((a) => a.troops < a.full * BROKEN);
        disband(ctx, gone);
        for (const a of gone) { lost.push({ army: a, side }); fought.delete(a); const i = force.indexOf(a); if (i >= 0) force.splice(i, 1); }
      };
      if (won) {
        // Some get away in the last transports. The rest are prisoners
        for (const a of d.armies) a.troops = tiny(a.troops * rng.range(0.05, 0.7));
        fall(d.armies, 'defender');
        const refuge = ctx.systems.find((s) => s.id === other.capitalSystemId && s.id !== sys.id)?.planets.find((x) => x.colonyEmpireId === other.id && x.populationBillions > 0);
        for (const a of d.armies) if (ctx.armies.includes(a) && refuge) quarter(a, refuge);
        fall(sent, 'attacker');
        settle();
      } else {
        p.garrison = tiny(d.garrison * (1 - soldierShare));
        fall(sent, 'attacker');
        fall(d.armies, 'defender');
        held.push(p);
      }
    }
    return { taken, held };
  };
  const honors: Landing['honors'] = (eventId) => {
    for (const [a, f] of fought) honor(a, year, f.side === 'attacker' ? (f.won ? `Took ${f.at} from ${shortNationName(other.name)}` : `Thrown back from ${f.at} by ${shortNationName(other.name)}`) : f.won ? `Held ${f.at} against ${shortNationName(emp.name)}` : `Lost ${f.at} to ${shortNationName(emp.name)}`, f.won, eventId);
  };
  return { land, fights, honors, lost };
}
const tiny = (n: number) => Math.round(n * 1e5) / 1e5;

/** Natives with rifles, or with spears, against people who came from the sky. Returns a sentence, and leaves a garrison. */
export function subdueNatives(ctx: HistoryContext, emp: Empire, p: Planet, age: Planet['techAge'], year: number): string {
  const rng = groundRng(ctx, year), armed = { Bronze: 0.08, Industrial: 0.35, Atomic: 0.7, EarlySpace: 0.9 }[age as string] ?? 0.03;
  const resist = rng.chance(emp.ethics.includes('Xenophile') ? 0.25 : 0.6);
  p.garrison = tiny(p.populationBillions * 0.006);
  if (!resist || p.populationBillions < 0.2) return '';
  const dead = p.populationBillions * armed * rng.range(0.004, 0.02), days = Math.round(rng.range(20, 90) * (1 + armed * 6));
  p.populationBillions = Math.max(0.05, p.populationBillions - dead);
  const best = ctx.armies.filter((a) => a.empireId === emp.id && a.kind !== 'guard')[0];
  if (best) honor(best, year, `Put down the resistance on ${p.name}`, true);
  return ` ${best ? `The ${best.name}` : 'The landing force'} needed ${days} days to end organized resistance${dead >= 0.001 ? `, at a cost of ${formatPeople(dead)} native lives` : ''}.`;
}

// ---------------------------------------------------------------- telling it

const span = (days: number) => (days < 60 ? plural(days, 'day') : days < 700 ? `${Math.round(days / 30)} months` : `${(days / 365).toFixed(1)} years`);
const soldiers = (n: number) => `${formatPeople(n).replace(/T$/, ' trillion').replace(/B$/, ' billion').replace(/M$/, ' million')} soldiers`;

/** The landing worth telling: the one that failed, or else the hardest. */
export const hardest = (fights: GroundFight[]) =>
  [...fights].sort((a, b) => rank(b) - rank(a))[0] as GroundFight | undefined;
const rank = (f: GroundFight) => (f.result === 'held' ? 1e6 : f.result === 'bypassed' ? 5e5 : 0) + f.attackerDead + f.defenderDead + f.days / 1e6;

/** Two or three sentences on what happened on the ground, for the account of a battle. */
export function tellGround(book: Phrasebook, l: Landing, emp: Empire): string {
  const f = hardest(l.fights);
  if (!f) return '';
  const e = shortNationName(emp.name), a = f.attackers?.[0], d = f.defenders?.[0];
  const lead = a ? `the ${a}` : `troops of ${e}`, dead = f.attackerDead + f.defenderDead;
  const toll = dead >= 0.0005 ? `${formatPeople(dead).replace(/B$/, ' billion').replace(/M$/, ' million')} soldiers died` : 'the dead numbered in the thousands';
  const line =
    f.result === 'bypassed' ? book.pick('ground-bypassed', [
      `${f.planet} was left alone behind its garrison, blockaded but not taken.`,
      `Nobody landed on ${f.planet}. Staff officers of ${e} counted its defenders twice and asked for more transports.`,
      `${e} held the orbit of ${f.planet} for months without the soldiers to go down.`,
    ])
    : f.result === 'yielded' ? book.pick('ground-yielded', [
      `The garrison of ${f.planet} surrendered ${f.days === 1 ? 'on the first day' : `within ${plural(f.days, 'day')}`} of the landing.`,
      `${f.planet} opened its ports without a shot fired on the ground.`,
      `Local authorities on ${f.planet} met the first landing craft with keys and an inventory.`,
    ])
    : f.result === 'held' ? book.pick('ground-held', [
      `${upper(lead)} landed on ${f.planet} with ${soldiers(f.landed)} and was withdrawn after ${span(f.days)}. ${upper(toll)}.`,
      `The landing on ${f.planet} failed. ${d ? `The ${d}` : 'Its garrison'} held for ${span(f.days)} against ${soldiers(f.landed)}, and ${toll}.`,
      `${soldiers(f.landed)} went down to ${f.planet}. ${upper(span(f.days))} later the last of them were lifted off, and ${toll}.`,
    ])
    : book.pick('ground-taken', [
      `${upper(lead)} took ${f.planet} in ${span(f.days)} of fighting on the ground. ${upper(toll)}.`,
      `On ${f.planet}, ${soldiers(f.defended)} faced ${soldiers(f.landed)}. It took ${span(f.days)}, and ${toll}.`,
      `${f.planet} fell to ${lead} after ${span(f.days)}${d ? `, and with it the ${d}` : ''}. ${upper(toll)}.`,
      `The fight for ${f.planet} went on for ${span(f.days)} after the orbit was lost, and ${toll}.`,
    ]);
  const gone = l.lost[0]?.army;
  return ` ${line}${gone ? ` The ${gone.name}, raised in Year ${gone.raised}, was ${l.lost[0].side === 'attacker' ? 'destroyed there' : 'wiped out'}${gone.honors.filter((h) => h.won).length >= 3 ? ` after ${plural(gone.honors.filter((h) => h.won).length, 'victory', 'victories')}` : ''}.` : ''}`;
}
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const landingTitle = (f: GroundFight | undefined, place: string) => (f?.result === 'held' ? `Failed Landing on ${f.planet}` : `Blockade of ${f?.planet ?? place}`);
/** "Took X after 40 days", for lists. */
export const fightNote = (f: GroundFight) =>
  f.result === 'bypassed' ? `${f.planet} was not attempted` : f.result === 'yielded' ? `${f.planet} surrendered` : f.result === 'held' ? `${f.planet} held out for ${span(f.days)}` : `${f.planet} fell in ${span(f.days)}`;

/** Every landing of a war that was fought out, the costliest first. */
export const landingsIn = (events: HistoryEvent[]) =>
  events.flatMap((e) => (e.battle?.ground ?? []).filter((f) => f.result === 'taken' || f.result === 'held').map((f) => ({ e, f })))
    .sort((a, b) => b.f.attackerDead + b.f.defenderDead - a.f.attackerDead - a.f.defenderDead);
