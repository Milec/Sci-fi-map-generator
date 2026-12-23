import { patchFor, type SimJob, type SimPatch } from './simJobs';

export type SimReply = { id: number } & (
  | { type: 'progress'; done: number; text: string }
  | { type: 'finished'; patch: SimPatch }
  | { type: 'failed'; message: string }
);

const reply = (r: SimReply) => (self as unknown as { postMessage(m: SimReply): void }).postMessage(r);

self.onmessage = (e: MessageEvent<{ id: number; job: SimJob }>) => {
  const { id, job } = e.data;
  try {
    reply({ id, type: 'finished', patch: patchFor(job, (done, text) => reply({ id, type: 'progress', done, text })) });
  } catch (err) {
    reply({ id, type: 'failed', message: (err as Error).message });
  }
};
