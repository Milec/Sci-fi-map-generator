import { mutiny } from './armies';
import type { Empire, GalaxyConfig, GalaxyData, Intervention, InterventionKind } from '../types/galaxy';
import { beginDarkAge, beginGoldenAge, inAge } from './ages';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { plural } from './narrative';
import { pairKey } from './util';
import { beginFaith } from './culture';
import { forceDefault } from './finance';
import { forceAffair } from './diplomacy';
import { forceFailure } from './companies';
import { reform } from './law';
import { activeInvasion, beginInvasion, beginPlague } from './crises';
import { currentRuler, endReign, enthrone } from './leaders';
import { heirOf } from './dynasties';
import { learn, hasTech, TECHNOLOGIES } from './technology';
import { declareWar, endWar, warBetween } from './warfare';

/** Changes a person makes to history. They are part of a map's settings, so the same ones always lead to the same galaxy. */

export const INTERVENTIONS: Record<InterventionKind, { label: string; about: string; needs: ('nation' | 'target' | 'technology')[] }> = {
  ruler: { label: 'Kill a ruler', about: 'The current ruler is assassinated and replaced immediately.', needs: ['nation'] },
  war: { label: 'Start a war', about: 'One nation attacks another, even if they were friends.', needs: ['nation', 'target'] },
  peace: { label: 'Make peace', about: 'A war ends where it stands, with a long truce.', needs: ['nation', 'target'] },
  technology: { label: 'Give a technology', about: 'A nation learns something ahead of its time.', needs: ['nation', 'technology'] },
  split: { label: 'Split a nation', about: 'Provinces break away, and the rest fights to get them back.', needs: ['nation'] },
  golden: { label: 'Begin a golden age', about: 'A century or more of learning and calm.', needs: ['nation'] },
  dark: { label: 'Begin a dark age', about: 'Knowledge is lost and provinces drift away.', needs: ['nation'] },
  plague: { label: 'Release a plague', about: 'It starts at a nation’s capital and follows the trade lanes.', needs: ['nation'] },
  invasion: { label: 'Send an invasion', about: 'A swarm or a machine revolt threatens everyone.', needs: [] },
  prophet: { label: 'Send a prophet', about: 'Someone on one of a nation’s worlds begins to teach a new faith.', needs: ['nation'] },
  reform: { label: 'Reform the law', about: 'A nation gives up the harshest of its laws.', needs: ['nation'] },
  mutiny: { label: 'Start a mutiny', about: 'A nation’s best known army mutinies and goes home.', needs: ['nation'] },
  crash: { label: 'Bankrupt a state', about: 'A nation stops paying its debts, and its lenders suffer with it.', needs: ['nation'] },
  scandal: { label: 'Expose a spy ring', about: 'A nation finds agents of another at work in its capital.', needs: ['nation', 'target'] },
  failure: { label: 'Bring down a company', about: 'The largest company of a nation fails overnight.', needs: ['nation'] },
};

/** Nations alive in a given year, largest first, with the number of systems they held. */
export function nationsIn(g: GalaxyData, year: number): { nation: Empire; systems: number }[] {
  const snap = [...g.snapshots].reverse().find((s) => s.year <= year);
  if (!snap) return [];
  const held = new Map<string, number>();
  for (const id of Object.values(snap.systemOwners)) if (id) held.set(id, (held.get(id) ?? 0) + 1);
  return g.empires
    .filter((e) => !e.crisisId && snap.empireStatus[e.id] === 'Active' && held.has(e.id))
    .map((nation) => ({ nation, systems: held.get(nation.id)! }))
    .sort((a, b) => b.systems - a.systems);
}

/** Technologies a nation could be handed in a given year. */
export function giftsFor(emp: Empire, year: number): string[] {
  const known = new Set((emp.technologies ?? []).filter((t) => t.year <= year).map((t) => t.id as string));
  return Object.keys(TECHNOLOGIES).filter((id) => {
    const def = TECHNOLOGIES[id as keyof typeof TECHNOLOGIES];
    return !known.has(id) && !(def.rulesOut && known.has(def.rulesOut));
  });
}

/** The wars a nation was fighting as a principal in a given year, by enemy. */
export const foesIn = (g: GalaxyData, id: string, year: number): string[] =>
  (g.wars ?? [])
    .filter((w) => w.startYear <= year && (w.endYear === null || w.endYear > year) && (w.aggressorId === id || w.defenderId === id))
    .map((w) => (w.aggressorId === id ? w.defenderId : w.aggressorId));

export function describeIntervention(g: Pick<GalaxyData, 'empires'>, iv: Intervention): string {
  const name = (id?: string) => g.empires.find((e) => e.id === id)?.name ?? 'a nation';
  const n = name(iv.nation);
  switch (iv.kind) {
    case 'ruler': return `the ruler of ${n} died`;
    case 'war': return `${n} attacked ${name(iv.target)}`;
    case 'peace': return `${n} and ${name(iv.target)} made peace`;
    case 'technology': return `${n} learned ${TECHNOLOGIES[iv.target as keyof typeof TECHNOLOGIES]?.name ?? 'something new'}`;
    case 'split': return `${n} broke apart`;
    case 'golden': return `${n} entered a golden age`;
    case 'dark': return `${n} fell into a dark age`;
    case 'plague': return `a plague broke out in ${n}`;
    case 'invasion': return 'an invasion began';
    case 'prophet': return `a new faith began in ${n}`;
    case 'reform': return `${n} reformed its laws`;
    case 'mutiny': return `an army of ${n} mutinied`;
    case 'crash': return `${n} went bankrupt`;
    case 'scandal': return `${n} exposed a spy ring run by ${name(iv.target)}`;
    case 'failure': return `the largest company of ${n} failed`;
  }
}

/** Settings with one more change. Later changes go, because they were made to a history that no longer happens. */
export const withIntervention = (c: GalaxyConfig, iv: Intervention): GalaxyConfig => ({
  ...c,
  interventions: [...(c.interventions ?? []).filter((x) => x.year <= iv.year), iv],
});

export function withoutInterventions({ interventions: _i, ...rest }: GalaxyConfig): GalaxyConfig {
  return rest;
}

/** Whether two maps tell the same history before a year. */
export function samePast(a: GalaxyData, b: GalaxyData, year: number): boolean {
  // Entries that stand for something repeated are still being rewritten in later years
  const past = (g: GalaxyData) => g.events.filter((e) => e.year < year && !e.series).map((e) => `${e.year}:${e.title}`).join('|');
  const at = (g: GalaxyData) => g.snapshots.find((s) => s.year === year)?.systemOwners;
  const [x, y] = [at(a), at(b)];
  return !!x && !!y && past(a) === past(b) && a.systems.every((s) => x[s.id] === y[s.id]);
}

/** Applies whatever was changed in the 25 years before `year`. */
export function applyInterventions(ctx: HistoryContext, actions: EpochActions, year: number) {
  for (const iv of ctx.config.interventions ?? []) {
    if (iv.year < year - 25 || iv.year >= year) continue;
    const before = ctx.events.length;
    apply(ctx, actions, iv);
    for (const ev of ctx.events.slice(before)) ev.changed = true;
  }
}

function apply(ctx: HistoryContext, actions: EpochActions, iv: Intervention) {
  const { year } = iv;
  if (iv.kind === 'invasion') {
    if (!activeInvasion(ctx.crises)) beginInvasion(ctx, actions, year);
    return;
  }
  const emp = ctx.empireById.get(iv.nation ?? '');
  if (!emp || !isNation(emp) || !ctx.empireSystems.get(emp.id)?.size) return;
  const at = { empireId: emp.id, systemId: emp.capitalSystemId };
  const other = ctx.empireById.get(iv.target ?? '');

  switch (iv.kind) {
    case 'ruler': {
      const old = currentRuler(emp);
      if (!old) return;
      const heir = heirOf(ctx, emp, old, year);
      endReign(ctx, emp, year, 'Assassinated');
      const next = enthrone(ctx, emp, year, null, undefined, heir);
      addUnrest(emp, 16, 'Agitators in the provinces');
      pushEvent(ctx, year, 'dynasty', `The Night ${old.title} ${old.name} Died`, ctx.phrases.pick('changed-ruler', [
        `${old.name} died of an apparent cardiac arrest in Year ${year}; autopsy records were sealed. ${next.title} ${next.name} assumed control of ${emp.name} the same morning.`,
        `${old.name} died from a fast-acting toxin at a state reception in Year ${year}. Security forces locked down the capital while ${next.name} was sworn in as ${next.title} of ${emp.name}.`,
        `The orbital shuttle carrying ${old.name} lost containment during reentry in Year ${year}, leaving no survivors. ${emp.name} installed ${next.name} as ${next.title}.`,
      ]), at);
      return;
    }
    case 'war': {
      if (!other || other === emp || !isNation(other) || warBetween(ctx, emp.id, other.id)) return;
      actions.breakTies(emp, other);
      const key = pairKey(emp.id, other.id);
      ctx.warGrievances.set(key, Math.min(-25, ctx.warGrievances.get(key) ?? 0));
      declareWar(ctx, actions, emp, other, year);
      return;
    }
    case 'peace': {
      const war = other && warBetween(ctx, emp.id, other.id);
      if (!war) return;
      endWar(ctx, war, year, 'White peace', 'Both sides stopped where they stood', 150);
      ctx.warGrievances.delete(pairKey(emp.id, other.id));
      pushEvent(ctx, year, 'diplomacy', `The Sudden Peace of Year ${year}`,
        `Back-channel envoys of ${emp.name} and ${other.name} signed a ceasefire without informing fleet command. ${war.name} ended the next morning with battle groups still on station.`,
        { ...at, secondaryEmpireId: other.id, warId: war.id });
      return;
    }
    case 'technology': {
      const id = iv.target as keyof typeof TECHNOLOGIES;
      const def = TECHNOLOGIES[id];
      if (!def || hasTech(emp, id) || (def.rulesOut && hasTech(emp, def.rulesOut))) return;
      learn(ctx, emp, id, year);
      // It teaches them a little about everything around it
      emp.techLevel += 2;
      pushEvent(ctx, year, 'technology', `The ${def.name} Papers`,
        `Unattributed technical schematics for ${def.name} surfaced in the research archives of ${emp.name} in Year ${year}, complete with fabrication tolerances and test data.`, at);
      return;
    }
    case 'split': {
      ctx.forced = true;
      actions.secede(emp, 0.45, 'Civil War');
      ctx.forced = false;
      return;
    }
    case 'golden':
      if (!inAge(emp, 'Golden', year)) beginGoldenAge(ctx, emp, year);
      return;
    case 'dark':
      if (!inAge(emp, 'Dark', year)) beginDarkAge(ctx, emp, year);
      return;
    case 'plague':
      beginPlague(ctx, year, emp.capitalSystemId);
      return;
    case 'prophet': {
      const homes = ctx.habitablePlanets.filter(({ planet: p }) => p.colonyEmpireId === emp.id && p.populationBillions > 0).map((x) => ({ ...x, empire: emp }));
      if (homes.length && emp.authority !== 'Gestalt') beginFaith(ctx, emp, homes, year);
      return;
    }
    case 'reform':
      reform(ctx, emp, year);
      return;
    case 'mutiny': {
      const a = emp.authority === 'Gestalt' ? null : mutiny(ctx, emp);
      if (!a) return;
      addUnrest(emp, 15, `The mutiny of the ${a.name}`);
      const wins = a.honors.filter((h) => h.won).length;
      pushEvent(ctx, year, 'politics', `Mutiny of the ${a.name}`, ctx.phrases.pick('changed-mutiny', [
        `The ${a.name}, raised in Year ${a.raised}, shut its officers in a cargo hold and voted to go home. ${emp.name} struck its number from the rolls.`,
        `Ordered to fire on a food queue, the ${a.name} turned its guns on its own headquarters. ${emp.name} never raised it again.`,
      ]) + (wins ? ` It had won ${plural(wins, 'battle')}.` : ''), { ...at, causes: [{ text: 'Orders that soldiers would not carry out' }] });
      return;
    }
    case 'crash':
      forceDefault(ctx, emp, year);
      return;
    case 'scandal':
      if (other && other !== emp && isNation(other)) forceAffair(ctx, other, emp, year);
      return;
    case 'failure':
      forceFailure(ctx, emp, year);
  }
}
