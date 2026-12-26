import type { Cause, Empire, GalaxyData, HistoryEvent } from '../types/galaxy';

/**
 * Why things happen. Whatever angers a nation is remembered with its reason, and events that
 * follow from it carry those reasons, each pointing at the earlier event behind it if there was one.
 */

const MOST = 10;

/** Remembers a reason for discontent. The same reason given again weighs more instead of being listed twice. */
export function blame(emp: Empire, text: string, weight: number, event?: string) {
  const list = emp.grievances ?? [];
  const known = list.find((g) => g.text === text);
  const next = known
    ? list.map((g) => (g === known ? { text, weight: Math.min(40, Math.round((g.weight + weight) * 10) / 10), event: event ?? g.event } : g))
    : [...list, { text, weight: Math.round(weight * 10) / 10, ...(event && { event }) }];
  emp.grievances = next.sort((a, b) => b.weight - a.weight).slice(0, MOST);
}

/** Memories fade at the same rate as the anger they caused. */
export function forgive(emp: Empire, keep: number) {
  if (!emp.grievances) return;
  const list = emp.grievances.map((g) => ({ ...g, weight: Math.round(g.weight * keep * 10) / 10 })).filter((g) => g.weight >= 0.6);
  emp.grievances = list.length ? list : undefined;
}

/** The main reasons a nation is discontented, leaving out those that are small beside the first. */
export function troublesOf(emp: Empire, most = 3): Cause[] {
  const list = emp.grievances ?? [];
  return list.filter((g) => g.weight >= Math.max(1, (list[0]?.weight ?? 0) * 0.22)).slice(0, most).map(({ text, event }) => ({ text, ...(event && { event }) }));
}

/** Puts reasons in one list without repeating any. */
export const reasons = (...causes: (Cause | null | undefined | false | Cause[])[]): Cause[] => {
  const seen = new Set<string>();
  return causes.flat().filter((c): c is Cause => !!c && !seen.has(c.text) && !!seen.add(c.text)).slice(0, 5);
};

// ---- Reading them back ----

export interface Tracer {
  /** Reasons for an event, with the earlier event where it is on record */
  why(event: HistoryEvent): { text: string; event?: HistoryEvent }[];
  /** Events that name this one as a reason, in order */
  ledTo(event: HistoryEvent): HistoryEvent[];
}

const tracers = new WeakMap<HistoryEvent[], Tracer>();

/** Follows causes both ways through a galaxy's history. */
export function tracerOf(g: Pick<GalaxyData, 'events'>): Tracer {
  const kept = tracers.get(g.events);
  if (kept) return kept;
  const byId = new Map(g.events.map((e) => [e.id, e]));
  // The first entry of a war is the one that opened it
  const opening = new Map<string, HistoryEvent>();
  for (const e of g.events) if (e.warId && !opening.has(e.warId)) opening.set(e.warId, e);
  const why: Tracer['why'] = (e) => {
    const list = (e.causes ?? []).map((c) => {
      const from = c.event ? byId.get(c.event) : undefined;
      return { text: c.text, ...(from && from !== e && from.year <= e.year && { event: from }) };
    });
    // Older saves record the war, though not that it was the reason
    const start = e.warId ? opening.get(e.warId) : undefined;
    if (start && start !== e && !list.some((c) => c.event === start)) list.push({ text: 'Part of the same war', event: start });
    return list;
  };
  const after = new Map<string, HistoryEvent[]>();
  for (const e of g.events) {
    for (const id of new Set(why(e).flatMap((c) => c.event?.id ?? []))) after.set(id, [...(after.get(id) ?? []), e]);
  }
  const tracer: Tracer = { why, ledTo: (e) => after.get(e.id) ?? [] };
  tracers.set(g.events, tracer);
  return tracer;
}

/** The event behind each event, back as far as the record goes: the strongest line of causes, oldest first. */
export function rootOf(tracer: Tracer, event: HistoryEvent, most = 12): { event: HistoryEvent; because: string }[] {
  const line: { event: HistoryEvent; because: string }[] = [];
  const seen = new Set([event.id]);
  let at = event;
  while (line.length < most) {
    const next = tracer.why(at).find((c) => c.event && !seen.has(c.event.id));
    if (!next) break;
    at = next.event!;
    seen.add(at.id);
    line.unshift({ event: at, because: next.text });
  }
  return line;
}

export interface TurningPoint { event: HistoryEvent; followed: number; lastYear: number; furthest: HistoryEvent }

/**
 * The events that most of history followed from. Each one counts only what no earlier pick already
 * explains, so the list does not name every link of the same chain.
 */
export function turningPoints(g: Pick<GalaxyData, 'events'>, year = Infinity, most = 14): TurningPoint[] {
  const tracer = tracerOf(g);
  const events = g.events.filter((e) => e.year <= year);
  const reach = new Map<HistoryEvent, HistoryEvent[]>();
  for (const start of events) {
    const seen = new Set([start]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) for (const n of tracer.ledTo(queue[i])) if (n.year <= year && !seen.has(n)) { seen.add(n); queue.push(n); }
    // One colony always leads to the next, which says little about history
    const after = queue.slice(1).filter((e) => e.category !== 'colonization');
    if (after.length > 3) reach.set(start, after);
  }
  const told = new Set<HistoryEvent>();
  const picks: TurningPoint[] = [];
  while (picks.length < most) {
    let best: HistoryEvent | undefined, gain = 3;
    for (const [e, after] of reach) {
      if (told.has(e)) continue;
      const n = after.reduce((sum, x) => sum + (told.has(x) ? 0 : 1), 0);
      if (n > gain) [best, gain] = [e, n];
    }
    if (!best) break;
    const after = reach.get(best)!;
    const furthest = after.reduce((a, b) => (b.year >= a.year ? b : a));
    picks.push({ event: best, followed: after.length, lastYear: furthest.year, furthest });
    told.add(best);
    after.forEach((e) => told.add(e));
  }
  return picks.sort((a, b) => a.event.year - b.event.year);
}
