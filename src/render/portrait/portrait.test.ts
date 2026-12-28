import { describe, expect, it } from 'vitest';
import { PRNG } from '../../sim/prng';
import { ARCHETYPES, designLook } from '../../sim/species';
import type { Garb } from './dress';
import { complexion } from './human';
import { portrait, sit, type Picture, type PortraitSpec } from './sitter';
import { Scene } from './solid';

const GARBS: Garb[] = ['crown', 'uniform', 'civic', 'corporate', 'clergy', 'gestalt', 'noble', 'plain'];
const spec = (i: number, more: Partial<PortraitSpec> = {}): PortraitSpec => ({ archetype: ARCHETYPES[i], look: designLook(new PRNG(`look-${i}`), ARCHETYPES[i]), seed: `p${i}`, family: 'f', color: '#3d7ec8', ...more });
/** Share of pixels that differ clearly. */
const apart = (a: Picture, b: Picture) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) n++; return (n * 4) / a.data.length; };

describe('portraits', () => {
  it('dress every kind of person for every office, young and old, without a broken shape', () => {
    ARCHETYPES.forEach((_, i) => {
      const seen = GARBS.map((garb, k) => {
        const s = spec(i, { garb, age: k / 8, child: k === 7, mood: (['stern', 'calm', 'warm'] as const)[k % 3] }), bust = sit(s), scene = new Scene(bust.parts, bust.pose);
        // Every measurement is a real number, and there is a face where the face should be
        for (const [x, y] of [[0, 0], [12, 4], [0, -30], [0, -95], [45, -100]]) expect(Number.isFinite(scene.front(x, y))).toBe(true);
        expect(scene.front(0, 0)).toBeGreaterThan(5);
        const p = portrait(s, 48);
        expect([p.width, p.height]).toEqual([48, 53]);
        for (let j = 3; j < p.data.length; j += 4) expect(p.data[j]).toBe(255);
        // Neither lost in the dark nor washed out
        const mean = p.data.reduce((a, v, j) => a + (j % 4 === 3 ? 0 : v), 0) / (p.data.length * 0.75);
        expect(mean).toBeGreaterThan(20);
        expect(mean).toBeLessThan(190);
        return p;
      });
      for (let a = 0; a < seen.length; a++) for (let b = 0; b < a; b++) expect(apart(seen[a], seen[b])).toBeGreaterThan(0.08);
    });
  });

  it('shows the same person the same way at any size', () => {
    const s = spec(0), small = portrait(s, 60), large = portrait(s, 180);
    expect(portrait(s, 60).data).toEqual(small.data);
    let off = 0;
    for (let y = 0; y < 66; y++) for (let x = 0; x < 60; x++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let j = 0; j < 9; j++) sum += large.data[((y * 3 + Math.floor(j / 3)) * 180 + x * 3 + (j % 3)) * 4 + c];
      off += Math.abs(sum / 9 - small.data[(y * 60 + x) * 4 + c]);
    }
    expect(off / (60 * 66 * 3)).toBeLessThan(9);
  });

  it('tells women from men, and gives humans natural colors that differ between families', () => {
    const face = (more: Partial<PortraitSpec>) => portrait(spec(0, more), 60);
    expect(face({})).toEqual(face({}));
    expect(apart(face({ woman: true }), face({ woman: false }))).toBeGreaterThan(0.08);
    const look = { ...spec(0).look, skin: '#a06b47', accent: '#1b1412', eyes: '#4a2d18' };
    const tones = Array.from({ length: 24 }, (_, i) => complexion(look, `f${i}`, `p${i}`, 0.2));
    const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (const { skin } of tones) { const [r, g, b] = parts(skin); expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b); }
    const reds = tones.map((t) => parts(t.skin)[0]);
    expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(50);
    // The species itself is shown in exactly the colors on record
    expect(complexion(look, undefined, undefined, 0.2)).toEqual({ skin: look.skin, accent: look.accent, eyes: look.eyes });
  });

  it('makes relatives closer to each other in color than strangers are', () => {
    const tone = (seed: string, family: string) => sit(spec(0, { seed, family })).parts[0].material, out = new Float64Array(5);
    const at = (m: ReturnType<typeof tone>) => { m.color(new Float64Array([0, 20, 30, 0, 0, 1, 1]), out); return [...out.slice(0, 3)]; };
    const far = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
    let kin = 0, others = 0;
    expect(ARCHETYPES[0]).toBe('Human');
    for (let i = 0; i < 12; i++) { const a = at(tone(`a${i}`, `f${i}`)); kin += far(a, at(tone(`b${i}`, `f${i}`))); others += far(a, at(tone(`b${i}`, `g${i}`))); }
    expect(kin).toBeLessThan(others);
  });
});
