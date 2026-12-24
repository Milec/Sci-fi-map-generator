import type {
  GalaxyConfig,
  Quadrant,
  Sector,
  SubSector,
  SuperSector,
  Vec2,
} from '../types/galaxy';
import type { SimulatedParticle } from './gravity';
import {
  generateSectorName,
  generateSubSectorName,
  generateSuperSectorName,
  PRNG,
} from './prng';

export interface HierarchyResult {
  quadrants: Quadrant[];
  superSectors: SuperSector[];
  sectors: Sector[];
  subSectors: SubSector[];
  particles: SimulatedParticle[];
  assignments: {
    quadrantId: string;
    superSectorId: string;
    sectorId: string;
    subSectorId: string;
  }[];
}

const QUADRANT_DEFAULTS = [
  { name: 'Alpha Quadrant', color: '#38bdf8' },
  { name: 'Beta Quadrant', color: '#a78bfa' },
  { name: 'Gamma Quadrant', color: '#34d399' },
  { name: 'Delta Quadrant', color: '#fbbf24' },
];

export function computePolygonCentroid(poly: Vec2[]): Vec2 {
  if (poly.length === 0) return { x: 0, y: 0 };
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-5) {
    let sx = 0;
    let sy = 0;
    for (const p of poly) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / poly.length, y: sy / poly.length };
  }
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Andrew's Monotone Chain 2D Convex Hull.
 */
function convexHull(points: Vec2[]): Vec2[] {
  if (points.length <= 2) return points.slice();
  const pts = points
    .slice()
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/**
 * Builds a tight, padded organic hull directly wrapping a cluster's member stars.
 * Empty inter-arm voids remain open space rather than being covered by arbitrary overlays.
 */
function buildOrganicClusterHull(points: Vec2[], padding: number): { polygon: Vec2[]; centroid: Vec2 } {
  if (points.length === 0) {
    return { polygon: [], centroid: { x: 0, y: 0 } };
  }

  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  const centroid = { x: sx / points.length, y: sy / points.length };

  // Handle 1 or 2 star edge cases with a smooth rounded capsule/circle
  if (points.length === 1) {
    const poly: Vec2[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      poly.push({
        x: points[0].x + Math.cos(a) * padding,
        y: points[0].y + Math.sin(a) * padding,
      });
    }
    return { polygon: poly, centroid };
  }

  if (points.length === 2) {
    const a = points[0];
    const b = points[1];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const poly: Vec2[] = [];
    for (let i = 0; i < 6; i++) {
      const t = ang + Math.PI / 2 + (i / 5) * Math.PI;
      poly.push({ x: a.x + Math.cos(t) * padding, y: a.y + Math.sin(t) * padding });
    }
    for (let i = 0; i < 6; i++) {
      const t = ang - Math.PI / 2 + (i / 5) * Math.PI;
      poly.push({ x: b.x + Math.cos(t) * padding, y: b.y + Math.sin(t) * padding });
    }
    return { polygon: poly, centroid };
  }

  const hull = convexHull(points);
  if (hull.length < 3) {
    return buildOrganicClusterHull(points.slice(0, 2), padding);
  }

  // Push each hull vertex outward along its averaged outward edge normal (clean, non-self-intersecting padding)
  const padded: Vec2[] = [];
  const m = hull.length;
  for (let i = 0; i < m; i++) {
    const prev = hull[(i - 1 + m) % m];
    const curr = hull[i];
    const next = hull[(i + 1) % m];

    // Outward normals for CCW hull edges (prev->curr) and (curr->next)
    const e1x = curr.x - prev.x;
    const e1y = curr.y - prev.y;
    const l1 = Math.hypot(e1x, e1y) || 1;
    const n1x = e1y / l1;
    const n1y = -e1x / l1;

    const e2x = next.x - curr.x;
    const e2y = next.y - curr.y;
    const l2 = Math.hypot(e2x, e2y) || 1;
    const n2x = e2y / l2;
    const n2y = -e2x / l2;

    let nx = n1x + n2x;
    let ny = n1y + n2y;
    const nl = Math.hypot(nx, ny);
    if (nl < 1e-4) {
      const dx = curr.x - centroid.x;
      const dy = curr.y - centroid.y;
      const dl = Math.hypot(dx, dy) || 1;
      nx = dx / dl;
      ny = dy / dl;
    } else {
      nx /= nl;
      ny /= nl;
    }

    padded.push({
      x: curr.x + nx * padding,
      y: curr.y + ny * padding,
    });
  }

  // Subdivide long hull edges so spline rendering stays sleek and hugs the star cluster
  const refined: Vec2[] = [];
  for (let i = 0; i < padded.length; i++) {
    const a = padded[i];
    const b = padded[(i + 1) % padded.length];
    refined.push(a);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const segs = Math.max(1, Math.min(4, Math.ceil(len / 125)));
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      refined.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
  }

  return { polygon: refined, centroid };
}

/**
 * Capacity-balanced spatial proximity clustering (k-means++ + margin-priority balanced assignment).
 * Groups `indices` into `k` compact, contiguous clusters of nearby stars with balanced star counts.
 */
function clusterByProximityAndCount(
  particles: SimulatedParticle[],
  indices: number[],
  k: number,
  rng: PRNG
): number[][] {
  if (k <= 1) return [indices.slice()];
  if (indices.length <= k) {
    return Array.from({ length: k }, (_, i) => (i < indices.length ? [indices[i]] : []));
  }

  // 1. K-means++ initialization on actual star coordinates
  const centroids: Vec2[] = [];
  const firstIdx = indices[rng.int(0, indices.length - 1)];
  centroids.push({ x: particles[firstIdx].x, y: particles[firstIdx].y });

  for (let c = 1; c < k; c++) {
    let bestIdx = indices[0];
    let bestD2 = -1;
    for (const idx of indices) {
      const p = particles[idx];
      let minD2 = Infinity;
      for (const cen of centroids) {
        const d2 = (p.x - cen.x) ** 2 + (p.y - cen.y) ** 2;
        if (d2 < minD2) minD2 = d2;
      }
      if (minD2 > bestD2) {
        bestD2 = minD2;
        bestIdx = idx;
      }
    }
    centroids.push({ x: particles[bestIdx].x, y: particles[bestIdx].y });
  }

  // Target per-cluster capacities (exact balanced star count!)
  const baseCap = Math.floor(indices.length / k);
  const extra = indices.length % k;
  const capacities = Array.from({ length: k }, (_, i) => baseCap + (i < extra ? 1 : 0));

  let clusters: number[][] = Array.from({ length: k }, () => []);

  // 2. 8 iterations of capacity-balanced proximity assignment
  for (let iter = 0; iter < 8; iter++) {
    clusters = Array.from({ length: k }, () => []);

    // Rank each star by preference margin (d_second - d_best) so stars strongly belonging
    // to a cluster get first pick of its capacity, keeping clusters super compact!
    const prefs = indices.map((idx) => {
      const p = particles[idx];
      const dists = centroids.map((cen, ci) => ({
        ci,
        d: Math.hypot(p.x - cen.x, p.y - cen.y),
      }));
      dists.sort((a, b) => a.d - b.d);
      const margin = dists.length > 1 ? dists[1].d - dists[0].d : 0;
      return { idx, dists, margin };
    });

    prefs.sort((a, b) => b.margin - a.margin);

    for (const item of prefs) {
      let placed = false;
      for (const cand of item.dists) {
        if (clusters[cand.ci].length < capacities[cand.ci]) {
          clusters[cand.ci].push(item.idx);
          placed = true;
          break;
        }
      }
      if (!placed) {
        clusters[item.dists[0].ci].push(item.idx);
      }
    }

    // Recompute centroids from assigned stars
    for (let ci = 0; ci < k; ci++) {
      const group = clusters[ci];
      if (group.length === 0) continue;
      let sx = 0;
      let sy = 0;
      for (const idx of group) {
        sx += particles[idx].x;
        sy += particles[idx].y;
      }
      centroids[ci] = { x: sx / group.length, y: sy / group.length };
    }
  }

  return clusters;
}

/**
 * Builds the exact 5-tier galactic hierarchy strictly from star counts and spatial proximity:
 * Galaxy -> 4 Quadrants -> Super Sectors -> Sectors -> Sub-Sectors -> Star Systems
 *
 * Every tier's boundary is a tight organic hull wrapping its actual member star clusters.
 */
export function buildHierarchy(
  rawParticles: SimulatedParticle[],
  _radius: number,
  config: GalaxyConfig
): HierarchyResult {
  const rng = new PRNG(`${config.seed}:hierarchy`);
  const particles = rawParticles.map((p) => ({ ...p }));
  const allIndices = particles.map((_, i) => i);

  // On a map that is itself part of a galaxy, the largest regions are not quadrants
  const outsider = config.scope && config.scope !== 'galaxy' ? new PRNG(`${config.seed}:regions`) : null;
  const quadrants: Quadrant[] = [];
  const superSectors: SuperSector[] = [];
  const sectors: Sector[] = [];
  const subSectors: SubSector[] = [];

  const assignments: {
    quadrantId: string;
    superSectorId: string;
    sectorId: string;
    subSectorId: string;
  }[] = new Array(particles.length);

  // 1. Cluster all stars into 4 balanced proximity Quadrants, ordered clockwise around the galactic core
  const rawQuadClusters = clusterByProximityAndCount(particles, allIndices, 4, rng);
  const quadClusters = rawQuadClusters
    .map((group) => {
      let sx = 0;
      let sy = 0;
      for (const idx of group) {
        sx += particles[idx].x;
        sy += particles[idx].y;
      }
      const cx = group.length ? sx / group.length : 0;
      const cy = group.length ? sy / group.length : 0;
      return { group, angle: Math.atan2(cy, cx) };
    })
    .sort((a, b) => a.angle - b.angle)
    .map((x) => x.group);

  // 2. Recursively cluster Quadrant -> Super Sectors -> Sectors -> Sub-Sectors by star count & proximity
  for (let q = 0; q < 4; q++) {
    const qGroup = quadClusters[q];
    const qPts = qGroup.map((idx) => ({ x: particles[idx].x, y: particles[idx].y }));
    const { polygon: qPoly, centroid: qCentroid } = buildOrganicClusterHull(qPts, 88);
    const meta = QUADRANT_DEFAULTS[q];

    const quad: Quadrant = {
      id: `quad-${q}`,
      tier: 'quadrant',
      index: q,
      name: outsider ? generateSuperSectorName(outsider) : meta.name,
      polygon: qPoly,
      centroid: qCentroid,
      color: meta.color,
      superSectorIds: [],
      lore: outsider ? `One of the four main parts of this map, with ${qGroup.length} star systems.` : `Cardinal quadrant grouping ${qGroup.length} nearby star systems.`,
    };
    quadrants.push(quad);

    const ssClusters = clusterByProximityAndCount(
      particles,
      qGroup,
      config.superSectorsPerQuadrant,
      rng
    );

    for (let ssi = 0; ssi < ssClusters.length; ssi++) {
      const ssGroup = ssClusters[ssi];
      const ssId = `ss-${q}-${ssi}`;
      const ssPts = ssGroup.map((idx) => ({ x: particles[idx].x, y: particles[idx].y }));
      const { polygon: ssPoly, centroid: ssCentroid } = buildOrganicClusterHull(ssPts, 66);
      quad.superSectorIds.push(ssId);

      const superSector: SuperSector = {
        id: ssId,
        tier: 'superSector',
        quadrantId: quad.id,
        name: generateSuperSectorName(rng),
        polygon: ssPoly,
        centroid: ssCentroid,
        color: quad.color,
        sectorIds: [],
        lore: `A super sector cluster of ${ssGroup.length} star systems within ${quad.name}.`,
      };
      superSectors.push(superSector);

      const secClusters = clusterByProximityAndCount(
        particles,
        ssGroup,
        config.sectorsPerSuperSector,
        rng
      );

      for (let si = 0; si < secClusters.length; si++) {
        const secGroup = secClusters[si];
        const secId = `sec-${q}-${ssi}-${si}`;
        const secPts = secGroup.map((idx) => ({ x: particles[idx].x, y: particles[idx].y }));
        const { polygon: secPoly, centroid: secCentroid } = buildOrganicClusterHull(secPts, 48);
        superSector.sectorIds.push(secId);

        const sector: Sector = {
          id: secId,
          tier: 'sector',
          quadrantId: quad.id,
          superSectorId: ssId,
          name: generateSectorName(rng),
          polygon: secPoly,
          centroid: secCentroid,
          color: quad.color,
          subSectorIds: [],
          lore: `A stellar sector of ${secGroup.length} proximate systems in ${superSector.name}.`,
        };
        sectors.push(sector);

        const subClusters = clusterByProximityAndCount(
          particles,
          secGroup,
          config.subSectorsPerSector,
          rng
        );

        for (let subi = 0; subi < subClusters.length; subi++) {
          const subGroup = subClusters[subi];
          const subId = `sub-${q}-${ssi}-${si}-${subi}`;
          const subPts = subGroup.map((idx) => ({ x: particles[idx].x, y: particles[idx].y }));
          const { polygon: subPoly, centroid: subCentroid } = buildOrganicClusterHull(subPts, 32);
          sector.subSectorIds.push(subId);

          const subSector: SubSector = {
            id: subId,
            tier: 'subSector',
            quadrantId: quad.id,
            superSectorId: ssId,
            sectorId: secId,
            name: generateSubSectorName(rng),
            polygon: subPoly,
            centroid: subCentroid,
            color: quad.color,
            systemIds: [],
            lore: `A local sub-sector grouping ${subGroup.length} neighboring star systems in ${sector.name}.`,
          };
          subSectors.push(subSector);

          for (const idx of subGroup) {
            assignments[idx] = {
              quadrantId: quad.id,
              superSectorId: ssId,
              sectorId: secId,
              subSectorId: subId,
            };
          }
        }
      }
    }
  }

  return {
    quadrants,
    superSectors,
    sectors,
    subSectors,
    particles,
    assignments,
  };
}
