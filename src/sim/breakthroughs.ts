import type { Empire, Planet, PlanetBiome, StarSystem } from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pairKey, pushEvent } from './context';
import { biomeLabel, deathToll, withArticle } from './narrative';
import { killPeople, worldsOf } from './population';
import { hasTech, toldLately } from './technology';

/** Technologies that change worlds rather than numbers. */

/** What a harsh world becomes once its air, water, and warmth have been put right. */
const MILDER: Partial<Record<PlanetBiome, PlanetBiome>> = {
  Desert: 'Savanna', Arid: 'Continental', Savanna: 'Continental', Arctic: 'Tundra', Tundra: 'Continental', Alpine: 'Continental',
  // City-worlds that were abandoned can be made to grow again
  Relic: 'Continental',
};
const MILD: Partial<Record<PlanetBiome, { water: number; warmth: number }>> = {
  Savanna: { water: 32, warmth: 298 }, Continental: { water: 62, warmth: 288 }, Tundra: { water: 45, warmth: 265 },
};

/** Settled worlds grow kinder, a little each generation, until they are a different kind of world. */
export function reshapeWorlds(ctx: HistoryContext, emp: Empire, year: number) {
  if (!hasTech(emp, 'worldShaping')) return;
  const { rng } = ctx;
  const seas = hasTech(emp, 'oceanSeeding');
  if (!rng.chance(seas ? 0.85 : 0.6)) return;
  const world = worldsOf(ctx, emp)
    .filter((p) => MILDER[p.biome] && !p.isHomeworld)
    .sort((a, b) => b.populationBillions - a.populationBillions || a.id.localeCompare(b.id))[0];
  if (!world) return;
  world.habitability = Math.min(100, world.habitability + (seas ? 16 : 11));
  if (world.habitability < 88) return;

  const was = world.biome;
  world.biome = MILDER[was]!;
  const aim = MILD[world.biome]!;
  world.hydrospherePct = Math.round((world.hydrospherePct + aim.water * 2) / 3);
  world.temperatureK = Math.round((world.temperatureK + aim.warmth * 2) / 3);
  world.atmosphere = 'Breathable';
  // A mild world has further to go before it is reshaped again
  world.habitability = 80;
  if (toldLately(ctx, / Reshaped$/, year, 75)) return;
  const [old, now] = [biomeLabel(was).toLowerCase(), biomeLabel(world.biome).toLowerCase()];
  pushEvent(ctx, year, 'wonder', `${world.name} Reshaped`, ctx.phrases.pick('reshaped', [
    `Two centuries of patient work by ${emp.name} turned ${world.name} from ${withArticle(old)} world into ${withArticle(now)} one. The oldest settlers complained about the weather.`,
    `Children on ${world.name} no longer believe that it was once ${withArticle(old)} world. ${emp.name} keeps one valley as it was, behind glass.`,
    `${emp.name} finished remaking ${world.name}. Maps of the ${old} world it used to be became collectors' pieces.`,
    `The last air plant on ${world.name} was switched off, and nobody noticed. ${emp.name} had made ${withArticle(now)} world.`,
  ]), { systemId: world.systemId, empireId: emp.id, quadrantId: ctx.systemById.get(world.systemId)?.quadrantId });
}

/** A nation winning a war may end a world to end the argument. */
export function shatterWorld(ctx: HistoryContext, actions: EpochActions, emp: Empire, foe: Empire, front: StarSystem[], year: number) {
  const { rng } = ctx;
  if (!hasTech(emp, 'starbreakers') || !rng.chance(0.3) || (ctx.empireSystems.get(foe.id)?.size ?? 0) < 5) return;
  if (toldLately(ctx, /^The Breaking of /, year, 400)) return;
  const near = [...new Set(front.flatMap((s) => ctx.adj.get(s.id) ?? []))].map((id) => ctx.systemById.get(id)!);
  const targets = near.flatMap((s) =>
    s.id === foe.capitalSystemId || s.isCapital ? [] : s.planets.filter((p) => p.colonyEmpireId === foe.id && !p.isHomeworld && p.populationBillions > 0).map((p) => ({ s, p }))
  );
  if (targets.length === 0) return;
  const { s, p } = targets.sort((a, b) => b.p.populationBillions - a.p.populationBillions || a.p.id.localeCompare(b.p.id))[0];
  const dead = killPeople(p, p.populationBillions, 'war');
  ruin(p);
  actions.syncSystem(s);
  actions.markBattle(s.id);
  addUnrest(foe, 8);
  addUnrest(emp, 4);
  for (const other of ctx.empires) {
    if (other === emp || !isNation(other)) continue;
    const key = pairKey(emp.id, other.id);
    if (ctx.contactedPairs.has(key)) ctx.warGrievances.set(key, Math.max(-55, (ctx.warGrievances.get(key) ?? 0) - (other === foe ? 30 : 14)));
  }
  const toll = deathToll(dead).replace(/^h/, 'H');
  pushEvent(ctx, year, 'catastrophe', `The Breaking of ${p.name}`, ctx.phrases.pick('shattered', [
    `${emp.name} turned a starbreaker on ${p.name}, a world of ${foe.name}. ${toll} people died in under an hour. No nation has sent ${emp.name} a birthday greeting since.`,
    `The commander who broke ${p.name} for ${emp.name} asked twice for the order to be repeated. ${toll} citizens of ${foe.name} were on the surface.`,
    `Where ${p.name} had been, there was a slow cloud of rock with lights still on in some of it. ${toll} people of ${foe.name} were dead, and every embassy of ${emp.name} was empty by the evening.`,
  ]), { systemId: s.id, empireId: emp.id, secondaryEmpireId: foe.id, quadrantId: s.quadrantId });
}

function ruin(p: Planet) {
  p.biome = 'Shattered';
  p.habitability = 0;
  p.hydrospherePct = 0;
  p.atmosphere = 'None';
  p.minerals = 10;
  p.colonyEmpireId = null;
  p.populationBillions = 0;
  p.biosphere = 'None';
  p.techAge = 'None';
  p.demographics = undefined;
  p.society = undefined;
  p.settledYear = undefined;
  p.faithId = null;
  p.placeNames = undefined;
}
