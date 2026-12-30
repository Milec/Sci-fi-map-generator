import { describe, expect, it } from 'vitest';
import type { PlanetBiome } from '../types/galaxy';
import { sees, type Camper, type Hints, type Wild } from './country';
import { lieAt } from './ground';
import type { Era } from './home';
import { sceneOf } from './maps';
import type { Prop, Scene } from './scene';
import type { Setting } from './setting';
import { reach } from './stage';

const KINDS: Wild[] = ['wilds', 'camp', 'ambush', 'nest', 'landing', 'battle', 'dig', 'graves'];
const BIOMES: PlanetBiome[] = ['Continental', 'Desert', 'Tundra', 'Barren', 'Tropical', 'Molten', 'Savanna', 'Alpine', 'Relic', 'Toxic', 'Ocean'];
const land = (seed: string, what: Wild, biome: PlanetBiome, more: Hints & { era?: Era } = {}): Scene => {
  const { era, ...hints } = more;
  const set: Setting = { seed, yard: 'yard', title: 'Somewhere', about: '', facts: [], style: 'built', tint: '#3f7fd0', wear: 0.3, time: 'day', land: { biome, wet: 1, airless: biome === 'Barren', era } } as Setting;
  return sceneOf({ set, make: { kind: 'wild', what, ...hints } } as Parameters<typeof sceneOf>[0]);
};
const has = (s: Scene, kinds: RegExp) => s.props.filter((p) => kinds.test(p.kind));
const spots = (s: Scene, names: RegExp) => s.spots.filter((p) => names.test(p.name));
/** Where the land lies, where its paths run, and where the first few things stand */
const print = (s: Scene) => JSON.stringify([s.w, s.h, s.terrain?.tracks.map((t) => t.points.slice(0, 3).map((p) => p.map(Math.round))), s.props.slice(0, 6).map((p) => [p.kind, Math.round(p.x), Math.round(p.y)])]);

describe('Open country', () => {
  it('is laid out differently every time, and the same way for the same place', () => {
    for (const what of KINDS) {
      const seen = ['a', 'b', 'c', 'd'].map((seed) => print(land(seed, what, 'Continental')));
      expect(new Set(seen).size, what).toBe(4);
      expect(print(land('a', what, 'Continental')), what).toBe(seen[0]);
    }
  });

  it('can be walked from end to end, with nothing left out on open water', () => {
    KINDS.forEach((what, k) => { for (let i = 0; i < 4; i++) {
      const biome = BIOMES[(i * 3 + k) % BIOMES.length], s = land(`walk${i}`, what, biome), r = reach(s), name = `${what} on ${biome} ${i}`;
      expect(r.lost, name).toEqual([]);
      expect(r.whole, name).toBeGreaterThan(0.6);
      for (const p of s.spots) expect(p.x >= 0 && p.y >= 0 && p.x <= s.w && p.y <= s.h, `${name}: ${p.name}`).toBe(true);
      expect(new Set(s.spots.map((p) => p.name)).size, name).toBe(s.spots.length);
      for (const p of has(s, /^(tent|shelter|rover|truck|crate|campfire|generator|table)$/)) if (!s.cells[Math.floor(p.y) * s.w + Math.floor(p.x)]) expect(lieAt(s.terrain!, p.x, p.y).deep, `${name}: ${p.kind}`).toBeLessThanOrEqual(0);
    } });
  });

  it('gives ambushers cover, and a view of the road', () => {
    for (let i = 0; i < 6; i++) {
      const s = land(`ambush${i}`, 'ambush', BIOMES[i]), convoy = spots(s, /^Stopped/)[0], posts = spots(s, /position|Cutoff|Rear guard/);
      expect(convoy, `${i}`).toBeTruthy();
      expect(posts.length, `${i}`).toBeGreaterThan(1);
      const road = s.terrain!.tracks.filter((t) => t.kind !== 'river').flatMap((t) => t.points);
      for (const p of posts) {
        // The name is written just behind the cover, so look out from the cover itself
        const cover = has(s, /sandbags|boulder|log|barricade|crate/).filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < 3.2);
        expect(cover.length, `${i} ${p.name}`).toBeGreaterThan(0);
        expect(cover.some((o) => road.some((q) => Math.hypot(q[0] - o.x, q[1] - o.y) < 24 && sees(s.terrain!, [o.x, o.y], q))), `${i} ${p.name}`).toBe(true);
      }
    }
  });

  it('always has a shuttle where one has landed, even among people who have never built one', () => {
    for (const [i, biome] of BIOMES.entries()) expect(has(land(`landing${i}`, 'landing', biome), /^shuttle$/).length, biome).toBeGreaterThan(0);
    const s = land('visitors', 'landing', 'Savanna', { era: 'early' });
    expect(has(s, /^shuttle$/)).toHaveLength(1);
    expect(has(s, /^pad$/)).toHaveLength(0);
  });

  it('camps the way each kind of people would', () => {
    const camp = (who: Camper) => land('camp', 'camp', 'Savanna', { who });
    const names: Record<Camper, RegExp> = { survey: /table|Sample|Instrument/i, patrol: /Command tent/, traders: /freight|Goods|stall/i, squatters: /first hut|Salvage/, raiders: /Loot|Prisoners|Arms/, hunters: /Drying racks/, lost: /Cold fire/ };
    for (const who of Object.keys(names) as Camper[]) expect(spots(camp(who), names[who]).length, who).toBeGreaterThan(0);
  });

  it('lights no fires where there is no air', () => {
    for (let i = 0; i < 4; i++) for (const what of ['camp', 'battle', 'ambush', 'wilds'] as Wild[]) expect(has(land(`air${i}`, what, 'Barren'), /^(campfire|fire|tent|tree|bush)$/).map((p: Prop) => p.kind), `${what} ${i}`).toEqual([]);
  });

  it('fights its wars with what it has', () => {
    for (let i = 0; i < 4; i++) { const s = land(`war${i}`, 'battle', 'Continental', { era: 'early' }); expect(s.terrain!.craters).toHaveLength(0); expect(has(s, /rover|truck|crawler|turret/), `${i}`).toHaveLength(0); }
  });
});
