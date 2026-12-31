import type { Empire, GalaxyData, HistoryEvent, HistorySnapshot, WarGoal, WarRecord } from '../types/galaxy';
import { getSystemEmpires } from './ownership';
import { deathToll, isBattle, ordinalName, plural, possessive, shortNationName, WAR_EPITHETS } from './narrative';
import { hashString } from './prng';

/*
 * Eras and epitaphs are derived from the event log and snapshots, never stored. Wars come from
 * the simulation's own records; for saves made before it kept any, they are pieced together
 * from the battles in the event log.
 */

type ChronicleSource = Pick<GalaxyData, 'empires' | 'events' | 'snapshots' | 'currentYear' | 'wars' | 'crises' | 'focus'>;

// ---------------------------------------------------------------- wars

/** Fighting between the same two nations belongs to one war until this many quiet years pass. */
const PEACE_GAP_YEARS = 75;

export interface GalacticWar {
  id: string;
  name: string;
  startYear: number;
  endYear: number;
  ongoing: boolean;
  /** Nation that opened the war, and the nation it attacked */
  aggressorId: string;
  defenderId: string;
  events: HistoryEvent[];
  battles: number;
  aggressorWins: number;
  defenderWins: number;
  aggressorSystemsTaken: number;
  defenderSystemsTaken: number;
  outcome: string;
  /** Ended in conquest, vassalage, or independence */
  decisive: boolean;
  /** A single inconclusive clash */
  minor: boolean;
  /** The fields below are only known for wars the simulation recorded */
  goal?: WarGoal;
  aggressorAllyIds: string[];
  defenderAllyIds: string[];
  truceUntil?: number;
  /** Unknown while the war is seen from a year before it ended */
  deathsBillions?: number;
}

export const isAnnexation = (ev: HistoryEvent) =>
  ev.category === 'catastrophe' && ev.title.includes('Total Annexation of');
const isSubjugation = (ev: HistoryEvent) =>
  ev.battle?.result === 'subjugation' || ev.title.includes('Subjugation of');
const isIndependence = (ev: HistoryEvent) => ev.title.includes('War of Independence');

function attackerOf(ev: HistoryEvent): string {
  if (ev.battle) return ev.battle.attackerId;
  // Saves made before battles were tracked: the victor is always empireId
  return /repelled an invasion/.test(ev.description) ? ev.secondaryEmpireId! : ev.empireId!;
}

function systemsTakenIn(ev: HistoryEvent): number {
  if (ev.battle) return ev.battle.systemsTaken;
  const swept = ev.description.match(/sweeping (\d+) systems/);
  if (swept) return Number(swept[1]);
  return /annexed their holdings/.test(ev.description) ? 1 : 0;
}

function placeOf(ev: HistoryEvent): string | null {
  if (ev.battle) return ev.battle.place;
  return ev.title.match(/(?:Battle|War|Offensive|Siege) of (.+)$/)?.[1] ?? null;
}

/** Name for a rivalry, fixed by its opening battle so it never changes as history continues. */
function baseWarName(first: HistoryEvent, a: string, d: string, used: Set<string>): string {
  if (isIndependence(first)) return `${a} War of Independence`;
  const h = hashString(`${first.id}:${a}:${d}`);
  const place = placeOf(first);
  const epithet = `${WAR_EPITHETS[h % WAR_EPITHETS.length]} War`;
  const byPair = `${a}–${d} War`;
  const byPlace = place ? `${place} War` : byPair;
  const order = [
    [epithet, byPlace, byPair],
    [byPlace, epithet, byPair],
    [byPair, epithet, byPlace],
  ][(h >>> 8) % 3];
  return order.find((n) => !used.has(n)) ?? byPair;
}

export function buildWars(src: ChronicleSource, uptoYear = src.currentYear): GalacticWar[] {
  const recorded = (src.wars ?? [])
    .filter((w) => w.startYear <= uptoYear)
    .map((w) => describeRecordedWar(src, w, uptoYear));
  return [...inferWars(src, uptoYear), ...recorded];
}

function describeRecordedWar(src: ChronicleSource, w: WarRecord, uptoYear: number): GalacticWar {
  const short = (id: string) => shortNationName(src.empires.find((e) => e.id === id)?.name ?? 'Unknown');
  const events = src.events.filter((e) => e.warId === w.id && e.year <= uptoYear);
  const aggressors = new Set([w.aggressorId, ...w.aggressorAllyIds]);
  const fights = events.filter(isBattle);
  const won = fights.filter((e) => aggressors.has(e.empireId!));
  const lost = fights.filter((e) => !aggressors.has(e.empireId!));
  const taken = (list: HistoryEvent[]) => list.reduce((n, e) => n + systemsTakenIn(e), 0);
  // Seen from an earlier year, a war that later ended is still being fought
  const ongoing = w.endYear === null || w.endYear > uptoYear;
  const net = taken(won) - taken(lost);
  const lead = Math.abs(net);
  return {
    id: w.id,
    name: w.name,
    startYear: w.startYear,
    endYear: ongoing ? uptoYear : w.endYear!,
    ongoing,
    aggressorId: w.aggressorId,
    defenderId: w.defenderId,
    events,
    battles: fights.length,
    deathsBillions: ongoing && w.endYear !== null ? undefined : w.deathsBillions,
    aggressorWins: won.length,
    defenderWins: lost.length,
    aggressorSystemsTaken: taken(won),
    defenderSystemsTaken: taken(lost),
    outcome: !ongoing
      ? w.terms!
      : lead === 0
      ? 'Neither side holds the advantage'
      : `${possessive(short(net > 0 ? w.aggressorId : w.defenderId))} side is ahead by ${lead} ${lead === 1 ? 'system' : 'systems'}`,
    decisive: !ongoing && (w.result === 'Aggressor victory' || w.result === 'Defender victory'),
    minor: !ongoing && fights.length <= 1 && (w.result === 'White peace' || w.result === 'Armistice'),
    goal: w.goal,
    aggressorAllyIds: w.aggressorAllyIds,
    defenderAllyIds: w.defenderAllyIds,
    truceUntil: ongoing ? undefined : w.truceUntil ?? undefined,
  };
}

/** Pieces wars together from battles that belong to no recorded war. */
function inferWars(src: ChronicleSource, uptoYear: number): GalacticWar[] {
  const nameOf = new Map(src.empires.map((e) => [e.id, e.name]));
  const short = (id: string) => shortNationName(nameOf.get(id) ?? 'Unknown');

  const byPair = new Map<string, HistoryEvent[][]>();
  for (const ev of src.events) {
    if (ev.warId || ev.year > uptoYear || !ev.empireId || !ev.secondaryEmpireId) continue;
    if (ev.category !== 'war' && !isAnnexation(ev)) continue;
    const key = [ev.empireId, ev.secondaryEmpireId].sort().join('|');
    const runs = byPair.get(key) ?? [];
    byPair.set(key, runs);
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    // A decisive settlement closes a war, except for the annexation logged alongside its battle
    const settled = prev && (isSubjugation(prev) || isAnnexation(prev));
    if (run && !settled && ev.year - prev.year < PEACE_GAP_YEARS) run.push(ev);
    else runs.push([ev]);
  }

  const runs = [...byPair.entries()]
    .flatMap(([key, list]) => list.map((events) => ({ key, events })))
    .sort((a, b) => a.events[0].year - b.events[0].year);

  const baseNames = new Map<string, string>();
  const usedBases = new Set<string>();
  const usedNames = new Set<string>();

  return runs.map(({ key, events }) => {
    const first = events[0];
    const last = events[events.length - 1];
    const aggressorId = isAnnexation(first) ? first.secondaryEmpireId! : attackerOf(first);
    const defenderId =
      aggressorId === first.empireId ? first.secondaryEmpireId! : first.empireId!;

    let base = baseNames.get(key);
    if (!base || isIndependence(first)) {
      base = baseWarName(first, short(aggressorId), short(defenderId), usedBases);
      usedBases.add(base);
      if (!isIndependence(first)) baseNames.set(key, base);
    }

    const fights = events.filter((e) => !isAnnexation(e) && !isIndependence(e));
    const tally = (id: string) => {
      const won = fights.filter((e) => e.empireId === id);
      return { wins: won.length, taken: won.reduce((n, e) => n + systemsTakenIn(e), 0) };
    };
    const agg = tally(aggressorId);
    const def = tally(defenderId);
    const decisive = isAnnexation(last) || isSubjugation(last) || isIndependence(last);
    const ongoing = !decisive && uptoYear - last.year < PEACE_GAP_YEARS;

    let outcome: string;
    if (isAnnexation(last)) {
      outcome = `${short(last.secondaryEmpireId!)} conquered ${short(last.empireId!)}`;
    } else if (isSubjugation(last)) {
      outcome = `${short(last.empireId!)} made ${short(last.secondaryEmpireId!)} its vassal`;
    } else if (isIndependence(last)) {
      outcome = `${short(last.empireId!)} won its independence`;
    } else {
      const net = agg.taken - def.taken;
      const [ahead, lead] = net >= 0 ? [aggressorId, net] : [defenderId, -net];
      const units = `${lead} ${lead === 1 ? 'system' : 'systems'}`;
      if (lead === 0) outcome = ongoing ? 'Neither side holds the advantage' : 'Ended in stalemate';
      else if (ongoing) outcome = `${short(ahead)} is ahead by ${units}`;
      else outcome = `${short(ahead)} came out ${units} ahead`;
    }

    return {
      id: `war-${first.id}`,
      name: `The ${ordinalName(base, usedNames)}`,
      startYear: first.year,
      endYear: last.year,
      ongoing,
      aggressorId,
      defenderId,
      events,
      battles: fights.length,
      aggressorWins: agg.wins,
      defenderWins: def.wins,
      aggressorSystemsTaken: agg.taken,
      defenderSystemsTaken: def.taken,
      outcome,
      decisive,
      minor: fights.length <= 1 && !decisive,
      aggressorAllyIds: [],
      defenderAllyIds: [],
    };
  });
}

// ---------------------------------------------------------------- territory

export function systemCounts(snap: HistorySnapshot): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [sid, owner] of Object.entries(snap.systemOwners)) {
    const holders = snap.systemCoOwners?.[sid] ?? (owner ? [owner] : []);
    for (const id of holders) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export interface TerritoryPoint {
  year: number;
  leaderId: string | null;
  /** Leader's share of all claimed systems, 0..1 */
  leaderShare: number;
  claimed: number;
  counts: Map<string, number>;
}

function buildTerritoryTimeline(src: ChronicleSource, uptoYear: number): TerritoryPoint[] {
  return src.snapshots
    .filter((s) => s.year <= uptoYear)
    .map((snap) => {
      const counts = systemCounts(snap);
      let leaderId: string | null = null;
      let best = 0;
      for (const [id, n] of counts) {
        if (n > best) {
          best = n;
          leaderId = id;
        }
      }
      const claimed = Math.max(1, snap.colonizedSystemsCount);
      return { year: snap.year, leaderId, leaderShare: best / claimed, claimed, counts };
    });
}

// ---------------------------------------------------------------- eras

const MIN_ERA_YEARS = 250;

export interface GalacticEra {
  id: string;
  title: string;
  startYear: number;
  endYear: number;
  ongoing: boolean;
  summary: string;
  highlights: HistoryEvent[];
  /** Named wars that began in this era, biggest first */
  wars: GalacticWar[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function joinNames(names: string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

/**
 * Splits history into a handful of eras. Boundaries are found by scanning forward, so an era
 * that has closed keeps its dates when the timeline is scrubbed or the simulation continues.
 */
export function buildEras(
  src: ChronicleSource,
  wars: GalacticWar[],
  uptoYear = src.currentYear
): GalacticEra[] {
  const nameOf = new Map(src.empires.map((e) => [e.id, e.name]));
  const short = (id: string) => shortNationName(nameOf.get(id) ?? 'Unknown');
  const events = src.events.filter((e) => e.year <= uptoYear);
  const timeline = buildTerritoryTimeline(src, uptoYear);
  // Most regions were settled from elsewhere, so for them history starts with the first settlers
  const firstFtl = src.focus ? timeline.find((t) => t.claimed > 0)?.year : events.find((e) => e.category === 'ftl')?.year;
  const firstWar = events.find(isBattle)?.year;

  const starts: number[] = [0];
  if (firstFtl !== undefined && firstFtl > 0) starts.push(firstFtl);
  if (firstWar !== undefined && firstWar > starts[starts.length - 1]) starts.push(firstWar);

  if (firstFtl !== undefined) {
    let start = starts[starts.length - 1];
    let opening = timeline.find((t) => t.year >= start);
    for (const point of timeline) {
      if (!opening || point.year - start < MIN_ERA_YEARS) continue;
      const newLeader = point.leaderId !== opening.leaderId;
      // Crossing a third, then a half, then three quarters of the galaxy changes the order of things
      const tier = (x: number) => (x >= 0.75 ? 3 : x >= 0.5 ? 2 : x >= 0.34 ? 1 : 0);
      const newOrder = tier(point.leaderShare) !== tier(opening.leaderShare);
      const collapse = events.some(
        (e) =>
          isAnnexation(e) &&
          e.year === point.year &&
          (opening!.counts.get(e.empireId!) ?? 0) >= opening!.claimed * 0.1
      );
      const crisis = (src.crises ?? []).some((c) => c.kind !== 'Plague' && c.startYear === point.year);
      if (newLeader || newOrder || collapse || crisis) {
        starts.push(point.year);
        start = point.year;
        opening = point;
      }
    }
  }

  const usedTitles = new Set<string>();
  return starts.map((startYear, i) => {
    const ongoing = i === starts.length - 1;
    const endYear = ongoing ? uptoYear : starts[i + 1];
    const within = (y: number) => y >= startYear && (ongoing ? y <= endYear : y < endYear);
    const evs = events.filter((e) => within(e.year));
    const open = [...timeline].reverse().find((t) => t.year <= startYear);
    const close = [...timeline].reverse().find((t) => t.year <= endYear);
    const nations = src.empires.filter((e) => !e.crisisId && (!src.focus || src.focus.past.includes(e.id)));
    const born = nations.filter((e) => within(e.foundedYear));
    const fallen = nations.filter((e) => e.collapsedYear !== null && within(e.collapsedYear));
    const eraWars = wars
      .filter((w) => !w.minor && within(w.startYear))
      .sort((a, b) => b.battles - a.battles);
    const battles = evs.filter(isBattle).length;
    const feds = evs.filter((e) => e.title.includes('Federation Founded'));
    const span = Math.max(25, endYear - startYear);

    const parts: string[] = [];
    let titles: string[];

    if (firstFtl === undefined || startYear < firstFtl) {
      titles = [src.focus ? 'Before the First Settlers' : 'The Pre-FTL Age'];
      const minds = evs.filter((e) => e.title.startsWith('Sapience Dawns')).length;
      const lost = evs.filter((e) => e.title.includes('The Great Silence')).length;
      parts.push(src.focus ? 'No nation had yet laid claim to these stars.' : 'No ship had yet crossed between the stars.');
      if (minds > 0) {
        parts.push(`${plural(minds, 'species', 'species')} developed sapience on separate worlds without interstellar contact.`);
      }
      if (lost > 0) {
        parts.push(`${lost === 1 ? 'One' : lost} destroyed itself before ever leaving home.`);
      }
    } else {
      const leader = close?.leaderId ?? null;
      const share = close?.leaderShare ?? 0;
      const fragmented = share < 0.34;
      const rise = share - (open?.leaderShare ?? 0);

      titles = [];
      const crises = (src.crises ?? []).filter((c) => within(c.startYear));
      const invasion = crises.find((c) => c.kind !== 'Plague');
      if (invasion) titles.push(`The War Against ${invasion.name.replace(/^The/, 'the')}`);
      if (battles === 0 && i <= 1) titles.push('The Age of Discovery');
      if (leader && share >= 0.75) titles.push(`The ${short(leader)} Imperium`);
      if (leader && share >= 0.5) titles.push(`The ${short(leader)} Hegemony`);
      if (fallen.length >= 3) titles.push('The Collapse of the Old Powers');
      if (leader && !fragmented) titles.push(`The ${short(leader)} Ascendancy`);
      if (feds.length > 0 && battles / span < 0.12) titles.push('The Age of Leagues');
      if (battles / span >= 0.1) titles.push('The Warring States', 'The Fleet Wars');
      if (battles === 0) titles.push('The Long Armistice');
      if (born.length >= 4) titles.push('The Colonial Expansion');
      titles.push('The Balance of Powers', 'The Border Conflicts', 'The Later Age');

      if (born.length > 0) {
        const named = born.slice(0, 3).map((e) => short(e.id));
        parts.push(
          born.length <= 3
            ? `${joinNames(named)} joined the ranks of the starfaring nations.`
            : `${born.length} new nations took to the stars, among them ${joinNames(named)}.`
        );
      }
      if (invasion) {
        const ended = invasion.endYear !== null && invasion.endYear <= uptoYear;
        parts.push(
          invasion.kind === 'Swarm'
            ? `${invasion.name} entered the galaxy from extragalactic space, forcing rival powers into a joint naval defense.`
            : `The synthetic servants of the great powers became ${invasion.name}, and the nations that had built them fought together to survive.`,
          ended
            ? `Victory in Year ${invasion.endYear} had cost ${deathToll(invasion.deathsBillions)} lives.`
            : 'That war is not yet over.'
        );
      }
      const plague = crises.find((c) => c.kind === 'Plague' && c.deathsBillions >= 20);
      if (plague && plague.endYear !== null && plague.endYear <= uptoYear) {
        parts.push(`${plague.name} killed ${Math.round(plague.deathsBillions)} billion people.`);
      }
      if (battles > 0) {
        const biggest = eraWars[0];
        parts.push(
          biggest
            ? `Fleets met in ${plural(battles, 'recorded battle')}. The largest conflict to begin in these years was ${biggest.name.replace(/^The/, 'the')}, between ${short(biggest.aggressorId)} and ${short(biggest.defenderId)}.`
            : `Fleets met in ${plural(battles, 'recorded battle')}, most of them continuing older quarrels.`
        );
      } else {
        parts.push('No major battle was recorded.');
      }
      if (fallen.length > 0) {
        const named = fallen.slice(0, 3).map((e) => short(e.id));
        parts.push(
          fallen.length <= 3
            ? `${joinNames(named)} vanished from the map.`
            : `${fallen.length} nations vanished from the map, ${joinNames(named)} among them.`
        );
      }
      if (feds.length > 0) {
        parts.push(
          `${plural(feds.length, 'federation')} ${feds.length === 1 ? 'was' : 'were'} formed during this period.`
        );
      }
      if (leader && close && close.claimed >= 10) {
        const holding = `${pct(share)} of settled space`;
        parts.push(
          open?.leaderId && open.leaderId !== leader && open.claimed >= 10
            ? `${short(leader)} overtook ${short(open.leaderId)} as the leading power and ${ongoing ? 'holds' : 'held'} ${holding}${ongoing ? '' : ' by the end'}.`
            : ongoing
            ? `${short(leader)} is the leading power, with ${holding}.`
            : rise > 0.1
            ? `${short(leader)} pulled ahead of its neighbors and closed the era with ${holding}.`
            : `${short(leader)} ended the era as the leading power, with ${holding}.`
        );
      }
    }

    const title = titles.find((t) => !usedTitles.has(t)) ?? `${titles[titles.length - 1]} ${i}`;
    usedTitles.add(title);

    return {
      id: `era-${startYear}`,
      title,
      startYear,
      endYear,
      ongoing,
      summary: parts.join(' '),
      highlights: pickHighlights(evs),
      wars: eraWars,
    };
  });
}

/** How much an event changed the galaxy, from 0 to 10. */
export function importanceOf(e: HistoryEvent): number {
  if (/^(Galactic Imperium|Galactic Hegemon|Rise of a Superpower)/.test(e.title)) return 10;
  if (isAnnexation(e)) return 8;
  if (e.category === 'schism') return 8;
  if (isIndependence(e)) return 7;
  if (isSubjugation(e)) return 6;
  if (e.title.includes('Federation Founded')) return 6;
  if (e.category === 'formation') return 5;
  if (e.title === 'The First Starflight') return 9;
  if (e.category === 'crisis') return / (Arrives|Awakens)$|^Defeat of /.test(e.title) ? 9 : 2;
  if (e.title.startsWith('Passing of') || /(?: Divides$|Schism in )/.test(e.title)) return 5;
  if (/^(Dark Age|Golden Age|Awakening) of | Retreats into Stagnation$/.test(e.title)) return 4;
  if (e.title.startsWith('Vault of the')) return 5;
  if (e.category === 'worlds' && e.title.startsWith('Answer to')) return 2;
  if (isBattle(e)) return Math.min(5, systemsTakenIn(e) * 0.7);
  if (e.title.includes('The Great Silence')) return 4;
  if (/^The Great Slave Revolt|^The Death of |Turns the Fleet$/.test(e.title)) return 4;
  if (/ Protocol$|^Expulsion from /.test(e.title)) return 3;
  if (/ Affair$|^Seizure of |^Collapse of | Outlives |^Mutiny on the /.test(e.title)) return 2;
  if (/^Default of | Pays the Debts of |^The Pilgrim Road|^The Warming of /.test(e.title)) return 2;
  if (e.category === 'ftl') return 3;
  if (e.title.startsWith('Sapience Dawns')) return 2;
  return 0;
}

/** The few events in an era that most changed the galaxy, in date order. */
function pickHighlights(evs: HistoryEvent[]): HistoryEvent[] {
  return evs
    .map((e, i) => ({ e, i, w: importanceOf(e) }))
    .filter((x) => x.w > 1)
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .slice(0, 4)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.e);
}

// ---------------------------------------------------------------- fallen empires

/** Systems each nation is present in on the live map. */
export function liveSystemCounts(galaxy: Pick<GalaxyData, 'systems'>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of galaxy.systems) {
    for (const id of getSystemEmpires(s)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Separates nations on the map from those that have lost everything. A nation just created in
 * the editor holds no systems yet either, but it never held any, so it still counts as living.
 */
export function partitionEmpires(galaxy: Pick<GalaxyData, 'systems' | 'empires' | 'snapshots' | 'focus'>): {
  living: Empire[];
  fallen: Empire[];
} {
  const counts = liveSystemCounts(galaxy);
  const living: Empire[] = [];
  const fallen: Empire[] = [];
  for (const e of galaxy.empires) {
    const gone = galaxy.focus
      ? galaxy.focus.fallen.includes(e.id)
      : !counts.get(e.id) &&
        (e.status === 'Extinct' || galaxy.snapshots.some((s) => s.empireCapitals[e.id] !== undefined));
    (gone ? fallen : living).push(e);
  }
  return { living, fallen };
}

export interface FallenRecord {
  empire: Empire;
  endYear: number;
  peakSystems: number;
  peakYear: number;
  conquerorId: string | null;
  lastEvent: HistoryEvent | null;
  epitaph: string;
}

export function describeFallen(src: ChronicleSource, empire: Empire): FallenRecord {
  let peakSystems = 1; // every nation starts with at least its home system
  let peakYear = empire.foundedYear;
  let lastHeldYear = empire.foundedYear;
  for (const snap of src.snapshots) {
    if (snap.year < empire.foundedYear) continue;
    let n = 0;
    for (const [sid, owner] of Object.entries(snap.systemOwners)) {
      if (owner === empire.id || snap.systemCoOwners?.[sid]?.includes(empire.id)) n++;
    }
    if (n > 0) lastHeldYear = snap.year;
    if (n > peakSystems) {
      peakSystems = n;
      peakYear = snap.year;
    }
  }

  const involved = src.events.filter(
    (e) => e.empireId === empire.id || e.secondaryEmpireId === empire.id
  );
  const annexation = [...involved].reverse().find((e) => isAnnexation(e) && e.empireId === empire.id);
  const lastLoss = [...involved]
    .reverse()
    .find((e) => isBattle(e) && e.secondaryEmpireId === empire.id);
  const overrun = involved.find((e) => / Is Lost to /.test(e.title) && e.empireId === empire.id);
  const emptied = involved.some((e) => /^The (\S+ )?Last of /.test(e.title) && e.empireId === empire.id);
  const conquerorId = emptied ? null :
    annexation?.secondaryEmpireId ?? overrun?.secondaryEmpireId ?? lastLoss?.empireId ?? null;
  const conqueror = src.empires.find((e) => e.id === conquerorId);
  const crisis = src.crises?.find((c) => c.id === empire.crisisId);
  const endYear = empire.collapsedYear ?? annexation?.year ?? lastHeldYear;
  const span = Math.max(0, endYear - empire.foundedYear);
  const name = shortNationName(empire.name);
  const by = conqueror ? shortNationName(conqueror.name) : null;

  const reach =
    peakSystems <= 3
      ? `It never held more than ${plural(peakSystems, 'system')}`
      : peakYear >= endYear - 50
      ? `It fell near its height, with ${plural(peakSystems, 'system')} in Year ${peakYear}`
      : `At its height in Year ${peakYear} it ruled ${plural(peakSystems, 'system')}`;
  const life =
    span < 25
      ? `${name} barely outlived its founding.`
      : span < 100
      ? `${name} lasted only ${plural(span, 'year')} among the stars.`
      : span >= 700
      ? `${name} endured for ${span} years.`
      : `${name} stood for ${span} years.`;
  const end = emptied ? `. Nobody took it; its population collapsed by Year ${endYear}.` : by ? `, and ${by} took its remaining worlds in Year ${endYear}.` : `. It ceased to exist by Year ${endYear}.`;

  return {
    empire,
    endYear,
    peakSystems,
    peakYear,
    conquerorId,
    lastEvent: annexation ?? overrun ?? involved[involved.length - 1] ?? null,
    epitaph: crisis
      ? `${crisis.name} was never a nation. For ${plural(span, 'year')} it held up to ${plural(peakSystems, 'system')}, and ${deathToll(crisis.deathsBillions)} people died before it was destroyed in Year ${endYear}.`
      : `${life} ${reach}${end}`,
  };
}
