import { describe, expect, it } from 'vitest';
import type { GalaxyData } from '../types/galaxy';
import { editReducer, startHistory, type EditHistory } from './editHistory';
import { MAX_WORKING_COPIES, staleWorkingCopies, type MapEntry } from './mapStore';

const galaxy = (name: string) => ({ name, systems: [] }) as unknown as GalaxyData;
const rename = (h: EditHistory, name: string, at: number, key?: string) =>
  editReducer(h, { type: 'edit', label: `to ${name}`, update: (g) => ({ ...g, name }), key, at });

describe('undo and redo', () => {
  it('walks back and forward through edits, and a new edit clears the redo list', () => {
    let h = startHistory(galaxy('a'));
    h = rename(h, 'b', 0);
    h = rename(h, 'c', 10);
    h = editReducer(h, { type: 'undo' });
    expect(h.present.name).toBe('b');
    expect(h.future[0].label).toBe('to c');
    h = editReducer(editReducer(h, { type: 'undo' }), { type: 'undo' });
    expect(h.present.name).toBe('a');
    h = editReducer(h, { type: 'redo' });
    expect(h.present.name).toBe('b');
    h = rename(h, 'd', 20);
    expect(h.future).toEqual([]);
    expect(editReducer(h, { type: 'redo' })).toBe(h);
  });

  it('treats quick edits of one thing as one step, but not after a pause or an undo', () => {
    let h = startHistory(galaxy(''));
    for (const [i, name] of ['V', 'Ve', 'Vel'].entries()) h = rename(h, name, i * 300, 'name-1');
    expect(h.past).toHaveLength(1);
    h = rename(h, 'Vela', 9000, 'name-1');
    expect(h.past).toHaveLength(2);
    h = editReducer(h, { type: 'undo' });
    h = rename(h, 'Velo', 9100, 'name-1');
    expect(h.past).toHaveLength(2);
    expect(editReducer(h, { type: 'undo' }).present.name).toBe('Vel');
  });

  it('marks hand edits but not freshly generated galaxies, and ignores edits that change nothing', () => {
    let h = startHistory(galaxy('a'));
    expect(editReducer(h, { type: 'edit', label: 'none', update: (g) => g, at: 0 })).toBe(h);
    h = rename(h, 'b', 0);
    expect(h.present.edited).toBe(true);
    h = editReducer(h, { type: 'replace', label: 'New galaxy', galaxy: galaxy('fresh') });
    expect(h.present.edited).toBeUndefined();
    expect(editReducer(h, { type: 'undo' }).present.name).toBe('b');
  });

  it('limits how many steps it remembers', () => {
    let h = startHistory(galaxy('0'));
    for (let i = 1; i <= 200; i++) h = rename(h, String(i), i);
    expect(h.past.length).toBeLessThanOrEqual(60);
    expect(h.present.name).toBe('200');
  });
});

describe('working copies', () => {
  const entry = (id: string, kind: MapEntry['kind'], savedAt: number): MapEntry => ({
    id, kind, savedAt, name: id, year: 0, systems: 0, edited: true,
  });

  it('drops only the oldest unnamed copies and never the one in use', () => {
    const autos = Array.from({ length: 10 }, (_, i) => entry(`a${i}`, 'auto', i));
    const stale = staleWorkingCopies([...autos, entry('named', 'saved', -5)], 'a0');
    expect(stale).not.toContain('named');
    expect(stale).not.toContain('a0');
    expect(autos.length - stale.length).toBe(MAX_WORKING_COPIES);
    expect(stale).toContain('a1');
    expect(stale).not.toContain('a9');
  });
});
