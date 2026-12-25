import React, { useMemo, useState } from 'react';
import { useModal } from './useModal';
import { formatPeople, holdingText, nationOption } from './format';
import { WorldEditCard, type Edit } from './EditorPanels';
import { Crown, Globe2, Orbit, Pickaxe, Plus, Sparkles, X, Zap } from 'lucide-react';
import { PLANET_BIOME_PALETTE, SystemCanvas3D } from '../render/SystemCanvas3D';
import {
  ALL_RESOURCES,
  getPlanetHarvesters,
  isUninhabitablePlanet,
  RESOURCE_META,
} from '../sim/economy';
import { getSystemEmpireHoldings } from '../sim/ownership';
import { SPECTRAL_META } from '../sim/systems';
import { biomeLabel, splitWords } from '../sim/narrative';
import { holderText, localOffice } from '../sim/administration';
import { WorldMarket } from './FinancePanel';
import { WorldPanel } from './WorldPanel';
import { describeEffects, FEATURES, MOON_USES, moonWorld } from '../sim/features';
import { SPECIALTIES, specialtyName } from '../sim/specialties';
import { PopulationPanel } from './PopulationPanel';
import { worldBacking } from '../sim/factions';
import type { GalaxyData, Planet } from '../types/galaxy';
import { NationEmblem } from './NationEmblem';
import { PlanDialog } from './PlanDialog';
import { cityPlan, QUARTER_KEY } from '../render/cityPlan';
import { moonBasePlan, stationPlan } from '../render/stationPlan';
import { SurfaceMap, SurfacePanel, useSurface } from './SurfaceView';

interface SystemModalProps {
  onPrint: () => void;
  edit: Edit;
  galaxy: GalaxyData;
  systemId: string;
  showNationHalos: boolean;
  onClose: () => void;
  onRenamePlanet: (systemId: string, planetId: string, name: string) => void;
  onUpdatePlanetNotes: (systemId: string, planetId: string, notes: string) => void;
  onChangePlanetEmpire: (systemId: string, planetId: string, empireId: string | null) => void;
  onChangeStationEmpire: (systemId: string, stationId: string, empireId: string | null) => void;
  onAddStation: (systemId: string, empireId: string | null) => void;
  onBuildHarvester: (
    systemId: string,
    planetId: string,
    stationType: 'MiningHub' | 'EnergyHarvester',
    empireId: string | null
  ) => void;
}

export const SystemModal: React.FC<SystemModalProps> = ({
  onPrint,
  edit,
  galaxy,
  systemId,
  showNationHalos,
  onClose,
  onRenamePlanet,
  onUpdatePlanetNotes,
  onChangePlanetEmpire,
  onChangeStationEmpire,
  onAddStation,
  onBuildHarvester,
}) => {
  const sys = galaxy.systems.find((s) => s.id === systemId);
  // The world where most people live is the one most visitors come for
  const [selectedPlanetId, setSelectedPlanetId] = useState<string | null>(
    () => [...(sys?.planets ?? [])].sort((a, b) => b.populationBillions - a.populationBillions)[0]?.id ?? null
  );
  const [harvesterOwnerId, setHarvesterOwnerId] = useState<string>(
    sys?.empireId ?? galaxy.empires[0]?.id ?? ''
  );

  /** Whether the view has gone down from orbit to the surface */
  const [landed, setLanded] = useState(false);
  const [place, setPlace] = useState<string | null>(null);
  /** Set when the map shows a moon of the selected planet */
  const [moonId, setMoonId] = useState<string | null>(null);
  const body = sys?.planets.find((p) => p.id === selectedPlanetId) ?? sys?.planets[0];
  const moon = body?.moons.find((m) => m.id === moonId);
  const world = useMemo(() => (moon && body ? moonWorld(moon, body) : body), [moon, body]);
  const surface = useSurface(world, landed);
  /** The city, station, or moon base whose plan is open */
  const [inside, setInside] = useState<{ kind: 'city' | 'station' | 'base'; id: string } | null>(null);
  const plan = useMemo(() => {
    if (!sys || !inside) return null;
    if (inside.kind === 'station') {
      const st = sys.stations.find((x) => x.id === inside.id);
      return st ? stationPlan(galaxy, sys, st) : null;
    }
    if (inside.kind === 'base') {
      const at = sys.planets.find((p) => p.moons.some((m) => m.id === inside.id));
      return at ? moonBasePlan(galaxy, at, at.moons.find((m) => m.id === inside.id)!) : null;
    }
    const city = surface?.places.find((p) => p.id === inside.id);
    return city && body && surface ? cityPlan(galaxy, body, surface, city) : null;
  }, [galaxy, sys, body, surface, inside]);

  // Escape first comes back up from a planet's surface
  const box = useModal(() => (landed ? setLanded(false) : onClose()));

  if (!sys) return null;

  const land = (to: string | null = null) => {
    setMoonId(to);
    setPlace(null);
    setLanded(true);
  };
  const renamePlace = (placeId: string, name: string) =>
    edit(
      'rename a place',
      (g) => ({
        ...g,
        systems: g.systems.map((s) =>
          s.id === sys.id
            ? { ...s, planets: s.planets.map((p) =>
                p.id !== body?.id ? p
                : moon ? { ...p, moons: p.moons.map((m) => (m.id === moon.id ? { ...m, placeNames: { ...m.placeNames, [placeId]: name } } : m)) }
                : { ...p, placeNames: { ...p.placeNames, [placeId]: name } }
              ) }
            : s
        ),
      }),
      `place-${world?.id}-${placeId}`
    );

  const meta = SPECTRAL_META[sys.spectralClass];
  const holdings = getSystemEmpireHoldings(sys);
  const isShared = holdings.length >= 2;
  const emp = sys.empireId ? galaxy.empires.find((e) => e.id === sys.empireId) : null;
  const selectedPlanet: Planet | undefined =
    sys.planets.find((p) => p.id === selectedPlanetId) ?? sys.planets[0];
  const selectedPlanetEmp = selectedPlanet?.colonyEmpireId
    ? galaxy.empires.find((e) => e.id === selectedPlanet.colonyEmpireId) ?? null
    : null;
  const selectedPlanetSp = selectedPlanetEmp
    ? galaxy.species.find((s) => s.id === selectedPlanetEmp.speciesId) ?? null
    : null;

  const quad = galaxy.quadrants.find((q) => q.id === sys.quadrantId);
  const ss = galaxy.superSectors.find((x) => x.id === sys.superSectorId);
  const sec = galaxy.sectors.find((x) => x.id === sys.sectorId);
  const sub = galaxy.subSectors.find((x) => x.id === sys.subSectorId);

  return (
    <>
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={box} className="modal-window" role="dialog" aria-modal="true" aria-label={`${sys.name} system`} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Orbit size={18} color={meta.color} style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 className="dialog-title">{sys.name} System</h2>
                {sys.isCapital && <Crown size={14} color="#fbbf24" />}
                <span className="chip" style={{ color: meta.color }}>
                  {meta.label}
                </span>
                {isShared && (
                  <span
                    className="chip"
                    style={{
                      borderColor: '#f59e0b',
                      color: '#fef08a',
                      background: 'rgba(245, 158, 11, 0.16)',
                    }}
                  >
                    Shared System ({holdings.length} Nations)
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                <span>
                  {quad?.name} › {ss?.name} › {sec?.name} › {sub?.name}
                </span>
                {holdings.length === 0 ? (
                  <span>· Unclaimed</span>
                ) : (
                  holdings.map((h) => {
                    const he = galaxy.empires.find((e) => e.id === h.empireId);
                    if (!he) return null;
                    const hsp = galaxy.species.find((s) => s.id === he.speciesId);
                    return (
                      <span
                        key={h.empireId}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '1px 6px',
                          borderRadius: 99,
                          background: `${he.color}22`,
                          border: `1px solid ${he.color}77`,
                          color: '#f8fafc',
                          fontSize: 11,
                        }}
                      >
                        <NationEmblem empire={he} species={hsp} size={14} />
                        <strong>{he.name}</strong>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          ({holdingText(h.planetCount, h.stationCount)})
                        </span>
                      </span>
                    );
                  })
                )}
              </div>
            </div>
          </div>
          <div className="dialog-tools">
            <button className="btn" onClick={onPrint}>
              Printable sheet
            </button>
            <button className="btn btn-icon" onClick={onClose} aria-label="Close system view">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {/* Left: Interactive 3D Orbital Orrery */}
          {landed && world ? (
            surface ? (
              <SurfaceMap planet={world} surface={surface} picked={place} onPick={setPlace} onLeave={() => { setLanded(false); setMoonId(null); }} />
            ) : (
              <div className="system-canvas-wrap surface-loading">Generating surface for {world.name}…</div>
            )
          ) : (
            <SystemCanvas3D
              galaxy={galaxy}
              system={sys}
              selectedPlanetId={selectedPlanet?.id ?? null}
              showNationHalos={showNationHalos}
              onSelectPlanet={setSelectedPlanetId}
              onLand={() => land()}
            />
          )}

          {/* Right: Planet & Station Details */}
          <div className="system-details-pane">
            {landed && moon && <div className="section-title"><span>{moon.name}, moon of {body!.name}</span></div>}
            {landed && surface && <SurfacePanel surface={surface} picked={place} onPick={setPlace} onRename={renamePlace} onEnter={(p) => setInside(p.kind === 'outpost' ? { kind: 'base', id: moon!.id } : { kind: 'city', id: p.id })} canEnter={(p) => (moon ? p.kind === 'outpost' && !!moon.use : p.kind === 'city' || p.kind === 'capital')} />}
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
                    {selectedPlanet.specialty && (
                      <span className="chip" style={{ borderColor: `rgb(${SPECIALTIES[selectedPlanet.specialty.kind].hue.join()})` }}>
                        {specialtyName(selectedPlanet.specialty.kind, selectedPlanet.biome)}
                      </span>
                    )}
                  </div>
                  <input
                    aria-label="World name"
                    className="input"
                    style={{ fontSize: 15, fontWeight: 700 }}
                    value={selectedPlanet.name}
                    onChange={(e) => onRenamePlanet(sys.id, selectedPlanet.id, e.target.value)}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    Orbit {selectedPlanet.orbitRadiusAU} AU · Size {selectedPlanet.size}
                    {selectedPlanet.isHomeworld ? ' · ★ Sapient Homeworld' : ''}
                  </div>

                  {/* Per-Planet Ownership OR Uninhabitable Orbital Harvesting Controls */}
                  {isUninhabitablePlanet(selectedPlanet) ? (
                    (() => {
                      const activeHarvesters = getPlanetHarvesters(sys, selectedPlanet.id);
                      const ownerId = harvesterOwnerId || emp?.id || galaxy.empires[0]?.id || '';
                      return (
                        <div
                          style={{
                            marginTop: 4,
                            padding: '7px 8px',
                            borderRadius: 6,
                            background: 'rgba(245, 158, 11, 0.09)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: 11,
                            }}
                          >
                            <strong style={{ color: '#fde68a' }}>
                              Uninhabitable Body — Orbital Harvesting
                            </strong>
                            <span style={{ fontSize: 11, color: activeHarvesters.length > 0 ? '#4ade80' : '#fbbf24' }}>
                              {activeHarvesters.length > 0
                                ? `${activeHarvesters.length} Active Station${activeHarvesters.length > 1 ? 's' : ''}`
                                : 'Station Required'}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            Deposits: <strong style={{ color: '#f97316' }}>{selectedPlanet.economy.capacity.ore.toFixed(1)} Ore</strong> ·{' '}
                            <strong style={{ color: '#facc15' }}>{selectedPlanet.economy.capacity.energy.toFixed(1)} Energy</strong>
                            {activeHarvesters.length === 0
                              ? ' (build an orbital harvester to extract)'
                              : ` · Harvesting +${selectedPlanet.economy.production.ore.toFixed(1)} Ore, +${selectedPlanet.economy.production.energy.toFixed(1)} Energy`}
                          </div>
                          <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                            <select
                              aria-label="Nation that builds"
                              className="select"
                              style={{ flex: 1, minWidth: 110, height: 24, fontSize: 11, padding: '0 6px' }}
                              value={ownerId}
                              onChange={(e) => setHarvesterOwnerId(e.target.value)}
                            >
                              {galaxy.empires.map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.name}
                                </option>
                              ))}
                            </select>
                            <button
                              className="btn btn-sm"
                              disabled={!ownerId}
                              onClick={() =>
                                onBuildHarvester(sys.id, selectedPlanet.id, 'MiningHub', ownerId || null)
                              }
                              title="Build Orbital Mining Hub around this body (100% Ore, 55% Energy)"
                            >
                              <Pickaxe size={11} /> Mining Hub
                            </button>
                            <button
                              className="btn btn-sm"
                              disabled={!ownerId}
                              onClick={() =>
                                onBuildHarvester(sys.id, selectedPlanet.id, 'EnergyHarvester', ownerId || null)
                              }
                              title="Build Orbital Energy Harvester around this body (100% Energy, 55% Ore)"
                            >
                              <Zap size={11} /> Energy Rig
                            </button>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="field-row" style={{ marginTop: 4 }}>
                      <span className="field-label">Planetary Control</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {selectedPlanetEmp && (
                          <NationEmblem
                            empire={selectedPlanetEmp}
                            species={selectedPlanetSp}
                            size={22}
                          />
                        )}
                        <select
                          aria-label="Nation that holds this world"
                          className="select"
                          style={{ flex: 1, minWidth: 0 }}
                          value={selectedPlanet.colonyEmpireId ?? ''}
                          onChange={(e) =>
                            onChangePlanetEmpire(sys.id, selectedPlanet.id, e.target.value || null)
                          }
                        >
                          <option value="">Unclaimed / Independent</option>
                          {galaxy.empires.map((e) => (
                            <option key={e.id} value={e.id}>
                              {nationOption(e)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {selectedPlanetEmp && !selectedPlanetEmp.crisisId && (() => {
                    const o = localOffice(galaxy, selectedPlanetEmp, sys, selectedPlanet);
                    return (
                      <div style={{ fontSize: 12 }} title={o.duty}>
                        <span className="life-dim">Governor:</span> {holderText(o.holder)}
                      </div>
                    );
                  })()}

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
                          ? formatPeople(selectedPlanet.populationBillions)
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

                  {selectedPlanet.colonyEmpireId && selectedPlanet.demographics && (
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      People:{' '}
                      {Object.entries(selectedPlanet.demographics)
                        .sort((a, b) => b[1] - a[1])
                        .map(([id, share]) => `${galaxy.species.find((s) => s.id === id)?.name ?? 'Unknown'} ${Math.round(share * 100)}%`)
                        .join(', ')}
                      {selectedPlanet.faithId && (
                        <> · Faith: {galaxy.faiths?.find((f) => f.id === selectedPlanet.faithId)?.name}</>
                      )}
                      {(() => {
                        const owner = galaxy.empires.find((e) => e.id === selectedPlanet.colonyEmpireId);
                        const [top] = owner ? worldBacking(owner, selectedPlanet, sys, galaxy.systems.find((s) => s.id === owner.capitalSystemId)) : [];
                        return top && <> · Leans toward: {top.faction.name} ({Math.round(top.share * 100)}%)</>;
                      })()}
                    </div>
                  )}

                  {selectedPlanet.colonyEmpireId && selectedPlanet.society && selectedPlanet.populationBillions > 0 && (
                    <PopulationPanel society={selectedPlanet.society} total={selectedPlanet.populationBillions} />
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

                <WorldMarket galaxy={galaxy} system={sys} planet={selectedPlanet} />
                <WorldPanel planet={selectedPlanet} />

                {/* Planetary Economy & Food Sustainability Table */}
                {selectedPlanet.economy && (
                  <div className="section-card" style={{ gap: 6 }}>
                    <div className="section-title">
                      <span>Planetary Economy</span>
                      <span style={{ fontSize: 11, color: '#4ade80' }}>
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
                        <tr style={{ color: 'var(--text-muted)', textAlign: 'right', fontSize: 11 }}>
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
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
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
                      <div key={m.id} className="moon-row">
                        <div>
                          <strong>{m.name}</strong>
                          <div className="life-dim">
                            {biomeLabel(m.biome)} · {m.radiusKm.toLocaleString('en-US')} km
                            {m.ore !== undefined || m.energy !== undefined ? ` · Ore ${m.ore ?? 0}, energy ${m.energy ?? 0}` : ''}
                          </div>
                          {m.use && (
                            <div className="world-effect" title={MOON_USES[m.use].what}>
                              {m.useName}, {MOON_USES[m.use].label.toLowerCase()} since Year {m.useSince} ({describeEffects(MOON_USES[m.use].fx)})
                            </div>
                          )}
                          {m.feature && <div className="life-dim" title={FEATURES[m.feature].note}>{FEATURES[m.feature].name}</div>}
                        </div>
                        <button className="btn btn-sm" aria-label={`Map of ${m.name}`} onClick={() => land(m.id)}>Map</button>
                        {m.use && <button className="btn btn-sm" aria-label={`Plan of ${m.useName ?? m.name}`} onClick={() => setInside({ kind: 'base', id: m.id })}>Plan</button>}
                      </div>
                    ))
                  )}
                </div>

                <div className="section-card gm-only">
                  <div className="section-title">World Notes</div>
                  <textarea
                    aria-label="World notes"
                    className="textarea"
                    rows={3}
                    placeholder="Add notes for this planet..."
                    value={selectedPlanet.notes}
                    onChange={(e) =>
                      onUpdatePlanetNotes(sys.id, selectedPlanet.id, e.target.value)
                    }
                  />
                </div>
              </>
            )}

            <WorldEditCard system={sys} planet={selectedPlanet} owner={galaxy.empires.find((e) => e.id === selectedPlanet?.colonyEmpireId)} edit={edit} year={galaxy.currentYear} onSelectPlanet={setSelectedPlanetId} />

            <div className="section-card">
              <div className="section-title">
                <span>Orbital Installations ({sys.stations.length})</span>
                <button
                  className="btn btn-sm"
                  onClick={() => onAddStation(sys.id, emp?.id ?? galaxy.empires[0]?.id ?? null)}
                  title="Construct a new orbital installation in this system"
                >
                  <Plus size={11} /> Add
                </button>
              </div>
              {sys.stations.length === 0 ? (
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  No orbital stations. Add one to establish a multi-nation enclave or outpost.
                </div>
              ) : (
                sys.stations.map((st) => {
                  const stEmp = st.empireId
                    ? galaxy.empires.find((e) => e.id === st.empireId) ?? null
                    : null;
                  const stSp = stEmp
                    ? galaxy.species.find((s) => s.id === stEmp.speciesId) ?? null
                    : null;
                  const targetPl = st.targetPlanetId
                    ? sys.planets.find((p) => p.id === st.targetPlanetId) ?? null
                    : null;
                  return (
                    <div
                      key={st.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        padding: '5px 0',
                        borderTop: '1px solid rgba(110,148,224,0.12)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: 11,
                          color: stEmp ? stEmp.color : '#fde68a',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {stEmp && <NationEmblem empire={stEmp} species={stSp} size={16} />}
                          <strong>{st.name}</strong>
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="chip">{splitWords(st.type)}</span>
                          <button className="btn btn-sm" aria-label={`Plan of ${st.name}`} onClick={() => setInside({ kind: 'station', id: st.id })}>Plan</button>
                        </span>
                      </div>
                      {targetPl && (
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          Orbiting <strong>{targetPl.name}</strong> ({biomeLabel(targetPl.biome)}) ·{' '}
                          <span style={{ color: '#f97316' }}>
                            +{targetPl.economy.production.ore.toFixed(1)} Ore
                          </span>{' '}
                          ·{' '}
                          <span style={{ color: '#facc15' }}>
                            +{targetPl.economy.production.energy.toFixed(1)} Energy
                          </span>
                        </div>
                      )}
                      <select
                        aria-label="Nation that holds this station"
                        className="select"
                        style={{ height: 24, fontSize: 11, padding: '0 6px' }}
                        value={st.empireId ?? ''}
                        onChange={(e) =>
                          onChangeStationEmpire(sys.id, st.id, e.target.value || null)
                        }
                      >
                        <option value="">Independent / Unowned</option>
                        {galaxy.empires.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
    {plan && (
      <PlanDialog
        key={inside!.id}
        plan={plan}
        legend={inside!.kind === 'city' ? QUARTER_KEY : undefined}
        onRename={inside!.kind === 'city' ? renamePlace : undefined}
        onClose={() => setInside(null)}
      />
    )}
    </>
  );
};
