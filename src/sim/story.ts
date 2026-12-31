import type { Empire, GalaxyData, HistoryEvent } from '../types/galaxy';
import { buildEras, buildWars, describeFallen, importanceOf, isAnnexation, liveSystemCounts, systemCounts, type GalacticWar } from './chronicle';
import { deathToll, headcount, isBattle, plural, shortNationName } from './narrative';
import { landingsIn } from './landings';
import { formatPeople } from './util';
import { wildSystems } from './wilds';

/** One stop on a guided tour of history. */
export interface StoryBeat {
  id: string;
  year: number;
  /** Small heading: the era this belongs to */
  chapter: string;
  title: string;
  text: string;
  /** What came of it, told from later years */
  aftermath?: string;
  /** Where to look; the whole galaxy when absent */
  systemId?: string;
  empireId?: string;
}

export interface Story {
  title: string;
  /** The nation it is about, or null for the whole galaxy */
  empireId: string | null;
  beats: StoryBeat[];
}

const GALAXY_BEATS = 18;
const NATION_BEATS = 11;

/** Moments that make good scenes even if they did not change borders. */
function drama(e: HistoryEvent): number {
  const base = importanceOf(e);
  if (e.title === 'The First Starflight') return 0; // always told, as the opening scene
  if (isBattle(e) || e.category === 'war' || /^Treaty of/.test(e.title)) return 0; // told as whole wars
  if (/ Enters the Stars$| Rises in Shared /.test(e.title)) return 2.5;
  if (e.category === 'wilds') return /^(Last Hunt|Storming|The Fall of)/.test(e.title) ? 5.5 : /^The Lost Colony|Is Founded$/.test(e.title) ? 5 : 2.5;
  if (e.category === 'dynasty') return /Assassination of|The Fall of|Passing of| Takes /.test(e.title) ? 5.5 : 2.5;
  if (e.category === 'worlds') return /^(Answer to|What the|The Warming of)/.test(e.title) ? 4.5 : /^(End of|Last of|Taming|Shrines|Sanctuary)/.test(e.title) ? 1.5 : 3.5;
  if (e.category === 'politics') return /^The (Great Slave Revolt|Manumission Edict|Breaking of the Castes)|Turns the Fleet$|Rising$|^Mutiny on the |^Loss of the /.test(e.title) ? 5.5 : /^(General Strike|March of|Outlawing of|The .*Great Compact|The Suppression of|The Trial of|The Election of)/.test(e.title) ? 4 : 2.5;
  if (e.category === 'population') return /^The Cradle Years/.test(e.title) ? 1 : /^Expulsion from /.test(e.title) ? 5 : /^Riots in /.test(e.title) ? 2.5 : 4;
  if (e.category === 'diplomacy' && / Affair$| Protocol$/.test(e.title)) return 4.5;
  // The end of a plague tells how many it killed, so the beginning adds nothing
  if (e.category === 'crisis') return / Appears$/.test(e.title) ? 1 : Math.max(base, 6);
  if (e.category === 'culture') return /^The Death of |^Schism in /.test(e.title) ? 5 : /^Founding of|^A New People|^Pilgrims Barred|^The Pilgrim Road|^The Last Speaker/.test(e.title) ? 4 : / Banned in | Becomes the Trade (Language|Tongue)$/.test(e.title) ? 3.5 : Math.max(base, 1);
  if (e.category === 'economy') return /^Seizure of | Outlives /.test(e.title) ? 4 : /^Collapse of /.test(e.title) ? 3.5 : /^(Default of|Rescue of)| Pays the Debts of /.test(e.title) ? 4 : /^(Crash of|Panic in|Rise of the)/.test(e.title) ? 3 : Math.max(base, 1);
  if (e.category === 'wonder') return Math.max(base, 2);
  if (e.category === 'technology') return /^Launch of the /.test(e.title) ? 2 : Math.max(base, 3);
  if (e.category === 'trade') return 3;
  if (e.category === 'catastrophe') return Math.max(base, 3);
  return base;
}

interface Scene extends Omit<StoryBeat, 'chapter'> {
  weight: number;
  kind: string;
  cast: string[];
}

function warScene(g: GalaxyData, war: GalacticWar): Scene | null {
  const opening = war.events.find((e) => e.systemId);
  if (!opening) return null;
  const nations = new Map(g.empires.map((e) => [e.id, shortNationName(e.name)]));
  const [a, d] = [nations.get(war.aggressorId) ?? 'One nation', nations.get(war.defenderId) ?? 'another'];
  const years = war.endYear - war.startYear;
  const allies = war.aggressorAllyIds.length + war.defenderAllyIds.length;
  const parts = [
    `${a} went to war with ${d}${allies ? `, and ${plural(allies, 'other nation')} joined in` : ''}.`,
    war.ongoing
      ? `After ${plural(war.battles, 'battle')}, the fighting still goes on.`
      : `${war.battles === 1 ? 'One battle settled it' : `It took ${war.battles} battles`}${years > 0 ? ` over ${years} years` : ''}.`,
  ];
  if ((war.deathsBillions ?? 0) >= 1) parts.push(`${deathToll(war.deathsBillions!)} people died.`.replace(/^./, (c) => c.toUpperCase()));
  const worst = landingsIn(war.events)[0]?.f;
  if (worst && worst.attackerDead + worst.defenderDead >= 0.0005) parts.push(`The worst of it was on ${worst.planet}, where ${formatPeople(worst.attackerDead + worst.defenderDead)} soldiers died before it was ${worst.result === 'held' ? 'given up' : 'taken'}.`);
  return {
    id: war.id,
    year: war.startYear,
    title: war.name,
    text: parts.join(' '),
    aftermath: war.ongoing ? undefined : `How it ended: ${war.outcome}.`,
    systemId: opening.systemId,
    empireId: war.aggressorId,
    weight: Math.min(9, 4 + war.battles * 0.35 + (war.decisive ? 1.5 : 0)),
    kind: 'war',
    cast: [war.aggressorId, war.defenderId],
  };
}

/** What became of a nation after an event, worked out from the map of later years. */
function aftermathOf(g: GalaxyData, e: HistoryEvent, counts: Map<number, Map<string, number>>): string | undefined {
  const emp = g.empires.find((x) => x.id === e.empireId);
  if (!emp || emp.crisisId || isAnnexation(e)) return undefined;
  const name = shortNationName(emp.name);
  if (e.category === 'schism' || e.category === 'ftl') {
    if (emp.collapsedYear !== null) return `${name} would last ${plural(emp.collapsedYear - emp.foundedYear, 'year')}.`;
    return g.currentYear - e.year >= 100 ? `${name} still stands ${g.currentYear - e.year} years later.` : undefined;
  }
  if (e.category === 'crisis' || e.category === 'culture' || e.category === 'wilds') return undefined;
  const later = e.year + 200;
  if (later > g.currentYear) return undefined;
  const [now, then] = [counts.get(e.year)?.get(emp.id) ?? 0, counts.get(later)?.get(emp.id) ?? 0];
  if (now < 5) return undefined;
  if (then === 0) return `Two centuries later, ${name} was gone.`;
  if (then <= now * 0.6) return `Two centuries later, ${name} held ${plural(then, 'system')}, down from ${now}.`;
  if (then >= now * 1.6) return `Two centuries later, ${name} had grown from ${now} to ${plural(then, 'system')}.`;
  return undefined;
}

/** Takes the strongest scenes, but turns down ones that repeat what is already in the story. */
function cast(scenes: Scene[], limit: number, spacing: number): Scene[] {
  const chosen: Scene[] = [];
  const pool = [...scenes];
  while (chosen.length < limit && pool.length) {
    let best = -1;
    let bestScore = 1.2;
    pool.forEach((s, i) => {
      const alike = chosen.filter((c) => c.kind === s.kind).length;
      const crowd = chosen.filter((c) => Math.abs(c.year - s.year) < spacing).length;
      const seen = Math.max(0, ...s.cast.map((id) => chosen.filter((c) => c.cast.includes(id)).length));
      const score = s.weight - alike * 0.9 - crowd * 2 - seen * 0.35;
      if (score > bestScore) [best, bestScore] = [i, score];
    });
    if (best < 0) break;
    chosen.push(...pool.splice(best, 1));
  }
  return chosen.sort((a, b) => a.year - b.year);
}

function opening(g: GalaxyData): Omit<StoryBeat, 'chapter'>[] {
  const deep = g.deepTime;
  const first = g.events.find((e) => e.title === 'The First Starflight') ?? g.events.find((e) => e.category === 'ftl');
  const beats: Omit<StoryBeat, 'chapter'>[] = [
    {
      id: 'opening',
      year: 0,
      title: g.name,
      text: deep
        ? `${g.systems.length} charted star systems. Biological life emerged on ${plural(deep.livingWorlds, 'world')}, producing ${plural(deep.sapientWorlds, 'sapient species', 'sapient species')}.${deep.precursor.name ? ` The ${deep.precursor.name.replace(/^The /, '')} previously held this region and left only ruined vaults.` : ''}`
        : `${g.systems.length} charted star systems, with no recorded interstellar travel.`,
    },
  ];
  if (first) beats.push({ id: first.id, year: first.year, title: first.title, text: first.description, systemId: first.systemId, empireId: first.empireId });
  return beats;
}

function present(g: GalaxyData): Omit<StoryBeat, 'chapter'> {
  const counts = liveSystemCounts(g);
  const top = g.empires.filter((e) => !e.crisisId && counts.get(e.id)).sort((a, b) => counts.get(b.id)! - counts.get(a.id)!);
  const wild = wildSystems(g).size;
  const wars = (g.wars ?? []).filter((w) => w.endYear === null);
  const invader = (g.crises ?? []).find((c) => c.endYear === null);
  const parts = [
    top.length
      ? `${plural(top.length, 'nation')} ${top.length === 1 ? 'shares' : 'share'} the stars. ${top[0].name} is the largest, with ${plural(counts.get(top[0].id)!, 'system')}.`
      : 'No active state remains in the surveyed region.',
  ];
  if (wars.length) parts.push(`${wars.length === 1 ? 'One war is' : `${wars.length} wars are`} still being fought.`);
  if (invader) parts.push(`${invader.name} remains active.`);
  if (wild) parts.push(`${plural(wild, 'system')} ${wild === 1 ? 'remains' : 'remain'} unclaimed.`);
  return { id: 'present', year: g.currentYear, title: `${g.focus ? g.name : 'The Galaxy'} in Year ${g.currentYear}`, text: parts.join(' ') };
}

/** Chooses the scenes that tell the history of the galaxy, or of one nation. */
export function buildStory(g: GalaxyData, empireId: string | null = null): Story {
  const nation = g.empires.find((e) => e.id === empireId) ?? null;
  const wars = buildWars(g).filter((w) => !w.minor);
  const eras = buildEras(g, wars);
  const counts = new Map(g.snapshots.map((s) => [s.year, systemCounts(s)]));
  const involves = (e: HistoryEvent) => !nation || e.empireId === nation.id || e.secondaryEmpireId === nation.id;

  const scenes: Scene[] = g.events
    .filter((e) => involves(e) && e.year >= 0)
    .map((e) => ({
      id: e.id, year: e.year, title: e.title, text: e.description, systemId: e.systemId, empireId: e.empireId,
      aftermath: aftermathOf(g, e, counts),
      // In the story of one nation, smaller moments of its own matter more
      weight: drama(e) + (nation && e.empireId === nation.id ? 1 : 0),
      kind: e.category, cast: [e.empireId, e.secondaryEmpireId].filter((x): x is string => !!x && x !== nation?.id),
    }))
    .filter((s) => s.weight > 0);
  for (const w of wars) {
    const sides = [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds];
    if (nation && !sides.includes(nation.id)) continue;
    const scene = warScene(g, w);
    if (scene) scenes.push(nation ? { ...scene, cast: scene.cast.filter((id) => id !== nation.id) } : scene);
  }

  const beats = nation ? nationBeats(g, nation, scenes) : [...opening(g), ...cast(scenes, GALAXY_BEATS, 60), present(g)];
  const chapterAt = (year: number) => [...eras].reverse().find((x) => x.startYear <= year)?.title ?? eras[0]?.title ?? 'Before the stars';
  return {
    title: nation ? nation.name : `The Story of ${g.name}`,
    empireId: nation?.id ?? null,
    beats: beats.map((b): StoryBeat => ({
      id: b.id, year: b.year, chapter: b.id === 'opening' ? 'Before the first starflight' : chapterAt(b.year),
      title: b.title, text: b.text, aftermath: b.aftermath, systemId: b.systemId, empireId: b.empireId,
    })),
  };
}

function nationBeats(g: GalaxyData, nation: Empire, scenes: Scene[]): Omit<StoryBeat, 'chapter'>[] {
  const birth = g.events.find((e) => e.year === nation.foundedYear && (e.category === 'ftl' || e.category === 'schism') && e.empireId === nation.id);
  const start = birth
    ? { id: birth.id, year: birth.year, title: birth.title, text: birth.description, systemId: birth.systemId, empireId: nation.id }
    : { id: 'founding', year: nation.foundedYear, title: `The Founding of ${shortNationName(nation.name)}`, text: nation.lore, systemId: nation.capitalSystemId, empireId: nation.id };
  const held = liveSystemCounts(g).get(nation.id) ?? 0;
  const gone = held === 0 && (nation.collapsedYear !== null || nation.status === 'Extinct');
  const record = gone ? describeFallen(g, nation) : null;
  const end = record
    ? { id: 'fall', year: record.endYear, title: `The End of ${shortNationName(nation.name)}`, text: record.epitaph, systemId: record.lastEvent?.systemId ?? nation.capitalSystemId }
    : {
        id: 'present', year: g.currentYear, title: `${shortNationName(nation.name)} in Year ${g.currentYear}`,
        text: `${nation.name} holds ${plural(held, 'system')}${nation.population?.total ? ` with a recorded population of ${headcount(nation.population.total)}` : ''}.`,
        systemId: nation.capitalSystemId, empireId: nation.id,
      };
  const middle = cast(scenes.filter((s) => s.id !== start.id && s.year >= start.year && s.year <= end.year && !(record && isEnd(s, nation))), NATION_BEATS, 40);
  return [start, ...middle, end];
}

/** The closing scene already tells how a fallen nation ended. */
const isEnd = (s: Scene, nation: Empire) => s.title.includes(`Annexation of ${nation.name}`);
