import { strike } from './cities';
import type {
  Cause, Empire, LifeState, LocalPower, LocalPowerKind, MoonUse, MysteryKind, PhenomenonKind, Planet, SpecialtyKind,
  SpectralClass, StarSystem, WorldCharacter, WorldFeatureId,
} from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import {
  clash, FEATURE_IDS, FEATURE_OF_LABEL, FEATURES, LIFE, LIFE_KINDS, MOON_FEATURES, MOON_USE_KINDS, MOON_USES,
  MYSTERIES, MYSTERY_KINDS, PHENOMENA, PHENOMENON_KINDS, POWER_KINDS, POWERS, quietWorld, worldEffects,
} from './features';
import { layMotions, lockRadius, strain } from './astronomy';
import { warmthFactor, whyStruck } from './climate';
import { reasons } from './causes';
import { given, latest, whyPower } from './motives';
import { biomeLabel, deathToll, plural, shortNationName, withArticle } from './narrative';
import { outOfPower, presentAt } from './dynasties';
import { killPeople, movePeople, societyOf, worldsOf } from './population';
import { hashString, PRNG } from './prng';
import { speak } from './tongue';
import { SPECIALTIES, specialtyName, specialtyOutput } from './specialties';
import { toldLately } from './technology';
import { clamp, upper } from './util';

/**
 * The character of single worlds and how it changes: features and wildlife that were always there,
 * phenomena that come and go, local powers that rise and fall, mysteries that are slowly solved,
 * moons that find a use, and the reputation a world earns from all of it.
 */

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** A name that can follow a preposition: "The Quiet Hand" to "the Quiet Hand". */
const inText = (name: string) => name.replace(/^The /, 'the ');
/** A plain name, without the second words that suit regions of space. */
const shortName = (rng: PRNG, p?: Planet) => speak(rng, p?.tongue, 'family');

// ---------------------------------------------------------------- how a world begins

/** Decides what a world is like before anyone lives there. The same world always gets the same answer. */
export function rollCharacter(p: Planet, seed: string, star: SpectralClass = 'G'): WorldCharacter {
  const near = p.orbitRadiusAU < lockRadius(star);
  const rng = new PRNG(`${seed}:world:${p.id}`);
  const features: WorldFeatureId[] = [];
  const known = p.anomaly ? FEATURE_OF_LABEL[p.anomaly] : undefined;
  if (known && FEATURES[known].on.includes(p.biome) && (known !== 'tidalLock' || near)) features.push(known);
  // Dead rocks are mostly just that
  const many = rng.pickWeighted((p.habitability > 0 ? [16, 40, 30, 14] : [50, 38, 12, 0]).map((weight, value) => ({ value, weight })));
  while (features.length < many) {
    // Only a close star can stop a world from turning, and there it often has
    const open = FEATURE_IDS.filter((id) => FEATURES[id].on.includes(p.biome) && !features.some((x) => clash(x, id)) && (id !== 'tidalLock' || near));
    if (!open.length) break;
    features.push(rng.pickWeighted(open.map((value) => ({ value, weight: FEATURES[value].weight * (value === 'tidalLock' ? 14 : 1) }))));
  }
  const c: WorldCharacter = { features, annals: [] };
  if (p.anomaly?.startsWith('Sealed vault of the ')) c.mystery = { kind: 'vault', step: 0 };
  else if (p.biome !== 'GasGiant' && p.biome !== 'IceGiant' && rng.chance(0.045)) c.mystery = { kind: rng.pick(MYSTERY_KINDS.filter((k) => k !== 'vault' && (k !== 'door' || p.hydrospherePct > 25))), step: 0 };
  const alive = p.biosphere === 'Complex' || p.biosphere === 'Sapient' || p.biosphere === 'PreFTL' || p.biosphere === 'Spacefaring' || (p.biome === 'GasGiant' && rng.chance(0.12));
  if (alive && rng.chance(0.55)) {
    const kinds = LIFE_KINDS.filter((k) => LIFE[k].on.includes(p.biome));
    if (kinds.length) {
      const kind = rng.pickWeighted(kinds.map((value) => ({ value, weight: LIFE[value].weight })));
      c.life = { kind, name: `${shortName(rng)} ${LIFE[kind].noun}`, state: 'wild' };
    }
  }
  return c;
}

/** Gives a character to every world that has none, and small wonders to some moons. */
export function layWorlds(systems: StarSystem[], seed: string) {
  for (const s of systems) for (const p of s.planets) {
    if (!p.character) {
      p.character = rollCharacter(p, seed, s.spectralClass);
      // The old label has become a feature, unless the user wrote it
      if (p.anomaly && FEATURE_OF_LABEL[p.anomaly]) p.anomaly = undefined;
      p.character.owner = p.colonyEmpireId;
      if (p.settledYear !== undefined && p.colonyEmpireId) p.character.annals.push({ year: p.settledYear, text: 'Settled by people from other stars.' });
      const rng = new PRNG(`${seed}:moons:${p.id}`);
      for (const m of p.moons) if (!m.feature && rng.chance(0.24)) m.feature = rng.pick(MOON_FEATURES);
    }
  }
  layMotions(systems);
}

/** The character of a world with everything that people did to it taken away. */
export const wildCharacter = (c: WorldCharacter): WorldCharacter => ({
  features: c.features, annals: [],
  ...(c.mystery && { mystery: { kind: c.mystery.kind, step: 0 } }),
  ...(c.life && { life: { kind: c.life.kind, name: c.life.name, state: 'wild' as const } }),
});

/** Features that a world keeps when it becomes another kind of world. */
export const featuresFor = (c: WorldCharacter, biome: Planet['biome']): WorldCharacter => ({ ...c, features: c.features.filter((id) => FEATURES[id].on.includes(biome)) });

// ---------------------------------------------------------------- telling

const KEPT = 18;
export function note(p: Planet, year: number, text: string) {
  const c = p.character!;
  c.annals = [...c.annals, { year, text }];
  // The founding is always remembered; after that, the oldest is forgotten first
  if (c.annals.length > KEPT) c.annals = [c.annals[0], ...c.annals.slice(2)];
}

/** Old feuds flare up again and again, and only some of it is worth writing down. */
const quietFor = (p: Planet, like: RegExp, year: number, gap: number) => !p.character!.annals.some((a) => year - a.year < gap && like.test(a.text));

/** Puts a local matter in the Chronicle, unless something like it was told not long ago. */
export function tell(ctx: HistoryContext, year: number, p: Planet, title: string, like: RegExp, gap: number, text: string, emp?: Empire, causes?: Cause[]): boolean {
  let now = 0;
  for (let i = ctx.events.length - 1; i >= 0 && ctx.events[i].year > year - 50; i--) if (ctx.events[i].category === 'worlds') now++;
  if (now >= 3 || toldLately(ctx, like, year, gap)) return false;
  pushEvent(ctx, year, 'worlds', title, text, { systemId: p.systemId, empireId: emp?.id, quadrantId: ctx.systemById.get(p.systemId)?.quadrantId, causes });
  return true;
}

// ---------------------------------------------------------------- one generation

/** Drops what a world loses when it is remade, broken, or built over. */
export function fitWorlds(systems: StarSystem[], year: number) {
  for (const s of systems) for (const p of s.planets) {
    const c = p.character;
    if (!c || c.biome === p.biome) continue;
    for (const id of c.biome ? c.features.filter((x) => !FEATURES[x].on.includes(p.biome)) : []) note(p, year, `${upper(FEATURES[id].name)} did not survive as it became ${withArticle(biomeLabel(p.biome).toLowerCase())} world.`);
    if (c.biome) c.features = featuresFor(c, p.biome).features;
    c.biome = p.biome;
  }
}

export function stepWorlds(ctx: HistoryContext, actions: EpochActions, year: number) {
  fitWorlds(ctx.systems, year);
  for (const emp of ctx.empires) if (isNation(emp)) emp.landmarks = { research: 0, calm: 0, care: 0, rule: 0 };
  for (const sys of ctx.systems) {
    for (const p of sys.planets) {
      const c = p.character;
      if (!c) continue;
      const emp = p.colonyEmpireId ? ctx.empireById.get(p.colonyEmpireId) : undefined;
      const nation = emp && isNation(emp) ? emp : undefined;
      changeHands(ctx, p, emp, year);
      stepPhenomenon(ctx, p, nation, year);
      if (nation && p.populationBillions > 0 && nation.authority !== 'Gestalt') stepPowers(ctx, p, nation, year);
      else if (p.populationBillions <= 0 && c.powers) c.powers = undefined;
      const holder = nation ?? (sys.empireId ? ctx.empireById.get(sys.empireId) : undefined);
      if (holder && isNation(holder)) {
        stepMystery(ctx, p, holder, year);
        stepMoons(ctx, p, holder, year);
        const fx = p.populationBillions > 0 ? worldEffects(p) : quietWorld(p).effects;
        holder.landmarks!.research += fx.research;
        // A troubled village is not a troubled nation
        holder.landmarks!.calm += fx.calm * Math.min(1, p.populationBillions / 6);
        const craft = nation && specialtyOutput(p);
        if (craft) {
          holder.landmarks!.care! += craft.care;
          holder.landmarks!.rule! += craft.rule;
        }
      }
      if (nation && p.populationBillions > 0.5) stepLife(ctx, p, nation, year);
    }
  }
  for (const emp of ctx.empires) {
    if (!isNation(emp) || !emp.landmarks) continue;
    const worlds = worldsOf(ctx, emp);
    const n = Math.max(3, worlds.length);
    // What matters is how remarkable a nation's worlds are next to everyone else's, not how many it has
    emp.landmarks = {
      research: Math.round(clamp((emp.landmarks.research / n - 0.9) * 0.05, -0.04, 0.06) * 1000) / 1000,
      calm: Math.round(clamp((emp.landmarks.calm / n) * 4.5, -3, 2) * 10) / 10,
      care: Math.round(Math.min(0.08, emp.landmarks.care!) * 1000) / 1000,
      rule: Math.round(Math.min(0.08, emp.landmarks.rule!) * 1000) / 1000,
    };
    if (emp.authority !== 'Gestalt') addUnrest(emp, -emp.landmarks.calm);
    nameWorlds(ctx, emp, worlds, year);
  }
}

function changeHands(ctx: HistoryContext, p: Planet, emp: Empire | undefined, year: number) {
  const c = p.character!;
  const now = emp?.id ?? null;
  const before = c.owner ?? null;
  if (before === now) return;
  const old = before ? ctx.empireById.get(before) : undefined;
  c.owner = now;
  if (!emp) {
    if (old) note(p, year, `${old.name} lost it, and the towns emptied.`);
    c.powers = undefined;
    return;
  }
  if (!old) {
    note(p, year, p.isHomeworld ? `Its people reached the stars and founded ${emp.name}.` : c.annals.length ? `Settled again, this time by ${emp.name}.` : `Settled by ${emp.name}.`);
    return;
  }
  c.taken = (c.taken ?? 0) + 1;
  note(p, year, emp.crisisId ? `Overrun by ${inText(emp.name)}.` : old.crisisId ? `Freed from ${inText(old.name)} by ${emp.name}.` : `Passed from ${old.name} to ${emp.name}.`);
}

// ---------------------------------------------------------------- phenomena

function beginPhenomenon(ctx: HistoryContext, p: Planet, kind: PhenomenonKind, year: number) {
  const def = PHENOMENA[kind];
  const c = p.character!;
  c.phenomenon = { kind, since: year, until: year + Math.round(ctx.worldRng.range(...def.years) / 25) * 25, dead: 0 };
  c.struck = { ...c.struck, [kind]: (c.struck?.[kind] ?? 0) + 1 };
}

function stepPhenomenon(ctx: HistoryContext, p: Planet, emp: Empire | undefined, year: number) {
  const rng = ctx.worldRng;
  const c = p.character!;
  const people = p.populationBillions;
  const word = (s: string) => upper(s.replace(/#/g, p.name).replace(/@/g, emp ? emp.name : 'the people there'));
  if (!c.phenomenon) {
    if (people <= 0 || (emp === undefined && p.colonyEmpireId) || !rng.chance(0.0075 * (1 + (p.climate?.warming ?? 0) * 0.12))) return;
    const kinds = PHENOMENON_KINDS.filter((k) => !PHENOMENA[k].special && PHENOMENA[k].on.includes(p.biome) && !(k === 'greatFlood' && p.hydrospherePct > 84));
    if (!kinds.length) return;
    // A place that was struck once is likely to be struck the same way again
    const { ice, quake } = strain(p);
    const kind = rng.pickWeighted(kinds.map((value) => ({ value, weight: PHENOMENA[value].weight * (c.struck?.[value] ? 2.2 : 1) * warmthFactor(p, value) * (value === 'iceAge' ? ice : value === 'quakes' || value === 'supervolcano' ? quake : 1) })));
    beginPhenomenon(ctx, p, kind, year);
    const def = PHENOMENA[kind];
    note(p, year, `${def.name}. ${def.what}`);
    if (people >= 7 || def.weight < 0.5) {
      tell(ctx, year, p, `${def.name} on ${p.name}`, new RegExp(`^${def.name} on `), 700, `${word(ctx.phrases.pick(`ph-${kind}`, def.begin))} ${def.what}`, emp, whyStruck(ctx, p, kind, year));
    }
    return;
  }

  const { kind, since, until } = c.phenomenon;
  const def = PHENOMENA[kind];
  if (def.deadly && people > 0.3) {
    const care = 1 - (emp?.techLevel ? Math.min(0.55, emp.techLevel * 0.012) : 0);
    let dead = killPeople(p, people * def.deadly * rng.range(0.35, 1) * care, 'hardship');
    if (def.deadly >= 0.06) strike(ctx, p, year, 'struck', 0.4, { what: def.name });
    // Whoever can leave does
    const haven = emp && worldsOf(ctx, emp).filter((w) => w !== p && !w.character?.phenomenon).sort((a, b) => b.habitability - a.habitability)[0];
    if (haven && def.deadly >= 0.08) movePeople(p, haven, p.populationBillions * rng.range(0.03, 0.12));
    dead += c.phenomenon.dead;
    c.phenomenon = { ...c.phenomenon, dead };
  }
  if (year < until) return;
  const { dead } = c.phenomenon;
  c.phenomenon = undefined;
  if (def.scar) c.scars = [...(c.scars ?? []).filter((s) => s.kind !== def.scar), { kind: def.scar, year }].slice(-3);
  if (kind === 'supervolcano' && p.minerals < 10) p.minerals++;
  const found = uncover(ctx, p, kind);
  note(p, year, `The ${def.name} ended after ${year - since} years${dead >= 1 ? ` and ${deathToll(dead)} deaths` : ''}.${found}`);
  const told = ctx.events.find((e) => e.category === 'worlds' && e.systemId === p.systemId && e.year === since && e.title.startsWith(def.name));
  if (told || found) {
    tell(ctx, year, p, found ? `What the ${def.name} Uncovered on ${p.name}` : `End of the ${def.name} on ${p.name}`, found ? /^What the .* Uncovered on / : /^End of the .* on /, found ? 150 : 200,
      `${word(ctx.phrases.pick(`pe-${kind}`, def.end))}${dead >= 2 ? ` It had killed ${deathToll(dead)} people.` : ''}${found}`, emp, [given(`${year - since} years of it`, told)]);
  }
}

/** Moving ground and falling seas sometimes show what was under them. */
function uncover(ctx: HistoryContext, p: Planet, kind: PhenomenonKind): string {
  const c = p.character!;
  const rng = ctx.worldRng;
  if (!['quakes', 'greatDrought', 'iceAge', 'desertStorm', 'meteorRain', 'greatFlood'].includes(kind) || !rng.chance(0.3)) return '';
  if (!c.mystery) {
    c.mystery = { kind: rng.pick<MysteryKind>(['ship', 'city', 'map', 'signal']), step: 0 };
    return ` It had uncovered something. ${MYSTERIES[c.mystery.kind].steps[0]}`;
  }
  const options = (['wreckField', 'titanBones', 'tombCity', 'stoneMaze', 'buriedMachine', 'skyGlyphs'] as WorldFeatureId[]).filter((id) => FEATURES[id].on.includes(p.biome) && !c.features.some((x) => clash(x, id)));
  if (!options.length || c.features.length >= 4) return '';
  const id = rng.pick(options);
  c.features = [...c.features, id];
  return ` It had uncovered ${inText(withThe(FEATURES[id].name))}. ${FEATURES[id].note}`;
}
const withThe = (name: string) => (/^The /.test(name) ? name : /^[A-Z][a-z]+ [A-Z][a-z]+s$/.test(name) ? name : `the ${name}`);

// ---------------------------------------------------------------- local powers

/** What each kind of power needs to take root. */
function fertile(p: Planet, emp: Empire): Record<LocalPowerKind, number> {
  const s = societyOf(p);
  const c = p.character!;
  const has = (e: Empire['ethics'][number]) => (emp.ethics.includes(e) ? 1 : 0);
  const poor = Math.max(0, 0.62 - s.prosperity), law = emp.laws;
  const ownBirth = p.nativeSpeciesId && (p.demographics?.[p.nativeSpeciesId] ?? 0);
  return {
    crime: 0.35 + Math.max(0, (law?.crime ?? 0.2) - 0.2) * 3 + s.unemployment * 6 + poor * 3 + (emp.authority === 'Megacorp' ? 0.3 : 0),
    union: 0.15 + (s.jobs.extraction + s.jobs.industry) * 1.7 + has('Egalitarian') * 0.5 + (law ? (2 - law.level.labor) * 0.2 : 0),
    cult: 0.2 + has('Spiritualist') * 0.6 + (c.phenomenon ? 0.9 : 0) + (c.mystery && c.mystery.step > 0 ? 0.7 : 0) + poor,
    house: 0.2 + (emp.authority === 'Imperial' ? 1 : 0) + has('Authoritarian') * 0.4 + s.jobs.farming + (law ? 0.3 - law.level.ranks * 0.3 : 0),
    natives: ownBirth && !p.isHomeworld && ownBirth > 0.05 ? 1.8 : p.nativeSpeciesId && p.nativeSpeciesId !== emp.speciesId ? 2.4 - (law?.level.citizenship === 2 ? 0.8 : 0) : 0,
    guild: 0.25 + s.prosperity * 0.8 + has('Xenophile') * 0.4 + (emp.authority === 'Megacorp' ? 0.5 : 0),
    militia: 0.15 + s.jobs.military * 5 + has('Militarist') * 0.6 + (emp.unrest ?? 0) * 0.015,
    scholars: 0.05 + s.jobs.research * 4 + has('Materialist') * 0.5 + (c.features.length > 2 ? 0.3 : 0),
    hermits: 0.15 + has('Pacifist') * 0.7 + s.elders * 0.8 + (c.phenomenon?.kind === 'singingSky' ? 1 : 0),
    smugglers: 0.2 + (law?.level.labor === 0 ? 0.5 : 0) + (emp.speech?.ban ? 0.2 : 0) + has('Xenophobe') * 0.5 + has('Authoritarian') * 0.3 + (emp.raided ? 0.6 : 0) + (p.populationBillions < 8 ? 0.3 : 0),
  };
}

function raisePower(ctx: HistoryContext, p: Planet, kind: LocalPowerKind, year: number, strength: number): LocalPower {
  const rng = ctx.worldRng;
  const def = POWERS[kind];
  const own = kind === 'natives' ? ctx.species.find((s) => s.id === p.nativeSpeciesId)?.name : undefined;
  const made: LocalPower = { kind, name: rng.pick(own ? def.names.slice(0, 1) : def.names).replace('$', own ?? shortName(rng, p)), chief: `${rng.pick(def.chief)} ${shortName(rng, p)}`, since: year, strength };
  const lost = kind === 'house' && p.colonyEmpireId ? outOfPower(ctx, ctx.empireById.get(p.colonyEmpireId)!) : undefined;
  if (lost && !ctx.habitablePlanets.some((x) => x.planet.character?.powers?.some((w) => w.houseId === lost.id))) {
    // A family that lost the throne goes home, and home is still theirs
    const head = lost.people.filter((x) => !x.origin && !x.moved && presentAt(x, year)).sort((a, b) => a.born - b.born)[0];
    Object.assign(made, { name: lost.kind === 'royal' ? `House ${lost.name}` : `The ${lost.name} Family`, houseId: lost.id, strength: strength + 20, ...(head && { chief: `${head.name} ${lost.name}` }) });
  }
  p.character!.powers = [...(p.character!.powers ?? []), made];
  return made;
}

const RULES = 75;
function stepPowers(ctx: HistoryContext, p: Planet, emp: Empire, year: number) {
  const rng = ctx.worldRng;
  const c = p.character!;
  if (p.populationBillions < 2) return void (c.powers = undefined);
  const soil = fertile(p, emp);
  const bred = p.specialty && SPECIALTIES[p.specialty.kind].breeds;
  if (bred) soil[bred] += 0.9;
  if (outOfPower(ctx, emp)) soil.house += 0.9;
  const list = c.powers ?? [];
  if (list.length < (p.populationBillions > 25 ? 3 : 2) && rng.chance(0.045)) {
    const free = POWER_KINDS.filter((k) => soil[k] > 0 && !list.some((w) => w.kind === k));
    const made = raisePower(ctx, p, rng.pickWeighted(free.map((value) => ({ value, weight: soil[value] ** 1.6 }))), year, rng.int(18, 34));
    note(p, year, made.houseId ? `${made.name}, which once ruled the nation, withdrew to its lands here.` : `${made.name} was founded: ${withArticle(lower(POWERS[made.kind].label))} that ${lower(POWERS[made.kind].what)}.`);
  }
  if (!c.powers?.length) return;
  const mean = Object.values(soil).reduce((a, b) => a + b, 0) / POWER_KINDS.length;
  c.powers = c.powers.map((w) => ({
    ...w,
    strength: Math.round(clamp(w.strength + (soil[w.kind] / mean - 1) * 4 + (36 - w.strength) * 0.11 + rng.range(-11, 11), 0, 100)),
    chief: rng.chance(0.4) && !w.houseId ? `${rng.pick(POWERS[w.kind].chief)} ${shortName(rng, p)}` : w.chief,
  }));
  for (const w of c.powers.filter((x) => x.strength < 5)) note(p, year, `${w.name} faded away after ${plural(year - w.since, 'year')}.`);
  c.powers = c.powers.filter((w) => w.strength >= 5);
  const [top, second] = [...c.powers].sort((a, b) => b.strength - a.strength);
  if (!top) return;
  const change = (w: LocalPower, by: number) => (c.powers = c.powers!.map((x) => (x.name === w.name ? { ...x, strength: clamp(x.strength + by, 0, 100) } : x)));

  // Two of a size fight it out
  if (second && second.strength >= 45 && rng.chance(0.16)) {
    const [won, lost] = rng.chance(top.strength / (top.strength + second.strength)) ? [top, second] : [second, top];
    change(lost, -30);
    change(won, 8);
    const dead = killPeople(p, p.populationBillions * rng.range(0.002, 0.012), 'war');
    addUnrest(emp, 1.5, 'Street wars');
    if (quietFor(p, / in the streets, and won/, year, 500)) note(p, year, `${won.name} fought ${inText(lost.name)} in the streets, and won.`);
    if (p.populationBillions > 6) {
      tell(ctx, year, p, `Street War on ${p.name}`, /^Street War on /, 350, ctx.phrases.pick('street-war', [
        `${won.name} and ${inText(lost.name)} had split control of ${p.name}'s ports and labor districts for years. ${won.chief} broke the truce in a coordinated assault and seized full control by winter.`,
        `A dispute over dockside transit fees on ${p.name} escalated into open gun battles. When the fighting stopped, ${inText(won.name)} held the spaceport and ${inText(lost.name)} was driven underground.`,
        `The planetary governor of ${p.name} kept garrison troops in barracks while ${inText(won.name)} and ${inText(lost.name)} fought for the industrial districts. ${dead >= 0.05 ? `Civilian casualties reached ${deathToll(dead)}.` : `${won.chief} dictated new port-tax terms to the governor's office once the streets cleared.`}`,
      ]), emp, reasons({ text: 'Competing local power blocs vying for planetary control' }, whyPower(ctx, p, emp, won, year)));
    }
    return;
  }
  if (top.strength < RULES || !rng.chance(0.22)) return;

  // The strongest acts, and may be answered
  const crackdown = (emp.authority === 'Dictatorial' || emp.authority === 'Imperial' ? 0.5 : 0.28) + (emp.governance ?? 0.8) * 0.15 - 0.1;
  if (POWERS[top.kind].fx.calm! < 0 && rng.chance(crackdown)) {
    change(top, -48);
    killPeople(p, p.populationBillions * 0.004, 'war');
    addUnrest(emp, 2, 'Troops used against its own people');
    if (quietFor(p, / sent troops to break /, year, 500)) note(p, year, `${emp.name} sent troops to break ${inText(top.name)}.`);
    tell(ctx, year, p, `Breaking of ${top.name}`, /^Breaking of /, 300, ctx.phrases.pick('crackdown', [
      `For a generation, major contracts on ${p.name} had required clearance from ${inText(top.name)}. ${emp.name} deployed three infantry regiments and a military tribunal to dismantle its hold.`,
      `Security forces of ${emp.name} arrested ${top.chief} on ${p.name} on tax-evasion and port-fraud warrants, seizing the organization's warehouses and transport fleet.`,
      `Troops from ${emp.name} raided the headquarters of ${inText(top.name)} on ${p.name}, seizing weapons caches while senior cadres escaped through ${plural(rng.int(2, 9), 'service tunnel')}.`,
    ]), emp, reasons({ text: `${top.name} had grown stronger than the governor` }, whyPower(ctx, p, emp, top, year)));
    return;
  }
  const faction = emp.factions?.find((x) => x.kind === POWERS[top.kind].side);
  if (faction) emp.factions = emp.factions!.map((x) => (x === faction ? { ...x, appeal: Math.min(2.2, x.appeal * 1.08) } : x));
  const link = faction ? ` The ${faction.name} took up the cause across ${emp.name}.` : '';
  if (top.kind === 'union') {
    // Nobody can afford to stop work every generation
    if (c.annals.some((a) => a.text.startsWith(`${top.name} stopped`) && year - a.year < 250)) return;
    emp.strikeYear = year;
    addUnrest(emp, 4, `${top.name} on strike`);
    change(top, -12);
    note(p, year, `${top.name} stopped all work, and the strike spread to other worlds.`);
    tell(ctx, year, p, `The ${p.name} Strike`, /^The .* Strike$/, 300, ctx.phrases.pick('local-strike', [
      `${top.name} ordered a walkout after an atmospheric-scrubber failure killed shift workers on ${p.name}. Within a month, sympathy strikes idled half the mines of ${emp.name}.`,
      `${top.chief} demanded a shortened shift rotation and hazard pay on ${p.name}. When ${emp.name} refused, ${inText(top.name)} shut down every mine and refinery on the planet.`,
      `Cargo lifts out of ${p.name} halted for a full year as ${top.name} sustained strikers from stockpiled union warehouses.`,
    ]) + link, emp, whyPower(ctx, p, emp, top, year));
  } else if (top.kind === 'cult') {
    addUnrest(emp, 2.5, `The following of ${inText(top.name)}`);
    if (c.annals.some((a) => a.text.startsWith('Pilgrims') && year - a.year < 300)) return;
    note(p, year, `Pilgrims came from other worlds to join ${inText(top.name)}.`);
    tell(ctx, year, p, `Rise of ${top.name}`, /^Rise of (Children|The|Those)/, 350, ctx.phrases.pick('cult', [
      `Thousands of industrial workers on ${p.name} abandoned their shifts to join the compounds of ${inText(top.name)} under ${top.chief}'s millenarian preaching.`,
      `Pilgrim transports arrived on ${p.name} from thirty systems to hear ${top.chief}, straining port security and alarming administrators in ${emp.name}.`,
      `${top.name} held no formal charter on ${p.name}, yet its adherents controlled municipal councils and labor halls across the planet.`,
    ]) + link, emp, whyPower(ctx, p, emp, top, year));
  } else {
    addUnrest(emp, POWERS[top.kind].fx.calm! < 0 ? 1.5 : 0, 'Worlds run by local powers');
    if (c.annals.some((a) => a.text.startsWith(top.name) && a.text.includes('real government'))) return;
    note(p, year, `${top.name} became the real government of the planet.`);
    tell(ctx, year, p, `${top.name} Takes Over ${p.name}`, / Takes Over /, 300, ctx.phrases.pick('takeover', [
      `Formally, ${p.name} remained a province of ${emp.name}; in practice, ${inText(top.name)} collected local levies and ${top.chief} controlled municipal appointments.`,
      `When the planetary governor of ${p.name} moved to audit ${inText(top.name)}, ${top.chief} paralyzed port traffic until ${emp.name} recalled the official and sent a compliant replacement.`,
      `Freighters docking at ${p.name} paid official customs duties to ${emp.name} and a heavier clearance fee directly to ${inText(top.name)}.`,
      `Provincial elections organized by ${emp.name} on ${p.name} returned an assembly composed almost entirely of delegates backed by ${top.chief}.`,
    ]) + link, emp, whyPower(ctx, p, emp, top, year));
  }
}

// ---------------------------------------------------------------- mysteries

function stepMystery(ctx: HistoryContext, p: Planet, emp: Empire, year: number) {
  const c = p.character!;
  const m = c.mystery;
  if (!m || m.answer) return;
  const rng = ctx.worldRng;
  if (!rng.chance(0.09 + (emp.ethics.includes('Materialist') ? 0.05 : 0) + (p.populationBillions > 5 ? 0.04 : 0))) return;
  const def = MYSTERIES[m.kind];
  if (m.step < 2) {
    c.mystery = { ...m, step: m.step + 1 };
    note(p, year, `${def.name}: ${lower(def.steps[m.step + 1])}`);
    return;
  }
  const lived = p.populationBillions > 0.5;
  const what = inText(def.name);
  const end = rng.pickWeighted([
    { value: 'knowledge', weight: 3 }, { value: 'nothing', weight: 2 }, { value: 'warning', weight: 1.3 }, { value: 'gift', weight: 2 },
    { value: 'fever', weight: lived ? 1.3 * ctx.config.crisisFactor * 2 : 0 }, { value: 'machines', weight: lived ? 1.1 * ctx.config.crisisFactor * 2 : 0 }, { value: 'cult', weight: lived && emp.authority !== 'Gestalt' ? 1.6 : 0 },
  ] as const);
  let answer = '', text = '';
  switch (end) {
    case 'knowledge':
      emp.techLevel += 1;
      answer = `Contained intact engineering schematics that accelerated ${emp.name}'s research.`;
      text = ctx.phrases.pick('m-know', [
        `Maintenance technicians clearing an inner chamber of ${what} on ${p.name} triggered an archive interface, giving ${emp.name} working schematics a generation ahead of rival programs.`,
        `After two centuries of incremental fieldwork on ${what} on ${p.name}, research teams from ${emp.name} decoded a set of fabrication blueprints and verified them in orbital trials.`,
        `Decades of study on ${what} on ${p.name} proved to be only the index layer; ${emp.name} is now translating full technical archives from the core vault.`,
      ]);
      break;
    case 'nothing':
      answer = 'The interior chambers were stripped bare before discovery.';
      text = ctx.phrases.pick('m-none', [
        `Excavation crews from ${emp.name} breached the core chamber of ${what} on ${p.name} and found a pressurized empty hall with its equipment mounts cleanly unbolted.`,
        `After centuries of funding and telemetry sweeps, ${what} on ${p.name} proved to be an empty decoy structure stripped of every functional component.`,
        `Final excavation of ${what} on ${p.name} yielded no recoverable data or hardware, prompting ${emp.name} to shut down the research directorate.`,
      ]);
      break;
    case 'warning':
      addUnrest(emp, 5, `The warning found on ${p.name}`);
      answer = 'Contained a hazard warning; the translation remains classified.';
      text = ctx.phrases.pick('m-warn', [
        `Once linguists translated the central record in ${what} on ${p.name}, security officers of ${emp.name} sealed the facility and classified the report, fueling widespread rumors across the capital.`,
        `${what === def.name ? what : upper(what)} on ${p.name} held a detailed warning regarding a cyclical external threat. Leaks from ${emp.name}'s defense ministry sparked public unrest.`,
      ]);
      break;
    case 'gift': {
      const options = (['skyElevator', 'orbitalRing', 'buriedMachine', 'zeroPoint', 'sunMirrors', 'coldFire', 'sleepingGate'] as WorldFeatureId[]).filter((id) => FEATURES[id].on.includes(p.biome) && !c.features.some((x) => clash(x, id)));
      if (options.length) {
        const id = rng.pick(options);
        c.features = [...c.features, id];
        answer = `Linked to a dormant planetary installation: ${inText(FEATURES[id].name)}.`;
        text = `Activating the control interface of ${what} on ${p.name} brought a secondary precursor installation online for ${emp.name}. ${FEATURES[id].note}`;
      } else {
        emp.techLevel++;
        answer = 'Contained an intact archival library with usable scientific records.';
        text = `${upper(what)} on ${p.name} proved to be a preserved scientific archive. ${emp.name} established a permanent research campus around the site.`;
      }
      break;
    }
    case 'fever':
      beginPhenomenon(ctx, p, 'vaultFever', year);
      addUnrest(emp, 3, `An outbreak on ${p.name}`);
      answer = 'Released an unknown pathogen sealed inside the containment chamber.';
      text = `Breaching ${what} on ${p.name} exposed excavation crews to a dormant pathogen. By the time ${emp.name} enforced orbital quarantine, infected freighters had already departed.`;
      break;
    case 'machines':
      beginPhenomenon(ctx, p, 'oldMachines', year);
      answer = 'Triggered a planetary wake signal, activating buried precursor automata.';
      text = `Opening the final seal of ${what} on ${p.name} transmitted a wake command across the crust, activating buried precursor machines on every continent that resisted ${emp.name}'s attempts to shut them down.`;
      break;
    case 'cult': {
      const made = c.powers?.find((w) => w.kind === 'cult') ?? raisePower(ctx, p, 'cult', year, 58);
      answer = `Expedition researchers broke off contact and founded ${inText(made.name)}.`;
      text = `After six years stationed inside ${what} on ${p.name}, the survey team sent by ${emp.name} resigned its commissions and established ${inText(made.name)}, refusing to release its fieldwork logs.`;
      break;
    }
  }
  c.mystery = { ...m, step: 3, answer, year };
  note(p, year, `${def.name}: the answer was found. ${answer}`);
  tell(ctx, year, p, `Answer to ${def.name} on ${p.name}`, end === 'nothing' ? /^Answer to / : new RegExp(`^Answer to ${def.name}`), end === 'nothing' ? 200 : 300, text, emp, reasons(
    { text: `Generations of study by ${emp.name}` },
    given(`${def.name}, a precursor artifact discovered on ${p.name}`, latest(ctx, year, 2000, (e) => e.systemId === p.systemId && / Uncovered on /.test(e.title))),
  ));
}

// ---------------------------------------------------------------- wildlife

function stepLife(ctx: HistoryContext, p: Planet, emp: Empire, year: number) {
  const c = p.character!;
  const life = c.life;
  if (!life || life.state === 'extinct') return;
  const rng = ctx.worldRng;
  const def = LIFE[life.kind];
  if (life.state !== 'wild') {
    // Favor can be lost: creatures that are kept or worshipped may yet be hunted out
    if (life.state !== 'worshipped' && rng.chance(0.003)) {
      c.life = { ...life, state: 'extinct', year };
      note(p, year, `The last of the ${life.name} died in captivity.`);
    }
    return;
  }
  if (p.populationBillions < 2 || !rng.chance(0.055)) return;
  const has = (e: Empire['ethics'][number]) => emp.ethics.includes(e);
  const lean: Record<LifeState, number> = {
    wild: 0, tamed: has('Materialist') ? 1.4 : 1, extinct: has('Militarist') ? 1.8 : has('Pacifist') ? 0.4 : 1,
    worshipped: has('Spiritualist') ? 2.6 : has('Materialist') ? 0.3 : 0.8, protected: has('Xenophile') || has('Egalitarian') ? 2 : has('Xenophobe') ? 0.4 : 1,
  };
  const state = rng.pickWeighted((Object.entries(def.fates) as [LifeState, number][]).map(([value, w]) => ({ value, weight: w * lean[value] })));
  c.life = { ...life, state, year };
  const it = life.name;
  const lines: Record<LifeState, [string, string, string[]]> = {
    wild: ['', '', []],
    tamed: [`The ${it} were tamed.`, `Taming of the ${upper(it)}`, [
      `Colonial stockmen on ${p.name} broke the first breeding stock of ${it}, replacing heavy tractors across rural districts of ${emp.name} where fuel imports were costly.`,
      `Behavioral specialists on ${p.name} conditioned ${it} to acoustic herd commands, integrating them into agricultural haulage across ${emp.name}.`,
    ]],
    extinct: [`The last of the ${it} was killed.`, `Last of the ${upper(it)}`, [
      `Commercial hunting and habitat clearance wiped out the last wild ${it} on ${p.name}, ending centuries of ecological balance across the uplands.`,
      `Once numbering in the millions across ${p.name}, the ${it} were hunted to extinction during ${emp.name}'s agricultural expansion, leaving only preserved specimens in university collections.`,
      `Bounty hunters backed by ${emp.name} eradicated the ${it} on ${p.name}. Within a year, unchecked prey populations overran the surrounding grain belts.`,
    ]],
    worshipped: [`The people began to worship the ${it}.`, `Shrines to the ${upper(it)}`, [
      `Local settlements on ${p.name} banned the hunting of ${it} and established feeding shrines along their migration corridors, integrating the creatures into provincial ritual.`,
      `Provincial custom on ${p.name} treats the seasonal movements of ${it} as civic omens; governors appointed by ${emp.name} routinely observe the rites to keep local peace.`,
    ]],
    protected: [`A third of the land was set aside for the ${it}.`, `Sanctuary of the ${upper(it)}`, [
      `${emp.name} placed a third of ${p.name} under strict reserve law to preserve ${it} breeding grounds, barring mining and permanent settlement inside the perimeter.`,
      `Licensed biological tours and research charters to observe the ${it} on ${p.name} became a major source of off-world revenue for ${emp.name}.`,
    ]],
  };
  const [short, title, long] = lines[state];
  note(p, year, short);
  if (p.populationBillions > 4) tell(ctx, year, p, title, new RegExp(`^${title.split(' the ')[0]} the .*${def.noun}`, 'i'), 900, ctx.phrases.pick(`life-${state}`, long), emp, reasons(
    { text: `${Math.max(1, Math.round(p.populationBillions))} billion settlers in their range` },
    state === 'worshipped' && has('Spiritualist') && { text: 'A devout nation' },
    state === 'extinct' && has('Militarist') && { text: 'A nation proud of its hunters' },
    state === 'tamed' && { text: 'Farms that needed the labor' },
    state === 'protected' && { text: 'A public that wanted them kept' },
  ));
}

// ---------------------------------------------------------------- moons

function stepMoons(ctx: HistoryContext, p: Planet, emp: Empire, year: number) {
  if (!p.moons.length) return;
  const rng = ctx.worldRng;
  // Uninhabited giants are served by whoever lives elsewhere in the system
  const crowd = p.populationBillions > 0 ? p.populationBillions : Math.max(0, ...ctx.systemById.get(p.systemId)!.planets.map((x) => x.populationBillions)) * 0.4;
  for (const m of p.moons) {
    if (m.use) {
      if (m.use === 'prison' && p.populationBillions > 0 && rng.chance(0.006) && !p.character!.annals.some((a) => a.text.startsWith('The prisoners'))) {
        addUnrest(emp, 2);
        note(p, year, `The prisoners of ${m.useName} on ${m.name} took over the moon, and held it for a year.`);
        tell(ctx, year, p, `Rising on ${m.useName}`, /^Rising on /, 500, ctx.phrases.pick('prison', [
          `Inmates at ${m.useName} on the moon ${m.name} overpowered the shift garrison and seized the life-support core, holding off ${emp.name}'s assault transports for twelve months.`,
          `Mutinous prisoners seized ${m.useName} above ${p.name} and organized a fortified commune that held the moon for eight months before ${emp.name}'s marines breached the docks.`,
        ]), emp, reasons({ text: `${year - (m.useSince ?? year)} years of locking people up on ${m.name}` }, (emp.unrest ?? 0) > 12 && { text: 'Unrest that kept the cells full' }));
      }
      continue;
    }
    if (crowd < 6 || !rng.chance(0.002 + Math.min(0.012, crowd * 0.0003))) continue;
    const use = rng.pickWeighted(MOON_USE_KINDS.map((value) => ({
      value,
      weight: MOON_USES[value].weight *
        (value === 'monastery' && emp.ethics.includes('Spiritualist') ? 2.5 : value === 'prison' && emp.ethics.includes('Authoritarian') ? 2.2 : value === 'mine' && (m.ore ?? 0) >= 4 ? 1.8 : value === 'observatory' && emp.ethics.includes('Materialist') ? 2 : 1) *
        (emp.authority === 'Gestalt' && !['mine', 'shipyard', 'observatory'].includes(value) ? 0 : 1),
    })));
    settleMoon(m, use, year, rng);
    // The Chronicle has better things to tell, but the planet remembers
    note(p, year, use === 'hidden' ? `Unscheduled military transports were tracked landing on ${m.name}; ${emp.name} refused comment.` : `${m.useName} was founded on ${m.name}: ${withArticle(lower(MOON_USES[use].label))}.`);
  }
}
function settleMoon(m: Planet['moons'][number], use: MoonUse, year: number, rng: PRNG) {
  m.use = use;
  m.hasBase = true;
  m.useSince = year;
  m.useName = `${shortName(rng)} ${rng.pick(MOON_USES[use].name)}`;
}

// ---------------------------------------------------------------- reputation

const TIMES = ['', '', 'Twice', 'Thrice'];
const CURSE: Partial<Record<PhenomenonKind, string>> = {
  supervolcano: 'Burned', iceAge: 'Frozen', greatDrought: 'Parched', greatFlood: 'Drowned', meteorRain: 'Struck', quakes: 'Shaken', centuryStorm: 'Drenched', desertStorm: 'Buried', crystalPlague: 'Glazed', redTide: 'Starved', sporeBloom: 'Choked',
};

/** The first name that fits becomes the one that sticks. */
const TITLES: Partial<Record<SpecialtyKind, string>> = {
  shipyard: 'Slipway', arsenal: 'Armory', penal: 'Stockade', market: 'Exchange', chancery: 'Chancery', hospital: 'Infirmary', nexus: 'Cortex',
  shrine: 'Sanctuary', pleasure: 'Riviera', garden: 'Preserve', memorial: 'Cenotaph', hive: 'Spire', brood: 'Nursery', reactor: 'Grid', factory: 'Foundry',
};

function nameWorlds(ctx: HistoryContext, emp: Empire, worlds: Planet[], year: number) {
  const short = shortNationName(emp.name);
  const roles = new Map<Planet, { title: string; why: string }>();
  if (worlds.length >= 5) {
    const best = (title: string, why: string, score: (p: Planet) => number, kind?: SpecialtyKind) => {
      let top: Planet | undefined, most = 0;
      for (const p of worlds) {
        if (roles.has(p) || p.populationBillions < 1) continue;
        const s = score(p) * (kind && p.specialty?.kind === kind ? 2.5 : 1);
        if (s > most) [top, most] = [p, s];
      }
      if (top) roles.set(top, { title, why });
    };
    best(`Breadbasket of ${short}`, 'It grows more food than any other world of its nation.', (p) => p.economy.production.food - p.economy.consumption.food, 'agri');
    best(`Forge of ${short}`, 'No other world of its nation makes as much alloy.', (p) => p.economy.production.alloys, 'forge');
    if (worlds.length >= 8) {
      best(`School of ${short}`, 'Its people are the best taught in the nation.', (p) => societyOf(p).education * Math.min(1, p.populationBillions / 8), 'university');
      best(`Quarry of ${short}`, 'It digs more ore than any other world of its nation.', (p) => p.economy.production.ore, 'mining');
    }
    if (worlds.length >= 12) best(`Shield of ${short}`, 'Half the fleet was born there.', (p) => societyOf(p).jobs.military * p.populationBillions * (p.systemId === emp.capitalSystemId ? 0 : 1), 'fortress');
  }
  // The most settled world of each other trade gives its name to the whole of it
  for (const kind of Object.keys(TITLES) as SpecialtyKind[]) {
    const top = worlds.filter((p) => p.specialty?.kind === kind && p.specialty.depth > 1 && !roles.has(p)).sort((a, b) => b.specialty!.depth - a.specialty!.depth || a.specialty!.since - b.specialty!.since)[0];
    if (top) roles.set(top, { title: `${TITLES[kind]} of ${short}`, why: SPECIALTIES[kind].what });
  }
  for (const p of worlds) {
    const c = p.character;
    if (!c) continue;
    const ruler = c.powers?.find((w) => w.strength >= RULES);
    const worst = (Object.entries(c.struck ?? {}) as [PhenomenonKind, number][]).filter(([k, n]) => n >= 2 && CURSE[k]).sort((a, b) => b[1] - a[1])[0];
    const natives = p.isHomeworld && p.nativeSpeciesId ? ctx.species.find((s) => s.id === p.nativeSpeciesId)?.name : undefined;
    c.renown =
      (c.taken ?? 0) >= 4 + year / 1200 ? { title: `Much-Conquered ${p.name}`, why: `It has changed hands ${c.taken} times.` }
      : worst ? { title: `${TIMES[worst[1]] ?? 'Ever'}-${CURSE[worst[0]]} ${p.name}`, why: `${PHENOMENA[worst[0]].name} came ${worst[1] === 2 ? 'twice' : `${worst[1]} times`}.` }
      : natives ? { title: `Cradle of the ${natives}`, why: 'The species first woke there.' }
      : ruler ? { title: `Stronghold of ${inText(ruler.name)}`, why: `${withArticle(lower(POWERS[ruler.kind].label)).replace(/^./, (x) => x.toUpperCase())} is the real government.` }
      : roles.get(p) ?? epithet(p);
  }
}

/** A name for a world that has done nothing yet but be itself. */
function epithet(p: Planet): WorldCharacter['renown'] {
  const c = p.character!;
  if (c.life?.state === 'worshipped') return { title: `Temple of the ${upper(c.life.name)}`, why: `Its people worship the ${c.life.name}.` };
  const id = c.features[0];
  if (!id) return undefined;
  const name = FEATURES[id].name;
  return { title: /^(World|Tidally|Hollow|Lift)/.test(name) ? `${p.name} the ${{ tidalLock: 'Unturning', hollowWorld: 'Hollow', mistWorld: 'Veiled', fallingUp: 'Weightless' }[id as string] ?? 'Strange'}` : `Home of ${inText(name)}`, why: FEATURES[id].note };
}

// ---------------------------------------------------------------- customs and exports

type Tagged = [text: string, fits?: (p: Planet) => boolean];
const biome = (...b: Planet['biome'][]) => (p: Planet) => b.includes(p.biome);
const has = (...ids: WorldFeatureId[]) => (p: Planet) => !!p.character?.features.some((x) => ids.includes(x));
const cold = biome('Arctic', 'Tundra', 'Alpine'), dry = biome('Desert', 'Arid', 'Savanna'), wet = biome('Ocean', 'Continental', 'Tropical', 'Gaia'), city = biome('Ecumenopolis');

const CUSTOMS: Tagged[] = [
  ['Docking crews observe a strict ten-second radio silence before uncoupling any passenger airlock.'], ['Shipboard departures are marked at the transit hall rather than the pad, to keep gantry aprons clear.'], ['Citizens register an adult surname at age sixteen alongside their civic transit bond.'],
  ['Commercial contracts expire at the solstice unless renewed in writing before the final freight window.'], ['Every residential block maintains a shared storm-ration locker audited by elected floor stewards.'], ['Appellate verdicts are read aloud in full from the municipal steps before taking legal effect.'], ['Cargo tallies are signed under dual witness; verbal quotes carry no standing in local courts.'],
  ['Cremated remains are launched on solar-escape trajectories from the planetary mass driver.'], ['Civil partnerships are chartered on seven-year renewable terms tied to joint property registries.'], ['Public hearings prohibit unverified telemetry; all evidence must carry a signed sensor hash.'],
  ['Doorframes are repainted in muted slate for a full orbital year following a household death.'], ['Council sessions open with a roll call of active ship crews currently out of system.'], ['New arrivals are issued a stamped transit ration card and a free meal at the port canteen.'],
  ['Industrial machinery that passes fifty years of continuous operation is retired to municipal plazas rather than scrapped.'], ['Zoning law caps residential tower height below the mature canopy line of native forests.', wet], ['Each planting season begins with a mandatory contribution to the provincial seed bank.', wet],
  ['Water rations are drawn and poured by the senior host first, a holdover from early dome settlements.', dry], ['Shaded public arcades are maintained by municipal charter and cannot be privatized or tolled.', dry], ['Dust-lock protocols are enforced even in open-air towns, with boot-scrubbers stationed at every threshold.', dry], ['The first measurable rainfall of the local year triggers a paid public holiday across farming districts.', dry],
  ['Backup thermal generators are kept idling in every neighborhood block throughout the polar night.', cold], ['Long-winter shift crews rotate out every six weeks under mandatory light-therapy schedules.', cold], ['Insulated headgear is kept on in public concourses to conserve heating across transit halls.', cold],
  ['Every commercial hull launched from local yards carries a brass keel-plate recording its first master.', biome('Ocean')], ['Merchant captains must pass open-water survival certification before receiving coastal pilot papers.', biome('Ocean')], ['Vertical arcology tiers carry strict residential zoning, and upward transfers are treated as major status gains.', city], ['Extended families hold annual reunions in the transit plazas at the original planetary ground level.', city],
  ['Outdoor workers wear narrow-band ear filters during dawn crystal resonance shifts.', has('crystalSong', 'singingDunes')], ['Survey regulations prohibit solo approaches within two kilometers of the monolith perimeter.', has('blackMonolith')], ['Civic marriages and land transfers are formally registered beneath the central canopy of the World-Tree.', has('worldTree')],
  ['Legislative votes are scheduled outside the spring spore-drift window by constitutional mandate.', has('dreamPollen')], ['Magnetic-shielded chronometers are standard issue for every schoolchild and transit worker.', has('polarCrowns')], ['Shift schedules follow orbital noon rather than solar motion, with rest quarters oriented toward the nightside.', has('tidalLock')], ['Street lighting is restricted to industrial corridors so bioluminescent cycles remain undisturbed.', has('glowForests', 'glowSeas')],
];
const EXPORTS: Tagged[] = [
  ['Mechanical chronometers'], ['Maritime and trade lawyers'], ['Salvaged-alloy signal bells'], ['Distilled grain spirits'], ['High-precision navigation charts'], ['Pest-control ship cats'], ['Prefabricated habitat chapels'], ['Aged hard cheeses'], ['Recorded symphonic archives'], ['Disciplined security contractors'],
  ['Ballistic ceramic plating'], ['Precision optics'], ['Verified historical artifacts'], ['Zero-g survival instructors'], ['Certified seed grain', wet], ['Black leaf tea', wet], ['Fire-resistant structural timber', biome('Tropical', 'Continental', 'Gaia')], ['Cultured deep-sea pearls', biome('Ocean')], ['Salted and freeze-dried fish', biome('Ocean')], ['Botanical extracts', biome('Tropical', 'Gaia')],
  ['Optical-grade silica glass', dry], ['Industrial mineral salts', dry], ['Dehydrated dates and jerky', dry], ['Insulated thermal wool', cold], ['Cold-weather pelts', cold], ['Purified glacial water', cold], ['Commercial underwriters', city], ['Synthetic textiles', city], ['Trained civil administrators', city],
  ['Piezoelectric tuned crystals', has('crystalSong', 'crystalLife')], ['Refined pharmaceuticals', has('medicineJungle', 'fungalMind')], ['Amber cognitive resin', has('spiceSands')], ['Mineralized agate slabs', has('petrifiedForest')], ['Salvaged cruiser hull plate', has('wreckField')], ['Industrial crimson dye', has('bloodSeas', 'crimsonFlora')], ['Calcified reef stone', has('coralLabyrinth')], ['Preserved canopy fruit', has('worldTree')], ['Bioluminescent culture lamps', has('glowSeas', 'glowForests')],
];

/** A custom and an export that suit a settled world. They follow from the world itself, so nothing is stored. */
export function customsOf(p: Planet): { custom: string; exported: string } | null {
  if (p.populationBillions < 0.5) return null;
  const choose = (list: Tagged[], salt: string) => {
    // What only fits here says more than what fits anywhere
    const own = list.filter(([, fits]) => fits?.(p)), any = list.filter(([, fits]) => !fits);
    const roll = hashString(`${p.id}:${salt}`);
    const from = own.length && roll % 10 < 6 ? own : any;
    return from[Math.floor(roll / 10) % from.length][0];
  };
  const life = p.character?.life;
  const trade = p.specialty && SPECIALTIES[p.specialty.kind].exports;
  return { custom: choose(CUSTOMS, 'custom'), exported: trade ? trade[hashString(p.id) % trade.length] : life?.state === 'tamed' && hashString(p.id) % 2 ? `Trained ${life.name}` : choose(EXPORTS, 'export') };
}

/** One line about a world, for lists. */
export function worldNote(p: Planet): string {
  const c = p.character;
  if (!c) return biomeLabel(p.biome);
  return c.renown?.title ?? (p.specialty ? specialtyName(p.specialty.kind, p.biome) : undefined) ?? (c.features.map((id) => FEATURES[id].name).join(', ') || biomeLabel(p.biome));
}
/** How much there is to say about a world. */
export const interestOf = (p: Planet): number => {
  const c = p.character;
  if (!c) return 0;
  return c.features.length + (c.phenomenon ? 4 : 0) + (c.powers?.length ?? 0) * 1.5 + (c.mystery ? 3 + c.mystery.step : 0) + (c.life ? 1 : 0) + c.annals.length * 0.5 + Math.min(8, p.populationBillions / 6) + (p.isHomeworld ? 3 : 0) + (p.specialty?.depth ?? 0) * 2;
};
