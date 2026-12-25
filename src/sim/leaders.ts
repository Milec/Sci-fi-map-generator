import type { Empire, Ruler, RulerExit, RulerTrait, Species } from '../types/galaxy';
import type { EpochActions, HistoryContext } from './context';
import { chronicleSeries } from './ages';
import { addUnrest, pushEvent } from './context';
import { adoptValues, factionVoice, malcontents } from './factions';
import { ordinalWord, plural, shortNationName } from './narrative';
import { findCandidate, findUsurper, landName, promote } from './officials';
import { generateSyllableName } from './prng';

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

function traitWeights(emp: Empire): { value: RulerTrait; weight: number }[] {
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

function lifespan(sp: Species | undefined): number {
  if (sp?.traits.includes('Long-Lived')) return 210;
  if (sp?.archetype === 'Machine' || sp?.archetype === 'Lithoid') return 160;
  if (sp?.traits.includes('Cybernetic')) return 135;
  return 95;
}

/** Someone known before they came to power, usually as the holder of a high office. */
export interface Appointee {
  /** Empty for minds that have no names of their own */
  name: string;
  trait?: RulerTrait;
  office: string;
}

export function enthrone(ctx: HistoryContext, emp: Empire, year: number, house: string | null, person?: Appointee): Ruler {
  const { rng } = ctx;
  const kind = successionOf(emp);
  const life = lifespan(ctx.species.find((s) => s.id === emp.speciesId));
  const tenure =
    kind === 'gestalt'
      ? rng.int(220, 700)
      : kind === 'hereditary'
      ? rng.int(Math.round(life * 0.12), Math.round(life * 0.62))
      : kind === 'strongman'
      ? rng.int(12, Math.round(life * 0.45))
      : rng.int(8, 22);

  const first = person?.trait ?? rng.pickWeighted(traitWeights(emp));
  const traits: RulerTrait[] = [first];
  if (rng.chance(0.45)) {
    const second = rng.pickWeighted(traitWeights(emp).filter((t) => t.value !== first && t.value !== OPPOSED[first]));
    if (OPPOSED[second] !== first) traits.push(second);
  }

  const rulers = (emp.rulers ??= []);
  const [knownGiven, ...knownHouse] = person?.name.split(' ') ?? [];
  const given = knownGiven || generateSyllableName(rng);
  let name = given;
  if (kind === 'hereditary') {
    // Royal houses reuse names, so regnal numbers count within the realm
    const regnal = rulers.filter((r) => r.house === house).map((r) => r.name.split(' ')[0]);
    const base = !person && regnal.length > 0 && rng.chance(0.45) ? rng.pick(regnal) : given;
    const count = rulers.filter((r) => r.name.split(' ')[0] === base).length;
    name = count > 0 ? `${base} ${roman(count + 1)}` : base;
  } else if (kind === 'gestalt') {
    name = `${shortNationName(emp.name)} ${ordinalWord(rulers.length + 1)}`;
  } else {
    name = person?.name || `${given} ${generateSyllableName(rng)}`;
  }

  const ruler: Ruler = {
    id: `${emp.id}-r${rulers.length}`,
    name,
    title: rng.pick(TITLES[emp.governmentSubType ?? ''] ?? ['Leader']),
    house: kind === 'hereditary' ? house ?? (knownHouse.join(' ') || generateSyllableName(rng)) : null,
    traits,
    accededYear: year,
    endedYear: null,
    exit: null,
    ...(person?.office && { formerOffice: person.office }),
    naturalEnd: year + tenure,
    systemsAtStart: ctx.empireSystems.get(emp.id)?.size ?? 1,
    systemsAtEnd: null,
  };
  rulers.push(ruler);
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
}

const FLIP = { Authoritarian: 'Egalitarian', Egalitarian: 'Authoritarian', Militarist: 'Pacifist', Pacifist: 'Militarist' } as const;

/** Runs every succession, coup, and revolution that falls within the epoch ending in `year`. */
/** Nations founded during this epoch get their first ruler at once, in case history ends here. */
export function seatFounders(ctx: HistoryContext, year: number) {
  for (const emp of ctx.empires) {
    emp.technologies ??= [];
    if (!emp.crisisId && emp.status !== 'Extinct' && !currentRuler(emp)) enthrone(ctx, emp, Math.max(emp.foundedYear, year - 25), null);
  }
}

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
      const usurper = findUsurper(ctx, emp, scheme > 0 ? plot!.faction.id : undefined);
      emp.plotters = scheme > 0 ? plot!.faction.id : undefined;
      const next = enthrone(ctx, emp, when, null, usurper ? promote(emp, usurper, when) : undefined);
      addUnrest(emp, -14);
      let change = '';
      const ethic = emp.ethics.find((e): e is keyof typeof FLIP => e in FLIP);
      if (scheme > 0) {
        change = ` The ${plot!.faction.name} had planned it for years.${rng.chance(0.6) ? adoptValues(emp, plot!.faction.kind) : ''}`;
      } else if (ethic && rng.chance(0.4)) {
        emp.ethics = emp.ethics.map((e) => (e === ethic ? FLIP[ethic] : e));
        change = ` The new order was openly ${FLIP[ethic].toLowerCase()} where the old had been ${ethic.toLowerCase()}.`;
      }
      pushEvent(
        ctx,
        year,
        'dynasty',
        murdered ? `Assassination of ${old.title} ${old.name}` : `The Fall of ${old.title} ${old.name}`,
        usurper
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
        at
      );
      continue;
    }

    let guard = 0;
    while (guard++ < 6) {
      const old = currentRuler(emp)!;
      if (old.naturalEnd > year) break;
      const when = Math.max(old.accededYear, old.naturalEnd);
      endReign(ctx, emp, when, kind === 'gestalt' ? 'Superseded' : kind === 'elected' ? 'Term ended' : 'Died in office');
      const epithet = rulerEpithet(old);
      const size = ctx.empireSystems.get(emp.id)?.size ?? 0;

      if (!quiet && (kind === 'hereditary' || kind === 'strongman')) {
        const disputed = rng.chance((kind === 'hereditary' ? 0.1 : 0.16) + unrest / 260);
        if (disputed) {
          const next = enthrone(ctx, emp, when, null);
          addUnrest(emp, 14);
          const splitLately = ctx.events.some((e) => e.empireId === emp.id && e.secondaryEmpireId && year - e.year < 500 && e.title.includes('Succession Crisis in'));
          const rebel = size >= 12 && !splitLately && rng.chance(0.25 + ctx.config.aggressionFactor * 0.3)
            ? actions.secede(emp, 0.35, 'Civil War')
            : null;
          const rival = rebel && currentRuler(rebel);
          const died = `${old.title} ${rulerName(old)} died in Year ${when} with no undisputed successor. `;
          if (!rebel) {
            // The one that split the nation is the one people remember
            if (splitLately) continue;
            const winner = `${next.title} ${next.name}`;
            chronicleSeries(ctx, year, emp, {
              kind: 'succession', category: 'dynasty', systemId: emp.capitalSystemId,
              once: () => [`Succession Crisis in ${emp.name}`, next.house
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
            { ...at, secondaryEmpireId: rebel.id }
          );
          // The death comes before the secession it causes
          ctx.events.splice(-2, 2, ctx.events[ctx.events.length - 1], ctx.events[ctx.events.length - 2]);
          continue;
        }
      }
      // Princes of an electoral empire choose one of their own; elsewhere it helps to have run something
      const elective = emp.governmentSubType === 'Electoral Empire';
      const chosen = quiet || kind === 'gestalt' || (kind === 'hereditary' && !elective) ? null : findCandidate(ctx, emp, elective ? 0.8 : 0.55);
      const next = chosen
        ? enthrone(ctx, emp, when, null, promote(emp, chosen, when))
        : enthrone(ctx, emp, when, old.house);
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
          at
        );
      }
    }

    const has = (t: RulerTrait) => rulerHas(emp, t);
    addUnrest(emp, (has('Reformer') ? -4 : 0) + (has('Tyrant') ? 3 : 0) + (has('Inept') ? 3 : 0));
  }
}
