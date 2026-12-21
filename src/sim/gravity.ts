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

const GALAXY_RADIUS = 1000;
const SOFTENING = 48;
const GRID_N = 18;

/**
 * Computes the gravitational acceleration vector (ax, ay) at position (x, y)
 * from the central supermassive black hole, dark matter halo, spiral/bar/ring
 * density wave potential, optional secondary colliding core, and local grid self-gravity.
 */
function computeGravityAcceleration(
  x: number,
  y: number,
  t: number,
  config: GalaxyConfig,
  gridMass: Float32Array,
  gridCx: Float32Array,
  gridCy: Float32Array,
  secondaryCore: { x: number; y: number; mass: number } | null
): { ax: number; ay: number } {
  const r2 = x * x + y * y;
  const r = Math.sqrt(r2) + 1e-4;
  const rx = x / r;
  const ry = y / r;

  // 1. Central supermassive black hole + galactic bulge
  const coreG = config.coreMass * 42000;
  const denomCore = Math.pow(r2 + SOFTENING * SOFTENING, 1.5);
  let ax = (-coreG * x) / denomCore;
  let ay = (-coreG * y) / denomCore;

  // 2. Dark matter halo (pseudo-isothermal flat rotation curve potential)
  const haloRs = 240;
  const haloG = config.darkMatterHalo * 68;
  const haloFactor = haloG / (r2 + haloRs * haloRs);
  ax -= haloFactor * x;
  ay -= haloFactor * y;

  // 3. Secondary colliding galaxy core (if colliding preset)
  if (secondaryCore) {
    const dx = x - secondaryCore.x;
    const dy = y - secondaryCore.y;
    const dr2 = dx * dx + dy * dy;
    const denom2 = Math.pow(dr2 + (SOFTENING * 1.4) ** 2, 1.5);
    ax -= (secondaryCore.mass * dx) / denom2;
    ay -= (secondaryCore.mass * dy) / denom2;
  }

  // 4. Spiral density wave / bar / ring gravitational perturbation
  if (config.armStrength > 0.01 && config.preset !== 'elliptical') {
    const theta = Math.atan2(y, x);
    const tx = -ry; // tangential unit vector
    const ty = rx;

    if (config.preset === 'ring') {
      // Ring resonance potential pulls stars toward r ≈ 640
      const targetR = 640;
      const radialPull = -(r - targetR) * 0.00055 * (1 + config.armStrength);
      ax += rx * radialPull;
      ay += ry * radialPull;
    } else {
      const m = config.preset === 'barred-spiral' ? 2 : Math.max(2, Math.round(config.armCount));
      const pitchK = config.preset === 'barred-spiral' ? 2.4 : 3.2;
      const patternSpeed = 0.006;
      const phase = m * (theta - pitchK * Math.log(r / 120 + 1) - patternSpeed * t);

      // Tangential & radial gradient of Φ = -A * cos(phase)
      const envelope = Math.min(1, r / 140) * Math.exp(-r / 1150);
      const strength = config.armStrength * 0.42 * envelope;

      // For barred spiral, add central quadrupole bar potential inside r < 340
      if (config.preset === 'barred-spiral' && r < 380) {
        const barPhase = 2 * (theta - patternSpeed * t);
        const barEnv = (1 - r / 380) * config.armStrength * 0.55;
        const barTang = -Math.sin(barPhase) * barEnv;
        ax += tx * barTang;
        ay += ty * barTang;
      }

      const fTang = -Math.sin(phase) * strength;
      const fRad = Math.sin(phase) * strength * (pitchK * 0.38);
      ax += tx * fTang + rx * fRad;
      ay += ty * fTang + ry * fRad;
    }
  }

  // 5. Local self-gravity clumping from particle-mesh grid
  if (config.clumpingGravity > 0.01) {
    const half = GALAXY_RADIUS * 1.15;
    const cellSize = (half * 2) / GRID_N;
    const gx = Math.floor((x + half) / cellSize);
    const gy = Math.floor((y + half) / cellSize);
    const clumpG = config.clumpingGravity * 14.5;

    for (let oy = -2; oy <= 2; oy++) {
      const ny = gy + oy;
      if (ny < 0 || ny >= GRID_N) continue;
      for (let ox = -2; ox <= 2; ox++) {
        const nx = gx + ox;
        if (nx < 0 || nx >= GRID_N) continue;
        const idx = ny * GRID_N + nx;
        const m = gridMass[idx];
        if (m <= 0) continue;
        const dx = gridCx[idx] - x;
        const dy = gridCy[idx] - y;
        const d2 = dx * dx + dy * dy + 2800; // softened local gravity
        const inv = clumpG * m / (d2 * Math.sqrt(d2));
        ax += dx * inv;
        ay += dy * inv;
      }
    }
  }

  return { ax, ay };
}

function depositGrid(
  particles: SimulatedParticle[],
  gridMass: Float32Array,
  gridCx: Float32Array,
  gridCy: Float32Array
) {
  gridMass.fill(0);
  gridCx.fill(0);
  gridCy.fill(0);
  const half = GALAXY_RADIUS * 1.15;
  const cellSize = (half * 2) / GRID_N;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const gx = Math.floor((p.x + half) / cellSize);
    const gy = Math.floor((p.y + half) / cellSize);
    if (gx < 0 || gx >= GRID_N || gy < 0 || gy >= GRID_N) continue;
    const idx = gy * GRID_N + gx;
    gridMass[idx] += p.mass;
    gridCx[idx] += p.x * p.mass;
    gridCy[idx] += p.y * p.mass;
  }

  for (let i = 0; i < gridMass.length; i++) {
    if (gridMass[i] > 0) {
      gridCx[i] /= gridMass[i];
      gridCy[i] /= gridMass[i];
    }
  }
}

/**
 * Runs a gravitational vector particle simulation from a proto-galactic cloud
 * to form the spatial distribution of star systems in the galaxy.
 */
export function runGravitySimulation(config: GalaxyConfig): GravitySimulationResult {
  const rng = new PRNG(`${config.seed}:gravity`);
  const targetSystems = Math.max(
    64,
    4 *
      config.superSectorsPerQuadrant *
      config.sectorsPerSuperSector *
      config.subSectorsPerSector *
      config.systemsPerSubSector
  );

  const particles: SimulatedParticle[] = [];

  // Initialize proto-galactic cloud according to preset
  for (let i = 0; i < targetSystems; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    let vx = 0;
    let vy = 0;
    let vz = 0;

    if (config.preset === 'colliding' && i >= Math.floor(targetSystems * 0.6)) {
      // Secondary infalling dwarf galaxy (tilted in 3D!)
      const r = Math.pow(rng.next(), 0.65) * 340 + 25;
      const theta = rng.range(0, Math.PI * 2);
      const cx = 420;
      const cy = -240;
      x = cx + Math.cos(theta) * r;
      y = cy + Math.sin(theta) * r;
      z = 110 + Math.sin(theta) * r * 0.28 + rng.gaussian() * 34;
      const vCirc = Math.sqrt(16000 / (r + 50)) * config.angularMomentum;
      vx = -Math.sin(theta) * vCirc - 3.6;
      vy = Math.cos(theta) * vCirc + 2.2;
      vz = -1.2 + rng.gaussian() * 0.8;
    } else {
      let r: number;
      if (config.preset === 'ring') {
        r = rng.chance(0.18)
          ? rng.range(45, 220)
          : Math.max(260, Math.min(920, 620 + rng.gaussian() * 135));
      } else if (config.preset === 'elliptical') {
        r = Math.min(920, Math.abs(rng.gaussian()) * 360 + 35);
      } else {
        // Exponential disk distribution
        r = Math.pow(rng.next(), 0.58) * (GALAXY_RADIUS * 0.9) + 38;
      }

      let theta = rng.range(0, Math.PI * 2);
      if (config.preset === 'spiral' || config.preset === 'barred-spiral') {
        // Slight initial density wave seed along proto-arms
        const m = config.preset === 'barred-spiral' ? 2 : Math.max(2, Math.round(config.armCount));
        const armIdx = i % m;
        const armAngle = (armIdx * 2 * Math.PI) / m + Math.log(r / 120 + 1) * 2.2;
        const spread = config.preset === 'barred-spiral' ? 0.55 : 0.72;
        theta = armAngle + rng.gaussian() * spread;
      }

      x = Math.cos(theta) * r;
      y = Math.sin(theta) * r;

      // 3D galactic thickness: thicker central bulge, thinner warped outer disk (or full 3D spheroid for elliptical)
      const bulgeScale = config.preset === 'elliptical' ? 220 : 125 * Math.exp(-r / 260) + 36;
      const diskWarp = config.preset === 'elliptical' ? 0 : Math.sin(theta * 2) * (r / GALAXY_RADIUS) * 42;
      z = rng.gaussian() * bulgeScale + diskWarp;

      // Initial circular orbital velocity v = sqrt(r * |a_radial|)
      const aCore = (config.coreMass * 42000 * r) / Math.pow(r * r + SOFTENING * SOFTENING, 1.5);
      const aHalo = (config.darkMatterHalo * 68 * r) / (r * r + 240 * 240);
      const vCirc = Math.sqrt(r * (aCore + aHalo)) * config.angularMomentum;

      const ecc = config.preset === 'elliptical' ? 0.45 : 0.12;
      const vRand = 1 + rng.gaussian() * ecc;
      const vMag = vCirc * Math.max(0.2, vRand);

      // Counter-clockwise galactic rotation + gentle vertical oscillation
      vx = -Math.sin(theta) * vMag + rng.gaussian() * (config.preset === 'elliptical' ? 3.5 : 0.7);
      vy = Math.cos(theta) * vMag + rng.gaussian() * (config.preset === 'elliptical' ? 3.5 : 0.7);
      vz = rng.gaussian() * (config.preset === 'elliptical' ? 2.4 : 0.75);
    }

    particles.push({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      mass: rng.range(0.7, 1.5),
    });
  }

  const gridMass = new Float32Array(GRID_N * GRID_N);
  const gridCx = new Float32Array(GRID_N * GRID_N);
  const gridCy = new Float32Array(GRID_N * GRID_N);

  const formationFrames: FormationFrame[] = [];
  const totalSteps = Math.max(12, Math.min(160, Math.round(config.simSteps)));
  const dt = 2.6;
  const frameStride = Math.max(1, Math.floor(totalSteps / 36));

  const recordFrame = (step: number) => {
    const arr = new Float32Array(particles.length * 3);
    for (let i = 0; i < particles.length; i++) {
      arr[i * 3] = particles[i].x;
      arr[i * 3 + 1] = particles[i].y;
      arr[i * 3 + 2] = particles[i].z;
    }
    formationFrames.push({ step, positions: arr });
  };

  recordFrame(0);

  let secCore =
    config.preset === 'colliding'
      ? { x: 420, y: -240, vx: -3.2, vy: 2.0, mass: config.coreMass * 16000 }
      : null;

  for (let step = 1; step <= totalSteps; step++) {
    const t = step * dt;
    depositGrid(particles, gridMass, gridCx, gridCy);

    // Advance secondary colliding core under main core gravity
    if (secCore) {
      const r2 = secCore.x * secCore.x + secCore.y * secCore.y + SOFTENING * SOFTENING;
      const inv = (config.coreMass * 32000) / Math.pow(r2, 1.5);
      secCore.vx -= secCore.x * inv * dt;
      secCore.vy -= secCore.y * inv * dt;
      secCore.vx *= 0.992;
      secCore.vy *= 0.992;
      secCore.x += secCore.vx * dt;
      secCore.y += secCore.vy * dt;
    }

    // Symplectic Leapfrog / Velocity-Verlet step with gentle dynamical friction
    const damping = 0.9965;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const { ax, ay } = computeGravityAcceleration(
        p.x,
        p.y,
        t,
        config,
        gridMass,
        gridCx,
        gridCy,
        secCore
      );

      p.vx = (p.vx + ax * dt) * damping;
      p.vy = (p.vy + ay * dt) * damping;
      // Vertical restoring gravity toward the galactic disk plane (weaker for elliptical)
      const kz = config.preset === 'elliptical' ? 0.00025 : 0.0014;
      const az = -kz * p.z;
      p.vz = (p.vz + az * dt) * 0.993;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z = Math.max(-280, Math.min(280, p.z + p.vz * dt));

      // Soft galactic boundary keeping escapers inside the rim
      const r = Math.hypot(p.x, p.y);
      const maxR = GALAXY_RADIUS * 0.95;
      if (r > maxR) {
        const scale = maxR / r;
        p.x *= scale;
        p.y *= scale;
        p.vx *= -0.25;
        p.vy *= -0.25;
      }
      // Keep out of the exact supermassive black hole singularity
      if (r < 28) {
        const ang = Math.atan2(p.y, p.x);
        p.x = Math.cos(ang) * 32;
        p.y = Math.sin(ang) * 32;
      }
    }

    if (step % frameStride === 0 || step === totalSteps) {
      recordFrame(step);
    }
  }

  // Final grid deposit & sample gravitational vector field for visualization overlay
  depositGrid(particles, gridMass, gridCx, gridCy);
  const gravityField: GravityFieldSample[] = [];
  const sampleStep = 140;
  for (let sy = -GALAXY_RADIUS + 70; sy <= GALAXY_RADIUS - 70; sy += sampleStep) {
    for (let sx = -GALAXY_RADIUS + 70; sx <= GALAXY_RADIUS - 70; sx += sampleStep) {
      const r = Math.hypot(sx, sy);
      if (r > GALAXY_RADIUS * 0.95 || r < 55) continue;
      const { ax, ay } = computeGravityAcceleration(
        sx,
        sy,
        totalSteps * dt,
        config,
        gridMass,
        gridCx,
        gridCy,
        secCore
      );
      gravityField.push({ x: sx, y: sy, ax, ay });
    }
  }

  // Normalize final positions nicely so galaxy fills ~92% of GALAXY_RADIUS
  let maxDist = 1;
  for (const p of particles) {
    const d = Math.hypot(p.x, p.y);
    if (d > maxDist) maxDist = d;
  }
  const targetMax = GALAXY_RADIUS * 0.93;
  if (maxDist > 0 && (maxDist < GALAXY_RADIUS * 0.72 || maxDist > GALAXY_RADIUS * 0.96)) {
    const s = targetMax / maxDist;
    for (const p of particles) {
      p.x *= s;
      p.y *= s;
    }
    for (const frame of formationFrames) {
      for (let i = 0; i < frame.positions.length; i++) {
        frame.positions[i] *= s;
      }
    }
  }

  return {
    particles,
    radius: GALAXY_RADIUS,
    formationFrames,
    gravityField,
  };
}
