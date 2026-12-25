import React, { useEffect, useRef, useState } from 'react';
import { decodeShape, encodeShape, MIN_SHAPE_CELLS, SHAPE_GRID, STARTING_SHAPE } from '../sim/reshape';

const PX = 240;

/** A small canvas on which the outline of a galaxy is drawn by hand. */
export const ShapePainter: React.FC<{ shape: string | undefined; onChange: (shape: string) => void }> = ({ shape, onChange }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [erase, setErase] = useState(false);
  /** What has been drawn so far, ahead of the settings while a stroke is under way */
  const cells = useRef(decodeShape(shape ?? STARTING_SHAPE));
  const last = useRef<{ x: number; y: number } | null>(null);
  const empty = decodeShape(shape ?? STARTING_SHAPE).filter(Boolean).length < MIN_SHAPE_CELLS;

  const draw = () => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const side = PX / SHAPE_GRID;
    ctx.clearRect(0, 0, PX, PX);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.75)';
    cells.current.forEach((on, i) => {
      if (!on) return;
      ctx.beginPath();
      ctx.arc(((i % SHAPE_GRID) + 0.5) * side, (Math.floor(i / SHAPE_GRID) + 0.5) * side, side * 0.62, 0, Math.PI * 2);
      ctx.fill();
    });
    // Stars stay inside this circle
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(PX / 2, PX / 2, PX / 2 - 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  useEffect(() => {
    if (!last.current) cells.current = decodeShape(shape ?? STARTING_SHAPE);
    draw();
  }, [shape]);

  const stroke = (e: React.PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    const to = { x: ((e.clientX - box.left) / box.width) * SHAPE_GRID, y: ((e.clientY - box.top) / box.height) * SHAPE_GRID };
    const from = last.current ?? to;
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y)));
    for (let k = 0; k <= steps; k++) {
      const [x, y] = [from.x + ((to.x - from.x) * k) / steps, from.y + ((to.y - from.y) * k) / steps];
      for (let i = 0; i < cells.current.length; i++) {
        if (Math.hypot((i % SHAPE_GRID) + 0.5 - x, Math.floor(i / SHAPE_GRID) + 0.5 - y) < 1.4) cells.current[i] = !erase;
      }
    }
    last.current = to;
    draw();
  };
  const finish = () => {
    if (!last.current) return;
    last.current = null;
    onChange(encodeShape(cells.current));
  };

  return (
    <div className="shape-painter">
      <canvas
        ref={canvas}
        width={PX}
        height={PX}
        role="img"
        aria-label="Custom galaxy shape canvas"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          stroke(e);
        }}
        onPointerMove={(e) => last.current && stroke(e)}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      <div className="shape-tools">
        <button type="button" className={`btn btn-sm ${erase ? '' : 'btn-active'}`} aria-pressed={!erase} onClick={() => setErase(false)}>Draw</button>
        <button type="button" className={`btn btn-sm ${erase ? 'btn-active' : ''}`} aria-pressed={erase} onClick={() => setErase(true)}>Erase</button>
        <button type="button" className="btn btn-sm" onClick={() => { setErase(false); onChange(encodeShape([])); }}>Clear</button>
      </div>
      <p>{empty ? 'Draw a larger area (too small defaults to a standard disk).' : 'Stars generate inside the painted area. Separate islands link via a single hyperlane.'}</p>
    </div>
  );
};
