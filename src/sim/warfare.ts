import { landOdds } from './armies';
import { heldHolyWorld, zealForWar } from './religion';
import { reasons } from './causes';
import { newsDays } from './distance';
import { moneyTroubles, payReparations, wants } from './finance';
import { GOODS } from './goods';
import { breakOff, disputedStar, sworn, warGrounds } from './diplomacy';
import type { Cause, Empire, HistoryEvent, Planet, WarGoal, WarRecord, WarResult } from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { pairKey } from './util';
import { tierOf } from './roads';
import { claimOn } from './dynasties';
import { drawUpPeace } from './campaigns';
import { currentRuler, installClaimant, rulerHas } from './leaders';
import { worldsOf } from './population';
import { prizeOf } from './specialize';
import { isBattle, ordinalName, plural, possessive, shortNationName, WAR_EPITHETS, withArticle } from './narrative';

export const isOpen = (w: WarRecord) => w.endYear === null;
export const aggressorSide = (w: WarRecord) => [w.aggressorId, ...w.aggressorAllyIds];
export const defenderSide = (w: WarRecord) => [w.defenderId, ...w.defenderAllyIds];

/** The open war in which these two nations stand on opposite sides, if there is one. */
export function warBetween(ctx: HistoryContext, a: string, b: string): WarRecord | undefined {
  return ctx.wars.find((w) => {
    if (!isOpen(w)) return false;
    const agg = aggressorSide(w);
    const def = defenderSide(w);
    return (agg.includes(a) && def.includes(b)) || (agg.includes(b) && def.includes(a));
  });
}

export const openWarsOf = (ctx: HistoryContext, id: string) =>
  ctx.wars.filter((w) => isOpen(w) && (aggressorSide(w).includes(id) || defenderSide(w).includes(id)));

/** A peace treaty binds everyone who fought, and only against the people they fought. */
export function truceUntil(ctx: HistoryContext, a: string, b: string): number {
  let until = -1;
  for (const w of ctx.wars) {
    if (w.truceUntil === null || w.truceUntil <= until) continue;
    const agg = aggressorSide(w);
    const def = defenderSide(w);
    if ((agg.includes(a) && def.includes(b)) || (agg.includes(b) && def.includes(a))) until = w.truceUntil;
  }
  return until;
}

export function alliedStrength(ctx: HistoryContext, war: WarRecord, side: 'aggressor' | 'defender', except: string, actions: EpochActions): number {
  const ids = side === 'aggressor' ? aggressorSide(war) : defenderSide(war);
  return ids.reduce((sum, id) => {
    const e = ctx.empireById.get(id);
    return e && e.id !== except && isNation(e) ? sum + actions.combatPowerOf(e) * 0.22 : sum;
  }, 0);
}

/** The busiest main road running from `a` into `d`: its name, or a description when it has none. */
function prizeRoad(ctx: HistoryContext, a: Empire, d: Empire): string | null {
  let best: { from: string; to: string; traffic: number } | null = null;
  for (const l of ctx.lanes.values()) {
    if (tierOf(l) < 3) continue;
    const owners = [ctx.systemById.get(l.from)?.empireId, ctx.systemById.get(l.to)?.empireId];
    if (owners.includes(a.id) && owners.includes(d.id) && (l.traffic ?? 0) > (best?.traffic ?? 0)) best = { ...l, traffic: l.traffic ?? 0 };
  }
  if (!best) return null;
  const { from, to } = best;
  const route = ctx.majorRoutes.find((r) => r.endedYear === null && r.systemIds.includes(from) && r.systemIds.includes(to));
  return route?.name ?? `road from ${ctx.systemById.get(from)!.name} to ${ctx.systemById.get(to)!.name}`;
}

function chooseGoal(ctx: HistoryContext, a: Empire, d: Empire): WarGoal {
  const size = (e: Empire) => ctx.empireSystems.get(e.id)?.size ?? 0;
  const threat = Math.abs(a.relations?.[d.id]?.factors.expansionThreat ?? 0);
  const faithsClash = !!a.stateFaithId && !!d.stateFaithId && a.stateFaithId !== d.stateFaithId;
  const zeal = rulerHas(a, 'Zealot') || a.ethics.includes('Spiritualist');
  const hungry = (a.economy?.prices?.food ?? 100) >= 150 && (d.economy?.net.food ?? 0) > 2;
  const canSubjugate = !a.overlordId && !d.overlordId && size(d) >= 2 && size(d) <= 18 && size(a) >= size(d) * 1.4;
  return ctx.rng.pickWeighted<WarGoal>([
    { value: 'Conquest', weight: a.doctrine === 'Galactic Conqueror' || rulerHas(a, 'Conqueror') ? 4 : 1.6 + (hungry ? 1.6 : 0) + (disputedStar(ctx, a, d) ? 2.5 : 0) },
    { value: 'Subjugation', weight: canSubjugate ? (a.authority === 'Imperial' || a.authority === 'Megacorp' ? 3 : 1.6) : 0 },
    { value: 'Humiliation', weight: a.rivals.includes(d.id) ? 1.4 : 0.3 },
    { value: 'Holy War', weight: faithsClash ? (zeal ? 3.5 : 0.6) * zealForWar(ctx, a) + (heldHolyWorld(ctx, a, d) ? 4 : 0) : 0 },
    { value: 'Trade Route', weight: prizeRoad(ctx, a, d) ? (a.authority === 'Megacorp' ? 5 : 2.6) : 0 },
    { value: 'Resource', weight: wants(a, d) ? (a.authority === 'Megacorp' ? 4 : 2.4) : 0 },
    { value: 'Succession', weight: claimOn(ctx, a, d) ? 7 : 0 },
    { value: 'Containment', weight: threat >= 14 && size(d) > size(a) ? 3 : 0 },
  ]);
}

function warName(ctx: HistoryContext, goal: WarGoal, a: Empire, d: Empire, place: string): string {
  const [as, ds] = [shortNationName(a.name), shortNationName(d.name)];
  if (goal === 'Independence') return `${as} War of Independence`;
  if (goal === 'Reunification') return `${ds} Secession War`;
  if (goal === 'Succession') return `War of the ${ds} Succession`;
  const prior = ctx.wars.find(
    (w) =>
      ((w.aggressorId === a.id && w.defenderId === d.id) || (w.aggressorId === d.id && w.defenderId === a.id)) &&
      w.goal !== 'Independence' && w.goal !== 'Reunification'
  );
  // Old enemies fight the second war of the same name, not a new one
  const { rng } = ctx;
  const good = goal === 'Resource' ? wants(a, d) : undefined;
  if (prior && !(good && prior.goal !== 'Resource')) return prior.baseName;
  if (good) return `${GOODS[good].war} War`;
  if (goal === 'Holy War' && rng.chance(0.6)) return `${heldHolyWorld(ctx, a, d)?.planet.name ?? place} Crusade`;
  const star = goal === 'Conquest' && disputedStar(ctx, a, d);
  if (star && rng.chance(0.6)) return `${star.name} War`;
  const road = goal === 'Trade Route' ? prizeRoad(ctx, a, d) : null;
  if (road && !road.startsWith('road')) return `War for the ${road}`;
  if (goal === 'Containment' && rng.chance(0.5)) return `War of the ${ds} Coalition`;
  return rng.pick([`${rng.pick(WAR_EPITHETS)} War`, `${place} War`, `${as}–${ds} War`]);
}

const CAUSE: Record<WarGoal, (a: string, d: string, good: string) => string | string[]> = {
  Resource: (a, d, good) => [
    `${d} controlled the only ${good} within reach of ${a}, and had raised the price again.`,
    `Factories in ${a} could not run without ${good}, and ${d} would not sell on terms that ${a} would accept.`,
    `Resource surveys within ${a} confirmed no viable ${good} deposits, while ${d} held major reserves.`,
  ],
  Conquest: (a, d) => [
    `The aim was plain: the border worlds of ${d}.`,
    `A disputed survey line gave ${a} the pretext it had been looking for.`,
    `${a} published a map that already showed the border worlds of ${d} in its own colors.`,
    `Shipyards across ${a} had been preparing for a decade.`,
  ],
  Subjugation: (a, d) => `${a} demanded that ${d} accept it as overlord, and was refused.`,
  Humiliation: (a, d) => [
    `${a} sought no territory, only to break ${d}'s naval standing and extract reparations.`,
    `Following the expulsion of its diplomatic mission, ${a} mobilized fleets to force a formal concession from ${d}.`,
  ],
  'Holy War': (a, d) => `Religious authorities in ${a} declared the state faith of ${d} heretical and authorized military action.`,
  'Trade Route': (a, d) => [
    `${a} had tired of paying ${d} for the use of the main road between them.`,
    `Tolls at the harbors of ${d} had doubled twice in a decade, and the merchants of ${a} wanted the gates themselves.`,
    `The busiest lane in the region crossed the border of ${d}, and ${a} meant to own both ends.`,
  ],
  Containment: (a, d) => `Intelligence assessments in ${a} projected that further delay would leave ${d} too strong to check.`,
  Succession: (a, d) => [
    `The ruling house of ${a} claimed the throne of ${d} by descent.`,
    `Jurists in ${a} revived a generations-old dynastic marriage treaty to assert a formal claim to the throne of ${d}.`,
  ],
  Independence: (a, d) => `${a} would no longer be a subject of ${d}.`,
  Reunification: (a) => `${a} did not recognize the secession, and called the campaign a police action.`,
};

/** What lay behind a war: the aim, an earlier war, and what each side feared. */
function groundsFor(ctx: HistoryContext, a: Empire, d: Empire, goal: WarGoal, war: WarRecord): Cause[] {
  const [as, ds] = [shortNationName(a.name), shortNationName(d.name)];
  const good = wants(a, d), holy = heldHolyWorld(ctx, a, d);
  const ruler = currentRuler(a);
  const last = [...ctx.wars].reverse().find((w) => w !== war && w.endYear !== null && [w.aggressorId, w.defenderId].includes(a.id) && [w.aggressorId, w.defenderId].includes(d.id));
  const peace = last && [...ctx.events].reverse().find((e) => e.warId === last.id && e.title.includes('Treaty of'));
  const threat = Math.abs(a.relations?.[d.id]?.factors.expansionThreat ?? 0);
  const envied = goal === 'Conquest' || goal === 'Subjugation' ? worldsOf(ctx, d).filter((p) => p.character?.renown && prizeOf(p) >= 18).sort((x, y) => prizeOf(y) - prizeOf(x))[0] : undefined;
  const hawks = a.factions?.find((f) => f.ruling && f.kind === 'Hawks');
  const general = ctx.figures.find((f) => f.empireId === a.id && f.role === 'general' && f.died === null && (f.record?.[0] ?? 0) >= 2);
  const heat = worldsOf(ctx, a).reduce<Planet | undefined>((top, p) => ((p.climate?.warming ?? 0) > (top?.climate?.warming ?? 5) ? p : top), undefined);
  const freed = a.laws?.level.labor === 2 && d.laws?.level.labor === 0;
  return reasons(
    warGrounds(ctx, a, d, war.startYear),
    goal === 'Resource' && !!good && { text: `${GOODS[good].name} that ${as} could not get elsewhere` },
    goal === 'Trade Route' && { text: `Control of the ${(prizeRoad(ctx, a, d) ?? 'main road').replace(/^The /, '')}` },
    goal === 'Holy War' && { text: 'Rival state faiths' },
    goal === 'Holy War' && !!holy && { text: `The ${holy.holy.name}, held by unbelievers`, event: [...ctx.events].reverse().find((e) => e.title.includes(`Pilgrims Barred from ${holy.planet.name}`))?.id },
    goal === 'Succession' && { text: 'A claim by descent' },
    !!last && { text: `Scores left from ${last.name.replace(/^The /, 'the ')}`, ...(peace && { event: peace.id }) },
    threat >= 14 && { text: `Fear of how fast ${ds} was growing` },
    goal === 'Conquest' && !!ruler && rulerHas(a, 'Conqueror') && { text: `The ambition of ${ruler.title} ${ruler.name}` },
    !!envied && { text: `Envy of the ${envied.character!.renown!.title.replace(/^The /, '')}` },
    (a.economy?.prices?.food ?? 100) >= 140 && !!heat && { text: `Harvests lost as ${heat.name} grew hotter`, event: [...ctx.events].reverse().find((e) => e.systemId === heat.systemId && e.title.startsWith('The Warming of'))?.id },
    !!hawks && { text: `The ${hawks.name.replace(/^The /, '')}, in power in ${as}` },
    freed && { text: `Slaves who fled from ${ds} and told ${as} what they had seen`, event: a.laws?.event?.labor },
    !!general && { text: `Confidence in ${general.name}, winner of ${general.record![0]} battles`, event: general.deeds.at(-1)?.event },
    landOdds(ctx, a, d) >= 1.12 && { text: `Too few soldiers on the worlds of ${ds}` },
    a.rivals.includes(d.id) && !last && { text: `Bad blood between ${as} and ${ds}` },
    (a.economy?.net.food ?? 5) < 1 && { text: `Too little food in ${as}` },
    a.doctrine === 'Galactic Conqueror' && { text: `A state built for expansion` },
  );
}

/** Opens a war, calls allies in on both sides, and records why it began. */
export function declareWar(
  ctx: HistoryContext,
  actions: EpochActions,
  a: Empire,
  d: Empire,
  year: number,
  forcedGoal?: WarGoal
): WarRecord {
  const { rng } = ctx;
  const goal = forcedGoal ?? chooseGoal(ctx, a, d);
  const place = ctx.systemById.get(d.capitalSystemId)?.name ?? shortNationName(d.name);
  const baseName = warName(ctx, goal, a, d, place);
  const war: WarRecord = {
    id: `w-${ctx.wars.length}-${year}`,
    name: `The ${ordinalName(baseName, ctx.usedWarNames)}`,
    baseName,
    goal,
    aggressorId: a.id,
    defenderId: d.id,
    aggressorAllyIds: [],
    defenderAllyIds: [],
    startYear: year,
    endYear: null,
    score: 0,
    aggressorExhaustion: 0,
    defenderExhaustion: 0,
    result: null,
    terms: null,
    truceUntil: null,
  };

  const free = (e: Empire, foe: Empire) =>
    !actions.areInSameBloc(e, foe) && truceUntil(ctx, e.id, foe.id) <= year && !warBetween(ctx, e.id, foe.id);
  if (goal !== 'Independence' && goal !== 'Reunification') {
    for (const e of ctx.empires) {
      if (!isNation(e) || e === a || e === d) continue;
      const helpsD =
        d.overlordId === e.id || e.overlordId === d.id ? 0.85
        : d.federationId && d.federationId === e.federationId ? 0.75
        : sworn(ctx, e.id, d.id, a.id) || ((e.relations?.[d.id]?.opinion ?? 0) >= 40 ? 0.35 : 0);
      const helpsA =
        e.overlordId === a.id ? 0.7
        : a.federationId && a.federationId === e.federationId ? 0.3
        : sworn(ctx, e.id, a.id, d.id) || (e.rivals.includes(d.id) && (e.relations?.[a.id]?.opinion ?? 0) >= 25 ? 0.3 : 0);
      if (helpsD > 0 && free(e, a) && rng.chance(helpsD)) war.defenderAllyIds.push(e.id);
      else if (helpsA > 0 && free(e, d) && rng.chance(helpsA)) war.aggressorAllyIds.push(e.id);
    }
    // Nobody marches against their own bloc
    const byId = (id: string) => ctx.empireById.get(id)!;
    war.aggressorAllyIds = war.aggressorAllyIds.filter(
      (id) => !war.defenderAllyIds.some((x) => actions.areInSameBloc(byId(id), byId(x)))
    );
  }
  ctx.wars.push(war);

  for (const x of aggressorSide(war)) {
    for (const y of defenderSide(war)) {
      const [ex, ey] = [ctx.empireById.get(x)!, ctx.empireById.get(y)!];
      ctx.contactedPairs.add(pairKey(x, y));
      if (!ex.rivals.includes(y)) ex.rivals.push(y);
      if (!ey.rivals.includes(x)) ey.rivals.push(x);
      ex.allies = ex.allies.filter((id) => id !== y);
      ey.allies = ey.allies.filter((id) => id !== x);
    }
  }
  const pk = pairKey(a.id, d.id);
  ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 18));

  let told: string | undefined;
  // Secessions and independence are announced by the events that cause them
  if (goal !== 'Independence' && goal !== 'Reunification') {
    const ruler = currentRuler(a);
    const why = CAUSE[goal](shortNationName(a.name), shortNationName(d.name), GOODS[wants(a, d) ?? 'helium3'].name.toLowerCase());
    const star = goal === 'Conquest' && disputedStar(ctx, a, d);
    const cause = star ? `${shortNationName(a.name)} had claimed ${star.name} for years, and stopped waiting for an answer.` : Array.isArray(why) ? ctx.phrases.pick(`cause-${goal}`, why) : why;
    const names = (ids: string[]) => ids.slice(0, 3).map((id) => shortNationName(ctx.empireById.get(id)!.name)).join(', ');
    const calls = [
      war.defenderAllyIds.length ? `${names(war.defenderAllyIds)} came to the aid of ${shortNationName(d.name)}.` : '',
      war.aggressorAllyIds.length ? `${names(war.aggressorAllyIds)} marched with ${shortNationName(a.name)}.` : '',
    ].filter(Boolean).join(' ');
    told = pushEvent(
      ctx,
      year,
      'war',
      `${war.name} Begins`,
      `${ruler ? `${ruler.title} ${ruler.name} of ${a.name}` : a.name} declared war on ${d.name}. ${cause} ${calls}`.trim(),
      { empireId: a.id, secondaryEmpireId: d.id, systemId: d.capitalSystemId, warId: war.id, causes: groundsFor(ctx, a, d, goal, war) }
    );
  }
  breakOff(ctx, a, d, war, year, told);
  return war;
}

/** Moves the score toward the winner and wears both sides down. */
export function recordEngagement(war: WarRecord, victorId: string, systemsTaken: number) {
  const aggWon = aggressorSide(war).includes(victorId);
  const swing = 10 + Math.min(6, systemsTaken) * 3;
  war.score = Math.max(-100, Math.min(100, war.score + (aggWon ? swing : -swing)));
  war.aggressorExhaustion = Math.min(100, war.aggressorExhaustion + (aggWon ? 6 : 13));
  war.defenderExhaustion = Math.min(100, war.defenderExhaustion + (aggWon ? 13 : 6));
}

export function endWar(
  ctx: HistoryContext,
  war: WarRecord,
  year: number,
  result: WarResult,
  terms: string,
  truceYears: number
) {
  war.endYear = year;
  war.result = result;
  war.terms = terms;
  war.truceUntil = year + truceYears;
  for (const x of aggressorSide(war)) {
    for (const y of defenderSide(war)) {
      const pk = pairKey(x, y);
      // A signed peace takes the heat out of a quarrel without ending it
      ctx.warGrievances.set(pk, (ctx.warGrievances.get(pk) ?? 0) * 0.55);
    }
  }
}

/** Peace is signed in one place and believed in another once word gets there. */
function lateBattle(ctx: HistoryContext, war: WarRecord, last: HistoryEvent | undefined, treaty: string, year: number) {
  const front = last?.systemId && ctx.systemById.get(last.systemId);
  if (!front) return;
  const [a, d] = [ctx.empireById.get(war.aggressorId)!, ctx.empireById.get(war.defenderId)!];
  const days = Math.round(Math.max(newsDays(ctx.chart!, a, front.id), newsDays(ctx.chart!, d, front.id)));
  if (days < 25 || !ctx.rng.chance(Math.min(0.5, days / 250))) return;
  const [as, ds] = [shortNationName(a.name), shortNationName(d.name)];
  pushEvent(ctx, year, 'war', `The Late Battle of ${front.name}`, ctx.phrases.pick('late-battle', [
    `Squadrons of ${as} and ${ds} met at ${front.name} ${days - Math.max(1, Math.round(days * 0.2))} days after the peace was signed. The courier with the news was still on the way.`,
    `Dispatches carrying the treaty took ${days} days to reach ${front.name}, resulting in heavy casualties for ${as} and ${ds} after hostilities had formally concluded.`,
    `Commanders at ${front.name} fought on under their last orders. Peace between ${as} and ${ds} was ${Math.round(days * 0.7)} days old when they heard of it.`,
  ]), { empireId: a.id, secondaryEmpireId: d.id, systemId: front.id, warId: war.id, causes: [{ text: `News of the peace took ${days} days to arrive`, event: treaty }] });
}

/** Ends wars that have been decided, or that neither side can afford to continue. */
export function settleWars(ctx: HistoryContext, actions: EpochActions, year: number) {
  const { rng } = ctx;
  for (const war of ctx.wars) {
    if (!isOpen(war)) continue;
    const a = ctx.empireById.get(war.aggressorId)!;
    const d = ctx.empireById.get(war.defenderId)!;
    const [as, ds] = [shortNationName(a.name), shortNationName(d.name)];

    // One side no longer exists as an independent power
    if (!isNation(a) || !isNation(d)) {
      const aggStands = isNation(a);
      endWar(ctx, war, year, aggStands ? 'Aggressor victory' : isNation(d) ? 'Defender victory' : 'White peace',
        aggStands ? `${ds} ceased to exist` : isNation(d) ? `${as} ceased to exist` : 'Neither side survived it', 25);
      continue;
    }
    if (actions.areInSameBloc(a, d)) {
      endWar(ctx, war, year, d.overlordId === a.id ? 'Aggressor victory' : a.overlordId === d.id ? 'Defender victory' : 'White peace',
        d.overlordId === a.id ? `${ds} became ${withArticle(d.subjectType!)} of ${as}` : a.overlordId === d.id ? `${as} became ${withArticle(a.subjectType!)} of ${ds}` : 'The two joined the same alliance', 75);
      continue;
    }

    war.aggressorExhaustion = Math.min(100, war.aggressorExhaustion + (rulerHas(a, 'Peacemaker') ? 22 : 11));
    war.defenderExhaustion = Math.min(100, war.defenderExhaustion + (rulerHas(d, 'Peacemaker') ? 15 : 8));
    const start = ctx.events.find((e) => e.warId === war.id)?.id;
    addUnrest(a, war.aggressorExhaustion / 11, `Weariness of ${war.name.replace(/^The /, 'the ')}`, start);
    addUnrest(d, war.defenderExhaustion / 13, `Weariness of ${war.name.replace(/^The /, 'the ')}`, start);

    const lasted = year - war.startYear;
    const worn = Math.max(war.aggressorExhaustion, war.defenderExhaustion) >= 85;
    const decided = Math.abs(war.score) >= 70;
    if (lasted < 25 || !(worn || decided || lasted >= 150)) continue;

    const won = war.score >= 24 ? a : war.score <= -24 ? d : null;
    const lost = won === a ? d : a;
    let terms: string;
    if (!won) {
      const peace = drawUpPeace(ctx, actions, war, null, lost, null, year);
      terms = peace.returned ? 'Both sides went back to the borders they had before the war' : 'Borders were confirmed as they stood';
      war.treaty = [{ kind: 'main', text: terms }, ...peace.clauses];
      endWar(ctx, war, year, 'White peace', terms, rng.int(3, 5) * 25 + peace.quiet);
    } else {
      let main: string | null = null;
      const [w, l] = [shortNationName(won.name), shortNationName(lost.name)];
      const size = (e: Empire) => ctx.empireSystems.get(e.id)?.size ?? 0;
      const mayBind = !won.overlordId && !lost.overlordId && size(won) >= size(lost) * 1.25;
      if (won === a && war.goal === 'Subjugation' && mayBind) {
        actions.bindVassal(won, lost);
        main = `${l} became ${withArticle(lost.subjectType!)} of ${w}`;
      } else if (won === d && war.goal === 'Independence' && mayBind) {
        actions.bindVassal(won, lost);
        main = `${l} returned to vassalage under ${w}`;
      } else if (won === a && war.goal === 'Independence') {
        main = `${l} recognized the independence of ${w}`;
      } else if (won === d && war.goal === 'Reunification') {
        main = `${l} recognized ${w} as a sovereign nation`;
      } else if (won === a && war.goal === 'Holy War' && won.stateFaithId) {
        const faith = ctx.faiths.find((f) => f.id === won.stateFaithId);
        lost.stateFaithId = won.stateFaithId;
        addUnrest(lost, 8, 'A faith imposed by the victor');
        main = `${l} was made to adopt ${faith?.name ?? 'the faith of the victor'}`;
      } else if (won === a && war.goal === 'Succession') {
        const crowned = installClaimant(ctx, won, lost, year);
        ctx.trustMap.set(pairKey(won.id, lost.id), 15);
        main = crowned ? `${l} accepted ${crowned} as its ruler` : `${l} recognized the claim of ${w} and paid for its release`;
      } else if (won === a && war.goal === 'Containment') {
        lost.ambition = Math.max(0.6, Number(((lost.ambition ?? 1) * 0.88).toFixed(2)));
        ctx.recentConquests.delete(lost.id);
        main = `${l} accepted limits on its fleets and borders`;
      } else if (won === a && war.goal === 'Humiliation') {
        addUnrest(lost, 12);
        main = `${l} issued a formal diplomatic retraction and paid war reparations to ${w}`;
      } else if (won === d) {
        main = `${l} paid reparations and gave up its claims on ${w}`;
      }
      const peace = drawUpPeace(ctx, actions, war, won, lost, main, year);
      war.treaty = peace.clauses;
      const allies = (won === a ? war.aggressorAllyIds : war.defenderAllyIds).length > 0 ? ' and its allies' : '';
      terms = main ?? (peace.kept > 0 ? `${l} ceded ${plural(peace.kept, 'system')} to ${w}${allies}` : `${l} conceded defeat and accepted ${possessive(w)} terms`);
      if (main && peace.returned && won === d) terms += `, and returned ${plural(peace.returned, 'system')}`;
      addUnrest(lost, 8);
      addUnrest(won, -6);
      endWar(ctx, war, year, won === a ? 'Aggressor victory' : 'Defender victory', terms, rng.int(3, 6) * 25);
    }
    const limits = war.treaty.filter((c) => c.kind === 'fleets' || c.kind === 'pilgrims' || c.kind === 'trade' || c.kind === 'border');
    const place = ctx.systemById.get(lost.capitalSystemId)?.name ?? 'the border';
    const last = [...ctx.events].reverse().find((e) => e.warId === war.id && isBattle(e));
    const treaty = pushEvent(
      ctx,
      year,
      'diplomacy',
      `Treaty of ${place}`,
      `${war.name} ended after ${lasted} years. ${terms}. ${limits.length ? `${limits[0].text}. ` : ''}${ctx.phrases.pick('treaty', [
        `The treaty fixed an armistice through Year ${war.truceUntil}.`,
        `Both sides swore to keep the truce until Year ${war.truceUntil}, and both began rebuilding their fleets.`,
        `The armistice prohibited cross-border naval movements before Year ${war.truceUntil}.`,
      ])}`,
      {
        empireId: (won ?? a).id,
        secondaryEmpireId: (won ? lost : d).id,
        systemId: lost.capitalSystemId,
        warId: war.id,
        causes: reasons(
          !!last && { text: decided ? 'A decisive battle' : 'The last great battle', event: last.id },
          worn && { text: `${war.aggressorExhaustion >= war.defenderExhaustion ? as : ds} could not go on` },
          moneyTroubles(lost),
        ),
      }
    );
    if (won) payReparations(won, lost, treaty);
    lateBattle(ctx, war, last, treaty, year);
  }
}
