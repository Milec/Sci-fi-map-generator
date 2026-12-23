import { describe, expect, it } from 'vitest';
import { buildGalaxySVG } from '../export/exporters';
import { generateGalaxy } from '../sim/generator';
import { DEFAULT_GALAXY_CONFIG, DEFAULT_LAYERS, type MapStyleId } from '../types/galaxy';
import { buildLens, evenSteps, LENSES } from './lenses';
import { fade, isLight, MAP_STYLES, resolveStyle } from './mapStyle';

const galaxy = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'VIEWS-1', systemsPerSubSector: 3 });

describe('data views', () => {
  it('gives every coloured system a legend entry with a distinct colour', () => {
    for (const { id } of LENSES) {
      const map = buildLens(galaxy, id);
      expect(map.legend.length, id).toBeGreaterThan(1);
      expect(new Set(map.legend.map((l) => l.color)).size, id).toBe(map.legend.length);
      expect(new Set(map.legend.map((l) => l.label)).size, id).toBe(map.legend.length);
      expect(map.legend.reduce((n, l) => n + l.systems, 0), id).toBe(map.keyBySystem.size);
      for (const key of map.keyBySystem.values()) expect(map.colors.has(key), id).toBe(true);
      for (const b of map.borders) expect(map.colors.has(b.empireId), id).toBe(true);
    }
  });

  it('puts richer systems on higher steps', () => {
    const map = buildLens(galaxy, 'population');
    const pop = new Map(galaxy.systems.map((s) => [s.id, s.planets.reduce((n, p) => n + p.populationBillions, 0)]));
    const range = (key: string) => [...map.keyBySystem].filter(([, k]) => k === key).map(([id]) => pop.get(id)!);
    for (let i = 1; i < map.legend.length; i++) {
      expect(Math.min(...range(map.legend[i].key))).toBeGreaterThanOrEqual(Math.max(...range(map.legend[i - 1].key)));
    }
  });

  it('never repeats a boundary when many systems share a value', () => {
    expect(evenSteps([5, 5, 5, 5, 5])).toEqual([]);
    const steps = evenSteps([1, 2, 2, 2, 2, 2, 2, 9]);
    expect(new Set(steps).size).toBe(steps.length);
  });
});

describe('map styles', () => {
  it('exports every style and view with its own page colour and no broken numbers', () => {
    for (const preset of Object.keys(MAP_STYLES) as MapStyleId[]) {
      const styled = { ...galaxy, style: { preset } };
      for (const mode of ['political', 'faith', 'danger'] as const) {
        const svg = buildGalaxySVG(styled, DEFAULT_LAYERS, galaxy.currentYear, mode);
        expect(svg).toContain(`fill="${MAP_STYLES[preset].style.sky ? MAP_STYLES[preset].style.backgroundEdge : MAP_STYLES[preset].style.background}"`);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });

  it('applies overrides on top of a preset', () => {
    const look = resolveStyle({ preset: 'print', custom: { labelScale: 1.5 } });
    expect(look.labelScale).toBe(1.5);
    expect(look.background).toBe('#ffffff');
    expect(isLight(look)).toBe(true);
    expect(isLight(resolveStyle())).toBe(false);
    expect(fade('#112233', 0.5)).toBe('#11223380');
  });
});
