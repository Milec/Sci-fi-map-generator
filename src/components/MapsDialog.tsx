import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Download, FileCode2, GitBranch, Image as ImageIcon, Link2, Save, Trash2, Upload } from 'lucide-react';
import type { GalaxyData } from '../types/galaxy';
import { deleteMap, listMaps, loadMap, MAX_WORKING_COPIES, newMapId, saveMap, type MapEntry } from '../state/mapStore';
import { shareHash } from '../export/share';
import type { SaveStatus } from '../state/useAutosave';
import { Dialog } from './Dialog';

interface MapsDialogProps {
  galaxy: GalaxyData;
  saveStatus: SaveStatus;
  workingId: string;
  isPlayerView: boolean;
  /** Set while the map shows one region, which is then what the pictures show */
  regionName?: string;
  onPlayerView: () => void;
  onTables: () => void;
  onGameMaster: () => void;
  onTour: () => void;
  onExportPlayerCopy: () => void;
  onOpen: (galaxy: GalaxyData, label: string) => void;
  onCompare: () => void;
  onOpenFile: () => void;
  onBook: () => void;
  onExportPNG: () => void;
  onExportSVG: () => void;
  onExportJSON: () => void;
  onClose: () => void;
}

const STATUS: Record<SaveStatus, string> = {
  saved: 'All changes autosaved locally.',
  pending: 'Saving…',
  failed: 'Autosave failed. Export a map file to keep your changes.',
};

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const MapsDialog: React.FC<MapsDialogProps> = (props) => {
  const { galaxy, isPlayerView, saveStatus, workingId, onOpen, onClose } = props;
  const [entries, setEntries] = useState<MapEntry[]>([]);
  const [name, setName] = useState(galaxy.name);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const [link, setLink] = useState<string | null>(null);
  const hash = shareHash(galaxy);
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${hash}`;
    setLink(url);
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link copied.');
    } catch {
      setMessage('Copy the link below.');
    }
  };

  const refresh = useCallback(async () => {
    try {
      setEntries(await listMaps());
    } catch {
      setMessage('Saved maps unavailable: browser storage is blocked.');
    }
  }, []);
  useEffect(() => void refresh(), [refresh, saveStatus]);

  const attempt = async (work: () => Promise<void>, failure: string) => {
    try {
      await work();
      await refresh();
    } catch {
      setMessage(failure);
    }
  };

  const saved = entries.filter((e) => e.kind === 'saved');
  const recent = entries.filter((e) => e.kind === 'auto' && e.id !== workingId);
  const sameName = saved.find((e) => e.name === name.trim());

  const save = () =>
    attempt(async () => {
      const title = name.trim() || galaxy.name;
      await saveMap(sameName?.id ?? newMapId(), 'saved', title, galaxy);
      setMessage(`Saved “${title}”.`);
    }, 'Could not save map. Browser storage may be full.');

  const row = (e: MapEntry) => (
    <li key={e.id} className="map-row">
      <div>
        <strong>{e.name}</strong>
        <div className="life-dim">
          {when(e.savedAt)} · Year {e.year} · {e.systems} systems{e.edited ? ' · edited' : ''}
        </div>
      </div>
      <button
        className="btn btn-sm"
        onClick={() =>
          attempt(async () => {
            const g = await loadMap(e.id);
            if (!g) throw new Error('missing');
            onOpen(g, `Open ${e.name}`);
          }, `“${e.name}” could not be opened.`)
        }
      >
        Open
      </button>
      <button
        className={`btn btn-sm ${confirming === e.id ? 'btn-danger' : ''}`}
        aria-label={`Delete ${e.name}`}
        onBlur={() => setConfirming(null)}
        onClick={() => {
          if (confirming !== e.id) return setConfirming(e.id);
          setConfirming(null);
          void attempt(() => deleteMap(e.id), `“${e.name}” could not be deleted.`);
        }}
      >
        {confirming === e.id ? 'Confirm delete' : <Trash2 size={12} />}
      </button>
    </li>
  );

  return (
    <Dialog title="Maps" className="dialog-narrow" onClose={onClose}>
      <div className="dialog-body">
        <p className={saveStatus === 'failed' ? 'text-warn' : 'life-dim'}>{STATUS[saveStatus]}</p>
        {message && <p role="status">{message}</p>}

        <section className="section-card mobile-only">
          <div className="section-title">Tools</div>
          <div className="button-grid">
            <button className="btn" onClick={props.onTables}>Tables</button>
            <button className="btn" onClick={props.onGameMaster}>Game Master</button>
            <button className="btn" onClick={props.onTour}>Show Tour</button>
            <button className="btn" onClick={props.onPlayerView}>{isPlayerView ? 'Exit Player View' : 'Player View'}</button>
          </div>
        </section>

        <section className="section-card">
          <div className="section-title">Save Named Copy</div>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <input className="input" aria-label="Map name" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-primary" type="submit">
              <Save size={13} /> {sameName ? 'Replace' : 'Save'}
            </button>
          </form>
        </section>

        <section className="section-card">
          <div className="section-title">Saved Maps</div>
          {saved.length ? <ul className="map-list">{saved.map(row)}</ul> : <p className="life-dim">No saved maps.</p>}
          <button className="btn" onClick={props.onCompare}><GitBranch size={13} /> Compare with another map</button>
        </section>

        {recent.length > 0 && (
          <section className="section-card">
            <div className="section-title">Autosaved Sessions</div>
            <p className="life-dim">
              Recent unsaved sessions. Up to {MAX_WORKING_COPIES} are kept automatically; save any map you want to keep.
            </p>
            <ul className="map-list">{recent.map(row)}</ul>
          </section>
        )}

        <section className="section-card">
          <div className="section-title">Share</div>
          {hash ? (
            <>
              <p className="life-dim">Anyone with this link can open this exact galaxy (if their browser generates the same seed).</p>
              <button className="btn" onClick={() => void share()}>
                <Link2 size={13} /> Copy link
              </button>
              {link && <input className="input" aria-label="Share link" readOnly value={link} onFocus={(e) => e.target.select()} />}
            </>
          ) : (
            <p className="life-dim">This map has manual edits and cannot be shared via seed link. Export a map file instead.</p>
          )}
          <div className="button-grid">
            <button className="btn" onClick={props.onExportJSON}>
              <Download size={13} /> Full Map (.json)
            </button>
            <button className="btn" onClick={props.onExportPlayerCopy}>
              <Download size={13} /> Player Copy (.json)
            </button>
          </div>
          <p className="life-dim">
            Player copies strip secret systems and markers, GM system/world notes, adventures, NPC secrets, and the party journal (the party route is kept). Public markers and nation/region descriptions remain visible.
          </p>
        </section>

        <section className="section-card">
          <div className="section-title">Files</div>
          <div className="button-grid">
            <button className="btn" onClick={props.onBook}>
              <BookOpen size={13} /> Make a Book
            </button>
            <button className="btn" onClick={props.onOpenFile}>
              <Upload size={13} /> Import Map (.json)
            </button>
            <button className="btn" onClick={props.onExportPNG}>
              <ImageIcon size={13} /> Export PNG{isPlayerView ? ' (Player)' : ''}
            </button>
            <button className="btn" onClick={props.onExportSVG}>
              <FileCode2 size={13} /> Export SVG — {props.regionName ?? 'Full Map'}{isPlayerView ? ' (Player)' : ''}
            </button>
          </div>
        </section>
      </div>
    </Dialog>
  );
};
