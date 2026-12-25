import { describe, expect, it } from 'vitest';
import { deleteSystem } from '../edit/operations';
import { playerView } from '../edit/playerView';
import { generateGalaxy } from '../sim/generator';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { peopleOf, personaOf } from './cast';
import { encounterTable, type EncounterPlace } from './encounters';
import { hooksOf, nearestHooks } from './hooks';
import { chartedStars, jumpsFrom, moveParty, patchParty, startParty, tripTo, writeLog } from './party';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'GAMEMASTER', systemsPerSubSector: 3, historyYears: 1500 });
const home = g.empires.find((e) => e.status === 'Active' && g.systems.some((s) => s.id === e.capitalSystemId))!.capitalSystemId;
const far = jumpsFrom(g, home);
const goal = [...far].find(([, d]) => d === 4)![0];

describe('game master tools', () => {
  it('finds adventures in what is happening, nearest first', () => {
    const hooks = hooksOf(g);
    expect(hooks.length).toBeGreaterThan(30);
    expect(new Set(hooks.map((h) => h.id)).size).toBe(hooks.length);
    expect(hooksOf(g)).toEqual(hooks);
    expect(hooksOf(g, 1).map((h) => h.text)).not.toEqual(hooks.map((h) => h.text));
    for (const h of hooks) {
      expect(`${h.title} ${h.text}`).not.toMatch(/undefined|null|\bNaN\b|\bthe the\b|\$/i);
      expect(g.systems.some((s) => s.id === h.systemId)).toBe(true);
    }
    const near = nearestHooks(hooks, far).slice(0, 5).map((h) => far.get(h.systemId) ?? 999);
    expect(Math.max(...near)).toBeLessThan(8);
  });

  it('fills every encounter table to exactly twenty', () => {
    const lane = g.hyperlanes[0];
    const places: EncounterPlace[] = [
      ...g.systems.slice(0, 25).map((s) => ({ kind: 'star' as const, id: s.id })),
      ...g.empires.filter((e) => e.status !== 'Extinct').slice(0, 5).map((e) => ({ kind: 'nation' as const, id: e.id })),
      ...(g.wilds ?? []).map((w) => ({ kind: 'wild' as const, id: w.id })),
      { kind: 'lane', from: lane.from, to: lane.to },
    ];
    for (const p of places) {
      const t = encounterTable(g, p);
      let next = 1;
      for (const r of t.rows) {
        expect(r.from).toBe(next);
        expect(r.to).toBeGreaterThanOrEqual(r.from);
        expect(r.text).not.toMatch(/undefined|null|\bthe the\b/i);
        next = r.to + 1;
      }
      expect(next).toBe(21);
      expect(t.title).toBeTruthy();
    }
  });

  it('gives everyone who matters a character that can be changed', () => {
    const people = peopleOf(g);
    expect(new Set(people.map((p) => p.key)).size).toBe(people.length);
    expect(new Set(people.map((p) => p.kind)).size).toBe(3);
    for (const p of people) {
      const x = personaOf(g, p);
      expect(x.manner && x.goal && x.secret).toBeTruthy();
      expect(Object.values(x).join(' ')).not.toMatch(/undefined|null/);
    }
    expect(personaOf({ ...g, cast: { [people[0].key]: { secret: 'Is a robot' } } }, people[0]).secret).toBe('Is a robot');
  });

  it('follows the party from star to star', () => {
    const begun = startParty(g, home);
    const trip = tripTo(begun, goal)!;
    const moved = moveParty(begun, goal);
    expect(moved.party!.systemId).toBe(goal);
    expect(moved.party!.journey).toEqual([home, ...trip.route.systemIds.slice(1)]);
    expect(moved.party!.day).toBe(1 + Math.max(1, Math.round(trip.days)));
    expect(moved.party!.log).toHaveLength(2);
    expect(begun.party!.systemId).toBe(home);
    const known = chartedStars(moved);
    for (const id of moved.party!.journey) expect(known.has(id)).toBe(true);
    const inner = g.systems.find((s) => s.id === goal)!;
    if (deleteSystem(moved, goal) !== moved) expect(deleteSystem(moved, inner.id).party!.systemId).not.toBe(goal);
  });

  it('keeps plans, secrets, and undiscovered stars from the players', () => {
    let m = writeLog(moveParty(startParty(g, home), goal), 'They missed the hidden door');
    m = { ...m, cast: { x: { secret: 'Is a robot' } }, hooks: [{ id: 'h', title: 'Ambush', text: 'Bad news ahead', twist: '', reward: '', systemId: home, state: 'open' }] };
    const open = playerView(m);
    expect(open.systems).toHaveLength(g.systems.length);
    expect(open.party!.journey).toEqual(m.party!.journey);
    expect(JSON.stringify(open)).not.toMatch(/hidden door|Is a robot|Ambush/);
    const fogged = playerView(patchParty(m, { fog: true, charted: [g.systems[g.systems.length - 1].id] }));
    const known = chartedStars(patchParty(m, { charted: [g.systems[g.systems.length - 1].id] }));
    expect(new Set(fogged.systems.map((s) => s.id))).toEqual(known);
    const unseen = g.systems.filter((s) => !known.has(s.id));
    const text = JSON.stringify(fogged);
    for (const s of unseen.slice(0, 40)) expect(text.includes(`"${s.id}"`)).toBe(false);
  });

  it('writes clean sentences', () => {
    const people = peopleOf(g);
    const lines = [
      ...hooksOf(g).flatMap((h) => [h.title, h.text]),
      ...people.flatMap((p) => [p.role, ...p.facts, ...Object.values(personaOf(g, p))]),
      ...g.empires.map((e) => e.lore),
      ...g.events.map((e) => e.description),
    ].filter((t): t is string => typeof t === 'string');
    expect(lines.length).toBeGreaterThan(300);
    // "a unified" and "a one-way" are right, so words with those sounds are left out
    const wrong = /\ba (?!uni|use|one|eu)[aeiou]|\b(the|a|an|of|to|in) \1\b| {2}/i;
    const broken = /\bundefined\b|\bNaN\b|\[object/;
    expect(lines.filter((t) => wrong.test(t) || broken.test(t))).toEqual([]);
  });
});
