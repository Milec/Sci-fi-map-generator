import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { buildEras, buildWars, type GalacticWar } from '../sim/chronicle';
import type { GalaxyData, HistoryCategory, HistoryEvent } from '../types/galaxy';

interface ChronicleDrawerProps {
  galaxy: GalaxyData;
  displayYear: number;
  onJumpToEvent: (event: HistoryEvent) => void;
  onClose: () => void;
}

const CATEGORY_STYLE: Record<HistoryCategory, { bg: string; fg: string; label: string }> = {
  formation: { bg: 'rgba(139, 92, 246, 0.2)', fg: '#c4b5fd', label: 'Formation' },
  life: { bg: 'rgba(16, 185, 129, 0.2)', fg: '#6ee7b7', label: 'Life' },
  ftl: { bg: 'rgba(56, 189, 248, 0.2)', fg: '#7dd3fc', label: 'FTL' },
  colonization: { bg: 'rgba(34, 197, 94, 0.18)', fg: '#86efac', label: 'Colony' },
  diplomacy: { bg: 'rgba(99, 102, 241, 0.2)', fg: '#a5b4fc', label: 'Diplomacy' },
  war: { bg: 'rgba(239, 68, 68, 0.22)', fg: '#fca5a5', label: 'War' },
  catastrophe: { bg: 'rgba(245, 158, 11, 0.22)', fg: '#fcd34d', label: 'Catastrophe' },
  wonder: { bg: 'rgba(234, 179, 8, 0.22)', fg: '#fef08a', label: 'Wonder' },
  schism: { bg: 'rgba(236, 72, 153, 0.22)', fg: '#f9a8d4', label: 'Schism' },
};

const FILTER_OPTIONS: (HistoryCategory | 'all')[] = [
  'all',
  'life',
  'ftl',
  'colonization',
  'diplomacy',
  'war',
  'schism',
  'wonder',
  'catastrophe',
];

type ChronicleView = 'eras' | 'wars' | 'log';

const VIEW_LABEL: Record<ChronicleView, string> = {
  eras: 'Major Eras',
  wars: 'Wars',
  log: 'Full Record',
};

const warYears = (w: GalacticWar) =>
  w.ongoing
    ? `Yr ${w.startYear} – ongoing`
    : w.startYear === w.endYear
    ? `Yr ${w.startYear}`
    : `Yr ${w.startYear}–${w.endYear}`;

const EventRow: React.FC<{ event: HistoryEvent; onJump: (ev: HistoryEvent) => void }> = ({
  event: ev,
  onJump,
}) => {
  const st = CATEGORY_STYLE[ev.category];
  return (
    <div className="event-row" onClick={() => onJump(ev)}>
      <span className="event-year">Yr {ev.year}</span>
      <span className="event-tag" style={{ background: st.bg, color: st.fg }}>
        {st.label}
      </span>
      <div style={{ flex: 1 }}>
        <strong style={{ color: '#fff' }}>{ev.title}</strong>{' '}
        <span style={{ color: 'var(--text-secondary)' }}>— {ev.description}</span>
      </div>
    </div>
  );
};

export const ChronicleDrawer: React.FC<ChronicleDrawerProps> = ({
  galaxy,
  displayYear,
  onJumpToEvent,
  onClose,
}) => {
  const [filter, setFilter] = useState<HistoryCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ChronicleView>('eras');
  const [openWarId, setOpenWarId] = useState<string | null>(null);
  const [scrollToWarId, setScrollToWarId] = useState<string | null>(null);
  const [showMinorWars, setShowMinorWars] = useState(false);

  const { events } = galaxy;
  const wars = useMemo(() => buildWars(galaxy, displayYear), [galaxy, displayYear]);
  const eras = useMemo(() => buildEras(galaxy, wars, displayYear), [galaxy, wars, displayYear]);
  const empireById = useMemo(() => new Map(galaxy.empires.map((e) => [e.id, e])), [galaxy.empires]);

  const matchingWars = useMemo(() => {
    const q = query.trim().toLowerCase();
    return wars
      .filter((w) => {
        if (!q) return true;
        const names = [w.aggressorId, w.defenderId].map((id) => empireById.get(id)?.name ?? '');
        return [w.name, ...names, ...w.events.map((e) => e.title)].some((t) =>
          t.toLowerCase().includes(q)
        );
      })
      .reverse();
  }, [wars, query, empireById]);
  const majorWars = matchingWars.filter((w) => !w.minor);
  const minorWars = matchingWars.filter((w) => w.minor);

  const openWar = (id: string) => {
    setQuery('');
    setOpenWarId(id);
    setScrollToWarId(id);
    setView('wars');
  };

  // Bring a war opened from the eras page into view, once
  useEffect(() => {
    if (!scrollToWarId) return;
    document.getElementById(`card-${scrollToWarId}`)?.scrollIntoView({ block: 'start' });
    setScrollToWarId(null);
  }, [scrollToWarId]);

  const renderWar = (w: GalacticWar) => {
    const isOpen = openWarId === w.id;
    const side = (id: string, wins: number) => {
      const emp = empireById.get(id);
      return (
        <span className="war-side">
          <span className="color-dot" style={{ background: emp?.color ?? '#64748b' }} />
          {emp?.name ?? 'Unknown'} ({wins} won)
        </span>
      );
    };
    return (
      <div key={w.id} id={`card-${w.id}`} className="war-card">
        <button
          type="button"
          className="war-summary"
          aria-expanded={isOpen}
          onClick={() => setOpenWarId(isOpen ? null : w.id)}
        >
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span className="war-main">
            <span className="war-title">
              <strong>{w.name}</strong>
              <span className="war-years">{warYears(w)}</span>
            </span>
            <span className="war-sides">
              {side(w.aggressorId, w.aggressorWins)}
              <span>against</span>
              {side(w.defenderId, w.defenderWins)}
            </span>
          </span>
          <span className="war-outcome">
            {w.outcome}
            <span className="war-years">
              {w.battles} {w.battles === 1 ? 'battle' : 'battles'}
            </span>
          </span>
        </button>
        {isOpen && (
          <div className="war-battles">
            {w.events.map((ev) => (
              <EventRow key={ev.id} event={ev} onJump={onJumpToEvent} />
            ))}
          </div>
        )}
      </div>
    );
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events
      .filter((ev) => ev.year <= displayYear)
      .filter((ev) => (filter === 'all' ? true : ev.category === filter))
      .filter(
        (ev) =>
          !q ||
          ev.title.toLowerCase().includes(q) ||
          ev.description.toLowerCase().includes(q)
      )
      .slice()
      .reverse();
  }, [events, displayYear, filter, query]);

  return (
    <div className="chronicle-drawer">
      <div className="chronicle-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BookOpen size={15} color="var(--accent)" />
          <strong style={{ fontSize: 13, whiteSpace: 'nowrap' }}>Galactic Chronicle</strong>
          <div className="view-tabs">
            {(Object.keys(VIEW_LABEL) as ChronicleView[]).map((v) => (
              <button
                key={v}
                className={`btn btn-sm ${view === v ? 'btn-active' : ''}`}
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {view === 'log' && FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              className={`btn btn-sm ${filter === opt ? 'btn-active' : ''}`}
              onClick={() => setFilter(opt)}
            >
              {opt === 'all' ? 'All' : CATEGORY_STYLE[opt].label}
            </button>
          ))}
          {view === 'log' && <span className="chip">{filtered.length} records</span>}
          {view !== 'eras' && <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search
              size={12}
              style={{ position: 'absolute', left: 7, color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 24, height: 24, width: 150, fontSize: 11 }}
              placeholder={view === 'wars' ? 'Search wars...' : 'Search chronicle...'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>}
          <button className="btn btn-sm btn-icon" onClick={onClose} title="Close Chronicle">
            <X size={13} />
          </button>
        </div>
      </div>

      {view === 'eras' && (
        <div className="chronicle-list era-page">
          {eras.map((era) => (
            <section key={era.id} className="era">
              <div className="era-years">
                Yr {era.startYear}
                {era.ongoing ? ' – now' : `–${era.endYear}`}
              </div>
              <div className="era-body">
                <h3>{era.title}</h3>
                <p>{era.summary}</p>
                <div className="era-links">
                  {era.highlights.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      className="era-link"
                      title={ev.description}
                      onClick={() => onJumpToEvent(ev)}
                    >
                      <span className="war-years">{ev.year}</span> {ev.title}
                    </button>
                  ))}
                  {era.wars.slice(0, 3).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className="era-link era-link-war"
                      onClick={() => openWar(w.id)}
                    >
                      <span className="war-years">{w.startYear}</span> {w.name}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          ))}
        </div>
      )}

      {view === 'wars' && (
        <div className="chronicle-list">
          {matchingWars.length === 0 && (
            <div className="list-empty">
              {query ? 'No war matches this search.' : `No wars had been fought by Year ${displayYear}.`}
            </div>
          )}
          {majorWars.map(renderWar)}
          {minorWars.length > 0 && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                style={{ alignSelf: 'flex-start', flexShrink: 0 }}
                aria-expanded={showMinorWars}
                onClick={() => setShowMinorWars((v) => !v)}
              >
                {showMinorWars ? 'Hide' : 'Show'} {minorWars.length} minor{' '}
                {minorWars.length === 1 ? 'clash' : 'clashes'}
              </button>
              {(showMinorWars || minorWars.some((w) => w.id === openWarId)) && minorWars.map(renderWar)}
            </>
          )}
        </div>
      )}

      {view === 'log' && (
        <div className="chronicle-list">
          {filtered.length === 0 ? (
            <div className="list-empty">
              No historical events match this filter up to Year {displayYear}.
            </div>
          ) : (
            filtered.map((ev) => <EventRow key={ev.id} event={ev} onJump={onJumpToEvent} />)
          )}
        </div>
      )}
    </div>
  );
};
