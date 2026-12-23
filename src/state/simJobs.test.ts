import { describe, expect, it } from 'vitest';
import { regenerateHistory } from '../edit/regenerate';
import { generateGalaxy } from '../sim/generator';
import { advanceHistory } from '../sim/history';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { applyPatch, patchFor, slimJob, type SimJob } from './simJobs';

const config = { ...DEFAULT_GALAXY_CONFIG, seed: 'JOBS', systemsPerSubSector: 2, historyYears: 1000 };
/** The same trip a job makes through a worker, where everything is copied on the way in and out. */
const send = (job: SimJob, seen: number[] = []) =>
  applyPatch(job, structuredClone(patchFor(structuredClone(slimJob(job)), (done) => seen.push(done))));

describe('background simulation', () => {
  const g = generateGalaxy(config);

  it('gives the same galaxies as running it directly, with steady progress', () => {
    const seen: number[] = [];
    expect(send({ kind: 'generate', config }, seen)).toEqual(g);
    expect(seen.length).toBeGreaterThan(8);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen[seen.length - 1]).toBeLessThanOrEqual(1);
  });

  it('continues history without copying or losing the past', () => {
    const next = send({ kind: 'advance', galaxy: g, years: 100 });
    expect(next).toEqual(advanceHistory(g, 100));
    expect(next.formationFrames).toBe(g.formationFrames);
    expect(next.snapshots[0]).toBe(g.snapshots[0]);
    expect(next.quadrants).toBe(g.quadrants);
  });

  it('rewrites history', () => {
    const next = send({ kind: 'regenerate', galaxy: g, seed: 'AGAIN', newWorlds: true });
    expect(next).toEqual(regenerateHistory(g, 'AGAIN', true));
  });
});
