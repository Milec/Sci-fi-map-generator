import type { Empire, LifeState, LocalPower, LocalPowerKind, MoonUse, MysteryKind, PhenomenonKind, Planet, SpecialtyKind, StarSystem, WorldCharacter, WorldFeatureId } from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import {
  clash, FEATURE_IDS, FEATURE_OF_LABEL, FEATURES, LIFE, LIFE_KINDS, MOON_FEATURES, MOON_USE_KINDS, MOON_USES, MYSTERIES, MYSTERY_KINDS,
  PHENOMENA, PHENOMENON_KINDS, POWER_KINDS, POWERS, worldEffects,
} from './features';
import { biomeLabel, deathToll, plural, shortNationName, withArticle } from './narrative';
import { killPeople, movePeople, societyOf, worldsOf } from './population';
import { generateSyllableName, hashString, PRNG } from './prng';
import { SPECIALTIES, specialtyName, specialtyOutput } from './specialties';
import { toldLately } from './technology';

/**
 * The character of single worlds and how it changes: features and wildlife that were always there,
 * phenomena that come and go, local powers that rise and fall, mysteries that are slowly solved,
 * moons that find a use, and the reputation a world earns from all of it.
 */

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A name that can follow a preposition: "The Quiet Hand" to "the Quiet Hand". */
const inText = (name: string) => name.replace(/^The /, 'the ');
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** A plain name, without the second words that suit regions of space. */
const shortName = (rng: PRNG) => generateSyllableName(rng).split(' ')[0];

// ---------------------------------------------------------------- how a world begins

/** Decides what a world is like before anyone lives there. The same world always gets the same answer. */
export function rollCharacter(p: Planet, seed: string): WorldCharacter {
  const rng = new PRNG(`${seed}:world:${p.id}`);
  const features: WorldFeatureId[] = [];
  const known = p.anomaly ? FEATURE_OF_LABEL[p.anomaly] : undefined;
  if (known && FEATURES[known].on.includes(p.biome)) features.push(known);
  // Dead rocks are mostly just that
  const many = rng.pickWeighted((p.habitability > 0 ? [16, 40, 30, 14] : [50, 38, 12, 0]).map((weight, value) => ({ value, weight })));
  while (features.length < many) {
    const open = FEATURE_IDS.filter((id) => FEATURES[id].on.includes(p.biome) && !features.some((x) => clash(x, id)));
    if (!open.length) break;
    features.push(rng.pickWeighted(open.map((value) => ({ value, weight: FEATURES[value].weight }))));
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
  for (const p of systems.flatMap((s) => s.planets)) {
    if (!p.character) {
      p.character = rollCharacter(p, seed);
      // The old label has become a feature, unless the user wrote it
      if (p.anomaly && FEATURE_OF_LABEL[p.anomaly]) p.anomaly = undefined;
      p.character.owner = p.colonyEmpireId;
      if (p.settledYear !== undefined && p.colonyEmpireId) p.character.annals.push({ year: p.settledYear, text: 'Settled by people from other stars.' });
      const rng = new PRNG(`${seed}:moons:${p.id}`);
      for (const m of p.moons) if (!m.feature && rng.chance(0.24)) m.feature = rng.pick(MOON_FEATURES);
    }
  }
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
export function tell(ctx: HistoryContext, year: number, p: Planet, title: string, like: RegExp, gap: number, text: string, emp?: Empire): boolean {
  let now = 0;
  for (let i = ctx.events.length - 1; i >= 0 && ctx.events[i].year > year - 50; i--) if (ctx.events[i].category === 'worlds') now++;
  if (now >= 3 || toldLately(ctx, like, year, gap)) return false;
  pushEvent(ctx, year, 'worlds', title, text, { systemId: p.systemId, empireId: emp?.id, quadrantId: ctx.systemById.get(p.systemId)?.quadrantId });
  return true;
}

// ---------------------------------------------------------------- one generation

/** Drops what a world loses when it is remade, broken, or built over. */
export function fitWorlds(systems: StarSystem[], year: number) {
  for (const p of systems.flatMap((s) => s.planets)) {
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
        const fx = worldEffects(p);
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
    if (people <= 0 || (emp === undefined && p.colonyEmpireId) || !rng.chance(0.0075)) return;
    const kinds = PHENOMENON_KINDS.filter((k) => !PHENOMENA[k].special && PHENOMENA[k].on.includes(p.biome) && !(k === 'greatFlood' && p.hydrospherePct > 84));
    if (!kinds.length) return;
    // A place that was struck once is likely to be struck the same way again
    const kind = rng.pickWeighted(kinds.map((value) => ({ value, weight: PHENOMENA[value].weight * (c.struck?.[value] ? 2.2 : 1) })));
    beginPhenomenon(ctx, p, kind, year);
    const def = PHENOMENA[kind];
    note(p, year, `${def.name}. ${def.what}`);
    if (people >= 7 || def.weight < 0.5) {
      tell(ctx, year, p, `${def.name} on ${p.name}`, new RegExp(`^${def.name} on `), 700, `${word(ctx.phrases.pick(`ph-${kind}`, def.begin))} ${def.what}`, emp);
    }
    return;
  }

  const { kind, since, until } = c.phenomenon;
  const def = PHENOMENA[kind];
  if (def.deadly && people > 0.3) {
    const care = 1 - (emp?.techLevel ? Math.min(0.55, emp.techLevel * 0.012) : 0);
    let dead = killPeople(p, people * def.deadly * rng.range(0.35, 1) * care, 'hardship');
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
  const told = ctx.events.some((e) => e.category === 'worlds' && e.systemId === p.systemId && e.year === since && e.title.startsWith(def.name));
  if (told || found) {
    tell(ctx, year, p, found ? `What the ${def.name} Uncovered on ${p.name}` : `End of the ${def.name} on ${p.name}`, found ? /^What the .* Uncovered on / : /^End of the .* on /, found ? 150 : 200,
      `${word(ctx.phrases.pick(`pe-${kind}`, def.end))}${dead >= 2 ? ` It had killed ${deathToll(dead)} people.` : ''}${found}`, emp);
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
  const poor = Math.max(0, 0.62 - s.prosperity);
  const ownBirth = p.nativeSpeciesId && (p.demographics?.[p.nativeSpeciesId] ?? 0);
  return {
    crime: 0.35 + s.unemployment * 6 + poor * 3 + (emp.authority === 'Megacorp' ? 0.3 : 0),
    union: 0.15 + (s.jobs.extraction + s.jobs.industry) * 1.7 + has('Egalitarian') * 0.5,
    cult: 0.2 + has('Spiritualist') * 0.6 + (c.phenomenon ? 0.9 : 0) + (c.mystery && c.mystery.step > 0 ? 0.7 : 0) + poor,
    house: 0.2 + (emp.authority === 'Imperial' ? 1 : 0) + has('Authoritarian') * 0.4 + s.jobs.farming,
    natives: ownBirth && !p.isHomeworld && ownBirth > 0.05 ? 1.8 : p.nativeSpeciesId && p.nativeSpeciesId !== emp.speciesId ? 2.4 : 0,
    guild: 0.25 + s.prosperity * 0.8 + has('Xenophile') * 0.4 + (emp.authority === 'Megacorp' ? 0.5 : 0),
    militia: 0.15 + s.jobs.military * 5 + has('Militarist') * 0.6 + (emp.unrest ?? 0) * 0.015,
    scholars: 0.05 + s.jobs.research * 4 + has('Materialist') * 0.5 + (c.features.length > 2 ? 0.3 : 0),
    hermits: 0.15 + has('Pacifist') * 0.7 + s.elders * 0.8 + (c.phenomenon?.kind === 'singingSky' ? 1 : 0),
    smugglers: 0.2 + has('Xenophobe') * 0.5 + has('Authoritarian') * 0.3 + (emp.raided ? 0.6 : 0) + (p.populationBillions < 8 ? 0.3 : 0),
  };
}

function raisePower(ctx: HistoryContext, p: Planet, kind: LocalPowerKind, year: number, strength: number): LocalPower {
  const rng = ctx.worldRng;
  const def = POWERS[kind];
  const own = kind === 'natives' ? ctx.species.find((s) => s.id === p.nativeSpeciesId)?.name : undefined;
  const made: LocalPower = { kind, name: rng.pick(own ? def.names.slice(0, 1) : def.names).replace('$', own ?? shortName(rng)), chief: `${rng.pick(def.chief)} ${shortName(rng)}`, since: year, strength };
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
  const list = c.powers ?? [];
  if (list.length < (p.populationBillions > 25 ? 3 : 2) && rng.chance(0.045)) {
    const free = POWER_KINDS.filter((k) => soil[k] > 0 && !list.some((w) => w.kind === k));
    const made = raisePower(ctx, p, rng.pickWeighted(free.map((value) => ({ value, weight: soil[value] ** 1.6 }))), year, rng.int(18, 34));
    note(p, year, `${made.name} was founded: ${withArticle(lower(POWERS[made.kind].label))} that ${lower(POWERS[made.kind].what)}.`);
  }
  if (!c.powers?.length) return;
  const mean = Object.values(soil).reduce((a, b) => a + b, 0) / POWER_KINDS.length;
  c.powers = c.powers.map((w) => ({
    ...w,
    strength: Math.round(clamp(w.strength + (soil[w.kind] / mean - 1) * 4 + (36 - w.strength) * 0.11 + rng.range(-11, 11), 0, 100)),
    chief: rng.chance(0.4) ? `${rng.pick(POWERS[w.kind].chief)} ${shortName(rng)}` : w.chief,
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
    addUnrest(emp, 1.5);
    if (quietFor(p, / in the streets, and won/, year, 500)) note(p, year, `${won.name} fought ${inText(lost.name)} in the streets, and won.`);
    if (p.populationBillions > 6) {
      tell(ctx, year, p, `Street War on ${p.name}`, /^Street War on /, 350, ctx.phrases.pick('street-war', [
        `${won.name} and ${inText(lost.name)} had divided ${p.name} between them for years. ${won.chief} decided that half was not enough, and by winter had all of it.`,
        `It began on ${p.name} with an insult at a funeral. When it was over, ${inText(won.name)} held the port and ${inText(lost.name)} held a grudge.`,
        `The governor of ${p.name} stayed indoors while ${inText(won.name)} and ${inText(lost.name)} settled matters. ${dead >= 0.05 ? `${upper(deathToll(dead))} people did not live to hear who had won.` : `${won.chief} sent the governor a note afterward, with instructions.`}`,
      ]), emp);
    }
    return;
  }
  if (top.strength < RULES || !rng.chance(0.22)) return;

  // The strongest acts, and may be answered
  const crackdown = (emp.authority === 'Dictatorial' || emp.authority === 'Imperial' ? 0.5 : 0.28) + (emp.governance ?? 0.8) * 0.15 - 0.1;
  if (POWERS[top.kind].fx.calm! < 0 && rng.chance(crackdown)) {
    change(top, -48);
    killPeople(p, p.populationBillions * 0.004, 'war');
    addUnrest(emp, 2);
    if (quietFor(p, / sent troops to break /, year, 500)) note(p, year, `${emp.name} sent troops to break ${inText(top.name)}.`);
    tell(ctx, year, p, `Breaking of ${top.name}`, /^Breaking of /, 300, ctx.phrases.pick('crackdown', [
      `Nothing had been decided on ${p.name} without ${inText(top.name)} for a generation. ${emp.name} sent three regiments and a judge.`,
      `${emp.name} arrested ${top.chief} on ${p.name} for unpaid port fees, which was the only charge that nobody was afraid to sign.`,
      `Soldiers of ${emp.name} found the halls of ${inText(top.name)} empty. ${upper(plural(rng.int(2, 9), 'tunnel'))} led out of the cellar.`,
    ]), emp);
    return;
  }
  const faction = emp.factions?.find((x) => x.kind === POWERS[top.kind].side);
  if (faction) emp.factions = emp.factions!.map((x) => (x === faction ? { ...x, appeal: Math.min(2.2, x.appeal * 1.08) } : x));
  const link = faction ? ` The ${faction.name} took up the cause across ${emp.name}.` : '';
  if (top.kind === 'union') {
    // Nobody can afford to stop work every generation
    if (c.annals.some((a) => a.text.startsWith(`${top.name} stopped`) && year - a.year < 250)) return;
    emp.strikeYear = year;
    addUnrest(emp, 4);
    change(top, -12);
    note(p, year, `${top.name} stopped all work, and the strike spread to other worlds.`);
    tell(ctx, year, p, `The ${p.name} Strike`, /^The .* Strike$/, 300, ctx.phrases.pick('local-strike', [
      `${top.name} walked out over a broken air pump on ${p.name}. Within the month, half the mines of ${emp.name} had stopped.`,
      `${top.chief} asked for one day of rest in ten. ${emp.name} refused, and ${inText(top.name)} took all ten.`,
      `Nothing left the docks of ${p.name} for a year. ${top.name} fed the strikers from its own warehouses, which ${emp.name} had not known about.`,
    ]) + link, emp);
  } else if (top.kind === 'cult') {
    addUnrest(emp, 2.5);
    if (c.annals.some((a) => a.text.startsWith('Pilgrims') && year - a.year < 300)) return;
    note(p, year, `Pilgrims came from other worlds to join ${inText(top.name)}.`);
    tell(ctx, year, p, `Rise of ${top.name}`, /^Rise of (Children|The|Those)/, 350, ctx.phrases.pick('cult', [
      `Half of ${p.name} stopped going to work and started going to ${inText(top.name)}. ${top.chief} had promised to explain everything, soon.`,
      `Pilgrims arrived on ${p.name} from thirty systems to hear ${top.chief}. ${emp.name} counted them, and grew worried.`,
      `${top.name} owned nothing on ${p.name} except the loyalty of most of the people. ${emp.name} found that this was enough.`,
    ]) + link, emp);
  } else {
    addUnrest(emp, POWERS[top.kind].fx.calm! < 0 ? 1.5 : 0);
    if (c.annals.some((a) => a.text.startsWith(top.name) && a.text.includes('real government'))) return;
    note(p, year, `${top.name} became the real government of the planet.`);
    tell(ctx, year, p, `${top.name} Takes Over ${p.name}`, / Takes Over /, 300, ctx.phrases.pick('takeover', [
      `On paper ${p.name} belonged to ${emp.name}. In practice ${inText(top.name)} set the taxes, and ${top.chief} heard the complaints.`,
      `The last governor of ${p.name} to refuse ${inText(top.name)} was replaced at the request of ${top.chief}. ${emp.name} sent a friendlier one.`,
      `Ships landing on ${p.name} paid two harbor fees, one to ${emp.name} and a larger one to ${inText(top.name)}.`,
      `${emp.name} held an election on ${p.name}. Every candidate turned out to work for ${top.chief}.`,
    ]) + link, emp);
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
      answer = `It held working drawings, and put ${emp.name} a generation ahead.`;
      text = ctx.phrases.pick('m-know', [
        `The last seal of ${what} on ${p.name} opened for a student who had come to sweep the floor. What was inside put ${emp.name} a generation ahead of its neighbors.`,
        `It took ${emp.name} two centuries to understand ${what} on ${p.name}. The answer was a set of instructions, and they worked.`,
        `Everything known about ${what} on ${p.name} turned out to be the first page. ${emp.name} is still reading, and building.`,
      ]);
      break;
    case 'nothing':
      answer = 'It was empty. It may always have been.';
      text = ctx.phrases.pick('m-none', [
        `${emp.name} finally reached the heart of ${what} on ${p.name}. It was empty, very clean, and had a chair in it.`,
        `After centuries of study, ${what} on ${p.name} was found to be a joke. ${emp.name} spent another decade working out whose.`,
        `The answer to ${what} on ${p.name} was that there was no answer. Three professors of ${emp.name} resigned.`,
      ]);
      break;
    case 'warning':
      addUnrest(emp, 5);
      answer = 'It was a warning. The government sealed the report.';
      text = ctx.phrases.pick('m-warn', [
        `The message in ${what} on ${p.name} was read once, and the reading room was then locked. Everyone in ${emp.name} has a theory about what it said.`,
        `${what === def.name ? what : upper(what)} on ${p.name} was a warning about something that comes back. ${emp.name} tried to keep it quiet, and failed.`,
      ]);
      break;
    case 'gift': {
      const options = (['skyElevator', 'orbitalRing', 'buriedMachine', 'zeroPoint', 'sunMirrors', 'coldFire', 'sleepingGate'] as WorldFeatureId[]).filter((id) => FEATURES[id].on.includes(p.biome) && !c.features.some((x) => clash(x, id)));
      if (options.length) {
        const id = rng.pick(options);
        c.features = [...c.features, id];
        answer = `It was the key to something larger: ${inText(FEATURES[id].name)}.`;
        text = `${emp.name} solved ${what} on ${p.name}, and something else on the planet woke up in reply. ${FEATURES[id].note}`;
      } else {
        emp.techLevel++;
        answer = 'It was a library, and most of it could be read.';
        text = `${upper(what)} on ${p.name} was a library. ${emp.name} moved a university there, and has not regretted it.`;
      }
      break;
    }
    case 'fever':
      beginPhenomenon(ctx, p, 'vaultFever', year);
      addUnrest(emp, 3);
      answer = 'Something inside had been sealed in for a reason, and it was catching.';
      text = `Whoever built ${what} on ${p.name} had been trying to keep something in. The first to fall ill were the diggers. ${emp.name} closed the ports a week too late.`;
      break;
    case 'machines':
      beginPhenomenon(ctx, p, 'oldMachines', year);
      answer = 'It was a switch. Machines all over the planet woke up.';
      text = `${emp.name} turned the last lock of ${what} on ${p.name}, and machines began to climb out of the ground on every continent. They were polite, and could not be stopped.`;
      break;
    case 'cult': {
      const made = c.powers?.find((w) => w.kind === 'cult') ?? raisePower(ctx, p, 'cult', year, 58);
      answer = `Those who studied it longest founded ${inText(made.name)}.`;
      text = `The scholars whom ${emp.name} sent to study ${what} on ${p.name} came out after nine years, smiling, and founded ${inText(made.name)}. They would only say that everyone would know soon.`;
      break;
    }
  }
  c.mystery = { ...m, step: 3, answer, year };
  note(p, year, `${def.name}: the answer was found. ${answer}`);
  tell(ctx, year, p, `Answer to ${def.name} on ${p.name}`, end === 'nothing' ? /^Answer to / : new RegExp(`^Answer to ${def.name}`), end === 'nothing' ? 200 : 300, text, emp);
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
      `A child on ${p.name} rode one of the ${it} into town and changed how ${emp.name} thought about them. Farms there no longer need engines.`,
      `The ${it} of ${p.name} turned out to like music. Within a generation they were pulling plows for ${emp.name}.`,
    ]],
    extinct: [`The last of the ${it} was killed.`, `Last of the ${upper(it)}`, [
      `Hunters from ${emp.name} shot the last of the ${it} on ${p.name}, and argued about who would keep the hide. The hills have been quiet since.`,
      `There had been millions of ${it} on ${p.name}. ${emp.name} put the last one in a museum, facing the window.`,
      `${emp.name} finished clearing ${p.name} of its ${it}. The vermin that they had been eating arrived the next summer.`,
    ]],
    worshipped: [`The people began to worship the ${it}.`, `Shrines to the ${upper(it)}`, [
      `Settlers on ${p.name} had stopped shooting at the ${it} and started leaving them food. The first shrine was built the same year.`,
      `It is said on ${p.name} that the ${it} choose the governor. ${emp.name} has learned not to appoint anyone before asking.`,
    ]],
    protected: [`A third of the land was set aside for the ${it}.`, `Sanctuary of the ${upper(it)}`, [
      `${emp.name} fenced off a third of ${p.name} and gave it to the ${it}. The fence is there to keep the people in.`,
      `Visitors come to ${p.name} from all over ${emp.name} to see the ${it}, and pay well to be frightened.`,
    ]],
  };
  const [short, title, long] = lines[state];
  note(p, year, short);
  if (p.populationBillions > 4) tell(ctx, year, p, title, new RegExp(`^${title.split(' the ')[0]} the .*${def.noun}`, 'i'), 900, ctx.phrases.pick(`life-${state}`, long), emp);
}

// ---------------------------------------------------------------- moons

function stepMoons(ctx: HistoryContext, p: Planet, emp: Empire, year: number) {
  const rng = ctx.worldRng;
  // Uninhabited giants are served by whoever lives elsewhere in the system
  const crowd = p.populationBillions > 0 ? p.populationBillions : Math.max(0, ...ctx.systemById.get(p.systemId)!.planets.map((x) => x.populationBillions)) * 0.4;
  for (const m of p.moons) {
    if (m.use) {
      if (m.use === 'prison' && p.populationBillions > 0 && rng.chance(0.006) && !p.character!.annals.some((a) => a.text.startsWith('The prisoners'))) {
        addUnrest(emp, 2);
        note(p, year, `The prisoners of ${m.useName} on ${m.name} took over the moon, and held it for a year.`);
        tell(ctx, year, p, `Rising on ${m.useName}`, /^Rising on /, 500, ctx.phrases.pick('prison', [
          `The guards of ${m.useName}, a prison on the moon ${m.name}, woke up on the wrong side of the doors. ${emp.name} negotiated for a year with people whom it had listed as dead.`,
          `Prisoners seized ${m.useName} above ${p.name} and announced a republic. It had good laws and lasted eleven months. ${emp.name} kept two of them.`,
        ]), emp);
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
    note(p, year, use === 'hidden' ? `Ships were seen landing on ${m.name}. ${emp.name} denied it.` : `${m.useName} was founded on ${m.name}: ${withArticle(lower(MOON_USES[use].label))}.`);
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
  shipyard: 'Slipway', arsenal: 'Powder Keg', penal: 'Oubliette', market: 'Purse', chancery: 'Quill', hospital: 'Sickbed', nexus: 'Afterthought',
  shrine: 'Altar', pleasure: 'Playground', garden: 'Garden', memorial: 'Graveyard', hive: 'Anthill', brood: 'Nursery', reactor: 'Lamp', factory: 'Workshop',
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
  ['Guests are given the seat nearest the door, in case they need to leave.'], ['Nobody says goodbye on a landing pad. It is thought to bring down ships.'], ['Children choose their own names at eleven.'],
  ['Debts are forgiven on the longest night, so few people lend in autumn.'], ['Every house keeps one window that is never cleaned.'], ['Judges must sing the verdict.'], ['It is rude to count anything out loud.'],
  ['The dead are launched toward the system they came from.'], ['Marriages last seven years, and then have to be argued for again.'], ['Whoever tells a lie at dinner washes the dishes. The dishes are always washed.'],
  ['Doors are painted a new color after every funeral.'], ['Meetings begin with a minute of silence, and the best end with one too.'], ['Strangers are offered salt, and watched to see what they do with it.'],
  ['People bow to machines that have served for fifty years.'], ['No building may be taller than the oldest tree.', wet], ['A pinch of the first harvest is thrown back.', wet],
  ['Water is never poured for oneself.', dry], ['Shade is public property, and may not be sold.', dry], ['Travelers sweep the sand from each other\'s boots.', dry], ['The first rain of a year is a holiday, whenever it comes.', dry],
  ['A fire is never allowed to go out while anyone is awake.', cold], ['Every winter one story is told, and it takes all winter.', cold], ['Hats are left on indoors, as a compliment to the host\'s thrift.', cold],
  ['Boats are given a birthday.', biome('Ocean')], ['Captains must be able to swim home.', biome('Ocean')], ['Floors have a social rank, and moving down is never mentioned.', city], ['Families meet once a year at street level.', city],
  ['Everyone hums, and nobody admits it.', has('crystalSong', 'singingDunes')], ['No one is ever alone with the monolith. Nobody can say who made the rule.', has('blackMonolith')], ['Weddings are held under the Tree or not at all.', has('worldTree')],
  ['Elections are held in the week after the dream.', has('dreamPollen')], ['Compass needles are worn as jewelry.', has('polarCrowns')], ['Tea is brewed in the twilight and drunk facing the dark.', has('tidalLock')], ['Lamps are for guests from other worlds.', has('glowForests', 'glowSeas')],
];
const EXPORTS: Tagged[] = [
  ['Hand-wound clocks'], ['Lawyers'], ['Bells cast from old hulls'], ['A bitter spirit that sailors swear by'], ['Star charts, slightly wrong on purpose'], ['Ship\'s cats'], ['Prefabricated chapels'], ['Very good cheese'], ['Opera'], ['Mercenaries with excellent manners'],
  ['Ceramic armor'], ['Forged antiques'], ['Real antiques'], ['Dancing masters'], ['Seed grain', wet], ['Black tea', wet], ['Timber that does not burn', biome('Tropical', 'Continental', 'Gaia')], ['Pearls the size of fists', biome('Ocean')], ['Dried fish, in alarming quantity', biome('Ocean')], ['Perfume', biome('Tropical', 'Gaia')],
  ['Glass', dry], ['Salt', dry], ['Dates and dried meat', dry], ['Wool', cold], ['Furs', cold], ['Glacier water, bottled', cold], ['Bankers', city], ['Fashions, a season early', city], ['Bureaucrats', city],
  ['Tuned crystals', has('crystalSong', 'crystalLife')], ['Medicines', has('medicineJungle', 'fungalMind')], ['Amber resin', has('spiceSands')], ['Agate leaves', has('petrifiedForest')], ['Salvaged hull plate', has('wreckField')], ['Red dye', has('bloodSeas', 'crimsonFlora')], ['Coral carvings', has('coralLabyrinth')], ['Fruit from the Tree', has('worldTree')], ['Bottled light', has('glowSeas', 'glowForests')],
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
