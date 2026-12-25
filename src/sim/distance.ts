import { wildSystems } from './wilds';
import type { Empire, GalaxyConfig, GalaxyData, Hyperlane, MessageRule, ShipSpeed, StarSystem, WildRegion } from '../types/galaxy';
import { GALAXY_RADIUS } from './gravity';
import { arcsOf, LANE_TIERS, quickestFrom, tierOf, type Arc } from './roads';
import { techEffects } from './technology';

/**
 * How long things take. News and orders cross a nation at a set speed, so a governor far from the
 * capital acts first and reports later, and a fleet far from its own docks fights with what it carried.
 */

export const SHIP_SPEEDS: Record<ShipSpeed, { label: string; pace: number }> = {
  slow: { label: 'Slow', pace: 0.25 },
  standard: { label: 'Standard', pace: 1 },
  fast: { label: 'Fast', pace: 4 },
};

export const MESSAGE_RULES: Record<MessageRule, { label: string; about: string; share: number }> = {
  courier: { label: 'Courier ships', about: 'News travels aboard fast ships, at two and a half times the speed of freight', share: 0.4 },
  relay: { label: 'Relay stations', about: 'Signals pass from star to star along the lanes, twelve times faster than freight', share: 0.083 },
  instant: { label: 'Instant', about: 'Every capital hears everything at once', share: 0 },
};

/** Size of the mapped space and the speed of ordinary ships across it. */
export function paceOf(config: Pick<GalaxyConfig, 'scope' | 'ships' | 'messages'>) {
  const pace = SHIP_SPEEDS[config.ships ?? 'standard'].pace;
  const radiusLy = config.scope === 'sector' ? 5000 : config.scope === 'quadrant' ? 35000 : 50000;
  return {
    radiusLy,
    lyPerDay: (config.scope === 'sector' ? 100 : 250) * pace,
    /** Hours lost at every star on the way */
    hoursPerStop: 12,
    /** Time that news takes, as a share of the time a ship does */
    news: MESSAGE_RULES[config.messages ?? 'courier'].share,
  };
}

export interface Chart {
  systems: StarSystem[];
  at: Map<string, number>;
  news: number;
  /** Days for an ordinary ship from one system to every other */
  from(systemId: string): Float64Array;
}

/** How much longer each star's lanes take: ships feel their way through a nebula at half speed. */
export const dragOf = (systems: StarSystem[], wild: Map<string, WildRegion>) => systems.map((s) => (wild.get(s.id)?.kind === 'Nebula' ? 2 : 1));

/** Time along one lane, as the length of local lane that would take as long. */
export const laneTime = (a: Arc, from: number, drag: number[]) => (a.length * ((drag[from] + drag[a.to]) / 2)) / LANE_TIERS[tierOf(a.lane)].speed;

/** Works out journeys on demand and keeps them, since most questions are about the same few capitals. */
export function chartOf(
  systems: StarSystem[], lanes: Iterable<Hyperlane>, config: Pick<GalaxyConfig, 'scope' | 'ships' | 'messages'>, wild: Map<string, WildRegion> = new Map()
): Chart {
  const { radiusLy, lyPerDay, hoursPerStop, news } = paceOf(config);
  const at = new Map(systems.map((s, i) => [s.id, i]));
  const arcs = arcsOf(systems, lanes);
  const drag = dragOf(systems, wild);
  const perUnit = radiusLy / GALAXY_RADIUS / lyPerDay;
  const known = new Map<string, Float64Array>();
  return {
    systems, at, news,
    from(id) {
      let days = known.get(id);
      if (!days) {
        const start = at.get(id);
        days = start === undefined
          ? new Float64Array(systems.length).fill(Infinity)
          : quickestFrom(start, arcs, (a, from) => laneTime(a, from, drag) * perUnit + hoursPerStop / 24).time;
        known.set(id, days);
      }
      return days;
    },
  };
}

const charts = new WeakMap<GalaxyData, Chart>();
/** Journeys across a finished map, for the panels and views that show them. */
export function mapChart(galaxy: GalaxyData): Chart {
  let chart = charts.get(galaxy);
  if (!chart) charts.set(galaxy, (chart = chartOf(galaxy.systems, galaxy.hyperlanes, galaxy.config, wildSystems(galaxy))));
  return chart;
}

/** Days before word from one star reaches the capital, or an order comes back the other way. */
export function newsDays(chart: Chart, emp: Pick<Empire, 'capitalSystemId' | 'technologies'>, systemId: string): number {
  const i = chart.at.get(systemId);
  if (i === undefined || chart.news === 0) return 0;
  const days = chart.from(emp.capitalSystemId)[i];
  // A province with no lane home is still visited, in time
  return (Number.isFinite(days) ? days : 1500) * chart.news * (1 - techEffects(emp).signals);
}

/** Share of decisions that cannot wait for the capital: none next door, half when word takes four months. */
export const selfRule = (days: number) => days / (days + 120);

/** Share of its strength a fleet keeps this many days of travel from its own docks. */
export const supplied = (days: number) => (Number.isFinite(days) ? 1 - 0.5 * (days / (days + 200)) : 0.5);

/** Days of travel to a star from the nearest place where a nation can load and repair ships. */
export function supplyDays(chart: Chart, emp: Empire, systemId: string, bases: Iterable<string>): number {
  const days = chart.from(systemId);
  let best = Infinity;
  for (const id of bases) {
    const i = chart.at.get(id);
    if (i !== undefined && days[i] < best) best = days[i];
  }
  return best * (1 - techEffects(emp).freight * 0.6);
}

/** Systems from which a nation can supply a war: its capital, its docks, and its great worlds. */
export function basesOf(emp: Empire, owned: Iterable<StarSystem>): string[] {
  const out = [emp.capitalSystemId];
  for (const s of owned) {
    if (
      s.stations.some((st) => st.empireId === emp.id && (st.type === 'Starport' || st.type === 'Citadel')) ||
      s.planets.some((p) => p.colonyEmpireId === emp.id && (p.populationBillions >= 12 || p.specialty?.kind === 'shipyard' || p.specialty?.kind === 'arsenal' || p.specialty?.kind === 'fortress'))
    ) out.push(s.id);
  }
  return out;
}

export interface Remoteness {
  /** Days for word to cross to the average citizen and to the farthest province */
  mean: number;
  far: number;
  farId: string | null;
  /** Share of decisions made without the capital */
  selfRule: number;
}

/** How far a nation has spread beyond what its capital can follow. */
export function remotenessOf(chart: Chart, emp: Empire, owned: Iterable<StarSystem>): Remoteness {
  let people = 0, mean = 0, far = 0, ruled = 0, farId: string | null = null;
  for (const s of owned) {
    const n = s.planets.reduce((sum, p) => sum + (p.colonyEmpireId === emp.id ? p.populationBillions : 0), 0.2);
    const days = newsDays(chart, emp, s.id);
    people += n;
    mean += n * days;
    ruled += n * selfRule(days);
    if (days > far) [far, farId] = [days, s.id];
  }
  return people > 0 ? { mean: mean / people, far, farId, selfRule: ruled / people } : { mean: 0, far: 0, farId: null, selfRule: 0 };
}
