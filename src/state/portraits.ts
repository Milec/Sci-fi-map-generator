import type { Picture, PortraitSpec } from '../render/portrait/sitter';
import type { PortraitReply } from './portrait.worker';

/** Draws portraits in the background, a few at a time, and remembers them. */

/** Widths that portraits are drawn at. A few fixed ones can be shared between places that show the same person. */
const WIDTHS = [128, 200, 300, 440];
export const portraitWidth = (pixels: number) => WIDTHS.find((w) => w >= pixels) ?? WIDTHS[WIDTHS.length - 1];

const KEPT = 600;
const done = new Map<string, string>();
interface Job { id: number; key: string; spec: PortraitSpec; width: number; /** Drawn after everything on screen */ later: boolean; waiting: Set<(url: string | null) => void> }
const jobs = new Map<string, Job>();
let queue: Job[] = [];
const running = new Map<number, Job>();
interface Hand { worker: Worker; job: Job | null }
let hands: Hand[] = [];
let blocked = false, working = false, nextId = 1;

const keyOf = (spec: PortraitSpec, width: number) => `${width}:${JSON.stringify(spec)}`;

function toUrl({ width, height, data }: Picture): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(data, width, height), 0, 0);
  return canvas.toDataURL('image/jpeg', width > 200 ? 0.9 : 0.93);
}

function finish(job: Job, picture: Picture | null) {
  running.delete(job.id);
  jobs.delete(job.key);
  const url = picture && toUrl(picture);
  if (url) {
    done.set(job.key, url);
    if (done.size > KEPT) done.delete(done.keys().next().value!);
  }
  job.waiting.forEach((tell) => tell(url));
}

/** The newest request on screen first, since that is what is being looked at. */
function take(): Job | undefined {
  let best = -1;
  queue.forEach((j, i) => { if (best < 0 || (j.later === queue[best].later ? !j.later && j.width <= queue[best].width : !j.later)) best = i; });
  return best < 0 ? undefined : queue.splice(best, 1)[0];
}

/** Without background work, portraits are drawn between other things on the page. */
async function drawHere() {
  if (working) return;
  working = true;
  try {
    const { portrait } = await import('../render/portrait/sitter');
    for (let job = take(); job; job = take()) {
      let picture: Picture | null = null;
      try { picture = portrait(job.spec, Math.min(job.width, 200)); } catch { /* shown as an outline */ }
      finish(job, picture);
      await new Promise((r) => setTimeout(r, 16));
    }
  } catch {
    queue.splice(0).forEach((j) => finish(j, null));
  } finally {
    working = false;
  }
}

function stopWorkers() {
  blocked = true;
  hands.forEach((h) => { h.worker.terminate(); if (h.job) { running.delete(h.job.id); queue.unshift(h.job); } });
  hands = [];
  void drawHere();
}

function hire(): Hand {
  const worker = new Worker(new URL('./portrait.worker.ts', import.meta.url), { type: 'module' }), hand: Hand = { worker, job: null };
  worker.onmessage = (e: MessageEvent<PortraitReply>) => {
    const job = running.get(e.data.id);
    hand.job = null;
    if (job) finish(job, e.data.picture);
    next();
  };
  worker.onerror = (e) => {
    e.preventDefault();
    if (!blocked) stopWorkers();
  };
  hands.push(hand);
  return hand;
}

function next() {
  if (blocked) return void drawHere();
  // One processor is left for the page
  const most = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  try {
    while (queue.length) {
      const free = hands.find((h) => !h.job) ?? (hands.length < most ? hire() : null);
      if (!free) return;
      const job = take()!;
      free.job = job;
      running.set(job.id, job);
      free.worker.postMessage({ id: job.id, spec: job.spec, width: job.width });
    }
  } catch {
    stopWorkers();
  }
}

/** A portrait that has already been drawn, at this width or the best other. */
export function readyPortrait(spec: PortraitSpec, width: number): string | undefined {
  for (const w of [width, ...WIDTHS.filter((x) => x > width), ...WIDTHS.filter((x) => x < width).reverse()]) { const url = done.get(keyOf(spec, w)); if (url) return url; }
  return undefined;
}

/** Asks for a portrait. Returns a way to take the request back. */
export function wantPortrait(spec: PortraitSpec, width: number, tell: (url: string | null) => void, later = false): () => void {
  const key = keyOf(spec, width), known = done.get(key);
  if (known) { tell(known); return () => {}; }
  let job = jobs.get(key);
  if (!job) { job = { id: nextId++, key, spec, width, later, waiting: new Set() }; jobs.set(key, job); queue.push(job); }
  if (!later) job.later = false;
  job.waiting.add(tell);
  const mine = job;
  next();
  return () => {
    mine.waiting.delete(tell);
    if (!mine.waiting.size && queue.includes(mine)) { queue = queue.filter((j) => j !== mine); jobs.delete(key); }
  };
}

/** Draws many portraits, for a book. Those that fail are missing from the answer. */
export function drawPortraits(list: { spec: PortraitSpec; width: number }[], onProgress: (n: number) => void, stop: AbortSignal): Promise<(string | null)[]> {
  return new Promise((resolve, reject) => {
    const urls: (string | null)[] = list.map(() => null);
    let left = list.length;
    if (!left) return resolve(urls);
    const undo = list.map(({ spec, width }, i) => wantPortrait(spec, width, (url) => { urls[i] = url; left--; onProgress(list.length - left); if (!left) resolve(urls); }, true));
    stop.addEventListener('abort', () => { undo.forEach((u) => u()); reject(new DOMException('Stopped', 'AbortError')); });
  });
}
