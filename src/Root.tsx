import { useEffect, useState } from 'react';
import { App } from './App';
import { openShared, readShareHash } from './export/share';
import { claimWorkingCopy, listMaps, loadMap, newMapId, switchWorkingCopy } from './state/mapStore';
import { generateGalaxy } from './sim/generator';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from './types/galaxy';

interface Start {
  galaxy: GalaxyData;
  workingId: string;
  notice?: string;
}

/** Reads a share link from the address bar and clears it, so a reload returns to the user's own work. */
function takeShareLink() {
  const shared = readShareHash(window.location.hash);
  if (shared) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return shared;
}

/** Decides what to show first: a shared map, else this tab's work, else the latest work in this browser, else a new galaxy. */
async function start(): Promise<Start> {
  try {
    const claim = await claimWorkingCopy();
    const shared = takeShareLink();
    // Work already in this tab keeps its own copy, and the shared map gets a new one
    if (shared) return { ...openShared(shared), workingId: claim.resumed ? switchWorkingCopy() : claim.id };
    const latest = claim.resumed ? claim.id : (await listMaps()).find((m) => m.kind === 'auto')?.id;
    const galaxy = latest ? await loadMap(latest) : null;
    return { galaxy: galaxy ?? generateGalaxy(DEFAULT_GALAXY_CONFIG), workingId: claim.id };
  } catch {
    const shared = takeShareLink();
    return {
      galaxy: shared ? openShared(shared).galaxy : generateGalaxy(DEFAULT_GALAXY_CONFIG),
      workingId: newMapId(),
      notice: 'This browser is blocking storage, so maps are not saved automatically. Use Maps to download a copy.',
    };
  }
}

let starting: Promise<Start> | null = null;

export function Root() {
  const [ready, setReady] = useState<Start | null>(null);

  useEffect(() => {
    // Shared so that a repeated mount does not claim a second working copy
    starting ??= start();
    let live = true;
    void starting.then((s) => live && setReady(s));
    return () => {
      live = false;
    };
  }, []);

  if (!ready) return <div className="app-loading">Charting the galaxy…</div>;
  return <App initialGalaxy={ready.galaxy} initialWorkingId={ready.workingId} initialNotice={ready.notice} />;
}
