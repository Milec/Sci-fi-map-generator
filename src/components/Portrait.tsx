import React, { useEffect, useMemo, useRef, useState } from 'react';
import { portraitUrl, type PortraitSpec } from '../render/portrait/sitter';

/** A drawn likeness. Leave `name` out where the name stands beside it. Those further down a long page are drawn when they come near. */
export const Portrait: React.FC<{ spec: PortraitSpec | null; name?: string; size?: number; className?: string }> = ({ spec, name = '', size = 56, className = '' }) => {
  const key = JSON.stringify(spec), box = useRef<HTMLImageElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (near || !box.current) return;
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '300px' });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [near]);
  const url = useMemo(() => (spec && near ? portraitUrl(spec) : undefined), [key, near]);
  return spec && <img ref={box} className={`portrait ${className}`} src={url} alt={name && `Portrait of ${name}`} width={size} height={Math.round(size * 1.1)} decoding="async" />;
};
