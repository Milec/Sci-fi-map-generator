import type { Empire, GalacticCore, Gateway, GatewayKind, Planet, Species, SpeciesTrait, StarSystem } from '../types/galaxy';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { killPeople, movePeople } from './population';
import { generateSyllableName, PRNG } from './prng';
import { learnFromAfar } from './technology';
import { formatPeople } from '../components/format';

/** A map of one quadrant or sector has lanes that lead off it. This is what comes in along them. */

export const GATEWAY_KINDS: Record<GatewayKind, { about: string; trade: number; refugees: number; ideas: number; raids: number; titles: string[] }> = {
  'Trade League': { about: 'Rich ports that buy and sell anything', trade: 0.06, refugees: 0.02, ideas: 0.05, raids: 0, titles: ['League', 'Exchange', 'Free Ports'] },
  'Old Empire': { about: 'An ancient power that rarely looks this way', trade: 0.03, refugees: 0.02, ideas: 0.08, raids: 0.02, titles: ['Throne', 'Imperium', 'Mandate'] },
  'War Zone': { about: 'A war with no front line and no end in sight', trade: 0, refugees: 0.12, ideas: 0.01, raids: 0.06, titles: ['Front', 'Ruin', 'Contested Zone'] },
  Frontier: { about: 'Thinly settled space where nobody is in charge', trade: 0.01, refugees: 0.03, ideas: 0.01, raids: 0.04, titles: ['Fringe', 'Reaches', 'Open Dark'] },
};

/** Opens three to six ways out, at the edge of the map and well apart from each other. */
export function openGateways(seed: string, systems: StarSystem[], cores: Pick<GalacticCore, 'x' | 'y'>[]): Gateway[] {
  const rng = new PRNG(`${seed}:gateways`);
  const count = Math.min(rng.int(3, 6), Math.max(1, Math.floor(systems.length / 12)));
  const mid = { x: systems.reduce((n, s) => n + s.x, 0) / systems.length, y: systems.reduce((n, s) => n + s.y, 0) / systems.length };
  const turn = rng.range(0, Math.PI * 2);
  const kinds: GatewayKind[] = ['Trade League', 'Old Empire', 'War Zone', 'Frontier'];
  rng.shuffle(kinds);
  const used = new Set<string>();
  return Array.from({ length: count }, (_, i) => turn + (i / count) * Math.PI * 2 + rng.range(-0.25, 0.25)).flatMap((angle) => {
    const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
    // Nothing but a black hole lies beyond the stars next to a core
    const open = systems.filter((s) => !used.has(s.id) && cores.every((c) => Math.hypot(c.x - s.x, c.y - s.y) > 600));
    const reach = (s: StarSystem) => (s.x - mid.x) * ux + (s.y - mid.y) * uy - Math.abs((s.x - mid.x) * uy - (s.y - mid.y) * ux) * 0.7;
    const edge = open.sort((a, b) => reach(b) - reach(a))[0];
    if (!edge) return [];
    used.add(edge.id);
    const i = used.size - 1;
    const kind = i < kinds.length ? kinds[i] : rng.pick(kinds);
    return [{
      id: `gate-${i}`, kind, systemId: edge.id, name: `the ${generateSyllableName(rng)} ${rng.pick(GATEWAY_KINDS[kind].titles)}`,
      x: edge.x + ux * 190, y: edge.y + uy * 190, arrivals: 0,
    }];
  });
}

const TRAITS: SpeciesTrait[] = ['Adaptive', 'Resilient', 'Nomadic', 'Industrious', 'Long-Lived'];

/** Finds or makes the people who live at the other end. */
function peopleOf(ctx: HistoryContext, gate: Gateway, rng: PRNG, year: number, home: StarSystem): Species {
  const known = ctx.species.find((s) => s.id === gate.speciesId);
  if (known) return known;
  const models = ctx.species.filter((s) => s.archetype !== 'Machine');
  const model = rng.pick(models.length ? models : ctx.species);
  const species: Species = {
    id: `sp-${ctx.species.length}`, name: generateSyllableName(rng), archetype: model.archetype,
    // Their real home is not on the map, so the star they came through stands in for it
    homeworldPlanetId: home.planets[0]?.id ?? '', homeSystemId: home.id,
    traits: [rng.pick(TRAITS)], ethics: [...model.ethics], emergedYear: year, ftlYear: year,
  };
  ctx.species.push(species);
  gate.speciesId = species.id;
  return species;
}

const crowdedFirst = (a: Planet, b: Planet) => b.populationBillions - a.populationBillions;

/** One epoch of traffic across the edge of the map. Does nothing on a map of a whole galaxy. */
export function stepBeyond(ctx: HistoryContext, year: number) {
  const gates = ctx.map.gateways;
  if (!gates?.length) return;
  // Drawn afresh each time, so that a continued map needs no memory of earlier draws
  const rng = new PRNG(`${ctx.config.seed}:beyond:${year}`);
  for (const e of ctx.empires) delete e.outsideTrade;

  for (const gate of gates) {
    const system = ctx.systemById.get(gate.systemId);
    const owner: Empire | undefined = system && ctx.empireById.get(system.empireId ?? '');
    if (!system || !owner || !isNation(owner)) continue;
    const kind = GATEWAY_KINDS[gate.kind];
    owner.outsideTrade = Math.round(Math.min(0.12, (owner.outsideTrade ?? 0) + kind.trade) * 1000) / 1000;
    const near = [system, ...(ctx.adj.get(system.id) ?? []).flatMap((id) => ctx.systemById.get(id) ?? [])];
    const homes = near.flatMap((s) => s.planets.filter((p) => p.colonyEmpireId === owner.id && p.populationBillions > 0.1)).sort(crowdedFirst);
    const extra = { systemId: system.id, empireId: owner.id, quadrantId: system.quadrantId };

    if (gate.arrivals === 0) {
      gate.arrivals = 1;
      pushEvent(ctx, year, 'trade', `Road to ${gate.name}`, ctx.phrases.pick('beyond-first', [
        `Pilots from ${owner.name} followed the lane out of ${system.name} past the last charted star and came back with a name: ${gate.name}.`,
        `A battered freighter reached ${system.name} from outside every chart. Its crew said they came from ${gate.name}, and asked the price of water.`,
        `${owner.name} set up a customs post at ${system.name}, where the lane from ${gate.name} comes in.`,
      ]), extra);
      continue;
    }

    if (homes.length && rng.chance(kind.refugees)) {
      const people = peopleOf(ctx, gate, rng, year, system);
      const to = homes[0];
      const source: Planet = { ...to, society: undefined, demographics: { [people.id]: 1 }, populationBillions: 100 };
      const came = movePeople(source, to, Math.max(0.05, Math.min(3, to.populationBillions * rng.range(0.05, 0.2))));
      gate.arrivals++;
      if (owner.ethics.includes('Xenophobe')) addUnrest(owner, 5);
      pushEvent(ctx, year, 'population', `Refugees from ${gate.name}`, ctx.phrases.pick('beyond-refugees', [
        `${formatPeople(came)} ${people.name} came through ${system.name} in whatever would still fly. ${owner.name} settled them on ${to.name}.`,
        `The convoy from ${gate.name} was eleven weeks long. ${formatPeople(came)} ${people.name} stepped off it at ${to.name}, and few ever talked about why.`,
        `${owner.name} meant to turn the ships back at ${system.name}. After seeing them, it opened ${to.name} to ${formatPeople(came)} ${people.name}.`,
        `Whole cities had left ${gate.name} at once. ${formatPeople(came)} ${people.name} rebuilt a few of their streets on ${to.name}.`,
      ]), extra);
    } else if (rng.chance(kind.ideas)) {
      const learned = learnFromAfar(ctx, owner, year, rng);
      if (!learned) continue;
      gate.arrivals++;
      pushEvent(ctx, year, 'technology', `Gift from ${gate.name}`, ctx.phrases.pick('beyond-ideas', [
        `Traders from ${gate.name} paid a debt at ${system.name} with a crate of manuals. ${owner.name} had ${learned} within a generation.`,
        `An envoy from ${gate.name} explained ${learned} to the scholars of ${owner.name}, slowly, as if to children.`,
        `${owner.name} took apart a ship from ${gate.name} that had been left at ${system.name}. That is how it came to know ${learned}.`,
      ]), extra);
    } else if (homes.length && rng.chance(kind.raids * (0.5 + ctx.config.aggressionFactor))) {
      const target = homes[0];
      const guarded = ctx.fleets.some((f) => f.empireId === owner.id && near.some((s) => s.id === f.systemId));
      const dead = killPeople(target, target.populationBillions * (guarded ? 0.02 : rng.range(0.06, 0.18)), 'war');
      gate.arrivals++;
      addUnrest(owner, guarded ? 1 : 6);
      pushEvent(ctx, year, 'catastrophe', `Raid on ${system.name}`, guarded
        ? ctx.phrases.pick('beyond-repelled', [
            `Raiders from ${gate.name} came through at ${system.name} and met the fleet of ${owner.name}. Few of them went home.`,
            `The watch at ${system.name} saw the raiders from ${gate.name} coming two days out. ${owner.name} lost a handful of ships and no worlds.`,
          ])
        : ctx.phrases.pick('beyond-raid', [
            `Ships from ${gate.name} burned the ports of ${target.name} and were gone before ${owner.name} could answer. ${formatPeople(dead)} people died.`,
            `No fleet stood at ${system.name} when the raiders came in from ${gate.name}. They took what they could carry from ${target.name} and killed ${formatPeople(dead)}.`,
            `${target.name} paid ${gate.name} to be left alone, and was raided anyway. ${owner.name} buried ${formatPeople(dead)}.`,
          ]), extra);
    }
  }
}
