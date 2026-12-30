import React, { useEffect, useMemo, useState } from 'react';
import { count, pressable } from './format';
import { BookOpen, BookText, ChevronDown, ChevronRight, Play, Search, X } from 'lucide-react';
import { BattleButton } from './BattleButton';
import { FrontMap, WarCourse } from './FrontMap';
import { EventTrace, isTraced } from './EventTrace';
import { turningPoints, type TurningPoint } from '../sim/causes';
import { buildEras, buildWars, type GalacticWar } from '../sim/chronicle';
import { formatYear } from '../sim/narrative';
import type { GalaxyData, HistoryCategory, HistoryEvent } from '../types/galaxy';

interface ChronicleDrawerProps {
  galaxy: GalaxyData;
  displayYear: number;
  onJumpToEvent: (event: Pick<HistoryEvent, 'year' | 'systemId' | 'empireId'>) => void;
  onPlayStory: () => void;
  onOpenCodex: () => void;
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
  politics: { bg: 'rgba(251, 146, 60, 0.2)', fg: '#fdba74', label: 'Politics' },
  schism: { bg: 'rgba(236, 72, 153, 0.22)', fg: '#f9a8d4', label: 'Schism' },
  dynasty: { bg: 'rgba(251, 146, 60, 0.2)', fg: '#fdba74', label: 'Rulers' },
  culture: { bg: 'rgba(168, 85, 247, 0.2)', fg: '#d8b4fe', label: 'Culture' },
  population: { bg: 'rgba(52, 211, 153, 0.18)', fg: '#6ee7b7', label: 'Population' },
  technology: { bg: 'rgba(34, 211, 238, 0.18)', fg: '#67e8f9', label: 'Technology' },
  crisis: { bg: 'rgba(225, 29, 72, 0.32)', fg: '#fecdd3', label: 'Crisis' },
  wilds: { bg: 'rgba(79, 207, 159, 0.18)', fg: '#8ce8c6', label: 'Wild space' },
  worlds: { bg: 'rgba(96, 165, 250, 0.2)', fg: '#a9cdff', label: 'Worlds' },
  trade: { bg: 'rgba(148, 163, 184, 0.24)', fg: '#e2e8f0', label: 'Trade' },
  economy: { bg: 'rgba(163, 230, 53, 0.18)', fg: '#bef264', label: 'Economy' },
};

const FILTER_OPTIONS: (HistoryCategory | 'all')[] = [
  'all',
  'ftl',
  'colonization',
  'diplomacy',
  'war',
  'schism',
  'wonder',
  'catastrophe',
  'dynasty',
  'politics',
  'culture',
  'population',
  'technology',
  'crisis',
  'wilds',
  'worlds',
  'trade',
  'economy',
];

type ChronicleView = 'deep' | 'eras' | 'turning' | 'wars' | 'log';

const VIEW_LABEL: Record<ChronicleView, string> = {
  deep: 'Prehistory',
  eras: 'Major Eras',
  turning: 'Turning Points',
  wars: 'Wars',
  log: 'Event Log',
};

const warYears = (w: GalacticWar) =>
  w.ongoing
    ? `Yr ${w.startYear} – ongoing`
    : w.startYear === w.endYear
    ? `Yr ${w.startYear}`
    : `Yr ${w.startYear}–${w.endYear}`;

const EventRow: React.FC<{ galaxy: GalaxyData; event: HistoryEvent; onJump: (ev: HistoryEvent) => void }> = ({
  galaxy,
  event: ev,
  onJump,
}) => {
  const [open, setOpen] = useState(false);
  const st = CATEGORY_STYLE[ev.category];
  return (
    <>
    <div className="event-row" onClick={() => onJump(ev)}>
      <span className="event-year">Yr {ev.year}</span>
      <span className="event-tag" style={{ background: st.bg, color: st.fg }}>
        {st.label}
      </span>
      {/* The row takes clicks from anywhere on it; this part takes them from the keyboard, beside the button */}
      <div {...pressable} style={{ flex: 1 }}>
        <strong style={{ color: '#fff' }}>{ev.title}</strong>{' '}
        <span style={{ color: 'var(--text-secondary)' }}>— {ev.description}</span>
      </div>
      {isTraced(galaxy, ev) && (
        <button type="button" className="btn btn-sm trace-toggle" aria-expanded={open} aria-label={`Causes of ${ev.title}`} onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>
          Causes
        </button>
      )}
    </div>
    {open && <EventTrace galaxy={galaxy} event={ev} />}
    </>
  );
};

/** An event that much else followed from, with the way to follow it. */
const TurningCard: React.FC<{ galaxy: GalaxyData; point: TurningPoint; onJump: (ev: HistoryEvent) => void }> = ({ galaxy, point, onJump }) => {
  const [open, setOpen] = useState(false);
  const { event, followed, lastYear, furthest } = point;
  return (
    <section className="era">
      <div className="era-years">Yr {event.year}</div>
      <div className="era-body">
        <h3>{event.title}</h3>
        <p>{event.description}</p>
        <p className="life-dim">
          Triggered {count(followed, 'subsequent event')} through Year {lastYear} (latest: “{furthest.title}”).
        </p>
        <div className="era-links">
          <button type="button" className="era-link" onClick={() => onJump(event)}>Show on map</button>
          <button type="button" className="era-link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Hide causal chain' : 'Causes & Consequences'}</button>
        </div>
        {open && <EventTrace galaxy={galaxy} event={event} />}
      </div>
    </section>
  );
};

export const ChronicleDrawer: React.FC<ChronicleDrawerProps> = ({
  galaxy,
  displayYear,
  onJumpToEvent,
  onPlayStory,
  onOpenCodex,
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
  const turning = useMemo(() => (view === 'turning' ? turningPoints(galaxy, displayYear) : []), [galaxy, displayYear, view]);
  const empireById = useMemo(() => new Map(galaxy.empires.map((e) => [e.id, e])), [galaxy.empires]);

  const matchingWars = useMemo(() => {
    const q = query.trim().toLowerCase();
    return wars
      .filter((w) => {
        if (!q) return true;
        const names = [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds].map((id) => empireById.get(id)?.name ?? '');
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
    const side = (id: string, wins: number, allyIds: string[]) => {
      const emp = empireById.get(id);
      return (
        <span className="war-side">
          <span className="color-dot" style={{ background: emp?.color ?? '#64748b' }} />
          {emp?.name ?? 'Unknown'}
          {allyIds.length > 0 && (
            <span title={allyIds.map((a) => empireById.get(a)?.name).join(', ')}>
              +{allyIds.length} {allyIds.length === 1 ? 'ally' : 'allies'}
            </span>
          )}{' '}
          ({wins} won)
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
              {w.goal && <span className="chip">{w.goal}</span>}
            </span>
            <span className="war-sides">
              {side(w.aggressorId, w.aggressorWins, w.aggressorAllyIds)}
              <span>against</span>
              {side(w.defenderId, w.defenderWins, w.defenderAllyIds)}
            </span>
          </span>
          <span className="war-outcome">
            {w.outcome}
            <span className="war-years">
              {w.battles} {w.battles === 1 ? 'battle' : 'battles'}
              {(w.deathsBillions ?? 0) >= 1 ? ` · ${Math.round(w.deathsBillions!)} billion dead` : ''}
              {w.truceUntil && w.truceUntil > displayYear ? ` · truce to ${w.truceUntil}` : ''}
            </span>
          </span>
        </button>
        {isOpen && (
          <div className="war-battles">
            <FrontMap galaxy={galaxy} war={w} uptoYear={displayYear} />
            <WarCourse galaxy={galaxy} war={w} uptoYear={displayYear} />
            {w.battles > 0 && <BattleButton maps={(b) => b.pageMaps(galaxy, `war:${w.id}`, w.events.filter((e) => e.year <= displayYear))}>Battle maps of this war</BattleButton>}
            {w.events.map((ev) => (
              <EventRow key={ev.id} galaxy={galaxy} event={ev} onJump={onJumpToEvent} />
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
        <div className="drawer-title">
          <BookOpen size={15} color="var(--accent)" />
          <h2 style={{ fontSize: 13, margin: 0, whiteSpace: 'nowrap' }}>{galaxy.focus ? `${galaxy.name} History` : 'Galactic History'}</h2>
          <div className="view-tabs">
            {(Object.keys(VIEW_LABEL) as ChronicleView[]).filter((v) => v !== 'deep' || galaxy.deepTime).map((v) => (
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

        <div className="drawer-tools">
          <button className="btn btn-sm" onClick={onPlayStory}><Play size={12} /> Play Story</button>
          <button className="btn btn-sm" onClick={onOpenCodex}><BookText size={12} /> Codex</button>
          {view === 'log' && (
            <select
              className="input"
              style={{ width: 'auto', height: 24, padding: '0 6px', fontSize: 11 }}
              aria-label="Filter events by category"
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
            >
              {FILTER_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'all' ? 'All categories' : CATEGORY_STYLE[opt].label}
                </option>
              ))}
            </select>
          )}
          {view === 'log' && <span className="chip">{count(filtered.length, 'event')}</span>}
          {(view === 'wars' || view === 'log') && <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search
              size={12}
              style={{ position: 'absolute', left: 7, color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 24, height: 24, width: 150, fontSize: 11 }}
              placeholder={view === 'wars' ? 'Search wars' : 'Search events'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>}
        </div>
        <button className="btn btn-icon drawer-close" onClick={onClose} aria-label="Close History">
          <X size={15} />
        </button>
      </div>

      {view === 'deep' && galaxy.deepTime && (
        <div className="chronicle-list era-page">
          <p className="deep-intro">
            Events prior to the first FTL flight (Year 0). Across {galaxy.systems.length} star
            systems, life emerged on {galaxy.deepTime.livingWorlds} worlds, reached complex life on{' '}
            {galaxy.deepTime.complexWorlds}, and evolved sapience on {galaxy.deepTime.sapientWorlds}.
          </p>
          {galaxy.deepTime.events.map((ev) => (
            <div key={ev.id} className="deep-row">
              <div className="era-years deep-years">
                {formatYear(ev.year, true)}
                <span>before Year 0</span>
              </div>
              <div className="era-body">
                {ev.systemId ? (
                  <button type="button" className="deep-title" onClick={() => onJumpToEvent(ev)}>
                    {ev.title}
                  </button>
                ) : (
                  <strong className="deep-title">{ev.title}</strong>
                )}
                <p>{ev.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}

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

      {view === 'turning' && (
        <div className="chronicle-list era-page">
          <p className="deep-intro">Events with the largest downstream causal chains.</p>
          {turning.length === 0 && <div className="list-empty">Insufficient history by Year {displayYear} to identify major turning points.</div>}
          {turning.map((t) => <TurningCard key={t.event.id} galaxy={galaxy} point={t} onJump={onJumpToEvent} />)}
        </div>
      )}

      {view === 'wars' && (
        <div className="chronicle-list">
          {matchingWars.length === 0 && (
            <div className="list-empty">
              {query ? 'No wars match this search.' : `No wars recorded by Year ${displayYear}.`}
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
              No events match this filter up to Year {displayYear}.
            </div>
          ) : (
            filtered.map((ev) => <EventRow key={ev.id} galaxy={galaxy} event={ev} onJump={onJumpToEvent} />)
          )}
        </div>
      )}
    </div>
  );
};
