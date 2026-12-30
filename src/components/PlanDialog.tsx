import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { downloadDataUrl, downloadText } from '../export/exporters';
import { planSVG, type Plan } from '../render/plan';
import type { Group } from '../battle/subjects';
import { BattleButton } from './BattleButton';
import { Dialog } from './Dialog';

/** Turns a drawing into a PNG and downloads it. */
export function savePicture(svg: string, name: string, onFail: () => void) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [img.width * 2, img.height * 2];
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    downloadDataUrl(c.toDataURL('image/png'), `${name}.png`);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    onFail();
  };
  img.src = url;
}

export const fileName = (s: string) => s.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'map';

interface PlanDialogProps {
  plan: Plan;
  /** Colors worth explaining, if any */
  legend?: { label: string; color: string }[];
  onRename?: (spotId: string, name: string) => void;
  /** Battle maps of the whole place, or of one spot in it */
  battle?: (subjects: typeof import('../battle/subjects'), spotId?: string) => Group[];
  onClose: () => void;
}

/** A numbered plan of a city, station, or base, to slide and zoom, beside the names of its places. */
export const PlanDialog: React.FC<PlanDialogProps> = ({ plan, legend, onRename, battle, onClose }) => {
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [picked, setPicked] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const art = useMemo(() => ({ __html: plan.art }), [plan.art]);
  const { width: W, height: H } = plan;

  const hold = (v: { x: number; y: number; zoom: number }) => {
    const zoom = Math.max(1, Math.min(6, v.zoom));
    return { zoom, x: Math.max(0, Math.min(W - W / zoom, v.x)), y: Math.max(0, Math.min(H - H / zoom, v.y)) };
  };
  /** Zooms while keeping one point of the plan where it is */
  const zoomAt = (by: number, at?: { x: number; y: number }) =>
    setView((v) => {
      const c = at ?? { x: v.x + W / v.zoom / 2, y: v.y + H / v.zoom / 2 };
      const zoom = Math.max(1, Math.min(6, v.zoom * by));
      return hold({ zoom, x: c.x - ((c.x - v.x) * v.zoom) / zoom, y: c.y - ((c.y - v.y) * v.zoom) / zoom });
    });
  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;
  const toPlan = (clientX: number, clientY: number) => {
    const m = svg.current!.getScreenCTM()!;
    return { x: (clientX - m.e) / m.a, y: (clientY - m.f) / m.d };
  };
  useEffect(() => {
    const el = svg.current!;
    // React listens to the wheel passively, which would let the dialog scroll behind the plan
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.002), toPlan(e.clientX, e.clientY));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const move = (e: React.PointerEvent) => {
    const was = pointers.current.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const far = (p: { x: number; y: number }) => Math.max(10, Math.hypot(p.x - other.x, p.y - other.y));
      return zoomAt(far(now) / far(was), toPlan((now.x + other.x) / 2, (now.y + other.y) / 2));
    }
    const k = svg.current!.getScreenCTM()!.a;
    setView((v) => hold({ ...v, x: v.x - (now.x - was.x) / k, y: v.y - (now.y - was.y) / k }));
  };
  const drop = (e: React.PointerEvent) => pointers.current.delete(e.pointerId);

  const pin = 15 / Math.sqrt(view.zoom);
  return (
    <Dialog
      title={plan.title}
      className="dialog-plan"
      onClose={onClose}
      tools={
        <>
          <button className="btn btn-sm" onClick={() => savePicture(planSVG(plan), fileName(plan.title), () => setFailed(true))}><Download size={12} /> PNG</button>
          <button className="btn btn-sm" onClick={() => downloadText(planSVG(plan), `${fileName(plan.title)}.svg`, 'image/svg+xml')}>SVG</button>
        </>
      }
    >
      <div className="plan-layout">
        <div className="plan-view">
          <svg
            ref={svg}
            viewBox={`${view.x} ${view.y} ${W / view.zoom} ${H / view.zoom}`}
            role="img"
            aria-label={`Plan of ${plan.title}`}
            style={{ touchAction: 'none', cursor: 'grab' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }}
            onPointerMove={move}
            onPointerUp={drop}
            onPointerCancel={drop}
            onClick={(e) => {
              const p = toPlan(e.clientX, e.clientY);
              const near = plan.spots.map((s) => ({ s, d: Math.hypot(s.x - p.x, s.y - p.y) })).sort((a, b) => a.d - b.d)[0];
              setPicked(near && near.d < pin * 1.8 ? near.s.id : null);
            }}
          >
            <g dangerouslySetInnerHTML={art} />
            {plan.spots.map((s, i) => (
              <g key={s.id}>
                <circle cx={s.x} cy={s.y} r={picked === s.id ? pin * 1.35 : pin} fill={picked === s.id ? '#4cc9f0' : s.main ? '#fbbf24' : '#e8f0ff'} stroke="#060913" strokeWidth={2} />
                <text x={s.x} y={s.y + pin * 0.35} textAnchor="middle" fontSize={pin} fontWeight={700} fill="#060913">{i + 1}</text>
              </g>
            ))}
          </svg>
          <div className="canvas-zoom-controls" style={{ top: 8, right: 8 }}>
            <button className="btn btn-icon" aria-label="Zoom in" onClick={() => zoomAt(1.4)}>+</button>
            <button className="btn btn-icon" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.4)}>−</button>
          </div>
        </div>
        <div className="plan-key">
          <p className="life-dim">{plan.subtitle}</p>
          {battle && <p><BattleButton maps={(b) => battle(b)}>Battle maps</BattleButton></p>}
          {failed && <p className="text-warn">This browser could not make a PNG. Try SVG instead.</p>}
          <ol>
            {plan.spots.map((s, i) => (
              <li key={s.id} className={picked === s.id ? 'on' : ''}>
                <button onClick={() => {
                  setPicked(picked === s.id ? null : s.id);
                  if (view.zoom > 1) setView((v) => hold({ ...v, x: s.x - W / v.zoom / 2, y: s.y - H / v.zoom / 2 }));
                }}>
                  <b className={s.main ? 'main' : ''}>{i + 1}</b>
                  <span><strong>{s.name}</strong><small>{s.note}</small></span>
                </button>
                {picked === s.id && onRename && battle && <BattleButton maps={(b) => battle(b, s.id)} label={`Battle map of ${s.name}`} />}
                {picked === s.id && onRename && (
                  <input className="input" aria-label={`Rename ${s.name}`} defaultValue={s.name} onChange={(e) => onRename(s.id, e.target.value)} />
                )}
              </li>
            ))}
          </ol>
          {legend && (
            <details>
              <summary>Roof colors</summary>
              <ul className="plan-legend">{legend.map((l) => <li key={l.label}><i style={{ background: l.color }} /> {l.label}</li>)}</ul>
            </details>
          )}
          <table className="mini-table"><tbody>{plan.facts.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
        </div>
      </div>
    </Dialog>
  );
};
