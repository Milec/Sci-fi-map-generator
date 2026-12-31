import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, MapPin, Search } from 'lucide-react';
import { buildFinder, FOUND_KIND, FOUND_KINDS, type Found, type FoundKind } from '../sim/finder';
import type { GalaxyData } from '../types/galaxy';
import { Dialog } from './Dialog';
import { count } from './format';

interface SearchProps {
  galaxy: GalaxyData;
  /** Opens what was found: its codex page, its event, or its place on the map */
  onOpen: (f: Found) => void;
  onShow: (f: Found) => void;
  onYear: (year: number) => void;
  onClose: () => void;
}

const SHOWN = 40;
/** What was opened last, for as long as the page stays open */
let lately: string[] = [];

export const SearchDialog: React.FC<SearchProps> = ({ galaxy, onOpen, onShow, onYear, onClose }) => {
  const finder = useMemo(() => buildFinder(galaxy), [galaxy]);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<FoundKind | null>(null);
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(SHOWN);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => field.current?.focus(), []);

  const typed = useDeferredValue(query);
  const { found: all, loose } = useMemo(() => finder.find(typed), [finder, typed]);
  const kinds = useMemo(() => {
    const n = new Map<FoundKind, number>();
    for (const f of all) n.set(f.kind, (n.get(f.kind) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }, [all]);
  const only = kind && kinds.some(([k]) => k === kind) ? kind : null;
  const found = only ? all.filter((f) => f.kind === only) : all;
  const recent = useMemo(() => lately.flatMap((k) => finder.byKey.get(k) ?? []), [finder]);
  const year = /^(?:year\s*)?(\d{1,5})$/i.exec(typed.trim());
  const toYear = year && +year[1] <= galaxy.currentYear ? Math.round(+year[1] / 25) * 25 : null;

  const rows = typed.trim() ? found.slice(0, shown) : recent;
  const offset = toYear === null ? 0 : 1, total = rows.length + offset;
  const active = Math.min(at, total - 1);

  const keep = (f: Found) => { lately = [f.key, ...lately.filter((k) => k !== f.key)].slice(0, 8); };
  const open = (f: Found) => { keep(f); onOpen(f); };
  const show = (f: Found) => { keep(f); onShow(f); };

  const move = (to: number) => {
    setAt(to);
    list.current?.children[to]?.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') move(Math.min(total - 1, active + 1));
    else if (e.key === 'ArrowUp') move(Math.max(0, active - 1));
    else if (e.key === 'Enter' && total) {
      if (active < offset) onYear(toYear!);
      else {
        const f = rows[active - offset];
        if (e.shiftKey && f.place) show(f);
        else open(f);
      }
    } else return;
    e.preventDefault();
  };
  const type = (text: string) => { setQuery(text); setAt(0); setShown(SHOWN); if (list.current) list.current.scrollTop = 0; };

  return (
    <Dialog
      title="Search"
      className="search-window"
      onClose={onClose}
      tools={
        <div className="codex-search">
          <Search size={13} />
          <input
            ref={field} className="input" type="search" role="combobox" aria-expanded={total > 0} aria-controls="search-results" aria-activedescendant={total ? `search-${active}` : undefined}
            aria-label="Search the galaxy" placeholder="A name, or a year" autoComplete="off" spellCheck={false}
            value={query} onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown}
          />
        </div>
      }
    >
      {kinds.length > 1 && (
        <div className="search-kinds" role="group" aria-label="Kinds of result">
          <button className={`chip ${only ? '' : 'is-on'}`} aria-pressed={!only} onClick={() => { setKind(null); setAt(0); }}>All {all.length.toLocaleString('en-US')}</button>
          {kinds.map(([k, n]) => (
            <button key={k} className={`chip ${only === k ? 'is-on' : ''}`} aria-pressed={only === k} onClick={() => { setKind(k); setAt(0); setShown(SHOWN); }}>
              {FOUND_KINDS[k]} {n.toLocaleString('en-US')}
            </button>
          ))}
        </div>
      )}
      <div className="search-body">
        <p className="life-dim" role="status">
          {!typed.trim()
            ? recent.length ? 'Opened recently' : `Search ${count(finder.byKey.size, 'name')}: stars, worlds, cities, nations, people, wars, faiths, fleets and events. Former names count too.`
            : loose && found.length ? 'No exact match. These names are close.' : !total ? 'Nothing here has that name.' : `${count(found.length, 'result')}`}
        </p>
        <ul id="search-results" className="search-list" role="listbox" aria-label="Results" ref={list}>
          {toYear !== null && (
            <li id="search-0" role="option" aria-selected={active === 0} className={active === 0 ? 'on' : ''}>
              <button tabIndex={-1} onClick={() => onYear(toYear)}><strong><CalendarClock size={13} /> Year {toYear}</strong><span>Show the map as it was in this year</span></button>
            </li>
          )}
          {rows.map((f, i) => (
            <li key={f.key} id={`search-${i + offset}`} role="option" aria-selected={active === i + offset} className={active === i + offset ? 'on' : ''} onMouseMove={() => active !== i + offset && setAt(i + offset)}>
              <button tabIndex={-1} onClick={() => open(f)}>
                <strong>{f.name}</strong>
                <span><em>{FOUND_KIND[f.kind]}</em> {f.note}{former(f, typed)}</span>
              </button>
              {f.place && <button className="btn btn-icon" aria-label={`Show ${f.name} on the map`} title="Show on map (Shift+Enter)" onClick={() => show(f)}><MapPin size={14} /></button>}
            </li>
          ))}
        </ul>
        {typed.trim() && found.length > shown && <button className="btn btn-sm" onClick={() => setShown((n) => n + 200)}>Show more</button>}
      </div>
    </Dialog>
  );
};

/** Says which older name was matched when the present one does not contain what was typed. */
function former(f: Found, query: string): string {
  const q = query.trim().toLowerCase();
  const old = !f.name.toLowerCase().includes(q) && f.once?.find((n) => n.toLowerCase().includes(q));
  return old && !f.note.includes(old) ? `, formerly ${old}` : '';
}
