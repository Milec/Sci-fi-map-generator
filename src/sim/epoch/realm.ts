import type { Empire, Planet, StarSystem } from '../../types/galaxy';
import { addUnrest, isNation, pushEvent } from '../context';
import { DISLOYAL, likelyRebel } from '../officials';
import { movePeople, worldsOf } from '../population';
import { newsDays, selfRule } from '../distance';
import { rulerHas } from '../leaders';
import { biomeLabel, withArticle } from '../narrative';
import { cityLimit } from '../ages';
import { hasTech } from '../technology';
import { because, ownEvent, whyBuild, whyLarge, whyWeary } from '../motives';
import { reasons } from '../causes';
import { EPOCH_YEARS, type Epoch, type Turn } from './epoch';

const WONDERS: { title: string; why: string; stationType: 'DysonSwarm' | 'JumpGate' | 'Citadel' | 'ResearchArray' }[] = [
  { title: 'Dyson Swarm Array', why: 'A capital that needed more energy every year', stationType: 'DysonSwarm' },
  { title: 'Grand Hyperspace Gate', why: 'Provinces too far from the capital', stationType: 'JumpGate' },
  { title: 'Bastion Citadel', why: 'Fear for the safety of the capital', stationType: 'Citadel' },
  { title: 'Galactic Archive Spire', why: 'Records from every province with nowhere to keep them', stationType: 'ResearchArray' },
];

/** Marks the points at which one nation comes to dominate known space. */
export function markSupremacy(ep: Epoch, turn: Turn, totalClaimedInGalaxy: number) {
  const { ctx, year } = ep;
  const { emp, owned } = turn;
  if (totalClaimedInGalaxy >= 30 && owned.size >= 20) {
    const sharePct = Math.round((owned.size / totalClaimedInGalaxy) * 100);
    const prevMile = emp.hegemonyMilestone ?? 0;
    if (sharePct >= 75 && prevMile < 75) {
      emp.hegemonyMilestone = 75;
      pushEvent(
        ctx,
        year,
        'wonder',
        `Galactic Imperium: ${emp.name} Dominates the Galaxy`,
        `Holding ${owned.size} star systems (${sharePct}% of claimed space), ${emp.name} controls the overwhelming majority of known hyperlanes, shipyards, and inhabited worlds.`,
        { systemId: emp.capitalSystemId, empireId: emp.id, causes: whyLarge(ctx, emp, year) }
      );
    } else if (sharePct >= 55 && prevMile < 55) {
      emp.hegemonyMilestone = 55;
      pushEvent(
        ctx,
        year,
        'wonder',
        `Galactic Hegemon: ${emp.name} Claims Majority Rule`,
        `${emp.name} now administers ${owned.size} systems (${sharePct}% of claimed space), holding more territory and naval capacity than all rival states combined.`,
        { systemId: emp.capitalSystemId, empireId: emp.id, causes: whyLarge(ctx, emp, year) }
      );
    } else if (sharePct >= 35 && prevMile < 35) {
      emp.hegemonyMilestone = 35;
      pushEvent(
        ctx,
        year,
        'wonder',
        `Rise of a Superpower: ${emp.name}`,
        `Administering ${owned.size} star systems (${sharePct}% of claimed space), ${emp.name} has grown into the largest single naval and economic power in known space.`,
        { systemId: emp.capitalSystemId, empireId: emp.id, causes: whyLarge(ctx, emp, year) }
      );
    }
  }

}

/** Turns a well-fed capital world into one city, where the nation can support it. */
export function raiseCityWorld(ep: Epoch, turn: Turn) {
  const { ctx, year, rng, systemById } = ep;
  const { emp, owned } = turn;
  const hasEcuInfra =
    emp.techLevel >= 8 &&
    owned.size >= 4 &&
    (emp.economy?.production.alloys ?? 0) >= 8 &&
    (emp.economy?.net.food ?? 0) >= 2.5;
  const worlds = hasEcuInfra ? worldsOf(ctx, emp) : [];
  if (hasEcuInfra && worlds.filter((p) => p.biome === 'Ecumenopolis').length < cityLimit(worlds.length)) {
    const ecuChance = (emp.ethics.includes('Materialist') ? 0.18 : 0.11) * (hasTech(emp, 'arcologies') ? 2 : 1);
    if (rng.chance(ecuChance)) {
      let candidate: { sys: StarSystem; planet: Planet } | null = null;
      const ownedSysList = Array.from(owned)
        .map((sid) => systemById.get(sid))
        .filter((x): x is StarSystem => !!x);
      for (const osys of ownedSysList) {
        for (const pl of osys.planets) {
          if (
            pl.colonyEmpireId === emp.id &&
            pl.biome !== 'Ecumenopolis' &&
            pl.biome !== 'GasGiant' &&
            pl.biome !== 'IceGiant' &&
            pl.size >= 12 &&
            // The rest of the nation has to be able to feed it once its own fields are gone
            (emp.economy?.net.food ?? 0) - pl.economy.production.food > 4 &&
            pl.populationBillions >= 7.5
          ) {
            if (!candidate || pl.populationBillions > candidate.planet.populationBillions) {
              candidate = { sys: osys, planet: pl };
            }
          }
        }
      }
      if (candidate) {
        const { sys: esys, planet: epl } = candidate;
        const prevBiome = epl.biome, crowd = epl.populationBillions;
        epl.biome = 'Ecumenopolis';
        epl.ecology = undefined;
        epl.habitability = 100;
        epl.atmosphere = 'Breathable';
        epl.energy = 10;
        epl.minerals = 10;
        epl.research = 10;
        // A city the size of a world fills from everywhere else its nation has
        for (const w of worldsOf(ctx, emp).sort((a, b) => b.populationBillions - a.populationBillions).slice(0, 8)) {
          movePeople(w, epl, w.populationBillions * 0.09);
        }
        pushEvent(
          ctx,
          year,
          'wonder',
          `Arcology Project: ${epl.name} Becomes an Ecumenopolis`,
          ctx.phrases.pick('ecumenopolis', [
            `${emp.name} encased the ${biomeLabel(prevBiome).toLowerCase()} world of ${epl.name} (${esys.name}) in a planet-spanning urban grid.`,
            `The last unbuilt continental tract on ${epl.name} was zoned for high-density arcologies this year; ${emp.name} now logs ${Math.round(epl.populationBillions)} billion residents on the planet.`,
            `Orbital imagery shows continuous artificial illumination across the nightside of ${epl.name}, marking the completion of ${emp.name}'s planetary arcology grid.`,
            `Once ${withArticle(biomeLabel(prevBiome).toLowerCase())} world, ${epl.name} now functions as a single continuous city under ${emp.name}, sustained entirely by off-world grain convoys.`,
            `After a century of continuous construction, the eastern and western urban belts of ${epl.name} merged into one planet-wide grid under ${emp.name}.`,
            `Sustained migration under ${emp.name} turned ${epl.name} into an uninterrupted urban sprawl reliant on external food and water imports.`,
            `Pressurized rail corridors now span the entire circumference of ${epl.name}, linking its industrial stacks and orbital elevators under ${emp.name}.`,
          ]),
          {
            systemId: esys.id, empireId: emp.id, quadrantId: esys.quadrantId,
            causes: reasons(
              { text: `${Math.round(crowd)} billion people already lived there` },
              { text: 'More food than the nation could eat' },
              because(ownEvent(ctx, emp, year, 400, /^First Mastery of Arcology|^Golden Age of/), 'The means to build on such a scale'),
            ),
          }
        );
      }
    }
  }

}

/** Builds one of the great works. */
export function buildWonder(ep: Epoch, turn: Turn) {
  const { ctx, year, rng, systemById } = ep;
  const { emp, owned } = turn;
  if (owned.size >= 8 && emp.techLevel >= 6 && rng.chance((rulerHas(emp, 'Builder') ? 0.12 : 0.05) * (hasTech(emp, 'megaEngineering') ? 3 : 1))) {
    const wonder = rng.pick(WONDERS);
    const cap = systemById.get(emp.capitalSystemId);
    if (cap && !cap.stations.some((st) => st.type === wonder.stationType)) {
      cap.stations.push({
        id: `wonder-${cap.id}-${year}`,
        name: `${cap.name} ${wonder.title}`,
        type: wonder.stationType,
        empireId: emp.id,
        orbitRadiusAU: 2.2,
        angle: rng.range(0, Math.PI * 2),
      });
      pushEvent(
        ctx,
        year,
        'wonder',
        `${emp.name} Completes ${wonder.title}`,
        ctx.phrases.pick('wonder', [
          `Engineers of ${emp.name} brought the ${wonder.title} online in ${cap.name}, marking a major expansion of orbital infrastructure.`,
          `Construction of the ${wonder.title} in ${cap.name} spanned three generations and consumed millions of tonnes of refined alloy from across ${emp.name}.`,
          `Technical delegations and foreign intelligence probes converged on ${cap.name} following the commissioning of ${emp.name}'s ${wonder.title}.`,
        ]),
        { systemId: cap.id, empireId: emp.id, quadrantId: cap.quadrantId, causes: whyBuild(ctx, emp, year, wonder.why) }
      );
    }
  }

}

/** Provinces leave a nation that is unhappy, too large, or too far from its own capital. */
export function strainRealm(ep: Epoch, turn: Turn) {
  const { ctx, rng, config, systems, empires, maxNativeEmpires, consolidation, secede } = ep;
  const { emp, owned, stability } = turn;
  // Schisms respond directly to `consolidationFactor`: low consolidation fractures big realms; high consolidation keeps Hegemons intact!
  const unrestMult = stability < 62 ? 2.6 : stability < 74 ? 1.1 : 0.18;
  const consolidationSchismFactor = Math.max(0.08, 2.35 - consolidation * 2.2);
  const minSchismSize = Math.round(10 + consolidation * 14);
  // Past a third of the galaxy, no capital can govern everything it owns, however content its people
  const overstretch = isNation(emp) ? Math.max(0, owned.size / systems.length - 0.33) : 0;
  if (overstretch > 0) addUnrest(emp, overstretch * 25, 'More territory than it could govern');
  // It takes someone to lead a rebellion, and one is likelier the less loyal the worst official is
  const rebel = isNation(emp) ? likelyRebel(ctx, emp) : null;
  const defiant = rebel && rebel.lead.loyalty! < DISLOYAL ? 0.055 * Math.min(1.6, consolidationSchismFactor + 0.3) : 0;
  // Provinces that wait months for an answer end up answering for themselves
  const remote = rebel ? Math.max(0, selfRule(newsDays(ctx.chart!, emp, rebel.lead.division.seatId)) - 0.2) * 0.12 : 0;
  if (
    owned.size >= (defiant || remote > 0.02 ? Math.min(12, minSchismSize) : minSchismSize) &&
    empires.filter((e) => e.status === 'Active').length < maxNativeEmpires + 5 &&
    rng.chance(
      0.032 * unrestMult * consolidationSchismFactor * config.aggressionFactor * (rebel?.pressure ?? 1) +
        defiant * config.aggressionFactor +
        remote * Math.max(0.3, 1.5 - consolidation) +
        overstretch * 0.6 * Math.max(0.2, 1.4 - consolidation)
    )
  ) {
    secede(emp, overstretch > 0 ? rng.range(0.2, 0.4) : 0.4, 'Secession');
  }

}

/** Very old nations close their borders and stop growing. */
export function stagnate(ep: Epoch, turn: Turn) {
  const { ctx, year, rng, removeFromFederation } = ep;
  const { emp, doctrine } = turn;
  // Don't forcibly stagnate active Galactic Conquerors while they are expanding!
  if (
    doctrine !== 'Galactic Conqueror' &&
    year - (emp.renewedYear ?? emp.foundedYear) > 1300 &&
    emp.techLevel >= 14 &&
    rng.chance(0.018)
  ) {
    emp.status = 'Fallen';
    emp.stagnantSince = year;
    removeFromFederation(emp);
    pushEvent(
      ctx,
      year,
      'catastrophe',
      `${emp.name} Retreats into Stagnation`,
      ctx.phrases.pick('stagnation', [
        `After more than a millennium of expansion, ${emp.name} pulled its fleets back to hardened core systems and ceased active diplomatic outreach.`,
        `${emp.name} recalled its foreign embassies, decommissioned its expeditionary squadrons, and shifted policy solely to defending its core borders.`,
        `Sixty years of legislative deadlock and risk-averse procurement halted major expansion projects in ${emp.name}, reducing its foreign presence to static border garrisons.`,
        `Ruling elites in ${emp.name} closed frontier transit lanes and restricted off-world travel to preserve domestic stability.`,
        `${emp.name} mothballed most of its deep-space battle fleet to cut maintenance deficits, redirecting funds into core-world upkeep and static defenses.`,
      ]),
      { systemId: emp.capitalSystemId, empireId: emp.id, causes: whyWeary(ctx, emp, year) }
    );
  }
}

/** A galaxy with too few nations for the number asked for sees its largest realms come apart. */
export function divideRealms(ep: Epoch) {
  const { year, rng, empires, empireSystems, goal, livingCount, quota, closing, secede } = ep;
  if (goal) {
    const missing = quota - livingCount();
    const epochsLeft = Math.max(0, Math.round((goal.lastYear - year) / EPOCH_YEARS));
    let splits = missing <= 0 ? 0 : closing ? Math.ceil((missing * 2) / (epochsLeft + 1)) : rng.chance(0.5) ? 1 : 0;
    const sizeOf = (e: Empire) => empireSystems.get(e.id)?.size ?? 0;
    for (let tries = 0; splits > 0 && tries < 40; tries++) {
      const realms = empires.filter((e) => isNation(e) && sizeOf(e) >= 4).sort((a, b) => sizeOf(b) - sizeOf(a));
      if (realms.length === 0) break;
      // Later tries look further down the list, in case the largest realms cannot be divided
      const emp = rng.pick(realms.slice(0, 2 + tries));
      if (secede(emp, sizeOf(emp) < 6 ? 0.5 : rng.range(0.25, 0.45), 'Secession')) splits--;
    }
  }

}
