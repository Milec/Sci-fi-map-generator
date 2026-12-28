import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PortraitSpec } from '../render/portrait/sitter';
import { portraitWidth, readyPortrait, wantPortrait } from '../state/portraits';

/** Head and shoulders in outline, shown until the portrait is drawn. */
const outline = (color = '#5b7fb0') =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 110"><defs><radialGradient id="g" cy=".4"><stop stop-color="${color}" stop-opacity=".55"/><stop offset="1" stop-color="#0d1424"/></radialGradient></defs><rect width="100" height="110" fill="#0d1424"/><rect width="100" height="110" fill="url(#g)"/><path d="M50 22c12 0 18 9 18 21s-7 24-18 24-18-12-18-24 6-21 18-21zM16 110c1-22 12-32 34-34 22 2 33 12 34 34z" fill="#0d1424" fill-opacity=".55"/></svg>`)}`;

/** A likeness, drawn once it comes into view. Leave `name` out where the name stands beside it. */
export const Portrait: React.FC<{ spec: PortraitSpec | null; name?: string; size?: number; className?: string; /** Someone being designed: the last picture stays until the next is ready */ keep?: boolean }> = ({ spec, name = '', size = 56, className = '', keep }) => {
  const key = JSON.stringify(spec), width = portraitWidth(size * Math.min(3, window.devicePixelRatio || 1));
  const box = useRef<HTMLImageElement>(null);
  const known = useMemo(() => (spec ? readyPortrait(spec, width) : undefined), [key, width]);
  const [drawn, setDrawn] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => {
    if (!spec || !box.current) return;
    const undo: (() => void)[] = [];
    let live = true, full = false;
    const ask = () => {
      const show = (last: boolean) => (url: string | null) => { if (live && url && !full) { full = last; setDrawn({ key, url }); } };
      // Large ones take a moment, so a small one stands in for them
      if (width > 200 && !readyPortrait(spec, width)) undo.push(wantPortrait(spec, 128, show(false)));
      undo.push(wantPortrait(spec, width, show(true)));
    };
    if (typeof IntersectionObserver === 'undefined') ask();
    else {
      const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { seen.disconnect(); ask(); } }, { rootMargin: '200px' });
      seen.observe(box.current);
      undo.push(() => seen.disconnect());
    }
    return () => { live = false; undo.forEach((u) => u()); };
  }, [key, width]);

  if (!spec) return null;
  const url = (drawn?.key === key ? drawn.url : known) ?? (keep ? drawn?.url : undefined);
  return <img ref={box} className={`portrait ${url ? 'is-drawn' : ''} ${className}`} src={url ?? outline(spec.color)} alt={name && `Portrait of ${name}`} width={size} height={Math.round(size * 1.1)} decoding="async" />;
};
