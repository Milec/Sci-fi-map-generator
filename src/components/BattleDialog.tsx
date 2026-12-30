import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Download, Grid3x3, Hash, Printer, RefreshCw } from 'lucide-react';
import { sceneFor, type BattleMap, type Drawing } from '../battle/maps';
import { planOf } from '../battle/own';
import { DAMAGES, type Damage } from '../battle/ownCrash';
import type { Scene } from '../battle/scene';
import type { Time } from '../battle/setting';
import { STATES, type State } from '../battle/stage';
import type { Group } from '../battle/subjects';
import { FOUNDRY_FOLDER, foundryHelp, foundryScene, universalVTT, type Measure } from '../battle/tabletop';
import { downloadBlob } from '../export/exporters';
import { zip } from '../export/zip';
import { paintMap, type PaintedTile } from '../state/battlePainter';
import { offerShip } from '../state/shipPicture';
import { Dialog } from './Dialog';
import { count } from './format';
import { fileName } from './PlanDialog';

const TIMES: [Time, string][] = [['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']];
const FORMATS = [['png', 'PNG image'], ['jpg', 'JPEG image (smaller)'], ['foundry', 'Foundry VTT scene'], ['vtt', 'Universal VTT'], ['print', 'Print, 1 inch per square']] as const;
type Format = (typeof FORMATS)[number][0];
const MEASURES: Measure[] = [{ distance: 5, units: 'ft' }, { distance: 1.5, units: 'm' }, { distance: 1, units: 'm' }, { distance: 2, units: 'm' }];
/** Squares on one printed sheet, with room for the margins of both Letter and A4 */
const SHEET = { w: 10, h: 7 };

const put = (ctx: CanvasRenderingContext2D, t: PaintedTile) => ctx.putImageData(new ImageData(t.data as Uint8ClampedArray<ArrayBuffer>, t.width, t.height), t.x, t.y);

function ruled(ctx: CanvasRenderingContext2D, w: number, h: number, px: number) {
  for (const [color, wide] of [['rgba(0,0,0,.34)', 0.035], ['rgba(255,255,255,.16)', 0.014]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, px * wide);
    ctx.beginPath();
    for (let x = 0; x <= w; x++) { ctx.moveTo(x * px, 0); ctx.lineTo(x * px, h * px); }
    for (let y = 0; y <= h; y++) { ctx.moveTo(0, y * px); ctx.lineTo(w * px, y * px); }
    ctx.stroke();
  }
}

/** Pixels that every phone can hold in one picture */
const SAFE = 16_700_000;
/** Makes room for a picture, unless the device cannot: a canvas beyond its limit stays blank without a word. */
function roomFor(big: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  [big.width, big.height] = [w, h];
  const ctx = big.getContext('2d');
  ctx?.fillRect(w - 1, h - 1, 1, 1);
  return ctx?.getImageData(w - 1, h - 1, 1, 1).data[3] ? ctx : null;
}

const blobOf = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Too large'))), type, 0.9));
const base64 = (b: Blob) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1]); r.onerror = () => reject(r.error); r.readAsDataURL(b); });

/** Cuts a picture into sheets at one inch per square and hands them to the printer. */
function printSheets(url: string, s: Scene, title: string) {
  const frame = document.createElement('iframe'), pages: string[] = [], safe = title.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  for (let y = 0; y < s.h; y += SHEET.h) for (let x = 0; x < s.w; x += SHEET.w) pages.push(`<section><div style="width:${Math.min(SHEET.w, s.w - x)}in;height:${Math.min(SHEET.h, s.h - y)}in"><img src="${url}" style="width:${s.w}in;height:${s.h}in;left:-${x}in;top:-${y}in"></div><p>${safe}, row ${y / SHEET.h + 1}, sheet ${x / SHEET.w + 1}</p></section>`);
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = `<!doctype html><title>${safe}</title><style>@page{size:landscape;margin:.35in}*{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}section{break-after:page}section:last-child{break-after:auto}div{position:relative;overflow:hidden}img{position:absolute;max-width:none}p{font:9px sans-serif;padding-top:3px;color:#555}</style>${pages.join('')}`;
  frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 120_000); };
  document.body.appendChild(frame);
}

interface BattleDialogProps {
  groups: Group[];
  /** The map to open with, if not the first */
  start?: string;
  onClose: () => void;
}

/** A battle map in full detail, to look around in, change, print, and take to a virtual tabletop. */
export const BattleDialog: React.FC<BattleDialogProps> = ({ groups, start, onClose }) => {
  const all = useMemo(() => groups.flatMap((g) => g.maps), [groups]);
  const [id, setId] = useState(start ?? all[0]?.id);
  const found: BattleMap = all.find((m) => m.id === id) ?? all[0];
  /** Whose ship lies at a crash site, and in what condition, where somebody has said so */
  const [whose, setWhose] = useState<Record<string, boolean>>({});
  const [damage, setDamage] = useState<Damage>('heavy');
  const own = found.ship && (whose[found.id] ?? found.ship.first) ? found.ship : null;
  const chosen = useMemo((): BattleMap => {
    if (!own || found.make.kind !== 'crash') return found;
    offerShip(own.of);
    return { ...found, set: { ...found.set, title: own.title, about: own.about }, make: { ...found.make, own: planOf(own.of), damage } };
  }, [found, own, damage]);
  const [asked, setTime] = useState<Time | null>(null), time = asked ?? chosen.set.time;
  const [states, setStates] = useState<Record<string, State>>({});
  const [rolls, setRolls] = useState<Record<string, number>>({});
  const [grid, setGrid] = useState(true);
  const [pins, setPins] = useState(true);
  const [picked, setPicked] = useState<number | null>(null);
  const [share, setShare] = useState(0);
  const [failed, setFailed] = useState('');
  const [notice, setNotice] = useState('');
  const [format, setFormat] = useState<Format>('png');
  const [px, setPx] = useState(100);
  /** Whether the tabletop lights the map itself, instead of the light being part of the picture */
  const [live, setLive] = useState(true);
  const [measure, setMeasure] = useState(0);
  const [saving, setSaving] = useState<number | null>(null);
  const state = states[chosen.id] ?? chosen.state ?? 'quiet', roll = rolls[chosen.id] ?? 0;
  const drawing = useMemo((): Drawing => ({ set: { ...chosen.set, seed: roll ? `${chosen.set.seed}~${roll}` : chosen.set.seed, time }, make: chosen.make, others: chosen.others, state }), [chosen, time, state, roll]);
  const scene = useMemo(() => sceneFor(drawing), [drawing]);

  // ---- looking around
  const frame = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  useLayoutEffect(() => {
    const el = frame.current!, see = () => setSize({ w: el.clientWidth, h: el.clientHeight }), watch = new ResizeObserver(see);
    see();
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const fit = Math.max(1, Math.min(size.w / scene.w, size.h / scene.h)), most = Math.max(4, 130 / fit), unit = fit * view.zoom;
  const hold = (v: { x: number; y: number; zoom: number }) => {
    const zoom = Math.max(1, Math.min(most, v.zoom)), u = fit * zoom, keep = (at: number, room: number, len: number) => (len * u <= room ? (room - len * u) / 2 : Math.max(room - len * u, Math.min(0, at)));
    return { zoom, x: keep(v.x, size.w, scene.w), y: keep(v.y, size.h, scene.h) };
  };
  const at = hold(view);
  const zoomAt = (by: number, p = { x: size.w / 2, y: size.h / 2 }) => setView((v0) => { const v = hold(v0), zoom = Math.max(1, Math.min(most, v.zoom * by)), k = zoom / v.zoom; return hold({ zoom, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k }); });
  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;
  const local = (e: { clientX: number; clientY: number }) => { const b = frame.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  useEffect(() => {
    const el = frame.current!, onWheel = (e: WheelEvent) => { e.preventDefault(); zoomRef.current(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.002), local(e)); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const move = (e: React.PointerEvent) => {
    const was = pointers.current.get(e.pointerId);
    if (!was) return;
    const now = local(e), other = [...pointers.current].find(([k]) => k !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, now);
    if (other) { const far = (p: { x: number; y: number }) => Math.max(10, Math.hypot(p.x - other.x, p.y - other.y)); return zoomAt(far(now) / far(was), { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }); }
    setView((v0) => { const v = hold(v0); return hold({ ...v, x: v.x + now.x - was.x, y: v.y + now.y - was.y }); });
  };
  const drop = (e: React.PointerEvent) => pointers.current.delete(e.pointerId);

  // ---- painting: a rough picture at once, then the real one, and a finer one when looked at closely
  const near = unit * (window.devicePixelRatio || 1) > 58, detail = near ? Math.min(88, Math.floor(Math.sqrt(16_000_000 / (scene.w * scene.h)))) : 44;
  const painted = useRef<{ drawing: Drawing; px: number } | null>(null);
  useEffect(() => {
    if (painted.current?.drawing === drawing && painted.current.px >= detail) return;
    const stop = new AbortController(), c = canvas.current!, again = painted.current?.drawing === drawing;
    setFailed('');
    setShare(0);
    const run = async () => {
      if (!again) {
        painted.current = null;
        await paintMap(drawing, scene, 9, (t) => { [c.width, c.height] = [t.width, t.height]; put(c.getContext('2d')!, t); }, stop.signal, true);
      }
      // What is there already stays visible underneath until each tile arrives
      const old = document.createElement('canvas');
      [old.width, old.height] = [c.width, c.height];
      old.getContext('2d')!.drawImage(c, 0, 0);
      [c.width, c.height] = [scene.w * detail, scene.h * detail];
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(old, 0, 0, c.width, c.height);
      await paintMap(drawing, scene, detail, (t, done) => { put(ctx, t); setShare(done); }, stop.signal);
      painted.current = { drawing, px: detail };
    };
    run().catch((e) => { if (!stop.signal.aborted) setFailed(e instanceof Error ? `${e.message}.` : 'This map could not be drawn.'); });
    return () => stop.abort();
  }, [drawing, scene, detail]);
  useEffect(() => setPicked(null), [scene]);

  // ---- taking it along
  const leaving = useRef(new AbortController());
  useEffect(() => { leaving.current = new AbortController(); return () => leaving.current.abort(); }, []);
  const save = useCallback(async () => {
    const name = fileName(chosen.set.title), table = format === 'vtt' || format === 'foundry', wanted = format === 'print' ? 100 : px, big = document.createElement('canvas');
    setSaving(0);
    setFailed('');
    setNotice('');
    try {
      let dots = wanted, paper = roomFor(big, scene.w * dots, scene.h * dots);
      if (!paper) { dots = Math.min(wanted, Math.floor(Math.sqrt(SAFE / (scene.w * scene.h)))); paper = roomFor(big, scene.w * dots, scene.h * dots); }
      if (!paper) throw new Error('Too large');
      const ctx = paper;
      if (dots < wanted) setNotice(`This device cannot hold a picture that large, so it was saved at ${dots} pixels per square.`);
      await paintMap(table && live ? { ...drawing, even: true } : drawing, scene, dots, (t, done) => { put(ctx, t); setSaving(done); }, leaving.current.signal);
      if (grid && !table) ruled(ctx, scene.w, scene.h, dots);
      if (format === 'foundry') {
        // Not every browser can write WebP; those that cannot hand back another kind
        let picture = await blobOf(big, 'image/webp');
        if (picture.type !== 'image/webp') picture = await blobOf(big, 'image/jpeg');
        const file = `${name}.${picture.type === 'image/webp' ? 'webp' : 'jpg'}`;
        downloadBlob(new Blob([zip([
          { name: file, data: new Uint8Array(await picture.arrayBuffer()) },
          { name: 'scene.json', data: foundryScene(scene, `${FOUNDRY_FOLDER}/${file}`, dots, live, MEASURES[measure]) },
          { name: 'README.txt', data: foundryHelp(scene.title, file) },
        ])], { type: 'application/zip' }), `${name}-foundry.zip`);
        return;
      }
      const picture = await blobOf(big, format === 'jpg' ? 'image/jpeg' : 'image/png');
      if (format === 'vtt') downloadBlob(new Blob([universalVTT(scene, await base64(picture), dots, live)], { type: 'application/json' }), `${name}.dd2vtt`);
      else if (format === 'print') printSheets(URL.createObjectURL(picture), scene, chosen.set.title);
      else downloadBlob(picture, `${name}-${scene.w}x${scene.h}.${format}`);
    } catch {
      if (!leaving.current.signal.aborted) setFailed('This device could not save a picture that large. Try fewer pixels per square.');
    } finally {
      [big.width, big.height] = [0, 0];
      setSaving(null);
    }
  }, [chosen, drawing, scene, format, px, grid, live, measure]);

  const sheets = Math.ceil(scene.w / SHEET.w) * Math.ceil(scene.h / SHEET.h), size0 = Math.max(8, Math.min(13, unit * 0.62));
  return (
    <Dialog
      title={chosen.set.title}
      className="dialog-plan dialog-battle"
      onClose={onClose}
      tools={
        <>
          <button className={`btn btn-sm ${grid ? 'btn-active' : ''}`} aria-pressed={grid} aria-label="Grid" title="Grid" onClick={() => setGrid(!grid)}><Grid3x3 size={13} /></button>
          <button className={`btn btn-sm ${pins ? 'btn-active' : ''}`} aria-pressed={pins} aria-label="Numbers" title="Numbers" onClick={() => setPins(!pins)}><Hash size={13} /></button>
        </>
      }
    >
      <div className="plan-layout">
        <div
          ref={frame}
          className="plan-view battle-view"
          onPointerDown={(e) => { if ((e.target as Element).closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, local(e)); }}
          onPointerMove={move}
          onPointerUp={drop}
          onPointerCancel={drop}
          onClick={(e) => {
            if (!pins || (e.target as Element).closest('button')) return;
            const p = local(e), spot = scene.spots.map((s, i) => ({ i, d: Math.hypot(at.x + s.x * unit - p.x, at.y + s.y * unit - p.y) })).sort((a, b) => a.d - b.d)[0];
            setPicked(spot && spot.d < 24 ? spot.i : null);
          }}
        >
          <canvas ref={canvas} role="img" aria-label={`Battle map: ${chosen.set.title}, ${scene.w} by ${scene.h} squares`} style={{ left: at.x, top: at.y, width: scene.w * unit, height: scene.h * unit }} />
          {grid && <div className="battle-grid" style={{ left: at.x, top: at.y, width: scene.w * unit, height: scene.h * unit, backgroundSize: `${unit}px ${unit}px`, opacity: Math.max(0.3, Math.min(1, unit / 26)) }} />}
          {pins && (
            <svg width={size.w} height={size.h} aria-hidden="true">
              {scene.spots.map((s, i) => (
                <g key={i} transform={`translate(${at.x + s.x * unit} ${at.y + s.y * unit})`}>
                  <circle r={picked === i ? size0 * 1.3 : size0 * 0.85} fill={picked === i ? '#4cc9f0' : /^Party starts/.test(s.name) ? '#fbbf24' : '#e8f0ff'} stroke="#060913" strokeWidth={1.5} />
                  <text y={size0 * 0.31} textAnchor="middle" fontSize={size0 * 0.9} fontWeight={700} fill="#060913">{i + 1}</text>
                </g>
              ))}
            </svg>
          )}
          <div className="canvas-zoom-controls" style={{ top: 8, right: 8 }}>
            <button className="btn btn-icon" aria-label="Zoom in" onClick={() => zoomAt(1.5)}>+</button>
            <button className="btn btn-icon" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.5)}>−</button>
          </div>
          {share < 1 && !failed && <div className="battle-progress" role="status"><i style={{ width: `${share * 100}%` }} /><span className="sr-only">Drawing the map</span></div>}
        </div>
        <div className="plan-key">
          <div className="battle-choice">
            {all.length > 1 && (
              <label><span>Map</span>
                <select className="input" value={chosen.id} onChange={(e) => { setId(e.target.value); setView({ x: 0, y: 0, zoom: 1 }); }}>
                  {groups.map((g) => <optgroup key={g.title} label={g.title}>{g.maps.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>)}
                </select>
              </label>
            )}
            {found.ship && <label><span>Ship</span><select className="input" value={own ? 'own' : 'here'} onChange={(e) => setWhose({ ...whose, [found.id]: e.target.value === 'own' })}><option value="own">{found.ship.of.name}</option><option value="here">A ship from around here</option></select></label>}
            {own && <label><span>Damage</span><select className="input" value={damage} onChange={(e) => setDamage(e.target.value as Damage)}>{(Object.keys(DAMAGES) as Damage[]).map((k) => <option key={k} value={k}>{DAMAGES[k]}</option>)}</select></label>}
            {scene.air.open && <label><span>Light</span><select className="input" value={time} onChange={(e) => setTime(e.target.value as Time)}>{TIMES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>}
            <label><span>State</span><select className="input" value={state} onChange={(e) => setStates({ ...states, [chosen.id]: e.target.value as State })}>{(Object.keys(STATES) as State[]).map((k) => <option key={k} value={k}>{STATES[k]}</option>)}</select></label>
            <button className="btn btn-sm" onClick={() => setRolls({ ...rolls, [chosen.id]: roll + 1 })}><RefreshCw size={11} /> New layout</button>
          </div>
          {chosen.set.about && <p className="life-dim">{chosen.set.about}</p>}
          {found.ship === null && <p className="life-dim">The party’s own ship can lie here instead. Upload its map under Game Master → Party.</p>}
          {notice && <p className="life-dim" role="status">{notice}</p>}
          {failed && <p className="text-warn" role="alert">{failed}</p>}
          <ol>
            {scene.spots.map((s, i) => (
              <li key={i} className={picked === i ? 'on' : ''}>
                <button onClick={() => { setPicked(picked === i ? null : i); if (at.zoom > 1) setView(hold({ zoom: at.zoom, x: size.w / 2 - s.x * unit, y: size.h / 2 - s.y * unit })); }}>
                  <b className={/^Party starts/.test(s.name) ? 'main' : ''}>{i + 1}</b>
                  <span><strong>{s.name}</strong>{s.note && <small>{s.note}</small>}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="battle-choice">
            <label><span>Save as</span><select className="input" value={format} onChange={(e) => setFormat(e.target.value as Format)}>{FORMATS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
            {format !== 'print' && <label><span>Size</span><select className="input" value={px} onChange={(e) => setPx(Number(e.target.value))}>{[70, 100, 140].map((n) => <option key={n} value={n}>{n} pixels per square</option>)}</select></label>}
            {(format === 'foundry' || format === 'vtt') && <label><span>Lighting</span><select className="input" value={live ? 'live' : 'painted'} onChange={(e) => setLive(e.target.value === 'live')}><option value="live">Lit by the tabletop</option><option value="painted">Painted into the picture</option></select></label>}
            {format === 'foundry' && <label><span>Square</span><select className="input" value={measure} onChange={(e) => setMeasure(Number(e.target.value))}>{MEASURES.map((m, i) => <option key={i} value={i}>{m.distance} {m.units}</option>)}</select></label>}
            {(format === 'foundry' || format === 'vtt') && <p className="life-dim">Includes walls, windows, doors, and lights{format === 'foundry' ? ', with numbered notes. Unpack the zip and follow its README' : ''}.</p>}
            <button className="btn btn-sm btn-primary" disabled={saving !== null} onClick={save}>
              {format === 'print' ? <Printer size={12} /> : <Download size={12} />} {saving !== null ? `Drawing, ${Math.round(saving * 100)}%` : format === 'print' ? `Print ${count(sheets, 'sheet')}` : 'Save'}
            </button>
          </div>
          <table className="mini-table"><tbody>
            <tr><td>Size</td><td>{scene.w} × {scene.h} squares</td></tr>
            {scene.facts.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}
          </tbody></table>
        </div>
      </div>
    </Dialog>
  );
};
