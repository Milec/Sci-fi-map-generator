import { useEffect, useState } from 'react';
import { App } from './App';
import { claimWorkingCopy, listMaps, loadMap, newMapId } from './state/mapStore';
import { generateGalaxy } from './sim/generator';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from './types/galaxy';

interface Start {
  galaxy: GalaxyData;
  workingId: string;
  notice?: string;
}

/** Decides what to show first: this tab's work, else the latest work in this browser, else a new galaxy. */
async function start(): Promise<Start> {
  try {
    const claim = await claimWorkingCopy();
    const latest = claim.resumed ? claim.id : (await listMaps()).find((m) => m.kind === 'auto')?.id;
    const galaxy = latest ? await loadMap(latest) : null;
    return { galaxy: galaxy ?? generateGalaxy(DEFAULT_GALAXY_CONFIG), workingId: claim.id };
  } catch {
    return {
      galaxy: generateGalaxy(DEFAULT_GALAXY_CONFIG),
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
