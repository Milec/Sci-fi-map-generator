import type { GalaxyData } from '../types/galaxy';
import { isOwnWork } from './editHistory';

/** Maps kept in this browser. Nothing here leaves the device. */

export interface MapEntry {
  id: string;
  /** "auto" entries are working copies written while editing; "saved" ones were named by the user */
  kind: 'auto' | 'saved';
  name: string;
  savedAt: number;
  year: number;
  systems: number;
  edited: boolean;
}

/** Working copies kept for recovery */
export const MAX_WORKING_COPIES = 6;

/** Entries to delete so that only the newest working copies remain. Named maps are never pruned. */
export function staleWorkingCopies(entries: MapEntry[], keep: string): string[] {
  return entries
    .filter((e) => e.kind === 'auto' && e.id !== keep)
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(MAX_WORKING_COPIES - 1)
    .map((e) => e.id);
}

let opening: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('aether-maps', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('galaxies');
      req.result.createObjectStore('entries', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      // Lets another tab upgrade or clear the database
      req.result.onversionchange = () => {
        req.result.close();
        opening = null;
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    opening = null;
    throw err;
  });
  return opening;
}

const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Storage is full'));
  });

export async function listMaps(): Promise<MapEntry[]> {
  const db = await openDb();
  const all = (await result(db.transaction('entries').objectStore('entries').getAll())) as MapEntry[];
  return all.sort((a, b) => b.savedAt - a.savedAt);
}

export async function saveMap(id: string, kind: MapEntry['kind'], name: string, galaxy: GalaxyData): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['galaxies', 'entries'], 'readwrite');
  const entry: MapEntry = {
    id,
    kind,
    name,
    savedAt: Date.now(),
    year: galaxy.currentYear,
    systems: galaxy.systems.length,
    edited: isOwnWork(galaxy),
  };
  // The formation replay is large and can be recomputed from the settings
  tx.objectStore('galaxies').put({ ...galaxy, formationFrames: [] }, id);
  const entries = tx.objectStore('entries');
  entries.put(entry);
  if (kind === 'auto') {
    const all = (await result(entries.getAll())) as MapEntry[];
    for (const old of staleWorkingCopies(all, id)) {
      entries.delete(old);
      tx.objectStore('galaxies').delete(old);
    }
  }
  await finished(tx);
}

export async function loadMap(id: string): Promise<GalaxyData | null> {
  const db = await openDb();
  return (await result(db.transaction('galaxies').objectStore('galaxies').get(id))) ?? null;
}

export async function deleteMap(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['galaxies', 'entries'], 'readwrite');
  tx.objectStore('galaxies').delete(id);
  tx.objectStore('entries').delete(id);
  await finished(tx);
}

export const newMapId = () => `map-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const TAB_KEY = 'aether-working-copy';

/**
 * The working copy this tab writes to. A reload keeps it; a duplicated tab, which inherits the
 * same id, gets a new one so that two tabs never overwrite each other.
 */
export async function claimWorkingCopy(): Promise<{ id: string; resumed: boolean }> {
  const held = sessionStorage.getItem(TAB_KEY);
  if (held && (await holdLock(held))) return { id: held, resumed: true };
  const id = newMapId();
  await holdLock(id);
  sessionStorage.setItem(TAB_KEY, id);
  return { id, resumed: false };
}

const FRESH_KEY = 'aether-start-fresh';

/** Reloads into a new galaxy and a new working copy, for when the saved one cannot be shown. */
export function startFresh() {
  try {
    sessionStorage.setItem(FRESH_KEY, '1');
  } catch {
    // Without storage there is no saved map to avoid
  }
  window.location.reload();
}

export function takeFreshStart(): boolean {
  const fresh = sessionStorage.getItem(FRESH_KEY) === '1';
  sessionStorage.removeItem(FRESH_KEY);
  return fresh;
}

export function switchWorkingCopy(): string {
  const id = newMapId();
  void holdLock(id);
  sessionStorage.setItem(TAB_KEY, id);
  return id;
}

const locks = new Set<string>();

function holdLock(id: string): Promise<boolean> {
  if (locks.has(id) || !navigator.locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    navigator.locks
      .request(`aether:${id}`, { ifAvailable: true }, (lock) => {
        resolve(!!lock);
        if (!lock) return undefined;
        locks.add(id);
        // Held until the tab closes
        return new Promise<void>(() => {});
      })
      .catch(() => resolve(true));
  });
}
