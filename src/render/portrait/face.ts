import { blend } from '../../sim/species';
import { hashString, PRNG } from '../../sim/prng';
import type { SpeciesLook } from '../../types/galaxy';
import { beard, hairdo, stubble, styleFor, tones, type Style, type Tones } from './hair';
import { along, both, brush, clamp, curve, dark, dots, eyesAt, f, fade, ink, iris, light, lightness, line, mirrored, oval, path, scatter, shadow, strands, whole, type Head, type P, type Pen } from './pen';

/** Humans, and the aliens whose faces are built like theirs. */

const SKINS = ['#efcdb4', '#e3b797', '#d2a07a', '#bd875f', '#a06b47', '#805238', '#603d2b', '#452c21'];
const DARK_HAIR = ['#1a1413', '#221714', '#33211a'], FAIR_HAIR = ['#3f281b', '#5a3a23', '#744f2c', '#8f4422', '#ad7a3f', '#cfa866'];
const DARK_EYES = ['#3f2714', '#52331c', '#653f22'], FAIR_EYES = ['#7a5630', '#75733c', '#558068', '#5184a8', '#7893a0'];

/**
 * Skin, hair, and eyes. A species portrait shows exactly the colors on record. Its people cover the
 * whole human range, gathered around those colors, with relatives close to one another.
 */
export function complexion(look: SpeciesLook, family: string | undefined, seed: string | undefined, age: number): { skin: string; accent: string; eyes: string } {
  if (!seed) return { skin: look.skin, accent: look.accent, eyes: look.eyes };
  const kin = new PRNG(hashString(`${family}:tone`)), own = new PRNG(hashString(`${seed}:tone`));
  const tone = blend(look.skin, kin.pick(SKINS), 0.72), shift = own.range(-0.09, 0.09);
  const skin = blend(blend(tone, shift > 0 ? '#e0a880' : '#3a241a', Math.abs(shift)), '#b09a8c', age * 0.12);
  // Fair hair and light eyes go with fair skin
  const fair = clamp((lightness(tone) - 0.5) / 0.2), traced = kin.chance(0.4);
  const accent = blend(blend(kin.pick(kin.chance(fair * 0.8) ? FAIR_HAIR : DARK_HAIR), look.accent, traced ? 0.55 : 0), '#1a1210', own.range(0, 0.25));
  const eyes = blend(kin.pick(kin.chance(fair * 0.65) ? FAIR_EYES : DARK_EYES), look.eyes, traced ? 0.5 : 0);
  return { skin, accent, eyes };
}

interface Visage { W: number; jaw: number; chin: number; mouth: number; eyeY: number; crown: number; ring: P[]; outline: string; n: number; neck: string; ears: string; skull: string; features: string }

/** A face without hair on the scalp. Aliens may have ears that rise to a point, more eyes, and markings. */
function visage(pen: Pen, brows: Tones | null, { human = false, marks = (): string => '' }: { human?: boolean; marks?: (ring: P[]) => string } = {}): Visage {
  const { ink: i, rng, kin, look, skin, eyes, age, mood, child } = pen, she = pen.woman && !child ? 1 : 0;
  const heavy = clamp(look.build + rng.range(-0.25, 0.25)), square = kin.range(0, 1), long = child ? -5 : kin.range(-1.5, 2.5) - she * 1.5;
  const W = 31.5 + heavy * 3 - she * 1.4 + (child ? 0.5 : 0), jaw = (she ? 20.5 : 23) + square * (she ? 2.2 : 3.6) + heavy * 2.4 - (child ? 2.5 : 0), wide = (she ? 7.5 : 9.5) + square * 2.6 + heavy;
  const crown = 47, eyeY = child ? 96 : 92, chin = 137.5 + long, mouth = chin - (child ? 13.5 : 16.5), base = mouth - (child ? 7.6 : 9.2), hollow = she || child ? 0.6 : 0.2 + kin.next() * 1.2 + age;
  const ring = whole([[0, crown], [W * 0.5, crown + 3.4], [W * 0.85, crown + 13.5], [W, crown + 30], [W - 0.3, 90], [W - 1.8 + (she ? 0.5 : 0), 103], [jaw + 1.6 - hollow, 116], [jaw - 3.4, chin - 11], [wide + 2.2, chin - 2.8], [wide * 0.55, chin], [0, chin + 0.5]]);
  const outline = curve(ring, true), edge = shadow(skin, 0.72), deep = shadow(skin, 0.5), mid = shadow(skin, 0.26), lit = light(skin, 0.34), pale = lightness(skin), blush = blend(skin, pale > 0.35 ? '#c8443c' : '#7a2418', 0.4);
  const n = (she ? 12.6 : 16) + heavy * 2.6 - (child ? 3.4 : 0);

  // ---- The neck, in the shadow of the jaw
  const neckPath = mirrored([[0, 118], [n, 118], [n - 0.4, 140], [n + 1.4, 154], [n + 14, 166], [n + 24, 190], [0, 192]]);
  let neck = path(neckPath, i.across([-n - 6, 150], [n + 12, 160], [0, mid], [0.32, skin], [0.6, blend(skin, mid, 0.5)], [1, deep]), `stroke="${edge}" stroke-width=".9"`);
  neck += i.inside(neckPath, i.soft(3.2, path(curve([[-n - 4, 116], [n + 6, 112], [n + 5, 141], [6, 150], [-n - 3, 141]], true), shadow(skin, 0.62), fade(0.8)))
    + i.soft(1.3, both((s) => ink([[s * (n - 2.5), 136], [s * (n - 6.5), 152], [s * 3.4, 167]], s > 0 ? deep : mid, 3.2, fade(0.55))) + (she || child ? '' : oval(1.4, 150, 2.4, 4, deep, fade(0.5)) + oval(-0.8, 148.4, 1.3, 2.4, lit, fade(0.45))) + both((s) => ink([[s * 4, 169], [s * 13, 166], [s * 25, 167]], deep, 2.6, fade(0.4))))
    + (age > 0.5 ? both((s) => ink([[s * 2, 141], [s * 3.6, 152], [s * 3, 163]], deep, 0.9, fade(age * 0.7))) : ''));

  // ---- Ears
  const point = human ? 0 : kin.chance(0.55) ? kin.range(5, 15) : 0, ear = both((s) => {
    const o = s * (W - 2.2), rim: P[] = [[o, eyeY - 5], [o + s * 3.6, eyeY - 9.6 - point * 0.35], [o + s * (7.4 + point * 0.5), eyeY - 8 - point], [o + s * 7.6, eyeY + 1], [o + s * 5.4, eyeY + 9.6], [o + s * 1.8, eyeY + 13.4], [o, eyeY + 9]];
    return path(curve(rim, true), i.across([o - s * 2, eyeY], [o + s * 9, eyeY], [0, deep], [0.55, blend(skin, blush, 0.25)], [1, s < 0 ? lit : mid]), `stroke="${edge}" stroke-width=".9"`)
      + ink([[o + s * 1.4, eyeY - 5], [o + s * 4.4, eyeY - 7.4 - point * 0.5], [o + s * 5.8, eyeY - 3], [o + s * 5, eyeY + 4], [o + s * 2.8, eyeY + 8]], edge, 1.1, fade(0.75)) + ink([[o + s * 2.2, eyeY - 1.6], [o + s * 4, eyeY + 1.6], [o + s * 1.8, eyeY + 5]], edge, 1.8, fade(0.6))
      + ink([[o + s * 5.4, eyeY - 7 - point * 0.7], [o + s * 6.9, eyeY - 1], [o + s * 5.4, eyeY + 7]], lit, 0.9, fade(0.6));
  });

  // ---- The skull and its modeling: light falls from the upper left
  const gap = (child ? 14.6 : 14) + kin.range(-0.7, 0.9), hw = (child ? 7.4 : 7) + she * 0.4 + kin.range(-0.3, 0.5), nose = (child ? 5.2 : 6.3 - she * 0.8) + kin.range(-0.5, 1.5), tip = base - 3.2;
  const bump = i.soft(4.6, path(curve([[W + 6, 58], [W * 0.68, 70], [W * 0.74, 92], [W * 0.56, 110], [jaw * 0.56, chin - 6], [6, chin + 4], [W + 8, chin + 6]], true), shadow(skin, 0.46), fade(0.74))
      + path(curve([[-W - 6, 98], [-W + 3, 106], [-jaw + 3, chin - 13], [-wide, chin], [-W - 6, chin + 6]], true), mid, fade(0.75)) + both((s) => oval(s * (W + 1), 74, 5, 11, mid, fade(0.6))))
    + i.soft(3.4, both((s) => oval(s * 18.5, base - 5.5, 7.5, 5, blush, fade((she || child ? 0.42 : 0.26) + (s > 0 ? 0 : 0.06)))) + oval(0, tip, 5, 3.4, blush, fade(0.3))
      + oval(-9, 65, 13, 7.5, lit, fade(0.62)) + oval(-19.5, base - 10.5, 5.4, 3.2, lit, fade(0.68)) + oval(16.5, base - 11, 4, 2.4, lit, fade(0.34)) + oval(-2.4, chin - 5, 4.6, 2.8, lit, fade(0.42)))
    + i.soft(2.2, both((s) => path(curve([[s * 4.4, eyeY - 6], [s * gap, eyeY - 8.4], [s * (gap + 9), eyeY - 4], [s * (gap + 6), eyeY + 3], [s * gap, eyeY + 5.4], [s * 5.4, eyeY + 2.4]], true), deep, fade((she || child ? 0.36 : 0.46) + (s > 0 ? 0.08 : 0))))
      + path(curve([[2.4, eyeY - 1], [4.8, eyeY + 5], [nose + 1.2, tip + 2], [nose + 4.4, base + 1.4], [2.4, base + 1.4], [2.2, tip - 5]], true), deep, fade(0.62)) + oval(1, base + 2.6, nose + 1, 1.9, deep, fade(0.62)) + oval(0.6, mouth + 7.4, 7, 1.7, deep, fade(0.6))
      + (hollow > 0.7 ? both((s) => path(curve([[s * (W - 3), 103], [s * (jaw - 5), 109], [s * 13, 118], [s * (jaw - 3), 115]], true), deep, fade(0.25 + hollow * 0.14))) : ''));
  const pores = scatter(rng, ring, child ? 60 : 210), freckled = human && pale > 0.56 && rng.chance(0.32);
  const surface = dots(pores.filter((_, k) => k % 2), deep, 0.45, fade(0.3)) + dots(pores.filter((_, k) => !(k % 2)), lit, 0.45, fade(0.36))
    + (freckled ? dots(scatter(rng, [[-23, eyeY + 4], [23, eyeY + 4], [18, base + 1], [-18, base + 1]], 60), blend(skin, '#7c4226', 0.5), 0.85, fade(0.5)) : '') + (human && rng.chance(0.2) ? oval(rng.range(-20, 20), rng.range(104, 124), 0.8, 0.8, dark(skin, 0.65)) : '');
  // Years leave folds
  let folds = both((s) => ink([[s * (nose + 1.4), base - 4], [s * (nose + 5.4), base + 1.5], [s * (nose + 7.8), mouth - 1.5]], deep, 0.8 + age * 0.9, fade(child ? 0 : Math.max(0.05, 0.16 - she * 0.1 + age * 0.62 + (mood === 'warm' ? 0.08 : 0)))));
  if (age > 0.32) {
    const t = clamp((age - 0.32) * 1.8);
    for (let k = 0; k < 3; k++) folds += ink([[-17 + k * 1.5, 70 - k * 4.6], [-6, 68.4 - k * 4.8], [7, 68.8 - k * 4.7], [17 - k * 2, 70.4 - k * 4.4]], deep, 0.9, fade(t * 0.62)) + ink([[-16 + k * 1.5, 71 - k * 4.6], [0, 69.8 - k * 4.8], [14, 71 - k * 4.4]], lit, 0.6, fade(t * 0.42));
    folds += both((s) => [-1, 0, 1].map((k) => ink([[s * (gap + 8.4), eyeY + k * 1.6], [s * (gap + 11.6), eyeY + k * 3.1], [s * (gap + 14), eyeY + k * 4.8 + 0.6]], deep, 0.7, fade(t * 0.7))).join('') + ink([[s * (gap - 6), eyeY + 4.8], [s * gap, eyeY + 7.8], [s * (gap + 6.4), eyeY + 5.4]], deep, 1, fade(t * 0.75)) + ink([[s * (gap - 5), eyeY + 6.8], [s * gap, eyeY + 9.6], [s * (gap + 5), eyeY + 7.6]], deep, 0.6, fade(t * 0.4))
      + ink([[s * 12.6, mouth + 1.5], [s * 13.8, mouth + 6], [s * 13, mouth + 11]], deep, 0.9, fade(t * 0.6)) + ink([[s * (jaw - 5), 112], [s * (jaw - 3), 120], [s * (jaw - 8), 128]], deep, 1.1, fade(t * 0.4)));
  }
  if (mood === 'stern' && !child) folds += both((s) => ink([[s * 1.9, eyeY - 9.5], [s * 1.5, eyeY - 12.5], [s * 2.2, eyeY - 15.6]], deep, 0.9, fade(0.6)));

  // ---- Eyes
  const open = ({ stern: 2.45, calm: 2.85, warm: 2.6 }[mood] + she * 0.25 + (child ? 0.75 : 0) - age * 0.4), tilt = kin.range(-0.5, 1.3), hooded = kin.chance(0.3);
  const one = (s: 1 | -1, cx: number, cy: number, k: number) => {
    const p = (x: number, y: number): P => [cx + s * x * k, cy + y * k];
    const upper = [p(-hw, 1.4), p(-hw * 0.52, -open * 0.8), p(hw * 0.1, -open * 1.12), p(hw * 0.62, -open * 0.74 - tilt * 0.3), p(hw, -0.4 - tilt)], lower = [p(hw, -0.4 - tilt), p(hw * 0.5, open * 0.76 - tilt * 0.3), p(-hw * 0.15, open * 0.84), p(-hw * 0.7, open * 0.6 + 0.5), p(-hw, 1.4)];
    const lids = `${curve(upper)}${curve(lower).replace(/^M[^C]*/, '')}Z`, r = (child ? 4.1 : 3.6 + she * 0.1) * k, ex = cx + 0.25, ey = cy - 0.75 * k;
    const lash = blend(brows?.deep ?? '#241a18', '#100b0c', 0.55);
    let lashes = '';
    if (she || child) for (let q = 0; q < 8; q++) { const [x, y] = along(upper, 0.36 + q * 0.09); const l = (1.3 + q * 0.26) * k; lashes += `M${f(x)} ${f(y)}q${f(s * l * 0.35)} ${f(-l * 0.45)} ${f(s * l * 0.95)} ${f(-l * 0.72)}`; }
    return path(lids, i.across([cx, cy - open], [cx, cy + open], [0, '#a9a4a6'], [0.45, '#ece7e1'], [1, '#d8cfc9']))
      + i.inside(lids, oval(cx - s * (hw - 0.9) * k, cy + 1.2 * k, 1.5 * k, 1.1 * k, blend(skin, '#c05a50', 0.5)) + iris(pen, ex, ey, r, eyes, oval(ex, ey, r * 0.42, r * 0.42, '#07060a')) + path(brush(upper.map(([x, y]) => [x, y + 0.9] as P), () => 1.1), '#1a1014', fade(0.34)))
      + path(brush(upper, (t) => (0.32 + Math.sin(t * 2.7) * (0.42 + she * 0.24)) * k), lash) + (lashes && line(lashes, lash, 0.5)) + ink(lower, deep, 0.75 * k, fade(0.85)) + ink(lower.slice(1, 4).map(([x, y]) => [x, y + 0.8] as P), lit, 0.6 * k, fade(0.6))
      + ink([p(-hw * 0.9, -0.6), p(-hw * 0.45, -open - (hooded ? 1 : 1.9)), p(hw * 0.2, -open - (hooded ? 1.3 : 2.4)), p(hw * 0.75, -open - (hooded ? 0.4 : 1.5)), p(hw * 1.12, -0.9 - tilt)], deep, 1.05 * k, fade(0.9))
      + ink([p(-hw * 0.4, -open - 3), p(hw * 0.2, -open - 3.6), p(hw * 0.8, -open - 2.6)], lit, 1 * k, fade(0.42));
  };
  let features = eyesAt(look.eyeCount, gap, eyeY, 1, 17).map(({ x, y, r }) => one(x > 0 ? 1 : -1, x, y, look.eyeCount === 1 ? 1.5 : r)).join('');

  // ---- Brows
  if (brows) {
    const inner = { stern: 2.1, calm: -0.2, warm: -1 }[mood], h = eyeY - 9.4 - she * 0.9, thick = (she ? 0.95 : child ? 0.9 : 1.55) * kin.range(0.8, 1.25), arch = 1.6 + she * 0.7 + kin.range(-0.6, 0.6);
    features += both((s) => {
      const top: P[] = [[s * 5.6, h + inner - thick * 0.7], [s * 11.5, h - arch * 0.7 + inner * 0.35 - thick], [s * 18, h - arch - thick * 0.7], [s * 24.6, h + 1.7]], low: P[] = [[s * 5.4, h + inner + thick], [s * 11.6, h - arch * 0.7 + inner * 0.35 + thick], [s * 18, h - arch + thick * 0.7], [s * 24.8, h + 2]];
      const shape = `${curve(top)}L${f(low[3][0])} ${f(low[3][1])}${curve([...low].reverse()).replace(/^M[^C]*/, '')}Z`;
      let hairs = '';
      for (let q = 0; q < 30; q++) { const t = (q + rng.next()) / 30, [x, y] = along(low, t), [x2, y2] = along(top, Math.min(1, t + 0.1)); hairs += `M${f(x)} ${f(y + 0.2)}Q${f(x + s * 0.5)} ${f((y + y2) / 2)} ${f(x2 + s * 0.6)} ${f(y2 - 0.2 + t)}`; }
      return path(shape, brows.base, fade(0.72)) + line(hairs, brows.deep, 0.55, fade(0.85)) + line(hairs.split('M').filter((_, q) => q % 3 === 1).map((d) => `M${d}`).join(''), brows.lit, 0.4, fade(0.6));
    });
  } else features += both((s) => i.soft(0.8, ink([[s * 5, eyeY - 8 + (mood === 'stern' ? 2 : 0)], [s * 14, eyeY - 11.6], [s * 24, eyeY - 8]], deep, 2.8, fade(0.7))) + ink([[s * 6, eyeY - 10 + (mood === 'stern' ? 2 : 0)], [s * 14, eyeY - 13], [s * 23, eyeY - 10]], lit, 1.6, fade(0.5)));

  // ---- Nose
  features += i.soft(0.9, ink([[-0.9, eyeY - 1], [-1.2, eyeY + 7], [-1.1, tip - 3]], light(skin, 0.5), 2.2, fade(0.62)) + oval(-1.2, tip - 0.5, 2.1, 1.7, light(skin, 0.6), fade(0.68)))
    + ink([[3.4, eyeY + 0.5], [2.9, eyeY + 6], [3.8, tip - 3.5]], deep, 0.8, fade(0.42))
    + both((s) => ink([[s * (nose - 1.3), tip - 2.8], [s * (nose + 0.5), tip - 0.6], [s * (nose + 0.3), base - 0.8], [s * (nose - 1.8), base + 0.4]], edge, 1.1, fade(s > 0 ? 0.85 : 0.6)) + path(curve([[s * (nose - 1.9), base - 0.7], [s * (nose - 3.4), base - 1.6], [s * 1.7, base - 0.1], [s * (nose - 3.2), base + 0.55]], true), dark(shadow(skin, 0.75), 0.35), fade(0.9)))
    + ink([[-nose + 3, base + 0.1], [-1.2, base + 1.5], [1.2, base + 1.5], [nose - 3, base + 0.1]], edge, 0.8, fade(0.75));

  // ---- Mouth
  const half = (child ? 9.4 : 12.4 - she * 0.7) + kin.range(-0.6, 1.2), lift = { stern: 0.9, calm: -0.6, warm: -2.3 }[mood], full = kin.range(0.75, 1.35) * (she ? 1.25 : 1) * (child ? 0.85 : 1) * (1 - age * 0.35);
  const rose = blend(skin, pale > 0.35 ? (she ? '#a83a40' : '#a04a42') : '#6a2a2c', she ? 0.42 : 0.36), seam: P[] = [[-half, mouth + lift], [-half * 0.5, mouth + 0.3], [-1.6, mouth - 0.2], [0, mouth + 0.45], [1.6, mouth - 0.2], [half * 0.5, mouth + 0.3], [half, mouth + lift]];
  const bow: P[] = [[half, mouth + lift], [half * 0.56, mouth - 1.7 * full + lift * 0.3], [2.3, mouth - 3.1 * full], [0, mouth - 2.3 * full], [-2.3, mouth - 3.1 * full], [-half * 0.56, mouth - 1.7 * full + lift * 0.3], [-half, mouth + lift]], pout: P[] = [[half, mouth + lift], [half * 0.6, mouth + 2.6 * full + lift * 0.3], [0, mouth + 4.1 * full], [-half * 0.6, mouth + 2.6 * full + lift * 0.3], [-half, mouth + lift]];
  const lips = (e: P[]) => `${curve(seam)}${curve(e).replace(/^M[^C]*/, '')}Z`;
  const creases = Array.from({ length: 11 }, (_, k) => { const x = (k - 5) * half * 0.13; return `M${f(x)} ${f(mouth + 0.9)}q${f(x * 0.06)} ${f(full * 1.2)} ${f(x * 0.04)} ${f(full * 2.1)}`; }).join('');
  features += i.soft(1, both((s) => oval(s * (half + 1), mouth + lift, 1.6, 1.5, deep, fade(0.6)))) + path(lips(bow), i.across([-half, mouth - 3], [half, mouth], [0, dark(rose, 0.14)], [1, dark(rose, 0.34)])) + path(lips(pout), i.across([-half * 0.6, mouth], [half, mouth + 4], [0, light(rose, 0.12)], [0.5, rose], [1, dark(rose, 0.24)]))
    + i.inside(lips(pout), line(creases, dark(rose, 0.45), 0.35, fade(0.32))) + i.soft(0.5, oval(-2.4, mouth + 2 * full, 3.6, 0.75 * full, light(rose, 0.55), fade(she ? 0.42 : 0.24))) + ink(seam, shadow(rose, 0.95), 1.15) + ink([[-3.4, mouth - 3.4 * full], [0, mouth - 2.8 * full], [3.4, mouth - 3.4 * full]], lit, 0.6, fade(0.55))
    + ink([[-1.5, base + 2.6], [-1.7, mouth - 4.2 * full]], deep, 0.7, fade(0.3)) + ink([[1.5, base + 2.6], [1.7, mouth - 4.2 * full]], deep, 0.9, fade(0.42));

  const skull = path(outline, i.around([-10, 78], 74, [0, light(skin, 0.13)], [0.45, skin], [1, mid]), `stroke="${edge}" stroke-width="1.1"`) + i.inside(outline, bump + marks(ring) + surface + folds);
  return { W, jaw, chin, mouth, eyeY, crown, ring, outline, n, neck, ears: ear, skull, features };
}

const cheeks = (v: Visage) => (x: number, y: number) => { const a = Math.abs(x); return y > 100 + (a < 24 ? (24 - a) * 0.85 : 0) && !(a < 12.5 && y > v.mouth - 4.6 && y < v.mouth + 5.4) && (y > v.mouth - 8 || a > 12); };

export function human(pen: Pen): Head {
  const { ink: i, rng, look, skin, accent, age, child, woman } = pen, grey = clamp((age - 0.36) / 0.5), t = tones(accent, grey);
  const { style, coiled } = styleFor(pen, look.feature, 0.2 + clamp((0.55 - lightness(skin)) / 0.3) * 0.5);
  const v = visage(pen, tones(accent, grey * 0.7), { human: true }), L = (woman || child ? 64 : 62) - age * (woman ? 2 : 5) + rng.range(-1, 2);
  const h = hairdo(pen, style, coiled, t, { W: v.W, crown: v.crown, L });
  let chin = '';
  if (!woman && !child) {
    if (rng.chance(style === 'shaved' ? 0.55 : 0.36)) chin = beard(pen, t, v, rng.chance(0.3) ? rng.range(7, 17) : rng.range(0, 4));
    else if (rng.chance(0.45)) chin = i.inside(v.outline, i.soft(2, path(mirrored([[0, v.mouth + 7], [14, v.mouth + 3], [v.jaw, 108], [v.W + 4, 106], [v.jaw + 4, v.chin], [0, v.chin + 6]]), t.base, fade(0.2))) + stubble(rng, v.ring, blend(t.deep, skin, 0.25), 1500, cheeks(v)));
  }
  // A shaved scalp keeps the shadow of its hairline, and a cast shadow falls below hair
  const scalp = style === 'shaved' || style === 'receding' ? i.inside(v.outline, i.soft(2.4, oval(-10, 56, 9, 4.6, '#ffffff', fade(0.32))) + (age < 0.75 ? stubble(rng, v.ring, t.deep, 620, (x, y) => y < 60 + Math.max(0, Math.abs(x) - 18) * 1.7) : ''))
    : i.inside(v.outline, i.soft(2, path(mirrored([[0, 40], [v.W + 4, 50], [v.W + 4, 88], [v.W - 4, 80], [v.W * 0.7, L + 9], [0, L + 4.5]]), shadow(skin, 0.6), fade(0.5))));
  return finish(v, h, scalp + v.features + chin);
}
const finish = (v: Visage, h: { back: string; front: string; out: number; top: number; side: number }, inner: string, back = ''): Head => ({
  back: h.back + back, neck: v.neck, face: v.ears + v.skull + inner + h.front, n: v.n, band: { y: 66, w: v.W + h.out }, top: h.top, side: h.side,
});

export function humanoid(pen: Pen, marks: (ring: P[]) => string): Head {
  const { ink: i, rng, look, skin, accent, age, child, woman } = pen, grey = clamp((age - 0.36) / 0.5) * 0.8, t = tones(dark(accent, 0.1), grey), hairy = look.feature === 0;
  const v = visage(pen, hairy || look.feature === 2 ? t : null, { marks }), { W } = v, bare = { back: '', front: '', out: 1, top: 45, side: W + 8 };
  if (hairy) {
    const { style, coiled } = styleFor(pen, 0, 0.3), h = hairdo(pen, style as Style, coiled, t, { W, crown: v.crown, L: 63 - age * 4 });
    return finish(v, h, i.inside(v.outline, i.soft(2, path(mirrored([[0, 40], [W + 4, 50], [W + 4, 88], [W - 4, 80], [W * 0.7, 71], [0, 67]]), shadow(skin, 0.6), fade(style === 'shaved' ? 0 : 0.5)))) + v.features + (!woman && !child && rng.chance(0.35) ? beard(pen, t, v, rng.range(2, 14)) : ''));
  }
  const deep = shadow(skin, 0.55), lit = light(skin, 0.4);
  if (look.feature === 1) {
    // Bony ridges from the bridge of the nose over the crown
    let ridges = '';
    for (let k = 0; k < 5; k++) { const y = 80.5 - k * 6.6, w = [9, 17, 21, 20, 15][k], c = blend(skin, accent, 0.3); ridges += i.soft(1, ink([[-w, y + 5.4], [0, y + 1.6], [w, y + 5.4]], shadow(skin, 0.75), 3.6, fade(0.7))) + path(curve([[-w - 1, y + 3.4], [-w * 0.5, y - 1.8], [0, y - 3.2], [w * 0.5, y - 1.8], [w + 1, y + 3.4], [w * 0.45, y + 1.6], [0, y + 1], [-w * 0.45, y + 1.6]], true), i.across([-w, y - 3], [w, y + 4], [0, light(c, 0.35)], [0.45, c], [1, dark(c, 0.42)]), `stroke="${deep}" stroke-width=".7"`) + ink([[-w * 0.8, y + 0.4], [-w * 0.3, y - 1.9], [w * 0.2, y - 2.1]], light(c, 0.6), 1, fade(0.7)); }
    return finish(v, bare, i.inside(v.outline, both((s) => [0, 1, 2].map((k) => ink([[s * (W - 1), 74 + k * 8], [s * (W - 6), 76 + k * 8.6], [s * (W - 9), 82 + k * 9]], deep, 1.6, fade(0.55))).join(''))) + v.features + ridges);
  }
  if (look.feature === 2) {
    const horn = (s: 1 | -1) => {
      const spine: P[] = [[s * W * 0.5, 57], [s * W * 0.86, 42], [s * W * 1.28, 36], [s * W * 1.62, 46], [s * W * 1.6, 62]], c = light(blend(accent, '#8a7a68', 0.3), 0.15), d = brush(spine, (k) => 6.4 * (1 - k * 0.86), 14);
      let rings = '';
      for (let q = 1; q < 13; q++) { const k = q / 14, [x, y] = along(spine, k), [x2, y2] = along(spine, k + 0.03), a = Math.atan2(y2 - y, x2 - x) + Math.PI / 2, r = 6.4 * (1 - k * 0.86); rings += ink([[x + Math.cos(a) * r, y + Math.sin(a) * r], [x + (x2 - x) * 2.4, y + (y2 - y) * 2.4], [x - Math.cos(a) * r, y - Math.sin(a) * r]], dark(c, 0.6), 1.1, fade(0.75)); }
      return i.soft(1.4, oval(s * W * 0.48, 60, 8, 4, shadow(skin, 0.7), fade(0.7))) + path(d, i.across([s * W * 0.5 - 6, 34], [s * W * 1.5 + 6, 62], [0, light(c, 0.3)], [0.5, c], [1, dark(c, 0.55)]), `stroke="${dark(c, 0.72)}" stroke-width=".9"`) + i.inside(d, rings + line(strands(rng, [spine, spine.map(([x, y]) => [x, y + 4] as P)], 9), dark(c, 0.5), 0.35, fade(0.6)) + ink(spine.map(([x, y], q) => [x - 1, y - 3 + q * 0.6] as P), light(c, 0.7), 1.6, fade(0.55)));
    };
    return finish(v, { ...bare, top: 32, side: W * 1.72 }, i.inside(v.outline, stubble(rng, v.ring, deep, 220, (_, y) => y < 66)) + v.features + both(horn));
  }
  return finish(v, bare, i.inside(v.outline, i.soft(2.4, oval(-10, 56, 10, 5, '#ffffff', fade(0.3))) + both((s) => ink([[s * 7, 50], [s * 9, 60], [s * 6, 71]], deep, 1.2, fade(0.35)) + ink([[s * (W - 7), 58], [s * (W - 5), 70], [s * (W - 7), 80]], lit, 1.2, fade(0.3)))) + v.features);
}
