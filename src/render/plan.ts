import type { Empire, Species } from '../types/galaxy';

/** Close-up drawings of places and ships: what they share, whatever they show. */

export type Point = [number, number];

/** A numbered place on a plan */
export interface Spot {
  id: string;
  name: string;
  /** What it is, in a few words */
  note: string;
  x: number;
  y: number;
  /** Shown in a brighter pin */
  main?: boolean;
}

export interface Plan {
  title: string;
  subtitle: string;
  width: number;
  height: number;
  /** Shapes only: numbers and colors, never text that a person typed */
  art: string;
  spots: Spot[];
  facts: [label: string, value: string][];
}

/** Colors come from map files, which anyone can write, so only plain hex colors get into a drawing. */
export const hex = (c: string | undefined, fallback = '#94a3b8') => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback);

export function mix(a: string, b: string, t: number): string {
  const part = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(part(a, i) * (1 - t) + part(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
}

const n1 = (v: number) => Math.round(v * 10) / 10;
export const path = (pts: Point[]) => (pts.length ? `M${pts.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}Z` : '');
export const line = (pts: Point[]) => `M${pts.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}`;
export const shape = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
export const circle = (x: number, y: number, r: number, fill: string, extra = '') =>
  `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;

/** A closed curve through points, as one path. */
export function smoothPath(pts: Point[]): string {
  if (pts.length < 3) return path(pts);
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[pts.length - 1], pts[0]);
  return `M${n1(start[0])} ${n1(start[1])}${pts
    .map((p, i) => {
      const m = mid(p, pts[(i + 1) % pts.length]);
      return `Q${n1(p[0])} ${n1(p[1])} ${n1(m[0])} ${n1(m[1])}`;
    })
    .join('')}Z`;
}

export const area = (p: Point[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x, y] = p[i], [u, v] = p[(i + 1) % p.length];
    a += x * v - u * y;
  }
  return a / 2;
};

export function centroid(p: Point[]): Point {
  let x = 0, y = 0, w = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    const k = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * k;
    y += (a[1] + b[1]) * k;
    w += k;
  }
  return Math.abs(w) < 1e-6 ? p[0] ?? [0, 0] : [x / (3 * w), y / (3 * w)];
}

/** The part of a convex polygon on the side of a line that its normal points away from. */
export function clip(p: Point[], at: Point, normal: Point): Point[] {
  const side = (q: Point) => (q[0] - at[0]) * normal[0] + (q[1] - at[1]) * normal[1];
  const out: Point[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    const [s, t] = [side(a), side(b)];
    if (s <= 0) out.push(a);
    if ((s < 0 && t > 0) || (s > 0 && t < 0)) {
      const k = s / (s - t);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
}

/** A convex polygon with every side moved inward. */
export function inset(p: Point[], by: number): Point[] {
  const turn = area(p) > 0 ? 1 : -1;
  let out = p;
  for (let i = 0; i < p.length && out.length > 2; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 1e-6) continue;
    const nx = ((b[1] - a[1]) / d) * turn, ny = (-(b[0] - a[0]) / d) * turn;
    out = clip(out, [a[0] - nx * by, a[1] - ny * by], [nx, ny]);
  }
  return out.length > 2 ? out : [];
}

/** How a people build, which shows in their cities, stations, and ships alike. */
export type BuildStyle = 'grown' | 'machined' | 'carved' | 'winged' | 'plated' | 'built';

export function buildStyle(species: Pick<Species, 'archetype'> | null | undefined, empire?: Pick<Empire, 'authority'> | null): BuildStyle {
  switch (species?.archetype) {
    case 'Machine': return 'machined';
    case 'Insectoid': case 'Fungoid': case 'Molluscoid': return 'grown';
    case 'Lithoid': return 'carved';
    case 'Avian': return 'winged';
    case 'Reptilian': return 'plated';
    default: return empire?.authority === 'Gestalt' ? 'machined' : 'built';
  }
}

export const STYLE_NOTES: Record<BuildStyle, string> = {
  grown: 'Bio-engineered composite shells with curved load-bearing ribs',
  machined: 'Modular prefabricated blocks built to strict industrial tolerances',
  carved: 'Faceted stone-composite slabs cut into monolithic structural blocks',
  winged: 'Lightweight truss framing with swept aerodynamic fairings',
  plated: 'Overlapping heavy armor bulkheads with reinforced structural ridges',
  built: 'Standardized steel-alloy frames beneath welded hull plating',
};

/** Picks names without repeating any. */
export function namer() {
  const used = new Set<string>();
  return (make: () => string): string => {
    let name = make();
    for (let i = 0; i < 12 && used.has(name); i++) name = make();
    used.add(name);
    return name;
  };
}

const escape = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The whole plan as one picture, with its numbers and, below, the names that go with them. */
export function planSVG(plan: Plan): string {
  const columns = 2;
  const rows = Math.ceil(plan.spots.length / columns);
  const key = plan.spots.length ? rows * 24 + 30 : 0;
  const height = plan.height + 70 + key;
  const font = `font-family="'Exo 2', 'Segoe UI', sans-serif"`;
  const pins = plan.spots
    .map((s, i) => `${circle(s.x, s.y, 13, s.main ? '#fbbf24' : '#e8f0ff', 'stroke="#060913" stroke-width="2"')}<text x="${s.x}" y="${s.y + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="#060913">${i + 1}</text>`)
    .join('');
  const list = plan.spots
    .map((s, i) => {
      const x = 24 + (i % columns) * (plan.width / columns), y = plan.height + 84 + Math.floor(i / columns) * 24;
      return `<text x="${x}" y="${y}" font-size="14" fill="#dbe6fb"><tspan font-weight="700" fill="#fbbf24">${i + 1}</tspan> ${escape(s.name)}</text>`;
    })
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${plan.width} ${height}" width="${plan.width}" height="${height}" ${font}>` +
    `<rect width="100%" height="100%" fill="#0b101e"/><text x="24" y="34" font-size="24" font-weight="700" fill="#fff">${escape(plan.title)}</text>` +
    `<text x="24" y="54" font-size="13" fill="#a9b8d8">${escape(plan.subtitle)}</text>` +
    `<svg y="62" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}">${plan.art}${pins}</svg>${list}</svg>`
  );
}
