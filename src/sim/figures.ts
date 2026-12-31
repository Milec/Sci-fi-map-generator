import type { Empire, Faith, Figure, FigureRole, HistoryEvent, Planet, StarSystem, TechnologyId, WarRecord, WildRegion } from '../types/galaxy';
import { armyRank } from './armies';
import { reasons } from './causes';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { die, houseOf, houseTitle, lifespan, personIn, spareKin, takeBack } from './dynasties';
import { nameSource } from './etymology';
import { ills } from './finance';
import { nationTongue } from './language';
import { currentRuler, endReign, enthrone } from './leaders';
import { isBattle, shortNationName, withArticle } from './narrative';
import { PRNG } from './prng';
import { hallow, the } from './religion';
import { speak, speakFamily } from './tongue';
import { pairKey } from './util';
import { TECHNOLOGIES } from './technology';

/**
 * People remembered for what they did. They come out of events, such as a faith, a discovery, or a war,
 * and while they live they change what happens next. All chance here has its own source.
 */

export const ROLES: Record<FigureRole, { label: string; what: string }> = {
  prophet: { label: 'Prophet', what: 'Founded a faith' },
  reformer: { label: 'Reformer', what: 'Led religious or institutional reform' },
  scientist: { label: 'Scientist', what: 'Led foundational scientific or engineering work' },
  explorer: { label: 'Explorer', what: 'Commanded survey expeditions into uncharted space' },
  general: { label: 'Commander', what: 'Led fleets in battle' },
  artist: { label: 'Artist', what: 'Produced enduring cultural or historical works' },
  rebel: { label: 'Rebel', what: 'Led armed resistance against state authority' },
  merchant: { label: 'Merchant', what: 'Built a commercial fortune with political reach' },
  pirate: { label: 'Pirate captain', what: 'Commanded raiders from outside the law' },
  spy: { label: 'Spy', what: 'Ran secret operations abroad' },
};
const TRAITS: Record<FigureRole, string[]> = {
  prophet: ['Patient', 'Severe', 'Gentle', 'Restless', 'Unlettered'], reformer: ['Stubborn', 'Learned', 'Gentle', 'Sharp-tongued'],
  scientist: ['Secretive', 'Generous with credit', 'Careless with safety', 'Methodical', 'Self-taught'], explorer: ['Fearless', 'Careful', 'Boastful', 'Solitary'],
  general: ['Cautious', 'Daring', 'Loved by the crews', 'Ruthless', 'Methodical'], artist: ['Reclusive', 'Extravagant', 'Spendthrift', 'Exacting', 'Beloved'],
  rebel: ['Eloquent', 'Ruthless', 'Idealistic', 'Lucky'], merchant: ['Thrifty', 'Charming', 'Merciless', 'Pious'], spy: ['Forgettable', 'Charming', 'Patient', 'Paranoid', 'Cold'], pirate: ['Daring', 'Merciless', 'Generous', 'Vain'],
};
const AGE: Record<FigureRole, [number, number]> = {
  prophet: [0.28, 0.5], reformer: [0.35, 0.6], scientist: [0.28, 0.55], explorer: [0.25, 0.45], general: [0.38, 0.6], artist: [0.25, 0.5], rebel: [0.25, 0.5], merchant: [0.35, 0.6], spy: [0.28, 0.5], pirate: [0.25, 0.45],
};

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
/** The chance that everything about notable people draws on, started afresh each epoch. */
export function figureRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:figures:${year}`) }));
  return s.rng;
}

export const alive = (f: Figure, year: number) => f.died === null || f.died > year;

interface Origin { system: StarSystem; planet?: Planet }
function homeOf(ctx: HistoryContext, emp: Empire, rng: PRNG): Origin | null {
  const worlds: Origin[] = [];
  for (const id of ctx.empireSystems.get(emp.id) ?? []) {
    const system = ctx.systemById.get(id)!;
    for (const planet of system.planets) if (planet.colonyEmpireId === emp.id && planet.populationBillions > 0) worlds.push({ system, planet });
  }
  return worlds.length ? rng.pickWeighted(worlds.map((value) => ({ value, weight: Math.sqrt(value.planet!.populationBillions) }))) : null;
}

/** Brings somebody onto the record. Shared minds have no individuals to remember. */
export function emerge(ctx: HistoryContext, emp: Empire, role: FigureRole, year: number, at?: Origin, more: Partial<Figure> = {}): Figure | null {
  if (emp.authority === 'Gestalt' || emp.crisisId) return null;
  const rng = figureRng(ctx, year), home = at ?? homeOf(ctx, emp, rng);
  if (!home) return null;
  const mix = Object.entries(home.planet?.demographics ?? {}).filter(([id]) => ctx.species.some((s) => s.id === id));
  const speciesId = mix.length ? rng.pickWeighted(mix.map(([value, weight]) => ({ value, weight }))) : emp.speciesId;
  const species = ctx.species.find((s) => s.id === speciesId);
  const l = ctx.languages.find((x) => x.id === home.planet?.speech?.id);
  const tongue = l?.tongue ?? nationTongue(ctx.languages, emp, species);
  let name = '';
  for (let i = 0; i < 6 && (!name || ctx.figures.some((f) => f.name === name)); i++) {
    const given = speak(rng, tongue, 'given');
    name = `${given} ${speakFamily(rng, tongue, given)}`;
  }
  const life = lifespan(species), age = Math.round(life * rng.range(...AGE[role]));
  const f: Figure = {
    id: `fig-${ctx.figures.length}`, name, nameIn: l?.id ?? nameSource(ctx.languages, emp, species), role,
    empireId: emp.id, speciesId, systemId: home.system.id, planetId: home.planet?.id,
    born: year - age, died: null, until: year + Math.max(4, Math.round((life - age) * rng.range(0.35, 1.1))),
    trait: rng.pick(TRAITS[role]), deeds: [], fame: 1, ...more,
  };
  ctx.figures.push(f);
  return f;
}

export function deed(f: Figure, year: number, text: string, event?: string, fame = 1) {
  f.deeds = [...f.deeds, { year, text, ...(event && { event }) }];
  f.fame += fame;
}
export function endLife(f: Figure, year: number, fate: string) {
  f.died = Math.max(f.born + 1, year);
  f.until = f.died;
  f.fate = fate;
}
const living = (ctx: HistoryContext, emp: Empire, role: FigureRole, year: number) => ctx.figures.filter((f) => f.empireId === emp.id && f.role === role && !f.captive && alive(f, year));

// ---------------------------------------------------------------- where they come from

/** Somebody rich enough to matter to a state. */
export const moneyedPerson = (ctx: HistoryContext, emp: Empire, year: number) => best(living(ctx, emp, 'merchant', year));

/** A faith begins with someone, and so does every quarrel within it. */
export function foundedBy(ctx: HistoryContext, f: Faith, emp: Empire, at: { system: StarSystem; planet: Planet }, year: number, parent?: Faith): Figure | null {
  const who = emerge(ctx, emp, parent ? 'reformer' : 'prophet', year, at, { faithId: f.id, fame: 3 });
  if (who) f.founderId = who.id;
  return who;
}

/** Whoever led the work on a discovery. */
export function discoverer(ctx: HistoryContext, emp: Empire, tech: TechnologyId, year: number): Figure | null {
  const rng = figureRng(ctx, year), known = living(ctx, emp, 'scientist', year);
  return known.length && rng.chance(0.4) ? rng.pick(known) : rng.chance(TECHNOLOGIES[tech].minLevel >= 8 ? 0.8 : 0.4) ? emerge(ctx, emp, 'scientist', year) : null;
}

const best = (list: Figure[]) => list.reduce<Figure | undefined>((a, b) => (!a || b.fame > a.fame ? b : a), undefined);

/** Finds each side's commander for a battle and records how they did. Call before the battle is told, and `settle` after. */
export function commanders(ctx: HistoryContext, victor: Empire, loser: Empire, great: boolean, year: number): { victor: Figure | null; loser: Figure | null } {
  const rng = figureRng(ctx, year);
  const raise = (e: Empire) => {
    // Ruling families like to keep the fleet in the family
    const kin = rng.chance(e.authority === 'Imperial' ? 0.4 : e.authority === 'Dictatorial' ? 0.25 : 0.04) ? spareKin(ctx, e, year, (n) => rng.int(0, n - 1)) : null;
    if (!kin || ctx.figures.some((f) => f.kin?.personId === kin.person.id && f.kin.houseId === kin.house.id)) {
      const f = emerge(ctx, e, 'general', year), school = ctx.armies.filter((a) => a.empireId === e.id && !a.leaderId && a.honors.some((h) => h.won)).sort(armyRank)[0];
      // An army that has won before is where others look for someone who can
      if (f && school) deed(f, year, `Promoted from the ranks of the ${school.name}`, undefined, 0);
      return f;
    }
    const { house, person } = kin, f = emerge(ctx, e, 'general', year, undefined, {
      name: `${person.name} ${house.name}`, nameIn: person.nameIn, speciesId: house.speciesId, born: person.born, until: person.until, kin: { houseId: house.id, personId: person.id },
    });
    if (f) deed(f, year, `Given a command as a member of ${houseTitle(house)}`, undefined, 0);
    return f;
  };
  const lead = (e: Empire, chance: number) => (isNation(e) ? best(living(ctx, e, 'general', year)) ?? (rng.chance(chance) ? raise(e) : null) : null);
  return { victor: lead(victor, great ? 0.75 : 0.35), loser: lead(loser, great ? 0.35 : 0.15) };
}
export function afterBattle(ctx: HistoryContext, sides: ReturnType<typeof commanders>, victor: Empire, loser: Empire, event: HistoryEvent, war: WarRecord, year: number) {
  const rng = figureRng(ctx, year), title = event.title.replace(/^The /, 'the ');
  if (sides.victor) {
    const [won, lost] = sides.victor.record ?? [0, 0];
    sides.victor.record = [won + 1, lost];
    deed(sides.victor, year, `Won ${/^(?:the|a) /.test(title) ? title : `the ${title}`} for ${victor.name}`, event.id, (event.battle?.systemsTaken ?? 0) > 1 ? 2 : 1);
  }
  if (sides.loser) {
    const [won, lost] = sides.loser.record ?? [0, 0];
    sides.loser.record = [won, lost + 1];
    deed(sides.loser, year, `Lost ${/^(?:the|a) /.test(title) ? title : `the ${title}`}`, event.id, 0);
    if (rng.chance(0.22)) {
      endLife(sides.loser, year, `Killed at ${event.battle?.place ?? 'the front'} in ${war.name.replace(/^The /, 'the ')}`);
      addUnrest(loser, Math.min(4, sides.loser.fame * 0.6), `The death of ${sides.loser.name}`, event.id);
    } else if (rng.chance(0.14)) {
      sides.loser.captive = war.id;
      sides.loser.deeds.push({ year, text: `Taken prisoner by ${victor.name}`, event: event.id });
    } else if (lost + 1 >= 3 && rng.chance(0.4)) endLife(sides.loser, year + rng.int(1, 20), 'Relieved of command after repeated defeats; died in retirement');
  }
}

/** A sentence on who commanded, for the account of a battle. */
export function ledBy(sides: ReturnType<typeof commanders>, year: number): string {
  const { victor: v, loser: l } = sides, fell = l && !alive(l, year) && l.fate?.startsWith('Killed');
  if (!v && !l) return '';
  const wins = v?.record?.[0] ?? 1;
  return ` ${v ? `${v.name} commanded the winning side${wins > 2 ? `, for the ${wins === 3 ? 'third' : `${wins}th`} time` : ''}${l ? `, against ${l.name}${fell ? ', who was killed' : l.captive ? ', who was taken prisoner' : ''}` : ''}.` : `${l!.name} led the defeated fleet${fell ? ' and died with it' : l!.captive ? ' and was taken prisoner' : ''}.`}`;
}

/** An expedition into the wild has a leader, who may not come back. */
export function wentInto(ctx: HistoryContext, emp: Empire, w: WildRegion, event: string, year: number, won: boolean): string {
  const rng = figureRng(ctx, year), name = w.name.replace(/^The /, 'the ');
  const who = best(living(ctx, emp, 'explorer', year)) ?? (rng.chance(won ? 0.8 : 0.45) ? emerge(ctx, emp, 'explorer', year) : null);
  if (!who) return '';
  if (won) {
    deed(who, year, `Led the expedition that opened ${name}`, event, 2);
    return ` ${who.name} led the way in.`;
  }
  deed(who, year, `Set out for ${name} and did not return`, event);
  endLife(who, year, `Lost in ${name}`);
  return ` ${who.name}, who led it, was never found.`;
}

const WORKS: { kind: string; title: (about: string, rng: PRNG) => string }[] = [
  { kind: 'epic', title: (a) => `The Song of ${a}` }, { kind: 'novel', title: (a, r) => r.pick([`The Road to ${a}`, `Letters from ${a}`, `The Evacuation of ${a}`, `The Winter at ${a}`]) },
  { kind: 'symphony', title: (a, r) => `Symphony No. ${r.int(2, 9)}, “${a}”` }, { kind: 'opera', title: (a, r) => r.pick([`The Widow of ${a}`, `The Bells of ${a}`]) },
  { kind: 'mural', title: (a) => `${a} at Dawn` }, { kind: 'play', title: (a, r) => r.pick([`A Clerk at ${a}`, `Three Days at ${a}`, `The Heirs of ${a}`]) },
  { kind: 'monument', title: (a) => `The Memorial at ${a}` }, { kind: 'history', title: (a, r) => r.pick([`An Account of ${a}`, `${a}: The Last Fifty Years`]) },
];
/** What an artist makes something about: usually a thing that happened to their own people. */
function work(ctx: HistoryContext, f: Figure, emp: Empire, year: number) {
  const rng = figureRng(ctx, year);
  const past = ctx.events.filter((e) => e.systemId && (e.empireId === emp.id || e.secondaryEmpireId === emp.id) && e.year < year && year - e.year < 900 && (isBattle(e) || ['catastrophe', 'crisis', 'schism', 'wilds', 'dynasty'].includes(e.category)));
  const e = past.length ? rng.pick(past) : undefined, place = ctx.systemById.get(e?.systemId ?? f.systemId)!.name;
  const { kind, title } = rng.pick(WORKS), name = title(place, rng);
  if (ctx.figures.some((x) => x.works?.some((w) => w.title === name))) return;
  f.works = [...(f.works ?? []), { title: name, kind, year, ...(e && { about: e.id }) }];
  f.fame += 1;
  return { name, kind, e };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

// ---------------------------------------------------------------- what they do

/** People come of age, do what they are remembered for, and die. */
export function stepFigures(ctx: HistoryContext, year: number) {
  const rng = figureRng(ctx, year);
  for (const f of ctx.figures) {
    if (f.died !== null && f.died < year - 25) continue;
    const house = f.kin && houseOf(ctx, f.kin.houseId), self = personIn(house, f.kin?.personId);
    // One life, told in two places
    if (self && f.died === null && self.died !== null) endLife(f, self.died, self.fate ?? `Died in ${ctx.empireById.get(f.empireId)?.name ?? 'exile'}`);
    else if (self && f.died !== null && self.died === null && !self.rulerId) die(ctx, house!, self, f.died, f.fate);
    // Someone executed or killed in the field did not die of old age at home a few years later
    else if (self && f.died !== null && self.died! > f.died && !self.rulerId) {
      Object.assign(self, { died: f.died, until: f.died, fate: f.fate });
      takeBack(house!, self, f.died);
    }
    // Nor did someone who retired outlive their own death at home
    else if (self && f.died !== null && self.died! < f.died && !self.rulerId) f.died = f.until = self.died = self.until = Math.max(self.died!, f.deeds[f.deeds.length - 1]?.year ?? 0);
    else if (self?.rulerId && f.died === null) endLife(f, year, `Left the fleet to rule ${ctx.empireById.get(house!.empireId)?.name ?? 'a nation'}`);
    if (f.died === null && f.until <= year) f.died = f.until;
  }

  for (const emp of ctx.empires) {
    emp.talents = undefined;
    emp.esteem = (emp.esteem ?? 0) > 0.4 ? round(emp.esteem! * 0.88) : undefined;
    if (!isNation(emp) || emp.authority === 'Gestalt' || !ctx.empireSystems.get(emp.id)?.size) continue;
    const at = { empireId: emp.id, systemId: emp.capitalSystemId }, prosperity = emp.population?.prosperity ?? 0.5;

    // Money, leisure, and trouble all make art
    if (rng.chance((emp.age?.kind === 'Golden' && emp.age.until > year ? 0.3 : 0.025) + Math.max(0, prosperity - 0.6) * 0.12)) {
      const f = rng.chance(0.35) ? best(living(ctx, emp, 'artist', year)) ?? emerge(ctx, emp, 'artist', year) : emerge(ctx, emp, 'artist', year);
      const made = f && work(ctx, f, emp, year);
      if (f && made) {
        deed(f, year, `Finished ${made.name}, ${withArticle(made.kind)}`, made.e?.id);
        emp.esteem = Math.min(10, (emp.esteem ?? 0) + (f.fame >= 4 ? 4 : 1.5));
        // Art about an old war keeps it alive on both sides of the border
        const foe = made.e && isBattle(made.e) ? ctx.empireById.get(made.e.empireId === emp.id ? made.e.secondaryEmpireId ?? '' : made.e.empireId ?? '') : undefined;
        const sore = f.fame >= 4 && foe && isNation(foe) && foe.authority !== 'Gestalt' ? foe : undefined;
        if (sore) {
          const pk = pairKey(emp.id, sore.id);
          ctx.warGrievances.set(pk, Math.max(-55, (ctx.warGrievances.get(pk) ?? 0) - 4));
        }
        if (f.fame >= 4 && !ctx.usedTitles.has(made.name)) {
          pushEvent(ctx, year, 'culture', made.name, ctx.phrases.pick('masterwork', [
            `${f.name} completed ${withArticle(made.kind)} that entered standard curricula across ${emp.name}.${made.e ? ` It documented the events at ${ctx.systemById.get(made.e.systemId!)!.name} in Year ${made.e.year}.` : ''}`,
            `Despite an unfavorable critical reception, this ${made.kind} by ${f.name} reached wide circulation across ${emp.name} and shaped public memory${made.e ? ` of ${ctx.systemById.get(made.e.systemId!)!.name} in Year ${made.e.year}` : ''}.`,
            `${f.name} spent over a decade completing this ${made.kind} in ${emp.name}${made.e ? `, drawing on eyewitness accounts from ${ctx.systemById.get(made.e.systemId!)!.name}` : ''}.`,
          ]) + (sore ? ` It was banned in ${sore.name}.` : ''), { ...at, ...(sore && { secondaryEmpireId: sore.id }), causes: reasons(emp.age?.kind === 'Golden' && { text: 'Rich patrons in a golden age' }, made.e && { text: made.e.title, event: made.e.id }) });
        }
      }
    }

    // A fortune large enough to be a power of its own
    if ((emp.finance?.credit ?? 0) > 0.45 && rng.chance(emp.authority === 'Megacorp' ? 0.06 : 0.025)) {
      const f = emerge(ctx, emp, 'merchant', year);
      if (f) deed(f, year, rng.pick([`Cornered the trade in fuel across ${shortNationName(emp.name)}`, `Built the largest private fleet in ${shortNationName(emp.name)}`, `Lent the treasury of ${shortNationName(emp.name)} more than it could repay`, `Endowed twelve regional medical centers across ${shortNationName(emp.name)}`]));
    }

    ambition(ctx, emp, rng, year);

    const here = ctx.figures.filter((f) => f.empireId === emp.id && alive(f, year));
    if (!here.length) continue;
    const sum = (role: FigureRole, by: number, most: number) => Math.min(most, here.filter((f) => f.role === role).reduce((n, f) => n + by * Math.min(2.5, 0.6 + f.fame * 0.25), 0));
    const general = best(here.filter((f) => f.role === 'general')), record = general?.record ?? [0, 0];
    emp.talents = {
      research: round(sum('scientist', 0.02, 0.08)),
      attack: general ? round(Math.max(-0.06, Math.min(0.2, 0.05 + (record[0] - record[1]) * 0.035))) : 0,
      output: round(sum('merchant', 0.012, 0.04)),
      calm: round(sum('artist', 0.35, 1.2) - sum('rebel', 0.5, 2)),
    };
    if (emp.talents.calm) addUnrest(emp, -emp.talents.calm, 'Agitators with a following');
  }
  uprisings(ctx, rng, year);
  martyrs(ctx, rng, year);
}

/** A commander whom the crews love is a danger to a government that nobody loves. */
function ambition(ctx: HistoryContext, emp: Empire, rng: PRNG, year: number) {
  const general = best(living(ctx, emp, 'general', year)), old = currentRuler(emp);
  if (!general || !old || (general.record?.[0] ?? 0) < 2 || general.fame < 4 || (emp.unrest ?? 0) < 11) return;
  const elected = emp.authority === 'Democratic' || emp.authority === 'Oligarchic';
  if (!rng.chance(((emp.unrest ?? 0) - 6) / 90 + (emp.authority === 'Dictatorial' ? 0.08 : 0))) return;
  const own = ctx.armies.find((a) => a.leaderId === general.id);
  const wins = general.record![0], peaceful = elected && rng.chance(0.65), last = general.deeds.at(-1)?.event;
  if (!peaceful && rng.chance(0.4)) {
    const id = pushEvent(ctx, year, 'politics', `The Trial of ${general.name}`, ctx.phrases.pick('general-trial', [
      `${old.title} ${old.name} ordered the arrest of ${general.name}, victor of ${wins} engagements, during a capital reception. A military tribunal in ${emp.name} convicted ${general.name} of conspiracy within a day.`,
      `Unverified correspondence seized during a palace search named ${general.name} as the intended successor in ${emp.name}. The execution was carried out before fleet commands received notice of the verdict.`,
    ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: reasons({ text: `A commander more popular than ${old.title} ${old.name}`, event: last }, ills(emp, 1)) });
    deed(general, year, 'Tried for planning a coup', id, 1);
    endLife(general, year, `Executed by ${emp.name}`);
    addUnrest(emp, 5, `The execution of ${general.name}`, id);
    return;
  }
  endReign(ctx, emp, year, peaceful ? 'Term ended' : 'Overthrown');
  const line = houseOf(ctx, general.kin?.houseId), self = personIn(line, general.kin?.personId);
  const next = enthrone(ctx, emp, year, null, { name: general.name, nameIn: general.nameIn, trait: 'Strategist', office: `commander of the fleet, victor of ${wins} battles` }, line && self && self.died === null ? { house: line, person: self } : null);
  const id = pushEvent(ctx, year, 'dynasty', peaceful ? `The Election of ${general.name}` : `${general.name} Turns the Fleet`, peaceful
    ? `${general.name}, veteran of ${wins} victories for ${emp.name}, stood for office on a military record and won on the first ballot with heavy backing from fleet personnel. ${old.name} vacated the capital the following day.`
    : `Ordered to stand down, ${general.name} moved loyal squadrons into the capital system instead. The garrison of ${old.title} ${old.name} declined to engage, and ${general.name} assumed power in ${emp.name} as ${next.title}.${own ? ` The ${own.name} held the bridges of the capital until it was over.` : ''}`,
  { empireId: emp.id, systemId: emp.capitalSystemId, causes: reasons({ text: `${wins} victories`, event: last }, ills(emp, 2)) });
  deed(general, year, `Became ${next.title} of ${emp.name}`, id, 3);
  // From here on their life is told among the rulers
  endLife(general, year + 1, `Left the fleet to rule ${emp.name}`);
  addUnrest(emp, peaceful ? -8 : -4);
}

/** Those who take up arms against their own government, and usually lose. */
function uprisings(ctx: HistoryContext, rng: PRNG, year: number) {
  for (const emp of ctx.empires) {
    if (!isNation(emp) || emp.authority === 'Gestalt' || (emp.unrest ?? 0) < 17 || !rng.chance(0.09)) continue;
    if (ctx.figures.some((x) => x.role === 'rebel' && x.empireId === emp.id && year - x.deeds[0]?.year < 200)) continue;
    const f = emerge(ctx, emp, 'rebel', year);
    if (!f) continue;
    const place = ctx.systemById.get(f.systemId)!, why = ills(emp, 2), fate = rng.next();
    const won = fate > 0.72, spared = fate > 0.5;
    const id = pushEvent(ctx, year, 'politics', `The ${place.name} Rising`, `${ctx.phrases.pick('rising', [
      `${f.name} seized the regional armory at ${place.name} and issued a formal list of political demands.`,
      `Dockworkers at ${place.name} halted all freight loading for ${emp.name}, electing ${f.name} to lead a system-wide committee.`,
      `When treasury cutters docked at ${place.name}, ${f.name} and roughly two thousand armed residents occupied the airlocks.`,
      `After security forces opened fire on demonstrators at ${place.name}, former instructor ${f.name} organized local resistance cells across the orbital habitats.`,
    ])} ${won
      ? ctx.phrases.pick('rising-won', [`${emp.name} enacted most of the committee's demands within the year, and ${f.name} disbanded the militia.`, `When the local garrison declined to suppress the crowd, ${emp.name} replaced the planetary governor and reduced the tax levy.`])
      : spared ? ctx.phrases.pick('rising-spared', [`The insurgency against ${emp.name} held out for three years before ${f.name} negotiated a surrender under a general amnesty for rank-and-file participants.`, `Negotiators reached a settlement placing ${f.name} under house arrest on ${place.name} while ${emp.name} reasserted formal authority.`])
      : ctx.phrases.pick('rising-lost', [`Regular troops retook the urban districts of ${place.name} block by block and executed ${f.name} following a summary court-martial.`, `${emp.name} cut orbital power relays and blockaded ${place.name} for five months until food reserves failed. ${f.name} was executed after the capitulation.`, `Expected reinforcements from neighboring systems never arrived. Military courts in ${emp.name} convicted several dozen organizers and executed the leadership, including ${f.name}.`])}`,
    { empireId: emp.id, systemId: place.id, quadrantId: place.quadrantId, causes: why });
    deed(f, year, `Led the rising at ${place.name}`, id, 2);
    if (won) addUnrest(emp, -7);
    else if (spared) { f.fate = 'Pardoned under terms barring public office'; addUnrest(emp, -2); }
    else { endLife(f, year, `Executed at ${place.name}`); addUnrest(emp, 3, `The execution of ${f.name}`, id); }
  }
}

/** Governments that fear a new faith sometimes give it a martyr. */
function martyrs(ctx: HistoryContext, rng: PRNG, year: number) {
  for (const f of ctx.figures) {
    if (!f.faithId || !alive(f, year) || (f.role !== 'prophet' && f.role !== 'reformer')) continue;
    const faith = ctx.faiths.find((x) => x.id === f.faithId), emp = ctx.empireById.get(f.empireId)!, home = ctx.systemById.get(f.systemId)!;
    if (!faith || !isNation(emp) || emp.stateFaithId === faith.id || year === faith.foundedYear) continue;
    const fear = (emp.ethics.includes('Authoritarian') ? 0.14 : 0.03) + (emp.stateFaithId ? 0.08 : 0) + (emp.authority === 'Dictatorial' || emp.authority === 'Imperial' ? 0.05 : 0) - (emp.ethics.includes('Egalitarian') ? 0.05 : 0);
    if (!rng.chance(fear)) continue;
    const ruler = currentRuler(emp), planet = home.planets.find((p) => p.id === f.planetId);
    const id = pushEvent(ctx, year, 'culture', `The Death of ${f.name}`, ctx.phrases.pick('martyr', [
      `${ruler ? `${ruler.title} ${ruler.name}` : emp.name} ordered the execution of the founder of ${the(faith)} at ${home.name}. Within a decade, membership in ${the(faith)} expanded rapidly despite state surveillance.`,
      `${f.name} ignored expulsion orders from ${home.name} and continued holding assemblies until execution. Rather than dissolving, ${the(faith)} expanded across neighboring districts of ${emp.name}.`,
    ]), { empireId: emp.id, systemId: home.id, quadrantId: home.quadrantId, causes: reasons({ text: `${shortNationName(emp.name)} feared a faith it did not control`, event: faith.event }, !!emp.stateFaithId && { text: 'A rival movement challenging the state faith' }) });
    deed(f, year, `Put to death for teaching ${the(faith)}`, id, 3);
    endLife(f, year, `Executed at ${home.name} by ${emp.name}`);
    faith.zealUntil = year + 150;
    if (planet) hallow(rng, planet, faith, year, 'grave', `${f.name} was put to death there in Year ${year}.`);
    addUnrest(emp, 3, `The killing of ${f.name}`, id);
  }
}
