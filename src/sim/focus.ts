import { trimHouses } from './dynasties';
import type { GalaxyConfig, GalaxyData, HistorySnapshot, MapExit, MapFocus, MapScope, RegionTier, SelectionTarget, StarSystem, Vec2 } from '../types/galaxy';
import { partitionEmpires } from './chronicle';
import { pointInPolygon } from './hierarchy';
import { getSystemEmpires } from './ownership';

/**
 * Focus turns one region into a map of its own. The result is a galaxy like any other, holding
 * only what is in the region, so every view, list, and export works on it unchanged. It is only
 * ever looked at: changes are always made to the whole galaxy.
 */

export interface RegionRef {
  type: RegionTier;
  id: string;
}

const KEY = { quadrant: 'quadrantId', superSector: 'superSectorId', sector: 'sectorId', subSector: 'subSectorId' } as const;
export const REGION_TIERS = Object.keys(KEY) as RegionTier[];

export const isRegion = (t: SelectionTarget): t is RegionRef => !!t && t.type in KEY;

const listOf = (g: GalaxyData, type: RegionTier) =>
  ({ quadrant: g.quadrants, superSector: g.superSectors, sector: g.sectors, subSector: g.subSectors })[type] as { id: string; name: string; polygon: Vec2[] }[];

const findRegion = (g: GalaxyData, ref: RegionRef) => listOf(g, ref.type).find((r) => r.id === ref.id);

const inRegion = (s: StarSystem, ref: RegionRef) => s[KEY[ref.type]] === ref.id;

/** The regions a region lies in, largest first, ending with itself. */
export function regionPath(g: GalaxyData, ref: RegionRef): (RegionRef & { name: string })[] {
  const own = findRegion(g, ref) as unknown as Record<string, string> | undefined;
  if (!own) return [];
  return REGION_TIERS.slice(0, REGION_TIERS.indexOf(ref.type) + 1).flatMap((type) => {
    const id = type === ref.type ? ref.id : own[KEY[type]];
    const r = findRegion(g, { type, id });
    return r ? [{ type, id, name: r.name }] : [];
  });
}

/** The regions one step down, or none below a sub-sector. */
export function regionsWithin(g: GalaxyData, ref: RegionRef | null): (RegionRef & { name: string })[] {
  if (!ref) return g.quadrants.map((q) => ({ type: 'quadrant', id: q.id, name: q.name }));
  const type = REGION_TIERS[REGION_TIERS.indexOf(ref.type) + 1];
  if (!type) return [];
  return listOf(g, type)
    .filter((r) => (r as unknown as Record<string, string>)[KEY[ref.type]] === ref.id)
    .map((r) => ({ type, id: r.id, name: r.name }));
}

/** The part of the plane a map shows: its middle, and the distance from there to its edge. */
export const frameOf = (g: Pick<GalaxyData, 'radius' | 'focus'>): { x: number; y: number; r: number } =>
  g.focus ? { x: g.focus.x, y: g.focus.y, r: g.focus.radius } : { x: 0, y: 0, r: g.radius };

/** How the borders of a map should be worked out; the whole galaxy needs no help. */
export const borderFrame = (g: Pick<GalaxyData, 'radius' | 'focus'>) => (g.focus ? { ...frameOf(g), scale: Math.max(1, g.radius / 1000) } : undefined);

/** Longest stretch of a path that stays inside, or null when it only touches the region. */
function stretch(path: string[], inside: Set<string>): string[] | null {
  let best: string[] = [];
  let run: string[] = [];
  for (const id of path) {
    run = inside.has(id) ? [...run, id] : [];
    if (run.length > best.length) best = run;
  }
  return best.length > 1 ? best : null;
}
const trimmed = <T extends { path: string[] }>(list: T[], inside: Set<string>): T[] =>
  list.flatMap((r) => {
    const path = stretch(r.path, inside);
    return path ? [path.length === r.path.length ? r : { ...r, path }] : [];
  });

const only = <T,>(r: Record<string, T>, inside: Set<string>): Record<string, T> => {
  const out: Record<string, T> = {};
  for (const id of inside) if (id in r) out[id] = r[id];
  return out;
};

function snapshotWithin(s: HistorySnapshot, inside: Set<string>): HistorySnapshot {
  const systemOwners = only(s.systemOwners, inside);
  const systemCoOwners = s.systemCoOwners && only(s.systemCoOwners, inside);
  const here = new Set<string>();
  let settled = 0;
  for (const id of Object.values(systemOwners)) {
    if (!id) continue;
    here.add(id);
    settled++;
  }
  for (const ids of Object.values(systemCoOwners ?? {})) ids.forEach((id) => here.add(id));
  return {
    ...s,
    systemOwners,
    systemCoOwners,
    empireStatus: only(s.empireStatus, here),
    battleSystemIds: s.battleSystemIds.filter((id) => inside.has(id)),
    tradeRoutes: s.tradeRoutes && trimmed(s.tradeRoutes, inside),
    fleets: s.fleets?.filter((f) => inside.has(f.systemId)),
    activeEmpiresCount: [...here].filter((id) => s.empireStatus[id] === 'Active').length,
    colonizedSystemsCount: settled,
  };
}

export function focusOn(g: GalaxyData, ref: RegionRef): GalaxyData {
  const region = findRegion(g, ref);
  const systems = g.systems.filter((s) => inRegion(s, ref));
  if (!region || systems.length === 0) return g;
  const inside = new Set(systems.map((s) => s.id));

  // A few regions have stars far away from the rest; those stay on the map but do not set its size
  const middle = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)];
  const [mx, my] = [middle(systems.map((s) => s.x)), middle(systems.map((s) => s.y))];
  const usual = middle(systems.map((s) => Math.hypot(s.x - mx, s.y - my)));
  const close = systems.length < 12 ? systems : systems.filter((s) => Math.hypot(s.x - mx, s.y - my) <= Math.max(200, usual * 2.6));
  const xs = close.map((s) => s.x);
  const ys = close.map((s) => s.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const radius = Math.max(120, ...close.map((s) => Math.hypot(s.x - x, s.y - y) + 70));

  // Where the lanes out of the region lead, named after whatever lies there at the same level
  const byId = new Map(g.systems.map((s) => [s.id, s]));
  const exits: MapExit[] = [];
  for (const l of g.hyperlanes) {
    if (inside.has(l.from) === inside.has(l.to)) continue;
    const [here, there] = inside.has(l.from) ? [l.from, byId.get(l.to)] : [l.to, byId.get(l.from)];
    const next = there && findRegion(g, { type: ref.type, id: there[KEY[ref.type]] });
    if (next) exits.push({ systemId: here, name: next.name, x: there!.x, y: there!.y });
  }
  for (const w of g.gateways ?? []) if (inside.has(w.systemId)) exits.push({ systemId: w.systemId, name: w.name, x: w.x, y: w.y });

  const snapshots = g.snapshots.map((s) => snapshotWithin(s, inside));
  const past = new Set(snapshots.flatMap((s) => Object.keys(s.empireStatus)));
  const now = new Set(systems.flatMap(getSystemEmpires));
  const fallen = partitionEmpires(g).fallen.map((e) => e.id);
  const homes = new Map(g.empires.map((e) => [e.id, e.capitalSystemId]));

  const events = g.events.filter((e) => (e.systemId ? inside.has(e.systemId) : inside.has(homes.get(e.empireId ?? '') ?? '')));
  const fought = new Set(events.map((e) => e.warId));
  const focus: MapFocus = {
    ...ref, name: region.name, x, y, radius, whole: g,
    exits: [...exits, ...(g.gateways ?? []).filter((e) => inside.has(e.systemId))],
    outside: g.systems.filter((s) => !inside.has(s.id)).map((s) => ({ x: s.x, y: s.y, z: s.z })),
    nations: g.empires.filter((e) => now.has(e.id) || (past.has(e.id) && fallen.includes(e.id))).map((e) => e.id),
    past: [...new Set([...past, ...now])],
    fallen,
  };

  const within = <T extends object>(type: RegionTier, list: T[]): T[] => {
    const ids = new Set(systems.map((s) => s[KEY[type]]));
    // Larger regions reach beyond the map, so their outlines would only confuse
    return REGION_TIERS.indexOf(type) < REGION_TIERS.indexOf(ref.type) ? [] : list.filter((r) => ids.has((r as { id: string }).id));
  };

  return {
    ...g,
    name: region.name,
    focus,
    systems,
    snapshots,
    events,
    quadrants: within('quadrant', g.quadrants),
    superSectors: within('superSector', g.superSectors),
    sectors: within('sector', g.sectors),
    subSectors: within('subSector', g.subSectors),
    hyperlanes: g.hyperlanes.filter((l) => inside.has(l.from) && inside.has(l.to)),
    majorRoutes: g.majorRoutes?.flatMap((r) => {
      const systemIds = stretch(r.systemIds, inside);
      return systemIds ? [{ ...r, systemIds }] : [];
    }),
    tradeRoutes: trimmed(g.tradeRoutes, inside),
    tradeFleets: trimmed(g.tradeFleets ?? [], inside),
    fleets: g.fleets.filter((f) => inside.has(f.systemId)),
    armies: g.armies?.filter((a) => inside.has(a.systemId)),
    warships: g.warships?.filter((w) => (w.wreck ? inside.has(w.wreck.systemId) : inside.has(w.yardId) || g.fleets.some((f) => f.id === w.fleetId && inside.has(f.systemId)))),
    wars: g.wars?.filter((w) => fought.has(w.id) || inside.has(homes.get(w.aggressorId) ?? '') || inside.has(homes.get(w.defenderId) ?? '')),
    houses: trimHouses(g.houses, g.empires.filter((e) => past.has(e.id)), g.currentYear),
    dealings: g.dealings?.filter((d) => d.sides.some((id) => past.has(id))),
    plots: g.plots?.filter((p) => inside.has(p.systemId) || past.has(p.by) || past.has(p.against)),
    companies: g.companies?.filter((c) => inside.has(c.seatId) || inside.has(c.first.systemId) || c.offices.some((id) => inside.has(id))),
    bands: g.bands?.filter((b) => g.wilds?.some((w) => w.id === b.regionId && w.systemIds.some((id) => inside.has(id)))),
    communities: g.communities?.filter((c) => inside.has(c.systemId)),
    crises: g.crises?.filter((c) => inside.has(c.originSystemId) || c.systemIds.some((id) => inside.has(id)) || (c.empireId && past.has(c.empireId))),
    wilds: g.wilds?.flatMap((w) => {
      const systemIds = w.systemIds.filter((id) => inside.has(id));
      return systemIds.length ? [{ ...w, systemIds }] : [];
    }),
    markers: g.markers?.filter((m) => (m.systemId ? inside.has(m.systemId) : pointInPolygon(m, region.polygon))),
    gateways: undefined,
    // Tells of the whole galaxy, and of worlds that are not on this map
    deepTime: undefined,
  };
}

/** Every way off the map, with a name on only one of the lanes that lead to the same place. */
export function exitsOf(g: GalaxyData): { from: StarSystem; name: string | null; x: number; y: number }[] {
  const at = new Map(g.systems.map((s) => [s.id, s]));
  const named = new Set<string>();
  return (g.focus?.exits ?? g.gateways ?? []).flatMap((e) => {
    const from = at.get(e.systemId);
    if (!from) return [];
    const name = named.has(e.name) ? null : e.name;
    named.add(e.name);
    return [{ from, name, x: e.x, y: e.y }];
  });
}

/** Whether something can be seen on a focused map. */
export function canShow(view: GalaxyData, target: SelectionTarget): boolean {
  if (!target || !view.focus) return true;
  const has = (list: { id: string }[] | undefined) => !!list?.some((x) => x.id === target.id);
  switch (target.type) {
    case 'system': return has(view.systems);
    case 'quadrant': return has(view.quadrants);
    case 'superSector': return has(view.superSectors);
    case 'sector': return has(view.sectors);
    case 'subSector': return has(view.subSectors);
    case 'marker': return has(view.markers);
    case 'fleet': return has(view.fleets);
    case 'army': return has(view.armies);
    case 'tradeFleet': return has(view.tradeFleets);
    case 'empire': return view.systems.some((s) => getSystemEmpires(s).includes(target.id));
    default: return false;
  }
}

const TIER_NAMES: Record<MapScope, Record<RegionTier, string>> = {
  galaxy: { quadrant: 'Quadrant', superSector: 'Super Sector', sector: 'Sector', subSector: 'Sub-Sector' },
  quadrant: { quadrant: 'Super Sector', superSector: 'Sector', sector: 'Sub-Sector', subSector: 'Cluster' },
  sector: { quadrant: 'Sub-Sector', superSector: 'District', sector: 'Cluster', subSector: 'Pocket' },
};

/** What the levels of regions are called, which depends on how much of a galaxy the map covers. */
export const tierNames = (config: Pick<GalaxyConfig, 'scope'>) => TIER_NAMES[config.scope ?? 'galaxy'] ?? TIER_NAMES.galaxy;
