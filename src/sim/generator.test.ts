import { describe, expect, it } from 'vitest';
import { buildGalaxySVG } from '../export/exporters';
import { buildEmblemSVG, generateNationEmblem } from '../render/emblem';
import {
  computeEmpireBorders,
  pointInEvenOddLoops,
  resolveSpaceClickTarget,
} from '../render/empireBorders';
import { DEFAULT_GALAXY_CONFIG, DEFAULT_LAYERS, MAP_MODE_LAYERS } from '../types/galaxy';
import { ALL_RESOURCES, getPlanetHarvesters, isUninhabitablePlanet, recomputeLiveEconomy } from './economy';
import { generateGalaxy } from './generator';
import { GALACTIC_CORE_CLEARANCE } from './gravity';
import { pointInPolygon } from './hierarchy';
import { advanceHistory } from './history';
import { computePrimarySystemOwner, getSystemBorderShares, getSystemEmpires, isSharedSystem } from './ownership';
import { AUTHORITIES_BY_SUBTYPE, GOVERNMENT_CATALOG, assignGovernmentFromEthics } from './politics';
import { PRNG } from './prng';
import { classifyStellarisPlanet } from './systems';

describe('Aether Sci-Fi Galaxy Generator', () => {
  it('generates a deterministic 5-tier hierarchy from gravity simulation', () => {
    const g1 = generateGalaxy(DEFAULT_GALAXY_CONFIG);
    const g2 = generateGalaxy(DEFAULT_GALAXY_CONFIG);

    expect(g1.name).toBe(g2.name);
    expect(g1.systems.length).toBe(g2.systems.length);
    expect(g1.systems[0].x).toBeCloseTo(g2.systems[0].x, 5);

    // 4 Quadrants -> Super Sectors -> Sectors -> Sub-Sectors -> Systems
    expect(g1.quadrants).toHaveLength(4);
    expect(g1.superSectors).toHaveLength(4 * DEFAULT_GALAXY_CONFIG.superSectorsPerQuadrant);
    expect(g1.sectors).toHaveLength(
      4 *
        DEFAULT_GALAXY_CONFIG.superSectorsPerQuadrant *
        DEFAULT_GALAXY_CONFIG.sectorsPerSuperSector
    );
    expect(g1.subSectors).toHaveLength(
      4 *
        DEFAULT_GALAXY_CONFIG.superSectorsPerQuadrant *
        DEFAULT_GALAXY_CONFIG.sectorsPerSuperSector *
        DEFAULT_GALAXY_CONFIG.subSectorsPerSector
    );

    // Every sub-sector must contain balanced nearby star systems
    for (const sub of g1.subSectors) {
      expect(sub.systemIds.length).toBeGreaterThanOrEqual(
        DEFAULT_GALAXY_CONFIG.systemsPerSubSector - 1
      );
      expect(sub.systemIds.length).toBeLessThanOrEqual(
        DEFAULT_GALAXY_CONFIG.systemsPerSubSector + 1
      );
      expect(sub.polygon.length).toBeGreaterThanOrEqual(3);
    }

    // Gravity formation frames & field samples exist + 3D z thickness + real N-body motion
    expect(g1.formationFrames.length).toBeGreaterThan(5);
    expect(g1.gravityField.length).toBeGreaterThan(20);
    const has3DDepth = g1.systems.some((s) => Math.abs(s.z) > 10);
    expect(has3DDepth).toBe(true);
    const f0 = g1.formationFrames[0].positions;
    const fLast = g1.formationFrames[g1.formationFrames.length - 1].positions;
    let totalDisp = 0;
    for (let i = 0; i < f0.length; i += 3) {
      totalDisp += Math.hypot(fLast[i] - f0[i], fLast[i + 1] - f0[i + 1]);
    }
    expect(totalDisp / g1.systems.length).toBeGreaterThan(80);
  });

  it('keeps stars well-spread across the galactic disk without collapsing into the core', () => {
    for (const preset of ['spiral', 'barred-spiral', 'ring', 'elliptical', 'colliding'] as const) {
      // Gravity formation is independent of historyYears; use 200y to keep 5-preset CI run fast
      const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, preset, historyYears: 200 });
      const rs = g.systems.map((s) => Math.hypot(s.x, s.y)).sort((a, b) => a - b);
      const p50 = rs[Math.floor(rs.length * 0.5)];
      const p75 = rs[Math.floor(rs.length * 0.75)];
      expect(p50, `${preset} median radius too small`).toBeGreaterThan(350);
      expect(p75, `${preset} 75th percentile radius too small`).toBeGreaterThan(540);
    }
  });

  it('builds a 100% connected hyperlane network', () => {
    const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'CONNECT-101' });
    const adj = new Map<string, string[]>();
    for (const s of g.systems) adj.set(s.id, []);
    for (const lane of g.hyperlanes) {
      adj.get(lane.from)?.push(lane.to);
      adj.get(lane.to)?.push(lane.from);
    }

    const visited = new Set<string>();
    const queue = [g.systems[0].id];
    visited.add(g.systems[0].id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }

    expect(visited.size).toBe(g.systems.length);
  });

  it('simulates galactic history from formation to life, FTL, empires, and snapshots', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'CHRONICLE-99',
      historyYears: 2000,
      lifeProbability: 0.75,
    });

    expect(g.events.length).toBeGreaterThan(10);
    expect(g.deepTime!.events[0].title).toBe('Galactic Coalescence');
    expect(g.events[0].category).toBe('ftl');
    expect(g.events[0].year).toBe(0);
    expect(g.species.length).toBeGreaterThan(0);
    expect(g.empires.length).toBeGreaterThan(0);
    expect(g.snapshots.length).toBeGreaterThan(10);

    const lastSnap = g.snapshots[g.snapshots.length - 1];
    expect(lastSnap.year).toBe(2000);
    expect(lastSnap.colonizedSystemsCount).toBeGreaterThan(0);
  });

  it('exports valid layered SVG markup', () => {
    const g = generateGalaxy(DEFAULT_GALAXY_CONFIG);
    const svgPolitical = buildGalaxySVG(g, DEFAULT_LAYERS, g.currentYear);
    expect(svgPolitical).toContain('<svg ');
    expect(svgPolitical).toContain('id="empires"');
    expect(svgPolitical).toContain('id="stars"');
    expect(svgPolitical).toContain('</svg>');

    const svgHierarchy = buildGalaxySVG(g, MAP_MODE_LAYERS.hierarchy, g.currentYear);
    expect(svgHierarchy).toContain('id="quadrants"');
    expect(svgHierarchy).toContain('id="super-sectors"');
    expect(svgHierarchy).toContain('id="sectors"');
    expect(svgHierarchy).toContain('id="sub-sectors"');
  });

  it('propagates continuous organic empire borders that push naturally against rivals', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'BORDERS-77',
      historyYears: 2000,
      lifeProbability: 0.8,
    });
    const borders = computeEmpireBorders(
      g.systems,
      (s) => s.empireId,
      (s) => s.isCapital
    );
    expect(borders.length).toBeGreaterThan(0);

    // Every empire with borders must produce smooth closed loops
    for (const b of borders) {
      expect(b.loops.length).toBeGreaterThan(0);
      for (const loop of b.loops) {
        expect(loop.length).toBeGreaterThanOrEqual(8);
      }
    }

    // No empire's territory (using evenodd parity for enclaves/holes) may swallow a rival empire's capital star
    const empCaps = new Map(
      g.empires
        .filter((e) => e.status === 'Active')
        .map((e) => [e.id, g.systems.find((s) => s.id === e.capitalSystemId)])
    );
    for (const b of borders) {
      const bStars = g.systems.filter((s) => s.empireId === b.empireId);
      for (const [otherId, capSys] of empCaps) {
        if (otherId === b.empireId || !capSys || capSys.empireId !== otherId) continue;
        // Skip sub-grid-cell pairs (< 25 units apart) where two stars share one marching-squares cell
        const minDistToB = Math.min(
          ...bStars.map((s) => Math.hypot(s.x - capSys.x, s.y - capSys.y))
        );
        if (minDistToB < 25) continue;
        let hitCount = 0;
        for (const loop of b.loops) {
          if (pointInPolygon({ x: capSys.x, y: capSys.y }, loop)) hitCount++;
        }
        expect(hitCount % 2).toBe(0);
      }
    }
  });

  it('scientifically assigns Stellaris planet classes by star color, proximity, and size', () => {
    // Scorched inner G-star orbit -> Molten
    const molten = classifyStellarisPlanet({
      spectralClass: 'G',
      orbitRadiusAU: 0.14,
      size: 15,
      waterSeed: 0.2,
      greenhouseSeed: 0.3,
      rareRoll: 0.5,
    });
    expect(molten.biome).toBe('Molten');

    // Earth-like G-star 1.0 AU -> Continental
    const earthLike = classifyStellarisPlanet({
      spectralClass: 'G',
      orbitRadiusAU: 1.0,
      size: 16,
      waterSeed: 0.55,
      greenhouseSeed: 0.35,
      rareRoll: 0.5,
    });
    expect(earthLike.biome).toBe('Continental');
    expect(earthLike.habitability).toBeGreaterThan(75);

    // High-water temperate -> Ocean
    const ocean = classifyStellarisPlanet({
      spectralClass: 'G',
      orbitRadiusAU: 1.0,
      size: 16,
      waterSeed: 0.9,
      greenhouseSeed: 0.3,
      rareRoll: 0.5,
    });
    expect(ocean.biome).toBe('Ocean');

    // Warm dry inner HZ -> Desert
    const desert = classifyStellarisPlanet({
      spectralClass: 'G',
      orbitRadiusAU: 0.72,
      size: 15,
      waterSeed: 0.12,
      greenhouseSeed: 0.25,
      rareRoll: 0.5,
    });
    expect(desert.biome).toBe('Desert');

    // Tiny low-gravity world -> Barren (cannot retain atmosphere)
    const tiny = classifyStellarisPlanet({
      spectralClass: 'G',
      orbitRadiusAU: 1.0,
      size: 8,
      waterSeed: 0.5,
      greenhouseSeed: 0.3,
      rareRoll: 0.5,
    });
    expect(tiny.biome).toBe('Barren');

    // Massive planet past snow line -> GasGiant, far outer -> IceGiant
    const gas = classifyStellarisPlanet({
      spectralClass: 'G',
      orbitRadiusAU: 3.8,
      size: 31,
      waterSeed: 0.5,
      greenhouseSeed: 0.5,
      rareRoll: 0.5,
    });
    expect(gas.biome).toBe('GasGiant');

    const ice = classifyStellarisPlanet({
      spectralClass: 'G',
      orbitRadiusAU: 11.0,
      size: 28,
      waterSeed: 0.5,
      greenhouseSeed: 0.5,
      rareRoll: 0.5,
    });
    expect(ice.biome).toBe('IceGiant');

    // Dim M-dwarf has a compact habitable zone (~0.24 AU)
    const mDwarfHab = classifyStellarisPlanet({
      spectralClass: 'M',
      orbitRadiusAU: 0.24,
      size: 16,
      waterSeed: 0.55,
      greenhouseSeed: 0.35,
      rareRoll: 0.5,
    });
    expect(mDwarfHab.habitability).toBeGreaterThan(50);
  });

  it('allows high-tech nations to build Ecumenopolis city-worlds in long histories', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'ECUMENOPOLIS-42',
      historyYears: 3500,
      lifeProbability: 0.9,
      aggressionFactor: 0.2,
    });
    const ecumenopoleis = g.systems.flatMap((s) =>
      s.planets.filter((p) => p.biome === 'Ecumenopolis')
    );
    expect(ecumenopoleis.length).toBeGreaterThan(0);
    expect(ecumenopoleis[0].habitability).toBe(100);
    expect(
      g.events.some((ev) => ev.title.includes('Ecumenopolis'))
    ).toBe(true);
  });

  it('enforces planetary production capacity, 6-resource economy, trade, and hard food population caps', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'ECONOMY-2026',
      historyYears: 3000,
      lifeProbability: 0.85,
      aggressionFactor: 0.25,
    });

    expect(g.tradeRoutes.length).toBeGreaterThan(0);

    let checkedColonies = 0;
    for (const sys of g.systems) {
      for (const p of sys.planets) {
        // Capacity invariant: no planet can ever produce more than its capacity
        for (const res of ALL_RESOURCES) {
          expect(
            p.economy.production[res],
            `${p.name} ${res} exceeded capacity`
          ).toBeLessThanOrEqual(p.economy.capacity[res] + 0.02);
        }

        // Food sustainability invariant: population cannot exceed local food + imported food
        if (p.colonyEmpireId && p.populationBillions > 0) {
          checkedColonies++;
          const foodSupply = p.economy.production.food + Math.max(0, p.economy.tradeNet.food);
          expect(
            p.populationBillions,
            `${p.name} pop exceeded food supply`
          ).toBeLessThanOrEqual(foodSupply + 0.05);

          if (p.biome === 'Ecumenopolis') {
            expect(p.economy.capacity.food).toBe(0);
            expect(p.economy.production.food).toBe(0);
            expect(p.economy.tradeNet.food).toBeGreaterThan(0);
          }
        }
      }
    }
    expect(checkedColonies).toBeGreaterThan(5);
  });

  it('wires hyperlanes, rival blockades, trade routing, stability, and live editor recomputation together', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'WIRED-888',
      historyYears: 2500,
      lifeProbability: 0.85,
      aggressionFactor: 0.35,
    });

    // Build hyperlane edge lookup
    const laneSet = new Set<string>();
    for (const lane of g.hyperlanes) {
      laneSet.add(`${lane.from}|${lane.to}`);
      laneSet.add(`${lane.to}|${lane.from}`);
    }
    const sysMap = new Map(g.systems.map((s) => [s.id, s]));
    const empMap = new Map(g.empires.map((e) => [e.id, e]));

    expect(g.tradeRoutes.length).toBeGreaterThan(0);

    // Every trade route must follow real hyperlane hops and never transit a hostile rival
    for (const tr of g.tradeRoutes) {
      expect(tr.path.length).toBeGreaterThanOrEqual(2);
      expect(tr.path[0]).toBe(tr.fromSystemId);
      expect(tr.path[tr.path.length - 1]).toBe(tr.toSystemId);

      const empA = empMap.get(tr.fromEmpireId);
      const empB = empMap.get(tr.toEmpireId);
      for (let i = 0; i < tr.path.length - 1; i++) {
        expect(laneSet.has(`${tr.path[i]}|${tr.path[i + 1]}`)).toBe(true);
      }
      for (let i = 1; i < tr.path.length - 1; i++) {
        const transitOwner = sysMap.get(tr.path[i])?.empireId;
        if (transitOwner) {
          expect(empA?.rivals.includes(transitOwner)).toBe(false);
          expect(empB?.rivals.includes(transitOwner)).toBe(false);
        }
      }
    }

    // Active empires expose computed stability and munitions supply readiness
    const activeEmp = g.empires.find((e) => e.status === 'Active');
    expect(activeEmp?.economy?.stability).toBeGreaterThanOrEqual(10);
    expect(activeEmp?.economy?.stability).toBeLessThanOrEqual(100);
    expect(activeEmp?.economy?.munitionsRatio).toBeGreaterThanOrEqual(0.45);

    // Live editor reactivity: severing all hyperlanes to an importing system immediately cuts its trade!
    const importedRoute = g.tradeRoutes[0];
    const targetSysId = importedRoute.toSystemId;
    const severed = recomputeLiveEconomy({
      ...g,
      hyperlanes: g.hyperlanes.filter(
        (l) => l.from !== targetSysId && l.to !== targetSysId
      ),
    });
    const routesToIsolated = severed.tradeRoutes.filter(
      (tr) => tr.toSystemId === targetSysId || tr.fromSystemId === targetSysId
    );
    expect(routesToIsolated).toHaveLength(0);
  });

  it('continues simulating an existing galaxy forward while preserving custom edits', () => {
    const base = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'CONTINUE-500',
      historyYears: 1000,
      lifeProbability: 0.8,
    });
    const customName = 'Custom Terran Directorate';
    const edited = {
      ...base,
      empires: base.empires.map((e, i) => (i === 0 ? { ...e, name: customName } : e)),
    };

    const continued = advanceHistory(edited, 500);
    expect(continued.currentYear).toBe(1500);
    expect(base.currentYear).toBe(1000); // original remains immutable
    expect(continued.snapshots.length).toBe(edited.snapshots.length + 20);
    expect(continued.snapshots[continued.snapshots.length - 1].year).toBe(1500);
    expect(continued.events.length).toBeGreaterThanOrEqual(edited.events.length);
    if (continued.empires.length > 0) {
      expect(continued.empires[0].name).toBe(customName);
    }
  });

  it('produces strong power imbalance where hegemonic nations can overwhelm weaker rivals', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'HEGEMON-900',
      historyYears: 3200,
      lifeProbability: 0.8,
      aggressionFactor: 0.75,
    });

    const claimed = g.systems.filter((s) => s.empireId !== null);
    expect(claimed.length).toBeGreaterThan(40);

    const counts = new Map<string, number>();
    for (const s of claimed) {
      counts.set(s.empireId!, (counts.get(s.empireId!) ?? 0) + 1);
    }
    const sortedCounts = Array.from(counts.values()).sort((a, b) => b - a);
    const topEmpireSystems = sortedCounts[0] ?? 0;
    const topShare = topEmpireSystems / claimed.length;

    // Either a dominant superpower holds >= 28% of claimed space, or top empire is >= 3x larger than weakest active nation
    const minEmpireSystems = sortedCounts[sortedCounts.length - 1] ?? 1;
    expect(topShare >= 0.28 || topEmpireSystems >= minEmpireSystems * 3).toBe(true);
    expect(g.empires.some((e) => e.doctrine !== undefined)).toBe(true);
  });

  it('responds to editable consolidationFactor and powerImbalance controls', () => {
    const fragmented = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'BALANCE-55',
      historyYears: 2600,
      lifeProbability: 0.85,
      aggressionFactor: 0.7,
      consolidationFactor: 0.05,
      powerImbalance: 0.05,
    });
    const hegemonic = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'BALANCE-55',
      historyYears: 2600,
      lifeProbability: 0.85,
      aggressionFactor: 0.7,
      consolidationFactor: 0.95,
      powerImbalance: 0.95,
    });

    const getTopShare = (g: typeof fragmented) => {
      const counts = new Map<string, number>();
      let total = 0;
      for (const s of g.systems) {
        if (s.empireId) {
          total++;
          counts.set(s.empireId, (counts.get(s.empireId) ?? 0) + 1);
        }
      }
      const maxOwned = Math.max(0, ...counts.values());
      return total > 0 ? maxOwned / total : 0;
    };

    const ambSpread = (g: typeof fragmented) => {
      const ambs = g.empires.map((e) => e.ambition ?? 1);
      return ambs.length > 0 ? Math.max(...ambs) - Math.min(...ambs) : 0;
    };

    expect(ambSpread(hegemonic)).toBeGreaterThan(ambSpread(fragmented));
    expect(getTopShare(hegemonic)).toBeGreaterThan(getTopShare(fragmented));
  });

  it('supports shared multi-nation ownership of planets and stations inside the same star system', () => {
    const base = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'SHARED-707',
      historyYears: 2200,
      lifeProbability: 0.85,
      aggressionFactor: 0.35,
    });

    const activeEmpires = base.empires.filter((e) => e.status === 'Active');
    expect(activeEmpires.length).toBeGreaterThanOrEqual(2);
    const empA = activeEmpires[0];
    const empB = activeEmpires[1];

    // Pick a system with at least 2 planets and assign one planet to empA and another to empB!
    const multiPlanetSys = base.systems.find((s) => s.planets.length >= 2);
    expect(multiPlanetSys).toBeDefined();
    const sid = multiPlanetSys!.id;
    const p0Id = multiPlanetSys!.planets[0].id;
    const p1Id = multiPlanetSys!.planets[1].id;

    const edited = recomputeLiveEconomy({
      ...base,
      systems: base.systems.map((s) => {
        if (s.id !== sid) return s;
        const planets = s.planets.map((p) => {
          if (p.id === p0Id) {
            return { ...p, colonyEmpireId: empA.id, populationBillions: 4.5, habitability: Math.max(65, p.habitability) };
          }
          if (p.id === p1Id) {
            return { ...p, colonyEmpireId: empB.id, populationBillions: 3.2, habitability: Math.max(65, p.habitability) };
          }
          return p;
        });
        const stations = [
          ...s.stations,
          {
            id: 'st-shared-test',
            name: 'Joint Enclave',
            type: 'ResearchArray' as const,
            empireId: empB.id,
            orbitRadiusAU: 2.1,
            angle: 1.1,
          },
        ];
        const nextSys = { ...s, planets, stations };
        return { ...nextSys, empireId: computePrimarySystemOwner(nextSys, false) };
      }),
    });

    const sharedSys = edited.systems.find((s) => s.id === sid)!;
    // Per-planet & per-station ownership MUST NOT be overwritten by recomputeLiveEconomy!
    expect(sharedSys.planets.find((p) => p.id === p0Id)?.colonyEmpireId).toBe(empA.id);
    expect(sharedSys.planets.find((p) => p.id === p1Id)?.colonyEmpireId).toBe(empB.id);
    expect(sharedSys.stations.find((st) => st.id === 'st-shared-test')?.empireId).toBe(empB.id);
    expect(isSharedSystem(sharedSys)).toBe(true);

    const holders = getSystemEmpires(sharedSys);
    expect(holders).toContain(empA.id);
    expect(holders).toContain(empB.id);

    // Proportional border shares sum to 1 and feed cleanly into computeEmpireBorders
    const shares = getSystemBorderShares(sharedSys);
    expect(shares.length).toBeGreaterThanOrEqual(2);
    const totalShare = shares.reduce((acc, h) => acc + h.share, 0);
    expect(totalShare).toBeCloseTo(1, 3);

    const borders = computeEmpireBorders(
      edited.systems,
      (s) => s.empireId,
      (s) => s.isCapital,
      (s) => getSystemBorderShares(s)
    );
    expect(borders.length).toBeGreaterThan(0);

    // Advancing history records shared co-owners in snapshots without crashing
    const continued = advanceHistory(edited, 100);
    expect(continued.currentYear).toBe(edited.currentYear + 100);
  });

  it('generates deterministic, politics-driven procedural nation emblems and embeds them in SVG', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'EMBLEMS-108',
      historyYears: 2000,
      lifeProbability: 0.85,
    });
    expect(g.empires.length).toBeGreaterThanOrEqual(2);

    // Every generated empire has a procedural emblem
    for (const emp of g.empires) {
      expect(emp.emblem).toBeDefined();
      const sp = g.species.find((s) => s.id === emp.speciesId);
      const svg = buildEmblemSVG(emp, sp, 64);
      expect(svg).toContain('<svg ');
      expect(svg).toContain('clipPath');
      expect(svg).toContain('</svg>');
    }

    // Politics & species archetype drive distinct heraldry
    const militarist = generateNationEmblem(
      {
        id: 'test-mil',
        name: 'Iron Imperium',
        color: '#ef4444',
        government: 'Star Imperium',
        ethics: ['Militarist', 'Authoritarian'],
        doctrine: 'Galactic Conqueror',
      },
      { archetype: 'Avian', traits: ['Resilient'] },
      0
    );
    const technocrat = generateNationEmblem(
      {
        id: 'test-tech',
        name: 'Synth Directorate',
        color: '#38bdf8',
        government: 'Technocracy',
        ethics: ['Materialist', 'Egalitarian'],
        doctrine: 'Ascendant Power',
      },
      { archetype: 'Machine', traits: ['Cybernetic'] },
      0
    );
    expect(militarist).not.toEqual(technocrat);

    // Deterministic for same inputs, distinct on reroll
    const militaristAgain = generateNationEmblem(
      {
        id: 'test-mil',
        name: 'Iron Imperium',
        color: '#ef4444',
        government: 'Star Imperium',
        ethics: ['Militarist', 'Authoritarian'],
        doctrine: 'Galactic Conqueror',
      },
      { archetype: 'Avian', traits: ['Resilient'] },
      0
    );
    expect(militaristAgain).toEqual(militarist);

    const rerolled = generateNationEmblem(
      {
        id: 'test-mil',
        name: 'Iron Imperium',
        color: '#ef4444',
        government: 'Star Imperium',
        ethics: ['Militarist', 'Authoritarian'],
        doctrine: 'Galactic Conqueror',
      },
      { archetype: 'Avian', traits: ['Resilient'] },
      3
    );
    expect(rerolled.variantSeed).toBe(3);

    // Exported SVG includes embedded nation emblems
    const mapSvg = buildGalaxySVG(g, DEFAULT_LAYERS, g.currentYear);
    expect(mapSvg).toContain('svg-emb-');
  });

  it('assigns resource capacities to uninhabitable bodies and requires orbital harvesting stations to extract them', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'HARVEST-303',
      historyYears: 2400,
      lifeProbability: 0.85,
      aggressionFactor: 0.3,
    });

    // History simulation automatically deploys orbital harvesters targeting uninhabitable bodies
    const autoHarvesters = g.systems.flatMap((s) =>
      s.stations.filter(
        (st) =>
          st.targetPlanetId &&
          (st.type === 'MiningHub' || st.type === 'EnergyHarvester') &&
          st.empireId !== null
      )
    );
    expect(autoHarvesters.length).toBeGreaterThan(0);

    // Every uninhabitable planet has non-zero ore & energy deposit capacities,
    // and produces resources ONLY if an orbital harvesting station is orbiting it!
    let checkedUnharvested = 0;
    let checkedHarvested = 0;
    let unharvestedSample: { sysId: string; planetId: string } | null = null;

    for (const s of g.systems) {
      for (const p of s.planets) {
        if (!isUninhabitablePlanet(p)) continue;
        expect(p.economy.capacity.ore).toBeGreaterThan(0);
        expect(p.economy.capacity.energy).toBeGreaterThan(0);
        expect(p.economy.capacity.food).toBe(0);

        const harvesters = getPlanetHarvesters(s, p.id);
        if (harvesters.length === 0) {
          checkedUnharvested++;
          expect(p.economy.production.ore).toBe(0);
          expect(p.economy.production.energy).toBe(0);
          if (!unharvestedSample) {
            unharvestedSample = { sysId: s.id, planetId: p.id };
          }
        } else {
          checkedHarvested++;
          expect(p.economy.production.ore).toBeGreaterThan(0);
          expect(p.economy.production.energy).toBeGreaterThan(0);
          expect(p.economy.production.ore).toBeLessThanOrEqual(p.economy.capacity.ore + 0.02);
          expect(p.economy.production.energy).toBeLessThanOrEqual(p.economy.capacity.energy + 0.02);
        }
      }
    }
    expect(checkedUnharvested).toBeGreaterThan(0);
    expect(checkedHarvested).toBeGreaterThan(0);
    expect(unharvestedSample).not.toBeNull();

    // Building a MiningHub around an unharvested uninhabitable planet immediately turns on extraction!
    const emp = g.empires.find((e) => e.status === 'Active')!;
    const beforeOre = emp.economy?.production.ore ?? 0;

    const withStation = recomputeLiveEconomy({
      ...g,
      systems: g.systems.map((s) =>
        s.id !== unharvestedSample!.sysId
          ? s
          : {
              ...s,
              stations: [
                ...s.stations,
                {
                  id: 'st-test-mining',
                  name: 'Test Mining Hub',
                  type: 'MiningHub' as const,
                  empireId: emp.id,
                  targetPlanetId: unharvestedSample!.planetId,
                  orbitRadiusAU: 2.5,
                  angle: 0.7,
                },
              ],
            }
      ),
    });

    const targetSys = withStation.systems.find((s) => s.id === unharvestedSample!.sysId)!;
    const targetPl = targetSys.planets.find((p) => p.id === unharvestedSample!.planetId)!;
    const updatedEmp = withStation.empires.find((e) => e.id === emp.id)!;

    expect(targetPl.economy.production.ore).toBeGreaterThan(0);
    expect(targetPl.economy.production.energy).toBeGreaterThan(0);
    expect(updatedEmp.economy!.production.ore).toBeGreaterThan(beforeOre);
  });

  it('keeps stars clear of the galactic center with spacious separation, generates cross-hatched shared borders, interior label placements, and mode-aware space selection', () => {
    const base = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'POLISH-2026',
      historyYears: 2000,
      lifeProbability: 0.85,
      aggressionFactor: 0.35,
    });

    // 1. Spacious radius and clear galactic center void
    expect(base.radius).toBeGreaterThanOrEqual(1400);
    for (const sys of base.systems) {
      const dist = Math.hypot(sys.x, sys.y);
      expect(dist).toBeGreaterThanOrEqual(GALACTIC_CORE_CLEARANCE - 2);
    }

    // 2. Create a shared multi-nation system and verify cross-hatched border zone + SVG pattern
    const activeEmpires = base.empires.filter((e) => e.status === 'Active');
    expect(activeEmpires.length).toBeGreaterThanOrEqual(2);
    const empA = activeEmpires[0];
    const empB = activeEmpires[1];
    const targetSys = base.systems.find((s) => s.planets.length >= 2)!;
    const edited = {
      ...base,
      systems: base.systems.map((s) => {
        if (s.id !== targetSys.id) return s;
        const planets = s.planets.map((p, i) =>
          i === 0
            ? { ...p, colonyEmpireId: empA.id, populationBillions: 5 }
            : i === 1
            ? { ...p, colonyEmpireId: empB.id, populationBillions: 4 }
            : p
        );
        const nextSys = { ...s, planets };
        return { ...nextSys, empireId: computePrimarySystemOwner(nextSys, false) };
      }),
    };

    const borders = computeEmpireBorders(
      edited.systems,
      (s) => s.empireId,
      (s) => s.isCapital,
      (s) => getSystemBorderShares(s)
    );

    const sharedBorder = borders.find(
      (b) => b.coEmpireIds && b.coEmpireIds.includes(empA.id) && b.coEmpireIds.includes(empB.id)
    );
    expect(sharedBorder).toBeDefined();
    expect(sharedBorder!.loops.length).toBeGreaterThan(0);

    // Exported SVG includes cross-hatched pattern definition for the shared zone
    const svg = buildGalaxySVG(edited, MAP_MODE_LAYERS.political, edited.currentYear);
    expect(svg).toContain('id="hatch-0"');

    // 3. Single-nation borders compute valid interior label placements inside their contours
    const singleWithLabel = borders.find((b) => !b.coEmpireIds && b.labelPlacement);
    expect(singleWithLabel).toBeDefined();
    const lp = singleWithLabel!.labelPlacement!;
    expect(pointInEvenOddLoops({ x: lp.x, y: lp.y }, singleWithLabel!.loops)).toBe(true);
    expect(lp.inscribedRadius).toBeGreaterThan(10);
    expect(lp.innerWidth).toBeGreaterThan(15);

    // 4. Map-mode-dependent space click resolution
    const sharedPt = { x: targetSys.x, y: targetSys.y };
    const singlePt = { x: lp.x, y: lp.y };

    // Political mode selects empire inside single border, and cycles co-owners on shared cross-hatched zone
    const polSingle = resolveSpaceClickTarget({
      worldPoint: singlePt,
      normZoom: 0.4,
      mapMode: 'political',
      layers: MAP_MODE_LAYERS.political,
      empireBorders: borders,
      quadrants: edited.quadrants,
      superSectors: edited.superSectors,
      sectors: edited.sectors,
      subSectors: edited.subSectors,
      currentSelection: null,
    });
    expect(polSingle).toEqual({ type: 'empire', id: singleWithLabel!.empireId });

    const polShared1 = resolveSpaceClickTarget({
      worldPoint: sharedPt,
      normZoom: 0.4,
      mapMode: 'political',
      layers: MAP_MODE_LAYERS.political,
      empireBorders: borders,
      quadrants: edited.quadrants,
      superSectors: edited.superSectors,
      sectors: edited.sectors,
      subSectors: edited.subSectors,
      currentSelection: null,
    });
    expect(polShared1?.type).toBe('empire');
    expect(sharedBorder!.coEmpireIds).toContain(polShared1!.id);

    const polShared2 = resolveSpaceClickTarget({
      worldPoint: sharedPt,
      normZoom: 0.4,
      mapMode: 'political',
      layers: MAP_MODE_LAYERS.political,
      empireBorders: borders,
      quadrants: edited.quadrants,
      superSectors: edited.superSectors,
      sectors: edited.sectors,
      subSectors: edited.subSectors,
      currentSelection: polShared1,
    });
    expect(polShared2?.type).toBe('empire');
    expect(polShared2!.id).not.toBe(polShared1!.id);
    expect(sharedBorder!.coEmpireIds).toContain(polShared2!.id);

    // Hierarchy mode selects quadrant / sector / sub-sector depending on zoom (never empire!)
    const hierQuad = resolveSpaceClickTarget({
      worldPoint: singlePt,
      normZoom: 0.28,
      mapMode: 'hierarchy',
      layers: MAP_MODE_LAYERS.hierarchy,
      empireBorders: borders,
      quadrants: edited.quadrants,
      superSectors: edited.superSectors,
      sectors: edited.sectors,
      subSectors: edited.subSectors,
      currentSelection: null,
    });
    expect(hierQuad?.type).toBe('quadrant');

    const hierSec = resolveSpaceClickTarget({
      worldPoint: { x: edited.sectors[0].centroid.x, y: edited.sectors[0].centroid.y },
      normZoom: 0.72,
      mapMode: 'hierarchy',
      layers: MAP_MODE_LAYERS.hierarchy,
      empireBorders: borders,
      quadrants: edited.quadrants,
      superSectors: edited.superSectors,
      sectors: edited.sectors,
      subSectors: edited.subSectors,
      currentSelection: null,
    });
    expect(hierSec?.type).toBe('sector');

    const hierSub = resolveSpaceClickTarget({
      worldPoint: { x: edited.subSectors[0].centroid.x, y: edited.subSectors[0].centroid.y },
      normZoom: 1.35,
      mapMode: 'hierarchy',
      layers: MAP_MODE_LAYERS.hierarchy,
      empireBorders: borders,
      quadrants: edited.quadrants,
      superSectors: edited.superSectors,
      sectors: edited.sectors,
      subSectors: edited.subSectors,
      currentSelection: null,
    });
    expect(hierSub?.type).toBe('subSector');

    // Space mode returns null (Galactic Overview) when clicking empty space
    const spaceHit = resolveSpaceClickTarget({
      worldPoint: singlePt,
      normZoom: 0.4,
      mapMode: 'space',
      layers: MAP_MODE_LAYERS.space,
      empireBorders: borders,
      quadrants: edited.quadrants,
      superSectors: edited.superSectors,
      sectors: edited.sectors,
      subSectors: edited.subSectors,
      currentSelection: null,
    });
    expect(spaceHit).toBeNull();
  });

  it('scales hyperlane connectivity smoothly with hyperlaneDensity while preserving 100% reachability', () => {
    const checkConnected = (g: ReturnType<typeof generateGalaxy>) => {
      const adj = new Map<string, string[]>();
      for (const s of g.systems) adj.set(s.id, []);
      for (const l of g.hyperlanes) {
        adj.get(l.from)?.push(l.to);
        adj.get(l.to)?.push(l.from);
      }
      const visited = new Set<string>([g.systems[0].id]);
      const queue = [g.systems[0].id];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const nb of adj.get(cur) ?? []) {
          if (!visited.has(nb)) {
            visited.add(nb);
            queue.push(nb);
          }
        }
      }
      return visited.size === g.systems.length;
    };

    const choke = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'LANES-77',
      historyYears: 200,
      hyperlaneDensity: 0.0,
    });
    const sparse = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'LANES-77',
      historyYears: 200,
      hyperlaneDensity: 0.2,
    });
    const dense = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'LANES-77',
      historyYears: 200,
      hyperlaneDensity: 0.95,
    });

    expect(checkConnected(choke)).toBe(true);
    expect(checkConnected(sparse)).toBe(true);
    expect(checkConnected(dense)).toBe(true);

    // 0.0 density is a pure minimum spanning tree (exact N - 1 chokepoint lanes)
    expect(choke.hyperlanes.length).toBe(choke.systems.length - 1);
    expect(sparse.hyperlanes.length).toBeGreaterThan(choke.hyperlanes.length);
    expect(dense.hyperlanes.length).toBeGreaterThan(sparse.hyperlanes.length * 1.4);
  });

  it('assigns ethics-aligned 6x3 government authorities & sub-types to every civilization', () => {
    // Catalog structure: 6 authorities x 3 sub-types = 18 distinct governments
    const authorities = Object.keys(AUTHORITIES_BY_SUBTYPE);
    expect(authorities).toHaveLength(6);
    for (const auth of authorities) {
      expect(AUTHORITIES_BY_SUBTYPE[auth as keyof typeof AUTHORITIES_BY_SUBTYPE]).toHaveLength(3);
    }
    expect(Object.keys(GOVERNMENT_CATALOG)).toHaveLength(18);

    // Ethics alignment checks across deterministic rolls
    const rng = new PRNG('GOV-ALIGN-TEST');
    for (let i = 0; i < 30; i++) {
      const authGov = assignGovernmentFromEthics(rng, ['Authoritarian', 'Militarist'], {
        archetype: 'Reptilian',
        traits: [],
      });
      expect(authGov.authority).not.toBe('Democratic');

      const egalGov = assignGovernmentFromEthics(rng, ['Egalitarian', 'Xenophile'], {
        archetype: 'Humanoid',
        traits: [],
      });
      expect(egalGov.authority).not.toBe('Dictatorial');
      expect(egalGov.authority).not.toBe('Imperial');
    }

    const machineRolls = Array.from({ length: 12 }, (_, i) =>
      assignGovernmentFromEthics(new PRNG(`MACHINE-${i}`), ['Materialist', 'Authoritarian'], {
        archetype: 'Machine',
        traits: ['Cybernetic'],
      })
    );
    expect(machineRolls.some((g) => g.authority === 'Gestalt' && g.subType === 'Machine Intelligence')).toBe(true);

    const hiveRolls = Array.from({ length: 12 }, (_, i) =>
      assignGovernmentFromEthics(new PRNG(`HIVE-${i}`), ['Militarist', 'Xenophobe'], {
        archetype: 'Insectoid',
        traits: ['Hive-Minded'],
      })
    );
    expect(hiveRolls.some((g) => g.authority === 'Gestalt' && g.subType === 'Neural Hive Mind')).toBe(true);

    // Generated empires carry valid authority + governmentSubType
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'GOVS-333',
      historyYears: 2000,
      lifeProbability: 0.85,
    });
    expect(g.empires.length).toBeGreaterThan(0);
    for (const emp of g.empires) {
      expect(emp.authority).toBeDefined();
      expect(emp.governmentSubType).toBeDefined();
      expect(GOVERNMENT_CATALOG[emp.governmentSubType!].authority).toBe(emp.authority);
    }
  });

  it('simulates -100..+100 bilateral relations with border tension, vassals, federations, and Unions map mode selection', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'DIPLO-UNIONS-2026',
      historyYears: 3000,
      lifeProbability: 0.9,
      aggressionFactor: 0.45,
      consolidationFactor: 0.55,
      powerImbalance: 0.65,
    });

    const active = g.empires.filter((e) => e.status === 'Active');
    expect(active.length).toBeGreaterThanOrEqual(2);

    let checkedRelations = 0;
    let foundBorderTension = false;
    for (const emp of active) {
      for (const rel of Object.values(emp.relations ?? {})) {
        checkedRelations++;
        expect(rel.opinion).toBeGreaterThanOrEqual(-100);
        expect(rel.opinion).toBeLessThanOrEqual(100);
        expect(rel.stance).toBeTruthy();
        if (rel.borderContacts > 0 && rel.factors.borderTension < 0) {
          foundBorderTension = true;
        }
      }
      // Overlord <-> Vassal referential consistency
      if (emp.overlordId) {
        const ov = g.empires.find((e) => e.id === emp.overlordId);
        expect(ov).toBeDefined();
        expect(ov!.vassalIds ?? []).toContain(emp.id);
        expect(emp.subjectType).toBeTruthy();
        expect(emp.loyalty).toBeGreaterThanOrEqual(-100);
        expect(emp.loyalty).toBeLessThanOrEqual(100);
      }
    }
    expect(checkedRelations).toBeGreaterThan(0);
    expect(foundBorderTension).toBe(true);

    // Federation referential consistency
    for (const fed of g.federations) {
      expect(fed.memberEmpireIds.length).toBeGreaterThanOrEqual(2);
      expect(fed.cohesion).toBeGreaterThanOrEqual(0);
      expect(fed.cohesion).toBeLessThanOrEqual(100);
      for (const mid of fed.memberEmpireIds) {
        const mem = g.empires.find((e) => e.id === mid);
        expect(mem?.federationId).toBe(fed.id);
      }
    }

    // Unions map mode space click resolution: fed: -> federation, ov: -> overlord empire
    const empA = active[0];
    const empB = active[1];
    const unionBorders = computeEmpireBorders(
      g.systems,
      (s) => {
        if (!s.empireId) return null;
        if (s.empireId === empA.id) return 'fed:fed-test-1';
        if (s.empireId === empB.id) return `ov:${empB.id}`;
        return `ind:${s.empireId}`;
      },
      (s) => s.isCapital
    );

    const fedBorder = unionBorders.find((b) => b.empireId === 'fed:fed-test-1' && b.labelPlacement);
    const ovBorder = unionBorders.find((b) => b.empireId === `ov:${empB.id}` && b.labelPlacement);
    expect(fedBorder).toBeDefined();
    expect(ovBorder).toBeDefined();

    const fedHit = resolveSpaceClickTarget({
      worldPoint: { x: fedBorder!.labelPlacement!.x, y: fedBorder!.labelPlacement!.y },
      normZoom: 0.4,
      mapMode: 'unions',
      layers: MAP_MODE_LAYERS.unions,
      empireBorders: [],
      unionBorders,
      quadrants: g.quadrants,
      superSectors: g.superSectors,
      sectors: g.sectors,
      subSectors: g.subSectors,
      currentSelection: null,
    });
    expect(fedHit).toEqual({ type: 'federation', id: 'fed-test-1' });

    const ovHit = resolveSpaceClickTarget({
      worldPoint: { x: ovBorder!.labelPlacement!.x, y: ovBorder!.labelPlacement!.y },
      normZoom: 0.4,
      mapMode: 'unions',
      layers: MAP_MODE_LAYERS.unions,
      empireBorders: [],
      unionBorders,
      quadrants: g.quadrants,
      superSectors: g.superSectors,
      sectors: g.sectors,
      subSectors: g.subSectors,
      currentSelection: null,
    });
    expect(ovHit).toEqual({ type: 'empire', id: empB.id });
  });

  it('physicalizes military fleets and trade convoys with real itemized national upkeep and realistic budgets', () => {
    const g = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'FLEETS-UPKEEP-2026',
      historyYears: 2400,
      lifeProbability: 0.85,
      aggressionFactor: 0.45,
    });

    const active = g.empires.filter((e) => e.status === 'Active');
    expect(active.length).toBeGreaterThanOrEqual(2);
    expect(g.fleets.length).toBeGreaterThanOrEqual(active.length);
    expect(g.tradeFleets.length).toBeGreaterThan(0);

    // Every trade convoy maps to a real hyperlane path and incurs fuel + alloy hull upkeep
    const laneSet = new Set<string>();
    for (const l of g.hyperlanes) {
      laneSet.add(`${l.from}|${l.to}`);
      laneSet.add(`${l.to}|${l.from}`);
    }
    for (const tf of g.tradeFleets) {
      expect(tf.freighters).toBeGreaterThanOrEqual(1);
      expect(tf.cargoAmount).toBeGreaterThan(0);
      expect(tf.upkeep.energy).toBeGreaterThan(0);
      expect(tf.upkeep.alloys).toBeGreaterThan(0);
      expect(tf.path.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < tf.path.length - 1; i++) {
        expect(laneSet.has(`${tf.path[i]}|${tf.path[i + 1]}`)).toBe(true);
      }
    }

    // Every active empire owns physical fleets whose sum matches emp.fleetPower and pays real state upkeep
    for (const emp of active) {
      const empFleets = g.fleets.filter((f) => f.empireId === emp.id);
      expect(empFleets.length).toBeGreaterThanOrEqual(1);

      const sumPower = empFleets.reduce((s, f) => s + f.power, 0);
      expect(emp.fleetPower).toBe(sumPower);
      expect(emp.fleetPower).toBeGreaterThan(0);
      // Bounded by real industrial capacity, not runaway inflation: strength per berth, before technology
      const techMult = 1 + Math.max(0, emp.techLevel - 1) * 0.1;
      const berths = Math.max(emp.economy!.navalCapacity!, 40);
      expect(emp.fleetPower / techMult / berths).toBeLessThan(35);

      for (const fl of empFleets) {
        expect(fl.shipCount).toBeGreaterThan(0);
        expect(fl.navalUsage).toBeGreaterThan(0);
        expect(fl.upkeep.alloys).toBeGreaterThan(0);
        expect(fl.upkeep.energy).toBeGreaterThan(0);
        expect(fl.upkeep.munitions).toBeGreaterThan(0);
        expect(fl.route.length).toBeGreaterThanOrEqual(1);
        for (let i = 0; i < fl.route.length - 1; i++) {
          expect(laneSet.has(`${fl.route[i]}|${fl.route[i + 1]}`)).toBe(true);
        }
      }

      const eco = emp.economy!;
      expect(eco).toBeDefined();
      expect(eco.upkeep).toBeDefined();
      expect(eco.navalCapacity).toBeGreaterThan(0);
      expect(eco.navalUsed).toBeGreaterThan(0);
      expect(eco.fleetMaintenanceRatio).toBeGreaterThanOrEqual(0.25);
      expect(eco.fleetMaintenanceRatio).toBeLessThanOrEqual(1);
      expect(eco.fiscalHealth).toBeDefined();

      // Real fleet & administration upkeep must be deducted in national consumption
      expect(eco.upkeep!.fleets.alloys).toBeGreaterThan(0);
      expect(eco.upkeep!.fleets.energy).toBeGreaterThan(0);
      expect(eco.upkeep!.administration.energy).toBeGreaterThan(0);
      expect(eco.upkeep!.total.energy).toBeGreaterThan(0);
      expect(eco.consumption.alloys).toBeGreaterThanOrEqual(eco.upkeep!.fleets.alloys);

      // Verify state upkeep prevents absurd unchecked surpluses across empires
      const grossProd = ALL_RESOURCES.reduce((s, r) => s + eco.production[r], 0);
      const grossCons = ALL_RESOURCES.reduce((s, r) => s + eco.consumption[r], 0);
      if (grossProd > 30) {
        expect(grossCons / grossProd).toBeGreaterThan(0.45);
      }
    }

    const totalGalacticProd = active.reduce(
      (sum, e) => sum + ALL_RESOURCES.reduce((s, r) => s + (e.economy?.production[r] ?? 0), 0),
      0
    );
    const totalGalacticCons = active.reduce(
      (sum, e) => sum + ALL_RESOURCES.reduce((s, r) => s + (e.economy?.consumption[r] ?? 0), 0),
      0
    );
    expect(totalGalacticCons / Math.max(1, totalGalacticProd)).toBeGreaterThan(0.7);

    // Live recompute & advanceHistory both preserve and update physical fleets and convoys
    const recomputed = recomputeLiveEconomy(g);
    expect(recomputed.fleets.length).toBeGreaterThan(0);
    expect(recomputed.tradeFleets.length).toBeGreaterThan(0);

    const continued = advanceHistory(g, 100);
    expect(continued.fleets.length).toBeGreaterThan(0);
    expect(continued.tradeFleets.length).toBeGreaterThan(0);
  });

  it('simulates two mutually-orbiting supermassive black holes for colliding galaxies and one core for normal presets', () => {
    const colliding = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'DUAL-SMBH-42',
      preset: 'colliding',
      historyYears: 400,
    });

    expect(colliding.cores.length).toBe(2);
    const [coreA, coreB] = colliding.cores;
    expect(coreA.isPrimary).toBe(true);
    expect(coreB.isPrimary).toBe(false);
    expect(coreA.galaxyName).toBe(colliding.name);
    expect(coreB.galaxyName.length).toBeGreaterThan(0);
    expect(coreA.massMillionsSolar).toBeGreaterThan(0);
    expect(coreB.massMillionsSolar).toBeGreaterThan(0);

    // The two colliding black holes must remain clearly separated
    const coreDist = Math.hypot(coreA.x - coreB.x, coreA.y - coreB.y, coreA.z - coreB.z);
    expect(coreDist).toBeGreaterThanOrEqual(460);

    // Formation replay frames must record both moving black holes
    expect(colliding.formationFrames.length).toBeGreaterThanOrEqual(2);
    const firstFrame = colliding.formationFrames[0];
    const lastFrame = colliding.formationFrames[colliding.formationFrames.length - 1];
    expect(firstFrame.cores?.length).toBe(2);
    expect(lastFrame.cores?.length).toBe(2);
    const movedA = Math.hypot(
      lastFrame.cores![0].x - firstFrame.cores![0].x,
      lastFrame.cores![0].y - firstFrame.cores![0].y
    );
    const movedB = Math.hypot(
      lastFrame.cores![1].x - firstFrame.cores![1].x,
      lastFrame.cores![1].y - firstFrame.cores![1].y
    );
    expect(movedA).toBeGreaterThan(15);
    expect(movedB).toBeGreaterThan(15);

    // Every star system must respect the exclusion clearance around BOTH black holes
    for (const sys of colliding.systems) {
      for (const c of colliding.cores) {
        const d = Math.hypot(sys.x - c.x, sys.y - c.y);
        expect(d).toBeGreaterThanOrEqual(c.clearanceRadius - 2);
      }
    }

    // Standard spiral galaxy still uses a single centered supermassive black hole
    const spiral = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'SINGLE-SMBH-42',
      preset: 'spiral',
      historyYears: 200,
    });
    expect(spiral.cores.length).toBe(1);
    expect(spiral.cores[0].x).toBe(0);
    expect(spiral.cores[0].y).toBe(0);
    expect(spiral.cores[0].isPrimary).toBe(true);
  });

  it('simulates gravity-driven galactic dust clouds that move across formation frames and export cleanly to SVG', () => {
    const spiral = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'DUST-GRAV-99',
      preset: 'spiral',
      historyYears: 300,
    });

    expect(spiral.dustClouds.length).toBeGreaterThan(500);
    expect(spiral.dustClouds.some((d) => d.kind === 'luminous')).toBe(true);
    expect(spiral.dustClouds.some((d) => d.kind === 'dark')).toBe(true);
    expect(spiral.dustClouds.some((d) => d.kind === 'hii')).toBe(true);
    for (const d of spiral.dustClouds) {
      expect(Number.isFinite(d.x)).toBe(true);
      expect(Number.isFinite(d.y)).toBe(true);
      expect(Number.isFinite(d.angle)).toBe(true);
      expect(Math.hypot(d.x, d.y)).toBeLessThanOrEqual(spiral.radius * 1.06);
    }

    // Verify dust clouds actually moved along gravitational orbits during formation
    const firstDust = spiral.formationFrames[0]?.dustPositions;
    const lastDust = spiral.formationFrames[spiral.formationFrames.length - 1]?.dustPositions;
    expect(firstDust).toBeDefined();
    expect(lastDust).toBeDefined();
    expect(firstDust!.length).toBeGreaterThanOrEqual(300);
    expect(lastDust!.length).toBe(firstDust!.length);
    let totalDisp = 0;
    const count = firstDust!.length / 3;
    for (let i = 0; i < firstDust!.length; i += 3) {
      totalDisp += Math.hypot(lastDust![i] - firstDust![i], lastDust![i + 1] - firstDust![i + 1]);
    }
    expect(totalDisp / count).toBeGreaterThan(80);

    // Colliding galaxies also generate moving dust clouds around both black holes
    const colliding = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG,
      seed: 'DUST-COLLIDE-99',
      preset: 'colliding',
      historyYears: 200,
    });
    expect(colliding.dustClouds.length).toBeGreaterThan(500);
    const svg = buildGalaxySVG(colliding, MAP_MODE_LAYERS.space, colliding.currentYear);
    expect(svg).toContain('id="galactic-dust"');
  });
});
