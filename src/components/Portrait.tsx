import React, { useMemo } from 'react';
import { portraitUrl, type PortraitSpec } from '../render/portrait';

/** A drawn likeness. Leave `name` out where the name stands beside it. */
export const Portrait: React.FC<{ spec: PortraitSpec | null; name?: string; size?: number; className?: string }> = ({ spec, name = '', size = 56, className = '' }) => {
  const key = JSON.stringify(spec);
  const url = useMemo(() => (spec ? portraitUrl(spec) : null), [key]);
  return url ? <img className={`portrait ${className}`} src={url} alt={name && `Portrait of ${name}`} width={size} height={Math.round(size * 1.1)} loading="lazy" decoding="async" /> : null;
};
