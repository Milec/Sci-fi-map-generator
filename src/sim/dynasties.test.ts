import { beforeAll, describe, expect, it } from 'vitest';
import { layOut } from '../render/familyTree';
import { buildTable } from '../components/tables';
import { deleteNation } from '../edit/operations';
import { playerView } from '../edit/playerView';
import { regenerateHistory } from '../edit/regenerate';
import { parseGalaxyJSON } from '../export/exporters';
import { personPortrait, rulerPortrait } from '../render/likeness';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type House } from '../types/galaxy';
import { buildCodex } from './codex';
import { childrenOf, houseTitle } from './dynasties';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { currentRuler } from './leaders';

let g: GalaxyData;
let houses: House[];
beforeAll(() => {
  g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'SW-67', historyYears: 2500, superSectorsPerQuadrant: 2, aggressionFactor: 0.9 });
  houses = g.houses!;
}, 60_000);

/** Everything in the record has to agree with everything else, whatever was done to the map. */
function check(m: GalaxyData) {
  const ids = new Set(m.houses!.map((h) => h.id)), nations = new Map(m.empires.map((e) => [e.id, e]));
  expect(ids.size).toBe(m.houses!.length);
  for (const h of m.houses!) {
    expect(nations.has(h.empireId), h.id).toBe(true);
    if (h.status === 'Ruling') expect(nations.get(h.empireId)!.status, h.id).not.toBe('Extinct');
    for (const f of h.feuds) expect(ids.has(f.houseId), h.id).toBe(true);
    for (const p of h.people) {
      expect(p.born, p.id).toBeLessThanOrEqual(m.currentYear);
      if (p.died !== null) expect(p.died, p.id).toBeGreaterThanOrEqual(p.born);
      for (const link of [p.kin, p.moved]) if (link) expect(ids.has(link.houseId), p.id).toBe(true);
      for (const id of p.parents ?? []) {
        const parent = h.people.find((q) => q.id === id);
        // Nobody has children after they have died or disappeared
        if (parent) expect(p.born, p.id).toBeLessThanOrEqual(Math.min(parent.died ?? Infinity, parent.returned === undefined ? parent.lost ?? Infinity : Infinity));
        if (parent) expect(parent.born, p.id).toBeLessThan(p.born);
      }
    }
  }
  for (const e of m.empires) for (const r of e.rulers ?? []) {
    const p = m.houses!.find((h) => h.id === r.houseId)?.people.find((x) => x.id === r.personId);
    if (r.houseId) expect(p, r.id).toBeDefined();
    if (p && p.died !== null) expect(p.died, r.id).toBeGreaterThanOrEqual(r.endedYear ?? m.currentYear);
  }
}

describe('ruling families', () => {
  it('keeps a consistent record of every family', () => {
    expect(houses.length).toBeGreaterThan(15);
    check(g);
  });

  it('records no births after a parent has died, in histories with many coups and wars', () => {
    for (const seed of ['P1', 'P9']) check(generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, superSectorsPerQuadrant: 2, historyYears: 2500 }));
  });

  it('has crowns pass within the family until the line ends', () => {
    const royal = houses.filter((h) => h.kind === 'royal');
    expect(royal.some((h) => h.people.filter((p) => p.rulerId).length >= 4)).toBe(true);
    // Somebody who inherits is a relative of an earlier ruler
    const heirs = royal.flatMap((h) => h.people.filter((p) => p.rulerId && p.parents).map((p) => h.people.find((q) => q.id === p.parents![0])));
    expect(heirs.length).toBeGreaterThan(10);
  });

  it('produces marriages between houses, feuds, branches, and missing members', () => {
    const people = houses.flatMap((h) => h.people);
    expect(people.some((p) => p.moved)).toBe(true);
    expect(people.some((p) => p.lost !== undefined)).toBe(true);
    expect(houses.some((h) => h.feuds.length)).toBe(true);
    expect(houses.some((h) => h.branchOf)).toBe(true);
    for (const h of houses) for (const p of h.people.filter((q) => q.kin)) {
      const twin = houses.find((x) => x.id === p.kin!.houseId)?.people.find((q) => q.id === p.kin!.personId);
      if (twin) expect(twin.born).toBe(p.born);
    }
  });

  it('gives everyone the same face wherever they appear', () => {
    for (const h of houses) for (const p of h.people) {
      const spec = personPortrait(g, h, p)!;
      expect(spec.age, p.id).toBeGreaterThanOrEqual(0);
      if (!p.kin) continue;
      const home = houses.find((x) => x.id === p.kin!.houseId)!, twin = home.people.find((q) => q.id === p.kin!.personId);
      if (twin) expect(personPortrait(g, home, twin)).toMatchObject({ seed: spec.seed, archetype: spec.archetype, look: spec.look });
    }
    for (const e of g.empires) for (const r of e.rulers ?? []) expect(rulerPortrait(g, e, r)?.seed).toBeTruthy();
  });

  it('draws every tree without anybody standing on anybody else', () => {
    for (const h of houses) for (const root of h.people.filter((p) => !p.origin && !p.parents?.some((id) => h.people.some((q) => q.id === id)))) {
      const { spots, width, height } = layOut(h, root, 4);
      spots.forEach((a, i) => {
        expect(a.x, h.id).toBeGreaterThanOrEqual(0);
        expect(a.x + 104).toBeLessThanOrEqual(width + 0.01);
        expect(a.y + 132).toBeLessThanOrEqual(height + 0.01);
        for (const b of spots.slice(i + 1)) if (a.y === b.y) expect(Math.abs(a.x - b.x), `${h.id} ${a.person.id} ${b.person.id}`).toBeGreaterThanOrEqual(104);
      });
      if (childrenOf(h, root.id).length) expect(spots.length).toBeGreaterThan(1);
    }
  });

  it('writes a codex page for every family', () => {
    const codex = buildCodex(g);
    for (const h of houses) {
      const page = codex.page(`house:${h.id}`)!;
      expect(page.houseId).toBe(h.id);
      expect(page.entry.name.toLowerCase()).toBe(houseTitle(h).toLowerCase());
      expect(JSON.stringify(page)).not.toMatch(/undefined|NaN/);
      for (const s of page.sections) for (const f of s.facts ?? []) if (f[2]) expect(codex.page(f[2]), f[2]).toBeTruthy();
    }
    const ruler = currentRuler(g.empires.find((e) => currentRuler(e)?.houseId)!)!;
    expect(codex.page(`ruler:${ruler.id}`)!.portrait).toBeTruthy();
    expect(buildTable(g, 'houses').rows).toHaveLength(houses.length);
  });

  it('stays consistent when nations are deleted, kept, or carried on', () => {
    const ruled = houses.filter((h) => h.status === 'Ruling');
    const without = deleteNation(g, ruled[0].empireId);
    expect(without.houses!.some((h) => h.empireId === ruled[0].empireId)).toBe(false);
    check(without);
    const locked = { ...g, empires: g.empires.map((e) => (e.id === ruled[0].empireId ? { ...e, locked: true } : e)) };
    const again = regenerateHistory(locked, 'again', false);
    check(again);
    expect(again.houses!.some((h) => h.id === `kept-${ruled[0].id}`)).toBe(true);
    const on = advanceHistory(again, 100);
    expect(new Set(on.houses!.map((h) => h.id)).size).toBe(on.houses!.length);
  });

  it('takes in maps saved before families were recorded', () => {
    const old = { ...g, houses: undefined, empires: g.empires.map((e) => ({ ...e, rulers: e.rulers?.map(({ houseId: _h, personId: _p, ...r }) => r) })), species: g.species.map(({ look: _l, tongue: _t, niche: _n, climate: _c, ...s }) => s) } as GalaxyData;
    const opened = parseGalaxyJSON(JSON.stringify(old));
    expect(opened.houses).toEqual([]);
    for (const s of opened.species) expect(buildCodex(opened).page(`species:${s.id}`)!.portrait).toBeTruthy();
    const later = advanceHistory(opened, 200);
    if (later.empires.some((e) => e.status === 'Active' && e.authority === 'Imperial')) expect(later.houses!.length).toBeGreaterThan(0);
    check(later);
  });

  it('keeps the whereabouts of the missing from players', () => {
    expect(houses.some((h) => h.people.some((p) => p.secret))).toBe(true);
    expect(JSON.stringify(playerView(g).houses)).not.toContain('"secret":"');
  });
});
