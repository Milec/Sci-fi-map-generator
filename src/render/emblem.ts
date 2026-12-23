import type {
  EmblemCharge,
  EmblemFrame,
  EmblemOrnament,
  EmblemPattern,
  Empire,
  EmpireEmblem,
  Species,
} from '../types/galaxy';

function hashStr(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 96;
    const g = parseInt(clean[1] + clean[1], 16) || 165;
    const b = parseInt(clean[2] + clean[2], 16) || 250;
    return [r, g, b];
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 96,
    Number.isFinite(g) ? g : 165,
    Number.isFinite(b) ? b : 250,
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function deriveSecondaryColor(primaryHex: string, shift = 0): string {
  const [r, g, b] = hexToRgb(primaryHex);
  // Deep rich heraldic navy/obsidian tinted with the primary hue
  const mix = 0.24 + (shift % 3) * 0.06;
  return rgbToHex(r * mix + 10, g * mix + 14, b * mix + 26);
}

function deriveAccentColor(primaryHex: string, seed: number): string {
  const [r, g, b] = hexToRgb(primaryHex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const presets = ['#fef08a', '#f8fafc', '#fde68a', '#bae6fd', '#fed7aa', '#e9d5ff'];
  if (lum > 0.72) {
    return seed % 2 === 0 ? '#0f172a' : '#1e1b4b';
  }
  return presets[seed % presets.length];
}

/**
 * Deterministically generates a unique heraldic sci-fi emblem for an empire
 * based on its political ethics, government form, doctrine, species archetype, and color.
 */
export function generateNationEmblem(
  empire: Pick<Empire, 'id' | 'name' | 'color' | 'government' | 'ethics' | 'doctrine'>,
  species?: Pick<Species, 'archetype' | 'traits'> | null,
  rerollOffset = 0
): EmpireEmblem {
  const seed = hashStr(
    `${empire.id}|${empire.government}|${empire.ethics.join(',')}|${empire.doctrine ?? ''}|${
      species?.archetype ?? ''
    }|${rerollOffset}`
  );
  const pick = <T,>(arr: T[], salt: number): T => arr[(seed + salt * 2654435761) % arr.length];

  const ethics = empire.ethics;
  const gov = empire.government.toLowerCase();
  const doc = empire.doctrine ?? 'Regional Power';

  // 1. Frame shape driven by government & political ethos
  const frameCandidates: EmblemFrame[] = [];
  if (
    gov.includes('imperium') ||
    gov.includes('empire') ||
    gov.includes('dominion') ||
    gov.includes('hegemony') ||
    ethics.includes('Authoritarian')
  ) {
    frameCandidates.push('crest', 'shield', 'banner');
  }
  if (
    gov.includes('techno') ||
    gov.includes('directorate') ||
    gov.includes('syndicate') ||
    ethics.includes('Materialist') ||
    species?.archetype === 'Machine'
  ) {
    frameCandidates.push('hex', 'diamond');
  }
  if (
    gov.includes('republic') ||
    gov.includes('federation') ||
    gov.includes('concord') ||
    gov.includes('commonwealth') ||
    ethics.includes('Egalitarian') ||
    ethics.includes('Xenophile')
  ) {
    frameCandidates.push('circle', 'shield');
  }
  if (ethics.includes('Militarist') || doc === 'Galactic Conqueror') {
    frameCandidates.push('diamond', 'shield', 'banner');
  }
  if (ethics.includes('Spiritualist')) {
    frameCandidates.push('circle', 'crest');
  }
  if (frameCandidates.length === 0) {
    frameCandidates.push('shield', 'hex', 'circle', 'crest');
  }
  const frame = pick(frameCandidates, 1);

  // 2. Field pattern driven by ideology & doctrine
  const patternCandidates: EmblemPattern[] = [];
  if (ethics.includes('Spiritualist') || doc === 'Galactic Conqueror') {
    patternCandidates.push('sunburst', 'chevron');
  }
  if (ethics.includes('Materialist') || ethics.includes('Xenophile')) {
    patternCandidates.push('rings', 'diagonal');
  }
  if (ethics.includes('Militarist')) {
    patternCandidates.push('chevron', 'diagonal', 'split-v');
  }
  if (ethics.includes('Egalitarian') || ethics.includes('Pacifist')) {
    patternCandidates.push('split-h', 'quarters', 'rings');
  }
  if (ethics.includes('Authoritarian') || ethics.includes('Xenophobe')) {
    patternCandidates.push('split-v', 'quarters', 'solid');
  }
  if (patternCandidates.length === 0) {
    patternCandidates.push('split-v', 'diagonal', 'quarters', 'sunburst', 'rings');
  }
  const pattern = pick(patternCandidates, 2);

  // 3. Central heraldic charge driven by ethics + species archetype
  const chargeCandidates: EmblemCharge[] = [];
  if (ethics.includes('Militarist')) chargeCandidates.push('swords', 'eagle');
  if (ethics.includes('Authoritarian')) chargeCandidates.push('crown', 'eagle');
  if (ethics.includes('Egalitarian')) chargeCandidates.push('stars', 'orbit');
  if (ethics.includes('Materialist')) chargeCandidates.push('atom', 'circuit');
  if (ethics.includes('Spiritualist')) chargeCandidates.push('halo', 'nova');
  if (ethics.includes('Xenophile')) chargeCandidates.push('orbit', 'stars');
  if (ethics.includes('Xenophobe')) chargeCandidates.push('bastion', 'swords');
  if (ethics.includes('Pacifist')) chargeCandidates.push('olive', 'orbit');

  // Species archetype flourishes
  if (species?.archetype === 'Machine' || species?.traits.includes('Cybernetic')) {
    chargeCandidates.push('circuit');
  } else if (species?.archetype === 'Avian') {
    chargeCandidates.push('eagle');
  } else if (species?.archetype === 'Lithoid' || species?.traits.includes('Psionic')) {
    chargeCandidates.push('crystal');
  }
  if (doc === 'Ascendant Power') chargeCandidates.push('nova');

  if (chargeCandidates.length === 0) {
    chargeCandidates.push('nova', 'stars', 'orbit', 'crown');
  }
  const charge = pick(chargeCandidates, 3);

  // 4. Outer ornament reflecting doctrine & political tone
  let ornament: EmblemOrnament = 'none';
  if (doc === 'Galactic Conqueror' || ethics.includes('Xenophobe')) {
    ornament = pick(['spikes', 'stars'], 4);
  } else if (ethics.includes('Spiritualist')) {
    ornament = 'halo';
  } else if (ethics.includes('Pacifist') || ethics.includes('Xenophile') || ethics.includes('Egalitarian')) {
    ornament = pick(['wreath', 'stars'], 4);
  } else if (doc === 'Ascendant Power') {
    ornament = 'stars';
  } else {
    ornament = pick(['none', 'wreath', 'stars'], 4);
  }

  return {
    frame,
    pattern,
    charge,
    secondaryColor: deriveSecondaryColor(empire.color, seed),
    accentColor: deriveAccentColor(empire.color, seed),
    ornament,
    variantSeed: rerollOffset,
  };
}

/**
 * Ensures an empire always has a valid resolved emblem (even for legacy JSON saves).
 */
export function resolveEmpireEmblem(
  empire: Pick<Empire, 'id' | 'name' | 'color' | 'government' | 'ethics' | 'doctrine' | 'emblem'>,
  species?: Pick<Species, 'archetype' | 'traits'> | null
): EmpireEmblem {
  if (empire.emblem) return empire.emblem;
  return generateNationEmblem(empire, species, 0);
}

function framePath(frame: EmblemFrame): string {
  switch (frame) {
    case 'shield':
      return 'M 50 10 L 84 20 L 82 54 C 80 73 66 85 50 92 C 34 85 20 73 18 54 L 16 20 Z';
    case 'hex':
      return 'M 50 9 L 85 29 L 85 71 L 50 91 L 15 71 L 15 29 Z';
    case 'circle':
      return 'M 50 10 A 40 40 0 1 1 49.99 10 Z';
    case 'diamond':
      return 'M 50 8 L 88 50 L 50 92 L 12 50 Z';
    case 'crest':
      return 'M 22 14 L 50 8 L 78 14 L 84 44 L 74 74 L 50 92 L 26 74 L 16 44 Z';
    case 'banner':
      return 'M 18 12 L 82 12 L 82 72 L 50 92 L 18 72 Z';
  }
}

function patternMarkup(pattern: EmblemPattern, primary: string, secondary: string): string {
  switch (pattern) {
    case 'solid':
      return `<rect x="0" y="0" width="100" height="100" fill="${secondary}" />
              <circle cx="50" cy="46" r="34" fill="${primary}" fill-opacity="0.32" />`;
    case 'split-v':
      return `<rect x="0" y="0" width="50" height="100" fill="${primary}" />
              <rect x="50" y="0" width="50" height="100" fill="${secondary}" />`;
    case 'split-h':
      return `<rect x="0" y="0" width="100" height="50" fill="${primary}" />
              <rect x="0" y="50" width="100" height="50" fill="${secondary}" />`;
    case 'diagonal':
      return `<rect x="0" y="0" width="100" height="100" fill="${secondary}" />
              <polygon points="0,0 100,0 0,100" fill="${primary}" fill-opacity="0.9" />`;
    case 'quarters':
      return `<rect x="0" y="0" width="100" height="100" fill="${secondary}" />
              <rect x="0" y="0" width="50" height="50" fill="${primary}" fill-opacity="0.92" />
              <rect x="50" y="50" width="50" height="50" fill="${primary}" fill-opacity="0.92" />`;
    case 'sunburst': {
      const rays: string[] = [];
      for (let i = 0; i < 8; i++) {
        const a1 = (i / 8) * Math.PI * 2;
        const a2 = ((i + 0.48) / 8) * Math.PI * 2;
        const x1 = 50 + Math.cos(a1) * 70;
        const y1 = 50 + Math.sin(a1) * 70;
        const x2 = 50 + Math.cos(a2) * 70;
        const y2 = 50 + Math.sin(a2) * 70;
        rays.push(`<polygon points="50,50 ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="${primary}" fill-opacity="0.68" />`);
      }
      return `<rect x="0" y="0" width="100" height="100" fill="${secondary}" />${rays.join('')}`;
    }
    case 'rings':
      return `<rect x="0" y="0" width="100" height="100" fill="${secondary}" />
              <circle cx="50" cy="50" r="36" fill="none" stroke="${primary}" stroke-width="8" stroke-opacity="0.72" />
              <circle cx="50" cy="50" r="20" fill="${primary}" fill-opacity="0.4" />`;
    case 'chevron':
      return `<rect x="0" y="0" width="100" height="100" fill="${secondary}" />
              <polygon points="0,62 50,24 100,62 100,82 50,44 0,82" fill="${primary}" fill-opacity="0.88" />
              <polygon points="0,34 50,4 100,34 100,46 50,16 0,46" fill="${primary}" fill-opacity="0.45" />`;
  }
}

function chargeMarkup(charge: EmblemCharge, accent: string, primary: string): string {
  switch (charge) {
    case 'swords':
      return `<g stroke="${accent}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <line x1="32" y1="70" x2="68" y2="30" />
        <line x1="68" y1="70" x2="32" y2="30" />
        <line x1="30" y1="58" x2="42" y2="70" />
        <line x1="70" y1="58" x2="58" y2="70" />
        <circle cx="50" cy="50" r="5" fill="${accent}" />
      </g>`;
    case 'crown':
      return `<path d="M 27 64 L 24 38 L 39 50 L 50 30 L 61 50 L 76 38 L 73 64 Z" fill="${accent}" stroke="#090d1a" stroke-width="1.6" stroke-linejoin="round" />
              <rect x="27" y="66" width="46" height="5" rx="2" fill="${accent}" />`;
    case 'stars':
      return `<g fill="${accent}">
        <polygon points="50,24 54.5,38 69,38 57.5,46.5 62,61 50,52 38,61 42.5,46.5 31,38 45.5,38" />
        <circle cx="31" cy="67" r="3.4" />
        <circle cx="50" cy="72" r="4" />
        <circle cx="69" cy="67" r="3.4" />
      </g>`;
    case 'atom':
      return `<g fill="none" stroke="${accent}" stroke-width="2.6">
        <ellipse cx="50" cy="50" rx="23" ry="9" transform="rotate(30 50 50)" />
        <ellipse cx="50" cy="50" rx="23" ry="9" transform="rotate(-30 50 50)" />
        <ellipse cx="50" cy="50" rx="23" ry="9" transform="rotate(90 50 50)" />
        <circle cx="50" cy="50" r="5.5" fill="${accent}" />
      </g>`;
    case 'halo':
      return `<g fill="none" stroke="${accent}" stroke-width="2.8">
        <circle cx="50" cy="50" r="18" />
        <path d="M 50 22 L 54 46 L 78 50 L 54 54 L 50 78 L 46 54 L 22 50 L 46 46 Z" fill="${accent}" stroke="none" />
        <circle cx="50" cy="50" r="5" fill="${primary}" stroke="${accent}" stroke-width="2" />
      </g>`;
    case 'orbit':
      return `<g fill="none" stroke="${accent}" stroke-width="2.8">
        <circle cx="42" cy="50" r="14" />
        <circle cx="58" cy="50" r="14" />
        <circle cx="50" cy="50" r="4" fill="${accent}" />
      </g>`;
    case 'bastion':
      return `<path d="M 30 32 L 38 32 L 38 40 L 46 40 L 46 32 L 54 32 L 54 40 L 62 40 L 62 32 L 70 32 L 70 68 L 50 76 L 30 68 Z" fill="${accent}" stroke="#090d1a" stroke-width="1.5" stroke-linejoin="round" />
              <rect x="45" y="52" width="10" height="14" rx="2" fill="${primary}" />`;
    case 'olive':
      return `<g fill="none" stroke="${accent}" stroke-width="2.8" stroke-linecap="round">
        <path d="M 33 68 C 26 52 30 34 45 27" />
        <path d="M 67 68 C 74 52 70 34 55 27" />
        <circle cx="50" cy="48" r="10" fill="${accent}" fill-opacity="0.25" />
        <circle cx="50" cy="48" r="4" fill="${accent}" />
      </g>`;
    case 'eagle':
      return `<path d="M 50 25 L 57 38 L 78 33 L 66 50 L 75 60 L 56 58 L 50 75 L 44 58 L 25 60 L 34 50 L 22 33 L 43 38 Z" fill="${accent}" stroke="#090d1a" stroke-width="1.4" stroke-linejoin="round" />`;
    case 'circuit':
      return `<g stroke="${accent}" stroke-width="2.8" fill="none" stroke-linecap="round">
        <rect x="37" y="37" width="26" height="26" rx="4" fill="${accent}" fill-opacity="0.18" />
        <line x1="50" y1="24" x2="50" y2="37" />
        <line x1="50" y1="63" x2="50" y2="76" />
        <line x1="24" y1="50" x2="37" y2="50" />
        <line x1="63" y1="50" x2="76" y2="50" />
        <circle cx="50" cy="50" r="4.5" fill="${accent}" />
        <circle cx="50" cy="24" r="2.8" fill="${accent}" />
        <circle cx="50" cy="76" r="2.8" fill="${accent}" />
        <circle cx="24" cy="50" r="2.8" fill="${accent}" />
        <circle cx="76" cy="50" r="2.8" fill="${accent}" />
      </g>`;
    case 'crystal':
      return `<polygon points="50,22 68,44 58,76 42,76 32,44" fill="${accent}" fill-opacity="0.9" stroke="#090d1a" stroke-width="1.5" />
              <polyline points="50,22 50,76" stroke="${primary}" stroke-width="2" />
              <polyline points="32,44 50,52 68,44" fill="none" stroke="${primary}" stroke-width="1.8" />`;
    case 'nova':
      return `<path d="M 50 20 L 56 41 L 76 34 L 61 50 L 76 66 L 56 59 L 50 80 L 44 59 L 24 66 L 39 50 L 24 34 L 44 41 Z" fill="${accent}" />
              <circle cx="50" cy="50" r="6" fill="${primary}" />`;
  }
}

function ornamentMarkup(ornament: EmblemOrnament, accent: string): string {
  switch (ornament) {
    case 'none':
      return '';
    case 'stars':
      return `<g fill="${accent}">
        <circle cx="36" cy="17" r="2.2" />
        <circle cx="50" cy="14" r="2.8" />
        <circle cx="64" cy="17" r="2.2" />
      </g>`;
    case 'wreath':
      return `<g fill="none" stroke="${accent}" stroke-width="2" stroke-opacity="0.85" stroke-dasharray="3 3">
        <path d="M 24 72 A 34 34 0 0 0 76 72" />
      </g>`;
    case 'spikes':
      return `<g fill="${accent}" fill-opacity="0.85">
        <polygon points="50,2 54,10 46,10" />
        <polygon points="94,50 86,54 86,46" />
        <polygon points="6,50 14,54 14,46" />
      </g>`;
    case 'halo':
      return `<circle cx="50" cy="50" r="45" fill="none" stroke="${accent}" stroke-width="1.6" stroke-opacity="0.65" stroke-dasharray="6 4" />`;
  }
}

/**
 * Returns the inner `<g>` SVG markup for a nation emblem (coordinate space 0..100 x 0..100),
 * safe for embedding inside both React SVGs and exported layered galactic SVGs.
 */
export function buildEmblemInnerSVG(
  emblem: EmpireEmblem,
  primaryColor: string,
  clipId: string
): string {
  const pathD = framePath(emblem.frame);
  return `
    <defs>
      <clipPath id="${clipId}">
        <path d="${pathD}" />
      </clipPath>
    </defs>
    ${ornamentMarkup(emblem.ornament, emblem.accentColor)}
    <g clip-path="url(#${clipId})">
      ${patternMarkup(emblem.pattern, primaryColor, emblem.secondaryColor)}
      <path d="${pathD}" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="6" />
      ${chargeMarkup(emblem.charge, emblem.accentColor, primaryColor)}
    </g>
    <path d="${pathD}" fill="none" stroke="${emblem.accentColor}" stroke-width="3" stroke-linejoin="round" />
    <path d="${pathD}" fill="none" stroke="${primaryColor}" stroke-opacity="0.6" stroke-width="1.2" stroke-linejoin="round" />
  `;
}

/**
 * Returns a complete standalone `<svg viewBox="0 0 100 100">...</svg>` string for an empire emblem.
 */
export function buildEmblemSVG(
  empire: Pick<Empire, 'id' | 'name' | 'color' | 'government' | 'ethics' | 'doctrine' | 'emblem'>,
  species?: Pick<Species, 'archetype' | 'traits'> | null,
  size = 64
): string {
  const emblem = resolveEmpireEmblem(empire, species);
  const clipId = `emb-${empire.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${emblem.variantSeed}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">${buildEmblemInnerSVG(
    emblem,
    empire.color,
    clipId
  )}</svg>`;
}

function traceCanvasFrame(ctx: CanvasRenderingContext2D, frame: EmblemFrame) {
  ctx.beginPath();
  switch (frame) {
    case 'shield':
      ctx.moveTo(50, 10);
      ctx.lineTo(84, 20);
      ctx.lineTo(82, 54);
      ctx.bezierCurveTo(80, 73, 66, 85, 50, 92);
      ctx.bezierCurveTo(34, 85, 20, 73, 18, 54);
      ctx.lineTo(16, 20);
      ctx.closePath();
      break;
    case 'hex':
      ctx.moveTo(50, 9);
      ctx.lineTo(85, 29);
      ctx.lineTo(85, 71);
      ctx.lineTo(50, 91);
      ctx.lineTo(15, 71);
      ctx.lineTo(15, 29);
      ctx.closePath();
      break;
    case 'circle':
      ctx.arc(50, 50, 40, 0, Math.PI * 2);
      ctx.closePath();
      break;
    case 'diamond':
      ctx.moveTo(50, 8);
      ctx.lineTo(88, 50);
      ctx.lineTo(50, 92);
      ctx.lineTo(12, 50);
      ctx.closePath();
      break;
    case 'crest':
      ctx.moveTo(22, 14);
      ctx.lineTo(50, 8);
      ctx.lineTo(78, 14);
      ctx.lineTo(84, 44);
      ctx.lineTo(74, 74);
      ctx.lineTo(50, 92);
      ctx.lineTo(26, 74);
      ctx.lineTo(16, 44);
      ctx.closePath();
      break;
    case 'banner':
      ctx.moveTo(18, 12);
      ctx.lineTo(82, 12);
      ctx.lineTo(82, 72);
      ctx.lineTo(50, 92);
      ctx.lineTo(18, 72);
      ctx.closePath();
      break;
  }
}

function drawCanvasCharge(
  ctx: CanvasRenderingContext2D,
  charge: EmblemCharge,
  ink: string,
  cutout: string
) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (charge) {
    case 'swords':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(31, 71);
      ctx.lineTo(69, 29);
      ctx.moveTo(69, 71);
      ctx.lineTo(31, 29);
      ctx.moveTo(29, 58);
      ctx.lineTo(42, 71);
      ctx.moveTo(71, 58);
      ctx.lineTo(58, 71);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(50, 50, 5.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'crown':
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(26, 64);
      ctx.lineTo(23, 37);
      ctx.lineTo(39, 49);
      ctx.lineTo(50, 29);
      ctx.lineTo(61, 49);
      ctx.lineTo(77, 37);
      ctx.lineTo(74, 64);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(26, 67, 48, 5.5);
      break;
    case 'stars': {
      ctx.fillStyle = ink;
      const pts: [number, number][] = [
        [50, 23],
        [54.8, 37.5],
        [70, 37.5],
        [58, 46.5],
        [62.5, 61.5],
        [50, 52.5],
        [37.5, 61.5],
        [42, 46.5],
        [30, 37.5],
        [45.2, 37.5],
      ];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
      for (const [cx, cy, r] of [
        [31, 68, 3.6],
        [50, 73, 4.3],
        [69, 68, 3.6],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'atom':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.2;
      for (const deg of [30, -30, 90]) {
        ctx.save();
        ctx.translate(50, 50);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.beginPath();
        ctx.ellipse(0, 0, 24, 9.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(50, 50, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'halo':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(50, 50, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(50, 20);
      ctx.lineTo(54.5, 45.5);
      ctx.lineTo(80, 50);
      ctx.lineTo(54.5, 54.5);
      ctx.lineTo(50, 80);
      ctx.lineTo(45.5, 54.5);
      ctx.lineTo(20, 50);
      ctx.lineTo(45.5, 45.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cutout;
      ctx.beginPath();
      ctx.arc(50, 50, 5.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'orbit':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(41.5, 50, 14.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(58.5, 50, 14.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(50, 50, 4.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'bastion':
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(29, 31);
      ctx.lineTo(38, 31);
      ctx.lineTo(38, 40);
      ctx.lineTo(46, 40);
      ctx.lineTo(46, 31);
      ctx.lineTo(54, 31);
      ctx.lineTo(54, 40);
      ctx.lineTo(62, 40);
      ctx.lineTo(62, 31);
      ctx.lineTo(71, 31);
      ctx.lineTo(71, 69);
      ctx.lineTo(50, 77);
      ctx.lineTo(29, 69);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cutout;
      ctx.fillRect(44.5, 52, 11, 15);
      break;
    case 'olive':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(33, 69);
      ctx.bezierCurveTo(25, 52, 29, 33, 45, 26);
      ctx.moveTo(67, 69);
      ctx.bezierCurveTo(75, 52, 71, 33, 55, 26);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(50, 48, 10.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(50, 48, 4.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'eagle':
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(50, 24);
      ctx.lineTo(57.5, 38);
      ctx.lineTo(79, 32.5);
      ctx.lineTo(66.5, 50);
      ctx.lineTo(76, 61);
      ctx.lineTo(56, 58.5);
      ctx.lineTo(50, 76);
      ctx.lineTo(44, 58.5);
      ctx.lineTo(24, 61);
      ctx.lineTo(33.5, 50);
      ctx.lineTo(21, 32.5);
      ctx.lineTo(42.5, 38);
      ctx.closePath();
      ctx.fill();
      break;
    case 'circuit':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.4;
      ctx.strokeRect(37, 37, 26, 26);
      ctx.beginPath();
      ctx.moveTo(50, 23);
      ctx.lineTo(50, 37);
      ctx.moveTo(50, 63);
      ctx.lineTo(50, 77);
      ctx.moveTo(23, 50);
      ctx.lineTo(37, 50);
      ctx.moveTo(63, 50);
      ctx.lineTo(77, 50);
      ctx.stroke();
      ctx.fillStyle = ink;
      for (const [cx, cy, r] of [
        [50, 50, 5],
        [50, 23, 3.2],
        [50, 77, 3.2],
        [23, 50, 3.2],
        [77, 50, 3.2],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'crystal':
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(50, 21);
      ctx.lineTo(69, 44);
      ctx.lineTo(58.5, 77);
      ctx.lineTo(41.5, 77);
      ctx.lineTo(31, 44);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cutout;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(50, 21);
      ctx.lineTo(50, 77);
      ctx.moveTo(31, 44);
      ctx.lineTo(50, 52.5);
      ctx.lineTo(69, 44);
      ctx.stroke();
      break;
    case 'nova':
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(50, 19);
      ctx.lineTo(56.5, 40.5);
      ctx.lineTo(77, 33.5);
      ctx.lineTo(61.5, 50);
      ctx.lineTo(77, 66.5);
      ctx.lineTo(56.5, 59.5);
      ctx.lineTo(50, 81);
      ctx.lineTo(43.5, 59.5);
      ctx.lineTo(23, 66.5);
      ctx.lineTo(38.5, 50);
      ctx.lineTo(23, 33.5);
      ctx.lineTo(43.5, 40.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cutout;
      ctx.beginPath();
      ctx.arc(50, 50, 6.5, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
}

function drawCanvasOrnament(ctx: CanvasRenderingContext2D, ornament: EmblemOrnament, ink: string) {
  switch (ornament) {
    case 'none':
      break;
    case 'stars':
      ctx.fillStyle = ink;
      for (const [cx, cy, r] of [
        [36, 15.5, 2.4],
        [50, 12.5, 3.1],
        [64, 15.5, 2.4],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'wreath':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([3.5, 3]);
      ctx.beginPath();
      ctx.arc(50, 53, 42, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    case 'spikes':
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(50, 1);
      ctx.lineTo(54.5, 10);
      ctx.lineTo(45.5, 10);
      ctx.closePath();
      ctx.moveTo(95, 50);
      ctx.lineTo(86, 54.5);
      ctx.lineTo(86, 45.5);
      ctx.closePath();
      ctx.moveTo(5, 50);
      ctx.lineTo(14, 54.5);
      ctx.lineTo(14, 45.5);
      ctx.closePath();
      ctx.fill();
      break;
    case 'halo':
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(50, 50, 45.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
  }
}

/**
 * Draws a crisp, luminous Stellaris-style map emblem directly on a 2D canvas centered at (cx, cy).
 * Uses the empire's procedural heraldic frame, subtle field pattern, central charge, and outer ornament.
 */
export function drawEmpireEmblemOnCanvas(
  ctx: CanvasRenderingContext2D,
  emblem: EmpireEmblem,
  primaryColor: string,
  cx: number,
  cy: number,
  size: number,
  alpha = 0.94
): void {
  if (size < 4 || alpha <= 0.02) return;
  const s = size / 100;

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx - size * 0.5, cy - size * 0.5);
  ctx.scale(s, s);

  // Crisp dark drop shadow so the bright white-silver emblem pops over any territory or nebula
  ctx.shadowColor = 'rgba(2, 5, 14, 0.92)';
  ctx.shadowBlur = Math.max(3, size * 0.22);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(1, size * 0.04);

  // Outer ornament
  drawCanvasOrnament(ctx, emblem.ornament, 'rgba(241, 245, 249, 0.84)');

  // Translucent dark-tinted heraldic shield backing so stars/lines behind don't clutter the emblem
  traceCanvasFrame(ctx, emblem.frame);
  ctx.fillStyle = 'rgba(7, 11, 24, 0.52)';
  ctx.fill();

  // Clipped inner subtle pattern & bright incandescent heraldic charge
  ctx.save();
  traceCanvasFrame(ctx, emblem.frame);
  ctx.clip();

  // Disable outer shadow inside clip for crisp internal geometry
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Subtle translucent tint from the empire's primary color + delicate pattern division
  ctx.fillStyle = `${primaryColor}2e`;
  ctx.fillRect(0, 0, 100, 100);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.13)';
  switch (emblem.pattern) {
    case 'split-v':
      ctx.fillRect(0, 0, 50, 100);
      break;
    case 'split-h':
      ctx.fillRect(0, 0, 100, 50);
      break;
    case 'diagonal':
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(100, 0);
      ctx.lineTo(0, 100);
      ctx.closePath();
      ctx.fill();
      break;
    case 'quarters':
      ctx.fillRect(0, 0, 50, 50);
      ctx.fillRect(50, 50, 50, 50);
      break;
    case 'sunburst':
      for (let i = 0; i < 8; i++) {
        const a1 = (i / 8) * Math.PI * 2;
        const a2 = ((i + 0.45) / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(50, 50);
        ctx.lineTo(50 + Math.cos(a1) * 70, 50 + Math.sin(a1) * 70);
        ctx.lineTo(50 + Math.cos(a2) * 70, 50 + Math.sin(a2) * 70);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'rings':
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.18)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(50, 50, 34, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'chevron':
      ctx.beginPath();
      ctx.moveTo(0, 62);
      ctx.lineTo(50, 24);
      ctx.lineTo(100, 62);
      ctx.lineTo(100, 82);
      ctx.lineTo(50, 44);
      ctx.lineTo(0, 82);
      ctx.closePath();
      ctx.fill();
      break;
    case 'solid':
      break;
  }

  // Luminous crisp white central charge
  drawCanvasCharge(ctx, emblem.charge, 'rgba(250, 252, 255, 0.96)', 'rgba(10, 15, 30, 0.88)');
  ctx.restore();

  // Crisp luminous rim around frame
  traceCanvasFrame(ctx, emblem.frame);
  ctx.strokeStyle = 'rgba(248, 250, 255, 0.9)';
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}
