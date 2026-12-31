import { openWarsOf } from './warfare';
import { because, given, latest, ownEvent } from './motives';
import { blame, reasons } from './causes';
import { ills } from './finance';
import type { Cause, Empire, HistoryCategory, NationAge, TechnologyId } from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { pairKey } from './util';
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
  const art = lost ? TECHNOLOGIES[lost].name : 'legacy industrial systems';
  const after = emp.age?.kind === 'Golden' && emp.age.until === year && [...ctx.events].reverse().find((e) => e.empireId === emp.id && e.title.includes('Golden Age of'));
  const causes = reasons(ills(emp), !!after && { text: 'Unsustainable fiscal commitments from the preceding boom', event: after.id });
  const id = pushEvent(ctx, year, 'catastrophe', `Dark Age of ${emp.name}`, ctx.phrases.pick('dark-age', [
    `The last senior technicians trained on ${art} in ${emp.name} died without funded apprenticeships to replace them. Maintenance backlogs spread from the shipyards to the civil grids.`,
    `Supply-chain attrition left ${emp.name} unable to manufacture replacement parts for ${art}. When the primary installations failed, local yards lacked both the tooling and the documentation to rebuild them.`,
    `Budget collapses across ${emp.name} forced the closure of technical archives, beginning with the manuals for ${art}. Outer sectors went decades without telemetry updates or spare-part shipments from the capital.`,
    `Inter-service disputes and treasury cuts paralyzed the maintenance corps of ${emp.name} until ${art} fell out of operational use across its core worlds.`,
    `Relay blackouts severed the outer provinces of ${emp.name} from central technical support. Within two generations, local crews could no longer service ${art} and cannibalized existing units for scrap.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes });
  blame(emp, 'A dark age', 6, id);
}

export function beginGoldenAge(ctx: HistoryContext, emp: Empire, year: number) {
  emp.age = { kind: 'Golden', since: year, until: year + ctx.rng.int(4, 10) * 25 };
  pushEvent(ctx, year, 'wonder', `Golden Age of ${emp.name}`, ctx.phrases.pick('golden-age', [
    `Sustained trade surpluses and low border tensions gave ${emp.name} an extended period of expansion. Universities expanded enrollment, shipyards ran at full capacity, and municipal debt fell to historic lows.`,
    `Foreign trade delegations visiting the core systems of ${emp.name} reported full orbital docks, stable grain reserves, and industrial output unmatched in the sector.`,
    `${emp.name} entered a prolonged era of fiscal stability, high literacy, and uninterrupted freight traffic across its major lanes.`,
    `With military expenditures held to garrison levels, ${emp.name} directed record budgets into research institutes, planetary infrastructure, and merchant tonnage.`,
    `High crop yields, steady mineral shipments, and a stable administration brought ${emp.name} decades of rising living standards and low civil unrest.`,
  ]), {
    empireId: emp.id, systemId: emp.capitalSystemId,
    causes: reasons(
      !openWarsOf(ctx, emp.id).length && because(ownEvent(ctx, emp, year, 200, /^Treaty of/), 'Peace on its borders'),
      because(ownEvent(ctx, emp, year, 200, /^Rise of the .* Exchange|^Road to|^Commercial Alliance|^The Great Compact/), 'Trade and agreement at home and abroad'),
      (emp.population?.education ?? 0) > 0.6 && { text: 'Good schools' },
      (emp.economy?.net.food ?? 0) > 5 && { text: 'Full granaries' },
      { text: 'A stable government' },
    ).slice(0, 4),
  });
}

function turnAges(ctx: HistoryContext, actions: EpochActions, emp: Empire, year: number) {
  const { rng } = ctx;
  const size = ctx.empireSystems.get(emp.id)?.size ?? 0;
  if (inAge(emp, 'Dark', year)) {
    emp.techLevel = Math.max(8, Math.floor(emp.techLevel * 0.96));
    if (rng.chance(0.6)) forget(ctx, emp);
    addUnrest(emp, 4, 'A dark age');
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
      `Surveyors in ${emp.name} recovered intact technical manuals from a sealed municipal archive and restored three dormant fabrication lines, marking the turn out of decline.`,
      `After ${year - emp.age!.since} years of contraction, ${emp.name} restored its technical academies and reopened orbital drydocks across the core worlds.`,
      `Maintenance crews in ${emp.name} brought a mothballed fusion station back online, restoring grid power to six industrial districts and restarting local heavy manufacturing.`,
      `${emp.name} emerged from ${year - emp.age!.since} years of contraction with fewer systems and thinner margins, but with functioning shipyards and a rebuilt technical corps.`,
    ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: [given('Knowledge that had survived the dark age', ownEvent(ctx, emp, year, 400, /^Dark Age of/))] });
    return;
  }
  // What rises fastest is hardest to hold up
  if (ended === 'Golden' && emp.techLevel >= 30 && rng.chance(0.25)) return beginDarkAge(ctx, emp, year);
  const rested = year - (emp.age?.until ?? emp.foundedYear);
  if (size < 4 || rested < 300) return;
  // The more there is to know, the easier it is to lose
  const frailty = emp.techLevel < 30 ? 0 : 0.004 + Math.min(0.022, (emp.techLevel - 30) * 0.0003) + ((emp.unrest ?? 0) >= 15 ? 0.01 : 0);
  if (rng.chance(frailty)) beginDarkAge(ctx, emp, year);
  else if ((emp.economy?.stability ?? 0) >= 88 && (emp.population?.prosperity ?? 0) >= 0.62 && rng.chance(0.007 * (1 + (emp.commerce ?? 0) * 12))) beginGoldenAge(ctx, emp, year);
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
    `Border stations of ${emp.name} resumed active transponder traffic after centuries of silence, issuing formal navigation notices to neighboring fleets.`,
    `A new administration in ${emp.name} repealed the old isolation edicts, reopened border checkpoints, and dispatched diplomatic couriers to surrounding systems.`,
    `Reserve squadrons that ${emp.name} had held in orbital mothballs for generations were refitted and crewed, prompting immediate reconnaissance sweeps by neighboring powers.`,
    `${emp.name} ended its prolonged isolation, reactivating long-range relays and deploying patrol cruisers along lanes it had ignored for centuries.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: reasons({ text: 'A generation that had never seen the outside' }, because(ownEvent(ctx, emp, year, 1500, /Retreats into Stagnation$/), 'Centuries of isolation')) });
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
    `Survey vessels entering the last settlement of ${emp.name} found decommissioned habitats, drained water reserves, and abandoned docks. Its ${plural(held.length, 'system')} reverted to unclaimed space.`,
    `The last census of ${emp.name} went unfiled after its final colonies evacuated. Neighboring port authorities formally struck the state from regional navigation registries.`,
    `Automated beacons continued broadcasting the registration codes of ${emp.name} until their radioisotope cells decayed. The last permanent residents had departed decades earlier.`,
    `With its remaining habitats depressurized and its last freighters departed, ${emp.name} ceased to function as an inhabited state. Its ${plural(held.length, 'system')} fell vacant.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: ills(emp) });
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
  smallest.ecology = undefined;
  smallest.habitability = 55;
  smallest.energy = 5;
  smallest.minerals = 7;
  chronicleSeries(ctx, year, emp, {
    causes: reasons(inAge(emp, 'Dark', year) && { text: 'A dark age' }, (emp.economy?.net.food ?? 0) < 0 && { text: 'Too little food for so many people' }, ills(emp, 1)),
    kind: 'emptied', category: 'catastrophe', systemId: smallest.systemId,
    once: () => [`The Emptying of ${smallest.name}`, ctx.phrases.pick('city-falls', [
      `Grain freighters bound for ${smallest.name} cut their schedules as port dues went unpaid, then ran passenger evacuations only. Unmaintained lower tiers flooded and went feral.`,
      `${emp.name} shut down power distribution to the outer arcology rings of ${smallest.name} to conserve fusion fuel. Remaining residents stripped the transit lines and terraced the upper decks for subsistence crops.`,
      `No formal evacuation order was issued for ${smallest.name}. After a decade of rolling blackouts and failed water-reclamation plants, most of the population left on private charters.`,
      `Salvage syndicates from across ${emp.name} moved into the vacated sectors of ${smallest.name}, stripping alloy framing and reactor shielding from towers that had taken centuries to raise.`,
    ])],
    many: (n, since) => [`Decline of the Great Cities of ${emp.name}`, `Between Year ${since} and Year ${year}, ${plural(n, 'city-world')} of ${emp.name} depopulated beyond recovery, ending with ${smallest.name}. The empire's agricultural freight network could no longer sustain their populations.`],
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
      `After ${year - fed.foundedYear} years, the ${members.length} members of ${fed.name} failed to renew the joint defense budget. Each state recalled its liaison officers and closed its mission at the secretariat.`,
      `${fed.name} had been organized to deter powers that had since collapsed or fragmented. In Year ${year}, trade disputes among its remaining members ended the treaty.`,
      `The final council of ${fed.name} voted ${members.length} to zero to dissolve the charter, dividing joint patrol stations and clearinghouse reserves among the signatories.`,
    ]), { empireId: fed.leaderEmpireId, secondaryEmpireId: fed.memberEmpireIds.find((id) => id !== fed.leaderEmpireId), systemId: ctx.empireById.get(fed.leaderEmpireId)?.capitalSystemId, causes: [{ text: 'The danger that had united them was gone' }, given(`${year - fed.foundedYear} years of compromises`, ctx.events.find((e) => e.title.includes(fed.name)))] });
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
        `A treaty-renewal audit between ${a.name} and ${b.name} exposed decades of conflicting tariff exemptions. Talks broke down in Year ${year}, and both capitals recalled their ambassadors.`,
        `A disputed customs seizure along the border escalated into mutual sanctions. ${a.name} closed its consulates in ${b.name} and suspended joint convoy escorts.`,
        `${b.name} raised transit tolls across its border relays; ${a.name} retaliated by freezing bilateral credit lines, ending a generations-old alignment within a single fiscal year.`,
        `Navigation charts issued by ${a.name} reclassified three border systems held by ${b.name} as contested space. ${b.name} mobilized its frontier squadrons in response.`,
        `Long-deferred war debts owed by ${b.name} to ${a.name} were called in during a treasury shortfall. ${b.name} defaulted on the schedule, and diplomatic ties collapsed.`,
      ]), { empireId: a.id, secondaryEmpireId: b.id, systemId: a.capitalSystemId, causes: reasons({ text: 'Outdated alliance terms with diverging strategic interests' }, because(latest(ctx, year, 3000, (e) => e.category === 'diplomacy' && /^Concord|^Commercial/.test(e.title) && [a.id, b.id].includes(e.empireId ?? '') && [a.id, b.id].includes(e.secondaryEmpireId ?? '')), 'A treaty both sides had outgrown')) });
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
  causes?: Cause[];
}

/** Years within which a repeat joins the entry already there, the longest such an entry runs, and how long the Chronicle then stays quiet. */
const JOIN = 200, LONGEST = 500, QUIET = 500;

/** Records something that happens to a nation again and again as one entry that grows, instead of dozens alike. */
export function chronicleSeries(ctx: HistoryContext, year: number, emp: Empire, s: Series): string | undefined {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (year - e.year > LONGEST + QUIET) break;
    if (e.empireId !== emp.id || e.series?.kind !== s.kind) continue;
    if (year - e.series.until <= JOIN && year - e.year <= LONGEST) {
      // Within one step, the later of two things may be told first
      const from = Math.min(e.year, year), series = { kind: s.kind, count: e.series.count + 1, until: Math.max(e.series.until, year), amount: e.series.amount + (s.amount ?? 0) };
      const [base, told] = s.many(series.count, from, series.amount);
      // Two in the same few years are not a period
      const description = year > from ? told
        : told.replace(new RegExp(`(between|from) Year ${year} (and|to) Year ${year}`, 'i'), (m) => `${m[0] === m[0].toUpperCase() ? 'In' : 'in'} Year ${year}`);
      // The grown entry keeps its own number if it already had this title
      const title = e.series.count > 1 ? e.title : ordinalName(base, ctx.usedTitles);
      // The later reasons count as much as the first
      const causes = reasons(e.causes, s.causes);
      ctx.events[i] = { ...e, title, description, series, ...(causes.length && { causes }) };
      return e.id;
    }
    if (year - e.series.until < QUIET) return e.id;
    break;
  }
  const [title, description] = s.once();
  const id = pushEvent(ctx, year, s.category, title, description, {
    causes: s.causes, empireId: emp.id, systemId: s.systemId, quadrantId: s.systemId ? ctx.systemById.get(s.systemId)?.quadrantId : undefined,
  });
  ctx.events[ctx.events.length - 1].series = { kind: s.kind, count: 1, until: year, amount: s.amount ?? 0 };
  return id;
}

