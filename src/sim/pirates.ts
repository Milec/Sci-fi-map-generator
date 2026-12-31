import type { Empire, Figure, GalaxyData, PirateBand, WildRegion } from '../types/galaxy';
import { loseConvoy } from './companies';
import { addUnrest, isNation, pushEvent, type HistoryContext } from './context';
import { recordPlot } from './diplomacy';
import { alive, deed, emerge, endLife } from './figures';
import { plural, shortNationName } from './narrative';
import { PRNG } from './prng';
import { clamp, round2 } from './util';

/** Who lives in a pirate haven: a band with a captain, stolen warships, and sometimes a government that pays it. */

const streams = new WeakMap<HistoryContext, { year: number; rng: PRNG }>();
function bandRng(ctx: HistoryContext, year: number): PRNG {
  let s = streams.get(ctx);
  if (s?.year !== year) streams.set(ctx, (s = { year, rng: new PRNG(`${ctx.config.seed}:pirates:${year}`) }));
  return s.rng;
}
export const atLarge = (b: PirateBand) => b.until === undefined;
export const bandOf = (bands: PirateBand[] | undefined, w: Pick<WildRegion, 'id'>) => bands?.find((b) => b.regionId === w.id && atLarge(b));
/** How much harder than usual a haven's crews hit the lanes */
export const menace = (ctx: HistoryContext, w: WildRegion) => 0.75 + (bandOf(ctx.bands, w)?.strength ?? 40) / 160;
const note = (b: PirateBand, year: number, text: string, event?: string) => { b.log.push({ year, text, ...(event && { event }) }); if (b.log.length > 14) b.log.splice(1, 1); };
const captainOf = (ctx: HistoryContext, b: PirateBand): Figure | undefined => ctx.figures.find((f) => f.id === b.captainId);

const near = (ctx: HistoryContext, w: WildRegion): Empire[] =>
  [...new Set(w.systemIds.filter((id) => ctx.wild.get(id) === w).flatMap((id) => ctx.adj.get(id) ?? []).map((id) => ctx.systemById.get(id)?.empireId))].map((id) => ctx.empireById.get(id ?? '')).filter((e): e is Empire => !!e && isNation(e));

function elect(ctx: HistoryContext, b: PirateBand, around: Empire[], year: number) {
  const from = bandRng(ctx, year).shuffle(around.filter((e) => e.authority !== 'Gestalt'))[0], who = from && emerge(ctx, from, 'pirate', year);
  b.captainId = who?.id;
  if (!who) return;
  deed(who, year, `Elected captain of ${b.name.replace(/^The /, 'the ')}`);
  note(b, year, `${who.name}, once of ${shortNationName(from.name)}, became captain`);
}

/** After a raid that made the chronicle. Returns a sentence for it. */
export function takePrize(ctx: HistoryContext, w: WildRegion, emp: Empire, systemId: string, event: string, year: number): string {
  const b = bandOf(ctx.bands, w);
  if (!b) return '';
  const chief = captainOf(ctx, b), place = ctx.systemById.get(systemId)!.name;
  b.prizes++;
  b.strength = Math.round(clamp(b.strength + 6, 5, 100));
  note(b, year, `Raided ${place} in ${shortNationName(emp.name)}`, event);
  if (chief && alive(chief, year)) deed(chief, year, `Led the raid on ${place}`, event, 1);
  return `${chief && alive(chief, year) ? ` ${chief.name} led them.` : ''}${loseConvoy(ctx, systemId, emp.id, year, b.name.replace(/^The /, 'the '), event)}`;
}

export function stepPirates(ctx: HistoryContext, year: number) {
  const rng = bandRng(ctx, year);
  for (const w of ctx.wilds) {
    if (w.kind !== 'Pirates' || w.endYear !== null || bandOf(ctx.bands, w)) continue;
    const around = near(ctx, w);
    if (!around.length) continue;
    const used = new Set(ctx.bands.map((b) => b.name));
    let name = '';
    for (let i = 0; i < 30 && (!name || used.has(name)); i++) name = `The ${rng.pick(['Black', 'Red', 'Hollow', 'Ninth', 'Drowned', 'Ashen', 'Silent', 'Crooked', 'Lucky', 'Pale', 'Unpaid', 'Long'])} ${rng.pick(['Fleet', 'Brethren', 'Banner', 'Lanterns', 'Company', 'Wake', 'Articles', 'Tide'])}`;
    const b: PirateBand = { id: `band-${ctx.bands.length}`, name, regionId: w.id, since: year, ships: rng.int(4, 11), strength: rng.int(28, 50), prizes: 0, log: [] };
    note(b, year, `Swore its articles at ${ctx.systemById.get(w.lairSystemId)?.name ?? w.name}`);
    ctx.bands.push(b);
    elect(ctx, b, around, year);
  }

  for (const b of ctx.bands) {
    if (!atLarge(b)) continue;
    const w = ctx.wilds.find((x) => x.id === b.regionId), chief = captainOf(ctx, b);
    if (!w) { Object.assign(b, { until: year, how: 'stormed' }); note(b, year, 'Left no trace'); continue; }
    if (w.endYear !== null) {
      const end = [...ctx.events].reverse().find((e) => e.category === 'wilds' && e.year >= year - 25 && e.title.endsWith(w.name.replace(/^The /, 'the ')));
      const by = ctx.empireById.get(end?.empireId ?? '');
      Object.assign(b, { until: year, how: 'stormed', ...(end && { event: end.id }) });
      note(b, year, `Scattered when ${by ? shortNationName(by.name) : 'settlers'} took ${w.name.replace(/^The /, 'the ')}`, end?.id);
      if (chief && alive(chief, year)) {
        if (rng.chance(0.6)) endLife(chief, year, by ? `Hanged by ${by.name}` : 'Killed when the haven fell');
        else deed(chief, year, 'Escaped when the haven fell', end?.id, 1);
      }
      for (const s of ctx.warships) if (s.bandId === b.id && !s.log.at(-1)?.text.startsWith('Lost')) s.log.push({ year, text: `Lost when ${b.name.replace(/^The /, 'the ')} was scattered`, ...(end && { event: end.id }) });
      continue;
    }
    const around = near(ctx, w);
    if (!around.length) continue;
    if (!chief || !alive(chief, year)) elect(ctx, b, around, year);

    // Hungry crews, empty treasuries, and stolen warships all end up here
    const poor = around.reduce((n, e) => n + (e.laws?.crime ?? 0.2) + (e.population?.unemployment ?? 0) + (e.finance?.shutOutUntil ? 0.3 : 0), 0) / around.length;
    // Camps full of people who may not work are where captains go to hire
    const camps = ctx.communities.filter((c) => c.until === undefined && c.why === 'war' && around.some((e) => (e.laws?.level.citizenship ?? 1) === 0 && ctx.systemById.get(c.systemId)?.empireId === e.id));
    if (camps.length && rng.chance(0.15)) { b.ships++; note(b, year, `Hired crews from the camps of ${camps[0].name}`); }
    b.strength = Math.round(clamp(b.strength + Math.min(3, camps.length) + (poor - 0.32) * 24 + rng.range(-5, 6) + (b.patronId ? 5 : 0), 8, 100));
    b.ships = Math.max(3, Math.round(b.ships + (b.strength / 5 + 2 - b.ships) * 0.4));
    for (const s of ctx.warships) {
      if (s.ended?.how !== 'mutinied' || s.bandId || year - s.ended.year > 25 || !rng.chance(0.55)) continue;
      s.bandId = b.id;
      b.strength = Math.min(100, b.strength + 9);
      b.ships++;
      s.log.push({ year, text: `Sailed into ${w.name.replace(/^The /, 'the ')} and joined ${b.name.replace(/^The /, 'the ')}` });
      note(b, year, `Joined by the ${s.name}, a stolen warship`, s.ended.event);
    }

    const patron = ctx.empireById.get(b.patronId ?? ''), job = ctx.plots.find((p) => p.id === b.plotId);
    if (b.patronId && (!patron || !isNation(patron) || job?.exposed !== undefined || rng.chance(0.2))) {
      note(b, year, job?.exposed !== undefined ? 'Lost its paymaster when the payments became known' : 'Its paymaster stopped paying');
      b.patronId = b.plotId = undefined;
    } else if (!b.patronId && rng.chance(0.09)) {
      const victims = around.flatMap((v) => ctx.empires.filter((e) => e !== v && isNation(e) && e.authority !== 'Gestalt' && (e.relations?.[v.id]?.opinion ?? 0) <= -20 && !around.includes(e)).map((e) => ({ v, e })));
      if (victims.length) {
        const { v, e } = rng.pick(victims);
        b.patronId = e.id;
        b.plotId = recordPlot(ctx, { kind: 'piracy', by: e.id, against: v.id, year, systemId: ctx.systemById.has(w.lairSystemId) ? w.lairSystemId : v.capitalSystemId, worked: true, text: `${b.name.replace(/^The /, 'the ')}, who preyed on the ships of ${shortNationName(v.name)}, were paid and armed from abroad` }).id;
        note(b, year, `Began to take money from ${shortNationName(e.name)} to raid ${shortNationName(v.name)}`);
      }
    }
    // A government that cannot catch them may try to hire them
    const tired = around.filter((e) => (e.raided ?? 0) > 0.05 && !e.ethics.includes('Militarist') && e.authority !== 'Gestalt').sort((x, y) => (y.raided ?? 0) - (x.raided ?? 0))[0];
    if (tired && b.prizes > 0 && year - b.since >= 75 && rng.chance(0.05)) {
      const c = captainOf(ctx, b), place = w.name.replace(/^The /, 'the ');
      const id = pushEvent(ctx, year, 'wilds', `Pardon of ${b.name.replace(/^The /, 'the ')}`, ctx.phrases.pick('pardon', [
        `${tired.name} offered every crew in ${place} a full pardon and two years’ pay. ${plural(b.ships, 'ship')} came in under white lights${c ? `, ${c.name} first among them` : ''}. Merchants who had lost cargo were not consulted.`,
        `After ${plural(b.prizes, 'great raid')}, ${tired.name} gave up hunting ${b.name.replace(/^The /, 'the ')} and hired them. ${c ? `${c.name} was given a uniform, and complained about the collar.` : 'Their old dock became a customs post.'}`,
      ]), { empireId: tired.id, systemId: w.lairSystemId, causes: [{ text: `Raids that cost ${Math.round((tired.raided ?? 0) * 100)}% of all output` }, { text: 'Hunts that had found nothing' }] });
      for (const sid of w.systemIds) if (w.until[sid] === undefined) { w.until[sid] = year; ctx.wild.delete(sid); }
      w.endYear = year;
      Object.assign(b, { until: year, how: 'pardoned', event: id });
      note(b, year, `Pardoned by ${tired.name}`, id);
      if (c && alive(c, year)) deed(c, year, `Took a pardon and a commission from ${tired.name}`, id, 2);
      for (const f of ctx.fleets) if (f.empireId === tired.id) f.skill = round2(clamp((f.skill ?? 0.35) + 0.05));
      addUnrest(tired, 3, 'A pardon for pirates', id);
    }
  }
}

// ---------------------------------------------------------------- reading it back

export const bandState = (g: Pick<GalaxyData, 'wilds' | 'figures'>, b: PirateBand) => {
  const w = g.wilds?.find((x) => x.id === b.regionId)?.name ?? 'a lost haven', c = g.figures?.find((f) => f.id === b.captainId);
  return b.until !== undefined
    ? `Sailed from ${w}, ${b.since}–${b.until}. ${b.log.at(-1)?.text ?? ''}.`
    : `${plural(b.ships, 'ship')} out of ${w}${c && c.died === null ? `, under ${c.name}` : ''}. ${b.prizes ? `${plural(b.prizes, 'great raid')} on record` : 'No great raids so far'}, and ${b.strength > 70 ? 'feared across the region' : b.strength > 40 ? 'a danger to unescorted ships' : 'short of crews and fuel'}.`;
};
