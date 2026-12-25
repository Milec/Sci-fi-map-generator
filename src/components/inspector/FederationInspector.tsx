import React from 'react';
import { count, formatPeople, pressable } from '../format';
import { Handshake, Users } from 'lucide-react';
import { getSystemEmpires } from '../../sim/ownership';
import type { Empire } from '../../types/galaxy';
import { NationEmblem } from '../NationEmblem';
import { type InspectorOf } from './Pane';

/** A federation and its members. */
export const FederationInspector: React.FC<InspectorOf<'federation'>> = ({ galaxy, selection, onSelect, onRenameEntity, onUpdateLore }) => {
  const federations = galaxy.federations ?? [];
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
              <div className="life-dim">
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
                    <div className="life-dim">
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
          <div className="section-title">Federation Notes</div>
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
            <div className="section-title">Federation History ({fedEvents.length})</div>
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
};
