import React from 'react';
import { armyWorld, whereIs } from '../../sim/armies';
import { skillName, TROOPS } from '../../sim/troops';
import { formatPeople, pressable } from '../format';
import { NationEmblem } from '../NationEmblem';
import { type InspectorOf, Pane } from './Pane';

/** A field army: its strength, where it stands, and where it has fought. */
export const ArmyInspector: React.FC<InspectorOf<'army'>> = ({ galaxy, selection, onSelect, onRenameEntity, onReadCodex }) => {
  const a = galaxy.armies?.find((x) => x.id === selection.id);
  if (!a) return null;
  const emp = galaxy.empires.find((e) => e.id === a.empireId), fleet = a.fleetId ? galaxy.fleets.find((f) => f.id === a.fleetId) : undefined;
  const leader = galaxy.figures?.find((f) => f.id === a.leaderId), at = galaxy.systems.find((s) => s.id === a.systemId), home = armyWorld(galaxy, a.homeId);
  return (
    <Pane>
      <div className="section-card">
        <div className="section-title"><span>Army</span><span className={`chip ${a.status === 'Occupying' ? 'chip-danger' : ''}`}>{a.status}</span></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {emp && <NationEmblem empire={emp} species={galaxy.species.find((s) => s.id === emp.speciesId)} size={36} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <input aria-label="Name" className="input" style={{ fontSize: 13, fontWeight: 700, flex: 1, minWidth: 0, width: '100%' }} title={a.name} value={a.name} onChange={(e) => onRenameEntity(selection, e.target.value)} />
          </div>
        </div>
        <p className="life-note">{TROOPS[a.kind].label}. {TROOPS[a.kind].about}.</p>
        <div className="stat-grid">
          <div className="stat-box"><div className="stat-label">Soldiers</div><div className="stat-value">{formatPeople(a.troops)}</div><div className="life-dim">{Math.round((a.troops / Math.max(1e-9, a.full)) * 100)}% of full strength</div></div>
          <div className="stat-box"><div className="stat-label">Training</div><div className="stat-value">{skillName(a.skill)}</div><div className="life-dim">{Math.round(a.skill * 100)} of 100</div></div>
        </div>
        <p className="life-note">Now {whereIs(galaxy, a)}. Raised {home ? `on ${home.name} ` : ''}in Year {a.raised}.</p>
        <div className="btn-row">
          {emp && <button className="btn btn-sm" onClick={() => onSelect({ type: 'empire', id: emp.id })}>{emp.name}</button>}
          {at && <button className="btn btn-sm" onClick={() => onSelect({ type: 'system', id: at.id })}>{at.name}</button>}
          {fleet && <button className="btn btn-sm" onClick={() => onSelect({ type: 'fleet', id: fleet.id })}>{fleet.name}</button>}
          {leader && <button className="btn btn-sm" onClick={() => onReadCodex(`person:${leader.id}`)}>Commander: {leader.name}</button>}
        </div>
      </div>
      <div className="section-card" style={{ gap: 5 }}>
        <div className="section-title"><span>Battle Record</span></div>
        {a.honors.length === 0 && <div className="life-dim">It has not seen battle.</div>}
        {[...a.honors].reverse().map((h, i) => {
          const event = galaxy.events.find((e) => e.id === h.event);
          const go = event?.systemId && galaxy.systems.some((s) => s.id === event.systemId) ? { ...pressable, onClick: () => onSelect({ type: 'system', id: event.systemId! }) } : {};
          return <div key={i} {...go} className="event-row"><span className="event-year">Yr {h.year}</span><div>{h.text}</div></div>;
        })}
      </div>
    </Pane>
  );
};
