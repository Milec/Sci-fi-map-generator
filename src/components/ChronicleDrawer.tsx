import React, { useMemo, useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';
import type { HistoryCategory, HistoryEvent } from '../types/galaxy';

interface ChronicleDrawerProps {
  events: HistoryEvent[];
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

export const ChronicleDrawer: React.FC<ChronicleDrawerProps> = ({
  events,
  displayYear,
  onJumpToEvent,
  onClose,
}) => {
  const [filter, setFilter] = useState<HistoryCategory | 'all'>('all');
  const [query, setQuery] = useState('');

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
          <strong style={{ fontSize: 13 }}>Galactic Chronicle & Legends</strong>
          <span className="chip">{filtered.length} records</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              className={`btn btn-sm ${filter === opt ? 'btn-active' : ''}`}
              onClick={() => setFilter(opt)}
            >
              {opt === 'all' ? 'All' : CATEGORY_STYLE[opt].label}
            </button>
          ))}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search
              size={12}
              style={{ position: 'absolute', left: 7, color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 24, height: 24, width: 150, fontSize: 11 }}
              placeholder="Search chronicle..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button className="btn btn-sm btn-icon" onClick={onClose} title="Close Chronicle">
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="chronicle-list">
        {filtered.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', padding: 14, textAlign: 'center' }}>
            No historical events match this filter up to Year {displayYear}.
          </div>
        ) : (
          filtered.map((ev) => {
            const st = CATEGORY_STYLE[ev.category];
            return (
              <div
                key={ev.id}
                className="event-row"
                onClick={() => onJumpToEvent(ev)}
              >
                <span className="event-year">Yr {ev.year}</span>
                <span
                  className="event-tag"
                  style={{ background: st.bg, color: st.fg }}
                >
                  {st.label}
                </span>
                <div style={{ flex: 1 }}>
                  <strong style={{ color: '#fff' }}>{ev.title}</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>— {ev.description}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
