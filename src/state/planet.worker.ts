import { lookOf, type PlanetLook } from '../render/planetLook';
import type { Planet } from '../types/galaxy';

export interface LookReply {
  key: string;
  look: PlanetLook | null;
}

self.onmessage = (e: MessageEvent<{ key: string; planet: Planet }>) => {
  const { key, planet } = e.data;
  const post = (self as unknown as { postMessage(m: LookReply, move: Transferable[]): void }).postMessage.bind(self);
  try {
    const look = lookOf(planet);
    post({ key, look }, look.levels.flatMap((l) => [l.pixels.buffer, l.glow.buffer, l.clouds.buffer]));
  } catch {
    post({ key, look: null }, []);
  }
};
