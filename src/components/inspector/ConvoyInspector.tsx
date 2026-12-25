import React from 'react';
import { Navigation, Package } from 'lucide-react';
import { RESOURCE_META } from '../../sim/economy';
import { type InspectorOf } from './Pane';

/** A convoy and what it carries. */
export const ConvoyInspector: React.FC<InspectorOf<'tradeFleet'>> = ({ galaxy, selection, onSelect }) => {
  const tradeFleets = galaxy.tradeFleets ?? [];
  const tf = tradeFleets.find((f) => f.id === selection.id);
  if (!tf) return null;
  const resMeta = RESOURCE_META[tf.resource];
  const fromEmp = galaxy.empires.find((e) => e.id === tf.fromEmpireId);
  const toEmp = galaxy.empires.find((e) => e.id === tf.toEmpireId);
  const pathSystems = tf.path
    .map((sid) => galaxy.systems.find((s) => s.id === sid))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <aside className="sidebar-right" aria-label="Inspector">
      <div className="sidebar-body">
        <div className="section-card">
          <div className="section-title">
            <span>Merchant Trade Convoy</span>
            <span className="chip" style={{ borderColor: resMeta.color, color: resMeta.color }}>
              {resMeta.label}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: `${resMeta.color}22`,
                border: `1.5px solid ${resMeta.color}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Package size={18} color={resMeta.color} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>{tf.name}</div>
              <div className="life-dim">
                {tf.isInterEmpire ? 'Inter-Empire Trade Corridor' : 'Domestic Supply Line'} · {tf.hops}{' '}
                {tf.hops === 1 ? 'hyperlane hop' : 'hyperlane hops'}
              </div>
            </div>
          </div>

          <div className="stat-grid">
            <div className="stat-box">
              <div className="stat-label">Cargo Volume</div>
              <div className="stat-value" style={{ color: resMeta.color }}>
                {tf.cargoAmount.toFixed(1)} {resMeta.short}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Freighter Hulls</div>
              <div className="stat-value">{tf.freighters}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Fuel Cost</div>
              <div className="stat-value" style={{ color: '#fca5a5' }}>
                -{tf.upkeep.energy.toFixed(1)} En
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Hull Maint.</div>
              <div className="stat-value" style={{ color: '#fca5a5' }}>
                -{tf.upkeep.alloys.toFixed(1)} Al
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {fromEmp && (
              <button
                className="btn btn-sm"
                style={{ justifyContent: 'space-between' }}
                onClick={() => onSelect({ type: 'empire', id: fromEmp.id })}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="color-dot" style={{ background: fromEmp.color }} />
                  <span>Exporter: {fromEmp.name}</span>
                </span>
                <span className="life-dim">
                  {tf.isInterEmpire ? '55% cost' : '100% cost'}
                </span>
              </button>
            )}
            {toEmp && toEmp.id !== fromEmp?.id && (
              <button
                className="btn btn-sm"
                style={{ justifyContent: 'space-between' }}
                onClick={() => onSelect({ type: 'empire', id: toEmp.id })}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="color-dot" style={{ background: toEmp.color }} />
                  <span>Importer: {toEmp.name}</span>
                </span>
                <span className="life-dim">45% cost</span>
              </button>
            )}
          </div>
        </div>

        <div className="section-card">
          <div className="section-title">
            <span>Hyperlane Shipping Corridor ({pathSystems.length} Systems)</span>
            <Navigation size={13} color={resMeta.color} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {pathSystems.map((ps, idx) => (
              <button
                key={`${ps.id}-${idx}`}
                className="btn btn-sm"
                style={{ justifyContent: 'space-between' }}
                onClick={() => onSelect({ type: 'system', id: ps.id })}
              >
                <span>
                  {idx === 0 ? 'Origin: ' : idx === pathSystems.length - 1 ? 'Dest: ' : `Transit ${idx}: `}
                  <strong>{ps.name}</strong>
                </span>
                <span className="life-dim">{ps.spectralClass}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
