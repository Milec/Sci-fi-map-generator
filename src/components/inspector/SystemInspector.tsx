import { OfficesCard } from '../Companies';
import { tierNames } from '../../sim/focus';
import { GarrisonCard } from '../GarrisonCard';
import { ClaimNote } from '../nation/Dealings';
import { WrecksCard } from '../ShipCards';
import { BattleButton } from '../BattleButton';
import React from 'react';
import { count, formatPeople, holdingText, nationOption, pressable } from '../format';
import { ExternalLink, Globe2, Orbit } from 'lucide-react';
import { LanesCard, SystemEditCard } from '../EditorPanels';
import { getPlanetHarvesters, isUninhabitablePlanet } from '../../sim/economy';
import { getSystemEmpireHoldings } from '../../sim/ownership';
import { SPECTRAL_META } from '../../sim/systems';
import { biomeLabel } from '../../sim/narrative';
import { NationEmblem } from '../NationEmblem';
import { PartyCard } from '../GameMasterDialog';
import { WildCard } from '../WildPanel';
import { starNote } from '../../sim/etymology';
import { NameNote } from '../NameNote';
import { ChainOfCommand } from '../AdministrationPanel';
import { type InspectorOf } from './Pane';

/** One star system: what it is, who holds it, and what happened there. */
export const SystemInspector: React.FC<InspectorOf<'system'>> = ({ edit, onAddMarker, onDeleteItem, onGameMaster, onPrint, galaxy, selection, onSelect, onOpenSystem, onReadCodex, onRenameEntity, onUpdateLore, onChangeSystemEmpire }) => {
  const tiers = tierNames(galaxy.config);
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
          <NameNote note={starNote(galaxy, sys)} />
          <div className="life-dim">{meta.label}</div>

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
            <BattleButton maps={(b) => b.starMaps(galaxy, sys)}>Battle maps</BattleButton>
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
                    <span className="life-dim">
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

        <GarrisonCard galaxy={galaxy} system={sys} onSelect={onSelect} />
        <ClaimNote galaxy={galaxy} system={sys} />
        <OfficesCard galaxy={galaxy} system={sys} />
        <WrecksCard galaxy={galaxy} system={sys} />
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
                <div className="life-dim">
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
          <div className="section-title">System Notes</div>
          <textarea
            aria-label="Description"
            className="textarea"
            rows={3}
            placeholder="Add GM notes for this star system..."
            value={sys.lore}
            onChange={(e) => onUpdateLore(selection, e.target.value)}
          />
        </div>

        {sysEvents.length > 0 && (
          <div className="section-card">
            <div className="section-title">System History ({sysEvents.length})</div>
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
};
