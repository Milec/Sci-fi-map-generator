import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { battleNote, campaignsOf } from './campaigns';
import { buildWars } from './chronicle';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { isBattle } from './narrative';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'WAR-1', systemsPerSubSector: 3, historyYears: 3000 });
const wars = g.wars ?? [];
const battles = g.events.filter((e) => e.battle && isBattle(e));

describe('War in detail', () => {
  it('records the strength, supply, and sieges behind each battle', () => {
    expect(battles.length).toBeGreaterThan(10);
    for (const { battle } of battles) {
      // Those who hold the ground can win with the weaker fleet
      if (!battle!.forces || (battle!.result === 'repulse' && battle!.ground)) continue;
      expect(battle!.forces[0]).toBeGreaterThanOrEqual(battle!.forces[1] - 1);
      if (battle!.siegeDays) expect(battle!.siegeDays).toBeGreaterThan(0);
    }
    expect(battles.some((e) => battleNote(e))).toBe(true);
  });

  it('keeps worlds occupied only while their war goes on', () => {
    const open = new Set(wars.filter((w) => w.endYear === null || w.endYear === g.currentYear).map((w) => w.id));
    for (const p of g.systems.flatMap((s) => s.planets)) if (p.occupied) expect(open).toContain(p.occupied.warId);
    for (const w of wars) for (const t of w.taken ?? []) {
      expect(t.from).not.toBe(t.by);
      if (t.until !== undefined) expect(t.until).toBeGreaterThanOrEqual(t.year);
    }
  });

  it('writes treaties that say what became of the land', () => {
    const signed = wars.filter((w) => w.treaty);
    expect(signed.length).toBeGreaterThan(2);
    for (const w of signed) {
      expect(w.treaty!.length).toBeGreaterThan(0);
      for (const c of w.treaty!) expect(c.text).toMatch(/^\S.*[^.\s]$/);
      // Nothing is both given up and given back
      const given = new Set(w.treaty!.filter((c) => c.kind === 'return').flatMap((c) => c.systemIds!));
      for (const id of w.treaty!.filter((c) => c.kind === 'cession').flatMap((c) => c.systemIds!)) expect(given).not.toContain(id);
    }
    const snap = (y: number) => g.snapshots.find((s) => s.year === y)?.systemOwners;
    for (const w of signed) for (const t of w.taken ?? []) {
      if (t.until === w.endYear && w.treaty!.some((c) => c.kind === 'return' && c.systemIds!.includes(t.systemId))) expect(snap(w.endYear!)?.[t.systemId]).not.toBe(undefined);
    }
  });

  it('splits a war into campaigns without losing a battle', () => {
    for (const w of buildWars(g)) {
      const run = campaignsOf(w.events, new Map(), new Map(g.systems.map((s) => [s.id, s])));
      expect(run.flatMap((c) => c.battles)).toHaveLength(w.events.filter((e) => isBattle(e) && e.battle).length);
      expect(new Set(run.map((c) => c.name)).size).toBe(run.length);
      for (const c of run) expect(c.battles.every((e) => e.battle!.attackerId === c.by)).toBe(true);
    }
  });

  it('goes on from an older map that recorded none of it', () => {
    const old = {
      ...g, wars: wars.map(({ taken: _t, treaty: _c, ...w }) => w),
      events: g.events.map((e) => (e.battle ? { ...e, battle: { ...e.battle, forces: undefined, supplyDays: undefined, siegeDays: undefined } } : e)),
    };
    const later = advanceHistory(old, 200);
    expect(later.events.length).toBeGreaterThan(g.events.length);
    // The map it started from is left alone
    expect(old.wars.every((w) => !('taken' in w))).toBe(true);
  });
});
