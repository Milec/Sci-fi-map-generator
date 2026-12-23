import { describe, expect, it } from 'vitest';
import { playerView } from '../edit/playerView';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { administrationOf, ADMINISTRATIONS, SUCCESSIONS } from './administration';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';

const galaxies = ['OFFICE-1', 'OFFICE-2', 'OFFICE-3'].map((seed) => generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, systemsPerSubSector: 4 }));
const events = galaxies.flatMap((g) => g.events);
const officialsOf = (g: GalaxyData) =>
  g.empires.filter((e) => e.status === 'Active' && !e.crisisId).flatMap((e) => (administrationOf(g, e.id)?.divisions ?? []).map((d) => ({ e, d, key: d.id.slice(e.id.length + 1) })));

describe('officials', () => {
  it('ends history with the same people in office that the map shows', () => {
    for (const g of galaxies) {
      const list = officialsOf(g);
      expect(list.length).toBeGreaterThan(5);
      for (const { e, d, key } of list) {
        const known = e.officials?.[key];
        if (d.holder.crown) expect(known).toBeUndefined();
        else expect(known, d.name).toMatchObject({ name: d.holder.name });
        if (known) expect(known.loyalty).toBeGreaterThanOrEqual(0);
        if (known) expect(known.loyalty).toBeLessThanOrEqual(100);
      }
    }
  });

  it('ties only people who are both in office, once', () => {
    const ties = galaxies.flatMap((g) => g.empires.flatMap((e) => (e.ties ?? []).map((t) => ({ e, t }))));
    expect(ties.length).toBeGreaterThan(0);
    for (const { e, t } of ties) {
      t.offices.forEach((k, i) => expect(e.officials![k].name).toBe(t.names[i]));
      const same = e.ties!.filter((x) => x.offices.includes(t.offices[0]) && x.offices.includes(t.offices[1]));
      expect(same).toHaveLength(1);
    }
  });

  it('lets them rebel, take power, and quarrel', () => {
    const rulers = galaxies.flatMap((g) => g.empires.flatMap((e) => e.rulers ?? []));
    expect(rulers.some((r) => r.formerOffice)).toBe(true);
    // A nation born of a rebellion is led by the official who led it
    const born = galaxies.flatMap((g) => g.events.filter((e) => /Secession\b/.test(e.title)).map((e) => g.empires.find((x) => x.id === e.empireId)!));
    expect(born.filter((e) => e.rulers?.[0].formerOffice).length).toBeGreaterThan(0);
    expect(events.some((e) => e.title.startsWith('Feud of'))).toBe(true);
    expect(events.some((e) => e.title.startsWith('Dismissal of'))).toBe(true);
    for (const e of events) expect(e.description, e.title).not.toMatch(/undefined|null|the the |\bthe House/);
  });

  it('continues a saved galaxy without changing the original', () => {
    const g = galaxies[0];
    const before = JSON.stringify(g.empires);
    const later = advanceHistory(g, 100);
    expect(JSON.stringify(g.empires)).toBe(before);
    expect(officialsOf(later).some(({ e, key }) => e.officials?.[key])).toBe(true);
    // Saves from before officials mattered know nothing about them
    const old = { ...g, empires: g.empires.map(({ officials: _o, ties: _t, vacated: _v, governance: _g, ...e }) => e) };
    expect(advanceHistory(old, 50).currentYear).toBe(g.currentYear + 50);
  });

  it('leaves offices at secret stars out of player copies', () => {
    const g = galaxies[0];
    const { d } = officialsOf(g).find(({ e, key }) => e.officials?.[key])!;
    const copy = playerView({ ...g, systems: g.systems.map((s) => (s.id === d.seatId ? { ...s, secret: true } : s)) });
    expect(JSON.stringify(copy.empires)).not.toMatch(new RegExp(`/${d.seatId}"`));
  });

  it('gives every office of every government a law of succession', () => {
    for (const a of Object.values(ADMINISTRATIONS)) {
      for (const o of [...a.tiers, a.system, a.world]) expect(SUCCESSIONS[o.succession]).toBeDefined();
    }
  });
});
