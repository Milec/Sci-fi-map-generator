import type {
  AtmosphereType,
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
import { createInitialPlanetEconomy } from './economy';
import { generateNebulaName, generatePlanetName, generateStarName, PRNG } from './prng';

export const SPECTRAL_META: Record<
  SpectralClass,
  {
    color: string;
    glow: string;
    label: string;
    radius: number;
    habBonus: number;
    luminositySolar: number;
    tempK: number;
    uvStrip: number; // 0 (gentle) to 1 (extreme atmospheric stripping)
  }
> = {
  O: {
    color: '#dce8ff',
    glow: '#9dbaf2',
    label: 'Class O Blue Supergiant',
    radius: 4.4,
    habBonus: -22,
    luminositySolar: 1200,
    tempK: 34000,
    uvStrip: 0.78,
  },
  B: {
    color: '#e5eeff',
    glow: '#b1c9f2',
    label: 'Class B Blue-White',
    radius: 3.9,
    habBonus: -12,
    luminositySolar: 180,
    tempK: 18000,
    uvStrip: 0.55,
  },
  A: {
    color: '#f2f6ff',
    glow: '#ccd9f2',
    label: 'Class A White Star',
    radius: 3.4,
    habBonus: 0,
    luminositySolar: 18,
    tempK: 8500,
    uvStrip: 0.28,
  },
  F: {
    color: '#faf7ef',
    glow: '#e8dec5',
    label: 'Class F Yellow-White',
    radius: 3.1,
    habBonus: 10,
    luminositySolar: 3.2,
    tempK: 6600,
    uvStrip: 0.14,
  },
  G: {
    color: '#f9f1da',
    glow: '#e4cea0',
    label: 'Class G Yellow Dwarf',
    radius: 2.9,
    habBonus: 16,
    luminositySolar: 1.0,
    tempK: 5780,
    uvStrip: 0.08,
  },
  K: {
    color: '#f5e0c8',
    glow: '#d8b08a',
    label: 'Class K Orange Dwarf',
    radius: 2.6,
    habBonus: 12,
    luminositySolar: 0.34,
    tempK: 4500,
    uvStrip: 0.06,
  },
  M: {
    color: '#ecc9be',
    glow: '#c98d7e',
    label: 'Class M Red Dwarf',
    radius: 2.2,
    habBonus: 2,
    luminositySolar: 0.055,
    tempK: 3200,
    uvStrip: 0.24, // M-dwarf flares
  },
  BlackHole: {
    color: '#bca8d9',
    glow: '#816aa8',
    label: 'Singularity / Black Hole',
    radius: 4.1,
    habBonus: -55,
    luminositySolar: 0.002,
    tempK: 0,
    uvStrip: 0.95,
  },
  Neutron: {
    color: '#cde9f0',
    glow: '#84bcc9',
    label: 'Neutron Star / Pulsar',
    radius: 3.3,
    habBonus: -48,
    luminositySolar: 0.015,
    tempK: 600000,
    uvStrip: 0.92,
  },
  WhiteDwarf: {
    color: '#eef2f7',
    glow: '#a8b6c8',
    label: 'White Dwarf Remnant',
    radius: 2.1,
    habBonus: -18,
    luminositySolar: 0.012,
    tempK: 11000,
    uvStrip: 0.45,
  },
};

export interface ScientificPlanetInput {
  spectralClass: SpectralClass;
  orbitRadiusAU: number;
  size: number; // 8..36
  waterSeed: number; // 0..1
  greenhouseSeed: number; // 0..1
  rareRoll: number; // 0..1
}

export interface ScientificPlanetOutput {
  biome: PlanetBiome;
  temperatureK: number;
  gravityG: number;
  atmosphere: AtmosphereType;
  hydrospherePct: number;
  habitability: number;
}

/**
 * Scientifically classifies a planet into a Stellaris planet type based on:
 * - Star spectral class / color / luminosity / UV atmospheric stripping
 * - Orbital proximity (AU) vs stellar habitable zone & snow line (r_snow = 2.6 * sqrt(L))
 * - Planet size & surface gravity (escape velocity / atmosphere retention)
 * - Water inventory & greenhouse factor
 */
export function classifyStellarisPlanet(input: ScientificPlanetInput): ScientificPlanetOutput {
  const { spectralClass, orbitRadiusAU, size, waterSeed, greenhouseSeed, rareRoll } = input;
  const star = SPECTRAL_META[spectralClass];
  const sqrtL = Math.sqrt(Math.max(0.001, star.luminositySolar));
  const snowLineAU = 2.6 * sqrtL;

  // Exotic remnants: extreme tidal shear & radiation
  if (spectralClass === 'BlackHole' || spectralClass === 'Neutron') {
    const gravityG = Number((0.35 + (size / 25) * 1.35).toFixed(2));
    if (orbitRadiusAU < 0.8 && rareRoll < 0.35) {
      return {
        biome: 'Shattered',
        temperatureK: 95,
        gravityG: Number((gravityG * 0.5).toFixed(2)),
        atmosphere: 'None',
        hydrospherePct: 0,
        habitability: 0,
      };
    }
    if (size >= 26) {
      return {
        biome: orbitRadiusAU > 2.2 ? 'IceGiant' : 'GasGiant',
        temperatureK: Math.round(45 + 30 / Math.max(0.4, orbitRadiusAU)),
        gravityG: Number((1.6 + (size - 26) * 0.16).toFixed(2)),
        atmosphere: 'HydrogenHelium',
        hydrospherePct: 0,
        habitability: 0,
      };
    }
    const biome: PlanetBiome = rareRoll < 0.25 ? 'Toxic' : orbitRadiusAU > 1.8 ? 'Frozen' : 'BarrenCold';
    return {
      biome,
      temperatureK: Math.round(55 + 45 / Math.max(0.4, orbitRadiusAU)),
      gravityG,
      atmosphere: biome === 'Toxic' ? 'Toxic' : 'None',
      hydrospherePct: biome === 'Frozen' ? Math.round(waterSeed * 65) : 0,
      habitability: 0,
    };
  }

  // Raw radiative equilibrium temperature (Earth at 1 AU around G-star ≈ 255K before greenhouse)
  const flux = star.luminositySolar / Math.max(0.001, orbitRadiusAU * orbitRadiusAU);
  const rawTeq = 258 * Math.pow(flux, 0.25);

  // Massive volatile giants past the snow line
  if (size >= 26 && orbitRadiusAU >= snowLineAU * 0.72) {
    const isIceGiant = orbitRadiusAU >= snowLineAU * 1.95 || rawTeq < 95;
    return {
      biome: isIceGiant ? 'IceGiant' : 'GasGiant',
      temperatureK: Math.max(35, Math.round(rawTeq)),
      gravityG: Number((1.4 + (size - 25) * 0.17).toFixed(2)),
      atmosphere: 'HydrogenHelium',
      hydrospherePct: 0,
      habitability: 0,
    };
  }

  // Terrestrial / rocky world gravity scales with size (size 16 ≈ 1.0g)
  const gravityG = Number(Math.max(0.22, Math.min(2.35, 0.25 + ((size - 6) / 14) * 0.95)).toFixed(2));

  // Scorched inner worlds
  if (rawTeq > 560) {
    if (rareRoll < 0.08) {
      return {
        biome: 'Shattered',
        temperatureK: Math.round(rawTeq),
        gravityG: Number((gravityG * 0.6).toFixed(2)),
        atmosphere: 'None',
        hydrospherePct: 0,
        habitability: 0,
      };
    }
    return {
      biome: 'Molten',
      temperatureK: Math.round(rawTeq + 90),
      gravityG,
      atmosphere: 'Trace',
      hydrospherePct: 0,
      habitability: 0,
    };
  }

  // Can this planet retain a substantial atmosphere? (needs enough gravity vs thermal escape + star UV)
  const escapeScore = gravityG - star.uvStrip * 0.42 - (rawTeq > 380 ? 0.18 : 0);
  if (size < 10 || escapeScore < 0.24) {
    const isCold = rawTeq < 210;
    const biome: PlanetBiome = isCold ? (waterSeed > 0.55 ? 'Frozen' : 'BarrenCold') : 'Barren';
    return {
      biome,
      temperatureK: Math.max(35, Math.round(rawTeq)),
      gravityG,
      atmosphere: escapeScore > 0.14 ? 'Trace' : 'None',
      hydrospherePct: biome === 'Frozen' ? Math.round(35 + waterSeed * 55) : 0,
      habitability: 0,
    };
  }

  // Runaway greenhouse zone (Venus-like Toxic worlds between Molten and Dry Habitable Zone)
  const greenhouseK = 18 + greenhouseSeed * 46 + (gravityG > 1.3 ? 18 : 0);
  const surfTempK = Math.round(rawTeq + greenhouseK);

  if (surfTempK > 375 || (surfTempK > 345 && greenhouseSeed > 0.78)) {
    const isToxic = greenhouseSeed > 0.35 || gravityG > 0.85;
    return {
      biome: isToxic ? 'Toxic' : 'Barren',
      temperatureK: Math.round(surfTempK + (isToxic ? 110 : 0)),
      gravityG,
      atmosphere: isToxic ? 'Toxic' : 'Trace',
      hydrospherePct: 0,
      habitability: 0,
    };
  }

  // Outer cryogenic zone (beyond Cold Habitable Zone)
  if (surfTempK < 200) {
    const biome: PlanetBiome = waterSeed > 0.32 ? 'Frozen' : 'BarrenCold';
    return {
      biome,
      temperatureK: Math.max(35, surfTempK),
      gravityG,
      atmosphere: gravityG > 0.75 ? 'Dense' : 'Trace',
      hydrospherePct: biome === 'Frozen' ? Math.round(45 + waterSeed * 50) : 0,
      habitability: 0,
    };
  }

  // === HABITABLE ZONE (200 K .. 375 K): Assign exact Stellaris Dry / Wet / Cold / Rare classes ===
  let biome: PlanetBiome;
  let hydrospherePct: number;
  let baseHab = 70;

  // Rare Precursor Relic World or Gaia World
  if (rareRoll < 0.014 && surfTempK >= 255 && surfTempK <= 315 && gravityG >= 0.75 && gravityG <= 1.35) {
    return {
      biome: 'Gaia',
      temperatureK: 288,
      gravityG,
      atmosphere: 'Breathable',
      hydrospherePct: 68,
      habitability: 100,
    };
  }
  if (rareRoll >= 0.014 && rareRoll < 0.024) {
    return {
      biome: 'Relic',
      temperatureK: surfTempK,
      gravityG,
      atmosphere: 'Breathable',
      hydrospherePct: Math.round(25 + waterSeed * 35),
      habitability: 80,
    };
  }

  if (surfTempK > 308) {
    // DRY CLIMATE CLASS (Warm inner habitable zone: 309 K .. 375 K)
    if (waterSeed < 0.36) {
      biome = 'Desert';
      hydrospherePct = Math.round(4 + waterSeed * 24);
      baseHab = 62;
    } else if (waterSeed < 0.68) {
      biome = 'Arid';
      hydrospherePct = Math.round(14 + waterSeed * 30);
      baseHab = 66;
    } else {
      biome = 'Savanna';
      hydrospherePct = Math.round(28 + waterSeed * 32);
      baseHab = 72;
    }
  } else if (surfTempK >= 262) {
    // WET CLIMATE CLASS (Temperate Goldilocks zone: 262 K .. 308 K)
    if (waterSeed > 0.72) {
      biome = 'Ocean';
      hydrospherePct = Math.round(80 + (waterSeed - 0.72) * 65);
      baseHab = 80;
    } else if (surfTempK > 294 && waterSeed > 0.35) {
      biome = 'Tropical';
      hydrospherePct = Math.round(52 + waterSeed * 32);
      baseHab = 78;
    } else {
      biome = 'Continental';
      hydrospherePct = Math.round(45 + waterSeed * 32);
      baseHab = 84;
    }
  } else {
    // COLD CLIMATE CLASS (Outer habitable zone: 200 K .. 261 K)
    if (surfTempK < 226) {
      biome = 'Arctic';
      hydrospherePct = Math.round(40 + waterSeed * 48);
      baseHab = 58;
    } else if (gravityG >= 1.12 || size >= 19) {
      // High-gravity tectonic uplift creates dramatic cold Alpine ranges
      biome = 'Alpine';
      hydrospherePct = Math.round(26 + waterSeed * 38);
      baseHab = 64;
    } else {
      biome = 'Tundra';
      hydrospherePct = Math.round(22 + waterSeed * 42);
      baseHab = 66;
    }
  }

  // Gravity & star color fine-tune habitability
  const gravPenalty = Math.round(Math.abs(gravityG - 1.0) * 18);
  const habitability = Math.max(25, Math.min(98, baseHab + star.habBonus - gravPenalty));

  return {
    biome,
    temperatureK: surfTempK,
    gravityG,
    atmosphere: gravityG > 1.55 ? 'Dense' : 'Breathable',
    hydrospherePct: Math.max(0, Math.min(98, hydrospherePct)),
    habitability,
  };
}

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

/** Rolls a star class and the worlds around it. `id` and `name` are those of the star system. */
export function generateStarAndPlanets(
  rng: PRNG,
  id: string,
  name: string
): { spectralClass: SpectralClass; planets: Planet[] } {
  const spectralClass = rng.pickWeighted<SpectralClass>([
    { value: 'M', weight: 30 },
    { value: 'K', weight: 23 },
    { value: 'G', weight: 19 },
    { value: 'F', weight: 12 },
    { value: 'A', weight: 6 },
    { value: 'B', weight: 3.5 },
    { value: 'O', weight: 1.5 },
    { value: 'WhiteDwarf', weight: 2.5 },
    { value: 'Neutron', weight: 1.4 },
    { value: 'BlackHole', weight: 1.1 },
  ]);

  const meta = SPECTRAL_META[spectralClass];
  const sqrtL = Math.sqrt(Math.max(0.015, meta.luminositySolar));
  const planetCount =
    spectralClass === 'BlackHole' || spectralClass === 'Neutron'
      ? rng.int(1, 3)
      : rng.int(3, 8);

  const planets: Planet[] = [];
  // Scale orbital spacing to sqrt(L) so habitable zone falls naturally inside the system!
  let orbitAU = rng.range(0.24, 0.44) * sqrtL;

  for (let pi = 0; pi < planetCount; pi++) {
    const snowLineAU = 2.6 * sqrtL;
    const beyondSnow = orbitAU >= snowLineAU * 0.78;
    // Stellaris sizes: terrestrial 8..25, gas/ice giants 26..36 (mostly beyond snow line)
    const isGiant = beyondSnow && rng.chance(0.58);
    const size = isGiant ? rng.int(26, 36) : rng.int(8, 25);

    const classified = classifyStellarisPlanet({
      spectralClass,
      orbitRadiusAU: orbitAU,
      size,
      waterSeed: rng.next(),
      greenhouseSeed: rng.next(),
      rareRoll: rng.next(),
    });

    const moonCount =
      classified.biome === 'GasGiant' || classified.biome === 'IceGiant'
        ? rng.int(1, 4)
        : rng.chance(0.42)
        ? rng.int(1, 2)
        : 0;
    const moons: Moon[] = [];
    for (let m = 0; m < moonCount; m++) {
      const mBiome = rng.pick(['Barren', 'Ice', 'Volcanic', 'Oceanic', 'Toxic'] as const);
      const mOre =
        mBiome === 'Volcanic'
          ? rng.int(3, 6)
          : mBiome === 'Barren'
          ? rng.int(2, 5)
          : rng.int(1, 3);
      const mEnergy =
        mBiome === 'Volcanic' || mBiome === 'Toxic'
          ? rng.int(3, 6)
          : mBiome === 'Ice'
          ? rng.int(2, 5)
          : rng.int(1, 3);
      moons.push({
        id: `${id}-p${pi}-m${m}`,
        name: `${generatePlanetName(name, pi)}${String.fromCharCode(97 + m)}`,
        biome: mBiome,
        radiusKm: rng.int(450, 2900),
        hasBase: false,
        ore: mOre,
        energy: mEnergy,
      });
    }

    const isRelicOrGaia = classified.biome === 'Relic' || classified.biome === 'Gaia';
    const isOreRichUninhab =
      classified.biome === 'Shattered' ||
      classified.biome === 'Molten' ||
      classified.biome === 'Barren' ||
      classified.biome === 'BarrenCold';
    const isEnergyRichUninhab =
      classified.biome === 'GasGiant' ||
      classified.biome === 'IceGiant' ||
      classified.biome === 'Molten' ||
      classified.biome === 'Toxic';
    const minerals = rng.int(isRelicOrGaia || isOreRichUninhab ? 5 : 1, 10);
    const energy = rng.int(isEnergyRichUninhab ? 5 : 1, 10);
    const research = rng.int(isRelicOrGaia || classified.biome === 'Shattered' ? 5 : 1, 10);

    planets.push({
      id: `${id}-p${pi}`,
      systemId: id,
      name: generatePlanetName(name, pi),
      orbitIndex: pi,
      orbitRadiusAU: Number(orbitAU.toFixed(2)),
      angle: rng.range(0, Math.PI * 2),
      biome: classified.biome,
      size,
      temperatureK: classified.temperatureK,
      gravityG: classified.gravityG,
      atmosphere: classified.atmosphere,
      hydrospherePct: classified.hydrospherePct,
      habitability: classified.habitability,
      minerals,
      energy,
      research,
      biosphere: 'None',
      techAge: 'None',
      nativeSpeciesId: null,
      colonyEmpireId: null,
      populationBillions: 0,
      isHomeworld: false,
      hasRings:
        (classified.biome === 'GasGiant' || classified.biome === 'IceGiant') && rng.chance(0.45),
      moons,
      anomaly: rng.chance(0.08) ? rng.pick(ANOMALIES) : undefined,
      notes: '',
      economy: createInitialPlanetEconomy({
        biome: classified.biome,
        size,
        minerals,
        energy,
        habitability: classified.habitability,
        moons,
      }),
    });

    orbitAU *= rng.range(1.48, 1.88);
  }

  return { spectralClass, planets };
}

export function generateSystemsAndLanes(
  hierarchy: HierarchyResult,
  seed: string,
  hyperlaneDensity = 0.45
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

    const { spectralClass, planets } = generateStarAndPlanets(rng, id, name);
    const meta = SPECTRAL_META[spectralClass];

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
      luminosity: meta.luminositySolar,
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

  // Build connected Hyperlane network: Prim's MST + density-controlled secondary lanes
  const hyperlanes = buildHyperlaneNetwork(systems, rng, hyperlaneDensity);

  // Generate scenic Nebulae centered near random star clusters
  const nebulae: Nebula[] = [];
  const nebulaCount = rng.int(11, 17);
  for (let i = 0; i < nebulaCount; i++) {
    const anchor = rng.pick(systems);
    nebulae.push({
      id: `neb-${i}`,
      name: generateNebulaName(rng),
      x: anchor.x + rng.range(-135, 135),
      y: anchor.y + rng.range(-135, 135),
      radius: rng.range(175, 390),
      color: rng.pick(NEBULA_PALETTE),
      opacity: rng.range(0.1, 0.22),
    });
  }

  return { systems, hyperlanes, nebulae };
}

function buildHyperlaneNetwork(
  systems: StarSystem[],
  rng: PRNG,
  hyperlaneDensity = 0.45
): Hyperlane[] {
  const n = systems.length;
  if (n < 2) return [];

  const density = Math.max(0, Math.min(1, hyperlaneDensity));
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

  // Prim's MST guarantees 100% galaxy connectivity even at 0% density (maximum chokepoints!)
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

  // At very low density, keep pure MST for dramatic strategic chokepoints
  if (density <= 0.02) {
    return lanes;
  }

  // Secondary hyperlanes scale smoothly with `hyperlaneDensity`:
  // low density -> few extra loops & strong chokepoints; high density -> rich interconnected web
  const maxNeighbors = Math.max(1, Math.round(1 + density * 5));
  const searchR = 250 + density * 280;
  const searchR2 = searchR * searchR;
  const connectR = 160 + density * 240;
  const connectR2 = connectR * connectR;
  const connectChance = Math.min(0.94, density * 0.92);

  for (let i = 0; i < n; i++) {
    const si = systems[i];
    const nearest: { idx: number; d2: number }[] = [];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d2 = (si.x - systems[j].x) ** 2 + (si.y - systems[j].y) ** 2;
      if (d2 > searchR2) continue;
      if (nearest.length < maxNeighbors) {
        nearest.push({ idx: j, d2 });
        nearest.sort((a, b) => a.d2 - b.d2);
      } else if (d2 < nearest[maxNeighbors - 1].d2) {
        nearest[maxNeighbors - 1] = { idx: j, d2 };
        nearest.sort((a, b) => a.d2 - b.d2);
      }
    }
    for (let k = 0; k < nearest.length; k++) {
      const nb = nearest[k];
      if (nb.d2 < connectR2) {
        // Closer neighbors connect more reliably; outer neighbors mostly appear at high density
        const rankDecay = Math.pow(0.84, k);
        if (rng.chance(connectChance * rankDecay)) {
          addLane(i, nb.idx);
        }
      }
    }
  }

  return lanes;
}
