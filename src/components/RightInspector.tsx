import { GATEWAY_KINDS } from '../sim/beyond';
import { tierNames } from '../sim/focus';
import React from 'react';
import { count, formatPeople, holdingText, nationOption, pressable } from './format';
import {
  Crown,
  Dice5,
  ExternalLink,
  Flag,
  Globe2,
  Handshake,
  Landmark,
  Navigation,
  Orbit,
  Package,
  Shield,
  Sparkles,
  Swords,
  Users,
  Focus,
} from 'lucide-react';
import type { RegionRef } from '../sim/focus';
import { LanesCard, MarkerInspector, NationEditCard, SystemEditCard, type Edit } from './EditorPanels';
import type { MapItem } from '../render/GalaxyCanvas';
import type { StarSystem } from '../types/galaxy';
import { ALL_RESOURCES, getPlanetHarvesters, isUninhabitablePlanet, RESOURCE_META } from '../sim/economy';
import { getSystemEmpireHoldings, getSystemEmpires } from '../sim/ownership';
import { GOVERNMENT_CATALOG } from '../sim/politics';
import { SPECTRAL_META } from '../sim/systems';
import { describeFallen, partitionEmpires } from '../sim/chronicle';
import { biomeLabel } from '../sim/narrative';
import type {
  DiplomaticRelation,
  DiplomaticStance,
  Empire,
  Federation,
  FiscalHealth,
  FleetRole,
  GalaxyData,
  RelationFactors,
  ResourceBundle,
  SelectionTarget,
} from '../types/galaxy';
import { NationEmblem } from './NationEmblem';
import { NationLife } from './NationLife';
import { PartyCard, type GameMasterTab } from './GameMasterDialog';
import { WildCard, WildList } from './WildPanel';
import { AdministrationPanel, ChainOfCommand } from './AdministrationPanel';

function opinionColor(score: number): string {
  if (score >= 45) return '#4ade80';
  if (score >= 15) return '#86efac';
  if (score <= -45) return '#f87171';
  if (score <= -15) return '#fbbf24';
  return '#cbd5e1';
}

function formatSigned(val: number): string {
  const rounded = Math.round(val);
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

function fiscalHealthStyle(health?: FiscalHealth): React.CSSProperties | undefined {
  switch (health) {
    case 'Surplus':
      return { borderColor: '#34d399', color: '#6ee7b7', background: 'rgba(52, 211, 153, 0.14)' };
    case 'Balanced':
      return { borderColor: '#38bdf8', color: '#7dd3fc', background: 'rgba(56, 189, 248, 0.12)' };
    case 'Strained':
      return { borderColor: '#fbbf24', color: '#fde68a', background: 'rgba(251, 191, 36, 0.14)' };
    case 'Deficit':
      return { borderColor: '#f87171', color: '#fca5a5', background: 'rgba(248, 113, 113, 0.16)' };
    default:
      return undefined;
  }
}

function formatRoleLabel(role: FleetRole): string {
  switch (role) {
    case 'CapitalGuard':
      return 'Capital Guard';
    case 'FrontierPatrol':
      return 'Frontier Patrol';
    case 'StrikeForce':
      return 'Strike Force';
    case 'TradeEscort':
      return 'Trade Escort';
    case 'VassalAux':
      return 'Vassal Auxiliary';
  }
}

function formatUpkeepEntries(bundle: ResourceBundle): { label: string; value: number; color: string }[] {
  const out: { label: string; value: number; color: string }[] = [];
  for (const r of ALL_RESOURCES) {
    const v = bundle[r];
    if (Math.abs(v) >= 0.05) {
      out.push({ label: RESOURCE_META[r].short, value: v, color: RESOURCE_META[r].color });
    }
  }
  return out;
}

function stanceChipStyle(stance: DiplomaticStance): React.CSSProperties | undefined {
  switch (stance) {
    case 'Federation Ally':
      return { borderColor: '#38bdf8', color: '#7dd3fc', background: 'rgba(56, 189, 248, 0.14)' };
    case 'Overlord':
    case 'Vassal':
      return { borderColor: '#c084fc', color: '#e9d5ff', background: 'rgba(192, 132, 252, 0.14)' };
    case 'Allied':
    case 'Friendly':
      return { borderColor: '#34d399', color: '#6ee7b7', background: 'rgba(52, 211, 153, 0.14)' };
    case 'Cordial':
      return { borderColor: '#60a5fa', color: '#bfdbfe' };
    case 'Rival':
    case 'Hostile':
      return { borderColor: '#f87171', color: '#fca5a5', background: 'rgba(248, 113, 113, 0.14)' };
    case 'Tense':
      return { borderColor: '#fbbf24', color: '#fde68a', background: 'rgba(251, 191, 36, 0.12)' };
    default:
      return undefined;
  }
}

function getFactorChips(factors: RelationFactors): { label: string; value: number }[] {
  const entries: { label: string; value: number }[] = [
    { label: 'Border', value: factors.borderTension },
    { label: 'Ideology', value: factors.ideology },
    { label: 'Fear', value: factors.expansionThreat },
    { label: 'Trade', value: factors.trade },
    { label: 'Trust', value: factors.trust },
    { label: 'War', value: factors.warGrievances },
    { label: 'Union', value: factors.unionBond },
  ];
  return entries.filter((e) => Math.abs(Math.round(e.value)) >= 1);
}

/** What kind of map this is, in a few words */
const presetText = (g: GalaxyData) =>
  g.parentName ? `One ${g.config.scope} of ${g.parentName}` : `${g.config.preset === 'custom' ? 'hand-drawn' : g.config.preset.replace(/-/g, ' ')} morphology`;

interface RightInspectorProps {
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
  onRenameGalaxy: (newName: string) => void;
  onRenameCoreGalaxy: (coreId: string, newGalaxyName: string) => void;
  onRenameEntity: (target: NonNullable<SelectionTarget>, newName: string) => void;
  onUpdateLore: (target: NonNullable<SelectionTarget>, lore: string) => void;
  onChangeSystemEmpire: (systemId: string, empireId: string | null) => void;
  onChangeEmpireColor: (empireId: string, color: string) => void;
  onRerollEmblem: (empireId: string) => void;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  edit,
  onAddMarker,
  onDeleteItem,
  onDeleteNation,
  onPaintFor,
  onPrint,
  onGameMaster,
  galaxy,
  selection,
  onSelect,
  onFocusRegion,
  onOpenSystem,
  onOpenCoreModal,
  onReadCodex,
  onRenameGalaxy,
  onRenameCoreGalaxy,
  onRenameEntity,
  onUpdateLore,
  onChangeSystemEmpire,
  onChangeEmpireColor,
  onRerollEmblem,
}) => {
  const federations: Federation[] = galaxy.federations ?? [];
  const fleets = galaxy.fleets ?? [];
  const tradeFleets = galaxy.tradeFleets ?? [];
  const cores = galaxy.cores ?? [];
  const tiers = tierNames(galaxy.config);

  // Default: Galactic Overview
  if (!selection) {
    const { living, fallen } = partitionEmpires(galaxy);
    const livingBySize = living
      .map((emp) => ({ emp, sysCount: galaxy.systems.filter((s) => getSystemEmpires(s).includes(emp.id)).length }))
      .sort((a, b) => b.sysCount - a.sysCount);
    const vassalCount = living.filter((e) => Boolean(e.overlordId)).length;
    const habPlanets = galaxy.systems.reduce(
      (sum, s) => sum + s.planets.filter((p) => p.habitability >= 50).length,
      0
    );
    const totalPop = galaxy.systems.reduce(
      (sum, s) => sum + s.planets.reduce((ps, p) => ps + p.populationBillions, 0),
      0
    );

    return (
      <aside className="sidebar-right" aria-label="Inspector">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Galactic Overview</span>
              <Sparkles size={13} color="var(--accent)" />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{galaxy.name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              Seed <span className="input-mono">{galaxy.config.seed}</span> · {presetText(galaxy)} · Year {galaxy.currentYear}
            </div>
            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-label">Star Systems</div>
                <div className="stat-value">{galaxy.systems.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Hyperlanes</div>
                <div className="stat-value">{galaxy.hyperlanes.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Military Fleets</div>
                <div className="stat-value">{fleets.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Trade Convoys</div>
                <div className="stat-value">{tradeFleets.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">{tiers.sector}s</div>
                <div className="stat-value">{galaxy.sectors.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">{tiers.subSector}s</div>
                <div className="stat-value">{galaxy.subSectors.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Habitable Worlds</div>
                <div className="stat-value">{habPlanets}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Galactic Pop.</div>
                <div className="stat-value">{formatPeople(totalPop)}</div>
              </div>
            </div>
          </div>

          {!!galaxy.gateways?.length && (
            <div className="section-card">
              <div className="section-title">Beyond the Map</div>
              {galaxy.gateways.map((gate) => {
                const from = galaxy.systems.find((s) => s.id === gate.systemId);
                return from ? (
                  <div {...pressable} key={gate.id} className="event-row" onClick={() => onSelect({ type: 'system', id: from.id })}>
                    <div>
                      <strong style={{ fontSize: 12 }}>To {gate.name}</strong>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {gate.kind}, by way of {from.name}. {GATEWAY_KINDS[gate.kind]?.about}.
                      </div>
                    </div>
                  </div>
                ) : null;
              })}
            </div>
          )}

          {cores.length > 0 && (
            <div className="section-card">
              <div className="section-title">
                <span>
                  {cores.length >= 2
                    ? `Galactic Cores (${cores.length})`
                    : 'Supermassive Galactic Core'}
                </span>
                <Orbit size={13} color="#fbbf24" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {cores.map((c) => (
                  <div {...pressable}
                    key={c.id}
                    className="event-row"
                    style={{ alignItems: 'center' }}
                    onClick={() => onSelect({ type: 'core', id: c.id })}
                  >
                    <span
                      className="color-dot"
                      style={{
                        background: c.isPrimary ? '#fbbf24' : '#7dd3fc',
                        boxShadow: c.isPrimary ? '0 0 6px #fbbf24' : '0 0 6px #7dd3fc',
                        width: 10,
                        height: 10,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: '#fff' }}>
                        {c.isPrimary ? galaxy.name : c.galaxyName}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {c.name} · {c.massMillionsSolar.toFixed(1)}M M☉ SMBH
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {federations.length > 0 && (
            <div className="section-card">
              <div className="section-title">
                <span>Federations & Power Blocs ({federations.length})</span>
                <Handshake size={13} color="#38bdf8" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {federations.map((fed) => (
                  <div {...pressable}
                    key={fed.id}
                    className="event-row"
                    style={{ alignItems: 'center' }}
                    onClick={() => onSelect({ type: 'federation', id: fed.id })}
                  >
                    <span
                      className="color-dot"
                      style={{ background: fed.color, width: 11, height: 11, flexShrink: 0 }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: '#fff' }}>{fed.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {fed.type} · {count(fed.memberEmpireIds.length, 'member')} · Cohesion {Math.round(fed.cohesion)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <WildList galaxy={galaxy} onSelect={(id) => onSelect({ type: 'system', id })} />

          <div className="section-card">
            <div className="section-title">
              <span>
                Spacefaring Empires ({living.length} Living
                {vassalCount > 0 ? `, ${vassalCount} Vassals` : ''})
              </span>
            </div>
            {galaxy.empires.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                No civilizations achieved FTL in this simulation. Increase History Span or Life Rate.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {livingBySize.map(({ emp, sysCount }) => {
                  const sp = galaxy.species.find((s) => s.id === emp.speciesId);
                  const fed = emp.federationId
                    ? federations.find((f) => f.id === emp.federationId)
                    : null;
                  const overlord = emp.overlordId
                    ? galaxy.empires.find((e) => e.id === emp.overlordId)
                    : null;
                  return (
                    <div {...pressable}
                      key={emp.id}
                      className="event-row"
                      style={{ alignItems: 'center' }}
                      onClick={() => onSelect({ type: 'empire', id: emp.id })}
                    >
                      <NationEmblem empire={emp} species={sp} size={24} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: '#fff' }}>{emp.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {emp.governmentSubType ?? emp.government} · {count(sysCount, 'system')} · Tech {emp.techLevel}
                          {overlord ? ` · ${emp.subjectType ?? 'Vassal'} of ${overlord.name}` : ''}
                          {fed ? ` · ${fed.name}` : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {fallen.length > 0 && (
            <div className="section-card">
              <div className="section-title">
                <span>Fallen Empires ({fallen.length})</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {fallen
                  .map((emp) => describeFallen(galaxy, emp))
                  .sort((a, b) => b.endYear - a.endYear)
                  .map(({ empire: emp, epitaph, endYear }) => (
                    <div {...pressable}
                      key={emp.id}
                      className="event-row is-fallen"
                      onClick={() => onSelect({ type: 'empire', id: emp.id })}
                    >
                      <span className="emblem-wrap">
                        <NationEmblem
                          empire={emp}
                          species={galaxy.species.find((s) => s.id === emp.speciesId)}
                          size={24}
                        />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: '#fff' }}>{emp.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          Yr {emp.foundedYear}–{endYear}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                          {epitaph}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>
            Select a star, nation, or sector on the map to see its details and edit it.
          </div>
        </div>
      </aside>
    );
  }

  // === SUPERMASSIVE BLACK HOLE / GALACTIC CORE INSPECTOR ===
  if (selection.type === 'core') {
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
                <span>{core.isPrimary ? 'Galaxy Name' : 'Progenitor Galaxy Name'}</span>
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
                <span>Black Hole Designation</span>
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
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {companion.name} · {companion.massMillionsSolar.toFixed(1)}M M☉
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="section-card">
            <div className="section-title">
              <span>Galactic Core Lore</span>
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
  }

  // === STAR SYSTEM INSPECTOR ===
  if (selection.type === 'marker') {
    const marker = galaxy.markers?.find((m) => m.id === selection.id);
    if (!marker) return null;
    return (
      <aside className="sidebar-right" aria-label="Inspector">
        <div className="sidebar-body">
          <MarkerInspector
            galaxy={galaxy}
            marker={marker}
            edit={edit}
            onSelect={onSelect}
            onDelete={(id) => onDeleteItem({ type: 'marker', id })}
          />
        </div>
      </aside>
    );
  }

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
      <aside className="sidebar-right" aria-label="Inspector">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Star System</span>
              <span className="chip" style={{ color: meta.color }}>
                {sys.spectralClass}
              </span>
            </div>
            <input
              aria-label="Name"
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button className="btn btn-sm" onClick={() => onPrint(sys.id)}>Printable sheet</button>
              <button className="btn btn-sm" onClick={() => onReadCodex(`system:${sys.id}`)}>Codex page</button>
            </div>

            <div className="field-row" style={{ marginTop: 4 }}>
              <span className="field-label">
                {isShared ? 'Primary Controller (Shared System)' : 'Controlling Empire'}
              </span>
              <select
                aria-label="Controlling nation"
                className="select"
                value={sys.empireId ?? ''}
                onChange={(e) => onChangeSystemEmpire(sys.id, e.target.value || null)}
              >
                <option value="">Unclaimed Frontier</option>
                {galaxy.empires.map((e) => (
                  <option key={e.id} value={e.id}>
                    {nationOption(e)}
                  </option>
                ))}
              </select>
            </div>
            {holdings.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {isShared && (
                  <div style={{ fontSize: 11, color: '#fef08a', fontWeight: 600 }}>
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
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {holdingText(h.planetCount, h.stationCount)}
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

          <PartyCard galaxy={galaxy} systemId={sys.id} edit={edit} onOpen={onGameMaster} />
          <WildCard galaxy={galaxy} systemId={sys.id} edit={edit} onSelect={(id) => onSelect({ type: 'system', id })} />
          <LanesCard galaxy={galaxy} systemId={sys.id} edit={edit} onSelect={(id) => onSelect({ type: 'system', id })} />
          <SystemEditCard
            galaxy={galaxy}
            system={sys}
            edit={edit}
            onAddMarker={onAddMarker}
            onDelete={(s) => onDeleteItem({ type: 'system', id: s.id })}
          />

          <ChainOfCommand galaxy={galaxy} system={sys} onGoTo={(id) => onSelect({ type: 'system', id })} />

          <div className="section-card">
            <div className="section-title">Location</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
              {quad && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'quadrant', id: quad.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>{tiers.quadrant}</span>
                  <span>{quad.name}</span>
                </button>
              )}
              {ss && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'superSector', id: ss.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>{tiers.superSector}</span>
                  <span>{ss.name}</span>
                </button>
              )}
              {sec && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'sector', id: sec.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>{tiers.sector}</span>
                  <span>{sec.name}</span>
                </button>
              )}
              {sub && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'subSector', id: sub.id })}
                >
                  <span style={{ color: 'var(--text-muted)' }}>{tiers.subSector}</span>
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
                <div {...pressable}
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
                    <span style={{ fontSize: 11, color: p.habitability >= 55 ? '#34d399' : '#94a3b8' }}>
                      {biomeLabel(p.biome)} · {uninhab ? 'Uninhab.' : `${p.habitability}% Hab`}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {uninhab ? (
                      <>
                        {harvesters.length > 0
                          ? `⛏ Harvested (${pEmp?.name ?? 'Station'}): +${p.economy.production.ore.toFixed(1)} Ore, +${p.economy.production.energy.toFixed(1)} En`
                          : `Deposits: ${p.economy.capacity.ore.toFixed(1)} Ore · ${p.economy.capacity.energy.toFixed(1)} En (build station)`}
                      </>
                    ) : (
                      <>
                        {pEmp ? `${pEmp.name} · ` : ''}
                        {p.biosphere !== 'None' ? `Life: ${p.biosphere}${p.techAge !== 'None' ? ` (${p.techAge})` : ''}` : 'Lifeless'} ·{' '}
                        {p.populationBillions > 0 ? `Pop ${formatPeople(p.populationBillions)}` : count(p.moons.length, 'moon')}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="section-card gm-only">
            <div className="section-title">System Notes & Lore</div>
            <textarea
              aria-label="Description"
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
                  <div style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)', fontSize: 11 }}>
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

  // === MILITARY FLEET INSPECTOR ===
  if (selection.type === 'fleet') {
    const fl = fleets.find((f) => f.id === selection.id);
    if (!fl) return null;
    const emp = galaxy.empires.find((e) => e.id === fl.empireId);
    const sp = emp ? galaxy.species.find((s) => s.id === emp.speciesId) : null;
    const maintPct = Math.round((emp?.economy?.fleetMaintenanceRatio ?? 1) * 100);
    const routeSystems = (fl.route.length > 0 ? fl.route : [fl.systemId])
      .map((sid) => galaxy.systems.find((s) => s.id === sid))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    const statusColor =
      fl.status === 'Engaged'
        ? '#f87171'
        : fl.status === 'Mobilizing'
        ? '#fbbf24'
        : fl.status === 'Refitting'
        ? '#94a3b8'
        : '#38bdf8';

    return (
      <aside className="sidebar-right" aria-label="Inspector">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Military Fleet</span>
              <span className="chip" style={{ borderColor: statusColor, color: statusColor }}>
                {fl.status}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {emp && <NationEmblem empire={emp} species={sp} size={36} />}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <input
                  aria-label="Name"
                  className="input"
                  style={{ fontSize: 13, fontWeight: 700 }}
                  value={fl.name}
                  onChange={(e) => onRenameEntity(selection, e.target.value)}
                />
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {formatRoleLabel(fl.role)} · Naval Usage {fl.navalUsage}
                </div>
              </div>
            </div>

            {emp && (
              <button
                className="btn btn-sm"
                style={{ justifyContent: 'space-between' }}
                onClick={() => onSelect({ type: 'empire', id: emp.id })}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="color-dot" style={{ background: emp.color }} />
                  <span>{emp.name}</span>
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Inspect Nation</span>
              </button>
            )}

            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-label">Combat Power</div>
                <div className="stat-value">{fl.power.toLocaleString()}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Total Warships</div>
                <div className="stat-value">{fl.shipCount}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Naval Weight</div>
                <div className="stat-value">{fl.navalUsage}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Supply Readiness</div>
                <div
                  className="stat-value"
                  style={{ color: maintPct >= 90 ? '#4ade80' : maintPct >= 75 ? '#fbbf24' : '#f87171' }}
                >
                  {maintPct}%
                </div>
              </div>
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">
              <span>Warship Hull Roster</span>
              <Swords size={13} color={emp?.color ?? 'var(--accent)'} />
            </div>
            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-label">Corvettes</div>
                <div className="stat-value">{fl.ships.corvettes}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Destroyers</div>
                <div className="stat-value">{fl.ships.destroyers}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Cruisers</div>
                <div className="stat-value">{fl.ships.cruisers}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Battleships</div>
                <div className="stat-value">{fl.ships.battleships}</div>
              </div>
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">
              <span>Fleet Upkeep Cost / Epoch</span>
              <Shield size={13} color="#fca5a5" />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {formatUpkeepEntries(fl.upkeep).map((item) => (
                <span key={item.label} className="rel-factor-chip" style={{ color: '#fca5a5' }}>
                  <span style={{ color: item.color }}>{item.label}</span> -{item.value.toFixed(1)}
                </span>
              ))}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.38 }}>
              Active patrols, mobilization, and combat engagements draw continuous Alloys, Energy, and
              Munitions from the empire&apos;s national budget.
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">
              <span>Patrol & Deployment Route ({routeSystems.length} Systems)</span>
              <Navigation size={13} color="var(--accent)" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {routeSystems.map((rs, idx) => (
                <button
                  key={`${rs.id}-${idx}`}
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => onSelect({ type: 'system', id: rs.id })}
                >
                  <span>
                    {idx === 0 ? 'Anchor: ' : idx === routeSystems.length - 1 ? 'Target: ' : `Waypoint ${idx}: `}
                    <strong>{rs.name}</strong>
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{rs.spectralClass}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // === TRADE CONVOY INSPECTOR ===
  if (selection.type === 'tradeFleet') {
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
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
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
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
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
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>45% cost</span>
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
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ps.spectralClass}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // === FEDERATION INSPECTOR ===
  if (selection.type === 'federation') {
    const fed = federations.find((f) => f.id === selection.id);
    if (!fed) return null;
    const memberEmpires = fed.memberEmpireIds
      .map((id) => galaxy.empires.find((e) => e.id === id))
      .filter((e): e is Empire => Boolean(e));
    const memberSet = new Set(fed.memberEmpireIds);
    // Include vassals of federation members in bloc totals
    const blocEmpireIds = new Set(fed.memberEmpireIds);
    for (const e of galaxy.empires) {
      if (e.overlordId && memberSet.has(e.overlordId)) {
        blocEmpireIds.add(e.id);
      }
    }
    const blocSystems = galaxy.systems.filter((s) =>
      getSystemEmpires(s).some((eid) => blocEmpireIds.has(eid))
    );
    const totalFleet = memberEmpires.reduce((sum, e) => sum + e.fleetPower, 0);
    const totalPop = blocSystems.reduce(
      (sum, s) =>
        sum +
        s.planets.reduce(
          (ps, p) => (p.colonyEmpireId && blocEmpireIds.has(p.colonyEmpireId) ? ps + p.populationBillions : ps),
          0
        ),
      0
    );
    const fedEvents = galaxy.events
      .filter(
        (ev) =>
          (ev.empireId && memberSet.has(ev.empireId)) ||
          (ev.secondaryEmpireId && memberSet.has(ev.secondaryEmpireId))
      )
      .filter(
        (ev) =>
          ev.category === 'diplomacy' ||
          ev.category === 'war' ||
          ev.title.toLowerCase().includes('federation') ||
          ev.description.includes(fed.name)
      )
      .slice(-14)
      .reverse();

    const cohesionColor =
      fed.cohesion >= 70 ? '#4ade80' : fed.cohesion >= 45 ? '#fbbf24' : '#f87171';

    return (
      <aside className="sidebar-right" aria-label="Inspector">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Galactic Federation</span>
              <span className="chip" style={{ borderColor: fed.color, color: '#fff' }}>
                {fed.type}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  background: `${fed.color}28`,
                  border: `1.5px solid ${fed.color}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Handshake size={20} color={fed.color} />
              </div>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <input
                  aria-label="Name"
                  className="input"
                  style={{ fontSize: 14, fontWeight: 700 }}
                  value={fed.name}
                  onChange={(e) => onRenameEntity(selection, e.target.value)}
                />
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  Founded Yr {fed.foundedYear} · {memberEmpires.length} Member States
                </div>
              </div>
            </div>

            <div className="stat-grid">
              <div className="stat-box">
                <div className="stat-label">Cohesion</div>
                <div className="stat-value" style={{ color: cohesionColor }}>
                  {Math.round(fed.cohesion)}%
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Bloc Systems</div>
                <div className="stat-value">{blocSystems.length}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Combined Fleet</div>
                <div className="stat-value">{totalFleet}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Bloc Pop.</div>
                <div className="stat-value">{formatPeople(totalPop)}</div>
              </div>
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">
              <span>Member Nations ({memberEmpires.length})</span>
              <Users size={13} color={fed.color} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {memberEmpires.map((m) => {
                const sp = galaxy.species.find((s) => s.id === m.speciesId);
                const mSys = galaxy.systems.filter((s) => getSystemEmpires(s).includes(m.id)).length;
                const isLeader = m.id === fed.leaderEmpireId;
                const vassalCount = m.vassalIds?.length ?? 0;
                return (
                  <div {...pressable}
                    key={m.id}
                    className="event-row"
                    style={{ alignItems: 'center' }}
                    onClick={() => onSelect({ type: 'empire', id: m.id })}
                  >
                    <NationEmblem empire={m} species={sp} size={26} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, color: '#fff' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.name}
                        </span>
                        {isLeader && (
                          <span className="chip" style={{ fontSize: 10, borderColor: '#fbbf24', color: '#fde68a' }}>
                            President
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {m.authority ? `${m.authority} · ` : ''}
                        {m.governmentSubType ?? m.government} · {count(mSys, 'system')}
                        {vassalCount > 0 ? ` · ${vassalCount} vassal${vassalCount > 1 ? 's' : ''}` : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="section-card">
            <div className="section-title">Federation Charter & Lore</div>
            <textarea
              aria-label="Description"
              className="textarea"
              rows={4}
              value={fed.lore}
              onChange={(e) => onUpdateLore(selection, e.target.value)}
            />
          </div>

          {fedEvents.length > 0 && (
            <div className="section-card">
              <div className="section-title">Bloc Chronicle ({fedEvents.length})</div>
              {fedEvents.map((ev) => (
                <div key={ev.id} style={{ fontSize: 11, borderLeft: `2px solid ${fed.color}`, paddingLeft: 7 }}>
                  <div style={{ color: fed.color, fontFamily: 'var(--font-mono)', fontSize: 11 }}>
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
    const govDef = emp.governmentSubType ? GOVERNMENT_CATALOG[emp.governmentSubType] : undefined;
    const fed = emp.federationId ? federations.find((f) => f.id === emp.federationId) : null;
    const overlord = emp.overlordId ? galaxy.empires.find((e) => e.id === emp.overlordId) : null;
    const vassals = (emp.vassalIds ?? [])
      .map((vid) => galaxy.empires.find((e) => e.id === vid))
      .filter((e): e is Empire => e !== undefined && e.status !== 'Extinct');
    const relationsList: DiplomaticRelation[] = Object.values(emp.relations ?? {})
      .filter((rel) => {
        const target = galaxy.empires.find((e) => e.id === rel.targetEmpireId);
        return target && target.status !== 'Extinct';
      })
      .sort((a, b) => b.opinion - a.opinion);
    const isFallen = partitionEmpires(galaxy).fallen.some((e) => e.id === emp.id);
    const empEvents = galaxy.events
      .filter((ev) => ev.empireId === emp.id || ev.secondaryEmpireId === emp.id)
      .slice(-15)
      .reverse();

    return (
      <aside className="sidebar-right" aria-label="Inspector">
        <div className="sidebar-body">
          <div className="section-card">
            <div className="section-title">
              <span>Galactic Empire</span>
              <span className="chip">{isFallen ? 'Fallen Empire' : emp.status === 'Fallen' ? 'Stagnant' : emp.status}</span>
            </div>
            {isFallen && <p className="epitaph">{describeFallen(galaxy, emp).epitaph}</p>}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <NationEmblem empire={emp} species={sp} size={46} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <input
                    aria-label="Nation color"
                    type="color"
                    value={emp.color}
                    onChange={(e) => onChangeEmpireColor(emp.id, e.target.value)}
                    style={{ width: 24, height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                  <input
                    aria-label="Name"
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
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {emp.authority ? `${emp.authority} · ` : ''}
                  {emp.governmentSubType ?? emp.government} · Yr {emp.foundedYear}
                  {emp.doctrine ? ` · ${emp.doctrine}` : ''}
                  {sharedSystemsCount > 0 ? ` · ${sharedSystemsCount} shared` : ''}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {emp.authority && (
                <span
                  className="chip"
                  style={{ borderColor: 'rgba(125, 211, 252, 0.45)', color: '#bae6fd' }}
                >
                  <Landmark size={10} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                  {emp.authority}
                </span>
              )}
              {emp.ethics.map((et) => (
                <span key={et} className="chip">
                  {et}
                </span>
              ))}
            </div>

            {govDef && (
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text-secondary)',
                  background: 'rgba(8, 13, 26, 0.55)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 6,
                  padding: '6px 8px',
                  lineHeight: 1.38,
                }}
              >
                <div style={{ fontWeight: 600, color: '#e2ecff', marginBottom: 2 }}>
                  {govDef.shortTitle}
                </div>
                <div>{govDef.description}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                  Divided into: <span style={{ color: '#93c5fd' }}>{govDef.internalDivisionStyle}</span>
                </div>
              </div>
            )}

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

          {!emp.crisisId && <button className="btn btn-sm" onClick={() => onReadCodex(`nation:${emp.id}`)}>Read its codex page</button>}
          <NationLife galaxy={galaxy} empire={emp} displayYear={galaxy.currentYear} compact />
          {!isFallen && (
            <AdministrationPanel key={emp.id} galaxy={galaxy} empire={emp} edit={edit} onGoTo={(id) => onSelect({ type: 'system', id })} />
          )}

          {/* National Budget, Real Upkeep & Naval Capacity */}
          {emp.economy && (() => {
            const eco = emp.economy;
            const up = eco.upkeep;
            const navUsed = eco.navalUsed ?? 0;
            const navCap = eco.navalCapacity ?? 0;
            const overCap = navCap > 0 && navUsed > navCap;
            const maintPct = Math.round((eco.fleetMaintenanceRatio ?? 1) * 100);
            const upkeepRows: { label: string; bundle: ResourceBundle }[] = up
              ? [
                  { label: 'Military Fleets', bundle: up.fleets },
                  { label: 'Trade Convoys', bundle: up.trade },
                  { label: 'Orbital Stations', bundle: up.stations },
                  { label: 'Administration', bundle: up.administration },
                  { label: 'Vassal Tribute', bundle: up.tribute },
                ].filter((row) => formatUpkeepEntries(row.bundle).length > 0)
              : [];

            return (
              <div className="section-card">
                <div className="section-title">
                  <span>National Budget & Upkeep</span>
                  {eco.fiscalHealth && (
                    <span className="chip" style={{ fontSize: 10, ...fiscalHealthStyle(eco.fiscalHealth) }}>
                      {eco.fiscalHealth}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  <span className="chip" style={{ fontSize: 11 }}>
                    Stability {eco.stability}%
                  </span>
                  {navCap > 0 && (
                    <span
                      className="chip"
                      style={{
                        fontSize: 11,
                        borderColor: overCap ? '#f87171' : undefined,
                        color: overCap ? '#fca5a5' : undefined,
                      }}
                    >
                      Naval Cap {navUsed}/{navCap}
                    </span>
                  )}
                  <span
                    className="chip"
                    style={{
                      fontSize: 11,
                      color: maintPct >= 92 ? '#86efac' : maintPct >= 78 ? '#fde68a' : '#fca5a5',
                    }}
                  >
                    Fleet Maint {maintPct}%
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: 4,
                  }}
                >
                  {ALL_RESOURCES.map((res) => {
                    const metaRes = RESOURCE_META[res];
                    const netVal = eco.net[res];
                    return (
                      <div key={res} className="stat-box" style={{ padding: '4px 6px' }}>
                        <div style={{ fontSize: 10, color: metaRes.color, fontWeight: 700 }}>
                          {metaRes.short}
                        </div>
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            fontWeight: 700,
                            color: netVal < -0.5 ? '#f87171' : netVal < 2 ? '#fde68a' : '#e6eefc',
                          }}
                        >
                          {netVal >= 0 ? `+${netVal.toFixed(1)}` : netVal.toFixed(1)}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          +{eco.production[res].toFixed(0)} / -{eco.consumption[res].toFixed(0)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {upkeepRows.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      State Upkeep Breakdown
                    </div>
                    {upkeepRows.map((row) => (
                      <div key={row.label} className="rel-card" style={{ padding: '4px 7px', gap: 3 }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: '#dbeafe' }}>
                          {row.label}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                          {formatUpkeepEntries(row.bundle).map((it) => (
                            <span
                              key={it.label}
                              className="rel-factor-chip"
                              style={{ color: it.value > 0 ? '#fca5a5' : '#86efac' }}
                            >
                              <span style={{ color: it.color }}>{it.label}</span>{' '}
                              {it.value > 0 ? `-${it.value.toFixed(1)}` : `+${Math.abs(it.value).toFixed(1)}`}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Physical Military Fleets */}
          {(() => {
            const empFleets = fleets.filter((f) => f.empireId === emp.id);
            const empConvoys = tradeFleets
              .filter((tf) => tf.fromEmpireId === emp.id || tf.toEmpireId === emp.id)
              .slice(0, 5);
            if (empFleets.length === 0 && empConvoys.length === 0) return null;
            return (
              <div className="section-card">
                <div className="section-title">
                  <span>
                    Fleets & Merchant Convoys ({empFleets.length} / {empConvoys.length})
                  </span>
                  <Swords size={13} color={emp.color} />
                </div>

                {empFleets.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {empFleets.map((fl) => (
                      <button
                        key={fl.id}
                        className="btn btn-sm"
                        style={{ justifyContent: 'space-between', width: '100%' }}
                        onClick={() => onSelect({ type: 'fleet', id: fl.id })}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            minWidth: 0,
                          }}
                        >
                          <span
                            className="color-dot"
                            style={{
                              background: fl.status === 'Engaged' ? '#f87171' : emp.color,
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <strong>{fl.name}</strong> · {fl.shipCount}w
                          </span>
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            color: 'var(--accent)',
                            flexShrink: 0,
                          }}
                        >
                          {fl.power.toLocaleString()}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {empConvoys.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      Top Active Trade Convoys
                    </div>
                    {empConvoys.map((tf) => {
                      const rm = RESOURCE_META[tf.resource];
                      return (
                        <button
                          key={tf.id}
                          className="btn btn-sm"
                          style={{ justifyContent: 'space-between', width: '100%' }}
                          onClick={() => onSelect({ type: 'tradeFleet', id: tf.id })}
                        >
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              minWidth: 0,
                            }}
                          >
                            <span className="color-dot" style={{ background: rm.color, flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {tf.name}
                            </span>
                          </span>
                          <span style={{ fontSize: 11, color: rm.color, flexShrink: 0 }}>
                            {tf.cargoAmount.toFixed(1)} {rm.short}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Unions, Overlord & Vassals */}
          {(fed || overlord || vassals.length > 0) && (
            <div className="section-card">
              <div className="section-title">
                <span>Unions & Subject Hierarchy</span>
                <Handshake size={13} color="#38bdf8" />
              </div>

              {fed && (
                <button
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between', borderColor: `${fed.color}88`, width: '100%' }}
                  onClick={() => onSelect({ type: 'federation', id: fed.id })}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span className="color-dot" style={{ background: fed.color, flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <strong>{fed.name}</strong> ({fed.type})
                    </span>
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                    {fed.leaderEmpireId === emp.id ? 'Leader' : `${Math.round(fed.cohesion)}%`}
                  </span>
                </button>
              )}

              {overlord && (
                <div className="rel-card" style={{ borderColor: 'rgba(192, 132, 252, 0.45)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <button
                      className="btn btn-sm"
                      style={{ flex: 1, justifyContent: 'flex-start', padding: '3px 6px' }}
                      onClick={() => onSelect({ type: 'empire', id: overlord.id })}
                    >
                      <Flag size={11} color="#c084fc" />
                      <span>
                        {emp.subjectType ?? 'Vassal'} of <strong>{overlord.name}</strong>
                      </span>
                    </button>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11,
                        fontWeight: 700,
                        color: opinionColor(emp.loyalty ?? 0),
                      }}
                      title="Subject Loyalty toward Overlord (-100 to +100)"
                    >
                      Loyalty {formatSigned(emp.loyalty ?? 0)}
                    </span>
                  </div>
                </div>
              )}

              {vassals.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Subject Vassals ({vassals.length})
                  </div>
                  {vassals.map((v) => {
                    const vSp = galaxy.species.find((s) => s.id === v.speciesId);
                    return (
                      <button
                        key={v.id}
                        className="btn btn-sm"
                        style={{ justifyContent: 'space-between' }}
                        onClick={() => onSelect({ type: 'empire', id: v.id })}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <NationEmblem empire={v} species={vSp} size={18} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {v.name}
                          </span>
                          <span style={{ fontSize: 11, color: '#d8b4fe' }}>
                            ({v.subjectType ?? 'Vassal'})
                          </span>
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontFamily: 'var(--font-mono)',
                            color: opinionColor(v.loyalty ?? 0),
                          }}
                        >
                          {formatSigned(v.loyalty ?? 0)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Bilateral Diplomatic Relations (-100 to +100) */}
          <div className="section-card">
            <div className="section-title">
              <span>Diplomacy & Relations ({relationsList.length})</span>
              <Shield size={13} />
            </div>

            {relationsList.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                No active diplomatic contacts yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {relationsList.map((rel) => {
                  const other = galaxy.empires.find((e) => e.id === rel.targetEmpireId);
                  if (!other) return null;
                  const otherSp = galaxy.species.find((s) => s.id === other.speciesId);
                  const chips = getFactorChips(rel.factors);
                  return (
                    <div key={rel.targetEmpireId} className="rel-card">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <button
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            color: '#fff',
                            fontWeight: 600,
                            fontSize: 11,
                            cursor: 'pointer',
                            minWidth: 0,
                            textAlign: 'left',
                          }}
                          onClick={() => onSelect({ type: 'empire', id: other.id })}
                        >
                          <NationEmblem empire={other} species={otherSp} size={18} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {other.name}
                          </span>
                        </button>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                          <span className="chip" style={{ fontSize: 10, ...stanceChipStyle(rel.stance) }}>
                            {rel.stance}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11,
                              fontWeight: 700,
                              color: opinionColor(rel.opinion),
                              minWidth: 30,
                              textAlign: 'right',
                            }}
                          >
                            {formatSigned(rel.opinion)}
                          </span>
                        </div>
                      </div>

                      {rel.borderContacts > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          Shared frontier: {rel.borderContacts}{' '}
                          {rel.borderContacts === 1 ? 'hyperlane/system' : 'hyperlanes/systems'}
                        </div>
                      )}

                      {chips.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {chips.map((c) => (
                            <span
                              key={c.label}
                              className="rel-factor-chip"
                              style={{ color: c.value > 0 ? '#86efac' : '#fca5a5' }}
                            >
                              {c.label} {formatSigned(c.value)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="section-card">
            <div className="section-title">Empire Lore</div>
            <textarea
              aria-label="Description"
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
                  <div style={{ color: emp.color, fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                    Year {ev.year} · {ev.title}
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>{ev.description}</div>
                </div>
              ))}
            </div>
          )}
          {!emp.crisisId && (
            <NationEditCard galaxy={galaxy} empire={emp} edit={edit} onPaint={onPaintFor} onDelete={(e) => onDeleteNation(e.id)} />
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
          <Focus size={13} /> Focus the map here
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
