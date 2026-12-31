import React from 'react';
import { crewWord } from '../../sim/navy';
import { getSystemEmpires } from '../../sim/ownership';
import type { Empire, GalaxyData, SelectionTarget } from '../../types/galaxy';
import { count, pressable } from '../format';
import { NationEmblem } from '../NationEmblem';
import { formatSigned, opinionColor, opinionParts, STANCE_STYLE } from '../relations';
import { PactChips } from './Dealings';
import { CurrentWars } from './Rulers';

interface UnionProps { galaxy: GalaxyData; empire: Empire; onNation: (empireId: string) => void; onFederation: (id: string) => void }

/** The federation it belongs to, whom it answers to, and who answers to it. */
export const Unions: React.FC<UnionProps> = ({ galaxy, empire, onNation, onFederation }) => {
  const nation = (id?: string | null) => galaxy.empires.find((e) => e.id === id);
  const fed = galaxy.federations?.find((f) => f.id === empire.federationId);
  const overlord = nation(empire.overlordId);
  const vassals = (empire.vassalIds ?? []).flatMap((id) => nation(id) ?? []).filter((e) => e.status !== 'Extinct');
  if (!fed && !overlord && vassals.length === 0) return null;
  const link = (e: Empire, note?: React.ReactNode) => (
    <button key={e.id} className="btn btn-sm" onClick={() => onNation(e.id)}>
      <span className="color-dot" style={{ background: e.color }} /> {e.name}{note}
    </button>
  );
  const loyalty = (n = 0) => <span style={{ color: opinionColor(n) }} title="Loyalty, from −100 to +100"> {formatSigned(n)}</span>;
  return (
    <dl className="unions">
      {fed && (
        <div>
          <dt>{fed.type}</dt>
          <dd>
            <button className="btn btn-sm" onClick={() => onFederation(fed.id)}>
              <span className="color-dot" style={{ background: fed.color }} /> {fed.name}
              {fed.leaderEmpireId === empire.id ? ' (leader)' : ''}
            </button>
            {fed.memberEmpireIds.filter((id) => id !== empire.id).map((id) => nation(id)).map((e) => e && link(e))}
          </dd>
        </div>
      )}
      {overlord && <div><dt>{empire.subjectType ?? 'Vassal'} of</dt><dd>{link(overlord, loyalty(empire.loyalty))}</dd></div>}
      {vassals.length > 0 && <div><dt>{count(vassals.length, 'subject')}</dt><dd>{vassals.map((v) => link(v, <> ({(v.subjectType ?? 'Vassal').toLowerCase()}){loyalty(v.loyalty)}</>))}</dd></div>}
    </dl>
  );
};

/** Unions, wars, and what every nation it has met thinks of it. */
export const DiplomacyCard: React.FC<UnionProps & { displayYear: number }> = ({ galaxy, empire, displayYear, onNation, onFederation }) => {
  const relations = Object.values(empire.relations ?? {})
    .flatMap((rel) => {
      const other = galaxy.empires.find((e) => e.id === rel.targetEmpireId);
      return other && other.status !== 'Extinct' ? [{ rel, other }] : [];
    })
    .sort((a, b) => b.rel.opinion - a.rel.opinion);
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title"><span>Diplomacy</span></div>
      <CurrentWars galaxy={galaxy} empire={empire} displayYear={displayYear} />
      <Unions galaxy={galaxy} empire={empire} onNation={onNation} onFederation={onFederation} />
      {relations.length === 0 && <div className="life-dim">No diplomatic contacts.</div>}
      <div className="rel-grid">
        {relations.map(({ rel, other }) => (
          <div key={other.id} className="rel-card">
            <div className="rel-head">
              <button onClick={() => onNation(other.id)}>
                <NationEmblem empire={other} species={galaxy.species.find((s) => s.id === other.speciesId)} size={18} />
                <span>{other.name}</span>
              </button>
              <span className="chip" style={STANCE_STYLE[rel.stance]}>{rel.stance}</span>
              <strong style={{ color: opinionColor(rel.opinion) }}>{formatSigned(rel.opinion)}</strong>
            </div>
            <PactChips galaxy={galaxy} a={empire.id} b={other.id} />
            {rel.borderContacts > 0 && <div className="life-dim">{count(rel.borderContacts, 'border crossing')}</div>}
            <div className="rel-parts">
              {opinionParts(rel.factors).map((c) => (
                <span key={c.label} className="rel-factor-chip" style={{ color: c.value > 0 ? '#86efac' : '#fca5a5' }}>{c.label} {formatSigned(c.value)}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/** Its fleets, how well they are kept, and where they stand. */
export const FleetsCard: React.FC<{ galaxy: GalaxyData; empire: Empire; onSelect: (target: NonNullable<SelectionTarget>) => void }> = ({ galaxy, empire, onSelect }) => {
  const fleets = (galaxy.fleets ?? []).filter((f) => f.empireId === empire.id);
  const eco = empire.economy;
  const [used, most] = [eco?.navalUsed ?? 0, eco?.navalCapacity ?? 0];
  const kept = eco?.fleetMaintenanceRatio ?? 1;
  if (fleets.length === 0 && !galaxy.systems.some((s) => getSystemEmpires(s).includes(empire.id))) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title">
        <span>{count(fleets.length, 'fleet')}</span>
        <span className="life-chips" style={{ marginTop: 0 }}>
          {most > 0 && <span className={`chip ${used > most ? 'chip-danger' : ''}`} title="Naval capacity in use">{used} of {most} capacity</span>}
          {eco && <span className={`chip ${kept < 0.78 ? 'chip-danger' : ''}`} title="Percentage of fleet upkeep funded">{Math.round(kept * 100)}% maintained</span>}
        </span>
      </div>
      {fleets.map((f) => (
        <div key={f.id} {...pressable} className="event-row fleet-row" onClick={() => onSelect({ type: 'fleet', id: f.id })}>
          <span className="color-dot" style={{ background: f.status === 'Engaged' ? '#f87171' : empire.color }} />
          <span>
            <strong>{f.name}</strong> <span className="life-dim">{f.status.toLowerCase()} at {galaxy.systems.find((s) => s.id === f.systemId)?.name}</span>
            <div className="life-dim">
              {f.skill !== undefined && `${crewWord(f.skill)} crews. `}{count(f.shipCount, 'ship')}: {([['battleship', f.ships.battleships], ['cruiser', f.ships.cruisers], ['destroyer', f.ships.destroyers], ['corvette', f.ships.corvettes]] as const).filter(([, n]) => n > 0).map(([k, n]) => count(n, k)).join(', ')}
            </div>
          </span>
          <strong title="Fleet power">{f.power.toLocaleString('en-US')}</strong>
        </div>
      ))}
    </div>
  );
};
