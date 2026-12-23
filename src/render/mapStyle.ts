import type { MapStyleId, MapStyleSettings } from '../types/galaxy';

export interface MapStyle {
  /** Skybox, glowing core, gas and dust. Off for styles that imitate a drawn chart */
  sky: boolean;
  /** Page colour at the centre and at the edges */
  background: string;
  backgroundEdge: string;
  texture: 'none' | 'grid' | 'paper' | 'scanlines';
  /** Ink for lanes, grid lines, and region boundaries, as #rrggbb */
  ink: string;
  laneOpacity: number;
  /** Strength of territory fills and borders relative to the standard style */
  fill: number;
  border: number;
  borderDash: number[];
  font: string;
  labelColor: string;
  labelHalo: string;
  labelScale: number;
  uppercase: boolean;
  capitalColor: string;
  emblems: boolean;
  /** One colour for every star, or null for natural star colours */
  starColor: string | null;
}

const SANS = '"Exo 2", system-ui, sans-serif';
export const FONTS: { label: string; stack: string }[] = [
  { label: 'Exo 2', stack: SANS },
  { label: 'Georgia', stack: 'Georgia, "Times New Roman", serif' },
  { label: 'Palatino', stack: '"Palatino Linotype", Palatino, "Book Antiqua", serif' },
  { label: 'Courier', stack: '"Courier New", Courier, monospace' },
  { label: 'JetBrains Mono', stack: '"JetBrains Mono", ui-monospace, monospace' },
  { label: 'Inter', stack: 'Inter, system-ui, sans-serif' },
  { label: 'Trebuchet', stack: '"Trebuchet MS", "Lucida Sans", sans-serif' },
];

export const DEEP_SPACE: MapStyle = {
  sky: true,
  background: '#090e20',
  backgroundEdge: '#02040a',
  texture: 'none',
  ink: '#82b0f5',
  laneOpacity: 1,
  fill: 1,
  border: 1,
  borderDash: [],
  font: SANS,
  labelColor: '#f2f6ff',
  labelHalo: '#03060f',
  labelScale: 1,
  uppercase: false,
  capitalColor: '#fef08a',
  emblems: true,
  starColor: null,
};

export const MAP_STYLES: Record<MapStyleId, { label: string; style: MapStyle }> = {
  'deep-space': { label: 'Deep space', style: DEEP_SPACE },
  naval: {
    label: 'Naval chart',
    style: {
      ...DEEP_SPACE,
      sky: false,
      background: '#0d2a40',
      backgroundEdge: '#081c2c',
      texture: 'grid',
      ink: '#8fc3dd',
      laneOpacity: 1.8,
      fill: 0.9,
      borderDash: [9, 4],
      font: FONTS[4].stack,
      labelColor: '#e4f3fa',
      labelHalo: '#081c2c',
      labelScale: 0.85,
      uppercase: true,
      capitalColor: '#ffd98a',
      emblems: false,
      starColor: '#e4f3fa',
    },
  },
  parchment: {
    label: 'Old parchment',
    style: {
      ...DEEP_SPACE,
      sky: false,
      background: '#eedfb9',
      backgroundEdge: '#cfb27a',
      texture: 'paper',
      ink: '#6b4a24',
      laneOpacity: 2.6,
      fill: 1.9,
      border: 1.15,
      font: FONTS[2].stack,
      labelColor: '#3a2410',
      labelHalo: '#f1e4c3',
      labelScale: 1.08,
      capitalColor: '#7a1f12',
      emblems: true,
      starColor: '#4a2e12',
    },
  },
  hologram: {
    label: 'Hologram',
    style: {
      ...DEEP_SPACE,
      sky: false,
      background: '#04201f',
      backgroundEdge: '#010a0b',
      texture: 'scanlines',
      ink: '#3ff5e0',
      laneOpacity: 1.9,
      fill: 0.55,
      border: 1.25,
      font: FONTS[4].stack,
      labelColor: '#b6fff6',
      labelHalo: '#02100f',
      labelScale: 0.9,
      uppercase: true,
      capitalColor: '#ffffff',
      emblems: true,
      starColor: '#8afff1',
    },
  },
  print: {
    label: 'Clean print',
    style: {
      ...DEEP_SPACE,
      sky: false,
      background: '#ffffff',
      backgroundEdge: '#ffffff',
      ink: '#475569',
      laneOpacity: 2.2,
      fill: 1.5,
      border: 1.1,
      font: SANS,
      labelColor: '#0f172a',
      labelHalo: '#ffffff',
      capitalColor: '#991b1b',
      emblems: true,
      starColor: '#1e293b',
    },
  },
};

export function resolveStyle(settings?: MapStyleSettings): MapStyle {
  const base = MAP_STYLES[settings?.preset ?? 'deep-space']?.style ?? DEEP_SPACE;
  // Settings can come from a file made elsewhere, so anything that is not a plain color is ignored
  const custom = Object.entries(settings?.custom ?? {}).filter(([key, value]) =>
    ['background', 'backgroundEdge', 'ink', 'labelColor', 'labelHalo'].includes(key) ? /^#[0-9a-f]{6}$/i.test(String(value)) : true
  );
  return { ...base, ...Object.fromEntries(custom) };
}

export function isLight(style: MapStyle): boolean {
  const n = parseInt(style.background.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140;
}

/** `#rrggbb` with an opacity from 0 to 1. */
export function fade(hex: string, opacity: number): string {
  const a = Math.round(Math.max(0, Math.min(1, opacity)) * 255);
  return `${hex}${a.toString(16).padStart(2, '0')}`;
}

/** Grid lines, paper fibres or scan lines over a plain page. */
export function drawTexture(ctx: CanvasRenderingContext2D, style: MapStyle, w: number, h: number) {
  ctx.save();
  if (style.texture === 'grid') {
    const step = 64;
    for (let i = 0; i * step < Math.max(w, h); i++) {
      ctx.strokeStyle = fade(style.ink, i % 4 === 0 ? 0.2 : 0.08);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(i * step + 0.5, 0);
      ctx.lineTo(i * step + 0.5, h);
      ctx.moveTo(0, i * step + 0.5);
      ctx.lineTo(w, i * step + 0.5);
      ctx.stroke();
    }
  } else if (style.texture === 'scanlines') {
    ctx.fillStyle = fade(style.ink, 0.035);
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  } else if (style.texture === 'paper') {
    let s = 71;
    const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 420; i++) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.strokeStyle = fade(style.ink, 0.03 + rand() * 0.07);
      ctx.lineWidth = 0.5 + rand();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 26, y + (rand() - 0.5) * 10);
      ctx.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const r = 60 + rand() * 170;
      const x = rand() * w;
      const y = rand() * h;
      const stain = ctx.createRadialGradient(x, y, r * 0.5, x, y, r);
      stain.addColorStop(0, fade(style.ink, 0.05));
      stain.addColorStop(1, fade(style.ink, 0));
      ctx.fillStyle = stain;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  ctx.restore();
}
