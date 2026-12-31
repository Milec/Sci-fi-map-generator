import { GOODS } from './goods';
import { companiesIn, COMPANY_KINDS, companyRank, trading, worthText } from './companies';
import { abroadFrom, communitiesOn, communityText, newcomersIn } from './migrants';
import { bandState } from './pirates';
import { dealingsWith, disputeText, hostageText, inForce, PACTS, pactText, PLOTS, plotsOf, plotText } from './diplomacy';
import { cultureOf, rulerRank } from './cultures';
import { CHEMISTRY, foodWeb, healthWord, kinshipText } from './ecology';
import { rootOf, tracerOf } from './causes';
import { calendarOf, dayText, duration, motionOf, seasonText, skyOf, tideText, yearNote } from './astronomy';
import { DEPTHS, SPECIALTIES, specialtyExtras, specialtyName } from './specialties';
import { tierNames } from './focus';
import { armyRank, whereIs } from './armies';
import { landingsIn } from './landings';
import { shipsOf, WARSHIPS, winsOf, wreckPlace } from './navy';
import { skillName, TROOPS } from './troops';
import { battleNote, campaignsOf } from './campaigns';
import { festivalsOf, habitsOf, settingOf, worksOf } from './daily';
import { citiesOf, cityStory } from './cities';
import { crimeWord, LAW_KEYS, LAWS, strataOf } from './law';
import { FACTION_KINDS } from './factions';
import { describeEffects, FEATURES, LIFE, LIFE_STATE, MOON_USES, MYSTERIES, PHENOMENA, POWERS } from './features';
import { customsOf, interestOf, worldNote } from './worlds';
import { HEIR_CUSTOM, HEIR_LAW, houseTitle } from './dynasties';
import { describeLook, describeOrigin, lookOf, NICHES } from './species';
import { houseNote, languageNote, nationNote, noteText, peopleNote, personNote, rulerNote, starNote, type NameNote } from './etymology';
import { shiftNotes, TONGUE_STYLES, tongueName, vocabulary } from './tongue';
import { lineage, reckon, wayOf, waysOf } from './language';
import { ROLES } from './figures';
import { holyWorlds, ISSUES, SHAPES, standsOf } from './religion';
import { figurePortrait, rulerPortrait, speciesPortrait } from '../render/likeness';
import type { PortraitSpec } from '../render/portrait/sitter';
import type { Empire, GalaxyData, HistoryEvent, House, Planet, RegionBase, SpectralClass, StarSystem, TechnologyId, Language, Company, PirateBand, Warship } from '../types/galaxy';
import { buildEras, buildWars, describeFallen, importanceOf, liveSystemCounts, type GalacticEra, type GalacticWar } from './chronicle';
import { currentRuler, RULER_TRAIT_NOTES, rulerName } from './leaders';
import { biomeLabel, deathToll, formatYear, headcount, plural, shortNationName, withArticle } from './narrative';
import { getSystemEmpires } from './ownership';
import { describeTechnology, hasTech, TECH_FIELDS, TECH_IDS, TECHNOLOGIES } from './technology';
import { WILD_KINDS, wildSystems } from './wilds';
import { formatPeople, upper } from './util';

/** An encyclopedia of the galaxy, written from the map and its history. Nothing here is stored. */

export const CODEX_KINDS = {
  nation: 'Nations', ruler: 'Rulers', house: 'Houses', war: 'Wars', species: 'Species', language: 'Languages', faith: 'Faiths', person: 'Notable people', ship: 'Ships', company: 'Companies', band: 'Pirate bands', crop: 'Crops', era: 'Eras',
  technology: 'Technologies', crisis: 'Crises', wild: 'Wild space', federation: 'Federations', region: 'Regions', world: 'Worlds', system: 'Star systems',
} as const;
export type CodexKind = keyof typeof CODEX_KINDS;

export interface CodexEntry {
  /** Kind and id, such as "nation:emp-3" */
  key: string;
  kind: CodexKind;
  name: string;
  /** A few words for lists */
  note: string;
  /** Larger entries come first in lists */
  size: number;
}

/** Text in which the names of other entries become links. */
export type Fact = [label: string, text: string, key?: string];

export interface CodexSection {
  title: string;
  facts?: Fact[];
  paragraphs?: string[];
  events?: { shown: HistoryEvent[]; total: number };
  entries?: string[];
}

export interface CodexPage {
  entry: CodexEntry;
  lead: string;
  facts: Fact[];
  sections: CodexSection[];
  /** Where it is on the map */
  systemId?: string;
  portrait?: PortraitSpec | null;
  /** Set for families, whose tree is drawn on the page */
  houseId?: string;
  /** Set for ships, to draw them */
  ship?: Warship;
  /** Set on wars, to draw the front */
  war?: GalacticWar;
  /** Set when the entry has its own story to play */
  storyOf?: string;
}

export interface Codex {
  entries: CodexEntry[];
  byKey: Map<string, CodexEntry>;
  /** Splits text at the names of entries; `self` is not linked to itself */
  link: (text: string, self?: string) => { text: string; key?: string }[];
  page: (key: string) => CodexPage | null;
}

const EVENTS_SHOWN = 24;
const and = (names: string[]) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`);
const some = (names: string[], most = 8) => (names.length > most ? `${names.slice(0, most).join(', ')}, and ${names.length - most} more` : and(names));
const reign = (from: number, to: number | null) => (to === null ? `since Year ${from}` : from === to ? `in Year ${from}` : `from Year ${from} to ${to}`);

/** The most important of many events, back in order of date. */
function pick(events: HistoryEvent[]) {
  const shown = events
    .map((e, i) => ({ e, i, w: importanceOf(e) }))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .slice(0, EVENTS_SHOWN)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.e);
  return { shown, total: events.length };
}

/** How a world turns, and how its people count time. */
function skyFacts(p: Planet, star: SpectralClass, year: number): Fact[] {
  const m = motionOf(p, star);
  const c = p.populationBillions > 0 ? calendarOf(p, star) : null;
  return [
    ['Day', dayText(m)], ['Year', duration(m.yearDays)], ['Axis tilt', `${m.tilt}°`], ['Seasons', seasonText(p, m)],
    ...(p.hydrospherePct >= 8 ? [['Tides', tideText(skyOf(p, m).tide)] as Fact] : []),
    ...((p.climate?.warming ?? 0) >= 1 ? [['Climate', `${p.climate!.warming.toFixed(1)}°C warmer than before its industry`] as Fact] : []),
    ...(c ? [['Calendar', `${yearNote(c, year)}. ${c.basis}`] as Fact] : []),
    ...(c?.months.length ? [['Months', c.months.map((x) => `${x.name} (${x.meaning})`).join(', ')] as Fact] : []),
  ];
}

/** What lives on a world and what its people eat. */
function lifeFacts(p: Planet, g: GalaxyData): Fact[] {
  const e = p.ecology!;
  const crop = g.crops?.find((c) => c.id === e.crop);
  return [
    ['Native life', `${e.life ? `${healthWord(e)}. ` : ''}${kinshipText(p, g.species)}`],
    ...(crop ? [['Staple crop', upper(crop.name)] as Fact] : []),
    ...(e.fever ? [['Native disease', `${upper(e.fever.name)}, first seen in Year ${e.fever.year}`] as Fact] : []),
    ...(e.invaders ?? []).map((x): Fact => ['Pest', `${x.name}, since Year ${x.since}`]),
    ...foodWeb(p).map((r): Fact => [r.role, `${r.name}: ${r.what}`]),
  ];
}

export function buildCodex(g: GalaxyData): Codex {
  const held = liveSystemCounts(g);
  const empires = new Map(g.empires.map((e) => [e.id, e]));
  const nations = g.empires.filter((e) => !e.crisisId);
  const systems = new Map(g.systems.map((s) => [s.id, s]));
  const species = new Map(g.species.map((s) => [s.id, s]));
  const faiths = new Map((g.faiths ?? []).map((f) => [f.id, f]));
  const wars = new Map(buildWars(g).filter((w) => !w.minor).map((w) => [w.id, w]));
  const eras = new Map(buildEras(g, [...wars.values()]).map((e) => [e.id, e]));
  const crises = new Map((g.crises ?? []).map((c) => [c.id, c]));
  const wilds = new Map((g.wilds ?? []).map((w) => [w.id, w]));
  const wildNow = wildSystems(g);
  const regions = new Map<string, RegionBase & { tier: string }>();
  const tiers = tierNames(g.config);
  for (const q of g.quadrants) regions.set(q.id, { ...q, tier: tiers.quadrant });
  for (const s of g.superSectors) regions.set(s.id, { ...s, tier: tiers.superSector });
  for (const s of g.sectors) regions.set(s.id, { ...s, tier: tiers.sector });
  const nameOf = (id?: string | null) => (id && empires.get(id)?.name) || 'an unknown nation';
  const isGone = (e: Empire) => !held.get(e.id) && (e.collapsedYear !== null || e.status === 'Extinct');

  const entries: CodexEntry[] = [];
  const add = (kind: CodexKind, id: string, name: string, note: string, size: number) => entries.push({ key: `${kind}:${id}`, kind, name, note, size });
  for (const e of nations) {
    add('nation', e.id, e.name, isGone(e) ? `Fell in Year ${e.collapsedYear ?? '?'}` : plural(held.get(e.id) ?? 0, 'system'), held.get(e.id) ?? -1);
  }
  for (const w of wars.values()) add('war', w.id, w.name, w.ongoing ? `Since Year ${w.startYear}` : `Year ${w.startYear}${w.endYear > w.startYear ? `–${w.endYear}` : ''}`, w.battles);
  for (const c of crises.values()) add('crisis', c.id, c.name, c.kind, c.deathsBillions);
  for (const w of wilds.values()) {
    const now = [...wildNow.values()].filter((x) => x === w).length;
    add('wild', w.id, w.name, now ? `${WILD_KINDS[w.kind].label}, ${plural(now, 'system')}` : `${WILD_KINDS[w.kind].label}, tamed`, now);
  }
  for (const id of TECH_IDS) {
    // Empires that fell still count as having known it
    if (!nations.some((e) => hasTech(e, id))) continue;
    const n = nations.filter((e) => !isGone(e) && hasTech(e, id)).length;
    add('technology', id, TECHNOLOGIES[id].name, `${TECH_FIELDS[TECHNOLOGIES[id].field]}, ${n ? `known to ${plural(n, 'nation')}` : 'lost'}`, n);
  }
  for (const f of g.federations ?? []) add('federation', f.id, f.name, plural(f.memberEmpireIds.length, 'member'), f.memberEmpireIds.length);
  for (const f of faiths.values()) {
    const n = nations.filter((e) => e.stateFaithId === f.id && !isGone(e)).length;
    add('faith', f.id, f.name, n ? `${f.kind}, state faith of ${plural(n, 'nation')}` : f.kind, n);
  }
  const people = new Map((g.figures ?? []).map((f) => [f.id, f]));
  for (const f of people.values()) add('person', f.id, f.name, `${ROLES[f.role].label}, ${shortNationName(nameOf(f.empireId))}, ${f.born}–${f.died ?? ''}`, f.fame);
  const ships = new Map((g.warships ?? []).map((w) => [w.id, w]));
  for (const w of ships.values()) add('ship', w.id, w.name, `${WARSHIPS[w.role].label}, ${shortNationName(nameOf(w.empireId))}, ${w.built}–${w.ended?.year ?? ''}`, winsOf(w) * 2 + WARSHIPS[w.role].weight / 5 + (w.ended ? 0 : 0.5));
  const companies = new Map((g.companies ?? []).map((c) => [c.id, c])), bands = new Map((g.bands ?? []).map((b) => [b.id, b]));
  for (const c of companies.values()) add('company', c.id, c.name, `${COMPANY_KINDS[c.kind].label}, ${c.founded}–${c.until ?? ''}`, (trading(c) ? 100 : 0) + c.offices.length + Math.min(50, c.peak / 100));
  for (const b of bands.values()) add('band', b.id, b.name, `Out of ${wilds.get(b.regionId)?.name ?? 'a lost haven'}, ${b.since}–${b.until ?? ''}`, (b.until === undefined ? 100 : 0) + b.prizes);
  const crops = new Map((g.crops ?? []).map((c) => [c.id, c]));
  const fieldsOf = (id: string) => g.systems.flatMap((s) => s.planets).filter((p) => p.ecology?.crop === id && p.populationBillions > 0);
  for (const c of crops.values()) {
    const n = fieldsOf(c.id).length;
    add('crop', c.id, upper(c.name), n ? `Grown on ${plural(n, 'world')}` : 'No longer grown', n);
  }
  const languages = new Map((g.languages ?? []).map((l) => [l.id, l]));
  const spokenOn = (id: string) => g.systems.flatMap((s) => s.planets).filter((p) => p.speech?.id === id);
  for (const l of languages.values()) {
    const n = spokenOn(l.id).reduce((sum, p) => sum + p.populationBillions, 0);
    add('language', l.id, l.name, l.trade && l.trade.until === undefined ? 'Active trade language' : n > 0 ? `First language of ${headcount(n)} people` : `Extinct since Year ${l.until ?? l.trade?.until ?? '?'}`, n);
  }
  for (const s of species.values()) {
    const n = nations.filter((e) => e.speciesId === s.id && !isGone(e)).length;
    add('species', s.id, s.name, n ? `${s.archetype}, ${plural(n, 'nation')}` : s.archetype, n);
  }
  for (const e of nations) {
    for (const r of e.rulers ?? []) {
      add('ruler', r.id, rulerName(r), `${r.title}, ${shortNationName(e.name)}, ${r.endedYear === null ? `since ${r.accededYear}` : `${r.accededYear}–${r.endedYear}`}`, r.endedYear === null ? 1000 + (held.get(e.id) ?? 0) : Math.abs((r.systemsAtEnd ?? 0) - r.systemsAtStart));
    }
  }
  const houses = new Map((g.houses ?? []).filter((h) => empires.has(h.empireId)).map((h) => [h.id, h]));
  for (const h of houses.values()) {
    const name = upper(houseTitle(h)), reigns = h.people.filter((p) => p.rulerId).length;
    add('house', h.id, name, `${shortNationName(nameOf(h.empireId))}, ${h.status === 'Ruling' ? 'in power' : h.status.toLowerCase()}, ${plural(reigns, 'ruler')}`, (h.status === 'Ruling' ? 1000 : 0) + reigns);
  }
  for (const e of eras.values()) add('era', e.id, e.title, `Year ${e.startYear}–${e.ongoing ? 'now' : e.endYear}`, -e.startYear);
  for (const r of regions.values()) add('region', r.id, r.name, r.tier, r.tier === tiers.quadrant ? 2 : r.tier === tiers.superSector ? 1 : 0);
  // Every world has a character, but only those with people or a riddle have a story
  const worlds = new Map(g.systems.flatMap((s) => s.planets).filter((p) => p.character && (p.populationBillions > 0 || (p.character.mystery?.step ?? 0) > 0)).map((p) => [p.id, p]));
  for (const p of worlds.values()) add('world', p.id, p.name, worldNote(p), interestOf(p));
  for (const s of g.systems) add('system', s.id, s.name, s.empireId ? nameOf(s.empireId) : wildNow.get(s.id)?.name ?? 'Unclaimed', s.isCapital ? 100 : s.planets.length);

  const byKey = new Map(entries.map((e) => [e.key, e]));
  // Eras are phrases that ordinary sentences use, so they are only linked from their own list
  const names = new Map<string, string>();
  const learn = (name: string, key: string) => name.length > 2 && !names.has(name) && names.set(name, key);
  // Ships share their names with people, places, and plain words, so they are only known by "the"
  for (const e of entries) if (e.kind !== 'era' && e.kind !== 'ship') learn(e.name, e.key);
  for (const s of g.systems) for (const f of s.formerNames ?? []) learn(f.name, `system:${s.id}`);
  for (const c of crops.values()) learn(c.name, `crop:${c.id}`);
  for (const e of nations) for (const r of e.rulers ?? []) learn(r.name, `ruler:${r.id}`);
  for (const e of entries) if (e.kind === 'war' || e.kind === 'wild' || e.kind === 'crisis' || e.kind === 'band') learn(e.name.replace(/^The /, 'the '), e.key);
  /** A people and the nation it founded often share a name */
  const peoples = new Map<string, string>();
  for (const e of nations) {
    const short = shortNationName(e.name);
    const taken = names.get(short);
    if (taken?.startsWith('species:')) {
      peoples.set(short, taken);
      names.set(short, `nation:${e.id}`);
    } else learn(short, `nation:${e.id}`);
  }
  for (const h of houses.values()) if (h.kind !== 'royal') learn(houseTitle(h), `house:${h.id}`);
  for (const w of ships.values()) if (!names.has(w.name)) for (const the of ['the', 'The']) learn(`${the} ${w.name}`, `ship:${w.id}`);
  const pattern = names.size
    ? new RegExp(`(?<![\\p{L}\\d-])(?:${[...names.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\d-])`, 'gu')
    : null;

  const link: Codex['link'] = (text, self) => {
    const out: { text: string; key?: string }[] = [];
    let at = 0;
    for (const m of pattern ? text.matchAll(pattern) : []) {
      // "The Erulites" are the people, and "Erulites" alone is the nation
      const key = (/\b(?:the|their)\s$/i.test(text.slice(0, m.index)) && peoples.get(m[0])) || names.get(m[0])!;
      if (key === self) continue;
      if (m.index > at) out.push({ text: text.slice(at, m.index) });
      out.push({ text: m[0], key });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  };

  const keysOf = (kind: CodexKind, ids: string[]) => ids.map((id) => `${kind}:${id}`).filter((k) => byKey.has(k));
  const warsOf = (id: string) =>
    [...wars.values()].filter((w) => [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].includes(id));

  /** Links to the page of the language, when there is one */
  const nameFact = (n: NameNote | undefined): Fact[] => (n ? [n.languageId ? ['Name', noteText(n), `language:${n.languageId}`] : ['Name', noteText(n)]] : []);
  const worldPage = (p: Planet): Omit<CodexPage, 'entry'> => {
    const c = p.character!;
    const local = customsOf(p);
    const home = systems.get(p.systemId)!;
    const told = g.events.filter((e) => e.systemId === p.systemId && (e.title.includes(p.name) || e.description.includes(p.name)));
    const trade = p.specialty;
    const bold: Fact[] = [
      ...(trade ? [[specialtyName(trade.kind, p.biome), `${SPECIALTIES[trade.kind].what} ${DEPTHS[trade.depth].word}, since Year ${trade.since}. (${[describeEffects(SPECIALTIES[trade.kind].fx, DEPTHS[trade.depth].by), ...specialtyExtras(trade.kind, trade.depth)].join(', ')})${trade.trouble ? ` ${trade.trouble.name} since Year ${trade.trouble.since}.` : ''}`] as Fact] : []),
      ...(c.phenomenon ? [['Happening now', `${PHENOMENA[c.phenomenon.kind].name}, since Year ${c.phenomenon.since}. ${PHENOMENA[c.phenomenon.kind].what}`] as Fact] : []),
      ...c.features.map((id): Fact => [FEATURES[id].name.replace(/^The /, ''), `${FEATURES[id].note} (${describeEffects(FEATURES[id].fx)})`]),
      ...(c.life ? [['Wildlife', `${upper(c.life.name)}. ${LIFE[c.life.kind].what}. ${LIFE_STATE[c.life.state]}${c.life.year !== undefined ? ` in Year ${c.life.year}` : ''}.`] as Fact] : []),
      ...(c.mystery ? [[MYSTERIES[c.mystery.kind].name.replace(/^The /, ''), c.mystery.answer ?? MYSTERIES[c.mystery.kind].steps[Math.min(2, c.mystery.step)]] as Fact] : []),
    ];
    return {
      lead: `${p.name} is ${withArticle(biomeLabel(p.biome).toLowerCase())} world in ${home.name}${p.colonyEmpireId ? `, held by ${nameOf(p.colonyEmpireId)}` : ''}.${c.renown ? ` It is known as “${c.renown.title}”. ${c.renown.why}` : ''}`,
      systemId: p.systemId,
      facts: [
        ['Star system', home.name, `system:${home.id}`],
        ...(p.colonyEmpireId ? [['Held by', nameOf(p.colonyEmpireId), `nation:${p.colonyEmpireId}`] as Fact] : []),
        ['People', p.populationBillions > 0 ? headcount(p.populationBillions) : 'None'],
        ...(p.holy ? [['Holy place', `${p.holy.name}. ${p.holy.why}`] as Fact] : []),
        ...(local ? [['Custom', local.custom] as Fact, ['Known for', local.exported] as Fact] : []),
        ...p.moons.filter((m) => m.use).map((m): Fact => [m.name, `${m.useName}, ${MOON_USES[m.use!].label.toLowerCase()}`]),
      ],
      sections: [
        ...(bold.length ? [{ title: 'World Details', facts: bold }] : []),
        { title: 'Days & Seasons', facts: skyFacts(p, home.spectralClass, g.currentYear) },
        ...(p.ecology && (p.ecology.life || p.ecology.crop) ? [{ title: 'Life & Food', facts: lifeFacts(p, g) }] : []),
        ...(p.speech && languages.has(p.speech.id) ? [{ title: 'Language', facts: [
          ['First language', languages.get(p.speech.id)!.name, `language:${p.speech.id}`],
          ...(p.speech.second ? [['Second language', languages.get(p.speech.second)?.name ?? '', `language:${p.speech.second}`] as Fact] : []),
          ...(p.speech.before ? [['Spoken before', `${languages.get(p.speech.before)?.name}, until Year ${p.speech.since}`, `language:${p.speech.before}`] as Fact] : []),
        ] as Fact[] }] : []),
        ...(communitiesOn(g, p.id).length ? [{ title: 'Communities from abroad', facts: communitiesOn(g, p.id).map((m): Fact => [m.name, communityText(g, m), `nation:${m.from}`]) }] : []),
        ...(p.cities?.length ? [{ title: 'Cities', facts: citiesOf([{ ...home, planets: [p] }]).map(({ city, people }): Fact => [city.name, `${people > 0 ? `${headcount(people)} people. ` : ''}${cityStory(g, city).map((l) => l.text).join('. ')}.`]) }] : []),
        ...(c.powers?.length ? [{ title: 'Local powers', facts: c.powers.map((w): Fact => [w.name.replace(/^The /, ''), `${POWERS[w.kind].label} led by ${w.chief}, founded in Year ${w.since}. ${POWERS[w.kind].what}.`]) }] : []),
        ...(c.annals.length ? [{ title: 'History', facts: c.annals.map((a): Fact => [`Year ${a.year}`, a.text]) }] : []),
        ...(told.length ? [{ title: 'Galactic Events', events: pick(told) }] : []),
      ],
    };
  };

  const tracer = tracerOf(g);
  const nationPage = (e: Empire): Omit<CodexPage, 'entry'> => {
    const ruler = currentRuler(e);
    const people = species.get(e.speciesId);
    const capital = systems.get(e.capitalSystemId);
    const mine = g.events.filter((x) => x.empireId === e.id || x.secondaryEmpireId === e.id);
    const gone = isGone(e);
    const rank = nations.filter((x) => (held.get(x.id) ?? 0) > (held.get(e.id) ?? 0)).length + 1;
    const origin = mine.find((x) => x.category === 'schism' && x.empireId === e.id && x.year === e.foundedYear);
    const start = origin
      ? `${e.name} broke away from ${nameOf(origin.secondaryEmpireId)} in Year ${e.foundedYear}.`
      : `${e.name} was founded in Year ${e.foundedYear}${people ? ` by the ${people.name}` : ''}.`;
    const now = gone
      ? describeFallen(g, e).epitaph
      : `It holds ${plural(held.get(e.id) ?? 0, 'system')}${rank === 1 ? ', more than any other nation' : ''}${e.population?.total ? `, and ${headcount(e.population.total)} people live there` : ''}.`;
    const facts: Fact[] = [...nameFact(nationNote(g, e)), ['Government', e.governmentSubType ?? e.government], ['Values', [...new Set(e.ethics)].join(', ')]];
    if (capital) facts.push([gone ? 'Last capital' : 'Capital', capital.name]);
    if (people) facts.push(['Founding species', people.name, `species:${people.id}`]);
    if (ruler && !gone) facts.push(['Ruler', `${ruler.title} ${ruler.name}`]);
    if (e.stateFaithId && faiths.has(e.stateFaithId)) facts.push(['State faith', faiths.get(e.stateFaithId)!.name]);
    if (!gone) {
      const fed = (g.federations ?? []).find((f) => f.id === e.federationId);
      if (fed) facts.push(['Federation', fed.name]);
      if (e.overlordId) facts.push(['Subject of', nameOf(e.overlordId)]);
      if (e.vassalIds?.length) facts.push(['Subjects', some(e.vassalIds.map(nameOf))]);
      if (e.allies.length) facts.push(['Allies', some(e.allies.map(nameOf))]);
      if (e.rivals.length) facts.push(['Rivals', some(e.rivals.map(nameOf))]);
    }
    const heirs = g.events.filter((x) => x.category === 'schism' && x.secondaryEmpireId === e.id && x.empireId).map((x) => x.empireId!);
    const sections: CodexSection[] = [{ title: 'History', events: pick(mine) }];
    // The last thing that happened to it with reasons on record, followed back to where it started
    const end = gone && [...mine].reverse().find((x) => x.empireId === e.id && tracer.why(x).length > 0 && x.year >= (e.collapsedYear ?? 0) - 100);
    if (end) {
      const why = tracer.why(end).map((c) => c.text.charAt(0).toLowerCase() + c.text.slice(1));
      const line = [...rootOf(tracer, end).map((x) => x.event), end];
      sections.unshift({ title: 'Why it fell', paragraphs: [`Reasons on record for its last days: ${why.join('; ')}.`], events: { shown: line, total: line.length } });
    }
    if (e.rulers?.length) sections.push({ title: 'Rulers', entries: keysOf('ruler', e.rulers.map((r) => r.id).reverse()) });
    const fought = warsOf(e.id);
    if (fought.length) sections.push({ title: 'Wars', entries: keysOf('war', fought.map((w) => w.id).reverse()) });
    const armies = gone ? [] : (g.armies ?? []).filter((a) => a.empireId === e.id).sort(armyRank);
    if (e.forces && armies.length) {
      facts.push(['Under arms', `${headcount(e.forces.field)} in field armies, ${headcount(e.forces.garrisons)} in garrisons`]);
      sections.push({ title: 'Armies', facts: armies.slice(0, 12).map((a): Fact => [a.name, `${TROOPS[a.kind].label}, ${headcount(a.troops)} strong, ${skillName(a.skill).toLowerCase()}, ${whereIs(g, a)}. Raised in Year ${a.raised}.${a.honors.length ? ` ${[...a.honors].reverse().slice(0, 3).map((h) => `${h.text} (${h.year})`).join('. ')}.` : ''}`, a.leaderId && g.figures?.some((f) => f.id === a.leaderId) ? `person:${a.leaderId}` : undefined]) });
    }
    const navy = gone ? (g.warships ?? []).filter((w) => w.empireId === e.id && winsOf(w) > 0).slice(0, 8) : shipsOf(g, e.id);
    const between = dealingsWith(g, e.id);
    const signed = between.flatMap((d) => d.pacts.map((p) => ({ p, other: d.sides.find((id) => id !== e.id)! }))).sort((a, b) => Number(!inForce(a.p)) - Number(!inForce(b.p)) || b.p.since - a.p.since).slice(0, 12);
    if (signed.length) sections.push({ title: 'Treaties', facts: signed.map(({ p, other }): Fact => [nameOf(other), `${PACTS[p.kind].label}. ${pactText(g, p)}`, `nation:${other}`]) });
    const quarrels = between.flatMap((d) => d.disputes).sort((a, b) => b.since - a.since).slice(0, 8);
    if (quarrels.length) sections.push({ title: 'Border disputes', facts: quarrels.map((x): Fact => { const t = disputeText(g, x); return [systems.get(x.systemId)?.name ?? 'A distant star', `${t.what}${t.end ? ` ${t.end}` : ''}`]; }) });
    const surety = between.flatMap((d) => d.hostages);
    if (surety.length) sections.push({ title: 'Hostages', facts: surety.map((h): Fact => [h.name, hostageText(g, h)]) });
    const plots = plotsOf(g, e.id).filter((p) => p.exposed !== undefined).slice(0, 10);
    if (plots.length) sections.push({ title: 'Affairs of state', facts: plots.map((p): Fact => [`Year ${p.year}`, `${PLOTS[p.kind]}. ${plotText(g, p)} Made public in Year ${p.exposed}.`]) });
    const houses = (g.companies ?? []).filter((c) => c.first.empireId === e.id || companiesIn(g, e.id).includes(c)).sort(companyRank).slice(0, 12);
    if (houses.length) sections.push({ title: 'Companies', entries: keysOf('company', houses.map((c) => c.id)) });
    const away = abroadFrom(g, e.id), came = newcomersIn(g, e.id);
    if (away.length || came.length) sections.push({ title: 'Migrants', facts: [...came.slice(0, 6), ...away.slice(0, 6)].map((c): Fact => [c.name, `${communityText(g, c)} On ${systems.get(c.systemId)?.planets.find((p) => p.id === c.planetId)?.name ?? 'a lost world'}.`, `system:${c.systemId}`]) });
    if (navy.length) sections.push({ title: gone ? 'Ships it was known for' : 'Named ships', entries: keysOf('ship', navy.map((w) => w.id)) });
    if (e.laws && !gone) {
      const l = e.laws, m = l.movement;
      sections.push({ title: 'Law and society', facts: [
        ...LAW_KEYS.map((k): Fact => [LAWS[k].label, `${LAWS[k].of[l.level[k]].name}. ${LAWS[k].of[l.level[k]].text}${l.since[k] !== undefined ? `, since Year ${l.since[k]}` : ''}`]),
        ...strataOf(e).map((s): Fact => [s.name, `${Math.max(1, Math.round(s.share * 100))}% of the people. ${s.note}`]),
        ['Crime', crimeWord(l.crime)],
        ...(m ? [['Asking for change', `${upper(m.name)}, since Year ${m.since}`, m.leaderId && g.figures?.some((f) => f.id === m.leaderId) ? `person:${m.leaderId}` : undefined] as Fact] : []),
      ] });
    }
    if (!gone && e.factions?.length) {
      sections.push({ title: 'Factions', facts: [...e.factions].sort((a, b) => b.support - a.support).map((f): Fact => [f.name, `${FACTION_KINDS[f.kind].label}, followed by ${Math.round(f.support * 100)}% of the people${f.ruling ? ' and now in power' : ''}. Approval of the government: ${f.approval} out of 100${f.mood[0] ? ` (${f.mood.slice(0, 2).map(([why]) => why.charAt(0).toLowerCase() + why.slice(1)).join('; ')})` : ''}.`]) });
    }
    const known = (g.figures ?? []).filter((f) => f.empireId === e.id).sort((a, b) => b.fame - a.fame);
    if (known.length) sections.push({ title: 'Notable people', entries: keysOf('person', known.slice(0, 24).map((f) => f.id)) });
    if (!gone && e.authority !== 'Gestalt' && e.speech) sections.push({ title: 'Festivals', facts: festivalsOf(g, e).map((d): Fact => [d.name, `${d.when ? `${d.when}. ` : ''}${d.what}.`]) });
    const works = worksOf(g, e.id).slice(0, 12);
    if (works.length) sections.push({ title: 'Great works', facts: works.map(({ by, work: w }): Fact => [w.title, `${upper(w.kind)} by ${by.name}, Year ${w.year}`, `person:${by.id}`]) });
    if (heirs.length) sections.push({ title: 'Nations that broke away', entries: keysOf('nation', [...new Set(heirs)]) });
    if (e.technologies?.length) {
      sections.push({ title: 'Technologies', facts: e.technologies.map((t): Fact => [`Year ${t.year}`, `${TECHNOLOGIES[t.id]?.name ?? t.id}. ${describeTechnology(t.id)}.${t.from && t.how ? ` ${t.how === 'carried' ? 'Brought by migrants and merchants from' : `${upper(t.how)} ${t.how === 'taught' ? 'by' : 'from'}`} ${nameOf(t.from)}.` : ''}`]) });
    }
    return { lead: `${start} ${now}`, facts, sections, systemId: gone ? undefined : e.capitalSystemId, storyOf: e.id };
  };

  const rulerPage = (id: string): Omit<CodexPage, 'entry'> | null => {
    const e = nations.find((x) => x.rulers?.some((r) => r.id === id));
    if (!e) return null;
    const i = e.rulers!.findIndex((r) => r.id === id);
    const r = e.rulers![i];
    const end = r.endedYear ?? g.currentYear;
    const during = g.events.filter((x) => (x.empireId === e.id || x.secondaryEmpireId === e.id) && x.year >= r.accededYear && x.year < Math.max(end, r.accededYear + 1));
    const change = r.systemsAtEnd === null ? 0 : r.systemsAtEnd - r.systemsAtStart;
    const lead = [
      `${rulerName(r)} ${r.endedYear === null ? 'has been' : 'was'} ${r.title} of ${e.name} ${reign(r.accededYear, r.endedYear)}.`,
      r.formerOffice ? `Before that, ${r.name} was ${r.formerOffice}.` : '',
      r.endedYear === null ? '' : change > 0 ? `The nation grew by ${plural(change, 'system')} in that time.` : change < 0 ? `The nation lost ${plural(-change, 'system')} in that time.` : 'Its borders held.',
    ].filter(Boolean).join(' ');
    const facts: Fact[] = [...nameFact(rulerNote(g, e, r)), ['Nation', e.name], ['Title', r.title]];
    const h = houses.get(r.houseId ?? ''), p = h?.people.find((x) => x.id === r.personId);
    if (h) facts.push(['Family', upper(houseTitle(h)), `house:${h.id}`]);
    else if (r.house) facts.push(['House', r.house]);
    if (p) facts.push(['Born', `Year ${p.born}${r.accededYear > p.born ? `, took office aged ${r.accededYear - p.born}` : ''}`]);
    if (r.regent) facts.push(['Regent', `${upper(r.regent)}, until Year ${r.regentUntil}`]);
    if (r.faction) facts.push(['Faction', r.faction]);
    if (r.exit) facts.push(['End of reign', r.exit]);
    if (i > 0) facts.push(['Came after', rulerName(e.rulers![i - 1])]);
    if (e.rulers![i + 1]) facts.push(['Followed by', rulerName(e.rulers![i + 1])]);
    const fought = warsOf(e.id).filter((w) => w.startYear <= end && w.endYear >= r.accededYear);
    const sections: CodexSection[] = [];
    if (r.traits.length) sections.push({ title: 'Character', facts: r.traits.map((t): Fact => [t, RULER_TRAIT_NOTES[t]]) });
    if (during.length) sections.push({ title: 'In those years', events: pick(during) });
    if (fought.length) sections.push({ title: 'Wars', entries: keysOf('war', fought.map((w) => w.id)) });
    return { lead, facts, sections, portrait: rulerPortrait(g, e, r) };
  };

  const housePage = (h: House): Omit<CodexPage, 'entry'> => {
    const nation = empires.get(h.empireId)!, title = houseTitle(h);
    const reigns = (nation.rulers ?? []).filter((r) => r.houseId === h.id);
    const parent = houses.get(h.branchOf ?? ''), branches = [...houses.values()].filter((x) => x.branchOf === h.id);
    const matches = h.people.filter((p) => p.kin && p.origin).map((p): Fact => [`Year ${p.wedYear}`, `${p.name}, ${p.origin}`, `house:${p.kin!.houseId}`]);
    const missing = h.people.filter((p) => p.lost !== undefined && !p.origin);
    const living = h.people.filter((p) => !p.origin && !p.moved && p.died === null && (p.lost === undefined || p.returned !== undefined)).length;
    const custom = nation.governmentSubType === 'Absolute Autocracy' ? wayOf(g.languages, nation, 'inheritance')?.heir : undefined;
    const law = custom ? `The throne stays in the family. ${HEIR_CUSTOM[custom]}` : HEIR_LAW[nation.governmentSubType ?? ''];
    const told = g.events.filter((e) => e.empireId === h.empireId && (e.title.includes(`House ${h.name}`) || e.description.includes(`House ${h.name}`)));
    const end = { Ruling: `It holds power today.`, 'Out of power': isGone(nation) ? `${nation.name} no longer exists, and the family rules nothing.` : `It lost power in Year ${h.outSince}, and still has a claim.`, Faded: `It was last a contender for power in Year ${h.endedYear}.`, Extinct: `Its line ended in Year ${h.endedYear}.` }[h.status];
    return {
      lead: `${upper(title)} ${parent ? `split from ${houseTitle(parent)} and ` : ''}came to power in ${nation.name} in Year ${h.foundedYear}. ${end}`,
      facts: [
        ...nameFact(houseNote(g, h)), ['Nation', nation.name, `nation:${nation.id}`], ['Rulers', plural(reigns.length, 'reign')], ...(living ? [['Living members', `${living} on record`] as Fact] : []),
        ...(h.kind === 'royal' && law ? [['Succession', law] as Fact] : []),
        ...(species.has(h.speciesId) ? [['Species', species.get(h.speciesId)!.name, `species:${h.speciesId}`] as Fact] : []),
      ],
      houseId: h.id,
      sections: [
        ...(reigns.length ? [{ title: 'Rulers', entries: keysOf('ruler', reigns.map((r) => r.id).reverse()) }] : []),
        ...(h.feuds.length ? [{ title: 'Feuds', facts: h.feuds.map((f): Fact => [`Year ${f.since}${f.endedYear !== undefined ? `–${f.endedYear}` : ' to now'}`, `${upper(houses.has(f.houseId) ? houseTitle(houses.get(f.houseId)!) : 'a forgotten house')}, over ${f.cause}`, houses.has(f.houseId) ? `house:${f.houseId}` : undefined]) }] : []),
        ...(matches.length ? [{ title: 'Royal marriages', facts: matches }] : []),
        ...(missing.length ? [{ title: 'Missing members', facts: missing.map((p): Fact => [p.name, `Disappeared in Year ${p.lost}.${p.claimant === undefined ? ' Never found.' : ` A claimant appeared in Year ${p.claimant} and was ${p.returned !== undefined ? 'accepted' : 'executed'}.`}`]) }] : []),
        ...(branches.length ? [{ title: 'Branches', entries: keysOf('house', branches.map((x) => x.id)) }] : []),
        ...(told.length ? [{ title: 'History', events: pick(told) }] : []),
      ],
    };
  };

  /** Everyone who led a fleet in a war and is remembered for it. */
  const commandersOf = (w: GalacticWar): CodexSection[] => {
    const led = new Map<string, number>();
    for (const e of w.events) for (const id of e.battle?.leaders ?? []) if (id && people.has(id)) led.set(id, (led.get(id) ?? 0) + 1);
    return led.size ? [{ title: 'Commanders', facts: [...led].sort((a, b) => b[1] - a[1]).map(([id, n]): Fact => [people.get(id)!.name, `${shortNationName(nameOf(people.get(id)!.empireId))}, led ${n} ${n === 1 ? 'battle' : 'battles'}`, `person:${id}`]) }] : [];
  };

  const courseOf = (w: GalacticWar): CodexSection[] => {
    const run = campaignsOf(w.events, people, systems), treaty = g.wars?.find((x) => x.id === w.id)?.treaty;
    const ground = landingsIn(w.events).slice(0, 8);
    const hard = w.events.map((e): Fact => [`${e.title}, Year ${e.year}`, upper(battleNote(e))]).filter((f) => f[1]);
    return [
      ...(run.length ? [{ title: 'Campaigns', facts: run.map((c): Fact => [c.name, `${c.from === c.to ? `Year ${c.from}` : `Years ${c.from}–${c.to}`}. ${nameOf(c.by)} attacked in ${plural(c.battles.length, 'battle')}, taking ${c.taken ? plural(c.taken, 'system') : 'no territory'}.`, c.leaderId && people.has(c.leaderId) ? `person:${c.leaderId}` : undefined]) }] : []),
      ...(ground.length ? [{ title: 'On the ground', facts: ground.map(({ e, f }): Fact => [`${f.planet}, Year ${e.year}`, `${f.result === 'held' ? 'Held' : 'Taken'} after ${plural(f.days, 'day')}. ${headcount(f.landed)} landed against ${headcount(f.defended)}, and ${headcount(f.attackerDead + f.defenderDead)} died. ${f.why}.${f.allies?.length ? ` Soldiers of ${f.allies.map((id) => shortNationName(nameOf(id))).join(' and ')} took part.` : ''}`]) }] : []),
      ...(treaty?.length ? [{ title: 'Terms of peace', paragraphs: treaty.map((c, i) => `${i + 1}. ${c.text}.`) }] : []),
      ...(hard.length ? [{ title: 'Strength and supply', facts: hard }] : []),
    ];
  };
  const warPage = (w: GalacticWar): Omit<CodexPage, 'entry'> => ({
    lead: `${nameOf(w.aggressorId)} went to war with ${nameOf(w.defenderId)} in Year ${w.startYear}. ${w.ongoing ? 'The fighting has not ended.' : `${upper(w.outcome)}.`}`,
    facts: [
      ...(w.goal ? [['Aim', w.goal] as Fact] : []),
      ['Years', w.ongoing ? `${w.startYear} to the present` : w.endYear > w.startYear ? `${w.startYear}–${w.endYear}` : `${w.startYear}`],
      ['Attacker', some([w.aggressorId, ...w.aggressorAllyIds].map(nameOf))],
      ['Defender', some([w.defenderId, ...w.defenderAllyIds].map(nameOf))],
      ['Battles won', `${w.aggressorWins} by the attacker, ${w.defenderWins} by the defender`],
      ...((w.deathsBillions ?? 0) >= 1 ? [['Dead', deathToll(w.deathsBillions!)] as Fact] : []),
    ],
    war: w,
    sections: [...courseOf(w), ...commandersOf(w), { title: 'Course of the war', events: { shown: w.events, total: w.events.length } }],
    systemId: w.events.find((e) => e.systemId)?.systemId,
  });

  const speciesPage = (id: string): Omit<CodexPage, 'entry'> => {
    const s = species.get(id)!;
    const home = systems.get(s.homeSystemId);
    const world = home?.planets.find((p) => p.id === s.homeworldPlanetId);
    const parent = s.parentSpeciesId ? species.get(s.parentSpeciesId) : undefined;
    let people = 0;
    for (const p of g.systems.flatMap((x) => x.planets)) people += p.populationBillions * (p.demographics?.[id] ?? 0);
    const m = s.milestones;
    const facts: Fact[] = [...nameFact(peopleNote(g, s)), ['Kind', s.archetype], ['Traits', s.traits.join(', ') || 'None'], ['Values', s.ethics.join(', ')]];
    if (world) facts.push(['Homeworld', `${world.name}, ${withArticle(biomeLabel(world.biome).toLowerCase())} world`]);
    if (people > 0.05) facts.push(['Living today', headcount(people)]);
    const look = lookOf(s), origin = describeOrigin(s);
    if (s.niche) facts.push(['Way of life', NICHES[s.niche].label]);
    if (s.climate) facts.push(['Preferred climate', biomeLabel(s.climate)]);
    const culture = cultureOf(s.tongue?.culture);
    if (culture) facts.push(['Culture', `Resembles the ${culture.label} one of Earth`]);
    if (s.tongue) facts.push(['First language', culture ? tongueName(s.tongue) : `${tongueName(s.tongue)}. ${TONGUE_STYLES[s.tongue.style].note}`]);
    const kin = g.species.filter((x) => x.parentSpeciesId === id);
    const own = nations.filter((e) => e.speciesId === id);
    const sections: CodexSection[] = [{ title: 'Appearance', paragraphs: [describeLook(s.archetype, look)] }];
    if (origin) sections.push({ title: 'Origin', paragraphs: [origin] });
    const spoken = [...languages.values()].filter((l) => l.speciesId === id);
    if (spoken.length) sections.push({ title: 'Languages', entries: keysOf('language', spoken.map((l) => l.id)) });
    else if (s.tongue) sections.push({ title: `Some words of ${tongueName(s.tongue)}`, facts: vocabulary(s.tongue).map(([meaning, word]): Fact => [word, meaning]) });
    if (m && !parent) {
      const steps: [string, number | null][] = [['Microbes', m.microbes], ['Complex life', m.complexLife], ['First thoughts', m.sapience], ['Farming', m.agriculture], ['Industry', m.industry], ['The atom', m.atomic], ['Starflight', m.starflight]];
      sections.push({ title: 'The long road up', facts: steps.filter((x): x is [string, number] => x[1] !== null && x[1] <= g.currentYear).map(([label, year]): Fact => [label, upper(formatYear(year))]) });
    }
    if (own.length) sections.push({ title: 'Nations', entries: keysOf('nation', own.map((e) => e.id)) });
    if (kin.length) sections.push({ title: 'Peoples descended from them', entries: keysOf('species', kin.map((x) => x.id)) });
    return {
      lead: parent
        ? `The ${s.name} descend from the ${parent.name}, and became a people of their own ${s.emergedYear >= 0 ? `in Year ${s.emergedYear}` : 'long ago'}.`
        : `The ${s.name} ${home ? `arose at ${home.name}` : 'arose on a world now forgotten'}${s.ftlYear !== null ? ` and reached the stars in Year ${s.ftlYear}` : ' and have never left it'}.`,
      facts, sections, systemId: home?.id, portrait: speciesPortrait(s),
    };
  };

  const faithPage = (id: string): Omit<CodexPage, 'entry'> => {
    const f = faiths.get(id)!;
    const worlds = g.systems.flatMap((s) => s.planets).filter((p) => p.faithId === id).length;
    const sects = [...faiths.values()].filter((x) => x.parentFaithId === id);
    const followers = nations.filter((e) => e.stateFaithId === id && !isGone(e));
    const d = f.doctrine, founder = people.get(f.founderId ?? '');
    const facts: Fact[] = [['Kind', d ? `${f.kind}, ${SHAPES[d.shape].label.toLowerCase()}` : f.kind], ...(founder ? [['Founder', founder.name, `person:${founder.id}`] as Fact] : []), ['Began at', systems.get(f.originSystemId)?.name ?? 'an unknown star'], ['Most common on', plural(worlds, 'world')]];
    if (f.parentFaithId && faiths.has(f.parentFaithId)) facts.push(['Broke away from', `${faiths.get(f.parentFaithId)!.name}${f.splitOver ? `, over ${ISSUES[f.splitOver].ask}` : ''}`, `faith:${f.parentFaithId}`]);
    const sections: CodexSection[] = [];
    if (d) {
      facts.push(['Clergy', `${d.clergy.title}. ${d.clergy.how}`]);
      sections.push({ title: f.kind === 'Religion' ? 'Cosmology' : 'Founding doctrine', paragraphs: [d.creation, `${f.kind === 'Religion' ? 'After death' : 'On death'}: ${d.after}`] });
      sections.push({ title: SHAPES[d.shape].figures, facts: d.figures.map((x): Fact => { const n = personNote(g, x.name, d.nameIn); return [x.name, `${x.of}${n ? ` (${noteText(n)})` : ''}`]; }) });
      sections.push({ title: 'What it holds', facts: standsOf(d).map((s): Fact => [s.label, `${s.name}. ${s.text}`]) });
      sections.push({ title: 'Holy days', facts: d.holyDays.map((x): Fact => [x.name, `${x.what}. About ${Math.round(x.at * 100)}% of the way through the year`]) });
    }
    const holy = holyWorlds(g.systems, id);
    if (holy.length) sections.push({ title: 'Holy worlds', facts: holy.map((x): Fact => [x.planet.name, `${x.holy.name}. ${x.holy.why}${x.holy.pilgrims >= 0.1 ? ` ${formatPeople(x.holy.pilgrims / 1000)} pilgrims a year.` : ''}${x.holy.faithIds.length > 1 ? ` Also claimed by ${x.holy.faithIds.filter((y) => y !== id).map((y) => faiths.get(y)?.name).filter(Boolean).join(' and ')}.` : ''}`, `world:${x.planet.id}`]) });
    if (followers.length) sections.push({ title: 'Nations that follow it', entries: keysOf('nation', followers.map((e) => e.id)) });
    if (sects.length) sections.push({ title: 'Sects', entries: keysOf('faith', sects.map((x) => x.id)) });
    const told = g.events.filter((e) => e.id === f.event || e.title.includes(f.name) || (e.category === 'culture' && e.description.includes(f.name)));
    if (told.length) sections.push({ title: 'History', events: pick(told) });
    return { lead: `Founded in Year ${f.foundedYear} in the territory of ${nameOf(f.founderEmpireId)}. It teaches: “${f.tenet}”`, facts, sections, systemId: f.originSystemId };
  };

  const personPage = (id: string): Omit<CodexPage, 'entry'> => {
    const f = people.get(id)!, home = systems.get(f.systemId), world = home?.planets.find((p) => p.id === f.planetId);
    const faith = faiths.get(f.faithId ?? ''), age = (f.died ?? g.currentYear) - f.born;
    const told = f.deeds.flatMap((d) => g.events.find((e) => e.id === d.event) ?? []);
    return {
      lead: `${f.name} was ${withArticle(ROLES[f.role].label.toLowerCase())} of ${nameOf(f.empireId)}, born in Year ${f.born}${home ? ` ${world ? `on ${world.name}` : `at ${home.name}`}` : ''}. ${f.died === null ? `They are ${age} years old.` : `They died in Year ${f.died}, aged ${age}.`}`,
      systemId: f.systemId, portrait: figurePortrait(g, f),
      facts: [
        ...nameFact(personNote(g, f.name, f.nameIn ?? f.speciesId)), ['Nation', nameOf(f.empireId), `nation:${f.empireId}`],
        ...(species.has(f.speciesId) ? [['Species', species.get(f.speciesId)!.name, `species:${f.speciesId}`] as Fact] : []),
        ...(f.kin && houses.has(f.kin.houseId) ? [['Family', houseTitle(houses.get(f.kin.houseId)!), `house:${f.kin.houseId}`] as Fact] : []),
        ['Character', f.trait], ...(f.record ? [['Battles', `${f.record[0]} won, ${f.record[1]} lost`] as Fact] : []),
        ...(faith ? [['Faith', faith.name, `faith:${faith.id}`] as Fact] : []), ...(f.fate ? [['End', f.fate] as Fact] : []),
      ],
      sections: [
        ...(f.deeds.length ? [{ title: 'Life', facts: f.deeds.map((d): Fact => [`Year ${d.year}`, d.text]) }] : []),
        ...(f.works?.length ? [{ title: 'Works', facts: f.works.map((w): Fact => [w.title, `${upper(w.kind)}, Year ${w.year}${w.about ? `. About: ${g.events.find((e) => e.id === w.about)?.title ?? 'events now forgotten'}` : ''}`]) }] : []),
        ...(told.length ? [{ title: 'In the record', events: pick(told) }] : []),
      ],
    };
  };

  const shipPage = (w: Warship): Omit<CodexPage, 'entry'> => {
    const what = WARSHIPS[w.role].label.toLowerCase(), fleet = g.fleets.find((f) => f.id === w.fleetId), admiral = people.get(fleet?.leaderId ?? ''), wins = winsOf(w);
    const told = [...new Set([w.told, ...w.log.map((l) => l.event), w.ended?.event, w.wreck?.found?.event])].flatMap((id) => g.events.find((e) => e.id === id) ?? []);
    const secret = w.ended?.how === 'vanished' && !w.wreck?.found;
    return {
      lead: `The ${w.name} ${w.ended ? 'was' : 'is'} ${withArticle(what)} of ${nameOf(w.empireId)}${w.builtBy !== w.empireId ? `, built by ${nameOf(w.builtBy)}` : ''}. It was launched from ${w.yard} in Year ${w.built}${w.ended ? '' : fleet ? ` and ${fleet.flagshipId === w.id ? 'leads' : 'sails with'} the ${fleet.name.replace(/^The /, '')}` : ''}.${wins ? ` It has ${plural(wins, 'victory', 'victories')} to its name.` : ''}${w.ended ? ` ${w.ended.text} in Year ${w.ended.year}, ${w.ended.year > w.built ? `after ${plural(w.ended.year - w.built, 'year')}` : 'on its first voyage'}.` : ''}`,
      systemId: w.wreck?.systemId ?? fleet?.systemId ?? (systems.has(w.yardId) ? w.yardId : undefined), ship: w,
      facts: [
        ...(w.meaning ? [['Name', `${languages.get(typeof w.nameIn === 'string' ? w.nameIn : '')?.name ?? 'The word'} for “${upper(w.meaning)}”`] as Fact] : []),
        ...(w.after ? [['Named for', upper(w.after)] as Fact] : []), ['Kind', WARSHIPS[w.role].label], ['Nation', nameOf(w.empireId), `nation:${w.empireId}`],
        ...(admiral && !w.ended ? [['Sails under', admiral.name, `person:${admiral.id}`] as Fact] : []),
        ...(w.wreck ? [['Wreck', `${upper(wreckPlace(g, w))}${w.wreck.found ? `, found in Year ${w.wreck.found.year}` : secret ? '. Nobody knows this yet' : ''}`] as Fact] : []),
      ],
      sections: [
        { title: 'Service', facts: w.log.map((l): Fact => [`Year ${l.year}`, l.text]) },
        ...(told.length ? [{ title: 'In the record', events: pick(told) }] : []),
      ],
    };
  };

  const logged = (log: { year: number; text: string; event?: string }[]): CodexSection[] => {
    const told = [...new Set(log.map((l) => l.event))].flatMap((id) => g.events.find((e) => e.id === id) ?? []);
    return [{ title: 'History', facts: log.map((l): Fact => [`Year ${l.year}`, l.text]) }, ...(told.length ? [{ title: 'In the record', events: pick(told) }] : [])];
  };
  const companyPage = (c: Company): Omit<CodexPage, 'entry'> => {
    const founder = people.get(c.founderId ?? ''), open = trading(c), first = empires.get(c.first.empireId);
    const at = [...new Set(c.offices.map((id) => systems.get(id)?.empireId).filter((id): id is string => !!id))];
    return {
      lead: `${c.name} ${open ? 'is' : 'was'} ${withArticle(COMPANY_KINDS[c.kind].label.toLowerCase())}, chartered at ${systems.get(c.first.systemId)?.name ?? 'a lost system'} in ${nameOf(c.first.empireId)} in Year ${c.founded}.${open ? ` It is worth ${worthText(c.worth)} and has ${plural(c.offices.length, 'office')}.` : ` It ended in Year ${c.until}.`}${c.outlived !== undefined && first ? ` It has outlived the nation that chartered it.` : ''}`,
      systemId: systems.has(c.seatId) ? c.seatId : undefined,
      facts: [
        ['Business', COMPANY_KINDS[c.kind].what], ...(c.good ? [['Deals in', GOODS[c.good].name] as Fact] : []),
        ...(founder ? [['Founder', founder.name, `person:${founder.id}`] as Fact] : []),
        ...(open ? [['Head office', systems.get(c.seatId)?.name ?? 'Unknown', `system:${c.seatId}`] as Fact, ['Under the laws of', nameOf(c.hostId), `nation:${c.hostId}`] as Fact] : []),
        ['Worth at its height', worthText(c.peak)],
      ],
      sections: [
        ...(open && at.length > 1 ? [{ title: 'Works in', entries: keysOf('nation', at) }] : []),
        ...logged(c.log), ...(open ? [{ title: 'Offices', entries: keysOf('system', c.offices) }] : []),
      ],
    };
  };
  const bandPage = (b: PirateBand): Omit<CodexPage, 'entry'> => {
    const chief = people.get(b.captainId ?? ''), home = wilds.get(b.regionId), stolen = [...ships.values()].filter((w) => w.bandId === b.id);
    return {
      lead: `${b.name} ${b.until === undefined ? 'are' : 'were'} pirates. ${bandState(g, b)}`,
      systemId: home && systems.has(home.lairSystemId) ? home.lairSystemId : undefined, ...(chief && { portrait: figurePortrait(g, chief) }),
      facts: [...(home ? [['Haven', home.name, `wild:${home.id}`] as Fact] : []), ...(chief ? [[b.until === undefined ? 'Captain' : 'Last captain', chief.name, `person:${chief.id}`] as Fact] : []), ['Great raids', `${b.prizes}`]],
      sections: [...(stolen.length ? [{ title: 'Stolen warships', entries: keysOf('ship', stolen.map((w) => w.id)) }] : []), ...logged(b.log)],
    };
  };

  const languagePage = (id: string): Omit<CodexPage, 'entry'> => {
    const l = languages.get(id)!, all = [...languages.values()];
    const parent = languages.get(l.parent ?? ''), other = languages.get(l.mixed ?? ''), first = species.get(l.speciesId), home = systems.get(l.homeId);
    const on = spokenOn(id), people = on.reduce((n, p) => n + p.populationBillions, 0);
    const official = nations.filter((e) => e.speech?.id === id && !isGone(e));
    const kids = all.filter((x) => x.parent === id), sisters = parent ? all.filter((x) => x.parent === parent.id && x !== l) : [];
    const loans = new Map(l.loans.map((x) => [x.meaning, x]));
    const word = (of: Language, i: number) => vocabulary(of.tongue)[i][1];
    // The word a language took from another stays in the other's sounds
    const words = vocabulary(l.tongue).map(([meaning, own], i): Fact => {
      const loan = loans.get(meaning), from = loan && languages.get(loan.from);
      if (from) return [word(from, i), `${meaning}, borrowed from ${from.name} around Year ${loan.year}`];
      const kin = [parent, ...sisters.slice(0, 2)].filter((x): x is Language => !!x && word(x, i) !== own);
      return [own, `${meaning}${kin.length ? ` (${kin.map((x) => `${x.name} ${word(x, i)}`).join(', ')})` : ''}`];
    });
    const told = mentions(l.name).filter((e) => e.category === 'culture');
    const line = lineage(l, all), culture = cultureOf(l.tongue.culture);
    const said = (titles: string) => titles.split('/').join(' or ');
    return {
      lead: other
        ? `${l.name} grew up in the ports as a mixture of ${parent?.name ?? 'one language'} and ${other.name}. ${l.trade?.until === undefined ? 'Few people speak it at home, and almost every pilot speaks it at work.' : `It fell out of commercial use in Year ${l.trade.until}.`}`
        : parent
          ? `${l.name} grew out of ${parent.name}, and has counted as a language of its own since Year ${l.since}.${l.until !== undefined ? ` Its last native speaker died in Year ${l.until}.` : ''}`
          : `${l.name} was the language of the ${first?.name ?? 'first settlers'} before they left ${home?.name ?? 'home'}.${l.until !== undefined ? ` Its last native speaker died in Year ${l.until}.` : ''}`,
      facts: [
        ...(languageNote(g, l) ? [['Name', `“${languageNote(g, l)}”`] as Fact] : []),
        culture ? ['Culture', `Resembles the ${culture.label} one of Earth`] : ['Sound', `${TONGUE_STYLES[l.tongue.style].label}. ${TONGUE_STYLES[l.tongue.style].note}`],
        ...(line.length > 1 ? [['Descent', line.map((x) => x.name).join(' › ')] as Fact] : []),
        ['First language of', people > 0 ? `${headcount(people)} people on ${plural(on.length, 'world')}` : 'No living speakers'],
        ...(l.peak > people * 1.2 ? [['Most speakers', `${headcount(l.peak)} people`] as Fact] : []),
        ...(home ? [['Spoken best at', home.name, `system:${home.id}`] as Fact] : []),
        ...(l.trade ? [['Trade tongue', `Year ${l.trade.since}–${l.trade.until ?? 'now'}`] as Fact] : []),
        ['Dates', reckon(l, g.currentYear)],
      ],
      sections: [
        { title: 'Some words', facts: words },
        ...(culture ? [{ title: 'Titles', facts: (['crown', 'state', 'arms', 'faith', 'trade'] as const).map((r): Fact => [said(culture.rulers[r]), upper(culture.rulers[r].split('/').map((t) => rulerRank(t)).join(' or '))]) }] : []),
        ...(shiftNotes(l.tongue).length ? [{ title: 'How its sounds changed', paragraphs: [`${shiftNotes(l.tongue).join('. ')}.`] }] : []),
        ...(other ? [] : [{ title: 'Laws and customs', facts: waysOf(l).map((w): Fact => {
          const c = l.changes?.filter((x) => x.key === w.key).at(-1), from = c?.from && languages.get(c.from);
          return [w.label, `${w.text}${c ? ` (since Year ${c.year}${from ? `, taken from speakers of ${from.name}` : ''})` : ''}`];
        }) }]),
        { title: 'Everyday life', facts: habitsOf(settingOf(g, l)).map((h): Fact => [h.label, `${h.text}${h.why ? ` (${h.why.charAt(0).toLowerCase()}${h.why.slice(1)})` : ''}`]) },
        ...(official.length ? [{ title: 'Official in', entries: keysOf('nation', official.map((e) => e.id)) }] : []),
        ...(kids.length ? [{ title: 'Languages that grew out of it', entries: keysOf('language', kids.map((x) => x.id)) }] : []),
        ...(told.length ? [{ title: 'History', events: pick(told) }] : []),
      ],
      systemId: home?.id,
    };
  };

  const cropPage = (id: string): Omit<CodexPage, 'entry'> => {
    const c = crops.get(id)!;
    const fields = fieldsOf(id), first = species.get(c.speciesId), home = systems.get(first?.homeSystemId ?? '');
    const eaters = new Map<string, number>();
    for (const p of fields) if (p.colonyEmpireId) eaters.set(p.colonyEmpireId, (eaters.get(p.colonyEmpireId) ?? 0) + 1);
    const told = mentions(c.name);
    return {
      lead: `${upper(c.name)} fed the ${first?.name ?? 'first farmers'}${home ? ` of ${home.name}` : ''} long before they reached the stars.${c.spread !== undefined ? ` Other peoples took it up from Year ${c.spread}.` : ''}`,
      facts: [
        ...(first ? [['First grown by', first.name, `species:${first.id}`] as Fact] : []),
        ['Grows best in', { dry: 'Dry climates', wet: 'Mild and wet climates', cold: 'Cold climates' }[c.climate]], ['Chemistry', CHEMISTRY[c.chemistry].note],
        ['Grown on', plural(fields.length, 'world')], ['Feeds', headcount(fields.reduce((n, p) => n + p.populationBillions, 0))],
        ...(c.blight ? [[c.blight.until > g.currentYear ? 'Blighted since' : 'Last blight', `Year ${c.blight.since}${c.blight.until > g.currentYear ? '' : `–${c.blight.until}`}`] as Fact] : []),
      ],
      sections: [
        ...(told.length ? [{ title: 'History', events: pick(told) }] : []),
        ...(eaters.size ? [{ title: 'Nations that grow it', entries: keysOf('nation', [...eaters].sort((a, b) => b[1] - a[1]).map(([x]) => x)) }] : []),
      ],
      systemId: home?.id,
    };
  };

  const mentions = (name: string) => {
    const bare = name.replace(/^The /, '');
    return g.events.filter((e) => e.title.includes(bare) || e.description.includes(bare));
  };

  const systemPage = (s: StarSystem): Omit<CodexPage, 'entry'> => {
    const holders = getSystemEmpires(s);
    const wild = wildNow.get(s.id);
    // Who held the star, from the maps of past years
    const reigns: { id: string; from: number; to: number }[] = [];
    for (const snap of g.snapshots) {
      const owner = snap.systemOwners[s.id];
      const last = reigns[reigns.length - 1];
      if (!owner) continue;
      if (last?.id === owner && last.to >= snap.year - 25) last.to = snap.year;
      else reigns.push({ id: owner, from: snap.year, to: snap.year });
    }
    const sector = regions.get(s.sectorId);
    const facts: Fact[] = [...nameFact(starNote(g, s)), ['Star', `Class ${s.spectralClass}`], ['Worlds', `${s.planets.length}`], ['Held by', holders.length ? some(holders.map(nameOf)) : wild ? wild.name : 'Unclaimed']];
    if (sector) facts.push([tiers.sector, sector.name]);
    for (const f of s.formerNames ?? []) { const n = starNote(g, f); facts.push(['Once called', `${f.name}${n ? ` (${noteText(n)})` : ''}, until Year ${f.until}`]); }
    const sections: CodexSection[] = [];
    if (s.lore) sections.push({ title: 'Notes', paragraphs: [s.lore] });
    sections.push({
      title: 'Worlds',
      facts: s.planets.map((p): Fact => [p.name, `${upper(biomeLabel(p.biome).toLowerCase())}${p.colonyEmpireId ? `, settled by ${nameOf(p.colonyEmpireId)}` : ''}${p.populationBillions >= 0.05 ? `, ${headcount(p.populationBillions)} people` : ''}${p.character?.renown ? `, “${p.character.renown.title}”` : ''}`, ...(worlds.has(p.id) ? [`world:${p.id}`] : [])] as unknown as Fact),
    });
    if (reigns.length) sections.push({ title: 'Who held it', facts: reigns.map((r): Fact => [r.to >= g.currentYear ? `Year ${r.from} on` : r.from === r.to ? `Year ${r.from}` : `Year ${r.from}–${r.to}`, nameOf(r.id)]) });
    const here = g.events.filter((e) => e.systemId === s.id);
    if (here.length) sections.push({ title: 'What happened here', events: pick(here) });
    const lead = `${s.name} is ${s.isCapital && s.empireId ? `the capital of ${nameOf(s.empireId)}` : holders.length > 1 ? `shared by ${some(holders.map(nameOf))}` : s.empireId ? `held by ${nameOf(s.empireId)}` : wild ? `part of ${wild.name.replace(/^The /, 'the ')}, and remains unsettled` : 'a star that no nation claims'}.`;
    return { lead, facts, sections, systemId: s.id };
  };

  const regionPage = (r: RegionBase & { tier: string }): Omit<CodexPage, 'entry'> => {
    const inside = g.systems.filter((s) => [s.quadrantId, s.superSectorId, s.sectorId].includes(r.id));
    const count = new Map<string, number>();
    for (const s of inside) if (s.empireId) count.set(s.empireId, (count.get(s.empireId) ?? 0) + 1);
    const lords = [...count].sort((a, b) => b[1] - a[1]);
    const wild = new Set(inside.map((s) => wildNow.get(s.id)?.id).filter((x): x is string => !!x));
    const parts = [...regions.values()].filter((x) =>
      r.tier === tiers.quadrant ? g.superSectors.some((s) => s.id === x.id && s.quadrantId === r.id)
      : r.tier === tiers.superSector && g.sectors.some((s) => s.id === x.id && s.superSectorId === r.id));
    const sections: CodexSection[] = [];
    if (r.lore) sections.push({ title: 'Notes', paragraphs: [r.lore] });
    if (lords.length) sections.push({ title: 'Who holds it', facts: lords.map(([id, n]): Fact => [plural(n, 'system'), nameOf(id)]) });
    if (wild.size) sections.push({ title: 'Wild space', entries: keysOf('wild', [...wild]) });
    if (parts.length) sections.push({ title: 'Parts', entries: keysOf('region', parts.map((x) => x.id)) });
    if (r.tier === tiers.sector) sections.push({ title: 'Star systems', entries: keysOf('system', inside.map((s) => s.id)) });
    return {
      lead: `${r.name} is a ${r.tier.toLowerCase()} of ${plural(inside.length, 'star system')}. ${lords.length ? `${nameOf(lords[0][0])} holds the most of it.` : 'No nation has settled there.'}`,
      facts: [], sections, systemId: undefined,
    };
  };

  const eraPage = (e: GalacticEra): Omit<CodexPage, 'entry'> => ({
    lead: e.summary,
    facts: [['Years', `${e.startYear} to ${e.ongoing ? 'the present' : e.endYear}`]],
    sections: [
      { title: 'Turning points', events: { shown: e.highlights, total: e.highlights.length } },
      ...(e.wars.length ? [{ title: 'Wars that began then', entries: keysOf('war', e.wars.map((w) => w.id)) }] : []),
    ],
  });

  const technologyPage = (id: TechnologyId): Omit<CodexPage, 'entry'> => {
    const def = TECHNOLOGIES[id];
    const since = (e: Empire) => e.technologies!.find((t) => t.id === id)!.year;
    const knowers = nations.filter((e) => hasTech(e, id)).sort((a, b) => since(a) - since(b));
    const [first] = knowers;
    const next = TECH_IDS.filter((x) => TECHNOLOGIES[x].requires === id);
    const told = g.events.filter((e) => e.category === 'technology' && e.title.endsWith(` of ${def.name}`));
    const names = (ids: TechnologyId[]) => and(ids.map((x) => TECHNOLOGIES[x].name));
    const holds = knowers.filter((e) => !isGone(e));
    return {
      lead: `${def.story} ${first.name} ${isGone(first) ? 'learned' : 'has known'} it ${isGone(first) ? 'in' : 'since'} Year ${since(first)}, ${isGone(first) ? 'before' : 'longer than'} any other nation.`,
      facts: [
        ['Field', TECH_FIELDS[def.field]], ['Effect', `${describeTechnology(id)}.`], ['Tech level needed', `${def.minLevel}`],
        ...(def.requires ? [['Builds on', names([def.requires])] as Fact] : []),
        ...(next.length ? [['Leads to', names(next)] as Fact] : []),
        ...(def.rulesOut ? [['Rules out', names([def.rulesOut])] as Fact] : []),
        ...(def.favoredBy ? [['Favored by', `${and(def.favoredBy)} nations`] as Fact] : []),
        ...(def.shunnedBy ? [['Refused by', `${and(def.shunnedBy)} nations`] as Fact] : []),
      ],
      sections: [
        ...(told.length ? [{ title: 'History', events: pick(told) }] : []),
        ...(holds.length ? [{ title: 'Known to', entries: keysOf('nation', holds.map((e) => e.id)) }] : []),
      ],
    };
  };

  const page: Codex['page'] = (key) => {
    const entry = byKey.get(key);
    if (!entry) return null;
    const id = key.slice(entry.kind.length + 1);
    const make = (): Omit<CodexPage, 'entry'> | null => {
      switch (entry.kind) {
        case 'nation': return nationPage(empires.get(id)!);
        case 'ruler': return rulerPage(id);
        case 'war': return warPage(wars.get(id)!);
        case 'house': return housePage(houses.get(id)!);
        case 'species': return speciesPage(id);
        case 'faith': return faithPage(id);
        case 'person': return personPage(id);
        case 'ship': return shipPage(ships.get(id)!);
        case 'company': return companyPage(companies.get(id)!);
        case 'band': return bandPage(bands.get(id)!);
        case 'language': return languagePage(id);
        case 'crop': return cropPage(id);
        case 'era': return eraPage(eras.get(id)!);
        case 'technology': return technologyPage(id as TechnologyId);
        case 'region': return regionPage(regions.get(id)!);
        case 'system': return systemPage(systems.get(id)!);
        case 'world': return worldPage(worlds.get(id)!);
        case 'crisis': {
          const c = crises.get(id)!;
          return {
            lead: `${c.name} began at ${systems.get(c.originSystemId)?.name ?? 'an unknown star'} in Year ${c.startYear}${c.endYear === null ? ' and has not been stopped' : ` and ended in Year ${c.endYear}`}.${c.returned ? ' It was the same force that destroyed the precursors.' : ''}`,
            facts: [['Kind', c.kind], ['Dead', `${upper(deathToll(c.deathsBillions).replace(/ of$/, ''))}`]],
            sections: [{ title: 'History', events: pick(mentions(c.name)) }],
            systemId: c.originSystemId,
          };
        }
        case 'wild': {
          const w = wilds.get(id)!;
          const kind = WILD_KINDS[w.kind];
          const now = [...wildNow].filter(([, x]) => x === w).map(([sid]) => sid);
          const told = mentions(w.name);
          return {
            lead: `${kind.about} ${now.length ? `${w.name} still covers ${plural(now.length, 'system')}.` : `Settlers opened it up${w.endYear !== null ? ` in Year ${w.endYear}` : ''}.`}`,
            facts: [
              ['Kind', kind.label], [w.kind === 'Nebula' || w.kind === 'Dead Zone' ? 'Cause' : 'Home to', w.dweller],
              ['Known since', w.sinceYear > 0 ? `Year ${w.sinceYear}` : 'Before history'], ['To settle it', kind.barrier], ['Reward', kind.reward],
              ...(w.lostExpeditions ? [['Expeditions lost', `${w.lostExpeditions}`] as Fact] : []),
            ],
            sections: [
              ...([...bands.values()].some((b) => b.regionId === w.id) ? [{ title: 'Who sails from it', entries: keysOf('band', [...bands.values()].filter((b) => b.regionId === w.id).map((b) => b.id)) }] : []),
              ...(told.length ? [{ title: 'History', events: pick(told) }] : []),
              ...(now.length ? [{ title: 'Star systems', entries: keysOf('system', now) }] : []),
            ],
            systemId: systems.has(w.lairSystemId) ? w.lairSystemId : undefined,
          };
        }
        case 'federation': {
          const f = (g.federations ?? []).find((x) => x.id === id)!;
          return {
            lead: `${f.name} was founded in Year ${f.foundedYear}. ${nameOf(f.leaderEmpireId)} leads it.`,
            facts: [['Kind', f.type], ['Cohesion', `${Math.round(f.cohesion)}%`]],
            sections: [...(f.lore ? [{ title: 'Notes', paragraphs: [f.lore] }] : []), { title: 'Members', entries: keysOf('nation', f.memberEmpireIds) }],
            systemId: empires.get(f.leaderEmpireId)?.capitalSystemId,
          };
        }
      }
    };
    const made = make();
    return made && { entry, ...made };
  };

  return { entries, byKey, link, page };
}
