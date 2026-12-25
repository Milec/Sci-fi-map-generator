import { dragOf, laneTime, MESSAGE_RULES } from './distance';
import { arcsOf, quickestFrom, tierOf } from './roads';
import { wildSystems } from './wilds';
import { dangerOf } from '../render/lenses';
import type { GalaxyData, TravelSettings } from '../types/galaxy';

/** Travel along hyperlanes: which way to go, how far it is, and how long it takes. */

export const DEFAULT_TRAVEL: TravelSettings = { radiusLy: 50000, lyPerDay: 250, hoursPerStop: 12 };

/** Speeds relative to the ordinary ship whose speed the user sets. */
export const SHIP_CLASSES = [
  { label: 'Courier', speed: 1 / MESSAGE_RULES.courier.share },
  { label: 'Ordinary ship', speed: 1 },
  { label: 'War fleet', speed: 0.6 },
];

export interface Route {
  systemIds: string[];
  lightYears: number;
  /** The distance on local lanes that would take as long, since wider lanes are quicker */
  effectiveLy: number;
  /** Light-years travelled on main roads: hyperways and arterials */
  mainRoadLy: number;
  /** Nations whose space is entered, in order; null is unclaimed space, which may be a named wild region */
  borders: { empireId: string | null; wild?: string; from: string }[];
  riskiest: { systemId: string; danger: number } | null;
}

/** Quickest way between two stars, or null if no lanes join them. */
export function findRoute(g: GalaxyData, from: string, to: string, avoidDanger = false): Route | null {
  const { systems } = g;
  const start = systems.findIndex((s) => s.id === from);
  const end = systems.findIndex((s) => s.id === to);
  if (start < 0 || end < 0) return null;
  const ly = (g.travel ?? DEFAULT_TRAVEL).radiusLy / g.radius;
  const danger = dangerOf(g);
  const wild = wildSystems(g);
  const drag = dragOf(systems, wild);
  const risk = avoidDanger ? systems.map((s, i) => (i === end ? 1 : 1 + danger(s))) : null;
  const { time: cost, back, via } = quickestFrom(start, arcsOf(systems, g.hyperlanes), (a, at) => laneTime(a, at, drag) * (risk?.[a.to] ?? 1));
  if (!Number.isFinite(cost[end])) return null;

  const ids = [to];
  let length = 0;
  let time = 0;
  let main = 0;
  for (let at = end; at !== start; at = back[at]) {
    const [a, b] = [systems[at], systems[back[at]]];
    const arc = { to: at, lane: via[at]!, length: Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * ly };
    length += arc.length;
    time += laneTime(arc, back[at], drag);
    if (tierOf(arc.lane) >= 3) main += arc.length;
    ids.unshift(b.id);
  }
  const byId = new Map(systems.map((s) => [s.id, s]));
  const borders: Route['borders'] = [];
  let riskiest: Route['riskiest'] = null;
  for (const id of ids) {
    const s = byId.get(id)!;
    const last = borders[borders.length - 1];
    const region = wild.get(id)?.name;
    if (!last || last.empireId !== s.empireId || last.wild !== region) borders.push({ empireId: s.empireId, wild: region, from: id });
    const d = danger(s);
    if (!riskiest || d > riskiest.danger) riskiest = { systemId: id, danger: d };
  }
  return { systemIds: ids, lightYears: length, effectiveLy: time, mainRoadLy: main, borders, riskiest };
}

export function travelDays(route: Route, settings: TravelSettings, speed: number): number {
  const stops = Math.max(0, route.systemIds.length - 2);
  return route.effectiveLy / (settings.lyPerDay * speed) + (stops * settings.hoursPerStop) / 24;
}

export function formatDays(days: number): string {
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} hours`;
  if (days < 60) return `${days < 10 ? Number(days.toFixed(1)) : Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30.4)} months`;
  return `${Number((days / 365).toFixed(1))} years`;
}
