import type { GalacticCore, GalaxyConfig, GalaxyData } from '../types/galaxy';
import { layStars } from './reshape';
import { openGateways } from './beyond';
import { paceOf } from './distance';
import { buildHierarchy } from './hierarchy';
import { simulateHistory } from './history';
import type { OnProgress } from './progress';
import { generateGalaxyName, generateSyllableName, PRNG } from './prng';
import { generateSystemsAndLanes } from './systems';

/**
 * Generates a complete sci-fi galaxy:
 * 1. Gravitational vector particle simulation (forms the galaxy's organic shape; dual SMBHs for colliding galaxies)
 * 2. Exact 5-tier hierarchy (4 Quadrants -> Super Sectors -> Sectors -> Sub-Sectors -> Systems)
 * 3. Star systems, planets, moons, nebulae, and connected hyperlane network
 * 4. Stellaris + Dwarf Fortress historical simulation (life, FTL, colonization, wars, legends)
 */
export function generateGalaxy(config: GalaxyConfig, onProgress?: OnProgress): GalaxyData {
  onProgress?.(0, 'Gathering stars');
  const rng = new PRNG(`${config.seed}:meta`);
  const parent = generateGalaxyName(rng);
  const scope = config.scope ?? 'galaxy';
  const name = scope === 'galaxy' ? parent : `The ${generateSyllableName(new PRNG(`${config.seed}:part`))} ${scope === 'quadrant' ? 'Quadrant' : 'Sector'}`;

  // 1. Gravity vector simulation
  const grav = layStars(config);

  // Build named Supermassive Black Hole core(s)
  const isColliding = config.preset === 'colliding' && grav.cores.length >= 2;
  const secondaryGalaxyName = isColliding ? generateGalaxyName(rng) : parent;
  const cores: GalacticCore[] = grav.cores.map((c, idx) => {
    const smbhRoot = generateSyllableName(rng);
    const baseMass = Number((config.coreMass * 4.2 * c.massRatio * rng.range(0.85, 1.45)).toFixed(1));
    const coreGalaxyName = idx === 0 ? parent : secondaryGalaxyName;
    const coreLabel = isColliding
      ? idx === 0
        ? `${smbhRoot} A*`
        : `${smbhRoot} B*`
      : `${smbhRoot} A*`;
    return {
      id: `core-${idx}`,
      name: coreLabel,
      galaxyName: coreGalaxyName,
      x: c.x,
      y: c.y,
      z: c.z,
      massMillionsSolar: Math.max(0.8, baseMass),
      radiusScale: c.radiusScale,
      clearanceRadius: c.clearanceRadius,
      isPrimary: c.isPrimary,
      lore: isColliding
        ? idx === 0
          ? `Primary supermassive black hole anchoring ${parent}, locked in a gravitational merger with ${secondaryGalaxyName}.`
          : `Secondary colliding nucleus of ${secondaryGalaxyName}, tearing sweeping tidal bridges across ${parent}.`
        : grav.cores.length > 1
        ? `One of two supermassive black holes anchoring ${parent}. Surrounding core sectors maintain competing astrogation datums centered on each nucleus.`
        : `Central supermassive black hole and luminous core bulge anchoring the gravitational potential of ${parent}.`,
    };
  });

  onProgress?.(0.08, 'Charting systems');

  // 2. Watertight 5-tier spatial hierarchy
  const hierarchy = buildHierarchy(grav.particles, grav.radius, config);

  // 3. Star systems, planets, nebulae, hyperlanes
  const { systems, hyperlanes, nebulae } = generateSystemsAndLanes(
    hierarchy,
    config.seed,
    config.hyperlaneDensity ?? 0.45
  );

  const gateways = scope === 'galaxy' ? undefined : openGateways(config.seed, systems, cores);

  const pace = paceOf(config);
  // 4. Procedural history simulation
  const history = simulateHistory(systems, hyperlanes, config, { ...hierarchy, gateways }, nebulae, (done, text) => onProgress?.(0.12 + done * 0.88, text));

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
    armies: history.armies,
    warships: history.warships,
    dealings: history.dealings,
    plots: history.plots,
    companies: history.companies,
    bands: history.bands,
    communities: history.communities,
    tradeFleets: history.tradeFleets,
    nebulae,
    species: history.species,
    empires: history.empires,
    federations: history.federations,
    events: history.events,
    snapshots: history.snapshots,
    deepTime: history.deepTime,
    wars: history.wars,
    faiths: history.faiths,
    crises: history.crises,
    houses: history.houses,
    crops: history.crops,
    languages: history.languages,
    figures: history.figures,
    wilds: history.wilds,
    majorRoutes: history.majorRoutes,
    currentYear: history.currentYear,
    cores,
    dustClouds: grav.dustClouds,
    formationFrames: grav.formationFrames,
    gravityField: grav.gravityField,
    // The route planner starts from the speeds that history was simulated with
    ...((gateways || (config.ships ?? 'standard') !== 'standard') && { travel: { radiusLy: pace.radiusLy, lyPerDay: pace.lyPerDay, hoursPerStop: pace.hoursPerStop } }),
    ...(gateways && {
      gateways,
      parentName: parent,
    }),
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
