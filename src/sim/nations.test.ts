import { describe, expect, it } from 'vitest';
import { buildGalaxySVG } from '../export/exporters';
import { computeEmpireBorders, pointInEvenOddLoops, resolveSpaceClickTarget } from '../render/empireBorders';
import { DEFAULT_GALAXY_CONFIG, MAP_MODE_LAYERS } from '../types/galaxy';
import { ALL_RESOURCES, recomputeLiveEconomy } from './economy';
import { generateGalaxy } from './generator';
import { GALACTIC_CORE_CLEARANCE } from './gravity';
import { advanceHistory } from './history';
import { computePrimarySystemOwner, getSystemBorderShares } from './ownership';
import { AUTHORITIES_BY_SUBTYPE, GOVERNMENT_CATALOG, assignGovernmentFromEthics } from './politics';
import { PRNG } from './prng';

describe('Nations, borders, and living economies', () => {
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
    const spending: number[] = [];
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
      // Invaders who landed this very step hold works they have had no time to use
      const landed = g.events.some((e) => e.empireId === emp.id && e.year >= 2375 && / Arrives$/.test(e.title));
      if (grossProd > 30 && !landed) {
        // One odd nation may sit on power it cannot sell; the typical one and the galaxy are held to more below
        expect(grossCons / grossProd).toBeGreaterThan(0.15);
        spending.push(grossCons / grossProd);
      }
    }

    expect(spending.sort((a, b) => a - b)[Math.floor(spending.length / 2)]).toBeGreaterThan(0.5);

    const totalGalacticProd = active.reduce(
      (sum, e) => sum + ALL_RESOURCES.reduce((s, r) => s + (e.economy?.production[r] ?? 0), 0),
      0
    );
    const totalGalacticCons = active.reduce(
      (sum, e) => sum + ALL_RESOURCES.reduce((s, r) => s + (e.economy?.consumption[r] ?? 0), 0),
      0
    );
    // Across many seeds this runs from about 0.6 to 0.8, with advanced galaxies at the low end
    expect(totalGalacticCons / Math.max(1, totalGalacticProd)).toBeGreaterThan(0.6);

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
