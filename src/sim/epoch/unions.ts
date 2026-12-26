import { because, ownEvent, whyTogether } from '../motives';
import { reasons } from '../causes';
import { ills } from '../finance';
import type { Empire, Federation } from '../../types/galaxy';
import { pushEvent, type HistoryContext } from '../context';
import { pairKey } from '../util';
import { currentRuler } from '../leaders';
import { plural, withArticle } from '../narrative';
import { FEDERATION_COLORS, generateFederationName, pickFederationType } from '../politics';
import { declareWar } from '../warfare';
import { type Epoch } from './epoch';

function nextFederationColor(ctx: HistoryContext): string {
  const c = FEDERATION_COLORS[ctx.fedColorCursor % FEDERATION_COLORS.length];
  ctx.fedColorCursor++;
  return c;
}

/** Threatened small states seek protection under a stronger friend. */
export function seekProtection(ep: Epoch, liveActive: Empire[]) {
  const { ctx, year, rng, empireSystems, bindVassal } = ep;
  for (const small of liveActive) {
    if (small.overlordId || small.federationId || (small.vassalIds?.length ?? 0) > 0) continue;
    const smallSys = empireSystems.get(small.id)?.size ?? 0;
    if (smallSys === 0 || smallSys > 9) continue;

    const relList = Object.values(small.relations ?? {});
    const worstThreat = relList.reduce((min, r) => Math.min(min, r.factors.expansionThreat), 0);
    if (worstThreat > -12) continue;

    let bestPatron: Empire | null = null;
    let bestScore = 0;
    for (const cand of liveActive) {
      if (cand.id === small.id || cand.overlordId) continue;
      if (cand.fleetPower < small.fleetPower * 2.1) continue;
      const candSys = empireSystems.get(cand.id)?.size ?? 0;
      if (candSys < smallSys * 1.6) continue;
      const op = small.relations?.[cand.id]?.opinion ?? -100;
      if (op < 18) continue;
      const sc = op + (cand.fleetPower / Math.max(1, small.fleetPower)) * 4;
      if (sc > bestScore) {
        bestScore = sc;
        bestPatron = cand;
      }
    }
    if (bestPatron && rng.chance(0.24)) {
      bindVassal(bestPatron, small);
      pushEvent(
        ctx,
        year,
        'diplomacy',
        `${small.name} Swears Fealty to ${bestPatron.name}`,
        `Facing pressure from larger neighbors along its border, ${small.name} signed a subordination treaty with ${bestPatron.name}, becoming ${withArticle(small.subjectType!)}.`,
        {
          empireId: small.id, secondaryEmpireId: bestPatron.id, systemId: small.capitalSystemId,
          causes: reasons({ text: `${plural(ctx.empireSystems.get(small.id)?.size ?? 1, 'system')} and a stronger neighbor on every side` }, because(ownEvent(ctx, small, year, 200, /^Treaty of|Secession$|Begins$/), 'What the last war had shown'), ills(small, 1)),
        }
      );
    }
  }

}

/** Disloyal subjects with strong fleets fight to break free. */
export function fightForIndependence(ep: Epoch, liveActive: Empire[]) {
  const { ctx, year, rng, empireById, releaseVassal, actions } = ep;
  for (const vas of liveActive) {
    if (!vas.overlordId) continue;
    const ov = empireById.get(vas.overlordId);
    if (!ov || ov.status !== 'Active') {
      releaseVassal(vas);
      continue;
    }
    const loyalty = vas.loyalty ?? 0;
    const ovWeak =
      vas.fleetPower >= ov.fleetPower * 0.52 || (ov.economy?.stability ?? 80) < 58;
    if (loyalty <= -26 && ovWeak && rng.chance(0.26)) {
      releaseVassal(vas);
      const pk = pairKey(vas.id, ov.id);
      if (!vas.rivals.includes(ov.id)) vas.rivals.push(ov.id);
      if (!ov.rivals.includes(vas.id)) ov.rivals.push(vas.id);
      vas.allies = vas.allies.filter((id) => id !== ov.id);
      ov.allies = ov.allies.filter((id) => id !== vas.id);
      ctx.warGrievances.set(pk, -38);
      const leader = currentRuler(vas);
      const war = declareWar(ctx, actions, vas, ov, year, 'Independence');
      pushEvent(
        ctx,
        year,
        'war',
        `War of Independence: ${vas.name} Breaks Free`,
        `${leader ? `${leader.title} ${leader.name} of ${vas.name}` : vas.name} repudiated the tribute treaty with ${ov.name}, expelled imperial liaison officers, and mobilized the fleet for an independence war.`,
        { empireId: vas.id, secondaryEmpireId: ov.id, systemId: vas.capitalSystemId, warId: war.id, causes: reasons(because(ownEvent(ctx, vas, year, 2000, /Swears Fealty|^Treaty of/), `Years of rule by ${ov.name}`), { text: 'A fleet strong enough to refuse' }, ills(ov, 1)) }
      );
    }
  }

}

/** Independent allies, or nations united by a common fear, form a federation. */
export function foundFederations(ep: Epoch, liveActive: Empire[]) {
  const { ctx, year, rng, empireById } = ep;
  const activeFeds = ctx.federations.filter((f) => f.memberEmpireIds.length >= 2);
  if (activeFeds.length < 4 && liveActive.length >= 3) {
    const independents = liveActive.filter((e) => !e.overlordId && !e.federationId);
    let foundedThisEpoch = false;
    for (let i = 0; i < independents.length && !foundedThisEpoch; i++) {
      const a = independents[i];
      for (let j = i + 1; j < independents.length && !foundedThisEpoch; j++) {
        const b = independents[j];
        const opAB = a.relations?.[b.id]?.opinion ?? -50;
        const opBA = b.relations?.[a.id]?.opinion ?? -50;
        const avgOp = (opAB + opBA) * 0.5;
        if (avgOp < 4) continue;

        const sharedRival = a.rivals.some((rid) => {
          const r = empireById.get(rid);
          return r && r.status === 'Active' && b.rivals.includes(rid);
        });
        const sharedFear = liveActive.some(
          (other) =>
            other.id !== a.id &&
            other.id !== b.id &&
            (a.relations?.[other.id]?.factors.expansionThreat ?? 0) <= -14 &&
            (b.relations?.[other.id]?.factors.expansionThreat ?? 0) <= -14
        );

        const canFound = avgOp >= 26 || ((sharedRival || sharedFear) && avgOp >= 6);
        const foundChance = sharedRival || sharedFear ? 0.34 : 0.2;
        if (canFound && rng.chance(foundChance)) {
          const founders: Empire[] = [a, b];
          // Invite a 3rd friendly independent immediately if aligned!
          for (const c of independents) {
            if (c.id === a.id || c.id === b.id) continue;
            const opAC = c.relations?.[a.id]?.opinion ?? -50;
            const opBC = c.relations?.[b.id]?.opinion ?? -50;
            if ((opAC + opBC) * 0.5 >= 22) {
              founders.push(c);
              break;
            }
          }
          const fedType = pickFederationType(founders);
          const fedId = `fed-${ctx.federations.length}-${year}`;
          const fedName = generateFederationName(rng, fedType, ctx.usedFedNames);
          const leader = [...founders].sort((x, y) => y.fleetPower - x.fleetPower)[0];
          const fed: Federation = {
            id: fedId,
            name: fedName,
            color: nextFederationColor(ctx),
            type: fedType,
            leaderEmpireId: leader.id,
            memberEmpireIds: founders.map((m) => m.id),
            foundedYear: year,
            cohesion: Math.max(55, Math.min(95, Math.round(62 + avgOp * 0.45))),
            lore:
              sharedRival || sharedFear
                ? `Chartered in Year ${year} as ${withArticle(fedType)} linking ${founders.map((f) => f.name).join(', ')} in a mutual-defense bloc against border threats.`
                : `Chartered in Year ${year} as ${withArticle(fedType)} aligning ${founders.map((f) => f.name).join(', ')} under shared trade and defense treaties.`,
          };
          ctx.federations.push(fed);
          for (const m of founders) {
            m.federationId = fedId;
          }
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `Federation Founded: ${fedName}`,
            `${founders.map((m) => m.name).join(' and ')} ratified the charter of ${fedName} (${fedType}), pooling frontier patrols and transit clearinghouses.`,
            {
              empireId: leader.id,
              secondaryEmpireId: founders[1]?.id,
              systemId: leader.capitalSystemId,
              causes: whyTogether(ctx, founders, year),
            }
          );
          foundedThisEpoch = true;
        }
      }
    }
  }

}

/** Federations admit members, hold together or drift apart, and lose members. */
export function tendFederations(ep: Epoch, liveActive: Empire[]) {
  const { ctx, year, rng, empireById, removeFromFederation } = ep;
  for (const fed of [...ctx.federations]) {
    // Prune non-active members
    fed.memberEmpireIds = fed.memberEmpireIds.filter((id) => {
      const m = empireById.get(id);
      if (!m || m.status !== 'Active') {
        if (m && m.federationId === fed.id) m.federationId = null;
        return false;
      }
      return true;
    });
    if (fed.memberEmpireIds.length < 2) {
      for (const remId of fed.memberEmpireIds) {
        const rem = empireById.get(remId);
        if (rem) rem.federationId = null;
      }
      ctx.federations = ctx.federations.filter((f) => f.id !== fed.id);
      continue;
    }

    const members = fed.memberEmpireIds
      .map((id) => empireById.get(id))
      .filter((e): e is Empire => !!e);

    // Update federation leader to strongest active member
    const strongest = [...members].sort((a, b) => b.fleetPower - a.fleetPower)[0];
    if (strongest) fed.leaderEmpireId = strongest.id;

    // Compute cohesion (0..100) from average internal opinion
    let opSum = 0;
    let opPairs = 0;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const op = members[i].relations?.[members[j].id]?.opinion ?? 15;
        opSum += op;
        opPairs++;
      }
    }
    const avgInternalOp = opPairs > 0 ? opSum / opPairs : 20;
    fed.cohesion = Math.max(10, Math.min(100, Math.round(55 + avgInternalOp * 0.55)));

    // Invite compatible independent nations
    if (members.length < 5) {
      const candidates = liveActive.filter((e) => !e.overlordId && !e.federationId);
      for (const cand of candidates) {
        const avgToFed =
          members.reduce((sum, m) => sum + (cand.relations?.[m.id]?.opinion ?? -20), 0) /
          members.length;
        const sharesFedRival = members.some((m) =>
          m.rivals.some((rid) => cand.rivals.includes(rid))
        );
        if ((avgToFed >= 22 || (sharesFedRival && avgToFed >= 6)) && rng.chance(0.24)) {
          cand.federationId = fed.id;
          fed.memberEmpireIds.push(cand.id);
          pushEvent(
            ctx,
            year,
            'diplomacy',
            `${cand.name} Joins ${fed.name}`,
            `${cand.name} signed the charter of ${fed.name} (${fed.type}), bringing the treaty bloc to ${fed.memberEmpireIds.length} member states.`,
            {
              empireId: cand.id,
              secondaryEmpireId: fed.leaderEmpireId,
              systemId: cand.capitalSystemId,
              causes: whyTogether(ctx, [cand, ...members], year),
            }
          );
          break;
        }
      }
    }

    // Check if an unhappy member withdraws when relations sour deeply
    for (const m of members) {
      if (fed.memberEmpireIds.length <= 2) break;
      const others = members.filter((o) => o.id !== m.id);
      const avgOp =
        others.reduce((sum, o) => sum + (m.relations?.[o.id]?.opinion ?? 0), 0) / others.length;
      if (avgOp <= -24 && rng.chance(0.22)) {
        removeFromFederation(m);
        pushEvent(
          ctx,
          year,
          'diplomacy',
          `${m.name} Withdraws from ${fed.name}`,
          `Following prolonged tariff and border-patrol disputes, ${m.name} formally withdrew from ${fed.name} and recalled its liaison fleet.`,
          { empireId: m.id, secondaryEmpireId: fed.leaderEmpireId, systemId: m.capitalSystemId, causes: reasons({ text: 'Quarrels with the other members' }, because(ownEvent(ctx, m, year, 200, /^Falling-Out|Begins$/), 'Interests that no longer agreed')) }
        );
        break;
      }
    }
  }

}
