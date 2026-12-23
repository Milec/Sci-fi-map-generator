import { describe, expect, it } from 'vitest';
import { regenerateHistory } from '../edit/regenerate';
import { DEFAULT_GALAXY_CONFIG, type GalaxyConfig, type GalaxyData } from '../types/galaxy';
import { partitionEmpires } from './chronicle';
import { generateGalaxy } from './generator';
import { advanceHistory, nationLimit } from './history';

const make = (over: Partial<GalaxyConfig>) => generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'NATIONS-1', ...over });
/** Invaders from a crisis are listed with the nations, but nobody asked for them */
const nations = (g: GalaxyData) => partitionEmpires(g).living.filter((e) => !e.crisisId).length;
const small = { superSectorsPerQuadrant: 2, sectorsPerSuperSector: 2, subSectorsPerSector: 2, systemsPerSubSector: 3 };

describe('Number of nations', () => {
  it.each([1, 4, 14, 26])('ends generation with %i nations', (nationTarget) => {
    expect(nations(make({ nationTarget, historyYears: 1500 }))).toBe(nationTarget);
  });

  it('fits as many as a small galaxy can hold', () => {
    const g = make({ ...small, nationTarget: 30 });
    expect(nationLimit(g.systems.length, DEFAULT_GALAXY_CONFIG.wildSpace)).toBeLessThan(30);
    expect(nations(g)).toBe(nationLimit(g.systems.length, DEFAULT_GALAXY_CONFIG.wildSpace));
  });

  it('still lets nations fall along the way, and lets history run free afterward', () => {
    const g = make({ nationTarget: 10 });
    expect(partitionEmpires(g).fallen.length).toBeGreaterThan(0);
    const later = advanceHistory(g, 100);
    expect(later.currentYear).toBe(g.currentYear + 100);
  });

  it('counts locked nations when the history is regenerated', () => {
    const g = make({ ...small, systemsPerSubSector: 5, nationTarget: 9 });
    const bySize = partitionEmpires(g).living
      .filter((e) => !e.crisisId)
      .map((e) => ({ e, size: g.systems.filter((s) => s.empireId === e.id).length }))
      .filter((x) => x.size > 0)
      .sort((a, b) => a.size - b.size);
    const locked = new Set(bySize.slice(0, 2).map((x) => x.e.id));
    const next = regenerateHistory(
      { ...g, empires: g.empires.map((e) => (locked.has(e.id) ? { ...e, locked: true } : e)) }, 'NATIONS-2', false);
    expect(nations(next)).toBe(9);
  });
});
