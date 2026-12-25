import type {
  FormationFrame,
  GalacticDustCloud,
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

export interface SimulatedCoreOutput {
  x: number;
  y: number;
  z: number;
  radiusScale: number;
  clearanceRadius: number;
  massRatio: number;
  isPrimary: boolean;
}

export interface GravitySimulationResult {
  particles: SimulatedParticle[];
  cores: SimulatedCoreOutput[];
  dustClouds: GalacticDustCloud[];
  radius: number;
  formationFrames: FormationFrame[];
  gravityField: GravityFieldSample[];
}

interface SimBlackHole {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  coreG: number;
  haloG: number;
  radiusScale: number;
  clearanceRadius: number;
  massRatio: number;
  isPrimary: boolean;
}

const SIM_RADIUS = 1000;
export const GALAXY_RADIUS = 1520;
export const GALACTIC_CORE_CLEARANCE = 290;
const SOFTENING_CORE = 95;
const SOFTENING_NBODY = 68;

/**
 * Computes true 3D gravitational accelerations for all N particles:
 *  - One or two Supermassive Black Holes + Dark Matter Halos (single core or dual colliding cores!)
 *  - Optional plunging ring intruder (Cartwheel-galaxy shockwave)
 *  - True all-pairs O(N^2) 3D N-body mutual gravity between all stars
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
  blackHoles: SimBlackHole[],
  ringIntruder: { x: number; y: number; z: number; mass: number } | null
) {
  ax.fill(0);
  ay.fill(0);
  az.fill(0);

  const softCore2 = SOFTENING_CORE * SOFTENING_CORE;
  const haloRs2 = 320 * 320;
  const kz = config.preset === 'elliptical' ? 0.00022 : 0.0012;

  // 1. External galactic potential from every SMBH + Dark Matter Halo
  for (let i = 0; i < n; i++) {
    const x = px[i];
    const y = py[i];
    const z = pz[i];
    let fx = 0;
    let fy = 0;
    let fz = -kz * z;

    for (let c = 0; c < blackHoles.length; c++) {
      const bh = blackHoles[c];
      const dx = x - bh.x;
      const dy = y - bh.y;
      const dz = z - bh.z;
      const r2 = dx * dx + dy * dy + dz * dz;

      // Supermassive Black Hole + central bulge (Plummer potential)
      const dCore = r2 + softCore2;
      const invCore = -bh.coreG / (dCore * Math.sqrt(dCore));
      fx += dx * invCore;
      fy += dy * invCore;
      fz += dz * invCore;

      // Paired Dark Matter Halo (keeps outer rotation curve flat around each nucleus)
      if (bh.haloG > 0) {
        const invHalo = -bh.haloG / (r2 + haloRs2);
        fx += dx * invHalo;
        fy += dy * invHalo;
        fz += dz * invHalo;
      }
    }

    // Plunging compact intruder for resonant Cartwheel ring galaxies
    if (ringIntruder) {
      const dx = x - ringIntruder.x;
      const dy = y - ringIntruder.y;
      const dz = z - ringIntruder.z;
      const dr2 = dx * dx + dy * dy + dz * dz + softCore2 * 1.4;
      const inv2 = -ringIntruder.mass / (dr2 * Math.sqrt(dr2));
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
 * Computes 3D gravitational accelerations on interstellar galactic dust clouds.
 * Dust moves as passive test particles pulled by every Supermassive Black Hole,
 * Dark Matter Halo, plunging ring intruder, and the live stellar mass distribution.
 */
function computeDustAccelerations(
  dustN: number,
  dpx: Float64Array,
  dpy: Float64Array,
  dpz: Float64Array,
  dax: Float64Array,
  day: Float64Array,
  daz: Float64Array,
  starN: number,
  spx: Float64Array,
  spy: Float64Array,
  spz: Float64Array,
  spm: Float64Array,
  config: GalaxyConfig,
  blackHoles: SimBlackHole[],
  ringIntruder: { x: number; y: number; z: number; mass: number } | null
) {
  const softCore2 = SOFTENING_CORE * SOFTENING_CORE;
  const haloRs2 = 320 * 320;
  // Cold interstellar gas/dust settles slightly flatter in the disk than older stars
  const kz = config.preset === 'elliptical' ? 0.00028 : 0.00175;
  const gNbody = config.clumpingGravity * 14.0;
  const eps2 = (SOFTENING_NBODY * 1.15) ** 2;
  const starStride = Math.max(1, Math.floor(starN / 96));

  for (let i = 0; i < dustN; i++) {
    const x = dpx[i];
    const y = dpy[i];
    const z = dpz[i];
    let fx = 0;
    let fy = 0;
    let fz = -kz * z;

    for (let c = 0; c < blackHoles.length; c++) {
      const bh = blackHoles[c];
      const dx = x - bh.x;
      const dy = y - bh.y;
      const dz = z - bh.z;
      const r2 = dx * dx + dy * dy + dz * dz;

      const dCore = r2 + softCore2;
      const invCore = -bh.coreG / (dCore * Math.sqrt(dCore));
      fx += dx * invCore;
      fy += dy * invCore;
      fz += dz * invCore;

      if (bh.haloG > 0) {
        const invHalo = -bh.haloG / (r2 + haloRs2);
        fx += dx * invHalo;
        fy += dy * invHalo;
        fz += dz * invHalo;
      }
    }

    if (ringIntruder) {
      const dx = x - ringIntruder.x;
      const dy = y - ringIntruder.y;
      const dz = z - ringIntruder.z;
      const dr2 = dx * dx + dy * dy + dz * dz + softCore2 * 1.4;
      const inv2 = -ringIntruder.mass / (dr2 * Math.sqrt(dr2));
      fx += dx * inv2;
      fy += dy * inv2;
      fz += dz * inv2;
    }

    // Pull dust toward the live stellar arms & dense star clusters (strided Plummer sum)
    if (gNbody > 0.001) {
      const gWeighted = gNbody * starStride;
      for (let j = 0; j < starN; j += starStride) {
        const dx = spx[j] - x;
        const dy = spy[j] - y;
        const dz = spz[j] - z;
        const d2 = dx * dx + dy * dy + dz * dz + eps2;
        const inv = (gWeighted * spm[j]) / (d2 * Math.sqrt(d2));
        fx += dx * inv;
        fy += dy * inv;
        fz += dz * inv;
      }
    }

    dax[i] = fx;
    day[i] = fy;
    daz[i] = fz;
  }
}

/**
 * Runs a true 3D all-pairs N-body Velocity-Verlet gravitational simulation.
 * Stars start as a proto-galactic cloud (or twin disks around two mutually-orbiting
 * supermassive black holes for colliding galaxies) and evolve via real N-body gravity.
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

  const baseCoreG = config.coreMass * 26000;
  const baseHaloG = config.darkMatterHalo * 48;

  const blackHoles: SimBlackHole[] = [];
  let ringIntruder: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    mass: number;
  } | null = null;

  // 1. Initialize supermassive black hole(s) and proto-galactic star cloud
  const splitColliding = Math.floor(n * 0.56);
  const spiralClumpCenters: { x: number; y: number; spread: number }[] = [];

  if (config.preset === 'colliding') {
    // Two distinct rotating disk galaxies each anchored by their own Supermassive Black Hole
    // on a momentum-balanced grazing parabolic encounter!
    const coreA: SimBlackHole = {
      x: -360,
      y: 175,
      z: -35,
      vx: 1.55,
      vy: -0.78,
      vz: 0.18,
      coreG: baseCoreG * 0.92,
      haloG: baseHaloG * 0.68,
      radiusScale: 0.96,
      clearanceRadius: 175,
      massRatio: 1.0,
      isPrimary: true,
    };
    const coreB: SimBlackHole = {
      x: 435,
      y: -210,
      z: 45,
      vx: -1.92,
      vy: 0.96,
      vz: -0.22,
      coreG: baseCoreG * 0.74,
      haloG: baseHaloG * 0.56,
      radiusScale: 0.82,
      clearanceRadius: 150,
      massRatio: 0.78,
      isPrimary: false,
    };
    blackHoles.push(coreA, coreB);

    for (let i = 0; i < n; i++) {
      const isSecond = i >= splitColliding;
      const host = isSecond ? coreB : coreA;
      const maxR = isSecond ? 350 : 455;
      const r = Math.sqrt(rng.next()) * maxR + 65;
      const theta = rng.range(0, Math.PI * 2);
      px[i] = host.x + Math.cos(theta) * r;
      py[i] = host.y + Math.sin(theta) * r;
      pz[i] = host.z + (isSecond ? Math.sin(theta) * r * 0.24 : 0) + rng.gaussian() * 30;
      pm[i] = rng.range(0.75, 1.5);
    }
  } else {
    // Single central Supermassive Black Hole
    blackHoles.push({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      coreG: baseCoreG,
      haloG: baseHaloG,
      radiusScale: 1.0,
      clearanceRadius: config.preset === 'ring' ? 395 : GALACTIC_CORE_CLEARANCE,
      massRatio: 1.0,
      isPrimary: true,
    });

    if (config.preset === 'ring') {
      // Cartwheel-galaxy mechanism: rotating disk + compact intruder plunging through the core along Z!
      ringIntruder = {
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
      // 'spiral' or 'barred-spiral': clumpy proto-galactic disk sheared by differential rotation
      const m = config.preset === 'barred-spiral' ? 2 : Math.max(2, Math.round(config.armCount));

      for (let a = 0; a < m; a++) {
        const baseAngle = (a * Math.PI * 2) / m + rng.range(-0.18, 0.18);
        for (const frac of [0.28, 0.56, 0.82]) {
          const cr = frac * SIM_RADIUS * 0.92;
          const jitter = rng.range(-0.16, 0.16);
          spiralClumpCenters.push({
            x: Math.cos(baseAngle + jitter) * cr,
            y: Math.sin(baseAngle + jitter) * cr,
            spread: 110 + frac * 115,
          });
        }
      }

      for (let i = 0; i < n; i++) {
        if (rng.chance(0.35 + config.armStrength * 0.55)) {
          const c = spiralClumpCenters[i % spiralClumpCenters.length];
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
  }

  // 1b. Initialize gravity-driven interstellar galactic dust clouds (dedicated PRNG preserves star determinism)
  const dustRng = new PRNG(`${config.seed}:dust`);
  const dustN = 760;
  const splitDust = Math.floor(dustN * 0.56);
  const dpx = new Float64Array(dustN);
  const dpy = new Float64Array(dustN);
  const dpz = new Float64Array(dustN);
  const dvx = new Float64Array(dustN);
  const dvy = new Float64Array(dustN);
  const dvz = new Float64Array(dustN);
  const dax = new Float64Array(dustN);
  const day = new Float64Array(dustN);
  const daz = new Float64Array(dustN);

  if (config.preset === 'colliding' && blackHoles.length === 2) {
    const coreA = blackHoles[0];
    const coreB = blackHoles[1];
    for (let i = 0; i < dustN; i++) {
      const isSecond = i >= splitDust;
      const host = isSecond ? coreB : coreA;
      const maxDustR = isSecond ? 340 : 445;
      // Concentrate dust into two crisp spiral-seeded colliding disks around each SMBH
      const r = Math.pow(dustRng.next(), 0.58) * maxDustR + 48;
      const armPhase = ((i % 2) * Math.PI) + (r / maxDustR) * 1.35;
      const theta = dustRng.chance(0.68)
        ? armPhase + dustRng.gaussian() * 0.34
        : dustRng.range(0, Math.PI * 2);
      dpx[i] = host.x + Math.cos(theta) * r;
      dpy[i] = host.y + Math.sin(theta) * r;
      dpz[i] = host.z + (isSecond ? Math.sin(theta) * r * 0.2 : 0) + dustRng.gaussian() * 18;
    }
  } else if (config.preset === 'ring') {
    for (let i = 0; i < dustN; i++) {
      const r = Math.pow(dustRng.next(), 0.48) * 850 + 75;
      const theta = dustRng.range(0, Math.PI * 2);
      dpx[i] = Math.cos(theta) * r;
      dpy[i] = Math.sin(theta) * r;
      dpz[i] = dustRng.gaussian() * 18;
    }
  } else if (config.preset === 'elliptical') {
    for (let i = 0; i < dustN; i++) {
      const r = Math.pow(dustRng.next(), 0.62) * 860 + 45;
      const u = dustRng.range(-1, 1);
      const phi = dustRng.range(0, Math.PI * 2);
      const sinT = Math.sqrt(1 - u * u);
      dpx[i] = r * sinT * Math.cos(phi) * 1.06;
      dpy[i] = r * sinT * Math.sin(phi) * 0.86;
      dpz[i] = r * u * 0.36;
    }
  } else {
    // 'spiral' & 'barred-spiral': seed interstellar gas/dust tightly along the exact same proto-arms (+ bar)
    const barAngle =
      spiralClumpCenters.length > 0
        ? Math.atan2(spiralClumpCenters[0].y, spiralClumpCenters[0].x)
        : 0;
    const cosB = Math.cos(barAngle);
    const sinB = Math.sin(barAngle);

    for (let i = 0; i < dustN; i++) {
      if (config.preset === 'barred-spiral' && i < dustN * 0.22) {
        // Luminous central stellar/dust bar bridging into the two grand spiral arms
        const along = dustRng.range(-340, 340);
        const across = dustRng.gaussian() * 58;
        dpx[i] = along * cosB - across * sinB;
        dpy[i] = along * sinB + across * cosB;
      } else if (
        spiralClumpCenters.length > 0 &&
        dustRng.chance(0.58 + config.armStrength * 0.34)
      ) {
        const c = spiralClumpCenters[i % spiralClumpCenters.length];
        dpx[i] = c.x + dustRng.gaussian() * (c.spread * 0.72);
        dpy[i] = c.y + dustRng.gaussian() * (c.spread * 0.72);
      } else {
        const r = Math.pow(dustRng.next(), 0.56) * 870 + 50;
        const theta = dustRng.range(0, Math.PI * 2);
        dpx[i] = Math.cos(theta) * r;
        dpy[i] = Math.sin(theta) * r;
      }
      const r = Math.hypot(dpx[i], dpy[i]);
      dpz[i] = dustRng.gaussian() * (52 * Math.exp(-r / 240) + 16);
    }
  }

  // 2. Compute exact initial N-body + halo gravitational accelerations for equilibrium orbital speeds
  computeAllAccelerations(n, px, py, pz, pm, ax, ay, az, config, blackHoles, null);
  computeDustAccelerations(
    dustN,
    dpx,
    dpy,
    dpz,
    dax,
    day,
    daz,
    n,
    px,
    py,
    pz,
    pm,
    config,
    blackHoles,
    null
  );

  for (let i = 0; i < n; i++) {
    if (config.preset === 'colliding') {
      const host = i >= splitColliding ? blackHoles[1] : blackHoles[0];
      const dx = px[i] - host.x;
      const dy = py[i] - host.y;
      const r = Math.hypot(dx, dy) + 1e-4;
      const aCore = (host.coreG * r) / Math.pow(r * r + SOFTENING_CORE * SOFTENING_CORE, 1.5);
      const aHalo = (host.haloG * r) / (r * r + 320 * 320);
      const vLocal = Math.sqrt(r * (aCore + aHalo)) * config.angularMomentum;
      // Counter-rotating slightly adds rich tidal bridges & tails during merger
      const dir = i >= splitColliding ? 1 : 1;
      vx[i] = (-dy / r) * vLocal * dir + host.vx + rng.gaussian() * 0.28;
      vy[i] = (dx / r) * vLocal * dir + host.vy + rng.gaussian() * 0.28;
      vz[i] = host.vz + rng.gaussian() * 0.35;
    } else {
      const r = Math.hypot(px[i], py[i]) + 1e-4;
      const rx = px[i] / r;
      const ry = py[i] / r;
      const aInward = Math.max(0.001, -(ax[i] * rx + ay[i] * ry));
      const vCirc = Math.sqrt(r * aInward) * config.angularMomentum;

      if (config.preset === 'elliptical') {
        const spin = 0.42;
        vx[i] = -ry * vCirc * spin + rng.gaussian() * vCirc * 0.72;
        vy[i] = rx * vCirc * spin + rng.gaussian() * vCirc * 0.72;
        vz[i] = rng.gaussian() * vCirc * 0.48;
      } else if (config.preset === 'ring') {
        vx[i] = -ry * vCirc + rx * 0.45;
        vy[i] = rx * vCirc + ry * 0.45;
        vz[i] = rng.gaussian() * 0.35;
      } else {
        const disp = config.preset === 'barred-spiral' && r < 340 ? 0.14 : 0.05;
        const vMag = vCirc * Math.max(0.75, 1 + rng.gaussian() * disp);
        vx[i] = -ry * vMag + rng.gaussian() * 0.3;
        vy[i] = rx * vMag + rng.gaussian() * 0.3;
        vz[i] = rng.gaussian() * 0.5;
      }
    }
  }

  // Initial equilibrium orbital velocities for dust clouds (slightly cooler than stars for crisp arms)
  for (let i = 0; i < dustN; i++) {
    if (config.preset === 'colliding' && blackHoles.length === 2) {
      const host = i >= splitDust ? blackHoles[1] : blackHoles[0];
      const dx = dpx[i] - host.x;
      const dy = dpy[i] - host.y;
      const r = Math.hypot(dx, dy) + 1e-4;
      const aCore = (host.coreG * r) / Math.pow(r * r + SOFTENING_CORE * SOFTENING_CORE, 1.5);
      const aHalo = (host.haloG * r) / (r * r + 320 * 320);
      const vLocal = Math.sqrt(r * (aCore + aHalo)) * config.angularMomentum;
      dvx[i] = (-dy / r) * vLocal + host.vx + dustRng.gaussian() * 0.16;
      dvy[i] = (dx / r) * vLocal + host.vy + dustRng.gaussian() * 0.16;
      dvz[i] = host.vz + dustRng.gaussian() * 0.18;
    } else {
      const r = Math.hypot(dpx[i], dpy[i]) + 1e-4;
      const rx = dpx[i] / r;
      const ry = dpy[i] / r;
      const aInward = Math.max(0.001, -(dax[i] * rx + day[i] * ry));
      const vCirc = Math.sqrt(r * aInward) * config.angularMomentum;

      if (config.preset === 'elliptical') {
        const spin = 0.44;
        dvx[i] = -ry * vCirc * spin + dustRng.gaussian() * vCirc * 0.62;
        dvy[i] = rx * vCirc * spin + dustRng.gaussian() * vCirc * 0.62;
        dvz[i] = dustRng.gaussian() * vCirc * 0.38;
      } else if (config.preset === 'ring') {
        dvx[i] = -ry * vCirc + rx * 0.42;
        dvy[i] = rx * vCirc + ry * 0.42;
        dvz[i] = dustRng.gaussian() * 0.2;
      } else {
        const disp = config.preset === 'barred-spiral' && r < 340 ? 0.08 : 0.03;
        const vMag = vCirc * Math.max(0.82, 1 + dustRng.gaussian() * disp);
        dvx[i] = -ry * vMag + dustRng.gaussian() * 0.16;
        dvy[i] = rx * vMag + dustRng.gaussian() * 0.16;
        dvz[i] = dustRng.gaussian() * 0.25;
      }
    }
  }

  // Recompute initial accelerations with ringIntruder included if present
  computeAllAccelerations(n, px, py, pz, pm, ax, ay, az, config, blackHoles, ringIntruder);
  computeDustAccelerations(
    dustN,
    dpx,
    dpy,
    dpz,
    dax,
    day,
    daz,
    n,
    px,
    py,
    pz,
    pm,
    config,
    blackHoles,
    ringIntruder
  );

  const formationFrames: FormationFrame[] = [];
  const totalSteps = Math.max(24, Math.min(160, Math.round(config.simSteps)));
  const dt = config.preset === 'colliding' ? 2.35 : 3.2;
  const frameStride = Math.max(1, Math.floor(totalSteps / 36));
  const dustReplayStride = 2; // ~380 dust clouds recorded per formation replay frame

  const spaceRatio = GALAXY_RADIUS / SIM_RADIUS;
  const recordFrame = (step: number) => {
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = px[i] * spaceRatio;
      arr[i * 3 + 1] = py[i] * spaceRatio;
      arr[i * 3 + 2] = pz[i] * spaceRatio;
    }
    const dustReplayCount = Math.ceil(dustN / dustReplayStride);
    const dustArr = new Float32Array(dustReplayCount * 3);
    for (let i = 0, out = 0; i < dustN; i += dustReplayStride, out++) {
      dustArr[out * 3] = dpx[i] * spaceRatio;
      dustArr[out * 3 + 1] = dpy[i] * spaceRatio;
      dustArr[out * 3 + 2] = dpz[i] * spaceRatio;
    }
    formationFrames.push({
      step,
      positions: arr,
      dustPositions: dustArr,
      cores: blackHoles.map((bh) => ({
        x: bh.x * spaceRatio,
        y: bh.y * spaceRatio,
        z: bh.z * spaceRatio,
        radiusScale: bh.radiusScale,
      })),
    });
  };

  recordFrame(0);

  // 3. Symplectic Velocity-Verlet (Kick-Drift-Kick) N-body integration for stars, dust & black holes!
  const halfDt = dt * 0.5;
  for (let step = 1; step <= totalSteps; step++) {
    // Half-kick stars
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * halfDt;
      vy[i] += ay[i] * halfDt;
      vz[i] += az[i] * halfDt;
    }
    // Half-kick interstellar dust
    for (let i = 0; i < dustN; i++) {
      dvx[i] += dax[i] * halfDt;
      dvy[i] += day[i] * halfDt;
      dvz[i] += daz[i] * halfDt;
    }

    // Advance dual colliding Supermassive Black Holes under mutual two-body gravity!
    if (blackHoles.length === 2) {
      const a = blackHoles[0];
      const b = blackHoles[1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const softPair2 = (SOFTENING_CORE * 2.2) ** 2;
      const d2 = dx * dx + dy * dy + dz * dz + softPair2;
      const inv = 1 / (d2 * Math.sqrt(d2));
      // Mutual attraction (Newton's 3rd law: a pulled by b's mass, b pulled by a's mass)
      const pullA = b.coreG * 0.85 * inv;
      const pullB = a.coreG * 0.85 * inv;
      a.vx += dx * pullA * dt;
      a.vy += dy * pullA * dt;
      a.vz += dz * pullA * dt;
      b.vx -= dx * pullB * dt;
      b.vy -= dy * pullB * dt;
      b.vz -= dz * pullB * dt;
      // Gentle dynamical friction so the twin nuclei spiral closer during collision
      a.vx *= 0.996;
      a.vy *= 0.996;
      a.vz *= 0.994;
      b.vx *= 0.996;
      b.vy *= 0.996;
      b.vz *= 0.994;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.z += a.vz * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
    }

    // Advance plunging ring intruder
    if (ringIntruder) {
      const r2 =
        ringIntruder.x * ringIntruder.x +
        ringIntruder.y * ringIntruder.y +
        ringIntruder.z * ringIntruder.z +
        SOFTENING_CORE * SOFTENING_CORE;
      const inv = -(config.coreMass * 22000) / (r2 * Math.sqrt(r2));
      ringIntruder.vx += ringIntruder.x * inv * dt;
      ringIntruder.vy += ringIntruder.y * inv * dt;
      ringIntruder.vz += ringIntruder.z * inv * dt;
      ringIntruder.x += ringIntruder.vx * dt;
      ringIntruder.y += ringIntruder.vy * dt;
      ringIntruder.z += ringIntruder.vz * dt;
    }

    // Drift stars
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

    // Drift galactic dust
    const maxDustSimR = SIM_RADIUS * 0.98;
    for (let i = 0; i < dustN; i++) {
      dpx[i] += dvx[i] * dt;
      dpy[i] += dvy[i] * dt;
      dpz[i] += dvz[i] * dt;

      const r = Math.hypot(dpx[i], dpy[i]);
      if (r > maxDustSimR) {
        const s = maxDustSimR / r;
        dpx[i] *= s;
        dpy[i] *= s;
        const rx = dpx[i] / maxDustSimR;
        const ry = dpy[i] / maxDustSimR;
        const vr = dvx[i] * rx + dvy[i] * ry;
        if (vr > 0) {
          dvx[i] -= 1.25 * vr * rx;
          dvy[i] -= 1.25 * vr * ry;
        }
      }
      if (dpz[i] > 220) {
        dpz[i] = 220;
        if (dvz[i] > 0) dvz[i] *= -0.5;
      } else if (dpz[i] < -220) {
        dpz[i] = -220;
        if (dvz[i] < 0) dvz[i] *= -0.5;
      }
    }

    // Recompute true 3D N-body accelerations at new positions
    computeAllAccelerations(n, px, py, pz, pm, ax, ay, az, config, blackHoles, ringIntruder);
    computeDustAccelerations(
      dustN,
      dpx,
      dpy,
      dpz,
      dax,
      day,
      daz,
      n,
      px,
      py,
      pz,
      pm,
      config,
      blackHoles,
      ringIntruder
    );

    // Second half-kick (completes symplectic Velocity-Verlet step — conserves angular momentum!)
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * halfDt;
      vy[i] += ay[i] * halfDt;
      vz[i] += az[i] * halfDt;
    }
    for (let i = 0; i < dustN; i++) {
      dvx[i] += dax[i] * halfDt;
      dvy[i] += day[i] * halfDt;
      dvz[i] += daz[i] * halfDt;
    }

    if (step % frameStride === 0 || step === totalSteps) {
      recordFrame(step);
    }
  }

  // Re-center galaxy (stars, dust AND black holes) on stellar center of mass and map into spacious GALAXY_RADIUS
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
  for (let i = 0; i < dustN; i++) {
    dpx[i] -= comX;
    dpy[i] -= comY;
  }

  const targetOuter = GALAXY_RADIUS * 0.94;
  const finalCores: SimulatedCoreOutput[] = [];

  if (config.preset === 'colliding' && blackHoles.length === 2) {
    // Preserve true twin-nucleus geometry while mapping into spacious GALAXY_RADIUS!
    const linearScale = targetOuter / Math.max(1, maxR);
    for (let i = 0; i < n; i++) {
      px[i] *= linearScale;
      py[i] *= linearScale;
      pz[i] *= spaceRatio * 0.92;
    }
    for (let i = 0; i < dustN; i++) {
      dpx[i] *= linearScale;
      dpy[i] *= linearScale;
      dpz[i] *= spaceRatio * 0.78;
    }

    for (const bh of blackHoles) {
      let cx = (bh.x - comX) * linearScale;
      let cy = (bh.y - comY) * linearScale;
      const cz = bh.z * spaceRatio * 0.72;
      const cr = Math.hypot(cx, cy);
      const maxCoreR = GALAXY_RADIUS * 0.56;
      if (cr > maxCoreR) {
        cx = (cx / cr) * maxCoreR;
        cy = (cy / cr) * maxCoreR;
      }
      finalCores.push({
        x: cx,
        y: cy,
        z: cz,
        radiusScale: bh.radiusScale,
        clearanceRadius: bh.clearanceRadius,
        massRatio: bh.massRatio,
        isPrimary: bh.isPrimary,
      });
    }

    // Guarantee both colliding black holes remain cleanly separated & visually distinct
    const cA = finalCores[0];
    const cB = finalCores[1];
    const sep = Math.hypot(cB.x - cA.x, cB.y - cA.y);
    const minCoreSep = 480;
    if (sep < minCoreSep) {
      const ux = sep > 1 ? (cB.x - cA.x) / sep : 0.86;
      const uy = sep > 1 ? (cB.y - cA.y) / sep : -0.5;
      const halfPush = (minCoreSep - sep) * 0.5;
      cA.x -= ux * halfPush;
      cA.y -= uy * halfPush;
      cB.x += ux * halfPush;
      cB.y += uy * halfPush;
    }

    // Push stars cleanly outside BOTH black hole exclusion zones
    for (let i = 0; i < n; i++) {
      for (const c of finalCores) {
        const dx = px[i] - c.x;
        const dy = py[i] - c.y;
        const d = Math.hypot(dx, dy);
        if (d < c.clearanceRadius) {
          const ang = d > 1e-4 ? Math.atan2(dy, dx) : i * 2.399963229728653;
          px[i] = c.x + Math.cos(ang) * c.clearanceRadius;
          py[i] = c.y + Math.sin(ang) * c.clearanceRadius;
        }
      }
    }
  } else {
    const coreClearance = config.preset === 'ring' ? 395 : GALACTIC_CORE_CLEARANCE;
    finalCores.push({
      x: 0,
      y: 0,
      z: 0,
      radiusScale: 1.0,
      clearanceRadius: coreClearance,
      massRatio: 1.0,
      isPrimary: true,
    });

    for (let i = 0; i < n; i++) {
      const r = Math.hypot(px[i], py[i]);
      const rNorm = Math.min(1, r / maxR);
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

    // Map dust into the same galactic disk, allowing inner dust to swirl organically into the bulge
    const dustInner =
      config.preset === 'ring'
        ? coreClearance * 0.86
        : config.preset === 'barred-spiral'
        ? coreClearance * 0.34
        : coreClearance * 0.45;
    for (let i = 0; i < dustN; i++) {
      const r = Math.hypot(dpx[i], dpy[i]);
      const rNorm = Math.min(1.06, r / maxR);
      const rNew = dustInner + (targetOuter * 1.01 - dustInner) * Math.pow(Math.min(1.05, rNorm), 0.88);
      if (r > 1e-4) {
        const ratio = rNew / r;
        dpx[i] *= ratio;
        dpy[i] *= ratio;
      } else {
        const ang = i * 2.399963229728653;
        dpx[i] = Math.cos(ang) * dustInner;
        dpy[i] = Math.sin(ang) * dustInner;
      }
      dpz[i] *= spaceRatio * 0.72;
    }
  }

  // Build final styled GalacticDustCloud descriptors aligned along each cloud's gravitational velocity
  const dustClouds: GalacticDustCloud[] = [];
  for (let i = 0; i < dustN; i++) {
    const x = dpx[i];
    const y = dpy[i];
    const z = dpz[i];
    // Clamp rogue far-outer dust gracefully inside the galactic halo rim
    const rOrigin = Math.hypot(x, y);
    const clampScale = rOrigin > GALAXY_RADIUS * 1.04 ? (GALAXY_RADIUS * 1.04) / rOrigin : 1;
    const fx = x * clampScale;
    const fy = y * clampScale;

    // Distance to nearest supermassive black hole determines warm bulge vs cool outer spiral tint
    let minCoreDist = Infinity;
    for (const c of finalCores) {
      const cd = Math.hypot(fx - c.x, fy - c.y);
      if (cd < minCoreDist) minCoreDist = cd;
    }
    const rNorm = Math.min(1, minCoreDist / (GALAXY_RADIUS * 0.92));
    const speed = Math.hypot(dvx[i], dvy[i]);
    const velAngle = speed > 0.05 ? Math.atan2(dvy[i], dvx[i]) : Math.atan2(fy, fx) + Math.PI * 0.5;

    const roll = dustRng.next();
    let kind: GalacticDustCloud['kind'] = 'luminous';
    let tone: GalacticDustCloud['tone'] = 1;
    let radius = dustRng.range(84, 152);
    let stretch = config.preset === 'elliptical' ? dustRng.range(1.12, 1.42) : dustRng.range(1.65, 2.45);
    let opacity = dustRng.range(0.14, 0.24);

    if (roll < 0.14 && config.preset !== 'elliptical') {
      // Subtle dark interstellar silhouette dust lanes along spiral/tidal ridges
      kind = 'dark';
      tone = 4;
      radius = dustRng.range(54, 102);
      stretch = dustRng.range(1.9, 2.7);
      opacity = dustRng.range(0.2, 0.32);
    } else if (roll < 0.25 && rNorm > 0.18 && rNorm < 0.86 && config.preset !== 'elliptical') {
      // Delicate rose-magenta H-II star-forming nebular knots nestled inside dense arms
      kind = 'hii';
      tone = 3;
      radius = dustRng.range(36, 68);
      stretch = dustRng.range(1.2, 1.65);
      opacity = dustRng.range(0.16, 0.26);
    } else {
      // Luminous unresolved starlight haze & reflection dust
      kind = 'luminous';
      if (config.preset === 'elliptical') {
        tone = rNorm < 0.58 ? 0 : 2;
        radius = dustRng.range(100, 175);
        opacity = (1 - rNorm * 0.55) * dustRng.range(0.14, 0.24);
      } else if (rNorm < 0.3) {
        tone = 0; // Warm champagne-gold inner core/bar dust
        opacity = dustRng.range(0.16, 0.26);
      } else if (rNorm < 0.72) {
        tone = dustRng.chance(0.76) ? 1 : 2; // Luminous sapphire-blue spiral arms
        opacity = dustRng.range(0.14, 0.24);
      } else {
        tone = 2; // Soft cosmic indigo-violet outer arms & tidal tails
        opacity = dustRng.range(0.11, 0.19);
      }
    }

    dustClouds.push({
      x: fx,
      y: fy,
      z,
      angle: velAngle,
      radius,
      stretch,
      opacity,
      tone,
      kind,
    });
  }

  // Gentle pairwise minimum-spacing relaxation so stars have open breathing room without losing structure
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
    // Keep relaxed stars smoothly outside EVERY black hole exclusion zone and inside the outer rim
    for (let i = 0; i < n; i++) {
      for (const c of finalCores) {
        const dx = px[i] - c.x;
        const dy = py[i] - c.y;
        const d = Math.hypot(dx, dy);
        if (d < c.clearanceRadius) {
          const ang = d > 1e-4 ? Math.atan2(dy, dx) : i * 2.399963229728653;
          px[i] = c.x + Math.cos(ang) * c.clearanceRadius;
          py[i] = c.y + Math.sin(ang) * c.clearanceRadius;
        }
      }
      const r = Math.hypot(px[i], py[i]);
      if (r > GALAXY_RADIUS * 0.96) {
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

  return {
    particles,
    cores: finalCores,
    dustClouds,
    radius: GALAXY_RADIUS,
    formationFrames,
    gravityField: sampleGravityField(config, particles, finalCores),
  };
}

export function sampleGravityField(
  config: GalaxyConfig,
  particles: SimulatedParticle[],
  finalCores: SimulatedCoreOutput[]
): GravityFieldSample[] {
  // Sample gravitational acceleration vector field from ALL galactic core black holes + N-body stars!
  const gravityField: GravityFieldSample[] = [];
  const n = particles.length;
  const spaceRatio = GALAXY_RADIUS / SIM_RADIUS;
  const sampleStep = 210;
  const eps2 = (SOFTENING_NBODY * spaceRatio) ** 2;
  const gNbody = config.clumpingGravity * 14.0 * spaceRatio * spaceRatio;
  const coreGScaled = config.coreMass * 26000 * spaceRatio * spaceRatio;
  const haloGScaled = config.darkMatterHalo * 48 * spaceRatio;
  const softCoreScaled2 = (SOFTENING_CORE * spaceRatio) ** 2;
  const haloRsScaled2 = (320 * spaceRatio) ** 2;

  for (let sy = -GALAXY_RADIUS + 120; sy <= GALAXY_RADIUS - 120; sy += sampleStep) {
    for (let sx = -GALAXY_RADIUS + 120; sx <= GALAXY_RADIUS - 120; sx += sampleStep) {
      if (sx * sx + sy * sy > (GALAXY_RADIUS * 0.94) ** 2) continue;
      let insideCore = false;
      let fx = 0;
      let fy = 0;

      for (const c of finalCores) {
        const dx = sx - c.x;
        const dy = sy - c.y;
        const r2 = dx * dx + dy * dy;
        if (r2 < (c.clearanceRadius * 0.78) ** 2) {
          insideCore = true;
          break;
        }
        const dCore = r2 + softCoreScaled2;
        const cWeight = finalCores.length === 2 ? c.massRatio * 0.85 : 1.0;
        const hWeight = finalCores.length === 2 ? 0.62 : 1.0;
        fx += (-coreGScaled * cWeight * dx) / (dCore * Math.sqrt(dCore)) - (haloGScaled * hWeight * dx) / (r2 + haloRsScaled2);
        fy += (-coreGScaled * cWeight * dy) / (dCore * Math.sqrt(dCore)) - (haloGScaled * hWeight * dy) / (r2 + haloRsScaled2);
      }
      if (insideCore) continue;

      if (gNbody > 0.001) {
        for (let i = 0; i < n; i += 2) {
          const dx = particles[i].x - sx;
          const dy = particles[i].y - sy;
          const d2 = dx * dx + dy * dy + eps2;
          const inv = (gNbody * particles[i].mass * 2) / (d2 * Math.sqrt(d2));
          fx += dx * inv;
          fy += dy * inv;
        }
      }
      gravityField.push({ x: sx, y: sy, ax: fx, ay: fy });
    }
  }
  return gravityField;
}
