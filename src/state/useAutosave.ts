import { useEffect, useRef, useState } from 'react';
import type { GalaxyData } from '../types/galaxy';
import { saveMap } from './mapStore';

export type SaveStatus = 'saved' | 'pending' | 'failed';

const QUIET_MS = 1200;
/** Longest an edit can stay unsaved while changes keep coming, as in a running simulation */
const MAX_WAIT_MS = 12000;

/** Writes the galaxy to this tab's working copy shortly after each change. */
export function useAutosave(galaxy: GalaxyData, workingId: string): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('saved');
  const stored = useRef(galaxy);
  const dirtySince = useRef(0);
  const latest = useRef({ galaxy, workingId });
  latest.current = { galaxy, workingId };

  const save = useRef(async () => {
    const { galaxy: g, workingId: id } = latest.current;
    if (g === stored.current) return;
    try {
      await saveMap(id, 'auto', g.name, g);
      stored.current = g;
      dirtySince.current = 0;
      if (latest.current.galaxy === g) setStatus('saved');
    } catch {
      setStatus('failed');
    }
  });

  useEffect(() => {
    if (galaxy === stored.current) return;
    setStatus('pending');
    const now = Date.now();
    if (!dirtySince.current) dirtySince.current = now;
    const wait = Math.max(0, Math.min(QUIET_MS, dirtySince.current + MAX_WAIT_MS - now));
    const timer = window.setTimeout(() => void save.current(), wait);
    return () => window.clearTimeout(timer);
  }, [galaxy, workingId]);

  // Closing or switching away from the tab saves at once
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') void save.current();
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  return status;
}
