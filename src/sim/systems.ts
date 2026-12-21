import type {
  Hyperlane,
  Moon,
  Nebula,
  Planet,
  PlanetBiome,
  SpectralClass,
  StarSystem,
  SubSector,
} from '../types/galaxy';
import type { HierarchyResult } from './hierarchy';
import { generateNebulaName, generatePlanetName, generateStarName, PRNG } from './prng';

export const SPECTRAL_META: Record<
  SpectralClass,
  { color: string; glow: string; label: string; radius: number; habBonus: number }
> = {
  O: { color: '#9bb8ff', glow: '#5b8cff', label: 'Class O Blue Supergiant', radius: 4.8, habBonus: -20 },
  B: { color: '#b4ccff', glow: '#7aa2ff', label: 'Class B Blue-White', radius: 4.2, habBonus: -10 },
  A: { color: '#e2ecff', glow: '#b8d0ff', label: 'Class A White Star', radius: 3.7, habBonus: 0 },
  F: { color: '#fff6d6', glow: '#ffe599', label: 'Class F Yellow-White', radius: 3.4, habBonus: 12 },
  G: { color: '#ffe58f', glow: '#ffc53d', label: 'Class G Yellow Dwarf', radius: 3.2, habBonus: 18 },
  K: { color: '#ffb870', glow: '#ff8c38', label: 'Class K Orange Dwarf', radius: 2.9, habBonus: 12 },
  M: { color: '#ff7860', glow: '#e6392e', label: 'Class M Red Dwarf', radius: 2.4, habBonus: 2 },
  BlackHole: { color: '#c084fc', glow: '#9333ea', label: 'Singularity / Black Hole', radius: 4.5, habBonus: -50 },
  Neutron: { color: '#67e8f9', glow: '#06b6d4', label: 'Neutron Star / Pulsar', radius: 3.6, habBonus: -40 },
  WhiteDwarf: { color: '#f1f5f9', glow: '#94a3b8', label: 'White Dwarf Remnant', radius: 2.3, habBonus: -15 },
};

const ANOMALIES = [
  'Precursor Orbital Ring',
  'Subspace Echo',
  'Crystalline Biosphere',
  'Ancient Wreckage Field',
  'Tidal Lock Anomaly',
  'Quantum Monolith',
  'Rich Zero-Point Veins',
  'Frozen Archive Vault',
];

const NEBULA_PALETTE = [
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
];

export function generateSystemsAndLanes(
  hierarchy: HierarchyResult,
  seed: string
): { systems: StarSystem[]; hyperlanes: Hyperlane[]; nebulae: Nebula[] } {
  const rng = new PRNG(`${seed}:systems`);
  const usedStarNames = new Set<string>();
  const systems: StarSystem[] = [];

  const subSectorMap = new Map<string, SubSector>();
  for (const sub of hierarchy.subSectors) {
    sub.systemIds = [];
    subSectorMap.set(sub.id, sub);
  }

  for (let i = 0; i < hierarchy.particles.length; i++) {
    const p = hierarchy.particles[i];
    const assign = hierarchy.assignments[i];
    const id = `sys-${i}`;
    const name = generateStarName(rng, usedStarNames);

    const spectralClass = rng.pickWeighted<SpectralClass>([
      { value: 'M', weight: 32 },
      { value: 'K', weight: 22 },
      { value: 'G', weight: 18 },
      { value: 'F', weight: 11 },
      { value: 'A', weight: 6 },
      { value: 'B', weight: 3.5 },
      { value: 'O', weight: 1.5 },
      { value: 'WhiteDwarf', weight: 3 },
      { value: 'Neutron', weight: 1.8 },
      { value: 'BlackHole', weight: 1.2 },
    ]);

    const meta = SPECTRAL_META[spectralClass];
    const planetCount =
      spectralClass === 'BlackHole' || spectralClass === 'Neutron'
        ? rng.int(1, 3)
        : rng.int(2, 7);

    const planets: Planet[] = [];
    let orbitAU = rng.range(0.35, 0.7);

    for (let pi = 0; pi < planetCount; pi++) {
      const zone = pi / Math.max(1, planetCount - 1); // 0 = inner, 0.5 = habitable, 1 = outer
      let biome: PlanetBiome;
      let baseHab = 0;

      if (spectralClass === 'BlackHole' || spectralClass === 'Neutron') {
        biome = rng.pick(['Barren', 'Molten', 'Toxic', 'IceGiant']);
        baseHab = 0;
      } else if (zone < 0.25) {
        biome = rng.pickWeighted<PlanetBiome>([
          { value: 'Molten', weight: 35 },
          { value: 'Volcanic', weight: 30 },
          { value: 'Desert', weight: 20 },
          { value: 'Barren', weight: 15 },
        ]);
        baseHab = biome === 'Desert' ? rng.int(35, 65) : rng.int(0, 20);
      } else if (zone <= 0.65) {
        biome = rng.pickWeighted<PlanetBiome>([
          { value: 'Continental', weight: 22 },
          { value: 'Oceanic', weight: 18 },
          { value: 'Savanna', weight: 15 },
          { value: 'Tropical', weight: 14 },
          { value: 'Desert', weight: 12 },
          { value: 'Tundra', weight: 10 },
          { value: 'Barren', weight: 6 },
          { value: 'Toxic', weight: 2 },
          { value: 'Gaia', weight: 1.5 },
        ]);
        if (biome === 'Gaia') baseHab = rng.int(92, 100);
        else if (biome === 'Continental' || biome === 'Oceanic' || biome === 'Tropical')
          baseHab = rng.int(65, 92);
        else if (biome === 'Savanna' || biome === 'Desert' || biome === 'Tundra')
          baseHab = rng.int(45, 76);
        else baseHab = rng.int(5, 25);
      } else {
        biome = rng.pickWeighted<PlanetBiome>([
          { value: 'GasGiant', weight: 42 },
          { value: 'IceGiant', weight: 28 },
          { value: 'Tundra', weight: 15 },
          { value: 'Barren', weight: 15 },
        ]);
        baseHab = biome === 'Tundra' ? rng.int(30, 58) : 0;
      }

      const habitability = Math.max(0, Math.min(100, baseHab + (baseHab > 0 ? meta.habBonus : 0)));
      const size =
        biome === 'GasGiant'
          ? rng.int(4, 5)
          : biome === 'IceGiant'
          ? rng.int(3, 5)
          : rng.int(1, 4);

      const moonCount =
        biome === 'GasGiant' || biome === 'IceGiant' ? rng.int(1, 4) : rng.chance(0.42) ? rng.int(1, 2) : 0;
      const moons: Moon[] = [];
      for (let m = 0; m < moonCount; m++) {
        moons.push({
          id: `${id}-p${pi}-m${m}`,
          name: `${generatePlanetName(name, pi)}${String.fromCharCode(97 + m)}`,
          biome: rng.pick(['Barren', 'Ice', 'Volcanic', 'Oceanic', 'Toxic']),
          radiusKm: rng.int(450, 2900),
          hasBase: false,
        });
      }

      planets.push({
        id: `${id}-p${pi}`,
        systemId: id,
        name: generatePlanetName(name, pi),
        orbitIndex: pi,
        orbitRadiusAU: Number(orbitAU.toFixed(2)),
        angle: rng.range(0, Math.PI * 2),
        biome,
        size,
        habitability,
        minerals: rng.int(1, 10),
        energy: rng.int(1, 10),
        research: rng.int(1, 10),
        biosphere: 'None',
        techAge: 'None',
        nativeSpeciesId: null,
        colonyEmpireId: null,
        populationBillions: 0,
        isHomeworld: false,
        hasRings: (biome === 'GasGiant' || biome === 'IceGiant') && rng.chance(0.45),
        moons,
        anomaly: rng.chance(0.08) ? rng.pick(ANOMALIES) : undefined,
        notes: '',
      });

      orbitAU *= rng.range(1.48, 1.95);
    }

    const sys: StarSystem = {
      id,
      name,
      x: p.x,
      y: p.y,
      z: p.z,
      vx: p.vx,
      vy: p.vy,
      vz: p.vz,
      spectralClass,
      luminosity: rng.range(0.4, 2.5),
      radius: meta.radius,
      quadrantId: assign.quadrantId,
      superSectorId: assign.superSectorId,
      sectorId: assign.sectorId,
      subSectorId: assign.subSectorId,
      planets,
      stations: [],
      empireId: null,
      isCapital: false,
      discoveredYear: null,
      lore: '',
    };

    systems.push(sys);
    subSectorMap.get(assign.subSectorId)?.systemIds.push(id);
  }

  // Build connected Hyperlane network: Prim's MST + selective short Gabriel edges
  const hyperlanes = buildHyperlaneNetwork(systems, rng);

  // Generate scenic Nebulae centered near random star clusters
  const nebulae: Nebula[] = [];
  const nebulaCount = rng.int(10, 16);
  for (let i = 0; i < nebulaCount; i++) {
    const anchor = rng.pick(systems);
    nebulae.push({
      id: `neb-${i}`,
      name: generateNebulaName(rng),
      x: anchor.x + rng.range(-90, 90),
      y: anchor.y + rng.range(-90, 90),
      radius: rng.range(110, 260),
      color: rng.pick(NEBULA_PALETTE),
      opacity: rng.range(0.1, 0.22),
    });
  }

  return { systems, hyperlanes, nebulae };
}

function buildHyperlaneNetwork(systems: StarSystem[], rng: PRNG): Hyperlane[] {
  const n = systems.length;
  if (n < 2) return [];

  const inTree = new Uint8Array(n);
  const minDist = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);

  minDist[0] = 0;
  const edgeKeys = new Set<string>();
  const lanes: Hyperlane[] = [];

  const addLane = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}:${hi}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    const sa = systems[lo];
    const sb = systems[hi];
    lanes.push({
      id: `lane-${lo}-${hi}`,
      from: sa.id,
      to: sb.id,
      isMajor: sa.sectorId !== sb.sectorId,
    });
  };

  // Prim's MST guarantees 100% galaxy connectivity
  for (let step = 0; step < n; step++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!inTree[i] && minDist[i] < best) {
        best = minDist[i];
        u = i;
      }
    }
    if (u === -1) break;
    inTree[u] = 1;
    if (parent[u] !== -1) {
      addLane(u, parent[u]);
    }
    const su = systems[u];
    for (let v = 0; v < n; v++) {
      if (inTree[v]) continue;
      const d2 = (su.x - systems[v].x) ** 2 + (su.y - systems[v].y) ** 2;
      if (d2 < minDist[v]) {
        minDist[v] = d2;
        parent[v] = u;
      }
    }
  }

  // Add short secondary hyperlanes for natural loops & strategic chokepoints
  for (let i = 0; i < n; i++) {
    const si = systems[i];
    // Find 3 nearest neighbors
    const nearest: { idx: number; d2: number }[] = [];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d2 = (si.x - systems[j].x) ** 2 + (si.y - systems[j].y) ** 2;
      if (d2 > 260 * 260) continue;
      if (nearest.length < 3) {
        nearest.push({ idx: j, d2 });
        nearest.sort((a, b) => a.d2 - b.d2);
      } else if (d2 < nearest[2].d2) {
        nearest[2] = { idx: j, d2 };
        nearest.sort((a, b) => a.d2 - b.d2);
      }
    }
    for (const nb of nearest) {
      if (nb.d2 < 145 * 145 && rng.chance(0.42)) {
        addLane(i, nb.idx);
      }
    }
  }

  return lanes;
}
