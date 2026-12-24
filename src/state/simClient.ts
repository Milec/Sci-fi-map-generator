import type { OnProgress } from '../sim/progress';
import type { GalaxyData } from '../types/galaxy';
import type { SimReply } from './sim.worker';
import { applyPatch, patchFor, slimJob, type SimJob } from './simJobs';

/** Runs long simulation work outside the page, so that the map keeps responding. */

export class Cancelled extends Error {}

let worker: Worker | null = null;
let blocked = false;
let nextId = 1;
let cancelCurrent: (() => void) | null = null;

/** Stops the work in progress, if any. A simulation cannot be interrupted, so its worker is replaced. */
export function cancelSim() {
  cancelCurrent?.();
}

/** The old way: the page freezes until the work is done, after one frame to show the message. */
const runHere = (job: SimJob): Promise<GalaxyData> =>
  new Promise((resolve, reject) =>
    requestAnimationFrame(() =>
      setTimeout(() => {
        try {
          resolve(applyPatch(job, patchFor(job)));
        } catch (err) {
          reject(err);
        }
      })
    )
  );

export function runSim(job: SimJob, onProgress: OnProgress): Promise<GalaxyData> {
  cancelSim();
  if (blocked) return runHere(job);
  const id = nextId++;
  return new Promise<GalaxyData>((resolve, reject) => {
    const stop = () => {
      worker?.terminate();
      worker = null;
    };
    try {
      worker ??= new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<SimReply>) => {
        const r = e.data;
        if (r.id !== id) return;
        if (r.type === 'progress') return onProgress(r.done, r.text);
        cancelCurrent = null;
        if (r.type === 'failed') reject(new Error(r.message));
        else resolve(applyPatch(job, r.patch));
      };
      // The script itself could not run, as in a page opened straight from disk
      worker.onerror = (e) => {
        e.preventDefault();
        stop();
        blocked = true;
        cancelCurrent = null;
        runHere(job).then(resolve, reject);
      };
      cancelCurrent = () => {
        cancelCurrent = null;
        stop();
        reject(new Cancelled('Cancelled'));
      };
      worker.postMessage({ id, job: slimJob(job) });
    } catch {
      stop();
      blocked = true;
      cancelCurrent = null;
      runHere(job).then(resolve, reject);
    }
  });
}
