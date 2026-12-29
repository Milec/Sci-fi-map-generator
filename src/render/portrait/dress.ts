import type { PRNG } from '../../sim/prng';
import { blend } from '../../sim/species';
import { along, both, brush, clamp, curve, dark, dots, f, fade, group, ink, light, line, mirrored, oval, path, poly, shadow, strands, type Garb, type Head, type Ink, type P } from './pen';

/** Shoulders, clothes, and the marks of office. */

const GOLD = '#d6a53f', IVORY = '#ebe5d6';
export interface Frame { ink: Ink; rng: PRNG; skin: string; color: string; build: number; slope: boolean; child: boolean; width: number; bare: string }

const metal = (i: Ink, x: number, y: number, r: number, c = GOLD) => i.across([x - r, y - r], [x + r, y + r], [0, light(c, 0.62)], [0.35, c], [0.62, dark(c, 0.42)], [0.8, c], [1, light(c, 0.35)]);
const gem = (i: Ink, x: number, y: number, rx: number, ry: number, c: string) => oval(x, y, rx + 1, ry + 1, metal(i, x, y, rx + 1), `stroke="${dark(GOLD, 0.72)}" stroke-width=".5"`) + oval(x, y, rx, ry, i.around([x - rx * 0.3, y - ry * 0.4], rx * 1.7, [0, light(c, 0.65)], [0.4, c], [1, dark(c, 0.72)])) + path(`M${f(x - rx * 0.6)} ${f(y)}L${f(x)} ${f(y - ry * 0.6)}L${f(x + rx * 0.6)} ${f(y)}L${f(x)} ${f(y + ry * 0.6)}Z`, light(c, 0.4), fade(0.35)) + oval(x - rx * 0.35, y - ry * 0.42, rx * 0.24, ry * 0.2, '#ffffff', fade(0.9));
const button = (i: Ink, x: number, y: number, r = 1.9) => oval(x + 0.4, y + 0.6, r + 0.2, r + 0.2, '#0a0810', fade(0.5)) + oval(x, y, r, r, metal(i, x, y, r), `stroke="${dark(GOLD, 0.65)}" stroke-width=".35"`) + oval(x, y, r * 0.55, r * 0.55, 'none', `stroke="${dark(GOLD, 0.5)}" stroke-width=".35"`);
const sun = (i: Ink, x: number, y: number, r: number, n = 12) => { let d = ''; for (let k = 0; k < n * 2; k++) { const a = (k / (n * 2)) * Math.PI * 2, q = r * (k % 2 ? 0.62 : 1.12); d += `${k ? 'L' : 'M'}${f(x + Math.sin(a) * q)} ${f(y - Math.cos(a) * q)}`; } return path(`${d}Z`, metal(i, x, y, r), `stroke="${dark(GOLD, 0.7)}" stroke-width=".5"`) + oval(x, y, r * 0.48, r * 0.48, metal(i, x, y, r * 0.5, light(GOLD, 0.2)), `stroke="${dark(GOLD, 0.6)}" stroke-width=".4"`); };
/** Overlapping links along a line. */
const chain = (points: P[], n: number, r: number) => { let a = '', b = ''; for (let k = 0; k <= n; k++) { const [x, y] = along(points, k / n); a += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r * 0.8)} 0 1 0 ${f(r * 2)} 0a${f(r)} ${f(r * 0.8)} 0 1 0 ${f(-r * 2)} 0`; b += `M${f(x - r * 0.8)} ${f(y - r * 0.4)}q${f(r * 0.5)} ${f(-r * 0.5)} ${f(r)} ${f(-r * 0.3)}`; } return line(a, dark(GOLD, 0.62), r * 0.75) + line(a, GOLD, r * 0.42) + line(b, light(GOLD, 0.7), r * 0.26); };

export function dress(garb: Garb, head: Head, frame: Frame): { back: string; body: string; hat: string; behind: string; top: number } {
  const { ink: i, rng, skin, color, build, slope, child, width, bare } = frame, n = head.n;
  const half = Math.max(n + 26, (66 + build * 13) * width * (child ? 0.8 : 1)), deepC = dark(color, 0.42), sh = slope ? 9 : 0;
  const right: P[] = [[0, 173], [n * 0.72, 169], [n + 3, 155], [n + 15, 162 + sh * 0.3], [half - 12, 171 + sh], [half, 184 + sh], [half + 4, 226], [0, 230]], shape = mirrored(right);
  const clip = (inner: string) => i.inside(shape, inner);
  /** Cloth over the shoulders, with light from the left, folds, and a woven grain. */
  const cloth = (c: string, { grain = 0.16, fold = 1, over = '' } = {}) => {
    const weave = i.tile(2, 2, `<path d="M0 0L2 2M2 0L0 2" stroke="${dark(c, 0.7)}" stroke-width=".35"/>`), folds: P[][] = [[[-n - 6, 162], [-half * 0.62, 180], [-half * 0.72, 224]], [[-n - 1, 166], [-half * 0.34, 188], [-half * 0.4, 224]], [[-n * 0.4, 174], [-half * 0.12, 196], [-half * 0.14, 224]]];
    const drape = (s: 1 | -1) => folds.map((g, k) => { const p = g.map(([x, y]) => [x * -s * rng.range(0.92, 1.08), y] as P); return ink(p, dark(c, 0.68), 3.4 - k * 0.5, fade(0.5 * fold)) + ink(p.map(([x, y]) => [x - 3, y] as P), light(c, 0.4), 2.2, fade(0.3 * fold)); }).join('');
    return path(shape, i.across([-half, 160], [half, 214], [0, light(c, 0.2)], [0.36, c], [1, dark(c, 0.52)]), `stroke="${dark(c, 0.72)}" stroke-width="1.1"`)
      + clip(path(shape, weave, fade(grain)) + over + i.soft(1.5, both(drape) + both((s) => ink([[s * (half - 5), 180 + sh], [s * (half - 13), 200], [s * (half - 12), 226]], dark(c, 0.8), 4, fade(0.55))))
        + i.soft(4, oval(4, 161, n + 13, 9, '#07060d', fade(0.55))) + ink([[-n - 14, 163 + sh * 0.3], [-half * 0.6, 168 + sh * 0.7], [-half + 3, 180 + sh]], light(c, 0.6), 1.3, fade(0.5)));
  };
  /** A strip that follows points, `w` wide, with edging. */
  const strip = (p: P[], w: number, c: string, trim?: string) => { const d = brush(p, () => w, 12); return path(brush(p.map(([x, y]) => [x + 0.8, y + 1.4] as P), () => w + 0.6, 12), '#07060d', fade(0.4)) + path(d, i.across([-30, 160], [30, 220], [0, light(c, 0.2)], [0.5, c], [1, dark(c, 0.4)]), `stroke="${dark(c, 0.65)}" stroke-width=".7"`) + (trim ? both((s) => { const e = p.map((q, k) => { const [x0, y0] = along(p, k / (p.length - 1) - 0.02), [x1, y1] = along(p, k / (p.length - 1) + 0.02), l = Math.hypot(x1 - x0, y1 - y0) || 1; return [q[0] - ((y1 - y0) / l) * w * 0.72 * s, q[1] + ((x1 - x0) / l) * w * 0.72 * s] as P; }); return line(curve(e), trim, Math.max(0.7, w * 0.16)); }) : ''); };
  /** Raised collar on both sides of the throat */
  const collar = (c: string, high: number, open: number, out: number, trim?: string) => both((s) => {
    const p: P[] = [[s * open, 172], [s * (open + 3 + out * 0.2), 160], [s * (n + 0.5 + out * 0.5), high + 5], [s * (n + 3.5 + out), high], [s * (n + 6 + out), high + 8], [s * (n + 9), 163], [s * (n + 3), 172]], d = curve(p, true);
    return path(d, i.across([-n - 9, high], [n + 9, 172], [0, light(c, 0.26)], [0.5, c], [1, dark(c, 0.5)]), `stroke="${dark(c, 0.7)}" stroke-width=".9"`) + i.inside(d, i.soft(1.6, ink([[s * open, 172], [s * (n - 1), 158], [s * (n + 3 + out * 0.8), high + 2]], '#07060d', 4, fade(0.4)))) + (trim ? line(curve(p.slice(0, 5)), dark(trim, 0.5), 2) + line(curve(p.slice(0, 5)), trim, 1.2) + line(curve(p.slice(1, 4)), light(trim, 0.6), 0.4) : '');
  });
  const inside = (c: string) => path(mirrored([[0, 150], [n + 1, 151], [n + 4, 157], [n, 168], [0, 174]]), dark(c, 0.72));
  /** Woven patterns: a flower of petals between leaves, in thread a little brighter than the ground */
  const brocade = (c: string, size = 13) => { const g = i.tile(size, size, [0, 1].map((k) => { const x = size * (0.25 + k * 0.5), y = size * (0.25 + k * 0.5), r = size * 0.19; return [0, 1, 2, 3].map((q) => `<ellipse cx="${f(x)}" cy="${f(y - r)}" rx="${f(r * 0.42)}" ry="${f(r * 0.85)}" fill="${light(c, 0.34)}" stroke="${dark(c, 0.45)}" stroke-width=".25" transform="rotate(${q * 90 + 45} ${f(x)} ${f(y)})"/>`).join('') + `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.4)}" fill="${GOLD}"/>`; }).join('') + `<path d="M${f(size * 0.75)} 0q${f(size * 0.12)} ${f(size * 0.25)} 0 ${f(size * 0.5)}M${f(size * 0.25)} ${f(size * 0.5)}q${f(-size * 0.12)} ${f(size * 0.25)} 0 ${f(size * 0.5)}" fill="none" stroke="${light(c, 0.4)}" stroke-width=".5"/>`); return path(shape, g, fade(0.62)); };
  const down = (x: number, y0 = 172): P[] => [[x, y0], [x * 1.04, 196], [x * 1.08, 228]];
  let back = '', body = '', hat = '', behind = '', top = 220;

  // ---------------------------------------------------------------- clothes
  switch (garb) {
    case 'plain': {
      const kind = rng.int(0, 3), wool = blend(color, '#5d6470', 0.55), under = blend(color, '#2c313b', 0.5);
      if (kind === 0) {
        // A field jacket over a knitted collar, with a zip, pockets, and stitching
        body = inside(under) + cloth(wool) + clip(strip(down(0), 4.4, dark(wool, 0.3)) + line(Array.from({ length: 26 }, (_, k) => `M${k % 2 ? -0.2 : -1.7} ${174 + k * 2}h1.9`).join(''), '#b9bec6', 0.9) + path('M-1.6 178h3.2l-.6 7h-2Z', metal(i, 0, 181, 3, '#aab0ba'), `stroke="#3a3f49" stroke-width=".5"`)
          + both((s) => line(`M${f(s * 7)} 173Q${f(s * 7.4)} 200 ${f(s * 7.8)} 228`, light(wool, 0.4), 0.6, `stroke-dasharray="2 1.4" ${fade(0.75)}`) + path(`M${f(s * 17)} 200h${s * 22}v6l${s * -11} 4l${s * -11} -4Z`, dark(wool, 0.16), `stroke="${dark(wool, 0.62)}" stroke-width=".8"`) + line(`M${f(s * 18.4)} 201.4h${s * 19}v4l${s * -9.6} 3.4l${s * -9.4} -3.4Z`, light(wool, 0.35), 0.45, `stroke-dasharray="1.6 1.2" ${fade(0.7)}`) + button(i, s * 28, 206, 1.4)))
          + collar(dark(wool, 0.14), 148, 3, 3);
      } else if (kind === 1) {
        // A ribbed roll-neck under an open coat
        const knit = dark(color, 0.12), roll = mirrored([[0, 151], [n + 2.4, 149], [n + 4.4, 157], [n + 3.4, 167], [0, 171]]);
        body = cloth(knit, { over: line(strands(rng, [[[-n, 168], [-n * 1.2, 228]], [[n, 168], [n * 1.2, 228]]] as P[][], 26, 0, 1, 0), dark(knit, 0.55), 0.8, fade(0.7)) }) + path(roll, i.across([-n - 4, 150], [n + 4, 170], [0, light(knit, 0.26)], [0.45, knit], [1, dark(knit, 0.5)]), `stroke="${dark(knit, 0.7)}" stroke-width=".9"`)
          + i.inside(roll, line(Array.from({ length: 19 }, (_, k) => { const x = (k - 9) * (n + 5) * 0.108; return `M${f(x)} 149Q${f(x * 1.07)} 160 ${f(x)} 172`; }).join(''), dark(knit, 0.6), 0.85, fade(0.75)) + line(Array.from({ length: 19 }, (_, k) => { const x = (k - 9) * (n + 5) * 0.108 + 0.9; return `M${f(x)} 149Q${f(x * 1.07)} 160 ${f(x)} 172`; }).join(''), light(knit, 0.4), 0.4, fade(0.6)) + i.soft(2, oval(3, 149, n + 6, 5, '#07060d', fade(0.55))));
        body += clip(both((s) => { const p: P[] = [[s * (n + 2), 158], [s * (n + 16), 160], [s * (half + 8), 170], [s * (half + 10), 230], [s * 13, 230], [s * 12, 200]]; const lapel: P[] = [[s * (n + 1), 158], [s * (n + 13), 166], [s * (n + 15), 184], [s * (n + 9), 188], [s * 12, 214], [s * 10, 196]]; return path(poly(p), i.across([-half, 160], [half, 220], [0, light(wool, 0.16)], [0.45, wool], [1, dark(wool, 0.5)]), `stroke="${dark(wool, 0.7)}" stroke-width="1"`) + i.soft(1.4, ink([[s * (half - 8), 178], [s * (half - 18), 200], [s * (half - 16), 228]], dark(wool, 0.8), 4, fade(0.6))) + path(curve(lapel, true), dark(wool, s < 0 ? 0.08 : 0.32), `stroke="${dark(wool, 0.72)}" stroke-width=".9"`) + line(curve(lapel.slice(1, 5).map(([x, y]) => [x - s * 1.6, y - 0.5] as P)), light(wool, 0.4), 0.45, `stroke-dasharray="1.8 1.2" ${fade(0.7)}`) + button(i, s * 17, 220, 1.7); }));
      } else if (kind === 2) {
        // A thick scarf, its knitting drawn in rows, with a fringed end
        const c = light(color, 0.12), loops: P[][] = [[[-n - 9, 158], [-n * 0.5, 170], [n * 0.5, 171], [n + 9, 157]], [[-n - 7, 166], [-n * 0.4, 181], [n * 0.6, 180], [n + 8, 165]]];
        body = inside(under) + cloth(wool) + clip(path(curve([[5, 176], [17, 176], [19, 200], [16, 219], [3, 219], [4, 196]], true), i.across([3, 180], [19, 200], [0, light(c, 0.12)], [1, dark(c, 0.36)]), `stroke="${dark(c, 0.68)}" stroke-width=".9"`) + line(Array.from({ length: 13 }, (_, k) => `M4.5 ${179 + k * 3}l6 2l7-2`).join(''), dark(c, 0.5), 0.6, fade(0.7)) + line(Array.from({ length: 9 }, (_, k) => `M${f(3.6 + k * 1.55)} 218q${f(rng.range(-1, 1))} 5 ${f(rng.range(-1, 1))} 10`).join(''), dark(c, 0.15), 1));
        body += loops.reverse().map((g) => { const d = brush(g, (t) => 6.4 + Math.sin(t * 3.1) * 2.6, 12); return path(brush(g.map(([x, y]) => [x, y + 2.4] as P), (t) => 6.4 + Math.sin(t * 3.1) * 2.6, 12), '#07060d', fade(0.42)) + path(d, i.across([-n - 10, 154], [n + 10, 182], [0, light(c, 0.24)], [0.45, c], [1, dark(c, 0.46)]), `stroke="${dark(c, 0.7)}" stroke-width=".9"`) + i.inside(d, line(Array.from({ length: 30 }, (_, k) => { const [x, y] = along(g, k / 29); return `M${f(x - 1.4)} ${f(y - 9)}q1.8 4.5 0 9t.6 9`; }).join(''), dark(c, 0.55), 0.7, fade(0.7)) + line(strands(rng, [g.map(([x, y]) => [x, y - 6] as P), g.map(([x, y]) => [x, y + 6] as P)], 7), light(c, 0.45), 0.5, fade(0.5))); }).join('');
      } else {
        // A wrapped tunic held by a strap
        const c = blend(color, '#7a6a55', 0.45), edge = light(c, 0.35);
        body = inside(dark(c, 0.3)) + cloth(c, { fold: 1.3 }) + clip(path(curve([[-n - 6, 156], [-6, 176], [18, 205], [34, 232], [-60, 232], [-half - 6, 186], [-half * 0.6, 164]], true), i.across([-half, 160], [20, 220], [0, light(c, 0.24)], [0.6, c], [1, dark(c, 0.3)]), `stroke="${dark(c, 0.7)}" stroke-width="1"`) + i.soft(1.3, [0.25, 0.5, 0.75].map((k) => ink([[-n - 8 - k * 26, 160 + k * 4], [-18 - k * 18, 186 + k * 6], [10 - k * 24, 228]], dark(c, 0.7), 2.6, fade(0.5))).join('')) + strip([[-n - 4, 156], [-5, 176], [19, 206], [32, 230]], 2.6, edge) + strip([[half * 0.62, 166], [4, 198], [-20, 230]], 4.2, '#4a3427') + line(`M${f(half * 0.62 - 3)} 169L2 200L-22 229`, '#8c6a4c', 0.5, 'stroke-dasharray="1.8 1.3"') + path(poly([[7, 189], [16, 184], [20, 192], [11, 197]]), metal(i, 13, 190, 7, '#a9adb5'), 'stroke="#33363d" stroke-width=".7"') + path(poly([[10, 190], [15, 187], [17, 191], [12, 194]]), '#3a2a20'));
      }
      break;
    }
    case 'civic': {
      const linen = '#e9e4da', c = dark(color, 0.16);
      body = cloth(c, { fold: 0.8 }) + clip(path(curve([[-n - 4, 154], [0, 170], [n + 4, 154], [11, 196], [4, 230], [-4, 230], [-11, 196]], true), i.across([-14, 160], [16, 220], [0, '#fbf8f0'], [0.5, linen], [1, '#a9a19a']), `stroke="#6d655f" stroke-width=".7"`) + line(strands(rng, [[[-7, 172], [-6, 200], [-2, 228]], [[7, 172], [6, 200], [2, 228]]] as P[][], 9, 0, 1, 0.3), '#8f867e', 0.5, fade(0.7)) + [180, 192, 204, 216].map((y) => oval(0, y, 1.1, 1.1, '#cfc7bb', 'stroke="#7d746c" stroke-width=".4"')).join('')
        + both((s) => { const p: P[] = [[s * (n + 4), 154], [s * (n + 1), 172], [s * 14, 196], [s * 7, 230]]; return strip(p, 4, deepC, GOLD) + dots(Array.from({ length: 15 }, (_, k) => along(p, k / 14)), light(GOLD, 0.35), 1.3); }))
        + clip(strip([[-half * 0.72, 164], [-8, 192], [half * 0.44, 232]], 7, light(color, 0.3), GOLD) + line(`M${f(-half * 0.72)} 164Q-8 192 ${f(half * 0.44)} 232`, dark(color, 0.4), 2, fade(0.55))) + sun(i, 15, 205, 6.4) + gem(i, 15, 205, 2.4, 2.4, color)
        + collar(linen, 147, 3.4, 1);
      break;
    }
    case 'corporate': {
      const suit = blend(color, '#1c222e', 0.76), shirt = '#edeef2', stripe = light(suit, 0.3);
      body = cloth(suit, { fold: 0.7, over: line(Array.from({ length: 34 }, (_, k) => { const x = (k - 17) * 5.2; return `M${f(x)} 150L${f(x * 1.06)} 230`; }).join(''), stripe, 0.45, fade(0.5)) })
        + clip(path(curve([[-n - 5, 154], [0, 172], [n + 5, 154], [15, 196], [2, 232], [-2, 232], [-15, 196]], true), i.across([-14, 160], [16, 220], [0, '#ffffff'], [0.5, shirt], [1, '#a3a7b4'])) + i.soft(1.6, both((s) => ink([[s * 4, 172], [s * 9, 196], [s * 5, 226]], '#7d8293', 2.6, fade(0.6)))));
      const tie = poly([[-3.6, 178], [3.6, 178], [7.2, 214], [6.4, 232], [-6.4, 232], [-7.2, 214]]), knot = curve([[-5, 169], [0, 167.6], [5, 169], [3.5, 179], [0, 180.4], [-3.5, 179]], true), bands = i.tile(7, 7, `<rect width="7" height="2.6" fill="${light(color, 0.45)}"/><rect y="3.6" width="7" height=".6" fill="${GOLD}"/>`, -34);
      body += clip(path(tie, '#07060d', `transform="translate(1.2 1.4)" ${fade(0.4)}`) + path(tie, i.across([-7, 180], [7, 200], [0, light(color, 0.18)], [0.4, color], [1, dark(color, 0.45)]), `stroke="${dark(color, 0.7)}" stroke-width=".7"`) + path(tie, bands, fade(0.55)) + ink([[-1, 181], [-2.4, 188], [-1.6, 198]], dark(color, 0.75), 1.4, fade(0.6))) + path(knot, i.across([-5, 168], [5, 180], [0, light(color, 0.26)], [0.5, color], [1, dark(color, 0.5)]), `stroke="${dark(color, 0.7)}" stroke-width=".7"`) + i.inside(knot, path(knot, bands, fade(0.5))) + path('M-6.4 200h13v2.1h-13Z', metal(i, 0, 201, 6, '#c9ced8'), 'stroke="#454a55" stroke-width=".35"')
        + clip(both((s) => { const p: P[] = [[s * (n + 5), 153], [s * (n + 15), 163], [s * (n + 21), 180], [s * (n + 13), 183], [s * (n + 17), 190], [s * 4, 230], [s * 15, 194], [s * (n + 1), 172]]; return path(poly(p.map(([x, y]) => [x + 1.2, y + 2] as P)), '#05050b', fade(0.45)) + path(poly(p), i.across([-n - 20, 160], [n + 20, 220], [0, light(suit, 0.16)], [0.5, suit], [1, dark(suit, 0.5)]), `stroke="${dark(suit, 0.75)}" stroke-width=".9" stroke-linejoin="round"`) + line(`M${f(s * (n + 14))} 164L${f(s * (n + 19.4))} 179.4M${f(s * (n + 15.4))} 190.6L${f(s * 7)} 222`, light(suit, 0.42), 0.45, `stroke-dasharray="1.6 1.1" ${fade(0.8)}`); }))
        + both((s) => path(poly([[s * 1.4, 168.6], [s * (n - 1), 151], [s * (n + 4.6), 153.4], [s * (n + 6), 165], [s * 9.4, 178]]), i.across([-n, 152], [n + 5, 178], [0, '#ffffff'], [0.6, shirt], [1, '#a9adba']), 'stroke="#6b6f7d" stroke-width=".8" stroke-linejoin="round"'))
        + clip(path(poly([[half * 0.42, 203], [half * 0.46, 196], [half * 0.52, 200], [half * 0.58, 194.5], [half * 0.64, 202.4]]), light(color, 0.55), `stroke="${dark(color, 0.5)}" stroke-width=".5"`) + line(`M${f(half * 0.4)} 203.4L${f(half * 0.68)} 202`, dark(suit, 0.8), 1.4)) + gem(i, -n - 13, 178, 1.9, 1.9, color);
      break;
    }
    case 'uniform': {
      const c = dark(color, 0.3), pipe = light(color, 0.4), cuff = dark(color, 0.62);
      body = cloth(c, { fold: 0.7 }) + clip(path(curve([[-n - 4, 170], [-19, 176], [-20, 232], [22, 232], [21, 176], [n + 4, 170], [0, 174]], true), i.across([-20, 172], [22, 220], [0, light(c, 0.15)], [0.5, c], [1, dark(c, 0.34)]), `stroke="${dark(c, 0.7)}" stroke-width=".9"`) + both((s) => line(`M${f(s * 19)} 176.5Q${f(s * 20)} 200 ${f(s * 20.4)} 230`, pipe, 0.9)) + [183, 197, 211].map((y) => button(i, -14, y, 2.4) + button(i, 15, y, 2.4)).join(''));
      body += path(mirrored([[0, 153], [n + 2.6, 150], [n + 4.6, 162], [n + 2, 171], [0, 174]]), i.across([-n - 4, 150], [n + 4, 172], [0, light(cuff, 0.22)], [0.5, cuff], [1, dark(cuff, 0.4)]), `stroke="${dark(c, 0.78)}" stroke-width="1"`) + line(`M${f(-n - 2.6)} 151Q0 154.6 ${f(n + 2.6)} 151M0 153.6V174`, pipe, 0.9) + both((s) => path(poly([[s * 4, 159], [s * (n - 1), 157.4], [s * (n - 0.4), 165.4], [s * 4, 168]]), color, `stroke="${GOLD}" stroke-width="1"`) + path(`M${f(s * (n * 0.5 + 1.6))} 159.6l1.3 2.6 2.9.3-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.3Z`, light(GOLD, 0.3)));
      // Shoulder boards with a fringe of twisted cord
      body += both((s) => { const x = s * (half - 12), y = 170 + sh; return line(Array.from({ length: 15 }, (_, k) => { const a = (k - 7) * 0.13, q = x + s * 2 + Math.sin(a) * 17; return `M${f(q)} ${f(y + 5)}q${f(Math.sin(a) * 2)} 5 ${f(Math.sin(a) * 4)} ${f(9.5 - Math.abs(k - 7) * 0.35)}`; }).join(''), dark(GOLD, 0.4), 2) + line(Array.from({ length: 15 }, (_, k) => { const a = (k - 7) * 0.13, q = x + s * 2 + Math.sin(a) * 17; return `M${f(q - 0.3)} ${f(y + 5)}q${f(Math.sin(a) * 2)} 5 ${f(Math.sin(a) * 4)} ${f(9 - Math.abs(k - 7) * 0.35)}`; }).join(''), light(GOLD, 0.15), 0.9) + `<g transform="rotate(${s * 14} ${f(x)} ${f(y)})">` + `<rect x="${f(x - 19)}" y="${f(y - 5)}" width="38" height="11" rx="5.4" fill="${metal(i, x, y, 16)}" stroke="${dark(GOLD, 0.7)}" stroke-width=".8"/><rect x="${f(x - 16.4)}" y="${f(y - 2.9)}" width="32.8" height="6.8" rx="3.4" fill="${color}" stroke="${dark(GOLD, 0.5)}" stroke-width=".5"/>` + [-1, 0, 1].map((k) => path(`M${f(x + k * 8)} ${f(y - 2.4)}l.9 1.9 2 .2-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.2Z`, light(GOLD, 0.4))).join('') + '</g>'; });
      const rows = rng.int(2, 3), ribbon = ['#b8433f', '#dcb64a', '#4681b8', '#4f9a66', '#e6e0d4', '#7a4f96'];
      for (let r = 0; r < rows; r++) for (let k = 0; k < 4; k++) { const x = 24 + k * 6.6, y = 187 + r * 4.8, [a, b] = [rng.pick(ribbon), rng.pick(ribbon)]; body += `<rect x="${f(x)}" y="${f(y)}" width="6.2" height="4.3" fill="${a}" stroke="#15121c" stroke-width=".35"/><path d="M${f(x + 2.1)} ${f(y + 0.2)}h2v3.9h-2Z" fill="${b}"/>`; }
      const my = 187 + rows * 4.8 + 1;
      body += [28, 39].map((x) => path(`M${x - 2.6} ${f(my)}h5.2l-1 6h-3.2Z`, rng.pick(ribbon), 'stroke="#15121c" stroke-width=".4"') + sun(i, x, my + 9.4, 3.7, 8)).join('');
      // Braided cord from the shoulder to the breast
      body += [0, 4].map((k) => { const p: P[] = [[-half + 14, 171 + sh], [-half * 0.62 - k, 192 + k * 1.8], [-18, 187 + k]]; return line(curve(p), dark(GOLD, 0.6), 2.7) + line(curve(p), GOLD, 1.9) + line(Array.from({ length: 24 }, (_, q) => { const [x, y] = along(p, q / 23); return `M${f(x - 0.8)} ${f(y - 0.9)}l1.6 1.8`; }).join(''), dark(GOLD, 0.55), 0.5); }).join('');
      break;
    }
    case 'clergy': {
      const robe = blend(color, IVORY, 0.12), stole = IVORY;
      body = inside(robe) + cloth(robe, { fold: 1.4 }) + clip(both((s) => {
        const p: P[] = [[s * (n + 5), 154], [s * (n + 6), 176], [s * (n + 8), 200], [s * (n + 9), 232]];
        return strip(p, 7.6, stole, GOLD) + [184, 200, 216].map((y, k) => { const x = s * (n + 6.6 + k * 0.9); return k % 2 ? path(`M${f(x)} ${y - 5.4}l3.6 5.4-3.6 5.4-3.6-5.4Z`, color, `stroke="${GOLD}" stroke-width=".8"`) + oval(x, y, 1.1, 1.1, GOLD) : line(`M${f(x)} ${y - 5}v10M${f(x - 5)} ${y}h10M${f(x - 3.4)} ${y - 3.4}l6.8 6.8M${f(x + 3.4)} ${y - 3.4}l-6.8 6.8`, dark(GOLD, 0.12), 0.9) + oval(x, y, 1.8, 1.8, stole, `stroke="${dark(GOLD, 0.2)}" stroke-width=".9"`); }).join('');
      })) + collar(dark(robe, 0.16), 150, 2.2, 0.5, GOLD);
      body += chain([[-n - 8, 161], [-n * 0.7, 186], [0, 197], [n * 0.7, 186], [n + 8, 161]], 26, 1.6) + sun(i, 0, 206, 9.4, 14) + gem(i, 0, 206, 3.4, 3.4, light(color, 0.1));
      break;
    }
    case 'crown': {
      const velvet = dark(color, 0.12), fur = (p: P[], w: number) => {
        const d = brush(p, (t) => w * (0.86 + Math.sin(t * 40) * 0.045), 26); let tuft = '', shade = '', tails = '';
        for (let k = 0; k < 170; k++) { const t = rng.next(), [x, y] = along(p, t), a = rng.range(-w, w), b = rng.range(-w, w) * 0.4; const l = `M${f(x + a)} ${f(y + b)}q${f(rng.range(-1, 1))} 2 ${f(rng.range(-1.6, 1.6))} ${f(rng.range(3, 5.4))}`; if (k % 3) shade += l; else tuft += l; }
        for (let k = 0; k < 9; k++) { const [x, y] = along(p, 0.07 + k * 0.108), o = (k % 2 ? 0.38 : -0.38) * w; tails += ink([[x + o, y - 2.4], [x + o + 0.5, y + 1.6], [x + o, y + 5.6]], '#1b161c', 3); }
        return path(d, '#07060d', `transform="translate(1 2.4)" ${fade(0.4)}`) + path(d, i.across([-half, 160], [half, 220], [0, '#ffffff'], [0.45, IVORY], [1, '#a39a92']), 'stroke="#79706a" stroke-width=".7"') + line(shade, '#b9b0a5', 0.5, fade(0.85)) + line(tuft, '#ffffff', 0.55) + tails;
      };
      body = inside(velvet) + cloth(velvet, { grain: 0.1, fold: 1.3, over: brocade(velvet) }) + clip(strip(down(0), 6.4, light(color, 0.1), GOLD) + [184, 198, 212].map((y) => gem(i, 0, y + 6, 1.8, 2.4, y === 198 ? '#b9303c' : light(color, 0.2))).join('') + both((s) => fur([[s * (n + 4), 157], [s * (n + 11), 178], [s * (half * 0.5), 204], [s * (half * 0.52), 234]], 10)));
      body += both((s) => fur([[s * (n + 2), 158], [s * (n + 16), 164 + sh * 0.4], [s * (half - 14), 174 + sh], [s * (half + 1), 190 + sh]], 8)) + chain([[-half * 0.6, 170 + sh * 0.6], [-n - 3, 189], [0, 199], [n + 3, 189], [half * 0.6, 170 + sh * 0.6]], 30, 2.1);
      for (const k of [0.24, 0.38, 0.62, 0.76]) { const [x, y] = along([[-half * 0.6, 170], [-n - 3, 189], [0, 199], [n + 3, 189], [half * 0.6, 170]], k); body += gem(i, x, y + sh * 0.3, 2.4, 2.4, k > 0.3 && k < 0.7 ? color : '#b9303c'); }
      body += sun(i, 0, 206, 7.4, 10) + gem(i, 0, 206, 3.1, 3.7, '#b9303c');
      break;
    }
    case 'noble': {
      const c = dark(color, 0.14);
      back = both((s) => path(curve([[s * (n - 3), 168], [s * (n + 1), 146], [s * (n + 12), 133], [s * (n + 18), 142], [s * (n + 13), 166]], true), i.across([-n - 14, 134], [n + 14, 168], [0, dark(c, 0.24)], [1, dark(c, 0.62)]), `stroke="${dark(c, 0.75)}" stroke-width="1"`));
      body = inside(c) + cloth(c, { grain: 0.1, over: brocade(c, 12) }) + clip(both((s) => strip([[s * 3.4, 172], [s * 4.4, 200], [s * 5, 230]], 1.7, GOLD)) + [181, 194, 207, 220].map((y) => button(i, 0, y, 2.1)).join('') + strip([[half * 0.76, 166], [10, 194], [-half * 0.36, 232]], 6.4, light(color, 0.34), GOLD)) + gem(i, 22, 188, 3.6, 3.6, color) + both((s) => ink([[s * (n + 16), 164 + sh * 0.4], [s * (half * 0.66), 170 + sh * 0.7], [s * (half - 4), 181 + sh]], GOLD, 2.2)) + collar(c, 141, 2.6, 8, GOLD);
      break;
    }
    case 'gestalt': {
      // Bare shoulders threaded with conduits that meet in a lit node
      const deep = shadow(skin, 0.6), glow = light(color, 0.3), plate = blend(skin, '#59616e', 0.72);
      body = path(shape, i.across([-half, 160], [half, 216], [0, light(skin, 0.14)], [0.4, dark(skin, 0.12)], [1, shadow(skin, 0.75)]), `stroke="${dark(skin, 0.7)}" stroke-width="1.1"`) + clip(bare + i.soft(3.4, both((s) => ink([[s * 5, 174], [s * n, 170], [s * half * 0.7, 175 + sh]], deep, 5, fade(0.6)) + ink([[s * 4, 180], [s * 8, 204], [s * 5, 228]], deep, 6, fade(0.45))) + oval(4, 163, n + 11, 8, '#07060d', fade(0.55)))
        + [0, 1, 2, 3].map((k) => both((s) => { const p: P[] = [[s * (6 + k * 1.4), 196 - k * 2.4], [s * (n + 4 + k * 7), 186 - k * 4.4], [s * (half * 0.5 + k * 9), 196 - k * 6], [s * (half + 6), 214 - k * 11]]; return line(curve(p), dark(plate, 0.7), 3.6) + line(curve(p), plate, 2.4) + line(curve(p), glow, 0.9, `stroke-dasharray="5 3.4"`) + [0.35, 0.68].map((t) => { const [x, y] = along(p, t); return oval(x, y, 3.1, 3.1, metal(i, x, y, 3, plate), `stroke="${dark(plate, 0.75)}" stroke-width=".6"`) + oval(x, y, 1.2, 1.2, glow); }).join(''); })).join(''));
      body += i.soft(5, oval(0, 194, 17, 17, glow, fade(0.62))) + oval(0, 194, 11, 11, metal(i, 0, 194, 11, plate), `stroke="${dark(plate, 0.78)}" stroke-width="1"`) + line(Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return `M${f(Math.cos(a) * 7.6)} ${f(194 + Math.sin(a) * 7.6)}L${f(Math.cos(a) * 9.8)} ${f(194 + Math.sin(a) * 9.8)}`; }).join(''), dark(plate, 0.6), 1) + oval(0, 194, 6, 6, i.around([0, 194], 6, [0, '#ffffff'], [0.4, light(color, 0.55)], [1, color]));
      break;
    }
  }

  // ---------------------------------------------------------------- what they wear on the head
  const { y, w } = head.band;
  if (garb === 'crown') {
    const h = 20, points = 5, at = (k: number): P => { const a = (k / points - 0.5) * 2; return [Math.sin(a * 1.36) * w * 1.03, y - 7 - (1 - a * a) * -3]; };
    const rim = `M${f(-w - 1)} ${f(y - 9)}Q0 ${f(y - 1)} ${f(w + 1)} ${f(y - 9)}L${f(w + 0.4)} ${f(y + 0.4)}Q0 ${f(y + 8.6)} ${f(-w - 0.4)} ${f(y + 0.4)}Z`;
    behind = path(`M${f(-w - 1)} ${f(y - 9)}Q0 ${f(y - 19)} ${f(w + 1)} ${f(y - 9)}Q0 ${f(y - 1)} ${f(-w - 1)} ${f(y - 9)}Z`, dark(GOLD, 0.66));
    const cap = `M${f(-w * 0.9)} ${f(y - 7)}C${f(-w * 0.98)} ${f(y - 34)} ${f(w * 0.98)} ${f(y - 34)} ${f(w * 0.9)} ${f(y - 7)}Q0 ${f(y + 1)} ${f(-w * 0.9)} ${f(y - 7)}Z`;
    let spikes = `M${f(-w - 1)} ${f(y - 8)}`, tips: P[] = [];
    for (let k = 0; k < points; k++) { const [x0, y0] = at(k), [x1, y1] = at(k + 1), m = (x0 + x1) / 2, big = k === 2 ? 7 : k % 2 ? 0 : 3, tip: P = [m * 1.13, (y0 + y1) / 2 - h - big]; spikes += `Q${f(x0 * 1.03 + (m - x0) * 0.2)} ${f(y0 - 7)} ${f(tip[0] - 2.2)} ${f(tip[1] + 5)}L${f(tip[0])} ${f(tip[1])}L${f(tip[0] + 2.2)} ${f(tip[1] + 5)}Q${f(x1 * 1.03 - (x1 - m) * 0.2)} ${f(y1 - 7)} ${f(x1)} ${f(y1 - 5)}`; tips = [...tips, tip]; }
    spikes += `L${f(w + 1)} ${f(y - 8)}Q0 ${f(y)} ${f(-w - 1)} ${f(y - 8)}Z`;
    hat = path(cap, i.around([-w * 0.3, y - 24], w * 1.5, [0, light(color, 0.2)], [0.45, dark(color, 0.12)], [1, dark(color, 0.66)]), `stroke="${dark(color, 0.75)}" stroke-width=".8"`) + i.soft(1.2, [-0.5, -0.15, 0.2, 0.55].map((k) => ink([[k * w * 0.5, y - 26], [k * w, y - 16], [k * w * 1.2, y - 5]], dark(color, 0.75), 3, fade(0.5))).join(''))
      + path(spikes, i.across([-w, y - h], [w, y], [0, light(GOLD, 0.5)], [0.25, GOLD], [0.5, dark(GOLD, 0.3)], [0.72, light(GOLD, 0.2)], [1, dark(GOLD, 0.5)]), `stroke="${dark(GOLD, 0.75)}" stroke-width="1" stroke-linejoin="round"`)
      + tips.map(([x, yy], k) => { const [bx, by] = [x / 1.13, y - 10 + (1 - Math.abs(k - 2) / 2.4) * 3]; return line(`M${f(x)} ${f(yy + 6)}L${f(bx)} ${f(by - 5)}M${f(bx - 3.4)} ${f(by - 3)}q3.4-5 6.8 0`, dark(GOLD, 0.5), 0.7, fade(0.8)) + oval(x, yy - 1.6, 2.6, 2.6, i.around([x - 0.8, yy - 2.4], 4, [0, '#ffffff'], [0.5, '#e6e0da'], [1, '#8d8791']), 'stroke="#5b5560" stroke-width=".4"') + gem(i, bx, by - 5.6, 1.3, 1.7, k % 2 ? color : '#b9303c'); }).join('')
      + path(rim, i.across([-w, y - 6], [w, y + 4], [0, light(GOLD, 0.55)], [0.3, GOLD], [0.55, dark(GOLD, 0.34)], [0.75, light(GOLD, 0.25)], [1, dark(GOLD, 0.5)]), `stroke="${dark(GOLD, 0.78)}" stroke-width="1"`) + line(`M${f(-w)} ${f(y - 6.6)}Q0 ${f(y + 1.4)} ${f(w)} ${f(y - 6.6)}M${f(-w + 0.4)} ${f(y - 1.6)}Q0 ${f(y + 6.4)} ${f(w - 0.4)} ${f(y - 1.6)}`, dark(GOLD, 0.6), 0.7) + line(`M${f(-w)} ${f(y - 7.6)}Q0 ${f(y + 0.4)} ${f(w)} ${f(y - 7.6)}`, light(GOLD, 0.7), 0.6)
      + [-0.84, -0.44, 0, 0.44, 0.84].map((k, q) => gem(i, k * w, y - 4.2 + (1 - k * k) * 4, q === 2 ? 3 : 2.2, q === 2 ? 2.8 : 2.1, q % 2 ? color : q === 2 ? '#b9303c' : light(color, 0.3))).join('') + dots([-0.64, -0.22, 0.22, 0.64].flatMap((k) => [[k * w - 1.6, y - 4.2 + (1 - k * k) * 4], [k * w + 1.6, y - 4.2 + (1 - k * k) * 4]] as P[]), '#f3eee6', 1.9);
    top = y - h - 22;
  } else if (garb === 'uniform') {
    const c = dark(color, 0.34), r = w + 11, crown = curve([[-w - 1, y - 9], [-r, y - 25], [-r * 0.66, y - 36], [0, y - 41], [r * 0.66, y - 36], [r, y - 25], [w + 1, y - 9], [0, y - 3]], true), bandD = `M${f(-w - 1.4)} ${f(y - 12)}Q0 ${f(y - 5)} ${f(w + 1.4)} ${f(y - 12)}L${f(w + 0.6)} ${f(y + 1)}Q0 ${f(y + 8)} ${f(-w - 0.6)} ${f(y + 1)}Z`, visor = curve([[-w + 1.6, y + 1.6], [0, y + 5], [w - 1.6, y + 1.6], [w * 0.76, y + 10], [0, y + 15.4], [-w * 0.76, y + 10]], true);
    hat = path(crown, i.around([-w * 0.4, y - 33], r * 1.7, [0, light(c, 0.3)], [0.4, c], [1, dark(c, 0.6)]), `stroke="${dark(c, 0.78)}" stroke-width="1.1"`) + i.inside(crown, i.soft(1.8, ink([[-r, y - 19], [-w * 0.4, y - 24], [w * 0.2, y - 17]], dark(c, 0.75), 4, fade(0.5)) + ink([[r, y - 22], [w * 0.5, y - 27], [0, y - 21]], dark(c, 0.75), 4, fade(0.5)) + oval(-w * 0.4, y - 33, 15, 3, light(c, 0.6), fade(0.4))) + path(crown, i.tile(2, 2, `<path d="M0 0L2 2M2 0L0 2" stroke="${dark(c, 0.75)}" stroke-width=".35"/>`), fade(0.22))) + line(`M${f(-r + 0.6)} ${f(y - 26)}Q0 ${f(y - 16)} ${f(r - 0.6)} ${f(y - 26)}`, dark(c, 0.62), 0.8) + line(curve([[-r + 0.4, y - 26.4], [-r * 0.66, y - 36.4], [0, y - 41.4], [r * 0.66, y - 36.4], [r - 0.4, y - 26.4]]), light(color, 0.36), 1)
      + path(bandD, i.across([-w, y - 8], [w, y], [0, light(color, 0.1)], [0.35, dark(color, 0.6)], [1, dark(color, 0.84)]), `stroke="${dark(c, 0.8)}" stroke-width=".9"`) + line(`M${f(-w - 1)} ${f(y - 10)}Q0 ${f(y - 3)} ${f(w + 1)} ${f(y - 10)}`, GOLD, 1)
      + i.soft(1.6, path(visor, '#05040a', `transform="translate(0 2.6)" ${fade(0.55)}`)) + path(visor, i.across([-w * 0.6, y + 2], [w * 0.5, y + 15], [0, '#5b5f70'], [0.22, '#262835'], [1, '#08080e']), 'stroke="#050409" stroke-width=".9"') + line(`M${f(-w * 0.74)} ${f(y + 9)}Q0 ${f(y + 20)} ${f(w * 0.74)} ${f(y + 9)}`, GOLD, 1) + ink([[-w * 0.62, y + 5.6], [-w * 0.3, y + 7.6], [w * 0.05, y + 8.4]], '#c9d0e2', 1.6, fade(0.6))
      + (() => { const p: P[] = [[-w + 0.4, y + 0.6], [0, y + 5.4], [w - 0.4, y + 0.6]]; return line(curve(p), dark(GOLD, 0.62), 3) + line(curve(p), GOLD, 2.1) + line(Array.from({ length: 30 }, (_, k) => { const [x, yy] = along(p, k / 29); return `M${f(x - 0.8)} ${f(yy - 1)}l1.6 2`; }).join(''), dark(GOLD, 0.55), 0.5); })() + both((s) => button(i, s * (w - 1.4), y + 0.6, 1.9))
      + both((s) => [0, 1, 2, 3].map((k) => ink([[s * 4, y - 13 - k * 2.4], [s * (11 + k), y - 16 - k * 3.4], [s * (18 - k * 1.6), y - 18 - k * 4.4]], light(GOLD, 0.15), 2)).join('')) + sun(i, 0, y - 18.4, 6.4, 12) + gem(i, 0, y - 18.4, 2.5, 2.5, color);
    top = y - 44;
  } else if (garb === 'clergy') {
    const c = blend(color, IVORY, 0.72), d = `M${f(-w - 0.6)} ${f(y - 1)}C${f(-w - 5)} ${f(y - 26)} ${f(-w * 0.55)} ${f(y - 46)} 0 ${f(y - 58)}C${f(w * 0.55)} ${f(y - 46)} ${f(w + 5)} ${f(y - 26)} ${f(w + 0.6)} ${f(y - 1)}Q0 ${f(y + 7)} ${f(-w - 0.6)} ${f(y - 1)}Z`;
    hat = path(d, i.across([-w, y - 40], [w, y - 6], [0, light(c, 0.35)], [0.4, c], [1, dark(c, 0.46)]), `stroke="${dark(c, 0.68)}" stroke-width="1.1"`) + i.inside(d, line(strands(rng, [[[-w, y], [-w * 0.8, y - 28], [0, y - 58]], [[0, y + 4], [0, y - 28], [0, y - 58]], [[w, y], [w * 0.8, y - 28], [0, y - 58]]] as P[][], 16, 0, 1, 0), dark(c, 0.4), 0.4, fade(0.6)) + path(`M-6 ${f(y + 8)}V${f(y - 60)}H6V${f(y + 8)}Z`, color) + line(`M-6 ${f(y + 8)}V${f(y - 60)}M6 ${f(y + 8)}V${f(y - 60)}`, GOLD, 1.3) + [0, 1, 2, 3].map((k) => path(`M0 ${f(y - 47 + k * 9)}l2.8 3.8-2.8 3.8-2.8-3.8Z`, GOLD, `stroke="${dark(GOLD, 0.5)}" stroke-width=".4"`)).join('')
      + both((s) => [0, 1].map((k) => line(`M${f(s * (10 + k * 1.4))} ${f(y - 14 - k * 13)}q${f(s * 6)}-7 ${f(s * (11 - k * 4))}-1q${f(s * -1)} 6 ${f(s * -6)} 4M${f(s * (13 + k))} ${f(y - 17 - k * 13)}q${f(s * 3)} 5 ${f(s * 9)} 5`, dark(GOLD, 0.16), 0.95)).join('')) + i.soft(3, ink([[w, y], [w * 0.92, y - 24], [w * 0.4, y - 46]], dark(c, 0.8), 9, fade(0.42))))
      + (() => { const b = `M${f(-w - 1.6)} ${f(y - 9)}Q0 ${f(y - 1)} ${f(w + 1.6)} ${f(y - 9)}L${f(w + 0.8)} ${f(y)}Q0 ${f(y + 8)} ${f(-w - 0.8)} ${f(y)}Z`; return path(b, i.across([-w, y - 6], [w, y + 2], [0, light(GOLD, 0.5)], [0.35, GOLD], [0.6, dark(GOLD, 0.35)], [1, dark(GOLD, 0.5)]), `stroke="${dark(GOLD, 0.75)}" stroke-width=".9"`) + line(`M${f(-w)} ${f(y - 6.8)}Q0 ${f(y + 1.2)} ${f(w)} ${f(y - 6.8)}M${f(-w)} ${f(y - 2)}Q0 ${f(y + 6)} ${f(w)} ${f(y - 2)}`, dark(GOLD, 0.6), 0.6) + [-0.7, -0.36, 0.36, 0.7].map((k) => gem(i, k * w, y - 4.4 + (1 - k * k) * 4, 1.7, 1.7, color)).join(''); })() + sun(i, 0, y - 13, 8, 14) + gem(i, 0, y - 13, 3, 3, light(color, 0.15)) + sun(i, 0, y - 59, 3.4, 8);
    top = y - 64;
  } else if (garb === 'noble') {
    const p: P[] = [[-w * 0.95, y - 7], [-w * 0.52, y - 3], [0, y - 1.6], [w * 0.52, y - 3], [w * 0.95, y - 7]];
    hat = i.soft(1, line(curve(p.map(([x, yy]) => [x, yy + 2.4] as P)), '#07060d', 2.6, fade(0.5))) + line(curve(p), dark(GOLD, 0.7), 4.4) + line(curve(p), i.across([-w, y], [w, y], [0, light(GOLD, 0.6)], [0.3, GOLD], [0.55, dark(GOLD, 0.3)], [0.75, light(GOLD, 0.3)], [1, dark(GOLD, 0.45)]), 3.3) + line(curve(p.map(([x, yy]) => [x, yy - 0.8] as P)), light(GOLD, 0.75), 0.5) + dots(Array.from({ length: 17 }, (_, k) => along(p, 0.04 + k * 0.0575)), dark(GOLD, 0.55), 0.9)
      + both((s) => ink([[s * 4, y - 2], [s * 10, y - 9], [s * 17, y - 6.4]], GOLD, 2.2) + ink([[s * 4, y - 3], [s * 7, y - 12], [s * 11, y - 14.4]], light(GOLD, 0.2), 1.9)) + gem(i, 0, y - 4.4, 3.5, 4.3, color);
    top = y - 20;
  } else if (garb === 'gestalt') {
    const glow = light(color, 0.35), cy = y - 34 < head.top - 6 ? y - 34 : head.top - 6, rx = clamp(w * 1.05, 26, 46), arc = (sweep: 0 | 1) => `M${f(-rx)} ${f(cy)}A${f(rx)} 8 0 0 ${sweep} ${f(rx)} ${f(cy)}`;
    const ring = (sweep: 0 | 1, t: number) => group(i.soft(2.6, line(arc(sweep), glow, 6, fade(0.75))) + line(arc(sweep), '#2b303b', 3.6) + line(arc(sweep), '#7d8797', 2.2) + line(arc(sweep), light(color, 0.6), 1.3, 'stroke-dasharray="9 4 3 4"'), fade(t));
    behind = ring(1, 0.75); hat = ring(0, 1); top = cy - 12;
  }
  return { back, body, hat, behind, top };
}
/** Woven scatter for skin that shows at the shoulders. */
