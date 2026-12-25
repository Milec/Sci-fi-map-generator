import { DEFAULT_TRAVEL, findRoute, travelDays, type Route } from '../sim/routing';
import type { GalaxyData, Party } from '../types/galaxy';

/** Follows a group of players across the map. All changes return a new map. */

const newLog = (party: Party, systemId: string, text: string, day = party.day) => ({ id: `log-${party.log.reduce((n, l) => Math.max(n, Number(l.id.slice(4)) || 0), 0) + 1}`, day, systemId, text });

export function startParty(g: GalaxyData, systemId: string, name = 'The party'): GalaxyData {
  const party: Party = { name, systemId, day: 1, speed: 1, journey: [systemId], charted: [], fog: false, log: [] };
  const at = g.systems.find((s) => s.id === systemId)?.name;
  return { ...g, party: { ...party, log: [newLog(party, systemId, `Campaign started at ${at}.`)] } };
}

export const patchParty = (g: GalaxyData, patch: Partial<Party>): GalaxyData => (g.party ? { ...g, party: { ...g.party, ...patch } } : g);

export interface Trip { route: Route; days: number }

/** How the party would get somewhere from where it is. */
export function tripTo(g: GalaxyData, systemId: string, avoidDanger = false): Trip | null {
  if (!g.party || g.party.systemId === systemId) return null;
  const route = findRoute(g, g.party.systemId, systemId, avoidDanger);
  return route && { route, days: travelDays(route, g.travel ?? DEFAULT_TRAVEL, g.party.speed) };
}

export function moveParty(g: GalaxyData, systemId: string, avoidDanger = false): GalaxyData {
  const trip = tripTo(g, systemId, avoidDanger);
  if (!trip || !g.party) return g;
  const name = (id: string) => g.systems.find((s) => s.id === id)?.name ?? 'an unknown system';
  const via = trip.route.systemIds.slice(1, -1).map(name);
  const day = g.party.day + Math.max(1, Math.round(trip.days));
  const through = via.length === 0 ? '' : via.length <= 3 ? ` via ${via.join(', ')}` : `, passing through ${via.length} systems`;
  return patchParty(g, {
    systemId,
    day,
    journey: [...g.party.journey, ...trip.route.systemIds.slice(1)],
    log: [...g.party.log, newLog(g.party, systemId, `Arrived at ${name(systemId)} from ${name(g.party.systemId)}${through}.`, day)],
  });
}

export const writeLog = (g: GalaxyData, text: string): GalaxyData =>
  g.party ? patchParty(g, { log: [...g.party.log, newLog(g.party, g.party.systemId, text)] }) : g;

/** Stars the players know: where they have been, what lies one jump away, and whatever they were shown. */
export function chartedStars(g: GalaxyData): Set<string> {
  const been = new Set(g.party ? [...g.party.journey, g.party.systemId] : []);
  const known = new Set([...been, ...(g.party?.charted ?? [])]);
  for (const l of g.hyperlanes) {
    if (been.has(l.from)) known.add(l.to);
    if (been.has(l.to)) known.add(l.from);
  }
  return known;
}

/** Number of jumps from a star to every other that can be reached. */
export function jumpsFrom(g: GalaxyData, systemId: string): Map<string, number> {
  const next = new Map<string, string[]>();
  const join = (a: string, b: string) => (next.has(a) ? next.get(a)!.push(b) : next.set(a, [b]));
  for (const l of g.hyperlanes) {
    join(l.from, l.to);
    join(l.to, l.from);
  }
  const far = new Map([[systemId, 0]]);
  for (const [id, d] of far) for (const n of next.get(id) ?? []) if (!far.has(n)) far.set(n, d + 1);
  return far;
}
