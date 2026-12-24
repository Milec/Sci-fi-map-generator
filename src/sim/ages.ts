import type { Empire, HistoryCategory, NationAge, TechnologyId } from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pairKey, pushEvent } from './context';
import { ordinalName, plural } from './narrative';
import { movePeople, worldsOf } from './population';
import { hasTech, TECH_IDS, TECHNOLOGIES } from './technology';

/** What keeps a long history moving: ages that lift nations up or drag them down, and endings for whatever has run its course. */

export const inAge = (emp: Pick<Empire, 'age'>, kind: NationAge['kind'], year: number) =>
  emp.age?.kind === kind && emp.age.since <= year && emp.age.until > year;

/** Technologies are lost from the newest ideas down, never one that something else still rests on. */
function forget(ctx: HistoryContext, emp: Empire): TechnologyId | null {
  const known = emp.technologies ?? [];
  const loose = known.filter((t) => TECHNOLOGIES[t.id] && !TECH_IDS.some((x) => TECHNOLOGIES[x].requires === t.id && hasTech(emp, x)));
  if (loose.length === 0 || known.length <= 6) return null;
  const lost = ctx.rng.pickWeighted(loose.map((t) => ({ value: t, weight: TECHNOLOGIES[t.id].minLevel })));
  emp.technologies = known.filter((t) => t !== lost);
  return lost.id;
}

export function beginDarkAge(ctx: HistoryContext, emp: Empire, year: number) {
  emp.age = { kind: 'Dark', since: year, until: year + ctx.rng.int(4, 11) * 25 };
  const lost = forget(ctx, emp);
  const art = lost ? TECHNOLOGIES[lost].name : 'the old machines';
  pushEvent(ctx, year, 'catastrophe', `Dark Age of ${emp.name}`, ctx.phrases.pick('dark-age', [
    `The last people who understood ${art} died in ${emp.name}, and their students had been cut from the budget. It was the first of many things to stop working.`,
    `${emp.name} had grown too complicated to repair. When ${art} failed, nobody could be found who had ever seen it built.`,
    `Libraries in ${emp.name} were burned for heat, starting with the volumes on ${art}. Whole provinces went a generation without news from the capital.`,
    `Priests, generals, and accountants each blamed the others as ${emp.name} forgot ${art}. Historians later blamed all three.`,
    `A great silence fell over the relays of ${emp.name}. Children were told that ${art} had been a kind of magic.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId });
}

export function beginGoldenAge(ctx: HistoryContext, emp: Empire, year: number) {
  emp.age = { kind: 'Golden', since: year, until: year + ctx.rng.int(4, 10) * 25 };
  pushEvent(ctx, year, 'wonder', `Golden Age of ${emp.name}`, ctx.phrases.pick('golden-age', [
    `Everything seemed to go right for ${emp.name} at once. Its universities filled, its borders were quiet, and its poets ran out of complaints.`,
    `Travelers described the cities of ${emp.name} in terms that their own governments asked them to tone down.`,
    `${emp.name} entered an age that its grandchildren would measure every later one against.`,
    `For the first time in its history, ${emp.name} had more scholars than soldiers, and could afford both.`,
    `The harvests of ${emp.name} were good, its rulers were dull, and its people were happier than they would ever admit.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId });
}

function turnAges(ctx: HistoryContext, actions: EpochActions, emp: Empire, year: number) {
  const { rng } = ctx;
  const size = ctx.empireSystems.get(emp.id)?.size ?? 0;
  if (inAge(emp, 'Dark', year)) {
    emp.techLevel = Math.max(8, Math.floor(emp.techLevel * 0.96));
    if (rng.chance(0.6)) forget(ctx, emp);
    addUnrest(emp, 4);
    const crowded = ctx.empires.filter(isNation).length >= ctx.maxNativeEmpires + 6;
    if (size >= 8 && !crowded && rng.chance(0.12)) actions.secede(emp, rng.range(0.2, 0.4), 'Secession');
    return;
  }
  if (inAge(emp, 'Golden', year)) {
    addUnrest(emp, -3);
    return;
  }
  const ended = emp.age?.until === year ? emp.age.kind : null;
  if (ended === 'Dark') {
    addUnrest(emp, -12);
    pushEvent(ctx, year, 'technology', `Renaissance of ${emp.name}`, ctx.phrases.pick('renaissance', [
      `Someone in ${emp.name} opened a sealed archive to look for firewood, and began to read. The dark age ended about there.`,
      `After ${year - emp.age!.since} years of decline, ${emp.name} started to rebuild, beginning with the schools.`,
      `Engineers in ${emp.name} restarted a reactor that their ancestors had worshipped. The lights came on across nine cities.`,
      `${emp.name} came out of ${year - emp.age!.since} dark years smaller, poorer, and very curious.`,
    ]), { empireId: emp.id, systemId: emp.capitalSystemId });
    return;
  }
  // What rises fastest is hardest to hold up
  if (ended === 'Golden' && emp.techLevel >= 30 && rng.chance(0.25)) return beginDarkAge(ctx, emp, year);
  const rested = year - (emp.age?.until ?? emp.foundedYear);
  if (size < 4 || rested < 300) return;
  // The more there is to know, the easier it is to lose
  const frailty = emp.techLevel < 30 ? 0 : 0.004 + Math.min(0.022, (emp.techLevel - 30) * 0.0003) + ((emp.unrest ?? 0) >= 15 ? 0.01 : 0);
  if (rng.chance(frailty)) beginDarkAge(ctx, emp, year);
  else if ((emp.economy?.stability ?? 0) >= 88 && (emp.population?.prosperity ?? 0) >= 0.62 && rng.chance(0.007)) beginGoldenAge(ctx, emp, year);
}

/** A stagnant nation comes apart, wakes, or waits. */
function turnStagnant(ctx: HistoryContext, actions: EpochActions, emp: Empire, year: number) {
  const { rng } = ctx;
  const size = ctx.empireSystems.get(emp.id)?.size ?? 0;
  if (size >= 6 && rng.chance(0.05)) {
    actions.secede(emp, rng.range(0.25, 0.45), 'Secession');
    return;
  }
  if (year - (emp.stagnantSince ?? year) < 150 || !rng.chance(0.05)) return;
  awaken(emp, year);
  emp.doctrine = 'Ascendant Power';
  emp.ambition = Number(rng.range(1, 1.5).toFixed(2));
  pushEvent(ctx, year, 'diplomacy', `Awakening of ${emp.name}`, ctx.phrases.pick('awakening', [
    `The gates of ${emp.name} opened without warning. Its envoys asked, politely, which of their neighbors were still there.`,
    `A new generation in ${emp.name} had never been told why the borders were closed, and opened them.`,
    `Fleets that ${emp.name} had kept in storage for lifetimes were fueled again. Those nearby began to count them.`,
    `${emp.name} ended its long isolation. It had missed several wars, and seemed eager to catch up.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId });
}

export function awaken(emp: Empire, year: number) {
  emp.status = 'Active';
  emp.renewedYear = year;
  emp.stagnantSince = undefined;
}

/** A nation with nobody left in it is only a set of claims, and claims lapse. */
function endEmpty(ctx: HistoryContext, actions: EpochActions, emp: Empire, year: number) {
  const held = [...(ctx.empireSystems.get(emp.id) ?? [])].map((id) => ctx.systemById.get(id)!);
  pushEvent(ctx, year, 'catastrophe', `The Last of ${emp.name}`, ctx.phrases.pick('empty', [
    `The last settlement of ${emp.name} was found with its doors open and its lights on. Its ${plural(held.length, 'system')} went back to being nobody's.`,
    `${emp.name} existed for some years after its people did not. A clerk elsewhere finally closed the file.`,
    `Automated stations went on answering in the name of ${emp.name} until their batteries failed. Nobody had lived there for a generation.`,
    `The final citizen of ${emp.name} appointed themself ruler, declared a holiday, and left.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId });
  for (const s of held) {
    for (const p of s.planets) if (p.colonyEmpireId === emp.id) p.colonyEmpireId = null;
    s.stations = s.stations.filter((st) => st.empireId !== emp.id);
    if (s.empireId === emp.id) {
      s.empireId = null;
      s.isCapital = false;
    }
    actions.syncSystem(s);
  }
  actions.collapse(emp, year);
}

/** How many city-worlds a nation can keep fed and filled. */
export const cityLimit = (worlds: number) => Math.max(1, Math.floor(worlds * 0.15));

/** City-worlds that a nation can no longer feed or fill empty out, and something grows back. */
function crumbleCities(ctx: HistoryContext, emp: Empire, year: number) {
  const { rng } = ctx;
  const worlds = worldsOf(ctx, emp);
  const cities = worlds.filter((p) => p.biome === 'Ecumenopolis' && !ctx.systemById.get(p.systemId)?.isCapital);
  if (cities.length === 0) return;
  const smallest = [...cities].sort((a, b) => a.populationBillions - b.populationBillions || a.id.localeCompare(b.id))[0];
  const risk =
    (cities.length > cityLimit(worlds.length) * 1.5 ? 0.16 : 0) +
    ((emp.economy?.net.food ?? 0) < 0 ? 0.08 : 0) +
    (smallest.populationBillions < smallest.size * 1.2 ? 0.1 : 0) +
    (inAge(emp, 'Dark', year) ? 0.08 : 0);
  if (!rng.chance(risk)) return;
  for (const w of worlds.filter((p) => p !== smallest).sort((a, b) => b.habitability - a.habitability).slice(0, 6)) {
    movePeople(smallest, w, smallest.populationBillions * 0.12);
  }
  smallest.biome = 'Relic';
  smallest.habitability = 55;
  smallest.energy = 5;
  smallest.minerals = 7;
  chronicleSeries(ctx, year, emp, {
    kind: 'emptied', category: 'catastrophe', systemId: smallest.systemId,
    once: () => [`The Emptying of ${smallest.name}`, ctx.phrases.pick('city-falls', [
      `The convoys that fed ${smallest.name} came less often, and then only for passengers. Trees took the lower levels first.`,
      `${emp.name} stopped lighting the outer districts of ${smallest.name}, then the inner ones. A few billion stayed on to farm the roofs.`,
      `No order was ever given to abandon ${smallest.name}. ${emp.name} simply noticed one year that most of it was quiet.`,
      `Scavengers came to ${smallest.name} from every world of ${emp.name}. The city had taken centuries to build and lasted them longer than that.`,
    ])],
    many: (n, since) => [`Decline of the Great Cities of ${emp.name}`, `Between Year ${since} and Year ${year}, ${plural(n, 'city-world')} of ${emp.name} emptied, ending with ${smallest.name}. There had never been enough grain in the galaxy for all of them.`],
  });
}

/** Friends of many centuries fall out, and old unions lose their purpose. Without this, everyone ends up allied with everyone. */
function partWays(ctx: HistoryContext, year: number) {
  const { rng } = ctx;
  for (const fed of [...ctx.federations]) {
    if (fed.memberEmpireIds.length < 2 || year - fed.foundedYear < 600 || !rng.chance(0.03)) continue;
    const members = fed.memberEmpireIds.map((id) => ctx.empireById.get(id)!);
    for (const m of members) m.federationId = null;
    ctx.federations = ctx.federations.filter((f) => f !== fed);
    pushEvent(ctx, year, 'diplomacy', `Dissolution of ${fed.name}`, ctx.phrases.pick('dissolution', [
      `After ${year - fed.foundedYear} years, nobody in ${fed.name} could say what it was for. Its ${members.length} members divided the furniture and went home.`,
      `${fed.name} had been founded against enemies who no longer existed. In Year ${year} its members noticed one another instead.`,
      `The last session of ${fed.name} voted to end it, ${members.length} to none. It was the first unanimous vote in two centuries.`,
    ]), { empireId: fed.leaderEmpireId, secondaryEmpireId: fed.memberEmpireIds.find((id) => id !== fed.leaderEmpireId), systemId: ctx.empireById.get(fed.leaderEmpireId)?.capitalSystemId });
  }
  for (let i = 0; i < ctx.empires.length; i++) {
    const a = ctx.empires[i];
    if (!isNation(a) || year - a.foundedYear < 500) continue;
    for (let j = 0; j < i; j++) {
      const b = ctx.empires[j];
      if (!isNation(b) || year - b.foundedYear < 500 || (a.relations?.[b.id]?.opinion ?? 0) < 35) continue;
      if (a.overlordId === b.id || b.overlordId === a.id || (a.federationId && a.federationId === b.federationId)) continue;
      if (!rng.chance(0.008)) continue;
      const pk = pairKey(a.id, b.id);
      ctx.trustMap.set(pk, 0);
      ctx.warGrievances.set(pk, -50);
      a.allies = a.allies.filter((id) => id !== b.id);
      b.allies = b.allies.filter((id) => id !== a.id);
      if (!a.rivals.includes(b.id)) a.rivals.push(b.id);
      if (!b.rivals.includes(a.id)) b.rivals.push(a.id);
      pushEvent(ctx, year, 'diplomacy', `Falling-Out of ${a.name} & ${b.name}`, ctx.phrases.pick('falling-out', [
        `${a.name} and ${b.name} had been friends for so long that neither remembered the terms. They reread them in Year ${year}, and disagreed.`,
        `A toast at a state dinner was translated too accurately. ${a.name} recalled its ambassador from ${b.name} before dessert.`,
        `${b.name} raised its tolls, ${a.name} raised its voice, and an old alliance was over within the season.`,
        `Maps printed in ${a.name} began to show three systems of ${b.name} in the wrong color. ${b.name} did not accept that it was a printing error.`,
        `The debt that ${b.name} owed ${a.name} came due after generations of polite silence. The silence that followed was not polite.`,
      ]), { empireId: a.id, secondaryEmpireId: b.id, systemId: a.capitalSystemId });
    }
  }
}

/** Ages, awakenings, and endings for the epoch ending in `year`. */
export function stepAges(ctx: HistoryContext, actions: EpochActions, year: number, mustEndure: () => boolean) {
  partWays(ctx, year);
  for (const emp of [...ctx.empires]) {
    if (emp.crisisId || emp.status === 'Extinct' || !ctx.empireSystems.get(emp.id)?.size) continue;
    if (worldsOf(ctx, emp).length === 0) {
      if (!mustEndure()) endEmpty(ctx, actions, emp, year);
      continue;
    }
    crumbleCities(ctx, emp, year);
    if (emp.status === 'Fallen') turnStagnant(ctx, actions, emp, year);
    else turnAges(ctx, actions, emp, year);
  }
}

interface Series {
  /** What repeats; kept on the event, so that a continued save goes on counting */
  kind: string;
  category: HistoryCategory;
  systemId?: string;
  /** Added up over the series */
  amount?: number;
  once: () => [title: string, description: string];
  many: (count: number, since: number, amount: number) => [title: string, description: string];
}

/** Years within which a repeat joins the entry already there, the longest such an entry runs, and how long the Chronicle then stays quiet. */
const JOIN = 200, LONGEST = 500, QUIET = 500;

/** Records something that happens to a nation again and again as one entry that grows, instead of dozens alike. */
export function chronicleSeries(ctx: HistoryContext, year: number, emp: Empire, s: Series) {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (year - e.year > LONGEST + QUIET) break;
    if (e.empireId !== emp.id || e.series?.kind !== s.kind) continue;
    if (year - e.series.until <= JOIN && year - e.year <= LONGEST) {
      const series = { kind: s.kind, count: e.series.count + 1, until: year, amount: e.series.amount + (s.amount ?? 0) };
      const [base, description] = s.many(series.count, e.year, series.amount);
      // The grown entry keeps its own number if it already had this title
      const title = e.series.count > 1 ? e.title : ordinalName(base, ctx.usedTitles);
      ctx.events[i] = { ...e, title, description, series };
      return;
    }
    if (year - e.series.until < QUIET) return;
    break;
  }
  const [title, description] = s.once();
  pushEvent(ctx, year, s.category, title, description, {
    empireId: emp.id, systemId: s.systemId, quadrantId: s.systemId ? ctx.systemById.get(s.systemId)?.quadrantId : undefined,
  });
  ctx.events[ctx.events.length - 1].series = { kind: s.kind, count: 1, until: year, amount: s.amount ?? 0 };
}

