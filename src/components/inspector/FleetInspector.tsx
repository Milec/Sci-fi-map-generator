import React from 'react';
import { Navigation, Shield, Swords } from 'lucide-react';
import type { FleetRole } from '../../types/galaxy';
import { NationEmblem } from '../NationEmblem';
import { Costs } from '../ResourceLedger';
import { ArmyRow } from '../nation/Military';
import { count, formatPeople } from '../format';
import { ShipRow } from '../ShipCards';
import { crewWord, shipsOf } from '../../sim/navy';
import { type InspectorOf } from './Pane';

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


/** A war fleet. */
export const FleetInspector: React.FC<InspectorOf<'fleet'>> = ({ galaxy, selection, onSelect, onRenameEntity }) => {
  const fleets = galaxy.fleets ?? [];
  const fl = fleets.find((f) => f.id === selection.id);
  if (!fl) return null;
  const emp = galaxy.empires.find((e) => e.id === fl.empireId);
  const sp = emp ? galaxy.species.find((s) => s.id === emp.speciesId) : null;
  const maintPct = Math.round((emp?.economy?.fleetMaintenanceRatio ?? 1) * 100);
  const routeSystems = (fl.route.length > 0 ? fl.route : [fl.systemId])
    .map((sid) => galaxy.systems.find((s) => s.id === sid))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const aboard = (galaxy.armies ?? []).filter((a) => a.fleetId === fl.id);
  const named = shipsOf(galaxy, fl.empireId).filter((w) => w.fleetId === fl.id), admiral = galaxy.figures?.find((f) => f.id === fl.leaderId);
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
              <div className="life-dim">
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
              <span className="life-dim">Inspect Nation</span>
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

        {(fl.skill !== undefined || named.length > 0) && (
          <div className="section-card" style={{ gap: 7 }}>
            <div className="section-title"><span>Service Record</span><span className="life-dim">{fl.founded !== undefined ? `Formed in Year ${fl.founded}` : ''}</span></div>
            <div className="life-dim">
              {crewWord(fl.skill)} crews{admiral ? <>, commanded by <strong>{admiral.name}</strong></> : ''}. {fl.record ? `${count(fl.record[0], 'battle')} won, ${fl.record[1]} lost.` : 'It has not fought a battle yet.'}
            </div>
            {named.map((w) => <ShipRow key={w.id} galaxy={galaxy} ship={w} />)}
            {[...(fl.honors ?? [])].reverse().slice(0, 5).map((h, i) => <div key={i} className="life-row"><div><span className="event-year">Yr {h.year}</span> {h.text}</div></div>)}
          </div>
        )}

        {aboard.length > 0 && (
          <div className="section-card" style={{ gap: 7 }}>
            <div className="section-title"><span>Troops Aboard</span><span className="life-dim">{formatPeople(aboard.reduce((n, a) => n + a.troops, 0))}</span></div>
            {aboard.map((a) => <ArmyRow key={a.id} galaxy={galaxy} army={a} onSelect={onSelect} />)}
          </div>
        )}

        <div className="section-card">
          <div className="section-title">
            <span>Fleet Upkeep Cost / Epoch</span>
            <Shield size={13} color="#fca5a5" />
          </div>
          <Costs bundle={fl.upkeep} />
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
                <span className="life-dim">{rs.spectralClass}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
