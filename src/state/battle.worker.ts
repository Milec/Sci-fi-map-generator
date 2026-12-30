import { keepPicture, type Picture } from '../battle/own';
import { sceneFor, type Drawing } from '../battle/maps';
import { painter, type Painter } from '../battle/render';

export type Box = [x: number, y: number, w: number, h: number];
export interface TileJob { id: number; key: string; drawing: Drawing; box: Box; px: number; /** Sent once, ahead of the first tile that shows the ship */ ship?: Picture & { id: string } }
export interface TileReply { id: number; width: number; height: number; data: Uint8ClampedArray | null }

/** The last map drawn is kept, since its tiles are asked for one after another. */
let last: { key: string; paint: Painter } | null = null;

self.onmessage = (e: MessageEvent<TileJob>) => {
  const { id, key, drawing, box, px } = e.data, post = (self as unknown as { postMessage(m: TileReply, move: Transferable[]): void }).postMessage.bind(self);
  try {
    if (e.data.ship) { keepPicture(e.data.ship.id, e.data.ship); last = null; }
    if (last?.key !== key) last = { key, paint: painter(sceneFor(drawing)) };
    const t = last.paint.paint(...box, px);
    post({ id, ...t }, [t.data.buffer]);
  } catch {
    post({ id, width: 0, height: 0, data: null }, []);
  }
};
