import React from 'react';
import type { RegionRef } from '../../sim/focus';
import { type Edit } from '../EditorPanels';
import type { MapItem } from '../../render/GalaxyCanvas';
import type { StarSystem } from '../../types/galaxy';
import type { GalaxyData, SelectionTarget } from '../../types/galaxy';
import { type GameMasterTab } from '../GameMasterDialog';

export interface InspectorProps {
  edit: Edit;
  onAddMarker: (system: StarSystem) => void;
  onDeleteItem: (item: MapItem) => void;
  onDeleteNation: (empireId: string) => void;
  onPaintFor: (empireId: string) => void;
  onGameMaster: (tab: GameMasterTab, systemId: string) => void;
  onPrint: (systemId: string) => void;
  galaxy: GalaxyData;
  selection: SelectionTarget;
  onSelect: (target: SelectionTarget) => void;
  onFocusRegion: (ref: RegionRef) => void;
  onOpenSystem: (systemId: string) => void;
  onOpenCoreModal: (coreId: string) => void;
  /** Opens the codex at an entry such as "system:sys-3" */
  onReadCodex: (key: string) => void;
  /** Opens the full page of a nation */
  onOpenNation: (empireId: string) => void;
  onRenameGalaxy: (newName: string) => void;
  onRenameCoreGalaxy: (coreId: string, newGalaxyName: string) => void;
  onRenameEntity: (target: NonNullable<SelectionTarget>, newName: string) => void;
  onUpdateLore: (target: NonNullable<SelectionTarget>, lore: string) => void;
  onChangeSystemEmpire: (systemId: string, empireId: string | null) => void;
  onChangeEmpireColor: (empireId: string, color: string) => void;
  onRerollEmblem: (empireId: string) => void;
}

/** What the inspector of one kind of thing is given. */
export type InspectorOf<T extends NonNullable<SelectionTarget>['type']> = Omit<InspectorProps, 'selection'> & {
  selection: Extract<SelectionTarget, { type: T }>;
};

export const Pane: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <aside className="sidebar-right" aria-label="Inspector">
    <div className="sidebar-body">{children}</div>
  </aside>
);
