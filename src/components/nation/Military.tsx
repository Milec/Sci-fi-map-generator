import React, { useMemo, useState } from 'react';
import { armyRank, whereIs } from '../../sim/armies';
import { fightNote } from '../../sim/landings';
import { shortNationName } from '../../sim/narrative';
import { skillName, TROOPS } from '../../sim/troops';
import type { Army, Empire, GalaxyData, SelectionTarget } from '../../types/galaxy';
import { count, formatPeople, pressable } from '../format';
import { Shares } from '../Shares';

/** One army in a list: what it is, where it is, and how strong. */
export const ArmyRow: React.FC<{ galaxy: GalaxyData; army: Army; onSelect: (target: NonNullable<SelectionTarget>) => void }> = ({ galaxy, army: a, onSelect }) => {
  const nation = galaxy.empires.find((e) => e.id === a.empireId), wins = a.honors.filter((h) => h.won).length;
  return (
    <div {...pressable} className="event-row fleet-row" onClick={() => onSelect({ type: 'army', id: a.id })}>
      <span className="color-dot" style={{ background: a.status === 'Occupying' ? '#f87171' : nation?.color }} />
      <span>
        <strong>{a.name}</strong> <span className="life-dim">{whereIs(galaxy, a)}</span>
        <div className="life-dim">{TROOPS[a.kind].label}, {skillName(a.skill).toLowerCase()}{wins ? `, ${count(wins, 'victory', 'victories')}` : ''}</div>
      </span>
      <strong title="Soldiers">{formatPeople(a.troops)}</strong>
    </div>
  );
};

const FIRST = 6;
/** Who serves on the ground, where they are posted, and what the ships could carry. */
export const ArmiesCard: React.FC<{ galaxy: GalaxyData; empire: Empire; onSelect: (target: NonNullable<SelectionTarget>) => void }> = ({ galaxy, empire, onSelect }) => {
  const [all, setAll] = useState(false);
  const f = empire.forces;
  const armies = useMemo(() => (galaxy.armies ?? []).filter((a) => a.empireId === empire.id).sort(armyRank), [galaxy.armies, empire.id]);
  const posts = useMemo(
    () => galaxy.systems.flatMap((system) => system.planets.filter((p) => p.colonyEmpireId === empire.id && (p.garrison ?? 0) > 0).map((p) => ({ system, p }))).sort((a, b) => b.p.garrison! - a.p.garrison!),
    [galaxy.systems, empire.id]
  );
  if (!f) return null;
  const abroad = armies.filter((a) => a.status === 'Embarked').reduce((n, a) => n + a.troops, 0);
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Ground Forces</span>
        <span className={`chip ${f.readiness < 0.6 ? 'chip-danger' : ''}`} title="Soldiers under arms, compared with full strength">{Math.round(f.readiness * 100)}% of strength</span>
      </div>
      <div className="stat-grid">
        <div className="stat-box"><div className="stat-label">Field armies</div><div className="stat-value">{formatPeople(f.field)}</div><div className="life-dim">{count(armies.length, 'army', 'armies')}</div></div>
        <div className="stat-box"><div className="stat-label">Garrisons</div><div className="stat-value">{formatPeople(f.garrisons)}</div><div className="life-dim">{count(posts.length, 'world')}</div></div>
        <div className="stat-box"><div className="stat-label">Troop capacity</div><div className="stat-value">{formatPeople(f.lift)}</div><div className="life-dim">the fleets can carry</div></div>
        <div className="stat-box"><div className="stat-label">Embarked</div><div className="stat-value">{formatPeople(abroad)}</div><div className="life-dim">aboard now</div></div>
      </div>
      {armies.length > 0 && <Shares title="Kinds of troops" parts={kindsOf(armies)} />}
      {armies.slice(0, all ? undefined : FIRST).map((a) => <ArmyRow key={a.id} galaxy={galaxy} army={a} onSelect={onSelect} />)}
      {armies.length > FIRST && !all && <button className="btn btn-sm" onClick={() => setAll(true)}>Show all {armies.length} armies</button>}
      {posts.length > 1 && (
        <p className="life-note">
          <span className="life-dim">Largest garrisons</span>{' '}
          {posts.slice(0, 4).map(({ system, p }, i) => (
            <React.Fragment key={p.id}>{i > 0 && ', '}<button className="link-button" onClick={() => onSelect({ type: 'system', id: system.id })}>{p.name}</button> ({formatPeople(p.garrison!)})</React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
};

const KIND_COLORS = { levy: '#94a3b8', line: '#338ced', armor: '#d28e05', assault: '#e24d8b', guard: '#9887ef', drones: '#00a888', brood: '#0aac23' };
function kindsOf(armies: Army[]) {
  const by = new Map<Army['kind'], number>();
  for (const a of armies) by.set(a.kind, (by.get(a.kind) ?? 0) + a.troops);
  const total = [...by.values()].reduce((a, b) => a + b, 0) || 1;
  return [...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ label: TROOPS[k].plural, share: n / total, color: KIND_COLORS[k] }));
}

/** Landings this nation has made or met, latest first. */
export const LandingsCard: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number }> = ({ galaxy, empire, displayYear }) => {
  const [all, setAll] = useState(false);
  const fights = useMemo(
    () => galaxy.events
      .filter((e) => e.year <= displayYear && e.battle?.ground && (e.empireId === empire.id || e.secondaryEmpireId === empire.id))
      .flatMap((e) => e.battle!.ground!.filter((f) => f.result !== 'bypassed').map((f) => ({ e, f, attacked: e.battle!.attackerId === empire.id })))
      .reverse(),
    [galaxy.events, empire.id, displayYear]
  );
  if (!fights.length) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Ground Campaigns</span><span className="life-dim">{count(fights.length, 'landing')}</span></div>
      {fights.slice(0, all ? undefined : FIRST).map(({ e, f, attacked }, i) => (
        <div key={`${e.id}-${f.planetId}-${i}`} className="event-row">
          <span className="event-year">Yr {e.year}</span>
          <div>
            <strong>{fightNote(f)}</strong> <span className="life-dim">{attacked ? 'as attacker' : 'as defender'}. {f.why}.</span>
            {!!f.allies?.length && <div className="life-dim">With help from {f.allies.map((id) => shortNationName(galaxy.empires.find((x) => x.id === id)?.name ?? 'others')).join(' and ')}</div>}
            {f.attackerDead + f.defenderDead > 0.0005 && <div className="life-dim">Dead: {formatPeople(f.attackerDead)} of {formatPeople(f.landed)} who landed, {formatPeople(f.defenderDead)} of {formatPeople(f.defended)} defenders</div>}
          </div>
        </div>
      ))}
      {fights.length > FIRST && !all && <button className="btn btn-sm" onClick={() => setAll(true)}>Show all {fights.length}</button>}
    </div>
  );
};
