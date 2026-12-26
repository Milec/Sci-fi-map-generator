import { describe, expect, it } from 'vitest';
import { nameOffice } from '../edit/operations';
import { playerView } from '../edit/playerView';
import { regenerateHistory } from '../edit/regenerate';
import { buildLens } from '../render/lenses';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type GovernmentSubType } from '../types/galaxy';
import { administrationOf, galaxyInYear, ADMINISTRATIONS, chainOfCommand, localOffice, type Division } from './administration';
import { generateGalaxy } from './generator';
import { getSystemEmpires } from './ownership';

const galaxy = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'ADMIN-1', nationTarget: 6 });
const size = (id: string) => galaxy.systems.filter((s) => getSystemEmpires(s).includes(id)).length;
const bySize = [...galaxy.empires].filter((e) => !e.crisisId).sort((a, b) => size(b.id) - size(a.id));
const largest = bySize[0];
const under = (sub: GovernmentSubType, id = largest.id): GalaxyData => ({
  ...galaxy,
  empires: galaxy.empires.map((e) => (e.id === id ? { ...e, governmentSubType: sub } : e)),
});
const governments = Object.keys(ADMINISTRATIONS) as GovernmentSubType[];

describe('administration', () => {
  it('leaves no system out and governs none twice, under every government', () => {
    const held = galaxy.systems.filter((s) => getSystemEmpires(s).includes(largest.id)).map((s) => s.id).sort();
    const check = (ds: Division[], whole: string[]) => {
      expect(ds.flatMap((d) => d.systemIds).sort()).toEqual([...whole].sort());
      for (const d of ds) {
        expect(d.systemIds).toContain(d.seatId);
        if (d.children.length > 0) check(d.children, d.systemIds);
      }
    };
    for (const sub of governments) check(administrationOf(under(sub), largest.id)!.divisions, held);
  });

  it('gives every government its own offices and its own borders', () => {
    const offices = governments.map((g) => [...ADMINISTRATIONS[g].tiers, ADMINISTRATIONS[g].system, ADMINISTRATIONS[g].world].map((o) => o.titles[0]).join());
    expect(new Set(offices).size).toBe(governments.length);
    // Two ways of dividing land can agree on one nation by chance, so compare them on several
    const maps = governments.map((g) =>
      bySize.slice(0, 3).map((e) => administrationOf(under(g, e.id), e.id)!.divisions.map((d) => [...d.systemIds].sort().join()).sort().join('|')).join('#')
    );
    expect(new Set(maps).size).toBeGreaterThanOrEqual(governments.length - 3);
  });

  it('runs an empire from dukes of sectors down to governors of worlds', () => {
    const g = under('Absolute Autocracy');
    const world = g.systems.flatMap((s) => s.planets.map((p) => ({ s, p }))).find((x) => x.p.colonyEmpireId === largest.id && x.s.id !== largest.capitalSystemId)!;
    const chain = chainOfCommand(g, largest.id, world.s);
    expect(chain.map((c) => c.unit)).toEqual(['Duchy', 'County', 'Barony']);
    expect(localOffice(g, largest, world.s, world.p).unit).toBeTruthy();
    const empire = g.empires.find((e) => e.id === largest.id)!;
    const { title, rank } = localOffice(g, empire, world.s, world.p).holder;
    // Peoples with a culture from Earth use their own word for it
    expect(rank ?? title.toLowerCase()).toBe('governor');
  });

  it('names the same people every time, and new ones as years pass', () => {
    const g = under('Military Junta');
    const names = (x: GalaxyData) => administrationOf(x, largest.id)!.divisions.map((d) => d.holder.name).join();
    expect(names({ ...g })).toBe(names(g));
    expect(names({ ...g, currentYear: g.currentYear + 50 })).not.toBe(names(g));
  });

  it('keeps names the user typed, and brings back the old ones when cleared', () => {
    const g = under('Absolute Autocracy');
    const before = administrationOf(g, largest.id)!.divisions[1];
    const named = nameOffice(nameOffice(g, before.id, { name: 'The Marches' }), before.id, { holder: 'Ada' });
    const after = administrationOf(named, largest.id)!.divisions.find((d) => d.id === before.id)!;
    expect([after.name, after.holder.name]).toEqual(['The Marches', 'Ada']);
    const cleared = nameOffice(nameOffice(named, before.id, { name: '' }), before.id, { holder: '' });
    expect(cleared.offices).toEqual({});
  });

  it('drops names filed under a secret star from player copies', () => {
    const star = galaxy.systems.find((s) => s.empireId === largest.id && !s.isCapital)!;
    const g = nameOffice({ ...galaxy, systems: galaxy.systems.map((s) => (s.id === star.id ? { ...s, secret: true } : s)) }, `${largest.id}/1/${star.id}`, { name: 'Hidden Reach' });
    expect(JSON.stringify(playerView(g))).not.toContain('Hidden Reach');
  });

  it('keeps names with a locked nation and drops the rest when history is regenerated', () => {
    const other = galaxy.empires.find((e) => e.id !== largest.id)!;
    const locked = { ...galaxy, empires: galaxy.empires.map((e) => (e.id === largest.id ? { ...e, locked: true } : e)) };
    const id = administrationOf(locked, largest.id)!.divisions[0].id;
    const g = nameOffice(nameOffice(locked, id, { name: 'Old Home' }), `${other.id}/0/x`, { name: 'Gone' });
    const next = regenerateHistory(g, 'ADMIN-2', false);
    const kept = Object.entries(next.offices ?? {});
    expect(kept.map(([, v]) => v.name)).toEqual(['Old Home']);
    expect(next.empires.some((e) => kept[0][0].startsWith(`${e.id}/`))).toBe(true);
  });

  it('divides each nation along the borders it had in an earlier year', () => {
    const snap = galaxy.snapshots.find((s) => s.year >= 1000)!;
    const map = buildLens(galaxyInYear(galaxy, snap.year, snap), 'divisions');
    for (const s of galaxy.systems) expect(map.keyBySystem.get(s.id)?.split('/')[0] ?? null).toBe(snap.systemOwners[s.id] ?? null);
  });

  it('colours every owned system on the divisions map', () => {
    const map = buildLens(galaxy, 'divisions');
    expect(map.keyBySystem.size).toBe(galaxy.systems.filter((s) => s.empireId).length);
    for (const key of map.keyBySystem.values()) expect(map.colors.get(key)).toMatch(/^#[0-9a-f]{6}$/);
  });
});
