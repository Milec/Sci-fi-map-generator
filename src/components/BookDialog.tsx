import React, { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { downloadText } from '../export/exporters';
import { bookHTML, bookMarkdown, buildBook, chaptersFor, CHAPTERS, type ChapterId } from '../export/book';
import { svgFontStyle } from '../render/font';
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
  const nations = useMemo(() => [...galaxy.empires].filter((e) => !e.crisisId).sort((a, b) => Number(a.status === 'Extinct') - Number(b.status === 'Extinct') || a.name.localeCompare(b.name)), [galaxy]);
  const chapters = chaptersFor(about || null), chosen = chapters.filter((c) => !without.has(c));

  // A book belongs to the choices it was made from
  useEffect(() => setMade(null), [about, without, galaxy]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);

  const make = () => {
    setState('working');
    // Lets the message appear before the work begins
    setTimeout(() => {
      try {
        const book = buildBook(galaxy, about || null, chosen);
        const html = bookHTML(book, svgFontStyle('Exo 2'));
        setMade({ html, markdown: bookMarkdown(book), url: URL.createObjectURL(new Blob([html], { type: 'text/html' })), name: fileName(book.title) });
        setState('idle');
      } catch (err) {
        console.error(err);
        setState('failed');
      }
    }, 30);
  };
  const toggle = (id: ChapterId) => setWithout((w) => { const next = new Set(w); if (!next.delete(id)) next.add(id); return next; });

  return (
    <Dialog title="Make a Book" className="dialog-narrow" onClose={onClose}>
      <div className="dialog-body">
        <section className="section-card">
          <label className="section-title" htmlFor="book-about">Subject</label>
          <select id="book-about" className="input" value={about} onChange={(e) => setAbout(e.target.value)}>
            <option value="">{galaxy.focus ? galaxy.name : `The whole galaxy: ${galaxy.name}`}</option>
            {nations.map((e) => <option key={e.id} value={e.id}>{nationOption(e)}</option>)}
          </select>
          <p className="life-dim">
            The book has maps, family trees, portraits, and links between its pages. {isPlayerView ? 'It is made from the player view, so your secrets are left out.' : 'It may include your notes and hidden systems. Turn on Player View first for a book you can give to players.'}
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
                <a className="btn btn-primary" href={made.url} target="_blank" rel="noopener"><ExternalLink size={13} /> Open to Read or Print</a>
                <button className="btn" onClick={() => downloadText(made.html, `${made.name}.html`, 'text/html')}><Download size={13} /> Web Page ({size(made.html.length)})</button>
                <button className="btn" onClick={() => downloadText(made.markdown, `${made.name}.md`, 'text/markdown')}><Download size={13} /> Markdown ({size(made.markdown.length)})</button>
              </div>
              <p className="life-dim">To get a PDF, open the book, press Print, and choose “Save as PDF”. The Markdown file has the text without pictures, for notes apps such as Obsidian.</p>
            </>
          ) : (
            <button className="btn btn-primary" disabled={!chosen.length || state === 'working'} onClick={make}>{state === 'working' ? 'Writing the book…' : 'Make Book'}</button>
          )}
          {state === 'failed' && <p className="text-warn">The book could not be made. Try leaving out some chapters.</p>}
        </section>
      </div>
    </Dialog>
  );
};
