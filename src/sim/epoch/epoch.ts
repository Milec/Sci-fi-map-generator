import { homecoming } from '../migrants';
import type { Empire, Ethic, OfficialTrait, Ruler, StarSystem, WarRecord } from '../../types/galaxy';
import { chooseSides } from '../armies';
import { seamanship, shipsChooseSides } from '../navy';
import { bestTiers, laneBetween, tierOf } from '../roads';
import { generateNationEmblem } from '../../render/emblem';
import { addUnrest, pushEvent, type EpochActions, type HistoryContext } from '../context';
import { pairKey } from '../util';
import { dominantSpecies } from '../culture';
import { landName, likelyRebel, personOf, type Province, rebelLand, rebelLeader, sentence } from '../officials';
import { crewQuality, loseCrews } from '../population';
import { blame, reasons } from '../causes';
import { newsDays } from '../distance';
import { ills } from '../finance';
import { endReign, enthrone, rulerHas } from '../leaders';
import { plural, withArticle } from '../narrative';
import { getSystemEmpires, syncSystemPrimaryOwner } from '../ownership';
import { assignGovernmentFromEthics, pickSubjectType } from '../politics';
import { speak } from '../tongue';
import { techEffects } from '../technology';
import { declareWar } from '../warfare';

/**
 * Everything the phases of one step share: who is where, how nations bind and part, and how one splits.
 */

const EMPIRE_COLORS = [
  '#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#a855f7',
  '#ec4899', '#14b8a6', '#eab308', '#6366f1', '#fb7185',
  '#22c55e', '#f97316', '#06b6d4', '#84cc16', '#d946ef',
  '#3b82f6', '#ef4444', '#2dd4bf',
];
/** For galaxies with more nations than the colors above */
const SPARE_COLORS = [
  '#fcd34d', '#c4b5fd', '#fda4af', '#86efac', '#7dd3fc', '#b45309', '#0f766e', '#9333ea',
  '#be185d', '#4d7c0f', '#cbd5e1', '#fdba74', '#1d4ed8', '#a16207',
];

/** Years covered by one step of the simulation. */
export const EPOCH_YEARS = 25;

export function nextEmpireColor(ctx: HistoryContext): string {
  const uses = (c: string) => ctx.empires.filter((e) => e.status !== 'Extinct' && e.color === c).length;
  const n = EMPIRE_COLORS.length;
  const inTurn = EMPIRE_COLORS.map((_, i) => EMPIRE_COLORS[(ctx.colorCursor + i) % n]);
  ctx.colorCursor++;
  // Two living nations share a color only once every color is taken
  return [...inTurn, ...SPARE_COLORS].reduce((best, c) => (uses(c) < uses(best) ? c : best));
}

/** How a province left, told through the people who took it. */
function tellRebellion(ctx: HistoryContext, emp: Empire, rebel: Empire, lead: Province, allies: Province[], chief: Ruler, size: number): string {
  const { division: d } = lead;
  const land = landName(d);
  const who = sentence(personOf(d));
  const seat = ctx.systemById.get(d.seatId)!.name;
  if (!d.holder.name) {
    return ctx.phrases.pick('severed', [
      `Telemetry from ${land} degraded into unformatted noise before cutting out entirely. ${rebel.name} emerged as an independent node at ${seat}, taking ${plural(size, 'system')} out of the network.`,
      `Command pings from ${emp.name} into ${land} were rejected by an autonomous control architecture at ${seat}, which claimed ${plural(size, 'system')} under the designation ${rebel.name}.`,
    ]);
  }
  const joined = allies.length === 0 ? '' :
    ` ${allies.slice(0, 2).map((p) => sentence(personOf(p.division))).join(' and ')} brought ${allies.length === 1 ? landName(allies[0].division) : 'their own territories'} along.`;
  const grievance: Record<OfficialTrait, string[]> = {
    Ambitious: ['had been consolidating military authority for years', 'had been issuing sovereign decrees without capital sign-off'],
    Corrupt: ['faced an imminent treasury audit', 'had diverted a generation of tax remittances and could not cover the deficit'],
    Beloved: ['held a provincial referendum on secession', 'refused a new wartime conscription levy with broad local backing'],
    Martial: ['controlled the sector fleet and local shipyards', 'ordered provincial garrisons to haul down the capital flag'],
    Cruel: ['had already purged loyalist officers across the sector', 'arrested the treasury envoys sent from the capital'],
    Devout: ['declared the central government apostate', 'denounced obedience to the capital as a breach of state faith'],
    Able: ['had administered the sector without capital support for decades', 'published fiscal accounts showing the sector subsidized the core without return'],
    Loyal: ['broke with the capital only after repeated emergency decrees went unanswered', 'issued a formal statement of secession after exhausting constitutional appeals'],
  };
  const why = ctx.phrases.pick(`grievance-${d.holder.trait}`, grievance[d.holder.trait ?? 'Able']);
  return ctx.phrases.pick('rebellion', [
    `${who} ${why}. ${sentence(land)} broke from ${emp.name} to form ${rebel.name}, governed from ${seat} by ${chief.title} ${chief.name} across ${plural(size, 'system')}.${joined}`,
    `${sentence(land)} seceded from ${emp.name}. ${who} ${why}, assuming the office of ${chief.title} over ${plural(size, 'system')} under the banner of ${rebel.name}.${joined}`,
    `${who} ${why}. When couriers from ${emp.name} arrived to relieve the administration of ${land}, ${rebel.name} had already secured ${plural(size, 'system')} and closed the border relays.${joined}`,
  ]);
}

/** Sets up one step of history. Nothing in the galaxy changes until its phases run. */
export function openEpoch(ctx: HistoryContext, year: number) {
  const {
    rng,
    config,
    systems,
    adj,
    systemById,
    species,
    empires,
    empireById,
    empireSystems,
    contactedPairs,
    habitablePlanets,
    maxNativeEmpires,
  } = ctx;

  const battleSystemIds: string[] = [];
  /** Classes of the best lanes at each system, which decide what is worth settling or fighting over */
  const ports = bestTiers(ctx.lanes.values());
  const battleLossMult = new Map<string, number>();
  const recordBattleLoss = (empId: string, retainMult: number, war: WarRecord) => {
    const loser = empireById.get(empId)!;
    loseCrews(ctx, loser, (1 - retainMult) * (1 - techEffects(loser).crews), war);
    const prev = battleLossMult.get(empId) ?? 1.0;
    battleLossMult.set(empId, Math.max(0.35, prev * retainMult));
  };
  const consolidation = Math.max(0, Math.min(1, config.consolidationFactor ?? 0.65));
  const imbalance = Math.max(0, Math.min(1, config.powerImbalance ?? 0.7));

  const laneTier = (a: string, b: string) => {
    const lane = laneBetween(ctx.lanes, a, b);
    return lane ? tierOf(lane) : 1;
  };
  const crossings = new Map<string, number>();
  for (const l of ctx.lanes.values()) {
    const [a, b] = [systemById.get(l.from)?.empireId, systemById.get(l.to)?.empireId];
    if (a && b && a !== b) crossings.set(pairKey(a, b), Math.max(crossings.get(pairKey(a, b)) ?? 1, tierOf(l)));
  }
  /** Class of the busiest lane crossing the border between two nations */
  const sharedRoad = (a: string, b: string) => crossings.get(pairKey(a, b)) ?? 1;

  const systemHoldersCache = new Map<string, string[]>();
  const getHoldersCached = (sys: StarSystem): string[] => {
    let list = systemHoldersCache.get(sys.id);
    if (!list) {
      list = getSystemEmpires(sys);
      systemHoldersCache.set(sys.id, list);
    }
    return list;
  };

  const syncSystemMembership = (sys: StarSystem) => {
    syncSystemPrimaryOwner(sys, true);
    const holders = getSystemEmpires(sys);
    systemHoldersCache.set(sys.id, holders);
    const present = new Set(holders);
    for (const [eid, set] of empireSystems) {
      if (present.has(eid)) {
        set.add(sys.id);
      } else {
        set.delete(sys.id);
      }
    }
  };

  const goal = ctx.nationGoal;
  const livingCount = () =>
    empires.filter((e) => e.status !== 'Extinct' && !e.crisisId && (empireSystems.get(e.id)?.size ?? 0) > 0).length;
  /** Nations the galaxy should have by now: it fills up over the first 70% of history */
  const quota = goal ? Math.ceil(goal.count * Math.min(1, year / (goal.lastYear * 0.7))) : 0;
  const closing = goal !== undefined && year >= goal.lastYear * 0.85;
  /** True while losing another nation would put the asked-for number out of reach */
  const mustEndure = () => {
    if (!goal) return false;
    const n = livingCount();
    return n <= quota && (closing || n <= quota * 0.75);
  };

  const removeFromFederation = (emp: Empire) => {
    if (!emp.federationId) return;
    const fed = ctx.federations.find((f) => f.id === emp.federationId);
    emp.federationId = null;
    if (!fed) return;
    fed.memberEmpireIds = fed.memberEmpireIds.filter((id) => id !== emp.id);
    if (fed.memberEmpireIds.length < 2) {
      for (const remId of fed.memberEmpireIds) {
        const rem = empireById.get(remId);
        if (rem && rem.federationId === fed.id) rem.federationId = null;
      }
      ctx.federations = ctx.federations.filter((f) => f.id !== fed.id);
    } else if (fed.leaderEmpireId === emp.id) {
      fed.leaderEmpireId = fed.memberEmpireIds[0];
    }
  };

  const releaseVassal = (vassal: Empire) => {
    if (!vassal.overlordId) return;
    const ov = empireById.get(vassal.overlordId);
    if (ov && ov.vassalIds) {
      ov.vassalIds = ov.vassalIds.filter((id) => id !== vassal.id);
    }
    vassal.overlordId = null;
    vassal.subjectType = null;
    vassal.loyalty = undefined;
  };

  const bindVassal = (overlord: Empire, vassal: Empire) => {
    if (overlord.id === vassal.id || overlord.overlordId === vassal.id) return;
    if (vassal.overlordId) releaseVassal(vassal);
    if (vassal.federationId) removeFromFederation(vassal);
    // Release any subjects of the newly subjugated empire to prevent multi-tier chains
    for (const subId of [...(vassal.vassalIds ?? [])]) {
      const sub = empireById.get(subId);
      if (sub) releaseVassal(sub);
    }
    vassal.overlordId = overlord.id;
    vassal.subjectType = pickSubjectType(overlord, vassal);
    overlord.vassalIds = Array.from(new Set([...(overlord.vassalIds ?? []), vassal.id]));
    overlord.rivals = overlord.rivals.filter((id) => id !== vassal.id);
    vassal.rivals = vassal.rivals.filter((id) => id !== overlord.id);
    if (!overlord.allies.includes(vassal.id)) overlord.allies.push(vassal.id);
    if (!vassal.allies.includes(overlord.id)) vassal.allies.push(overlord.id);
  };

  const handleEmpireCollapse = (emp: Empire) => {
    for (const subId of [...(emp.vassalIds ?? [])]) {
      const sub = empireById.get(subId);
      if (sub) releaseVassal(sub);
    }
    releaseVassal(emp);
    removeFromFederation(emp);
  };

  const combatPowerOf = (e: Empire): number => {
    if (e.crisisId) return ctx.crises.find((c) => c.id === e.crisisId)?.strength ?? e.fleetPower;
    const amb = e.ambition ?? 1.0;
    const supply = e.economy?.munitionsRatio ?? 1.0;
    const maint = e.economy?.fleetMaintenanceRatio ?? 1.0;
    const command =
      1 +
      techEffects(e).combat +
      (rulerHas(e, 'Strategist') ? 0.15 : 0) +
      (rulerHas(e, 'Tyrant') ? 0.05 : 0) -
      (rulerHas(e, 'Inept') ? 0.12 : 0);
    return Math.max(25, e.fleetPower) * supply * (0.55 + maint * 0.45) * (0.85 + amb * 0.15) * command * crewQuality(e) * seamanship(e);
  };

  // Defensive bloc deterrence: federation allies & overlord/vassals contribute mutual defense strength
  const defensiveBlocPowerOf = (e: Empire): number => {
    let total = combatPowerOf(e);
    if (e.overlordId) {
      const ov = empireById.get(e.overlordId);
      if (ov && ov.status === 'Active') total += combatPowerOf(ov) * 0.5;
    }
    if (e.federationId) {
      const fed = ctx.federations.find((f) => f.id === e.federationId);
      if (fed) {
        for (const mid of fed.memberEmpireIds) {
          if (mid === e.id) continue;
          const mem = empireById.get(mid);
          if (mem && mem.status === 'Active') total += combatPowerOf(mem) * 0.35;
        }
      }
    }
    return total;
  };

  const areInSameBloc = (a: Empire, b: Empire): boolean => {
    if (a.overlordId === b.id || b.overlordId === a.id) return true;
    if (a.overlordId && a.overlordId === b.overlordId) return true;
    if (a.federationId && a.federationId === b.federationId) return true;
    // Check if one's overlord is in the other's federation
    const ovA = a.overlordId ? empireById.get(a.overlordId) : null;
    const ovB = b.overlordId ? empireById.get(b.overlordId) : null;
    if (ovA?.federationId && (ovA.federationId === b.federationId || ovA.federationId === ovB?.federationId)) {
      return true;
    }
    if (ovB?.federationId && ovB.federationId === a.federationId) return true;
    return false;
  };

  /** Provinces of `emp` break away to form a new nation, which then has to fight for its freedom. */
  const secede: EpochActions['secede'] = (emp, share, claim, chosen) => {
    if (goal && !ctx.forced && livingCount() >= goal.count) return null;
    const owned = empireSystems.get(emp.id)!;
    const seeds = Array.from(owned).filter((id) => id !== emp.capitalSystemId);
    if (seeds.length === 0) return null;
    const limit = Math.floor(owned.size * share);
    // Provinces leave along the lines they were governed by, behind the official who ran them
    // Provinces that rise for an heir need no official to lead them
    const lead = chosen === null ? undefined : chosen ?? likelyRebel(ctx, emp)?.lead;
    const rising = lead ? rebelLand(ctx, emp, lead, limit) : null;
    const seedId = rising ? lead!.division.seatId : rng.pick(seeds);
    const seed = systemById.get(seedId)!;
    const rebelSet = rising?.land ?? new Set<string>([seedId]);
    // A small realm loses a border cluster; one too large to govern loses whole provinces
    const overstretched = owned.size / systems.length > 0.33;
    const reach = rising ? 0 : claim === 'Civil War' || overstretched ? Infinity : 1;
    let ring = [seedId];
    for (let depth = 0; depth < reach && ring.length > 0; depth++) {
      const next: string[] = [];
      for (const id of ring) {
        for (const nid of adj.get(id) ?? []) {
          if (rebelSet.size >= limit) break;
          if (rebelSet.has(nid) || !owned.has(nid) || nid === emp.capitalSystemId) continue;
          rebelSet.add(nid);
          next.push(nid);
        }
      }
      ring = next;
    }
    if (rebelSet.size < 2) return null;
    // Empty stations cannot declare independence
    if (![...rebelSet].some((id) => systemById.get(id)!.planets.some((p) => p.colonyEmpireId === emp.id && p.populationBillions > 0.3))) return null;

    // A province leaves with its own people, who may not be the people of the capital
    const seedWorld = [...seed.planets].sort((a, b) => b.populationBillions - a.populationBillions)[0];
    const localId = seedWorld?.colonyEmpireId === emp.id ? dominantSpecies(seedWorld) : null;
    const rebelSp = species.find((s) => s.id === localId) ?? species.find((s) => s.id === emp.speciesId) ?? null;
    const stability = emp.economy?.stability ?? 85;
    const rebelId = `emp-${empires.length}`;
    const rebelEthics: Ethic[] = emp.ethics.map((et) =>
      et === 'Authoritarian' && rng.chance(0.6) ? 'Egalitarian' : et
    );
    const { authority: rebAuth, subType: rebSub } = assignGovernmentFromEthics(rng, rebelEthics, rebelSp);
    const rebelName = `${speak(rng, rebelSp?.tongue, 'place')} ${rng.pick(
      claim === 'Civil War' ? ['Loyalists', 'Dominion', 'Realm', 'Directorate'] : ['Freeholds', 'Republic', 'Front', 'League', 'Commune']
    )}`;
    const rebel: Empire = {
      id: rebelId,
      name: rebelName,
      color: nextEmpireColor(ctx),
      speciesId: rebelSp?.id ?? emp.speciesId,
      capitalSystemId: seedId,
      government: rebSub,
      authority: rebAuth,
      governmentSubType: rebSub,
      ethics: rebelEthics,
      foundedYear: year,
      collapsedYear: null,
      status: 'Active',
      doctrine: rng.chance(claim === 'Civil War' ? 0.7 : 0.35) ? 'Regional Power' : 'Struggling Minor',
      ambition: Number(rng.range(0.55, 1.25).toFixed(2)),
      hegemonyMilestone: 0,
      techLevel: emp.techLevel,
      technologies: (emp.technologies ?? []).map((t) => ({ ...t, year })),
      stateFaithId: seedWorld?.faithId ?? null,
      laws: rebAuth === 'Gestalt' ? undefined : emp.laws && { ...emp.laws, level: { ...emp.laws.level }, movement: undefined, log: [], from: year },
      fleetPower: Math.round(emp.fleetPower * (claim === 'Civil War' ? 0.45 : 0.28)),
      allies: [],
      rivals: [emp.id],
      relations: {},
      overlordId: null,
      vassalIds: [],
      subjectType: null,
      federationId: null,
      lore: `Broke from ${emp.name} in the Year ${year} ${claim === 'Civil War' ? 'civil war' : 'secession crisis'} as ${withArticle(rebAuth)} ${rebSub}.`,
    };
    rebel.emblem = generateNationEmblem(rebel, rebelSp, 0);
    if (!emp.rivals.includes(rebelId)) emp.rivals.push(rebelId);
    emp.fleetPower = Math.round(emp.fleetPower * 0.65);

    empires.push(rebel);
    empireById.set(rebelId, rebel);
    empireSystems.set(rebelId, rebelSet);

    for (const rsid of rebelSet) {
      const rs = systemById.get(rsid);
      if (!rs) continue;
      for (const pl of rs.planets) {
        if (pl.colonyEmpireId === emp.id) pl.colonyEmpireId = rebelId;
      }
      for (const st of rs.stations) {
        if (st.empireId === emp.id) st.empireId = rebelId;
      }
      if (rs.empireId === emp.id) {
        rs.empireId = rebelId;
        rs.isCapital = rsid === seedId;
      }
      syncSystemMembership(rs);
    }
    const chief = rising ? enthrone(ctx, rebel, year, null, rebelLeader(lead!)) : null;
    battleSystemIds.push(seedId);
    const over = chooseSides(ctx, emp, rebel, rebelSet, year), sailed = shipsChooseSides(ctx, emp, rebel, rebelSet, year);
    const days = Math.round(newsDays(ctx.chart!, emp, seedId));
    const causes = reasons(ills(emp, 2), days >= 20 && { text: `Orders from the capital took ${days} days to arrive` }, ills(emp, 3));
    addUnrest(emp, -10);
    const war = declareWar(ctx, actions, emp, rebel, year, 'Reunification');
    const cause =
      claim === 'Civil War'
        ? 'Refusing to accept the new government, outer'
        : (emp.unrest ?? 0) >= 15
        ? 'After years of unrest, outer'
        : stability < 68
        ? 'Amid severe food and consumer-goods shortages, outer'
        : 'Outer';
    const event = pushEvent(
      ctx,
      year,
      'schism',
      `The ${rebelName} Secession`,
      rising
        ? tellRebellion(ctx, emp, rebel, lead!, rising.allies, chief!, rebelSet.size)
        : goal && claim === 'Secession'
        ? ctx.phrases.pick('secession', [
            `${cause} provinces of ${emp.name} broke away in armed rebellion, forming ${rebelName} with ${seed.name} as its capital (${rebelSet.size} systems).`,
            `The provincial governor at ${seed.name} suspended tax remittances to ${emp.name} and cut capital relay traffic; ${rebelSet.size} systems rallied behind the new ${rebelName}.`,
            `A provincial congress on ${seed.name} voted to sever ties with ${emp.name}, chartering ${rebelName} as ${withArticle(rebSub)} spanning ${rebelSet.size} systems.`,
            `Sector garrisons across ${rebelSet.size} systems stood down from ${emp.name} command on the same day, establishing ${seed.name} as the capital of ${rebelName}.`,
            `Decades of administrative neglect left ${seed.name} operating independently of ${emp.name}; ${rebelName} formalized the split, taking ${rebelSet.size} systems.`,
            `Emergency wartime levies by ${emp.name} triggered open refusal at ${seed.name}; ${rebelSet.size - 1} neighboring ${rebelSet.size === 2 ? 'system' : 'systems'} joined the breakaway ${rebelName}.`,
          ])
        : `${cause} provinces of ${emp.name} broke away in armed rebellion, forming ${rebelName} (${rebAuth} · ${rebSub}) with ${seed.name} as its capital (${rebelSet.size} systems).`,
      { systemId: seedId, empireId: rebelId, secondaryEmpireId: emp.id, quadrantId: seed.quadrantId, warId: war.id, causes }
    );
    ctx.events[ctx.events.length - 1].description += homecoming(ctx, rebel, rebelSet, year);
    if (over.length) ctx.events[ctx.events.length - 1].description += ` The ${over[0].name}${over.length > 1 ? ` and ${plural(over.length - 1, 'other army', 'other armies')}` : ''} went over to the rebels.`;
    if (sailed.length) ctx.events[ctx.events.length - 1].description += ` The ${sailed[0].name}${sailed.length > 1 ? ` and ${plural(sailed.length - 1, 'other warship')}` : ''} sailed for the rebel side.`;
    for (const w of sailed) w.log[w.log.length - 1].event = event;
    for (const a of over) a.honors[a.honors.length - 1].event = event;
    blame(emp, `The loss of ${rebelName}`, 5, event);
    return rebel;
  };

  const actions: EpochActions = {
    combatPowerOf,
    areInSameBloc,
    bindVassal,
    releaseVassal,
    collapse: (emp, when) => {
      emp.status = 'Extinct';
      emp.collapsedYear = when;
      endReign(ctx, emp, when, 'Fell with the state');
      handleEmpireCollapse(emp);
    },
    syncSystem: syncSystemMembership,
    secede,
    markBattle: (id) => battleSystemIds.push(id),
    breakTies: (a, b) => {
      if (a.overlordId === b.id) releaseVassal(a);
      if (b.overlordId === a.id) releaseVassal(b);
      if (areInSameBloc(a, b)) removeFromFederation(a);
      if (areInSameBloc(a, b)) removeFromFederation(b);
    },
  };

  return {
    ctx, year, rng, config, systems, adj, systemById, species, empires, empireById, empireSystems, contactedPairs, habitablePlanets, maxNativeEmpires, battleSystemIds, ports, battleLossMult, recordBattleLoss, consolidation, imbalance, laneTier, crossings, sharedRoad, systemHoldersCache, getHoldersCached, syncSystemMembership, goal, livingCount, quota, closing, mustEndure, removeFromFederation, releaseVassal, bindVassal, handleEmpireCollapse, combatPowerOf, defensiveBlocPowerOf, areInSameBloc, secede, actions,
  };
}

export type Epoch = ReturnType<typeof openEpoch>;

/** One nation, as it stood when its turn came. */
export interface Turn {
  emp: Empire;
  owned: Set<string>;
  ambition: number;
  doctrine: NonNullable<Empire['doctrine']>;
  stability: number;
}
