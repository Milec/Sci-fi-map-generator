import React, { useMemo, useState } from 'react';
import { Flag, Search, X } from 'lucide-react';
import { partitionEmpires } from '../sim/chronicle';
import type { MapFocus } from '../types/galaxy';
import { count, formatPeople } from './format';
import { nationFigures } from './nation/figures';
import { NationPage, type NationPageProps } from './nation/NationPage';
import { NationEmblem } from './NationEmblem';

interface NationsDrawerProps extends Omit<NationPageProps, 'nation'> {
  /** The nation whose page is open, or null for the first in the list */
  selectedId: string | null;
  onClose: () => void;
  /** Set while the map shows one region, so that only its nations are listed */
  region?: MapFocus;
}

const SORTS = {
  population: 'Population',
  systems: 'Systems',
  age: 'Age',
  fleet: 'Fleet power',
} as const;

/** Every nation there is or was, beside the page of the one chosen. */
export const NationsDrawer: React.FC<NationsDrawerProps> = ({ selectedId, region, onClose, ...page }) => {
  const { galaxy, displayYear, onNation } = page;
  const [status, setStatus] = useState<'All' | 'Living' | 'Fallen'>('All');
  const [sortBy, setSortBy] = useState<keyof typeof SORTS>('population');
  const [query, setQuery] = useState('');

  const nations = useMemo(() => nationFigures(galaxy, displayYear), [galaxy, displayYear]);
  const fallen = useMemo(() => new Set(partitionEmpires(galaxy).fallen.map((e) => e.id)), [galaxy]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const federation = new Map(galaxy.federations?.map((f) => [f.id, f.name]));
    return nations
      .filter(({ empire: e }) => (!region || region.nations.includes(e.id)) && (status === 'All' || (status === 'Fallen') === fallen.has(e.id)))
      .filter((n) =>
        [n.empire.name, n.species, n.capital, n.empire.government, n.empire.authority, n.empire.governmentSubType, federation.get(n.empire.federationId ?? '')]
          .some((text) => text?.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const gone = Number(fallen.has(a.empire.id)) - Number(fallen.has(b.empire.id));
        if (gone !== 0) return gone;
        // Fallen nations have no living statistics to rank by, so list the latest fall first
        if (fallen.has(a.empire.id)) return (b.empire.collapsedYear ?? 0) - (a.empire.collapsedYear ?? 0);
        return sortBy === 'fleet' ? b.empire.fleetPower - a.empire.fleetPower : b[sortBy] - a[sortBy];
      });
  }, [nations, galaxy.federations, fallen, status, query, sortBy, region]);

  const listed = region ? region.nations : galaxy.empires.map((e) => e.id);
  const gone = listed.filter((id) => fallen.has(id)).length;
  const active = nations.find((n) => n.empire.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="nations-drawer">
      <div className="chronicle-header">
        <div className="drawer-title">
          <Flag size={15} color="var(--accent)" />
          <h2>{region ? `Nations in ${region.name}` : 'Galactic Nations'}</h2>
          <span className="chip">{listed.length - gone} active · {gone} fallen</span>
        </div>
        <div className="drawer-tools">
          {(['All', 'Living', 'Fallen'] as const).map((s) => (
            <button key={s} className={`btn btn-sm ${status === s ? 'btn-active' : ''}`} aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'Living' ? 'Active' : s}
            </button>
          ))}
          {status !== 'Fallen' && (
            <select className="select" aria-label="Sort nations" value={sortBy} onChange={(e) => setSortBy(e.target.value as keyof typeof SORTS)}>
              {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>Sort: {label}</option>)}
            </select>
          )}
          <div className="search-box">
            <Search size={12} />
            <input className="input" aria-label="Search nations" placeholder="Search nations" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        <button className="btn btn-icon drawer-close" onClick={onClose} aria-label="Close Nations"><X size={15} /></button>
      </div>

      <div className="nations-body">
        <div className="nations-list">
          {filtered.length === 0 && <div className="list-empty">No nations match the current filter.</div>}
          {filtered.map((n, i) => {
            const e = n.empire;
            const isFallen = fallen.has(e.id);
            return (
              <React.Fragment key={e.id}>
                {isFallen && (i === 0 || !fallen.has(filtered[i - 1].empire.id)) && <div className="list-divider">Fallen Empires</div>}
                <button
                  className={`nation-row ${active?.empire.id === e.id ? 'selected' : ''} ${isFallen ? 'is-fallen' : ''}`}
                  aria-pressed={active?.empire.id === e.id}
                  onClick={() => onNation(e.id)}
                >
                  <span className="emblem-wrap"><NationEmblem empire={e} species={galaxy.species.find((s) => s.id === e.speciesId)} size={28} /></span>
                  <span className="nation-row-name">
                    <strong>{e.name}</strong>
                    <span className="life-dim">
                      {isFallen ? `Yr ${e.foundedYear}–${e.collapsedYear ?? '?'}` : `${n.rank} · ${n.share}% · Yr ${e.foundedYear}`}
                    </span>
                  </span>
                  {!isFallen && (
                    <span className="nation-row-size">
                      <strong>{formatPeople(n.population)}</strong>
                      <span className="life-dim">{count(n.systems, 'system')}</span>
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })}
        </div>
        <div className="nations-dossier">
          {active ? <NationPage {...page} nation={active} /> : <div className="list-empty">Select a nation to read about it.</div>}
        </div>
      </div>
    </div>
  );
};
