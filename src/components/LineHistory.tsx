import React, { useState } from 'react';

export interface HistoryPoint { year: number; value: number }

const W = 320;
const H = 54;

/** One measure over the years, read out by year on hover. */
export const LineHistory: React.FC<{ points: HistoryPoint[]; label: string; format: (n: number) => string }> = ({ points, label, format }) => {
  const [at, setAt] = useState<number | null>(null);
  const first = points[0].year;
  const span = Math.max(1, points[points.length - 1].year - first);
  const peak = points.reduce((a, b) => (b.value > a.value ? b : a));
  const low = Math.min(0, ...points.map((p) => p.value));
  const range = Math.max(1e-6, peak.value - low);
  const x = (p: HistoryPoint) => ((p.year - first) / span) * W;
  const y = (n: number) => H - 3 - ((n - low) / range) * (H - 8);
  const shown = at === null ? null : points[Math.min(at, points.length - 1)];
  return (
    <div>
      <div className="life-dim">{shown ? `Year ${shown.year}: ${format(shown.value)}` : `Peak of ${format(peak.value)} in Year ${peak.year}`}</div>
      <svg
        className="pop-history"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label} from Year ${first} to Year ${first + span}, peaking at ${format(peak.value)} in Year ${peak.year}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const year = first + ((e.clientX - box.left) / box.width) * span;
          setAt(points.reduce((best, p, i) => (Math.abs(p.year - year) < Math.abs(points[best].year - year) ? i : best), 0));
        }}
        onPointerLeave={() => setAt(null)}
      >
        <line x1={0} x2={W} y1={low < 0 ? y(0) : H - 1} y2={low < 0 ? y(0) : H - 1} className="pop-axis" />
        <polyline points={points.map((p) => `${x(p).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} className="pop-line" />
        {shown && <line x1={x(shown)} x2={x(shown)} y1={0} y2={H} className="pop-cursor" />}
      </svg>
      <div className="life-dim pop-range">
        <span>Yr {first}</span>
        <span>Yr {first + span}</span>
      </div>
    </div>
  );
};
