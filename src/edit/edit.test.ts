import { describe, expect, it } from 'vitest';
import { buildGalaxySVG } from '../export/exporters';
import { partitionEmpires } from '../sim/chronicle';
import { generateGalaxy } from '../sim/generator';
import { advanceHistory } from '../sim/history';
import { getSystemEmpires } from '../sim/ownership';
import { PRNG } from '../sim/prng';
import { DEFAULT_GALAXY_CONFIG, DEFAULT_LAYERS, type GalaxyData } from '../types/galaxy';
import { inventNames, parseNameList, renameSystems, rerollNames } from './names';
import {
  addMarker, addPlanet, addSystem, createNation, deleteNation, deletePlanet, deleteSystem, moveSystem, paintSystems, patchNation,
  patchSystem, updatePlanet,
} from './operations';
import { regenerateHistory } from './regenerate';

const base = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'EDIT-1', systemsPerSubSector: 3, historyYears: 1000 });
const biggest = (g: GalaxyData) => {
  const n = (id: string) => g.systems.filter((s) => s.empireId === id).length;
  return [...g.empires].filter((e) => !e.crisisId).sort((a, b) => n(b.id) - n(a.id))[0];
};

/** Everything that points at something else must point at something that exists. */
function check(g: GalaxyData) {
  const systems = new Map(g.systems.map((s) => [s.id, s]));
  const empires = new Map(g.empires.map((e) => [e.id, e]));
  const species = new Set(g.species.map((s) => s.id));
  expect(systems.size).toBe(g.systems.length);
  expect(empires.size).toBe(g.empires.length);
  expect(new Set(g.events.map((e) => e.id)).size).toBe(g.events.length);
  for (const l of g.hyperlanes) expect(systems.has(l.from) && systems.has(l.to)).toBe(true);
  expect(g.subSectors.flatMap((s) => s.systemIds).sort()).toEqual([...systems.keys()].sort());
  for (const s of g.systems) {
    for (const id of getSystemEmpires(s)) expect(empires.has(id)).toBe(true);
    for (const p of s.planets) for (const id of Object.keys(p.demographics ?? {})) expect(species.has(id), id).toBe(true);
  }
  for (const e of g.events) {
    if (e.systemId) expect(systems.has(e.systemId)).toBe(true);
    if (e.empireId) expect(empires.has(e.empireId), e.title).toBe(true);
  }
  for (const f of g.fleets) for (const id of [f.systemId, f.targetSystemId, ...f.route]) expect(systems.has(id)).toBe(true);
  for (const t of g.tradeRoutes) for (const id of t.path) expect(systems.has(id)).toBe(true);
  for (const e of g.empires) {
    const land = g.systems.filter((s) => getSystemEmpires(s).includes(e.id));
    if (land.length && e.status !== 'Extinct') expect(land.some((s) => s.id === e.capitalSystemId), e.name).toBe(true);
    if (!land.length && !e.crisisId && e.capitalSystemId) expect(e.status).toBe('Extinct');
  }
}
const connected = (g: GalaxyData) => {
  const seen = new Set([g.systems[0].id]);
  for (const at of seen) for (const l of g.hyperlanes) if (l.from === at) seen.add(l.to); else if (l.to === at) seen.add(l.from);
  return seen.size === g.systems.length;
};

describe('editing the star map', () => {
  it('survives heavy random editing, and the simulation can go on from it', () => {
    let g = base;
    const rng = new PRNG('fuzz');
    for (let i = 0; i < 30; i++) {
      const capitals = g.systems.filter((s) => s.isCapital);
      g = deleteSystem(g, (rng.chance(0.4) && capitals.length ? rng.pick(capitals) : rng.pick(g.systems)).id);
      if (i % 3 === 0) g = addSystem(g, `sys-new-${i}`, { x: rng.range(-1, 1) * g.radius, y: rng.range(-1, 1) * g.radius });
      if (i % 5 === 0) g = moveSystem(g, rng.pick(g.systems).id, { x: rng.range(-900, 900), y: rng.range(-900, 900) });
      if (i % 7 === 0) g = paintSystems(g, g.systems.slice(i, i + 6).map((s) => s.id), rng.pick(g.empires).id);
    }
    g = deleteNation(g, biggest(g).id);
    check(g);
    expect(connected(g)).toBe(true);
    for (const y of [0, 500, g.currentYear]) expect(buildGalaxySVG(g, DEFAULT_LAYERS, y)).not.toMatch(/NaN|undefined/);
    const later = advanceHistory(g, 200);
    expect(later.currentYear).toBe(g.currentYear + 200);
    expect(later.systems).toHaveLength(g.systems.length);
  });

  it('moves a star with its marker and puts it in the region it lands in', () => {
    const target = base.subSectors.find((s) => s.id !== base.systems[0].subSectorId && s.systemIds.length)!;
    const marked = addMarker(base, { id: 'm', x: 0, y: 0, systemId: base.systems[0].id, icon: 'flag', name: 'X', notes: '', color: '#ffffff' });
    const at = base.systems.find((s) => s.id === target.systemIds[0])!;
    const g = moveSystem(marked, base.systems[0].id, { x: at.x + 1, y: at.y + 1 });
    expect(g.systems[0].subSectorId).toBe(target.id);
    expect(g.markers![0].x).toBe(g.systems[0].x);
    check(g);
  });

  it('adds, changes, and removes worlds', () => {
    const id = base.systems[3].id;
    let g = addPlanet(base, id, 'w1', 'Ocean');
    const world = () => g.systems[3].planets.find((p) => p.id === 'w1')!;
    expect(world().habitability).toBeGreaterThan(50);
    g = updatePlanet(g, id, 'w1', { biome: 'Molten' });
    expect(world().habitability).toBe(0);
    expect(new Set(g.systems[3].planets.map((p) => p.name)).size).toBe(g.systems[3].planets.length);
    g = deletePlanet(g, id, 'w1');
    expect(world()).toBeUndefined();
    advanceHistory(g, 25);
  });
});

describe('editing nations', () => {
  it('makes the first painted star the capital of a new nation', () => {
    let g = createNation(base, 'mine');
    g = paintSystems(g, [base.systems[5].id], 'mine');
    expect(g.empires.find((e) => e.id === 'mine')!.capitalSystemId).toBe(base.systems[5].id);
    expect(g.systems[5].isCapital).toBe(true);
    check(advanceHistory(g, 100));
  });

  it('ends a nation that loses its last star, and restores one that is given land again', () => {
    const e = base.empires.find((x) => base.systems.some((s) => getSystemEmpires(s).includes(x.id)) && !x.crisisId)!;
    const land = base.systems.filter((s) => getSystemEmpires(s).includes(e.id)).map((s) => s.id);
    let g = paintSystems(base, land, null);
    expect(partitionEmpires(g).fallen.map((x) => x.id)).toContain(e.id);
    check(g);
    g = paintSystems(g, land.slice(0, 2), e.id);
    expect(g.empires.find((x) => x.id === e.id)!.status).toBe('Active');
    check(g);
  });

  it('keeps locked stars and locked nations out of reach of the brush and of deletion', () => {
    const e = biggest(base);
    const theirs = base.systems.find((s) => s.empireId === e.id)!;
    const other = base.empires.find((x) => x.id !== e.id)!;
    const g = patchNation(base, e.id, { locked: true });
    expect(paintSystems(g, [theirs.id], other.id)).toBe(g);
    expect(deleteNation(g, e.id)).toBe(g);
    expect(deleteSystem(g, theirs.id)).toBe(g);
    const starLocked = patchSystem(base, theirs.id, { locked: true });
    expect(paintSystems(starLocked, [theirs.id], null)).toBe(starLocked);
  });
});

describe('regenerating', () => {
  it('writes a new history on the same stars', () => {
    const lanesBefore = JSON.stringify(base.hyperlanes);
    const g = regenerateHistory(base, 'again', false);
    check(g);
    expect(g.systems.map((s) => [s.id, s.name, s.x, s.spectralClass])).toEqual(base.systems.map((s) => [s.id, s.name, s.x, s.spectralClass]));
    // The same lanes, but how wide each one is belongs to the new history
    expect(g.hyperlanes.map((l) => [l.id, l.from, l.to])).toEqual(base.hyperlanes.map((l) => [l.id, l.from, l.to]));
    const ids = new Set(g.hyperlanes.map((l) => l.id));
    expect(g.hyperlanes.some((l) => (l.tier ?? 1) > 1) && ids.size === g.hyperlanes.length).toBe(true);
    expect(JSON.stringify(base.hyperlanes)).toBe(lanesBefore);
    expect(g.empires.map((e) => e.name)).not.toEqual(base.empires.map((e) => e.name));
    expect(g.currentYear).toBe(base.currentYear);
  });

  it('keeps locked stars and locked nations, twice in a row', () => {
    const e = biggest(base);
    const star = base.systems.find((s) => !getSystemEmpires(s).includes(e.id))!;
    let g = patchSystem(patchNation(base, e.id, { locked: true }), star.id, { locked: true });
    const land = (x: GalaxyData, id: string) => x.systems.filter((s) => getSystemEmpires(s).includes(id)).map((s) => s.id);
    const before = land(g, e.id);
    for (const seed of ['one', 'two']) {
      g = regenerateHistory(g, seed, true);
      check(g);
      const kept = g.empires.find((x) => x.locked)!;
      expect(kept.name).toBe(e.name);
      expect(land(g, kept.id)).toEqual(before);
      expect(g.species.some((s) => s.id === kept.speciesId)).toBe(true);
      expect(Object.values(g.snapshots[g.snapshots.length - 1].systemOwners)).toContain(kept.id);
      expect(g.systems.find((s) => s.id === star.id)!.planets.map((p) => p.size)).toEqual(star.planets.map((p) => p.size));
      expect(g.events.some((x) => x.empireId === kept.id)).toBe(true);
    }
    const later = advanceHistory(g, 200);
    expect(later.currentYear).toBe(g.currentYear + 200);
  });

  it('refuses when locked nations leave no room', () => {
    const full = paintSystems(base, base.systems.map((s) => s.id), base.empires[0].id);
    expect(() => regenerateHistory(patchNation(full, base.empires[0].id, { locked: true }), 'x', false)).toThrow(/Unlock/);
  });
});

describe('names', () => {
  it('carries a new star name through its worlds and the chronicle', () => {
    const ev = base.events.find((e) => e.systemId && e.title.includes(base.systems.find((s) => s.id === e.systemId)!.name))!;
    const star = base.systems.find((s) => s.id === ev.systemId)!;
    const g = renameSystems(base, new Map([[star.id, 'Quillon$&']]));
    expect(g.events.find((e) => e.id === ev.id)!.title).toContain('Quillon$&');
    const after = g.systems.find((s) => s.id === star.id)!;
    expect(after.planets.every((p) => !p.name.startsWith(star.name))).toBe(true);
    expect(g.empires.map((e) => e.name)).toEqual(base.empires.map((e) => e.name));
  });

  it('reads pasted lists and makes up similar names when they run short', () => {
    const list = parseNameList('Avalon, Camelot\nLyonesse;  Tintagel \n\nAvalon\nCarbonek\nJoyous Gard');
    expect(list).toEqual(['Avalon', 'Camelot', 'Lyonesse', 'Tintagel', 'Carbonek', 'Joyous Gard']);
    const made = inventNames(list, 20, new PRNG('n'), new Set(list));
    expect(new Set([...made, ...list]).size).toBe(made.length + list.length);
    for (const invent of [true, false]) {
      const locked = patchSystem(base, base.systems[0].id, { locked: true });
      const g = rerollNames(locked, { seed: 's', list, invent });
      expect(g.systems[0].name).toBe(base.systems[0].name);
      for (const n of list) expect(g.systems.some((s) => s.name === n), n).toBe(true);
      expect(new Set(g.systems.map((s) => s.name)).size).toBe(g.systems.length);
    }
  });
});
