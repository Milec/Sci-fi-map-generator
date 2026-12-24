import type {
  LayerVisibility,
  MapMode,
  Quadrant,
  Sector,
  SelectionTarget,
  StarSystem,
  SubSector,
  SuperSector,
  Vec2,
} from '../types/galaxy';

export interface EmpireLabelPlacement {
  x: number;
  y: number;
  inscribedRadius: number;
  innerWidth: number;
  innerHeight: number;
  area: number;
}

export interface EmpireBorderGeometry {
  empireId: string;
  /** Star systems this nation or bloc is present in, shared systems included */
  systemCount: number;
  /** Present when 2+ nations share planets/stations in the systems inside this border zone (primary first). */
  coEmpireIds?: string[];
  /** Closed organic border contour loops in galactic plane coordinates */
  loops: Vec2[][];
  /** Visual interior center (pole of inaccessibility) & safe span for auto-fitted emblem + name */
  labelPlacement?: EmpireLabelPlacement;
}

const GRID_RES = 168;
const THRESHOLD = 0.24;

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

function pointInLoop(px: number, py: number, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Even-odd point-in-polygon test across multiple contour loops (handles holes & enclaves).
 */
export function pointInEvenOddLoops(pt: Vec2, loops: Vec2[][]): boolean {
  let hits = 0;
  for (const loop of loops) {
    if (loop.length >= 3 && pointInLoop(pt.x, pt.y, loop)) hits++;
  }
  return hits % 2 === 1;
}

function distSqToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-8) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

function distToLoopsBoundary(px: number, py: number, loops: Vec2[][]): number {
  let minD2 = Infinity;
  for (const loop of loops) {
    const n = loop.length;
    if (n < 2) continue;
    // Sample every 2nd vertex when loops are dense from Chaikin smoothing for speed
    const step = n > 64 ? 2 : 1;
    for (let i = 0; i < n; i += step) {
      const a = loop[i];
      const b = loop[(i + step) % n];
      const d2 = distSqToSegment(px, py, a.x, a.y, b.x, b.y);
      if (d2 < minD2) minD2 = d2;
    }
  }
  return Math.sqrt(minD2);
}

/**
 * Computes the horizontal interior chord width containing (px, py) across all loops.
 */
function horizontalInteriorSpan(px: number, py: number, loops: Vec2[][]): number {
  const xs: number[] = [];
  for (const loop of loops) {
    const n = loop.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = loop[j];
      const b = loop[i];
      if ((a.y > py) !== (b.y > py)) {
        const xHit = a.x + ((py - a.y) * (b.x - a.x)) / (b.y - a.y + 1e-12);
        xs.push(xHit);
      }
    }
  }
  if (xs.length < 2) return 0;
  xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (px >= xs[i] - 1e-3 && px <= xs[i + 1] + 1e-3) {
      return xs[i + 1] - xs[i];
    }
  }
  return 0;
}

/**
 * Computes the vertical interior chord height containing (px, py) across all loops.
 */
function verticalInteriorSpan(px: number, py: number, loops: Vec2[][]): number {
  const ys: number[] = [];
  for (const loop of loops) {
    const n = loop.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = loop[j];
      const b = loop[i];
      if ((a.x > px) !== (b.x > px)) {
        const yHit = a.y + ((px - a.x) * (b.y - a.y)) / (b.x - a.x + 1e-12);
        ys.push(yHit);
      }
    }
  }
  if (ys.length < 2) return 0;
  ys.sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i += 2) {
    if (py >= ys[i] - 1e-3 && py <= ys[i + 1] + 1e-3) {
      return ys[i + 1] - ys[i];
    }
  }
  return 0;
}

/**
 * Finds the best visual interior center (pole of inaccessibility biased toward wide horizontal room)
 * for placing an auto-fitted emblem + empire name inside its organic territory border.
 */
function computeLabelPlacement(loops: Vec2[][]): EmpireLabelPlacement | undefined {
  if (loops.length === 0) return undefined;

  let bestLoop: Vec2[] | null = null;
  let bestArea = -1;
  for (const loop of loops) {
    if (loop.length < 3) continue;
    let area = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      area += a.x * b.y - b.x * a.y;
    }
    const absArea = Math.abs(area) * 0.5;
    if (absArea > bestArea) {
      bestArea = absArea;
      bestLoop = loop;
    }
  }

  if (!bestLoop || bestArea < 400) return undefined;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const p of bestLoop) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    sumX += p.x;
    sumY += p.y;
  }

  const boxW = maxX - minX;
  const boxH = maxY - minY;
  if (boxW < 10 || boxH < 10) return undefined;

  const gridN = 14;
  const stepX = boxW / gridN;
  const stepY = boxH / gridN;

  let bestX = sumX / bestLoop.length;
  let bestY = sumY / bestLoop.length;
  let bestScore = -1;
  let bestR = 0;

  const evaluateCandidate = (cx: number, cy: number) => {
    if (!pointInEvenOddLoops({ x: cx, y: cy }, loops)) return;
    const r = distToLoopsBoundary(cx, cy, loops);
    const w = horizontalInteriorSpan(cx, cy, loops);
    // Prefer deep interior points that also enjoy wide horizontal room for the nation name
    const score = r * 1.12 + Math.min(w, r * 4.2) * 0.24;
    if (score > bestScore) {
      bestScore = score;
      bestX = cx;
      bestY = cy;
      bestR = r;
    }
  };

  // Evaluate centroid first as baseline
  evaluateCandidate(bestX, bestY);

  // Coarse interior grid scan
  for (let gy = 0; gy < gridN; gy++) {
    const cy = minY + (gy + 0.5) * stepY;
    for (let gx = 0; gx < gridN; gx++) {
      const cx = minX + (gx + 0.5) * stepX;
      evaluateCandidate(cx, cy);
    }
  }

  // Local refinement around the best coarse interior point
  const refStepX = stepX * 0.28;
  const refStepY = stepY * 0.28;
  const seedX = bestX;
  const seedY = bestY;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue;
      evaluateCandidate(seedX + dx * refStepX, seedY + dy * refStepY);
    }
  }

  if (bestR <= 0) {
    bestR = Math.min(boxW, boxH) * 0.35;
  }

  // Measure safe horizontal width across the emblem + text vertical band so neither emblem nor text crosses borders
  const wMid = horizontalInteriorSpan(bestX, bestY, loops);
  const wText = horizontalInteriorSpan(bestX, bestY + bestR * 0.42, loops);
  const wLow = horizontalInteriorSpan(bestX, bestY + bestR * 0.22, loops);
  const wHigh = horizontalInteriorSpan(bestX, bestY - bestR * 0.25, loops);
  const spans = [wMid, wLow, wText, wHigh].filter((v) => v > 0);
  const minBandW = spans.length > 0 ? Math.min(...spans) : bestR * 1.7;
  const innerWidth = Math.max(bestR * 1.3, Math.min(wMid || bestR * 1.8, minBandW * 1.04));
  const innerHeight = Math.max(bestR * 1.75, verticalInteriorSpan(bestX, bestY, loops));

  return {
    x: bestX,
    y: bestY,
    inscribedRadius: bestR,
    innerWidth,
    innerHeight,
    area: bestArea,
  };
}

/**
 * Chaikin's corner-cutting algorithm on a closed loop for silk-smooth organic borders.
 */
function smoothClosedLoop(pts: Vec2[], passes = 2): Vec2[] {
  let cur = pts;
  for (let p = 0; p < passes; p++) {
    if (cur.length < 3) break;
    const next: Vec2[] = [];
    const n = cur.length;
    for (let i = 0; i < n; i++) {
      const a = cur[i];
      const b = cur[(i + 1) % n];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    cur = next;
  }
  return cur;
}

/**
 * Stitches unordered Marching Squares line segments into closed polygon loops.
 */
function stitchSegmentsToLoops(segments: Seg[]): Vec2[][] {
  if (segments.length === 0) return [];

  const quant = (x: number, y: number) => `${Math.round(x * 10)},${Math.round(y * 10)}`;
  const adj = new Map<string, { segIdx: number; otherX: number; otherY: number; otherKey: string }[]>();

  const addEdge = (k1: string, k2: string, segIdx: number, x2: number, y2: number) => {
    let list = adj.get(k1);
    if (!list) {
      list = [];
      adj.set(k1, list);
    }
    list.push({ segIdx, otherX: x2, otherY: y2, otherKey: k2 });
  };

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const k1 = quant(s.ax, s.ay);
    const k2 = quant(s.bx, s.by);
    if (k1 === k2) continue;
    addEdge(k1, k2, i, s.bx, s.by);
    addEdge(k2, k1, i, s.ax, s.ay);
  }

  const used = new Uint8Array(segments.length);
  const loops: Vec2[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const startSeg = segments[i];
    const startKey = quant(startSeg.ax, startSeg.ay);
    let currKey = quant(startSeg.bx, startSeg.by);
    const loop: Vec2[] = [
      { x: startSeg.ax, y: startSeg.ay },
      { x: startSeg.bx, y: startSeg.by },
    ];

    let guard = 0;
    while (currKey !== startKey && guard++ < segments.length + 2) {
      const neighbors = adj.get(currKey);
      if (!neighbors) break;
      let advanced = false;
      for (const nb of neighbors) {
        if (!used[nb.segIdx]) {
          used[nb.segIdx] = 1;
          loop.push({ x: nb.otherX, y: nb.otherY });
          currKey = nb.otherKey;
          advanced = true;
          break;
        }
      }
      if (!advanced) break;
    }

    if (loop.length >= 4) {
      const first = loop[0];
      const last = loop[loop.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 1) {
        loop.pop();
      }
      loops.push(smoothClosedLoop(loop, 2));
    }
  }

  return loops;
}

/** Closed, smoothed outlines of the area where a square field is above zero. */
export const contourLoops = (field: Float32Array, res: number, cellSize: number, origin: number): Vec2[][] =>
  stitchSegmentsToLoops(marchingSquares(field, res, cellSize, origin));

/**
 * Extracts zero-contour segments from a 2D scalar field using Marching Squares.
 */
function marchingSquares(field: Float32Array, res: number, cellSize: number, origin: number): Seg[] {
  const segs: Seg[] = [];

  const interp = (v1: number, v2: number) => {
    const denom = v1 - v2;
    if (Math.abs(denom) < 1e-6) return 0.5;
    return Math.max(0, Math.min(1, v1 / denom));
  };

  for (let gy = 0; gy < res - 1; gy++) {
    const y0 = origin + gy * cellSize;
    const y1 = y0 + cellSize;
    const row0 = gy * res;
    const row1 = (gy + 1) * res;

    for (let gx = 0; gx < res - 1; gx++) {
      const vTL = field[row0 + gx];
      const vTR = field[row0 + gx + 1];
      const vBR = field[row1 + gx + 1];
      const vBL = field[row1 + gx];

      const idx =
        (vTL > 0 ? 8 : 0) |
        (vTR > 0 ? 4 : 0) |
        (vBR > 0 ? 2 : 0) |
        (vBL > 0 ? 1 : 0);

      if (idx === 0 || idx === 15) continue;

      const x0 = origin + gx * cellSize;
      const x1 = x0 + cellSize;

      const topX = x0 + interp(vTL, vTR) * cellSize;
      const rightY = y0 + interp(vTR, vBR) * cellSize;
      const bottomX = x0 + interp(vBL, vBR) * cellSize;
      const leftY = y0 + interp(vTL, vBL) * cellSize;

      const add = (ax: number, ay: number, bx: number, by: number) =>
        segs.push({ ax, ay, bx, by });

      switch (idx) {
        case 1:
        case 14:
          add(x0, leftY, bottomX, y1);
          break;
        case 2:
        case 13:
          add(bottomX, y1, x1, rightY);
          break;
        case 3:
        case 12:
          add(x0, leftY, x1, rightY);
          break;
        case 4:
        case 11:
          add(topX, y0, x1, rightY);
          break;
        case 5: {
          const avg = (vTL + vTR + vBR + vBL) * 0.25;
          if (avg > 0) {
            add(x0, leftY, topX, y0);
            add(bottomX, y1, x1, rightY);
          } else {
            add(x0, leftY, bottomX, y1);
            add(topX, y0, x1, rightY);
          }
          break;
        }
        case 6:
        case 9:
          add(topX, y0, bottomX, y1);
          break;
        case 7:
        case 8:
          add(x0, leftY, topX, y0);
          break;
        case 10: {
          const avg = (vTL + vTR + vBR + vBL) * 0.25;
          if (avg > 0) {
            add(x0, leftY, bottomX, y1);
            add(topX, y0, x1, rightY);
          } else {
            add(x0, leftY, topX, y0);
            add(bottomX, y1, x1, rightY);
          }
          break;
        }
      }
    }
  }

  return segs;
}

interface TerritoryBucket {
  key: string;
  empireId: string;
  coEmpireIds?: string[];
  stars: { x: number; y: number; weight: number; coreScale: number; inv2Sigma2: number }[];
}

/**
 * Computes Stellaris-style continuous organic empire borders.
 * - Single-owner stars radiate smooth Gaussian influence fields that merge into continuous territories
 *   and push naturally against rivals along curved equal-influence frontiers.
 * - Multi-nation shared systems (2+ empires owning planets or stations) form dedicated contested zones
 *   (`coEmpireIds`) that seamlessly interlock with surrounding borders for cross-hatched rendering.
 */
export function computeEmpireBorders(
  systems: StarSystem[],
  getOwner: (sys: StarSystem) => string | null,
  getIsCapital: (sys: StarSystem, ownerId: string) => boolean,
  getHoldings?: (sys: StarSystem) => { empireId: string; share: number }[],
  /** Unclaimed stars that push borders back as a neighbor would, by the region they belong to */
  wild?: Map<string, { id: string }>,
  /** Set when the systems are only part of a galaxy, so that the borders are worked out finely around them */
  frame?: { x: number; y: number; r: number; scale: number }
): EmpireBorderGeometry[] {
  if (wild?.size) {
    const regions = new Set([...wild.values()].map((w) => w.id));
    const within = (sys: StarSystem) => (getOwner(sys) ? undefined : wild.get(sys.id)?.id);
    return computeEmpireBorders(
      systems,
      (sys) => getOwner(sys) ?? within(sys) ?? null,
      (sys, ownerId) => !within(sys) && getIsCapital(sys, ownerId),
      (sys) => {
        const region = within(sys);
        if (region) return [{ empireId: region, share: 1 }];
        const owner = getOwner(sys);
        return getHoldings?.(sys) ?? (owner ? [{ empireId: owner, share: 1 }] : []);
      },
      undefined,
      frame
    ).filter((b) => !regions.has(b.empireId));
  }
  let maxCoord = 960;
  let minStarRadius = Infinity;
  for (const sys of systems) {
    const ax = Math.abs(sys.x);
    const ay = Math.abs(sys.y);
    if (ax > maxCoord) maxCoord = ax;
    if (ay > maxCoord) maxCoord = ay;
    const r = Math.hypot(sys.x, sys.y);
    if (r < minStarRadius) minStarRadius = r;
  }

  // Dynamically adapt grid bounds and influence sigma to the galaxy scale (supports both legacy 1000r & spacious 1520r)
  const worldScale = frame?.scale ?? Math.max(1, maxCoord / 950);
  const worldHalf = Math.ceil((frame?.r ?? maxCoord) + 165 * worldScale);
  const [midX, midY] = [frame?.x ?? 0, frame?.y ?? 0];
  const baseSigma = 62 * worldScale;
  const capSigma = 74 * worldScale;
  const coreSigma = 22 * worldScale;
  const coreCutoff = 90 * worldScale;
  const stencilWorldR = 225 * worldScale;
  // Keep borders from bleeding across the empty central galactic core void
  const coreVoidR = minStarRadius > 160 ? minStarRadius * 0.72 : 0;

  const buckets = new Map<string, TerritoryBucket>();
  const presence = new Map<string, number>();
  const countPresence = (id: string) => presence.set(id, (presence.get(id) ?? 0) + 1);

  const ensureBucket = (key: string, empireId: string, coEmpireIds?: string[]): TerritoryBucket => {
    let b = buckets.get(key);
    if (!b) {
      b = { key, empireId, coEmpireIds, stars: [] };
      buckets.set(key, b);
    }
    return b;
  };

  for (const sys of systems) {
    const holdings = getHoldings ? getHoldings(sys) : [];
    if (holdings.length >= 2) {
      // Shared multi-nation system -> dedicated cross-hatched territory zone!
      const orderedIds = holdings.map((h) => h.empireId);
      orderedIds.forEach(countPresence);
      const sortedKey = `shared:${[...orderedIds].sort().join('|')}`;
      const primaryId = orderedIds[0];
      const isCap = orderedIds.some((id) => getIsCapital(sys, id));
      const sigma = isCap ? capSigma * 0.98 : baseSigma * 0.96;
      const weight = isCap ? 1.32 : 1.04;
      const bucket = ensureBucket(sortedKey, primaryId, orderedIds);
      bucket.stars.push({
        x: sys.x - midX,
        y: sys.y - midY,
        weight,
        coreScale: 1.05,
        inv2Sigma2: 1 / (2 * sigma * sigma),
      });
      continue;
    }

    const owner = holdings.length === 1 ? holdings[0].empireId : getOwner(sys);
    if (!owner) continue;
    countPresence(owner);
    const isCap = getIsCapital(sys, owner);
    const sigma = isCap ? capSigma : baseSigma;
    const weight = isCap ? 1.38 : 1.0;
    const bucket = ensureBucket(owner, owner);
    bucket.stars.push({
      x: sys.x - midX,
      y: sys.y - midY,
      weight,
      coreScale: 1.0,
      inv2Sigma2: 1 / (2 * sigma * sigma),
    });
  }

  if (buckets.size === 0) return [];

  const bucketList = Array.from(buckets.values());
  const numBuckets = bucketList.length;
  const totalCells = GRID_RES * GRID_RES;
  const cellSize = (worldHalf * 2) / (GRID_RES - 1);
  const origin = -worldHalf;

  const fields: Float32Array[] = bucketList.map(() => new Float32Array(totalCells));
  const maxTemp = new Float32Array(totalCells);
  const sumTemp = new Float32Array(totalCells);
  const stencilRadius = Math.ceil(stencilWorldR / cellSize);
  const stencilWorldR2 = stencilWorldR * stencilWorldR;
  const coreCutoff2 = coreCutoff * coreCutoff;
  const inv2CoreSigma2 = 1 / (2 * coreSigma * coreSigma);

  for (let bi = 0; bi < numBuckets; bi++) {
    maxTemp.fill(0);
    sumTemp.fill(0);
    const stars = bucketList[bi].stars;

    for (const st of stars) {
      const cx = Math.round((st.x - origin) / cellSize);
      const cy = Math.round((st.y - origin) / cellSize);
      const minX = Math.max(0, cx - stencilRadius);
      const maxX = Math.min(GRID_RES - 1, cx + stencilRadius);
      const minY = Math.max(0, cy - stencilRadius);
      const maxY = Math.min(GRID_RES - 1, cy + stencilRadius);

      for (let gy = minY; gy <= maxY; gy++) {
        const wy = origin + gy * cellSize;
        const dy = wy - st.y;
        const dy2 = dy * dy;
        const row = gy * GRID_RES;
        for (let gx = minX; gx <= maxX; gx++) {
          const wx = origin + gx * cellSize;
          const dx = wx - st.x;
          const d2 = dx * dx + dy2;
          if (d2 > stencilWorldR2) continue;
          const halo = st.weight * Math.exp(-d2 * st.inv2Sigma2);
          const core = d2 < coreCutoff2 ? 4.8 * st.coreScale * Math.exp(-d2 * inv2CoreSigma2) : 0;
          const v = halo + core;
          const c = row + gx;
          if (v > maxTemp[c]) maxTemp[c] = v;
          sumTemp[c] += halo;
        }
      }
    }

    const field = fields[bi];
    for (let gy = 0; gy < GRID_RES; gy++) {
      const wy = origin + gy * cellSize;
      const wy2 = (wy + midY) ** 2;
      const row = gy * GRID_RES;
      for (let gx = 0; gx < GRID_RES; gx++) {
        const c = row + gx;
        let val = maxTemp[c] + 0.22 * Math.max(0, sumTemp[c] - maxTemp[c]);
        if (coreVoidR > 0 && val > 0) {
          const wx = origin + gx * cellSize + midX;
          const rCore = Math.sqrt(wx * wx + wy2);
          if (rCore < coreVoidR) {
            // Smoothly carve the luminous galactic core free of empire border fills
            const t = Math.max(0, (rCore - coreVoidR * 0.68) / (coreVoidR * 0.32));
            val *= t * t;
          }
        }
        field[c] = val;
      }
    }
  }

  // Track top-1 and top-2 influence at every cell so rival & shared borders interlock cleanly!
  const bestVal = new Float32Array(totalCells);
  const secondVal = new Float32Array(totalCells);
  const bestBucket = new Int32Array(totalCells).fill(-1);

  for (let bi = 0; bi < numBuckets; bi++) {
    const f = fields[bi];
    for (let c = 0; c < totalCells; c++) {
      const v = f[c];
      if (v > bestVal[c]) {
        secondVal[c] = bestVal[c];
        bestVal[c] = v;
        bestBucket[c] = bi;
      } else if (v > secondVal[c]) {
        secondVal[c] = v;
      }
    }
  }

  const signedField = new Float32Array(totalCells);
  const results: EmpireBorderGeometry[] = [];

  for (let bi = 0; bi < numBuckets; bi++) {
    const f = fields[bi];
    let hasPositive = false;
    for (let c = 0; c < totalCells; c++) {
      const own = f[c];
      const strongestOther = bestBucket[c] === bi ? secondVal[c] : bestVal[c];
      const val = Math.min(own - THRESHOLD, own - strongestOther);
      signedField[c] = val;
      if (val > 0) hasPositive = true;
    }

    if (!hasPositive) continue;
    const segs = marchingSquares(signedField, GRID_RES, cellSize, origin);
    const loops = stitchSegmentsToLoops(segs);
    if (frame) {
      for (const p of loops.flat()) {
        p.x += midX;
        p.y += midY;
      }
    }
    if (loops.length > 0) {
      const bucket = bucketList[bi];
      const isShared = !!bucket.coEmpireIds && bucket.coEmpireIds.length >= 2;
      results.push({
        empireId: bucket.empireId,
        systemCount: isShared ? bucket.stars.length : presence.get(bucket.empireId) ?? 0,
        coEmpireIds: isShared ? bucket.coEmpireIds : undefined,
        loops,
        labelPlacement: isShared ? undefined : computeLabelPlacement(loops),
      });
    }
  }

  return results;
}

/**
 * Resolves what clicking/tapping on open space (not directly on a star system) should select,
 * strictly respecting the active map mode and visible layers:
 * - Political mode -> selects the nation whose border contains the point (cycles co-owners on shared cross-hatched zones)
 * - Hierarchy mode -> selects the visible sub-sector / sector / super-sector / quadrant at the current zoom level
 * - Space mode -> returns null (Galactic Overview)
 * - Custom mode -> prioritizes visible empire borders, then visible hierarchy tiers
 */
export function resolveSpaceClickTarget(params: {
  worldPoint: Vec2;
  normZoom: number;
  mapMode: MapMode | 'custom';
  layers: LayerVisibility;
  empireBorders: EmpireBorderGeometry[];
  unionBorders?: EmpireBorderGeometry[];
  quadrants: Quadrant[];
  superSectors: SuperSector[];
  sectors: Sector[];
  subSectors: SubSector[];
  currentSelection: SelectionTarget;
}): SelectionTarget {
  const {
    worldPoint,
    normZoom,
    mapMode,
    layers,
    empireBorders,
    unionBorders,
    quadrants,
    superSectors,
    sectors,
    subSectors,
    currentSelection,
  } = params;

  const parseBlocTarget = (blocKey: string): SelectionTarget => {
    if (blocKey.startsWith('fed:')) return { type: 'federation', id: blocKey.slice(4) };
    if (blocKey.startsWith('ov:')) return { type: 'empire', id: blocKey.slice(3) };
    if (blocKey.startsWith('ind:')) return { type: 'empire', id: blocKey.slice(4) };
    return { type: 'empire', id: blocKey };
  };

  const hitTestUnion = (): SelectionTarget => {
    const borders = unionBorders ?? [];
    for (const border of borders) {
      if (!border.coEmpireIds || border.coEmpireIds.length < 2) continue;
      if (pointInEvenOddLoops(worldPoint, border.loops)) {
        const targets = border.coEmpireIds.map(parseBlocTarget).filter((t): t is NonNullable<SelectionTarget> => !!t);
        if (targets.length === 0) continue;
        if (currentSelection && (currentSelection.type === 'federation' || currentSelection.type === 'empire')) {
          const curIdx = targets.findIndex(
            (t) => t.type === currentSelection.type && t.id === currentSelection.id
          );
          if (curIdx >= 0) return targets[(curIdx + 1) % targets.length];
        }
        return targets[0];
      }
    }
    for (const border of borders) {
      if (border.coEmpireIds && border.coEmpireIds.length >= 2) continue;
      if (pointInEvenOddLoops(worldPoint, border.loops)) {
        return parseBlocTarget(border.empireId);
      }
    }
    return null;
  };

  const hitTestEmpire = (): SelectionTarget => {
    // 1. Check shared cross-hatched zones first so clicking contested space selects/cycles co-owners
    for (const border of empireBorders) {
      if (!border.coEmpireIds || border.coEmpireIds.length < 2) continue;
      if (pointInEvenOddLoops(worldPoint, border.loops)) {
        const ids = border.coEmpireIds;
        if (currentSelection?.type === 'empire') {
          const curIdx = ids.indexOf(currentSelection.id);
          if (curIdx >= 0) {
            return { type: 'empire', id: ids[(curIdx + 1) % ids.length] };
          }
        }
        return { type: 'empire', id: ids[0] };
      }
    }
    // 2. Single-nation continuous borders
    for (const border of empireBorders) {
      if (border.coEmpireIds && border.coEmpireIds.length >= 2) continue;
      if (pointInEvenOddLoops(worldPoint, border.loops)) {
        return { type: 'empire', id: border.empireId };
      }
    }
    return null;
  };

  const hitTestHierarchy = (): SelectionTarget => {
    if (layers.subSectors && normZoom >= 1.05) {
      const sub = subSectors.find((s) => pointInLoop(worldPoint.x, worldPoint.y, s.polygon));
      if (sub) return { type: 'subSector', id: sub.id };
    }
    if (layers.sectors && normZoom >= 0.52) {
      const sec = sectors.find((s) => pointInLoop(worldPoint.x, worldPoint.y, s.polygon));
      if (sec) return { type: 'sector', id: sec.id };
    }
    if (layers.superSectors && normZoom >= 0.34) {
      const ss = superSectors.find((s) => pointInLoop(worldPoint.x, worldPoint.y, s.polygon));
      if (ss) return { type: 'superSector', id: ss.id };
    }
    if (layers.quadrants) {
      const quad = quadrants.find((q) => pointInLoop(worldPoint.x, worldPoint.y, q.polygon));
      if (quad) return { type: 'quadrant', id: quad.id };
    }
    // Fallback when user toggled off quadrants in custom mode while zoomed out
    if (layers.superSectors) {
      const ss = superSectors.find((s) => pointInLoop(worldPoint.x, worldPoint.y, s.polygon));
      if (ss) return { type: 'superSector', id: ss.id };
    }
    if (layers.sectors) {
      const sec = sectors.find((s) => pointInLoop(worldPoint.x, worldPoint.y, s.polygon));
      if (sec) return { type: 'sector', id: sec.id };
    }
    if (layers.subSectors) {
      const sub = subSectors.find((s) => pointInLoop(worldPoint.x, worldPoint.y, s.polygon));
      if (sub) return { type: 'subSector', id: sub.id };
    }
    return null;
  };

  if (mapMode === 'unions') {
    return hitTestUnion();
  }
  if (mapMode === 'political') {
    return hitTestEmpire();
  }
  if (mapMode === 'hierarchy') {
    return hitTestHierarchy();
  }
  if (mapMode === 'space') {
    return null;
  }

  // Custom mode follows whichever layer families are active
  if (layers.empires) {
    const empHit = hitTestEmpire();
    if (empHit) return empHit;
  }
  if (layers.subSectors || layers.sectors || layers.superSectors || layers.quadrants) {
    return hitTestHierarchy();
  }
  return null;
}
