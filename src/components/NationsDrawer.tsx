import React, { useMemo, useState } from 'react';
import {
  Crown,
  Dice5,
  Flag,
  Globe2,
  MapPin,
  Orbit,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { ALL_RESOURCES, RESOURCE_META } from '../sim/economy';
import { getSystemEmpires } from '../sim/ownership';
import type {
  Empire,
  EmpireStatus,
  GalaxyData,
  HistoryEvent,
} from '../types/galaxy';
import { NationEmblem } from './NationEmblem';

interface NationsDrawerProps {
  galaxy: GalaxyData;
  displayYear: number;
  initialEmpireId?: string | null;
  onFocusSystem: (systemId: string) => void;
  onOpenSystem: (systemId: string) => void;
  onJumpToEvent: (event: HistoryEvent) => void;
  onRenameEmpire: (empireId: string, name: string) => void;
  onChangeEmpireColor: (empireId: string, color: string) => void;
  onRerollEmblem: (empireId: string) => void;
  onClose: () => void;
}

type SortKey = 'population' | 'systems' | 'age' | 'fleet';

interface EnrichedNation {
  empire: Empire;
  ageYears: number;
  systemCount: number;
  sharedSystemCount: number;
  galaxySharePct: number;
  powerRank: string;
  colonizedWorlds: number;
  ecumenopolisCount: number;
  populationBillions: number;
  stationsCount: number;
  capitalSystemName: string;
  homeworldName: string;
  quadrantNames: string[];
  speciesName: string;
}

export const NationsDrawer: React.FC<NationsDrawerProps> = ({
  galaxy,
  displayYear,
  initialEmpireId,
  onFocusSystem,
  onOpenSystem,
  onJumpToEvent,
  onRenameEmpire,
  onChangeEmpireColor,
  onRerollEmblem,
  onClose,
}) => {
  const [statusFilter, setStatusFilter] = useState<EmpireStatus | 'All'>('All');
  const [sortBy, setSortBy] = useState<SortKey>('population');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    initialEmpireId ?? galaxy.empires[0]?.id ?? null
  );

  const nations: EnrichedNation[] = useMemo(() => {
    const quadMap = new Map(galaxy.quadrants.map((q) => [q.id, q.name]));
    const spMap = new Map(galaxy.species.map((s) => [s.id, s]));
    const totalClaimed = Math.max(1, galaxy.systems.filter((s) => s.empireId !== null).length);

    return galaxy.empires.map((emp) => {
      const presentSystems = galaxy.systems.filter((s) => getSystemEmpires(s).includes(emp.id));
      const sharedSystemCount = presentSystems.filter((s) => getSystemEmpires(s).length >= 2).length;
      const galaxySharePct = Math.round((presentSystems.length / totalClaimed) * 100);
      const powerRank =
        emp.status === 'Extinct'
          ? 'Extinct'
          : emp.status === 'Fallen'
          ? 'Fallen Empire'
          : galaxySharePct >= 50
          ? 'Galactic Hegemon'
          : galaxySharePct >= 28
          ? 'Superpower'
          : galaxySharePct >= 12
          ? 'Great Power'
          : presentSystems.length >= 4
          ? 'Regional Power'
          : 'Struggling Minor';
      let populationBillions = 0;
      let colonizedWorlds = 0;
      let ecumenopolisCount = 0;
      let stationsCount = 0;
      const quadSet = new Set<string>();

      for (const sys of presentSystems) {
        const qn = quadMap.get(sys.quadrantId);
        if (qn) quadSet.add(qn);
        stationsCount += sys.stations.filter((st) => st.empireId === emp.id).length;
        for (const p of sys.planets) {
          if (p.colonyEmpireId === emp.id) {
            colonizedWorlds++;
            populationBillions += p.populationBillions;
            if (p.biome === 'Ecumenopolis') ecumenopolisCount++;
          }
        }
      }

      const capSys = galaxy.systems.find((s) => s.id === emp.capitalSystemId);
      const sp = spMap.get(emp.speciesId);
      const homePlanet =
        capSys?.planets.find((p) => p.id === sp?.homeworldPlanetId) ??
        capSys?.planets.find((p) => p.isHomeworld) ??
        capSys?.planets[0];

      const endYear = emp.collapsedYear ?? Math.max(displayYear, galaxy.currentYear);
      const ageYears = Math.max(0, endYear - emp.foundedYear);

      return {
        empire: emp,
        ageYears,
        systemCount: presentSystems.length,
        sharedSystemCount,
        galaxySharePct,
        powerRank,
        colonizedWorlds,
        ecumenopolisCount,
        populationBillions: Number(populationBillions.toFixed(2)),
        stationsCount,
        capitalSystemName: capSys?.name ?? 'Unknown',
        homeworldName: homePlanet?.name ?? 'Unknown',
        quadrantNames: Array.from(quadSet),
        speciesName: sp?.name ?? 'Unknown',
      };
    });
  }, [galaxy, displayYear]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nations
      .filter((n) => (statusFilter === 'All' ? true : n.empire.status === statusFilter))
      .filter(
        (n) =>
          !q ||
          n.empire.name.toLowerCase().includes(q) ||
          n.speciesName.toLowerCase().includes(q) ||
          n.capitalSystemName.toLowerCase().includes(q) ||
          n.empire.government.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortBy === 'population') return b.populationBillions - a.populationBillions;
        if (sortBy === 'systems') return b.systemCount - a.systemCount;
        if (sortBy === 'age') return b.ageYears - a.ageYears;
        return b.empire.fleetPower - a.empire.fleetPower;
      });
  }, [nations, statusFilter, query, sortBy]);

  const activeNation =
    filtered.find((n) => n.empire.id === selectedId) ??
    nations.find((n) => n.empire.id === selectedId) ??
    filtered[0] ??
    null;

  const activeSpecies = activeNation
    ? galaxy.species.find((s) => s.id === activeNation.empire.speciesId)
    : null;

  const activeEvents = useMemo(() => {
    if (!activeNation) return [];
    const eid = activeNation.empire.id;
    return galaxy.events
      .filter((ev) => ev.empireId === eid || ev.secondaryEmpireId === eid)
      .slice()
      .reverse();
  }, [galaxy.events, activeNation]);

  const eraLabel = (yr: number) => {
    if (yr < 400) return 'Primordial Dawn';
    if (yr < 900) return 'First Expansion Era';
    if (yr < 1500) return 'Galactic Golden Age';
    return 'Late Stellar Era';
  };

  return (
    <div className="nations-drawer">
      <div className="chronicle-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Flag size={15} color="var(--accent)" />
          <strong style={{ fontSize: 13 }}>Galactic Nations & Civilizations</strong>
          <span className="chip">{filtered.length} / {galaxy.empires.length}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {(['All', 'Active', 'Fallen', 'Extinct'] as const).map((st) => (
            <button
              key={st}
              className={`btn btn-sm ${statusFilter === st ? 'btn-active' : ''}`}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </button>
          ))}

          <select
            className="select"
            style={{ height: 24, fontSize: 11, padding: '0 6px' }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          >
            <option value="population">Sort: Population</option>
            <option value="systems">Sort: Systems</option>
            <option value="age">Sort: Formation Age</option>
            <option value="fleet">Sort: Fleet Power</option>
          </select>

          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search
              size={12}
              style={{ position: 'absolute', left: 7, color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 24, height: 24, width: 145, fontSize: 11 }}
              placeholder="Search nations..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <button className="btn btn-sm btn-icon" onClick={onClose} title="Close Nations">
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="nations-body">
        {/* Left: Nation List */}
        <div className="nations-list">
          {filtered.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', padding: 16, textAlign: 'center' }}>
              No nations match the current filter.
            </div>
          ) : (
            filtered.map((n) => {
              const isSel = activeNation?.empire.id === n.empire.id;
              const nSp = galaxy.species.find((s) => s.id === n.empire.speciesId);
              return (
                <div
                  key={n.empire.id}
                  className={`nation-row ${isSel ? 'selected' : ''}`}
                  onClick={() => setSelectedId(n.empire.id)}
                >
                  <NationEmblem empire={n.empire} species={nSp} size={28} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        color: '#fff',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {n.empire.name}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
                      {n.powerRank} · {n.galaxySharePct}% · Yr {n.empire.foundedYear}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 10, whiteSpace: 'nowrap' }}>
                    <div style={{ color: 'var(--accent)', fontWeight: 700 }}>
                      {n.populationBillions.toFixed(1)}B
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {n.systemCount} sys{n.sharedSystemCount > 0 ? ` (${n.sharedSystemCount} sh)` : ''}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Selected Nation Dossier */}
        <div className="nations-dossier">
          {!activeNation ? (
            <div style={{ color: 'var(--text-muted)', padding: 20, textAlign: 'center' }}>
              Select a nation to inspect its formation age, capital, population, diplomacy, and chronicle.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <NationEmblem empire={activeNation.empire} species={activeSpecies} size={56} />
                <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <input
                      type="color"
                      value={activeNation.empire.color}
                      onChange={(e) => onChangeEmpireColor(activeNation.empire.id, e.target.value)}
                      style={{ width: 26, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 160, fontSize: 15, fontWeight: 700 }}
                      value={activeNation.empire.name}
                      onChange={(e) => onRenameEmpire(activeNation.empire.id, e.target.value)}
                    />
                    <button
                      className="btn btn-sm"
                      title="Re-roll Procedural Heraldic Emblem"
                      onClick={() => onRerollEmblem(activeNation.empire.id)}
                    >
                      <Dice5 size={12} /> Emblem
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span
                      className="chip"
                      style={
                        activeNation.powerRank === 'Galactic Hegemon' ||
                        activeNation.powerRank === 'Superpower'
                          ? { borderColor: '#f43f5e', color: '#fda4af', background: 'rgba(244, 63, 94, 0.14)' }
                          : undefined
                      }
                    >
                      {activeNation.powerRank} ({activeNation.galaxySharePct}%)
                    </span>
                    {activeNation.empire.doctrine && (
                      <span className="chip">{activeNation.empire.doctrine}</span>
                    )}
                    <span className="chip">{activeNation.empire.government}</span>
                    {activeNation.sharedSystemCount > 0 && (
                      <span className="chip" style={{ borderColor: '#f59e0b', color: '#fde68a' }}>
                        {activeNation.sharedSystemCount} Shared Systems
                      </span>
                    )}
                    {activeNation.ecumenopolisCount > 0 && (
                      <span
                        className="chip"
                        style={{ borderColor: '#f59e0b', color: '#fef08a', background: 'rgba(245, 158, 11, 0.16)' }}
                      >
                        ★ {activeNation.ecumenopolisCount} Ecumenopolis
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Key Nation Stats Grid */}
              <div className="nation-stat-grid">
                <div className="stat-box">
                  <div className="stat-label">Formation Age</div>
                  <div className="stat-value" style={{ color: 'var(--accent)' }}>
                    {activeNation.ageYears} yrs
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    Founded Yr {activeNation.empire.foundedYear} · {eraLabel(activeNation.empire.foundedYear)}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Capital & Homeworld</div>
                  <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Crown size={12} color="#fbbf24" />
                    <span>{activeNation.capitalSystemName}</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    World: {activeNation.homeworldName}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Population</div>
                  <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Users size={12} color="#34d399" />
                    <span>{activeNation.populationBillions.toFixed(2)}B</span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {activeNation.colonizedWorlds} worlds · {activeNation.systemCount} systems
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Military & Tech</div>
                  <div className="stat-value">
                    Fleet {activeNation.empire.fleetPower} · Tier {activeNation.empire.techLevel}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {activeNation.stationsCount} orbital installations
                  </div>
                </div>
              </div>

              {/* Capital Quick Actions */}
              {activeNation.empire.capitalSystemId && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      onFocusSystem(activeNation.empire.capitalSystemId);
                      onClose();
                    }}
                  >
                    <MapPin size={12} /> Fly to Capital ({activeNation.capitalSystemName})
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      onOpenSystem(activeNation.empire.capitalSystemId);
                    }}
                  >
                    <Orbit size={12} /> Open Capital System View
                  </button>
                </div>
              )}

              {/* National Economy (6 Resources + Stability + Hyperlane Trade Corridors) */}
              {activeNation.empire.economy && (() => {
                const empRoutes = galaxy.tradeRoutes.filter(
                  (tr) =>
                    tr.fromEmpireId === activeNation.empire.id ||
                    tr.toEmpireId === activeNation.empire.id
                );
                const stab = activeNation.empire.economy.stability;
                const munPct = Math.round(activeNation.empire.economy.munitionsRatio * 100);
                return (
                  <div className="section-card" style={{ gap: 6 }}>
                    <div className="section-title">
                      <span>National Economy & Logistics</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <span
                          className="chip"
                          style={{
                            color: stab >= 75 ? '#4ade80' : stab >= 55 ? '#fbbf24' : '#fca5a5',
                          }}
                        >
                          Stability {stab}%
                        </span>
                        <span className="chip">Supply {munPct}%</span>
                        <span className="chip">{empRoutes.length} routes</span>
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: 6,
                      }}
                    >
                      {ALL_RESOURCES.map((res) => {
                        const metaRes = RESOURCE_META[res];
                        const eco = activeNation.empire.economy!;
                        const net = eco.net[res];
                        const tr = eco.tradeNet[res];
                        return (
                          <div key={res} className="stat-box">
                            <div
                              className="stat-label"
                              style={{ color: metaRes.color, fontWeight: 700 }}
                            >
                              {metaRes.label}
                            </div>
                            <div
                              className="stat-value"
                              style={{
                                fontSize: 12,
                                fontFamily: 'var(--font-mono)',
                                color: net >= 0 ? '#e6eefc' : '#fca5a5',
                              }}
                            >
                              {net >= 0 ? `+${net.toFixed(1)}` : net.toFixed(1)}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                              P {eco.production[res].toFixed(0)} · C {eco.consumption[res].toFixed(0)}
                              {Math.abs(tr) >= 0.5
                                ? ` · T ${tr > 0 ? `+${tr.toFixed(0)}` : tr.toFixed(0)}`
                                : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {empRoutes.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Top Hyperlane Trade Corridors
                        </div>
                        {empRoutes.slice(0, 4).map((tr) => {
                          const fromSys = galaxy.systems.find((s) => s.id === tr.fromSystemId);
                          const toSys = galaxy.systems.find((s) => s.id === tr.toSystemId);
                          const isExport = tr.fromEmpireId === activeNation.empire.id;
                          const resMeta = RESOURCE_META[tr.resource];
                          const hops = Math.max(1, (tr.path?.length ?? 2) - 1);
                          return (
                            <div
                              key={tr.id}
                              className="event-row"
                              style={{ padding: '4px 7px', fontSize: 11, alignItems: 'center' }}
                              onClick={() => {
                                onFocusSystem(isExport ? tr.toSystemId : tr.fromSystemId);
                                onClose();
                              }}
                            >
                              <span style={{ color: resMeta.color, fontWeight: 700, minWidth: 52 }}>
                                {isExport ? '→' : '←'} {tr.amount.toFixed(1)} {resMeta.short}
                              </span>
                              <span style={{ flex: 1, color: 'var(--text-secondary)' }}>
                                {fromSys?.name ?? tr.fromSystemId} → {toSys?.name ?? tr.toSystemId}{' '}
                                ({hops} {hops === 1 ? 'hop' : 'hops'})
                              </span>
                              {tr.isInterEmpire && (
                                <span className="chip" style={{ fontSize: 9 }}>
                                  Inter-Empire
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Species, Ethics & Territory */}
              <div className="section-card" style={{ gap: 6 }}>
                <div className="section-title">
                  <span>Species, Ethics & Reach</span>
                  <Globe2 size={12} />
                </div>
                {activeSpecies && (
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    <strong>{activeSpecies.name}</strong> ({activeSpecies.archetype}) · Sapient Yr{' '}
                    {activeSpecies.emergedYear} · FTL Yr {activeSpecies.ftlYear ?? '—'} · Traits:{' '}
                    {activeSpecies.traits.join(', ')}
                  </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {activeNation.empire.ethics.map((et) => (
                    <span key={et} className="chip">
                      {et}
                    </span>
                  ))}
                  {activeNation.quadrantNames.map((qn) => (
                    <span key={qn} className="chip" style={{ color: '#bae6fd' }}>
                      {qn}
                    </span>
                  ))}
                </div>
              </div>

              {/* Diplomacy */}
              <div className="section-card" style={{ gap: 6 }}>
                <div className="section-title">
                  <span>Diplomacy</span>
                  <Shield size={12} />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', fontSize: 11 }}>
                  <strong style={{ color: '#6ee7b7' }}>Allies:</strong>
                  {activeNation.empire.allies.length === 0 ? (
                    <span style={{ color: 'var(--text-muted)' }}>None</span>
                  ) : (
                    activeNation.empire.allies.map((aid) => {
                      const ally = galaxy.empires.find((e) => e.id === aid);
                      if (!ally) return null;
                      return (
                        <button
                          key={aid}
                          className="btn btn-sm"
                          onClick={() => setSelectedId(aid)}
                        >
                          <span className="color-dot" style={{ background: ally.color }} />
                          {ally.name}
                        </button>
                      );
                    })
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', fontSize: 11 }}>
                  <strong style={{ color: '#fca5a5' }}>Rivals:</strong>
                  {activeNation.empire.rivals.length === 0 ? (
                    <span style={{ color: 'var(--text-muted)' }}>None</span>
                  ) : (
                    activeNation.empire.rivals.map((rid) => {
                      const rival = galaxy.empires.find((e) => e.id === rid);
                      if (!rival) return null;
                      return (
                        <button
                          key={rid}
                          className="btn btn-sm"
                          onClick={() => setSelectedId(rid)}
                        >
                          <span className="color-dot" style={{ background: rival.color }} />
                          {rival.name}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Nation Chronicle */}
              {activeEvents.length > 0 && (
                <div className="section-card" style={{ gap: 5 }}>
                  <div className="section-title">
                    <span>Nation Chronicle ({activeEvents.length})</span>
                  </div>
                  {activeEvents.slice(0, 12).map((ev) => (
                    <div
                      key={ev.id}
                      className="event-row"
                      onClick={() => {
                        onJumpToEvent(ev);
                        onClose();
                      }}
                    >
                      <span className="event-year">Yr {ev.year}</span>
                      <div style={{ flex: 1 }}>
                        <strong style={{ color: '#fff' }}>{ev.title}</strong>{' '}
                        <span style={{ color: 'var(--text-secondary)' }}>— {ev.description}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
