import { describe, expect, it } from 'vitest';
import { playerView } from '../edit/playerView';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { buildCodex } from './codex';
import { generateGalaxy } from './generator';
import { buildStory } from './story';

const galaxies = ['STORY-1', 'STORY-2'].map((seed) => generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed, systemsPerSubSector: 4 }));
const CLUMSY = /undefined|NaN|\bnull\b|the the |\[object|\b0 systems/;

describe('story', () => {
  it('tells the galaxy in order, from many sides, with places to look at', () => {
    for (const g of galaxies) {
      const { beats } = buildStory(g);
      expect(beats.length).toBeGreaterThan(12);
      expect(beats.length).toBeLessThan(24);
      expect(beats.map((b) => b.year)).toEqual(beats.map((b) => b.year).sort((a, b) => a - b));
      expect(new Set(beats.map((b) => b.id)).size).toBe(beats.length);
      expect(beats[0].id).toBe('opening');
      expect(beats[beats.length - 1].year).toBe(g.currentYear);
      const stars = new Set(g.systems.map((s) => s.id));
      for (const b of beats) {
        expect(`${b.title} ${b.text} ${b.aftermath} ${b.chapter}`.replace(' undefined ', ' ')).not.toMatch(CLUMSY);
        if (b.systemId) expect(stars.has(b.systemId)).toBe(true);
      }
      // No kind of event may crowd out the rest
      const kinds = beats.map((b) => g.events.find((e) => e.id === b.id)?.category ?? 'war');
      for (const k of new Set(kinds)) expect(kinds.filter((x) => x === k).length).toBeLessThan(9);
    }
  });

  it('follows any nation from its founding to its end', () => {
    for (const g of galaxies) {
      for (const e of g.empires.filter((x) => !x.crisisId)) {
        const { beats } = buildStory(g, e.id);
        expect(beats.length).toBeGreaterThan(1);
        expect(beats[0].year).toBe(e.foundedYear);
        expect(beats.every((b) => b.year >= e.foundedYear)).toBe(true);
      }
    }
  });

  it('copes with a galaxy that has no history', () => {
    const g = { ...galaxies[0], events: [], wars: [], crises: [], wilds: [], empires: [], snapshots: [], deepTime: undefined, systems: galaxies[0].systems.map((s) => ({ ...s, empireId: null, planets: [], stations: [] })) };
    expect(buildStory(g).beats.length).toBe(2);
    expect(buildCodex(g).page(buildCodex(g).entries[0].key)).not.toBeNull();
  });
});

describe('codex', () => {
  it('has a readable page for every entry, and every listed entry exists', () => {
    for (const g of galaxies) {
      const codex = buildCodex(g);
      expect(new Set(codex.entries.map((e) => e.kind)).size).toBeGreaterThan(8);
      expect(codex.byKey.size).toBe(codex.entries.length);
      for (const e of codex.entries) {
        const page = codex.page(e.key)!;
        const text = [e.name, e.note, page.lead, ...page.facts.flat(), ...page.sections.flatMap((s) => [s.title, ...(s.facts ?? []).flat()])].join(' ');
        expect(text).not.toMatch(CLUMSY);
        for (const key of page.sections.flatMap((s) => s.entries ?? [])) expect(codex.byKey.has(key)).toBe(true);
      }
    }
  });

  it('links names without changing the text or linking a page to itself', () => {
    const g = galaxies[0];
    const codex = buildCodex(g);
    const e = g.empires[0];
    const text = `${e.name} (at ${g.systems[3].name}) won.`;
    const parts = codex.link(text);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts.some((p) => p.key === `nation:${e.id}`)).toBe(true);
    expect(codex.link(e.name, `nation:${e.id}`).some((p) => p.key)).toBe(false);
  });

  it('keeps secrets out of the player view', () => {
    const g = galaxies[0];
    const s = g.systems.find((x) => !x.isCapital)!;
    const codex = buildCodex(playerView({ ...g, systems: g.systems.map((x) => (x.id === s.id ? { ...x, secret: true } : x)) }));
    expect(codex.byKey.has(`system:${s.id}`)).toBe(false);
  });
});
