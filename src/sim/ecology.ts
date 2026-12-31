import type { Cause, Chemistry, Crop, Ecology, Empire, HistoryEvent, LifeKind, Planet, PlanetBiome, Species, StarSystem, Tongue, WarRecord } from '../types/galaxy';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import type { WorldEffects } from './features';
import { because, given, latest } from './motives';
import { biomeLabel, deathToll, plural } from './narrative';
import { killPeople } from './population';
import { hashString, PRNG } from './prng';
import { CLIMATES } from './species';
import { hasTech, techEffects } from './technology';
import { speak } from './tongue';
import { clamp, upper } from './util';
import { openWarsOf } from './warfare';
import { note, tell } from './worlds';

/** Plants and animals are named with everyday words, never with the name of a person. */
const wildName = (rng: PRNG, t: Tongue | undefined) => speak(rng, t, t?.culture ? 'place' : 'given').replace(/-\d+$/, '');

/**
 * Living worlds. Life arose separately on each of them, so what grows on one may feed, sicken, or
 * simply not notice people from another. Settlers bring their own crops, and with them the pests
 * and the blights; trade carries all three further.
 */

export const LIVING = new Set<PlanetBiome>(['Desert', 'Arid', 'Savanna', 'Ocean', 'Continental', 'Tropical', 'Arctic', 'Alpine', 'Tundra', 'Gaia']);

export const CHEMISTRY: Record<Chemistry, { label: string; note: string }> = {
  left: { label: 'Left-handed', note: 'Proteins built from left-handed amino acids' },
  right: { label: 'Right-handed', note: 'Proteins built from right-handed amino acids' },
  silicate: { label: 'Silicate', note: 'Cells with walls and scaffolds of silica' },
};

/** What the life of a world is built from. The same world always gets the same answer. */
export function chemistryOf(planetId: string): Chemistry {
  const roll = hashString(`${planetId}:chemistry`) % 100;
  return roll < 52 ? 'left' : roll < 90 ? 'right' : 'silicate';
}

const ancestorOf = (sp: Species, all: Species[]): Species => {
  let at = sp;
  for (let i = 0; at.parentSpeciesId && i < 12; i++) at = all.find((s) => s.id === at.parentSpeciesId) ?? { ...at, parentSpeciesId: undefined };
  return at;
};
/** What a people is built from, which is what their first world was; machines eat nothing. */
export function chemistryOfPeople(sp: Species | undefined, all: Species[]): Chemistry | null {
  if (!sp || sp.archetype === 'Machine') return null;
  return sp.archetype === 'Lithoid' ? 'silicate' : chemistryOf(ancestorOf(sp, all).homeworldPlanetId);
}
/** The life of a world, which on a homeworld is of the same kind as its people. */
export function chemistryHere(p: Planet, all: Species[]): Chemistry {
  const own = p.isHomeworld ? all.find((s) => s.homeworldPlanetId === p.id) : undefined;
  return chemistryOfPeople(own, all) ?? chemistryOf(p.id);
}
const sidesOf = (w: WarRecord) => [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds];
function mostOf(p: Planet): string | undefined {
  let most: string | undefined, share = -Infinity;
  for (const id in p.demographics) if (p.demographics[id] > share) { most = id; share = p.demographics[id]; }
  return most;
}

/** What is alive on a world that nobody has written about yet. */
export function wildEcology(p: Planet): Ecology {
  const life = p.biosphere === 'Microbial' || p.biosphere === 'Prebiotic' ? 1
    : p.biosphere === 'Complex' || p.biosphere === 'Sapient' || p.biosphere === 'PreFTL' || p.isHomeworld ? 2
    // Settled long before anyone kept notes on what grew there first
    : p.biosphere === 'Spacefaring' || p.biosphere === 'Extinct' ? (hashString(`${p.id}:life`) % 10 < 4 ? 2 : 0) : 0;
  return { life, health: life ? 100 : 0, fx: {} };
}
export function layEcologies(systems: StarSystem[]) {
  for (const s of systems) for (const p of s.planets) if (!p.ecology && LIVING.has(p.biome)) p.ecology = wildEcology(p);
}

// ---------------------------------------------------------------- crops

const PLANTS = {
  dry: ['millet', 'beans', 'dates', 'sorghum', 'gourds'], wet: ['rice', 'wheat', 'yams', 'breadfruit', 'maize'], cold: ['rye', 'barley', 'turnips', 'buckwheat', 'moss'], silicate: ['brine', 'slate-lichen', 'salts'],
};

/** The plant a people fed itself with before it ever left home, first written down when needed. */
function stapleOf(ctx: HistoryContext, sp: Species | undefined, year: number): Crop | undefined {
  if (!sp || sp.archetype === 'Machine') return undefined;
  const root = ancestorOf(sp, ctx.species);
  const known = ctx.crops.find((c) => c.speciesId === root.id);
  if (known) return known;
  const rng = new PRNG(`${root.homeworldPlanetId}:staple`);
  const home = ctx.systemById.get(root.homeSystemId)?.planets.find((p) => p.id === root.homeworldPlanetId);
  const climate = CLIMATES[root.climate ?? home?.biome ?? 'Continental'] ?? 'wet';
  const chemistry = chemistryOfPeople(root, ctx.species)!;
  const crop: Crop = {
    id: `crop-${ctx.crops.length}`, speciesId: root.id, planetId: root.homeworldPlanetId, climate, chemistry, since: year,
    name: `${wildName(rng, root.tongue)} ${rng.pick(chemistry === 'silicate' ? PLANTS.silicate : PLANTS[climate])}`,
  };
  ctx.crops.push(crop);
  return crop;
}

/** How well a crop does in a climate, as a share of the harvest. */
const FIT = 0.05, MISFIT = -0.06;
const fitOf = (c: Crop, biome: PlanetBiome, emp?: Empire) => (CLIMATES[biome] === c.climate || biome === 'Gaia' ? FIT : emp && hasTech(emp, 'geneTailoring') ? MISFIT / 2 : MISFIT);
export const isBlighted = (c: Crop | undefined, year: number) => !!c?.blight && c.blight.until > year;

// ---------------------------------------------------------------- one generation

const PESTS = ['creepers', 'beetles', 'molds', 'jellies', 'hoppers', 'thistles', 'mites', 'eels', 'rats', 'slugs'];
const AILMENTS = ['Cough', 'Shakes', 'Sweats', 'Sleep', 'Grey Lung', 'Palsy', 'Flux'];

/** Decides whether something can be taken up, and what the land yields after all that has happened to it. */
function settleBooks(ctx: HistoryContext, p: Planet, emp: Empire | undefined, year: number) {
  const e = p.ecology!;
  const people = ctx.species.find((s) => s.id === mostOf(p));
  const chem = chemistryOfPeople(people, ctx.species);
  const crop = ctx.crops.find((c) => c.id === e.crop);
  let food = 0;
  if (chem) {
    const edible = chemistryHere(p, ctx.species) === chem;
    food += e.life === 2 ? (edible ? 0.07 * (e.health / 100) : -0.06) : e.life === 1 ? 0 : -0.03;
    if (crop) food += isBlighted(crop, year) ? -0.28 : fitOf(crop, p.biome, emp);
  }
  food -= (e.invaders?.length ?? 0) * 0.04;
  if (e.life === 2 && e.health < 50) food -= (50 - e.health) * 0.003;
  const fx: Partial<WorldEffects> = {};
  if (Math.abs(food) >= 0.005) fx.food = Math.round(food * 1000) / 1000;
  if (e.life === 2 && chem && chemistryHere(p, ctx.species) !== chem) fx.research = 0.1;
  if (e.fallen !== undefined) fx.calm = -0.2;
  e.fx = fx;
}

function stepWorld(ctx: HistoryContext, rng: PRNG, p: Planet, emp: Empire, year: number) {
  const people = ctx.species.find((s) => s.id === mostOf(p)) ?? ctx.species.find((s) => s.id === emp.speciesId);
  const chem = chemistryOfPeople(people, ctx.species);
  const e: Ecology = (p.ecology = { ...p.ecology! });
  if (!e.crop || (chem && ctx.crops.find((c) => c.id === e.crop)?.chemistry !== chem)) e.crop = stapleOf(ctx, people, year)?.id;
  const settled = year - (p.settledYear ?? emp.foundedYear);
  const here = chemistryHere(p, ctx.species);

  // What can feed people can also live in them
  if (e.life === 2 && !p.isHomeworld && !e.fever && chem === here && settled <= 400 && p.populationBillions > 0.3 && rng.chance(0.09)) {
    const name = `the ${p.name} ${rng.pick(AILMENTS)}`;
    const dead = killPeople(p, p.populationBillions * rng.range(0.08, 0.32) * (1 - techEffects(emp).medicine), 'hardship');
    e.fever = { name, year };
    note(p, year, `${upper(name)}, a germ native to the planet, killed ${deathToll(dead)} settlers.`);
    if (dead > 0.15) {
      tell(ctx, year, p, upper(name), new RegExp(` (${AILMENTS.join('|')})$`), 250, ctx.phrases.pick('native-fever', [
        `Settlers on ${p.name} had eaten its fruit and drunk its water for years before one of its germs learned to live in them. ${upper(name)} killed ${deathToll(dead)} people of ${emp.name} before the survivors' children proved immune.`,
        `The first cases came from farms at the edge of the wild. ${emp.name} sealed off ${p.name} for a decade, and ${deathToll(dead)} people died of ${name} behind the cordon.`,
        `Doctors on ${p.name} traced ${name} to spores that the local herds carried without harm. It had killed ${deathToll(dead)} people by the time ${emp.name} had a vaccine.`,
      ]), emp, reasons(
        { text: `Life on ${p.name} is close enough to ${people?.name ?? 'its settlers'} to infect them` },
        given('Settlers living beside it', latest(ctx, year, 450, (x) => x.category === 'colonization' && x.systemId === p.systemId && x.empireId === emp.id)),
      ));
    }
  }

  // Health follows how the land is used, and lags behind it
  if (e.life > 0) {
    const kept = p.character?.life?.state;
    const trade = p.specialty;
    const strainOf = clamp((p.populationBillions / p.size) * 17, 0, 40) + (p.climate?.warming ?? 0) * 3.2 + (e.invaders?.length ?? 0) * 11
      + (trade && ['forge', 'factory', 'mining', 'hive', 'agri'].includes(trade.kind) ? trade.depth * 5 : 0) + (kept === 'extinct' ? 9 : 0);
    const care = (trade?.kind === 'garden' ? 26 : 0) + (kept === 'protected' ? 9 : 0) + (p.climate?.care !== undefined ? 6 : 0) + (hasTech(emp, 'worldShaping') ? 8 : 0);
    e.health = Math.round(clamp(e.health + (clamp(100 - strainOf + care, 5, 100) - e.health) * 0.2 + rng.range(-3, 3), 3, 100));
    if (e.life === 2 && e.health < 34 && e.fallen === undefined) {
      e.fallen = year;
      const life = p.character?.life;
      const lost = life && (life.state === 'wild' || life.state === 'protected') && rng.chance(0.5) ? life : undefined;
      if (lost) p.character!.life = { ...lost, state: 'extinct', year };
      p.habitability = Math.max(30, p.habitability - 5);
      note(p, year, `Its web of life came apart.${lost ? ` The ${lost.name} died out.` : ''}`);
      tell(ctx, year, p, `The Silence of ${p.name}`, /^The Silence of /, 300, ctx.phrases.pick('collapse', [
        `Pollinators failed first on ${p.name}, then the plants that needed them, then everything that ate the plants. ${emp.name} now pollinates its fields there by machine.`,
        `An ecological survey of ${p.name} confirmed that four in five native species had disappeared over a generation, unnoticed while agricultural monitoring focused solely on crop yields in ${emp.name}.`,
        `Rivers on ${p.name} ran brown for ten years after the last forests went. Fisheries closed, topsoil blew out to sea, and ${emp.name} began to ship in food.`,
      ]) + (lost ? ` The ${lost.name} were among the last to go.` : ''), emp, reasons(
        (p.climate?.warming ?? 0) >= 2 && given(`${Math.round(p.climate!.warming)}°C of warming`, latest(ctx, year, 900, (x) => x.systemId === p.systemId && /^The Warming of|(Forge|Factory) World$/.test(x.title))),
        !!e.invaders?.length && given(`${upper(e.invaders[0].name)} from another world`, latest(ctx, year, 900, (x) => x.systemId === p.systemId && x.title.includes(`Reach ${p.name}`))),
        p.populationBillions > 12 && { text: `${Math.round(p.populationBillions)} billion people on one planet` },
        !!trade && { text: `${year - trade.since} years of work with no thought for the land` },
        kept === 'extinct' && { text: `The loss of the ${p.character!.life!.name}` },
      ));
    } else if (e.fallen !== undefined && e.health > 58) {
      note(p, year, `Life had returned to the land, ${plural(year - e.fallen, 'year')} after its collapse.`);
      e.fallen = undefined;
    }
  }

  // Pests are beaten in the end, or become part of the place
  const beaten = e.invaders?.find((x) => year - x.since > 150 && rng.chance(0.14));
  if (beaten) {
    e.invaders = e.invaders!.filter((x) => x !== beaten);
    if (!e.invaders.length) e.invaders = undefined;
    note(p, year, `${upper(beaten.name)} were no longer counted as a pest.`);
  }
}

/** Seeds and stowaways that travel with the convoys. */
function carry(ctx: HistoryContext, rng: PRNG, from: Planet, to: Planet, emp: Empire, year: number) {
  const crop = ctx.crops.find((c) => c.id === from.ecology!.crop);
  const old = ctx.crops.find((c) => c.id === to.ecology!.crop);
  if (crop && old && crop !== old && crop.chemistry === old.chemistry && !isBlighted(crop, year)) {
    const gain = fitOf(crop, to.biome, emp) - (isBlighted(old, year) ? -0.28 : fitOf(old, to.biome, emp));
    if (gain > 0.02 && rng.chance(isBlighted(old, year) ? 0.35 : 0.1)) {
      to.ecology = { ...to.ecology!, crop: crop.id };
      note(to, year, `Farmers gave up ${old.name} for ${crop.name}.`);
      const abroad = ctx.species.find((s) => s.id === emp.speciesId);
      if (!crop.spread && abroad && ancestorOf(abroad, ctx.species).id !== crop.speciesId) {
        crop.spread = year;
        const home = ctx.species.find((s) => s.id === crop.speciesId);
        tell(ctx, year, to, `${crop.name} Reaches ${emp.name}`, /^\S+ \S+ Reaches /, 100, ctx.phrases.pick('crop', [
          `The ${home?.name ?? 'strangers'} had lived on ${crop.name} since before they could write. Traders brought seed to ${to.name}, and within thirty years ${emp.name} grew more of it than they did.`,
          `Farmers on ${to.name} planted ${crop.name} from the ${home?.name ?? 'strangers'} as a curiosity. It outgrew ${old.name} in the first dry year, and ${emp.name} stopped subsidizing the old seed.`,
        ]), emp, [{ text: `Convoys from ${from.name}` }, isBlighted(old, year) ? { text: `The blight on ${old.name}`, event: old.blight!.event } : { text: `A climate that suited it better than ${old.name}` }]);
      }
    }
  }
  const [a, b] = [from.ecology!, to.ecology!];
  if (a.life === 2 && b.life === 2 && (b.invaders?.length ?? 0) < 2 && chemistryHere(from, ctx.species) === chemistryHere(to, ctx.species) && rng.chance(0.022)) {
    const name = `${from.name} ${PESTS[hashString(`${from.id}:pest`) % PESTS.length]}`;
    if (b.invaders?.some((x) => x.name === name) || to.character?.annals.some((x) => x.text.startsWith(`${upper(name)} arrived`))) return;
    to.ecology = { ...b, invaders: [...(b.invaders ?? []), { name, from: from.id, since: year }] };
    note(to, year, `${upper(name)} arrived in a cargo hold and spread.`);
    tell(ctx, year, to, `${upper(name)} Reach ${to.name}`, / Reach \S/, 220, ctx.phrases.pick('invader', [
      `Native ecosystems on ${to.name} had no defenses against ${name}. Within a decade the species spread across the main continent, causing severe agricultural losses across ${emp.name}.`,
      `Dock inspectors on ${to.name} found the first ${name} under a cargo floor. By then ${emp.name} had them in every river on the planet.`,
      `At home, ${name} are kept in check by what eats them. ${to.name} has nothing that does, and ${emp.name} now pays a bounty by weight.`,
    ]), emp, reasons({ text: `Convoys from ${from.name}` }, { text: 'Life close enough in kind to feed on' }));
  }
}

/** A crop grown everywhere is one disease away from being grown nowhere. */
function stepBlights(ctx: HistoryContext, rng: PRNG, worlds: Planet[], year: number) {
  for (const crop of ctx.crops) {
    const fields = worlds.filter((p) => p.ecology!.crop === crop.id);
    if (isBlighted(crop, year)) {
      for (const p of fields) {
        const emp = ctx.empireById.get(p.colonyEmpireId!);
        if (emp && isNation(emp)) addUnrest(emp, Math.min(1.5, 7 / Math.max(5, ctx.empireSystems.get(emp.id)?.size ?? 5)), `The blight on ${crop.name}`, crop.blight!.event);
      }
      continue;
    }
    if (fields.length < 10 || (crop.blight && year - crop.blight.until < 350) || !rng.chance(Math.min(0.05, (fields.length - 6) * 0.0011))) continue;
    const at = fields.sort((a, b) => b.populationBillions - a.populationBillions || a.id.localeCompare(b.id))[Math.floor(rng.next() ** 2 * fields.length)];
    const holders = new Set(fields.map((p) => p.colonyEmpireId));
    const id = pushEvent(ctx, year, 'catastrophe', `Blight on ${crop.name}`, ctx.phrases.pick('blight', [
      `A rust that turned ${crop.name} black in the ear appeared on ${at.name}. Every field of it descended from the same few strains, and ${plural(fields.length, 'world')} lost most of a harvest within three years.`,
      `${upper(plural(fields.length, 'world'))} in ${plural(holders.size, 'nation')} lived on ${crop.name}. When its roots began to rot on ${at.name}, seed ships had already carried the cause to most of the others.`,
      `Agronomists had warned for a century that ${crop.name} was too much of one thing. The blight that began on ${at.name} proved them right on ${plural(fields.length, 'world')}.`,
    ]), {
      systemId: at.systemId, empireId: at.colonyEmpireId ?? undefined, quadrantId: ctx.systemById.get(at.systemId)?.quadrantId,
      causes: reasons({ text: `${plural(fields.length, 'world')} growing one crop from the same seed` }, because(latest(ctx, year, 3000, (x) => x.title.startsWith(`${crop.name} Reaches `)), 'Its spread between nations'), { text: 'Uninspected bulk seed shipments' }),
    });
    crop.blight = { since: year, until: year + rng.pick([25, 50, 50, 75]), event: id };
    for (const p of fields) note(p, year, `Blight destroyed the ${crop.name}.`);
  }
}

export function stepEcology(ctx: HistoryContext, year: number) {
  const rng = new PRNG(`${ctx.config.seed}:nature:${year}`);
  const worlds: Planet[] = [];
  const main = new Map<string, Planet>();
  for (const s of ctx.systems) {
    for (const p of s.planets) {
      // Built over, burned, or broken
      if (p.ecology && !LIVING.has(p.biome)) p.ecology = undefined;
      if (!p.ecology) {
        // Reshaped worlds are planted with whatever their makers brought
        if (!LIVING.has(p.biome) || p.populationBillions <= 0) continue;
        p.ecology = { life: 0, health: 0, fx: {} };
      }
      const emp = p.colonyEmpireId ? ctx.empireById.get(p.colonyEmpireId) : undefined;
      if (!emp || !isNation(emp) || p.populationBillions <= 0) {
        // Left alone, the land heals
        if (p.populationBillions <= 0 && (p.ecology.crop || p.ecology.health < 100) && p.ecology.life > 0) p.ecology = { ...p.ecology, crop: undefined, health: Math.min(100, p.ecology.health + 4), fallen: p.ecology.health > 58 ? undefined : p.ecology.fallen, fx: {} };
        continue;
      }
      stepWorld(ctx, rng, p, emp, year);
      worlds.push(p);
      if (p.populationBillions > (main.get(s.id)?.populationBillions ?? 0)) main.set(s.id, p);
    }
  }
  const call = (from: Planet | undefined, to: Planet | undefined) => {
    const emp = to && ctx.empireById.get(to.colonyEmpireId!);
    if (!from || !emp || from === to) return;
    // Nobody ships seed across a front
    if (from.colonyEmpireId !== emp.id && openWarsOf(ctx, emp.id).some((w) => sidesOf(w).includes(from.colonyEmpireId!))) return;
    carry(ctx, rng, from, to!, emp, year);
  };
  for (const r of ctx.latestTradeRoutes) call(main.get(r.fromSystemId), main.get(r.toSystemId));
  // Besides the great convoys, small ships wander a few stops from home
  for (const [id, p] of main) {
    let at = id;
    for (let i = rng.int(1, 4); i > 0; i--) {
      const next = (ctx.adj.get(at) ?? []).filter((n) => ctx.systemById.get(n)?.empireId);
      if (!next.length) break;
      at = rng.pick(next);
    }
    call(p, main.get(at));
  }
  // People who move bring the seeds they grew up on, and whatever lives on them
  for (const c of ctx.communities) {
    if (c.until !== undefined || year - c.since > 25) continue;
    call(main.get(ctx.empireById.get(c.from)?.capitalSystemId ?? ''), main.get(c.systemId));
  }
  stepBlights(ctx, rng, worlds, year);
  for (const p of worlds) settleBooks(ctx, p, ctx.empireById.get(p.colonyEmpireId!), year);
}

/** The blight behind an empty granary, if there is one. */
export function blightOn(ctx: HistoryContext, planetName: string, systemId: string, year: number): Cause | undefined {
  const crop = ctx.crops.find((c) => c.id === ctx.systemById.get(systemId)?.planets.find((p) => p.name === planetName)?.ecology?.crop);
  return isBlighted(crop, year) ? { text: `The blight on ${crop!.name}`, event: crop!.blight!.event } : undefined;
}
/** A germ that crossed over from the wild near where a plague began. */
export function wildGerm(ctx: HistoryContext, s: StarSystem, year: number): Cause | undefined {
  const fever = s.planets.map((p) => p.ecology?.fever).find((f) => f && year - f.year <= 600);
  const event: HistoryEvent | undefined = fever && ctx.events.find((e) => e.category === 'worlds' && e.title === upper(fever.name));
  return fever && given(`A descendant of ${fever.name}, which had crossed over from the wild`, event);
}

// ---------------------------------------------------------------- food webs

export interface WebRow { role: 'Growers' | 'Grazers' | 'Hunters' | 'Breakers'; name: string; what: string }

type Kind = 'dry' | 'wet' | 'cold' | 'sea';
const WEB: Record<WebRow['role'], Record<Kind, string[]>> = {
  Growers: {
    dry: ['scrub that stores water in its roots', 'grass that folds shut at noon', 'glassy cactus that drinks the dew', 'thorn trees that share one root'],
    wet: ['broad trees that close over whole valleys', 'reeds taller than houses', 'vines that climb each other', 'fern forests that flood every spring'],
    cold: ['black moss that melts the snow above it', 'needle trees that bend but never break', 'lichen a hand deep', 'algae that grow under river ice'],
    sea: ['kelp that reaches up from a kilometer down', 'rafts of floating leaves', 'coral that eats light', 'plankton blooms seen from orbit'],
  },
  Grazers: {
    dry: ['long-legged runners that follow the rain', 'burrowers that come up at dusk', 'armored browsers', 'flocks that strip a hillside in a day'],
    wet: ['slow giants that keep the clearings open', 'climbing leaf-eaters', 'wading herds', 'six-winged nectar drinkers'],
    cold: ['woolly herds that dig through snow', 'fat swimmers that graze on ice algae', 'burrowers that hibernate through the long winter', 'scrapers that live on lichen'],
    sea: ['shoals that move like weather', 'drifting filter feeders', 'shelled bottom grazers', 'gliders that crop the kelp'],
  },
  Hunters: {
    dry: ['pack hunters that run by night', 'ambushers that lie under the sand', 'soaring scavengers', 'venomous stalkers'],
    wet: ['tree-top hunters', 'river ambushers', 'packs that drive their prey into water', 'webs shared by thousands'],
    cold: ['white stalkers that hunt alone', 'packs that follow the herds', 'divers that hunt under the ice', 'patient things that look like boulders'],
    sea: ['hunters that call to one another across an ocean', 'trailing stingers', 'fast swimmers that never sleep', 'many-armed ambushers'],
  },
  Breakers: {
    dry: ['beetles that bury everything', 'fungus that waits years for rain', 'dust mites'], wet: ['fungus that glows on fallen wood', 'worms by the billion', 'slime that moves'],
    cold: ['slow bacteria under the frost', 'carrion flies of the short summer', 'pale mushrooms'], sea: ['crabs of the deep floor', 'mats of bacteria', 'worms in the silt'],
  },
};
const ROLE_OF: Record<LifeKind, WebRow['role']> = { herds: 'Grazers', predators: 'Hunters', forest: 'Growers', leviathans: 'Hunters', swarms: 'Breakers', flyers: 'Grazers', burrowers: 'Breakers', mimics: 'Hunters', icebeasts: 'Grazers' };

/** Who eats whom. It follows from the world itself, so nothing is stored. */
export function foodWeb(p: Planet): WebRow[] {
  const e = p.ecology ?? (LIVING.has(p.biome) ? wildEcology(p) : undefined);
  if (!e?.life) return [];
  const rng = new PRNG(`${p.id}:web`);
  if (e.life === 1) return [{ role: 'Growers', name: `${p.tongue?.culture ? wildName(rng, p.tongue) : speak(rng, p.tongue, 'given')} mats`, what: 'microbes that color the shallows; nothing larger has evolved' }];
  const kind: Kind = p.hydrospherePct > 82 ? 'sea' : CLIMATES[p.biome] ?? 'wet';
  return (['Growers', 'Grazers', 'Hunters', 'Breakers'] as const).map((role) => {
    const [name, what] = [wildName(rng, p.tongue), rng.pick(WEB[role][kind])];
    const life = p.character?.life;
    return life && ROLE_OF[life.kind] === role ? { role, name: upper(life.name), what: life.state === 'extinct' ? `gone since Year ${life.year}` : 'on which much of the rest depends' } : { role, name, what };
  });
}

export const healthWord = (e: Ecology) => (e.fallen !== undefined ? 'Collapsed' : e.health >= 85 ? 'Untouched' : e.health >= 65 ? 'Healthy' : e.health >= 45 ? 'Strained' : 'Failing');

/** What the life of a world means for the people who live on it. */
export function kinshipText(p: Planet, species: Species[]): string {
  const e = p.ecology;
  if (!e) return '';
  if (!e.life) return `Nothing lived on this ${biomeLabel(p.biome).toLowerCase()} world before settlers brought it.`;
  const chem = chemistryHere(p, species);
  const people = species.find((s) => s.id === mostOf(p));
  const own = chemistryOfPeople(people, species);
  if (!people || !own) return `${CHEMISTRY[chem].note}.`;
  if (p.isHomeworld && people.homeworldPlanetId === p.id) return `${CHEMISTRY[chem].note}, as in the ${people.name} themselves.`;
  return own === chem ? `${CHEMISTRY[chem].note}. The ${people.name} can eat what grows here, and its germs can live in them.` : `${CHEMISTRY[chem].note}. Nothing here can feed the ${people.name}, or infect them.`;
}
