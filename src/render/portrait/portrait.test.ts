import { describe, expect, it } from 'vitest';
import { PRNG } from '../../sim/prng';
import { ARCHETYPES, designLook, eyeCountsFor, HEAD_FEATURES, patternsFor } from '../../sim/species';
import { complexion } from './face';
import { palette, portraitSvg, portraitUrl, type Garb, type PortraitSpec } from './sitter';

const GARBS: Garb[] = ['crown', 'uniform', 'civic', 'corporate', 'clergy', 'gestalt', 'noble', 'plain'];
const spec = (i: number, more: Partial<PortraitSpec> = {}): PortraitSpec => ({ archetype: ARCHETYPES[i], look: designLook(new PRNG(`look-${i}`), ARCHETYPES[i]), seed: `p${i}`, family: 'f', color: '#3d7ec8', ...more });
const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const far = (a: string, b: string) => Math.hypot(...parts(a).map((v, i) => v - parts(b)[i]));

/** Reads a drawing the way a browser would: every tag closed in order, every number real, every reference defined. */
function check(svg: string) {
  expect(svg).not.toMatch(/NaN|undefined|Infinity|null|\[object/);
  const open: string[] = [];
  for (const [, end, tag, , self] of svg.matchAll(/<(\/?)([a-zA-Z]+)((?:"[^"]*"|[^">])*?)(\/?)>/g)) {
    if (end) expect(open.pop()).toBe(tag);
    else if (!self) open.push(tag);
  }
  expect(open).toEqual([]);
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(ids.length);
  for (const [, id] of svg.matchAll(/(?:url\(|href=")#([^)"]+)/g)) expect(ids).toContain(id);
  expect(svg.length).toBeLessThan(260_000);
}

describe('portraits', () => {
  it('dress every kind of person for every office, young and old', () => {
    ARCHETYPES.forEach((_, i) => {
      const seen = GARBS.map((garb, k) => portraitSvg(spec(i, { garb, age: k / 8, child: k === 7, mood: (['stern', 'calm', 'warm'] as const)[k % 3] })));
      seen.forEach(check);
      expect(new Set(seen).size).toBe(GARBS.length);
    });
  });

  it('draw every head, marking, and number of eyes', () => {
    ARCHETYPES.forEach((archetype, i) => {
      const { look } = spec(i), eyes = eyeCountsFor(archetype), patterns = patternsFor(archetype);
      const seen = HEAD_FEATURES[archetype].flatMap((_, feature) => patterns.map((pattern, k) => portraitSvg(spec(i, { look: { ...look, feature, pattern, eyeCount: eyes[(k + feature) % eyes.length] } }))));
      seen.forEach(check);
      // Someone whose hair varies may wear it cropped or long as well
      expect(new Set(seen).size).toBeGreaterThanOrEqual(archetype === 'Human' ? 2 : HEAD_FEATURES[archetype].length);
    });
  });

  it('show the same person the same way, in an address that an image can load', () => {
    const s = spec(0), url = portraitUrl(s);
    expect(portraitUrl({ ...s })).toBe(url);
    expect(url).not.toMatch(/[<>#"]/);
    expect(decodeURIComponent(url.slice('data:image/svg+xml,'.length))).toBe(portraitSvg(s).replaceAll('"', "'"));
  });

  it('tell women from men, and give humans natural colors that differ between families', () => {
    expect(portraitSvg(spec(0, { woman: true }))).not.toBe(portraitSvg(spec(0, { woman: false })));
    const look = { ...spec(0).look, skin: '#a06b47', accent: '#1b1412', eyes: '#4a2d18' };
    const tones = Array.from({ length: 24 }, (_, i) => complexion(look, `f${i}`, `p${i}`, 0.2));
    for (const { skin } of tones) { const [r, g, b] = parts(skin); expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b); }
    const reds = tones.map((t) => parts(t.skin)[0]);
    expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(50);
    // The species itself is shown in exactly the colors on record
    expect(complexion(look, undefined, undefined, 0.2)).toEqual({ skin: look.skin, accent: look.accent, eyes: look.eyes });
  });

  it('make relatives closer to each other in color than strangers are', () => {
    ARCHETYPES.forEach((_, i) => {
      const skin = (seed: string, family: string) => palette(spec(i, { seed, family })).skin;
      let kin = 0, others = 0;
      for (let k = 0; k < 40; k++) { const a = skin(`a${k}`, `f${k}`); kin += far(a, skin(`b${k}`, `f${k}`)); others += far(a, skin(`b${k}`, `g${k}`)); }
      expect(kin).toBeLessThan(others);
    });
  });
});
