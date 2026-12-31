import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type HistoryEvent } from '../types/galaxy';
import { buildWars } from './chronicle';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { rulerInYear } from './leaders';
import { formatYear, isBattle, ordinalName } from './narrative';
import { assignWork, crewBase, growPopulation, killPeople, movePeople, societyOf } from './population';
import { computeEmpireNavalCapacity } from './fleets';
import { TECHNOLOGIES } from './technology';

// Two galaxies between them contain every kind of crisis, civil wars, and finished wars
const galaxies = ['VEGA-77', 'VEGA-11'].map((seed) =>
  generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, crisisFactor: 1 })
);
const each = (check: (g: GalaxyData) => void) => galaxies.forEach(check);

describe('deep time', () => {
  it('takes billions of years to reach thought and hundreds of millennia to reach the stars', () => {
    each((g) => {
      const evolved = g.species.filter((s) => s.milestones);
      expect(evolved.length).toBeGreaterThanOrEqual(4);
      for (const { milestones: m } of evolved) {
        expect(m!.complexLife - m!.microbes).toBeGreaterThan(1e9);
        expect(m!.sapience - m!.complexLife).toBeGreaterThan(1e7);
        const flight = m!.starflight ?? 0;
        expect(flight - m!.sapience).toBeGreaterThan(100_000);
        expect(m!.agriculture).toBeLessThan(m!.industry);
        expect(m!.industry).toBeLessThan(m!.atomic);
        if (m!.starflight !== null) expect(m!.atomic).toBeLessThan(m!.starflight);
      }
    });
  });

  it('starts the calendar at the first starflight and keeps earlier events in the prologue', () => {
    each((g) => {
      expect(g.events[0]).toMatchObject({ year: 0, title: 'The First Starflight' });
      expect(g.events.every((e) => e.year >= 0)).toBe(true);
      const years = g.deepTime!.events.map((e) => e.year);
      expect(years.every((y) => y < 0)).toBe(true);
      expect(years).toEqual([...years].sort((a, b) => a - b));
      const titles = g.deepTime!.events.map((e) => e.title);
      expect(titles.indexOf('The Disc Settles')).toBeLessThan(titles.findIndex((t) => t.startsWith('Abiogenesis')));
      for (const e of g.events.filter((x) => x.category === 'ftl')) {
        const emp = g.empires.find((x) => x.id === e.empireId)!;
        const sp = g.species.find((x) => x.id === emp.speciesId)!;
        expect(e.year).toBeGreaterThanOrEqual(sp.milestones!.starflight!);
      }
    });
  });

  it('writes dates on both sides of Year 0', () => {
    expect(formatYear(1250)).toBe('Year 1250');
    expect(formatYear(-3.1e9)).toBe('3.1 billion years before Year 0');
    expect(formatYear(-460000)).toBe('460,000 years before Year 0');
  });
});

describe('rulers', () => {
  it('gives every living nation one ruler, with no gaps or overlaps in the line', () => {
    each((g) => {
      for (const emp of g.empires) {
        if (emp.crisisId) continue;
        const line = emp.rulers ?? [];
        const alive = emp.status === 'Active';
        if (alive) expect(line.filter((r) => r.endedYear === null)).toHaveLength(1);
        else if (emp.status === 'Extinct') expect(line.every((r) => r.endedYear !== null)).toBe(true);
        for (let i = 1; i < line.length; i++) expect(line[i].accededYear).toBe(line[i - 1].endedYear);
        if (alive && emp.foundedYear < 1500) expect(rulerInYear(emp, 1900)).toBeDefined();
      }
    });
  });

  it('lets unrest bring down governments and disputed successions split nations', () => {
    const exits = galaxies.flatMap((g) => g.empires.flatMap((e) => (e.rulers ?? []).map((r) => r.exit)));
    expect(exits.filter((x) => x === 'Overthrown' || x === 'Assassinated').length).toBeGreaterThan(0);
    const events = galaxies.flatMap((g) => g.events);
    expect(events.some((e) => e.category === 'dynasty' && e.secondaryEmpireId)).toBe(true);
  });
});

describe('war and peace', () => {
  it('fights battles only inside a declared war, and never during a truce', () => {
    each((g) => {
      const wars = new Map(g.wars!.map((w) => [w.id, w]));
      for (const e of g.events.filter(isBattle)) {
        const w = wars.get(e.warId!)!;
        expect(e.year).toBeGreaterThanOrEqual(w.startYear);
        expect(e.year).toBeLessThanOrEqual(w.endYear ?? g.currentYear);
      }
      for (const w of g.wars!) {
        if (w.truceUntil === null) continue;
        const next = g.wars!.find(
          (x) =>
            x.startYear > w.endYear! &&
            x.startYear < w.truceUntil! &&
            // Independence and secession do not wait for a truce to run out
            x.goal !== 'Independence' && x.goal !== 'Reunification' &&
            [x.aggressorId, x.defenderId].sort().join() === [w.aggressorId, w.defenderId].sort().join()
        );
        expect(next).toBeUndefined();
      }
    });
  });

  it('ends wars on recorded terms and leaves nobody on both sides', () => {
    each((g) => {
      const done = g.wars!.filter((w) => w.endYear !== null);
      expect(done.length).toBeGreaterThan(5);
      for (const w of done) expect(w.terms).toBeTruthy();
      for (const w of g.wars!) {
        const sides = [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds];
        expect(new Set(sides).size).toBe(sides.length);
      }
      expect(buildWars(g)).toHaveLength(g.wars!.length);
    });
  });
});

describe('species and culture', () => {
  it('keeps population shares whole and pointing at real species and faiths', () => {
    each((g) => {
      const species = new Set(g.species.map((s) => s.id));
      const faiths = new Set(g.faiths!.map((f) => f.id));
      let mixed = 0;
      for (const p of g.systems.flatMap((s) => s.planets)) {
        if (p.faithId) expect(faiths.has(p.faithId)).toBe(true);
        if (!p.demographics) continue;
        const shares = Object.entries(p.demographics);
        for (const [id] of shares) expect(species.has(id)).toBe(true);
        expect(shares.reduce((n, [, v]) => n + v, 0)).toBeCloseTo(1, 1);
        if (shares.length > 1) mixed++;
      }
      expect(mixed).toBeGreaterThan(5);
      expect(faiths.size).toBeGreaterThan(1);
      expect(g.empires.some((e) => e.stateFaithId)).toBe(true);
    });
    // Peoples seldom part ways for good, so not every galaxy has a daughter species
    expect(galaxies.some((g) => g.species.some((s) => s.parentSpeciesId))).toBe(true);
  });
});

describe('population', () => {
  const colony = () => {
    const [g] = galaxies;
    const planet = g.systems.flatMap((s) => s.planets).find((p) => p.colonyEmpireId && p.populationBillions > 12 && p.biome !== 'Ecumenopolis')!;
    const emp = g.empires.find((e) => e.id === planet.colonyEmpireId)!;
    return structuredClone({ planet, emp });
  };
  const traits = { longLived: false, prolific: false, machine: false };

  it('accounts for every person by age and every adult by occupation', () => {
    each((g) => {
      const worlds = g.systems.flatMap((s) => s.planets).filter((p) => p.colonyEmpireId && p.society && p.populationBillions > 0);
      expect(worlds.length).toBeGreaterThan(100);
      for (const { society: s } of worlds) {
        expect(s!.children + s!.adults + s!.elders).toBeCloseTo(1, 1);
        expect(Object.values(s!.jobs).reduce((a, b) => a + b, 0) + s!.unemployment).toBeCloseTo(1, 1);
        for (const n of [s!.children, s!.adults, s!.elders, s!.education, s!.prosperity, s!.unemployment]) {
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(1);
        }
      }
      for (const e of g.empires.filter((x) => x.status === 'Active' && x.population)) {
        const total = g.systems.flatMap((s) => s.planets).filter((p) => p.colonyEmpireId === e.id).reduce((n, p) => n + p.populationBillions, 0);
        expect(Math.abs(e.population!.total - total)).toBeLessThan(1);
      }
    });
  });

  it('empties factories before fields when workers are scarce', () => {
    const { planet, emp } = colony();
    const full = assignWork(planet, emp);
    planet.populationBillions = planet.size * 0.3;
    const short = assignWork(planet, emp);
    expect(short.industry).toBeLessThan(full.industry);
    expect(short.farming).toBeGreaterThan(short.industry);
  });

  it('loses output when a war calls up workers or a population grows old', () => {
    const { planet, emp } = colony();
    planet.populationBillions = planet.size * 0.55;
    planet.specialty = undefined;
    planet.society = { ...societyOf(planet), children: 0.27, adults: 0.46, elders: 0.27, education: 0.5, prosperity: 0.5 };
    emp.population = { ...emp.population!, mobilization: 0.04 };
    const peace = assignWork(planet, emp).industry;
    const war = assignWork(planet, { ...emp, population: { ...emp.population, mobilization: 0.12 } }).industry;
    planet.society = { ...planet.society, children: 0.2, adults: 0.36, elders: 0.44 };
    const old = assignWork(planet, emp).industry;
    expect(war).toBeLessThan(peace);
    expect(old).toBeLessThan(peace);
  });

  it('ties the navy to people who can serve, not to headcount', () => {
    const { emp } = colony();
    const base = { ...emp.population!, adults: 0.46, mobilization: 0.04, reserves: 1 };
    const spent = { ...emp, population: { ...base, reserves: 0.3 } };
    const ready = { ...emp, population: base };
    expect(crewBase(ready, 1000)).toBeCloseTo(1000, 0);
    expect(computeEmpireNavalCapacity(spent, [], 1000)).toBeLessThan(computeEmpireNavalCapacity(ready, [], 1000) * 0.7);
  });

  it('booms on empty frontiers and levels off on crowded worlds', () => {
    const { planet, emp } = colony();
    planet.habitability = 100;
    planet.populationBillions = 1;
    growPopulation(planet, emp, 100, 1, traits);
    expect(planet.populationBillions).toBeGreaterThan(1.15);
    for (let i = 0; i < 80; i++) growPopulation(planet, emp, 100, 1, traits);
    const settled = planet.populationBillions;
    for (let i = 0; i < 10; i++) growPopulation(planet, emp, 100, 1, traits);
    expect(Math.abs(planet.populationBillions - settled) / settled).toBeLessThan(0.05);
    expect(settled).toBeLessThan(planet.size * 1.4);
  });

  it('moves people without creating or losing any, and takes war dead from the adults', () => {
    const a = colony().planet;
    const b = { ...colony().planet, id: 'other', populationBillions: 3 };
    const total = a.populationBillions + b.populationBillions;
    movePeople(a, b, 2);
    expect(a.populationBillions + b.populationBillions).toBeCloseTo(total, 1);
    const adults = societyOf(a).adults;
    killPeople(a, a.populationBillions * 0.2, 'war');
    expect(societyOf(a).adults).toBeLessThan(adults);
  });

  it('counts the dead of its wars and tells turning points only once', () => {
    each((g) => {
      expect(g.wars!.some((w) => (w.deathsBillions ?? 0) > 1)).toBe(true);
      expect(g.empires.some((e) => (e.population?.warDead ?? 0) > 1)).toBe(true);
      expect(g.events.filter((e) => e.title === 'The Trillionth Citizen').length).toBeLessThanOrEqual(1);
      const told = g.events.filter((e) => e.category === 'population').length;
      expect(told).toBeGreaterThan(3);
      expect(told).toBeLessThan(g.events.length * 0.06);
    });
  });
});

describe('technology and crises', () => {
  it('teaches technologies in order, so nations end up with different sets', () => {
    each((g) => {
      const sets = new Set<string>();
      for (const e of g.empires) {
        const ids = (e.technologies ?? []).map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
        ids.forEach((id, i) => {
          const need = TECHNOLOGIES[id].requires;
          if (need) expect(ids.slice(0, i)).toContain(need);
        });
        if (ids.length >= 5) sets.add([...ids].sort().join());
      }
      expect(sets.size).toBeGreaterThan(3);
    });
  });

  it('defeats invaders completely and pauses wars while they last', () => {
    const invasions = galaxies.flatMap((g) => g.crises!.filter((c) => c.empireId).map((c) => ({ g, c })));
    expect(invasions.length).toBeGreaterThan(0);
    for (const { g, c } of invasions) {
      const held = g.systems.filter((s) => s.empireId === c.empireId).length;
      if (c.endYear !== null) {
        expect(held).toBe(0);
        expect(g.empires.find((e) => e.id === c.empireId)!.status).toBe('Extinct');
      }
      const during = g.wars!.filter(
        (w) => w.startYear >= c.startYear && w.startYear < (c.endYear ?? Infinity) && w.goal !== 'Independence' && w.goal !== 'Reunification'
      );
      expect(during).toEqual([]);
    }
  });

  it('can be switched off', () => {
    const calm = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'VEGA-77', crisisFactor: 0 });
    expect(calm.crises).toEqual([]);
  });
});

describe('balance', () => {
  it('stops any one nation from swallowing the galaxy, even over a long and aggressive history', () => {
    const long = generateGalaxy({
      ...DEFAULT_GALAXY_CONFIG, seed: 'FLEETS-UPKEEP-2026', historyYears: 2400, lifeProbability: 0.85,
    });
    for (const g of [...galaxies, long]) {
      const largest = Math.max(...g.empires.map((e) => g.systems.filter((s) => s.empireId === e.id).length));
      expect(largest / g.systems.length).toBeLessThan(0.75);
      expect(g.empires.filter((e) => e.status === 'Active' && !e.crisisId).length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('continuity', () => {
  it('produces the same galaxy from the same seed', () => {
    const again = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'VEGA-77', crisisFactor: 1 });
    expect(again.events).toEqual(galaxies[0].events);
  });

  it('carries rulers, wars, and crises forward without touching the original', () => {
    const [g] = galaxies;
    const before = JSON.stringify([g.wars, g.crises, g.faiths, g.empires]);
    const later = advanceHistory(g, 300);
    expect(JSON.stringify([g.wars, g.crises, g.faiths, g.empires])).toBe(before);
    expect(later.wars!.length).toBeGreaterThanOrEqual(g.wars!.length);
    expect(new Set(later.wars!.map((w) => w.name)).size).toBe(later.wars!.length);
    expect(later.deepTime).toBe(g.deepTime);
  });

  it('continues a save made before any of this was tracked', () => {
    const [g] = galaxies;
    const old: GalaxyData = JSON.parse(JSON.stringify(g));
    for (const key of ['deepTime', 'wars', 'faiths', 'crises'] as const) delete old[key];
    old.species.forEach((s) => delete s.milestones);
    old.events.forEach((e: HistoryEvent) => delete e.warId);
    for (const e of old.empires) for (const k of ['population', 'rulers', 'technologies', 'stateFaithId', 'unrest', 'crisisId'] as const) delete e[k];
    for (const p of old.systems.flatMap((s) => s.planets)) for (const k of ['society', 'demographics', 'faithId', 'settledYear'] as const) delete p[k];
    const later = advanceHistory(old, 200);
    expect(later.currentYear).toBe(g.currentYear + 200);
    for (const e of later.empires.filter((x) => x.status === 'Active' && !x.crisisId)) expect(e.rulers!.length).toBeGreaterThan(0);
    const names = buildWars(later).map((w) => w.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('puts the number inside a name that starts with "The"', () => {
    const used = new Set<string>();
    ordinalName('The Orix Swarm Arrives', used);
    expect(ordinalName('The Orix Swarm Arrives', used)).toBe('The Second Orix Swarm Arrives');
  });
});
