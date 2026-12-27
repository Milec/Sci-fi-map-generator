import type { DivineShape, Doctrine, Empire, Faith, FaithIssue, GalaxyData, HolyWorld, NameSource, Planet, StarSystem, Tongue, WarRecord } from '../types/galaxy';
import { given, latest } from './motives';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { FEATURES } from './features';
import { plural, shortNationName } from './narrative';
import { PRNG } from './prng';
import { speak } from './tongue';
import { pairKey, upper } from './util';
import { hasTech } from './technology';

/**
 * What faiths teach, where their holy worlds are, and what follows from both. A faith's answers to a few
 * questions decide how it treats war, wealth, and other people, and sooner or later its followers argue
 * over one of them.
 */

interface Stand { text: string; name: string }
interface IssueDef { label: string; ask: string; /** Answers for -1, 0, and 1 */ of: [Stand, Stand, Stand]; /** What a sect that gives each answer calls itself, around the name of its parent */ sect: [(n: string) => string, (n: string) => string, (n: string) => string] }

const bare = (n: string) => n.replace(/^(?:Reformed|Free|Old|United|Poor|Strict|Open|New) /, '');
export const ISSUES: Record<FaithIssue, IssueDef> = {
  persons: {
    label: 'People', ask: 'whether all people are of equal worth',
    of: [{ name: 'Born to a station', text: 'Everyone is born to a station and should fill it well' }, { name: 'Charity', text: 'The strong owe care to the weak, but may rule them' }, { name: 'All equal', text: 'No person may own or rank above another' }],
    sect: [(n) => `Old ${n}`, (n) => `Reformed ${n}`, (n) => `Free ${n}`],
  },
  war: {
    label: 'War', ask: 'whether the faithful may kill',
    of: [{ name: 'Nonviolence', text: 'Killing is never justified, even in defense' }, { name: 'Just war', text: 'War is allowed in defense and must be declared openly' }, { name: 'Holy war', text: 'Fighting for the faith is a duty and a merit' }],
    sect: [(n) => `Reformed ${n}`, (n) => `Reformed ${n}`, (n) => `Strict ${n}`],
  },
  wealth: {
    label: 'Wealth', ask: 'whether its houses may own land and money',
    of: [{ name: 'Poverty', text: 'Wealth beyond need must be given away' }, { name: 'Alms', text: 'A tenth of every income belongs to the poor' }, { name: 'Prosperity', text: 'Honest wealth is a sign of a well-ordered life' }],
    sect: [(n) => `Poor ${n}`, (n) => `Reformed ${n}`, (n) => `United ${n}`],
  },
  guidance: {
    label: 'Authority', ask: 'who may interpret its teachings',
    of: [{ name: 'Private judgment', text: 'Everyone reads the texts for themselves' }, { name: 'Scholars', text: 'Questions are settled by those who have studied them' }, { name: 'One head', text: 'One office at the top decides for all' }],
    sect: [(n) => `Free ${n}`, (n) => `Reformed ${n}`, (n) => `United ${n}`],
  },
  converts: {
    label: 'Outsiders', ask: 'whether people of other species can belong',
    of: [{ name: 'By birth', text: 'Membership passes from parent to child and is not sought from others' }, { name: 'By request', text: 'Outsiders who ask may join after a period of study' }, { name: 'Mission', text: 'The teaching is for every species, and must be carried to them' }],
    sect: [(n) => `Old ${n}`, (n) => `Reformed ${n}`, (n) => `Open ${n}`],
  },
  machines: {
    label: 'Machines', ask: 'whether a thinking machine is a person',
    of: [{ name: 'Forbidden', text: 'Building a mind is an offense against life' }, { name: 'Tools', text: 'Machines may serve, and nothing is owed to them' }, { name: 'Persons', text: 'A machine that asks to be let in must be let in' }],
    sect: [(n) => `Strict ${n}`, (n) => `Reformed ${n}`, (n) => `New ${n}`],
  },
};
export const ISSUE_IDS = Object.keys(ISSUES) as FaithIssue[];

export const SHAPES: Record<DivineShape, { label: string; figures: string }> = {
  one: { label: 'One god', figures: 'God' },
  pair: { label: 'Two gods', figures: 'Gods' },
  many: { label: 'Many gods', figures: 'Gods' },
  spirits: { label: 'Spirits of places', figures: 'Great spirits' },
  ancestors: { label: 'Honored ancestors', figures: 'First ancestors' },
  cosmos: { label: 'An impersonal order', figures: 'Teachers' },
  makers: { label: 'The precursors', figures: 'Known precursors' },
  none: { label: 'No gods', figures: 'First thinkers' },
};

const DOMAINS = ['Dawn', 'Deep Water', 'the Hearth', 'the Road', 'Harvest', 'Justice', 'the Dead', 'Storms', 'the Forge', 'Healing', 'the Void', 'Silence', 'Children', 'Memory', 'Chance', 'the Tides'];
const PAIRS = [['Light', 'the Dark'], ['Making', 'Unmaking'], ['the Sky', 'the Ground'], ['Order', 'Change']];

const CREATION: Record<DivineShape, readonly ((a: string, b: string, home: string) => string)[]> = {
  one: [
    (a, _, home) => `${a} ignited the stars in sequence by naming them; ${home} was named last, placing its people as latecomers in an older cosmos.`,
    (a) => `${a} created the cosmos out of solitude so that conscious observers would exist to witness and record it.`,
    (a, _, home) => `Tradition holds that ${a} established the void first and placed the stars afterward as navigational markers for the inhabitants of ${home}.`,
  ],
  pair: [
    (a, b) => `In the founding myth, ${a} forged habitable worlds while ${b} dismantled them until both agreed to a fixed cycle of growth and decay.`,
    (a, b, home) => `${a} and ${b} split from a single primordial entity; the rupture formed the galaxy, with ${home} placed near its outer rim.`,
  ],
  many: [
    (a, b) => `In the founding texts, the pantheon divided the cosmos by lot; ${a} altered the draw and ${b} concealed it, establishing conflict as a permanent condition.`,
    (a, b, home) => `Creation accounts credit ${a} with carving the ocean basins of ${home} in search of a lost relic, while ${b} seeded the waters with life to seal the seabed.`,
    (a, b) => `Tradition describes the stars as embers scattered by ${b} after ${a} destroyed the original dwelling of the pantheon to illuminate the void.`,
  ],
  spirits: [
    (a, _, home) => `Teachings hold that every landform and watershed on ${home} had a presiding spirit before settlement; ${a} was the first to establish rules of exchange with mortal communities.`,
    (a, b) => `Doctrine pairs ${a}, the subterranean force governing plant growth, with ${b}, the surface force governing storms and seasonal turnover.`,
  ],
  ancestors: [
    (a, _, home) => `Lineage histories begin with ${a}, credited with establishing formal burial rites and permanent kinship obligations on ${home}.`,
    (a, b) => `Founding genealogies trace settled life to ${a} and ${b}, who introduced agriculture and the household registers still updated each year.`,
  ],
  cosmos: [
    (a) => `The system rejects a personal creator. ${a} taught that the cosmos follows fixed natural laws, and that survival depends on aligning human institutions with them.`,
    (a, _, home) => `After decades of astronomical observation on ${home}, ${a} formulated a cyclical cosmology treating orbital recurrence as the governing law of history.`,
  ],
  makers: [
    (a, _, home) => `Doctrine holds that precursor engineers seeded ${home} with life; ${a} is the designation inscribed on their oldest surviving ruin, interpreted as a promise of eventual return.`,
    (a) => `The biosphere is treated as an intentional record left by precursor builders, first formally interpreted as a mandate for sapient successors by ${a}.`,
  ],
  none: [
    (a, _, home) => `The movement rejects cosmology altogether. In the founding address at ${home}, ${a} argued that no external power governs history and that communities must rely strictly on material planning.`,
    (a) => `${a} replaced traditional origin myths with a materialist accounting of the resources and knowledge inherited by each generation.`,
  ],
};
const AFTER: Record<DivineShape, readonly string[]> = {
  one: ['The dead undergo a final judgment whose terms are not revealed to the living.', 'The dead return to the creator that originated them.'],
  pair: ['The dead align with one of the two deities until the end of cosmic time.', 'The dead are judged strictly by the harm left uncorrected in life.'],
  many: ['Each god keeps the dead of their own trade.', 'The dead pass across a boundary river, losing earthly memory as they go.'],
  spirits: ['The dead become part of the place where they lie, so where one is buried matters more than how.'],
  ancestors: ['The dead stay with their family for as long as someone says their name.', 'Ancestral spirits remain tied to household shrines and are consulted on family decisions.'],
  cosmos: ['Death is a physical transition within a continuous natural cycle.', 'Consciousness cycles through successive lives until equilibrium is reached.'],
  makers: ['The makers are thought to have kept a record of everyone, and the dead wait in it.'],
  none: ['Nothing persists after death beyond institutional and material legacy.', 'No afterlife is recognized; ethical obligation applies strictly to the living.'],
};

const CLERGY: Record<DivineShape, readonly (readonly [title: string, how: string])[]> = {
  one: [['Priest', 'Trained in seminaries and sent wherever they are needed'], ['Reader', 'Elected by each congregation from its own members']],
  pair: [['Warden', 'Serve in pairs, one for each god'], ['Keeper', 'Chosen as children by the wardens before them']],
  many: [['Priest', 'Each temple has its own, and posts are often inherited'], ['Augur', 'Appointed for life after passing an examination in signs']],
  spirits: [['Shaman', 'Called by a dream and confirmed by a teacher'], ['Tender', 'Look after one place for life']],
  ancestors: [['Elder', 'The oldest willing member of each family'], ['Genealogist', 'Trained for ten years to keep the lists of names']],
  cosmos: [['Monk', 'Live by a rule and own nothing'], ['Teacher', 'Anyone whom others come to hear']],
  makers: [['Decoder', 'Initiated in steps as they learn to read the old signs'], ['Custodian', 'Guard one ruin each and pass the post on']],
  none: [['Organizer', 'Elected for five years and recalled at will'], ['Lecturer', 'Licensed by the movement after public debate']],
};

const DAYS: Record<'Religion' | 'Ideology', readonly (readonly [name: string, what: string])[]> = {
  Religion: [
    ['Night of Lamps', 'Every household puts a light outside for whoever is still traveling'],
    ['Fast of the Founder', 'Three days without food, ended by a meal shared with strangers'],
    ['Day of Names', 'The names of the year’s dead are read aloud from sunrise until the list is done'],
    ['Feast of First Bread', 'The first of the harvest is given away before anyone eats'],
    ['Day of Silence', 'Public and domestic speech is suspended from sunrise to sunrise'],
    ['Reconciliation', 'Debts are forgiven and quarrels must be ended before nightfall'],
    ['Day of Open Doors', 'Temples and homes stay unlocked, and guests cannot be refused'],
    ['Procession of Water', 'Water is carried on foot from the oldest well to the newest'],
  ],
  Ideology: [
    ['Founders’ Day', 'Public addresses followed by civic athletic contests'],
    ['Civic Labor Day', 'Citizens perform half a shift of public maintenance work'],
    ['The Reading', 'The founding text is read in public, and anyone may object to it'],
    ['Day of the Fallen', 'Work stops for as long as it takes to read out the names'],
    ['Accounts Day', 'Officials answer questions in the street'],
  ],
};

const round = (n: number, at = 10) => Math.round(n * at) / at;

/** Teachings for a new faith, or those of its parent with one answer changed. */
export function teach(rng: PRNG, kind: Faith['kind'], emp: Empire, tongue: Tongue | undefined, nameIn: NameSource | undefined, home: string, ruins: boolean, parent?: Faith): { doctrine: Doctrine; splitOver?: FaithIssue } {
  if (parent?.doctrine) {
    const splitOver = rng.pick(ISSUE_IDS), was = parent.doctrine.stands[splitOver];
    const now = was === 0 ? rng.pick([-1, 1]) : rng.chance(0.75) ? -was : 0;
    const days = parent.doctrine.holyDays;
    return {
      splitOver,
      doctrine: {
        ...parent.doctrine,
        stands: { ...parent.doctrine.stands, [splitOver]: now },
        // The quickest way to tell a sect from its parent is that it feasts on another day
        holyDays: days.map((d, i) => (i === days.length - 1 ? { ...d, at: round((d.at + rng.range(0.03, 0.2)) % 1, 1000) } : d)),
      },
    };
  }
  const shape: DivineShape = kind === 'Ideology' ? 'none' : rng.pickWeighted<DivineShape>([
    { value: 'one', weight: 2 }, { value: 'pair', weight: 1 }, { value: 'many', weight: 2 }, { value: 'spirits', weight: 1.4 },
    { value: 'ancestors', weight: 1.5 }, { value: 'cosmos', weight: 1.5 }, { value: 'makers', weight: ruins ? 2.4 : 0.5 },
  ]);
  const of = shape === 'pair' ? rng.pick(PAIRS) : rng.shuffle([...DOMAINS]);
  const names = new Set<string>();
  const count = { one: 1, pair: 2, many: rng.int(4, 6), spirits: 3, ancestors: 3, cosmos: 1, makers: 1, none: 2 }[shape];
  for (let i = 0; names.size < count && i < 30; i++) names.add(speak(rng, tongue, 'given'));
  const figures = [...names].map((name, i) => ({
    name,
    of: shape === 'one' ? 'All things' : shape === 'cosmos' ? 'First teacher' : shape === 'makers' ? 'Name on the first door' : shape === 'none' ? (i ? 'Author of the reply' : 'Author of the founding text') : shape === 'ancestors' ? ['The first parent', 'The bringer of seed', 'The keeper of names'][i] : of[i],
  }));
  const has = (e: string) => emp.ethics.some((x) => x === e);
  const lean = (up: string, down: string) => rng.pickWeighted([
    { value: -1, weight: 1 + (has(down) ? 3 : 0) }, { value: 0, weight: 1.6 }, { value: 1, weight: 1 + (has(up) ? 3 : 0) },
  ]);
  const chosen = rng.shuffle([...DAYS[kind]]).slice(0, 3);
  const at = [rng.range(0.02, 0.28), rng.range(0.35, 0.62), rng.range(0.7, 0.97)];
  const [title, how] = rng.pick(CLERGY[shape]);
  return {
    doctrine: {
      shape, figures, nameIn,
      creation: rng.pick(CREATION[shape])(figures[0].name, figures[1]?.name ?? figures[0].name, home),
      after: rng.pick(AFTER[shape]),
      stands: {
        persons: lean('Egalitarian', 'Authoritarian'), war: lean('Militarist', 'Pacifist'), wealth: emp.authority === 'Megacorp' ? rng.pick([0, 1, 1]) : rng.pick([-1, 0, 0, 1]),
        guidance: lean('Authoritarian', 'Egalitarian'), converts: lean('Xenophile', 'Xenophobe'), machines: lean('Materialist', 'Spiritualist'),
      },
      clergy: { title, how },
      holyDays: chosen.map(([name, what], i) => ({ name, what, at: round(at[i], 1000) })),
    },
  };
}

/** The name a sect takes, after the answer that set it apart. */
export const sectName = (parent: Faith, over: FaithIssue | undefined, stand: number) => (over ? ISSUES[over].sect[stand + 1](bare(parent.name)) : `Reformed ${bare(parent.name)}`);
export const standOf = (f: Faith | undefined, issue: FaithIssue) => f?.doctrine?.stands[issue] ?? 0;
export const the = (f: Faith) => (f.kind === 'Religion' ? `the ${f.name}` : f.name);
export const stateFaith = (ctx: Pick<HistoryContext, 'faiths'>, emp: Empire) => (emp.stateFaithId ? ctx.faiths.find((f) => f.id === emp.stateFaithId) : undefined);

// ---------------------------------------------------------------- holy worlds

const SITE_NAMES = { birth: ['Birthplace', 'First House', 'Cradle'], grave: ['Tomb', 'Grave', 'Field of the Martyr'], place: ['Sanctuary', 'Great Temple', 'Stair', 'Gate'] };
/** Sights that people anywhere would build a temple beside. */
const WONDERS = ['worldTree', 'faceMountains', 'blackMonolith', 'skyGlyphs', 'tombCity', 'crystalSong', 'sleepingGate', 'whisperWinds', 'polarCrowns', 'titanBones', 'fungalMind', 'glowSeas'];

/** Makes a world holy to a faith. Where another faith was first, both now claim it. */
export function hallow(rng: PRNG, p: Planet, f: Faith, year: number, kind: keyof typeof SITE_NAMES, why: string) {
  if (p.holy) {
    if (!p.holy.faithIds.includes(f.id)) p.holy = { ...p.holy, faithIds: [...p.holy.faithIds, f.id], why: `${p.holy.why} ${why}` };
    return;
  }
  p.holy = { name: `${rng.pick(SITE_NAMES[kind])} of ${p.name}`, why, since: year, faithIds: [f.id], pilgrims: 0 };
}

export const holyWorlds = (systems: StarSystem[], faithId?: string) =>
  systems.flatMap((s) => s.planets.filter((p) => p.holy && (!faithId || p.holy.faithIds.includes(faithId))).map((planet) => ({ planet, holy: planet.holy as HolyWorld, system: s })));

/** A holy world of `a` that `d` holds. */
export function heldHolyWorld(ctx: Pick<HistoryContext, 'systems'>, a: Empire, d: Empire) {
  return a.stateFaithId ? holyWorlds(ctx.systems, a.stateFaithId).find((x) => x.planet.colonyEmpireId === d.id) : undefined;
}

/** How strongly a nation's creed inclines it to war; around 1. */
export const zealForWar = (ctx: Pick<HistoryContext, 'faiths'>, emp: Empire) => 1 + standOf(stateFaith(ctx, emp), 'war') * 0.22;

/** Pilgrims travel, temples rise, and rulers close or open the roads to them. */
export function stepReligion(ctx: HistoryContext, year: number) {
  const rng = new PRNG(`${ctx.config.seed}:religion:${year}`);
  const followers = new Map<string, { people: number; nations: Map<string, number> }>();
  const settled: { planet: Planet; system: StarSystem }[] = [];
  for (const system of ctx.systems) {
    for (const planet of system.planets) {
      if (!planet.faithId || !planet.colonyEmpireId || planet.populationBillions <= 0) continue;
      settled.push({ planet, system });
      const x = followers.get(planet.faithId) ?? { people: 0, nations: new Map() };
      x.people += planet.populationBillions;
      x.nations.set(planet.colonyEmpireId, (x.nations.get(planet.colonyEmpireId) ?? 0) + planet.populationBillions);
      followers.set(planet.faithId, x);
    }
  }
  const sites = holyWorlds(ctx.systems);

  // Temples rise beside whatever a faith finds hardest to explain
  for (const f of ctx.faiths) {
    if (!f.doctrine || f.kind !== 'Religion' || (followers.get(f.id)?.people ?? 0) < 1) continue;
    const mine = sites.filter((x) => x.holy.faithIds.includes(f.id));
    if (mine.length >= 4 || !rng.chance(mine.length ? 0.04 : 0.12)) continue;
    const spots = settled.filter((x) => x.planet.faithId === f.id && !x.planet.holy && x.planet.character?.features.some((id) => WONDERS.includes(id)));
    if (!spots.length) continue;
    const { planet, system } = rng.pick(spots), wonder = FEATURES[planet.character!.features.find((id) => WONDERS.includes(id))!].name.replace(/^The /, 'the ');
    hallow(rng, planet, f, year, 'place', `Followers of ${the(f)} built a temple beside ${/^the /.test(wonder) ? wonder : `its ${wonder.toLowerCase()}`} in Year ${year}.`);
    sites.push({ planet, holy: planet.holy!, system });
  }

  for (const { planet, system, holy } of sites) {
    // Who still follows the faiths that claim it, and could reach it
    let pilgrims = 0;
    const from = new Map<string, number>();
    for (const id of holy.faithIds) for (const [nation, people] of followers.get(id)?.nations ?? []) from.set(nation, (from.get(nation) ?? 0) + people);
    const owner = planet.colonyEmpireId ? ctx.empireById.get(planet.colonyEmpireId) : undefined;
    for (const [nation, people] of from) pilgrims += people * (nation === owner?.id ? 1.4 : owner?.rivals.includes(nation) ? 0.1 : 0.6);
    // The place where it all began draws more of them than a temple built later
    const others = sites.filter((x) => x.holy.faithIds.some((id) => holy.faithIds.includes(id))).length;
    planet.holy = { ...holy, pilgrims: Math.round((pilgrims * 0.5 * (/^(?:Birthplace|First House|Cradle) /.test(holy.name) ? 1.8 : 1) * 10) / others) / 10 };
    if (!owner || !isNation(owner)) continue;

    const abroad = [...from].filter(([id]) => id !== owner.id && ctx.empireById.get(id)?.stateFaithId && holy.faithIds.includes(ctx.empireById.get(id)!.stateFaithId!)).map(([id]) => ctx.empireById.get(id)!).filter(isNation);
    if (abroad.length >= 2 && !ctx.usedTitles.has(`The Pilgrim Road to ${planet.name}`) && rng.chance(0.25)) {
      pushEvent(ctx, year, 'culture', `The Pilgrim Road to ${planet.name}`, ctx.phrases.pick('pilgrims', [
        `${upper(plural(Math.max(1, Math.round(planet.holy.pilgrims)), 'million pilgrim', 'million pilgrims'))} a year now traveled to the ${holy.name}. Lodging stations, clinics, and transit depots expanded along the final three jumps, generating steady customs revenue for ${owner.name}.`,
        `Travelers from ${abroad.slice(0, 3).map((e) => shortNationName(e.name)).join(', ')} crossed borders closed to commercial shipping to reach the ${holy.name}. ${owner.name} constructed a dedicated passenger terminal to process them.`,
      ]), { empireId: owner.id, systemId: system.id, quadrantId: system.quadrantId, causes: reasons({ text: holy.why }, { text: `One faith shared by ${abroad.length + 1} nations` }) });
    }
    // A gate closed to pilgrims is an insult that a whole nation feels
    const barred = abroad.find((e) => owner.rivals.includes(e.id) && !holy.faithIds.includes(owner.stateFaithId ?? ''));
    if (barred && rng.chance(0.14) && !latest(ctx, year, 700, (e) => e.title.includes(`Pilgrims Barred from ${planet.name}`))) {
      const pk = pairKey(owner.id, barred.id);
      ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 12));
      const id = pushEvent(ctx, year, 'culture', `Pilgrims Barred from ${planet.name}`, ctx.phrases.pick('barred', [
        `${owner.name} barred travelers from ${barred.name} from entering the ${holy.name}, citing espionage risks. Religious assemblies across ${shortNationName(barred.name)} condemned the closure.`,
        `Customs patrols at ${system.name} turned back a convoy of pilgrim liners from ${barred.name}, firing warning shots at one vessel that refused to break orbit. It was the first formal closure of the ${holy.name}.`,
      ]), { empireId: owner.id, secondaryEmpireId: barred.id, systemId: system.id, quadrantId: system.quadrantId, causes: [{ text: `Rivalry between ${shortNationName(owner.name)} and ${shortNationName(barred.name)}` }, given(`A world holy to ${the(ctx.faiths.find((f) => f.id === barred.stateFaithId)!)}`)] });
      addUnrest(barred, 2, `Pilgrims barred from ${planet.name}`, id);
    }
  }

  // What a creed asks of a state that has taken it up
  for (const emp of ctx.empires) {
    if (!isNation(emp) || emp.authority === 'Gestalt') continue;
    const f = stateFaith(ctx, emp);
    if (!f?.doctrine) continue;
    if (f.doctrine.stands.machines < 0 && hasTech(emp, 'syntheticMinds')) addUnrest(emp, 1.6, `Thinking machines that ${the(f)} forbids`);
    if (f.doctrine.stands.war < 0 && ctx.wars.some((w: WarRecord) => w.endYear === null && w.aggressorId === emp.id)) addUnrest(emp, 2.2, `A war that ${the(f)} condemns`);
  }
}

/** When a state takes up a faith, its people may begin to count their years from it. */
export function rebaseCalendar(ctx: HistoryContext, emp: Empire, f: Faith, year: number): string {
  const l = ctx.languages.find((x) => x.id === emp.speech?.id);
  if (!l || !f.doctrine || !new PRNG(`${ctx.config.seed}:calendar:${emp.id}:${f.id}`).chance(f.kind === 'Religion' ? 0.6 : 0.35)) return '';
  l.era = { from: f.foundedYear, what: `the founding of ${the(f)}` };
  return ` Clerks began to count the years from its founding, so that Year ${year} became year ${year - f.foundedYear}.`;
}

// ---------------------------------------------------------------- reading

/** How a faith answers each question, in its own words. */
export const standsOf = (d: Doctrine) => ISSUE_IDS.map((id) => ({ id, label: ISSUES[id].label, ...ISSUES[id].of[(d.stands[id] ?? 0) + 1] }));
export const faithsOn = (g: Pick<GalaxyData, 'faiths'>, p: Planet) => (p.holy?.faithIds ?? []).map((id) => g.faiths?.find((f) => f.id === id)).filter((f): f is Faith => !!f);
