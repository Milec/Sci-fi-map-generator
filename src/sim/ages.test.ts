import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { cityLimit } from './ages';
import { describeFallen, partitionEmpires } from './chronicle';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';

const small = { ...DEFAULT_GALAXY_CONFIG, superSectorsPerQuadrant: 2, sectorsPerSuperSector: 2, systemsPerSubSector: 3 };
let g: GalaxyData;
const told = (title: RegExp) => g.events.filter((e) => title.test(e.title));
const worldsOf = (x: GalaxyData, id: string) => x.systems.flatMap((s) => s.planets).filter((p) => p.colonyEmpireId === id && p.populationBillions > 0);

describe('a history of 10,000 years', () => {
  beforeAll(() => {
    g = generateGalaxy({ ...small, seed: 'AGES-3', historyYears: 10000 });
  }, 60_000);

  it('ends nations with nobody left, and explains what became of them', () => {
    const { living, fallen } = partitionEmpires(g);
    for (const e of living.filter((x) => !x.crisisId)) expect(worldsOf(g, e.id).length, e.name).toBeGreaterThan(0);
    for (const e of fallen) expect(describeFallen(g, e).epitaph).not.toMatch(/undefined|NaN/);
  });

  it('leaves nations with land of their own some ships, even stagnant ones', () => {
    for (const e of g.empires.filter((x) => x.status !== 'Extinct' && !x.crisisId)) {
      if (g.systems.some((s) => s.empireId === e.id)) expect(e.fleetPower, e.name).toBeGreaterThan(0);
    }
  });

  it('does not pave over the galaxy', () => {
    const settled = g.systems.flatMap((s) => s.planets).filter((p) => p.colonyEmpireId);
    expect(settled.filter((p) => p.biome === 'Ecumenopolis').length / settled.length).toBeLessThan(0.4);
    expect(cityLimit(3)).toBe(1);
    expect(cityLimit(40)).toBe(6);
  });

  it('has ages that come and go, in which knowledge is lost', () => {
    expect(told(/Dark Age of/).length).toBeGreaterThan(0);
    expect(told(/Golden Age of/).length).toBeGreaterThan(0);
    expect(told(/Renaissance of/).length).toBeGreaterThan(0);
    expect(Math.max(...g.empires.map((e) => e.techLevel))).toBeLessThan(200);
  });

  it('is still being fought over at the end', () => {
    expect(g.wars!.filter((w) => w.startYear > 7500).length).toBeGreaterThan(3);
  });

  it('tells what keeps happening to a nation as one entry that grows', () => {
    const grown = g.events.filter((e) => (e.series?.count ?? 0) > 1);
    expect(grown.length).toBeGreaterThan(0);
    for (const e of grown) {
      expect(e.series!.until).toBeGreaterThanOrEqual(e.year);
      expect(e.title).toMatch(/Hungry Years|Blood Feuds|Royal Marriages|Reconciliations of|Disputed Successions|Quarrels over Inheritance|Decline of the Great Cities|Party Strife|Concession|Purges|Protest|Compacts of|Boom and Bust/);
    }
    expect(new Set(g.events.map((e) => e.title)).size).toBe(g.events.length);
    expect(told(/^Famine on|Hungry Years/).length).toBeLessThan(g.events.length * 0.05);
  });
});

describe('maps from before there were ages', () => {
  it('put their problems right as more years pass, and leave the original alone', () => {
    const old = generateGalaxy({ ...small, seed: 'AGES-2' });
    const host = old.empires.filter((e) => !e.crisisId).sort((a, b) => worldsOf(old, b.id).length - worldsOf(old, a.id).length)[0];
    // Every world a city, and a nation that is only a name on a border
    for (const p of worldsOf(old, host.id)) p.biome = 'Ecumenopolis';
    const ghost = old.empires.find((e) => e !== host && !e.crisisId && worldsOf(old, e.id).length > 0)!;
    for (const p of worldsOf(old, ghost.id)) p.populationBillions = 0;
    const before = JSON.stringify(old);
    const later = advanceHistory(old, 1000);
    expect(JSON.stringify(old)).toBe(before);
    expect(later.empires.find((e) => e.id === ghost.id)!.status).toBe('Extinct');
    expect(later.events.some((e) => e.title === `The Last of ${ghost.name}`)).toBe(true);
    expect(describeFallen(later, ghost).epitaph).toMatch(/Nobody took it/);
    expect(later.events.some((e) => /^The Emptying of |Decline of the Great Cities/.test(e.title))).toBe(true);
  }, 30_000);
});
