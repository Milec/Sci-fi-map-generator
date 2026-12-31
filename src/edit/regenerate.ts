import { lineage } from '../sim/language';
import { tongueName } from '../sim/tongue';
import { trimHouses } from '../sim/dynasties';
import { createInitialPlanetEconomy, recomputeLiveEconomy } from '../sim/economy';
import { getSnapshotForYear } from '../sim/generator';
import { simulateHistory } from '../sim/history';
import { withoutInterventions } from '../sim/interventions';
import type { OnProgress } from '../sim/progress';
import { getSystemEmpires } from '../sim/ownership';
import { PRNG } from '../sim/prng';
import { featuresFor, wildCharacter } from '../sim/worlds';
import { generateStarAndPlanets, SPECTRAL_META } from '../sim/systems';
import type { GalaxyData, HistorySnapshot, Hyperlane, NameSource, Planet, StarSystem } from '../types/galaxy';
import { WORLD_PROFILES } from './operations';

/** Too little free space leaves no room for new nations to appear. */
const MIN_FREE_SYSTEMS = 12;

/** The world as it was before anyone lived there. */
function untouched(p: Planet): Planet {
  const { demographics: _d, society: _s, faithId: _f, settledYear: _y, specialty: _w, speech: _l, ecology: _e, climate: _c, character, ...rest } = p;
  // Cities and dead worlds are the marks of a history that no longer happened
  const biome = p.biome === 'Ecumenopolis' || p.biome === 'Tomb' ? 'Continental' : p.biome;
  const world: Planet = {
    ...rest,
    ...(biome !== p.biome && { biome, ...WORLD_PROFILES[biome], size: p.size }),
    biosphere: 'None', techAge: 'None', nativeSpeciesId: null, colonyEmpireId: null,
    populationBillions: 0, isHomeworld: false,
    moons: p.moons.map((m) => ({ ...m, hasBase: false, use: undefined, useSince: undefined, useName: undefined })),
    ...(character && { character: featuresFor(wildCharacter(character), biome) }),
  };
  return { ...world, economy: createInitialPlanetEconomy(world) };
}

/** Names outlast the history that made them, so each keeps a copy of its language. */
function keepSource(g: GalaxyData, from: NameSource | undefined): NameSource | undefined {
  if (typeof from !== 'string') return from;
  const l = g.languages?.find((x) => x.id === from), tongue = l?.tongue ?? g.species.find((s) => s.id === from)?.tongue;
  return tongue && { name: l?.name ?? tongueName(tongue), tongue };
}

function emptied(g: GalaxyData, s: StarSystem, newWorlds: boolean, seed: string): StarSystem {
  const bare = { ...s, nameIn: keepSource(g, s.nameIn), formerNames: undefined, stations: [], empireId: null, isCapital: false, discoveredYear: null };
  if (!newWorlds || s.locked) return { ...bare, planets: s.planets.map(untouched) };
  const { spectralClass, planets } = generateStarAndPlanets(new PRNG(`${seed}:${s.id}`), s.id, s.name);
  const meta = SPECTRAL_META[spectralClass];
  return { ...bare, spectralClass, luminosity: meta.luminositySolar, radius: meta.radius, planets };
}

/** The locked nations and everything that belongs to them, renamed so no id meets a new one. */
function keepNations(g: GalaxyData) {
  const empires = g.empires.filter((e) => e.locked && !e.crisisId);
  const ids = new Set(empires.map((e) => e.id));
  const systems = g.systems.filter((s) => getSystemEmpires(s).some((id) => ids.has(id)));
  const mine = (id?: string | null) => !!id && ids.has(id);

  const land = systems.map((s): StarSystem => ({
    ...s,
    nameIn: keepSource(g, s.nameIn),
    formerNames: s.formerNames?.map((f) => ({ ...f, nameIn: keepSource(g, f.nameIn) })),
    empireId: mine(s.empireId) ? s.empireId : getSystemEmpires(s).find((id) => ids.has(id))!,
    stations: s.stations.filter((st) => mine(st.empireId)),
    planets: s.planets.map((p) => (p.colonyEmpireId && !mine(p.colonyEmpireId) ? untouched(p) : p)),
  }));

  const speciesIds = new Set(empires.map((e) => e.speciesId));
  const faithIds = new Set(empires.map((e) => e.stateFaithId));
  for (const p of land.flatMap((s) => s.planets)) {
    if (p.nativeSpeciesId) speciesIds.add(p.nativeSpeciesId);
    Object.keys(p.demographics ?? {}).forEach((id) => speciesIds.add(id));
    if (p.faithId) faithIds.add(p.faithId);
  }
  const events = g.events
    .filter((e) => mine(e.empireId) && (!e.secondaryEmpireId || mine(e.secondaryEmpireId)))
    .map((e) => ({ ...e, warId: undefined }));

  // Every language still spoken in the kept nations, with all its ancestors
  const tongues = new Set<string>();
  for (const id of [...land.flatMap((s) => s.planets.flatMap((p) => (p.speech ? [p.speech.id] : []))), ...empires.flatMap((e) => (e.speech ? [e.speech.id] : []))]) {
    const l = g.languages?.find((x) => x.id === id);
    if (l) for (const x of lineage(l, g.languages!)) tongues.add(x.id);
  }

  const sourced = <T extends { nameIn?: NameSource; familyIn?: NameSource }>(x: T): T => ({ ...x, nameIn: keepSource(g, x.nameIn), familyIn: keepSource(g, x.familyIn) });
  const bundle = {
    empires: empires.map((e) => ({
      ...e,
      rulers: e.rulers?.map(sourced),
      allies: e.allies.filter(mine),
      rivals: e.rivals.filter(mine),
      vassalIds: e.vassalIds?.filter(mine),
      overlordId: mine(e.overlordId) ? e.overlordId : null,
      subjectType: mine(e.overlordId) ? e.subjectType : null,
      relations: Object.fromEntries(Object.entries(e.relations ?? {}).filter(([id]) => ids.has(id))),
      federationId: null,
    })),
    species: g.species.filter((s) => speciesIds.has(s.id)).map((s) => ({ ...s, parentSpeciesId: s.parentSpeciesId && speciesIds.has(s.parentSpeciesId) ? s.parentSpeciesId : undefined })),
    faiths: (g.faiths ?? []).filter((f) => faithIds.has(f.id)).map((f) => ({ ...f, doctrine: f.doctrine && { ...f.doctrine, nameIn: keepSource(g, f.doctrine.nameIn) } })),
    figures: (g.figures ?? []).filter((f) => ids.has(f.empireId) && speciesIds.has(f.speciesId)).map(sourced),
    houses: (trimHouses(g.houses, empires, g.currentYear) ?? []).map((h) => ({ ...h, nameIn: keepSource(g, h.nameIn), people: h.people.map(sourced) })),
    crops: (g.crops ?? []).filter((c) => land.some((s) => s.planets.some((p) => p.ecology?.crop === c.id))),
    languages: (g.languages ?? []).filter((l) => tongues.has(l.id)),
    land,
    events,
    /** Year by year, which of these nations held what */
    snapshots: g.snapshots.map((s) => ({
      year: s.year,
      owners: Object.fromEntries(Object.entries(s.systemOwners).filter(([, id]) => mine(id))) as Record<string, string>,
      status: Object.fromEntries(Object.entries(s.empireStatus).filter(([id]) => ids.has(id))),
      capitals: Object.fromEntries(Object.entries(s.empireCapitals).filter(([id]) => ids.has(id))),
      populations: Object.fromEntries(Object.entries(s.empirePopulations ?? {}).filter(([id]) => ids.has(id))),
    })),
  };

  const offices = Object.fromEntries(
    Object.entries(g.offices ?? {}).flatMap(([key, name]) => {
      const [empireId, ...rest] = key.split('/');
      return ids.has(empireId) ? [[[empireId.startsWith('kept-') ? empireId : `kept-${empireId}`, ...rest].join('/'), name]] : [];
    })
  );

  const renamed = [...bundle.empires, ...bundle.species, ...bundle.faiths, ...bundle.figures, ...bundle.houses, ...bundle.crops, ...bundle.languages, ...bundle.events]
    .map((x) => x.id)
    .filter((id) => !id.startsWith('kept-'));
  const swap = new Map(renamed.map((id) => [id, `kept-${id}`]));
  const text = JSON.stringify(bundle).replace(/"([\w:-]+)"/g, (whole, id) => (swap.has(id) ? `"${swap.get(id)}"` : whole));
  return { ...(JSON.parse(text) as typeof bundle), offices };
}

/**
 * Writes a new history on the same star map: star positions, lanes, regions, markers, and notes
 * all stay. Locked stars keep their worlds, and locked nations keep their land, people, and past.
 */
export function regenerateHistory(before: GalaxyData, seed: string, newWorlds: boolean, onProgress?: OnProgress): GalaxyData {
  // Changes made to the old history mean nothing in a new one
  const g: GalaxyData = { ...before, config: withoutInterventions(before.config), advances: undefined, branch: undefined };
  const kept = keepNations(g);
  const land = new Map(kept.land.map((s) => [s.id, s]));
  const free = g.systems.filter((s) => !land.has(s.id));
  if (free.length < Math.min(MIN_FREE_SYSTEMS, g.systems.length)) {
    throw new Error('The locked nations hold almost the whole map. Unlock some to make room for new ones.');
  }
  const open = free.map((s) => emptied(g, s, newWorlds, seed));
  const openIds = new Set(open.map((s) => s.id));
  // New nations rise on the free stars alone, so nothing they do contradicts a locked nation
  const fresh = (l: Hyperlane): Hyperlane => ({ id: l.id, from: l.from, to: l.to, isMajor: l.isMajor });
  const roads = g.hyperlanes.filter((l) => openIds.has(l.from) && openIds.has(l.to)).map(fresh);
  const gateways = g.gateways?.map((x) => ({ ...x, arrivals: 0, speciesId: undefined }));
  const h = simulateHistory(
    open,
    roads,
    {
      ...g.config,
      seed,
      historyYears: g.currentYear,
      // Locked nations count toward the number asked for
      nationTarget: g.config.nationTarget ? Math.max(1, g.config.nationTarget - kept.empires.length) : 0,
    },
    { superSectors: g.superSectors, sectors: g.sectors, subSectors: g.subSectors, gateways },
    g.nebulae,
    onProgress,
    true
  );
  const systems = new Map(open.map((s) => [s.id, s]));
  // Lanes among locked stars keep their class; the rest are local again until the new history widens them
  const lanes = new Map(roads.map((l) => [l.id, l]));

  const past = { snapshots: kept.snapshots } as unknown as GalaxyData;
  const snapshots = h.snapshots.map((s): HistorySnapshot => {
    const old = getSnapshotForYear(past, s.year) as unknown as (typeof kept.snapshots)[number] | null;
    if (!kept.empires.length || !old) return s;
    // Free stars may have belonged to a locked nation once; the new history has them now
    const owners = Object.entries(old.owners).filter(([id]) => land.has(id));
    return {
      ...s,
      systemOwners: { ...s.systemOwners, ...Object.fromEntries([...land.keys()].map((id) => [id, null])), ...Object.fromEntries(owners) },
      empireStatus: { ...s.empireStatus, ...old.status },
      empireCapitals: { ...s.empireCapitals, ...old.capitals },
      empirePopulations: { ...s.empirePopulations, ...old.populations },
      activeEmpiresCount: s.activeEmpiresCount + Object.values(old.status).filter((x) => x === 'Active').length,
      colonizedSystemsCount: s.colonizedSystemsCount + owners.length,
    };
  });

  return recomputeLiveEconomy({
    ...g,
    // New nations take over the ids of the old ones, and must not inherit names given to those
    offices: kept.offices,
    systems: g.systems.map((s) => land.get(s.id) ?? systems.get(s.id)!),
    species: [...h.species, ...kept.species],
    empires: [...h.empires, ...kept.empires],
    federations: h.federations,
    events: [...h.events, ...kept.events].sort((a, b) => a.year - b.year),
    snapshots,
    deepTime: h.deepTime,
    wars: h.wars,
    faiths: [...h.faiths, ...kept.faiths],
    figures: [...(h.figures ?? []), ...kept.figures],
    houses: [...h.houses, ...kept.houses],
    crops: [...h.crops, ...kept.crops],
    languages: [...h.languages, ...kept.languages],
    crises: h.crises,
    wilds: h.wilds,
    hyperlanes: g.hyperlanes.map((l) => lanes.get(l.id) ?? (land.has(l.from) && land.has(l.to) ? l : fresh(l))),
    majorRoutes: [
      ...(h.majorRoutes ?? []),
      ...(g.majorRoutes ?? []).filter((r) => r.systemIds.every((id) => land.has(id))).map((r) => ({ ...r, id: `kept-${r.id}` })),
    ],
    fleets: h.fleets,
    armies: [...h.armies, ...(g.armies ?? []).filter((a) => kept.empires.some((e) => e.id === a.empireId) && !h.armies.some((b) => b.id === a.id))],
    warships: [...h.warships, ...(g.warships ?? []).filter((w) => kept.empires.some((e) => e.id === w.empireId) && !h.warships.some((x) => x.id === w.id))],
    dealings: [...h.dealings, ...(g.dealings ?? []).filter((d) => d.sides.every((id) => kept.empires.some((e) => e.id === id)) && !h.dealings.some((x) => x.id === d.id))],
    plots: [...h.plots, ...(g.plots ?? []).filter((p) => kept.empires.some((e) => e.id === p.by) && kept.empires.some((e) => e.id === p.against)).map((p) => ({ ...p, id: `kept-${p.id}` }))],
    companies: [...h.companies, ...(g.companies ?? []).filter((c) => land.has(c.seatId)).map((c) => ({ ...c, id: `kept-${c.id}`, offices: c.offices.filter((id) => land.has(id)) }))],
    bands: h.bands,
    communities: [...h.communities, ...(g.communities ?? []).filter((c) => land.has(c.systemId) && kept.empires.some((e) => e.id === c.from)).map((c) => ({ ...c, id: `kept-${c.id}` }))],
    ...(gateways && { gateways }),
    tradeRoutes: [],
    tradeFleets: [],
    currentYear: h.currentYear,
  });
}
