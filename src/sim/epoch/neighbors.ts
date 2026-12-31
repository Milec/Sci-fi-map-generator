import { given, latest, whyMeeting } from '../motives';
import { temper } from '../diplomacy';
import type { BattleRecord, Empire, Planet, StarSystem, WarRecord } from '../../types/galaxy';
import { isNation, pushEvent, type HistoryContext } from '../context';
import { pairKey } from '../util';
import { defenceOf } from '../officials';
import { sackWorlds } from '../population';
import { layBesiege, occupy, siegeText } from '../campaigns';
import { hardest, landingTitle, openLanding, tellGround, type Landing } from '../landings';
import { bleed, expedition, landOdds, liftOf, mournTroops, troopsOn } from '../armies';
import { wallsOf } from '../specialties';
import { basesOf, supplied, supplyDays } from '../distance';
import { ills, wants } from '../finance';
import { prizeOf } from '../specialize';
import { rulerHas } from '../leaders';
import { engage } from '../navy';
import { battleTitle, describeBattle, type BattleFacts } from '../narrative';
import { ruledBy } from '../factions';
import { afterBattle, commanders, ledBy } from '../figures';
import { heldHolyWorld, zealForWar } from '../religion';
import { shatterWorld } from '../breakthroughs';
import { captureTechnology, techEffects } from '../technology';
import { aggressorSide, alliedStrength, declareWar, openWarsOf, recordEngagement, truceUntil, warBetween } from '../warfare';
import { type Epoch, type Turn } from './epoch';

type Course = Pick<BattleRecord, 'forces' | 'siegeDays' | 'supplyDays'>;
/** Landings kept on record for one battle */
const MOST_FIGHTS = 8;
function pushBattle(ctx: HistoryContext, facts: BattleFacts, quadrantId: string, war: WarRecord, course: Course, landing?: Landing) {
  recordEngagement(war, facts.victor.id, facts.systemsTaken);
  const [victor, loser] = [ctx.empireById.get(facts.victor.id)!, ctx.empireById.get(facts.loser.id)!];
  const led = commanders(ctx, victor, loser, facts.systemsTaken > 1 || !!facts.tookCapital, facts.year);
  pushEvent(
    ctx,
    facts.year,
    'war',
    battleTitle(facts),
    describeBattle(ctx.phrases, facts, ctx.events),
    {
      systemId: facts.systemId,
      empireId: facts.victor.id,
      secondaryEmpireId: facts.loser.id,
      quadrantId,
      warId: war.id,
      battle: {
        attackerId: facts.result === 'repulse' ? facts.loser.id : facts.victor.id,
        result: facts.result,
        systemsTaken: facts.systemsTaken,
        place: facts.prize ?? facts.systemName,
        ...course,
        ...(landing?.fights.length && { ground: [...landing.fights].sort((a, b) => b.landed + b.defended - a.landed - a.defended).slice(0, MOST_FIGHTS) }),
        ...((led.victor || led.loser) && { leaders: [led.victor?.id ?? null, led.loser?.id ?? null] as [string | null, string | null] }),
      },
    }
  );
  const event = ctx.events[ctx.events.length - 1];
  afterBattle(ctx, led, victor, loser, event, war, facts.year);
  const ships = engage(ctx, led, victor, loser, event, war, facts.year);
  const attacker = facts.result === 'repulse' ? loser : victor;
  event.description += siegeText(facts.result === 'repulse' ? 0 : course.siegeDays ?? 0, facts.systemName) + (landing ? tellGround(ctx.phrases, landing, attacker) : '') + ledBy(led, facts.year) + ships;
  landing?.honors(event.id);
}

function foundingSystemId(ctx: HistoryContext, empireId: string): string | undefined {
  return ctx.events.find(
    (e) => e.empireId === empireId && (e.category === 'ftl' || e.category === 'schism')
  )?.systemId;
}

/** First contact, alliances, wars and conquest between one nation and those it touches. */
export function dealWithNeighbors(ep: Epoch, turn: Turn, borderingEmpires: Set<string>, crisisRages: boolean) {
  const { ctx, year, rng, config, adj, systemById, empireById, empireSystems, contactedPairs, battleSystemIds, ports, recordBattleLoss, consolidation, laneTier, sharedRoad, getHoldersCached, syncSystemMembership, mustEndure, combatPowerOf, defensiveBlocPowerOf, areInSameBloc, actions } = ep;
  const { emp, owned, ambition, doctrine } = turn;
  for (const otherId of borderingEmpires) {
    const other = empireById.get(otherId);
    if (!other || !isNation(other)) continue;
    const pk = pairKey(emp.id, other.id);

    if (!contactedPairs.has(pk)) {
      contactedPairs.add(pk);
      const friendly =
        emp.ethics.includes('Xenophile') ||
        other.ethics.includes('Xenophile') ||
        (emp.ethics.includes('Pacifist') && other.ethics.includes('Pacifist'));
      const hostile =
        emp.ethics.includes('Xenophobe') ||
        other.ethics.includes('Xenophobe') ||
        (emp.ethics.includes('Militarist') && other.ethics.includes('Militarist'));

      if (friendly && !hostile) {
        if (!emp.allies.includes(other.id)) emp.allies.push(other.id);
        if (!other.allies.includes(emp.id)) other.allies.push(emp.id);
        ctx.trustMap.set(pk, (ctx.trustMap.get(pk) ?? 0) + 10);
        pushEvent(
          ctx,
          year,
          'diplomacy',
          `Concord of ${emp.name} & ${other.name}`,
          `Following first contact along their shared border, envoys of ${emp.name} and ${other.name} ratified a mutual defense and freight-transit treaty.`,
          { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId, causes: whyMeeting(ctx, emp, other, 'friendly', year) }
        );
      } else if (hostile || rng.chance(0.45 * config.aggressionFactor)) {
        if (!emp.rivals.includes(other.id)) emp.rivals.push(other.id);
        if (!other.rivals.includes(emp.id)) other.rivals.push(emp.id);
        ctx.warGrievances.set(pk, Math.max(-50, (ctx.warGrievances.get(pk) ?? 0) - 14));
        pushEvent(
          ctx,
          year,
          'diplomacy',
          `Hostile First Contact: ${emp.name} vs ${other.name}`,
          `Border patrol vessels of ${emp.name} and ${other.name} exchanged fire during first contact, resulting in hull losses and a lasting frontier standoff.`,
          { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId, causes: whyMeeting(ctx, emp, other, 'hostile', year) }
        );
      } else {
        pushEvent(
          ctx,
          year,
          'diplomacy',
          `First Contact: ${emp.name} & ${other.name}`,
          `Survey vessels of ${emp.name} and ${other.name} established formal radio protocols and border-transponder agreements along their shared frontier.`,
          { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId, causes: whyMeeting(ctx, emp, other, 'neutral', year) }
        );
      }
    } else {
      // Never attack federation allies, overlords, or vassals!
      if (areInSameBloc(emp, other)) continue;

      const rel = emp.relations?.[other.id];
      const opinion = rel?.opinion ?? 0;
      const borderTensionMag = Math.abs(rel?.factors.borderTension ?? 0);
      let war = warBetween(ctx, emp.id, other.id);

      const onAttack = war && aggressorSide(war).includes(emp.id);
      const myEff =
        combatPowerOf(emp) +
        (war ? alliedStrength(ctx, war, onAttack ? 'aggressor' : 'defender', emp.id, actions) : 0);
      const theirEff = war
        ? combatPowerOf(other) +
          alliedStrength(ctx, war, onAttack ? 'defender' : 'aggressor', other.id, actions)
        : defensiveBlocPowerOf(other);
      const powerRatio = myEff / Math.max(1, theirEff);
      const isRival = emp.rivals.includes(other.id) || opinion <= -35;
      const isAlly = emp.allies.includes(other.id) || opinion >= 42;
      const conqRatioGate = 1.75 - consolidation * 0.55;
      const ambRatioGate = 2.6 - consolidation * 0.85;
      const opportunisticConquest =
        !isAlly &&
        !emp.overlordId &&
        consolidation > 0.12 &&
        ((doctrine === 'Galactic Conqueror' && powerRatio >= conqRatioGate) ||
          (ambition >= 1.3 && powerRatio >= ambRatioGate));

      // Commercial / diplomatic alliance when opinion & trade are warm
      if (
        !war &&
        !isAlly &&
        !isRival &&
        !opportunisticConquest &&
        (opinion >= 24 || (ctx.prevTradeVolume.get(pk) ?? 0) >= 8) &&
        rng.chance(0.28)
      ) {
        if (!emp.allies.includes(other.id)) emp.allies.push(other.id);
        if (!other.allies.includes(emp.id)) other.allies.push(emp.id);
        ctx.trustMap.set(pk, Math.min(35, (ctx.trustMap.get(pk) ?? 0) + 8));
        pushEvent(
          ctx,
          year,
          'diplomacy',
          `Commercial Alliance of ${emp.name} & ${other.name}`,
          `Steady diplomatic ties (${opinion >= 0 ? `+${opinion}` : opinion}) and growing hyperlane freight volume led ${emp.name} and ${other.name} to sign a formal trade and mutual-defense pact.`,
          { empireId: emp.id, secondaryEmpireId: other.id, systemId: emp.capitalSystemId, causes: [{ text: 'Trade that both had come to depend on' }, given('Relations that had held since they met', latest(ctx, year, 3000, (e) => /First Contact|^Concord/.test(e.title) && [emp.id, other.id].includes(e.empireId ?? '') && [emp.id, other.id].includes(e.secondaryEmpireId ?? '')))] }
        );
        continue;
      }

      // Border tension & negative opinion directly stoke war desire!
      const tensionBoost = 1 + borderTensionMag / 36 + (opinion < -20 ? Math.abs(opinion) / 140 : 0);
      const warDesire =
        (isRival ? 0.22 : opportunisticConquest ? 0.34 : opinion <= -18 ? 0.1 : 0) *
        tensionBoost *
        (1 + 0.3 * Math.max(0, sharedRoad(emp.id, other.id) - 2)) *
        (0.45 + consolidation * 1.1) *
        (doctrine === 'Galactic Conqueror' ? 1.75 : doctrine === 'Struggling Minor' ? 0.45 : 1.0) *
        (powerRatio >= 2.0 ? 1.55 : powerRatio < 0.7 ? 0.35 : 1.0) *
        (0.65 + config.aggressionFactor * 0.7) *
        (rulerHas(emp, 'Conqueror') ? 1.6 : rulerHas(emp, 'Peacemaker') ? 0.45 : 1) *
        (ruledBy(emp, 'Hawks') ? 1.35 : ruledBy(emp, 'Doves') ? 0.6 : 1) *
        // A nation already at war, or coming apart at home, thinks twice
        (openWarsOf(ctx, emp.id).length > 0 ? 0.35 : 1) *
        ((emp.unrest ?? 0) >= 20 ? 0.6 : 1) *
        // Wars are paid for in advance, and some of them are about money
        (emp.finance?.shutOutUntil ? 0.6 : 1) *
        // and fought at the end of a supply line
        supplied(ctx.chart!.from(emp.capitalSystemId)[ctx.chart!.at.get(other.capitalSystemId) ?? -1] ?? 0) ** 1.5 * 1.02 *
        (wants(emp, other) ? 1.4 : 1) *
        // Ships win battles, but it takes soldiers to come home with anything
        landOdds(ctx, emp, other) *
        zealForWar(ctx, emp) *
        temper(ctx, emp, other, year) *
        (heldHolyWorld(ctx, emp, other) && other.stateFaithId !== emp.stateFaithId ? 1.35 : 1);

      const cornered = (empireSystems.get(other.id)?.size ?? 0) <= 3 && mustEndure();
      const fights = cornered
        ? false
        : war
        ? rng.chance(powerRatio >= 0.8 ? 0.8 : 0.35)
        : !isAlly &&
          !crisisRages &&
          warDesire > 0 &&
          truceUntil(ctx, emp.id, other.id) <= year &&
          rng.chance(Math.min(0.7, warDesire));
      if (fights) {
        const otherOwned = empireSystems.get(other.id);
        if (!otherOwned || otherOwned.size === 0) continue;

        war ??= declareWar(ctx, actions, emp, other, year);
        ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 6));

        const hungryForFood = (emp.economy?.net.food ?? 5) < 2;
        const hungryForOre = (emp.economy?.net.ore ?? 5) < 1;
        const borderTargetSet = new Set<StarSystem>();
        for (const sid of owned) {
          const cur = systemById.get(sid);
          if (cur && getHoldersCached(cur).includes(other.id)) {
            borderTargetSet.add(cur);
          }
          for (const nid of adj.get(sid) ?? []) {
            const cand = systemById.get(nid);
            if (cand && (cand.empireId === other.id || getHoldersCached(cand).includes(other.id))) {
              borderTargetSet.add(cand);
            }
          }
        }
        const borderTargets = Array.from(borderTargetSet);

        // Whoever holds a junction holds the traffic through it
        const roadValue = (s: StarSystem) =>
          // Staff officers look for the world with the fewest soldiers on it
          s.planets.reduce((n, p) => n - (p.colonyEmpireId === other.id && p.populationBillions > 0 ? Math.max(-10, Math.min(30, (troopsOn(ctx.armies, p) / (p.populationBillions * 0.004 + 0.0005) - 1) * 10)) : 0), 0) +
          (s.planets.some((p) => p.holy?.faithIds.includes(emp.stateFaithId ?? '')) ? (war!.goal === 'Holy War' ? 90 : 12) : 0) +
          ((ports.get(s.id) ?? 1) - 1) * (war!.goal === 'Trade Route' ? 60 : 14) +
          (s.planets.some((p) => p.deposit && !emp.goods?.[p.deposit]?.own) ? (war!.goal === 'Resource' ? 90 : 10) : 0);
        borderTargets.sort((a, b) => {
          const valA = a.planets.reduce(
            (s, p) =>
              s +
              (hungryForFood ? p.economy.capacity.food * 3 : 0) +
              (hungryForOre ? p.economy.capacity.ore * 2 : 0) +
              p.habitability * 0.5 +
              prizeOf(p),
            roadValue(a)
          );
          const valB = b.planets.reduce(
            (s, p) =>
              s +
              (hungryForFood ? p.economy.capacity.food * 3 : 0) +
              (hungryForOre ? p.economy.capacity.ore * 2 : 0) +
              p.habitability * 0.5 +
              prizeOf(p),
            roadValue(b)
          );
          return valB - valA;
        });
        const contested = borderTargets[0] ?? null;

        if (contested) {
          battleSystemIds.push(contested.id);
          // A fleet far from its docks fights with what it carried
          const reachOf = (e: Empire, held: Set<string>) => supplied(supplyDays(ctx.chart!, e, contested.id, basesOf(e, [...held].map((id) => systemById.get(id)!))) / 0.6);
          const atkStrength = myEff * reachOf(emp, owned) * rng.range(0.82, 1.25) * (1 + techEffects(emp).attack + (emp.talents?.attack ?? 0));
          const defStrength = theirEff * reachOf(other, otherOwned) * rng.range(0.82, 1.25) * defenceOf(ctx, other, contested.id) * (1 + techEffects(other).defense + (other.talents?.attack ?? 0) + wallsOf(contested, other.id));
          const ratio = atkStrength / Math.max(1, defStrength);
          const far = supplyDays(ctx.chart!, emp, contested.id, basesOf(emp, [...owned].map((id) => systemById.get(id)!)));
          const [atk, def] = [Math.round(atkStrength), Math.round(defStrength)];
          const course: Course = { forces: ratio > 1 ? [atk, def] : [def, atk], ...(Number.isFinite(far) && { supplyDays: Math.round(far) }) };

          if (ratio > 1.0) {
            // Overwhelming Blitzkrieg: superior powers sweep multiple contiguous enemy systems (scaled by `consolidationFactor`)!
            const blitzBoost = consolidation >= 0.75 ? 1 : 0;
            const spoils =
              consolidation < 0.25
                ? 1
                : ratio >= 2.6
                ? Math.max(1, Math.round(rng.int(3, 6) * (0.45 + consolidation * 0.85))) + blitzBoost
                : ratio >= 1.6
                ? Math.max(1, Math.round(rng.int(2, 3) * (0.5 + consolidation * 0.7)))
                : 1;

            const maxSpoils = mustEndure() ? Math.min(spoils, otherOwned.size - 2) : spoils;

            const plan: StarSystem[] = [contested];
            const seenConq = new Set<string>([contested.id]);
            const queue: string[] = [contested.id];
            while (queue.length > 0 && plan.length < maxSpoils) {
              const curId = queue.shift()!;
              // Armies advance along the widest lanes first
              const onward = [...(adj.get(curId) ?? [])].sort((x, y) => laneTier(curId, y) - laneTier(curId, x));
              for (const nid of onward) {
                if (plan.length >= maxSpoils) break;
                if (seenConq.has(nid)) continue;
                const ns = systemById.get(nid);
                if (ns && (ns.empireId === other.id || getHoldersCached(ns).includes(other.id))) {
                  seenConq.add(nid);
                  plan.push(ns);
                  queue.push(nid);
                }
              }
            }

            const siegeDays = layBesiege(ctx, war, contested, other, ratio, year);
            // The sky is won. Now each settled world has to be, one after another, until the soldiers run out
            const landing = openLanding(ctx, war, emp, other, contested, ratio, Number.isFinite(far) ? far : 0, year);
            const conquered: StarSystem[] = [], worlds: Planet[] = [], shared: StarSystem[] = [];
            for (const cs of plan) {
              const { taken, held } = landing.land(cs, cs === contested ? siegeDays : 0);
              worlds.push(...taken);
              if (held.length === 0) conquered.push(cs);
              else {
                if (taken.length) shared.push(cs);
                break;
              }
            }
            const burned = sackWorlds(ctx, worlds, other, war, emp, year, landing.ruinous);

            if (conquered.length === 0) {
              // Stopped on the ground: at most, a few worlds of the system change hands
              for (const pl of worlds) pl.colonyEmpireId = emp.id;
              // Who owns the sky can at least keep what floats in it
              const deck = worlds.length || !rng.chance(0.4) ? undefined : contested.stations.find((st) => st.empireId === other.id);
              if (deck) deck.empireId = emp.id;
              syncSystemMembership(contested);
              if (worlds.length || deck) ctx.recentConquests.set(emp.id, (ctx.recentConquests.get(emp.id) ?? 0) + 1);
              recordBattleLoss(emp.id, 0.86, war);
              recordBattleLoss(other.id, 0.82, war);
              emp.fleetPower = Math.max(80, Math.round(emp.fleetPower * 0.86));
              other.fleetPower = Math.max(50, Math.round(other.fleetPower * 0.82));
              const held = !worlds.length && !deck, worst = hardest(landing.fights);
              pushBattle(ctx, {
                year, result: held ? 'repulse' : 'foothold', victor: held ? other : emp, loser: held ? emp : other, systemId: contested.id, systemName: contested.name,
                ...(held ? { grounded: landingTitle(worst, contested.name) } : { prize: deck?.name ?? worlds[0].name }), systemsTaken: 0, loserRemaining: held ? owned.size : otherOwned.size,
              }, contested.quadrantId, war, { ...course, ...(held && { forces: [def, atk] }), ...(siegeDays && { siegeDays }) }, landing);
              continue;
            }
            for (const cs of shared) {
              for (const pl of cs.planets) if (worlds.includes(pl)) pl.colonyEmpireId = emp.id;
              syncSystemMembership(cs);
              battleSystemIds.push(cs.id);
            }
            for (const cs of conquered) {
              for (const pl of cs.planets) {
                if (pl.colonyEmpireId === other.id) pl.colonyEmpireId = emp.id;
              }
              for (const st of cs.stations) {
                if (st.empireId === other.id) st.empireId = emp.id;
              }
              if (cs.empireId === other.id) {
                cs.empireId = emp.id;
                cs.isCapital = false;
              }
              syncSystemMembership(cs);
              battleSystemIds.push(cs.id);
            }
            occupy(war, conquered, other, emp, year);

            ctx.recentConquests.set(
              emp.id,
              (ctx.recentConquests.get(emp.id) ?? 0) + conquered.length
            );

            const atkLossFactor = ratio >= 2.5 ? 0.94 : ratio >= 1.5 ? 0.88 : 0.8;
            const defLossFactor = ratio >= 2.5 ? 0.52 : 0.68;
            recordBattleLoss(emp.id, atkLossFactor, war);
            recordBattleLoss(other.id, defLossFactor, war);
            emp.fleetPower = Math.max(80, Math.round(emp.fleetPower * atkLossFactor));
            other.fleetPower = Math.max(40, Math.round(other.fleetPower * defLossFactor));

            pushBattle(
              ctx,
              {
                year,
                result: conquered.length > 1 ? 'sweep' : 'annex',
                victor: emp,
                loser: other,
                systemId: contested.id,
                systemName: contested.name,
                systemsTaken: conquered.length,
                loserRemaining: otherOwned.size,
                // Displaced governments relocate constantly, so only the founding capital is news
                tookCapital: conquered.some(
                  (cs) => cs.id === other.capitalSystemId && cs.id === foundingSystemId(ctx, other.id)
                ),
                motive: opportunisticConquest
                  ? 'conquest'
                  : hungryForFood
                  ? 'food'
                  : hungryForOre
                  ? 'ore'
                  : undefined,
              },
              contested.quadrantId,
              war,
              { ...course, ...(siegeDays && { siegeDays }) },
              landing
            );

            if (burned.length) {
              const fought = ctx.events[ctx.events.length - 1];
              for (const b of burned) b.mark.event = fought.id;
              const { city, planet } = [...burned].sort((x, y) => y.planet.populationBillions - x.planet.populationBillions)[0];
              if (planet.populationBillions >= 3) fought.description += ctx.phrases.pick('sack', [
                ` Fires burned across the industrial districts of ${city.name} on ${planet.name} for over a week.`,
                ` Crews were given ${city.name} on ${planet.name} for three days, and took everything that could be carried.`,
                ` The old quarter of ${city.name} on ${planet.name} did not survive the landing.`,
                ` ${city.name} on ${planet.name} refused to open its gates and was leveled.`,
              ]);
            }

            if (otherOwned.size === 0) {
              actions.collapse(other, year);
              pushEvent(
                ctx,
                year,
                'catastrophe',
                `Total Annexation of ${other.name}`,
                ctx.phrases.pick('annexed', [
                  `With the fall of ${contested.name}, ${emp.name} absorbed the last territory of ${other.name}.`,
                  `${contested.name} was the last system flying the colors of ${other.name}. ${emp.name} lowered them after ${year - other.foundedYear} years.`,
                  `The final cabinet of ${other.name} signed its state out of existence at ${contested.name}, and its worlds became provinces of ${emp.name}.`,
                  `Following the surrender of ${contested.name}, the remaining vessels of ${other.name} dispersed into exile while ${emp.name} absorbed its archives and provincial administrations.`,
                ]),
                { systemId: contested.id, empireId: other.id, secondaryEmpireId: emp.id, quadrantId: contested.quadrantId, warId: war.id, causes: ills(other) }
              );
            } else if (conquered.some((cs) => cs.id === other.capitalSystemId)) {
              captureTechnology(ctx, emp, other, year);
              const newCapId = Array.from(otherOwned)[0];
              other.capitalSystemId = newCapId;
              const newCap = systemById.get(newCapId);
              if (newCap && newCap.empireId === other.id) newCap.isCapital = true;
            }
            if (otherOwned.size > 0 && !mustEndure()) shatterWorld(ctx, actions, emp, other, conquered, year);
          } else {
            // Transports are slow, and they go down with the ships that guard them
            mournTroops(ctx, emp, bleed(expedition(ctx.armies, emp, liftOf(emp, ctx.fleets)), rng.range(0.04, 0.16)), war);
            recordBattleLoss(emp.id, 0.75, war);
            recordBattleLoss(other.id, 0.9, war);
            emp.fleetPower = Math.max(60, Math.round(emp.fleetPower * 0.75));
            other.fleetPower = Math.max(60, Math.round(other.fleetPower * 0.9));
            pushBattle(
              ctx,
              {
                year,
                result: 'repulse',
                victor: other,
                loser: emp,
                systemId: contested.id,
                systemName: contested.name,
                systemsTaken: 0,
                loserRemaining: owned.size,
              },
              contested.quadrantId,
              war,
              course
            );
          }
        }
      }
    }
  }

}
