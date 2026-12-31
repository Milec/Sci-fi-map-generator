import React, { useEffect, useMemo, useRef, useState } from 'react';
import { compareIn, onlyIn, snapshotIn, type Tally } from '../sim/compare';
import { listMaps, loadMap, type MapEntry } from '../state/mapStore';
import type { GalaxyData } from '../types/galaxy';
import { formatPeople } from './format';
import { Dialog } from './Dialog';

const GRID = 150;

/** For each cell of a small grid, the star it is nearest to, or -1 for open space. */
function nearestStars(g: GalaxyData): Int16Array {
  const cells = new Int16Array(GRID * GRID).fill(-1);
  const size = (g.radius * 2.1) / GRID;
  const reach = Math.max(size * 2, (g.radius * 1.9) / Math.sqrt(g.systems.length)) ** 2;
  for (let i = 0; i < cells.length; i++) {
    const x = ((i % GRID) + 0.5 - GRID / 2) * size;
    const y = (Math.floor(i / GRID) + 0.5 - GRID / 2) * size;
    let best = reach;
    g.systems.forEach((s, k) => {
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < best) [best, cells[i]] = [d, k];
    });
  }
  return cells;
}

const MiniMap: React.FC<{ galaxy: GalaxyData; year: number; changed: Set<string>; onlyChanged: boolean; label: string }> = ({
  galaxy, year, changed, onlyChanged, label,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const cells = useMemo(() => nearestStars(galaxy), [galaxy]);
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    const owners = snapshotIn(galaxy, year)?.systemOwners ?? {};
    const color = new Map(galaxy.empires.map((e) => [e.id, e.color]));
    const px = canvas.width / GRID;
    c.fillStyle = '#060913';
    c.fillRect(0, 0, canvas.width, canvas.height);
    const ownerAt = (i: number) => {
      const s = galaxy.systems[cells[i]];
      return s && owners[s.id];
    };
    for (let i = 0; i < cells.length; i++) {
      const id = ownerAt(i);
      if (!id) continue;
      const [x, y] = [i % GRID, Math.floor(i / GRID)];
      const edge = (x < GRID - 1 && ownerAt(i + 1) !== id) || ownerAt(i + GRID) !== id || (x > 0 && ownerAt(i - 1) !== id) || ownerAt(i - GRID) !== id;
      const same = onlyChanged && !changed.has(galaxy.systems[cells[i]].id);
      c.globalAlpha = same ? 0.1 : edge ? 0.95 : 0.5;
      c.fillStyle = color.get(id) ?? '#94a3b8';
      c.fillRect(x * px, y * px, px, px);
    }
    c.globalAlpha = 0.9;
    c.fillStyle = '#eef4ff';
    const scale = canvas.width / (galaxy.radius * 2.1);
    for (const s of galaxy.systems) c.fillRect(s.x * scale + canvas.width / 2 - 1, s.y * scale + canvas.height / 2 - 1, 2, 2);
    c.globalAlpha = 1;
  }, [galaxy, year, cells, changed, onlyChanged]);
  return <canvas ref={ref} width={GRID * 4} height={GRID * 4} role="img" aria-label={label} />;
};

interface CompareDialogProps {
  galaxy: GalaxyData;
  /** The version this one was made from, if it is still at hand */
  original: GalaxyData | null;
  onOpen: (g: GalaxyData, label: string) => void;
  onClose: () => void;
}

const ROWS: { key: keyof Tally; label: string }[] = [
  { key: 'nations', label: 'Active nations' },
  { key: 'systems', label: 'Settled systems' },
  { key: 'people', label: 'Population' },
  { key: 'wars', label: 'Total wars' },
  { key: 'dead', label: 'Dead in finished wars' },
  { key: 'fallen', label: 'Extinct nations' },
  { key: 'ships', label: 'Great warships launched' },
  { key: 'companies', label: 'Companies in business' },
  { key: 'affairs', label: 'Plots exposed' },
];

export const CompareDialog: React.FC<CompareDialogProps> = ({ galaxy, original, onOpen, onClose }) => {
  const branch = galaxy.branch;
  const [entries, setEntries] = useState<MapEntry[]>([]);
  const [picked, setPicked] = useState(branch?.mapId ?? '');
  const [other, setOther] = useState<GalaxyData | null>(original);
  const [failed, setFailed] = useState(false);
  const [onlyChanged, setOnlyChanged] = useState(false);

  useEffect(() => {
    listMaps().then((all) => setEntries(all.filter((e) => e.kind === 'saved')), () => {});
  }, []);
  useEffect(() => {
    if (!picked) return;
    if (picked === branch?.mapId && original) return setOther(original);
    let live = true;
    setFailed(false);
    loadMap(picked).then(
      (g) => {
        if (!live) return;
        setOther(g);
        setFailed(!g);
      },
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, [picked, original, branch?.mapId]);

  const last = Math.min(galaxy.currentYear, other?.currentYear ?? galaxy.currentYear);
  const from = other && branch?.mapId === picked ? branch.year : 0;
  const [chosenYear, setYear] = useState<number | null>(null);
  const year = Math.min(chosenYear ?? last, last);
  const result = useMemo(() => (other ? compareIn(other, galaxy, year) : null), [other, galaxy, year]);
  const here = useMemo(() => (other ? onlyIn(galaxy, other, from, year) : []), [other, galaxy, from, year]);
  const there = useMemo(() => (other ? onlyIn(other, galaxy, from, year) : []), [other, galaxy, from, year]);
  const otherName = branch?.mapId === picked ? branch.name : entries.find((e) => e.id === picked)?.name ?? 'Other map';
  const show = (key: keyof Tally, n: number) => (key === 'people' || key === 'dead' ? formatPeople(n) : n.toLocaleString('en-US'));

  const events = (list: typeof here) =>
    list.length ? (
      <ul className="compare-events">
        {list.map((e) => (
          <li key={e.id} className={e.changed ? 'changed' : ''}>
            <span className="life-dim">Year {e.year}</span> {e.title}
          </li>
        ))}
      </ul>
    ) : (
      <p className="life-dim">No unique events.</p>
    );

  return (
    <Dialog title="Compare Timelines" className="dialog-compare" onClose={onClose}>
      <div className="dialog-body">
        <label className="style-row">
          <span>Compare with</span>
          <select className="input" value={picked} onChange={(e) => setPicked(e.target.value)}>
            {!picked && <option value="">Select a saved map…</option>}
            {branch && !entries.some((e) => e.id === branch.mapId) && <option value={branch.mapId}>{branch.name}</option>}
            {entries.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        {!picked && entries.length === 0 && <p className="life-dim">Save a map or branch history to compare two timelines side by side.</p>}
        {failed && <p className="text-warn">This map is no longer stored in browser storage.</p>}
        {picked && !other && !failed && <p className="life-dim">Loading…</p>}
        {other && result && (
          <>
            {branch?.mapId === picked && <p>Branch divergence: {branch.change} in Year {branch.year}.</p>}
            <div className="compare-year">
              <span className="year-readout">Yr {year}</span>
              <input
                type="range" className="range-slider" aria-label="Year to compare" min={from} max={last} step={25} value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
              <label className="toggle-row">
                <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
                <span>Highlight differences only</span>
              </label>
            </div>
            <div className="compare-maps">
              <figure>
                <figcaption>{otherName}</figcaption>
                <MiniMap galaxy={other} year={year} changed={result.changed} onlyChanged={onlyChanged} label={`${otherName} in Year ${year}`} />
              </figure>
              <figure>
                <figcaption>Current map</figcaption>
                <MiniMap galaxy={galaxy} year={year} changed={result.changed} onlyChanged={onlyChanged} label={`Current map in Year ${year}`} />
              </figure>
            </div>
            <p className="life-dim">
              {result.changed.size === 0
                ? `All systems have identical ownership in Year ${year}.`
                : `${result.changed.size} of ${galaxy.systems.length} systems differ in ownership in Year ${year}.`}
            </p>
            <table className="compare-table">
              <thead><tr><th /><th>{otherName}</th><th>Current map</th></tr></thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.key}><td>{r.label}</td><td>{show(r.key, result.a[r.key])}</td><td>{show(r.key, result.b[r.key])}</td></tr>
                ))}
              </tbody>
              {result.nations.length > 0 && (
                <tbody>
                  <tr><th colSpan={3} scope="rowgroup">Largest territory differences by nation</th></tr>
                  {result.nations.slice(0, 10).map((n) => (
                    <tr key={n.key}>
                      <td><i className="swatch" style={{ background: n.color }} /> {n.name}</td>
                      <td>{n.a || '–'}</td>
                      <td>{n.b || '–'} <span className={n.b > n.a ? 'up' : 'down'}>{n.b > n.a ? '+' : '−'}{Math.abs(n.b - n.a)}</span></td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            <div className="compare-maps">
              <section><div className="section-title">Only in {otherName}</div>{events(there)}</section>
              <section><div className="section-title">Only in current map</div>{events(here)}</section>
            </div>
            <button className="btn" onClick={() => onOpen(other, `Open ${otherName}`)}>Switch to {otherName}</button>
          </>
        )}
      </div>
    </Dialog>
  );
};
