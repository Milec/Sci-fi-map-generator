import { borderFrame } from '../sim/focus';
import { WILD_KINDS } from '../sim/wilds';
import type { GalaxyData, HistorySnapshot, Vec2, WildKind, WildRegion } from '../types/galaxy';
import { computeEmpireBorders, type EmpireBorderGeometry } from './empireBorders';
import type { Box } from './labelLayout';
import { fade, isLight, type MapStyle } from './mapStyle';

/** Line drawings on a 24 by 24 grid. */
const ICONS: Record<WildKind, string> = {
  Nebula: 'M3 9c2-4 5-4 9-1s7 3 9-1 M3 14c2-4 5-4 9-1s7 3 9-1 M3 19c2-4 5-4 9-1s7 3 9-1',
  'Dead Zone': 'M12 3v5 M12 16v5 M3 12h5 M16 12h5 M5.6 5.6l3.6 3.6 M14.8 14.8l3.6 3.6 M18.4 5.6l-3.6 3.6 M9.2 14.8l-3.6 3.6',
  Creatures: 'M3 7c6-3 12-3 18 0 0 7-4 13-9 14-5-1-9-7-9-14z M7 12l3 1.5 M17 12l-3 1.5',
  Guardians: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M12 8v8',
  Pirates: 'M5 5l14 14 M19 5L5 19 M5 10V5h5 M14 5h5v5',
};

export interface WildArea {
  region: WildRegion;
  shape: EmpireBorderGeometry;
}

/** Outlines of the wild regions, fitted around the borders of the nations beside them. */
export function wildAreas(galaxy: GalaxyData, at: Map<string, WildRegion>, past?: HistorySnapshot | null): WildArea[] {
  if (at.size === 0) return [];
  const regions = new Map([...at.values()].map((w) => [w.id, w]));
  const holder = (s: { id: string; empireId: string | null }) => at.get(s.id)?.id ?? (past ? past.systemOwners[s.id] ?? null : s.empireId);
  return computeEmpireBorders(galaxy.systems, holder, () => false, (s) => {
    const id = holder(s);
    return id ? [{ empireId: id, share: 1 }] : [];
  }, undefined, borderFrame(galaxy)).flatMap((shape) => (regions.has(shape.empireId) ? [{ region: regions.get(shape.empireId)!, shape }] : []));
}

/** Pale colours vanish on a light page, so the same hues are darkened there. */
const inkOf = (kind: WildKind, look: MapStyle) => {
  const hex = WILD_KINDS[kind].color;
  if (!isLight(look)) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * 0.5).toString(16).padStart(2, '0')).join('')}`;
};

export function drawWildAreas(ctx: CanvasRenderingContext2D, areas: WildArea[], look: MapStyle, to: (p: Vec2) => { x: number; y: number }) {
  ctx.save();
  ctx.lineJoin = 'round';
  for (const { region, shape } of areas) {
    const ink = inkOf(region.kind, look);
    ctx.beginPath();
    for (const loop of shape.loops) {
      loop.forEach((p, i) => {
        const q = to(p);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      });
      ctx.closePath();
    }
    ctx.fillStyle = fade(ink, 0.09);
    ctx.fill('evenodd');
    ctx.setLineDash([2, 5]);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = fade(ink, 0.75);
    ctx.stroke();
  }
  ctx.restore();
}

/** Names go last and give way to everything already written on the map. */
export function drawWildNames(
  ctx: CanvasRenderingContext2D, areas: WildArea[], look: MapStyle,
  to: (p: Vec2) => { x: number; y: number; scale: number }, taken: Box[], close: boolean
) {
  const size = (close ? 13 : 11.5) * look.labelScale;
  ctx.save();
  ctx.font = `italic 500 ${size.toFixed(1)}px ${look.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const { region, shape } of [...areas].sort((a, b) => b.shape.systemCount - a.shape.systemCount)) {
    const at = shape.labelPlacement;
    if (!at) continue;
    const q = to(at);
    const name = region.name.replace(/^The /, '');
    const text = look.uppercase ? name.toUpperCase() : name;
    const half = ctx.measureText(text).width / 2;
    const icon = 15;
    const fits = (withName: boolean): Box => {
      const w = withName ? Math.max(half, icon / 2) : icon / 2;
      return { x0: q.x - w - 3, x1: q.x + w + 3, y0: q.y - icon - 2, y1: q.y + (withName ? size + 3 : 2) };
    };
    const free = (b: Box) => taken.every((t) => b.x1 <= t.x0 || t.x1 <= b.x0 || b.y1 <= t.y0 || t.y1 <= b.y0);
    const roomy = at.innerWidth * q.scale > half * 0.9 || close;
    const named = roomy && free(fits(true));
    if (!named && !free(fits(false))) continue;
    taken.push(fits(named));
    const ink = inkOf(region.kind, look);
    ctx.save();
    ctx.translate(q.x - icon / 2, q.y - icon);
    ctx.scale(icon / 24, icon / 24);
    ctx.lineCap = 'round';
    const path = new Path2D(ICONS[region.kind]);
    ctx.strokeStyle = fade(look.labelHalo, 0.85);
    ctx.lineWidth = 6;
    ctx.stroke(path);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.stroke(path);
    ctx.restore();
    if (!named) continue;
    ctx.lineWidth = 3;
    ctx.strokeStyle = fade(look.labelHalo, 0.9);
    ctx.strokeText(text, q.x, q.y + size * 0.65);
    ctx.fillStyle = ink;
    ctx.fillText(text, q.x, q.y + size * 0.65);
  }
  ctx.restore();
}

export function wildSVG(areas: WildArea[], look: MapStyle, withNames: boolean, escapeXml: (s: string) => string, u = 1): string {
  const parts = areas.map(({ region, shape }) => {
    const ink = inkOf(region.kind, look);
    const d = shape.loops.filter((l) => l.length >= 3).map((l) => `M ${l.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} Z`).join(' ');
    const at = shape.labelPlacement;
    const label = !withNames || !at ? '' :
      `<path transform="translate(${(at.x - 18 * u).toFixed(1)} ${(at.y - 36 * u).toFixed(1)}) scale(${1.5 * u})" d="${ICONS[region.kind]}" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` +
      `<text x="${at.x.toFixed(1)}" y="${(at.y + 22 * u).toFixed(1)}" text-anchor="middle" font-size="${24 * u}" font-style="italic" font-weight="500" fill="${ink}" stroke="${look.labelHalo}" stroke-width="${5 * u}" paint-order="stroke">${escapeXml(region.name.replace(/^The /, ''))}</text>`;
    return `  <path d="${d}" fill="${ink}" fill-opacity="0.09" fill-rule="evenodd" stroke="${ink}" stroke-opacity="0.75" stroke-width="2.4" stroke-dasharray="4 10" stroke-linecap="round" />${label}`;
  });
  return `<g id="wild-space">\n${parts.join('\n')}\n</g>`;
}
