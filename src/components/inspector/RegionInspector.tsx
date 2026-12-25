import { tierNames } from '../../sim/focus';
import React from 'react';
import { Focus } from 'lucide-react';
import type { RegionRef } from '../../sim/focus';
import type { SelectionTarget } from '../../types/galaxy';
import { type InspectorOf } from './Pane';

/** A quadrant, super sector, sector or sub-sector. */
export const RegionInspector: React.FC<InspectorOf<'quadrant' | 'superSector' | 'sector' | 'subSector'>> = ({ galaxy, selection, onSelect, onFocusRegion, onRenameEntity, onUpdateLore }) => {
  const tiers = tierNames(galaxy.config);
  let regionName = '';
  let regionLore = '';
  let tierLabel = '';
  let childItems: { label: string; target: NonNullable<SelectionTarget> }[] = [];
  let containedSystems = 0;

  if (selection.type === 'quadrant') {
    const q = galaxy.quadrants.find((x) => x.id === selection.id);
    if (!q) return null;
    regionName = q.name;
    regionLore = q.lore;
    tierLabel = `${tiers.quadrant} (Tier 1)`;
    containedSystems = galaxy.systems.filter((s) => s.quadrantId === q.id).length;
    childItems = galaxy.superSectors
      .filter((ss) => ss.quadrantId === q.id)
      .map((ss) => ({ label: ss.name, target: { type: 'superSector', id: ss.id } }));
  } else if (selection.type === 'superSector') {
    const ss = galaxy.superSectors.find((x) => x.id === selection.id);
    if (!ss) return null;
    regionName = ss.name;
    regionLore = ss.lore;
    tierLabel = `${tiers.superSector} (Tier 2)`;
    containedSystems = galaxy.systems.filter((s) => s.superSectorId === ss.id).length;
    childItems = galaxy.sectors
      .filter((sec) => sec.superSectorId === ss.id)
      .map((sec) => ({ label: sec.name, target: { type: 'sector', id: sec.id } }));
  } else if (selection.type === 'sector') {
    const sec = galaxy.sectors.find((x) => x.id === selection.id);
    if (!sec) return null;
    regionName = sec.name;
    regionLore = sec.lore;
    tierLabel = `${tiers.sector} (Tier 3)`;
    containedSystems = galaxy.systems.filter((s) => s.sectorId === sec.id).length;
    childItems = galaxy.subSectors
      .filter((sub) => sub.sectorId === sec.id)
      .map((sub) => ({ label: sub.name, target: { type: 'subSector', id: sub.id } }));
  } else if (selection.type === 'subSector') {
    const sub = galaxy.subSectors.find((x) => x.id === selection.id);
    if (!sub) return null;
    regionName = sub.name;
    regionLore = sub.lore;
    tierLabel = `${tiers.subSector} (Tier 4)`;
    const systems = galaxy.systems.filter((s) => s.subSectorId === sub.id);
    containedSystems = systems.length;
    childItems = systems.map((sy) => ({
      label: `${sy.name} (${sy.spectralClass})`,
      target: { type: 'system', id: sy.id },
    }));
  }

  return (
    <aside className="sidebar-right" aria-label="Inspector">
      <div className="sidebar-body">
        <div className="section-card">
          <div className="section-title">
            <span>{tierLabel}</span>
            <span className="chip">{containedSystems} Systems</span>
          </div>
          <input
            aria-label="Name"
            className="input"
            style={{ fontSize: 15, fontWeight: 700 }}
            value={regionName}
            onChange={(e) => onRenameEntity(selection, e.target.value)}
          />
          <textarea
            aria-label="Description"
            className="textarea"
            rows={3}
            value={regionLore}
            onChange={(e) => onUpdateLore(selection, e.target.value)}
          />
        </div>

        <button className="btn btn-primary" onClick={() => onFocusRegion(selection as RegionRef)}>
          <Focus size={13} /> Focus on region
        </button>

        <div className="section-card">
          <div className="section-title">Subdivisions ({childItems.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {childItems.map((c) => (
              <button
                key={c.target.id}
                className="btn btn-sm"
                style={{ justifyContent: 'flex-start' }}
                onClick={() => onSelect(c.target)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
