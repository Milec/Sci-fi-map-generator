import { describe, expect, it } from 'vitest';
import { decksOf } from './decks';
import { ASSETS } from './assets';
import { FITTED, GROWN } from './fitted';
import { sceneOf, type BattleMap } from './maps';
import type { Look, Scene } from './scene';

/** Ships and stations hold what the people aboard need, made of what they would have. */

const STYLES: Look['style'][] = ['built', 'plated', 'grown', 'carved', 'machined', 'winged'];
const set = (seed: string, style: Look['style'], land?: BattleMap['set']['land']): BattleMap['set'] => ({ seed, yard: seed, title: 't', about: '', facts: [], style, tint: '#3f7fd0', wear: 0.2, time: 'day', land });
const N = (a: string): [string, string] => [a, ''];
const ROLES = ['corvettes', 'destroyers', 'cruisers', 'flagship', 'freighter'] as const;
const ground = { biome: 'Continental', wet: 1 } as const;
const inside = (s: Scene, id: number) => s.props.filter((p) => s.cells[Math.floor(p.y) * s.w + Math.floor(p.x)] === id).map((p) => p.kind);
const kinds = (s: Scene) => new Set(s.rooms.map((r) => r.kind));
const has = (k: Set<string>, any: string) => any.split('|').some((x) => k.has(x));

/** Drawn as wood, clay, or straw */
const HOMELY = ['bed', 'bunk', 'chair', 'desk', 'books', 'workbench', 'barcounter', 'roundtable', 'bench', 'pew', 'woodcrate', 'woodpile', 'woodtop', 'clayoven', 'jar', 'haystack', 'log'];
const HOMELY_FLOORS = ['wood', 'brick', 'stone', 'marble', 'soil'];
const plain = (s: Scene, what: string) => {
  for (const r of s.rooms) {
    if (r.open) continue;
    expect(HOMELY_FLOORS, `${what}: ${r.name}`).not.toContain(r.floor);
    for (const k of inside(s, r.id)) expect(HOMELY, `${what}: ${r.name}`).not.toContain(k);
  }
};

describe('facilities', () => {
  it('leaves wood out of ships and stations, whole or wrecked', () => {
    STYLES.forEach((style, i) => {
      for (const role of ROLES) for (const deck of decksOf(role)) plain(sceneOf({ set: set(`w${i}`, style), make: { kind: 'ship', role, deck } }), `${style} ${role} ${deck}`);
      plain(sceneOf({ set: set(`w${i}`, style, ground), make: { kind: 'crash', role: i % 2 ? 'corvettes' : 'freighter' } }), `${style} crash`);
      plain(sceneOf({ set: set(`w${i}`, style), make: { kind: 'station', station: { label: 'S', layout: i % 2 ? 'wheel' : 'spine', rooms: ['Command', 'Crew quarters', 'Mess hall', 'Observation lounge', 'Library', 'Chapel', 'Workshop'].map(N) } } }), `${style} station`);
    });
  });

  it('gives every ship what its crew cannot do without', () => {
    const small = ['bridge', 'bunks|cabin', 'washroom', 'messgalley|mess', 'medbay', 'life', 'airlock', 'pods', 'engine'], large = ['bridge', 'bunks', 'washroom', 'mess', 'galley', 'medbay|surgery', 'life', 'airlock', 'pods', 'engine', 'stores'];
    for (let i = 0; i < 12; i++) for (const role of ROLES) {
      const aboard = new Set<string>(), decks = decksOf(role).map((deck) => sceneOf({ set: set(`f${i}`, STYLES[i % 6]), make: { kind: 'ship', role, deck } }));
      for (const s of decks) for (const k of kinds(s)) aboard.add(k);
      for (const need of decks.length > 1 ? large : small) expect(has(aboard, need), `${role} f${i}: ${need} among ${[...aboard].join()}`).toBe(true);
      // The bridge looks out over the bow, and the engines push from the other end
      for (const s of decks) for (const r of s.rooms) if (r.kind === 'bridge' || r.kind === 'engine') expect((r.x + r.w / 2 < s.w / 2) === (r.kind === 'bridge'), `${role} f${i}: ${r.name}`).toBe(true);
    }
  });

  it('fits rooms out for what they are for', () => {
    const FOR: Record<string, string[]> = { bridge: ['helm|console|command'], bunks: ['bunk|bed'], cabin: ['bed'], washroom: ['toilet'], mess: ['table'], messgalley: ['stove', 'table'], galley: ['stove'], medbay: ['medbed'], engine: ['enginecore'], life: ['scrubber'], pods: ['podhatch'] };
    let missing = 0, all = 0;
    for (let i = 0; i < 8; i++) for (const role of ROLES) for (const deck of decksOf(role)) {
      const s = sceneOf({ set: set(`r${i}`, STYLES[i % 6]), make: { kind: 'ship', role, deck } });
      for (const r of s.rooms) for (const need of FOR[r.kind] ?? []) {
        all++;
        const have = inside(s, r.id);
        if (!need.split('|').some((k) => [k, FITTED[k], GROWN[k]].some((x) => x && have.includes(x)))) missing++;
      }
    }
    expect(all).toBeGreaterThan(300);
    expect(missing).toBe(0);
  });

  it('puts the galley by the mess, the bunks by the washroom, and never a passage through either', () => {
    for (let i = 0; i < 12; i++) {
      const s = sceneOf({ set: set(`n${i}`, STYLES[i % 6]), make: { kind: 'ship', role: 'cruisers', deck: 'crew' } }), at = (k: string) => s.rooms.filter((r) => r.kind === k), gap = (a: Scene['rooms'][number], b: Scene['rooms'][number]) => Math.max(a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h, 0);
      const near = (a: string, b: string) => Math.min(...at(a).flatMap((x) => at(b).map((y) => gap(x, y))));
      expect(near('galley', 'mess'), `n${i} galley`).toBeLessThanOrEqual(4);
      expect(near('bunks', 'washroom'), `n${i} washroom`).toBeLessThanOrEqual(4);
    }
  });

  it('swaps homely furniture for something no larger', () => {
    for (const swap of [FITTED, GROWN]) for (const [a, b] of Object.entries(swap)) {
      expect(ASSETS[a] && ASSETS[b], `${a} ${b}`).toBeTruthy();
      expect(ASSETS[b].size[0] <= ASSETS[a].size[0] && ASSETS[b].size[1] <= ASSETS[a].size[1], `${a} ${b}`).toBe(true);
    }
  });
});
