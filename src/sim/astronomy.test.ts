import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type Planet } from '../types/galaxy';
import { calendarOf, dayText, localYear, lockRadius, moonOrbits, motionOf, rollMotion, seasonText, skyOf, yearDaysOf } from './astronomy';
import { climateEffects } from './climate';
import { generateGalaxy } from './generator';
import { changeStar } from '../edit/operations';

const small = { ...DEFAULT_GALAXY_CONFIG, superSectorsPerQuadrant: 2, sectorsPerSuperSector: 2, systemsPerSubSector: 4, seed: 'SKY-1' };
let g: GalaxyData;
let worlds: Planet[];
beforeAll(() => {
  g = generateGalaxy(small);
  worlds = g.systems.flatMap((s) => s.planets);
});

describe('days, years, and tides', () => {
  it('gets the Earth right', () => {
    expect(yearDaysOf(1, 'G')).toBeCloseTo(365.25, 1);
    // Mars, and a planet of a red dwarf
    expect(yearDaysOf(1.524, 'G')).toBeCloseTo(687, 0);
    expect(yearDaysOf(0.2, 'M')).toBeGreaterThan(45);
    expect(yearDaysOf(0.2, 'M')).toBeLessThan(70);
    const earth = { ...worlds.find((p) => p.biome === 'Continental')!, id: 'earth', size: 17, gravityG: 1, orbitRadiusAU: 1, hydrospherePct: 71, temperatureK: 288, motion: undefined, moons: [{ id: 'l', name: 'Luna', biome: 'Barren', radiusKm: 1737, hasBase: false }] } as Planet;
    const [luna] = moonOrbits(earth);
    // The same moon at the Moon's distance goes round in a month and lifts the sea by about two metres
    expect(luna.days / (luna.distanceKm / 384400) ** 1.5).toBeCloseTo(27.32, 1);
    expect(luna.tide * (luna.distanceKm / 384400) ** 3).toBeCloseTo(2, 1);
    const swing = skyOf(earth, { yearDays: 365.25, dayHours: 24, tilt: 23, eccentricity: 0.017 }).swing;
    expect(swing).toBeGreaterThan(15);
    expect(swing).toBeLessThan(28);
  });

  it('gives every world a motion that fits its orbit, the same one each time', () => {
    for (const s of g.systems) {
      for (const p of s.planets) {
        const m = p.motion!;
        expect(m.yearDays).toBeCloseTo(yearDaysOf(p.orbitRadiusAU, s.spectralClass), 3);
        expect(m.tilt).toBeGreaterThanOrEqual(0);
        expect(m.eccentricity).toBeLessThan(0.4);
        // Worlds only stop turning close to their star
        if (m.dayHours === null) expect(p.orbitRadiusAU).toBeLessThan(lockRadius(s.spectralClass));
        // Maps saved before worlds had a motion show the one they will get
        expect(motionOf({ ...p, motion: undefined } as Planet, s.spectralClass)).toEqual(rollMotion(p, s.spectralClass));
        expect(`${dayText(m)} ${seasonText(p, m)}`).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it('changes the years when the star changes', () => {
    const s = g.systems.find((x) => x.spectralClass === 'M' && x.planets.length)!;
    const after = changeStar(g, s.id, 'B').systems.find((x) => x.id === s.id)!;
    expect(after.planets[0].motion!.yearDays).toBeLessThan(s.planets[0].motion!.yearDays);
  });
});

describe('calendars', () => {
  it('divides the local year exactly, and counts from the landing', () => {
    let divided = 0;
    for (const s of g.systems) {
      for (const p of s.planets.filter((x) => x.populationBillions > 0)) {
        const c = calendarOf(p, s.spectralClass);
        expect(c).toEqual(calendarOf(p, s.spectralClass));
        if (c.months.length) {
          divided++;
          expect(c.months.reduce((n, x) => n + x.days, 0)).toBe(c.daysPerYear);
          expect(Math.min(...c.months.map((x) => x.days))).toBeGreaterThan(0);
        }
        expect(localYear(c, c.epoch)).toBe(1);
        expect(localYear(c, c.epoch - 1)).toBeNull();
      }
    }
    expect(divided).toBeGreaterThan(20);
  });
});

describe('climate', () => {
  it('warms worlds with heavy industry, and says what that does', () => {
    const warm = worlds.filter((p) => (p.climate?.warming ?? 0) >= 2);
    expect(warm.length).toBeGreaterThan(3);
    for (const p of warm) {
      expect(p.climate!.warming).toBeLessThanOrEqual(20);
      expect(climateEffects(p)).toBeDefined();
    }
    expect(worlds.filter((p) => p.climate && p.populationBillions === 0 && p.climate.warming > 15)).toEqual([]);
  });
});
