import { ills } from './finance';
import { reasons } from './causes';
import type { Empire, OfficialTie, OfficialTrait, RulerTrait } from '../types/galaxy';
import { chronicleSeries } from './ages';
import { partyLoyalty, sideOf } from './factions';
import { type Division, SUCCESSIONS, type SuccessionLaw, topDivisions } from './administration';
import type { EpochActions, HistoryContext } from './context';
import { addUnrest, isNation, pushEvent } from './context';
import { dominantSpecies } from './culture';
import { type Appointee, rulerHas } from './leaders';
import { plural, shortNationName } from './narrative';
import { aggressorSide, defenderSide, isOpen } from './warfare';
import { newsDays, selfRule } from './distance';
import { standOf, stateFaith } from './religion';
import { techEffects } from './technology';
import { clamp } from './util';

/**
 * What the holders of the largest divisions do with their power.
 *
 * Who holds an office is worked out in `administration.ts`. What is remembered here is how loyal
 * each of them is, and which of them left early. From that come rebellions, usurpers, defections,
 * and how well a nation is run.
 */

export const OFFICIAL_TRAIT_NOTES: Record<OfficialTrait, string> = {
  Able: 'Runs a productive, orderly territory',
  Loyal: 'Stands by the ruler in bad times',
  Ambitious: 'Wants a crown, and watches for a chance to take one',
  Corrupt: 'Steals from the territory and angers its people',
  Beloved: 'Keeps the people calm, and would be followed anywhere',
  Martial: 'Defends the territory well, and has soldiers to call on',
  Cruel: 'Rules by fear, which breeds unrest',
  Devout: 'Loyal to a ruler of the same faith, hostile to any other',
};

/** Below this an official may rebel or change sides */
export const DISLOYAL = 30;

/** Someone who takes supreme power brings their character along. */
const AS_RULER: Record<OfficialTrait, RulerTrait> = {
  Able: 'Builder', Loyal: 'Peacemaker', Ambitious: 'Conqueror', Corrupt: 'Inept',
  Beloved: 'Reformer', Martial: 'Strategist', Cruel: 'Tyrant', Devout: 'Zealot',
};

export interface Province {
  division: Division;
  /** Where the record of this office is kept on the nation */
  key: string;
  /** Null for land the ruler holds in person and for the territory around the capital */
  loyalty: number | null;
  people: number;
  /** Id of the faction the official belongs to */
  faction?: string;
}

/** Where the loyalty of a newcomer starts. Families remember what was done to the parent. */
const GRATITUDE: Record<SuccessionLaw, number> = {
  Inheritance: 45, 'Family choice': 50, Election: 52, Appointment: 68, Examination: 58, Ordination: 64,
  Purchase: 46, Seniority: 60, Seizure: 32, Acclamation: 52, Replacement: 80,
};

/** How easily the ruler can remove a holder, compared with an ordinary appointment. */
const REMOVABLE: Record<SuccessionLaw, number> = {
  Inheritance: 0.6, 'Family choice': 0.7, Election: 0, Appointment: 1.4, Examination: 0.8, Ordination: 0.5,
  Purchase: 1, Seniority: 1.4, Seizure: 0.6, Acclamation: 0.3, Replacement: 0,
};

/** "the Duchy of Arix", but "House Sario" and "Cluster 3". */
export const landName = (d: Division) => (/^(House|the|Cluster|Array) /i.test(d.name) ? d.name : `the ${d.name}`);
/** "Duke Helan Orix", or "the Brood Queen" for minds without names. */
export const personOf = (d: Division) => (d.holder.name ? `${d.holder.title} ${d.holder.name}` : `the ${d.holder.title}`);
export const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const appointee = (p: Province): Appointee => ({
  name: p.division.holder.name,
  nameIn: p.division.holder.nameIn,
  trait: p.division.holder.trait && AS_RULER[p.division.holder.trait],
  office: `${p.division.holder.title} of ${landName(p.division)}`,
});

/** Provinces with an official who could act alone, leaving out land lost since last season. */
export function provincesOf(ctx: HistoryContext, emp: Empire): Province[] {
  const owned = ctx.empireSystems.get(emp.id);
  if (!owned) return [];
  return (ctx.provinces.get(emp.id) ?? []).flatMap((p) => {
    if (p.loyalty === null || !owned.has(p.division.seatId)) return [];
    const systemIds = p.division.systemIds.filter((id) => owned.has(id) && id !== emp.capitalSystemId);
    return systemIds.length >= 2 ? [{ ...p, division: { ...p.division, systemIds } }] : [];
  });
}

export const tiesOf = (emp: Pick<Empire, 'ties'>, key: string, ...kinds: OfficialTie['kind'][]) =>
  (emp.ties ?? []).filter((t) => t.offices.includes(key) && (kinds.length === 0 || kinds.includes(t.kind)));
const otherIn = (t: OfficialTie, key: string) => t.offices[t.offices[0] === key ? 1 : 0];
const areTied = (emp: Empire, a: string, b: string, ...kinds: OfficialTie['kind'][]) =>
  tiesOf(emp, a, ...kinds).some((t) => otherIn(t, a) === b);

/** Friends and family take what happens to someone personally. So do enemies, the other way round. */
function ripple(emp: Empire, key: string, friends: number, rivals: number) {
  for (const t of tiesOf(emp, key)) {
    const o = emp.officials?.[otherIn(t, key)];
    if (o) o.loyalty = clamp(o.loyalty + (t.kind === 'Rival' ? rivals : friends), 0, 100);
  }
}

/** The office is empty from `year` on, so somebody new appears in it. */
function vacate(emp: Empire, p: Province, year: number) {
  emp.vacated = { ...emp.vacated, [p.key]: [...(emp.vacated?.[p.key] ?? []), year] };
  if (emp.officials?.[p.key]) {
    const { [p.key]: _gone, ...rest } = emp.officials;
    emp.officials = rest;
  }
  // Family ties outlast the person who made them
  emp.ties = emp.ties?.filter((t) => t.kind === 'Kin' || !t.offices.includes(p.key));
}

/** How loyal an official would become if nothing changed. */
function settledLoyalty(ctx: HistoryContext, emp: Empire, d: Division, away: number, share: number, faction?: string): number {
  const trait = d.holder.trait;
  // Limbs of one mind do not plot against it, but they can lose touch
  if (!trait) return clamp(88 - away * 60, 25, 95);

  const species = new Map<string, number>();
  const faiths = new Map<string, number>();
  let prosperity = 0;
  let people = 0;
  for (const id of d.systemIds) {
    for (const p of ctx.systemById.get(id)!.planets) {
      if (p.colonyEmpireId !== emp.id || p.populationBillions <= 0) continue;
      const n = p.populationBillions;
      people += n;
      prosperity += n * (p.society?.prosperity ?? 0.5);
      const kind = dominantSpecies(p) ?? emp.speciesId;
      species.set(kind, (species.get(kind) ?? 0) + n);
      if (p.faithId) faiths.set(p.faithId, (faiths.get(p.faithId) ?? 0) + n);
    }
  }
  const share_ = (m: Map<string, number>, key: string) => (people > 0 ? (m.get(key) ?? 0) / people : 1);
  const kin = share_(species, emp.speciesId);
  const faithful = emp.stateFaithId ? share_(faiths, emp.stateFaithId) : 1;
  // A creed with one head teaches obedience, and one without any teaches the opposite
  const obedience = emp.stateFaithId ? standOf(stateFaith(ctx, emp), 'guidance') * faithful * 4 : 0;
  const fortune = people > 0 ? prosperity / people - (emp.population?.prosperity ?? 0.5) : 0;

  const character: Record<OfficialTrait, number> = {
    Able: 4, Loyal: 24, Ambitious: -24, Corrupt: -7, Beloved: 0, Martial: -4, Cruel: -3,
    Devout: faithful >= 0.5 ? 14 : -16,
  };
  return clamp(
    72 + character[trait] -
      // A governor who waits months for an answer learns to do without one
      Math.min(28, away * 60) -
      (1 - kin) * 14 -
      (1 - faithful) * 8 +
      clamp(fortune * 45, -12, 8) -
      (emp.unrest ?? 0) * 0.6 -
      // Whoever holds a large part of a nation starts to wonder what the rest is for
      Math.max(0, share - 0.2) * 45 +
      techEffects(emp).loyalty +
      partyLoyalty(emp, faction) +
      obedience +
      // Titles are worth most to those who inherit them
      (emp.laws && SUCCESSIONS[d.tier.succession].family ? 4 - emp.laws.level.ranks * 4 : 0) +
      (rulerHas(emp, 'Reformer') ? 6 : 0) -
      (rulerHas(emp, 'Tyrant') ? 6 : 0) -
      (rulerHas(emp, 'Inept') ? 10 : 0),
    0,
    100
  );
}

/** Picks up where a saved galaxy left off, without giving anyone a reason to change their mind. */
export function recallOfficials(ctx: HistoryContext, year: number) {
  const view = { ...ctx.map, systems: ctx.systems, empires: ctx.empires, species: ctx.species, languages: ctx.languages, fleets: ctx.fleets, currentYear: year };
  for (const emp of ctx.empires) {
    if (!isNation(emp)) continue;
    const divisions = topDivisions(view, emp.id);
    const total = divisions.reduce((n, d) => n + d.people, 0) || 1;
    ctx.provinces.set(emp.id, divisions.map((division) => {
      const key = division.id.slice(emp.id.length + 1);
      const bound = division.holder.crown || division.systemIds.includes(emp.capitalSystemId);
      return { division, key, loyalty: bound ? null : emp.officials?.[key]?.loyalty ?? 55, people: division.people / total, faction: emp.officials?.[key]?.faction };
    }));
  }
}

/** Divides every nation along its present borders and settles where each official stands. */
export function stepOfficials(ctx: HistoryContext, year: number) {
  ctx.provinces.clear();
  const view = { ...ctx.map, systems: ctx.systems, empires: ctx.empires, species: ctx.species, languages: ctx.languages, fleets: ctx.fleets, currentYear: year };
  for (const emp of ctx.empires) {
    if (!isNation(emp)) {
      // A nation that fell or stagnated keeps its last officials, but no ties to those who had already gone
      if (emp.ties) emp.ties = emp.ties.filter((t) => t.offices.every((k) => emp.officials?.[k]));
      continue;
    }
    const size = ctx.empireSystems.get(emp.id)?.size ?? 0;
    let divisions = size >= 4 ? topDivisions(view, emp.id) : [];
    if (divisions.length === 0) {
      emp.officials = undefined;
      emp.ties = undefined;
      continue;
    }
    const total = divisions.reduce((n, d) => n + d.people, 0) || 1;
    const before = emp.officials ?? {};
    const keyOf = (d: Division) => d.id.slice(emp.id.length + 1);
    const rate = (d: Division): Province => {
      const key = keyOf(d);
      const people = d.people / total;
      if (d.holder.crown) return { division: d, key, loyalty: null, people };
      const known = before[key];
      const faction = sideOf(emp, d, ctx.systemById, known ?? emp.officials?.[key]);
      const aim = settledLoyalty(ctx, emp, d, selfRule(newsDays(ctx.chart!, emp, d.seatId)), people, faction);
      const law = d.tier.succession;
      const same = known?.name === d.holder.name;
      // A newcomer owes the job to whoever gave it, unless it came with the family name and its grudges
      const from = !known ? GRATITUDE[law] : same || SUCCESSIONS[law].family ? known.loyalty : (known.loyalty + GRATITUDE[law]) / 2;
      return { division: d, key, loyalty: Math.round(from + (aim - from) * 0.6), people, faction };
    };
    let provinces = divisions.map(rate);

    tieOfficials(ctx, emp, provinces, year);
    const heard = provinces.map((p) => ({ ...p, loyalty: p.loyalty === null ? null : clamp(p.loyalty + company(emp, p, provinces), 0, 100) }));
    provinces = heard;
    emp.officials = recordOf(provinces);

    const changed = [disputeInheritance(ctx, emp, provinces, before, year), quarrel(ctx, emp, provinces, year), dismissOne(ctx, emp, provinces, year)];
    if (changed.some(Boolean)) {
      // The successor gets the same office, so the map has to name them
      divisions = topDivisions({ ...view }, emp.id);
      const kept = emp.officials ?? {};
      provinces = divisions.map((d) => {
        const known = kept[keyOf(d)];
        const p = rate(d);
        return p.loyalty !== null && known?.name === d.holder.name ? { ...p, loyalty: Math.round(known.loyalty) } : p;
      });
      tieOfficials(ctx, emp, provinces, year, false);
    }
    emp.officials = recordOf(provinces);
    // The land around the capital never leaves, whoever runs it
    ctx.provinces.set(
      emp.id,
      provinces.map((p) => (p.division.systemIds.includes(emp.capitalSystemId) ? { ...p, loyalty: null } : p))
    );
  }
}

const recordOf = (provinces: Province[]) =>
  Object.fromEntries(
    provinces.filter((p) => p.loyalty !== null).map((p) => [p.key, { name: p.division.holder.name, loyalty: Math.round(p.loyalty!), ...(p.faction && { faction: p.faction }) }])
  );

const surname = (name: string) => name.split(' ').slice(1).join(' ');

/** People whose characters suit each other, or never will. */
function affinity(a: OfficialTrait, b: OfficialTrait): number {
  const pair = (x: OfficialTrait, y: OfficialTrait) => (a === x && b === y) || (a === y && b === x);
  if (a === b) return a === 'Ambitious' ? -40 : a === 'Cruel' ? -15 : 22;
  if (pair('Able', 'Corrupt') || pair('Beloved', 'Cruel')) return -38;
  if (pair('Loyal', 'Ambitious') || pair('Devout', 'Corrupt')) return -28;
  if (pair('Able', 'Beloved') || pair('Loyal', 'Martial') || pair('Loyal', 'Devout')) return 18;
  if (pair('Corrupt', 'Ambitious')) return 14;
  return 0;
}

/** Ends the ties of those who are gone and lets the others find friends, in-laws, and enemies. */
function tieOfficials(ctx: HistoryContext, emp: Empire, provinces: Province[], year: number, makeNew = true) {
  const { rng } = ctx;
  const people = new Map(provinces.filter((p) => p.loyalty !== null && p.division.holder.name && p.division.holder.trait).map((p) => [p.key, p]));
  const ties = (emp.ties ?? []).flatMap((t): OfficialTie[] => {
    const now = t.offices.map((k) => people.get(k)?.division.holder.name);
    if (!now[0] || !now[1]) return [];
    const names: [string, string] = [now[0], now[1]];
    if (names[0] === t.names[0] && names[1] === t.names[1]) return [t];
    // Cousins are still cousins a generation later, and a quarrel between two places outlives whoever began it
    const lasts = t.kind === 'Kin'
      ? names.every((n, i) => surname(n) === surname(t.names[i])) && year - t.since < 100
      : makeNew ? rng.chance(0.65) : true;
    return lasts ? [{ ...t, names }] : [];
  });
  emp.ties = ties;
  if (!makeNew) return;

  const homeOf = new Map(provinces.flatMap((p) => p.division.systemIds.map((id) => [id, p.key] as [string, string])));
  for (const p of people.values()) {
    if (tiesOf(emp, p.key).length >= 3 || !rng.chance(0.6)) continue;
    const bordering = new Set(p.division.systemIds.flatMap((id) => (ctx.adj.get(id) ?? []).map((n) => homeOf.get(n)!)));
    const others = [...people.values()].filter((o) => o !== p && !areTied(emp, p.key, o.key) && tiesOf(emp, o.key).length < 3);
    if (others.length === 0) continue;
    const o = rng.pickWeighted(others.map((value) => ({ value, weight: bordering.has(value.key) ? 4 : 1 })));
    const [a, b] = [p.division.holder, o.division.holder];
    const near = bordering.has(o.key);
    const sameSide = p.faction !== undefined && p.faction === o.faction;
    const feeling = affinity(a.trait!, b.trait!) + rng.range(-45, 45) - (near ? 6 : 0) + (sameSide ? 22 : p.faction && o.faction ? -10 : 0);
    const dynastic = [p, o].every((x) => SUCCESSIONS[x.division.tier.succession].family);
    const make = (kind: OfficialTie['kind'], causes: string[]) =>
      ties.push({ offices: [p.key, o.key], names: [a.name, b.name], kind, since: year, cause: rng.pick(causes) });
    if (feeling >= 0 && dynastic && rng.chance(0.6)) make('Kin', ['joined by marriage', 'married into the same family', 'raised in the same house']);
    else if (feeling >= 18) make('Friend', sameSide ? ['belong to the same faction', 'rose through the same faction'] : near ? ['share the defense of their border', 'settled an old boundary fairly', 'trade freely across their border'] : ['studied together', 'served together', 'owe each other a favor']);
    else if (feeling <= -18) make('Rival', p.faction && o.faction && !sameSide && rng.chance(0.5) ? ['belong to rival factions'] : near ? ['quarrel over their border', 'dispute the tolls between them', 'both claim the same star'] : ['want the same post at court', 'trade insults in public', 'never forgave an old slight']);
  }
}

/** What the company an official keeps does to their loyalty. */
function company(emp: Empire, p: Province, provinces: Province[]): number {
  let shift = 0;
  for (const t of tiesOf(emp, p.key)) {
    const o = provinces.find((x) => x.key === otherIn(t, p.key));
    if (!o || o.loyalty === null) continue;
    // Friends talk each other round. A rival in favor is an insult, and one in disgrace a comfort
    if (t.kind === 'Rival') shift += o.loyalty >= 65 ? -5 : o.loyalty < DISLOYAL ? 6 : 0;
    else shift += clamp((o.loyalty - p.loyalty!) * 0.2, -8, 8);
  }
  return shift;
}

/** When a great office passes down a family, not everyone agrees on the heir. */
function disputeInheritance(ctx: HistoryContext, emp: Empire, provinces: Province[], before: NonNullable<Empire['officials']>, year: number): boolean {
  const { rng } = ctx;
  for (const p of provinces) {
    const { division: d, key } = p;
    const old = before[key];
    const law = d.tier.succession;
    if (p.loyalty === null || !old || old.name === d.holder.name || emp.vacated?.[key]?.includes(year)) continue;
    const at = { empireId: emp.id, systemId: d.seatId };
    const record = emp.officials![key];
    if (law === 'Seizure') {
      // Nobody retires from a post like this one
      ripple(emp, key, -6, 0);
      if (d.systemIds.length >= 14 && rng.chance(0.07)) {
        pushEvent(ctx, year, 'dynasty', `${d.holder.name} Takes ${landName(d)}`,
          ctx.phrases.pick('seizure', [
            `${old.name} was found in an airlock. ${d.holder.name} moved into the office the same afternoon, and ${emp.name} asked no questions.`,
            `${d.holder.name} bought the guards of ${old.name} one at a time. When the last one was paid, ${landName(d)} had a new ${d.holder.title}.`,
            `${d.holder.name} systematically turned ${old.name}'s financial officers and security detail, taking control of ${landName(d)} as ${d.holder.title} without an open firefight.`,
            `${old.name} disappeared during a site inspection in ${landName(d)}. ${d.holder.name} assumed the post of ${d.holder.title} and filed the incident as a shuttle accident.`,
          ]), { ...at, causes: [{ text: 'Succession determined by force rather than statute' }] });
      }
      continue;
    }
    if (!SUCCESSIONS[law].family || p.people < 0.08 || !rng.chance(0.16)) continue;

    const backer = tiesOf(emp, key, 'Kin', 'Friend').map((t) => provinces.find((x) => x.key === otherIn(t, key))).find((x) => x && x.loyalty !== null);
    const crown = rng.chance(0.5);
    if (crown) {
      record.loyalty = clamp(record.loyalty - 22, 0, 100);
      ripple(emp, key, -8, 5);
    } else {
      record.loyalty = clamp(record.loyalty + 14, 0, 100);
    }
    addUnrest(emp, 2);
    const heir = d.holder.name, land = landName(d);
    chronicleSeries(ctx, year, emp, {
      kind: 'inheritance', category: 'dynasty', systemId: at.systemId, causes: [{ text: `The death of ${old.name}` }, { text: 'An office that passes by inheritance' }],
      once: () => [`Disputed Inheritance of ${land}`,
        ctx.phrases.pick('two-heirs', [
          `${old.name} left conflicting wills naming two different heirs. `,
          `Upon the death of ${old.name}, competing claims to ${land} were filed by two relatives and a consortium of creditors. `,
          `After the presumptive heir of ${old.name} was declared lost in transit and later returned, succession in ${land} broke down. `,
          `${old.name} died intestate, leaving the title to ${land} contested. `,
        ]) +
          (crown
            ? `${emp.name} backed the rival claimant, but ${heir} secured ${land}${backer ? ` with support from ${personOf(backer.division)}` : ' by force'}.`
            : `Central courts in ${emp.name} confirmed ${heir}'s claim to ${land}, binding the new holder to capital patronage.`)],
      many: (n, since) => [`Quarrels over Inheritance in ${emp.name}`, ctx.phrases.pick('many-heirs', [
        `Between Year ${since} and Year ${year}, ${n} great offices of ${emp.name} were fought over by rival heirs. The last was ${land}, which went to ${heir}.`,
        `The courts of ${emp.name} heard ${n} disputed inheritances in ${Math.max(25, year - since)} years. ${heir} came out of the latest one holding ${land}.`,
        `Between Year ${since} and Year ${year}, ${n} major regional posts in ${emp.name} fell into inheritance disputes, draining provincial treasuries. In the latest, ${heir} secured ${land}.`,
      ])],
    });
  }
  return false;
}

/** Rivals of equal rank settle things between themselves when nobody stops them. */
function quarrel(ctx: HistoryContext, emp: Empire, provinces: Province[], year: number): boolean {
  const { rng } = ctx;
  const feuds = (emp.ties ?? []).filter((t) => t.kind === 'Rival' && year - t.since >= 25);
  if (feuds.length === 0 || !rng.chance(Math.min(0.22, 0.05 * feuds.length))) return false;
  const feud = rng.pick(feuds);
  const [p, o] = feud.offices.map((k) => provinces.find((x) => x.key === k));
  if (!p || !o || p.loyalty === null || o.loyalty === null) return false;
  const won = rng.chance((0.5 + p.people) / (1 + p.people + o.people)) ? p : o;
  const lost = won === p ? o : p;
  const [w, l] = [won.division, lost.division];
  const at = { empireId: emp.id, systemId: l.seatId };
  const causes = [{ text: `A quarrel since Year ${feud.since}` }, { text: 'A capital that let them settle it themselves' }];
  const title = `Feud of ${w.holder.name} and ${l.holder.name}`;
  const intro = `The dispute between ${landName(w)} and ${landName(l)} had run since Year ${feud.since}, pitting ${personOf(w)} against ${personOf(l)}.`;
  const kind = rng.pickWeighted([{ value: 'judged', weight: 3 }, { value: 'fought', weight: 2 }, { value: 'killed', weight: 1.2 }]);
  const record = emp.officials!;
  const nudge = (x: Province, by: number) => { if (record[x.key]) record[x.key].loyalty = clamp(record[x.key].loyalty + by, 0, 100); };
  emp.ties = emp.ties!.filter((t) => t !== feud);

  if (kind === 'killed') {
    pushEvent(ctx, year, 'dynasty', title,
      `${intro} ${l.holder.name} was assassinated during a diplomatic dinner; no charges were brought against ${w.holder.name}, and ${landName(l)} passed to a new ${l.holder.title}.`, { ...at, causes });
    ripple(emp, lost.key, -8, 4);
    vacate(emp, lost, year);
    addUnrest(emp, 3, 'Officials at war with each other');
    return true;
  }
  if (kind === 'fought') {
    addUnrest(emp, 5, 'Officials at war with each other');
    nudge(won, -4);
    nudge(lost, -10);
    pushEvent(ctx, year, 'dynasty', title,
      `${intro} Their private fleets met over ${ctx.systemById.get(l.seatId)!.name} while ${emp.name} looked the other way. ${w.holder.name} won, and ${landName(l)} paid for the damage to both sides.`, { ...at, causes });
  } else {
    nudge(won, 8);
    nudge(lost, -16);
    pushEvent(ctx, year, 'dynasty', title,
      `${intro} High tribunals in ${emp.name} ruled in favor of ${w.holder.name}. ${l.holder.name} withdrew to ${landName(l)} and ceased sending delegates to the capital.`, { ...at, causes });
  }
  return false;
}

/**
 * Honest officials pay their taxes. The others show up in the national accounts. This runs before
 * the economy does, so that recalculating it after an edit gives the same figures.
 */
export function applyGovernance(ctx: HistoryContext, year: number) {
  for (const emp of ctx.empires) weighGovernance(emp, isNation(emp) ? ctx.provinces.get(emp.id) ?? [] : [], year);
}

function weighGovernance(emp: Empire, provinces: Province[], year?: number) {
  if (provinces.length === 0) {
    emp.governance = undefined;
    return;
  }
  let output = 0;
  let unrest = 0;
  const idle = emp.strikeYear === year ? 0.9 : 1, unchecked = [1.3, 1, 0.6][emp.laws?.level.justice ?? 1];
  for (const p of provinces) {
    const t = p.division.holder.trait;
    const withheld = p.loyalty !== null && p.loyalty < DISLOYAL + 5 ? 0.9 : 1;
    // Courts that may try an official keep the worst of them careful
    output += p.people * withheld * (t === 'Able' ? 1.1 : t === 'Corrupt' ? 1 - 0.12 * unchecked : 1);
    unrest += p.people * (t === 'Corrupt' || t === 'Cruel' ? 2.5 * unchecked : t === 'Beloved' ? -2.5 : t === 'Able' ? -1 : 0);
  }
  emp.governance = Math.round(output * idle * (1 + (emp.landmarks?.rule ?? 0) + (emp.talents?.output ?? 0) + (emp.laws?.fx?.output ?? 0)) * 1000) / 1000;
  addUnrest(emp, unrest, 'Corrupt and cruel officials');
}

/** Rulers who can remove an official they distrust sometimes do it in time. */
function dismissOne(ctx: HistoryContext, emp: Empire, provinces: Province[], year: number): boolean {
  const worst = provinces
    .filter((p) => p.loyalty !== null && p.loyalty < DISLOYAL && p.division.holder.name && !p.division.systemIds.includes(emp.capitalSystemId))
    .sort((a, b) => a.loyalty! - b.loyalty!)[0];
  if (!worst) return false;
  const accuser = tiesOf(emp, worst.key, 'Rival')
    .map((t) => provinces.find((p) => p.key === otherIn(t, worst.key)))
    .find((p) => p && (p.loyalty ?? 0) >= 55);
  const chance = (rulerHas(emp, 'Tyrant') ? 0.35 : rulerHas(emp, 'Inept') ? 0.05 : 0.17) * REMOVABLE[worst.division.tier.succession] * (accuser ? 1.7 : 1);
  if (!ctx.rng.chance(chance)) return false;
  const { division: d } = worst;
  const at = { empireId: emp.id, systemId: d.seatId };
  ripple(emp, worst.key, -12, 8);
  vacate(emp, worst, year);
  addUnrest(emp, d.holder.trait === 'Beloved' ? 5 : 1, d.holder.trait === 'Beloved' ? 'The dismissal of a popular official' : undefined);
  // Minor posts change hands all the time; only a great one makes the chronicle
  if (worst.people >= 0.12) {
    const who = sentence(personOf(d));
    pushEvent(ctx, year, 'dynasty', `Dismissal of ${d.holder.title} ${d.holder.name}`,
      (accuser ? `${sentence(personOf(accuser.division))}, an old enemy, brought the evidence. ` : '') + ctx.phrases.pick('dismissal', [
        `${who} was called to the capital of ${emp.name} to discuss ${landName(d)}, and did not return to it.`,
        `Intercepted encrypted dispatches linked ${personOf(d)} to a foreign intelligence service. ${emp.name} reassigned ${landName(d)}.`,
        `${who} had begun to receive ambassadors in ${landName(d)}. ${emp.name} put a stop to it before the year was out.`,
        `Three loyal squadrons arrived over ${ctx.systemById.get(d.seatId)!.name} without warning. ${who} resigned from ${landName(d)} the same day.`,
      ]) + (d.holder.trait === 'Beloved' ? ' Local dockyard strikes and street protests greeted the replacement.' : ''),
      { ...at, causes: reasons(!!accuser && { text: `The word of ${personOf(accuser.division)}, an old enemy` }, { text: `Doubts about the loyalty of ${personOf(d)}` }, d.holder.trait === 'Ambitious' && { text: 'Overt political ambition in the province' }) });
  }
  return true;
}

// ---- Choices made by other parts of the simulation ----

/** The official most likely to break away, and how much more likely that makes it than usual. */
export function likelyRebel(ctx: HistoryContext, emp: Empire): { lead: Province; pressure: number } | null {
  const [lead] = provincesOf(ctx, emp).sort((a, b) => a.loyalty! - b.loyalty!);
  if (!lead) return null;
  // Strangers in barracks keep a province in line. Its own sons with rifles do the opposite
  const worlds = new Set(lead.division.systemIds.flatMap((id) => ctx.systemById.get(id)!.planets.map((p) => p.id)));
  const [own, strangers] = ctx.armies.reduce((n, a) => { if (a.empireId === emp.id && a.planetId && worlds.has(a.planetId)) n[worlds.has(a.homeId) ? 0 : 1]++; return n; }, [0, 0]);
  const arms = clamp(1 + own * 0.12 - strangers * 0.15, 0.55, 1.4) * ((emp.forces?.readiness ?? 1) < 0.6 ? 1.15 : 1);
  return { lead, pressure: clamp(((62 - lead.loyalty!) / 22) * arms, 0.25, 2.2) };
}

/**
 * The land a rebel takes along: their own division, and those of neighbors who are as fed up
 * as they are or tied to them by blood or friendship. Rivals stay out of it. Returns null when even the smallest rebellion would take more than `limit`.
 */
export function rebelLand(ctx: HistoryContext, emp: Empire, lead: Province, limit: number) {
  const land = new Set<string>();
  const queue = [lead.division.seatId];
  const own = new Set(lead.division.systemIds);
  // A province too large to hold is only partly held, starting from its seat
  while (queue.length > 0 && land.size < limit) {
    const id = queue.shift()!;
    if (land.has(id) || !own.has(id)) continue;
    land.add(id);
    queue.push(...(ctx.adj.get(id) ?? []));
  }
  if (own.size <= limit) for (const id of own) land.add(id);
  if (land.size < 2) return null;

  const allies: Province[] = [];
  const others = provincesOf(ctx, emp).filter((p) =>
    p.key !== lead.key && !areTied(emp, lead.key, p.key, 'Rival') &&
    p.loyalty! < (areTied(emp, lead.key, p.key, 'Kin', 'Friend') ? 65 : lead.faction && p.faction === lead.faction ? 58 : 42)
  ).sort((a, b) => a.loyalty! - b.loyalty!);
  for (const p of others) {
    const touches = p.division.systemIds.some((id) => (ctx.adj.get(id) ?? []).some((n) => land.has(n)));
    if (!touches || land.size + p.division.systemIds.length > limit) continue;
    for (const id of p.division.systemIds) land.add(id);
    allies.push(p);
  }
  return { land, allies };
}

export const rebelLeader = appointee;

/** Friends in high places help, and enemies in them hurt. */
const backing = (emp: Empire, key: string) =>
  Math.max(0.3, 1 + 0.4 * tiesOf(emp, key, 'Kin', 'Friend').length - 0.3 * tiesOf(emp, key, 'Rival').length);

/** An official with the will and the means to replace the ruler, when the ruler falls. */
export function findUsurper(ctx: HistoryContext, emp: Empire, plotters?: string): Province | null {
  const able = provincesOf(ctx, emp).filter(
    (p) => p.division.holder.name && p.division.holder.trait !== 'Loyal' &&
      (p.faction === plotters && plotters !== undefined ||p.loyalty! < 45 || p.division.holder.trait === 'Ambitious' || p.division.holder.trait === 'Martial')
  );
  return able.length > 0 && ctx.rng.chance(0.7)
    ? ctx.rng.pickWeighted(able.map((value) => ({ value, weight: (0.05 + value.people * (120 - value.loyalty!)) * backing(emp, value.key) * (plotters && value.faction === plotters ? 6 : 1) })))
    : null;
}

/** An official popular or capable enough to be chosen when the post at the top falls empty. */
export function findCandidate(ctx: HistoryContext, emp: Empire, chance: number): Province | null {
  const known = provincesOf(ctx, emp).filter((p) => p.division.holder.name);
  if (known.length === 0 || !ctx.rng.chance(chance)) return null;
  const liked: Partial<Record<OfficialTrait, number>> = { Beloved: 3, Able: 2.5, Martial: 1.5, Corrupt: 0.5, Cruel: 0.4 };
  return ctx.rng.pickWeighted(known.map((value) => ({ value, weight: (0.1 + value.people) * (liked[value.division.holder.trait!] ?? 1) * backing(emp, value.key) })));
}

/** Takes an official out of their old office and introduces them as the ruler. */
export function promote(emp: Empire, p: Province, year: number): Appointee {
  // The new ruler remembers who helped, and who did not
  ripple(emp, p.key, 18, -22);
  const person = appointee(p);
  vacate(emp, p, year);
  return person;
}

/** A good commander is worth ships, and one who hates the ruler is worth less than none. */
export function defenceOf(ctx: HistoryContext, emp: Empire, systemId: string): number {
  const p = provincesOf(ctx, emp).find((x) => x.division.systemIds.includes(systemId));
  if (!p) return 1;
  const near = (kind: OfficialTie['kind']) => tiesOf(emp, p.key, kind).length > 0;
  // Neighbors send help to a friend and excuses to a rival
  return (p.division.holder.trait === 'Martial' ? 1.15 : 1) * (p.loyalty! < DISLOYAL ? 0.88 : 1) * (near('Rival') ? 0.95 : 1) * (near('Kin') || near('Friend') ? 1.05 : 1);
}

/** Officials on a losing front may decide that the war is over for them. */
export function stepDefections(ctx: HistoryContext, actions: EpochActions, year: number, mustEndure: () => boolean) {
  for (const war of ctx.wars) {
    if (!isOpen(war) || war.goal === 'Independence') continue;
    for (const [side, foes, badly] of [
      [war.aggressorId, war.defenderId, war.score <= -20 || war.aggressorExhaustion >= 60],
      [war.defenderId, war.aggressorId, war.score >= 20 || war.defenderExhaustion >= 60],
    ] as const) {
      const loser = ctx.empireById.get(side)!;
      const winner = ctx.empireById.get(foes)!;
      if (!badly || !isNation(loser) || !isNation(winner) || !winner.speciesId) continue;
      if (![...aggressorSide(war), ...defenderSide(war)].includes(winner.id)) continue;
      const size = ctx.empireSystems.get(loser.id)?.size ?? 0;
      const theirs = ctx.empireSystems.get(winner.id)!;
      const turncoat = provincesOf(ctx, loser)
        .filter((p) =>
          p.division.holder.name && p.loyalty! < DISLOYAL && p.division.systemIds.length <= size * 0.35 &&
          p.division.systemIds.some((id) => (ctx.adj.get(id) ?? []).some((n) => theirs.has(n))))
        .sort((a, b) => a.loyalty! - b.loyalty!)[0];
      if (!turncoat || mustEndure() || !ctx.rng.chance(0.3)) continue;

      const { division: d } = turncoat;
      for (const id of d.systemIds) {
        const s = ctx.systemById.get(id)!;
        for (const p of s.planets) if (p.colonyEmpireId === loser.id) p.colonyEmpireId = winner.id;
        for (const st of s.stations) if (st.empireId === loser.id) st.empireId = winner.id;
        if (s.empireId === loser.id) s.empireId = winner.id;
        actions.syncSystem(s);
      }
      war.score = clamp(war.score + (winner.id === war.aggressorId ? 12 : -12), -100, 100);
      addUnrest(loser, 5, 'Officials who went over to the enemy');
      ripple(loser, turncoat.key, -12, 5);
      const lost = plural(d.systemIds.length, 'system');
      pushEvent(ctx, year, 'schism', `The Defection of ${d.name}`,
        ctx.phrases.pick('defection', [
          `${sentence(personOf(d))} opened ${landName(d)} to the fleets of ${winner.name}. ${loser.name} lost ${lost} without a shot fired.`,
          `With the war going badly for ${loser.name}, ${personOf(d)} swore allegiance to ${winner.name} and brought ${lost} along.`,
          `${sentence(landName(d))} changed flags overnight. ${sentence(personOf(d))} kept the office, and ${winner.name} gained ${lost} from ${shortNationName(loser.name)}.`,
        ]),
        { empireId: winner.id, secondaryEmpireId: loser.id, systemId: d.seatId, warId: war.id, causes: reasons({ text: `${shortNationName(loser.name)} was losing` }, { text: `${personOf(d)} had little loyalty left` }, ills(loser, 2)) });
    }
  }
}
