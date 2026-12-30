import { sceneFor, type Drawing } from '../battle/maps';
import { pictureOf } from '../battle/own';
import { painter } from '../battle/render';
import type { Box, TileJob, TileReply } from './battle.worker';
import { shipPixels } from './shipPicture';

export interface PaintedTile { x: number; y: number; width: number; height: number; data: Uint8ClampedArray }

/** Paints battle maps tile by tile on several background workers at once, so that the page stays responsive. */

/** Squares along a tile. Larger ones waste less on their margins, but fine ones have to fit in memory. */
const sideOf = (px: number) => (px > 100 ? 8 : px > 60 ? 11 : 16);
interface Task extends Omit<TileJob, 'ship'> { ship?: string;  done: (r: TileReply) => void; signal: AbortSignal }
interface Hand { worker: Worker; task: Task | null; /** The ship it has the picture of */ ship?: string }
let hands: Hand[] | null = null, blocked = false, nextId = 1, idle = 0;
const waiting: Task[] = [];

const here = (t: Task) => { const p = painter(sceneFor(t.drawing)).paint(...t.box, t.px); t.done({ id: t.id, ...p }); };

function team(): Hand[] {
  if (hands) return hands;
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 3) - 1));
  hands = Array.from({ length: n }, () => {
    const h: Hand = { worker: new Worker(new URL('./battle.worker.ts', import.meta.url), { type: 'module' }), task: null };
    h.worker.onmessage = (e: MessageEvent<TileReply>) => { const t = h.task; h.task = null; t?.done(e.data); hand(); };
    h.worker.onerror = () => {
      // Without workers the page has to do it itself, more slowly
      blocked = true;
      const left = (hands ?? []).flatMap((x) => { x.worker.terminate(); return x.task ? [x.task] : []; });
      hands = null;
      waiting.unshift(...left);
      hand();
    };
    return h;
  });
  return hands;
}

function hand() {
  if (blocked) {
    const t = waiting.shift();
    if (t) setTimeout(() => { if (!t.signal.aborted) here(t); hand(); });
    return;
  }
  for (const h of team()) {
    if (h.task) continue;
    let t = waiting.shift();
    while (t?.signal.aborted) t = waiting.shift();
    if (!t) break;
    h.task = t;
    const { id, key, drawing, box, px } = t;
    const picture = t.ship && t.ship !== h.ship ? pictureOf(t.ship) : undefined;
    if (picture) h.ship = t.ship;
    h.worker.postMessage({ id, key, drawing, box, px, ship: picture && { id: t.ship!, ...picture } } satisfies TileJob);
  }
  // The workers are let go once nobody has asked for a map in a while
  clearTimeout(idle);
  idle = window.setTimeout(() => { if (hands?.every((h) => !h.task) && !waiting.length) { hands.forEach((h) => h.worker.terminate()); hands = null; } }, 60_000);
}

/** Paints a map and hands over every tile as it is finished, from the middle outward. Ends early when aborted. */
export async function paintMap(drawing: Drawing, size: { w: number; h: number }, px: number, onTile: (t: PaintedTile, share: number) => void, signal: AbortSignal, whole = false): Promise<void> {
  const ship = drawing.make.kind === 'crash' ? drawing.make.own?.id : undefined;
  if (ship) await shipPixels(ship);
  const key = JSON.stringify(drawing), boxes: Box[] = [], side = sideOf(px);
  if (whole) boxes.push([0, 0, size.w, size.h]);
  else for (let y = 0; y < size.h; y += side) for (let x = 0; x < size.w; x += side) boxes.push([x, y, Math.min(side, size.w - x), Math.min(side, size.h - y)]);
  const far = ([x, y, w, h]: Box) => Math.hypot(x + w / 2 - size.w / 2, y + h / 2 - size.h / 2);
  boxes.sort((a, b) => far(a) - far(b));
  return new Promise((resolve, reject) => {
    let left = boxes.length;
    const stop = () => reject(new DOMException('Stopped', 'AbortError'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    for (const box of boxes) waiting.push({
      id: nextId++, key, drawing, box, px, signal, ship,
      done: (r) => {
        if (signal.aborted) return;
        if (!r.data) return reject(new Error('This map could not be drawn'));
        left--;
        onTile({ x: Math.round(box[0] * px), y: Math.round(box[1] * px), width: r.width, height: r.height, data: r.data }, 1 - left / boxes.length);
        if (!left) { signal.removeEventListener('abort', stop); resolve(); }
      },
    });
    hand();
  });
}
