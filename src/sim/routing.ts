import { dangerOf } from '../render/lenses';
import type { GalaxyData, TravelSettings } from '../types/galaxy';

/** Travel along hyperlanes: which way to go, how far it is, and how long it takes. */

export const DEFAULT_TRAVEL: TravelSettings = { radiusLy: 50000, lyPerDay: 250, hoursPerStop: 12 };

/** Speeds relative to the ordinary ship whose speed the user sets. */
export const SHIP_CLASSES = [
  { label: 'Courier', speed: 2.5 },
  { label: 'Ordinary ship', speed: 1 },
  { label: 'War fleet', speed: 0.6 },
];

export interface Route {
  systemIds: string[];
  lightYears: number;
  /** Nations whose space is entered, in order; null is unclaimed space */
  borders: { empireId: string | null; from: string }[];
  riskiest: { systemId: string; danger: number } | null;
}

/** Shortest way between two stars, or null if no lanes join them. */
export function findRoute(g: GalaxyData, from: string, to: string, avoidDanger = false): Route | null {
  const systems = new Map(g.systems.map((s) => [s.id, s]));
  if (!systems.has(from) || !systems.has(to)) return null;
  const ly = (g.travel ?? DEFAULT_TRAVEL).radiusLy / g.radius;
  const danger = dangerOf(g);
  const next = new Map<string, { id: string; length: number }[]>();
  for (const l of g.hyperlanes) {
    const a = systems.get(l.from);
    const b = systems.get(l.to);
    if (!a || !b) continue;
    const length = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * ly;
    next.set(a.id, [...(next.get(a.id) ?? []), { id: b.id, length }]);
    next.set(b.id, [...(next.get(b.id) ?? []), { id: a.id, length }]);
  }

  const best = new Map([[from, { cost: 0, length: 0, back: null as string | null }]]);
  const done = new Set<string>();
  for (;;) {
    let at: string | null = null;
    for (const [id, b] of best) if (!done.has(id) && (at === null || b.cost < best.get(at)!.cost)) at = id;
    if (at === null) return null;
    if (at === to) break;
    done.add(at);
    const here = best.get(at)!;
    for (const n of next.get(at) ?? []) {
      const risk = avoidDanger && n.id !== to ? 1 + danger(systems.get(n.id)!) : 1;
      const cost = here.cost + n.length * risk;
      if (cost < (best.get(n.id)?.cost ?? Infinity)) best.set(n.id, { cost, length: here.length + n.length, back: at });
    }
  }

  const ids: string[] = [];
  for (let id: string | null = to; id; id = best.get(id)!.back) ids.unshift(id);
  const borders: Route['borders'] = [];
  let riskiest: Route['riskiest'] = null;
  for (const id of ids) {
    const s = systems.get(id)!;
    if (!borders.length || borders[borders.length - 1].empireId !== s.empireId) borders.push({ empireId: s.empireId, from: id });
    const d = danger(s);
    if (!riskiest || d > riskiest.danger) riskiest = { systemId: id, danger: d };
  }
  return { systemIds: ids, lightYears: best.get(to)!.length, borders, riskiest };
}

export function travelDays(route: Route, settings: TravelSettings, speed: number): number {
  const stops = Math.max(0, route.systemIds.length - 2);
  return route.lightYears / (settings.lyPerDay * speed) + (stops * settings.hoursPerStop) / 24;
}

export function formatDays(days: number): string {
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} hours`;
  if (days < 60) return `${days < 10 ? Number(days.toFixed(1)) : Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30.4)} months`;
  return `${Number((days / 365).toFixed(1))} years`;
}
