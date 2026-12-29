import { bookMap } from '../render/bookMap';
import { buildEmblemSVG } from '../render/emblem';
import { treeSVG } from '../render/familyTree';
import { ATTACK, DEFEND, drawFront, frontOf, sideNames } from '../render/frontMap';
import type { PortraitSpec } from '../render/portrait/sitter';
import { escapeXml } from '../render/svgText';
import { administrationOf, holderText } from '../sim/administration';
import { buildEras, buildWars, importanceOf, liveSystemCounts, partitionEmpires, type GalacticWar } from '../sim/chronicle';
import { citiesOf, cityStory } from '../sim/cities';
import { buildCodex, type Codex, type CodexKind, type Fact } from '../sim/codex';
import { fashionOf, habitsOf, settingOf } from '../sim/daily';
import { houseTitle } from '../sim/dynasties';
import { noteText, personNote, rulerNote, starNote } from '../sim/etymology';
import { formatYear, headcount, shortNationName } from '../sim/narrative';
import { SPECIALTIES, specialtyName } from '../sim/specialties';
import { vocabulary } from '../sim/tongue';
import { percent, upper } from '../sim/util';
import { interestOf } from '../sim/worlds';
import { DEFAULT_LAYERS, type Empire, type GalaxyData, type HistoryEvent, type House } from '../types/galaxy';
import { buildGalaxySVG } from './exporters';

/**
 * A book about a galaxy or about one nation in it. Most of what it says comes from the codex, so the
 * two never disagree. It is put together once as plain data, and then written as a page or as Markdown.
 */

export const CHAPTERS = {
  map: 'Overview & Map', eras: 'Major Eras', nations: 'Active States', fallen: 'Extinct States', land: 'Territory & Government', peoples: 'Populations & Cultures', life: 'Daily Life & Culture',
  faiths: 'Religions & Faiths', wars: 'Major Conflicts', rulers: 'Heads of State', families: 'Dynasties', people: 'Notable Figures', places: 'Worlds & Cities', wild: 'Wild Space & Crises', timeline: 'Chronology', words: 'Languages & Etymology',
} as const;
export type ChapterId = keyof typeof CHAPTERS;
const GALAXY: ChapterId[] = ['map', 'eras', 'nations', 'fallen', 'peoples', 'faiths', 'wars', 'families', 'people', 'places', 'wild', 'timeline', 'words'];
const NATION: ChapterId[] = ['map', 'land', 'peoples', 'life', 'faiths', 'rulers', 'families', 'wars', 'people', 'places', 'timeline', 'words'];
export const chaptersFor = (empireId: string | null): ChapterId[] => (empireId ? NATION : GALAXY);

type Block =
  | { kind: 'text'; text: string; lead?: boolean }
  | { kind: 'head'; text: string }
  | { kind: 'facts'; facts: Fact[] }
  | { kind: 'events'; events: HistoryEvent[]; total: number }
  | { kind: 'list'; items: { name: string; note?: string; key?: string }[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'figure'; svg: string; caption?: string; width?: number; key?: { color: string; label: string }[] };
interface Article { key?: string; title: string; note?: string; picture?: string; blocks: Block[] }
interface Chapter { id: ChapterId; title: string; intro?: string; articles: Article[] }
export interface Book { title: string; subtitle: string; emblem?: string; map: string; chapters: Chapter[]; codex: Codex; faces: Faces }

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const text = (t: string): Block => ({ kind: 'text', text: t });
const head = (t: string): Block => ({ kind: 'head', text: t });
/** Says what was left out, so that nobody takes a selection for the whole */
const most = <T>(all: T[], n: number, what: string): [T[], string | undefined] => [all.slice(0, n), all.length > n ? `Showing the ${n} most prominent of ${all.length} ${what}.` : undefined];

/**
 * Portraits are turned into pictures at the end, so a book is written with the place of each held by a number. `wanted`
 * lists the ones that a finished page needs, and `placePortraits` puts them in.
 */
const HELD = /"data:portrait,(\d+)\/(\d+)"/g;
class Faces {
  readonly list: PortraitSpec[] = [];
  private readonly known = new Map<string, number>();
  hold(spec: PortraitSpec, width: number): string {
    const key = JSON.stringify(spec);
    if (!this.known.has(key)) { this.known.set(key, this.list.length); this.list.push(spec); }
    return `data:portrait,${width}/${this.known.get(key)}`;
  }
}
export interface WantedPortrait { key: string; spec: PortraitSpec; width: number }
export const wantedPortraits = (book: Book, html: string): WantedPortrait[] => [...new Map([...html.matchAll(HELD)].map(([, width, i]) => [`${width}/${i}`, { key: `${width}/${i}`, spec: book.faces.list[+i], width: +width }])).values()];
const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
export const placePortraits = (html: string, urls: Map<string, string>) => html.replace(HELD, (_, width: string, i: string) => `"${urls.get(`${width}/${i}`) ?? EMPTY}"`);

interface Source { codex: Codex; faces: Faces }
interface Taking { skip?: string[]; events?: number; only?: string[] }
/** An article of the codex as a part of the book. */
function article({ codex, faces }: Source, key: string, { skip = [], only, events = 8 }: Taking = {}): Article[] {
  const page = codex.page(key);
  if (!page) return [];
  const blocks: Block[] = [{ kind: 'text', text: page.lead, lead: true }];
  if (page.facts.length) blocks.push({ kind: 'facts', facts: page.facts });
  for (const s of page.sections) {
    if (skip.some((t) => s.title === t || s.title.startsWith(`${t} of `)) || (only && !only.includes(s.title))) continue;
    blocks.push(head(s.title), ...(s.paragraphs ?? []).map(text));
    if (s.facts?.length) blocks.push({ kind: 'facts', facts: s.facts });
    if (s.entries?.length) blocks.push({ kind: 'list', items: s.entries.map((k) => ({ name: codex.byKey.get(k)!.name, note: codex.byKey.get(k)!.note, key: k })) });
    if (s.events) {
      const shown = s.events.shown.map((e, i) => ({ e, i })).sort((a, b) => importanceOf(b.e) - importanceOf(a.e) || a.i - b.i).slice(0, events).sort((a, b) => a.i - b.i).map((x) => x.e);
      blocks.push({ kind: 'events', events: shown, total: s.events.total });
    }
  }
  return [{ key, title: page.entry.name, picture: page.portrait ? faces.hold(page.portrait, 200) : undefined, blocks }];
}

const treeOf = (g: GalaxyData, faces: Faces, h: House): Block[] => {
  const root = h.people.find((p) => !p.parents && !p.origin) ?? h.people[0];
  if (!root || h.people.length < 3) return [];
  const face = (spec: PortraitSpec) => faces.hold(spec, 128);
  // The founder's line, or the last few generations of a family too large for a page
  const ruler = [...h.people].reverse().find((p) => p.rulerId && !p.origin);
  let top = root, drawn = treeSVG(g, h, top, 4, face);
  if (ruler && (drawn.width > 1700 || ruler !== root)) {
    top = ruler;
    for (let i = 0; i < 2; i++) top = h.people.find((p) => p.id === top.parents?.[0]) ?? top;
    const near = treeSVG(g, h, top, 3, face);
    if (drawn.width > 1700 || near.width < drawn.width) drawn = near;
  }
  return [{ kind: 'figure', svg: drawn.svg, width: drawn.width, caption: `Genealogical chart of ${top.name}${top === root ? '' : ' (branch line)'}. Gold borders indicate reigning rulers.` }];
};

const warArticle = (g: GalaxyData, source: Source, w: GalacticWar): Article[] => {
  const made = article(source, `war:${w.id}`, { skip: ['Strength and supply'], events: 10 });
  const front = frontOf(g, w);
  if (made[0] && front) {
    const before = front.years[0], drawn = drawFront(g, front, before, { paper: true, every: true });
    made[0].blocks.splice(1, 0, {
      kind: 'figure', svg: drawn.svg, caption: `Territory held by both sides in Year ${before}, showing all offensives of the conflict${drawn.failed ? '. Dashed arrows mark repulsed assaults' : ''}.`,
      key: [{ color: ATTACK, label: sideNames(g, front.attackers) }, { color: DEFEND, label: sideNames(g, front.defenders) }],
    });
  }
  return made;
};

const byWeight = (codex: Codex, kind: CodexKind) => codex.entries.filter((e) => e.kind === kind).sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));
const ids = (list: { key: string }[]) => list.map((e) => e.key);

/** Puts a book together. `chapters` leaves some of them out; by default it has them all. */
export function buildBook(g: GalaxyData, empireId: string | null = null, chapters: ChapterId[] = chaptersFor(empireId)): Book {
  const codex = buildCodex(g), source: Source = { codex, faces: new Faces() }, held = liveSystemCounts(g);
  const e = empireId ? g.empires.find((x) => x.id === empireId) : undefined;
  if (empireId && !e) throw new Error('Specified polity not found in galaxy data.');
  const wars = buildWars(g).filter((w) => !w.minor);
  const nameOf = (id?: string | null) => g.empires.find((x) => x.id === id)?.name ?? 'Unclaimed';
  const emblem = (x: Empire) => `data:image/svg+xml,${encodeURIComponent(buildEmblemSVG(x, g.species.find((s) => s.id === x.speciesId), 160))}`;
  const land = e ? g.systems.filter((s) => s.empireId === e.id || s.planets.some((p) => p.colonyEmpireId === e.id)) : g.systems;
  const worlds = land.flatMap((s) => s.planets).filter((p) => (e ? p.colonyEmpireId === e.id : p.populationBillions > 0));
  const alive = !e || (held.get(e.id) ?? 0) > 0;
  const languages = new Map((g.languages ?? []).map((l) => [l.id, l]));
  const count = <K,>(list: (K | undefined)[]) => {
    const n = new Map<K, number>();
    for (const k of list) if (k !== undefined) n.set(k, (n.get(k) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  };

  const make: Record<ChapterId, () => Omit<Chapter, 'id' | 'title'>> = {
    map: () => {
      if (!e) {
        const big = buildGalaxySVG({ ...g, style: { preset: 'print' } }, { ...DEFAULT_LAYERS, galacticDust: false, nebulae: false, tradeRoutes: false, militaryFleets: false, tradeFleets: false, starLabels: false, battles: false }, g.currentYear);
        const { living } = partitionEmpires(g);
        return {
          articles: [{
            title: g.name, blocks: [
              // The page brings the font once for all its drawings
              { kind: 'figure', svg: big.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/ width="2048" height="2048"/, ''), caption: `${g.name}, Year ${g.currentYear} post-FTL.` },
              { kind: 'facts', facts: [
                ['Star systems', g.systems.length.toLocaleString('en-US')], ['Active states', living.length.toLocaleString('en-US')], ['Total population', headcount(worlds.reduce((n, p) => n + p.populationBillions, 0))],
                ['Inhabited worlds', worlds.length.toLocaleString('en-US')], ['Current date', `Year ${g.currentYear} post-FTL`],
              ] },
            ],
          }],
        };
      }
      const [page] = article(source, `nation:${e.id}`, { only: ['Why it fell'], events: 6 });
      const drawn: Block[] = alive ? [{ kind: 'figure', svg: bookMap(g, { nation: e.id }), caption: `${e.name}, Year ${g.currentYear}. Red ring denotes the capital system.` }] : [];
      const last = alive ? undefined : [...g.snapshots].reverse().find((s) => Object.values(s.systemOwners).includes(e.id));
      if (last) drawn.push({ kind: 'figure', svg: bookMap(g, { nation: e.id, year: last.year }), caption: `Final recorded borders of ${e.name}, Year ${last.year}.` });
      return { articles: page ? [{ ...page, picture: emblem(e), blocks: [...page.blocks.slice(0, 2), ...drawn, ...(e.lore ? [text(e.lore)] : []), ...page.blocks.slice(2)] }] : [] };
    },
    eras: () => ({
      intro: 'Territorial shifts at the end of each era.',
      articles: buildEras(g, wars).flatMap((x) => article(source, `era:${x.id}`, { events: 6 }).map((a) => ({
        ...a, blocks: [...a.blocks.slice(0, 2), { kind: 'figure' as const, svg: bookMap(g, { year: x.endYear }), caption: `Year ${x.endYear}.` }, ...a.blocks.slice(2)],
      }))),
    }),
    nations: () => ({
      articles: partitionEmpires(g).living.filter((x) => !x.crisisId).sort((a, b) => (held.get(b.id) ?? 0) - (held.get(a.id) ?? 0)).flatMap((x) =>
        article(source, `nation:${x.id}`, { skip: ['Rulers', 'Wars', 'Notable people', 'Technologies', 'Great works', 'Festivals', 'Nations that broke away'], events: 7 }).map((a) => ({
          ...a, picture: emblem(x), blocks: [...a.blocks.slice(0, 2), ...((held.get(x.id) ?? 0) > 2 ? [{ kind: 'figure' as const, svg: bookMap(g, { nation: x.id }) }] : []), ...a.blocks.slice(2)],
        }))),
    }),
    fallen: () => {
      const [some, intro] = most(byWeight(codex, 'nation').filter((x) => x.size < 0).sort((a, b) => a.name.localeCompare(b.name)), 60, 'extinct states');
      return { intro, articles: some.flatMap((x) => article(source, x.key, { only: ['Why it fell'], events: 4 })).map((a) => ({ ...a, blocks: a.blocks.filter((b) => b.kind !== 'facts') })) };
    },
    land: () => {
      const a = administrationOf(g, e!.id), f = e!.finance;
      const articles: Article[] = article(source, `nation:${e!.id}`, { only: ['Law and society', 'Factions'] }).map((x) => ({ title: 'Law & Political Factions', blocks: x.blocks.slice(2) })).filter((x) => x.blocks.length);
      if (a) {
        const note = (h: Parameters<typeof holderText>[0]) => (h.name && h.nameIn ? personNote(g, h.name, h.nameIn, h.familyIn) : undefined);
        articles.unshift({
          title: 'Government & Law', blocks: [
            text(a.style.land), text(a.style.offices),
            ...(a.divisions.length ? [{ kind: 'table' as const, head: [a.divisions[0].tier.unit, 'Officeholder', 'Etymology', 'Systems', 'Population'], rows: a.divisions.map((d) => [d.name, holderText(d.holder), note(d.holder) ? noteText(note(d.holder)!) : '', String(d.systemIds.length), d.people > 0 ? headcount(d.people) : 'None']) }] : []),
          ],
        });
      }
      const work = worlds.filter((p) => p.specialty).sort((x, y) => y.specialty!.depth - x.specialty!.depth || y.populationBillions - x.populationBillions);
      if (f || work.length) articles.push({
        title: 'Economy & Industry', blocks: [
          ...(f ? [{ kind: 'facts' as const, facts: [
            ['Annual GDP', `${Math.round(f.gdp).toLocaleString('en-US')} trillion credits`], ['Tax rate', `${percent(f.tax)} of GDP`], [f.debt < 0 ? 'Sovereign reserves' : 'Public debt', `${percent(Math.abs(f.debt))} of annual GDP`],
            ['Gini index', `${percent(f.inequality)} (0% = uniform distribution)`],
          ] as Fact[] }] : []),
          ...(work.length ? [head('Specialized Worlds'), { kind: 'list' as const, items: work.slice(0, 20).map((p) => ({ name: p.name, key: `world:${p.id}`, note: `${specialtyName(p.specialty!.kind, p.biome)}, since Year ${p.specialty!.since}. ${SPECIALTIES[p.specialty!.kind].what}` })) }] : []),
        ],
      });
      return { articles };
    },
    peoples: () => {
      const kinds = e ? count(worlds.flatMap((p) => Object.entries(p.demographics ?? {}).filter(([, n]) => n * p.populationBillions > 0.5).map(([id]) => id))) : byWeight(codex, 'species').map((x) => x.key.slice(8));
      const own = e && !kinds.includes(e.speciesId) ? [e.speciesId, ...kinds] : kinds;
      const [some, intro] = most(own, e ? 8 : 24, 'species');
      return { intro, articles: some.flatMap((id) => article(source, `species:${id}`, { skip: ['Nations', 'Peoples descended from them', 'Languages', 'Some words'] })) };
    },
    life: () => {
      const l = languages.get(e!.speech?.id ?? '');
      if (!l || e!.authority === 'Gestalt') return { articles: [] };
      const capital = g.systems.find((s) => s.id === e!.capitalSystemId)?.planets.find((p) => p.colonyEmpireId === e!.id), fashion = fashionOf(g, e!);
      return {
        articles: [
          { title: 'Daily Life & Culture', blocks: [
            { kind: 'facts', facts: habitsOf(settingOf(g, l, capital, e)).map((h): Fact => [h.label, `${h.text}${h.why ? ` (${lower(h.why)})` : ''}`]) },
            ...(fashion ? [text(`Recent cultural imports from ${fashion.from.name} include ${lower(fashion.what.label)} trends: ${lower(fashion.what.text)}.`)] : []),
          ] },
          ...article(source, `nation:${e!.id}`, { only: ['Festivals', 'Great works'] }).map((a) => ({ title: 'Observances & Monuments', blocks: a.blocks.slice(2) })).filter((a) => a.blocks.length),
        ],
      };
    },
    faiths: () => {
      const list = e ? [e.stateFaithId, ...count(worlds.map((p) => p.faithId ?? undefined))].filter((x, i, all): x is string => !!x && all.indexOf(x) === i).map((id) => `faith:${id}`) : ids(byWeight(codex, 'faith'));
      const [some, intro] = most(list, e ? 6 : 16, 'faiths');
      return { intro, articles: some.flatMap((k) => article(source, k, { skip: ['Nations that follow it', 'Sects'], events: 5 })) };
    },
    wars: () => {
      const mine = e ? wars.filter((w) => [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].includes(e.id)) : wars;
      const weight = (w: GalacticWar) => w.battles * 2 + w.aggressorSystemsTaken + w.defenderSystemsTaken + Math.log2(1 + (w.deathsBillions ?? 0)) * 2;
      const [some, intro] = most([...mine].sort((a, b) => weight(b) - weight(a)), 16, 'conflicts');
      return { intro, articles: some.sort((a, b) => a.startYear - b.startYear).flatMap((w) => warArticle(g, source, w)) };
    },
    rulers: () => ({
      articles: (e!.rulers ?? []).flatMap((r) => article(source, `ruler:${r.id}`, { skip: ['Wars', 'Character'], events: 3 }).map((a) => ({ ...a, note: rulerNote(g, e!, r) && noteText(rulerNote(g, e!, r)!), blocks: a.blocks.filter((b) => b.kind !== 'facts') }))),
    }),
    families: () => {
      const all = (g.houses ?? []).filter((h) => (e ? h.empireId === e.id : (held.get(h.empireId) ?? 0) > 0) && h.people.length > 2);
      const reigns = (h: House) => h.people.filter((p) => p.rulerId).length + (h.status === 'Ruling' ? 3 : 0);
      const [some, intro] = most(all.sort((a, b) => reigns(b) - reigns(a)), e ? 8 : 10, 'dynasties');
      return { intro, articles: some.flatMap((h) => article(source, `house:${h.id}`, { skip: ['Rulers', 'History', 'Branches'] }).map((a) => ({ ...a, title: upper(houseTitle(h)), blocks: [...a.blocks.slice(0, 1), ...treeOf(g, source.faces, h), ...a.blocks.slice(1)] }))) };
    },
    people: () => {
      const all = byWeight(codex, 'person').filter((x) => !e || g.figures!.find((f) => `person:${f.id}` === x.key)!.empireId === e.id);
      const [some, intro] = most(all, e ? 40 : 50, 'notable figures');
      return { intro, articles: some.flatMap((x) => article(source, x.key, { skip: ['In the record'] })) };
    },
    places: () => {
      const [some, intro] = most(worlds.filter((p) => p.character && codex.byKey.has(`world:${p.id}`)).sort((a, b) => interestOf(b) - interestOf(a)), e ? 20 : 24, 'inhabited worlds');
      const cities = citiesOf(land).filter((c) => (!e || c.planet.colonyEmpireId === e.id) && c.people > 0).sort((a, b) => b.people - a.people).slice(0, 25);
      return {
        intro, articles: [
          ...(cities.length ? [{ title: 'Major Population Centers', blocks: [{ kind: 'table' as const, head: ['City', 'World', ...(e ? [] : ['State']), 'Population', 'History'], rows: cities.map((c) => [c.city.name, c.planet.name, ...(e ? [] : [shortNationName(nameOf(c.planet.colonyEmpireId))]), headcount(c.people), `${cityStory(g, c.city).slice(0, 3).map((x) => x.text).join('. ')}.`]) }] }] : []),
          ...some.flatMap((p) => article(source, `world:${p.id}`, { skip: ['Language', 'Galactic Events', 'Cities'] })),
        ],
      };
    },
    wild: () => ({ articles: [...ids(byWeight(codex, 'wild')).slice(0, 20), ...ids(byWeight(codex, 'crisis')).slice(0, 12)].flatMap((k) => article(source, k, { skip: ['Star systems'], events: 4 })) }),
    timeline: () => {
      const mine = e ? g.events.filter((x) => x.empireId === e.id || x.secondaryEmpireId === e.id) : g.events;
      const [some, intro] = most(mine.map((x, i) => ({ x, i })).sort((a, b) => importanceOf(b.x) - importanceOf(a.x) || a.i - b.i), e ? 90 : 120, 'recorded events');
      return { intro, articles: some.length ? [{ title: 'Historical Chronology', blocks: [{ kind: 'events', events: some.sort((a, b) => a.i - b.i).map((s) => s.x), total: 0 }] }] : [] };
    },
    words: () => {
      const spoken = e ? [e.speech?.id, ...count(worlds.map((p) => p.speech?.id))].filter((x, i, all): x is string => !!x && all.indexOf(x) === i).slice(0, 4) : byWeight(codex, 'language').filter((x) => x.size > 0).slice(0, 6).map((x) => x.key.slice(9));
      const tongues = spoken.flatMap((id) => languages.get(id) ?? []);
      const lists = tongues.map((l) => new Map(vocabulary(l.tongue)));
      const known = land.flatMap((s) => { const n = starNote(g, s); return n && (!e || s.empireId === e.id) ? [{ s, n }] : []; }).sort((a, b) => a.s.name.localeCompare(b.s.name));
      const [stars, note] = most(e ? known : known.filter(({ s }) => s.isCapital), 150, 'cataloged systems');
      return {
        articles: [
          ...tongues.flatMap((l) => article(source, `language:${l.id}`, { only: ['Titles', 'How its sounds changed', 'Laws and customs'] })),
          ...(lists.length ? [{ title: 'Comparative Lexicon', blocks: [{ kind: 'table' as const, head: ['English', ...tongues.map((l) => l.name)], rows: [...lists[0].keys()].map((m) => [m, ...lists.map((x) => x.get(m) ?? '')]).sort((a, b) => a[0].localeCompare(b[0])) }] }] : []),
          ...(stars.length ? [{ title: e ? 'System Etymology' : 'Capital Etymology', blocks: [...(note ? [text(note)] : []), { kind: 'table' as const, head: ['System', 'Meaning', 'Language'], rows: stars.map(({ s, n }) => [s.name, n.meaning, n.language]) }] }] : []),
        ],
      };
    },
  };
  return {
    codex, faces: source.faces, title: e ? e.name : g.name, subtitle: e ? `State Dossier & Historical Reference — Year ${g.currentYear} post-FTL` : `Galactic Atlas & Historical Reference — Year ${g.currentYear} post-FTL`, emblem: e && emblem(e),
    map: e ? '' : bookMap(g),
    chapters: chaptersFor(empireId).filter((id) => chapters.includes(id)).map((id): Chapter => ({ id, title: CHAPTERS[id], ...make[id]() })).filter((c) => c.articles.length > 0),
  };
}

// ---------------------------------------------------------------- as a page

const STYLE = `
:root{color-scheme:light}*{box-sizing:border-box}
body{margin:0;background:#e5e7eb;color:#111827;font:16px/1.55 Georgia,"Times New Roman",serif}
main{max-width:860px;margin:0 auto;background:#fff;padding:0 clamp(18px,6vw,72px) 60px}
h1,h2,h3,h4,dt,th,figcaption,.bar,.toc,.year,svg{font-family:"Exo 2",system-ui,sans-serif}
.bar{position:sticky;top:0;z-index:1;display:flex;gap:16px;align-items:center;justify-content:center;padding:10px;background:#111827;color:#fff;font-size:14px}
.bar button{font:inherit;min-height:36px;padding:6px 14px;border:0;border-radius:6px;background:#fff;color:#111827;cursor:pointer}
.cover{min-height:88vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;text-align:center}
.cover h1{font-size:clamp(34px,8vw,60px);line-height:1.1;margin:0;font-weight:600;overflow-wrap:anywhere}
.cover p{margin:0;color:#475569}.cover svg{width:100%;max-height:52vh}.cover img{width:180px;height:180px}
a{color:#1d4ed8;text-decoration:none}a:hover{text-decoration:underline}
.toc ol{columns:2;padding-left:22px}.toc li{margin:3px 0;break-inside:avoid}
section>h2{font-size:32px;font-weight:600;margin:64px 0 8px;padding-bottom:6px;border-bottom:3px solid #111827}
article{margin:30px 0 0}section,article{scroll-margin-top:64px}article::after{content:"";display:block;clear:both}
h3{font-size:22px;font-weight:600;margin:0 0 2px;overflow-wrap:anywhere}h4{font-size:15px;margin:18px 0 4px}
.note{color:#475569;font-style:italic;margin:0 0 6px}.lead{font-size:17px}p{margin:8px 0;overflow-wrap:anywhere}
.picture{float:right;width:112px;margin:0 0 10px 18px}
dl{display:grid;grid-template-columns:minmax(90px,170px) 1fr;gap:3px 14px;margin:8px 0;font-size:15px}
dt{font-size:13px;font-weight:600;line-height:1.75;overflow-wrap:anywhere}dd{margin:0;overflow-wrap:anywhere}
ul.items{padding-left:18px;margin:6px 0;font-size:15px}ul.items li{margin:3px 0}ul.items span{color:#475569}
ol.events{list-style:none;padding:0;margin:8px 0}ol.events li{display:grid;grid-template-columns:78px 1fr;gap:10px;margin:8px 0;break-inside:avoid;font-size:15px}
.year{white-space:nowrap;font-size:13px;font-weight:600;color:#475569;line-height:1.8}
figure{margin:14px 0;break-inside:avoid;clear:both}figure svg{display:block;width:100%;max-height:88vh;border:1px solid #cbd5e1}figure.tree svg{border:0;margin:0 auto}
figcaption{font-size:13px;color:#475569;margin-top:4px}.key{margin-right:14px;white-space:nowrap}.key i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}
.wide{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px;line-height:1.4;margin:10px 0}th,td{text-align:left;vertical-align:top;padding:4px 10px 4px 0;border-bottom:1px solid #cbd5e1}th{font-size:12px}
@media (max-width:600px){.toc ol{columns:1}dl{grid-template-columns:1fr}dd{margin-bottom:6px}.picture{width:84px}}
@page{size:A4;margin:18mm 16mm 20mm;@bottom-center{content:counter(page);font:10pt Georgia,serif}}@page:first{@bottom-center{content:none}}
@media print{body{background:#fff;font-size:10.5pt}main{max-width:none;padding:0}.bar{display:none}.cover{min-height:240mm}.toc,section{break-before:page}section>h2{margin-top:0}h2,h3,h4,.note{break-after:avoid}.start{break-inside:avoid}p{orphans:3;widows:3}tr{break-inside:avoid}a{color:inherit}.wide{overflow:visible}dl,ul.items,ol.events li{font-size:10pt}table{font-size:9pt}figure svg{max-height:150mm}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`;
const anchor = (key: string) => `x-${key.replace(/[^\w-]/g, '-')}`;
const omitted = (b: { events: HistoryEvent[]; total: number }) => (b.total > b.events.length ? `Showing ${b.events.length} major entries of ${b.total} recorded events.` : '');

/** The whole book as one web page that needs nothing else. `font` is a style element that brings the typeface. */
export function bookHTML(book: Book, font = ''): string {
  const inside = new Set(book.chapters.flatMap((c) => c.articles.flatMap((a) => a.key ?? [])));
  const esc = escapeXml;
  const linked = (t: string, self?: string) => book.codex.link(t, self).map((p) => (p.key && inside.has(p.key) ? `<a href="#${anchor(p.key)}">${esc(p.text)}</a>` : esc(p.text))).join('');
  const to = (key: string | undefined, t: string, self?: string) => (key && key !== self && inside.has(key) ? `<a href="#${anchor(key)}">${esc(t)}</a>` : undefined);
  const block = (b: Block, self?: string): string => {
    switch (b.kind) {
      case 'text': return `<p${b.lead ? ' class="lead"' : ''}>${linked(b.text, self)}</p>`;
      case 'head': return `<h4>${esc(b.text)}</h4>`;
      case 'facts': return `<dl>${b.facts.map(([k, v, key]) => `<dt>${esc(k)}</dt><dd>${to(key, v, self) ?? linked(v, self)}</dd>`).join('')}</dl>`;
      case 'list': return `<ul class="items">${b.items.map((i) => `<li>${to(i.key, i.name, self) ?? esc(i.name)}${i.note ? ` <span>${esc(i.note)}</span>` : ''}</li>`).join('')}</ul>`;
      case 'events': return `<ol class="events">${b.events.map((x) => `<li><span class="year">${esc(x.year < 0 ? upper(formatYear(x.year)) : `Year ${x.year}`)}</span><div><strong>${esc(x.title)}.</strong> ${linked(x.description, self)}</div></li>`).join('')}</ol>${omitted(b) ? `<p class="note">${omitted(b)}</p>` : ''}`;
      case 'table': return `<div class="wide"><table><thead><tr>${b.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      case 'figure': return `<figure${b.width ? ' class="tree"' : ''}>${b.width ? b.svg.replace('<svg ', `<svg style="max-width:${Math.round(b.width)}px" `) : b.svg}${b.caption || b.key ? `<figcaption>${(b.key ?? []).map((k) => `<span class="key"><i style="background:${k.color}"></i>${esc(k.label)}</span>`).join('')}${esc(b.caption ?? '')}</figcaption>` : ''}</figure>`;
    }
  };
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(book.title)}</title>${font}<style>${STYLE}</style></head>
<body><div class="bar"><button type="button" onclick="print()">Print or save as PDF</button></div><main>
<header class="cover">${book.emblem ? `<img src="${book.emblem}" alt="">` : ''}<h1>${esc(book.title)}</h1><p>${esc(book.subtitle)}</p>${book.map}</header>
<nav class="toc"><h2>Contents</h2><ol>${book.chapters.map((c) => `<li><a href="#c-${c.id}">${esc(c.title)}</a></li>`).join('')}</ol></nav>
${book.chapters.map((c) => `<section id="c-${c.id}"><h2>${esc(c.title)}</h2>${c.intro ? `<p class="note">${esc(c.intro)}</p>` : ''}
${c.articles.map((a) => `<article${a.key ? ` id="${anchor(a.key)}"` : ''}><div class="start">${a.picture ? `<img class="picture" src="${a.picture}" alt="">` : ''}<h3>${esc(a.title)}</h3>${a.note ? `<p class="note">${esc(a.note)}</p>` : ''}${a.blocks.slice(0, 1).map((b) => (b.kind === 'text' ? block(b, a.key) : '')).join('')}</div>${a.blocks.slice(a.blocks[0]?.kind === 'text' ? 1 : 0).map((b) => block(b, a.key)).join('\n')}</article>`).join('\n')}</section>`).join('\n')}
</main></body></html>`;
}

// ---------------------------------------------------------------- as Markdown

/** The same book for a notes program. Pictures are left out, since most of those cannot show them. */
export function bookMarkdown(book: Book): string {
  const md = (t: string) => t.replace(/([\\`*_[\]<>|])/g, '\\$1');
  const block = (b: Block): string => {
    switch (b.kind) {
      case 'text': return md(b.text);
      case 'head': return `#### ${md(b.text)}`;
      case 'facts': return b.facts.map(([k, v]) => `- **${md(k)}:** ${md(v)}`).join('\n');
      case 'list': return b.items.map((i) => `- **${md(i.name)}**${i.note ? ` – ${md(i.note)}` : ''}`).join('\n');
      case 'events': return [b.events.map((x) => `- **${x.year < 0 ? upper(formatYear(x.year)) : `Year ${x.year}`}.** *${md(x.title)}.* ${md(x.description)}`).join('\n'), omitted(b)].filter(Boolean).join('\n\n');
      case 'table': return [b.head, b.head.map(() => '---'), ...b.rows.map((r) => r.map(md))].map((r) => `| ${r.join(' | ')} |`).join('\n');
      case 'figure': return '';
    }
  };
  return [
    `# ${md(book.title)}`, book.subtitle,
    ...book.chapters.flatMap((c) => [`## ${c.title}`, c.intro ?? '', ...c.articles.flatMap((a) => [`### ${md(a.title)}`, a.note ? `*${md(a.note)}*` : '', ...a.blocks.map(block)])]),
  ].filter(Boolean).join('\n\n') + '\n';
}
