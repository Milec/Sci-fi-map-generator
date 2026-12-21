import React, { useState } from 'react';
import { Crown, Globe2, Orbit, Sparkles, X } from 'lucide-react';
import { PLANET_BIOME_PALETTE, SystemCanvas3D } from '../render/SystemCanvas3D';
import { ALL_RESOURCES, RESOURCE_META } from '../sim/economy';
import { SPECTRAL_META } from '../sim/systems';
import type { GalaxyData, Planet } from '../types/galaxy';

interface SystemModalProps {
  galaxy: GalaxyData;
  systemId: string;
  showNationHalos: boolean;
  onClose: () => void;
  onRenamePlanet: (systemId: string, planetId: string, name: string) => void;
  onUpdatePlanetNotes: (systemId: string, planetId: string, notes: string) => void;
}

export const SystemModal: React.FC<SystemModalProps> = ({
  galaxy,
  systemId,
  showNationHalos,
  onClose,
  onRenamePlanet,
  onUpdatePlanetNotes,
}) => {
  const sys = galaxy.systems.find((s) => s.id === systemId);
  const [selectedPlanetId, setSelectedPlanetId] = useState<string | null>(
    sys?.planets[0]?.id ?? null
  );

  if (!sys) return null;

  const meta = SPECTRAL_META[sys.spectralClass];
  const emp = sys.empireId ? galaxy.empires.find((e) => e.id === sys.empireId) : null;
  const selectedPlanet: Planet | undefined =
    sys.planets.find((p) => p.id === selectedPlanetId) ?? sys.planets[0];

  const quad = galaxy.quadrants.find((q) => q.id === sys.quadrantId);
  const ss = galaxy.superSectors.find((x) => x.id === sys.superSectorId);
  const sec = galaxy.sectors.find((x) => x.id === sys.sectorId);
  const sub = galaxy.subSectors.find((x) => x.id === sys.subSectorId);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Orbit size={18} color={meta.color} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{sys.name} System</span>
                {sys.isCapital && <Crown size={14} color="#fbbf24" />}
                <span className="chip" style={{ color: meta.color }}>
                  {meta.label}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {quad?.name} › {ss?.name} › {sec?.name} › {sub?.name}
                {emp ? ` · Controlled by ${emp.name}` : ' · Unclaimed'}
              </div>
            </div>
          </div>
          <button className="btn btn-icon" onClick={onClose} title="Close System View">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Left: Interactive 3D Orbital Orrery */}
          <SystemCanvas3D
            galaxy={galaxy}
            system={sys}
            selectedPlanetId={selectedPlanet?.id ?? null}
            showNationHalos={showNationHalos}
            onSelectPlanet={setSelectedPlanetId}
          />

          {/* Right: Planet & Station Details */}
          <div className="system-details-pane">
            {selectedPlanet && (
              <>
                <div className="section-card">
                  <div className="section-title">
                    <span>Selected World</span>
                    <span
                      className="chip"
                      style={
                        selectedPlanet.biome === 'Ecumenopolis'
                          ? { borderColor: '#f59e0b', color: '#fef08a' }
                          : undefined
                      }
                    >
                      {PLANET_BIOME_PALETTE[selectedPlanet.biome]?.label ?? selectedPlanet.biome}
                    </span>
                  </div>
                  <input
                    className="input"
                    style={{ fontSize: 15, fontWeight: 700 }}
                    value={selectedPlanet.name}
                    onChange={(e) => onRenamePlanet(sys.id, selectedPlanet.id, e.target.value)}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    Orbit {selectedPlanet.orbitRadiusAU} AU · Size {selectedPlanet.size}
                    {selectedPlanet.isHomeworld ? ' · ★ Sapient Homeworld' : ''}
                  </div>

                  <div className="stat-grid">
                    <div className="stat-box">
                      <div className="stat-label">Surface Temp</div>
                      <div className="stat-value">
                        {selectedPlanet.temperatureK} K ({selectedPlanet.temperatureK - 273}°C)
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Gravity & Atmo</div>
                      <div className="stat-value">
                        {selectedPlanet.gravityG}g · {selectedPlanet.atmosphere}
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Habitability</div>
                      <div
                        className="stat-value"
                        style={{
                          color:
                            selectedPlanet.habitability >= 60
                              ? '#34d399'
                              : selectedPlanet.habitability >= 30
                              ? '#fbbf24'
                              : '#94a3b8',
                        }}
                      >
                        {selectedPlanet.habitability}% · {selectedPlanet.hydrospherePct}% H₂O
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Population</div>
                      <div className="stat-value">
                        {selectedPlanet.populationBillions > 0
                          ? `${selectedPlanet.populationBillions}B`
                          : 'Uninhabited'}
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Biosphere</div>
                      <div className="stat-value">{selectedPlanet.biosphere}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">Tech Age</div>
                      <div className="stat-value">{selectedPlanet.techAge}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, fontSize: 11, color: 'var(--text-secondary)' }}>
                    <span>Minerals: <strong>{selectedPlanet.minerals}</strong></span>
                    <span>Energy: <strong>{selectedPlanet.energy}</strong></span>
                    <span>Research: <strong>{selectedPlanet.research}</strong></span>
                  </div>

                  {selectedPlanet.anomaly && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: 'rgba(139, 92, 246, 0.16)',
                        border: '1px solid rgba(139, 92, 246, 0.4)',
                        color: '#ddd6fe',
                        fontSize: 11,
                      }}
                    >
                      <Sparkles size={13} /> Anomaly: {selectedPlanet.anomaly}
                    </div>
                  )}

                  {selectedPlanet.nativeSpeciesId && (
                    <div style={{ fontSize: 11, color: '#bae6fd' }}>
                      Native Species:{' '}
                      <strong>
                        {galaxy.species.find((s) => s.id === selectedPlanet.nativeSpeciesId)?.name}
                      </strong>
                    </div>
                  )}
                </div>

                {/* Planetary Economy & Food Sustainability Table */}
                {selectedPlanet.economy && (
                  <div className="section-card" style={{ gap: 6 }}>
                    <div className="section-title">
                      <span>Planetary Economy</span>
                      <span style={{ fontSize: 10, color: '#4ade80' }}>
                        Food Cap: {selectedPlanet.economy.foodSustainedPop.toFixed(1)}B
                      </span>
                    </div>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: 11,
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <thead>
                        <tr style={{ color: 'var(--text-muted)', textAlign: 'right', fontSize: 10 }}>
                          <th style={{ textAlign: 'left', paddingBottom: 4 }}>Resource</th>
                          <th style={{ paddingBottom: 4 }}>Cap</th>
                          <th style={{ paddingBottom: 4 }}>Prod</th>
                          <th style={{ paddingBottom: 4 }}>Cons</th>
                          <th style={{ paddingBottom: 4 }}>Trade</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ALL_RESOURCES.map((res) => {
                          const metaRes = RESOURCE_META[res];
                          const cap = selectedPlanet.economy.capacity[res];
                          const prod = selectedPlanet.economy.production[res];
                          const cons = selectedPlanet.economy.consumption[res];
                          const tr = selectedPlanet.economy.tradeNet[res];
                          return (
                            <tr
                              key={res}
                              style={{ borderTop: '1px solid rgba(110,148,224,0.12)' }}
                            >
                              <td
                                style={{
                                  padding: '3px 0',
                                  color: metaRes.color,
                                  fontFamily: 'var(--font-sans)',
                                  fontWeight: 600,
                                }}
                              >
                                {metaRes.short}
                              </td>
                              <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                                {cap.toFixed(1)}
                              </td>
                              <td style={{ textAlign: 'right', color: '#e6eefc' }}>
                                {prod.toFixed(1)}
                              </td>
                              <td style={{ textAlign: 'right', color: '#fca5a5' }}>
                                {cons > 0 ? `-${cons.toFixed(1)}` : '0.0'}
                              </td>
                              <td
                                style={{
                                  textAlign: 'right',
                                  color: tr > 0.05 ? '#4ade80' : tr < -0.05 ? '#fbbf24' : 'var(--text-muted)',
                                }}
                              >
                                {tr > 0.05 ? `+${tr.toFixed(1)}` : tr < -0.05 ? tr.toFixed(1) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {/* Hyperlane Trade Routes linked to this Star System */}
                    {(() => {
                      const sysRoutes = galaxy.tradeRoutes.filter(
                        (tr) => tr.fromSystemId === sys.id || tr.toSystemId === sys.id
                      );
                      if (sysRoutes.length === 0) return null;
                      return (
                        <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                            Active Hyperlane Shipments ({sysRoutes.length})
                          </div>
                          {sysRoutes.slice(0, 5).map((tr) => {
                            const incoming = tr.toSystemId === sys.id;
                            const peerId = incoming ? tr.fromSystemId : tr.toSystemId;
                            const peer = galaxy.systems.find((s) => s.id === peerId);
                            const rm = RESOURCE_META[tr.resource];
                            const hops = Math.max(1, (tr.path?.length ?? 2) - 1);
                            return (
                              <div
                                key={tr.id}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  fontSize: 11,
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                <span style={{ color: rm.color, fontWeight: 600 }}>
                                  {incoming ? '← +' : '→ -'}
                                  {tr.amount.toFixed(1)} {rm.short}
                                </span>
                                <span>
                                  {incoming ? 'from' : 'to'} {peer?.name ?? peerId} ({hops}h)
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div className="section-card">
                  <div className="section-title">
                    <span>Moons ({selectedPlanet.moons.length})</span>
                    <Globe2 size={12} />
                  </div>
                  {selectedPlanet.moons.length === 0 ? (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>No natural satellites</div>
                  ) : (
                    selectedPlanet.moons.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <span>{m.name}</span>
                        <span>
                          {m.biome} · {m.radiusKm} km
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="section-card">
                  <div className="section-title">World Notes</div>
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder="Record custom worldbuilding lore for this planet..."
                    value={selectedPlanet.notes}
                    onChange={(e) =>
                      onUpdatePlanetNotes(sys.id, selectedPlanet.id, e.target.value)
                    }
                  />
                </div>
              </>
            )}

            {sys.stations.length > 0 && (
              <div className="section-card">
                <div className="section-title">Orbital Installations ({sys.stations.length})</div>
                {sys.stations.map((st) => (
                  <div
                    key={st.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 11,
                      color: '#fde68a',
                    }}
                  >
                    <span>{st.name}</span>
                    <span className="chip">{st.type}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
