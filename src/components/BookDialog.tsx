import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { downloadText } from '../export/exporters';
import { bookHTML, bookMarkdown, buildBook, chaptersFor, CHAPTERS, placePortraits, wantedPortraits, type ChapterId } from '../export/book';
import { svgFontStyle } from '../render/font';
import { drawPortraits } from '../state/portraits';
import type { GalaxyData } from '../types/galaxy';
import { Dialog } from './Dialog';
import { nationOption } from './format';
import { fileName } from './PlanDialog';

interface Props {
  galaxy: GalaxyData;
  /** Nation to begin with; the whole galaxy when absent */
  start: string | null;
  isPlayerView: boolean;
  onClose: () => void;
}
interface Made { html: string; markdown: string; url: string; name: string }
const size = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

/** Turns the galaxy, or one nation in it, into a book to read, print, or take elsewhere. */
export const BookDialog: React.FC<Props> = ({ galaxy, start, isPlayerView, onClose }) => {
  const [about, setAbout] = useState(start ?? '');
  const [without, setWithout] = useState<Set<ChapterId>>(new Set());
  const [made, setMade] = useState<Made | null>(null);
  const [state, setState] = useState<'idle' | 'working' | 'failed'>('idle');
  const [drawn, setDrawn] = useState<[number, number] | null>(null);
  const work = useRef<AbortController | null>(null);
  const nations = useMemo(() => [...galaxy.empires].filter((e) => !e.crisisId).sort((a, b) => Number(a.status === 'Extinct') - Number(b.status === 'Extinct') || a.name.localeCompare(b.name)), [galaxy]);
  const chapters = chaptersFor(about || null), chosen = chapters.filter((c) => !without.has(c));

  // A book belongs to the choices it was made from
  useEffect(() => {
    setMade(null);
    return () => work.current?.abort();
  }, [about, without, galaxy]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);

  const make = () => {
    const mine = new AbortController();
    work.current = mine;
    setState('working');
    setDrawn(null);
    // Lets the message appear before the work begins
    setTimeout(async () => {
      try {
        const book = buildBook(galaxy, about || null, chosen);
        const page = bookHTML(book, svgFontStyle('Exo 2')), wanted = wantedPortraits(book, page);
        if (mine.signal.aborted) return setState('idle');
        setDrawn([0, wanted.length]);
        const urls = await drawPortraits(wanted, (n) => setDrawn([n, wanted.length]), mine.signal);
        const html = placePortraits(page, new Map(wanted.flatMap((w, i) => (urls[i] ? [[w.key, urls[i]] as const] : []))));
        setMade({ html, markdown: bookMarkdown(book), url: URL.createObjectURL(new Blob([html], { type: 'text/html' })), name: fileName(book.title) });
        setState('idle');
      } catch (err) {
        if (mine.signal.aborted) return setState('idle');
        console.error(err);
        setState('failed');
      }
    }, 30);
  };
  const toggle = (id: ChapterId) => setWithout((w) => { const next = new Set(w); if (!next.delete(id)) next.add(id); return next; });

  return (
    <Dialog title="Export Book" className="dialog-narrow" onClose={onClose}>
      <div className="dialog-body">
        <section className="section-card">
          <label className="section-title" htmlFor="book-about">Subject</label>
          <select id="book-about" className="input" value={about} onChange={(e) => setAbout(e.target.value)}>
            <option value="">{galaxy.focus ? galaxy.name : `Full galaxy: ${galaxy.name}`}</option>
            {nations.map((e) => <option key={e.id} value={e.id}>{nationOption(e)}</option>)}
          </select>
          <p className="life-dim">
            Includes maps, family trees, portraits, and cross-linked pages. {isPlayerView ? 'Generated in Player View; hidden systems and GM notes are omitted.' : 'May include GM notes and hidden systems. Enable Player View first for a player-safe copy.'}
          </p>
        </section>
        <fieldset className="section-card book-chapters">
          <legend className="section-title">Chapters</legend>
          <div>
            {chapters.map((id) => <label key={id}><input type="checkbox" checked={!without.has(id)} onChange={() => toggle(id)} /> {CHAPTERS[id]}</label>)}
          </div>
        </fieldset>
        <section className="section-card" aria-live="polite">
          {made ? (
            <>
              <div className="button-grid">
                <a className="btn btn-primary" href={made.url} target="_blank" rel="noopener"><ExternalLink size={13} /> Open Printable View</a>
                <button className="btn" onClick={() => downloadText(made.html, `${made.name}.html`, 'text/html')}><Download size={13} /> HTML ({size(made.html.length)})</button>
                <button className="btn" onClick={() => downloadText(made.markdown, `${made.name}.md`, 'text/markdown')}><Download size={13} /> Markdown ({size(made.markdown.length)})</button>
              </div>
              <p className="life-dim">To save a PDF, open the printable view, press Print, and choose “Save as PDF”. The Markdown export is text-only Markdown for notes apps like Obsidian.</p>
            </>
          ) : (
            <>
              <button className="btn btn-primary" disabled={!chosen.length || state === 'working'} onClick={make}>{state !== 'working' ? 'Build Book' : drawn?.[1] ? `Rendering portraits: ${drawn[0]} of ${drawn[1]}…` : 'Building book…'}</button>
              {state === 'working' && !!drawn?.[1] && <button className="btn" onClick={() => work.current?.abort()}>Cancel</button>}
            </>
          )}
          {state === 'failed' && <p className="text-warn">Failed to build book. Try excluding some chapters.</p>}
        </section>
      </div>
    </Dialog>
  );
};
