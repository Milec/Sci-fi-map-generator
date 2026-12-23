import { LANE_TIERS } from '../sim/roads';
import type { GalaxyData, LaneTier, LayerVisibility, Vec2 } from '../types/galaxy';
import { fade, isLight, type MapStyle } from './mapStyle';
import { BANDS, columnName, curve, gridOf, REALM, type RegionMap } from './regions';

type Project = (p: Vec2) => Vec2;

/** Line width and opacity of each lane class on the atlas */
export const LANE_LOOK: Record<LaneTier, { width: number; alpha: number }> = {
  1: { width: 0.5, alpha: 0.13 },
  2: { width: 0.9, alpha: 0.5 },
  3: { width: 1.4, alpha: 0.8 },
  4: { width: 2.6, alpha: 1 },
};
const NARROW = '"Oswald", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", sans-serif';
export const boxFont = (look: MapStyle) => (look.sky ? NARROW : look.font);

function trace(ctx: CanvasRenderingContext2D, loops: Vec2[][], to: Project) {
  ctx.beginPath();
  for (const loop of loops) {
    loop.forEach((p, i) => {
      const q = to(p);
      if (i) ctx.lineTo(q.x, q.y);
      else ctx.moveTo(q.x, q.y);
    });
    ctx.closePath();
  }
}

/** Regions, grid, and lanes: everything that lies beneath the stars. */
export function drawRegionBase(ctx: CanvasRenderingContext2D, g: GalaxyData, map: RegionMap, layers: LayerVisibility, look: MapStyle, to: Project, zoom: number) {
  const ink = isLight(look) ? look.ink : '#ffffff';
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (layers.empires) {
    for (const { band, loops } of map.bands) {
      trace(ctx, loops, to);
      ctx.fillStyle = fade(BANDS[band].fill, band === 0 ? 0.88 : Math.min(0.95, 0.64 * (look.sky ? 1 : 1.15)));
      ctx.fill('evenodd');
      ctx.strokeStyle = fade(BANDS[band].line, 0.85);
      ctx.lineWidth = 1.5 * look.border;
      ctx.stroke();
    }
    for (const r of map.realms) {
      trace(ctx, r.loops, to);
      ctx.fillStyle = fade(REALM.fill, 0.72);
      ctx.fill('evenodd');
      ctx.strokeStyle = fade(REALM.line, 0.95);
      ctx.lineWidth = 1.6 * look.border;
      ctx.stroke();
    }
  }

  const { step, half } = gridOf(g);
  const end = half * step;
  ctx.strokeStyle = fade(ink, 0.13);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -half; i <= half; i++) {
    for (const [a, b] of [[{ x: i * step, y: -end }, { x: i * step, y: end }], [{ x: -end, y: i * step }, { x: end, y: i * step }]]) {
      const [p, q] = [to(a), to(b)];
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
  }
  ctx.stroke();

  if (layers.hyperlanes) {
    const line = (points: Vec2[], tier: LaneTier, boost = 1) => {
      const { width, alpha } = LANE_LOOK[tier];
      const steps = points.map(to);
      ctx.beginPath();
      ctx.moveTo(steps[0].x, steps[0].y);
      for (const [a, b, c] of curve(steps)) ctx.bezierCurveTo(a.x, a.y, b.x, b.y, c.x, c.y);
      ctx.strokeStyle = fade(ink, tier === 1 ? Math.min(0.4, alpha * zoom) : alpha);
      ctx.lineWidth = width * boost * Math.min(1.7, Math.max(0.8, zoom * 0.35 + 0.65));
      ctx.stroke();
    };
    for (const r of map.roads) line(r.points, r.tier, r.tier === 4 ? 0.75 : 1);
    for (const r of map.routes) for (const p of r.paths) line(p, 4, r.number ? 1.15 : 0.85);
  }
  ctx.restore();
}

interface Box { x0: number; y0: number; x1: number; y1: number }
const clash = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Stars, their names, and the printed furniture of the atlas. */
export function drawRegionTop(
  ctx: CanvasRenderingContext2D,
  g: GalaxyData,
  map: RegionMap,
  layers: LayerVisibility,
  look: MapStyle,
  to: Project,
  view: { w: number; h: number; zoom: number; flat: boolean; topInset: number; selectedId: string | null; hoveredId: string | null }
) {
  const { w, h, zoom } = view;
  const light = isLight(look);
  const ink = light ? look.ink : '#ffffff';
  const small = w < 640;
  const taken: Box[] = [];
  ctx.save();
  ctx.textBaseline = 'middle';

  const furniture: (() => void)[] = [];
  const plate = (text: string, at: Vec2, size: number) => {
    ctx.font = `600 ${size}px ${boxFont(look)}`;
    const width = ctx.measureText(text.toUpperCase()).width + size * 1.1;
    const box = { x0: at.x - width / 2, y0: at.y - size * 0.9, x1: at.x + width / 2, y1: at.y + size * 0.9 };
    if (box.x1 < 0 || box.x0 > w || taken.some((t) => clash(t, box))) return;
    taken.push(box);
    furniture.push(() => {
      ctx.font = `600 ${size}px ${boxFont(look)}`;
      ctx.fillStyle = '#121417';
      ctx.strokeStyle = '#f4f4f5';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(text.toUpperCase(), at.x, at.y + size * 0.06);
    });
  };

  const top = map.routes.filter((r) => r.number !== null);
  if (layers.regionLabels) {
    // Key to the numbered routes and the lane classes
    const row = small ? 14 : 18;
    const size = small ? 9.5 : 12;
    ctx.font = `600 ${size}px ${boxFont(look)}`;
    const title = 'MAIN TRADE ROUTES';
    const classes = [4, 3, 2, 1] as LaneTier[];
    const width = Math.max(ctx.measureText(title).width + 20, ...top.map((r) => ctx.measureText(r.name).width + row + 24), 118);
    const rows = top.length + classes.length;
    const height = row * 1.35 + rows * row + 14;
    const [x, y] = [small ? 8 : 12, h - height - (small ? 66 : 12)];
    taken.push({ x0: x, y0: y, x1: x + width, y1: y + height });
    furniture.push(() => {
      ctx.fillStyle = 'rgba(14, 16, 19, 0.92)';
      ctx.strokeStyle = '#f4f4f5';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f4f4f5';
      ctx.fillRect(x, y, width, row * 1.35);
      ctx.fillStyle = '#121417';
      ctx.textAlign = 'left';
      ctx.font = `700 ${size}px ${boxFont(look)}`;
      ctx.fillText(title, x + 9, y + row * 0.7);
      let cy = y + row * 1.35 + 5 + row / 2;
      ctx.font = `500 ${size}px ${boxFont(look)}`;
      for (const r of top) {
        badge({ x: x + 9 + row * 0.38, y: cy }, r.number!, row * 0.38);
        ctx.font = `500 ${size}px ${boxFont(look)}`;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(r.name, x + row + 14, cy + 0.5);
        cy += row;
      }
      cy += 2;
      for (const t of classes) {
        ctx.strokeStyle = fade('#ffffff', Math.max(0.35, LANE_LOOK[t].alpha));
        ctx.lineWidth = LANE_LOOK[t].width;
        ctx.beginPath();
        ctx.moveTo(x + 9, cy);
        ctx.lineTo(x + 9 + row * 1.2, cy);
        ctx.stroke();
        ctx.fillStyle = '#d4d4d8';
        ctx.fillText(LANE_TIERS[t].plural, x + row * 1.2 + 18, cy + 0.5);
        cy += row;
      }
    });
    const { ly } = gridOf(g);
    if (!small) {
      const text = `1 SQUARE EQUALS ${ly.toLocaleString('en-US')} LIGHT-YEARS`;
      ctx.font = `600 13px ${boxFont(look)}`;
      const tw = ctx.measureText(text).width + 20;
      taken.push({ x0: w - tw - 12, y0: h - 38, x1: w - 12, y1: h - 12 });
      furniture.push(() => {
        ctx.fillStyle = 'rgba(14, 16, 19, 0.92)';
        ctx.fillRect(w - tw - 12, h - 38, tw, 26);
        ctx.fillStyle = '#ffffff';
        ctx.font = `600 13px ${boxFont(look)}`;
        ctx.textAlign = 'center';
        ctx.fillText(text, w - 12 - tw / 2, h - 24.5);
      });
    }
    // Region names step aside for nothing but the key
    for (const l of map.labels) plate(l.text, to(l), small ? 8.5 : 12.5);
    for (const r of map.realms) plate(r.name, to(r.at), small ? 8 : 11.5);
  }

  const badge = (at: Vec2, n: number, r: number) => {
    ctx.beginPath();
    ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#121417';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `700 ${r * 1.3}px ${boxFont(look)}`;
    ctx.fillText(String(n), at.x, at.y + r * 0.08);
  };
  if (layers.hyperlanes) {
    for (const r of top) {
      const at = to(r.badge);
      const box = { x0: at.x - 10, y0: at.y - 10, x1: at.x + 10, y1: at.y + 10 };
      if (taken.some((t) => clash(t, box))) continue;
      taken.push(box);
      furniture.push(() => badge(at, r.number!, small ? 6.5 : 8.5));
    }
  }

  if (layers.stars) {
    // Busy worlds are drawn last, over their quieter neighbours
    const shown = map.worlds.map((x) => ({ ...x, p: to(x.sys) })).filter(({ p }) => p.x > -20 && p.y > -20 && p.x < w + 20 && p.y < h + 20);
    const size = (x: { weight: number }) => Math.max(1.1, Math.min(5.6, 0.7 + x.weight * 0.13)) * Math.min(1.8, Math.max(small ? 0.6 : 0.8, zoom * 0.4 + 0.6));
    for (const x of [...shown].reverse()) {
      const band = map.bandOf.get(x.sys.id);
      const color = map.realmOf.has(x.sys.id) ? REALM.dot : band === undefined ? '#f8fafc' : BANDS[band].dot;
      const chosen = x.sys.id === view.selectedId || x.sys.id === view.hoveredId;
      const r = size(x);
      ctx.beginPath();
      ctx.arc(x.p.x, x.p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(10, 12, 24, 0.55)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      if (chosen) {
        ctx.beginPath();
        ctx.arc(x.p.x, x.p.y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    if (layers.starLabels) {
      const limit = Math.round(((w * h) / (small ? 5200 : 6500)) * Math.min(2, Math.max(0.7, zoom)));
      const font = Math.min(14, (small ? 8 : 10) + zoom * 1.2) * look.labelScale;
      let named = 0;
      ctx.lineJoin = 'round';
      const first = shown.filter((x) => x.sys.id === view.selectedId || x.sys.id === view.hoveredId);
      for (const x of [...first, ...shown.filter((s) => !first.includes(s))]) {
        if (named >= limit) break;
        const big = x.weight > 17;
        ctx.font = `${big ? 700 : 500} ${big ? font * 1.12 : font}px ${look.font}`;
        const text = look.uppercase || big ? x.sys.name.toUpperCase() : x.sys.name;
        const tw = ctx.measureText(text).width;
        const gap = size(x) + 3;
        const half = font * 0.62;
        const spots: [number, number, Box][] = [
          [x.p.x + gap, x.p.y, { x0: x.p.x + gap, x1: x.p.x + gap + tw, y0: x.p.y - half, y1: x.p.y + half }],
          [x.p.x - gap - tw, x.p.y, { x0: x.p.x - gap - tw, x1: x.p.x - gap, y0: x.p.y - half, y1: x.p.y + half }],
          [x.p.x - tw / 2, x.p.y - gap - half, { x0: x.p.x - tw / 2, x1: x.p.x + tw / 2, y0: x.p.y - gap - half * 2, y1: x.p.y - gap }],
          [x.p.x - tw / 2, x.p.y + gap + half, { x0: x.p.x - tw / 2, x1: x.p.x + tw / 2, y0: x.p.y + gap, y1: x.p.y + gap + half * 2 }],
        ];
        const spot = spots.find(([, , b]) => b.x0 > 0 && b.x1 < w && !taken.some((t) => clash(t, b)));
        if (!spot) continue;
        taken.push(spot[2]);
        named++;
        ctx.textAlign = 'left';
        ctx.strokeStyle = fade(light ? look.labelHalo : '#0b1020', 0.75);
        ctx.lineWidth = 2.6;
        ctx.strokeText(text, spot[0], spot[1]);
        ctx.fillStyle = light ? look.labelColor : '#ffffff';
        ctx.fillText(text, spot[0], spot[1]);
      }
    }
  }
  for (const draw of furniture) draw();

  // Letters and numbers stay at the edge of the view while the map moves beneath them
  if (view.flat && layers.regionLabels) {
    const { step, half } = gridOf(g);
    const size = small ? 11 : 17;
    ctx.font = `700 ${size}px ${boxFont(look)}`;
    ctx.fillStyle = fade(ink, 0.5);
    ctx.textAlign = 'center';
    const [a, b] = [to({ x: -half * step, y: -half * step }), to({ x: half * step, y: half * step })];
    const [ty, by] = [Math.max(size + view.topInset, a.y + size * 0.8), Math.min(h - (small ? 60 : size * 0.8), b.y - size * 0.8)];
    const rx = Math.min(w - size * 0.8, b.x - size * 0.8);
    for (let i = 0; i < half * 2; i++) {
      const c = to({ x: (i - half + 0.5) * step, y: (i - half + 0.5) * step });
      const inBoxes = (x: number, y: number) => taken.some((t) => clash(t, { x0: x - 8, x1: x + 8, y0: y - 8, y1: y + 8 }));
      if (c.x > 0 && c.x < rx - size) for (const y of [ty, by]) if (!inBoxes(c.x, y)) ctx.fillText(columnName(i), c.x, y);
      if (c.y > ty + size && c.y < by - size && !inBoxes(rx, c.y)) ctx.fillText(String(i + 1), rx, c.y);
    }
  }
  ctx.restore();
}
