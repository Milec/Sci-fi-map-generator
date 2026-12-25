import { blend } from '../sim/species';
import { hashString, PRNG } from '../sim/prng';
import type { Archetype, SpeciesLook } from '../types/galaxy';

/**
 * Portraits, drawn as SVG text from a species' look and a person's own seed. The same person always
 * looks the same, relatives share a tint and a marking, and dress shows what kind of office they hold.
 */

export type Garb = 'crown' | 'uniform' | 'civic' | 'corporate' | 'clergy' | 'gestalt' | 'noble' | 'plain';
export type Mood = 'stern' | 'calm' | 'warm';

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
}

const f = (n: number) => String(Math.round(n * 10) / 10);
const DARK = '#0a0f1a';
const dark = (c: string, t: number) => blend(c, DARK, t);
const light = (c: string, t: number) => blend(c, '#ffffff', t);

interface Head {
  /** Outline of the head, which markings are clipped to */
  outline: string;
  /** Drawn behind and in front of it */
  back: string;
  front: string;
  eyes: { x: number; y: number; r: number }[];
  /** Where a crown or hood sits: center, width, and height above it */
  top: { y: number; w: number };
  neck: number;
}

interface Pen {
  rng: PRNG;
  look: SpeciesLook;
  skin: string;
  accent: string;
  /** Half the width and height of the head */
  w: number;
  h: number;
  age: number;
  mood: Mood;
}

const path = (d: string, fill: string, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const line = (d: string, stroke: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${f(width)}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, more = '') => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" ${more}/>`;
/** The same mark on both sides of the face. */
const both = (draw: (side: 1 | -1) => string) => draw(-1) + draw(1);

const X = 100, Y = 100;

/** Places eyes in rows: a pair, then smaller ones above. */
function eyesAt(n: number, gap: number, y: number, r: number, rise = 15): Head['eyes'] {
  if (n === 1) return [{ x: X, y, r: r * 1.45 }];
  const out = [{ x: X - gap, y, r }, { x: X + gap, y, r }];
  if (n === 3) out.push({ x: X, y: y - rise, r: r * 0.8 });
  if (n >= 4) out.push({ x: X - gap * 0.62, y: y - rise, r: r * 0.62 }, { x: X + gap * 0.62, y: y - rise, r: r * 0.62 });
  if (n >= 6) out.push({ x: X - gap * 1.3, y: y - rise * 0.62, r: r * 0.5 }, { x: X + gap * 1.3, y: y - rise * 0.62, r: r * 0.5 });
  return out;
}

const mouthLine = (y: number, half: number, mood: Mood, color: string) => {
  const bend = { stern: -4, calm: 1, warm: 6 }[mood];
  return line(`M${f(X - half)} ${f(y)}Q${X} ${f(y + bend)} ${f(X + half)} ${f(y)}`, color, 2.6);
};

const HEADS: Record<Archetype, (p: Pen) => Head> = {
  Humanoid: ({ rng, look, skin, accent, w, h, age, mood }) => {
    const jaw = 0.42 + rng.next() * 0.24 + look.build * 0.12, chin = Y + h;
    const outline = `M${f(X - w)} ${Y - 12}C${f(X - w)} ${f(Y - h * 1.18)} ${f(X + w)} ${f(Y - h * 1.18)} ${f(X + w)} ${Y - 12}C${f(X + w)} ${f(Y + h * 0.45)} ${f(X + w * jaw)} ${f(chin)} ${X} ${f(chin)}C${f(X - w * jaw)} ${f(chin)} ${f(X - w)} ${f(Y + h * 0.45)} ${f(X - w)} ${Y - 12}Z`;
    const hair = blend(accent, '#c9ccd2', Math.max(0, age - 0.35) * 1.3), style = rng.int(0, 3);
    let back = both((s) => path(`M${f(X + s * (w - 3))} ${Y - 8}q${s * 11} -9 ${s * 10} 6q${s * -1} 14 ${s * -10} 15Z`, dark(skin, 0.18)));
    let front = '';
    const noseY = Y + 13;
    front += line(`M${X - 3} ${Y - 6}Q${X - 6} ${noseY - 4} ${X - 7} ${noseY}Q${X} ${noseY + 6} ${X + 6} ${noseY}`, dark(skin, 0.38), 2);
    front += both((s) => line(`M${f(X + s * 9)} ${f(Y - 17 + (mood === 'stern' ? 4 : 0))}Q${f(X + s * 18)} ${f(Y - 23)} ${f(X + s * 27)} ${f(Y - 16)}`, look.feature === 3 ? dark(skin, 0.45) : dark(hair, 0.15), 3.4));
    if (look.feature === 0) {
      if (style === 1) back = path(`M${f(X - w - 7)} ${Y - 10}C${f(X - w - 10)} ${f(Y - h * 1.5)} ${f(X + w + 10)} ${f(Y - h * 1.5)} ${f(X + w + 7)} ${Y - 10}L${f(X + w + 9)} ${Y + 62}Q${X} ${Y + 78} ${f(X - w - 9)} ${Y + 62}Z`, dark(hair, 0.25)) + back;
      if (style === 2) back = oval(X, Y - h - 13, 15, 13, dark(hair, 0.12)) + back;
      const line0 = f(Y - h * (0.42 + age * 0.12)), part = rng.range(-0.5, 0.5) * w;
      front += path(`M${f(X - w - 2)} ${Y - 8}C${f(X - w - 5)} ${f(Y - h * 1.34)} ${f(X + w + 5)} ${f(Y - h * 1.34)} ${f(X + w + 2)} ${Y - 8}Q${f(X + w - 3)} ${line0} ${f(X + part)} ${line0}Q${f(X - w + 3)} ${line0} ${f(X - w - 2)} ${Y - 8}Z`, hair);
      front += line(`M${f(X + part)} ${line0}Q${f(X + part * 0.6)} ${f(Y - h * 0.8)} ${f(X + part * 0.8)} ${f(Y - h * 1.02)}`, dark(hair, 0.3), 1.6, 'opacity=".7"');
      if (style === 3) front += path(`M${f(X - w * 0.86)} ${Y + 12}Q${f(X - w * 0.5)} ${f(chin + 15)} ${X} ${f(chin + 16)}Q${f(X + w * 0.5)} ${f(chin + 15)} ${f(X + w * 0.86)} ${Y + 12}Q${f(X + w * 0.5)} ${Y + 22} ${X + 14} ${Y + 21}Q${X} ${Y + 16} ${X - 14} ${Y + 21}Q${f(X - w * 0.5)} ${Y + 22} ${f(X - w * 0.86)} ${Y + 12}Z`, hair);
    } else if (look.feature === 1) {
      for (let i = 0; i < 4; i++) front += line(`M${f(X - w * (0.6 - i * 0.08))} ${f(Y - 26 - i * 8)}Q${X} ${f(Y - 35 - i * 8)} ${f(X + w * (0.6 - i * 0.08))} ${f(Y - 26 - i * 8)}`, dark(accent, 0.1), 4.6 - i * 0.6, 'opacity=".75"');
    } else if (look.feature === 2) {
      back += both((s) => path(`M${f(X + s * w * 0.42)} ${f(Y - h * 0.8)}C${f(X + s * w * 0.8)} ${f(Y - h * 1.5)} ${f(X + s * w * 1.6)} ${f(Y - h * 1.35)} ${f(X + s * w * 1.45)} ${f(Y - h * 0.7)}C${f(X + s * w * 1.35)} ${f(Y - h * 1.1)} ${f(X + s * w * 1.1)} ${f(Y - h * 1.02)} ${f(X + s * w * 0.86)} ${f(Y - h * 0.5)}Z`, light(accent, 0.3), `stroke="${dark(accent, 0.35)}" stroke-width="1.5"`));
    }
    front += mouthLine(Y + 29, 13, mood, dark(blend(skin, '#8a3030', 0.35), 0.35));
    if (age > 0.45) front += both((s) => line(`M${f(X + s * 12)} ${Y + 3}q${s * 8} 5 ${s * 16} 1`, dark(skin, 0.28), 1.3) + line(`M${f(X + s * 12)} ${Y + 14}q${s * 7} 6 ${s * 7} 14`, dark(skin, 0.28), 1.4));
    return { outline, back, front, eyes: eyesAt(look.eyeCount, 18, Y - 7, 5.4, 17), top: { y: Y - h * 0.86, w: w * 0.98 }, neck: w * 0.52 };
  },

  Avian: ({ rng, look, skin, accent, w, h, mood }) => {
    const outline = `M${f(X - w * 0.92)} ${Y - 6}C${f(X - w)} ${f(Y - h * 1.1)} ${f(X + w)} ${f(Y - h * 1.1)} ${f(X + w * 0.92)} ${Y - 6}C${f(X + w * 0.86)} ${Y + 26} ${f(X + w * 0.7)} ${Y + 40} ${f(X + w * 0.78)} ${Y + 66}L${f(X - w * 0.78)} ${Y + 66}C${f(X - w * 0.7)} ${Y + 40} ${f(X - w * 0.86)} ${Y + 26} ${f(X - w * 0.92)} ${Y - 6}Z`;
    const long = 26 + rng.next() * 18, wide = 10 + rng.next() * 6 + look.build * 4;
    const beak = blend(accent, '#d8a040', 0.45);
    let back = '', front = '';
    const plume = (a: number, len: number, fat: number, c: string) => {
      const [x, y] = [X + Math.sin(a) * w * 0.6, Y - h * 0.62 - Math.cos(a) * h * 0.22], [tx, ty] = [x + Math.sin(a) * len, y - Math.cos(a) * len], [nx, ny] = [Math.cos(a) * fat, Math.sin(a) * fat];
      return path(`M${f(x - nx)} ${f(y - ny)}Q${f((x + tx) / 2 - nx * 1.6)} ${f((y + ty) / 2 - ny * 1.6)} ${f(tx)} ${f(ty)}Q${f((x + tx) / 2 + nx * 1.6)} ${f((y + ty) / 2 + ny * 1.6)} ${f(x + nx)} ${f(y + ny)}Z`, c);
    };
    if (look.feature === 0) for (let i = 0; i < 5; i++) back += plume(0.25 + i * 0.24, 50 - i * 6, 6, i % 2 ? accent : dark(accent, 0.2));
    if (look.feature === 1) for (let i = -4; i <= 4; i++) back += plume(i * 0.27, 46 - Math.abs(i) * 3, 6, i % 2 ? dark(accent, 0.22) : accent) + '';
    if (look.feature === 3) front += both((s) => path(`M${f(X + s * 9)} ${Y - 18}L${f(X + s * (w + 14))} ${f(Y - 44)}L${f(X + s * w * 0.9)} ${Y - 12}Z`, dark(skin, 0.3)));
    for (let row = 0; row < 3; row++) for (let i = -2; i <= 2; i++) front += path(`M${f(X + i * w * 0.27 + (row % 2 ? 3 : -3) - 6)} ${Y + 38 + row * 11}q6 14 12 0Z`, row % 2 ? blend(skin, accent, 0.35) : light(skin, 0.14), 'opacity=".85"');
    front += path(`M${f(X - wide)} ${Y + 1}Q${X} ${Y - 14} ${f(X + wide)} ${Y + 1}Q${f(X + wide * 0.8)} ${f(Y + long * 0.6)} ${X} ${f(Y + long)}Q${f(X - wide * 0.8)} ${f(Y + long * 0.6)} ${f(X - wide)} ${Y + 1}Z`, beak, `stroke="${dark(beak, 0.4)}" stroke-width="1.4"`);
    front += path(`M${X - 3} ${Y - 7}Q${X} ${Y - 11} ${X + 3} ${Y - 7}L${X + 1} ${f(Y + long * 0.85)}Z`, light(beak, 0.35), 'opacity=".6"');
    front += both((s) => oval(X + s * wide * 0.45, Y + 5, 1.8, 2.8, dark(beak, 0.6)));
    if (mood === 'stern') front += both((s) => line(`M${f(X + s * 10)} ${Y - 15}L${f(X + s * 31)} ${Y - 27}`, dark(skin, 0.5), 4));
    return { outline, back, front, eyes: eyesAt(look.eyeCount, 21, Y - 13, 7.4, 17), top: { y: Y - h * 0.82, w: w * 0.86 }, neck: w * 0.62 };
  },

  Reptilian: ({ rng, look, skin, accent, w, h, mood, age }) => {
    const snout = 0.5 + rng.next() * 0.14 + look.build * 0.1, end = Y + h * 0.96;
    const outline = `M${f(X - w * 1.04)} ${Y - 14}C${f(X - w)} ${f(Y - h * 1.02)} ${f(X + w)} ${f(Y - h * 1.02)} ${f(X + w * 1.04)} ${Y - 14}C${f(X + w * 1.02)} ${Y + 8} ${f(X + w * snout)} ${Y + 8} ${f(X + w * snout)} ${Y + 26}Q${f(X + w * snout)} ${f(end)} ${X} ${f(end)}Q${f(X - w * snout)} ${f(end)} ${f(X - w * snout)} ${Y + 26}C${f(X - w * snout)} ${Y + 8} ${f(X - w * 1.02)} ${Y + 8} ${f(X - w * 1.04)} ${Y - 14}Z`;
    let back = '', front = '';
    if (look.feature === 0) back += both((s) => {
      let out = path(`M${f(X + s * w * 0.6)} ${f(Y - h * 0.75)}Q${f(X + s * w * 2.1)} ${f(Y - h * 0.9)} ${f(X + s * w * 1.95)} ${Y + 14}Q${f(X + s * w * 1.7)} ${Y + 52} ${f(X + s * w * 0.6)} ${Y + 58}Z`, accent, `stroke="${dark(accent, 0.35)}" stroke-width="2"`);
      for (let i = 0; i < 4; i++) out += line(`M${f(X + s * w * 0.9)} ${Y - 10 + i * 12}L${f(X + s * w * (1.72 - Math.abs(i - 1.4) * 0.09))} ${f(Y - 44 + i * 26)}`, dark(accent, 0.3), 2.2);
      return out;
    });
    if (look.feature === 1) for (let i = -3; i <= 3; i++) back += path(`M${f(X + i * w * 0.26 - 6)} ${f(Y - h * 0.72)}L${f(X + i * w * 0.36)} ${f(Y - h * 1.32 + Math.abs(i) * 7)}L${f(X + i * w * 0.26 + 6)} ${f(Y - h * 0.72)}Z`, i % 2 ? dark(accent, 0.2) : accent);
    if (look.feature === 2) back += both((s) => path(`M${f(X + s * w * 0.45)} ${f(Y - h * 0.7)}Q${f(X + s * w * 0.9)} ${f(Y - h * 1.5)} ${f(X + s * w * 1.35)} ${f(Y - h * 1.55)}Q${f(X + s * w * 1.1)} ${f(Y - h * 1.1)} ${f(X + s * w * 0.95)} ${f(Y - h * 0.45)}Z`, light(accent, 0.25), `stroke="${dark(accent, 0.4)}" stroke-width="1.6"`));
    for (let r = 0; r < 5; r++) for (let i = -3; i <= 3; i++) front += line(`M${f(X + i * 10 + (r % 2) * 5 - 4)} ${f(Y - 40 + r * 7)}q4 4 8 0`, dark(skin, 0.3), 1.2, 'opacity=".55"');
    front += both((s) => path(`M${f(X + s * 10)} ${Y - 20}Q${f(X + s * w * 0.6)} ${f(Y - 33)} ${f(X + s * w)} ${Y - 21}Q${f(X + s * w * 0.6)} ${Y - 23} ${f(X + s * 12)} ${f(Y - (mood === 'stern' ? 9 : 14))}Z`, dark(skin, 0.22)));
    front += both((s) => oval(X + s * w * 0.17, Y + 22, 2.4, 3.6, dark(skin, 0.6), `transform="rotate(${s * 24} ${f(X + s * w * 0.17)} ${Y + 22})"`));
    front += line(`M${f(X - w * snout + 3)} ${Y + 33}Q${f(X - w * 0.2)} ${f(Y + 39 + (mood === 'warm' ? 5 : 0))} ${X} ${Y + 36}Q${f(X + w * 0.2)} ${f(Y + 39 + (mood === 'warm' ? 5 : 0))} ${f(X + w * snout - 3)} ${Y + 33}`, dark(skin, 0.55), 2.4);
    if (age > 0.5) front += both((s) => line(`M${f(X + s * 14)} ${Y + 1}q${s * 9} 6 ${s * 18} 0`, dark(skin, 0.35), 1.5));
    return { outline, back, front, eyes: eyesAt(look.eyeCount, w * 0.62, Y - 12, 6.6, 16), top: { y: Y - h * 0.74, w: w * 0.92 }, neck: w * 0.72 };
  },

  Molluscoid: ({ rng, look, skin, accent, w, h, age }) => {
    const wide = w * 1.12, base = Y + 26;
    const outline = `M${f(X - wide * 0.72)} ${base}C${f(X - wide * 1.25)} ${Y - 10} ${f(X - wide)} ${f(Y - h * 1.25)} ${X} ${f(Y - h * 1.25)}C${f(X + wide)} ${f(Y - h * 1.25)} ${f(X + wide * 1.25)} ${Y - 10} ${f(X + wide * 0.72)} ${base}Q${X} ${base + 16} ${f(X - wide * 0.72)} ${base}Z`;
    let back = '', front = '';
    const arms = 5 + rng.int(0, 2);
    const arm = (i: number, front2: boolean) => {
      const t = arms === 1 ? 0 : (i / (arms - 1)) * 2 - 1, x = X + t * wide * 0.6, len = 42 + rng.next() * 24 - Math.abs(t) * 8, sway = (rng.next() - 0.5) * 30 + t * 14, fat = 8 + look.build * 3;
      const c = front2 ? blend(skin, accent, 0.18) : dark(skin, 0.28);
      let out = path(`M${f(x - fat)} ${base}C${f(x - fat + sway * 0.2)} ${f(base + len * 0.5)} ${f(x + sway - 3)} ${f(base + len * 0.7)} ${f(x + sway)} ${f(base + len)}C${f(x + sway + 5)} ${f(base + len * 0.6)} ${f(x + fat + sway * 0.3)} ${f(base + len * 0.4)} ${f(x + fat)} ${base}Z`, c, `stroke="${dark(skin, 0.42)}" stroke-width="1"`);
      if (front2) for (let k = 0; k < 4; k++) out += oval(x + sway * (k / 5) ** 1.6 + 1, base + 9 + k * len * 0.17, 2.6 - k * 0.4, 2.2 - k * 0.35, light(accent, 0.25), 'opacity=".8"');
      return out;
    };
    for (let i = 0; i < arms; i += 2) back += arm(i, false);
    for (let i = 1; i < arms; i += 2) front += arm(i, true);
    if (look.feature === 0) front += path(`M${f(X - wide * 0.94)} ${Y - 14}C${f(X - wide * 0.8)} ${f(Y - h * 1.1)} ${f(X + wide * 0.8)} ${f(Y - h * 1.1)} ${f(X + wide * 0.94)} ${Y - 14}C${f(X + wide * 0.5)} ${f(Y - h * 0.72)} ${f(X - wide * 0.5)} ${f(Y - h * 0.72)} ${f(X - wide * 0.94)} ${Y - 14}Z`, blend(skin, accent, 0.5), 'opacity=".55"');
    if (look.feature === 1) {
      const [sx, sy, r] = [X, Y - h * 0.95, w * 0.92];
      front += oval(sx, sy, r, r * 0.82, accent, `stroke="${dark(accent, 0.4)}" stroke-width="2"`);
      let d = `M${f(sx + r * 0.9)} ${f(sy + r * 0.2)}`;
      for (let a = 0.2; a < 14; a += 0.35) { const q = r * 0.86 * (1 - a / 14.5); d += `L${f(sx + Math.cos(a) * q)} ${f(sy + Math.sin(a) * q * 0.82)}`; }
      front += line(d, dark(accent, 0.4), 2.6);
    }
    if (look.feature === 2) for (let i = -3; i <= 3; i++) back += line(`M${f(X + i * wide * 0.24)} ${f(Y - h * 0.95)}q${f(i * 7)} -22 ${f(i * 10 + (rng.next() - 0.5) * 10)} ${f(-34 + Math.abs(i) * 4)}`, i % 2 ? accent : dark(accent, 0.2), 6.5) + oval(X + i * wide * 0.24 + i * 10, Y - h * 0.95 - 34 + Math.abs(i) * 4, 5, 5, light(accent, 0.2));
    const eyes = eyesAt(look.eyeCount, wide * 0.52, look.feature === 3 ? Y - h * 1.02 : Y - 2, 9.5, 24);
    if (look.feature === 3) for (const e of eyes) { front += line(`M${f(X + (e.x - X) * 0.6)} ${Y - 14}Q${f(e.x)} ${f(Y - 26)} ${f(e.x)} ${f(e.y)}`, blend(skin, accent, 0.2), 9); front += oval(e.x, e.y, e.r + 4.5, e.r + 4.5, blend(skin, accent, 0.2)); }
    if (age > 0.5) for (let i = 0; i < 3; i++) front += line(`M${f(X - wide * 0.36)} ${f(Y - 28 - i * 7)}q${f(wide * 0.36)} -6 ${f(wide * 0.72)} 0`, dark(skin, 0.22), 1.4, 'opacity=".7"');
    return { outline, back, front, eyes, top: { y: Y - h * 1.02, w: wide * 0.76 }, neck: wide * 0.66 };
  },

  Fungoid: ({ rng, look, skin, accent, w, h, mood, age }) => {
    const wide = w * 0.76, bottom = Y + h * 1.25;
    const outline = `M${f(X - wide)} ${f(Y - h * 0.5)}Q${f(X - wide * 0.78)} ${Y + 14} ${f(X - wide * 1.05)} ${f(bottom)}L${f(X + wide * 1.05)} ${f(bottom)}Q${f(X + wide * 0.78)} ${Y + 14} ${f(X + wide)} ${f(Y - h * 0.5)}Q${X} ${f(Y - h * 0.8)} ${f(X - wide)} ${f(Y - h * 0.5)}Z`;
    const cap = accent, tall = look.feature === 2, span = (tall ? 0.98 : 1.5 + look.build * 0.25) * w, capY = Y - h * 0.44, peak = Y - h * (tall ? 1.72 : 1.3);
    let front = '', back = '';
    front += path(`M${f(X - span * 0.94)} ${f(capY)}Q${X} ${f(capY + 17)} ${f(X + span * 0.94)} ${f(capY)}Q${X} ${f(capY - 14)} ${f(X - span * 0.94)} ${f(capY)}Z`, dark(skin, 0.35));
    for (let i = -7; i <= 7; i++) front += line(`M${f(X + i * wide * 0.13)} ${f(capY - 4)}L${f(X + i * span * 0.122)} ${f(capY + 8 - Math.abs(i) * 0.95)}`, dark(skin, 0.55), 1.2);
    const dome = `M${f(X - span)} ${f(capY + 1)}C${f(X - span * 0.96)} ${f(peak)} ${f(X + span * 0.96)} ${f(peak)} ${f(X + span)} ${f(capY + 1)}Q${X} ${f(capY - 13)} ${f(X - span)} ${f(capY + 1)}Z`;
    front += path(dome, cap, `stroke="${dark(cap, 0.35)}" stroke-width="1.6"`);
    const at = (t: number) => capY - 11 - (1 - t * t) * (capY - peak) * 0.62;
    front += `<clipPath id="cap"><path d="${dome}"/></clipPath><g clip-path="url(#cap)">`;
    if (look.pattern !== 'plain') for (let i = 0; i < 9; i++) { const t = rng.range(-0.78, 0.78); front += oval(X + t * span, at(t) + rng.next() * (1 - t * t) * (capY - peak) * 0.45, 3 + rng.next() * 5, 2.4 + rng.next() * 3.4, light(cap, 0.45), 'opacity=".8"'); }
    front += path(dome, 'url(#sh)') + '</g>';
    if (look.feature === 1) both((s) => { for (let i = 0; i < 3; i++) { const y = Y + 12 + i * 17; front += path(`M${f(X + s * wide * 0.84)} ${f(y)}q${s * (24 - i * 3)} -9 ${s * (26 - i * 3)} 3q${s * -10} 7 ${s * (-26 + i * 3)} 5Z`, blend(cap, skin, i * 0.18), `stroke="${dark(cap, 0.4)}" stroke-width="1"`); } return ''; });
    if (look.feature === 3) for (let i = -6; i <= 6; i++) if (Math.abs(i) > 2) front += line(`M${f(X + i * span * 0.145)} ${f(capY + 2)}q${f(rng.range(-4, 4))} 26 ${f(rng.range(-5, 5))} ${f(46 + rng.next() * 18)}`, blend(skin, cap, 0.3), 3.2, 'opacity=".85"');
    for (let i = 0; i < 4; i++) back += line(`M${f(X - wide + i * wide * 0.6)} ${f(bottom - 8)}q${f(rng.range(-14, 14))} 18 ${f(rng.range(-20, 20))} 30`, dark(skin, 0.3), 5);
    for (let i = -2; i <= 2; i++) front += line(`M${f(X + i * wide * 0.36)} ${Y + 40}Q${f(X + i * wide * 0.3)} ${Y + 54} ${f(X + i * wide * 0.42)} ${f(bottom)}`, dark(skin, 0.24), 1.4, 'opacity=".6"');
    front += mouthLine(Y + 27, 8, mood, dark(skin, 0.55));
    if (age > 0.5) front += line(`M${f(X - span * 0.5)} ${f(at(0.5) + 6)}l9 13l-4 9`, dark(cap, 0.45), 1.8);
    return { outline, back, front, eyes: eyesAt(look.eyeCount, wide * 0.42, Y + 7, 6, 14), top: { y: peak + (capY - peak) * 0.42, w: span * 0.66 }, neck: wide * 0.95 };
  },

  Lithoid: ({ rng, look, skin, accent, w, h, age }) => {
    // Corners of a rough boulder, joined to a point inside to make facets
    const n = 9, ring = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2, r = rng.range(0.9, 1.12);
      return [X + Math.cos(a) * w * 1.12 * r, Y - 2 + Math.sin(a) * h * r] as const;
    });
    const outline = `M${ring.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
    let front = '', back = '';
    const mid = [X + rng.range(-7, 7), Y - 12] as const;
    ring.forEach(([x, y], i) => {
      const [x2, y2] = ring[(i + 1) % n], up = -((y + y2) / 2 - Y) / h, left = -((x + x2) / 2 - X) / w;
      const t = up * 0.24 + left * 0.14 + rng.range(-0.05, 0.05);
      front += path(`M${f(x)} ${f(y)}L${f(x2)} ${f(y2)}L${f(mid[0])} ${f(mid[1])}Z`, t > 0 ? light(skin, t) : dark(skin, -t * 1.5), `stroke="${dark(skin, 0.35)}" stroke-width=".8"`);
    });
    const crystal = (x: number, y: number, a: number, len: number, wide: number) => {
      const [dx, dy] = [Math.sin(a), -Math.cos(a)], [nx, ny] = [-dy * wide, dx * wide], [ex, ey] = [x + dx * len * 0.74, y + dy * len * 0.74];
      return path(`M${f(x - nx)} ${f(y - ny)}L${f(ex - nx)} ${f(ey - ny)}L${f(x + dx * len)} ${f(y + dy * len)}L${f(ex + nx)} ${f(ey + ny)}L${f(x + nx)} ${f(y + ny)}Z`, accent, `stroke="${dark(accent, 0.4)}" stroke-width="1"`)
        + path(`M${f(x - nx)} ${f(y - ny)}L${f(ex - nx)} ${f(ey - ny)}L${f(x + dx * len)} ${f(y + dy * len)}L${f(x)} ${f(y)}Z`, light(accent, 0.45), 'opacity=".55"');
    };
    if (look.feature === 0) for (let i = -3; i <= 3; i++) back += crystal(X + i * w * 0.26, Y - h * 0.66, i * 0.2, 48 - Math.abs(i) * 6 + rng.range(-6, 8), 6.5);
    if (look.feature === 1) for (let i = 0; i < 3; i++) front += path(`M${f(X - w * (1.02 - i * 0.2))} ${f(Y - h * (0.42 + i * 0.22))}L${f(X - w * 0.3)} ${f(Y - h * (0.62 + i * 0.22))}L${f(X + w * 0.4)} ${f(Y - h * (0.58 + i * 0.22))}L${f(X + w * (1.02 - i * 0.2))} ${f(Y - h * (0.4 + i * 0.22))}L${f(X + w * 0.3)} ${f(Y - h * (0.48 + i * 0.22))}Z`, i % 2 ? dark(skin, 0.3) : blend(skin, accent, 0.3), `stroke="${dark(skin, 0.45)}" stroke-width="1"`);
    if (look.feature === 2) front += path(`M${X - 5} ${f(Y - h * 1.12)}L${X + 7} ${f(Y - h * 1.12)}L${X + 2} ${f(Y - h * 0.62)}L${X + 6} ${f(Y - h * 0.38)}L${X - 3} ${f(Y - h * 0.6)}Z`, light(accent, 0.2));
    if (look.feature === 3) for (let i = 0; i < 6; i++) { const [x, y] = ring[(i * 2 + 1) % n]; front += line(`M${f(mid[0] + rng.range(-8, 8))} ${f(mid[1] + rng.range(-5, 5))}L${f((x + mid[0]) / 2 + rng.range(-8, 8))} ${f((y + mid[1]) / 2 + rng.range(-8, 8))}L${f(x)} ${f(y)}`, accent, 2, 'opacity=".85"'); }
    front += path(`M${X - 17} ${Y + 27}L${X - 6} ${Y + 24}L${X + 7} ${Y + 28}L${X + 18} ${Y + 25}L${X + 9} ${Y + 32}L${X - 8} ${Y + 31}Z`, dark(skin, 0.65));
    if (age > 0.5) for (let i = 0; i < 3; i++) front += oval(X + rng.range(-w, w) * 0.8, Y + rng.range(4, h * 0.7), 6 + rng.next() * 5, 3.6, '#6f8a58', 'opacity=".6"');
    return { outline, back, front, eyes: eyesAt(look.eyeCount, w * 0.42, Y - 2, 6, 18), top: { y: Y - h * 0.72, w: w * 0.9 }, neck: w * 0.82 };
  },

  Machine: ({ rng, look, skin, accent, w, h, mood, age }) => {
    const top = rng.pick([6, 16, 26]), low = rng.pick([6, 14, 22]), wide = w * 0.98, [t, b] = [Y - h * 0.9, Y + h * 0.82];
    const outline = `M${f(X - wide + top)} ${f(t)}L${f(X + wide - top)} ${f(t)}L${f(X + wide)} ${f(t + top)}L${f(X + wide)} ${f(b - low)}L${f(X + wide - low)} ${f(b)}L${f(X - wide + low)} ${f(b)}L${f(X - wide)} ${f(b - low)}L${f(X - wide)} ${f(t + top)}Z`;
    let back = '', front = '';
    const steel = dark(skin, 0.35);
    back += both((s) => `<rect x="${f(X + s * (wide + 4) - 6)}" y="${Y - 16}" width="12" height="32" rx="4" fill="${steel}"/>` + oval(X + s * (wide + 6), Y, 5, 8, dark(skin, 0.5)));
    if (look.feature === 0) back += line(`M${X + 12} ${f(t)}V${f(t - 34)}`, steel, 5) + oval(X + 12, t - 38, 10, 6, skin) + oval(X + 12, t - 38, 3.4, 3.4, accent);
    if (look.feature === 1) back += both((s) => line(`M${f(X + s * w * 0.5)} ${f(t + 2)}L${f(X + s * w * 0.78)} ${f(t - 38)}`, steel, 3.6) + oval(X + s * w * 0.78, t - 40, 4, 4, accent));
    if (look.feature === 2) front += path(`M${f(X - wide)} ${f(t + 26)}Q${f(X - wide)} ${f(t - 16)} ${X} ${f(t - 18)}Q${f(X + wide)} ${f(t - 16)} ${f(X + wide)} ${f(t + 26)}Z`, light(skin, 0.1), `stroke="${steel}" stroke-width="2"`) + line(`M${X} ${f(t - 18)}V${f(t + 26)}`, steel, 1.6);
    if (look.feature === 3) front += `<rect x="${f(X - wide * 0.6)}" y="${f(t + 7)}" width="${f(wide * 1.2)}" height="17" rx="3" fill="${dark(skin, 0.7)}"/>` + [0, 1, 2, 3, 4].map((i) => oval(X - wide * 0.44 + i * wide * 0.22, t + 15.5, 2.6, 2.6, i % 2 ? accent : light(accent, 0.4))).join('');
    front += `<rect x="${f(X - wide * 0.82)}" y="${Y - 17}" width="${f(wide * 1.64)}" height="${look.eyeCount > 2 ? 32 : 27}" rx="9" fill="${dark(skin, 0.78)}"/>`;
    const grille = 4 + rng.int(0, 2);
    for (let i = 0; i < grille; i++) front += `<rect x="${f(X - 17 + (i * 34) / grille)}" y="${Y + 22}" width="${f(34 / grille - 3)}" height="${mood === 'stern' ? 9 : 13}" rx="1.5" fill="${dark(skin, 0.6)}"/>`;
    front += both((s) => line(`M${f(X + s * wide * 0.92)} ${Y + 16}L${f(X + s * wide * 0.55)} ${Y + 19}L${f(X + s * wide * 0.5)} ${f(b - 2)}`, steel, 1.5) + oval(X + s * wide * 0.8, t + 12 + top * 0.4, 2, 2, steel));
    if (age > 0.4) for (let i = 0; i < 4; i++) front += line(`M${f(X + rng.range(-wide, wide) * 0.8)} ${f(Y + rng.range(16, 36))}l${f(rng.range(-6, 6))} ${f(rng.range(4, 10))}`, '#8a5a34', 2, 'opacity=".6"');
    return { outline, back, front, eyes: eyesAt(look.eyeCount, wide * 0.42, Y - (look.eyeCount > 2 ? 0 : 3), look.eyeCount > 2 ? 5.4 : 6.6, 10), top: { y: t + 4, w: wide * 0.94 }, neck: w * 0.5 };
  },

  Insectoid: ({ rng, look, skin, accent, w, h, mood }) => {
    const chin = Y + h * 0.86, wide = w * 1.02;
    const outline = `M${X} ${f(Y - h * 0.86)}C${f(X + wide * 0.7)} ${f(Y - h * 0.9)} ${f(X + wide * 1.1)} ${f(Y - h * 0.4)} ${f(X + wide * 0.86)} ${Y}Q${f(X + wide * 0.5)} ${Y + 30} ${f(X + 11)} ${f(chin)}L${X - 11} ${f(chin)}Q${f(X - wide * 0.5)} ${Y + 30} ${f(X - wide * 0.86)} ${Y}C${f(X - wide * 1.1)} ${f(Y - h * 0.4)} ${f(X - wide * 0.7)} ${f(Y - h * 0.9)} ${X} ${f(Y - h * 0.86)}Z`;
    let back = '', front = '';
    const reach = 40 + rng.next() * 16;
    if (look.feature === 0 || look.feature === 2) back += both((s) => {
      const [x0, y0, x1, y1] = [X + s * 11, Y - h * 0.7, X + s * (34 + reach * 0.35), Y - h * 0.82 - reach];
      let out = line(`M${f(x0)} ${f(y0)}Q${f(X + s * 14)} ${f(y1)} ${f(x1)} ${f(y1)}`, dark(accent, 0.15), 3.4);
      if (look.feature === 2) for (let i = 2; i < 9; i++) { const q = i / 9, x = (1 - q) ** 2 * x0 + 2 * q * (1 - q) * (X + s * 14) + q * q * x1, y = (1 - q) ** 2 * y0 + 2 * q * (1 - q) * y1 + q * q * y1; out += line(`M${f(x)} ${f(y)}l${s * -9} -9M${f(x)} ${f(y)}l${s * 10} 7`, accent, 1.8); }
      return out;
    });
    if (look.feature === 1) front += path(`M${X - 9} ${f(Y - h * 0.62)}Q${X - 6} ${f(Y - h * 1.3)} ${X + 9} ${f(Y - h * 1.62)}Q${X + 5} ${f(Y - h * 1.15)} ${X + 10} ${f(Y - h * 0.62)}Z`, dark(accent, 0.08), `stroke="${dark(accent, 0.45)}" stroke-width="1.6"`);
    if (look.feature === 3) front += path(`M${f(X - wide * 0.98)} ${f(Y - h * 0.3)}C${f(X - wide)} ${f(Y - h * 1.22)} ${f(X + wide)} ${f(Y - h * 1.22)} ${f(X + wide * 0.98)} ${f(Y - h * 0.3)}Q${X} ${f(Y - h * 0.78)} ${f(X - wide * 0.98)} ${f(Y - h * 0.3)}Z`, accent, `stroke="${dark(accent, 0.4)}" stroke-width="1.6"`) + line(`M${X} ${f(Y - h * 0.98)}V${f(Y - h * 0.6)}`, dark(accent, 0.4), 1.6);
    front += line(`M${X} ${f(Y - h * 0.56)}V${Y + 20}`, dark(skin, 0.3), 1.6, 'opacity=".7"') + both((s) => line(`M${f(X + s * 5)} ${Y + 20}Q${f(X + s * 14)} ${Y + 14} ${f(X + s * wide * 0.52)} ${Y + 17}`, dark(skin, 0.35), 1.8));
    const bite = mood === 'warm' ? 13 : mood === 'stern' ? 5 : 9;
    front += both((s) => path(`M${f(X + s * 12)} ${f(chin - 13)}Q${f(X + s * 27)} ${f(chin + 4)} ${f(X + s * bite)} ${f(chin + 21)}Q${f(X + s * 13)} ${f(chin + 6)} ${f(X + s * 3)} ${f(chin - 4)}Z`, dark(accent, 0.25), `stroke="${dark(accent, 0.55)}" stroke-width="1.2"`));
    return { outline, back, front, eyes: eyesAt(look.eyeCount, wide * 0.62, Y - 11, 13.5, 24), top: { y: Y - h * 0.68, w: wide * 0.82 }, neck: w * 0.36 };
  },
};

function drawEyes(a: Archetype, eyes: Head['eyes'], color: string, skin: string, mood: Mood, glow: boolean): string {
  return eyes.map(({ x, y, r }) => {
    if (a === 'Insectoid') {
      // Compound eyes lean outward and carry a net of facets
      const lean = x < X ? 24 : x > X ? -24 : 0;
      return `<g transform="rotate(${lean} ${f(x)} ${f(y)})">${oval(x, y, r * 0.8, r * 1.2, dark(color, 0.25), `stroke="${dark(skin, 0.5)}" stroke-width="2"`)}${oval(x, y, r * 0.8, r * 1.2, 'url(#net)')}${oval(x - r * 0.22, y - r * 0.45, r * 0.26, r * 0.36, '#ffffff', 'opacity=".55"')}</g>`;
    }
    if (a === 'Machine' || a === 'Lithoid') return oval(x, y, r * 1.9, r * 1.9, color, 'opacity=".22"') + (a === 'Machine' ? oval(x, y, r, r, color) : path(`M${f(x - r * 1.3)} ${f(y)}L${f(x)} ${f(y - r * 0.8)}L${f(x + r * 1.3)} ${f(y)}L${f(x)} ${f(y + r * 0.7)}Z`, color)) + oval(x, y, r * 0.42, r * 0.42, light(color, 0.75));
    const [rx, ry] = a === 'Humanoid' ? [r * 1.45, r * 0.95] : a === 'Fungoid' ? [r, r * 1.15] : [r * 1.08, r];
    const slit = a === 'Reptilian' ? oval(x, y, r * 0.2, r * 0.86, '#05070c') : a === 'Molluscoid' ? `<rect x="${f(x - r * 0.62)}" y="${f(y - r * 0.2)}" width="${f(r * 1.24)}" height="${f(r * 0.4)}" rx="${f(r * 0.2)}" fill="#05070c"/>` : oval(x, y, r * 0.44, r * 0.44, '#05070c');
    const iris = a === 'Humanoid' ? oval(x, y, rx, ry, '#ece8e0') + oval(x, y, r * 0.9, r * 0.9, color) : oval(x, y, rx, ry, color);
    // A lid that hangs lower the sterner they are
    const drop = { stern: 0.2, calm: 0.5, warm: 0.62 }[mood];
    const lid = a === 'Avian' ? '' : path(`M${f(x - rx - 1)} ${f(y)}Q${f(x)} ${f(y - ry * 1.9)} ${f(x + rx + 1)} ${f(y)}Q${f(x)} ${f(y - ry * 2 * drop)} ${f(x - rx - 1)} ${f(y)}Z`, dark(skin, 0.24));
    return (glow ? oval(x, y, rx * 1.8, ry * 1.8, color, 'opacity=".18"') : '') + oval(x, y, rx + 2, ry + 2, dark(skin, 0.42)) + iris + slit + oval(x - r * 0.3, y - r * 0.32, r * 0.2, r * 0.2, '#ffffff', 'opacity=".9"') + lid;
  }).join('');
}

function drawPattern({ look, accent, skin, w, h }: Pen, rng: PRNG): string {
  const c = blend(skin, accent, 0.72);
  let out = '';
  if (look.pattern === 'spots' || look.pattern === 'glow') {
    for (let i = 0; i < 13; i++) {
      const s = i % 2 ? 1 : -1, x = X + s * rng.range(w * 0.5, w * 1.05), y = Y + rng.range(-h * 1.05, h * 0.7), r = rng.range(2, 5);
      if (look.pattern === 'glow') out += oval(x, y, r * 2, r * 2, light(accent, 0.2), 'opacity=".25"') + oval(x, y, r * 0.75, r * 0.75, light(accent, 0.55));
      else out += oval(x, y, r, r * 0.85, c, 'opacity=".75"');
    }
  }
  if (look.pattern === 'stripes') for (let i = 0; i < 5; i++) out += both((s) => path(`M${f(X + s * w * 1.3)} ${f(Y - h * 0.86 + i * 19)}Q${f(X + s * w * 0.8)} ${f(Y - h * 0.8 + i * 19)} ${f(X + s * w * (0.42 + (i % 2) * 0.14))} ${f(Y - h * 0.62 + i * 18)}Q${f(X + s * w * 0.9)} ${f(Y - h * 0.68 + i * 19)} ${f(X + s * w * 1.3)} ${f(Y - h * 0.66 + i * 19)}Z`, c, 'opacity=".8"'));
  if (look.pattern === 'mask') out += path(`M${f(X - w * 1.3)} ${Y - 26}Q${X} ${Y - 36} ${f(X + w * 1.3)} ${Y - 26}L${f(X + w * 1.3)} ${Y + 5}Q${f(X + w * 0.4)} ${Y + 14} ${X} ${Y - 2}Q${f(X - w * 0.4)} ${Y + 14} ${f(X - w * 1.3)} ${Y + 5}Z`, c, 'opacity=".7"');
  if (look.pattern === 'mottled') for (let i = 0; i < 9; i++) out += oval(X + rng.range(-w, w) * 1.1, Y + rng.range(-h * 1.1, h * 0.9), rng.range(6, 14), rng.range(4, 9), i % 2 ? c : dark(skin, 0.25), `opacity=".38" transform="rotate(${rng.int(-40, 40)} ${X} ${Y})"`);
  return out;
}

const GOLD = '#d9b04a';

/** Clothes over the shoulders. Bodies that need none still wear the marks of office. */
function drawBody(spec: PortraitSpec, head: Head, skin: string, cloth: string, rng: PRNG): string {
  const { archetype, look, garb = 'plain' } = spec;
  const half = 58 + look.build * 24 + (archetype === 'Machine' || archetype === 'Lithoid' ? 6 : 0), y = 172, n = head.neck;
  const sloped = archetype === 'Molluscoid' || archetype === 'Fungoid' || archetype === 'Avian';
  const shoulders = sloped
    ? `M${f(X - n)} ${y - 14}Q${f(X - half * 0.8)} ${y} ${f(X - half)} 222H${f(X + half)}Q${f(X + half * 0.8)} ${y} ${f(X + n)} ${y - 14}Z`
    : `M${f(X - n)} ${y - 12}Q${f(X - half * 0.6)} ${y - 6} ${f(X - half)} ${y + 12}L${f(X - half - 4)} 222H${f(X + half + 4)}L${f(X + half)} ${y + 12}Q${f(X + half * 0.6)} ${y - 6} ${f(X + n)} ${y - 12}Z`;
  let out = archetype === 'Fungoid' ? '' : path(`M${f(X - n)} ${Y + 20}L${f(X - n * 1.12)} ${y + 10}H${f(X + n * 1.12)}L${f(X + n)} ${Y + 20}Z`, dark(skin, 0.26));
  const trim = garb === 'crown' || garb === 'noble' ? GOLD : light(cloth, 0.45);
  if (garb === 'gestalt') {
    out += path(shoulders, dark(skin, 0.34));
    for (let i = 0; i < 4; i++) out += both((s) => line(`M${f(X + s * (n + 6 + i * 13))} 222Q${f(X + s * (n + 10 + i * 9))} ${y + 16 + i * 5} ${f(X + s * (n * 0.5))} ${y - 6}`, i % 2 ? cloth : light(cloth, 0.3), 2.6, 'opacity=".85"'));
    return out + oval(X, y + 18, 8, 8, dark(cloth, 0.3)) + oval(X, y + 18, 4.4, 4.4, light(cloth, 0.5));
  }
  out += path(shoulders, garb === 'corporate' ? dark(cloth, 0.55) : garb === 'plain' ? blend(cloth, '#5a6472', 0.6) : dark(cloth, 0.22));
  const v = y + 34;
  if (garb === 'crown' || garb === 'noble') {
    out += path(`M${f(X - n - 5)} ${y - 16}Q${f(X - half * 0.62)} ${y - 2} ${f(X - half * 0.7)} ${y + 18}L${X} ${v + 12}L${f(X + half * 0.7)} ${y + 18}Q${f(X + half * 0.62)} ${y - 2} ${f(X + n + 5)} ${y - 16}L${X} ${y + 14}Z`, garb === 'crown' ? '#e9e4d8' : light(cloth, 0.12), `stroke="${trim}" stroke-width="2.4"`);
    if (garb === 'crown') for (let i = 0; i < 4; i++) out += both((s) => oval(X + s * (12 + i * half * 0.14), y + 24 - i * 4.4, 1.5, 3, '#3a3f4a'));
    out += oval(X, v + 6, 7, 7, trim) + oval(X, v + 6, 4, 4, cloth);
  } else if (garb === 'uniform') {
    out += path(`M${f(X - n - 2)} ${y - 16}L${X - 4} ${y + 4}V${y + 14}L${f(X - n - 6)} ${y + 2}Z`, dark(cloth, 0.5)) + path(`M${f(X + n + 2)} ${y - 16}L${X + 4} ${y + 4}V${y + 14}L${f(X + n + 6)} ${y + 2}Z`, dark(cloth, 0.5));
    out += line(`M${X} ${y + 8}V222`, dark(cloth, 0.55), 2) + both((s) => `<rect x="${f(X + s * half * 0.68 - 15)}" y="${y - 1}" width="30" height="8" rx="3" fill="${GOLD}" transform="rotate(${s * 13} ${f(X + s * half * 0.68)} ${y + 3})"/>`);
    const rows = rng.int(1, 3);
    for (let r = 0; r < rows; r++) for (let i = 0; i < 4; i++) out += `<rect x="${f(X + 17 + i * 8)}" y="${y + 19 + r * 6}" width="7" height="4.6" fill="${rng.pick(['#c84848', '#e0c050', '#4a8ac8', '#5aa870', '#e8e4dc'])}"/>`;
  } else if (garb === 'civic') {
    out += path(`M${f(X - n)} ${y - 13}L${X} ${v}L${f(X + n)} ${y - 13}L${f(X + n - 7)} ${y - 16}L${X} ${y + 16}L${f(X - n + 7)} ${y - 16}Z`, '#e6e3da') + path(`M${f(X - half * 0.8)} ${y + 6}L${f(X - half * 0.52)} ${y - 2}L${f(X + half * 0.36)} 222H${f(X + half * 0.02)}Z`, light(cloth, 0.2), 'opacity=".9"');
  } else if (garb === 'corporate') {
    out += path(`M${f(X - n)} ${y - 13}L${X} ${v + 10}L${f(X + n)} ${y - 13}Z`, '#d9dce2') + path(`M${X - 5} ${y + 6}H${X + 5}L${X + 3} ${y + 14}L${X + 7} 222H${X - 7}L${X - 3} ${y + 14}Z`, cloth) + both((s) => path(`M${f(X + s * n)} ${y - 15}L${f(X + s * (n + 17))} ${y + 9}L${f(X + s * 9)} ${v + 14}Z`, dark(cloth, 0.68))) + oval(X + half * 0.5, y + 26, 3.6, 3.6, light(cloth, 0.4));
  } else if (garb === 'clergy') {
    out += path(`M${f(X - n - 4)} ${y - 15}Q${X} ${y + 22} ${f(X + n + 4)} ${y - 15}L${f(X + n + 15)} ${y - 6}Q${X} ${y + 44} ${f(X - n - 15)} ${y - 6}Z`, '#e8e0c8') + both((s) => `<rect x="${f(X + s * 20 - 6)}" y="${y + 16}" width="12" height="40" fill="${light(cloth, 0.25)}"/>`) + oval(X, y + 30, 7.5, 7.5, 'none', `stroke="${GOLD}" stroke-width="2.6"`) + oval(X, y + 30, 2.4, 2.4, GOLD);
  } else {
    out += path(`M${f(X - n)} ${y - 13}Q${X} ${y + 16} ${f(X + n)} ${y - 13}L${f(X + n + 7)} ${y - 9}Q${X} ${y + 27} ${f(X - n - 7)} ${y - 9}Z`, dark(cloth, 0.3));
  }
  return out;
}

function drawHeadwear(garb: Garb, head: Head, cloth: string, archetype: Archetype): string {
  const { y, w } = head.top;
  if (garb === 'crown') {
    const h = 19, l = X - w * 0.74, r = X + w * 0.74, mid = (r - l) / 4;
    let d = `M${f(l)} ${f(y + 5)}L${f(l - 3)} ${f(y - h)}`;
    for (let i = 0; i < 4; i++) d += `L${f(l + mid * (i + 0.5))} ${f(y - h * 0.32)}L${f(l + mid * (i + 1) + (i === 3 ? 3 : 0))} ${f(y - h - (i === 1 ? 7 : 0))}`;
    return path(`${d}L${f(r)} ${f(y + 5)}Q${X} ${f(y + 12)} ${f(l)} ${f(y + 5)}Z`, GOLD, 'stroke="#7a5a18" stroke-width="1.6"') + [-0.46, 0, 0.46].map((t) => oval(X + t * w, y + 3 + (1 - Math.abs(t)) * 2, 3.2, 3.2, t ? cloth : '#c23a4a')).join('');
  }
  if (garb === 'clergy' && archetype !== 'Fungoid') return path(`M${f(X - w * 0.62)} ${f(y + 6)}L${f(X - w * 0.5)} ${f(y - 17)}Q${X} ${f(y - 48)} ${f(X + w * 0.5)} ${f(y - 17)}L${f(X + w * 0.62)} ${f(y + 6)}Q${X} ${f(y + 13)} ${f(X - w * 0.62)} ${f(y + 6)}Z`, light(cloth, 0.1), `stroke="${GOLD}" stroke-width="2.4"`) + oval(X, y - 13, 7, 7, 'none', `stroke="${GOLD}" stroke-width="2.4"`) + oval(X, y - 13, 2.2, 2.2, GOLD);
  if (garb === 'uniform' && archetype !== 'Fungoid' && archetype !== 'Molluscoid') return path(`M${f(X - w * 0.92)} ${f(y + 3)}Q${f(X - w * 1.05)} ${f(y - 24)} ${X} ${f(y - 26)}Q${f(X + w * 1.05)} ${f(y - 24)} ${f(X + w * 0.92)} ${f(y + 3)}Z`, dark(cloth, 0.3)) + path(`M${f(X - w * 0.94)} ${f(y + 1)}Q${X} ${f(y - 8)} ${f(X + w * 0.94)} ${f(y + 1)}L${f(X + w * 0.84)} ${f(y + 11)}Q${X} ${f(y + 3)} ${f(X - w * 0.84)} ${f(y + 11)}Z`, dark(cloth, 0.66)) + oval(X, y - 13, 5, 5, GOLD);
  if (garb === 'noble') return line(`M${f(X - w * 0.78)} ${f(y + 5)}Q${X} ${f(y + 13)} ${f(X + w * 0.78)} ${f(y + 5)}`, GOLD, 3.6) + oval(X, y + 9, 4, 4, cloth, `stroke="${GOLD}" stroke-width="1.6"`);
  if (garb === 'gestalt') return `<ellipse cx="${X}" cy="${f(y - 4)}" rx="${f(w * 1.12)}" ry="11" fill="none" stroke="${light(cloth, 0.35)}" stroke-width="2.4" stroke-dasharray="14 5" opacity=".9"/>`;
  return '';
}

const cache = new Map<string, string>();

/** A complete SVG document, 200 by 220. */
export function portraitSvg(spec: PortraitSpec): string {
  const key = JSON.stringify(spec);
  const known = cache.get(key);
  if (known) return known;
  const { archetype, look, garb = 'plain', color = '#5b7fb0', mood = 'calm', child } = spec;
  const age = child ? 0 : Math.max(0, Math.min(1, spec.age ?? 0.2));
  const rng = new PRNG(hashString(`${spec.seed ?? 'type'}:portrait`));
  const kin = new PRNG(hashString(`${spec.family ?? spec.seed ?? 'type'}:kin`));
  const own = spec.seed ? 1 : 0;
  // Families share a complexion; each person differs a little from it
  const tone = kin.range(-0.16, 0.16) * own + rng.range(-0.05, 0.05) * own;
  const tinted = tone > 0 ? light(look.skin, tone) : dark(look.skin, -tone * 1.3);
  const skin = blend(blend(tinted, look.accent, kin.range(0, 0.12) * own), '#9a9a98', age * 0.24);
  const accent = blend(kin.chance(0.5) ? light(look.accent, kin.range(0, 0.2) * own) : dark(look.accent, kin.range(0, 0.22) * own), '#a8a8a6', age * 0.26);
  const eyes = kin.chance(0.3 * own) ? blend(look.eyes, accent, 0.5) : look.eyes;
  const size = child ? 0.86 : 1;
  const pen: Pen = {
    rng, look, skin, accent, age, mood,
    w: (33 + look.build * 9 + rng.range(-2.5, 2.5) * own) * (child ? 1.04 : 1), h: (48 + rng.range(-4, 4) * own) * (child ? 0.88 : 1),
  };
  const head = HEADS[archetype](pen);
  const pattern = archetype === 'Fungoid' || archetype === 'Lithoid' ? '' : drawPattern(pen, new PRNG(hashString(`${spec.seed ?? 'type'}:marks`)));
  const face = drawEyes(archetype, head.eyes, eyes, skin, child ? 'warm' : mood, look.pattern === 'glow');
  // Some families carry a mark on the brow or cheek
  const crest = own && spec.family && kin.chance(0.45) && archetype !== 'Machine' ? path(`M${X} ${f(Y - 31)}l4 6l-4 6l-4 -6Z`, light(accent, 0.3), 'opacity=".85"') : '';
  const scar = own && !child && (garb === 'uniform' ? rng.chance(0.4) : rng.chance(0.06)) ? line(`M${f(X + 10)} ${Y - 24}L${f(X + 27)} ${Y + 14}`, light(skin, 0.4), 2, 'opacity=".75"') : '';
  const zoom = 1.15 * size * (look.feature === 2 && archetype === 'Fungoid' ? 0.9 : 1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220"><defs><radialGradient id="bg" cx=".5" cy=".38" r=".8"><stop offset="0" stop-color="${blend(color, '#1a2436', 0.52)}"/><stop offset="1" stop-color="${blend(color, '#070b14', 0.86)}"/></radialGradient><linearGradient id="sh" x1="0" y1="0" x2="1" y2=".5"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#050812" stop-opacity=".46"/></linearGradient><linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset=".72" stop-color="#050812" stop-opacity="0"/><stop offset="1" stop-color="#050812" stop-opacity=".55"/></linearGradient><pattern id="net" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><path d="M0 0H4M0 0V4" stroke="#000" stroke-opacity=".35" stroke-width=".8"/></pattern><clipPath id="hd"><path d="${head.outline}"/></clipPath></defs><rect width="200" height="220" fill="url(#bg)"/><g transform="translate(${f(100 - 100 * zoom)} ${f(246 - 220 * zoom)}) scale(${Math.round(zoom * 1000) / 1000})">${head.back}${drawBody(spec, head, skin, color, rng)}<path d="${head.outline}" fill="${skin}" stroke="${dark(skin, 0.42)}" stroke-width="1.6"/><g clip-path="url(#hd)">${pattern}</g>${archetype === 'Molluscoid' || archetype === 'Fungoid' || archetype === 'Lithoid' || archetype === 'Machine' ? head.front + face : face + head.front}${crest}${scar}<path d="${head.outline}" fill="url(#sh)"/>${drawHeadwear(garb, head, color, archetype)}</g><rect width="200" height="220" fill="url(#fl)"/></svg>`;
  if (cache.size > 600) cache.clear();
  cache.set(key, svg);
  return svg;
}

export const portraitUrl = (spec: PortraitSpec) => `data:image/svg+xml,${encodeURIComponent(portraitSvg(spec))}`;
