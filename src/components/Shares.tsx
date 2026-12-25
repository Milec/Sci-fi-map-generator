import React from 'react';

export const percent = (n: number) => (n > 0 && n < 0.01 ? '<1%' : `${Math.round(n * 100)}%`);

/** A whole split into parts, as one bar with a key. */
export const Shares: React.FC<{ title: string; parts: { label: string; color: string; share: number }[] }> = ({ title, parts }) => (
  <div>
    <div className="life-dim">{title}</div>
    <div className="share-bar" aria-hidden="true">
      {parts.map((p) => (
        <span key={p.label} title={`${p.label}: ${percent(p.share)}`} style={{ flexGrow: p.share, background: p.color }} />
      ))}
    </div>
    <div className="life-chips">
      {parts.map((p) => (
        <span key={p.label} className="life-key">
          <span className="color-dot" style={{ background: p.color }} />
          {p.label} {percent(p.share)}
        </span>
      ))}
    </div>
  </div>
);
