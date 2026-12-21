import React, { useState } from 'react';
import { Crown, Globe2, Orbit, Sparkles, X } from 'lucide-react';
import { ALL_RESOURCES, RESOURCE_META } from '../sim/economy';
import { SPECTRAL_META } from '../sim/systems';
import type { GalaxyData, Planet, PlanetBiome } from '../types/galaxy';

interface SystemModalProps {
  galaxy: GalaxyData;
  systemId: string;
  showNationHalos: boolean;
  onClose: () => void;
  onRenamePlanet: (systemId: string, planetId: string, name: string) => void;
  onUpdatePlanetNotes: (systemId: string, planetId: string, notes: string) => void;
}

const BIOME_COLORS: Record<PlanetBiome, { fill: string; stroke: string; label: string }> = {
  // Dry Habitable
  Desert: { fill: '#f59e0b', stroke: '#fde68a', label: 'Desert World' },
  Arid: { fill: '#d97706', stroke: '#fed7aa', label: 'Arid World' },
  Savanna: { fill: '#eab308', stroke: '#fef08a', label: 'Savanna World' },
  // Wet Habitable
  Ocean: { fill: '#0ea5e9', stroke: '#7dd3fc', label: 'Ocean World' },
  Continental: { fill: '#22c55e', stroke: '#38bdf8', label: 'Continental World' },
  Tropical: { fill: '#10b981', stroke: '#6ee7b7', label: 'Tropical World' },
  // Cold Habitable
  Arctic: { fill: '#cbd5e1', stroke: '#f8fafc', label: 'Arctic World' },
  Alpine: { fill: '#78716c', stroke: '#e2e8f0', label: 'Alpine World' },
  Tundra: { fill: '#94a3b8', stroke: '#cbd5e1', label: 'Tundra World' },
  // Special / Rare / Constructed
  Gaia: { fill: '#14b8a6', stroke: '#a7f3d0', label: 'Gaia World' },
  Tomb: { fill: '#6b7280', stroke: '#a3e635', label: 'Tomb World' },
  Relic: { fill: '#8b5cf6', stroke: '#ddd6fe', label: 'Relic World' },
  Ecumenopolis: { fill: '#f59e0b', stroke: '#fef08a', label: 'Ecumenopolis' },
  // Uninhabitable
  Molten: { fill: '#dc2626', stroke: '#facc15', label: 'Molten World' },
  Toxic: { fill: '#84cc16', stroke: '#bef264', label: 'Toxic World' },
  Barren: { fill: '#64748b', stroke: '#94a3b8', label: 'Barren World' },
  BarrenCold: { fill: '#475569', stroke: '#94a3b8', label: 'Barren World (Cold)' },
  Frozen: { fill: '#67e8f9', stroke: '#cffafe', label: 'Frozen World' },
  GasGiant: { fill: '#d97706', stroke: '#fed7aa', label: 'Gas Giant' },
  IceGiant: { fill: '#06b6d4', stroke: '#a5f3fc', label: 'Ice Giant' },
  Shattered: { fill: '#991b1b', stroke: '#fb923c', label: 'Shattered World' },
};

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

  const cx = 310;
  const cy = 310;
  const maxOrbitPx = 265;
  const count = Math.max(1, sys.planets.length);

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
          {/* Left: Interactive SVG Orbital Diagram */}
          <div className="system-canvas-wrap">
            <svg viewBox="0 0 620 620" style={{ width: '100%', height: '100%' }}>
              <defs>
                <radialGradient id="starGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={meta.color} stopOpacity="1" />
                  <stop offset="40%" stopColor={meta.glow} stopOpacity="0.65" />
                  <stop offset="100%" stopColor={meta.glow} stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Habitable zone subtle green band */}
              <circle
                cx={cx}
                cy={cy}
                r={maxOrbitPx * 0.48}
                fill="none"
                stroke="rgba(16, 185, 129, 0.14)"
                strokeWidth={maxOrbitPx * 0.22}
              />

              {/* Central Star */}
              <circle cx={cx} cy={cy} r={54} fill="url(#starGlow)" />
              <circle
                cx={cx}
                cy={cy}
                r={sys.spectralClass === 'BlackHole' ? 18 : 22}
                fill={sys.spectralClass === 'BlackHole' ? '#05030a' : meta.color}
                stroke={sys.spectralClass === 'BlackHole' ? '#c084fc' : 'none'}
                strokeWidth={2.5}
              />

              {/* Orbits & Planets */}
              {sys.planets.map((p, idx) => {
                const orbitR = 58 + ((idx + 1) / (count + 0.3)) * (maxOrbitPx - 58);
                const px = cx + Math.cos(p.angle) * orbitR;
                const py = cy + Math.sin(p.angle) * orbitR;
                const pr = 5.5 + Math.min(14, (p.size / 36) * 13);
                const colors = BIOME_COLORS[p.biome] ?? BIOME_COLORS.Barren;
                const isSel = selectedPlanet?.id === p.id;
                const colEmp = p.colonyEmpireId
                  ? galaxy.empires.find((e) => e.id === p.colonyEmpireId)
                  : null;

                return (
                  <g
                    key={p.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedPlanetId(p.id)}
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={orbitR}
                      fill="none"
                      stroke={isSel ? 'rgba(76, 201, 240, 0.55)' : 'rgba(148, 179, 232, 0.2)'}
                      strokeWidth={isSel ? 1.5 : 1}
                      strokeDasharray={p.habitability >= 55 ? undefined : '4 4'}
                    />

                    {/* Colony / Homeworld nation halo (toggleable, off by default) */}
                    {showNationHalos && colEmp && (
                      <circle
                        cx={px}
                        cy={py}
                        r={pr + 6}
                        fill="none"
                        stroke={colEmp.color}
                        strokeWidth={2}
                      />
                    )}

                    {isSel && (
                      <circle
                        cx={px}
                        cy={py}
                        r={pr + 10}
                        fill="none"
                        stroke="#4cc9f0"
                        strokeWidth={1.6}
                        strokeDasharray="3 3"
                      />
                    )}

                    {/* Rings */}
                    {p.hasRings && (
                      <ellipse
                        cx={px}
                        cy={py}
                        rx={pr * 1.9}
                        ry={pr * 0.55}
                        fill="none"
                        stroke="rgba(226, 232, 240, 0.5)"
                        strokeWidth={2}
                        transform={`rotate(-18 ${px} ${py})`}
                      />
                    )}

                    {/* Planet Body */}
                    <circle
                      cx={px}
                      cy={py}
                      r={pr}
                      fill={colors.fill}
                      stroke={colors.stroke}
                      strokeWidth={p.biome === 'Ecumenopolis' ? 2.2 : 1.5}
                    />

                    {/* Ecumenopolis city-lights orbital grid */}
                    {p.biome === 'Ecumenopolis' && (
                      <>
                        <circle
                          cx={px}
                          cy={py}
                          r={pr * 0.58}
                          fill="none"
                          stroke="#fef9c3"
                          strokeWidth={1}
                          strokeDasharray="2 2"
                        />
                        <circle cx={px} cy={py} r={pr * 0.22} fill="#fef08a" />
                      </>
                    )}

                    {/* Moons */}
                    {p.moons.map((m, mi) => {
                      const ma = mi * 1.9 + 0.6;
                      const mr = pr + 6 + mi * 3;
                      return (
                        <circle
                          key={m.id}
                          cx={px + Math.cos(ma) * mr}
                          cy={py + Math.sin(ma) * mr}
                          r={2.2}
                          fill="#cbd5e1"
                        />
                      );
                    })}

                    {/* Planet Label */}
                    <text
                      x={px}
                      y={py + pr + 14}
                      textAnchor="middle"
                      fill={isSel ? '#ffffff' : '#cbd5e1'}
                      fontSize={10}
                      fontWeight={isSel ? 700 : 500}
                    >
                      {p.name}
                    </text>
                  </g>
                );
              })}

              {/* Space Stations */}
              {sys.stations.map((st, si) => {
                const sr = 95 + si * 38;
                const sx = cx + Math.cos(st.angle) * sr;
                const sy = cy + Math.sin(st.angle) * sr;
                return (
                  <g key={st.id}>
                    <rect
                      x={sx - 5}
                      y={sy - 5}
                      width={10}
                      height={10}
                      fill="#f59e0b"
                      stroke="#fff"
                      strokeWidth={1}
                      transform={`rotate(45 ${sx} ${sy})`}
                    />
                    <text
                      x={sx}
                      y={sy - 10}
                      textAnchor="middle"
                      fill="#fde68a"
                      fontSize={9}
                    >
                      {st.type}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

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
                      {BIOME_COLORS[selectedPlanet.biome]?.label ?? selectedPlanet.biome}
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
