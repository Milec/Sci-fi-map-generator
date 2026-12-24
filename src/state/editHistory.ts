import type { GalaxyData } from '../types/galaxy';

/**
 * Undo and redo. Galaxy states are never changed in place, so keeping old ones costs little:
 * neighbouring steps share everything the edit did not touch.
 */

interface Step {
  galaxy: GalaxyData;
  /** What the edit that led away from this state was, e.g. "Paint territory" */
  label: string;
}

/** Whether a map holds anything beyond what its first settings give, and so is worth keeping. */
export const isOwnWork = (g: GalaxyData) => !!(g.edited || g.advances?.length || g.config.interventions?.length || g.party || g.hooks?.length || g.cast);

export interface EditHistory {
  past: Step[];
  present: GalaxyData;
  future: Step[];
  /** Merge key and time of the last edit, so typing a name or one brush stroke is a single step */
  lastKey: string | null;
  lastAt: number;
}

export type EditAction =
  | {
      type: 'edit';
      label: string;
      update: (g: GalaxyData) => GalaxyData;
      /** Edits with the same key in quick succession become one undo step */
      key?: string;
      at: number;
      /** Leaves a map that its settings can still recreate, as with a new style or more simulated years */
      cosmetic?: boolean;
    }
  /** Swaps in a whole galaxy (generated or opened). Undoable, and not counted as a hand edit */
  | { type: 'replace'; label: string; galaxy: GalaxyData }
  /** Fills in derived data without creating an undo step */
  | { type: 'patch'; update: (g: GalaxyData) => GalaxyData }
  | { type: 'undo' }
  | { type: 'redo' };

const MAX_STEPS = 60;
const MERGE_MS = 1500;

export const startHistory = (galaxy: GalaxyData): EditHistory => ({
  past: [],
  present: galaxy,
  future: [],
  lastKey: null,
  lastAt: 0,
});

export function editReducer(h: EditHistory, a: EditAction): EditHistory {
  switch (a.type) {
    case 'edit': {
      const next = a.update(h.present);
      if (next === h.present) return h;
      const present = next.edited || a.cosmetic ? next : { ...next, edited: true };
      if (a.key && a.key === h.lastKey && a.at - h.lastAt < MERGE_MS && h.past.length > 0) {
        return { ...h, present, future: [], lastAt: a.at };
      }
      return {
        past: [...h.past, { galaxy: h.present, label: a.label }].slice(-MAX_STEPS),
        present,
        future: [],
        lastKey: a.key ?? null,
        lastAt: a.at,
      };
    }
    case 'replace':
      return {
        past: [...h.past, { galaxy: h.present, label: a.label }].slice(-MAX_STEPS),
        present: a.galaxy,
        future: [],
        lastKey: null,
        lastAt: 0,
      };
    case 'patch':
      return { ...h, present: a.update(h.present) };
    case 'undo': {
      const step = h.past[h.past.length - 1];
      if (!step) return h;
      return {
        past: h.past.slice(0, -1),
        present: step.galaxy,
        future: [{ galaxy: h.present, label: step.label }, ...h.future],
        lastKey: null,
        lastAt: 0,
      };
    }
    case 'redo': {
      const step = h.future[0];
      if (!step) return h;
      return {
        past: [...h.past, { galaxy: h.present, label: step.label }],
        present: step.galaxy,
        future: h.future.slice(1),
        lastKey: null,
        lastAt: 0,
      };
    }
  }
}
