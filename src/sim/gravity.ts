import type {
  FormationFrame,
  GalaxyConfig,
  GravityFieldSample,
} from '../types/galaxy';
import { PRNG } from './prng';

export interface SimulatedParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  mass: number;
}

export interface GravitySimulationResult {
  particles: SimulatedParticle[];
  radius: number;
  formationFrames: FormationFrame[];
  gravityField: GravityFieldSample[];
}

const SIM_RADIUS = 1000;
const GALAXY_RADIUS = 1520;
export const GALACTIC_CORE_CLEARANCE = 290;
const SOFTENING_CORE = 95;
const SOFTENING_NBODY = 68;

/**
 * Computes true 3D gravitational accelerations for all N particles:
 *  - Central supermassive black hole + bulge (Plummer potential)
 *  - Dark matter halo (pseudo-isothermal flat rotation curve)
 *  - True all-pairs O(N^2) 3D N-body mutual gravity between all stars
 *  - Optional secondary massive attractor (for colliding / ring-intruder physics)
 */
function computeAllAccelerations(
  n: number,
  px: Float64Array,
  py: Float64Array,
  pz: Float64Array,
  pm: Float64Array,
  ax: Float64Array,
  ay: Float64Array,
  az: Float64Array,
  config: GalaxyConfig,
  secondaryMass: { x: number; y: number; z: number; mass: number } | null
) {
  ax.fill(0);
  ay.fill(0);
  az.fill(0);

  const coreG = config.coreMass * 26000;
  const softCore2 = SOFTENING_CORE * SOFTENING_CORE;
  const haloG = config.darkMatterHalo * 48;
  const haloRs2 = 320 * 320;
  const kz = config.preset === 'elliptical' ? 0.00022 : 0.0012;

  // 1. External galactic potential (SMBH + Dark Matter Halo + optional secondary core)
  for (let i = 0; i < n; i++) {
    const x = px[i];
    const y = py[i];
    const z = pz[i];
    const r2 = x * x + y * y + z * z;

    // Central SMBH / bulge
    const dCore = r2 + softCore2;
    const invCore = -coreG / (dCore * Math.sqrt(dCore));
    let fx = x * invCore;
    let fy = y * invCore;
    let fz = z * invCore;

    // Dark matter halo (keeps outer rotation curve flat)
    const invHalo = -haloG / (r2 + haloRs2);
    fx += x * invHalo;
    fy += y * invHalo;
    fz += z * invHalo - kz * z;

    // Secondary galaxy core or plunging ring intruder
    if (secondaryMass) {
      const dx = x - secondaryMass.x;
      const dy = y - secondaryMass.y;
      const dz = z - secondaryMass.z;
      const dr2 = dx * dx + dy * dy + dz * dz + softCore2 * 1.4;
      const inv2 = -secondaryMass.mass / (dr2 * Math.sqrt(dr2));
      fx += dx * inv2;
      fy += dy * inv2;
      fz += dz * inv2;
    }

    ax[i] = fx;
    ay[i] = fy;
    az[i] = fz;
  }

  // 2. True all-pairs 3D N-body mutual gravity (symmetric Newton's 3rd law!)
  const gNbody = config.clumpingGravity * 14.0;
  if (gNbody > 0.001) {
    const eps2 = SOFTENING_NBODY * SOFTENING_NBODY;
    for (let i = 0; i < n; i++) {
      const xi = px[i];
      const yi = py[i];
      const zi = pz[i];
      const mi = pm[i];
      let axi = ax[i];
      let ayi = ay[i];
      let azi = az[i];

      for (let j = i + 1; j < n; j++) {
        const dx = px[j] - xi;
        const dy = py[j] - yi;
        const dz = pz[j] - zi;
        const d2 = dx * dx + dy * dy + dz * dz + eps2;
        const inv = gNbody / (d2 * Math.sqrt(d2));

        const mj = pm[j] * inv;
        axi += dx * mj;
        ayi += dy * mj;
        azi += dz * mj;

        const miInv = mi * inv;
        ax[j] -= dx * miInv;
        ay[j] -= dy * miInv;
        az[j] -= dz * miInv;
      }

      ax[i] = axi;
      ay[i] = ayi;
      az[i] = azi;
    }
  }
}

/**
 * Runs a true 3D all-pairs N-body Velocity-Verlet gravitational simulation.
 * Stars start as a proto-galactic cloud (with proto-clumps, bars, or colliding disks)
 * and naturally evolve via real N-body gravity + differential rotation into
 * authentic spiral arms, barred spirals, rings, ellipticals, or tidal collisions.
 */
export function runGravitySimulation(config: GalaxyConfig): GravitySimulationResult {
  const rng = new PRNG(`${config.seed}:gravity`);
  const n = Math.max(
    64,
    4 *
      config.superSectorsPerQuadrant *
      config.sectorsPerSuperSector *
      config.subSectorsPerSector *
      config.systemsPerSubSector
  );

  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const pz = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  const vz = new Float64Array(n);
  const ax = new Float64Array(n);
  const ay = new Float64Array(n);
  const az = new Float64Array(n);
  const pm = new Float64Array(n);

  // 1. Seed initial proto-galactic cloud (NO pre-drawn spiral arms — gravity & differential shear form them!)
  let secondaryMass: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    mass: number;
  } | null = null;

  if (config.preset === 'colliding') {
    // Two distinct rotating disk galaxies on a grazing parabolic encounter
    const split = Math.floor(n * 0.56);
    secondaryMass = {
      x: 520,
      y: -310,
      z: 95,
      vx: -3.2,
      vy: 1.9,
      vz: -0.7,
      mass: config.coreMass * 16500,
    };

    for (let i = 0; i < n; i++) {
      const isSecond = i >= split;
      const cx = isSecond ? secondaryMass.x : -220;
      const cy = isSecond ? secondaryMass.y : 130;
      const cz = isSecond ? secondaryMass.z : -40;
      const maxR = isSecond ? 340 : 490;
      const r = Math.sqrt(rng.next()) * maxR + 40;
      const theta = rng.range(0, Math.PI * 2);
      px[i] = cx + Math.cos(theta) * r;
      py[i] = cy + Math.sin(theta) * r;
      pz[i] = cz + (isSecond ? Math.sin(theta) * r * 0.25 : 0) + rng.gaussian() * 34;
      pm[i] = rng.range(0.75, 1.5);
    }
  } else if (config.preset === 'ring') {
    // Cartwheel-galaxy mechanism: rotating disk + compact intruder plunging through the core along Z!
    secondaryMass = {
      x: 20,
      y: -15,
      z: 520,
      vx: -0.15,
      vy: 0.1,
      vz: -11.5,
      mass: config.coreMass * 36000,
    };
    for (let i = 0; i < n; i++) {
      const r = Math.pow(rng.next(), 0.45) * 860 + 85;
      const theta = rng.range(0, Math.PI * 2);
      px[i] = Math.cos(theta) * r;
      py[i] = Math.sin(theta) * r;
      pz[i] = rng.gaussian() * 32;
      pm[i] = rng.range(0.75, 1.4);
    }
  } else if (config.preset === 'elliptical') {
    // 3D turbulent proto-cloud undergoing violent relaxation
    for (let i = 0; i < n; i++) {
      const r = Math.pow(rng.next(), 0.52) * 880 + 55;
      const u = rng.range(-1, 1);
      const phi = rng.range(0, Math.PI * 2);
      const sinT = Math.sqrt(1 - u * u);
      px[i] = r * sinT * Math.cos(phi) * 1.05;
      py[i] = r * sinT * Math.sin(phi) * 0.88;
      pz[i] = r * u * 0.42;
      pm[i] = rng.range(0.75, 1.5);
    }
  } else {
    // 'spiral' or 'barred-spiral':
    // Start with a clumpy proto-galactic disk of molecular-cloud overdensities.
    // Differential rotation (inner orbits lap outer orbits) + N-body self-gravity
    // naturally shear these proto-clumps into sweeping, organic spiral arms!
    const m = config.preset === 'barred-spiral' ? 2 : Math.max(2, Math.round(config.armCount));
    const clumpCenters: { x: number; y: number; spread: number }[] = [];

    for (let a = 0; a < m; a++) {
      const baseAngle = (a * Math.PI * 2) / m + rng.range(-0.18, 0.18);
      // 3 proto-clumps along each primordial filament (radial, NOT pre-spiraled!)
      for (const frac of [0.28, 0.56, 0.82]) {
        const cr = frac * SIM_RADIUS * 0.92;
        const jitter = rng.range(-0.16, 0.16);
        clumpCenters.push({
          x: Math.cos(baseAngle + jitter) * cr,
          y: Math.sin(baseAngle + jitter) * cr,
          spread: 110 + frac * 115,
        });
      }
    }

    for (let i = 0; i < n; i++) {
      // 72% of stars born in proto-clumps (scales with armStrength), 28% in smooth halo disk
      if (rng.chance(0.35 + config.armStrength * 0.55)) {
        const c = clumpCenters[i % clumpCenters.length];
        px[i] = c.x + rng.gaussian() * c.spread;
        py[i] = c.y + rng.gaussian() * c.spread;
      } else {
        const r = Math.pow(rng.next(), 0.52) * 880 + 65;
        const theta = rng.range(0, Math.PI * 2);
        px[i] = Math.cos(theta) * r;
        py[i] = Math.sin(theta) * r;
      }

      const r = Math.hypot(px[i], py[i]);
      const bulgeZ = 100 * Math.exp(-r / 240) + 32;
      pz[i] = rng.gaussian() * bulgeZ;
      pm[i] = rng.range(0.8, 1.6);
    }
  }

  // 2. Compute exact initial N-body + halo gravitational accelerations for equilibrium orbital speeds
  computeAllAccelerations(n, px, py, pz, pm, ax, ay, az, config, null);

  const splitColliding = Math.floor(n * 0.56);
  for (let i = 0; i < n; i++) {
    if (config.preset === 'colliding' && i >= splitColliding && secondaryMass) {
      const dx = px[i] - secondaryMass.x;
      const dy = py[i] - secondaryMass.y;
      const r = Math.hypot(dx, dy) + 1e-4;
      const vLocal =
        Math.sqrt(
          (secondaryMass.mass * r) / Math.pow(r * r + SOFTENING_CORE * SOFTENING_CORE, 1.5)
        ) * config.angularMomentum;
      vx[i] = (-dy / r) * vLocal + secondaryMass.vx;
      vy[i] = (dx / r) * vLocal + secondaryMass.vy;
      vz[i] = secondaryMass.vz + rng.gaussian() * 0.4;
    } else if (config.preset === 'colliding') {
      const dx = px[i] - -220;
      const dy = py[i] - 130;
      const r = Math.hypot(dx, dy) + 1e-4;
      const vLocal =
        Math.sqrt(
          (config.coreMass * 26000 * r) / Math.pow(r * r + SOFTENING_CORE * SOFTENING_CORE, 1.5)
        ) * config.angularMomentum;
      vx[i] = (-dy / r) * vLocal + 1.4;
      vy[i] = (dx / r) * vLocal - 0.8;
      vz[i] = rng.gaussian() * 0.4;
    } else {
      const r = Math.hypot(px[i], py[i]) + 1e-4;
      const rx = px[i] / r;
      const ry = py[i] / r;
      const aInward = Math.max(0.001, -(ax[i] * rx + ay[i] * ry));
      const vCirc = Math.sqrt(r * aInward) * config.angularMomentum;

      if (config.preset === 'elliptical') {
        // Low net spin, virialized isotropic 3D velocity dispersion (stays airy, never collapses)
        const spin = 0.42;
        vx[i] = -ry * vCirc * spin + rng.gaussian() * vCirc * 0.72;
        vy[i] = rx * vCirc * spin + rng.gaussian() * vCirc * 0.72;
        vz[i] = rng.gaussian() * vCirc * 0.48;
      } else if (config.preset === 'ring') {
        // Circular orbital velocity + slight outward kick for ring expansion
        vx[i] = -ry * vCirc + rx * 0.45;
        vy[i] = rx * vCirc + ry * 0.45;
        vz[i] = rng.gaussian() * 0.35;
      } else {
        // Stable differential circular orbit (inner stars lap outer stars -> natural spiral winding!)
        const disp = config.preset === 'barred-spiral' && r < 340 ? 0.14 : 0.05;
        const vMag = vCirc * Math.max(0.75, 1 + rng.gaussian() * disp);
        vx[i] = -ry * vMag + rng.gaussian() * 0.3;
        vy[i] = rx * vMag + rng.gaussian() * 0.3;
        vz[i] = rng.gaussian() * 0.5;
      }
    }
  }

  // Recompute initial accelerations with secondaryMass included if present
  computeAllAccelerations(n, px, py, pz, pm, ax, ay, az, config, secondaryMass);

  const formationFrames: FormationFrame[] = [];
  const totalSteps = Math.max(24, Math.min(160, Math.round(config.simSteps)));
  const dt = config.preset === 'colliding' ? 2.4 : 3.2;
  const frameStride = Math.max(1, Math.floor(totalSteps / 36));

  const spaceRatio = GALAXY_RADIUS / SIM_RADIUS;
  const recordFrame = (step: number) => {
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = px[i] * spaceRatio;
      arr[i * 3 + 1] = py[i] * spaceRatio;
      arr[i * 3 + 2] = pz[i] * spaceRatio;
    }
    formationFrames.push({ step, positions: arr });
  };

  recordFrame(0);

  // 3. Symplectic Velocity-Verlet (Kick-Drift-Kick) N-body integration!
  const halfDt = dt * 0.5;
  for (let step = 1; step <= totalSteps; step++) {
    // Half-kick
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * halfDt;
      vy[i] += ay[i] * halfDt;
      vz[i] += az[i] * halfDt;
    }

    // Advance secondary attractor (colliding core or plunging ring intruder)
    if (secondaryMass) {
      const r2 =
        secondaryMass.x * secondaryMass.x +
        secondaryMass.y * secondaryMass.y +
        secondaryMass.z * secondaryMass.z +
        SOFTENING_CORE * SOFTENING_CORE;
      const inv = -(config.coreMass * 22000) / (r2 * Math.sqrt(r2));
      secondaryMass.vx += secondaryMass.x * inv * dt;
      secondaryMass.vy += secondaryMass.y * inv * dt;
      secondaryMass.vz += secondaryMass.z * inv * dt;
      secondaryMass.x += secondaryMass.vx * dt;
      secondaryMass.y += secondaryMass.vy * dt;
      secondaryMass.z += secondaryMass.vz * dt;
    }

    // Drift
    for (let i = 0; i < n; i++) {
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;

      // Soft outer rim containment so escapers don't fly off to infinity
      const r = Math.hypot(px[i], py[i]);
      const maxR = SIM_RADIUS * 0.96;
      if (r > maxR) {
        const s = maxR / r;
        px[i] *= s;
        py[i] *= s;
        const rx = px[i] / maxR;
        const ry = py[i] / maxR;
        const vr = vx[i] * rx + vy[i] * ry;
        if (vr > 0) {
          vx[i] -= 1.3 * vr * rx;
          vy[i] -= 1.3 * vr * ry;
        }
      }
      if (pz[i] > 280) {
        pz[i] = 280;
        if (vz[i] > 0) vz[i] *= -0.5;
      } else if (pz[i] < -280) {
        pz[i] = -280;
        if (vz[i] < 0) vz[i] *= -0.5;
      }
    }

    // Recompute true 3D N-body accelerations at new positions
    computeAllAccelerations(n, px, py, pz, pm, ax, ay, az, config, secondaryMass);

    // Second half-kick (completes symplectic Velocity-Verlet step — conserves angular momentum!)
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * halfDt;
      vy[i] += ay[i] * halfDt;
      vz[i] += az[i] * halfDt;
    }

    if (step % frameStride === 0 || step === totalSteps) {
      recordFrame(step);
    }
  }

  // Re-center galaxy on its center of mass and map into spacious GALAXY_RADIUS
  // with a clear luminous galactic core exclusion zone and comfortable star separation.
  let comX = 0;
  let comY = 0;
  for (let i = 0; i < n; i++) {
    comX += px[i];
    comY += py[i];
  }
  comX /= n;
  comY /= n;

  let maxR = 1;
  for (let i = 0; i < n; i++) {
    px[i] -= comX;
    py[i] -= comY;
    const r = Math.hypot(px[i], py[i]);
    if (r > maxR) maxR = r;
  }

  const targetOuter = GALAXY_RADIUS * 0.94;
  const coreClearance =
    config.preset === 'colliding'
      ? 190
      : config.preset === 'ring'
      ? 395
      : GALACTIC_CORE_CLEARANCE;

  for (let i = 0; i < n; i++) {
    const r = Math.hypot(px[i], py[i]);
    const rNorm = Math.min(1, r / maxR);
    // Smooth radial remapping: keeps stars outside the galactic core without creating an artificial hard wall
    const rNew = coreClearance + (targetOuter - coreClearance) * Math.pow(rNorm, 0.88);
    if (r > 1e-4) {
      const ratio = rNew / r;
      px[i] *= ratio;
      py[i] *= ratio;
    } else {
      const ang = i * 2.399963229728653;
      px[i] = Math.cos(ang) * coreClearance;
      py[i] = Math.sin(ang) * coreClearance;
    }
    pz[i] *= spaceRatio * 0.92;
  }

  // Gentle pairwise minimum-spacing relaxation so stars have open breathing room without losing spiral structure
  const minSep = 54;
  const minSep2 = minSep * minSep;
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = px[j] - px[i];
        const dy = py[j] - py[i];
        const d2 = dx * dx + dy * dy;
        if (d2 >= minSep2) continue;
        const d = Math.sqrt(d2) || 0.01;
        const push = (minSep - d) * 0.34;
        const ux = dx / d;
        const uy = dy / d;
        px[i] -= ux * push;
        py[i] -= uy * push;
        px[j] += ux * push;
        py[j] += uy * push;
      }
    }
    // Keep relaxed stars smoothly outside the galactic core and inside the outer rim
    for (let i = 0; i < n; i++) {
      const r = Math.hypot(px[i], py[i]);
      if (r < coreClearance) {
        const s = coreClearance / (r || 1);
        px[i] *= s;
        py[i] *= s;
      } else if (r > GALAXY_RADIUS * 0.96) {
        const s = (GALAXY_RADIUS * 0.96) / r;
        px[i] *= s;
        py[i] *= s;
      }
    }
  }

  const particles: SimulatedParticle[] = [];
  for (let i = 0; i < n; i++) {
    particles.push({
      x: px[i],
      y: py[i],
      z: pz[i],
      vx: vx[i],
      vy: vy[i],
      vz: vz[i],
      mass: pm[i],
    });
  }

  // Sample gravitational acceleration vector field for the Gravity Vectors overlay
  const gravityField: GravityFieldSample[] = [];
  const sampleStep = 210;
  const eps2 = (SOFTENING_NBODY * spaceRatio) ** 2;
  const gNbody = config.clumpingGravity * 14.0 * spaceRatio * spaceRatio;
  const coreG = config.coreMass * 26000 * spaceRatio * spaceRatio;
  const haloG = config.darkMatterHalo * 48 * spaceRatio;
  const softCoreScaled2 = (SOFTENING_CORE * spaceRatio) ** 2;
  const haloRsScaled2 = (320 * spaceRatio) ** 2;

  for (let sy = -GALAXY_RADIUS + 120; sy <= GALAXY_RADIUS - 120; sy += sampleStep) {
    for (let sx = -GALAXY_RADIUS + 120; sx <= GALAXY_RADIUS - 120; sx += sampleStep) {
      const r2 = sx * sx + sy * sy;
      if (r2 > (GALAXY_RADIUS * 0.94) ** 2 || r2 < (coreClearance * 0.82) ** 2) continue;
      const dCore = r2 + softCoreScaled2;
      let fx = (-coreG * sx) / (dCore * Math.sqrt(dCore)) - (haloG * sx) / (r2 + haloRsScaled2);
      let fy = (-coreG * sy) / (dCore * Math.sqrt(dCore)) - (haloG * sy) / (r2 + haloRsScaled2);
      if (gNbody > 0.001) {
        for (let i = 0; i < n; i += 2) {
          const dx = px[i] - sx;
          const dy = py[i] - sy;
          const d2 = dx * dx + dy * dy + eps2;
          const inv = (gNbody * pm[i] * 2) / (d2 * Math.sqrt(d2));
          fx += dx * inv;
          fy += dy * inv;
        }
      }
      gravityField.push({ x: sx, y: sy, ax: fx, ay: fy });
    }
  }

  return {
    particles,
    radius: GALAXY_RADIUS,
    formationFrames,
    gravityField,
  };
}
