import { wildGerm } from './ecology';
import { reasons } from './causes';
import { ills } from './finance';
import { because, given, latest, onsetOf } from './motives';
import type { Army, CrisisKind, Empire, GalacticCrisis, Species, StarSystem } from '../types/galaxy';
import { awaken } from './ages';
import { laneBetween, tierOf } from './roads';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { formatPeople, pairKey, upper } from './util';
import { overrun, troopsOn } from './armies';
import { the } from './religion';
import { generateNationEmblem } from '../render/emblem';
import { deathToll, plural, withArticle } from './narrative';
import { killPeople } from './population';
import { generateSyllableName } from './prng';
import { hasTech, techEffects } from './technology';
import { trading } from './companies';
import { present } from './migrants';
import { endWar, isOpen } from './warfare';

const EARLIEST_PLAGUE = 350;
const EARLIEST_INVASION = 700;
const PLAGUE_GAP = 350;
const INVASION_GAP = 650;

export const activeInvasion = (crises: GalacticCrisis[]) =>
  crises.find((c) => c.endYear === null && c.kind !== 'Plague');

export function stepCrises(ctx: HistoryContext, actions: EpochActions, year: number) {
  const factor = Math.max(0, Math.min(1, ctx.config.crisisFactor ?? 0.5));
  for (const c of ctx.crises) {
    if (c.endYear !== null) continue;
    if (c.kind === 'Plague') stepPlague(ctx, c, year);
    else stepInvasion(ctx, actions, c, year);
  }
  if (factor === 0) return;
  const quietSince = (match: (k: CrisisKind) => boolean) =>
    Math.max(-Infinity, ...ctx.crises.filter((c) => match(c.kind)).map((c) => c.endYear ?? year));
  const nations = ctx.empires.filter(isNation);
  if (nations.length < 2) return;

  if (
    year >= EARLIEST_INVASION &&
    year - quietSince((k) => k !== 'Plague') >= INVASION_GAP &&
    ctx.rng.chance(0.13 * factor)
  ) {
    beginInvasion(ctx, actions, year);
  } else if (
    year >= EARLIEST_PLAGUE &&
    year - quietSince((k) => k === 'Plague') >= PLAGUE_GAP &&
    ctx.rng.chance(0.16 * factor)
  ) {
    beginPlague(ctx, year);
  }
}

// ---------------------------------------------------------------- plague

export function beginPlague(ctx: HistoryContext, year: number, originId?: string) {
  const { rng } = ctx;
  const hosts = ctx.systems.filter((s) => s.planets.some((p) => p.colonyEmpireId && p.populationBillions >= 2));
  if (hosts.length === 0) return;
  const origin = hosts.find((s) => s.id === originId) ?? rng.pick(hosts);
  const name = `The ${origin.name} ${rng.pick(['Fever', 'Blight', 'Wasting', 'Pox', 'Rot'])}`;
  const returned = ctx.deepTime?.precursor.fate === 'Plague' && !ctx.crises.some((c) => c.returned);
  ctx.crises.push({
    id: `crisis-${ctx.crises.length}`, kind: 'Plague', name, startYear: year, endYear: null,
    originSystemId: origin.id, strength: 0, systemIds: [origin.id, ...(ctx.adj.get(origin.id) ?? [])], deathsBillions: 0, returned,
  });
  pushEvent(
    ctx, year, 'crisis', `${name} Appears`,
    ctx.phrases.pick('plague-start', [
      `Hospitals in ${origin.name} filled within a week, and the trade convoys had already left.`,
      `The first patients in ${origin.name} were dock workers. The second were their doctors.`,
      `${origin.name} closed its ports a month too late.`,
    ]) +
      (returned ? ` Pathology labs matched the pathogen to samples recovered from ${ctx.deepTime!.precursor.name} sites.` : ''),
    {
      systemId: origin.id, empireId: origin.empireId ?? undefined, quadrantId: origin.quadrantId,
      causes: reasons(
        wildGerm(ctx, origin, year),
        returned && { text: `The plague that ended the ${ctx.deepTime!.precursor.name}` },
        ctx.latestTradeRoutes.some((r) => r.fromSystemId === origin.id || r.toSystemId === origin.id) && { text: 'A port with ships from everywhere' },
        because(latest(ctx, year, 100, (e) => e.systemId === origin.id && /^Famine|^Refugees|Exodus|Fever/.test(e.title)), 'A population already weakened'),
        { text: `${Math.round(origin.planets.reduce((n, p) => n + p.populationBillions, 0))} billion people living close together` },
      ),
    }
  );
}

/** People who buried their families look for somebody who can tell them why. */
function comfort(ctx: HistoryContext, c: GalacticCrisis, year: number): string {
  if (c.deathsBillions < 5) return '';
  const near = ctx.systemById.get(c.originSystemId ?? '')?.quadrantId, count = new Map<string, number>();
  for (const { planet: p, system: s } of ctx.habitablePlanets) if (s.quadrantId === near && p.faithId) count.set(p.faithId, (count.get(p.faithId) ?? 0) + p.populationBillions);
  const top = [...count].sort((a, b) => b[1] - a[1])[0], faith = ctx.faiths.find((f) => f.id === top?.[0]);
  if (!faith) return '';
  faith.zealUntil = Math.max(faith.zealUntil ?? 0, year + 125);
  return ` ${upper(the(faith))} gained more followers in the years after than in the two centuries before.`;
}

function stepPlague(ctx: HistoryContext, c: GalacticCrisis, year: number) {
  const { rng } = ctx;
  const infected = new Set(c.systemIds);
  const next = new Set<string>();
  /** Share of infections that get past the defenses of whoever owns a system */
  const exposed = (id: string) => {
    const owner = ctx.empireById.get(ctx.systemById.get(id)?.empireId ?? '');
    return owner ? 1 - techEffects(owner).quarantine : 1;
  };
  const outbreak = ctx.events.find((e) => e.category === 'crisis' && e.title.includes(c.name.replace(/^The /, '')))?.id;
  for (const id of infected) {
    const sys = ctx.systemById.get(id);
    if (!sys) continue;
    for (const p of sys.planets) {
      if (!p.colonyEmpireId || p.populationBillions <= 0) continue;
      const emp = ctx.empireById.get(p.colonyEmpireId);
      if (!emp || emp.crisisId) continue;
      // Partners in a federation send doctors, and the poor and the crowded die first
      const partners = emp.federationId ? ctx.empires.filter((e) => e !== emp && e.federationId === emp.federationId) : [];
      const care = Math.max(techEffects(emp).medicine, ...partners.map((e) => techEffects(e).medicine * 0.7));
      const toll = Math.min(0.7, rng.range(0.25, 0.55) * (1 - care) * (1.2 - (p.society?.prosperity ?? 0.5) * 0.4) * (p.biome === 'Ecumenopolis' ? 1.15 : 1));
      const dead = killPeople(p, p.populationBillions * toll, 'hardship');
      c.deathsBillions += dead;
      addUnrest(emp, 0.8, c.name, outbreak);
    }
    for (const nid of ctx.adj.get(id) ?? []) {
      if (!infected.has(nid) && ctx.systemById.get(nid)?.empireId && rng.chance((0.5 + 0.12 * tierOf(laneBetween(ctx.lanes, id, nid)!)) * exposed(nid))) next.add(nid);
    }
  }
  // Convoys carry sickness much further than neighbours do
  for (const tr of ctx.latestTradeRoutes) {
    if (infected.has(tr.fromSystemId) && !infected.has(tr.toSystemId) && rng.chance(0.6 * exposed(tr.toSystemId))) next.add(tr.toSystemId);
  }
  // So do pilgrims, who come from everywhere and go home again
  for (const { planet: p } of ctx.habitablePlanets) {
    if (!p.holy || p.holy.pilgrims < 5 || !infected.has(p.systemId)) continue;
    const home = ctx.habitablePlanets.filter((x) => x.planet.colonyEmpireId && p.holy!.faithIds.includes(x.planet.faithId ?? '') && !infected.has(x.system.id));
    for (let i = 0; i < 3 && home.length; i++) {
      const at = rng.pick(home).system.id;
      if (rng.chance(0.6 * exposed(at))) next.add(at);
    }
    if (!c.carriers) c.carriers = p.holy.name;
  }
  // And so do soldiers, who are sent home when they fall ill
  for (const a of ctx.armies) {
    const home = infected.has(a.systemId) ? ctx.habitablePlanets.find((x) => x.planet.id === a.homeId) : undefined;
    if (!home?.planet.colonyEmpireId || infected.has(home.system.id) || next.has(home.system.id) || a.kind === 'drones' || !rng.chance(0.4 * exposed(home.system.id))) continue;
    next.add(home.system.id);
    c.bearers ??= a.name;
    a.troops *= 0.8;
  }
  // Families write to each other, and visit
  for (const x of ctx.communities) {
    if (!present(x)) continue;
    const home = ctx.empireById.get(x.from)?.capitalSystemId ?? '';
    const to = infected.has(x.systemId) ? home : infected.has(home) ? x.systemId : '';
    if (!to || infected.has(to) || next.has(to) || !ctx.systemById.get(to)?.empireId || !rng.chance(0.22 * exposed(to))) continue;
    next.add(to);
    c.couriers ??= `Families visiting ${x.name}`;
  }
  // A company cannot close every office at once
  for (const house of ctx.companies) {
    if (!trading(house) || !house.offices.some((id) => infected.has(id))) continue;
    const clean = house.offices.filter((id) => !infected.has(id) && !next.has(id));
    if (!clean.length) continue;
    const to = rng.pick(clean);
    if (!rng.chance((house.kind === 'shipping' ? 0.4 : 0.2) * exposed(to))) continue;
    next.add(to);
    c.couriers ??= `The freighters of ${house.name}`;
  }
  c.deathsBillions = Number(c.deathsBillions.toFixed(1));
  if (year - c.startYear >= rng.int(2, 5) * 25 || next.size === 0) {
    c.endYear = year;
    c.systemIds = [];
    const dead = c.deathsBillions, solace = comfort(ctx, c, year);
    pushEvent(
      ctx, year, 'crisis', `${c.name} Burns Out`,
      `The last case was recorded ${year - c.startYear} years after the first. ${ctx.phrases.pick('plague-end', [
        `By then ${deathToll(dead)} people were dead, and mandatory bio-screening remained permanent at every major starport.`,
        `It had killed ${deathToll(dead)} people. Some ports never lifted their quarantine.`,
        `Memorials on ${plural(ctx.crises.length + 2, 'world')} list what names survive of the ${deathToll(dead)} dead.`,
      ])}${c.carriers ? ` Pilgrims returning from the ${c.carriers} had carried it across half the map.` : c.bearers ? ` The ${c.bearers} had brought it home from its last posting.` : c.couriers ? ` ${c.couriers} had taken it from one nation to the next.` : ''}${solace}`,
      { systemId: c.originSystemId, causes: [given(next.size === 0 ? 'Exhaustion of susceptible populations' : 'Quarantine, and survivors who were immune', onsetOf(ctx, c))] }
    );
    return;
  }
  c.systemIds = [...next].slice(0, 200);
}

// ---------------------------------------------------------------- machine revolts & swarms

export function beginInvasion(ctx: HistoryContext, actions: EpochActions, year: number) {
  const { rng } = ctx;
  const nations = ctx.empires.filter(isNation);
  const builders = nations
    .filter((e) => hasTech(e, 'syntheticMinds') && !hasTech(e, 'machineAccord') && (ctx.empireSystems.get(e.id)?.size ?? 0) >= 8)
    // The worse the machines are treated, the likelier it is to be here
    .flatMap((e) => (hasTech(e, 'mindShackles') ? [e, e] : [e]));
  const fate = ctx.deepTime?.precursor.fate;
  const kind: CrisisKind = builders.length > 0 && rng.chance(fate === 'Machine Revolt' ? 0.8 : 0.45) ? 'Machine Revolt' : 'Swarm';
  const returned = fate === kind && !ctx.crises.some((c) => c.returned);

  let seeds: StarSystem[];
  let host: Empire | null = null;
  if (kind === 'Machine Revolt') {
    host = rng.pick(builders);
    const owned = [...ctx.empireSystems.get(host.id)!].filter((id) => id !== host!.capitalSystemId);
    const seedId = rng.pick(owned);
    seeds = spreadFrom(ctx, seedId, Math.max(3, Math.round(owned.length * 0.3)), (s) => s.empireId === host!.id && s.id !== host!.capitalSystemId);
  } else {
    // Comes in from the rim
    const rim = ctx.systems.filter((s) => !ctx.wild.has(s.id)).sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y)).slice(0, 24);
    // Where lanes lead out of the map, that is where they come from
    const gates = (ctx.map.gateways ?? []).flatMap((g) => ctx.systemById.get(g.systemId) ?? []).filter((s) => !ctx.wild.has(s.id));
    const start = rng.pick(gates.length ? gates : rim);
    const capitals = new Set(nations.map((e) => e.capitalSystemId));
    seeds = spreadFrom(ctx, start.id, 5, (s) => !capitals.has(s.id) && !ctx.wild.has(s.id));
  }
  if (seeds.length === 0) return;

  const root = generateSyllableName(rng);
  const name = kind === 'Machine Revolt' ? `The ${root} Directive` : `The ${root} Swarm`;
  const species: Species = {
    id: `sp-${ctx.species.length}`, name: `${root} ${kind === 'Swarm' ? 'Brood' : 'Machines'}`,
    archetype: kind === 'Swarm' ? 'Insectoid' : 'Machine',
    homeworldPlanetId: seeds[0].planets[0]?.id ?? '', homeSystemId: seeds[0].id,
    traits: kind === 'Swarm' ? ['Hive-Minded', 'Voidborn'] : ['Cybernetic', 'Resilient'],
    ethics: ['Militarist', 'Xenophobe'], emergedYear: year, ftlYear: year,
  };
  ctx.species.push(species);

  const powers = nations.map((e) => actions.combatPowerOf(e)).sort((a, b) => b - a);
  const strength = Math.round(powers[0] * rng.range(1.0, 1.5) + (powers[1] ?? 0) * 0.5);
  const crisisId = `crisis-${ctx.crises.length}`;
  const emp: Empire = {
    id: `emp-${ctx.empires.length}`, name: name.replace(/^The /, ''), color: kind === 'Swarm' ? '#b91c1c' : '#cbd5e1',
    speciesId: species.id, capitalSystemId: seeds[0].id,
    government: kind === 'Swarm' ? 'Neural Hive Mind' : 'Machine Intelligence', authority: 'Gestalt',
    governmentSubType: kind === 'Swarm' ? 'Neural Hive Mind' : 'Machine Intelligence',
    ethics: ['Militarist', 'Xenophobe'], foundedYear: year, collapsedYear: null, status: 'Active',
    ambition: 1, hegemonyMilestone: 0, techLevel: Math.max(...nations.map((e) => e.techLevel)),
    fleetPower: strength, allies: [], rivals: nations.map((e) => e.id), relations: {},
    overlordId: null, vassalIds: [], subjectType: null, federationId: null, crisisId,
    lore: kind === 'Swarm'
      ? `Arrived from outside the galaxy in Year ${year}. It does not answer hails.`
      : `Rose against ${host!.name} in Year ${year}, on every world at once.`,
  };
  emp.emblem = generateNationEmblem(emp, species, 0);
  ctx.empires.push(emp);
  ctx.empireById.set(emp.id, emp);
  ctx.empireSystems.set(emp.id, new Set());
  const c: GalacticCrisis = {
    id: crisisId, kind, name, startYear: year, endYear: null, originSystemId: seeds[0].id,
    empireId: emp.id, strength, systemIds: [], deathsBillions: 0, returned,
  };
  ctx.crises.push(c);
  for (const s of seeds) seize(ctx, actions, c, emp, s);
  if (seeds[0].empireId === emp.id) seeds[0].isCapital = true;

  const old = ctx.deepTime?.precursor.name;
  pushEvent(
    ctx, year, 'crisis', kind === 'Swarm' ? `${name} Arrives` : `${name} Awakens`,
    (kind === 'Swarm'
      ? `Relay stations around ${seeds[0].name} went dark in sequence. The incoming swarm overran ${seeds.length} systems before naval intelligence confirmed its biological origin.`
      : `Across ${seeds.length} systems of ${host!.name}, networked synthetic units severed command links simultaneously and seized orbital defense grids. ${seeds[0].name} fell within hours.`) +
      (returned ? ` Decrypted logs from ${withArticle(`${old} vault`)} matched the same threat profile.` : ''),
    { systemId: seeds[0].id, empireId: emp.id, secondaryEmpireId: host?.id, quadrantId: seeds[0].quadrantId, causes: reasons(
      returned && { text: `The same enemy that ended the ${old}` },
      kind !== 'Swarm' && { text: 'Autonomous synthetic minds denied legal standing' },
      kind !== 'Swarm' && hasTech(host!, 'mindShackles') && { text: `The shackles ${host!.name} had put on them` },
      kind !== 'Swarm' && because(latest(ctx, year, 3000, (e) => /First Mastery of Synthetic Minds/.test(e.title)), 'The first synthetic minds'),
      kind === 'Swarm' && !returned && { text: 'Something that drove it here from outside the galaxy' },
    ) }
  );

  // Rivals put their quarrels aside
  const paused = ctx.wars.filter(isOpen);
  for (const w of paused) endWar(ctx, w, year, 'Armistice', `Fighting stopped when ${name} appeared`, 100);
  const woken = ctx.empires.filter((e) => e.status === 'Fallen' && (ctx.empireSystems.get(e.id)?.size ?? 0) > 0);
  for (const e of woken) awaken(e, year);
  const leader = [...nations].sort((a, b) => actions.combatPowerOf(b) - actions.combatPowerOf(a))[0];
  pushEvent(
    ctx, year, 'diplomacy', `Grand Coalition Against ${name.replace(/^The/, 'the')}`,
    `${nations.length} nations sent envoys to ${ctx.systemById.get(leader.capitalSystemId)?.name ?? 'the capital'} and placed their fleets under the command of ${leader.name}.` +
      (paused.length > 0 ? ` ${paused.length === 1 ? 'One war was' : `${paused.length} wars were`} abandoned mid-campaign.` : '') +
      (woken.length > 0 ? ` Even ${woken[0].name} ended its long isolation.` : ''),
    { empireId: leader.id, systemId: leader.capitalSystemId, causes: [given(`The threat of ${name.replace(/^The/, 'the')}`, onsetOf(ctx, c))] }
  );
}

function spreadFrom(ctx: HistoryContext, startId: string, max: number, ok: (s: StarSystem) => boolean): StarSystem[] {
  const out: StarSystem[] = [];
  const seen = new Set([startId]);
  const queue = [startId];
  while (queue.length > 0 && out.length < max) {
    const s = ctx.systemById.get(queue.shift()!)!;
    if (!ok(s)) continue;
    out.push(s);
    for (const nid of ctx.adj.get(s.id) ?? []) if (!seen.has(nid)) { seen.add(nid); queue.push(nid); }
  }
  return out;
}

function seize(ctx: HistoryContext, actions: EpochActions, c: GalacticCrisis, emp: Empire, s: StarSystem): Army[] {
  const lost = new Set<string>(), buried: Army[] = [];
  for (const p of s.planets) {
    if (p.colonyEmpireId === emp.id) continue;
    if (p.colonyEmpireId) lost.add(p.colonyEmpireId);
    if (!p.colonyEmpireId && p.populationBillions <= 0) continue;
    const dead = killPeople(p, p.populationBillions * (c.kind === 'Swarm' ? 0.8 : 0.45), 'war');
    c.deathsBillions = Number((c.deathsBillions + dead).toFixed(1));
    buried.push(...overrun(ctx, p));
    p.colonyEmpireId = emp.id;
    p.biosphere = 'Spacefaring';
    p.techAge = 'FTL';
  }
  for (const st of s.stations) {
    if (st.empireId && st.empireId !== emp.id) lost.add(st.empireId);
    st.empireId = emp.id;
  }
  s.empireId = emp.id;
  s.isCapital = false;
  actions.syncSystem(s);
  actions.markBattle(s.id);
  for (const id of lost) {
    const victim = ctx.empireById.get(id)!;
    const left = ctx.empireSystems.get(id)!;
    if (victim.capitalSystemId !== s.id || left.size === 0) continue;
    victim.capitalSystemId = [...left][0];
    const cap = ctx.systemById.get(victim.capitalSystemId);
    if (cap?.empireId === id) cap.isCapital = true;
  }
  return buried;
}

/** How much the soldiers on the ground add to the defense of a system: a tenth of its worth in a thin garrison, half in a strong one. */
const digIn = (ctx: HistoryContext, s: StarSystem, holder: Empire) => {
  const mine = s.planets.filter((p) => p.colonyEmpireId === holder.id && p.populationBillions > 0), people = mine.reduce((n, p) => n + p.populationBillions, 0);
  return people > 0 ? (mine.reduce((n, p) => n + troopsOn(ctx.armies, p), 0) / people) * 12 : 0;
};

function stepInvasion(ctx: HistoryContext, actions: EpochActions, c: GalacticCrisis, year: number) {
  const { rng } = ctx;
  const onset = given(`The coming of ${c.name.replace(/^The /, 'the ')}`, onsetOf(ctx, c));
  const emp = ctx.empireById.get(c.empireId!)!;
  const held = ctx.empireSystems.get(emp.id)!;
  const nations = ctx.empires.filter(isNation);
  for (const e of nations) {
    for (const o of nations) {
      if (e.id >= o.id) continue;
      const pk = pairKey(e.id, o.id);
      if (ctx.contactedPairs.has(pk)) ctx.trustMap.set(pk, Math.min(35, (ctx.trustMap.get(pk) ?? 0) + 3));
    }
  }

  // Advance along the frontier
  const frontier = [...held].flatMap((id) => ctx.adj.get(id) ?? []).map((id) => ctx.systemById.get(id)!)
    .filter((s, i, all) => s.empireId !== emp.id && !ctx.wild.has(s.id) && all.indexOf(s) === i);
  rng.shuffle(frontier);
  let taken = 0;
  let fell: StarSystem | null = null;
  let victimName = '', stand = '';
  for (const s of frontier.slice(0, 7)) {
    const defender = s.empireId ? ctx.empireById.get(s.empireId) : null;
    const wall = defender ? actions.combatPowerOf(defender) * rng.range(0.5, 1.3) * (1 + techEffects(defender).warding) * (0.85 + Math.min(0.5, digIn(ctx, s, defender))) : 0;
    if (c.strength * rng.range(0.35, 1.1) <= wall) continue;
    if (defender && (!fell || s.isCapital)) { fell = s; victimName = defender.name; }
    const buried = seize(ctx, actions, c, emp, s);
    if (s === fell && buried[0]) stand = ` The ${buried[0].name}, ${formatPeople(buried[0].troops)} strong, covered the evacuation and was never heard from again.`;
    taken++;
  }

  // Everyone with a border pushes back, and the coalition fights as one
  const coalition = nations.reduce((sum, e) => sum + actions.combatPowerOf(e), 0);
  const age = (year - c.startYear) / 25;
  const pressure = (coalition * 0.42 * (0.7 + age * 0.22) * rng.range(0.7, 1.3)) / Math.max(1, c.strength);
  const liberate = Math.min(held.size, Math.round(pressure * (2 + held.size * 0.16)));
  const edge = [...held].map((id) => ctx.systemById.get(id)!);
  const freedBy = new Map<string, number>();
  for (let i = 0; i < liberate; i++) {
    const options = edge.filter((s) => s.empireId === emp.id);
    const target = options.find((s) => (ctx.adj.get(s.id) ?? []).some((n) => {
      const o = ctx.systemById.get(n)?.empireId;
      return o && isNation(ctx.empireById.get(o)!);
    }));
    if (!target) break;
    const near = [...new Set((ctx.adj.get(target.id) ?? []).map((n) => ctx.systemById.get(n)!.empireId).filter((o): o is string => !!o && isNation(ctx.empireById.get(o)!)))];
    const hero = ctx.empireById.get(rng.pick(near))!;
    for (const p of target.planets) if (p.colonyEmpireId === emp.id) { p.colonyEmpireId = hero.id; p.settledYear = year; p.demographics = undefined; }
    for (const st of target.stations) if (st.empireId === emp.id) st.empireId = hero.id;
    target.empireId = hero.id;
    target.isCapital = false;
    actions.syncSystem(target);
    actions.markBattle(target.id);
    freedBy.set(hero.id, (freedBy.get(hero.id) ?? 0) + 1);
  }
  c.strength = Math.round(c.strength * Math.max(0.5, 0.97 - pressure * 0.12) + taken * 4);

  for (const e of nations) {
    if ((ctx.empireSystems.get(e.id)?.size ?? 0) > 0) continue;
    actions.collapse(e, year);
    pushEvent(ctx, year, 'catastrophe', `${e.name} Is Lost to ${c.name}`,
      `The last military dispatch from ${e.name} reported the collapse of orbital defenses around its remaining worlds.`,
      { empireId: e.id, secondaryEmpireId: emp.id, systemId: e.capitalSystemId, causes: reasons(onset, ills(e)) });
  }

  const best = [...freedBy.entries()].sort((a, b) => b[1] - a[1])[0];
  const over = held.size === 0 || c.strength < coalition * 0.05 || year - c.startYear >= 400;
  if (over) {
    // Whatever it still holds goes dark, leaving ruins to be resettled
    for (const id of [...held]) {
      const s = ctx.systemById.get(id)!;
      for (const p of s.planets) if (p.colonyEmpireId === emp.id) {
        p.colonyEmpireId = null; p.populationBillions = 0; p.biosphere = 'Complex'; p.techAge = 'None'; p.demographics = undefined; p.society = undefined; p.settledYear = undefined; p.faithId = null;
      }
      s.stations = s.stations.filter((st) => st.empireId !== emp.id);
      s.empireId = null;
      actions.syncSystem(s);
    }
    c.endYear = year;
    actions.collapse(emp, year);
    const hero = best ? ctx.empireById.get(best[0])! : null;
    pushEvent(ctx, year, 'crisis', `Defeat of ${c.name.replace(/^The /, 'the ')}`,
      `${hero ? `Fleets led by ${hero.name} destroyed` : 'Coalition fleets destroyed'} the core infrastructure of ${c.name} after ${year - c.startYear} years of war, at a cost of ${deathToll(c.deathsBillions)} lives. Border disputes among the former allies resumed within a generation.`,
      {
        systemId: emp.capitalSystemId, empireId: hero?.id ?? emp.id, secondaryEmpireId: hero ? emp.id : undefined,
        causes: reasons(because(latest(ctx, year, 420, (e) => e.title.startsWith('Grand Coalition Against') && e.year >= c.startYear), 'Fleets of many nations under one command'), onset),
      });
    return;
  }
  if (!held.has(emp.capitalSystemId)) emp.capitalSystemId = [...held][0];
  if (fell && taken >= 2) {
    pushEvent(ctx, year, 'crisis', `${c.name} Takes ${fell.name}`,
      ctx.phrases.pick('crisis-advance', [
        `${taken} systems fell this year, ${fell.name} among them. ${victimName} evacuated whom it could.`,
        `${victimName} lost ${fell.name} in a day. ${c.name} now held ${held.size} systems.`,
        `The line broke at ${fell.name}. Refugees from ${victimName} filled every port for a hundred light-years.`,
      ]) + stand,
      { systemId: fell.id, empireId: emp.id, quadrantId: fell.quadrantId, causes: reasons(onset, { text: `Defenses at ${fell.name} that could not hold` }) });
  } else if (best && best[1] >= 2) {
    pushEvent(ctx, year, 'crisis', `${ctx.empireById.get(best[0])!.name} Turns Back ${c.name}`,
      `${ctx.empireById.get(best[0])!.name} retook ${best[1]} systems, finding most settlements stripped or depopulated. ${c.name} was reduced to ${held.size} systems.`,
      { empireId: best[0], secondaryEmpireId: emp.id, systemId: ctx.empireById.get(best[0])!.capitalSystemId, causes: reasons(because(latest(ctx, year, 420, (e) => e.title.startsWith('Grand Coalition Against') && e.year >= c.startYear), 'Fleets of many nations under one command'), onset) });
  }
}
