import React, { useId } from 'react';
import { buildEmblemInnerSVG, resolveEmpireEmblem } from '../render/emblem';
import type { Empire, Species } from '../types/galaxy';

interface NationEmblemProps {
  empire: Pick<Empire, 'id' | 'name' | 'color' | 'government' | 'ethics' | 'doctrine' | 'emblem'>;
  species?: Pick<Species, 'archetype' | 'traits'> | null;
  size?: number;
  className?: string;
}

export const NationEmblem: React.FC<NationEmblemProps> = ({
  empire,
  species,
  size = 24,
  className,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const emblem = resolveEmpireEmblem(empire, species);
  const clipId = `emblem-clip-${uid}`;
  const innerMarkup = buildEmblemInnerSVG(emblem, empire.color, clipId);

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      style={{
        flexShrink: 0,
        display: 'inline-block',
        verticalAlign: 'middle',
        filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.55))',
      }}
      aria-label={`${empire.name} emblem`}
      dangerouslySetInnerHTML={{ __html: innerMarkup }}
    />
  );
};
