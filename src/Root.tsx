import { useEffect, useState } from 'react';
import { App } from './App';
import { ProgressCard, type Work } from './components/BusyVeil';
import { finishShared, readShareHash, type SharedMap } from './export/share';
import { CrashCard } from './components/CrashScreen';
import { claimWorkingCopy, listMaps, loadMap, newMapId, switchWorkingCopy, takeFreshStart } from './state/mapStore';
import { runSim } from './state/simClient';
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

type Report = (done: number, text: string) => void;
const newGalaxy = (report: Report) => runSim({ kind: 'generate', config: DEFAULT_GALAXY_CONFIG }, report);
const sharedGalaxy = async (shared: SharedMap, report: Report) =>
  finishShared(shared, await runSim({ kind: 'generate', config: shared.config, advances: shared.advances }, report));

/** Decides what to show first: a shared map, else this tab's work, else the latest work in this browser, else a new galaxy. */
async function start(report: Report): Promise<Start> {
  let shared: SharedMap | null = null;
  try {
    if (takeFreshStart()) return { galaxy: await newGalaxy(report), workingId: switchWorkingCopy() };
    const claim = await claimWorkingCopy();
    shared = takeShareLink();
    // Work already in this tab keeps its own copy, and the shared map gets a new one
    if (shared) return { ...(await sharedGalaxy(shared, report)), workingId: claim.resumed ? switchWorkingCopy() : claim.id };
    const latest = claim.resumed ? claim.id : (await listMaps()).find((m) => m.kind === 'auto')?.id;
    const galaxy = latest ? await loadMap(latest) : null;
    return { galaxy: galaxy ?? (await newGalaxy(report)), workingId: claim.id };
  } catch {
    shared ??= takeShareLink();
    return {
      galaxy: shared ? (await sharedGalaxy(shared, report)).galaxy : await newGalaxy(report),
      workingId: newMapId(),
      notice: 'This browser is blocking storage, so maps are not saved automatically. Use Maps to download a copy.',
    };
  }
}

let starting: Promise<Start> | null = null;
let onReport: Report = () => {};

export function Root() {
  const [ready, setReady] = useState<Start | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const [work, setWork] = useState<Work | null>(null);

  useEffect(() => {
    // Shared so that a repeated mount does not claim a second working copy
    onReport = (done, text) => setWork({ title: 'Charting the galaxy…', done, text });
    starting ??= start((done, text) => onReport(done, text));
    let live = true;
    starting.then((s) => live && setReady(s)).catch((e: unknown) => live && setFailure(e instanceof Error ? e : new Error(String(e))));
    return () => {
      live = false;
    };
  }, []);

  if (failure) return <CrashCard error={failure} />;
  if (!ready) return <div className="app-loading">{work ? <ProgressCard work={work} /> : 'Charting the galaxy…'}</div>;
  return <App initialGalaxy={ready.galaxy} initialWorkingId={ready.workingId} initialNotice={ready.notice} />;
}
