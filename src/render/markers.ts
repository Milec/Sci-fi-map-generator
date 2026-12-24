import type { MapMarker, MarkerIcon } from '../types/galaxy';
import { fade, type MapStyle } from './mapStyle';

/** Line drawings on a 24 by 24 grid, used by the canvas, the SVG export, and the panels alike. */
export const MARKER_ICONS: Record<MarkerIcon, { label: string; path: string; color: string }> = {
  flag: { label: 'Flag', path: 'M6 21V4 M6 4h12l-3 4 3 4H6', color: '#38bdf8' },
  ruins: { label: 'Ruins', path: 'M4 20h16 M6 20V9 M10 20V6 M14 20v-7 M18 20V8 M5 6h6 M16 5l3 3', color: '#d6b37a' },
  anomaly: { label: 'Anomaly', path: 'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z', color: '#c084fc' },
  danger: { label: 'Danger', path: 'M12 4L3 20h18z M12 10v5 M12 17.4v.2', color: '#f87171' },
  treasure: { label: 'Treasure', path: 'M7 4h10l4 6-9 11L3 10z M3 10h18 M9 10l3 10 3-10', color: '#facc15' },
  station: { label: 'Station', path: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 3v5 M12 16v5 M3 12h5 M16 12h5', color: '#94a3b8' },
  party: { label: 'The party', path: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21c0-5 3.5-7 8-7s8 2 8 7', color: '#34d399' },
  quest: { label: 'Quest', path: 'M8.5 8.5a3.5 3.5 0 1 1 5.6 2.8C12.7 12.3 12 13 12 15 M12 18.5v.3', color: '#fb923c' },
};

const PIN_R = 11;

/** Draws a pin with its point at (x, y) and returns the centre of its head. */
export function drawMarker(
  ctx: CanvasRenderingContext2D, m: MapMarker, x: number, y: number, look: MapStyle, selected: boolean, withName: boolean
): { sx: number; sy: number; r: number } {
  const cy = y - PIN_R - 8;
  ctx.save();
  ctx.fillStyle = fade(look.labelHalo, 0.92);
  ctx.strokeStyle = selected ? look.labelColor : m.color;
  ctx.lineWidth = selected ? 2.6 : 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, cy, PIN_R, Math.PI * 0.75, Math.PI * 0.25);
  ctx.closePath();
  if (m.secret) ctx.setLineDash([3, 2.5]);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.translate(x - 7, cy - 7);
  ctx.scale(14 / 24, 14 / 24);
  ctx.strokeStyle = m.color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(MARKER_ICONS[m.icon].path));
  ctx.restore();
  if (withName && m.name) {
    ctx.save();
    ctx.font = `600 ${(11.5 * look.labelScale).toFixed(1)}px ${look.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = fade(look.labelHalo, 0.9);
    ctx.strokeText(m.name, x + PIN_R + 5, cy);
    ctx.fillStyle = look.labelColor;
    ctx.fillText(m.name, x + PIN_R + 5, cy);
    ctx.restore();
  }
  return { sx: x, sy: cy, r: PIN_R };
}

export function markerSVG(m: MapMarker, look: MapStyle, escapeXml: (s: string) => string, size = 1): string {
  const k = 2.6 * size;
  const cy = -(PIN_R + 8);
  const a = PIN_R * Math.SQRT1_2;
  return (
    `<g transform="translate(${m.x.toFixed(1)} ${m.y.toFixed(1)}) scale(${k})">` +
    `<path d="M 0 0 L ${-a} ${cy + a} A ${PIN_R} ${PIN_R} 0 1 1 ${a} ${cy + a} Z" fill="${look.labelHalo}" stroke="${m.color}" stroke-width="1.8" />` +
    `<g transform="translate(-7 ${cy - 7}) scale(${14 / 24})"><path d="${MARKER_ICONS[m.icon].path}" fill="none" stroke="${m.color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></g>` +
    `<text x="${PIN_R + 5}" y="${cy + 4}" font-size="11.5" font-weight="600" fill="${look.labelColor}" stroke="${look.labelHalo}" stroke-width="3" paint-order="stroke">${escapeXml(m.name)}</text></g>`
  );
}
