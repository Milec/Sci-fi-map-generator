import { blend } from '../../sim/species';
import { hashString, PRNG } from '../../sim/prng';
import type { Archetype, SpeciesLook } from '../../types/galaxy';
import { avian, insectoid, molluscoid, reptilian } from './beasts';
import { dress, type Garb } from './dress';
import { linear } from './grain';
import { complexion, human } from './human';
import { humanoid } from './humanoid';
import { fungoid, lithoid, machine } from './oddities';
import type { Head, Mood, Pen } from './parts';
import { Part, Scene, turn, type V3 } from './solid';
import { photograph, type Bust, type Picture } from './studio';

/**
 * Portraits: a modeled bust of a person, built from their species' look and their own seed. The same
 * person always looks the same, relatives share features and a complexion, and dress shows their office.
 */

export type { Garb, Mood, Picture };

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

const HEADS: Record<Archetype, (p: Pen) => Head> = { Human: human, Humanoid: humanoid, Avian: avian, Reptilian: reptilian, Molluscoid: molluscoid, Fungoid: fungoid, Lithoid: lithoid, Machine: machine, Insectoid: insectoid };

export function sit(spec: PortraitSpec): Bust {
  const { archetype, look, garb = 'plain', color = '#5b7fb0', mood = 'calm', child = false } = spec;
  const age = child ? 0 : Math.max(0, Math.min(1, spec.age ?? 0.2)), own = spec.seed ? 1 : 0;
  const rng = new PRNG(hashString(`${spec.seed ?? 'type'}:portrait`)), kin = new PRNG(hashString(`${spec.family ?? spec.seed ?? 'type'}:kin`));
  // Families share a complexion; each person differs a little from it
  const tone = (kin.range(-0.2, 0.12) + rng.range(-0.11, 0.11)) * own, tinted = blend(look.skin, tone > 0 ? '#ffffff' : '#0a0f1a', Math.abs(tone));
  const skin = blend(blend(tinted, look.accent, (kin.range(0, 0.12) + rng.range(0, 0.1)) * own), '#9a9a98', age * 0.16);
  const natural = archetype === 'Human' ? complexion(look, spec.family ?? spec.seed, spec.seed, age) : null, woman = spec.woman ?? new PRNG(hashString(`${spec.seed ?? 'type'}:form`)).chance(0.5);
  const accent = blend(blend(look.accent, kin.chance(0.5) ? '#ffffff' : '#0a0f1a', kin.range(0, 0.2) * own), '#a8a8a6', age * 0.18);
  const eyes = kin.chance(0.3 * own) ? blend(look.eyes, accent, 0.4) : look.eyes;
  const side = rng.chance(0.5) ? 1 : -1, tilt: V3 = [rng.range(-3, 4) - (garb === 'crown' ? 2 : 0), side * rng.range(9, 19), rng.range(-3.5, 3.5)];
  const spin = turn(tilt), g: V3 = [spin[6] * 0.85, spin[7] * 0.85, spin[8]], l = Math.hypot(...g);
  const pen: Pen = { rng, kin, look, skin, accent, eyes, ...natural, age, mood, child, woman, gaze: [g[0] / l, g[1] / l, g[2] / l], hat: garb === 'uniform' || garb === 'clergy' || garb === 'crown' };
  const head = HEADS[archetype](pen);
  const worn = dress(garb, head, color, look.build, rng, { slope: archetype === 'Molluscoid' || archetype === 'Fungoid' || archetype === 'Avian', child, width: archetype === 'Insectoid' || (woman && !child && (archetype === 'Human' || archetype === 'Humanoid')) ? 0.88 : archetype === 'Machine' || archetype === 'Lithoid' ? 1.1 : 1 });
  // Some families carry a mark on the brow, and some soldiers a scar
  const marks: Part[] = [], known = own && spec.family && kin.chance(0.4) && archetype !== 'Human' && archetype !== 'Machine' && archetype !== 'Fungoid' && garb !== 'uniform' && garb !== 'clergy';
  if (known) {
    const c = linear(blend(accent, '#ffffff', 0.25)), y = archetype === 'Avian' || archetype === 'Molluscoid' ? 17 : 15, face = new Scene([head.parts[0]], { turn: [0, 0, 0], pivot: [0, 0, 0] }), on = (px: number, py: number): V3 => [px, py, face.front(px, py) - 0.45], m = new Part({ rough: 0.35, shine: 0.7, color(_, out) { for (let i = 0; i < 3; i++) out[i] = c[i]; } }), style = kin.int(0, 1);
    if (style === 0) m.ball(on(0, y), [1.5, 2.6, 1]);
    if (style === 1) for (const k of [-1, 0, 1]) m.ball(on(k * 4.4, y + 1 - Math.abs(k) * 1.6), [1.15, 1.15, 0.9]);
    marks.push(m);
  }
  // The camera moves in as far as crests, horns, and hats allow, and always keeps the collar in the picture
  const pose = { turn: tilt, pivot: [0, -34, -10] as V3 }, above = new Scene([...head.parts, ...worn.parts.filter((p) => p.onHead)], pose);
  let top = 30, wide = 0;
  for (let y = 116; y > 30 && top === 30; y -= 3) for (let x = -72; x <= 72; x += 4) if (above.covers(x, y)) { top = y + 2; break; }
  for (let x = 88; x > 30 && !wide; x -= 4) for (let y = -30; y < top; y += 6) if (above.covers(x, y) || above.covers(-x, y)) { wide = x + 3; break; }
  const zoom = Math.min(1.46, 220 / (top + 107), 95 / wide || 9) * (child ? 0.9 : 1);
  return { parts: [...head.parts, ...marks, ...worn.parts], pose, glows: [...(head.glows ?? []), ...worn.glows], color, zoom, drop: top + (child ? 13 : 7) - 100 / zoom };
}

/** The finished picture, `width` pixels across and a tenth taller. */
export const portrait = (spec: PortraitSpec, width: number): Picture => photograph(sit(spec), width);
