import { describe, expect, it } from 'vitest';
import { sceneOf } from '../battle/maps';
import { namedShipMaps, pageMaps } from '../battle/subjects';
import { playerView } from '../edit/playerView';
import { parseGalaxyJSON } from '../export/exporters';
import { hookMap } from '../battle/subjects';
import { hooksOf } from '../gm/hooks';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { buildCodex } from './codex';
import { buildFinder } from './finder';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { serving, shipsOf, winsOf } from './navy';

describe('named ships', () => {
  const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'NAVY-1', historyYears: 2000 });
  const ships = g.warships ?? [];
  const nations = new Map(g.empires.map((e) => [e.id, e])), stars = new Map(g.systems.map((s) => [s.id, s])), events = new Map(g.events.map((e) => [e.id, e]));

  it('are launched from real yards, serve real fleets, and keep an honest log', () => {
    expect(ships.length).toBeGreaterThan(20);
    expect(new Set(ships.map((w) => w.id)).size).toBe(ships.length);
    for (const w of ships) {
      expect(nations.has(w.empireId) && nations.has(w.builtBy) && stars.has(w.yardId), w.name).toBe(true);
      expect(w.log[0].year).toBe(w.built);
      w.log.forEach((l, i) => expect(l.year).toBeGreaterThanOrEqual(w.log[i - 1]?.year ?? w.built));
      for (const id of [w.told, w.ended?.event, w.wreck?.found?.event, ...w.log.map((l) => l.event)]) if (id) expect(events.has(id), `${w.name}: ${id}`).toBe(true);
      if (w.ended) expect(w.ended.year).toBeGreaterThanOrEqual(w.built);
      if (w.wreck) {
        expect(w.ended).toBeDefined();
        const s = stars.get(w.wreck.systemId)!;
        if (w.wreck.planetId) expect(s.planets.some((p) => p.id === w.wreck!.planetId)).toBe(true);
      }
      if (serving(w) && w.fleetId) expect(g.fleets.find((f) => f.id === w.fleetId)?.empireId).toBe(w.empireId);
    }
    for (const f of g.fleets) if (f.flagshipId) expect(ships.find((w) => w.id === f.flagshipId)?.fleetId).toBe(f.id);
    expect(ships.some((w) => winsOf(w) > 0)).toBe(true);
    expect(ships.some((w) => w.wreck)).toBe(true);
  });

  it('have codex pages, search results, and maps, and can be continued and saved', () => {
    const codex = buildCodex(g), finder = buildFinder(g);
    for (const w of ships) {
      const page = codex.page(`ship:${w.id}`)!;
      expect(page.lead).toContain(w.name);
      expect(page.lead).not.toMatch(/undefined|NaN/);
    }
    const lost = ships.find((w) => w.wreck)!;
    expect(finder.byKey.has(`ship:${lost.id}`)).toBe(true);
    const maps = pageMaps(g, `ship:${lost.id}`).flatMap((x) => x.maps);
    expect(maps.length).toBeGreaterThan(1);
    for (const m of maps) expect(sceneOf(m).title).toContain(lost.name);
    for (const w of ships.filter((x) => x.ended && !x.wreck).slice(0, 3)) expect(namedShipMaps(g, w)).toEqual([]);
    const hook = hooksOf(g).find((h) => h.id.startsWith('wreck:'))!;
    expect(hookMap(g, hook)).not.toBeNull();
    const back = parseGalaxyJSON(JSON.stringify(g));
    expect(back.warships).toEqual(JSON.parse(JSON.stringify(ships)));
    const later = advanceHistory(g, 200);
    expect(later.warships!.length).toBeGreaterThanOrEqual(ships.length);
    expect(JSON.stringify(g.warships)).toBe(JSON.stringify(ships));
    for (const e of later.empires.filter((x) => x.status === 'Extinct')) expect(shipsOf(later, e.id)).toEqual([]);
  });

  it('keep their graves secret from players until someone finds them', () => {
    const secret = playerView(g).warships!.filter((w) => w.ended?.how === 'vanished' && !w.wreck?.found);
    expect(secret.every((w) => !w.wreck)).toBe(true);
  });
});
