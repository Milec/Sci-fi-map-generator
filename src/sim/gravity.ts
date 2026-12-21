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
const SOFTENING = 85;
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

  // 1. Central supermassive black hole + galactic bulge (softened so inner stars stay spread)
  const coreG = config.coreMass * 28000;
  const denomCore = Math.pow(r2 + SOFTENING * SOFTENING, 1.5);
  let ax = (-coreG * x) / denomCore;
  let ay = (-coreG * y) / denomCore;

  // 2. Dark matter halo (pseudo-isothermal flat rotation curve potential)
  const haloRs = 310;
  const haloG = config.darkMatterHalo * 52;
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
    const tx = -ry;
    const ty = rx;

    if (config.preset === 'ring') {
      // Resonant ring potential pulls stars into a luminous outer ring around r ≈ 690
      const targetR = 690;
      const radialPull = -(r - targetR) * 0.0014 * (0.7 + config.armStrength);
      ax += rx * radialPull;
      ay += ry * radialPull;
    } else if (config.preset === 'barred-spiral') {
      const patternSpeed = 0.0045;
      if (r < 360) {
        // Strong quadrupole bar potential aligning inner stars along the bar axis
        const barPhase = 2 * (theta - patternSpeed * t);
        const barEnv = (1 - r / 390) * (0.45 + config.armStrength * 0.75);
        const barTang = -Math.sin(barPhase) * barEnv;
        ax += tx * barTang;
        ay += ty * barTang;
      } else {
        // Two sweeping spiral arms launching from the ends of the bar
        const pitchK = 2.6;
        const phase = 2 * (theta - pitchK * Math.log(r / 280) - patternSpeed * t);
        const env = Math.min(1, (r - 300) / 140) * (0.35 + config.armStrength * 0.65);
        const fTang = -Math.sin(phase) * env * 0.55;
        ax += tx * fTang;
        ay += ty * fTang;
      }
    } else if (config.preset === 'spiral') {
      const m = Math.max(2, Math.round(config.armCount));
      const pitchK = 2.75;
      const patternSpeed = 0.0045;
      const phase = m * (theta - pitchK * Math.log(r / 130 + 1) - patternSpeed * t);

      // Tangential spiral-well confinement (keeps stars in sweeping arms without collapsing radially!)
      const envelope = Math.min(1, r / 150) * (0.35 + config.armStrength * 0.65);
      const fTang = -Math.sin(phase) * envelope * 0.52;
      ax += tx * fTang;
      ay += ty * fTang;
    }
  }

  // 5. Local self-gravity clumping from particle-mesh grid (strictly local filamentation)
  if (config.clumpingGravity > 0.01) {
    const half = GALAXY_RADIUS * 1.15;
    const cellSize = (half * 2) / GRID_N;
    const gx = Math.floor((x + half) / cellSize);
    const gy = Math.floor((y + half) / cellSize);
    const clumpG = config.clumpingGravity * 5.2;

    for (let oy = -1; oy <= 1; oy++) {
      const ny = gy + oy;
      if (ny < 0 || ny >= GRID_N) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const nx = gx + ox;
        if (nx < 0 || nx >= GRID_N) continue;
        if (ox === 0 && oy === 0) continue; // avoid self-collapse inside own cell
        const idx = ny * GRID_N + nx;
        const m = gridMass[idx];
        if (m <= 0) continue;
        const dx = gridCx[idx] - x;
        const dy = gridCy[idx] - y;
        const d2 = dx * dx + dy * dy + 6400;
        const inv = (clumpG * m) / (d2 * Math.sqrt(d2));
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
 * Runs an angular-momentum-conserving 3D gravitational vector particle simulation
 * from a proto-galactic cloud so stars form sweeping spiral arms, bars, rings,
 * or colliding tidal structures across the full galactic disk without collapsing into the center.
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

  // 1. Initialize spatial distribution across the full galactic disk (uniform area-weighted spread)
  for (let i = 0; i < targetSystems; i++) {
    let x = 0;
    let y = 0;
    let z = 0;

    if (config.preset === 'colliding' && i >= Math.floor(targetSystems * 0.58)) {
      // Secondary infalling dwarf galaxy offset in 3D
      const r = Math.sqrt(rng.next()) * 410 + 45;
      const theta = rng.range(0, Math.PI * 2);
      const cx = 470;
      const cy = -290;
      x = cx + Math.cos(theta) * r;
      y = cy + Math.sin(theta) * r;
      z = 115 + Math.sin(theta) * r * 0.25 + rng.gaussian() * 32;
    } else {
      let r: number;
      if (config.preset === 'ring') {
        r = rng.chance(0.14)
          ? Math.sqrt(rng.next()) * 210 + 45
          : Math.max(360, Math.min(930, 690 + rng.gaussian() * 115));
      } else if (config.preset === 'elliptical') {
        // Broad 3D spheroid with gentle radial falloff (sqrt avoids central pileup)
        r = Math.pow(rng.next(), 0.58) * (GALAXY_RADIUS * 0.9) + 55;
      } else if (config.preset === 'colliding') {
        const cr = Math.sqrt(rng.next()) * 590 + 55;
        const ct = rng.range(0, Math.PI * 2);
        x = -265 + Math.cos(ct) * cr;
        y = 155 + Math.sin(ct) * cr;
        z = -45 + rng.gaussian() * 55;
        particles.push({ x, y, z, vx: 0, vy: 0, vz: 0, mass: rng.range(0.75, 1.45) });
        continue;
      } else {
        // Area-balanced disk distribution (power 0.52 spreads stars richly across inner, mid & outer disk!)
        r = Math.pow(rng.next(), 0.52) * (GALAXY_RADIUS * 0.88) + 65;
      }

      let theta = rng.range(0, Math.PI * 2);
      if (config.preset === 'spiral') {
        const m = Math.max(2, Math.round(config.armCount));
        const armIdx = i % m;
        const armAngle = (armIdx * 2 * Math.PI) / m + Math.log(r / 130 + 1) * 2.75;
        const spread = 0.28 + (1 - config.armStrength) * 0.35;
        theta = armAngle + rng.gaussian() * spread;
      } else if (config.preset === 'barred-spiral') {
        if (r < 340) {
          // Elongated central bar
          const side = i % 2 === 0 ? 0 : Math.PI;
          theta = side + rng.gaussian() * 0.24;
        } else {
          const armIdx = i % 2;
          const armAngle = armIdx * Math.PI + Math.log(r / 280) * 2.6;
          theta = armAngle + rng.gaussian() * 0.32;
        }
      }

      x = Math.cos(theta) * r;
      y = Math.sin(theta) * r;

      const bulgeScale = config.preset === 'elliptical' ? 210 : 105 * Math.exp(-r / 250) + 34;
      const diskWarp = config.preset === 'elliptical' ? 0 : Math.sin(theta * 2) * (r / GALAXY_RADIUS) * 44;
      z = rng.gaussian() * bulgeScale + diskWarp;
    }

    particles.push({
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      mass: rng.range(0.75, 1.45),
    });
  }

  const gridMass = new Float32Array(GRID_N * GRID_N);
  const gridCx = new Float32Array(GRID_N * GRID_N);
  const gridCy = new Float32Array(GRID_N * GRID_N);

  let secCore =
    config.preset === 'colliding'
      ? { x: 470, y: -290, vx: -2.0, vy: 1.25, mass: config.coreMass * 14000 }
      : null;

  // 2. Deposit initial grid and compute exact gravitational equilibrium velocities!
  depositGrid(particles, gridMass, gridCx, gridCy);
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (config.preset === 'colliding' && i >= Math.floor(targetSystems * 0.58) && secCore) {
      const dx = p.x - secCore.x;
      const dy = p.y - secCore.y;
      const r = Math.hypot(dx, dy) + 1e-4;
      const vLocal = Math.sqrt((secCore.mass * r) / Math.pow(r * r + SOFTENING * SOFTENING, 1.5)) * config.angularMomentum;
      p.vx = (-dy / r) * vLocal + secCore.vx;
      p.vy = (dx / r) * vLocal + secCore.vy;
      p.vz = -0.7 + rng.gaussian() * 0.5;
    } else {
      const r = Math.hypot(p.x, p.y) + 1e-4;
      const rx = p.x / r;
      const ry = p.y / r;
      const { ax, ay } = computeGravityAcceleration(
        p.x,
        p.y,
        0,
        config,
        gridMass,
        gridCx,
        gridCy,
        null
      );
      const aInward = Math.max(0.001, -(ax * rx + ay * ry));
      const vCirc = Math.sqrt(r * aInward) * config.angularMomentum;
      const ecc = config.preset === 'elliptical' ? 0.28 : 0.06;
      const vMag = vCirc * Math.max(0.65, 1 + rng.gaussian() * ecc);
      p.vx = -ry * vMag + rng.gaussian() * (config.preset === 'elliptical' ? 2.1 : 0.35);
      p.vy = rx * vMag + rng.gaussian() * (config.preset === 'elliptical' ? 2.1 : 0.35);
      p.vz = rng.gaussian() * (config.preset === 'elliptical' ? 1.8 : 0.55);
    }
  }

  const formationFrames: FormationFrame[] = [];
  const totalSteps = Math.max(12, Math.min(160, Math.round(config.simSteps)));
  const dt = 2.2;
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

  // 3. Symplectic integration with RADIAL-ONLY cooling (conserves angular momentum!)
  for (let step = 1; step <= totalSteps; step++) {
    const t = step * dt;
    depositGrid(particles, gridMass, gridCx, gridCy);

    if (secCore) {
      const r2 = secCore.x * secCore.x + secCore.y * secCore.y + SOFTENING * SOFTENING;
      const inv = (config.coreMass * 22000) / Math.pow(r2, 1.5);
      secCore.vx -= secCore.x * inv * dt;
      secCore.vy -= secCore.y * inv * dt;
      secCore.x += secCore.vx * dt;
      secCore.y += secCore.vy * dt;
    }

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

      p.vx += ax * dt;
      p.vy += ay * dt;

      // Radial-only cooling circularizes orbits WITHOUT bleeding tangential angular momentum!
      if (config.preset !== 'colliding') {
        const r = Math.hypot(p.x, p.y) + 1e-4;
        const rx = p.x / r;
        const ry = p.y / r;
        const vr = p.vx * rx + p.vy * ry;
        const dampRadial = config.preset === 'elliptical' ? 0.992 : 0.955;
        const deltaVr = vr * (dampRadial - 1);
        p.vx += rx * deltaVr;
        p.vy += ry * deltaVr;
      }

      // Vertical restoring gravity toward the galactic disk plane
      const kz = config.preset === 'elliptical' ? 0.00025 : 0.0014;
      const az = -kz * p.z;
      p.vz = (p.vz + az * dt) * 0.992;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z = Math.max(-280, Math.min(280, p.z + p.vz * dt));

      // Soft outer galactic rim reflection
      const r = Math.hypot(p.x, p.y);
      const maxR = GALAXY_RADIUS * 0.95;
      if (r > maxR) {
        const scale = maxR / r;
        p.x *= scale;
        p.y *= scale;
        const rx = p.x / maxR;
        const ry = p.y / maxR;
        const vr = p.vx * rx + p.vy * ry;
        if (vr > 0) {
          p.vx -= 1.4 * vr * rx;
          p.vy -= 1.4 * vr * ry;
        }
      }
      // Keep clear of central singularity
      if (r < 42) {
        const ang = Math.atan2(p.y, p.x);
        p.x = Math.cos(ang) * 46;
        p.y = Math.sin(ang) * 46;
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

  return {
    particles,
    radius: GALAXY_RADIUS,
    formationFrames,
    gravityField,
  };
}
