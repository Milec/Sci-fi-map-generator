import { describe, expect, it } from 'vitest';
import { buildTable, TABLE_TABS } from '../components/tables';
import { buildGalaxySVG } from '../export/exporters';
import { computeEmpireBorders } from '../render/empireBorders';
import { buildLens, LENSES } from '../render/lenses';
import { DEFAULT_GALAXY_CONFIG, type LayerVisibility } from '../types/galaxy';
import { buildEras, buildWars } from './chronicle';
import { borderFrame, canShow, exitsOf, focusOn, frameOf, regionPath, REGION_TIERS, regionsWithin, type RegionRef } from './focus';
import { generateGalaxy } from './generator';
import { buildStory } from './story';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'FOCUS', systemsPerSubSector: 3, historyYears: 1500 });
const before = JSON.stringify(g);
const all: RegionRef[] = [
  ...g.quadrants.map((r) => ({ type: 'quadrant' as const, id: r.id })),
  ...g.superSectors.map((r) => ({ type: 'superSector' as const, id: r.id })),
  ...g.sectors.slice(0, 8).map((r) => ({ type: 'sector' as const, id: r.id })),
  ...g.subSectors.slice(0, 8).map((r) => ({ type: 'subSector' as const, id: r.id })),
];
const layers = new Proxy({}, { get: () => true }) as unknown as LayerVisibility;

describe('focus on a region', () => {
  it('holds only what is in the region, and says where its lanes lead', () => {
    for (const ref of all) {
      const v = focusOn(g, ref);
      const ids = new Set(v.systems.map((s) => s.id));
      expect(ids.size).toBeGreaterThan(0);
      expect(v.focus!.outside.length).toBe(g.systems.length - ids.size);
      expect(v.hyperlanes.every((l) => ids.has(l.from) && ids.has(l.to))).toBe(true);
      expect(v.events.every((e) => !e.systemId || ids.has(e.systemId))).toBe(true);
      expect(v.tradeRoutes.every((r) => r.path.every((id) => ids.has(id)))).toBe(true);
      expect(v.snapshots.every((s) => s.colonizedSystemsCount <= ids.size)).toBe(true);
      const out = g.hyperlanes.filter((l) => ids.has(l.from) !== ids.has(l.to)).length;
      expect(exitsOf(v)).toHaveLength(out);
      const { x, y, r } = frameOf(v);
      expect(v.systems.filter((s) => Math.hypot(s.x - x, s.y - y) <= r).length).toBeGreaterThan(ids.size * 0.8);
    }
    // The four quadrants share out the galaxy between them
    expect(g.quadrants.reduce((n, q) => n + focusOn(g, { type: 'quadrant', id: q.id }).systems.length, 0)).toBe(g.systems.length);
  });

  it('works in every view, list, and export without touching the galaxy', () => {
    for (const ref of [all[0], all[5], all[all.length - 9], all[all.length - 1]]) {
      const v = focusOn(g, ref);
      expect(buildEras(v, buildWars(v)).filter((e) => e.title.startsWith('The Silent Dawn')).length).toBe(0);
      const story = buildStory(v);
      const ids = new Set(v.systems.map((s) => s.id));
      expect(story.beats.every((b) => !b.systemId || ids.has(b.systemId))).toBe(true);
      for (const [id] of TABLE_TABS) expect(buildTable(v, id).rows.length).toBeLessThanOrEqual(buildTable(g, id).rows.length);
      for (const l of LENSES) buildLens(v, l.id);
      for (const mode of ['political', 'hierarchy', 'regions', 'divisions'] as const) {
        for (const year of [750, g.currentYear]) {
          const svg = buildGalaxySVG(v, layers, year, mode);
          expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        }
      }
    }
    expect(JSON.stringify(g)).toBe(before);
  });

  it('draws borders around the region at a finer scale', () => {
    const v = focusOn(g, all[0]);
    const { x, y, r } = frameOf(v);
    const borders = computeEmpireBorders(v.systems, (s) => s.empireId, () => false, undefined, undefined, borderFrame(v));
    expect(borders.length).toBeGreaterThan(0);
    for (const p of borders.flatMap((b) => b.loops.flat())) expect(Math.max(Math.abs(p.x - x), Math.abs(p.y - y))).toBeLessThan(r + 270);
  });

  it('steps up and down the levels', () => {
    const sub = g.subSectors[5];
    const path = regionPath(g, { type: 'subSector', id: sub.id });
    expect(path.map((p) => p.type)).toEqual(REGION_TIERS);
    for (let i = 0; i < 3; i++) expect(regionsWithin(g, path[i]).map((r) => r.id)).toContain(path[i + 1].id);
    expect(regionsWithin(g, path[3])).toEqual([]);
    const v = focusOn(g, path[0]);
    expect(canShow(v, { type: 'system', id: v.systems[0].id })).toBe(true);
    expect(canShow(v, { type: 'system', id: g.systems.find((s) => s.quadrantId !== path[0].id)!.id })).toBe(false);
    expect(focusOn(g, { type: 'sector', id: 'gone' })).toBe(g);
  });

  it('does not count a nation as fallen because its land lies elsewhere', () => {
    const v = focusOn(g, all[0]);
    const status = (t: typeof g) => new Map(buildTable(t, 'nations').rows.map((r) => [r.key, r.cells[1]]));
    const whole = status(g);
    for (const [id, s] of status(v)) expect(s).toBe(whole.get(id));
  });
});
