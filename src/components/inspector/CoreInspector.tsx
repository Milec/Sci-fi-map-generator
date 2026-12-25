import React from 'react';
import { pressable } from '../format';
import { ExternalLink, Orbit } from 'lucide-react';
import { type InspectorOf } from './Pane';

/** A black hole at the center of a galaxy. */
export const CoreInspector: React.FC<InspectorOf<'core'>> = ({ galaxy, selection, onSelect, onOpenCoreModal, onRenameGalaxy, onRenameCoreGalaxy, onRenameEntity, onUpdateLore }) => {
  const cores = galaxy.cores ?? [];
  const core = cores.find((c) => c.id === selection.id) ?? cores[0];
  if (!core) return null;
  const companion = cores.length >= 2 ? cores.find((c) => c.id !== core.id) ?? null : null;
  const separation = companion
    ? Math.round(Math.hypot(core.x - companion.x, core.y - companion.y, core.z - companion.z))
    : null;

  return (
    <aside className="sidebar-right" aria-label="Inspector">
      <div className="sidebar-body">
        <div className="section-card">
          <div className="section-title">
            <span>
              {cores.length >= 2
                ? core.isPrimary
                  ? 'Primary Core'
                  : 'Companion Core'
                : 'Supermassive Black Hole'}
            </span>
            <Orbit size={14} color={core.isPrimary ? '#fbbf24' : '#7dd3fc'} />
          </div>

          <div className="field">
            <label className="field-label">
              <span>{core.isPrimary ? 'Galaxy Name' : 'Companion Galaxy Name'}</span>
            </label>
            <input
              aria-label="Galaxy name"
              className="input"
              value={core.isPrimary ? galaxy.name : core.galaxyName}
              onChange={(e) => {
                if (core.isPrimary) {
                  onRenameGalaxy(e.target.value);
                } else {
                  onRenameCoreGalaxy(core.id, e.target.value);
                }
              }}
            />
          </div>

          <div className="field" style={{ marginTop: 8 }}>
            <label className="field-label">
              <span>Black Hole Name</span>
            </label>
            <input
              aria-label="Name"
              className="input"
              value={core.name}
              onChange={(e) => onRenameEntity({ type: 'core', id: core.id }, e.target.value)}
            />
          </div>

          <div className="stat-grid" style={{ marginTop: 10 }}>
            <div className="stat-box">
              <div className="stat-label">SMBH Mass</div>
              <div className="stat-value">{core.massMillionsSolar.toFixed(1)}M M☉</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Clearance</div>
              <div className="stat-value">{Math.round(core.clearanceRadius)} ly</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Shape</div>
              <div className="stat-value" style={{ fontSize: 12 }}>
                {galaxy.config.preset}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">
                {separation !== null ? 'Core Separation' : 'Star Systems'}
              </div>
              <div className="stat-value">
                {separation !== null ? `${separation} ly` : galaxy.systems.length}
              </div>
            </div>
          </div>

          <button
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 10, justifyContent: 'center' }}
            onClick={() => onOpenCoreModal(core.id)}
          >
            <ExternalLink size={13} /> Inspect Black Hole & Galaxy
          </button>
        </div>

        {companion && (
          <div className="section-card">
            <div className="section-title">
              <span>Companion Core</span>
            </div>
            <div {...pressable}
              className="event-row"
              style={{ alignItems: 'center' }}
              onClick={() => onSelect({ type: 'core', id: companion.id })}
            >
              <span
                className="color-dot"
                style={{
                  background: companion.isPrimary ? '#fbbf24' : '#7dd3fc',
                  width: 10,
                  height: 10,
                }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, color: '#fff' }}>
                  {companion.isPrimary ? galaxy.name : companion.galaxyName}
                </div>
                <div className="life-dim">
                  {companion.name} · {companion.massMillionsSolar.toFixed(1)}M M☉
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="section-card">
          <div className="section-title">
            <span>Core Notes</span>
          </div>
          <textarea
            aria-label="Description"
            className="textarea"
            rows={4}
            value={core.lore}
            onChange={(e) => onUpdateLore({ type: 'core', id: core.id }, e.target.value)}
          />
        </div>
      </div>
    </aside>
  );
};
