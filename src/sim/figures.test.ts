import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { renameSystems } from '../edit/names';
import { parseGalaxyJSON } from '../export/exporters';
import { buildTable, TABLE_TABS } from '../components/tables';
import { buildCodex } from './codex';
import { ROLES } from './figures';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { ISSUE_IDS } from './religion';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'PEOPLE', systemsPerSubSector: 3, historyYears: 2500 });
const worlds = g.systems.flatMap((s) => s.planets);

describe('Faiths', () => {
  it('each teach something and were begun by someone', () => {
    expect(g.faiths!.length).toBeGreaterThan(0);
    for (const f of g.faiths!) {
      expect(f.doctrine!.figures.length).toBeGreaterThan(0);
      expect(f.doctrine!.holyDays.every((d) => d.at >= 0 && d.at <= 1)).toBe(true);
      expect(g.figures!.some((x) => x.id === f.founderId)).toBe(true);
    }
  });

  it('that broke away disagree with their parent on the point they left over', () => {
    let split: GalaxyData = g;
    for (const seed of ['SPLIT-1', 'SPLIT-2', 'SPLIT-3']) {
      if (split.faiths!.some((f) => f.splitOver)) break;
      split = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, systemsPerSubSector: 3, historyYears: 3000 });
    }
    const sects = split.faiths!.filter((f) => f.splitOver);
    expect(sects.length).toBeGreaterThan(0);
    for (const f of sects) {
      const parent = split.faiths!.find((x) => x.id === f.parentFaithId)!;
      expect(ISSUE_IDS).toContain(f.splitOver);
      expect(f.doctrine!.stands[f.splitOver!]).not.toBe(parent.doctrine!.stands[f.splitOver!]);
    }
  });

  it('keep holy worlds that point to real faiths', () => {
    const holy = worlds.filter((p) => p.holy);
    expect(holy.length).toBeGreaterThan(0);
    for (const p of holy) for (const id of p.holy!.faithIds) expect(g.faiths!.some((f) => f.id === id)).toBe(true);
  });
});

describe('Notable people', () => {
  it('live believable lives', () => {
    expect(g.figures!.length).toBeGreaterThan(10);
    expect(new Set(g.figures!.map((f) => f.id)).size).toBe(g.figures!.length);
    for (const f of g.figures!) {
      expect(ROLES[f.role]).toBeDefined();
      expect(g.empires.some((e) => e.id === f.empireId)).toBe(true);
      expect(f.deeds.length).toBeGreaterThan(0);
      for (const d of f.deeds) {
        expect(d.year).toBeGreaterThan(f.born);
        if (f.died !== null) expect(d.year).toBeLessThanOrEqual(f.died + 25);
        if (d.event) expect(g.events.some((e) => e.id === d.event)).toBe(true);
      }
    }
  });

  it('lead the battles they are credited with', () => {
    const led = g.events.flatMap((e) => e.battle?.leaders ?? []).filter(Boolean);
    expect(led.length).toBeGreaterThan(0);
    for (const f of g.figures!.filter((x) => x.record)) expect(led.filter((id) => id === f.id).length).toBe(f.record![0] + f.record![1]);
  });

  it('have codex pages and tables', () => {
    const codex = buildCodex(g);
    for (const f of g.figures!) expect(codex.page(`person:${f.id}`)?.lead).toContain(f.name);
    for (const f of g.faiths!) expect(codex.page(`faith:${f.id}`)?.sections.some((s) => s.title === 'What it holds')).toBe(true);
    for (const id of ['faiths', 'people']) {
      expect(TABLE_TABS.some(([t]) => t === id)).toBe(true);
      const t = buildTable(g, id);
      for (const r of t.rows) expect(r.cells.length).toBe(t.columns.length);
    }
  });

  it('survive saving, renaming, and further centuries', () => {
    const back = parseGalaxyJSON(JSON.stringify(g));
    expect(back.figures).toEqual(JSON.parse(JSON.stringify(g.figures)));
    const birth = worlds.find((p) => p.holy)!, star = g.systems.find((s) => s.id === birth.systemId)!;
    const renamed = renameSystems(g, new Map([[star.id, 'Testholm']]));
    expect(renamed.systems.find((s) => s.id === star.id)!.planets.find((p) => p.id === birth.id)!.holy!.name).not.toContain(star.name);
    const before = JSON.stringify(g.figures);
    const later = { ...g, ...advanceHistory(g, 200) };
    expect(JSON.stringify(g.figures)).toBe(before);
    expect(later.figures!.length).toBeGreaterThanOrEqual(g.figures!.length);
    expect(later.figures!.every((f) => f.died === null || f.died <= later.currentYear)).toBe(true);
  });

  it('may be missing from maps saved before anyone was remembered', () => {
    const old: GalaxyData = { ...g, figures: undefined, faiths: g.faiths!.map(({ doctrine: _d, founderId: _f, event: _e, ...f }) => f), systems: g.systems.map((s) => ({ ...s, planets: s.planets.map(({ holy: _h, ...p }) => p) })) };
    const later = { ...old, ...advanceHistory(old, 400) } as GalaxyData;
    expect(later.figures).toBeDefined();
    const codex = buildCodex(later);
    for (const f of later.faiths!) expect(codex.page(`faith:${f.id}`)).toBeTruthy();
  });
});
