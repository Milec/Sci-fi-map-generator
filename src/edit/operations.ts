import { LIVING, wildEcology } from '../sim/ecology';
import { underStar } from '../sim/astronomy';
import { trimHouses } from '../sim/dynasties';
import { SPECIALTIES } from '../sim/specialties';
import { rollCharacter } from '../sim/worlds';
import { generateNationEmblem } from '../render/emblem';
import { pointInEvenOddLoops } from '../render/empireBorders';
import { createInitialPlanetEconomy, recomputeLiveEconomy } from '../sim/economy';
import { computePrimarySystemOwner, getSystemEmpires } from '../sim/ownership';
import { generatePlanetName, generateStarName, PRNG } from '../sim/prng';
import { generateStarAndPlanets, SPECTRAL_META } from '../sim/systems';
import type {
  Empire,
  GalaxyData,
  Hyperlane,
  LaneTier,
  MapMarker,
  Planet,
  Party,
  PlanetBiome,
  SpectralClass,
  StarSystem,
  Vec2,
} from '../types/galaxy';
import { setTier } from '../sim/roads';

/**
 * Hand edits to the map. Every function returns a new galaxy, or the same one when there was
 * nothing to change, and leaves it in a state that the simulation can continue from.
 */

export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---- Upkeep after an edit ----

/**
 * Recomputes the economy and repairs what a change of territory leaves behind: a nation without
 * land falls, one that gains its first land rises, and a capital is always inside its nation.
 */
function settle(before: GalaxyData, after: GalaxyData): GalaxyData {
  const held = (g: GalaxyData) => {
    const map = new Map<string, StarSystem[]>();
    for (const s of g.systems) {
      for (const id of getSystemEmpires(s)) map.set(id, [...(map.get(id) ?? []), s]);
    }
    return map;
  };
  const was = held(before);
  const now = held(after);

  const gone = new Set<string>();
  let empires = after.empires.map((e): Empire => {
    const land = now.get(e.id) ?? [];
    if (land.length === 0) {
      if (!was.has(e.id) || e.status === 'Extinct') return e;
      gone.add(e.id);
      return {
        ...e,
        status: 'Extinct',
        collapsedYear: after.currentYear,
        fleetPower: 0,
        overlordId: null,
        subjectType: null,
        vassalIds: [],
        federationId: null,
        rulers: e.rulers?.map((r) => (r.endedYear === null ? { ...r, endedYear: after.currentYear, exit: 'Fell with the state' } : r)),
      };
    }
    const revived: Empire =
      e.status === 'Extinct' ? { ...e, status: 'Active', collapsedYear: null, fleetPower: Math.max(100, e.fleetPower) } : e;
    if (land.some((s) => s.id === e.capitalSystemId)) return revived;
    const people = (s: StarSystem) =>
      s.planets.reduce((n, p) => n + (p.colonyEmpireId === e.id ? p.populationBillions : 0), 0) + (s.empireId === e.id ? 0.1 : 0);
    const capital = land.reduce((a, b) => (people(b) > people(a) ? b : a));
    return { ...revived, capitalSystemId: capital.id };
  });
  if (gone.size) {
    empires = empires.map((e) => ({
      ...e,
      overlordId: e.overlordId && gone.has(e.overlordId) ? null : e.overlordId,
      subjectType: e.overlordId && gone.has(e.overlordId) ? null : e.subjectType,
      vassalIds: e.vassalIds?.filter((id) => !gone.has(id)),
      allies: e.allies.filter((id) => !gone.has(id)),
      rivals: e.rivals.filter((id) => !gone.has(id)),
    }));
  }
  const { federations, empires: members } = trimFederations(after.federations, empires, gone);

  const capitals = new Set(members.filter((e) => e.status !== 'Extinct' && now.has(e.id)).map((e) => e.capitalSystemId));
  return recomputeLiveEconomy({
    ...after,
    empires: members,
    houses: gone.size ? trimHouses(after.houses, members, after.currentYear) : after.houses,
    federations,
    wars: after.wars?.map((w) =>
      w.endYear === null && (gone.has(w.aggressorId) || gone.has(w.defenderId))
        ? {
            ...w,
            endYear: after.currentYear,
            result: gone.has(w.defenderId) ? 'Aggressor victory' : 'Defender victory',
            terms: 'One side no longer exists',
          }
        : w
    ),
    systems: after.systems.map((s) => (s.isCapital === capitals.has(s.id) ? s : { ...s, isCapital: capitals.has(s.id) })),
  });
}

/** Removes nations from their federations, and dissolves any left with a single member. */
function trimFederations(federations: GalaxyData['federations'], empires: Empire[], gone: Set<string>) {
  if (!gone.size) return { federations, empires };
  const kept = federations
    .map((f) => {
      const memberEmpireIds = f.memberEmpireIds.filter((id) => !gone.has(id));
      return { ...f, memberEmpireIds, leaderEmpireId: gone.has(f.leaderEmpireId) ? memberEmpireIds[0] : f.leaderEmpireId };
    })
    .filter((f) => f.memberEmpireIds.length >= 2);
  const ids = new Set(kept.map((f) => f.id));
  return {
    federations: kept,
    empires: empires.map((e) => (e.federationId && !ids.has(e.federationId) ? { ...e, federationId: null } : e)),
  };
}

// ---- Territory ----

/** Locks protect a star, and all the land of a locked nation, from being handed to someone else. */
export function isProtected(g: GalaxyData, sys: StarSystem, painterId: string | null = null): boolean {
  if (sys.locked) return true;
  return getSystemEmpires(sys).some((id) => id !== painterId && g.empires.find((e) => e.id === id)?.locked);
}

export function paintSystems(g: GalaxyData, ids: Iterable<string>, empireId: string | null): GalaxyData {
  const wanted = new Set(ids);
  let changed = false;
  const systems = g.systems.map((s) => {
    if (!wanted.has(s.id) || isProtected(g, s, empireId)) return s;
    const holders = getSystemEmpires(s);
    if (empireId ? holders.length === 1 && holders[0] === empireId : holders.length === 0) return s;
    changed = true;
    const home = s.planets.find((p) => p.habitability >= 45);
    return {
      ...s,
      empireId,
      discoveredYear: s.discoveredYear ?? (empireId ? g.currentYear : null),
      stations: s.stations.map((st) => ({ ...st, empireId })),
      planets: s.planets.map((p) =>
        p.colonyEmpireId || (empireId && p === home && p.populationBillions === 0)
          ? { ...p, colonyEmpireId: empireId, populationBillions: empireId ? Math.max(0.5, p.populationBillions) : p.populationBillions }
          : p
      ),
    };
  });
  return changed ? settle(g, { ...g, systems }) : g;
}

// ---- Stars ----

function regionAt(g: GalaxyData, at: Vec2) {
  const inside = g.subSectors.find((s) => pointInEvenOddLoops(at, [s.polygon]));
  const near = (s: { centroid: Vec2 }) => Math.hypot(s.centroid.x - at.x, s.centroid.y - at.y);
  return inside ?? g.subSectors.reduce((a, b) => (near(b) < near(a) ? b : a));
}

/** Keeps stars inside the disc that borders and regions are drawn for. */
function insideGalaxy(g: GalaxyData, at: Vec2): Vec2 {
  const k = Math.min(1, (g.radius * 1.02) / Math.max(1, Math.hypot(at.x, at.y)));
  return { x: Math.round(at.x * k * 10) / 10, y: Math.round(at.y * k * 10) / 10 };
}

function placeInRegion(g: GalaxyData, systemId: string, subSectorId: string | null) {
  return g.subSectors.map((sub) => {
    const has = sub.systemIds.includes(systemId);
    if (has === (sub.id === subSectorId)) return sub;
    return { ...sub, systemIds: has ? sub.systemIds.filter((id) => id !== systemId) : [...sub.systemIds, systemId] };
  });
}

const regionIds = (r: GalaxyData['subSectors'][number]) => ({
  quadrantId: r.quadrantId,
  superSectorId: r.superSectorId,
  sectorId: r.sectorId,
  subSectorId: r.id,
});

export function addSystem(g: GalaxyData, id: string, point: Vec2): GalaxyData {
  const rng = new PRNG(id);
  const at = insideGalaxy(g, point);
  const region = regionAt(g, at);
  const name = generateStarName(rng, new Set(g.systems.map((s) => s.name)));
  const { spectralClass, planets } = generateStarAndPlanets(rng, id, name);
  const nearest = [...g.systems]
    .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))
    .slice(0, 2);
  const system: StarSystem = {
    id, name, ...at, z: nearest[0]?.z ?? 0, vx: 0, vy: 0, vz: 0,
    spectralClass,
    luminosity: SPECTRAL_META[spectralClass].luminositySolar,
    radius: SPECTRAL_META[spectralClass].radius,
    ...regionIds(region),
    planets,
    stations: [],
    empireId: null,
    isCapital: false,
    discoveredYear: null,
    lore: '',
  };
  return recomputeLiveEconomy({
    ...g,
    systems: [...g.systems, system],
    subSectors: placeInRegion(g, id, region.id),
    hyperlanes: [
      ...g.hyperlanes,
      ...nearest.map((n, i) => ({ id: `lane-${id}-${i}`, from: id, to: n.id, isMajor: n.sectorId !== region.sectorId })),
    ],
  });
}

export function moveSystem(g: GalaxyData, id: string, point: Vec2): GalaxyData {
  const old = g.systems.find((s) => s.id === id);
  if (!old) return g;
  const at = insideGalaxy(g, point);
  if (at.x === old.x && at.y === old.y) return g;
  const region = regionAt(g, at);
  const systems = g.systems.map((s) => (s.id === id ? { ...s, ...at, ...regionIds(region) } : s));
  const sectorOf = new Map(systems.map((s) => [s.id, s.sectorId]));
  return {
    ...g,
    systems,
    subSectors: placeInRegion(g, id, region.id),
    hyperlanes: g.hyperlanes.map((l) =>
      l.from === id || l.to === id ? { ...l, isMajor: sectorOf.get(l.from) !== sectorOf.get(l.to) } : l
    ),
    markers: g.markers?.map((m) => (m.systemId === id ? { ...m, ...at } : m)),
  };
}

export function setLaneClass(g: GalaxyData, laneId: string, tier: LaneTier): GalaxyData {
  return {
    ...g,
    hyperlanes: g.hyperlanes.map((l) => {
      if (l.id !== laneId) return l;
      const lane = { ...l };
      setTier(lane, tier, g.currentYear);
      return lane;
    }),
  };
}

/** Lanes that rejoin the parts a deleted star used to hold together. */
function bridgesAround(g: GalaxyData, id: string, lanes: Hyperlane[]): Hyperlane[] {
  const ends = g.hyperlanes.filter((l) => l.from === id || l.to === id).map((l) => (l.from === id ? l.to : l.from));
  const near = g.systems.filter((s) => s.id !== id && ends.includes(s.id));
  if (near.length < 2) return [];
  const next = new Map<string, string[]>();
  const link = (a: string, b: string) => next.set(a, [...(next.get(a) ?? []), b]);
  for (const l of lanes) {
    link(l.from, l.to);
    link(l.to, l.from);
  }
  const reach = (from: string) => {
    const seen = new Set([from]);
    for (const at of seen) for (const n of next.get(at) ?? []) seen.add(n);
    return seen;
  };
  const added: Hyperlane[] = [];
  for (;;) {
    const joined = reach(near[0].id);
    const a = near.filter((s) => joined.has(s.id));
    const b = near.filter((s) => !joined.has(s.id));
    if (!b.length) return added;
    let best = { from: a[0], to: b[0], d: Infinity };
    for (const from of a) {
      for (const to of b) {
        const d = Math.hypot(from.x - to.x, from.y - to.y);
        if (d < best.d) best = { from, to, d };
      }
    }
    added.push({ id: `lane-${id}-join-${added.length}`, from: best.from.id, to: best.to.id, isMajor: best.from.sectorId !== best.to.sectorId });
    link(best.from.id, best.to.id);
    link(best.to.id, best.from.id);
  }
}

/** Sends the players back to the last star they saw before the one that is gone. */
function partyWithout(party: Party | undefined, id: string): Party | undefined {
  if (!party) return undefined;
  const journey = party.journey.filter((s) => s !== id);
  if (!journey.length) return undefined;
  return { ...party, journey, charted: party.charted.filter((s) => s !== id), systemId: party.systemId === id ? journey[journey.length - 1] : party.systemId };
}

export function deleteSystem(g: GalaxyData, id: string): GalaxyData {
  const sys = g.systems.find((s) => s.id === id);
  if (!sys || g.systems.length <= 2 || isProtected(g, sys)) return g;
  const lanes = g.hyperlanes.filter((l) => l.from !== id && l.to !== id);
  const forget = <T extends { systemId?: string }>(e: T): T => (e.systemId === id ? { ...e, systemId: undefined } : e);
  return settle(g, {
    ...g,
    systems: g.systems.filter((s) => s.id !== id),
    subSectors: placeInRegion(g, id, null),
    party: partyWithout(g.party, id),
    hyperlanes: [...lanes, ...bridgesAround(g, id, lanes)],
    majorRoutes: g.majorRoutes?.map((r) => (r.systemIds.includes(id) ? { ...r, systemIds: r.systemIds.filter((s) => s !== id) } : r)),
    fleets: g.fleets
      .filter((f) => f.systemId !== id)
      .map((f) => (f.route.includes(id) || f.targetSystemId === id ? { ...f, targetSystemId: f.systemId, route: [f.systemId], status: 'Docked' } : f)),
    dealings: g.dealings?.map((d) => (d.disputes.some((x) => x.systemId === id) ? { ...d, disputes: d.disputes.filter((x) => x.systemId !== id) } : d)),
    plots: g.plots?.filter((p) => p.systemId !== id),
    companies: g.companies?.map((c) => ({ ...c, offices: c.offices.filter((x) => x !== id) })).flatMap((c) => (c.seatId !== id ? [c] : c.offices.length ? [{ ...c, seatId: c.offices[0] }] : c.until !== undefined ? [c] : [])),
    communities: g.communities?.filter((c) => c.systemId !== id),
    // The economy rebuilds trade from the lanes that are left
    tradeRoutes: [],
    tradeFleets: [],
    events: g.events.map(forget),
    deepTime: g.deepTime && {
      ...g.deepTime,
      events: g.deepTime.events.map(forget),
      precursor: { ...g.deepTime.precursor, ruinSystemIds: g.deepTime.precursor.ruinSystemIds.filter((r) => r !== id) },
    },
    wilds: g.wilds?.map((w) => (w.systemIds.includes(id) ? { ...w, systemIds: w.systemIds.filter((s) => s !== id) } : w)),
    crises: g.crises?.map((c) => (c.systemIds.includes(id) ? { ...c, systemIds: c.systemIds.filter((s) => s !== id) } : c)),
    markers: g.markers?.map((m) => (m.systemId === id ? { ...m, systemId: null } : m)),
  });
}

export function changeStar(g: GalaxyData, id: string, spectralClass: SpectralClass): GalaxyData {
  const meta = SPECTRAL_META[spectralClass];
  // Another star has another mass, so every year around it changes length
  const planets = g.systems.find((s) => s.id === id)?.planets.map((p) => underStar(p, spectralClass)) ?? [];
  return patchSystem(g, id, { spectralClass, luminosity: meta.luminositySolar, radius: meta.radius, planets });
}

export function patchSystem(g: GalaxyData, id: string, patch: Partial<StarSystem>): GalaxyData {
  return { ...g, systems: g.systems.map((s) => (s.id === id ? { ...s, ...patch } : s)) };
}

// ---- Worlds ----

type WorldProfile = Pick<Planet, 'temperatureK' | 'gravityG' | 'atmosphere' | 'hydrospherePct' | 'habitability' | 'size'>;

const profile = (
  temperatureK: number, gravityG: number, atmosphere: Planet['atmosphere'], hydrospherePct: number, habitability: number, size = 16
): WorldProfile => ({ temperatureK, gravityG, atmosphere, hydrospherePct, habitability, size });

/** Typical conditions for each kind of world, used when one is made or changed by hand. */
export const WORLD_PROFILES: Record<PlanetBiome, WorldProfile> = {
  Desert: profile(325, 0.95, 'Breathable', 9, 62),
  Arid: profile(318, 0.98, 'Breathable', 24, 66),
  Savanna: profile(312, 1, 'Breathable', 38, 72),
  Ocean: profile(288, 1.05, 'Breathable', 92, 80),
  Continental: profile(287, 1, 'Breathable', 62, 84),
  Tropical: profile(300, 1, 'Breathable', 70, 78),
  Arctic: profile(215, 0.95, 'Breathable', 66, 58),
  Alpine: profile(245, 1.2, 'Breathable', 40, 64, 19),
  Tundra: profile(248, 0.95, 'Breathable', 36, 66),
  Gaia: profile(288, 1, 'Breathable', 68, 100),
  Tomb: profile(290, 1, 'Toxic', 30, 20),
  Relic: profile(290, 1, 'Breathable', 40, 80),
  Ecumenopolis: profile(292, 1, 'Breathable', 20, 100, 18),
  Molten: profile(700, 0.8, 'Trace', 0, 0, 12),
  Toxic: profile(470, 1, 'Toxic', 0, 0),
  Barren: profile(360, 0.4, 'None', 0, 0, 10),
  BarrenCold: profile(120, 0.4, 'None', 0, 0, 10),
  Frozen: profile(110, 0.7, 'Trace', 75, 0, 12),
  GasGiant: profile(130, 2.4, 'HydrogenHelium', 0, 0, 31),
  IceGiant: profile(75, 1.9, 'HydrogenHelium', 0, 0, 28),
  Shattered: profile(200, 0.3, 'None', 0, 0, 9),
};

const withBiome = (p: Planet, biome: PlanetBiome): Planet => {
  const next: Planet = { ...p, biome, ...WORLD_PROFILES[biome], ecology: undefined };
  if (LIVING.has(biome)) next.ecology = wildEcology(next);
  return { ...next, economy: createInitialPlanetEconomy(next) };
};

function editPlanets(g: GalaxyData, systemId: string, change: (s: StarSystem) => StarSystem): GalaxyData {
  const systems = g.systems.map((s) => {
    if (s.id !== systemId) return s;
    const next = change(s);
    return { ...next, empireId: computePrimarySystemOwner(next, true) };
  });
  return settle(g, { ...g, systems });
}

export function addPlanet(g: GalaxyData, systemId: string, planetId: string, biome: PlanetBiome): GalaxyData {
  return editPlanets(g, systemId, (s) => {
    const rng = new PRNG(planetId);
    const orbitIndex = Math.max(-1, ...s.planets.map((p) => p.orbitIndex)) + 1;
    const outer = Math.max(0, ...s.planets.map((p) => p.orbitRadiusAU));
    let n = s.planets.length;
    while (s.planets.some((p) => p.name === generatePlanetName(s.name, n))) n++;
    const blank = {
      id: planetId, systemId, name: generatePlanetName(s.name, n), orbitIndex,
      orbitRadiusAU: Number((outer ? outer * 1.6 : 0.6).toFixed(2)),
      angle: rng.range(0, Math.PI * 2),
      minerals: rng.int(3, 8), energy: rng.int(3, 8), research: rng.int(2, 8),
      biosphere: 'None', techAge: 'None', nativeSpeciesId: null, colonyEmpireId: null,
      populationBillions: 0, isHomeworld: false, hasRings: false, moons: [], notes: '',
    } as unknown as Planet;
    const made = withBiome(blank, biome);
    return { ...s, planets: [...s.planets, { ...made, character: rollCharacter(made, planetId) }] };
  });
}

export function updatePlanet(
  g: GalaxyData, systemId: string, planetId: string,
  patch: Partial<Pick<Planet, 'biome' | 'size' | 'populationBillions' | 'hasRings' | 'anomaly' | 'character' | 'specialty' | 'motion' | 'ecology'>>
): GalaxyData {
  return editPlanets(g, systemId, (s) => ({
    ...s,
    planets: s.planets.map((p) => {
      if (p.id !== planetId) return p;
      const base = patch.biome && patch.biome !== p.biome ? withBiome(p, patch.biome) : p;
      const next = { ...base, ...patch };
      if (next.specialty && !SPECIALTIES[next.specialty.kind].on.includes(next.biome)) next.specialty = undefined;
      return patch.size ? { ...next, economy: createInitialPlanetEconomy(next) } : next;
    }),
  }));
}

export function deletePlanet(g: GalaxyData, systemId: string, planetId: string): GalaxyData {
  return editPlanets(g, systemId, (s) => ({
    ...s,
    planets: s.planets.filter((p) => p.id !== planetId),
    stations: s.stations.filter((st) => st.targetPlanetId !== planetId),
  }));
}

// ---- Nations ----

const NATION_COLORS = ['#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];

/** A nation with no land yet. The first star painted for it becomes its capital. */
export function createNation(g: GalaxyData, id: string): GalaxyData {
  const species = g.species[0] ?? null;
  const base: Empire = {
    id,
    name: `New Star Republic ${g.empires.length + 1}`,
    color: NATION_COLORS[g.empires.length % NATION_COLORS.length],
    speciesId: species?.id ?? 'custom',
    capitalSystemId: '',
    government: 'Constitutional Republic',
    authority: 'Democratic',
    governmentSubType: 'Constitutional Republic',
    ethics: ['Materialist', 'Egalitarian'],
    foundedYear: g.currentYear,
    collapsedYear: null,
    status: 'Active',
    doctrine: 'Regional Power',
    ambition: 1.1,
    techLevel: Math.max(1, Math.round(g.empires.reduce((n, e) => n + e.techLevel, 0) / Math.max(1, g.empires.length))),
    fleetPower: 500,
    allies: [],
    rivals: [],
    relations: {},
    overlordId: null,
    vassalIds: [],
    subjectType: null,
    federationId: null,
    lore: 'Created in the Map Editor.',
  };
  return { ...g, empires: [...g.empires, { ...base, emblem: generateNationEmblem(base, species, 0) }] };
}

export function patchNation(g: GalaxyData, id: string, patch: Partial<Empire>): GalaxyData {
  return { ...g, empires: g.empires.map((e) => (e.id === id ? { ...e, ...patch } : e)) };
}

/** Names a division, its officeholder, or both. An empty name brings back the generated one. */
export function nameOffice(g: GalaxyData, id: string, patch: { name?: string; holder?: string }): GalaxyData {
  const next = { ...g.offices?.[id], ...patch };
  const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v?.trim()));
  const { [id]: _old, ...others } = g.offices ?? {};
  return { ...g, offices: Object.keys(kept).length > 0 ? { ...others, [id]: kept } : others };
}

/** Removes a nation from the present and the past. Its worlds become unclaimed. */
export function deleteNation(g: GalaxyData, id: string): GalaxyData {
  const nation = g.empires.find((e) => e.id === id);
  if (!nation || nation.locked) return g;
  const not = (x: string) => x !== id;
  const without = <T,>(r?: Record<string, T>) => (r && id in r ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== id)) : r);
  const { federations, empires } = trimFederations(g.federations, g.empires.filter((e) => e.id !== id), new Set([id]));
  const wars = g.wars?.filter((w) => w.aggressorId !== id && w.defenderId !== id);
  const warIds = new Set(wars?.map((w) => w.id));
  const disown = <T extends { empireId: string | null }>(x: T): T => (x.empireId === id ? { ...x, empireId: null } : x);
  const next: GalaxyData = {
    ...g,
    federations,
    houses: trimHouses(g.houses, empires, g.currentYear),
    empires: empires.map((e) => ({
      ...e,
      allies: e.allies.filter(not),
      rivals: e.rivals.filter(not),
      vassalIds: e.vassalIds?.filter(not),
      overlordId: e.overlordId === id ? null : e.overlordId,
      subjectType: e.overlordId === id ? null : e.subjectType,
      relations: without(e.relations),
    })),
    systems: g.systems.map((s) => {
      if (!getSystemEmpires(s).includes(id)) return s;
      const cleared = {
        ...s,
        stations: s.stations.map(disown),
        planets: s.planets.map((p) => (p.colonyEmpireId === id ? { ...p, colonyEmpireId: null } : p)),
      };
      return { ...cleared, empireId: computePrimarySystemOwner({ ...cleared, empireId: null }, false) };
    }),
    fleets: g.fleets.filter((f) => f.empireId !== id),
    dealings: g.dealings?.filter((d) => !d.sides.includes(id)).map((d) => ({ ...d, pacts: d.pacts.filter((p) => p.against !== id) })),
    plots: g.plots?.filter((p) => p.by !== id && p.against !== id),
    bands: g.bands?.map((b) => (b.patronId === id ? { ...b, patronId: undefined, plotId: undefined } : b)),
    communities: g.communities?.filter((c) => c.from !== id),
    tradeRoutes: g.tradeRoutes.filter((t) => t.fromEmpireId !== id && t.toEmpireId !== id),
    tradeFleets: [],
    wars: wars?.map((w) => ({ ...w, aggressorAllyIds: w.aggressorAllyIds.filter(not), defenderAllyIds: w.defenderAllyIds.filter(not) })),
    events: g.events.map((e) => {
      const stale = e.warId && g.wars && !warIds.has(e.warId);
      if (e.empireId !== id && e.secondaryEmpireId !== id && !stale) return e;
      return {
        ...e,
        empireId: e.empireId === id ? undefined : e.empireId,
        secondaryEmpireId: e.secondaryEmpireId === id ? undefined : e.secondaryEmpireId,
        battle: e.empireId === id || e.battle?.attackerId === id ? undefined : e.battle,
        warId: stale ? undefined : e.warId,
      };
    }),
    crises: g.crises?.map((c) => (c.empireId === id ? { ...c, empireId: undefined, endYear: c.endYear ?? g.currentYear } : c)),
    snapshots: g.snapshots.map((s) => ({
      ...s,
      systemOwners: Object.fromEntries(Object.entries(s.systemOwners).map(([k, v]) => [k, v === id ? null : v])),
      systemCoOwners:
        s.systemCoOwners &&
        Object.fromEntries(
          Object.entries(s.systemCoOwners).map(([k, v]) => [k, v.filter(not)] as const).filter(([, v]) => v.length > 1)
        ),
      empireStatus: without(s.empireStatus)!,
      empireCapitals: without(s.empireCapitals)!,
      empireFederations: without(s.empireFederations),
      empireOverlords: s.empireOverlords && Object.fromEntries(Object.entries(without(s.empireOverlords)!).map(([k, v]) => [k, v === id ? null : v])),
      empirePopulations: without(s.empirePopulations),
      federations: s.federations
        ?.map((f) => {
          const memberEmpireIds = f.memberEmpireIds.filter(not);
          return { ...f, memberEmpireIds, leaderEmpireId: f.leaderEmpireId === id ? memberEmpireIds[0] : f.leaderEmpireId };
        })
        .filter((f) => f.memberEmpireIds.length > 1),
      fleets: s.fleets?.filter((f) => f.empireId !== id),
      tradeRoutes: s.tradeRoutes?.filter((t) => t.fromEmpireId !== id && t.toEmpireId !== id),
    })),
  };
  return settle(next, next);
}

// ---- Markers ----

export function addMarker(g: GalaxyData, marker: MapMarker): GalaxyData {
  return { ...g, markers: [...(g.markers ?? []), marker] };
}

export function patchMarker(g: GalaxyData, id: string, patch: Partial<MapMarker>): GalaxyData {
  return { ...g, markers: g.markers?.map((m) => (m.id === id ? { ...m, ...patch } : m)) };
}

export function deleteMarker(g: GalaxyData, id: string): GalaxyData {
  return { ...g, markers: g.markers?.filter((m) => m.id !== id) };
}
