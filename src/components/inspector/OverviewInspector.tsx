import { GATEWAY_KINDS } from '../../sim/beyond';
import { tierNames } from '../../sim/focus';
import React from 'react';
import { count, formatPeople, pressable } from '../format';
import { Handshake, Orbit, Sparkles } from 'lucide-react';
import { getSystemEmpires } from '../../sim/ownership';
import { describeFallen, partitionEmpires } from '../../sim/chronicle';
import type { GalaxyData } from '../../types/galaxy';
import { NationEmblem } from '../NationEmblem';
import { WildList } from '../WildPanel';
import { type InspectorProps } from './Pane';

/** What kind of map this is, in a few words */
const presetText = (g: GalaxyData) =>
  g.parentName ? `One ${g.config.scope} of ${g.parentName}` : `${g.config.preset === 'custom' ? 'hand-drawn' : g.config.preset.replace(/-/g, ' ')} galaxy`;

/** The galaxy as a whole, when nothing is selected. */
export const OverviewInspector: React.FC<InspectorProps> = ({ edit, galaxy, onSelect }) => {
  const federations = galaxy.federations ?? [];
  const fleets = galaxy.fleets ?? [];
  const tradeFleets = galaxy.tradeFleets ?? [];
  const cores = galaxy.cores ?? [];
  const tiers = tierNames(galaxy.config);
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
          <div className="life-dim">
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
            {!!galaxy.armies?.length && (
              <div className="stat-box">
                <div className="stat-label">Field Armies</div>
                <div className="stat-value">{galaxy.armies.length}</div>
              </div>
            )}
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
                    <div className="life-dim">
                      {gate.kind}, via {from.name}. {GATEWAY_KINDS[gate.kind]?.about}.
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
                    <div className="life-dim">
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
                    <div className="life-dim">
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
              Spacefaring Empires ({living.length} Active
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
                      <div className="life-dim">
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
                      <div className="life-dim">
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
          Select a star, nation, or sector on the map to inspect or edit it.
        </div>
      </div>
    </aside>
  );
};
