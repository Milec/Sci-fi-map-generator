import { blend } from '../../sim/species';
import { hashString, PRNG } from '../../sim/prng';
import type { Archetype, SpeciesLook } from '../../types/galaxy';
import { avian, insectoid, molluscoid, reptilian } from './beasts';
import { dress } from './dress';
import { complexion, human, humanoid } from './face';
import { markings } from './markings';
import { fungoid, lithoid, machine } from './oddities';
import { f, fade, Ink, light, oval, path, type Garb, type Head, type Mood, type P, type Pen } from './pen';

/**
 * Portraits: a drawn bust of a person, built from their species' look and their own seed. The same
 * person always looks the same, relatives share features and a complexion, and dress shows their office.
 */

export type { Garb, Mood };

export interface PortraitSpec {
  archetype: Archetype;
  look: SpeciesLook;
  /** Name or id of the person; the species itself when absent */
  seed?: string;
  /** Shared by relatives */
  family?: string;
  garb?: Garb;
  /** Color of their nation */
  color?: string;
  /** 0 (young adult) to 1 (very old) */
  age?: number;
  /** Smaller and rounder */
  child?: boolean;
  mood?: Mood;
  /** Set where a name or a title tells; otherwise the seed decides */
  woman?: boolean;
}

const HEADS: Record<Archetype, (p: Pen, marks: (ring: P[]) => string) => Head> = { Human: human, Humanoid: humanoid, Avian: avian, Reptilian: reptilian, Molluscoid: molluscoid, Fungoid: fungoid, Lithoid: lithoid, Machine: machine, Insectoid: insectoid };
const SLOPING: Archetype[] = ['Molluscoid', 'Fungoid', 'Avian'];

/** The colors a person is drawn in. Families share a complexion; each person differs a little from it. */
export function palette(spec: PortraitSpec): { skin: string; accent: string; eyes: string } {
  const { archetype, look, seed, child } = spec, age = child ? 0 : Math.max(0, Math.min(1, spec.age ?? 0.2)), own = seed ? 1 : 0;
  if (archetype === 'Human') return complexion(look, spec.family ?? seed, seed, age);
  const kin = new PRNG(hashString(`${spec.family ?? seed ?? 'type'}:hue`)), rng = new PRNG(hashString(`${seed ?? 'type'}:hue`));
  const tone = (kin.range(-0.2, 0.14) + rng.range(-0.05, 0.05)) * own, tinted = blend(look.skin, tone > 0 ? '#ffffff' : '#0a0f1a', Math.abs(tone));
  return {
    skin: blend(blend(tinted, look.accent, (kin.range(0, 0.14) + rng.range(0, 0.05)) * own), '#9a9a98', age * 0.16),
    accent: blend(blend(look.accent, kin.chance(0.5) ? '#ffffff' : '#0a0f1a', kin.range(0, 0.2) * own), '#a8a8a6', age * 0.18),
    eyes: kin.chance(0.3 * own) ? blend(look.eyes, look.accent, 0.4) : look.eyes,
  };
}

const cache = new Map<string, string>();

/** A complete SVG document, 200 by 220. */
export function portraitSvg(spec: PortraitSpec): string {
  const key = JSON.stringify(spec), known = cache.get(key);
  if (known) return known;
  const { archetype, look, garb = 'plain', color = '#5b7fb0', mood = 'calm', child = false } = spec, own = Boolean(spec.seed);
  const rng = new PRNG(hashString(`${spec.seed ?? 'type'}:portrait`)), kin = new PRNG(hashString(`${spec.family ?? spec.seed ?? 'type'}:kin`)), ink = new Ink();
  const human = archetype === 'Human' || archetype === 'Humanoid', woman = spec.woman ?? new PRNG(hashString(`${spec.seed ?? 'type'}:form`)).chance(0.5);
  const pen: Pen = { ink, rng, kin, look, ...palette(spec), age: child ? 0 : Math.max(0, Math.min(1, spec.age ?? 0.2)), mood: child ? 'warm' : mood, child, woman, hat: garb === 'uniform' || garb === 'clergy' || garb === 'crown' };
  const marks = (ring: P[]) => markings(pen, ring, new PRNG(hashString(`${spec.seed ?? 'type'}:marks`)), Boolean(own && spec.family && garb !== 'uniform' && garb !== 'clergy' && garb !== 'crown'));
  const head = HEADS[archetype](pen, marks);
  // Hats sit higher on those with an eye in the middle of the brow
  if (pen.hat && look.eyeCount !== 2 && archetype !== 'Fungoid') head.band = { y: head.band.y - (look.eyeCount === 1 && garb !== 'uniform' ? 3 : 9), w: head.band.w * 0.98 };
  const worn = dress(garb, head, {
    ink, rng: new PRNG(hashString(`${spec.seed ?? 'type'}:dress`)), skin: pen.skin, color, build: look.build, slope: SLOPING.includes(archetype), child,
    width: archetype === 'Insectoid' ? 0.88 : human && woman && !child ? 0.87 : archetype === 'Machine' || archetype === 'Lithoid' ? 1.1 : 1, bare: '',
  });
  // The frame moves in as far as crests, horns, and hats allow, and always keeps the collar in the picture
  const top = Math.min(head.top, worn.top) - (child ? 12 : 6), zoom = Math.max(220 / (218 - top), Math.min(1.38, 220 / (205 - top), 97 / (head.side ?? 60)));
  const glowAt: P = [62, 66], haze = Array.from({ length: 9 }, () => [rng.range(8, 192), rng.range(8, 170), rng.range(4, 17)]);
  const scene = path('M0 0H200V220H0Z', ink.around(glowAt, 190, [0, blend(color, '#33415a', 0.42)], [0.45, blend(color, '#141c2c', 0.72)], [1, blend(color, '#05080f', 0.92)]))
    + ink.soft(3, haze.map(([x, y, r]) => oval(x, y, r, r, light(color, 0.35), fade(0.07 + r * 0.003))).join(''))
    + ink.soft(9, oval(108, 128, 62, 84, '#04060c', fade(0.42)));
  const finish = path('M0 0H200V220H0Z', ink.across([0, 150], [0, 220], [0, '#04060c', 0], [1, '#04060c', 0.5])) + path('M0 0H200V220H0Z', ink.around([92, 96], 150, [0.62, '#04060c', 0], [1, '#04060c', 0.5]));
  const figure = `<g transform="translate(100 ${f(-top * zoom)}) scale(${Math.round(zoom * 1000) / 1000})">${head.back}<g transform="translate(0 -7)">${worn.back}${head.neck}${worn.body}</g>${worn.behind}${head.face}${worn.hat}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220">${ink.defs}${scene}${figure}${finish}</svg>`;
  if (cache.size > 300) cache.clear();
  cache.set(key, svg);
  return svg;
}

/** The same as an address for an image. Only what an address can't hold is escaped, to keep it short. */
export const portraitUrl = (spec: PortraitSpec) => `data:image/svg+xml,${portraitSvg(spec).replaceAll('"', "'").replace(/[%#<>&{}]/g, encodeURIComponent)}`;
