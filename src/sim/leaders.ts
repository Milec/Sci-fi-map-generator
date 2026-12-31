import { guardAt } from './armies';
import { rulerTitles } from './cultures';
import { nameSource } from './etymology';
import { nationTongue } from './language';
import { whyLarge } from './motives';
import type { Empire, GovernmentSubType, NameSource, Ruler, RulerExit, RulerTrait, Tongue } from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { reasons } from './causes';
import { ills } from './finance';
import { chronicleSeries } from './ages';
import { addUnrest, isNation, pushEvent } from './context';
import {
  branchHouse, die, foundHouse, hasStronghold, type Heir, heirOf, houseOf, kinAbroad, lifespan, openFeud, presentAt, pretenderOf, purge, rivalOf, seat,
} from './dynasties';
import { adoptValues, factionVoice, malcontents } from './factions';
import { ordinalWord, plural, shortNationName } from './narrative';
import { findCandidate, findUsurper, landName, promote } from './officials';
import type { PRNG } from './prng';
import { speak, speakFamily, titleForm } from './tongue';
import { declareWar, warBetween } from './warfare';

const TITLES: Record<string, string[]> = {
  'Constitutional Republic': ['President'],
  'Workers Union': ['First Secretary'],
  'Elite Democracy': ['Chancellor'],
  'Executive Directorate': ['Director'],
  'Theocratic Conclave': ['High Hierophant'],
  'Plutocratic Council': ['Doge'],
  'Military Junta': ['Supreme Strategos'],
  'Vanguard Autocracy': ['Chairman'],
  'Divine Mandate': ['Prophet-Regent'],
  'Absolute Autocracy': ['Emperor', 'Empress'],
  'Electoral Empire': ['Elector-King', 'Elector-Queen'],
  'Celestial Sultanate': ['Sultan', 'Sultana'],
  'Trade Consortium': ['Chief Executive'],
  'Corporate Syndicate': ['Chairholder'],
  'Venture Technocracy': ['Chief Architect'],
  'Neural Hive Mind': ['Overmind'],
  'Machine Intelligence': ['Core Intelligence'],
  'Cybernetic Consensus': ['Voice of the Consensus'],
};

export const RULER_TRAIT_NOTES: Record<RulerTrait, string> = {
  Conqueror: 'Far more likely to start wars',
  Peacemaker: 'Avoids wars and ends them sooner',
  Reformer: 'Calms unrest',
  Tyrant: 'Stronger armies, more unrest',
  Scholar: 'Faster research',
  Builder: 'Faster expansion',
  Zealot: 'Spreads the state faith and wages holy wars',
  Merchant: 'Better relations through trade',
  Strategist: 'Wins battles against the odds',
  Inept: 'Breeds unrest and loses battles',
};

export const currentRuler = (emp: Pick<Empire, 'rulers'>): Ruler | undefined => {
  const last = emp.rulers?.[emp.rulers.length - 1];
  return last && last.endedYear === null ? last : undefined;
};

/** Whoever held power in `year`, for viewing history at an earlier date. */
export function rulerInYear(emp: Pick<Empire, 'rulers'>, year: number): Ruler | undefined {
  return [...(emp.rulers ?? [])]
    .reverse()
    .find((r) => r.accededYear <= year && (r.endedYear === null || r.endedYear >= year));
}

export const rulerHas = (emp: Empire, trait: RulerTrait) =>
  currentRuler(emp)?.traits.includes(trait) ?? false;

/** "the Great" and its opposites, earned by what happened to the realm. */
export function rulerEpithet(r: Ruler): string | null {
  if (r.endedYear === null || r.systemsAtEnd === null) return null;
  const reign = r.endedYear - r.accededYear;
  const gain = r.systemsAtEnd - r.systemsAtStart;
  if (r.systemsAtEnd === 0) return 'the Last';
  if (reign >= 15 && gain >= 8 && r.systemsAtEnd >= r.systemsAtStart * 1.5) {
    return r.traits.includes('Conqueror') || r.traits.includes('Strategist') ? 'the Conqueror' : 'the Great';
  }
  if (gain <= -6 && r.systemsAtEnd <= r.systemsAtStart * 0.6) return 'the Unlucky';
  if (reign >= 60 && gain >= 0 && r.title !== 'Core Intelligence') return 'the Enduring';
  if (r.exit === 'Overthrown' && r.traits.includes('Tyrant')) return 'the Cruel';
  return null;
}

export const rulerName = (r: Ruler) => {
  const epithet = rulerEpithet(r);
  return `${r.name}${epithet ? ` ${epithet}` : ''}`;
};

type Succession = 'elected' | 'hereditary' | 'strongman' | 'gestalt';

function successionOf(emp: Empire): Succession {
  if (emp.authority === 'Gestalt') return 'gestalt';
  if (emp.authority === 'Imperial') return 'hereditary';
  if (emp.authority === 'Dictatorial') return 'strongman';
  return 'elected';
}

export function traitWeights(emp: Empire): { value: RulerTrait; weight: number }[] {
  const has = (e: string) => emp.ethics.some((x) => x === e);
  const list: { value: RulerTrait; weight: number }[] = [
    { value: 'Conqueror', weight: has('Militarist') ? 3 : has('Pacifist') ? 0.2 : 1 },
    { value: 'Peacemaker', weight: has('Pacifist') ? 3 : has('Militarist') ? 0.3 : 1.2 },
    { value: 'Reformer', weight: has('Egalitarian') ? 2.4 : 1 },
    { value: 'Tyrant', weight: has('Authoritarian') ? 2.2 : has('Egalitarian') ? 0.2 : 0.8 },
    { value: 'Scholar', weight: has('Materialist') ? 2.4 : 1 },
    { value: 'Builder', weight: 1.4 },
    { value: 'Zealot', weight: has('Spiritualist') ? 2.4 : 0.3 },
    { value: 'Merchant', weight: emp.authority === 'Megacorp' || has('Xenophile') ? 2.2 : 1 },
    { value: 'Strategist', weight: has('Militarist') ? 1.8 : 0.9 },
    { value: 'Inept', weight: successionOf(emp) === 'hereditary' ? 1.6 : 0.7 },
  ];
  // Heirs are born, not chosen, but even they are raised by somebody
  const say = successionOf(emp) === 'elected' ? 1 : 0.4;
  return list.map((t) => ({ ...t, weight: t.weight * (1 + (factionVoice(emp, t.value) - 1) * say) }));
}

const OPPOSED: Partial<Record<RulerTrait, RulerTrait>> = {
  Conqueror: 'Peacemaker', Peacemaker: 'Conqueror', Reformer: 'Tyrant', Tyrant: 'Reformer',
  Strategist: 'Inept', Inept: 'Strategist', Scholar: 'Inept',
};

function titleOf(rng: PRNG, emp: Empire, tongue: Tongue | undefined, given: string): string {
  const plain = TITLES[emp.governmentSubType ?? ''] ?? ['Leader'], drawn = rng.pick(plain);
  const form = titleForm(tongue, given) ?? plain.indexOf(drawn), own = rulerTitles(tongue?.culture, emp.governmentSubType as GovernmentSubType);
  return own ? own[form] ?? own[0] : plain[form] ?? plain[0];
}

/** Someone known before they came to power, usually as the holder of a high office. */
export interface Appointee {
  /** Empty for minds that have no names of their own */
  name: string;
  nameIn?: NameSource;
  trait?: RulerTrait;
  office: string;
}

export function enthrone(ctx: HistoryContext, emp: Empire, year: number, house: string | null, person?: Appointee, heir?: Heir | null): Ruler {
  const { rng } = ctx;
  const kind = successionOf(emp);
  const species = ctx.species.find((s) => s.id === emp.speciesId);
  const life = lifespan(species);
  const tenure =
    kind === 'gestalt'
      ? rng.int(220, 700)
      : kind === 'hereditary'
      ? rng.int(Math.round(life * 0.12), Math.round(life * 0.62))
      : kind === 'strongman'
      ? rng.int(12, Math.round(life * 0.45))
      : rng.int(8, 22);

  const first = heir?.person.trait ?? person?.trait ?? rng.pickWeighted(traitWeights(emp));
  const traits: RulerTrait[] = [first];
  if (rng.chance(0.45)) {
    const second = rng.pickWeighted(traitWeights(emp).filter((t) => t.value !== first && t.value !== OPPOSED[first]));
    if (OPPOSED[second] !== first) traits.push(second);
  }

  const rulers = (emp.rulers ??= []);
  const [knownGiven, ...knownHouse] = person?.name.split(' ') ?? [];
  const tongue = nationTongue(ctx.languages, emp, species);
  const given = heir?.person.name || knownGiven || speak(rng, tongue, 'given');
  const source = nameSource(ctx.languages, emp, species);
  let nameIn = heir ? heir.person.nameIn : knownGiven ? person!.nameIn : source;
  let name = given;
  if (kind === 'hereditary') {
    // Royal houses reuse names, so regnal numbers count within the realm
    const regnal = rulers.filter((r) => r.house === house).map((r) => r.name.split(' ')[0]);
    const base = !person && !heir && regnal.length > 0 && rng.chance(0.45) ? rng.pick(regnal) : given;
    if (base !== given) nameIn = rulers.find((r) => r.name.split(' ')[0] === base)?.nameIn;
    const count = rulers.filter((r) => r.name.split(' ')[0] === base).length;
    name = count > 0 ? `${base} ${roman(count + 1)}` : base;
  } else if (kind === 'gestalt') {
    name = `${shortNationName(emp.name)} ${ordinalWord(rulers.length + 1)}`;
  } else {
    name = heir ? `${given} ${heir.house.name}` : person?.name || `${given} ${speakFamily(rng, tongue, given)}`;
  }

  const ruler: Ruler = {
    id: `${emp.id}-r${rulers.length}`,
    name,
    ...(kind !== 'gestalt' && { nameIn, familyIn: heir ? heir.house.nameIn : (house && rulers.find((r) => r.house === house)?.familyIn) || nameIn }),
    title: titleOf(rng, emp, tongue, name.split(' ')[0]),
    house: kind === 'hereditary' ? heir?.house.name ?? house ?? (knownHouse.join(' ') || speak(rng, tongue, 'family')) : null,
    traits,
    accededYear: year,
    endedYear: null,
    exit: null,
    ...(person?.office && { formerOffice: person.office }),
    // Those whose lives are on record rule for as long as they live
    naturalEnd: heir && kind === 'hereditary' ? Math.max(heir.person.until, year + 1) : Math.min(year + tenure, heir ? Math.max(heir.person.until, year + 1) : Infinity),
    systemsAtStart: ctx.empireSystems.get(emp.id)?.size ?? 1,
    systemsAtEnd: null,
  };
  rulers.push(ruler);
  if (heir) seat(ctx, emp, ruler, heir, year);
  else if (kind === 'hereditary' || (kind !== 'gestalt' && emp.status === 'Active' && ctx.houseRng.chance(kind === 'strongman' ? 0.3 : 0.03))) {
    const [givenOnly, ...rest] = name.split(' ');
    const until = kind === 'elected' ? year + Math.round(life * ctx.houseRng.range(0.24, 0.5)) : ruler.naturalEnd;
    seat(ctx, emp, ruler, foundHouse(ctx, emp, year, { name: givenOnly, house: ruler.house ?? rest.join(' '), trait: first, until, nameIn }), year);
  }
  return ruler;
}

function roman(n: number): string {
  const table: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of table) while (n >= v) { out += s; n -= v; }
  return out;
}

export function endReign(ctx: HistoryContext, emp: Empire, year: number, exit: RulerExit) {
  const r = currentRuler(emp);
  if (!r) return;
  r.endedYear = Math.max(r.accededYear, year);
  r.exit = exit;
  r.systemsAtEnd = ctx.empireSystems.get(emp.id)?.size ?? 0;
  const house = houseOf(ctx, r.houseId), person = house?.people.find((p) => p.id === r.personId);
  // Whoever still held office that year was alive in it
  if (person && person.until < r.endedYear) {
    person.until = r.endedYear;
    if (person.died !== null) person.died = r.endedYear;
  }
  if (house && person && (exit === 'Died in office' || exit === 'Assassinated')) die(ctx, house, person, r.endedYear, exit === 'Assassinated' ? 'Assassinated in office' : undefined);
}

/** Elected rulers whose life is on record may not live to the end of their term. */
function diedInOffice(ctx: HistoryContext, r: Ruler): boolean {
  const person = houseOf(ctx, r.houseId)?.people.find((p) => p.id === r.personId);
  return !!person && person.until <= r.naturalEnd;
}

/** Finds a ruler for a throne whose family has died out, and tells the story of where they came from. */
function fillThrone(ctx: HistoryContext, actions: EpochActions, emp: Empire, old: Ruler, when: number, year: number): Ruler {
  const { rng } = ctx;
  const gone = houseOf(ctx, old.houseId);
  const abroad = gone ? kinAbroad(ctx, gone, when) : [];
  const died = `${old.title} ${rulerName(old)} died in Year ${when}, the last of House ${old.house}. `;
  const at = { empireId: emp.id, systemId: emp.capitalSystemId };
  const why = [{ text: 'A ruler without living heirs' }, ...(gone?.people.some((p) => p.lost !== undefined) ? [{ text: 'Relatives who had vanished' }] : gone?.feuds.length ? [{ text: 'Deaths in old feuds' }] : [])];
  const kin = abroad[0], home = kin && ctx.empireById.get(kin.house.empireId)!;
  if (kin && rng.chance(0.6)) {
    const next = enthrone(ctx, emp, when, null, undefined, branchHouse(ctx, emp, kin, when));
    pushEvent(ctx, year, 'dynasty', `End of House ${old.house}`, died + ctx.phrases.pick('line-kin', [
      `The crown of ${emp.name} passed through an old marriage to ${next.name}, a relative from House ${kin.house.name} of ${home!.name}, who founded House ${next.house}.`,
      `Genealogists traced the nearest living descendant to the court of ${home!.name}. ${next.name} of House ${kin.house.name} accepted the throne of ${emp.name}.`,
    ]), { ...at, secondaryEmpireId: home!.id, causes: why });
    return next;
  }
  const back = pretenderOf(ctx, emp, when);
  const chosen = back ? null : findCandidate(ctx, emp, 0.7);
  const next = enthrone(ctx, emp, when, null, chosen ? promote(emp, chosen, when) : undefined, back);
  pushEvent(ctx, year, 'dynasty', `End of House ${old.house}`, died + (back
    ? `${next.name} of House ${next.house}, whose family had held the throne of ${emp.name} before, was recalled to take it.`
    : ctx.phrases.pick('line-new', [
        `The council of ${emp.name} offered the crown to ${next.name}${next.formerOffice ? `, ${next.formerOffice}` : ''}, and House ${next.house} took the throne.`,
        `With no heir on record, the fleet and the treasury of ${emp.name} settled on ${next.name}${next.formerOffice ? `, ${next.formerOffice}` : ''}, head of House ${next.house}.`,
      ])), { ...at, causes: why });
  // Relatives abroad who were passed over may come to take what they consider theirs
  if (kin && home && isNation(home) && isNation(emp) && !actions.areInSameBloc(home, emp) && !warBetween(ctx, home.id, emp.id) && rng.chance(0.45 + ctx.config.aggressionFactor * 0.5)) {
    openFeud(ctx, kin.house, houseOf(ctx, next.houseId)!, when, `the empty throne of ${emp.name}`);
    declareWar(ctx, actions, home, emp, year, 'Succession');
  }
  return next;
}

/** After a succession war is won, the loser gets a ruler from the winner's family. */
export function installClaimant(ctx: HistoryContext, winner: Empire, loser: Empire, year: number): string | null {
  const house = houseOf(ctx, currentRuler(winner)?.houseId), old = currentRuler(loser);
  if (!house || !old || successionOf(loser) !== 'hereditary') return null;
  const theirs = houseOf(ctx, old.houseId);
  const top = house.people.find((p) => p.id === currentRuler(winner)!.personId)!;
  const heir = rivalOf(ctx, house, top, heirOf(ctx, winner, currentRuler(winner)!, year)?.person, year);
  if (!heir) return null;
  endReign(ctx, loser, year, 'Overthrown');
  const next = enthrone(ctx, loser, year, null, undefined, branchHouse(ctx, loser, heir, year));
  if (theirs) openFeud(ctx, houseOf(ctx, next.houseId)!, theirs, year, `the throne of ${loser.name}`);
  return `${next.name} of House ${next.house}`;
}

/** A relative who will not wait for the throne. Children on it are in the most danger. */
function familyCoup(ctx: HistoryContext, emp: Empire, year: number): boolean {
  const old = currentRuler(emp)!, house = houseOf(ctx, old.houseId);
  const top = house?.people.find((p) => p.id === old.personId);
  if (!house || !top) return false;
  const minor = (old.regentUntil ?? 0) > year - 25;
  const chance = 0.006 + (minor ? 0.07 : 0) + (emp.governmentSubType === 'Celestial Sultanate' ? 0.015 : 0) + (emp.unrest ?? 0) / 900;
  if (!ctx.houseRng.chance(chance)) return false;
  const when = ctx.houseRng.int(Math.max(old.accededYear + 1, year - 24), Math.max(old.accededYear + 1, year));
  const killer = rivalOf(ctx, house, top, undefined, when);
  if (!killer || when > year || killer.person.until <= year) return false;
  const heirs = house.people.filter((p) => p.parents?.includes(top.id) && p !== killer.person && presentAt(p, when));
  endReign(ctx, emp, when, 'Assassinated');
  const next = enthrone(ctx, emp, when, null, undefined, killer);
  for (const p of heirs) if (ctx.houseRng.chance(0.6)) die(ctx, house, p, when, `Killed by order of ${next.name}`);
  addUnrest(emp, 9, 'A murder in the ruling family');
  const kin = killer.person.parents?.includes(top.id) ? 'child' : 'sibling';
  pushEvent(ctx, year, 'dynasty', `Murder of ${old.title} ${old.name}`, ctx.phrases.pick('kinslaying', [
    `${old.name} of ${emp.name} was found dead in Year ${when}. ${next.title} ${next.name}, a ${kin}, took the throne the same day${heirs.length ? ' and had the rest of the immediate family detained' : ''}.`,
    `In Year ${when}, household troops loyal to ${next.name} assassinated ${old.name}, their ${kin === 'child' ? 'parent' : 'sibling'}, and secured the palace complex of ${emp.name}.`,
    `After ${old.name} died in Year ${when} under disputed circumstances, ${next.name}, a ${kin} of the late ruler, assumed power as ${next.title} of ${emp.name} and terminated the investigation.`,
  ]), { empireId: emp.id, systemId: emp.capitalSystemId, causes: [{ text: `${next.name} would not wait to inherit` }, { text: `A reign of ${when - old.accededYear} years` }] });
  return true;
}

const FLIP = { Authoritarian: 'Egalitarian', Egalitarian: 'Authoritarian', Militarist: 'Pacifist', Pacifist: 'Militarist' } as const;

/** Nations founded during this epoch get their first ruler at once, in case history ends here. */
export function seatFounders(ctx: HistoryContext, year: number) {
  for (const emp of ctx.empires) {
    emp.technologies ??= [];
    if (!emp.crisisId && emp.status !== 'Extinct' && !currentRuler(emp)) enthrone(ctx, emp, Math.max(emp.foundedYear, year - 25), null);
  }
}

/** Marks the end of a reign that changed the nation. */
function passing(ctx: HistoryContext, emp: Empire, old: Ruler, next: Ruler, epithet: string | null, when: number, year: number) {
  if (epithet === 'the Great' || epithet === 'the Conqueror') {
    pushEvent(
      ctx,
      year,
      'dynasty',
      `Passing of ${old.name} ${epithet}`,
      ctx.phrases.pick('great-ruler', [
        `${old.title} ${old.name} had inherited ${plural(old.systemsAtStart, 'system')} and left ${emp.name} with ${old.systemsAtEnd}. ${next.title} ${next.name} had the harder task of keeping them.`,
        `During ${old.name}'s ${when - old.accededYear}-year tenure, ${emp.name} expanded from ${plural(old.systemsAtStart, 'system')} to ${old.systemsAtEnd}. ${next.title} ${next.name} inherited the overstretched frontier.`,
        `${old.title} ${old.name} died having added ${old.systemsAtEnd! - old.systemsAtStart} systems to ${emp.name}. ${next.title} ${next.name} succeeded to the office.`,
      ]),
      { empireId: emp.id, systemId: emp.capitalSystemId, causes: whyLarge(ctx, emp, year) }
    );
  }
}

/** Runs every succession, coup, and revolution that falls within the epoch ending in `year`. */
export function stepLeaders(ctx: HistoryContext, actions: EpochActions, year: number) {
  const { rng } = ctx;
  for (const emp of [...ctx.empires]) {
    // Behind closed borders one quiet ruler follows another
    const quiet = emp.status === 'Fallen';
    if (emp.crisisId || emp.status === 'Extinct') continue;
    // Nations from the map editor and from older saves have no ruler yet
    if (!currentRuler(emp)) enthrone(ctx, emp, Math.max(emp.foundedYear, year - 25), null);
    const kind = successionOf(emp);
    const at = { empireId: emp.id, systemId: emp.capitalSystemId };

    if (!quiet && kind === 'hereditary') familyCoup(ctx, emp, year);

    // Governments fall when unrest outlasts the patience of the street
    const unrest = emp.unrest ?? 0;
    // A strong faction with nothing left to hope for does not wait for the street
    const plot = quiet || kind === 'gestalt' ? null : malcontents(ctx, emp);
    const scheme = plot && plot.power >= 0.16 && plot.faction.approval < 26 ? plot.power * plot.anger * 0.22 : 0;
    if (!quiet && kind !== 'gestalt' && (unrest >= 20 || scheme > 0) && rng.chance((unrest >= 20 ? (unrest - 12) / 75 : 0) + scheme)) {
      const old = currentRuler(emp)!;
      const when = rng.int(Math.max(old.accededYear, year - 24), year);
      const murdered = rng.chance(0.35);
      endReign(ctx, emp, when, murdered ? 'Assassinated' : 'Overthrown');
      const fallen = houseOf(ctx, old.houseId);
      // An older family may have been waiting for exactly this
      const found = kind === 'hereditary' && scheme === 0 && rng.chance(hasStronghold(ctx, emp) ? 0.8 : 0.4) ? pretenderOf(ctx, emp, when) : null;
      const back = found && { ...found, since: found.house.outSince ?? found.house.foundedYear };
      const usurper = back ? null : findUsurper(ctx, emp, scheme > 0 ? plot!.faction.id : undefined);
      emp.plotters = scheme > 0 ? plot!.faction.id : undefined;
      const next = enthrone(ctx, emp, when, null, usurper ? promote(emp, usurper, when) : undefined, back);
      if (fallen) {
        purge(ctx, fallen, when, murdered ? 0.5 : 0.25);
        const rising = houseOf(ctx, next.houseId);
        if (rising) openFeud(ctx, fallen, rising, when, `the fall of ${old.title} ${old.name}`);
      }
      const causes = reasons(scheme > 0 && { text: `A plot by the ${plot!.faction.name}` }, ills(emp));
      addUnrest(emp, -14);
      let change = '';
      const ethic = emp.ethics.find((e): e is keyof typeof FLIP => e in FLIP);
      if (scheme > 0) {
        change = ` The ${plot!.faction.name} had planned it for years.${rng.chance(0.6) ? adoptValues(emp, plot!.faction.kind) : ''}`;
      } else if (ethic && rng.chance(0.4)) {
        emp.ethics = emp.ethics.map((e) => (e === ethic ? FLIP[ethic] : e));
        change = ` The new order was openly ${FLIP[ethic].toLowerCase()} where the old had been ${ethic.toLowerCase()}.`;
      }
      change += guardAt(ctx, emp, year, murdered, old.name);
      pushEvent(
        ctx,
        year,
        'dynasty',
        back ? `Restoration of House ${back.house.name}` : murdered ? `Assassination of ${old.title} ${old.name}` : `The Fall of ${old.title} ${old.name}`,
        back
          ? ctx.phrases.pick('restoration', [
              `${old.name} of House ${old.house} ${murdered ? 'was killed' : 'was driven out'} in Year ${when}, and the garrisons of ${emp.name} sent for ${next.name}. House ${back.house.name}, out of power since Year ${back.since}, had the throne again.`,
              `House ${back.house.name} had lost ${emp.name} in Year ${back.since} and never dropped its claim. When the government of ${old.name} collapsed in Year ${when}, ${next.name} landed at the capital and was crowned ${next.title}.`,
            ]) + change
          : usurper
          ? ctx.phrases.pick('usurper', [
              `${next.name} moved loyal squadrons from ${landName(usurper.division)} into the capital system of ${emp.name} in Year ${when}, and the defense grid stood down. ${old.name} ${murdered ? 'was killed during the takeover' : 'fled off-world'}, and ${next.name} assumed office as ${next.title}.${change}`,
              `Drawing on the fleet and tax base of ${landName(usurper.division)}, ${usurper.division.holder.title} ${next.name} staged a coup against ${old.name} in Year ${when}. Capital garrisons ${murdered ? 'executed the deposed ruler' : 'backed the takeover'}, installing ${next.name} as ${next.title} of ${emp.name}.${change}`,
              `The regional command of ${landName(usurper.division)} broke with ${old.title} ${old.name} in Year ${when}, and neighboring garrisons followed. By year's end ${old.name} was ${murdered ? 'dead' : 'in exile'} and ${next.name} held power as ${next.title} of ${emp.name}.${change}`,
            ])
          : ctx.phrases.pick('coup', [
          `Crowds and mutinous garrisons ended the rule of ${old.name} over ${emp.name} in Year ${when}. ${next.title} ${next.name} took power.${change}`,
          `Strikes, ration riots, and officer defections brought down ${old.name} in Year ${when}. ${next.name} took control of ${emp.name} as ${next.title}.${change}`,
          `After ${when - old.accededYear < 2 ? 'less than a year' : `${when - old.accededYear} years`} in office, ${old.name} lost the backing of the capital garrison and home fleet of ${emp.name}. ${next.title} ${next.name} took power.${change}`,
        ]),
        { ...at, causes }
      );
      continue;
    }

    let guard = 0;
    while (guard++ < 6) {
      const old = currentRuler(emp)!;
      if (old.naturalEnd > year) break;
      const when = Math.max(old.accededYear, old.naturalEnd);
      endReign(ctx, emp, when, kind === 'gestalt' ? 'Superseded' : kind === 'elected' && !diedInOffice(ctx, old) ? 'Term ended' : 'Died in office');
      const epithet = rulerEpithet(old);
      const size = ctx.empireSystems.get(emp.id)?.size ?? 0;

      if (!quiet && (kind === 'hereditary' || kind === 'strongman')) {
        const line = houseOf(ctx, old.houseId), top = line?.people.find((p) => p.id === old.personId);
        const heir = heirOf(ctx, emp, old, when);
        const sibling = kind === 'hereditary' && line && top ? rivalOf(ctx, line, top, heir?.person, when) : null;
        // A child or a crowd of grown siblings makes a clear law less clear
        const young = heir && when - heir.person.born < lifespan(ctx.species.find((s) => s.id === emp.speciesId)) * 0.18;
        const law = kind === 'strongman' ? 0.16 : 0.05 + (young ? 0.1 : 0) + (sibling && emp.governmentSubType === 'Celestial Sultanate' ? 0.14 : 0);
        const disputed = (kind === 'strongman' || heir) && rng.chance(law + unrest / 260);
        if (disputed) {
          const taker = kind === 'hereditary' ? (sibling && rng.chance(0.55) ? sibling : rng.chance(0.35) ? pretenderOf(ctx, emp, when) : null) : null;
          const next = enthrone(ctx, emp, when, null, undefined, taker);
          const victor = houseOf(ctx, next.houseId);
          if (line && victor && kind === 'hereditary') openFeud(ctx, line, victor, when, `the succession of Year ${when} in ${emp.name}`);
          const passed = heir && heir.person !== taker?.person ? heir : null;
          const quarrelled = reasons(
            !!young && { text: `An heir who was only ${when - heir!.person.born}` },
            !!sibling && { text: 'Grown siblings with claims of their own' },
            kind === 'strongman' && { text: 'No law to say who came next' },
            ills(emp, 2),
            kind === 'hereditary' && !young && !sibling && { text: 'A law of succession with more than one reading' },
          );
          addUnrest(emp, 14, 'A disputed succession');
          const splitLately = ctx.events.some((e) => e.empireId === emp.id && e.secondaryEmpireId && year - e.year < 500 && e.title.includes('Succession Crisis in'));
          const rebel = size >= 12 && !splitLately && rng.chance(0.25 + ctx.config.aggressionFactor * 0.3)
            ? actions.secede(emp, 0.35, 'Civil War', passed && presentAt(passed.person, year) ? null : undefined)
            : null;
          if (rebel && !currentRuler(rebel) && passed && presentAt(passed.person, year)) {
            // The one who was passed over leads the provinces that stayed loyal to the law
            // and takes the family name along, whatever the new nation calls its ruler
            enthrone(ctx, rebel, year, null, undefined, branchHouse(ctx, rebel, passed, year));
          }
          const rival = rebel && currentRuler(rebel);
          const died = `${old.title} ${rulerName(old)} died in Year ${when} with no undisputed successor. `;
          if (!rebel) {
            // The one that split the nation is the one people remember
            if (splitLately) continue;
            const winner = `${next.title} ${next.name}`;
            chronicleSeries(ctx, year, emp, {
              kind: 'succession', category: 'dynasty', systemId: emp.capitalSystemId, causes: quarrelled,
              once: () => [`Succession Crisis in ${emp.name}`, next.house && next.house === old.house
                ? ctx.phrases.pick('disputed-kin', [
                    `${died}Although succession law favored ${passed?.person.name ?? 'the eldest child'}, ${winner} secured the household guard and forced a retroactive amendment confirming the claim.`,
                    `${died}House ${old.house} split over the inheritance, and ${winner} took the capital ahead of ${passed?.person.name ?? 'an older sibling'}.`,
                  ])
                : next.house
                ? ctx.phrases.pick('disputed-house', [
                    `${died}House ${old.house ?? 'of the old line'} lost the throne to House ${next.house}, and ${winner} spent the first years of the reign rooting out the losing side.`,
                    `${died}Three competing succession instruments were filed with the court. ${winner} of House ${next.house} secured the capital with orbital marines.`,
                    `${died}Backed by creditors who had financed the treasury of ${emp.name} for a century, ${winner} of House ${next.house} claimed the throne.`,
                  ])
                : ctx.phrases.pick('disputed', [
                    `${died}${winner} came out on top after a season of arrests.`,
                    `${died}Four rival claimants issued competing orders across ${emp.name} until ${winner} secured the fleet command codes.`,
                    `${died}Rival blocs backed ${winner} as a compromise candidate; once sworn in, ${winner} purged both factions.`,
                    `${died}${winner} pushed an emergency confirmation through the council before rival delegates reached the capital.`,
                  ])],
              many: (n, since) => [`Disputed Successions in ${emp.name}`, ctx.phrases.pick('disputed-many', [
                `Between Year ${since} and Year ${year}, ${emp.name} changed hands by dispute ${n} times. ${winner} was the latest to win one.`,
                `No heir in ${emp.name} was safe from Year ${since} on. By Year ${year} the throne had been fought over ${n} times, the last time by ${winner}.`,
                `Between Year ${since} and Year ${year}, ${emp.name} suffered ${n} contested transfers of power, each accompanied by purges and fleet standoffs. ${winner} prevailed in the latest.`,
              ])],
            });
            continue;
          }
          pushEvent(
            ctx,
            year,
            'dynasty',
            `Succession Crisis in ${emp.name}`,
            died +
              `${next.house ? `House ${next.house}` : next.name} held the capital, but ${rival ? `${rival.name}${rival.formerOffice ? `, ${rival.formerOffice},` : ''} claimed it too` : 'the outer provinces crowned their own candidate'} and broke away with part of the nation as ${rebel.name}.`,
            { ...at, secondaryEmpireId: rebel.id, causes: quarrelled }
          );
          // The death comes before the secession it causes
          ctx.events.splice(-2, 2, ctx.events[ctx.events.length - 1], ctx.events[ctx.events.length - 2]);
          continue;
        }
      }
      if (kind === 'hereditary') {
        const heir = heirOf(ctx, emp, old, when);
        if (!heir && !quiet) { fillThrone(ctx, actions, emp, old, when, year); continue; }
        // Electors sometimes turn to another of the great families
        const other = heir && emp.governmentSubType === 'Electoral Empire' && rng.chance(0.25) ? pretenderOf(ctx, emp, when) : null;
        if (heir && (other || emp.governmentSubType !== 'Electoral Empire' || rng.chance(0.55))) {
          passing(ctx, emp, old, enthrone(ctx, emp, when, null, undefined, other ?? heir), epithet, when, year);
          continue;
        }
      } else if (kind !== 'gestalt' && !quiet) {
        const heir = heirOf(ctx, emp, old, when);
        const known = heir && rng.chance(kind === 'strongman' ? 0.45 : 0.1) ? heir : kind === 'elected' && rng.chance(0.08) ? pretenderOf(ctx, emp, when) : null;
        if (known) { passing(ctx, emp, old, enthrone(ctx, emp, when, null, undefined, known), epithet, when, year); continue; }
      }
      // Princes of an electoral empire choose one of their own; elsewhere it helps to have run something
      const elective = emp.governmentSubType === 'Electoral Empire';
      const chosen = quiet || kind === 'gestalt' || (kind === 'hereditary' && !elective) ? null : findCandidate(ctx, emp, elective ? 0.8 : 0.55);
      const next = chosen
        ? enthrone(ctx, emp, when, null, promote(emp, chosen, when))
        : enthrone(ctx, emp, when, old.house);
      passing(ctx, emp, old, next, epithet, when, year);
    }

    const has = (t: RulerTrait) => rulerHas(emp, t);
    addUnrest(emp, (has('Reformer') ? -4 : 0) + (has('Tyrant') ? 3 : 0) + (has('Inept') ? 3 : 0), has('Tyrant') ? 'A tyrant in power' : 'An inept ruler');
  }
}
