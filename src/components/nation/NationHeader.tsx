import React from 'react';
import { Dice5 } from 'lucide-react';
import type { Empire, GalaxyData } from '../../types/galaxy';
import { nationNote } from '../../sim/etymology';
import { NameNote } from '../NameNote';
import { NationEmblem } from '../NationEmblem';

export interface NationEdits {
  onRenameEmpire: (empireId: string, name: string) => void;
  onChangeEmpireColor: (empireId: string, color: string) => void;
  onRerollEmblem: (empireId: string) => void;
}

interface HeaderProps extends NationEdits {
  galaxy: GalaxyData;
  empire: Empire;
  size: number;
  children?: React.ReactNode;
}

/** A nation's emblem, color and name, all of which can be changed here. */
export const NationHeader: React.FC<HeaderProps> = ({ galaxy, empire, size, children, onRenameEmpire, onChangeEmpireColor, onRerollEmblem }) => (
  <div className="nation-header">
    <NationEmblem empire={empire} species={galaxy.species.find((s) => s.id === empire.speciesId)} size={size} />
    <div>
      <div className="nation-name">
        <input type="color" aria-label="Nation color" value={empire.color} onChange={(e) => onChangeEmpireColor(empire.id, e.target.value)} />
        <input className="input" aria-label="Nation name" value={empire.name} onChange={(e) => onRenameEmpire(empire.id, e.target.value)} />
        <button className="btn btn-sm btn-icon" aria-label="New emblem" title="New emblem" onClick={() => onRerollEmblem(empire.id)}><Dice5 size={13} /></button>
      </div>
      <NameNote note={nationNote(galaxy, empire)} />
      {children}
    </div>
  </div>
);
