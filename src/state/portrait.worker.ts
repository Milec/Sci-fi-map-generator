import type { Picture, PortraitSpec } from '../render/portrait/sitter';
import { portrait } from '../render/portrait/sitter';

export interface PortraitReply { id: number; picture: Picture | null }

self.onmessage = (e: MessageEvent<{ id: number; spec: PortraitSpec; width: number }>) => {
  const { id, spec, width } = e.data;
  const post = (self as unknown as { postMessage(m: PortraitReply, move: Transferable[]): void }).postMessage.bind(self);
  try {
    const picture = portrait(spec, width);
    post({ id, picture }, [picture.data.buffer]);
  } catch {
    post({ id, picture: null }, []);
  }
};
