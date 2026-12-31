import type { Empire, GalaxyData, Hyperlane, LaneTier, MajorRoute, StarSystem } from '../types/galaxy';
import { type HistoryContext, isNation, pushEvent } from './context';
import { pairKey } from './util';
import { possessive, shortNationName } from './narrative';
import { rulerHas } from './leaders';
import { techEffects } from './technology';

/**
 * Hyperlanes begin as unmarked local lanes. Ships choose the quickest way between places worth
 * visiting, nations widen the lanes that fill up, and wider lanes are quicker, so they draw ships
 * from further away. Main roads grow out of that loop; nothing decides beforehand where they go.
 */

export const LANE_TIERS: Record<LaneTier, { label: string; plural: string; likeA: string; speed: number }> = {
  1: { label: 'Local lane', plural: 'Local lanes', likeA: 'street', speed: 1 },
  2: { label: 'Collector', plural: 'Collectors', likeA: 'collector road', speed: 1.35 },
  3: { label: 'Arterial', plural: 'Arterials', likeA: 'arterial road', speed: 1.9 },
  4: { label: 'Hyperway', plural: 'Hyperways', likeA: 'interstate', speed: 2.8 },
};

export const tierOf = (l: Hyperlane): LaneTier => l.tier ?? 1;

/** The class a lane had in a given year. */
export function tierIn(l: Hyperlane, year: number): LaneTier {
  if (!l.tierHistory?.length) return tierOf(l);
  let tier: LaneTier = 1;
  for (const [since, t] of l.tierHistory) {
    if (since > year) break;
    tier = t;
  }
  return tier;
}

export function setTier(l: Hyperlane, tier: LaneTier, year: number) {
  if (tierOf(l) === tier) return;
  l.tier = tier;
  l.tierHistory = [...(l.tierHistory ?? []).filter(([y]) => y < year), [year, tier]];
}

export type LaneIndex = Map<string, Hyperlane>;
export const indexLanes = (lanes: Hyperlane[]): LaneIndex => new Map(lanes.map((l) => [pairKey(l.from, l.to), l]));
export const laneBetween = (lanes: LaneIndex, a: string, b: string) => lanes.get(pairKey(a, b));

/** The best lane class that reaches each system. */
export function bestTiers(lanes: Iterable<Hyperlane>): Map<string, LaneTier> {
  const best = new Map<string, LaneTier>();
  for (const l of lanes) {
    const t = tierOf(l);
    for (const id of [l.from, l.to]) if (t > (best.get(id) ?? 0)) best.set(id, t);
  }
  return best;
}

/** Traffic a lane must carry before it is worth raising to each class. */
const NEEDED: Record<LaneTier, number> = { 1: 0, 2: 14, 3: 60, 4: 190 };
/** Technology of the builder before each class can be laid. */
const TECH: Record<LaneTier, number> = { 1: 0, 2: 2, 3: 5, 4: 9 };
/** Share of its lanes that a nation can afford to keep at each class or better. */
const AFFORDED: Record<LaneTier, number> = { 1: 1, 2: 0.45, 3: 0.2, 4: 0.085 };
const HUBS = 36;

export interface Arc {
  to: number;
  lane: Hyperlane;
  length: number;
}

/** Quickest ways from one system to all others; `order` lists systems from nearest to furthest. */
export function quickestFrom<A extends Arc>(start: number, arcs: A[][], cost: (a: A, from: number) => number) {
  const n = arcs.length;
  const time = new Float64Array(n).fill(Infinity);
  const back = new Int32Array(n).fill(-1);
  const via: (Hyperlane | null)[] = new Array(n).fill(null);
  const done = new Uint8Array(n);
  const order: number[] = [];
  // Two lists in step, since a pair for every entry would be millions of short-lived objects
  const when: number[] = [0];
  const where: number[] = [start];
  time[start] = 0;
  while (when.length) {
    const t = when[0];
    const at = where[0];
    const lastWhen = when.pop()!;
    const lastWhere = where.pop()!;
    if (when.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= when.length) break;
        if (c + 1 < when.length && when[c + 1] < when[c]) c++;
        if (when[c] >= lastWhen) break;
        when[i] = when[c];
        where[i] = where[c];
        i = c;
      }
      when[i] = lastWhen;
      where[i] = lastWhere;
    }
    if (done[at]) continue;
    done[at] = 1;
    order.push(at);
    for (const arc of arcs[at]) {
      if (done[arc.to]) continue;
      const next = t + cost(arc, at);
      if (next >= time[arc.to]) continue;
      time[arc.to] = next;
      back[arc.to] = at;
      via[arc.to] = arc.lane;
      let i = when.push(next) - 1;
      where.push(arc.to);
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (when[up] <= next) break;
        when[i] = when[up];
        where[i] = where[up];
        i = up;
      }
      when[i] = next;
      where[i] = arc.to;
    }
  }
  return { time, back, via, order };
}

export function arcsOf(systems: StarSystem[], lanes: Iterable<Hyperlane>): Arc[][] {
  const at = new Map(systems.map((s, i) => [s.id, i]));
  const arcs: Arc[][] = systems.map(() => []);
  for (const lane of lanes) {
    const [a, b] = [at.get(lane.from), at.get(lane.to)];
    if (a === undefined || b === undefined) continue;
    const length = Math.hypot(systems[a].x - systems[b].x, systems[a].y - systems[b].y, systems[a].z - systems[b].z);
    arcs[a].push({ to: b, lane, length });
    arcs[b].push({ to: a, lane, length });
  }
  return arcs;
}

export const peopleIn = (s: StarSystem) => s.planets.reduce((n, p) => n + (p.colonyEmpireId ? p.populationBillions : 0), 0);

/** Where this generation's ships went: freight, travellers between the great worlds, and navies. */
function measureTraffic(ctx: HistoryContext, flows: { path: string[]; amount: number }[]): Map<Hyperlane, number> {
  const load = new Map<Hyperlane, number>();
  const add = (l: Hyperlane | undefined | null, n: number) => l && load.set(l, (load.get(l) ?? 0) + n);
  const along = (path: string[], n: number) => {
    for (let i = 1; i < path.length; i++) add(laneBetween(ctx.lanes, path[i - 1], path[i]), n);
  };
  for (const f of flows) along(f.path, f.amount);
  for (const f of ctx.fleets) along(f.route, Math.min(12, f.power / 400));

  const { systems } = ctx;
  const plain = arcsOf(systems, ctx.lanes.values());
  const owner = systems.map((s) => (s.empireId ? ctx.empireById.get(s.empireId) ?? null : null));
  const pull = systems.map((s, i) => {
    const people = peopleIn(s);
    if (!owner[i] || people <= 0) return 0;
    let guests = 0, draw = 1;
    for (const p of s.planets) {
      if (p.character?.renown) draw += 0.05;
      if (p.holy) guests += p.holy.pilgrims * 0.4;
      if (p.specialty?.kind === 'market' || p.specialty?.kind === 'pleasure') draw += p.specialty.depth * 0.12;
    }
    return (people * (0.6 + owner[i]!.techLevel * 0.04) * (s.isCapital ? 1.8 : 1) + guests) * draw;
  });
  const hubs = pull.map((p, i) => ({ p, i })).filter((h) => h.p > 1).sort((a, b) => b.p - a.p).slice(0, HUBS);
  const typical = plain.flat().reduce((n, a) => n + a.length, 0) / Math.max(1, plain.flat().length);
  const welcome = (a: Empire, b: Empire) => {
    if (a === b) return 1;
    if (a.rivals.includes(b.id) || a.crisisId || b.crisisId) return 0;
    if (a.allies.includes(b.id) || a.overlordId === b.id || b.overlordId === a.id) return 0.8;
    if (a.federationId && a.federationId === b.federationId) return 0.9;
    return ctx.contactedPairs.has(pairKey(a.id, b.id)) ? 0.4 : 0;
  };
  // The same for every journey, however long
  const arcs = plain.map((out) => out.map((a) => ({ ...a, speed: LANE_TIERS[tierOf(a.lane)].speed })));
  const trouble = new Float64Array(systems.length);
  for (const { i: from, p } of hubs) {
    const home = owner[from]!;
    const rivals = new Set(home.rivals);
    owner.forEach((host, i) => { trouble[i] = !host ? 2.2 : host.crisisId ? 6 : rivals.has(host.id) ? 5 : 1; });
    const { time, back, via, order } = quickestFrom(from, arcs, (arc) => ((arc.length / typical) * trouble[arc.to]) / arc.speed);
    const passing = new Float64Array(systems.length);
    for (const h of hubs) {
      if (h.i === from || !Number.isFinite(time[h.i])) continue;
      const t = 1.5 + time[h.i];
      // Halved, since each pair is visited from both ends
      passing[h.i] = (0.5 * 1.6 * Math.sqrt(p * h.p) * welcome(home, owner[h.i]!)) / Math.pow(t, 0.9);
    }
    for (let k = order.length - 1; k > 0; k--) {
      const at = order[k];
      if (!passing[at]) continue;
      add(via[at], passing[at]);
      passing[back[at]] += passing[at];
    }
  }
  return load;
}

/** One generation of ships, builders, neglect, and war on the hyperlanes. */
export function stepRoads(ctx: HistoryContext, flows: { path: string[]; amount: number }[], battles: string[], year: number) {
  const { rng } = ctx;
  const load = measureTraffic(ctx, flows);
  const fought = new Set(battles);
  const kept = new Map<Empire, Hyperlane[]>();
  const lower = (lane: Hyperlane) => setTier(lane, (tierOf(lane) - 1) as LaneTier, year);

  for (const lane of ctx.lanes.values()) {
    const disrupted = fought.has(lane.from) || fought.has(lane.to);
    const now = (load.get(lane) ?? 0) * (disrupted ? 0.45 : 1);
    lane.traffic = Math.round((0.55 * (lane.traffic ?? 0) + 0.45 * now) * 10) / 10;
    const [ha, hb] = [lane.from, lane.to].map((id) => {
      const holder = ctx.systemById.get(id)!.empireId;
      return holder ? ctx.empireById.get(holder) ?? null : null;
    });
    // Beacons are the first thing a retreating fleet destroys
    if (disrupted) {
      if (tierOf(lane) > 1 && rng.chance(0.16)) lower(lane);
    } else if (!ha || !hb || !isNation(ha) || !isNation(hb) || ha.rivals.includes(hb.id)) {
      if (tierOf(lane) > 1 && rng.chance(0.3)) lower(lane);
    } else {
      // The nation with more people looks after a lane that crosses a border
      const keeper = (ha.population?.total ?? 0) >= (hb.population?.total ?? 0) ? ha : hb;
      kept.set(keeper, [...(kept.get(keeper) ?? []), lane]);
    }
  }

  for (const [emp, lanes] of kept) {
    const purse = emp.economy?.fiscalHealth;
    const means = (rulerHas(emp, 'Builder') ? 1.25 : 1) * (1 + techEffects(emp).roads) * (purse === 'Deficit' ? 0.8 : purse === 'Surplus' ? 1.12 : 1);
    const ranked = lanes.sort((x, y) => y.traffic! - x.traffic!);
    /** How many of its lanes a nation can keep at this class or better */
    const affords = (t: LaneTier) => (t === 1 ? Infinity : (AFFORDED[t] * ranked.length + 1.5) * means);
    let works = 2 + ranked.length * 0.12 * means;
    ranked.forEach((lane, rank) => {
      const tier = tierOf(lane);
      const next = (tier + 1) as LaneTier;
      if (tier > 1 && (lane.traffic! < NEEDED[tier] * 0.42 || rank > affords(tier) * 1.2 + 1)) {
        if (rng.chance(0.4)) lower(lane);
      } else if (tier < 4 && works > 0 && lane.traffic! >= NEEDED[next] && rank < affords(next) && emp.techLevel >= TECH[next]) {
        works -= tier;
        setTier(lane, next, year);
      }
    });
  }
  chartRoutes(ctx, year);
}

const MIN_HOPS = 5;

/** Names the long hyperways, lets them grow, and strikes from the charts those that fell apart. */
function chartRoutes(ctx: HistoryContext, year: number) {
  const name = (id: string) => ctx.systemById.get(id)!.name;
  const tierAt = (a: string, b: string) => {
    const l = laneBetween(ctx.lanes, a, b);
    return l ? tierOf(l) : 0;
  };
  const taken = new Set<string>();
  const claim = (ids: string[]) => ids.forEach((id, i) => i && taken.add(pairKey(ids[i - 1], id)));

  for (const r of ctx.majorRoutes) {
    if (r.endedYear !== null) continue;
    const ids = [...r.systemIds];
    while (ids.length > 1 && tierAt(ids[0], ids[1]) < 3) ids.shift();
    while (ids.length > 1 && tierAt(ids[ids.length - 1], ids[ids.length - 2]) < 3) ids.pop();
    const sound = ids.filter((id, i) => i && tierAt(ids[i - 1], id) >= 3).length;
    if (ids.length <= MIN_HOPS - 1 || sound < (ids.length - 1) * 0.65) {
      r.endedYear = year;
      pushEvent(
        ctx, year, 'trade', `End of the ${r.name}`,
        ctx.phrases.pick('route-end', [
          `Convoys no longer ran the length of the ${r.name}, ${year - r.foundedYear} years after it was first charted. Its outer beacons went dark one by one.`,
          `The last timetable for the ${r.name} listed more cancelled sailings than kept ones. Pilots went back to the local lanes.`,
          `Maintenance lapses finished what raiding had started along the ${r.name}. Direct bulk transit between ${name(r.systemIds[0])} and ${name(r.systemIds[r.systemIds.length - 1])} ceased.`,
        ]),
        {
          systemId: r.systemIds[Math.floor(r.systemIds.length / 2)],
          causes: [{ text: 'Too few convoys to keep the beacons lit' }, ...endedBy(ctx, r.systemIds, year)],
        }
      );
      continue;
    }
    r.systemIds = ids;
    claim(ids);
  }

  // Hyperways that no named route follows yet
  const free = new Map<string, { to: string; traffic: number }[]>();
  for (const l of ctx.lanes.values()) {
    if (tierOf(l) < 3 || taken.has(pairKey(l.from, l.to))) continue;
    for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) free.set(a, [...(free.get(a) ?? []), { to: b, traffic: l.traffic ?? 0 }]);
  }
  /** Walks on from the end of a road, keeping roughly straight, over at most two arterials between hyperways. */
  const extend = (ids: string[]) => {
    let minor = 0;
    const finish = () => ids.slice(0, ids.length - minor);
    for (;;) {
      const [prev, end] = [ctx.systemById.get(ids[ids.length - 2])!, ctx.systemById.get(ids[ids.length - 1])!];
      let best: string | null = null;
      let bestScore = 0;
      for (const { to, traffic } of free.get(end.id) ?? []) {
        if (ids.includes(to) || taken.has(pairKey(end.id, to))) continue;
        const next = ctx.systemById.get(to)!;
        const [ax, ay, bx, by] = [end.x - prev.x, end.y - prev.y, next.x - end.x, next.y - end.y];
        const straight = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
        const main = tierAt(end.id, to) === 4;
        const score = straight < -0.35 || (!main && minor === 2) ? 0 : (1.3 + straight) * Math.sqrt(traffic) * (main ? 1.6 : 1);
        if (score > bestScore) [best, bestScore] = [to, score];
      }
      if (!best) return finish();
      minor = tierAt(end.id, best) === 4 ? 0 : minor + 1;
      ids.push(best);
    }
  };
  for (const r of ctx.majorRoutes) {
    if (r.endedYear !== null) continue;
    const before = r.systemIds.length;
    r.systemIds = extend(extend([...r.systemIds]).reverse()).reverse();
    if (r.systemIds.length > before) claim(r.systemIds);
  }
  for (;;) {
    const seed = [...ctx.lanes.values()]
      .filter((l) => tierOf(l) === 4 && !taken.has(pairKey(l.from, l.to)))
      .sort((x, y) => (y.traffic ?? 0) - (x.traffic ?? 0))
      .map((l) => extend(extend([l.from, l.to]).reverse()))
      .find((ids) => ids.length > MIN_HOPS);
    if (!seed) break;
    claim(seed);
    openRoute(ctx, seed, year);
  }
}

function openRoute(ctx: HistoryContext, ids: string[], year: number) {
  const { rng } = ctx;
  const weight = (id: string) => peopleIn(ctx.systemById.get(id)!);
  const hub = ctx.systemById.get([...ids].sort((a, b) => weight(b) - weight(a))[0])!;
  const [first, last] = [ctx.systemById.get(ids[0])!, ctx.systemById.get(ids[ids.length - 1])!];
  const holder = hub.empireId ? ctx.empireById.get(hub.empireId) : undefined;
  const nation = holder ? shortNationName(holder.name) : hub.name;
  const used = new Set(ctx.majorRoutes.map((r) => r.name));
  let name = '';
  for (let i = 0; i < 30 && (!name || used.has(name)); i++) {
    name = rng.pick([
      `${hub.name} Trade Route`, `${hub.name} Run`, `${first.name} Way`, `${last.name} Way`, `${nation} Trade Spine`,
      `${hub.name} Corridor`, `${nation} Road`, `${first.name}–${last.name} Passage`, `${rng.pick(['Beacon', 'Freight', 'Silver', 'Long', 'Core', 'Transit', 'Merchant'])} Way`,
    ]);
  }
  if (used.has(name)) name = `${name} ${ctx.majorRoutes.length + 1}`;
  const route: MajorRoute = { id: `route-${ctx.majorRoutes.length}-${year}`, name, systemIds: ids, foundedYear: year, endedYear: null };
  ctx.majorRoutes.push(route);
  pushEvent(
    ctx, year, 'trade', `The ${name} Opens`,
    ctx.phrases.pick('route-open', [
      `Pilots had used the lanes between ${first.name} and ${last.name} for generations. With the last beacons lit, charts began to print them as one road, the ${name}.`,
      `${ids.length} systems now lay on a single hyperway through ${hub.name}. ${possessive(nation)} engineers had widened it one crowded lane at a time.`,
      `Freight congestion at ${hub.name} forced orbital authorities to add dedicated jump-exit lanes along the ${name}, linking ${first.name} to ${last.name}.`,
      `Transit from ${first.name} to ${last.name} had once required years of slow local jumps. Relay upgrades along the ${name} cut the run to a single season, bringing fuel depots and orbital yards to every stop.`,
    ]),
    { systemId: hub.id, empireId: holder?.id, quadrantId: hub.quadrantId, causes: [{ text: `Generations of traffic through ${hub.name}` }, { text: 'Lanes widened one by one' }] }
  );
}

/** War or worse along a road, the usual reason for merchants to leave it. */
const endedBy = (ctx: HistoryContext, along: string[], year: number) => {
  for (let i = ctx.events.length - 1; i >= 0 && ctx.events[i].year >= year - 150; i--) {
    const e = ctx.events[i];
    if (along.includes(e.systemId ?? '') && ['war', 'catastrophe', 'crisis', 'schism', 'wilds'].includes(e.category)) return [{ text: 'Danger along the way', event: e.id }];
  }
  return [];
};

/** Routes as they stood in a year, longest first, each cut into the stretches that were main roads then. */
export function routesIn(g: Pick<GalaxyData, 'majorRoutes' | 'hyperlanes'>, year: number): { route: MajorRoute; stretches: string[][] }[] {
  const lanes = indexLanes(g.hyperlanes);
  return (g.majorRoutes ?? [])
    .filter((r) => r.foundedYear <= year && (r.endedYear === null || r.endedYear > year))
    .map((route) => {
      const stretches: string[][] = [];
      route.systemIds.forEach((id, i) => {
        const lane = i ? laneBetween(lanes, route.systemIds[i - 1], id) : undefined;
        if (!lane || tierIn(lane, year) < 3) return;
        const last = stretches[stretches.length - 1];
        if (last && last[last.length - 1] === route.systemIds[i - 1]) last.push(id);
        else stretches.push([route.systemIds[i - 1], id]);
      });
      return { route, stretches };
    })
    .filter((r) => r.stretches.length > 0)
    .sort((a, b) => b.route.systemIds.length - a.route.systemIds.length || a.route.foundedYear - b.route.foundedYear);
}
