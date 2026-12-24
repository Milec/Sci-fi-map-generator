import type { PlanetLook } from '../render/planetLook';
import { surfaceKey } from '../sim/surface';
import type { Planet } from '../types/galaxy';
import type { LookReply } from './planet.worker';

/** Works out how planets look from orbit, one at a time in the background, and remembers the latest. */

const KEPT = 40;
const looks = new Map<string, { look: PlanetLook; since: number }>();
const failed = new Set<string>();
let queue: { key: string; planet: Planet }[] = [];
let busy: string | null = null;
let worker: Worker | null = null;
let blocked = false;

function next() {
  if (busy || blocked) return;
  const job = queue.shift();
  if (!job) return;
  try {
    if (!worker) {
      worker = new Worker(new URL('./planet.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<LookReply>) => {
        const { key, look } = e.data;
        busy = null;
        if (look) looks.set(key, { look, since: performance.now() });
        else failed.add(key);
        if (looks.size > KEPT) looks.delete(looks.keys().next().value!);
        next();
      };
      // Without background work the planets keep their simpler look
      worker.onerror = (e) => {
        e.preventDefault();
        blocked = true;
      };
    }
    busy = job.key;
    worker.postMessage(job);
  } catch {
    blocked = true;
  }
}

/** Asks for the planets now on screen, most wanted first. Anything still waiting from before is dropped. */
export function wantLooks(planets: Planet[]) {
  queue = planets.map((planet) => ({ key: surfaceKey(planet), planet })).filter(({ key }) => !looks.has(key) && !failed.has(key) && key !== busy);
  next();
}

export const readyLook = (key: string) => looks.get(key);
