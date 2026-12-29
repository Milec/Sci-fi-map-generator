import { describe, expect, it } from 'vitest';
import { generateGalaxy } from '../sim/generator';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { bookHTML, bookMarkdown, buildBook, chaptersFor, placePortraits, wantedPortraits } from './book';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'BOOK', systemsPerSubSector: 2, historyYears: 1500 });
const living = g.empires.filter((e) => !e.crisisId && e.status === 'Active').sort((a, b) => (b.rulers?.length ?? 0) - (a.rulers?.length ?? 0));

describe('The book', () => {
  const book = buildBook(g), html = bookHTML(book), md = bookMarkdown(book);

  it('covers the galaxy, chapter by chapter', () => {
    expect(book.chapters.map((c) => c.id)).toEqual(expect.arrayContaining(['map', 'eras', 'nations', 'peoples', 'timeline', 'words']));
    for (const e of living) expect(md).toContain(e.name);
    expect(book.chapters.find((c) => c.id === 'eras')!.articles.every((a) => a.blocks.some((b) => b.kind === 'figure'))).toBe(true);
  });

  it('has no gaps in its text, and no links that lead nowhere', () => {
    expect(md).not.toMatch(/undefined|NaN|\[object|\bnull\b/);
    const there = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    const links = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(20);
    expect(links.filter((l) => !there.has(l))).toEqual([]);
  });

  it('needs nothing from outside itself', () => {
    expect(html.match(/(?:src|href)="(?!data:|#)[^"]*"/g)).toBeNull();
    expect(html).not.toMatch(/<script/i);
  });

  it('holds a place for each portrait until it is drawn', () => {
    const wanted = wantedPortraits(book, html);
    expect(wanted.length).toBeGreaterThan(5);
    expect(new Set(wanted.map((w) => w.key)).size).toBe(wanted.length);
    expect(wanted.every((w) => w.spec?.look)).toBe(true);
    // One that could not be drawn is left blank
    const done = placePortraits(html, new Map(wanted.slice(1).map((w) => [w.key, `data:image/jpeg;base64,${w.key}`])));
    expect(done).not.toContain('data:portrait');
    expect(done.split('data:image/jpeg').length).toBeGreaterThan(wanted.length - 1);
    expect(done).toContain('data:image/gif');
  });

  it('can be about one nation, living or fallen', () => {
    for (const e of [living[0], g.empires.find((x) => x.status === 'Extinct' && !x.crisisId)].filter((x) => x !== undefined)) {
      const own = buildBook(g, e.id);
      expect(own.title).toBe(e.name);
      expect(own.chapters.length).toBeGreaterThan(3);
      expect(own.chapters.every((c) => chaptersFor(e.id).includes(c.id))).toBe(true);
      expect(bookMarkdown(own)).not.toMatch(/undefined|NaN|\[object/);
    }
  });

  it('leaves out the chapters nobody asked for', () => {
    expect(buildBook(g, null, ['faiths', 'timeline']).chapters.map((c) => c.id).filter((id) => id !== 'faiths')).toEqual(['timeline']);
  });

  it('treats names as text, never as markup', () => {
    const e = living[0], evil = '<img src=x onerror=alert(1)>';
    const renamed = { ...g, name: evil, empires: g.empires.map((x) => (x.id === e.id ? { ...x, name: evil, lore: evil } : x)) };
    for (const page of [bookHTML(buildBook(renamed)), bookHTML(buildBook(renamed, e.id))]) expect(page).not.toContain('<img src=x');
  });
});
