import type { StarSystem, Vec2 } from '../types/galaxy';

export interface EmpireBorderGeometry {
  empireId: string;
  /** Closed organic border contour loops in galactic plane coordinates */
  loops: Vec2[][];
}

const GRID_RES = 144;
const WORLD_HALF = 1080;
const THRESHOLD = 0.24;

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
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
      // Remove duplicate closing point if present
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

      // Edge crossing points: Top(0), Right(1), Bottom(2), Left(3)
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

/**
 * Computes Stellaris-style continuous organic empire borders.
 * Each claimed star radiates a smooth Gaussian influence field; stars of the same empire
 * merge seamlessly into continuous territories, while neighboring empires naturally push
 * against each other along curved equal-influence frontiers.
 */
export function computeEmpireBorders(
  systems: StarSystem[],
  getOwner: (sys: StarSystem) => string | null,
  getIsCapital: (sys: StarSystem, ownerId: string) => boolean,
  getHoldings?: (sys: StarSystem) => { empireId: string; share: number }[]
): EmpireBorderGeometry[] {
  // Group claimed stars by empire (supporting shared multi-nation star systems!)
  const starsByEmpire = new Map<
    string,
    { x: number; y: number; weight: number; coreScale: number; inv2Sigma2: number }[]
  >();
  for (const sys of systems) {
    const holdings = getHoldings ? getHoldings(sys) : [];
    if (holdings.length > 0) {
      const multi = holdings.length > 1;
      holdings.forEach((h, idx) => {
        const isCap = getIsCapital(sys, h.empireId);
        const sigma = isCap ? 74 : multi ? 54 + h.share * 10 : 62;
        const weight = (isCap ? 1.38 : 1.0) * (multi ? 0.55 + h.share * 0.65 : 1.0);
        const coreScale = multi ? 0.45 + h.share * 0.6 : 1.0;
        // Tiny deterministic angular offset for co-owners so shared systems sit cleanly on the frontier
        const ang = multi ? (idx / holdings.length) * Math.PI * 2 : 0;
        const off = multi ? 7.5 : 0;
        let list = starsByEmpire.get(h.empireId);
        if (!list) {
          list = [];
          starsByEmpire.set(h.empireId, list);
        }
        list.push({
          x: sys.x + Math.cos(ang) * off,
          y: sys.y + Math.sin(ang) * off,
          weight,
          coreScale,
          inv2Sigma2: 1 / (2 * sigma * sigma),
        });
      });
      continue;
    }

    const owner = getOwner(sys);
    if (!owner) continue;
    const isCap = getIsCapital(sys, owner);
    const sigma = isCap ? 74 : 62;
    const weight = isCap ? 1.38 : 1.0;
    let list = starsByEmpire.get(owner);
    if (!list) {
      list = [];
      starsByEmpire.set(owner, list);
    }
    list.push({
      x: sys.x,
      y: sys.y,
      weight,
      coreScale: 1.0,
      inv2Sigma2: 1 / (2 * sigma * sigma),
    });
  }

  if (starsByEmpire.size === 0) return [];

  const empireIds = Array.from(starsByEmpire.keys());
  const numEmpires = empireIds.length;
  const totalCells = GRID_RES * GRID_RES;
  const cellSize = (WORLD_HALF * 2) / (GRID_RES - 1);
  const origin = -WORLD_HALF;

  // Evaluate each empire's smooth influence field on the galactic grid (bounded stencil for speed!)
  // Uses max(star) + soft-union blend so same-empire stars merge seamlessly without allowing
  // dense clusters to overwhelm a rival star at its own position.
  const fields: Float32Array[] = empireIds.map(() => new Float32Array(totalCells));
  const maxTemp = new Float32Array(totalCells);
  const sumTemp = new Float32Array(totalCells);
  const stencilRadius = Math.ceil(220 / cellSize);

  for (let ei = 0; ei < numEmpires; ei++) {
    maxTemp.fill(0);
    sumTemp.fill(0);
    const stars = starsByEmpire.get(empireIds[ei])!;

    for (const st of stars) {
      const cx = Math.round((st.x - origin) / cellSize);
      const cy = Math.round((st.y - origin) / cellSize);
      const minX = Math.max(0, cx - stencilRadius);
      const maxX = Math.min(GRID_RES - 1, cx + stencilRadius);
      const minY = Math.max(0, cy - stencilRadius);
      const maxY = Math.min(GRID_RES - 1, cy + stencilRadius);

      for (let gy = minY; gy <= maxY; gy++) {
        const dy = origin + gy * cellSize - st.y;
        const dy2 = dy * dy;
        const row = gy * GRID_RES;
        for (let gx = minX; gx <= maxX; gx++) {
          const dx = origin + gx * cellSize - st.x;
          const d2 = dx * dx + dy2;
          if (d2 > 220 * 220) continue;
          const halo = st.weight * Math.exp(-d2 * st.inv2Sigma2);
          const core = d2 < 90 * 90 ? 4.8 * st.coreScale * Math.exp(-d2 / (2 * 22 * 22)) : 0;
          const v = halo + core;
          const c = row + gx;
          if (v > maxTemp[c]) maxTemp[c] = v;
          sumTemp[c] += halo;
        }
      }
    }

    const field = fields[ei];
    for (let c = 0; c < totalCells; c++) {
      field[c] = maxTemp[c] + 0.22 * Math.max(0, sumTemp[c] - maxTemp[c]);
    }
  }

  // Track top-1 and top-2 empire influence at every cell so rival borders push naturally against each other!
  const bestVal = new Float32Array(totalCells);
  const secondVal = new Float32Array(totalCells);
  const bestEmp = new Int32Array(totalCells).fill(-1);

  for (let ei = 0; ei < numEmpires; ei++) {
    const f = fields[ei];
    for (let c = 0; c < totalCells; c++) {
      const v = f[c];
      if (v > bestVal[c]) {
        secondVal[c] = bestVal[c];
        bestVal[c] = v;
        bestEmp[c] = ei;
      } else if (v > secondVal[c]) {
        secondVal[c] = v;
      }
    }
  }

  // Extract continuous organic contour loops for each empire where it beats both THRESHOLD and all rivals
  const signedField = new Float32Array(totalCells);
  const results: EmpireBorderGeometry[] = [];

  for (let ei = 0; ei < numEmpires; ei++) {
    const f = fields[ei];
    let hasPositive = false;
    for (let c = 0; c < totalCells; c++) {
      const own = f[c];
      const strongestOther = bestEmp[c] === ei ? secondVal[c] : bestVal[c];
      // Signed field: > 0 strictly inside this empire's territory, = 0 on frontier & contested borders!
      const val = Math.min(own - THRESHOLD, own - strongestOther);
      signedField[c] = val;
      if (val > 0) hasPositive = true;
    }

    if (!hasPositive) continue;
    const segs = marchingSquares(signedField, GRID_RES, cellSize, origin);
    const loops = stitchSegmentsToLoops(segs);
    if (loops.length > 0) {
      results.push({ empireId: empireIds[ei], loops });
    }
  }

  return results;
}
