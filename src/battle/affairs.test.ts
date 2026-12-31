import { describe, expect, it } from 'vitest';
import { hooksOf } from '../gm/hooks';
import { playerView } from '../edit/playerView';
import { generateGalaxy } from '../sim/generator';
import { DEFAULT_GALAXY_CONFIG, type CompanyKind } from '../types/galaxy';
import { bandMaps, communityMaps, companyMaps, disputeMaps, embassiesAt, hostageMap, livery, plotMaps } from './affairs';
import { ASSETS } from './assets';
import { HOUSES } from './buildings';
import { sceneFor, sceneOf, type BattleMap } from './maps';
import { reach } from './stage';
import { hookMap, namedShipMaps, pageMaps, worldMaps } from './subjects';
import { foundryScene } from './tabletop';

/** Offices, embassies, quarters, havens, and safe houses can be walked through, and hold what they are for. */

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'A2', systemsPerSubSector: 3, historyYears: 2000 });
const worlds = g.systems.flatMap((s) => s.planets), open = <T extends { until?: number }>(x: T[]) => x.filter((y) => y.until === undefined);
const kinds = (m: BattleMap) => new Set(sceneOf(m, m.state).props.map((p) => p.kind));
const sound = (m: BattleMap) => {
  const s = sceneOf(m, m.state), what = `${m.set.title} (${m.id})`;
  expect(reach(s).lost, what).toEqual([]);
  for (const p of s.props) expect(ASSETS[p.kind], `${what}: ${p.kind}`).toBeTruthy();
  for (const p of s.spots) expect(p.x >= 0 && p.y >= 0 && p.x <= s.w && p.y <= s.h, `${what}: ${p.name}`).toBe(true);
  expect(`${m.label} ${m.set.title} ${m.set.about}`, what).not.toMatch(/undefined|NaN|\bnull\b|\.\./);
  return s;
};
const some = <T>(list: T[], n: number) => list.filter((_, i) => i % Math.max(1, Math.ceil(list.length / n)) === 0);

describe('battle maps of affairs', () => {
  it('gives every kind of company a head office fitted out for its trade', () => {
    const FOR: Record<CompanyKind, string[]> = { shipping: ['console'], mining: ['labbench', 'drill'], banking: ['teller', 'safe'], arms: ['showcase', 'belt'], goods: ['bench', 'showcase'], salvage: ['shuttle', 'belt'] };
    const like = companyMaps(g, g.companies!.find((c) => c.until === undefined)!)[0].maps[0];
    for (const [kind, works] of Object.entries(HOUSES)) for (let i = 0; i < 4; i++) {
      const m: BattleMap = { ...like, set: { ...like.set, seed: `${kind}${i}`, style: (['built', 'plated', 'carved', 'winged'] as const)[i] }, make: { kind: 'works', works } }, s = sound(m), have = new Set(s.props.map((p) => p.kind));
      for (const k of FOR[kind as CompanyKind]) expect([...have].some((x) => x === k), `${kind} ${i}: ${k} among ${[...have].join()}`).toBe(true);
    }
  });

  it('maps every company, in one color wherever it goes', () => {
    for (const c of g.companies!) {
      const groups = companyMaps(g, c), all = groups.flatMap((x) => x.maps);
      expect(all.length, c.name).toBeGreaterThan(0);
      expect(new Set(all.map((m) => m.set.tint))).toEqual(new Set([livery(c)]));
      expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
    }
    for (const c of some(g.companies!, 5)) companyMaps(g, c).flatMap((x) => x.maps).slice(0, 4).forEach(sound);
    expect(pageMaps(g, `company:${g.companies![0].id}`).length).toBeGreaterThan(0);
  });

  it('puts embassies in foreign capitals, built the way they build at home', () => {
    const all = worlds.flatMap((p) => embassiesAt(g, p).map((m) => ({ p, m })));
    expect(all.length).toBeGreaterThan(4);
    for (const { p, m } of some(all, 4)) {
      const s = sound(m), rooms = s.rooms.map((r) => r.name);
      expect(rooms).toEqual(expect.arrayContaining(['Reception of state', 'Cipher room signal', 'Visa office']));
      expect(s.props.some((x) => x.kind === 'flag')).toBe(true);
      expect(m.set.title).toContain(p.name);
      expect(worldMaps(g, p).flatMap((x) => x.maps).some((x) => x.id === m.id)).toBe(true);
    }
  });

  it('gives communities streets hung with their own colors, and exiles a hall', () => {
    const here = open(g.communities!);
    for (const c of some(here, 6)) {
      const [quarter] = communityMaps(g, c), s = sound(quarter);
      if (quarter.set.land && !/Giant|Ocean/.test(quarter.set.land.biome)) expect(s.props.some((p) => p.kind === 'festoon' || p.kind === 'pennant'), quarter.set.title).toBe(true);
    }
    // Any community whose nation has died becomes one of exiles
    const exiles = here.map((c) => (c.exiled !== undefined || c.legion ? c : { ...c, exiled: 1900 }));
    for (const c of some(exiles, 3)) expect(sound(communityMaps(g, c).find((m) => m.id.startsWith('exiles-'))!).rooms.some((r) => r.kind === 'workshop')).toBe(true);
  });

  it('fits out havens, border posts, safe houses, and the houses of hostages', () => {
    const band = open(g.bands!)[0], lair = g.wilds!.find((w) => w.id === band.regionId), haven = bandMaps(g, band, lair, (id) => namedShipMaps(g, g.warships!.find((w) => w.id === id)!).flatMap((x) => x.maps));
    const rooms = sound(haven[0]).rooms.map((r) => r.kind);
    for (const need of ['bazaar', 'spoils', 'cell', 'bunks', 'galley', 'washroom', 'life', 'reactor']) expect(rooms, need).toContain(need);
    const quarrels = open(g.dealings!.flatMap((d) => d.disputes));
    expect(quarrels.length).toBeGreaterThan(0);
    const [post, patrols] = disputeMaps(g, quarrels[0]);
    expect(kinds(post).has('boom')).toBe(true);
    expect(sound(post).rooms.some((r) => r.kind === 'inspection')).toBe(true);
    sound(patrols);
    for (const p of some(g.plots!, 4)) for (const m of plotMaps(g, p)) sound(m);
    for (const h of some(g.dealings!.flatMap((d) => d.hostages), 3)) { const m = hostageMap(g, h); if (m) sound(m); }
  });

  it('plays adventures about them where they happen', () => {
    const hooks = hooksOf(g).filter((h) => /^(firm|exiles|dispute|hostage|plot|pact|band):/.test(h.id)), seen = new Set<string>();
    for (const h of hooks) {
      const kind = h.id.split(':')[0], m = hookMap(g, h);
      expect(m, h.id).toBeTruthy();
      if (!seen.has(kind)) { seen.add(kind); sound(m!); }
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('keeps secret operations out of the players’ copy', () => {
    const secret = g.plots!.filter((p) => p.exposed === undefined), shown = playerView(g);
    expect(secret.length).toBeGreaterThan(0);
    const ids = shown.systems.flatMap((s) => s.planets).flatMap((p) => worldMaps(shown, p)).flatMap((x) => x.maps.map((m) => m.id));
    for (const p of secret) expect(ids).not.toContain(`cell-${p.id}`);
  });

  it('exports them to Foundry with doors and lights', () => {
    const m = worlds.flatMap((p) => embassiesAt(g, p))[0], f = JSON.parse(foundryScene(sceneFor({ ...m, state: 'quiet' }), 'x', 70, true, { distance: 5, units: 'ft' }));
    expect(f.walls.some((w: { door: number }) => w.door === 1)).toBe(true);
    expect(f.lights.length).toBeGreaterThan(5);
  });
});
