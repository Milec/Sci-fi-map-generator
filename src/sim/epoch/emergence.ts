import { featuresFor } from '../worlds';
import type { Empire, EmpireDoctrine } from '../../types/galaxy';
import { generateNationEmblem } from '../../render/emblem';
import { pushEvent } from '../context';
import { applyMilestones } from '../deepTime';
import { withArticle } from '../narrative';
import { assignGovernmentFromEthics, generateEmpireIdentityForGovernment } from '../politics';
import { EPOCH_YEARS, nextEmpireColor, type Epoch } from './epoch';

/** Native civilizations reach the dates set for them in the deep-time prologue. */
export function awakenNatives(ep: Epoch) {
  const { ctx, year, rng, config, species, empires, empireById, empireSystems, habitablePlanets, maxNativeEmpires, consolidation, imbalance, syncSystemMembership, goal, livingCount } = ep;
  for (const { planet, system } of habitablePlanets) {
    if (planet.colonyEmpireId) continue;
    if (planet.biosphere !== 'Sapient' && planet.biosphere !== 'PreFTL') continue;
    const sp = species.find((x) => x.id === planet.nativeSpeciesId);
    if (!sp?.milestones) continue;
    const { atomic, starflight } = sp.milestones;

    // The narrow gate: some species do not outlive their first century with the atom
    if (atomic > year - EPOCH_YEARS && atomic <= year && rng.chance(0.14 * config.aggressionFactor)) {
      planet.biosphere = 'Extinct';
      planet.techAge = 'None';
      planet.biome = 'Tomb';
      planet.habitability = 20;
      planet.populationBillions = 0;
      planet.demographics = undefined;
      if (planet.character) planet.character = featuresFor(planet.character, 'Tomb');
      pushEvent(
        ctx,
        year,
        'catastrophe',
        `The Great Silence of ${planet.name}`,
        `The ${sp.name} destroyed their industrial civilization in a full-scale thermonuclear exchange on ${planet.name}, leaving an irradiated wasteland.`,
        { systemId: system.id, quadrantId: system.quadrantId }
      );
      continue;
    }

    applyMilestones(planet, sp, year, rng);
    if (starflight === null || year < starflight) continue;

    const activeCount = goal ? livingCount() : empires.filter((e) => e.status === 'Active').length;
    // If another nation already controls a world in this system, either absorb OR emerge as a co-owning sovereign nation!
    if (system.empireId !== null && (activeCount >= maxNativeEmpires || rng.chance(0.35))) {
      planet.colonyEmpireId = system.empireId;
      planet.biosphere = 'Spacefaring';
      planet.techAge = 'FTL';
      sp.ftlYear = year;
      syncSystemMembership(system);
      continue;
    }
    if (activeCount >= maxNativeEmpires) continue;

    planet.techAge = 'FTL';
    planet.biosphere = 'Spacefaring';
    sp.ftlYear = year;

    const empId = `emp-${empires.length}`;
    const { authority, subType } = assignGovernmentFromEthics(rng, sp.ethics, sp);
    const { name: empName, government } = generateEmpireIdentityForGovernment(
      rng,
      sp.name,
      subType,
      sp.tongue
    );

    // Roll asymmetric national doctrine & ambition scaled by editable `powerImbalance` & `consolidationFactor`!
    const conqBase =
      (sp.ethics.includes('Militarist') ? 26 : 12) +
      (sp.ethics.includes('Authoritarian') ? 14 : 0) +
      (sp.traits.includes('Adaptive') || sp.traits.includes('Resilient') ? 8 : 0);
    const ascBase =
      (sp.ethics.includes('Materialist') ? 24 : 12) +
      (sp.traits.includes('Intelligent') || sp.traits.includes('Industrious') ? 14 : 0);
    const minorBase =
      (sp.ethics.includes('Pacifist') ? 26 : 16) +
      (planet.habitability < 65 ? 12 : 0);

    const imbScale = 0.2 + imbalance * 1.15;
    const conqWeight = Math.max(1, Math.round(conqBase * imbScale * (0.45 + consolidation * 0.9)));
    const ascWeight = Math.max(2, Math.round(ascBase * (0.4 + imbalance * 0.9)));
    const regWeight = Math.round(24 + (1 - imbalance) * 58);
    const minorWeight = Math.max(1, Math.round(minorBase * imbScale));

    const doctrine = rng.pickWeighted<EmpireDoctrine>([
      { value: 'Galactic Conqueror', weight: conqWeight },
      { value: 'Ascendant Power', weight: ascWeight },
      { value: 'Regional Power', weight: regWeight },
      { value: 'Struggling Minor', weight: minorWeight },
    ]);

    const rawAmbition =
      doctrine === 'Galactic Conqueror'
        ? rng.range(1.85, 2.55)
        : doctrine === 'Ascendant Power'
        ? rng.range(1.35, 1.85)
        : doctrine === 'Regional Power'
        ? rng.range(0.85, 1.25)
        : rng.range(0.35, 0.7);
    // Blend toward 1.0 when powerImbalance is low; amplify spread when powerImbalance is high
    const ambition = Number((1.0 + (rawAmbition - 1.0) * (0.2 + imbalance * 1.1)).toFixed(2));

    const rawFleet =
      doctrine === 'Galactic Conqueror'
        ? rng.int(260, 480)
        : doctrine === 'Ascendant Power'
        ? rng.int(180, 320)
        : doctrine === 'Regional Power'
        ? rng.int(110, 210)
        : rng.int(55, 120);
    const startFleet = Math.round(160 + (rawFleet - 160) * (0.2 + imbalance * 1.0));

    const color = nextEmpireColor(ctx);
    const emp: Empire = {
      id: empId,
      name: empName,
      color,
      speciesId: sp.id,
      capitalSystemId: system.id,
      government,
      authority,
      governmentSubType: subType,
      ethics: [...sp.ethics],
      foundedYear: year,
      collapsedYear: null,
      status: 'Active',
      doctrine,
      ambition,
      hegemonyMilestone: 0,
      techLevel:
        imbalance >= 0.45 && (doctrine === 'Galactic Conqueror' || doctrine === 'Ascendant Power')
          ? 2
          : 1,
      fleetPower: startFleet,
      allies: [],
      rivals: [],
      relations: {},
      overlordId: null,
      vassalIds: [],
      subjectType: null,
      federationId: null,
      lore: `Chartered on ${planet.name} in Year ${year} as ${withArticle(authority)} ${subType} (${doctrine}) following the ${sp.name} achievement of FTL transit.`,
    };
    emp.emblem = generateNationEmblem(emp, sp, 0);

    const wasAlreadyOccupied = system.empireId !== null;
    empires.push(emp);
    empireById.set(empId, emp);
    empireSystems.set(empId, new Set([system.id]));

    planet.colonyEmpireId = empId;
    system.discoveredYear = system.discoveredYear ?? year;
    system.stations.push({
      id: `st-${system.id}-${empId}-${year}`,
      name: `${planet.name} Starport`,
      type: 'Starport',
      empireId: empId,
      orbitRadiusAU: Number((planet.orbitRadiusAU + 0.18).toFixed(2)),
      angle: rng.range(0, Math.PI * 2),
    });
    if (!wasAlreadyOccupied) {
      system.empireId = empId;
      system.isCapital = true;
    } else {
      syncSystemMembership(system);
    }

    pushEvent(
      ctx,
      year,
      'ftl',
      wasAlreadyOccupied
        ? `${empName} Rises in Shared ${system.name}`
        : year === 0
          ? `The First Starflight`
          : `${empName} Enters the Stars`,
      wasAlreadyOccupied
        ? `The ${sp.name} completed their first FTL jump from ${planet.name} and proclaimed ${empName} (${authority} · ${subType}), sharing orbital jurisdiction in the ${system.name} system.`
        : year === 0
          ? `A test hull crewed by ${sp.name} departed ${planet.name} on the first recorded faster-than-light transit and returned intact. Regional standard calendars count from this date; ${empName} (${authority} · ${subType}) was chartered before year's end.`
          : `The ${sp.name} completed their first FTL transit from ${planet.name} and chartered ${empName} (${authority} · ${subType}; ${sp.ethics.join(' / ')}).`,
      { systemId: system.id, empireId: empId, quadrantId: system.quadrantId }
    );
  }

}
