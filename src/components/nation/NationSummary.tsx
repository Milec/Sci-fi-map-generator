import React from 'react';
import { ArrowUpRight, BookText, Crown } from 'lucide-react';
import { describeFallen, partitionEmpires } from '../../sim/chronicle';
import type { Empire, GalaxyData, SelectionTarget } from '../../types/galaxy';
import { formatPeople } from '../format';
import { nationFigures } from './figures';
import { Unions } from './Foreign';
import { NationHeader, type NationEdits } from './NationHeader';
import { CurrentRuler, CurrentWars } from './Rulers';

interface SummaryProps extends NationEdits {
  galaxy: GalaxyData;
  empire: Empire;
  onSelect: (target: SelectionTarget) => void;
  onRead: (key: string) => void;
  onOpenPage: (empireId: string) => void;
}

/** A nation at a glance, for the inspector. Its page has the rest. */
export const NationSummary: React.FC<SummaryProps> = ({ galaxy, empire: e, onSelect, onRead, onOpenPage, ...edits }) => {
  const [f] = nationFigures(galaxy, galaxy.currentYear, [e]);
  const fallen = partitionEmpires(galaxy).fallen.some((x) => x.id === e.id);
  const stats: [string, React.ReactNode][] = [
    ['Systems', f.systems],
    ['Population', formatPeople(f.population)],
    ['Stability', e.economy ? `${e.economy.stability}%` : '—'],
    ['Fleet power', e.fleetPower.toLocaleString('en-US')],
  ];
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Nation</span>
        <span className="chip">{fallen ? 'Fallen Empire' : e.crisisId ? 'Galactic crisis' : f.rank}</span>
      </div>
      <NationHeader galaxy={galaxy} empire={e} size={46} {...edits} />
      <div className="life-dim">{e.governmentSubType ?? e.government} · founded Year {e.foundedYear}</div>
      {fallen ? <p className="epitaph">{describeFallen(galaxy, e).epitaph}</p> : (
        <div className="stat-grid">
          {stats.map(([label, value]) => (
            <div key={label} className="stat-box"><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>
          ))}
        </div>
      )}
      {!fallen && <CurrentRuler galaxy={galaxy} empire={e} displayYear={galaxy.currentYear} onRead={onRead} />}
      <CurrentWars galaxy={galaxy} empire={e} displayYear={galaxy.currentYear} />
      {!fallen && <Unions galaxy={galaxy} empire={e} onNation={(id) => onSelect({ type: 'empire', id })} onFederation={(id) => onSelect({ type: 'federation', id })} />}
      {f.capital !== 'Unknown' && (
        <button className="btn btn-sm" onClick={() => onSelect({ type: 'system', id: e.capitalSystemId })}>
          <Crown size={12} color="#fbbf24" /> {fallen ? 'Last capital' : 'Capital'}: {f.capital}
        </button>
      )}
      <button className="btn btn-primary" onClick={() => onOpenPage(e.id)}><ArrowUpRight size={13} /> Open nation page</button>
      {!e.crisisId && <button className="btn btn-sm" onClick={() => onRead(`nation:${e.id}`)}><BookText size={12} /> Open in Codex</button>}
    </div>
  );
};
