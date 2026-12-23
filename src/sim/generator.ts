import type { GalaxyConfig, GalaxyData } from '../types/galaxy';
import { runGravitySimulation } from './gravity';
import { buildHierarchy } from './hierarchy';
import { simulateHistory } from './history';
import { generateGalaxyName, PRNG } from './prng';
import { generateSystemsAndLanes } from './systems';

/**
 * Generates a complete sci-fi galaxy:
 * 1. Gravitational vector particle simulation (forms the galaxy's organic shape)
 * 2. Exact 5-tier hierarchy (4 Quadrants -> Super Sectors -> Sectors -> Sub-Sectors -> Systems)
 * 3. Star systems, planets, moons, nebulae, and connected hyperlane network
 * 4. Stellaris + Dwarf Fortress historical simulation (life, FTL, colonization, wars, legends)
 */
export function generateGalaxy(config: GalaxyConfig): GalaxyData {
  const rng = new PRNG(`${config.seed}:meta`);
  const name = generateGalaxyName(rng);

  // 1. Gravity vector simulation
  const grav = runGravitySimulation(config);

  // 2. Watertight 5-tier spatial hierarchy
  const hierarchy = buildHierarchy(grav.particles, grav.radius, config);

  // 3. Star systems, planets, nebulae, hyperlanes
  const { systems, hyperlanes, nebulae } = generateSystemsAndLanes(
    hierarchy,
    config.seed,
    config.hyperlaneDensity ?? 0.45
  );

  // 4. Procedural history simulation
  const history = simulateHistory(systems, hyperlanes, config);

  return {
    name,
    config: { ...config },
    radius: grav.radius,
    quadrants: hierarchy.quadrants,
    superSectors: hierarchy.superSectors,
    sectors: hierarchy.sectors,
    subSectors: hierarchy.subSectors,
    systems,
    hyperlanes,
    tradeRoutes: history.tradeRoutes,
    fleets: history.fleets,
    tradeFleets: history.tradeFleets,
    nebulae,
    species: history.species,
    empires: history.empires,
    federations: history.federations,
    events: history.events,
    snapshots: history.snapshots,
    currentYear: history.currentYear,
    formationFrames: grav.formationFrames,
    gravityField: grav.gravityField,
  };
}

/**
 * Computes which snapshot matches a given timeline year.
 */
export function getSnapshotForYear(galaxy: GalaxyData, year: number) {
  if (galaxy.snapshots.length === 0) return null;
  let best = galaxy.snapshots[0];
  for (const snap of galaxy.snapshots) {
    if (snap.year <= year) best = snap;
    else break;
  }
  return best;
}
