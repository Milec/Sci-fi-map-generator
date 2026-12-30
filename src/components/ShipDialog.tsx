import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brush, Check, Eraser, Undo2, Upload } from 'lucide-react';
import { FINE, MOST } from '../battle/own';
import { guessBow, touchUp, traceShip, trim, type By, type Dab } from '../battle/ownPlan';
import { onGrid, openShipFile, shipFrom, type Draft, type Grid } from '../state/shipPicture';
import type { PartyShip } from '../types/galaxy';
import { Dialog } from './Dialog';
import { count } from './format';

const BOWS: [PartyShip['bow'], string][] = [[0, 'Top'], [1, 'Right'], [2, 'Bottom'], [3, 'Left']];
const PATH: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Opens the map of a ship. Browsers do not know the endings of tabletop files, so any file can be picked and is checked afterward. */
export const ShipFile: React.FC<{ children: React.ReactNode; className?: string; onOpen: (d: Draft) => void; onError: (text: string) => void }> = ({ children, className = 'btn btn-sm', onOpen, onError }) => {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  return (
    <>
      <button className={className} disabled={busy} onClick={() => input.current?.click()}><Upload size={12} /> {busy ? 'Opening' : children}</button>
      <input
        ref={input} type="file" hidden aria-label="Ship map file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          onError('');
          openShipFile(file).then(onOpen, (x) => onError(x instanceof Error ? x.message : 'This file could not be opened.')).finally(() => setBusy(false));
        }}
      />
    </>
  );
};

interface Props { draft: Draft; name?: string; onSave: (ship: PartyShip) => void; onClose: () => void }

/** Asks what in an uploaded map is the ship: its grid, its outline, and where its bow is. */
export const ShipDialog: React.FC<Props> = ({ draft, name: known, onSave, onClose }) => {
  const { vtt, clear } = draft;
  const [name, setName] = useState(known || draft.name);
  const [grid, setGrid] = useState<Grid>({ columns: draft.columns, right: 0, down: 0 });
  const [by, setBy] = useState<By>('picture');
  const [match, setMatch] = useState(7);
  const [bow, setBow] = useState<PartyShip['bow'] | null>(null);
  /** What was painted in or out by hand, one stroke after another */
  const [strokes, setStrokes] = useState<Dab[][]>([]);
  const [brush, setBrush] = useState<'add' | 'cut' | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState('');
  const settled = useDeferredValue(grid);
  // Finding the outline takes a moment, so it waits until the slider rests
  const [near, setNear] = useState(match);
  useEffect(() => { const t = setTimeout(() => setNear(match), 180); return () => clearTimeout(t); }, [match]);
  const laid = useMemo(() => onGrid(draft, settled), [draft, settled]);
  const traced = useMemo(() => {
    // The walls of a file were measured from its own corner, before the grid was moved
    const x = settled.right ? 1 - settled.right : 0, y = settled.down ? 1 - settled.down : 0, walls = (vtt?.walls ?? []).map((w) => ({ ...w, line: [w.line[0] + x, w.line[1] + y, w.line[2] + x, w.line[3] + y] as typeof w.line }));
    return traceShip(laid.picture, laid.w, laid.h, by, clear ? 0 : near / 100, walls);
  }, [laid, by, clear, near, vtt, settled]);
  const part = useMemo(() => trim(touchUp(traced, laid.w, laid.h, strokes.flat()), laid.w, laid.h), [traced, laid, strokes]);
  const front = bow ?? (part ? guessBow(part) : 3), long = Math.max(laid.w, laid.h);

  const view = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = view.current!, { w, h, unit, canvas } = laid, ctx = c.getContext('2d')!;
    [c.width, c.height] = [canvas.width, canvas.height];
    ctx.drawImage(canvas, 0, 0);
    // What is not the ship is dimmed
    const veil = document.createElement('canvas'), pen = ((veil.width = w * FINE), (veil.height = h * FINE), veil.getContext('2d')!), tint = pen.createImageData(veil.width, veil.height), on = (x: number, y: number) => !!part && x >= part.x * FINE && y >= part.y * FINE && x < (part.x + part.w) * FINE && y < (part.y + part.h) * FINE && part.outline[(y - part.y * FINE) * part.w * FINE + x - part.x * FINE] > 0;
    for (let y = 0; y < veil.height; y++) for (let x = 0; x < veil.width; x++) {
      const i = (y * veil.width + x) * 4, ship = on(x, y), rim = ship && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1));
      tint.data.set(rim ? [76, 201, 240, 255] : ship ? [0, 0, 0, 0] : [40, 6, 20, 190], i);
    }
    pen.putImageData(tint, 0, 0);
    ctx.drawImage(veil, 0, 0, c.width, c.height);
    ctx.lineWidth = Math.max(1, unit * 0.04);
    ctx.strokeStyle = 'rgba(255,255,255,.3)';
    ctx.beginPath();
    for (let x = 0; x <= w; x++) { ctx.moveTo(x * unit, 0); ctx.lineTo(x * unit, c.height); }
    for (let y = 0; y <= h; y++) { ctx.moveTo(0, y * unit); ctx.lineTo(c.width, y * unit); }
    ctx.stroke();
    if (part) {
      // An arrow over the bow
      const [dx, dy] = PATH[front], cx = part.x + part.w / 2, cy = part.y + part.h / 2, reach = (front % 2 ? part.w : part.h) / 2, size = Math.max(1.1, long * 0.035), tip = [cx + dx * (reach - 0.4), cy + dy * (reach - 0.4)], back = [tip[0] - dx * size * 1.7, tip[1] - dy * size * 1.7];
      ctx.beginPath();
      ctx.moveTo(tip[0] * unit, tip[1] * unit);
      ctx.lineTo((back[0] - dy * size) * unit, (back[1] + dx * size) * unit);
      ctx.lineTo((back[0] + dy * size) * unit, (back[1] - dx * size) * unit);
      ctx.closePath();
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.strokeStyle = '#060913';
      ctx.stroke();
    }
  }, [laid, part, front, long]);

  const last = useRef<{ x: number; y: number } | null>(null);
  const paint = (e: React.PointerEvent<HTMLCanvasElement>, start: boolean) => {
    if (!brush || (!start && !last.current)) return;
    const box = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * laid.w, y = ((e.clientY - box.top) / box.height) * laid.h, r = Math.max(0.6, long * 0.022), from = start ? { x, y } : last.current!;
    if (start) e.currentTarget.setPointerCapture(e.pointerId);
    const n = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (r * 0.6))), dabs = Array.from({ length: n }, (_, i): Dab => ({ x: from.x + ((x - from.x) * (i + 1)) / n, y: from.y + ((y - from.y) * (i + 1)) / n, r, add: brush === 'add' }));
    last.current = { x, y };
    setStrokes((all) => (start ? [...all, dabs] : [...all.slice(0, -1), [...(all[all.length - 1] ?? []), ...dabs]]));
  };
  const lift = () => { last.current = null; };

  const save = async () => {
    if (!part) return;
    setSaving(true);
    setFailed('');
    try { onSave(await shipFrom(draft, settled, part, name, front)); } catch { setFailed('This device could not save the picture.'); setSaving(false); }
  };
  const shift = (key: 'right' | 'down', label: string) => (
    <label><span>{label}</span><input type="range" min={0} max={0.95} step={0.05} value={grid[key]} onChange={(e) => { setGrid({ ...grid, [key]: Number(e.target.value) }); setStrokes([]); }} /></label>
  );
  return createPortal(
    <Dialog title="Ship Map" className="dialog-plan dialog-ship" onClose={onClose}>
      <div className="plan-layout">
        <div className="plan-view ship-view"><canvas ref={view} style={brush ? { cursor: 'crosshair', touchAction: 'none' } : undefined} onPointerDown={(e) => paint(e, true)} onPointerMove={(e) => paint(e, false)} onPointerUp={lift} onPointerCancel={lift} role="img" aria-label="Uploaded map, with everything that is not the ship dimmed" /></div>
        <div className="plan-key">
          <div className="battle-choice">
            <label><span>Name</span><input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
            <label><span>Bow</span><select className="input" value={front} onChange={(e) => setBow(Number(e.target.value) as PartyShip['bow'])}>{BOWS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
          </div>
          <p className="life-dim">The arrow should point the way the ship flies.</p>
          <div className="section-title"><span>Grid</span></div>
          {vtt ? <p className="life-dim">{laid.w} × {laid.h} squares, as the file says.</p> : (
            <>
              <div className="battle-choice">
                <label><span>Squares across</span><input className="input" type="number" min={4} max={120} step={1} value={grid.columns} onChange={(e) => { const n = Number(e.target.value); if (n >= 4 && n <= 120) { setGrid({ ...grid, columns: n }); setStrokes([]); } }} /></label>
                {shift('right', 'Move right')}
                {shift('down', 'Move down')}
              </div>
              <p className="life-dim">Set this until the lines meet the squares of your map.</p>
            </>
          )}
          <div className="section-title"><span>Outline</span></div>
          <div className="battle-choice">
            <label><span>Follow</span>
              <select className="input" value={by} onChange={(e) => setBy(e.target.value as By)}>
                <option value="picture">The picture</option>
                {!!vtt?.walls.length && <option value="walls">The outer walls</option>}
                <option value="all">Everything</option>
              </select>
            </label>
            {by === 'picture' && !clear && <label><span>Background</span><input type="range" min={1} max={40} value={match} aria-valuetext={`${match} of 40`} onChange={(e) => setMatch(Number(e.target.value))} /></label>}
          </div>
          <p className="life-dim">{by === 'picture' && !clear ? 'Dimmed parts are left out, engine flames included. If background is left around the ship, move Background right. If parts of the ship are dimmed, move it left.' : by === 'picture' ? 'Dimmed parts are left out, engine flames included.' : 'Dimmed parts are left out.'}</p>
          <div className="hook-tools">
            <button className={`btn btn-sm ${brush === 'cut' ? 'btn-active' : ''}`} aria-pressed={brush === 'cut'} onClick={() => setBrush(brush === 'cut' ? null : 'cut')}><Eraser size={12} /> Paint Out</button>
            <button className={`btn btn-sm ${brush === 'add' ? 'btn-active' : ''}`} aria-pressed={brush === 'add'} onClick={() => setBrush(brush === 'add' ? null : 'add')}><Brush size={12} /> Paint In</button>
            {strokes.length > 0 && <button className="btn btn-sm" onClick={() => setStrokes(strokes.slice(0, -1))}><Undo2 size={12} /> Undo</button>}
          </div>
          <p className="life-dim">{brush ? `Draw on the picture to ${brush === 'cut' ? 'leave parts out' : 'add parts to the ship'}.` : 'Use these to correct the outline by hand.'}</p>
          {!part && <p className="text-warn" role="alert">No ship was found at these settings. It can be up to {MOST.long} squares long and {MOST.wide} wide.</p>}
          {part && <p role="status">{part.w} × {part.h} squares{vtt ? `, with ${count(vtt.walls.filter((w) => w.kind !== 'door').length, 'wall')}, ${count(vtt.walls.filter((w) => w.kind === 'door').length, 'door')}, and ${count(vtt.lights.length, 'light')}` : ''}.</p>}
          {!vtt && part && <p className="life-dim">A picture has no walls in it, so only the hull will block movement in Foundry. A Universal VTT file keeps the walls, doors, and lights inside.</p>}
          {failed && <p className="text-warn" role="alert">{failed}</p>}
          <button className="btn btn-primary" disabled={!part || saving || grid !== settled || match !== near} onClick={save}><Check size={13} /> {saving ? 'Saving' : 'Save Ship'}</button>
        </div>
      </div>
    </Dialog>,
    document.body,
  );
};
