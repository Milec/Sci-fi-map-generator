import { describe, expect, it } from 'vitest';
import { encounterTable, type EncounterPlace } from '../gm/encounters';
import { hooksOf } from '../gm/hooks';
import { zip } from '../export/zip';
import { cityPlan } from '../render/cityPlan';
import { generateGalaxy } from '../sim/generator';
import { FEATURES, PHENOMENA, PHENOMENON_KINDS } from '../sim/features';
import { surfaceOf } from '../sim/surface';
import { DEFAULT_GALAXY_CONFIG, type Planet, type WorldFeatureId } from '../types/galaxy';
import { ASSETS } from './assets';
import { barriers } from './barriers';
import { LANDS, lieAt } from './ground';
import { homeOf, swapsOf, type Level } from './home';
import { sceneFor, sceneOf, type BattleMap } from './maps';
import { painter } from './render';
import { cellOf, EDGE, type Scene } from './scene';
import { spin } from './spin';
import { passable, walk } from './stage';
import { clashMaps, encounterMap, hookMap, placeMaps, quarterMap, shipMaps, starMaps, wildMaps, worldMaps } from './subjects';
import { foundryScene, universalVTT } from './tabletop';
import { featureSite, moodOf, phenomenonSite, scarSite, type Site } from './world';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'BATTLEMAPS', systemsPerSubSector: 3, historyYears: 1500 });
const kindOf = (m: BattleMap) => `${m.make.kind}${'what' in m.make ? `:${m.make.what}` : ''}`;
const worlds = g.systems.flatMap((s) => s.planets);

/** One map of every kind and every biome found among a galaxy's stars and wild places */
const samples = new Map<string, BattleMap>();
for (const m of [...g.systems.slice(0, 60).flatMap((s) => starMaps(g, s)), ...(g.wilds ?? []).flatMap((w) => wildMaps(g, w))].flatMap((x) => x.maps)) {
  const key = `${kindOf(m)}|${m.set.land?.biome ?? 'space'}`;
  if (!samples.has(key)) samples.set(key, m);
}
const first = (kind: string) => [...samples].find(([k]) => k.startsWith(kind))![1];

/** Rooms that cannot be walked to from the largest connected part of a map */
function cutOff(s: Scene): string[] {
  const free = passable(s), seen = new Uint8Array(free.length);
  let far: Int16Array | null = null, most = 0;
  for (let i = 0; i < free.length; i++) {
    if (!free[i] || seen[i]) continue;
    const f = walk(s, free, i % s.w, Math.floor(i / s.w));
    let n = 0;
    f.forEach((v, j) => { if (v >= 0) { seen[j] = 1; n++; } });
    if (n > most) [most, far] = [n, f];
  }
  return s.rooms.filter((r) => {
    const mine: number[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (s.cells[cellOf(s, x, y)] === r.id && free[cellOf(s, x, y)]) mine.push(cellOf(s, x, y));
    return mine.length > 0 && !mine.some((i) => far![i] >= 0);
  }).map((r) => r.name || r.kind);
}

describe('battle maps', () => {
  it('covers ships, stations, towns, works, wrecks, caves, and open country', () => {
    const kinds = new Set([...samples.values()].map((m) => m.make.kind));
    for (const k of ['ship', 'station', 'crash', 'town', 'works', 'port', 'farm', 'cave', 'wild', 'boarding', 'rocks']) expect(kinds, k).toContain(k);
    expect(new Set([...samples.values()].map((m) => m.set.land?.biome)).size).toBeGreaterThan(8);
  });

  it('lays out every kind with known furniture, places inside the map, and no room cut off', () => {
    for (const [key, m] of samples) for (const state of ['quiet', 'fought'] as const) {
      const s = sceneOf({ ...m, others: { name: 'Opposition', note: '' } }, state);
      for (const p of s.props) { expect(ASSETS[p.kind], `${key} ${p.kind}`).toBeDefined(); expect(Number.isFinite(p.x + p.y + p.turn + p.k), key).toBe(true); }
      expect(s.spots.slice(0, 2).map((p) => p.name)).toEqual(['Party starts here', 'Opposition']);
      for (const p of s.spots) expect(p.x >= 0 && p.y >= 0 && p.x <= s.w && p.y <= s.h && !/undefined|NaN/.test(p.name + p.note), `${key} ${p.name}`).toBe(true);
      expect(cutOff(s), key).toEqual([]);
    }
  });

  it('keeps wings, engines, and claws on the map, and out of the rooms', () => {
    const e = g.empires.find((x) => x.status === 'Active')!, props = (s: Scene) => s.props.filter((p) => !s.cells[cellOf(s, Math.floor(p.x), Math.floor(p.y))]);
    for (const style of ['built', 'winged', 'machined', 'carved', 'plated', 'grown'] as const) for (const role of ['corvettes', 'freighter', 'flagship'] as const) {
      const m = shipMaps(g, e, role)[0].maps[0], s = sceneOf({ ...m, set: { ...m.set, style } }), hull = s.hulls[0];
      expect(hull.parts!.length).toBeGreaterThan(3);
      for (const { shape: { box } } of hull.parts!) { expect(box[0]).toBeGreaterThan(-0.5); expect(box[1]).toBeGreaterThan(-0.5); expect(box[2]).toBeLessThan(s.w + 0.5); expect(box[3]).toBeLessThan(s.h + 0.5); }
      expect(props(s).filter((p) => p.kind === 'nozzle').length).toBeGreaterThan(0);
      if (role !== 'freighter') expect(props(s).filter((p) => p.kind === 'shipgun').length).toBeGreaterThan(1);
    }
  });

  it('builds a city-world from decks and towers, with nothing on it that needs open ground', () => {
    const at = { biome: 'Ecumenopolis', wet: 1 } as const, wild = first('wild:wilds'), town = first('town'), RUSTIC = ['haystack', 'well', 'crop', 'campfire', 'log', 'orepile', 'rock', 'tree', 'bush'];
    const shops = town.make.kind === 'town' ? town.make.town.shops : [], makes: BattleMap['make'][] = [
      ...(['wilds', 'camp', 'ambush', 'nest', 'landing', 'battle', 'dig', 'graves'] as const).map((what) => ({ kind: 'wild', what }) as const), ...(['cave', 'nest', 'hideout'] as const).map((what) => ({ kind: 'cave', what }) as const),
      { kind: 'farm', crop: 'grain' }, { kind: 'port' }, { kind: 'crash', role: 'corvettes' }, first('works').make, { kind: 'ruin', old: false, rooms: [['Great hall'], ['Archive'], ['Kitchen'], ['Store']] },
      ...(['plain', 'rich', 'poor'] as const).flatMap((tone) => [true, false].map((square) => ({ kind: 'town', town: { shops, crossing: !square, square, tone, stalls: square ? 2 : 0 } }) as const)),
    ];
    for (const make of makes) for (const [seed, state] of [['a', 'quiet'], ['b', 'held'], ['c', 'fought'], ['d', 'quiet']] as const) {
      const key = `${JSON.stringify(make).slice(0, 60)} ${seed}`, s = sceneOf({ ...wild, make, others: { name: 'Opposition', note: '' }, set: { ...wild.set, mood: undefined, seed: `city ${seed}`, land: { ...at } } }, state), free = passable(s);
      expect(cutOff(s), key).toEqual([]);
      expect(s.towers!.length > 1 || !!s.depths, key).toBe(true);
      expect(s.props.filter((p) => RUSTIC.includes(p.kind)).map((p) => p.kind), key).toEqual([]);
      for (const p of s.spots.slice(0, 2)) expect(free[cellOf(s, Math.floor(p.x), Math.floor(p.y))], `${key} ${p.name}`).toBeTruthy();
      expect(JSON.parse(foundryScene(s, 'x', 70, true, { distance: 5, units: 'ft' })).walls.length, key).toBeGreaterThan(8);
    }
  });

  it('builds every size of settlement to suit every kind of world', () => {
    const town = first('town'), shops = town.make.kind === 'town' ? town.make.town.shops : [], OPEN_AIR = ['campfire', 'brazier', 'tent', 'haystack', 'well', 'stall', 'crop', 'log'], MODERN = ['rover', 'truck', 'aircar', 'terminal', 'lamppost', 'solar', 'generator', 'dish'];
    let n = 0;
    for (const biome of Object.keys(LANDS) as (keyof typeof LANDS)[]) {
      const shapes = new Set<string>(), airless = ['Molten', 'Barren', 'BarrenCold', 'Frozen', 'Shattered'].includes(biome);
      const at = (level: Level, more: Partial<NonNullable<BattleMap['set']['land']>> = {}, make?: BattleMap['make']) => {
        const key = `${biome} ${more.era ?? ''} ${make?.kind ?? level}`, set: BattleMap['set'] = { ...town.set, seed: key, wear: 0.3, land: { biome, wet: 1, airless, ...more } };
        const s = sceneOf({ ...town, make: make ?? { kind: 'town', town: { shops, level, crossing: true, tone: 'plain', stalls: 2, walled: more.era === 'early' } }, others: { name: 'Opposition', note: '' }, set }, (['quiet', 'held', 'fought'] as const)[n++ % 3]);
        expect(cutOff(s), key).toEqual([]);
        expect(s.rooms.filter((r) => !r.open && !r.hall).length, key).toBeGreaterThan(more.era === 'stone' || level === 'outpost' ? 1 : 3);
        const free = passable(s);
        for (const p of s.spots.slice(0, 2)) expect(free[cellOf(s, Math.floor(p.x), Math.floor(p.y))], `${key} ${p.name}`).toBeTruthy();
        return s;
      };
      for (const level of ['outpost', 'village', 'town', 'city', 'metropolis'] as const) {
        const s = at(level);
        shapes.add(`${s.w}x${s.h}`);
        if (homeOf({ biome, airless }) === 'sealed' && level !== 'metropolis') {
          expect(s.rooms.some((r) => r.kind === 'airlock'), `${biome} ${level}`).toBe(true);
          expect(s.props.filter((p) => OPEN_AIR.includes(p.kind) && !s.cells[cellOf(s, Math.floor(p.x), Math.floor(p.y))]).map((p) => p.kind), `${biome} ${level}`).toEqual([]);
          expect([...s.west, ...s.north].filter((e) => e === EDGE.hull).length, `${biome} ${level}`).toBeGreaterThan(60);
        }
      }
      if (biome !== 'Ecumenopolis') expect(shapes.size, biome).toBeGreaterThan(3);
      at('village', {}, { kind: 'farm', crop: 'grain' }); at('town', {}, { kind: 'port' });
      if (/Giant|Ecumenopolis/.test(biome)) continue;
      for (const [era, level] of [['stone', 'village'], ['early', 'town']] as const) expect(at(level, { era, native: true }).props.filter((p) => MODERN.includes(p.kind)).map((p) => p.kind), `${biome} ${era}`).toEqual([]);
    }
  });

  it('gives no two places of a kind the same layout', () => {
    const N = (a: string): [string, string] => [a, ''], shops = [[N('Tavern bar'), N('Kitchen')], [N('General shop'), N('Store')], [N('Repair workshop')], [N('Clinic')], [N('Town office'), N('Archive')]];
    const town = (level: Level, square = false): BattleMap['make'] => ({ kind: 'town', town: { shops, crossing: true, square, tone: 'plain', stalls: 2, level } });
    const makes: BattleMap['make'][] = [...(['outpost', 'village', 'town', 'city', 'metropolis'] as const).map((l) => town(l)), town('town', true), town('city', true), { kind: 'farm', crop: 'grain' }, { kind: 'vault', heart: N('Vault'), guard: N('Guardian hall'), wings: [N('Dry crypt'), N('Star archive')] }, { kind: 'ruin', old: true, rooms: ['Great hall', 'Archive', 'Chapel', 'Quarters', 'Store'].map(N) },
      ...(['mine', 'wreck', 'pirates'] as const).map((what) => ({ kind: 'rocks', what }) as const), ...(['wheel', 'spine'] as const).map((layout) => ({ kind: 'station', station: { label: 'Station', layout, rooms: ['Command', 'Crew quarters', 'Mess hall', 'Reactor', 'Stores', 'Infirmary', 'Workshop'].map(N) } }) as const),
      { kind: 'port' }, { kind: 'works', works: { heart: N('Assembly hall'), rooms: [N('Machine workshop'), N('Canteen')], yard: ['truck', 'tank'], around: 'fence', tone: 'plain' } }];
    for (const make of makes) {
      const plans = ['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => {
        const s = sceneOf({ set: { seed, title: 't', about: '', facts: [], style: 'built', tint: '#3f7fd0', wear: 0.3, time: 'day', land: { biome: 'Continental', wet: 1 } }, make, others: { name: 'o', note: '' } });
        expect(cutOff(s), `${JSON.stringify(make).slice(0, 80)} ${seed}`).toEqual([]);
        return `${s.w}x${s.h}:${s.rooms.map((r) => `${r.x},${r.y},${r.w},${r.h}`).join(' ')}${s.rooms.length ? '' : s.props.map((q) => `${q.kind}${q.x.toFixed()}`).join(' ')}`;
      });
      expect(new Set(plans).size, JSON.stringify(make).slice(0, 160)).toBe(plans.length);
    }
  });

  it('plans ships by class: one plan for one class, wherever it is met', () => {
    const plan = (yard: string, seed: string, deck: 'whole' | 'crew' | 'hangar', role: 'corvettes' | 'freighter' | 'cruisers') => sceneOf({ set: { seed, yard, title: 't', about: '', facts: [], style: 'built', tint: '#3f7fd0', wear: 0.3, time: 'day' }, make: { kind: 'ship', role, deck } }), names = (s: Scene) => s.rooms.filter((r) => !r.hall && r.name).map((r) => r.name).join();
    for (const [role, deck] of [['corvettes', 'whole'], ['freighter', 'whole'], ['cruisers', 'crew'], ['cruisers', 'hangar']] as const) {
      const all = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((y) => plan(y, y, deck, role));
      for (const s of all) expect(cutOff(s), `${role} ${deck}`).toEqual([]);
      expect(new Set(all.map((s) => s.rooms.map((r) => `${r.x},${r.y},${r.w},${r.h}`).join())).size, `${role} ${deck}`).toBe(all.length);
      expect(new Set(all.map(names)).size, `${role} ${deck}`).toBeGreaterThan(6);
      expect(names(plan('a', 'elsewhere', deck, role)).replace(/,?(Smugglers’ hold|Hidden cabin)/, '')).toBe(names(all[0]).replace(/,?(Smugglers’ hold|Hidden cabin)/, ''));
    }
  });

  it('turns a map without changing what is on it', () => {
    const s = sceneOf(first('works')), t = spin(s, 1), back = spin(s, 4), lie = (q: Scene, x: number, y: number) => ({ ...lieAt(q.terrain!, x, y) });
    expect([t.w, t.h]).toEqual([s.h, s.w]);
    expect([...back.cells, ...back.north, ...back.west]).toEqual([...s.cells, ...s.north, ...s.west]);
    expect(barriers(t).length).toBe(barriers(s).length);
    if (s.terrain) for (const [x, y] of [[3.2, 4.1], [20.5, 11.3], [8.7, 19.9]]) { const a = lie(s, x, y), b = lie(t, s.h - y, x); expect(b.deep).toBeCloseTo(a.deep, 5); expect(b.crag).toBeCloseTo(a.crag, 5); }
  });

  it('gives tabletops slanted walls and hidden doors', () => {
    const N = (a: string): [string, string] => [a, ''], set = (seed: string): BattleMap['set'] => ({ seed, title: 't', about: '', facts: [], style: 'built', tint: '#3f7fd0', wear: 0.3, time: 'day', land: { biome: 'Desert', wet: 1 } });
    const all = [...'abcdefghijkl'].map((k) => sceneOf({ set: set(k), make: { kind: 'vault', heart: N('Vault'), guard: N('Guardian hall'), wings: [N('Dry crypt'), N('Star archive')] } }));
    const walls = all.flatMap((s) => JSON.parse(foundryScene(s, 'x', 70, true, { distance: 5, units: 'ft' })).walls as { c: number[]; door: number }[]);
    expect(walls.some((w) => w.door === 2)).toBe(true);
    expect(walls.some((w) => !w.door && Math.abs(w.c[0] - w.c[2]) >= 70 && Math.abs(w.c[0] - w.c[2]) === Math.abs(w.c[1] - w.c[3]))).toBe(true);
  });

  it('builds a place for everything a world can be known for, different on every world', () => {
    const world = (id: string, biome: Planet['biome'], more: object): Planet => ({ ...worlds[0], id, name: 'Here', biome, populationBillions: 1, character: { features: [], annals: [], ...more } as unknown as Planet['character'] });
    const check = (id: string, biome: Planet['biome'], more: object, find: (p: Planet) => Site | null) => {
      const plans = ['a', 'b', 'c'].map((seed) => {
        const p = world(seed + id, biome, more), site = find(p)!;
        const s = sceneOf({ set: { seed: seed + id, title: site.title, about: site.about, facts: [], style: 'built', tint: '#3f7fd0', wear: 0.4, time: site.time, land: { biome, wet: 1 }, mood: moodOf(p) }, make: { kind: 'wonder', of: site.of }, others: { name: 'o', note: '' } });
        expect(s.spots.length, id).toBeGreaterThan(1);
        for (const x of s.props) expect(ASSETS[x.kind] && Number.isFinite(x.x + x.y), `${id} ${x.kind}`).toBeTruthy();
        expect(cutOff(s), `${id} ${biome} ${seed}`).toEqual([]);
        return `${s.w} ${s.h} ${s.props.map((x) => `${x.kind}${x.x.toFixed(1)}`).join()}`;
      });
      expect(new Set(plans).size, id).toBe(3);
    };
    for (const id of Object.keys(FEATURES) as WorldFeatureId[]) check(id, FEATURES[id].on[0], { features: [id] }, (p) => featureSite(p, id, true));
    for (const kind of PHENOMENON_KINDS) check(kind, PHENOMENA[kind].on[0] ?? 'Relic', { phenomenon: { kind, since: 1, until: 9 } }, (p) => phenomenonSite(p, kind, true));
    for (const kind of ['crater', 'ash', 'glass', 'drowned'] as const) check(kind, 'Continental', { scars: [{ kind, year: 3 }] }, (p) => scarSite(p, kind, true));
  });

  it('shows what a world is known for on its other maps too', () => {
    const at = (features: WorldFeatureId[]) => {
      const p = { ...worlds.find((w) => w.biome === 'Continental' || w.biome === 'Gaia' || w.biome === 'Tropical')!, character: { features, annals: [] } as unknown as Planet['character'] };
      const maps = worldMaps(g, p), camp = maps.flatMap((x) => x.maps).find((m) => m.make.kind === 'wild')!;
      return { maps, scene: sceneOf(camp) };
    };
    const plain = at([]), strange = at(['bloodSeas', 'crystalLife']);
    expect(strange.maps.find((x) => x.title === 'Known for')!.maps).toHaveLength(2);
    expect(plain.maps.some((x) => x.title === 'Known for')).toBe(false);
    expect(strange.scene.terrain!.sea).toBeDefined();
    const crystals = (s: Scene) => s.props.filter((p) => p.kind === 'crystals').length;
    expect(crystals(strange.scene)).toBeGreaterThan(crystals(plain.scene));
  });

  it('never swaps a thing for a larger one', () => {
    for (const home of ['open', 'dry', 'cold', 'jungle', 'ruins', 'sea', 'sky', 'sealed'] as const) for (const era of [undefined, 'stone', 'early', 'steam'] as const) for (const [a, b] of Object.entries(swapsOf(home, era))) {
      expect(ASSETS[a] && ASSETS[b], `${a} ${b}`).toBeTruthy();
      expect(ASSETS[b].size[0] <= ASSETS[a].size[0] && ASSETS[b].size[1] <= ASSETS[a].size[1], `${home} ${era} ${a} ${b}`).toBe(true);
    }
  });

  it('offers smaller places next to large cities, and what natives build', () => {
    const world = worlds.find((p) => p.populationBillions > 1 && p.biome !== 'Ecumenopolis')!, ids = (p: Planet) => worldMaps(g, p).flatMap((x) => x.maps).filter((m) => m.make.kind === 'town').map((m) => (m.make.kind === 'town' ? `${m.id}:${m.make.town.level}` : ''));
    expect(ids(world)).toEqual(expect.arrayContaining(['street:metropolis', 'small-town:town', 'small-village:village', 'small-outpost:outpost']));
    const wild = { ...worlds.find((p) => p.biome === 'Continental' || p.biome === 'Savanna' || p.biome === 'Ocean')!, populationBillions: 0, cities: undefined, colonyEmpireId: null, nativeSpeciesId: g.species[0].id };
    expect(ids({ ...wild, techAge: 'Stone' })).toContain('street:village');
    expect(ids({ ...wild, techAge: 'Bronze' })).toContain('street:town');
    expect(ids({ ...wild, nativeSpeciesId: null, techAge: 'None' })).toEqual(['outpost:outpost']);
  });

  it('draws the same place the same way, until a new layout is asked for', () => {
    const m = first('station'), again = sceneOf(m), other = sceneOf({ ...m, set: { ...m.set, seed: `${m.set.seed}+1` } });
    expect(JSON.stringify(sceneOf(m))).toBe(JSON.stringify(again));
    expect(JSON.stringify(other.cells)).not.toBe(JSON.stringify(again.cells));
  });

  it('paints open country for every kind of world', () => {
    const wild = first('wild:wilds');
    for (const biome of Object.keys(LANDS) as (keyof typeof LANDS)[]) {
      if (biome === 'GasGiant' || biome === 'IceGiant') continue;
      const { data } = painter(sceneOf({ ...wild, set: { ...wild.set, land: { ...wild.set.land!, biome } } })).paint(10, 10, 8, 8, 10);
      const tones = new Set<number>();
      for (let i = 0; i < data.length; i += 4) tones.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      expect(tones.size, biome).toBeGreaterThan(200);
    }
  });

  it('paints in pieces that meet exactly', () => {
    for (const kind of ['ship', 'town', 'crash', 'cave']) {
      const p = painter(sceneOf(first(kind))), px = 16, whole = p.paint(10, 8, 12, 6, px), left = p.paint(10, 8, 5, 6, px), right = p.paint(15, 8, 7, 6, px);
      let worst = 0;
      for (let y = 0; y < whole.height; y++) for (let x = 0; x < whole.width; x++) for (let c = 0; c < 3; c++) {
        const part = x < left.width ? left.data[(y * left.width + x) * 4 + c] : right.data[(y * right.width + x - left.width) * 4 + c];
        worst = Math.max(worst, Math.abs(part - whole.data[(y * whole.width + x) * 4 + c]));
      }
      expect(worst, kind).toBeLessThanOrEqual(3);
    }
  });

  it('has a map for every encounter, adventure, city block, and battle', () => {
    const places: EncounterPlace[] = [...g.empires.slice(0, 6).map((e) => ({ kind: 'nation' as const, id: e.id })), ...(g.wilds ?? []).slice(0, 6).map((w) => ({ kind: 'wild' as const, id: w.id }))];
    for (const place of places) for (const row of encounterTable(g, place).rows) { const m = encounterMap(g, place, row); expect(m, row.topic).not.toBeNull(); expect(m!.others).toBeDefined(); }
    for (const h of hooksOf(g).slice(0, 60)) expect(hookMap(g, h), h.id).not.toBeNull();
    const busy = [...worlds].sort((a, b) => b.populationBillions - a.populationBillions)[0], surface = surfaceOf(busy)!, city = surface.places.find((p) => p.kind === 'capital' || p.kind === 'city')!;
    for (const p of surface.places) expect(placeMaps(g, busy, surface, p).flatMap((x) => x.maps).length > 0 || p.kind === 'storm', p.kind).toBe(true);
    for (const spot of cityPlan(g, busy, surface, city).spots) expect(quarterMap(g, busy, surface, city, spot), spot.name).not.toBeNull();
    expect(g.events.filter((e) => e.battle).some((e) => clashMaps(g, e).length > 0)).toBe(true);
  });
});

describe('virtual tabletops', () => {
  const inside = (s: Scene, px: number, c: number[]) => c.every((v, i) => Number.isInteger(v) && v >= 0 && v <= (i % 2 ? s.h : s.w) * px);

  it('gives Foundry walls, doors, windows, lights, and notes where they are drawn', () => {
    for (const kind of ['ship', 'town', 'station', 'crash', 'cave', 'works', 'wild:wilds']) {
      const s = sceneOf(first(kind)), px = 70, f = JSON.parse(foundryScene(s, 'aether-maps/x.webp', px, true, { distance: 5, units: 'ft' }));
      expect([f.width, f.height, f.padding, f.grid.size, f.background.src]).toEqual([s.w * px, s.h * px, 0, px, 'aether-maps/x.webp']);
      for (const w of f.walls) { expect(inside(s, px, w.c), `${kind} ${w.c}`).toBe(true); expect(w.c[0] !== w.c[2] || w.c[1] !== w.c[3]).toBe(true); expect([0, 10, 20]).toEqual(expect.arrayContaining([w.sight, w.light])); }
      const ids = [...f.walls, ...f.lights, ...f.notes].map((d) => d._id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(/^[a-zA-Z0-9]{16}$/);
      for (const l of f.lights) { expect(l.config.color).toMatch(/^#[0-9a-f]{6}$/); expect(l.config.bright).toBeLessThan(l.config.dim); }
      expect(f.notes).toHaveLength(s.spots.length);
      expect(f.walls.filter((w: { door: number }) => w.door)).toHaveLength(barriers(s).filter((b) => ['door', 'locked', 'secret'].includes(b.kind)).length);
      if (s.rooms.length > 1 && kind !== 'cave') { expect(f.walls.some((w: { door: number }) => w.door === 1)).toBe(true); expect(f.lights.length).toBeGreaterThan(0); }
    }
    expect(JSON.parse(foundryScene(sceneOf(first('town')), 'x', 70, true, { distance: 5, units: 'ft' })).walls.some((w: { move: number; sight: number }) => w.move === 20 && w.sight === 0)).toBe(true);
  });

  it('goes dark at night only when the tabletop does the lighting', () => {
    const m = first('town'), measure = { distance: 1.5, units: 'm' }, at = (time: 'day' | 'night', live: boolean) => JSON.parse(foundryScene(sceneOf({ ...m, set: { ...m.set, mood: undefined, time } }), 'x', 100, live, measure));
    expect(at('day', true).environment.darknessLevel).toBe(0);
    expect(at('night', true).environment.darknessLevel).toBeGreaterThan(0.5);
    expect(at('night', false).environment.darknessLevel).toBe(0);
    expect(at('night', false).lights.every((l: { hidden: boolean }) => l.hidden)).toBe(true);
    expect(at('day', true).grid).toMatchObject(measure);
    const land = first('wild:wilds'), night = { ...land, set: { ...land.set, mood: undefined, time: 'night' as const }, state: 'quiet' as const }, mean = (even: boolean) => painter(sceneFor({ ...night, even })).paint(12, 12, 8, 8, 8).data.reduce((a, v, i) => a + (i % 4 < 3 ? v : 0), 0);
    expect(mean(true)).toBeGreaterThan(mean(false) * 1.2);
  });

  it('closes every room: nobody sees through a wall', () => {
    const s = sceneOf(first('ship')), bars = barriers(s);
    for (const r of s.rooms) {
      if (r.open) continue;
      // Straight up from the middle of each room, something has to be in the way before the map ends
      const x = r.x + r.w / 2 + 0.013, y = r.y + r.h / 2;
      expect(bars.some(({ kind, line: [a, b, c, d] }) => kind !== 'thing' && b === d && b <= y && Math.min(a, c) <= x && Math.max(a, c) >= x), r.name).toBe(true);
    }
  });

  it('writes Universal VTT files with a picture, doors, and light', () => {
    const s = sceneOf(first('station')), v = JSON.parse(universalVTT(s, 'QUJD', 70, true));
    expect(v.resolution).toEqual({ map_origin: { x: 0, y: 0 }, map_size: { x: s.w, y: s.h }, pixels_per_grid: 70 });
    expect(v.image).toBe('QUJD');
    expect(v.portals.length).toBeGreaterThan(0);
    expect(v.line_of_sight.every((l: { x: number }[]) => l.length === 2)).toBe(true);
    expect(v.environment.baked_lighting).toBe(false);
  });

  it('packs files into a zip that others can read', () => {
    const z = zip([{ name: 'a.txt', data: 'hello' }, { name: 'ünï.bin', data: new Uint8Array([1, 2, 3]) }]), v = new DataView(z.buffer), end = z.length - 22;
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(14, true)).toBe(0x3610a686);
    expect([v.getUint32(end, true), v.getUint16(end + 10, true)]).toEqual([0x06054b50, 2]);
    expect(v.getUint32(end + 12, true) + v.getUint32(end + 16, true)).toBe(end);
    expect(new TextDecoder().decode(z.slice(35, 40))).toBe('hello');
  });
});
