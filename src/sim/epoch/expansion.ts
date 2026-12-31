import type { Planet, StarSystem } from '../../types/galaxy';
import { getPlanetHarvesters, isUninhabitablePlanet } from '../economy';
import { addUnrest, pushEvent } from '../context';
import { sendSettlers } from '../population';
import { newsDays, selfRule } from '../distance';
import { rulerHas } from '../leaders';
import { biomeLabel, withArticle } from '../narrative';
import { comfort } from '../species';
import { ruledBy } from '../factions';
import { inAge } from '../ages';
import { subdueNatives } from '../landings';
import { reshapeWorlds } from '../breakthroughs';
import { adoptTechnologies, stealTechnology, techEffects } from '../technology';
import { given, latest, needs, whySettle } from '../motives';
import { type Epoch, type Turn } from './epoch';

/** Research, scaled by the power imbalance setting and by how well the nation is run. */
export function research(ep: Epoch, turn: Turn) {
  const { ctx, year, rng, empireById, imbalance } = ep;
  const { emp, ambition, doctrine, stability } = turn;
  const rawTechRate =
    doctrine === 'Ascendant Power'
      ? 0.5
      : doctrine === 'Galactic Conqueror'
      ? 0.42
      : doctrine === 'Regional Power'
      ? 0.24
      : 0.1;
  const baseTechRate = 0.26 + (rawTechRate - 0.26) * (0.25 + imbalance * 0.95);
  const fiscalSlowdown = emp.economy?.fiscalHealth === 'Deficit' ? 0.65 : 1.0;
  // Each step is harder than the last, and a nation in decline takes none
  const reach = inAge(emp, 'Dark', year) ? 0 : 1 / (1 + Math.max(0, emp.techLevel - 55) / 60);
  const techRate = reach * Math.min(
    0.85,
    (baseTechRate +
      (inAge(emp, 'Golden', year) ? 0.2 : 0) +
      (emp.ethics.includes('Materialist') ? 0.12 : 0) +
      (rulerHas(emp, 'Scholar') ? 0.12 : 0) +
      (ruledBy(emp, 'Technologists') ? 0.05 : 0) +
      techEffects(emp).research +
      (emp.landmarks?.research ?? 0) +
      (emp.talents?.research ?? 0) +
      (emp.laws?.fx?.research ?? 0) +
      // Schools matter more than size: an educated people with many scholars pulls ahead
      (emp.population ? (emp.population.education - 0.6) * 0.25 + (emp.population.jobs.research - 0.08) * 0.8 : 0) +
      // Friends teach what they know
      (emp.allies.some((id) => (empireById.get(id)?.techLevel ?? 0) > emp.techLevel + 1) ? 0.12 : 0) +
      // Partners in a federation share laboratories and the people who work in them
      (emp.federationId ? Math.min(0.05, ctx.empires.reduce((n, e) => n + (e !== emp && e.federationId === emp.federationId ? 0.008 + (e.talents?.research ?? 0) * 0.4 : 0), 0)) : 0)) *
      fiscalSlowdown
  );
  if (rng.chance(techRate)) emp.techLevel++;
  if (ambition >= 1.75 && emp.techLevel < 18 && stability >= 65 && rng.chance(0.18 * imbalance)) {
    emp.techLevel++;
  }

  adoptTechnologies(ctx, emp, year);
  stealTechnology(ctx, emp, year);
  reshapeWorlds(ctx, emp, year);

}

/** Where a nation could grow, and whom it touches there. */
export function surveyFrontier(ep: Epoch, turn: Turn) {
  const { ctx, adj, systemById, getHoldersCached } = ep;
  const { emp, owned } = turn;
  // Nations that believe in leaving younger peoples alone settle around them instead
  const leavesNativesAlone = emp.ethics.includes('Xenophile') || emp.ethics.includes('Egalitarian');
  const hasNatives = (p: Planet) => p.biosphere === 'Sapient' || p.biosphere === 'PreFTL';

  const frontierUnclaimed: StarSystem[] = [];
  const frontierCoColonize: StarSystem[] = [];
  const borderingEmpires = new Set<string>();

  for (const sid of owned) {
    const curSys = systemById.get(sid);
    if (curSys) {
      // Any co-owner sharing this star system is automatically in border contact!
      for (const holderId of getHoldersCached(curSys)) {
        if (holderId !== emp.id) borderingEmpires.add(holderId);
      }
    }
    const neighbors = adj.get(sid) ?? [];
    for (const nid of neighbors) {
      const nSys = systemById.get(nid);
      if (!nSys) continue;
      const nHolders = getHoldersCached(nSys);
      if (nHolders.length === 0 && nSys.empireId === null) {
        if (!ctx.wild.has(nid)) frontierUnclaimed.push(nSys);
      } else {
        for (const hid of nHolders) {
          if (hid !== emp.id) borderingEmpires.add(hid);
        }
        // Check if this neighbor is a non-rival system where we don't yet have presence & could co-colonize a spare habitable world or orbital hub!
        if (!nHolders.includes(emp.id)) {
          const hasHostileHolder = nHolders.some((hid) => emp.rivals.includes(hid));
          const hasSpareHab = nSys.planets.some(
            (p) => p.colonyEmpireId === null && p.habitability >= 45 && !hasNatives(p)
          );
          const hasStationRoom = nSys.stations.length < 3;
          if (!hasHostileHolder && (hasSpareHab || hasStationRoom)) {
            frontierCoColonize.push(nSys);
          }
        }
      }
    }
  }

  return { frontierUnclaimed, frontierCoColonize, borderingEmpires, hasNatives, leavesNativesAlone };
}

export type Frontier = ReturnType<typeof surveyFrontier>;

/** Claims unowned systems beside its own and settles them. */
export function settleFrontier(ep: Epoch, turn: Turn, frontier: Frontier) {
  const { ctx, year, rng, adj, species, ports, consolidation, imbalance, syncSystemMembership } = ep;
  const { emp, owned, doctrine } = turn;
  const { frontierUnclaimed, hasNatives, leavesNativesAlone } = frontier;
  let claimsToMake = 0;
  const expandMult = 0.55 + consolidation * 0.8;
  // The first ship ever built does not found colonies in the year it is launched
  if (frontierUnclaimed.length > 0 && year > 0) {
    if (doctrine === 'Struggling Minor') {
      claimsToMake = rng.chance(0.42 * (1.2 - imbalance * 0.45)) ? 1 : 0;
    } else if (doctrine === 'Galactic Conqueror') {
      const scaleBonus = Math.min(3, Math.floor((owned.size * expandMult) / 14));
      claimsToMake = Math.min(
        frontierUnclaimed.length,
        Math.max(1, Math.round(rng.int(2, 3) * expandMult)) + scaleBonus
      );
    } else if (doctrine === 'Ascendant Power') {
      const scaleBonus = Math.min(2, Math.floor((owned.size * expandMult) / 18));
      claimsToMake = Math.min(
        frontierUnclaimed.length,
        Math.max(1, Math.round(rng.int(1, 3) * expandMult)) + scaleBonus
      );
    } else {
      claimsToMake = Math.min(
        frontierUnclaimed.length,
        rng.chance(0.68) ? Math.max(1, Math.round(rng.int(1, 2) * expandMult)) : 0
      );
    }
  }

  if (claimsToMake > 0) {
    const push = techEffects(emp).expansion + (rulerHas(emp, 'Builder') ? 0.35 : 0);
    if (rng.chance(push)) claimsToMake = Math.min(frontierUnclaimed.length, claimsToMake + 1);
  }

  if (claimsToMake > 0 && frontierUnclaimed.length > 0) {
    const needFood = (emp.economy?.net.food ?? 5) < 4;
    const needOre = (emp.economy?.net.ore ?? 5) < 3;
    const needEnergy = (emp.economy?.net.energy ?? 5) < 3;

    const settlers = species.find((x) => x.id === emp.speciesId);
    const suits = (p: Planet) => comfort(settlers, p.biome);
    const scoreFrontier = (s: StarSystem) => {
      let best = 0;
      for (const p of s.planets) {
        let sc = p.habitability * suits(p) + (p.character?.features.length ?? 0) * 4;
        if (needFood) sc += p.economy.capacity.food * 3.5;
        if (needOre) sc += p.economy.capacity.ore * 2.5;
        if (needEnergy) sc += p.economy.capacity.energy * 2.0;
        if (sc > best) best = sc;
      }
      // Every week of travel makes a colony harder to supply and to hold
      best -= 60 * selfRule(newsDays(ctx.chart!, emp, s.id)) + Math.min(25, ctx.chart!.from(emp.capitalSystemId)[ctx.chart!.at.get(s.id)!] / 25);
      if (s.planets.some((p) => p.deposit && !emp.goods?.[p.deposit]?.own)) best += 12;
      // Settlers follow the main roads, and leave quiet branches for later
      best += 7 * (Math.max(1, ...(adj.get(s.id) ?? []).map((id) => ports.get(id) ?? 1)) - 1);
      // Even conquerors would rather not begin by governing billions of strangers
      return s.planets.some(hasNatives) ? best * (emp.ethics.includes('Xenophobe') ? 0.8 : 0.35) : best;
    };

    frontierUnclaimed.sort((a, b) => scoreFrontier(b) - scoreFrontier(a));

    const uniqueTargets: StarSystem[] = [];
    const seen = new Set<string>();
    for (const t of frontierUnclaimed) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        uniqueTargets.push(t);
      }
    }

    for (let c = 0; c < Math.min(claimsToMake, uniqueTargets.length); c++) {
      const target = uniqueTargets[c];
      if (target.empireId !== null) continue;
      // Outposts that would hear from home once a season attract few settlers
      if (rng.chance(Math.min(0.85, 1.3 * selfRule(newsDays(ctx.chart!, emp, target.id))))) continue;
      target.empireId = emp.id;
      const firstVisit = target.discoveredYear === null;
      target.discoveredYear = target.discoveredYear ?? year;
      owned.add(target.id);
      const precursor = ctx.deepTime?.precursor;
      if (firstVisit && precursor?.ruinSystemIds.includes(target.id)) {
        for (const p of target.planets) if (p.character?.mystery?.kind === 'vault' && p.character.mystery.step === 0) p.character.mystery = { ...p.character.mystery, step: 1 };
        emp.techLevel++;
        pushEvent(
          ctx,
          year,
          'technology',
          `Vault of the ${precursor.name} Opened`,
          ctx.phrases.pick('vault', [
            `Survey teams from ${emp.name} breached a sealed vault in ${target.name}. Despite ${Math.round(-precursor.fellYear / 1000)},000 years since the fall of the ${precursor.name}, an auxiliary power core remained active.`,
            `Excavation of the precursor vault in ${target.name} yielded high-precision astrometric records; ${emp.name} analysts noted several charted stars had since collapsed.`,
            `${emp.name} recovered an optical data archive etched into a hollowed moon in ${target.name}. Decoding the primary technical index took eight years.`,
            `The interior chamber of the ${precursor.name} vault in ${target.name} had been emptied long ago, with its inner blast doors unsealed from inside; ${emp.name} salvaged the alloy framing and lock mechanisms.`,
            `Inside the vault at ${target.name}, engineers from ${emp.name} recovered a solid-state field drive of unknown theory and began reverse-engineering its core components.`,
            `Surveyors from ${emp.name} cataloged mass burial vaults of the ${precursor.name} beneath ${target.name}, recovering intact industrial tooling from adjacent storage bays.`,
          ]),
          { systemId: target.id, empireId: emp.id, quadrantId: target.quadrantId, causes: [{ text: `The fall of the ${precursor.name}, who built it` }, { text: 'Settlers looking for new land' }] }
        );
      }

      const bestPlanet = [...target.planets]
        .filter((p) => p.habitability >= 40 && !(leavesNativesAlone && hasNatives(p)))
        .sort((a, b) => b.habitability * suits(b) - a.habitability * suits(a))[0];

      if (bestPlanet) {
        const natives = hasNatives(bestPlanet)
          ? species.find((x) => x.id === bestPlanet.nativeSpeciesId)
          : undefined;
        const nativeAge = bestPlanet.techAge;
        bestPlanet.colonyEmpireId = emp.id;
        bestPlanet.biosphere = 'Spacefaring';
        bestPlanet.techAge = 'FTL';
        bestPlanet.settledYear = year;
        bestPlanet.tongue ??= species.find((x) => x.id === emp.speciesId)?.tongue;
        if (!natives) bestPlanet.populationBillions = 0;
        else bestPlanet.demographics ??= { [natives.id]: 1 };
        sendSettlers(ctx, emp, bestPlanet, rng.range(0.3, 1.8));
        if (natives) {
          addUnrest(emp, 3, 'Natives brought under its rule');
          const resisted = subdueNatives(ctx, emp, bestPlanet, nativeAge, year);
          pushEvent(
            ctx,
            year,
            'culture',
            `The ${natives.name} Meet ${emp.name}`,
            ctx.phrases.pick('natives', [
              `The ${natives.name} of ${bestPlanet.name} were still in their ${nativeAge === 'Stone' ? 'stone age' : nativeAge === 'Bronze' ? 'pre-industrial era' : 'early industrial era'} when landing craft from ${emp.name} established orbital garrisons and placed the planet under colonial administration.`,
              `Survey vessels from ${emp.name} landed on ${bestPlanet.name} over the objections of local ${natives.name} polities, quickly securing major resource basins under military guard.`,
              `Xenology boards in ${emp.name} petitioned to declare ${bestPlanet.name} a non-interference zone for the ${natives.name}, but colonial transport charters had already departed.`,
              `${emp.name} formally annexed ${bestPlanet.name}, bringing the ${natives.name}—inhabitants of the world for ${Math.round(Math.abs(natives.emergedYear) / 1000)},000 years—under imperial jurisdiction.`,
            ]) + resisted,
            { systemId: target.id, empireId: emp.id, quadrantId: target.quadrantId, causes: whySettle(ctx, emp, target, bestPlanet, year) }
          );
        } else if (owned.size <= 6 || rng.chance(0.22)) {
          pushEvent(
            ctx,
            year,
            'colonization',
            `${emp.name} Colonizes ${bestPlanet.name}`,
            ctx.phrases.pick('colony', [
              `${emp.name} founded a permanent settlement on the ${biomeLabel(bestPlanet.biome).toLowerCase()} world of ${bestPlanet.name}.`,
              `The first landers from ${emp.name} touched down on ${bestPlanet.name}, ${withArticle(biomeLabel(bestPlanet.biome).toLowerCase())} world in the ${target.name} system.`,
              `With the settlement of ${bestPlanet.name}, ${emp.name} could count ${owned.size} systems as its own.`,
              `Surveyors rated ${bestPlanet.name} ${bestPlanet.habitability}% habitable. ${emp.name} sent colonists within the decade.`,
              `Prefabricated towns went up across ${bestPlanet.name} as ${emp.name} claimed the ${target.name} system.`,
              `A generation of volunteers left the core worlds of ${emp.name} to tame the ${biomeLabel(bestPlanet.biome).toLowerCase()} landscapes of ${bestPlanet.name}.`,
            ]),
            { systemId: target.id, empireId: emp.id, quadrantId: target.quadrantId, causes: whySettle(ctx, emp, target, bestPlanet, year) }
          );
        }
      } else {
        // Uninhabitable frontier system: build an orbital MiningHub or EnergyHarvester on its richest body!
        const bestUninhab = [...target.planets]
          .filter((p) => isUninhabitablePlanet(p))
          .sort(
            (a, b) =>
              b.economy.capacity.ore +
              b.economy.capacity.energy -
              (a.economy.capacity.ore + a.economy.capacity.energy)
          )[0];
        if (bestUninhab && rng.chance(0.75)) {
          const preferEnergy = bestUninhab.economy.capacity.energy >= bestUninhab.economy.capacity.ore;
          const stType = preferEnergy ? ('EnergyHarvester' as const) : ('MiningHub' as const);
          target.stations.push({
            id: `st-${target.id}-${bestUninhab.id}-${year}`,
            name: `${bestUninhab.name} ${preferEnergy ? 'Energy Collector' : 'Mining Rig'}`,
            type: stType,
            empireId: emp.id,
            targetPlanetId: bestUninhab.id,
            orbitRadiusAU: bestUninhab.orbitRadiusAU,
            angle: rng.range(0, Math.PI * 2),
          });
        } else if (rng.chance(0.35)) {
          target.stations.push({
            id: `st-${target.id}-${year}`,
            name: `${target.name} Outpost`,
            type: rng.pick(['MiningHub', 'ResearchArray', 'Starport']),
            empireId: emp.id,
            orbitRadiusAU: 1.4,
            angle: rng.range(0, Math.PI * 2),
          });
        }
      }
      syncSystemMembership(target);
    }
  }

}

/** Builds mining and energy stations around worlds nobody can live on. */
export function buildHarvesters(ep: Epoch, turn: Turn) {
  const { ctx, year, rng, systemById, syncSystemMembership } = ep;
  const { emp, owned } = turn;
  const needOreNow = (emp.economy?.net.ore ?? 4) < 5;
  const needEnergyNow = (emp.economy?.net.energy ?? 4) < 5;
  if (rng.chance(needOreNow || needEnergyNow ? 0.55 : 0.28)) {
    let bestCandidate: { sys: StarSystem; planet: Planet; score: number; preferEnergy: boolean } | null = null;
    for (const sid of owned) {
      const osys = systemById.get(sid);
      if (!osys || osys.stations.length >= 5) continue;
      for (const pl of osys.planets) {
        if (!isUninhabitablePlanet(pl)) continue;
        if (getPlanetHarvesters(osys, pl.id).length > 0) continue;
        const oreVal = pl.economy.capacity.ore;
        const enVal = pl.economy.capacity.energy;
        const score = oreVal * (needOreNow ? 1.8 : 1.0) + enVal * (needEnergyNow ? 1.8 : 1.0);
        if (score >= 8 && (!bestCandidate || score > bestCandidate.score)) {
          bestCandidate = {
            sys: osys,
            planet: pl,
            score,
            preferEnergy: enVal * (needEnergyNow ? 1.3 : 1.0) > oreVal * (needOreNow ? 1.3 : 1.0),
          };
        }
      }
    }
    if (bestCandidate) {
      const { sys: hSys, planet: hPl, preferEnergy } = bestCandidate;
      const stType = preferEnergy ? ('EnergyHarvester' as const) : ('MiningHub' as const);
      const stLabel = preferEnergy ? 'Energy Harvester' : 'Mining Hub';
      hSys.stations.push({
        id: `st-${hSys.id}-${hPl.id}-${year}`,
        name: `${hPl.name} ${stLabel}`,
        type: stType,
        empireId: emp.id,
        targetPlanetId: hPl.id,
        orbitRadiusAU: hPl.orbitRadiusAU,
        angle: rng.range(0, Math.PI * 2),
      });
      syncSystemMembership(hSys);
      if (rng.chance(0.12)) {
        pushEvent(
          ctx,
          year,
          'colonization',
          `Orbital ${stLabel} at ${hPl.name}`,
          ctx.phrases.pick('orbital', [
            `${emp.name} deployed an automated ${stLabel} around ${hPl.name}, ${withArticle(biomeLabel(hPl.biome).toLowerCase())} rich in ${preferEnergy ? 'energy' : 'ore'}.`,
            `Though ${hPl.name} could not support surface habitation, ${emp.name} deployed orbital extraction rigs in ${hSys.name} to tap its ${preferEnergy ? 'energy' : 'ore'} reserves.`,
            `Crews from ${emp.name} spent years assembling the ${stLabel} that now circles ${hPl.name}.`,
          ]),
          {
            systemId: hSys.id, empireId: emp.id, quadrantId: hSys.quadrantId,
            causes: [...needs(ctx, emp, year), given(`Rich ${preferEnergy ? 'energy' : 'ore'} deposits on an uninhabitable world`, latest(ctx, year, 800, (e) => e.systemId === hSys.id && e.category === 'colonization' && e.empireId === emp.id))],
          }
        );
      }
    }
  }

}

/** Settles spare worlds or builds an outpost in a system that a neighbor already holds. */
export function shareSystems(ep: Epoch, turn: Turn, frontier: Frontier) {
  const { ctx, year, rng, species, empireById, syncSystemMembership } = ep;
  const { emp } = turn;
  const { frontierCoColonize, hasNatives } = frontier;
  const coColChance = emp.ethics.includes('Xenophile') ? 0.24 : 0.12;
  if (frontierCoColonize.length > 0 && rng.chance(coColChance)) {
    const target = rng.pick(frontierCoColonize);
    const sparePlanet = [...target.planets]
      .filter((p) => p.colonyEmpireId === null && p.habitability >= 45 && !hasNatives(p))
      .sort((a, b) => b.habitability - a.habitability)[0];
    const existingOwner = target.empireId ? empireById.get(target.empireId) : null;

    if (sparePlanet) {
      sparePlanet.colonyEmpireId = emp.id;
      sparePlanet.biosphere = 'Spacefaring';
      sparePlanet.techAge = 'FTL';
      sparePlanet.settledYear = year;
      sparePlanet.tongue ??= species.find((x) => x.id === emp.speciesId)?.tongue;
      sparePlanet.populationBillions = 0;
      sendSettlers(ctx, emp, sparePlanet, rng.range(0.35, 1.4));
      syncSystemMembership(target);
      pushEvent(
        ctx,
        year,
        'colonization',
        `Shared System: ${emp.name} Settles ${sparePlanet.name}`,
        ctx.phrases.pick('shared', [
          `${emp.name} established a colony on ${sparePlanet.name}, sharing the ${target.name} system with ${existingOwner?.name ?? 'local powers'}.`,
          `With the consent of ${existingOwner?.name ?? 'local powers'}, settlers from ${emp.name} made ${sparePlanet.name} their own.`,
          `${existingOwner?.name ?? 'Local powers'} had left ${sparePlanet.name} unsettled; ${emp.name} moved in with survey teams and prefab domes.`,
          `Two flags now fly in ${target.name}: ${emp.name} on ${sparePlanet.name}, and ${existingOwner?.name ?? 'local powers'} elsewhere in the system.`,
          `A trading post on ${sparePlanet.name} grew into a full colony of ${emp.name}, under the watchful eye of ${existingOwner?.name ?? 'local powers'}.`,
        ]),
        {
          systemId: target.id,
          empireId: emp.id,
          secondaryEmpireId: existingOwner?.id,
          quadrantId: target.quadrantId,
          causes: [
            ...whySettle(ctx, emp, target, sparePlanet, year).slice(0, 2),
            ...(existingOwner ? [given(`A world that ${existingOwner.name} had left empty`, latest(ctx, year, 800, (e) => e.systemId === target.id && e.empireId === existingOwner.id && e.category === 'colonization'))] : []),
          ],
        }
      );
    } else if (target.stations.length < 4 && rng.chance(0.5)) {
      // Prefer deploying a MiningHub or EnergyHarvester around an unharvested uninhabitable world in the neighbor's system!
      const freeUninhab = [...target.planets]
        .filter((p) => isUninhabitablePlanet(p) && getPlanetHarvesters(target, p.id).length === 0)
        .sort(
          (a, b) =>
            b.economy.capacity.ore +
            b.economy.capacity.energy -
            (a.economy.capacity.ore + a.economy.capacity.energy)
        )[0];
      if (freeUninhab) {
        const preferEnergy =
          freeUninhab.economy.capacity.energy >= freeUninhab.economy.capacity.ore;
        const stType = preferEnergy ? ('EnergyHarvester' as const) : ('MiningHub' as const);
        target.stations.push({
          id: `st-${target.id}-${freeUninhab.id}-${emp.id}-${year}`,
          name: `${emp.name.split(' ')[0]} ${preferEnergy ? 'Harvester' : 'Mining Rig'}`,
          type: stType,
          empireId: emp.id,
          targetPlanetId: freeUninhab.id,
          orbitRadiusAU: freeUninhab.orbitRadiusAU,
          angle: rng.range(0, Math.PI * 2),
        });
      } else {
        const stType = rng.pick(['MiningHub', 'ResearchArray', 'Starport'] as const);
        target.stations.push({
          id: `st-${target.id}-${emp.id}-${year}`,
          name: `${emp.name.split(' ')[0]} ${stType === 'ResearchArray' ? 'Enclave' : 'Outpost'}`,
          type: stType,
          empireId: emp.id,
          orbitRadiusAU: Number(rng.range(1.1, 2.8).toFixed(2)),
          angle: rng.range(0, Math.PI * 2),
        });
      }
      syncSystemMembership(target);
    }
  }

}
