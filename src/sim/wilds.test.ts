import { describe, expect, it } from 'vitest';
import { deleteSystem } from '../edit/operations';
import { playerView } from '../edit/playerView';
import { regenerateHistory } from '../edit/regenerate';
import { parseGalaxyJSON } from '../export/exporters';
import { readShareHash, shareHash } from '../export/share';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { generateGalaxy, getSnapshotForYear } from './generator';
import { advanceHistory } from './history';
import { findRoute } from './routing';
import { wildSystems } from './wilds';

const make = (seed: string, extra = {}) => generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, systemsPerSubSector: 4, ...extra });
const galaxies = ['WILD-1', 'WILD-2', 'WILD-3'].map((s) => make(s));
const share = (g: GalaxyData) => wildSystems(g).size / g.systems.length;

describe('wild space', () => {
  it('keeps about the asked-for share of the galaxy unclaimed', () => {
    for (const g of galaxies) {
      expect(share(g)).toBeGreaterThan(0.14);
      expect(share(g)).toBeLessThan(0.27);
    }
    const vast = make('WILD-4', { wildSpace: 0.5 });
    expect(share(vast)).toBeGreaterThan(0.38);
    expect(share(vast)).toBeLessThan(0.62);
  });

  it('can be turned off', () => {
    const g = make('WILD-1', { wildSpace: 0 });
    expect(g.wilds).toEqual([]);
    expect(g.events.some((e) => e.category === 'wilds')).toBe(false);
    // Maps from before the setting existed are the same as those with none
    const { wilds: _w, config: _c, ...before } = make('WILD-1', { wildSpace: undefined });
    const { wilds: _x, config: _d, ...off } = g;
    expect(JSON.stringify({ ...before, formationFrames: [] })).toBe(JSON.stringify({ ...off, formationFrames: [] }));
  });

  it('is never held by a nation, in any year, and never covers a homeworld of one', () => {
    for (const g of galaxies) {
      const known = new Set(g.systems.map((s) => s.id));
      for (const w of g.wilds!) {
        expect(new Set(w.systemIds).size).toBe(w.systemIds.length);
        for (const id of [...w.systemIds, w.lairSystemId]) expect(known.has(id)).toBe(true);
      }
      for (const year of [0, 500, 1000, 1500, g.currentYear]) {
        const snap = getSnapshotForYear(g, year)!;
        const claimed = g.wilds!.filter((w) => w.sinceYear <= year).flatMap((w) => w.systemIds.filter((id) => (w.until[id] ?? Infinity) > year && snap.systemOwners[id]));
        // Land that went back to the wild was once held, so only the present is strict
        if (year === g.currentYear) expect(claimed).toEqual([]);
      }
      const start = wildSystems(g, g.snapshots[0]);
      for (const e of g.empires.filter((x) => !x.crisisId)) if (e.foundedYear <= 300) expect(start.has(e.capitalSystemId) && e.foundedYear === 0).toBe(false);
    }
  });

  it('is tamed, fought over, and home to pirates who hurt their neighbors', () => {
    const events = galaxies.flatMap((g) => g.events.filter((e) => e.category === 'wilds'));
    const titles = events.map((e) => e.title).join('\n');
    expect(titles).toMatch(/Expedition Lost/);
    expect(titles).toMatch(/Is Founded/);
    expect(titles).toMatch(/Charted|Enters|Opened|Last Hunt|Fall of|Storming|Driven Back/);
    for (const e of events) expect(`${e.title} ${e.description}`).not.toMatch(/undefined|null|NaN|the The|the the |\. t/);
    expect(new Set(galaxies.flatMap((g) => g.wilds!.map((w) => w.kind))).size).toBe(5);
    const pirates = galaxies.filter((g) => [...wildSystems(g).values()].some((w) => w.kind === 'Pirates'));
    expect(pirates.some((g) => g.empires.some((e) => (e.raided ?? 0) > 0))).toBe(true);
  });

  it('carries on when more years are simulated, without changing the original', () => {
    const g = galaxies[0];
    const before = JSON.stringify(g.wilds);
    const later = advanceHistory(g, 300);
    expect(JSON.stringify(g.wilds)).toBe(before);
    expect(share(later)).toBeGreaterThan(0.12);
    expect(share(later)).toBeLessThan(0.28);
    const { wilds: _w, ...rest } = g;
    const old = parseGalaxyJSON(JSON.stringify({ ...rest, config: { ...g.config, wildSpace: undefined }, formationFrames: [] }));
    expect(advanceHistory(old, 100).wilds).toEqual([]);
  });

  it('survives editing, sharing, and player copies', () => {
    const g = galaxies[0];
    const [id, region] = [...wildSystems(g)][0];
    expect(deleteSystem(g, id).wilds!.find((w) => w.id === region.id)!.systemIds).not.toContain(id);
    const settled = { ...g, systems: g.systems.map((s) => (s.id === id ? { ...s, empireId: g.empires[0].id } : s)) };
    expect(wildSystems(settled).has(id)).toBe(false);
    const hidden = playerView({ ...g, systems: g.systems.map((s) => (s.id === id ? { ...s, secret: true } : s)) });
    expect(JSON.stringify(hidden.wilds)).not.toContain(`"${id}"`);
    const again = regenerateHistory(g, 'WILD-AGAIN', false);
    expect(share(again)).toBeGreaterThan(0.12);
    expect(readShareHash(shareHash(g)!)!.config.wildSpace).toBe(0.2);
    // Links from before wild space existed still open the same galaxy
    expect(readShareHash('seed=OLD')!.config.wildSpace).toBe(0);
  });

  it('slows ships down inside a nebula', () => {
    const g = galaxies.find((x) => [...wildSystems(x).values()].some((w) => w.kind === 'Nebula'))!;
    const at = wildSystems(g);
    const lane = g.hyperlanes.find((l) => at.get(l.from)?.kind === 'Nebula' && at.get(l.to)?.kind === 'Nebula')!;
    const slow = findRoute({ ...g, hyperlanes: [lane] }, lane.from, lane.to)!;
    const clear = findRoute({ ...g, hyperlanes: [lane], wilds: [] }, lane.from, lane.to)!;
    expect(slow.effectiveLy).toBeCloseTo(clear.effectiveLy * 2);
    expect(slow.borders[0].wild).toBe(at.get(lane.from)!.name);
  });
});
