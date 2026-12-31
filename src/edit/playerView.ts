import { chartedStars } from '../gm/party';
import { withoutInterventions } from '../sim/interventions';
import type { GalaxyData, Pact } from '../types/galaxy';

const hush = (p: Pact) => p.kind === 'secret' && p.exposed === undefined;

/**
 * A copy of the map that is safe to hand to players. Secrets are taken out of the data, not just
 * hidden on screen, because a downloaded file can be read with any text editor.
 */
export function playerView(g: GalaxyData): GalaxyData {
  const charted = g.party?.fog ? chartedStars(g) : null;
  // Two stars are the least that a map can show
  const hidden = g.systems.filter((s) => s.secret || (charted && charted.size > 1 && !charted.has(s.id)));
  const gone = new Set(hidden.map((s) => s.id));
  const open: GalaxyData = {
    ...g,
    playerCopy: true,
    branch: undefined,
    // The seed would let anyone generate the original, secrets included
    config: { ...withoutInterventions(g.config), seed: 'player-copy' },
    formationFrames: [],
    // Players may see their own journey, but none of the game master's plans
    hooks: undefined,
    cast: undefined,
    party: g.party && !gone.has(g.party.systemId)
      ? { ...g.party, log: [], fog: false, charted: [], ship: undefined, journey: g.party.journey.filter((id) => !gone.has(id)) } : undefined,
    markers: g.markers?.filter((m) => !m.secret && !gone.has(m.systemId ?? '')),
    systems: g.systems
      .filter((s) => !gone.has(s.id))
      .map((s) => ({ ...s, lore: '', locked: undefined, planets: s.planets.map((p) => ({
        ...p, notes: '',
        // Players may hear of ships landing on a moon, but not what is there
        moons: p.moons.map((m) => (m.use === 'hidden' ? { ...m, use: undefined, useName: undefined, useSince: undefined, hasBase: false, placeNames: undefined } : m)),
      })) })),
    // Players may know that somebody vanished, but not where to look
    houses: g.houses?.map((h) => (h.people.some((p) => p.secret) ? { ...h, people: h.people.map((p) => (p.secret ? { ...p, secret: undefined } : p)) } : h)),
    // A ship that was never found has no known grave
    warships: g.warships?.map((w) => (w.ended?.how === 'vanished' && w.wreck && !w.wreck.found ? { ...w, wreck: undefined } : w)),
    // What is secret between governments stays so, and so does whoever arranged it
    dealings: g.dealings?.map((d) => (d.pacts.some(hush) ? { ...d, pacts: d.pacts.filter((p) => !hush(p)) } : d)),
    plots: g.plots?.filter((p) => p.exposed !== undefined),
    bands: g.bands?.map((b) => ({ ...b, patronId: undefined, plotId: undefined, log: b.log.filter((l) => !/ paymaster | money from /.test(l.text)) })),
    figures: g.figures?.filter((f) => f.role !== 'spy' || g.plots?.some((p) => p.agentId === f.id && p.exposed !== undefined))
      .map((f) => (f.role === 'spy' ? { ...f, deeds: f.deeds.filter((d) => !g.plots!.some((p) => p.exposed === undefined && p.agentId === f.id && d.text.includes(p.text))) } : f)),
    empires: g.empires.map((e) => (e.locked ? { ...e, locked: undefined } : e)),
  };
  if (!hidden.length) return open;

  const ids = new Set(hidden.flatMap((s) => [s.id, ...s.planets.map((p) => p.id), ...s.stations.map((st) => st.id)]));
  const names = hidden
    .flatMap((s) => [s.name, ...s.planets.map((p) => p.name), ...s.stations.map((st) => st.name)])
    .filter((n) => n.trim())
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const named = new RegExp(`(?<![\\p{L}\\d])(?:${names.join('|')})(?![\\p{L}\\d])`, 'u');
  const everyName = new RegExp(named.source, 'gu');

  const PLACE_KEYS = ['systemId', 'targetSystemId', 'fromSystemId', 'toSystemId', 'from', 'to'];
  /** A lane, fleet, route, or event that is at or passes through a hidden star. */
  const givesAway = (item: object) => {
    const x = item as Record<string, unknown>;
    if (PLACE_KEYS.some((k) => ids.has(x[k] as string))) return true;
    if ([x.path, x.route].some((way) => Array.isArray(way) && way.some((id) => ids.has(id)))) return true;
    return typeof x.description === 'string' && (named.test(x.description) || named.test(String(x.title)));
  };
  const clean = <T,>(value: T): T => {
    if (typeof value === 'string') return (ids.has(value) ? '' : value.replace(everyName, 'an unknown system')) as T;
    if (Array.isArray(value)) {
      return value
        .filter((v) => (typeof v === 'string' ? !ids.has(v) : !(v && typeof v === 'object' && givesAway(v))))
        .map(clean) as T;
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([k]) => !ids.has(k)).map(([k, v]) => [k, clean(v)])) as T;
    }
    return value;
  };
  const offices = open.offices && Object.fromEntries(Object.entries(open.offices).filter(([k]) => !ids.has(k.split('/')[2])));
  // Offices are filed as "level/star", which would point at a star that is not on the map
  const visible = <T,>(r?: Record<string, T>) => r && Object.fromEntries(Object.entries(r).filter(([k]) => !ids.has(k.split('/')[1])));
  const empires = open.empires.map((e) => ({ ...e, officials: visible(e.officials), vacated: visible(e.vacated), ties: e.ties?.filter((t) => !t.offices.some((k) => ids.has(k.split('/')[1]))) }));
  const seen = clean({ ...open, offices, empires, companies: open.companies?.filter((c) => !ids.has(c.seatId) && !ids.has(c.first.systemId)) });
  return { ...seen, snapshots: seen.snapshots.map((s) => ({ ...s, colonizedSystemsCount: new Set([...Object.keys(s.systemOwners).filter((id) => s.systemOwners[id]), ...Object.keys(s.systemCoOwners ?? {})]).size })) };
}
