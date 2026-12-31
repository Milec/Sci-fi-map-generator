import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Home, MapPin, Play, Search } from 'lucide-react';
import { buildCodex, CODEX_KINDS, type Codex as CodexData, type CodexKind, type Fact } from '../sim/codex';
import { fit, plain } from '../sim/finder';
import type { GalaxyData, HistoryEvent } from '../types/galaxy';
import { Dialog } from './Dialog';
import { BattleButton } from './BattleButton';
import { FrontMap } from './FrontMap';
import { ShipPicture } from './ShipCards';
import { FamilyTree } from './FamilyTree';
import { count } from './format';
import { EventTrace, isTraced } from './EventTrace';
import { Portrait } from './Portrait';

interface CodexProps {
  galaxy: GalaxyData;
  /** Entry to open first; the front page when empty */
  start: string | null;
  onShowSystem: (systemId: string) => void;
  onShowEvent: (event: HistoryEvent) => void;
  onPlayStory: (empireId: string | null) => void;
  onClose: () => void;
}

const LISTED = 60;

export const CodexWindow: React.FC<CodexProps> = ({ galaxy, start, onShowSystem, onShowEvent, onPlayStory, onClose }) => {
  const codex = useMemo(() => buildCodex(galaxy), [galaxy]);
  const [trail, setTrail] = useState<{ pages: string[]; at: number }>({ pages: [start ?? ''], at: 0 });
  const here = trail.pages[trail.at];
  const page = useMemo(() => (here ? codex.page(here) : null), [codex, here]);
  const war = page?.war;
  const house = page?.houseId ? galaxy.houses?.find((h) => h.id === page.houseId) : undefined;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<CodexKind | null>(null);
  const [all, setAll] = useState(false);
  const [member, setMember] = useState<string>();
  const scroller = useRef<HTMLDivElement>(null);

  const open = (key: string) => {
    setQuery('');
    setTrail((t) => (t.pages[t.at] === key ? t : { pages: [...t.pages.slice(0, t.at + 1), key], at: t.at + 1 }));
  };
  const step = (by: number) => {
    setQuery('');
    setTrail((t) => ({ ...t, at: Math.max(0, Math.min(t.pages.length - 1, t.at + by)) }));
  };
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [here, kind]);

  const q = plain(query);
  const found = useMemo(() => {
    const words = q.split(' ');
    const fits = new Map(codex.entries.map((e) => [e, q ? fit(plain(e.name), q, words) : Number(e.kind === kind)]));
    // The closest names come first, then the larger entries
    return codex.entries.filter((e) => fits.get(e)).sort((a, b) => fits.get(b)! - fits.get(a)! || b.size - a.size || a.name.localeCompare(b.name));
  }, [codex, q, kind]);
  const listing = q || (!page && kind);

  return (
    <Dialog
      title="Codex"
      className="codex"
      onClose={onClose}
      tools={
        <>
          <button className="btn btn-icon" aria-label="Back" disabled={trail.at === 0} onClick={() => step(-1)}><ArrowLeft size={15} /></button>
          <button className="btn btn-icon hide-xs" aria-label="Forward" disabled={trail.at === trail.pages.length - 1} onClick={() => step(1)}><ArrowRight size={15} /></button>
          <button className="btn btn-icon" aria-label="Codex front page" onClick={() => { setKind(null); open(''); }}><Home size={15} /></button>
          <div className="codex-search">
            <Search size={12} />
            <input className="input" aria-label="Search Codex" placeholder="Search" value={query} onChange={(e) => { setQuery(e.target.value); setAll(false); }} />
          </div>
        </>
      }
    >
      <div className="codex-body" ref={scroller}>
        {listing ? (
          <>
            {!q && <button className="link-button" onClick={() => setKind(null)}>All topics</button>}
            <h2>{q ? `Results for “${query.trim()}”` : CODEX_KINDS[kind!]}</h2>
            {found.length === 0 && <p className="list-empty">No Codex entries match that search.</p>}
            <EntryList codex={codex} keys={found.slice(0, all ? undefined : LISTED).map((e) => e.key)} onOpen={open} showKind={!!q} />
            {!all && found.length > LISTED && <button className="btn btn-sm" onClick={() => setAll(true)}>Show all {found.length}</button>}
          </>
        ) : page ? (
          <article>
            {page.portrait && <Portrait className="codex-portrait" spec={page.portrait} name={page.entry.name} size={200} />}
            {page.ship && <ShipPicture className="codex-ship" galaxy={galaxy} ship={page.ship} />}
            <div className="codex-kind">{CODEX_KINDS[page.entry.kind]}</div>
            <h2>{page.entry.name}</h2>
            <div className="codex-actions">
              {page.storyOf && <button className="btn btn-sm btn-primary" onClick={() => onPlayStory(page.storyOf!)}><Play size={12} /> Play Story</button>}
              {page.systemId && <button className="btn btn-sm" onClick={() => onShowSystem(page.systemId!)}><MapPin size={12} /> Show on map</button>}
              {/^(system|world|wild|war|nation|ship|company):/.test(page.entry.key) && !(page.entry.kind === 'war' && !war?.battles) && !galaxy.empires.some((e) => `nation:${e.id}` === page.entry.key && e.status === 'Extinct') && <BattleButton key={page.entry.key} maps={(b) => b.pageMaps(galaxy, page.entry.key, war?.events)}>Battle maps</BattleButton>}
            </div>
            <p className="codex-lead"><Linked codex={codex} text={page.lead} self={page.entry.key} onOpen={open} /></p>
            <Facts codex={codex} facts={page.facts} self={page.entry.key} onOpen={open} />
            {war && <FrontMap galaxy={galaxy} war={war} />}
            {house && (
              <section>
                <h3>Family tree</h3>
                <FamilyTree
                  galaxy={galaxy} house={house} start={house.people.some((p) => p.id === member) ? member : undefined}
                  onOpenRuler={(id) => open(`ruler:${id}`)} onOpenHouse={(id, person) => { setMember(person); open(`house:${id}`); }}
                />
              </section>
            )}
            {page.sections.map((s) => (
              <section key={s.title}>
                <h3>{s.title}</h3>
                {s.paragraphs?.map((p, i) => <p key={i}><Linked codex={codex} text={p} self={page.entry.key} onOpen={open} /></p>)}
                {s.facts && <Facts codex={codex} facts={s.facts} self={page.entry.key} onOpen={open} />}
                {s.entries && <EntryList codex={codex} keys={s.entries} onOpen={open} />}
                {s.events && (
                  <>
                    <ol className="codex-events">
                      {s.events.shown.map((e) => (
                        <li key={e.id}>
                          <button className="codex-year" title="Jump to this event on the map" onClick={() => onShowEvent(e)}>Year {e.year}</button>
                          <div><strong>{e.title}.</strong> <Linked codex={codex} text={e.description} self={page.entry.key} onOpen={open} />
                            {isTraced(galaxy, e) && <details className="trace-details"><summary>Causes</summary><EventTrace galaxy={galaxy} event={e} /></details>}
                          </div>
                        </li>
                      ))}
                    </ol>
                    {s.events.total > s.events.shown.length && (
                      <p className="life-dim">Showing the {s.events.shown.length} most significant of {s.events.total} events. See History for the full log.</p>
                    )}
                  </>
                )}
              </section>
            ))}
          </article>
        ) : (
          <>
            <h2>{galaxy.name}</h2>
            <p className="codex-lead">Cross-linked reference for every nation, ruler, war, species, and system in this galaxy. Click any highlighted name to jump to its entry.</p>
            <div className="codex-actions">
              <button className="btn btn-sm btn-primary" onClick={() => onPlayStory(null)}><Play size={12} /> Play Galactic Story</button>
            </div>
            <div className="codex-topics">
              {(Object.keys(CODEX_KINDS) as CodexKind[]).map((k) => {
                const list = codex.entries.filter((e) => e.kind === k).sort((a, b) => b.size - a.size);
                if (!list.length) return null;
                return (
                  <section key={k}>
                    <button className="codex-topic" onClick={() => { setKind(k); setAll(false); }}>{CODEX_KINDS[k]} <span>{list.length}</span></button>
                    {list.slice(0, 3).map((e) => <button key={e.key} className="link-button" onClick={() => open(e.key)}>{e.name}</button>)}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
};

interface LinkedProps {
  codex: CodexData;
  self: string;
  onOpen: (key: string) => void;
}

const Linked: React.FC<LinkedProps & { text: string }> = ({ codex, text, self, onOpen }) => (
  <>
    {codex.link(text, self).map((part, i) =>
      part.key ? <button key={i} className="codex-link" onClick={() => onOpen(part.key!)}>{part.text}</button> : <React.Fragment key={i}>{part.text}</React.Fragment>
    )}
  </>
);

const Facts: React.FC<LinkedProps & { facts: Fact[] }> = ({ facts, ...rest }) =>
  facts.length ? (
    <dl className="codex-facts">
      {facts.map(([label, text, key], i) => (
        <div key={i}><dt>{label}</dt><dd>{key ? <button className="codex-link" onClick={() => rest.onOpen(key)}>{text}</button> : <Linked {...rest} text={text} />}</dd></div>
      ))}
    </dl>
  ) : null;

const EntryList: React.FC<{ codex: CodexData; keys: string[]; onOpen: (key: string) => void; showKind?: boolean }> = ({ codex, keys, onOpen, showKind }) => (
  <ul className="codex-list" aria-label={count(keys.length, 'entry', 'entries')}>
    {keys.map((key) => {
      const e = codex.byKey.get(key)!;
      return (
        <li key={key}>
          <button onClick={() => onOpen(key)}>
            <strong>{e.name}</strong>
            <span>{showKind ? `${CODEX_KINDS[e.kind]}. ` : ''}{e.note}</span>
          </button>
        </li>
      );
    })}
  </ul>
);
