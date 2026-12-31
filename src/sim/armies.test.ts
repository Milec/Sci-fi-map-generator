import { describe, expect, it } from 'vitest';
import { deleteNation, paintSystems } from '../edit/operations';
import { parseGalaxyJSON } from '../export/exporters';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { armyWorld, whereIs } from './armies';
import { landingsIn } from './landings';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { groundOf, TROOPS } from './troops';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'ARMIES-1', historyYears: 2000 });

/** Every army belongs to a living nation and is somewhere that nation can be. */
function sound(x: GalaxyData) {
  const nations = new Map(x.empires.map((e) => [e.id, e])), fleets = new Map(x.fleets.map((f) => [f.id, f]));
  expect(new Set(x.armies!.map((a) => a.id)).size).toBe(x.armies!.length);
  for (const a of x.armies!) {
    const nation = nations.get(a.empireId)!;
    expect(nation.crisisId ?? nation.status).not.toMatch(/Extinct|crisis/);
    expect(a.troops).toBeGreaterThan(0);
    expect(a.troops).toBeLessThanOrEqual(a.full * 1.001 + 1e-5);
    if (a.fleetId) expect(fleets.get(a.fleetId)).toMatchObject({ empireId: a.empireId, systemId: a.systemId });
    else expect(armyWorld(x, a.planetId)).toMatchObject({ colonyEmpireId: a.empireId, systemId: a.systemId });
    expect(whereIs(x, a)).not.toMatch(/undefined/);
  }
  for (const s of x.systems) for (const p of s.planets) if (p.garrison !== undefined) expect(nations.has(p.colonyEmpireId!) && p.populationBillions > 0).toBe(true);
}

describe('armies', () => {
  it('stands every army somewhere real', () => {
    expect(g.armies!.length).toBeGreaterThan(5);
    sound(g);
  });

  it('raises no more soldiers than there are people in service', () => {
    for (const e of g.empires) {
      if (!e.forces) continue;
      const mine = g.armies!.filter((a) => a.empireId === e.id), field = mine.reduce((n, a) => n + a.troops, 0);
      expect(field).toBeCloseTo(e.forces.field, 3);
      expect(e.forces.field + e.forces.garrisons).toBeLessThanOrEqual(Math.max(e.population!.inService, e.population!.total * 0.02) * 1.35 + 0.001);
      expect(e.economy!.upkeep!.armies!.munitions).toBeGreaterThan(0);
    }
  });

  it('decides worlds on the ground, and keeps the account of it', () => {
    const fights = g.events.flatMap((e) => (e.battle?.ground ?? []).map((f) => ({ e, f })));
    expect(fights.some(({ f }) => f.result === 'taken')).toBe(true);
    for (const { f } of fights) {
      expect(f.attackerDead).toBeLessThanOrEqual(f.landed + 1e-5);
      expect(f.defenderDead).toBeLessThanOrEqual(f.defended + 1e-5);
      expect(f.why).not.toBe('');
      if (f.result === 'bypassed') expect(f.landed + f.days).toBe(0);
    }
    // An attack that was thrown back took no world
    for (const e of g.events) if (e.battle?.result === 'repulse') expect((e.battle.ground ?? []).some((f) => f.result === 'taken' || f.result === 'yielded')).toBe(false);
    const listed = landingsIn(g.events);
    expect(listed.length).toBe(fights.filter(({ f }) => f.result === 'taken' || f.result === 'held').length);
  });

  it('makes some ground harder to take than other ground', () => {
    const s = g.systems.find((x) => x.planets.length)!, p = { ...s.planets[0], specialty: undefined, gravityG: 1, populationBillions: 2 };
    const at = (biome: typeof p.biome) => groundOf({ ...p, biome }, s, 'x', undefined).holds;
    expect(at('Alpine')).toBeGreaterThan(at('Continental'));
    expect(at('Ecumenopolis')).toBeGreaterThan(at('Alpine'));
    expect(TROOPS.assault.landing).toBeGreaterThan(TROOPS.line.landing);
  });

  it('keeps armies in order when the map is edited', () => {
    const [a, b] = [...g.empires].filter((e) => e.forces).sort((x, y) => y.forces!.field - x.forces!.field);
    sound(paintSystems(g, g.systems.filter((s) => s.empireId === a.id).slice(0, 4).map((s) => s.id), b.id));
    const gone = deleteNation(g, a.id);
    sound(gone);
    expect(gone.armies!.some((x) => x.empireId === a.id)).toBe(false);
  });

  it('raises armies in saves that never had any once their history goes on', () => {
    const old = JSON.parse(JSON.stringify(g)) as GalaxyData;
    delete old.armies;
    for (const e of old.empires) { delete e.forces; delete e.economy?.upkeep?.armies; }
    for (const s of old.systems) for (const p of s.planets) delete p.garrison;
    const open = parseGalaxyJSON(JSON.stringify(old));
    expect(open.armies).toBeUndefined();
    const on = advanceHistory(open, 50);
    expect(on.armies!.length).toBeGreaterThan(5);
    sound(on);
  });
});
