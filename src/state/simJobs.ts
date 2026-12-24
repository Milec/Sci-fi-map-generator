import { regenerateHistory } from '../edit/regenerate';
import { generateGalaxy } from '../sim/generator';
import { advanceHistory } from '../sim/history';
import type { OnProgress } from '../sim/progress';
import type { GalaxyConfig, GalaxyData } from '../types/galaxy';

/** Work that takes seconds, described so that it can be sent to a background worker. */
export type SimJob =
  | { kind: 'generate'; config: GalaxyConfig; advances?: number[] }
  | { kind: 'advance'; galaxy: GalaxyData; years: number }
  | { kind: 'regenerate'; galaxy: GalaxyData; seed: string; newWorlds: boolean };

/** What a job changed. History only grows when time moves on, so old years are not sent back. */
export interface SimPatch {
  changed: Partial<GalaxyData>;
  added: { events?: GalaxyData['events']; snapshots?: GalaxyData['snapshots'] };
}

/** A galaxy from its settings, then simulated further as many times as the original was. */
export function recreate(config: GalaxyConfig, advances: number[] = [], onProgress?: OnProgress): GalaxyData {
  const years = advances.reduce((sum, n) => sum + n, 0);
  const share = config.historyYears / (config.historyYears + years);
  let g = generateGalaxy(config, onProgress && ((done, text) => onProgress(done * share, text)));
  let gone = 0;
  for (const n of advances) {
    const from = gone;
    g = advanceHistory(g, n, onProgress && ((done, text) => onProgress(share + ((from + done * n) / years) * (1 - share), text)));
    gone += n;
  }
  return g;
}

const runJob = (job: SimJob, onProgress?: OnProgress): GalaxyData =>
  job.kind === 'generate' ? recreate(job.config, job.advances, onProgress)
  : job.kind === 'advance' ? advanceHistory(job.galaxy, job.years, onProgress)
  : regenerateHistory(job.galaxy, job.seed, job.newWorlds, onProgress);

/** The bulky parts of a map that no job reads. */
export function slimJob(job: SimJob): SimJob {
  if (job.kind === 'generate') return job;
  const { formationFrames: _f, gravityField: _g, dustClouds: _d, ...rest } = job.galaxy;
  return { ...job, galaxy: rest as GalaxyData };
}

export function patchFor(job: SimJob, onProgress?: OnProgress): SimPatch {
  const next = runJob(job, onProgress);
  const before: Partial<GalaxyData> = job.kind === 'generate' ? {} : job.galaxy;
  const changed = Object.fromEntries(
    Object.entries(next).filter(([key, value]) => value !== before[key as keyof GalaxyData])
  ) as Partial<GalaxyData>;
  const added: SimPatch['added'] = {};
  for (const key of ['events', 'snapshots'] as const) {
    const [old, now] = [before[key] as unknown[] | undefined, next[key] as unknown[]];
    if (!old || !changed[key] || now.length < old.length || old.some((x, i) => x !== now[i])) continue;
    added[key] = now.slice(old.length) as never;
    delete changed[key];
  }
  return { changed, added };
}

export function applyPatch(job: SimJob, { changed, added }: SimPatch): GalaxyData {
  if (job.kind === 'generate') return changed as GalaxyData;
  const g = job.galaxy;
  return {
    ...g,
    ...changed,
    ...(added.events && { events: [...g.events, ...added.events] }),
    ...(added.snapshots && { snapshots: [...g.snapshots, ...added.snapshots] }),
  };
}
