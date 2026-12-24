import { LIFE, POWERS } from '../sim/features';
import { currentRuler } from '../sim/leaders';
import { shortNationName } from '../sim/narrative';
import { hashString, PRNG } from '../sim/prng';
import { LANE_TIERS, tierOf } from '../sim/roads';
import { WILD_KINDS, wildSystems } from '../sim/wilds';
import { shipDesign } from '../render/shipDesign';
import type { Empire, GalaxyData, StarSystem, WildRegion } from '../types/galaxy';

/** Tables of what travelers meet, filled with who really lives, trades, and fights there. */

export type EncounterPlace =
  | { kind: 'star' | 'nation' | 'wild'; id: string }
  | { kind: 'lane'; from: string; to: string };

export interface Encounter { from: number; to: number; text: string; danger: number }
export interface EncounterTable { title: string; about: string; rows: Encounter[] }

const DICE = 20;
export const the = (s: string) => (/^the /i.test(s) ? s.replace(/^The /, 'the ') : `the ${s}`);
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const an = (s: string) => `${/^[aeiou]/i.test(s) ? 'An' : 'A'} ${s}`;
type Draft = { text: string; weight: number; danger: number; topic: string };

const WILD_MEETINGS: Record<WildRegion['kind'], (w: WildRegion) => [string, number, number][]> = {
  Nebula: (w) => [['Static swallows the comms. Something large passes close by, unseen', 5, 2], [`Running lights off the bow, inside ${w.name}, that match every turn`, 4, 2], ['A survey ship, blind and drifting, its crew arguing over the map', 4, 1], ['A pocket of clear space, with an old beacon still blinking in it', 3, 1], ['Charged gas arcs across the hull, and one system fails', 4, 3]],
  'Dead Zone': (w) => [[`A wave of radiation from ${w.dweller}; an hour to find shelter`, 5, 4], ['A ghost ship, its crew at their posts, long dead', 5, 3], ['A salvager in a lead-lined hull, coughing, with a chart to sell', 3, 1], ['A warm shelter carved into an asteroid, and supplies for one', 2, 1], ['The instruments show three suns. There is one', 3, 3]],
  Creatures: (w) => [[`One of ${the(w.dweller)}, hunting`, 5, 5], [`A nest of ${w.dweller}, and the parents are away`, 4, 4], ['The ribs of something the size of a moon', 3, 1], ['A hunting ship with its engines bitten off', 4, 2], [`Young ${w.dweller}, curious and much too strong`, 3, 3]],
  Guardians: (w) => [[`${upper(the(w.dweller))} order the ship to stop, in a dead language`, 5, 4], ['A field of wrecks in perfect rows, sorted by age', 4, 2], ['A single guardian, damaged, that asks for help', 2, 3], ['A door in empty space', 2, 3], ['Scholars in a silent ship, taking notes and holding their breath', 3, 1]],
  Pirates: (w) => [[`Raiders from ${w.name}, three ships, asking for the cargo and not the crew`, 6, 4], ['A buoy that calls for help in a voice slightly too calm', 4, 4], ['A pirate captain in need of a doctor', 3, 3], ['A floating market where nothing has a serial number', 3, 2], ['A toll. Exact change is appreciated', 4, 2]],
};

export function encounterTable(g: GalaxyData, place: EncounterPlace, roll = 0): EncounterTable {
  const systems = new Map(g.systems.map((s) => [s.id, s]));
  const nation = new Map(g.empires.map((e) => [e.id, e]));
  const wild = wildSystems(g);
  const drafts: Draft[] = [];
  const add = (topic: string, text: string, weight: number, danger: number) => {
    if (weight > 0 && !drafts.some((d) => d.text === text)) drafts.push({ topic, text, weight, danger });
  };
  let title = '', about = '';
  let around: StarSystem[] = [];
  const nations = new Map<Empire, number>();
  const holds = (id: string | null | undefined, w: number) => {
    const e = nation.get(id ?? '');
    if (e && e.status !== 'Extinct') nations.set(e, Math.max(nations.get(e) ?? 0, w));
  };
  const regions = new Set<WildRegion>();
  let traffic = 1;

  if (place.kind === 'wild') {
    const w = g.wilds?.find((x) => x.id === place.id);
    if (w) {
      regions.add(w);
      around = w.systemIds.flatMap((id) => systems.get(id) ?? []);
      title = w.name;
      about = WILD_KINDS[w.kind].about;
      traffic = 0.3;
      for (const l of g.hyperlanes) for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) if (w.systemIds.includes(a)) holds(systems.get(b)?.empireId, 0.3);
    }
  } else if (place.kind === 'nation') {
    const e = nation.get(place.id);
    if (e) {
      holds(e.id, 1);
      around = g.systems.filter((s) => s.empireId === e.id);
      title = e.name;
      about = `Anywhere in the space of ${shortNationName(e.name)}.`;
    }
  } else {
    const ends = place.kind === 'lane' ? [place.from, place.to] : [place.id];
    around = ends.flatMap((id) => systems.get(id) ?? []);
    title = around.map((s) => s.name).join(' to ');
    for (const s of around) {
      holds(s.empireId, 1);
      if (wild.has(s.id)) regions.add(wild.get(s.id)!);
    }
    const lanes = g.hyperlanes.filter((l) => (place.kind === 'lane' ? ends.includes(l.from) && ends.includes(l.to) : l.from === place.id || l.to === place.id));
    const tier = Math.max(1, ...lanes.map(tierOf));
    traffic = tier / 2;
    about = place.kind === 'lane' ? `Along the ${LANE_TIERS[tier as 1].label.toLowerCase()} between them.` : `In and around the ${title} system.`;
    for (const l of lanes) for (const id of [l.from, l.to]) holds(systems.get(id)?.empireId, 0.35);
  }
  const ids = new Set(around.map((s) => s.id));
  const claimed = around.some((s) => s.empireId);

  for (const w of regions) for (const [text, weight, danger] of WILD_MEETINGS[w.kind](w)) add(`wild-${danger}`, text, weight * (place.kind === 'wild' ? 1.4 : 1), danger);

  const wars = (g.wars ?? []).filter((w) => w.endYear === null);
  for (const [e, near] of nations) {
    const short = shortNationName(e.name);
    const foes = wars.flatMap((w) => (w.aggressorId === e.id || w.aggressorAllyIds.includes(e.id) ? [w.defenderId] : w.defenderId === e.id || w.defenderAllyIds.includes(e.id) ? [w.aggressorId] : [])).flatMap((id) => nation.get(id) ?? []);
    const [small, medium, big] = (['corvettes', 'destroyers', 'cruisers'] as const).map((r) => shipDesign(g, e, r));
    add(`patrol-${e.id}`, `${an(short)} patrol: ${small.className} corvettes, checking papers${foes.length ? ' and looking for deserters' : ''}`, 5 * near, 2);
    if (small.inService + medium.inService + big.inService === 0) drafts.pop();
    const fleet = g.fleets.find((f) => f.empireId === e.id && f.route.some((id) => ids.has(id)));
    if (fleet) add(`fleet-${e.id}`, `${fleet.name}, ${fleet.shipCount} ships strong, passing through without a word`, 3 * near, foes.length ? 4 : 2);
    if (foes[0]) {
      const theirs = shipDesign(g, foes[0], 'cruisers');
      add(`war-${e.id}`, `${an(theirs.className)} cruiser of ${shortNationName(foes[0].name)}, raiding far behind the lines`, 5 * near, 5);
      add(`refugee-${e.id}`, `Refugees from the war with ${shortNationName(foes[0].name)}, forty to a cabin, asking for water`, 4 * near, 1);
      add(`wreck-${e.id}`, `The wreck of ${an(medium.className).replace('A', 'a')} destroyer. One lifeboat is missing`, 3 * near, 2);
    }
    const banned = e.factions?.find((f) => (f.bannedUntil ?? 0) > g.currentYear);
    if (banned) add(`faction-${e.id}`, `A courier of ${banned.name}, outlawed in ${short}, with something sewn into a coat`, 3 * near, 2);
    const loud = e.factions?.filter((f) => !f.ruling && f.approval < 40).sort((a, b) => b.support - a.support)[0];
    if (loud) add(`faction-${e.id}`, `Followers of ${loud.name}, handing out leaflets and counting listeners`, 2.5 * near, 1);
    const r = currentRuler(e);
    if (r) add(`court-${e.id}`, `An envoy of ${r.title} ${r.name}, traveling under a false name and doing it badly`, 1.5 * near, 1);
    const faith = g.faiths?.find((f) => f.id === e.stateFaithId);
    if (faith) add(`faith-${faith.id}`, `Pilgrims of ${faith.name}, singing on an open channel`, 2.5 * near, 1);
    add(`tax-${e.id}`, `A customs officer of ${short} with a quota to fill`, 2 * near * traffic, 1);
  }

  const seen = new Set<string>();
  for (const r of g.tradeRoutes) {
    if (!r.path.some((id) => ids.has(id)) || seen.size >= 3 || seen.has(r.resource)) continue;
    seen.add(r.resource);
    const e = nation.get(r.fromEmpireId);
    if (e) add('trade', `${an(shipDesign(g, e, 'freighter').className)} freighter with ${r.resource} for ${systems.get(r.toSystemId)?.name ?? 'the frontier'}, short of one crew member`, 4 * traffic, 1);
  }
  for (const c of g.crises ?? []) {
    if (c.endYear !== null) continue;
    if (c.kind === 'Plague' && c.systemIds.some((id) => ids.has(id))) add('crisis', `A ship under a yellow flag. ${c.name} is aboard`, 5, 4);
    if (c.empireId && around.some((s) => s.empireId === c.empireId)) add('crisis', `${c.name}, in numbers`, 7, 5);
  }
  for (const s of around) {
    for (const p of s.planets) {
      for (const w of p.populationBillions > 0 ? p.character?.powers ?? [] : []) {
        const act: Partial<Record<typeof w.kind, [string, number]>> = {
          crime: ['collecting what is owed', 3], smugglers: ['running without lights', 2], militia: ['stopping ships in the name of the people', 3], cult: ['offering passage to anyone who will listen', 2], union: ['blockading a company freighter', 2], natives: ['following a survey ship, from a distance', 1],
        };
        const [doing, danger] = act[w.kind] ?? [`traveling on business of the ${POWERS[w.kind].label.toLowerCase()}`, 1];
        add(`power-${w.kind}`, `People of ${w.name} from ${p.name}, ${doing}`, (1 + w.strength / 30) / Math.sqrt(around.length), danger);
      }
      const life = p.character?.life;
      if (life?.state === 'wild' && place.kind === 'star') add('life', `On ${p.name}: ${life.name}. ${LIFE[life.kind].what}`, 3, 3);
    }
  }
  if (!claimed && place.kind !== 'wild') add('free', 'Prospectors, armed, who say that they were here first', 4, 2);
  add('odd', 'A distress call, recorded eleven years ago', 2, 2);
  add('odd2', 'A lone trader who will swap anything for news', 3 * Math.max(0.6, traffic), 1);
  add('odd3', 'An empty lifeboat, still warm', 2, 2);
  add('odd4', 'Nothing. The stars are very bright, and somebody aboard has a birthday', 3, 1);
  add('odd5', 'Engine trouble, and only one port within reach', 3, 2);
  add('odd6', 'A sealed cargo pod with a name on it: the name of someone aboard', 1, 2);

  // Ten entries, likely ones first, no more than two of a kind
  const rng = new PRNG(hashString(`${g.config.seed}|${JSON.stringify(place)}|${roll}|encounters`));
  const chosen: Draft[] = [];
  const pool = [...drafts];
  while (chosen.length < 10 && pool.length) {
    const d = rng.pickWeighted(pool.map((value) => ({ value, weight: value.weight })));
    pool.splice(pool.indexOf(d), 1);
    if (chosen.filter((c) => c.topic === d.topic).length < 2) chosen.push(d);
  }
  chosen.sort((a, b) => b.weight - a.weight);
  const all = chosen.reduce((n, d) => n + d.weight, 0);
  const share = chosen.map((d) => Math.max(1, Math.round((d.weight / all) * DICE)));
  // Rounding must still fill the die exactly
  for (let off = share.reduce((a, b) => a + b, 0) - DICE, i = 0; off !== 0; i = (i + 1) % share.length) {
    if (off < 0) share[i]++, off++;
    else if (share[i] > 1) share[i]--, off--;
  }
  let at = 1;
  return { title, about, rows: chosen.map((d, i) => ({ from: at, to: (at += share[i]) - 1, text: d.text, danger: d.danger })) };
}

export const DANGER_WORDS = ['', 'Harmless', 'Tricky', 'Risky', 'Dangerous', 'Deadly'];
