import React from 'react';
import { Crown, Dice5, ExternalLink, Globe2, Orbit, Shield, Sparkles } from 'lucide-react';
import { getPlanetHarvesters, isUninhabitablePlanet } from '../sim/economy';
import { getSystemEmpireHoldings, getSystemEmpires } from '../sim/ownership';
import { SPECTRAL_META } from '../sim/systems';
import type {
  Empire,
  GalaxyData,
  SelectionTarget,
} from '../types/galaxy';
import { NationEmblem } from './NationEmblem';

interface RightInspectorProps {
  galaxy: GalaxyData;
  selection: SelectionTarget;
  onSelect: (target: SelectionTarget) => void;
  onOpenSystem: (systemId: string) => void;
  onRenameEntity: (target: NonNullable<SelectionTarget>, newName: string) => void;
  onUpdateLore: (target: NonNullable<SelectionTarget>, lore: string) => void;
  onChangeSystemEmpire: (systemId: string, empireId: string | null) => void;
  onChangeEmpireColor: (empireId: string, color: string) => void;
  onRerollEmblem: (empireId: string) => void;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  galaxy,
  selection,
  onSelect,
  onOpenSystem,
  onRenameEntity,
  onUpdateLore,
  onChangeSystemEmpire,
  onChangeEmpireColor,
  onRerollEmblem,
}) => {
  // Default: Galactic Overview
  if (!selection) {
    const activeEmpires = galaxy.empires.filter((e) => e.status === 'Active');
    const habPlanets = galaxy.systems.reduce(
      (sum, s) => sum + s.planets.filter((p) => p.habitability >= 50).length,
      0
    );
    const totalPop = galaxy.systems.reduce(
      (sum, s) => sum + s.planets.reduce((ps, p) => ps + p.populationBillions, 0),
      0
    );

    return (
      <aside className="sidebar-right">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Galactic Overview</span>
              <Sparkles size={13} color="var(--accent)" />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{galaxy.name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              Seed <span className="input-mono">{galaxy.config.seed}</span> · {galaxy.config.preset}{' '}
              morphology · Year {galaxy.currentYear}
            </div>
            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-label">Quadrants</div>
                <div className="stat-value">{galaxy.quadrants.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Super Sectors</div>
                <div className="stat-value">{galaxy.superSectors.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Sectors</div>
                <div className="stat-value">{galaxy.sectors.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Sub-Sectors</div>
                <div className="stat-value">{galaxy.subSectors.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Star Systems</div>
                <div className="stat-value">{galaxy.systems.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Habitable Worlds</div>
                <div className="stat-value">{habPlanets}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Sapient Species</div>
                <div className="stat-value">{galaxy.species.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Galactic Pop.</div>
                <div className="stat-value">{totalPop.toFixed(1)}B</div>
              </div>
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">
              <span>Spacefaring Empires ({activeEmpires.length} Active)</span>
            </div>
            {galaxy.empires.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                No civilizations achieved FTL in this simulation. Increase History Span or Life Rate.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {galaxy.empires.map((emp) => {
                  const sysCount = galaxy.systems.filter((s) =>
                    getSystemEmpires(s).includes(emp.id)
                  ).length;
                  const sp = galaxy.species.find((s) => s.id === emp.speciesId);
                  return (
                    <div
                      key={emp.id}
                      className="event-row"
                      style={{ alignItems: 'center' }}
                      onClick={() => onSelect({ type: 'empire', id: emp.id })}
                    >
                      <NationEmblem empire={emp} species={sp} size={24} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, color: '#fff' }}>{emp.name}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {emp.status} · {sysCount} systems · Tech {emp.techLevel}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>
            Click any Quadrant, Sector, Sub-Sector, or Star System on the map to inspect & edit.
          </div>
        </div>
      </aside>
    );
  }

  // === STAR SYSTEM INSPECTOR ===
  if (selection.type === 'system') {
    const sys = galaxy.systems.find((s) => s.id === selection.id);
    if (!sys) return null;
    const meta = SPECTRAL_META[sys.spectralClass];
    const quad = galaxy.quadrants.find((q) => q.id === sys.quadrantId);
    const ss = galaxy.superSectors.find((x) => x.id === sys.superSectorId);
    const sec = galaxy.sectors.find((x) => x.id === sys.sectorId);
    const sub = galaxy.subSectors.find((x) => x.id === sys.subSectorId);
    const holdings = getSystemEmpireHoldings(sys);
    const isShared = holdings.length >= 2;
    const emp = sys.empireId ? galaxy.empires.find((e) => e.id === sys.empireId) : null;
    const sysEvents = galaxy.events.filter((ev) => ev.systemId === sys.id).slice(-12).reverse();

    return (
      <aside className="sidebar-right">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Star System</span>
              <span className="chip" style={{ color: meta.color }}>
                {sys.spectralClass}
              </span>
            </div>
            <input
              className="input"
              style={{ fontSize: 15, fontWeight: 700 }}
              value={sys.name}
              onChange={(e) => onRenameEntity(selection, e.target.value)}
            />
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{meta.label}</div>

            <button
              className="btn btn-primary"
              onClick={() => onOpenSystem(sys.id)}
              style={{ marginTop: 4 }}
            >
              <Orbit size={14} /> Open System Orbital View
              <ExternalLink size={12} />
            </button>

            <div className="field-row" style={{ marginTop: 4 }}>
              <span className="field-label">
                {isShared ? 'Primary Controller (Shared System)' : 'Controlling Empire'}
              </span>
              <select
                className="select"
                value={sys.empireId ?? ''}
                onChange={(e) => onChangeSystemEmpire(sys.id, e.target.value || null)}
              >
                <option value="">Unclaimed Frontier</option>
                {galaxy.empires.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.status})
                  </option>
                ))}
              </select>
            </div>
            {holdings.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {isShared && (
                  <div style={{ fontSize: 10, color: '#fef08a', fontWeight: 600 }}>
                    Shared by {holdings.length} Nations (edit per planet/station in System View)
                  </div>
                )}
                {holdings.map((h) => {
                  const he = galaxy.empires.find((e) => e.id === h.empireId);
                  if (!he) return null;
                  const hsp = galaxy.species.find((s) => s.id === he.speciesId);
                  return (
                    <button
                      key={h.empireId}
                      className="btn btn-sm"
                      style={{ justifyContent: 'space-between' }}
                      onClick={() => onSelect({ type: 'empire', id: he.id })}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <NationEmblem empire={he} species={hsp} size={18} />
                        <span>{he.name}</span>
                      </span>
                      <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        {h.planetCount}w · {h.stationCount}s
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {holdings.length === 0 && emp && (
              <button
                className="btn btn-sm"
                onClick={() => onSelect({ type: 'empire', id: emp.id })}
              >
                <span className="color-dot" style={{ background: emp.color }} />
                Inspect {emp.name}
              </button>
            )}
          </div>

          <div className="section-card">
            <div className="section-title">Galactic Coordinates (5-Tier)</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
              {quad && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'quadrant', id: quad.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Quadrant</span>
                  <span>{quad.name}</span>
                </button>
              )}
              {ss && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'superSector', id: ss.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Super Sector</span>
                  <span>{ss.name}</span>
                </button>
              )}
              {sec && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'sector', id: sec.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Sector</span>
                  <span>{sec.name}</span>
                </button>
              )}
              {sub && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'subSector', id: sub.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Sub-Sector</span>
                  <span>{sub.name}</span>
                </button>
              )}
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">
              <span>Planets ({sys.planets.length})</span>
              <Globe2 size={13} />
            </div>
            {sys.planets.map((p) => {
              const uninhab = isUninhabitablePlanet(p);
              const harvesters = uninhab ? getPlanetHarvesters(sys, p.id) : [];
              const activeOwnerId = uninhab
                ? harvesters[0]?.empireId ?? null
                : p.colonyEmpireId;
              const pEmp = activeOwnerId
                ? galaxy.empires.find((e) => e.id === activeOwnerId)
                : null;
              return (
                <div
                  key={p.id}
                  className="event-row"
                  style={{ flexDirection: 'column', gap: 2 }}
                  onClick={() => onOpenSystem(sys.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <strong style={{ color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      {pEmp && (
                        <span
                          className="color-dot"
                          style={{ background: pEmp.color, width: 7, height: 7 }}
                          title={uninhab ? `Harvested by ${pEmp.name}` : `Controlled by ${pEmp.name}`}
                        />
                      )}
                      {p.name} {p.isHomeworld ? '★' : ''}
                    </strong>
                    <span style={{ fontSize: 10, color: p.habitability >= 55 ? '#34d399' : '#94a3b8' }}>
                      {p.biome} · {uninhab ? 'Uninhab.' : `${p.habitability}% Hab`}
                    </span>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {uninhab ? (
                      <>
                        {harvesters.length > 0
                          ? `⛏ Harvested (${pEmp?.name ?? 'Station'}): +${p.economy.production.ore.toFixed(1)} Ore, +${p.economy.production.energy.toFixed(1)} En`
                          : `Deposits: ${p.economy.capacity.ore.toFixed(1)} Ore · ${p.economy.capacity.energy.toFixed(1)} En (build station)`}
                      </>
                    ) : (
                      <>
                        {pEmp ? `${pEmp.name} · ` : ''}
                        {p.biosphere !== 'None' ? `Life: ${p.biosphere} (${p.techAge})` : 'Lifeless'} ·{' '}
                        {p.populationBillions > 0 ? `Pop ${p.populationBillions}B` : `${p.moons.length} moons`}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="section-card">
            <div className="section-title">System Notes & Lore</div>
            <textarea
              className="textarea"
              rows={3}
              placeholder="Write custom lore or GM notes for this star system..."
              value={sys.lore}
              onChange={(e) => onUpdateLore(selection, e.target.value)}
            />
          </div>

          {sysEvents.length > 0 && (
            <div className="section-card">
              <div className="section-title">Local Chronicle ({sysEvents.length})</div>
              {sysEvents.map((ev) => (
                <div key={ev.id} style={{ fontSize: 11, borderLeft: '2px solid var(--accent)', paddingLeft: 7 }}>
                  <div style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)', fontSize: 10 }}>
                    Year {ev.year} · {ev.title}
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>{ev.description}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  // === EMPIRE INSPECTOR ===
  if (selection.type === 'empire') {
    const emp: Empire | undefined = galaxy.empires.find((e) => e.id === selection.id);
    if (!emp) return null;
    const sp = galaxy.species.find((s) => s.id === emp.speciesId);
    const ownedSystems = galaxy.systems.filter((s) => getSystemEmpires(s).includes(emp.id));
    const sharedSystemsCount = ownedSystems.filter((s) => getSystemEmpires(s).length >= 2).length;
    const capSys = galaxy.systems.find((s) => s.id === emp.capitalSystemId);
    const empEvents = galaxy.events
      .filter((ev) => ev.empireId === emp.id || ev.secondaryEmpireId === emp.id)
      .slice(-15)
      .reverse();

    return (
      <aside className="sidebar-right">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Galactic Empire</span>
              <span className="chip">{emp.status}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <NationEmblem empire={emp} species={sp} size={46} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <input
                    type="color"
                    value={emp.color}
                    onChange={(e) => onChangeEmpireColor(emp.id, e.target.value)}
                    style={{ width: 24, height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                  <input
                    className="input"
                    style={{ flex: 1, fontSize: 13, fontWeight: 700 }}
                    value={emp.name}
                    onChange={(e) => onRenameEntity(selection, e.target.value)}
                  />
                  <button
                    className="btn btn-sm btn-icon"
                    title="Re-roll Procedural Emblem"
                    onClick={() => onRerollEmblem(emp.id)}
                  >
                    <Dice5 size={13} />
                  </button>
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
                  {emp.government} · Yr {emp.foundedYear}
                  {emp.doctrine ? ` · ${emp.doctrine}` : ''}
                  {sharedSystemsCount > 0 ? ` · ${sharedSystemsCount} shared` : ''}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {emp.ethics.map((et) => (
                <span key={et} className="chip">
                  {et}
                </span>
              ))}
            </div>

            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-label">Systems</div>
                <div className="stat-value">{ownedSystems.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Fleet Power</div>
                <div className="stat-value">{emp.fleetPower}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Tech Level</div>
                <div className="stat-value">Tier {emp.techLevel}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Species</div>
                <div className="stat-value">{sp?.name ?? 'Unknown'}</div>
              </div>
            </div>

            {sp && (
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                <strong>{sp.name}</strong> ({sp.archetype}) · Traits: {sp.traits.join(', ')}
              </div>
            )}

            {capSys && (
              <button
                className="btn btn-sm"
                onClick={() => onSelect({ type: 'system', id: capSys.id })}
              >
                <Crown size={12} color="#fbbf24" /> Capital: {capSys.name}
              </button>
            )}
          </div>

          <div className="section-card">
            <div className="section-title">
              <span>Diplomacy</span>
              <Shield size={13} />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              <strong>Allies:</strong>{' '}
              {emp.allies.length === 0
                ? 'None'
                : emp.allies
                    .map((id) => galaxy.empires.find((e) => e.id === id)?.name ?? id)
                    .join(', ')}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              <strong>Rivals:</strong>{' '}
              {emp.rivals.length === 0
                ? 'None'
                : emp.rivals
                    .map((id) => galaxy.empires.find((e) => e.id === id)?.name ?? id)
                    .join(', ')}
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">Empire Lore</div>
            <textarea
              className="textarea"
              rows={3}
              value={emp.lore}
              onChange={(e) => onUpdateLore(selection, e.target.value)}
            />
          </div>

          {empEvents.length > 0 && (
            <div className="section-card">
              <div className="section-title">Empire Chronicle ({empEvents.length})</div>
              {empEvents.map((ev) => (
                <div key={ev.id} style={{ fontSize: 11, borderLeft: `2px solid ${emp.color}`, paddingLeft: 7 }}>
                  <div style={{ color: emp.color, fontFamily: 'var(--font-mono)', fontSize: 10 }}>
                    Year {ev.year} · {ev.title}
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>{ev.description}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  // === REGION INSPECTOR (Quadrant / SuperSector / Sector / SubSector) ===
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
    tierLabel = 'Quadrant (Tier 1)';
    containedSystems = galaxy.systems.filter((s) => s.quadrantId === q.id).length;
    childItems = galaxy.superSectors
      .filter((ss) => ss.quadrantId === q.id)
      .map((ss) => ({ label: ss.name, target: { type: 'superSector', id: ss.id } }));
  } else if (selection.type === 'superSector') {
    const ss = galaxy.superSectors.find((x) => x.id === selection.id);
    if (!ss) return null;
    regionName = ss.name;
    regionLore = ss.lore;
    tierLabel = 'Super Sector (Tier 2)';
    containedSystems = galaxy.systems.filter((s) => s.superSectorId === ss.id).length;
    childItems = galaxy.sectors
      .filter((sec) => sec.superSectorId === ss.id)
      .map((sec) => ({ label: sec.name, target: { type: 'sector', id: sec.id } }));
  } else if (selection.type === 'sector') {
    const sec = galaxy.sectors.find((x) => x.id === selection.id);
    if (!sec) return null;
    regionName = sec.name;
    regionLore = sec.lore;
    tierLabel = 'Sector (Tier 3)';
    containedSystems = galaxy.systems.filter((s) => s.sectorId === sec.id).length;
    childItems = galaxy.subSectors
      .filter((sub) => sub.sectorId === sec.id)
      .map((sub) => ({ label: sub.name, target: { type: 'subSector', id: sub.id } }));
  } else if (selection.type === 'subSector') {
    const sub = galaxy.subSectors.find((x) => x.id === selection.id);
    if (!sub) return null;
    regionName = sub.name;
    regionLore = sub.lore;
    tierLabel = 'Sub-Sector (Tier 4)';
    const systems = galaxy.systems.filter((s) => s.subSectorId === sub.id);
    containedSystems = systems.length;
    childItems = systems.map((sy) => ({
      label: `${sy.name} (${sy.spectralClass})`,
      target: { type: 'system', id: sy.id },
    }));
  }

  return (
    <aside className="sidebar-right">
      <div className="sidebar-body">
        <div className="section-card">
          <div className="section-title">
            <span>{tierLabel}</span>
            <span className="chip">{containedSystems} Systems</span>
          </div>
          <input
            className="input"
            style={{ fontSize: 15, fontWeight: 700 }}
            value={regionName}
            onChange={(e) => onRenameEntity(selection, e.target.value)}
          />
          <textarea
            className="textarea"
            rows={3}
            value={regionLore}
            onChange={(e) => onUpdateLore(selection, e.target.value)}
          />
        </div>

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
