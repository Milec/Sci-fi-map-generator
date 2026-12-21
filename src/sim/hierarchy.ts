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
  hashString,
  PRNG,
} from './prng';

export interface HierarchyResult {
  quadrants: Quadrant[];
  superSectors: SuperSector[];
  sectors: Sector[];
  subSectors: SubSector[];
  /** Parallel to returned particles (may include a few frontier stars for sparse sub-sectors) */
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

/**
 * Sutherland-Hodgman clip of a convex polygon against half-plane:
 * (p - mid) · normal <= 0  (keeps points closer to siteA than siteB)
 */
export function clipPolygonByBisector(poly: Vec2[], siteA: Vec2, siteB: Vec2): Vec2[] {
  if (poly.length < 3) return [];
  const mx = (siteA.x + siteB.x) * 0.5;
  const my = (siteA.y + siteB.y) * 0.5;
  const nx = siteB.x - siteA.x;
  const ny = siteB.y - siteA.y;

  const evalSide = (p: Vec2) => (p.x - mx) * nx + (p.y - my) * ny;

  const output: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const currDist = evalSide(curr);
    const prevDist = evalSide(prev);
    const currIn = currDist <= 1e-6;
    const prevIn = prevDist <= 1e-6;

    if (currIn !== prevIn) {
      const denom = prevDist - currDist;
      const t = Math.abs(denom) < 1e-9 ? 0.5 : prevDist / denom;
      output.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      });
    }
    if (currIn) {
      output.push(curr);
    }
  }
  return output;
}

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
 * Transforms a rigid convex polygon into an organic, flowing boundary by
 * subdividing each edge and applying deterministic perpendicular wave displacement.
 * Uses canonical sorted endpoints so sibling polygons sharing an edge interlock cleanly.
 */
function organicizePolygon(poly: Vec2[], seedSalt: number, amplitude: number, radius: number): Vec2[] {
  if (poly.length < 3 || amplitude <= 0) return poly;
  const out: Vec2[] = [];
  const subSteps = 4;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    out.push(a);

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 18) continue;

    // Keep outer galactic rim smooth (don't jagged-displace rim arc)
    const rA = Math.hypot(a.x, a.y);
    const rB = Math.hypot(b.x, b.y);
    const isOuterRim = rA > radius * 0.94 && rB > radius * 0.94;
    if (isOuterRim) continue;

    // Canonical edge direction so both sides of a shared border compute identical points
    const axq = Math.round(a.x * 2);
    const ayq = Math.round(a.y * 2);
    const bxq = Math.round(b.x * 2);
    const byq = Math.round(b.y * 2);
    const forward = axq < bxq || (axq === bxq && ayq <= byq);

    const p0 = forward ? a : b;
    const p1 = forward ? b : a;
    const key = `${Math.round(p0.x * 2)},${Math.round(p0.y * 2)}:${Math.round(p1.x * 2)},${Math.round(p1.y * 2)}:${seedSalt}`;
    const h = hashString(key);
    const phase1 = ((h & 0xffff) / 65535) * Math.PI * 2;
    const phase2 = (((h >>> 16) & 0xffff) / 65535) * Math.PI * 2;

    const nx = -(p1.y - p0.y) / len;
    const ny = (p1.x - p0.x) / len;
    const amp = Math.min(amplitude, len * 0.16);

    for (let s = 1; s < subSteps; s++) {
      const tEdge = s / subSteps;
      const tCanon = forward ? tEdge : 1 - tEdge;
      // Smooth envelope pinned to 0 at endpoints so corners stay watertight
      const env = Math.sin(tCanon * Math.PI);
      const wave =
        Math.sin(tCanon * Math.PI * 2 + phase1) * 0.65 +
        Math.sin(tCanon * Math.PI * 3 + phase2) * 0.35;
      const disp = wave * env * amp;

      out.push({
        x: a.x + dx * tEdge + nx * disp,
        y: a.y + dy * tEdge + ny * disp,
      });
    }
  }
  return out;
}

/**
 * Generates an organic, gently spiraled wedge polygon for quadrant qIndex in [0..3].
 */
function buildQuadrantPolygon(qIndex: number, radius: number): Vec2[] {
  const startAngle = -Math.PI + qIndex * (Math.PI / 2);
  const endAngle = startAngle + Math.PI / 2;
  const spiralTwist = 0.24;
  const spokeSteps = 6;
  const arcSteps = 18;

  const poly: Vec2[] = [{ x: 0, y: 0 }];
  // Gently curved inner-to-outer spoke along startAngle
  for (let i = 1; i <= spokeSteps; i++) {
    const f = i / spokeSteps;
    const r = f * radius;
    const a = startAngle + spiralTwist * f;
    poly.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  // Outer galactic rim arc
  for (let i = 1; i <= arcSteps; i++) {
    const a =
      startAngle + spiralTwist + (endAngle - startAngle) * (i / arcSteps);
    poly.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  // Gently curved outer-to-inner return spoke along endAngle
  for (let i = spokeSteps - 1; i >= 1; i--) {
    const f = i / spokeSteps;
    const r = f * radius;
    const a = endAngle + spiralTwist * f;
    poly.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return poly;
}

/**
 * Partitions a parent convex polygon into `k` watertight child Voronoi polygons,
 * using k-means on the points inside it (with Lloyd relaxation fallback so no cell is empty).
 */
function subdividePolygon(
  parentPoly: Vec2[],
  points: Vec2[],
  k: number,
  rng: PRNG
): { polygons: Vec2[][]; centroids: Vec2[] } {
  const parentCentroid = computePolygonCentroid(parentPoly);
  const sites: Vec2[] = [];

  if (points.length >= k) {
    // K-means++ initialization from actual star positions
    const first = points[rng.int(0, points.length - 1)];
    sites.push({ x: first.x, y: first.y });

    for (let s = 1; s < k; s++) {
      let bestPt = points[0];
      let bestD2 = -1;
      for (const p of points) {
        let minD2 = Infinity;
        for (const existing of sites) {
          const d2 = (p.x - existing.x) ** 2 + (p.y - existing.y) ** 2;
          if (d2 < minD2) minD2 = d2;
        }
        if (minD2 > bestD2) {
          bestD2 = minD2;
          bestPt = p;
        }
      }
      // Small jitter to avoid coincident sites
      sites.push({ x: bestPt.x + rng.range(-1, 1), y: bestPt.y + rng.range(-1, 1) });
    }

    // 4 iterations of k-means blended with parent geometry
    for (let iter = 0; iter < 4; iter++) {
      const sums = sites.map(() => ({ x: 0, y: 0, n: 0 }));
      for (const p of points) {
        let bestIdx = 0;
        let bestD2 = Infinity;
        for (let i = 0; i < sites.length; i++) {
          const d2 = (p.x - sites[i].x) ** 2 + (p.y - sites[i].y) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
        sums[bestIdx].x += p.x;
        sums[bestIdx].y += p.y;
        sums[bestIdx].n++;
      }
      for (let i = 0; i < sites.length; i++) {
        if (sums[i].n > 0) {
          sites[i].x = sums[i].x / sums[i].n;
          sites[i].y = sums[i].y / sums[i].n;
        }
      }
    }
  } else {
    // Fallback: seed sites inside parent polygon around centroid
    for (let s = 0; s < k; s++) {
      const v = parentPoly[s % parentPoly.length];
      sites.push({
        x: parentCentroid.x * 0.55 + v.x * 0.45 + rng.range(-4, 4),
        y: parentCentroid.y * 0.55 + v.y * 0.45 + rng.range(-4, 4),
      });
    }
  }

  // 2 Lloyd relaxation passes to keep polygons clean and well-proportioned
  let polygons: Vec2[][] = [];
  for (let pass = 0; pass < 2; pass++) {
    polygons = sites.map((siteA, i) => {
      let cell = parentPoly;
      for (let j = 0; j < sites.length; j++) {
        if (i === j) continue;
        cell = clipPolygonByBisector(cell, siteA, sites[j]);
        if (cell.length < 3) break;
      }
      return cell;
    });

    if (pass === 0) {
      for (let i = 0; i < sites.length; i++) {
        if (polygons[i].length >= 3) {
          const c = computePolygonCentroid(polygons[i]);
          // Blend 55% star-kmeans, 45% geometric centroid
          sites[i] = {
            x: sites[i].x * 0.55 + c.x * 0.45,
            y: sites[i].y * 0.55 + c.y * 0.45,
          };
        }
      }
    }
  }

  const centroids = polygons.map((poly, idx) =>
    poly.length >= 3 ? computePolygonCentroid(poly) : sites[idx]
  );

  return { polygons, centroids };
}

function samplePointInPolygon(poly: Vec2[], centroid: Vec2, rng: PRNG): Vec2 {
  if (poly.length < 3) return { x: centroid.x, y: centroid.y };
  const idx = rng.int(0, poly.length - 1);
  const a = poly[idx];
  const b = poly[(idx + 1) % poly.length];
  let r1 = rng.next();
  let r2 = rng.next();
  if (r1 + r2 > 1) {
    r1 = 1 - r1;
    r2 = 1 - r2;
  }
  // Keep slightly away from exact border
  const px = centroid.x + (a.x - centroid.x) * r1 * 0.8 + (b.x - centroid.x) * r2 * 0.8;
  const py = centroid.y + (a.y - centroid.y) * r1 * 0.8 + (b.y - centroid.y) * r2 * 0.8;
  return { x: px, y: py };
}

/**
 * Builds the exact 5-tier galactic hierarchy:
 * Galaxy -> 4 Quadrants -> Super Sectors -> Sectors -> Sub-Sectors -> Star Systems
 */
export function buildHierarchy(
  rawParticles: SimulatedParticle[],
  radius: number,
  config: GalaxyConfig
): HierarchyResult {
  const rng = new PRNG(`${config.seed}:hierarchy`);
  const particles = rawParticles.map((p) => ({ ...p }));

  const quadrants: Quadrant[] = [];
  const superSectors: SuperSector[] = [];
  const sectors: Sector[] = [];
  const subSectors: SubSector[] = [];

  // 1. Build 4 Quadrants
  for (let q = 0; q < 4; q++) {
    const poly = buildQuadrantPolygon(q, radius);
    const centroid = computePolygonCentroid(poly);
    const meta = QUADRANT_DEFAULTS[q];
    quadrants.push({
      id: `quad-${q}`,
      tier: 'quadrant',
      index: q,
      name: meta.name,
      polygon: poly,
      centroid,
      color: meta.color,
      superSectorIds: [],
      lore: `One of the four great cardinal quadrants of the galaxy, anchored around the galactic core.`,
    });
  }

  // Assign each particle to its Quadrant by spiraled angle
  const quadrantParticleIdx: number[][] = [[], [], [], []];
  for (let i = 0; i < particles.length; i++) {
    const r = Math.hypot(particles[i].x, particles[i].y);
    const twist = 0.24 * Math.min(1, r / radius);
    let a = Math.atan2(particles[i].y, particles[i].x) - twist;
    while (a < -Math.PI) a += Math.PI * 2;
    while (a >= Math.PI) a -= Math.PI * 2;
    const qIdx = Math.min(3, Math.max(0, Math.floor((a + Math.PI) / (Math.PI / 2))));
    quadrantParticleIdx[qIdx].push(i);
  }

  const assignments: {
    quadrantId: string;
    superSectorId: string;
    sectorId: string;
    subSectorId: string;
  }[] = new Array(particles.length);

  // 2. Recursively subdivide Quadrant -> Super Sectors -> Sectors -> Sub-Sectors
  for (let q = 0; q < 4; q++) {
    const quad = quadrants[q];
    const qIndices = quadrantParticleIdx[q];
    const qPts = qIndices.map((idx) => ({ x: particles[idx].x, y: particles[idx].y }));

    const ssRes = subdividePolygon(quad.polygon, qPts, config.superSectorsPerQuadrant, rng);

    for (let ssi = 0; ssi < ssRes.polygons.length; ssi++) {
      const ssId = `ss-${q}-${ssi}`;
      const ssPoly = ssRes.polygons[ssi];
      const ssCentroid = ssRes.centroids[ssi];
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
        lore: `A vast super sector within ${quad.name}, shaped by galactic gravitational currents.`,
      };
      superSectors.push(superSector);

      // Find particles inside this Super Sector
      const ssIndices = qIndices.filter((idx) => {
        const pt = particles[idx];
        return ssPoly.length >= 3 && pointInPolygon(pt, ssPoly);
      });
      const ssPts = ssIndices.map((idx) => ({ x: particles[idx].x, y: particles[idx].y }));

      const secRes = subdividePolygon(ssPoly, ssPts, config.sectorsPerSuperSector, rng);

      for (let si = 0; si < secRes.polygons.length; si++) {
        const secId = `sec-${q}-${ssi}-${si}`;
        const secPoly = secRes.polygons[si];
        const secCentroid = secRes.centroids[si];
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
          lore: `A strategic stellar sector belonging to ${superSector.name}.`,
        };
        sectors.push(sector);

        const secIndices = ssIndices.filter((idx) => {
          const pt = particles[idx];
          return secPoly.length >= 3 && pointInPolygon(pt, secPoly);
        });
        const secPts = secIndices.map((idx) => ({ x: particles[idx].x, y: particles[idx].y }));

        const subRes = subdividePolygon(secPoly, secPts, config.subSectorsPerSector, rng);

        for (let subi = 0; subi < subRes.polygons.length; subi++) {
          const subId = `sub-${q}-${ssi}-${si}-${subi}`;
          const subPoly = subRes.polygons[subi];
          const subCentroid = subRes.centroids[subi];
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
            lore: `A local sub-sector cluster within ${sector.name}.`,
          };
          subSectors.push(subSector);

          const subIndices = secIndices.filter((idx) => {
            const pt = particles[idx];
            return subPoly.length >= 3 && pointInPolygon(pt, subPoly);
          });

          for (const idx of subIndices) {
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

  // Assign any unassigned boundary-edge particles to the nearest sub-sector centroid
  for (let i = 0; i < particles.length; i++) {
    if (!assignments[i]) {
      let bestSub = subSectors[0];
      let bestD2 = Infinity;
      for (const sub of subSectors) {
        const d2 = (particles[i].x - sub.centroid.x) ** 2 + (particles[i].y - sub.centroid.y) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestSub = sub;
        }
      }
      assignments[i] = {
        quadrantId: bestSub.quadrantId,
        superSectorId: bestSub.superSectorId,
        sectorId: bestSub.sectorId,
        subSectorId: bestSub.id,
      };
    }
  }

  // Ensure every Sub-Sector has at least 2 star systems (spawn frontier systems in deep-void sub-sectors)
  const countsBySub = new Map<string, number>();
  for (const a of assignments) {
    countsBySub.set(a.subSectorId, (countsBySub.get(a.subSectorId) ?? 0) + 1);
  }
  for (const sub of subSectors) {
    const count = countsBySub.get(sub.id) ?? 0;
    if (count < 2 && sub.polygon.length >= 3) {
      const needed = 2 - count;
      for (let k = 0; k < needed; k++) {
        const pt = samplePointInPolygon(sub.polygon, sub.centroid, rng);
        particles.push({
          x: pt.x,
          y: pt.y,
          z: rng.gaussian() * 32,
          vx: 0,
          vy: 0,
          vz: 0,
          mass: 0.8,
        });
        assignments.push({
          quadrantId: sub.quadrantId,
          superSectorId: sub.superSectorId,
          sectorId: sub.sectorId,
          subSectorId: sub.id,
        });
      }
    }
  }

  // Organicize all region polygons so borders flow naturally instead of rigid straight lines
  const seedHash = hashString(config.seed);
  for (const ss of superSectors) {
    ss.polygon = organicizePolygon(ss.polygon, seedHash ^ 101, 26, radius);
  }
  for (const sec of sectors) {
    sec.polygon = organicizePolygon(sec.polygon, seedHash ^ 202, 18, radius);
  }
  for (const sub of subSectors) {
    sub.polygon = organicizePolygon(sub.polygon, seedHash ^ 303, 12, radius);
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
