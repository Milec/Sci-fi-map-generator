import { describe, expect, it } from 'vitest';
import { focusOn } from './focus';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { playerView } from '../edit/playerView';
import { dealingsWith, plotsOf } from './diplomacy';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'A5', historyYears: 2000 });
const nations = new Map(g.empires.map((e) => [e.id, e]));

describe('what nations do short of war', () => {
  it('keeps every agreement, dispute, and hostage consistent', () => {
    const all = g.dealings!;
    expect(all.length).toBeGreaterThan(5);
    const events = new Set(g.events.map((e) => e.id));
    for (const d of all) {
      expect(d.id).toBe([...d.sides].sort().join('|'));
      expect(d.disputes.filter((x) => x.until === undefined).length).toBeLessThan(2);
      for (const kind of ['trade', 'science', 'peace', 'secret']) expect(d.pacts.filter((p) => p.kind === kind && p.until === undefined).length).toBeLessThan(2);
      for (const p of d.pacts) {
        expect(p.until ?? g.currentYear).toBeGreaterThanOrEqual(p.since);
        if (p.told) expect(events.has(p.told)).toBe(true);
        if (p.kind === 'secret') expect(nations.has(p.against!)).toBe(true);
      }
      for (const x of d.disputes) {
        expect([...d.sides].sort()).toEqual([x.holder, x.claimant].sort());
        if (x.event) expect(events.has(x.event)).toBe(true);
        // The claimant may only stop asking, or get it
        if (x.until === undefined) expect(g.systems.find((s) => s.id === x.systemId)?.empireId).toBe(x.holder);
      }
      const people = new Set(g.houses!.flatMap((h) => h.people.map((p) => p.id)));
      for (const h of d.hostages) {
        expect(h.until ?? g.currentYear).toBeGreaterThanOrEqual(h.since);
        if (h.personId && h.until === undefined) expect(people.has(h.personId)).toBe(true);
      }
    }
  });

  it('ends agreements between nations that are at war or gone', () => {
    const wars = g.wars!.filter((w) => w.endYear === null);
    const gone = new Set(g.empires.filter((e) => e.status !== 'Active').map((e) => e.id));
    for (const d of g.dealings!) {
      const [a, b] = d.sides, fighting = wars.some((w) => [w.aggressorId, w.defenderId].includes(a) && [w.aggressorId, w.defenderId].includes(b));
      if (!fighting && !d.sides.some((id) => gone.has(id))) continue;
      expect(d.pacts.filter((p) => p.until === undefined)).toEqual([]);
      if (d.embassy) expect(d.embassy.until).toBeDefined();
    }
  });

  it('gives wars grounds that can be followed back', () => {
    const reasons = g.events.filter((e) => e.warId && / Begins$/.test(e.title)).flatMap((e) => e.causes ?? []);
    expect(reasons.some((c) => /^The dispute over |by agents of |^The killing of /.test(c.text) && c.event)).toBe(true);
  });

  it('keeps secrets out of the copy for players', () => {
    const secret = g.plots!.filter((p) => p.exposed === undefined);
    expect(secret.length).toBeGreaterThan(0);
    const seen = playerView(g);
    expect(seen.plots!.every((p) => p.exposed !== undefined)).toBe(true);
    expect(seen.dealings!.flatMap((d) => d.pacts).every((p) => p.kind !== 'secret' || p.exposed !== undefined)).toBe(true);
    const text = JSON.stringify(seen.figures);
    for (const p of secret) if (p.agentId) expect(text).not.toContain(`an operation against ${p.text}`);
    for (const f of seen.figures!.filter((x) => x.role === 'spy')) for (const p of secret.filter((x) => x.agentId === f.id)) expect(f.deeds.some((d) => d.text.includes(p.text))).toBe(false);
  });

  it('carries on from an older map that has none of this', () => {
    const { dealings: _d, plots: _p, ...old } = g;
    const later = advanceHistory(old as typeof g, 100);
    expect(later.dealings!.length).toBeGreaterThan(0);
    expect(g.empires.every((e) => dealingsWith(old as typeof g, e.id).length === 0 && plotsOf(old as typeof g, e.id).length === 0)).toBe(true);
    const near = focusOn(later, { type: 'quadrant', id: later.quadrants[0].id });
    expect(near.dealings!.length).toBeLessThanOrEqual(later.dealings!.length);
  });
});
