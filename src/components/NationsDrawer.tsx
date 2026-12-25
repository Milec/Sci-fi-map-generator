import React, { useMemo, useState } from 'react';
import { count, formatPeople, pressable } from './format';
import {
  Crown,
  Dice5,
  Flag,
  Globe2,
  Handshake,
  Landmark,
  BookText,
  MapPin,
  Orbit,
  Play,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { ALL_RESOURCES, RESOURCE_META } from '../sim/economy';
import { buildEras, buildWars, describeFallen, partitionEmpires } from '../sim/chronicle';
import { formatYear } from '../sim/narrative';
import { getSystemEmpires } from '../sim/ownership';
import { GOVERNMENT_CATALOG } from '../sim/politics';
import type {
  DiplomaticRelation,
  DiplomaticStance,
  Empire,
  FiscalHealth,
  GalaxyData,
  HistoryEvent,
  MapFocus,
  RelationFactors,
  ResourceBundle,
} from '../types/galaxy';
import { NationEmblem } from './NationEmblem';
import { ShipsPanel } from './ShipsPanel';
import { NationLife } from './NationLife';
import { AdministrationPanel } from './AdministrationPanel';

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
    { label: 'Culture', value: factors.culture ?? 0 },
  ];
  return entries.filter((e) => Math.abs(Math.round(e.value)) >= 1);
}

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
  edit: (label: string, update: (g: GalaxyData) => GalaxyData, key?: string) => void;
  onPlayStory: (empireId: string) => void;
  onReadCodex: (empireId: string) => void;
  /** Opens any codex page by its key */
  onRead: (key: string) => void;
  onClose: () => void;
  /** Set while the map shows one region, so that only its nations are listed */
  region?: MapFocus;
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
  region,
  displayYear,
  initialEmpireId,
  onFocusSystem,
  onOpenSystem,
  onJumpToEvent,
  onRenameEmpire,
  onChangeEmpireColor,
  onRerollEmblem,
  edit,
  onPlayStory,
  onReadCodex,
  onRead,
  onClose,
}) => {
  const [statusFilter, setStatusFilter] = useState<'All' | 'Living' | 'Fallen'>('All');
  const [sortBy, setSortBy] = useState<SortKey>('population');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    initialEmpireId ?? null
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
          ? 'Stagnant Power'
          : galaxySharePct >= 50
          ? 'Galactic Hegemon'
          : galaxySharePct >= 28
          ? 'Superpower'
          : galaxySharePct >= 12
          ? 'Great Power'
          : presentSystems.length >= 4
          ? 'Regional Power'
          : 'Minor Power';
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

  const federations = galaxy.federations ?? [];

  const fallenIds = useMemo(
    () => new Set(partitionEmpires(galaxy).fallen.map((e) => e.id)),
    [galaxy]
  );
  const eras = useMemo(() => buildEras(galaxy, buildWars(galaxy)), [galaxy]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nations
      .filter((n) => !region || region.nations.includes(n.empire.id))
      .filter((n) => statusFilter === 'All' || (statusFilter === 'Fallen') === fallenIds.has(n.empire.id))
      .filter((n) => {
        if (!q) return true;
        const fedName = n.empire.federationId
          ? federations.find((f) => f.id === n.empire.federationId)?.name ?? ''
          : '';
        return (
          n.empire.name.toLowerCase().includes(q) ||
          n.speciesName.toLowerCase().includes(q) ||
          n.capitalSystemName.toLowerCase().includes(q) ||
          n.empire.government.toLowerCase().includes(q) ||
          (n.empire.authority ?? '').toLowerCase().includes(q) ||
          (n.empire.governmentSubType ?? '').toLowerCase().includes(q) ||
          fedName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const fallenOrder = Number(fallenIds.has(a.empire.id)) - Number(fallenIds.has(b.empire.id));
        if (fallenOrder !== 0) return fallenOrder;
        // Fallen nations have no living statistics to rank by, so list the latest fall first
        if (fallenIds.has(a.empire.id)) {
          return (b.empire.collapsedYear ?? 0) - (a.empire.collapsedYear ?? 0);
        }
        if (sortBy === 'population') return b.populationBillions - a.populationBillions;
        if (sortBy === 'systems') return b.systemCount - a.systemCount;
        if (sortBy === 'age') return b.ageYears - a.ageYears;
        return b.empire.fleetPower - a.empire.fleetPower;
      });
  }, [nations, federations, fallenIds, statusFilter, query, sortBy, region]);
  const listed = region ? region.nations : galaxy.empires.map((e) => e.id);
  const listedFallen = listed.filter((id) => fallenIds.has(id)).length;

  const activeNation =
    filtered.find((n) => n.empire.id === selectedId) ??
    filtered[0] ??
    null;

  const activeSpecies = activeNation
    ? galaxy.species.find((s) => s.id === activeNation.empire.speciesId)
    : null;

  const activeFederation = activeNation?.empire.federationId
    ? federations.find((f) => f.id === activeNation.empire.federationId) ?? null
    : null;
  const activeOverlord = activeNation?.empire.overlordId
    ? galaxy.empires.find((e) => e.id === activeNation.empire.overlordId) ?? null
    : null;
  const activeVassals = (activeNation?.empire.vassalIds ?? [])
    .map((vid) => galaxy.empires.find((e) => e.id === vid))
    .filter((e): e is Empire => e !== undefined && e.status !== 'Extinct');
  const activeGovDef = activeNation?.empire.governmentSubType
    ? GOVERNMENT_CATALOG[activeNation.empire.governmentSubType]
    : undefined;
  const activeRelations: DiplomaticRelation[] = activeNation && !fallenIds.has(activeNation.empire.id)
    ? Object.values(activeNation.empire.relations ?? {})
        .filter((rel) => {
          const target = galaxy.empires.find((e) => e.id === rel.targetEmpireId);
          return target && target.status !== 'Extinct';
        })
        .sort((a, b) => b.opinion - a.opinion)
    : [];

  const activeEvents = useMemo(() => {
    if (!activeNation) return [];
    const eid = activeNation.empire.id;
    return galaxy.events
      .filter((ev) => ev.empireId === eid || ev.secondaryEmpireId === eid)
      .slice()
      .reverse();
  }, [galaxy.events, activeNation]);

  const eraLabel = (yr: number) =>
    [...eras].reverse().find((e) => e.startYear <= yr)?.title ?? eras[0].title;

  const fallenRecord = useMemo(
    () =>
      activeNation && fallenIds.has(activeNation.empire.id)
        ? describeFallen(galaxy, activeNation.empire)
        : null,
    [galaxy, activeNation, fallenIds]
  );

  return (
    <div className="nations-drawer">
      <div className="chronicle-header">
        <div className="drawer-title">
          <Flag size={15} color="var(--accent)" />
          <h2 style={{ fontSize: 13, margin: 0, whiteSpace: 'nowrap' }}>{region ? `Nations in ${region.name}` : 'Galactic Nations'}</h2>
          <span className="chip" style={{ whiteSpace: 'nowrap' }}>
            {listed.length - listedFallen} active · {listedFallen} fallen
          </span>
        </div>

        <div className="drawer-tools">
          {(['All', 'Living', 'Fallen'] as const).map((st) => (
            <button
              key={st}
              className={`btn btn-sm ${statusFilter === st ? 'btn-active' : ''}`}
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
            >
              {st === 'Living' ? 'Active' : st}
            </button>
          ))}

          {statusFilter !== 'Fallen' && <select
            className="select"
            style={{ height: 24, fontSize: 11, padding: '0 6px' }}
            aria-label="Sort nations"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          >
            <option value="population">Sort: Population</option>
            <option value="systems">Sort: Systems</option>
            <option value="age">Sort: Formation Age</option>
            <option value="fleet">Sort: Fleet Power</option>
          </select>}

          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search
              size={12}
              style={{ position: 'absolute', left: 7, color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 24, height: 24, width: 125, fontSize: 11 }}
              placeholder="Search nations"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

        </div>
        <button className="btn btn-icon drawer-close" onClick={onClose} aria-label="Close Nations">
          <X size={15} />
        </button>
      </div>

      <div className="nations-body">
        {/* Left: Nation List */}
        <div className="nations-list">
          {filtered.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', padding: 16, textAlign: 'center' }}>
              No nations match the current filter.
            </div>
          ) : (
            filtered.map((n, idx) => {
              const isFallen = fallenIds.has(n.empire.id);
              const startsFallen =
                isFallen && (idx === 0 || !fallenIds.has(filtered[idx - 1].empire.id));
              const isSel = activeNation?.empire.id === n.empire.id;
              const nSp = galaxy.species.find((s) => s.id === n.empire.speciesId);
              return (
                <React.Fragment key={n.empire.id}>
                {startsFallen && <div className="list-divider">Fallen Empires</div>}
                <div {...pressable}
                  className={`nation-row ${isSel ? 'selected' : ''} ${isFallen ? 'is-fallen' : ''}`}
                  onClick={() => setSelectedId(n.empire.id)}
                >
                  <span className="emblem-wrap" style={{ display: 'flex' }}>
                    <NationEmblem empire={n.empire} species={nSp} size={28} />
                  </span>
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
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      {isFallen
                        ? `Yr ${n.empire.foundedYear}–${n.empire.collapsedYear ?? '?'}`
                        : `${n.powerRank} · ${n.galaxySharePct}% · Yr ${n.empire.foundedYear}`}
                    </div>
                  </div>
                  {!isFallen && <div style={{ textAlign: 'right', fontSize: 11, whiteSpace: 'nowrap' }}>
                    <div style={{ color: 'var(--accent)', fontWeight: 700 }}>
                      {formatPeople(n.populationBillions)}
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {count(n.systemCount, 'system')}
                    </div>
                  </div>}
                </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Right: Selected Nation Dossier */}
        <div className="nations-dossier">
          {!activeNation ? (
            <div style={{ color: 'var(--text-muted)', padding: 20, textAlign: 'center' }}>
              Select a nation to inspect its age, capital, population, diplomacy, and history.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <NationEmblem empire={activeNation.empire} species={activeSpecies} size={56} />
                <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <input
                      type="color"
                      aria-label="Nation color"
                      value={activeNation.empire.color}
                      onChange={(e) => onChangeEmpireColor(activeNation.empire.id, e.target.value)}
                      style={{ width: 26, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                    <input
                      aria-label="Nation name"
                      className="input"
                      style={{ flex: 1, minWidth: 'min(100% - 32px, 215px)', fontSize: 15, fontWeight: 700 }}
                      value={activeNation.empire.name}
                      onChange={(e) => onRenameEmpire(activeNation.empire.id, e.target.value)}
                    />
                    <button
                      className="btn btn-sm"
                      title="Generate new emblem"
                      onClick={() => onRerollEmblem(activeNation.empire.id)}
                    >
                      <Dice5 size={12} /> Emblem
                    </button>
                    {!activeNation.empire.crisisId && (
                      <>
                        <button className="btn btn-sm" onClick={() => onPlayStory(activeNation.empire.id)}><Play size={12} /> Story</button>
                        <button className="btn btn-sm" onClick={() => onReadCodex(activeNation.empire.id)}><BookText size={12} /> Codex</button>
                      </>
                    )}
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
                      {fallenRecord
                        ? 'Fallen Empire'
                        : `${activeNation.powerRank} (${activeNation.galaxySharePct}%)`}
                    </span>
                    {activeNation.empire.authority && (
                      <span
                        className="chip"
                        style={{ borderColor: 'rgba(125, 211, 252, 0.45)', color: '#bae6fd' }}
                      >
                        <Landmark size={10} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                        {activeNation.empire.authority} ·{' '}
                        {activeNation.empire.governmentSubType ?? activeNation.empire.government}
                      </span>
                    )}
                    {!activeNation.empire.authority && (
                      <span className="chip">{activeNation.empire.government}</span>
                    )}
                    {activeNation.empire.doctrine && (
                      <span className="chip">{activeNation.empire.doctrine}</span>
                    )}
                    {activeFederation && (
                      <span
                        className="chip"
                        style={{
                          borderColor: activeFederation.color,
                          color: '#fff',
                          background: `${activeFederation.color}26`,
                        }}
                      >
                        <Handshake size={10} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                        {activeFederation.name} ({activeFederation.type})
                      </span>
                    )}
                    {activeOverlord && (
                      <button
                        className="chip"
                        style={{
                          borderColor: '#c084fc',
                          color: '#e9d5ff',
                          background: 'rgba(192, 132, 252, 0.16)',
                          cursor: 'pointer',
                        }}
                        onClick={() => setSelectedId(activeOverlord.id)}
                      >
                        {activeNation.empire.subjectType ?? 'Vassal'} of {activeOverlord.name} (Loyalty{' '}
                        {formatSigned(activeNation.empire.loyalty ?? 0)})
                      </button>
                    )}
                    {activeVassals.length > 0 && (
                      <span
                        className="chip"
                        style={{
                          borderColor: '#c084fc',
                          color: '#e9d5ff',
                          background: 'rgba(192, 132, 252, 0.12)',
                        }}
                      >
                        Overlord ({activeVassals.length} vassal{activeVassals.length > 1 ? 's' : ''})
                      </span>
                    )}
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

              {fallenRecord && (
                <div className="epitaph">
                  <p>{fallenRecord.epitaph}</p>
                  {fallenRecord.lastEvent && (
                    <button
                      className="btn btn-sm"
                      style={{ marginTop: 8 }}
                      onClick={() => {
                        onJumpToEvent(fallenRecord.lastEvent!);
                        onClose();
                      }}
                    >
                      Jump to Year {fallenRecord.lastEvent.year}
                    </button>
                  )}
                </div>
              )}

              {activeGovDef && (                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                    background: 'rgba(8, 13, 26, 0.5)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 7,
                    padding: '7px 10px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <span>
                    <strong style={{ color: '#e2ecff' }}>{activeGovDef.shortTitle}:</strong>{' '}
                    {activeGovDef.description}
                  </span>
                  <span style={{ fontSize: 11, color: '#93c5fd', whiteSpace: 'nowrap' }}>
                    {activeGovDef.internalDivisionStyle}
                  </span>
                </div>
              )}

              {/* Key Nation Stats Grid */}
              {!fallenRecord && <div className="nation-stat-grid">
                <div className="stat-box">
                  <div className="stat-label">Formation Age</div>
                  <div className="stat-value" style={{ color: 'var(--accent)' }}>
                    {activeNation.ageYears} yrs
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Founded Yr {activeNation.empire.foundedYear} · {eraLabel(activeNation.empire.foundedYear)}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Capital & Homeworld</div>
                  <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Crown size={12} color="#fbbf24" />
                    <span>{activeNation.capitalSystemName}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    World: {activeNation.homeworldName}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Population</div>
                  <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Users size={12} color="#34d399" />
                    <span>{formatPeople(activeNation.populationBillions)}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {count(activeNation.colonizedWorlds, 'world')} · {count(activeNation.systemCount, 'system')}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Military & Tech</div>
                  <div className="stat-value">
                    Fleet {activeNation.empire.fleetPower} · Tier {activeNation.empire.techLevel}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {activeNation.stationsCount} orbital installations
                  </div>
                </div>
              </div>}

              <NationLife
                onRead={onRead}
                key={activeNation.empire.id}
                galaxy={galaxy}
                empire={activeNation.empire}
                displayYear={displayYear}
              />

              {activeNation.empire.status !== 'Extinct' && !activeNation.empire.crisisId && <ShipsPanel galaxy={galaxy} empire={activeNation.empire} />}

              {!fallenRecord && (
                <AdministrationPanel
                  key={`admin-${activeNation.empire.id}`}
                  galaxy={galaxy}
                  empire={activeNation.empire}
                  displayYear={displayYear}
                  edit={edit}
                  onGoTo={(sid) => {
                    onFocusSystem(sid);
                    onClose();
                  }}
                />
              )}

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
                    <MapPin size={12} /> Focus {fallenRecord ? 'Last Capital' : 'Capital'} ({activeNation.capitalSystemName})
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      onOpenSystem(activeNation.empire.capitalSystemId);
                    }}
                  >
                    <Orbit size={12} /> Open Orbital View
                  </button>
                </div>
              )}

              {/* National Economy (6 Resources + Itemized State Upkeep + Physical Fleets & Trade) */}
              {!fallenRecord && activeNation.empire.economy && (() => {
                const eco = activeNation.empire.economy;
                const empRoutes = galaxy.tradeRoutes.filter(
                  (tr) =>
                    tr.fromEmpireId === activeNation.empire.id ||
                    tr.toEmpireId === activeNation.empire.id
                );
                const empFleets = (galaxy.fleets ?? []).filter(
                  (f) => f.empireId === activeNation.empire.id
                );
                const stab = eco.stability;
                const maintPct = Math.round((eco.fleetMaintenanceRatio ?? 1) * 100);
                const navUsed = eco.navalUsed ?? 0;
                const navCap = eco.navalCapacity ?? 0;
                const healthColor = (h?: FiscalHealth): React.CSSProperties | undefined =>
                  h === 'Surplus'
                    ? { borderColor: '#34d399', color: '#6ee7b7' }
                    : h === 'Balanced'
                    ? { borderColor: '#38bdf8', color: '#7dd3fc' }
                    : h === 'Strained'
                    ? { borderColor: '#fbbf24', color: '#fde68a' }
                    : h === 'Deficit'
                    ? { borderColor: '#f87171', color: '#fca5a5', background: 'rgba(248, 113, 113, 0.14)' }
                    : undefined;

                const formatCosts = (b: ResourceBundle) =>
                  ALL_RESOURCES.map((r) => ({
                    label: RESOURCE_META[r].short,
                    color: RESOURCE_META[r].color,
                    value: b[r],
                  })).filter((x) => Math.abs(x.value) >= 0.05);

                const upkeepRows = eco.upkeep
                  ? [
                      { label: 'Fleets', bundle: eco.upkeep.fleets },
                      { label: 'Trade Convoys', bundle: eco.upkeep.trade },
                      { label: 'Stations', bundle: eco.upkeep.stations },
                      { label: 'Administration', bundle: eco.upkeep.administration },
                      { label: 'Vassal Tribute', bundle: eco.upkeep.tribute },
                    ].filter((row) => formatCosts(row.bundle).length > 0)
                  : [];

                return (
                  <div className="section-card" style={{ gap: 7 }}>
                    <div className="section-title" style={{ flexWrap: 'wrap' }}>
                      <span>National Economy, Upkeep & Logistics</span>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {eco.fiscalHealth && (
                          <span className="chip" style={healthColor(eco.fiscalHealth)}>
                            {eco.fiscalHealth}
                          </span>
                        )}
                        <span
                          className="chip"
                          style={{
                            color: stab >= 75 ? '#4ade80' : stab >= 55 ? '#fbbf24' : '#fca5a5',
                          }}
                        >
                          Stability {stab}%
                        </span>
                        {navCap > 0 && (
                          <span
                            className="chip"
                            style={{ color: navUsed > navCap ? '#fca5a5' : undefined }}
                          >
                            Naval {navUsed}/{navCap}
                          </span>
                        )}
                        <span className="chip">Maint {maintPct}%</span>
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
                                color: net < -0.5 ? '#f87171' : net < 2 ? '#fde68a' : '#e6eefc',
                              }}
                            >
                              {net >= 0 ? `+${net.toFixed(1)}` : net.toFixed(1)}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              P {eco.production[res].toFixed(0)} · C {eco.consumption[res].toFixed(0)}
                              {Math.abs(tr) >= 0.5
                                ? ` · T ${tr > 0 ? `+${tr.toFixed(0)}` : tr.toFixed(0)}`
                                : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {upkeepRows.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Itemized State Upkeep & Costs
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                            gap: 5,
                          }}
                        >
                          {upkeepRows.map((row) => (
                            <div key={row.label} className="rel-card" style={{ padding: '5px 7px', gap: 3 }}>
                              <div style={{ fontSize: 11, fontWeight: 700, color: '#dbeafe' }}>
                                {row.label}
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                                {formatCosts(row.bundle).map((it) => (
                                  <span
                                    key={it.label}
                                    className="rel-factor-chip"
                                    style={{ color: it.value > 0 ? '#fca5a5' : '#86efac' }}
                                  >
                                    <span style={{ color: it.color }}>{it.label}</span>{' '}
                                    {it.value > 0
                                      ? `-${it.value.toFixed(1)}`
                                      : `+${Math.abs(it.value).toFixed(1)}`}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {empFleets.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Active Military Fleets ({empFleets.length})
                        </div>
                        {empFleets.map((fl) => {
                          const anchor = galaxy.systems.find((s) => s.id === fl.systemId);
                          return (
                            <div {...pressable}
                              key={fl.id}
                              className="event-row"
                              style={{ padding: '4px 7px', fontSize: 11, alignItems: 'center' }}
                              onClick={() => {
                                onFocusSystem(fl.systemId);
                                onClose();
                              }}
                            >
                              <span
                                className="color-dot"
                                style={{
                                  background:
                                    fl.status === 'Engaged' ? '#f87171' : activeNation.empire.color,
                                }}
                              />
                              <span style={{ fontWeight: 600, color: '#fff' }}>{fl.name}</span>
                              <span style={{ flex: 1, fontSize: 11, color: 'var(--text-secondary)' }}>
                                {fl.shipCount} ships ({fl.ships.battleships}BB/{fl.ships.cruisers}CA/
                                {fl.ships.destroyers}DD/{fl.ships.corvettes}CT) · {anchor?.name ?? ''}
                              </span>
                              <span className="chip" style={{ fontSize: 10 }}>
                                {fl.status}
                              </span>
                              <span
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: 11,
                                  color: 'var(--accent)',
                                  minWidth: 42,
                                  textAlign: 'right',
                                }}
                              >
                                {fl.power}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {empRoutes.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Top Hyperlane Trade Convoys ({empRoutes.length})
                        </div>
                        {empRoutes.slice(0, 4).map((tr) => {
                          const fromSys = galaxy.systems.find((s) => s.id === tr.fromSystemId);
                          const toSys = galaxy.systems.find((s) => s.id === tr.toSystemId);
                          const isExport = tr.fromEmpireId === activeNation.empire.id;
                          const resMeta = RESOURCE_META[tr.resource];
                          const hops = Math.max(1, (tr.path?.length ?? 2) - 1);
                          return (
                            <div {...pressable}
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
                                <span className="chip" style={{ fontSize: 10 }}>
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
                    <strong>{activeSpecies.name}</strong> ({activeSpecies.archetype}) · Traits: {activeSpecies.traits.join(', ')}
                    <div>
                      {activeSpecies.parentSpeciesId
                        ? `Diverged from the ${galaxy.species.find((s) => s.id === activeSpecies.parentSpeciesId)?.name ?? 'parent species'} in ${formatYear(activeSpecies.emergedYear)}`
                        : `Sapient ${formatYear(activeSpecies.emergedYear)}`}
                      {activeSpecies.milestones && ` · first farms ${formatYear(activeSpecies.milestones.agriculture)}`}
                      {!activeSpecies.parentSpeciesId && activeSpecies.ftlYear !== null && ` · starflight ${formatYear(activeSpecies.ftlYear)}`}
                    </div>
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

              {/* Diplomacy, Unions & Bilateral Relations */}
              <div className="section-card" style={{ gap: 7 }}>
                <div className="section-title">
                  <span>Diplomacy & Relations ({activeRelations.length})</span>
                  <Shield size={12} />
                </div>

                {(activeFederation || activeOverlord || activeVassals.length > 0) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', fontSize: 11 }}>
                    {activeFederation && (
                      <>
                        <strong style={{ color: '#7dd3fc' }}>Federation:</strong>
                        {activeFederation.memberEmpireIds
                          .filter((mid) => mid !== activeNation.empire.id)
                          .map((mid) => {
                            const mem = galaxy.empires.find((e) => e.id === mid);
                            if (!mem) return null;
                            return (
                              <button
                                key={mid}
                                className="btn btn-sm"
                                onClick={() => setSelectedId(mid)}
                              >
                                <span className="color-dot" style={{ background: mem.color }} />
                                {mem.name}
                              </button>
                            );
                          })}
                      </>
                    )}
                    {activeOverlord && (
                      <>
                        <strong style={{ color: '#d8b4fe' }}>Overlord:</strong>
                        <button
                          className="btn btn-sm"
                          onClick={() => setSelectedId(activeOverlord.id)}
                        >
                          <span className="color-dot" style={{ background: activeOverlord.color }} />
                          {activeOverlord.name}
                        </button>
                      </>
                    )}
                    {activeVassals.length > 0 && (
                      <>
                        <strong style={{ color: '#d8b4fe' }}>Vassals:</strong>
                        {activeVassals.map((v) => (
                          <button
                            key={v.id}
                            className="btn btn-sm"
                            onClick={() => setSelectedId(v.id)}
                          >
                            <span className="color-dot" style={{ background: v.color }} />
                            {v.name} ({v.subjectType ?? 'Vassal'} {formatSigned(v.loyalty ?? 0)})
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {activeRelations.length === 0 ? (
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    No active diplomatic contacts recorded.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                      gap: 6,
                    }}
                  >
                    {activeRelations.map((rel) => {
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
                              onClick={() => setSelectedId(other.id)}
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
                                }}
                              >
                                {formatSigned(rel.opinion)}
                              </span>
                            </div>
                          </div>
                          {rel.borderContacts > 0 && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {rel.borderContacts} border {rel.borderContacts === 1 ? 'crossing' : 'crossings'}
                            </div>
                          )}
                          {chips.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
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

              {/* Nation Chronicle */}
              {activeEvents.length > 0 && (
                <div className="section-card" style={{ gap: 5 }}>
                  <div className="section-title">
                    <span>History ({activeEvents.length})</span>
                  </div>
                  {activeEvents.slice(0, 12).map((ev) => (
                    <div {...pressable}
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
