import React from 'react';
import { NationEditCard } from '../EditorPanels';
import { NationSummary } from '../nation/NationSummary';
import { type InspectorOf } from './Pane';

/** A nation at a glance, with the tools to edit it. */
export const NationInspector: React.FC<InspectorOf<'empire'>> = ({ edit, onDeleteNation, onPaintFor, galaxy, selection, onSelect, onReadCodex, onOpenNation, onRenameEntity, onUpdateLore, onChangeEmpireColor, onRerollEmblem }) => {
  const emp = galaxy.empires.find((e) => e.id === selection.id);
  if (!emp) return null;
  return (
    <aside className="sidebar-right" aria-label="Inspector">
      <div className="sidebar-body">
        <NationSummary
          galaxy={galaxy}
          empire={emp}
          onSelect={onSelect}
          onRead={onReadCodex}
          onOpenPage={onOpenNation}
          onRenameEmpire={(_, name) => onRenameEntity(selection, name)}
          onChangeEmpireColor={onChangeEmpireColor}
          onRerollEmblem={onRerollEmblem}
        />
        <div className="section-card">
          <div className="section-title">Notes</div>
          <textarea
            aria-label="Description"
            className="textarea"
            rows={3}
            value={emp.lore}
            onChange={(e) => onUpdateLore(selection, e.target.value)}
          />
        </div>
        {!emp.crisisId && (
          <NationEditCard galaxy={galaxy} empire={emp} edit={edit} onPaint={onPaintFor} onDelete={(e) => onDeleteNation(e.id)} />
        )}
      </div>
    </aside>
  );
};
