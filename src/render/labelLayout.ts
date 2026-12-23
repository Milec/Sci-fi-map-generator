/**
 * Sizes and places nation labels so that they rank by territory, stay legible, and never overlap.
 */

export interface LabelInput {
  id: string;
  name: string;
  /** Star systems the nation or bloc is present in; the only thing that sets its label size */
  systemCount: number;
  /** Territory centre and its clear radius and width, in output units (pixels or SVG units) */
  x: number;
  y: number;
  radius: number;
  width: number;
  /** Placed before all others, e.g. the current selection */
  pinned?: boolean;
}

export interface LabelLayoutOptions {
  /** Font size for a nation holding `unitSystems` systems; others scale with the square root */
  unitFont: number;
  unitSystems: number;
  minFont: number;
  maxFont: number;
  /** Width of `text` set at 1 unit font size */
  measure: (text: string) => number;
  /** Space that labels must avoid, such as the galactic core */
  obstacles?: Box[];
  /** Horizontal extent of the view. Labels of nations inside it are shifted to stay fully visible */
  viewWidth?: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PlacedLabel {
  id: string;
  lines: string[];
  fontSize: number;
  lineHeight: number;
  /** Centre line of the text */
  x: number;
  /** Vertical middle of the first line */
  firstLineY: number;
  emblemSize: number;
  /** Vertical centre of the emblem; null when only the text fits */
  emblemY: number | null;
  /** Territory centre to connect to when the label had to move outside it */
  leader: { x: number; y: number } | null;
  box: Box;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Territory area grows with system count, so label height follows its square root. The upper
 * limit falls with rank too, so labels stay ordered when zoomed in far enough to reach it.
 */
function labelFontSize(systemCount: number, largest: number, o: LabelLayoutOptions): number {
  const raw = o.unitFont * Math.sqrt(Math.max(1, systemCount) / Math.max(1, o.unitSystems));
  const cap = o.maxFont * Math.pow(Math.max(1, systemCount) / Math.max(1, largest), 0.25);
  return Math.max(o.minFont, Math.min(cap, raw));
}

/** The two-line split with the shortest longest line. */
function splitName(name: string, measure: (t: string) => number): string[] {
  const words = name.split(/\s+/);
  let best = [name];
  let bestW = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const w = Math.max(...lines.map(measure));
    if (w < bestW) {
      bestW = w;
      best = lines;
    }
  }
  return best;
}

const DIRECTIONS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6 + Math.PI / 2;
  return { dx: Math.cos(a), dy: Math.sin(a) };
});

export function layoutLabels(inputs: LabelInput[], o: LabelLayoutOptions): PlacedLabel[] {
  const taken: Box[] = [...(o.obstacles ?? [])];
  const placed: PlacedLabel[] = [];
  const order = [...inputs].sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.systemCount - a.systemCount
  );

  const largest = Math.max(1, ...inputs.map((l) => l.systemCount));

  for (const label of order) {
    const fontSize = labelFontSize(label.systemCount, largest, o);
    const lineHeight = fontSize * 1.16;
    const pad = fontSize * 0.2;
    const split = splitName(label.name, o.measure);
    const fitsOneLine = o.measure(label.name) * fontSize <= label.width * 0.9;
    const layouts = fitsOneLine ? [[label.name], split] : [split, [label.name]];

    const attempt = (
      lines: string[],
      withEmblem: boolean,
      cx: number,
      cy: number,
      leader: boolean
    ): PlacedLabel | null => {
      const emblemSize = withEmblem ? fontSize * 2.1 : 0;
      const gap = withEmblem ? fontSize * 0.3 : 0;
      const w = Math.max(...lines.map(o.measure)) * fontSize;
      const h = emblemSize + gap + lines.length * lineHeight;
      if (o.viewWidth && label.x >= 0 && label.x <= o.viewWidth && w + pad * 2 <= o.viewWidth) {
        cx = Math.max(w / 2 + pad, Math.min(o.viewWidth - w / 2 - pad, cx));
      }
      const box = {
        x0: cx - w / 2 - pad,
        x1: cx + w / 2 + pad,
        y0: cy - h / 2 - pad,
        y1: cy + h / 2 + pad,
      };
      if (taken.some((t) => overlaps(t, box))) return null;
      return {
        id: label.id,
        lines,
        fontSize,
        lineHeight,
        x: cx,
        firstLineY: cy - h / 2 + emblemSize + gap + lineHeight / 2,
        emblemSize,
        emblemY: withEmblem ? cy - h / 2 + emblemSize / 2 : null,
        leader: leader ? { x: label.x, y: label.y } : null,
        box,
      };
    };

    const search = (): PlacedLabel | null => {
      // At home first: centred, then nudged within the territory
      for (const withEmblem of [true, false]) {
        for (const lines of layouts) {
          for (const reach of [0, 0.35, 0.7]) {
            for (const d of reach === 0 ? [{ dx: 0, dy: 0 }] : DIRECTIONS) {
              const hit = attempt(
                lines,
                withEmblem,
                label.x + d.dx * reach * label.radius,
                label.y + d.dy * reach * label.radius,
                false
              );
              if (hit) return hit;
            }
          }
        }
      }
      // Otherwise in the nearest clear space, tied back with a leader line
      for (const reach of [2.5, 4, 5.5, 7.5, 10]) {
        for (const d of DIRECTIONS) {
          const hit = attempt(
            split,
            false,
            label.x + d.dx * (label.radius + reach * fontSize * 1.4),
            label.y + d.dy * (label.radius + reach * fontSize * 0.7),
            true
          );
          if (hit) return hit;
        }
      }
      return null;
    };

    const result = search();
    if (result) {
      taken.push(result.box);
      placed.push(result);
    }
  }
  return placed;
}
