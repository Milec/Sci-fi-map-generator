import { hashString, PRNG } from '../sim/prng';
import { TECHNOLOGIES } from '../sim/technology';
import type { Empire, FleetShipComposition, GalaxyData, TechnologyId } from '../types/galaxy';
import { buildStyle, circle, hex, line, mix, path, shape, smoothPath, STYLE_NOTES, type BuildStyle, type Point } from './plan';

/** Warships and merchantmen of a nation. Ships of one nation share a look; its enemies' do not. */

export type ShipRole = keyof FleetShipComposition | 'freighter' | 'flagship';

const ROLES: Record<ShipRole, { label: string; length: number; crew: number; width: number; guns: number; job: string }> = {
  flagship: { label: 'Flagship', length: 1400, crew: 9000, width: 0.36, guns: 7, job: 'Fleet command ship and admiralty headquarters' },
  battleships: { label: 'Battleship', length: 820, crew: 3800, width: 0.33, guns: 5, job: 'Heavy capital combatant built for line engagements and orbital sieges' },
  cruisers: { label: 'Cruiser', length: 430, crew: 1100, width: 0.29, guns: 4, job: 'Long-range independent warship for raiding and sector patrol' },
  destroyers: { label: 'Destroyer', length: 210, crew: 260, width: 0.25, guns: 3, job: 'Escort warship providing point defense and fleet screening' },
  corvettes: { label: 'Corvette', length: 85, crew: 34, width: 0.36, guns: 2, job: 'Fast patrol craft for boarding, customs inspection, and courier duty' },
  freighter: { label: 'Freighter', length: 520, crew: 28, width: 0.3, guns: 0, job: 'Bulk commercial transport hauling raw materials and colony cargo' },
};

export const SHIP_ROLES = Object.keys(ROLES) as ShipRole[];
export const SHIP_W = 640;
export const SHIP_H = 300;

export interface ShipDesign {
  role: ShipRole;
  label: string;
  /** Name of the class, after its first ship */
  className: string;
  job: string;
  lengthM: number;
  crew: number;
  /** Ships of this kind in the nation's fleets now */
  inService: number;
  armament: string[];
  art: string;
}

const WEAPONS: [TechnologyId, string][] = [
  ['starbreakers', 'starbreaker'], ['gravityLances', 'gravity lances'], ['phasedLances', 'phased lances'], ['droneSwarms', 'drone swarms'], ['seekingMunitions', 'seeking missiles'],
];
const DEFENCES: [TechnologyId, string][] = [
  ['realityAnchors', 'reality anchors'], ['swarmScreens', 'swarm screens'], ['shieldLattices', 'shield lattices'], ['coldRunning', 'cold-running engines'], ['foresightEngines', 'foresight engines'],
];

const CLASS_WORDS: Record<BuildStyle, string[]> = {
  grown: ['Spore', 'Hollow', 'Mandible', 'Bloom', 'Tendril', 'Carapace', 'Husk', 'Mother', 'Root'],
  machined: ['Axiom', 'Theorem', 'Lathe', 'Constant', 'Integer', 'Piston', 'Vector', 'Proof', 'Remainder'],
  carved: ['Granite', 'Obelisk', 'Fault', 'Monolith', 'Scarp', 'Basalt', 'Keystone', 'Moraine', 'Anvil'],
  winged: ['Kestrel', 'Updraft', 'Gale', 'Talon', 'Shrike', 'Zephyr', 'Skylark', 'Stoop', 'Plume'],
  plated: ['Fang', 'Coil', 'Basilisk', 'Scale', 'Venom', 'Ambush', 'Horn', 'Molt', 'Viper'],
  built: ['Resolute', 'Vigilant', 'Endeavor', 'Concord', 'Valiant', 'Harrier', 'Sovereign', 'Fortune', 'Dauntless'],
};

/** Half the outline of a hull, from nose to stern, as [position 0..1, half width 0..1]. */
export function hullOf(style: BuildStyle, role: ShipRole, rng: PRNG): [number, number][] {
  const j = () => rng.range(-0.05, 0.05);
  if (role === 'freighter') return [[0, 0.24], [0.04, 0.4], [0.16, 0.4], [0.17, 0.22], [0.2, 0.22], [0.21, 0.62], [0.82, 0.62], [0.83, 0.3], [0.88, 0.5], [1, 0.42]];
  switch (style) {
    case 'grown': return [[0, 0.06], [0.08, 0.36 + j()], [0.22, 0.6 + j()], [0.34, 0.42 + j()], [0.5, 0.78 + j()], [0.66, 0.5 + j()], [0.8, 0.66 + j()], [0.94, 0.34], [1, 0.12]];
    case 'machined': return [[0, 0.5], [0.12, 0.5], [0.12, 0.34], [0.2, 0.34], [0.2, 0.66 + j()], [0.52, 0.66 + j()], [0.52, 0.44], [0.6, 0.44], [0.6, 0.8 + j()], [0.92, 0.8 + j()], [0.92, 0.5], [1, 0.5]];
    case 'carved': return [[0, 0], [0.2, 0.42 + j()], [0.38, 0.5 + j()], [0.55, 0.9 + j()], [0.8, 0.7 + j()], [1, 0.3]];
    case 'winged': return [[0, 0], [0.24, 0.13], [0.42, 0.2 + j()], [0.62, 0.3], [0.86, 0.26], [1, 0.16]];
    case 'plated': return [[0, 0.02], [0.16, 0.2], [0.18, 0.34], [0.36, 0.38], [0.38, 0.56 + j()], [0.6, 0.58], [0.62, 0.76 + j()], [0.86, 0.7], [0.9, 0.46], [1, 0.4]];
    default: return [[0, 0.14], [0.06, 0.26], [0.3, 0.34 + j()], [0.42, 0.56 + j()], [0.78, 0.6 + j()], [0.84, 0.44], [0.97, 0.44], [1, 0.36]];
  }
}

export function shipDesign(g: GalaxyData, emp: Empire, role: ShipRole): ShipDesign {
  const species = g.species.find((s) => s.id === emp.speciesId);
  const style = buildStyle(species, emp);
  const spec = ROLES[role];
  // The shape belongs to the nation, and the details to the class
  const rng = new PRNG(hashString(`${emp.id}|${emp.name}|${role}|hull`));
  const house = new PRNG(hashString(`${emp.id}|${emp.name}|yard`));
  const words = house.shuffle([...CLASS_WORDS[style]]);
  const knows = (id: TechnologyId) => (emp.technologies ?? []).some((t) => t.id === id);
  const tint = hex(emp.color);
  const metal = style === 'grown' ? mix(tint, '#5b4a52', 0.68) : style === 'carved' ? '#6c6660' : style === 'plated' ? '#59645a' : style === 'winged' ? '#c4cddb' : '#76839a';
  const dark = mix(metal, '#0b101e', 0.55), light = mix(metal, '#ffffff', 0.3), edge = '#0b101e';
  const long = 500, x0 = 70, mid = SHIP_H / 2;
  // How far each look reaches beyond the hull itself, so that nothing leaves the frame
  const span = { winged: 1.47, grown: 1.34, carved: 1.22, plated: 1.18, built: 1.06, machined: 1.02 }[style];
  const wide = Math.min(long * spec.width * 0.8, 140 / span);
  const at = (t: number, w: number): Point => [x0 + t * long, mid + w * wide];
  const half = hullOf(style, role, rng);
  const outline = (shrink = 1): Point[] => [...half.map(([t, w]) => at(0.5 + (t - 0.5) * (shrink < 1 ? 0.9 : 1), -w * shrink)), ...[...half].reverse().map(([t, w]) => at(0.5 + (t - 0.5) * (shrink < 1 ? 0.9 : 1), w * shrink))];
  const curve = style === 'grown' ? smoothPath : path;
  const rim = `stroke="${edge}" stroke-width="2.5" stroke-linejoin="round"`;
  const widthAt = (t: number) => {
    for (let i = 1; i < half.length; i++) {
      const [a, b] = [half[i - 1], half[i]];
      if (t <= b[0]) return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
    }
    return half[half.length - 1][1];
  };
  const art: string[] = [];
  const both = (make: (side: 1 | -1) => string) => art.push(make(1), make(-1));

  // Engines, behind everything
  const engines = Math.max(1, Math.round({ flagship: 6, battleships: 4, cruisers: 3, destroyers: 2, corvettes: 2, freighter: 4 }[role]));
  for (let i = 0; i < engines; i++) {
    const w = engines === 1 ? 0 : (i / (engines - 1) - 0.5) * 2 * Math.max(0.16, half[half.length - 1][1]) * 0.85;
    const [x, y] = at(1, w);
    const r = Math.max(5, 17 - engines * 1.6);
    art.push(shape(path([[x, y - r * 0.7], [x + 46 + rng.range(0, 14), y], [x, y + r * 0.7]]), '#7fd4ff', 'opacity="0.55"'), shape(path([[x - 14, y - r * 0.7], [x + 7, y - r], [x + 7, y + r], [x - 14, y + r * 0.7]]), dark, rim));
  }

  // Wings, fins, legs, or cargo
  if (role !== 'freighter') {
    if (style === 'winged') {
      const sweep = house.range(0.1, 0.26), wing = house.range(1.1, 1.45);
      both((s) => shape(path([at(0.36, s * 0.12), at(0.62 + sweep, s * wing), at(0.8 + sweep, s * wing * 0.96), at(0.9, s * 0.2)]), mix(metal, tint, 0.22), rim));
      both((s) => `<path d="${line([at(0.44, s * 0.2), at(0.68 + sweep, s * wing * 0.95)])}" stroke="${tint}" stroke-width="5"/>`);
      if (role !== 'corvettes') both((s) => shape(path([at(0.12, s * 0.08), at(0.24, s * 0.5), at(0.31, s * 0.5), at(0.32, s * 0.12)]), light, rim));
    } else if (style === 'grown') {
      const legs = 2 + Math.min(3, spec.guns);
      for (let i = 0; i < legs; i++) {
        const t = 0.2 + (i / legs) * 0.62;
        both((s) => `<path d="M${at(t, s * widthAt(t) * 0.8).join(' ')}Q${at(t + 0.03, s * (widthAt(t) + 0.42)).join(' ')} ${at(t + 0.16, s * (widthAt(t) + 0.5)).join(' ')}" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>`);
      }
      both((s) => `<path d="M${at(0.05, s * 0.2).join(' ')}Q${at(-0.06, s * 0.3).join(' ')} ${at(-0.09, s * 0.06).join(' ')}" fill="none" stroke="${light}" stroke-width="6" stroke-linecap="round"/>`);
    } else if (style === 'plated') {
      both((s) => shape(path([at(0.5, s * 0.5), at(0.42, s * 1.05), at(0.72, s * 0.7)]), dark, rim));
      both((s) => shape(path([at(0.74, s * 0.6), at(0.7, s * 1.15), at(0.94, s * 0.5)]), dark, rim));
    } else if (style === 'built') {
      const pod = house.range(0.62, 0.86);
      both((s) => shape(path([at(0.5, s * 0.4), at(0.56, s * pod), at(0.74, s * pod), at(0.76, s * 0.4)]), dark, rim));
      both((s) => shape(path([at(0.4, s * (pod + 0.02)), at(0.44, s * (pod - 0.1)), at(0.88, s * (pod - 0.1)), at(0.92, s * pod), at(0.88, s * (pod + 0.16)), at(0.44, s * (pod + 0.14))]), metal, rim));
    } else if (style === 'machined') {
      both((s) => shape(path([at(0.24, s * 0.6), at(0.24, s * 1), at(0.46, s * 1), at(0.46, s * 0.6)]), dark, rim));
    } else {
      both((s) => shape(path([at(0.44, s * 0.6), at(0.6, s * 1.2), at(0.74, s * 0.7)]), light, rim));
    }
  }

  art.push(shape(curve(outline()), metal, rim), shape(curve(outline(0.62)), light, 'opacity="0.5"'));

  if (role === 'freighter') {
    const crates = [tint, '#a08a5c', '#6d7f98', mix(tint, '#ffffff', 0.35)];
    for (let i = 0; i < 6; i++) for (const w of [-0.4, 0, 0.4]) {
      const a = 0.225 + i * 0.099;
      art.push(shape(path([at(a, w - 0.17), at(a + 0.088, w - 0.17), at(a + 0.088, w + 0.17), at(a, w + 0.17)]), rng.pick(crates), rim));
    }
  } else {
    // Facets, ribs, or panel lines
    if (style === 'carved') {
      const spine = half.map(([t]) => at(t, 0));
      half.slice(1).forEach(([t, w], i) => both((s) => shape(path([spine[i], at(half[i][0], s * half[i][1]), at(t, s * w)]), i % 2 ? dark : light, 'opacity="0.35"')));
    } else {
      for (let t = 0.2; t < 0.95; t += style === 'grown' || style === 'plated' ? 0.09 : 0.13) {
        const w = widthAt(t) * 0.92;
        art.push(style === 'grown' || style === 'plated'
          ? `<path d="M${at(t, -w).join(' ')}Q${at(t + 0.05, 0).join(' ')} ${at(t, w).join(' ')}" fill="none" stroke="${dark}" stroke-width="3" opacity="0.7"/>`
          : `<path d="${line([at(t, -w), at(t, w)])}" stroke="${dark}" stroke-width="1.8" opacity="0.7"/>`);
      }
    }
    // Colors of the nation down the back
    const band = style === 'winged' ? 0.07 : 0.1;
    art.push(shape(path([at(0.3, -band), at(0.88, -band * 1.4), at(0.88, band * 1.4), at(0.3, band)]), tint, 'opacity="0.9"'));
    // Turrets in pairs
    for (let i = 0; i < spec.guns; i++) {
      const t = 0.26 + (i / spec.guns) * 0.6, w = widthAt(t) * (style === 'winged' ? 0.7 : 0.58);
      const r = 5 + 26 / (spec.guns + 3);
      both((s) => {
        const [x, y] = at(t, s * w);
        return `<path d="${line([[x, y - 2.5], [x - r * 2.4, y - 2.5]])}${line([[x, y + 2.5], [x - r * 2.4, y + 2.5]])}" stroke="${edge}" stroke-width="2.6"/>${circle(x, y, r, dark, rim)}`;
      });
    }
    if (knows('phasedLances') && spec.guns >= 4) art.push(`<path d="${line([at(-0.06, 0), at(0.24, 0)])}" stroke="${edge}" stroke-width="10"/><path d="${line([at(-0.055, 0), at(0.24, 0)])}" stroke="#ffd27a" stroke-width="4"/>`);
    if (knows('droneSwarms') && spec.guns >= 3) for (let i = 0; i < spec.guns * 3; i++) {
      const [x, y] = at(rng.range(-0.05, 0.9), rng.pick([-1, 1]) * rng.range(1.15, 1.45));
      art.push(shape(path([[x - 7, y], [x + 4, y - 4], [x + 4, y + 4]]), light, `stroke="${edge}" stroke-width="1"`));
    }
  }
  // The bridge, lit
  const [bx, by] = at(role === 'freighter' ? 0.1 : style === 'winged' || style === 'plated' ? 0.3 : 0.62, 0);
  const b = role === 'corvettes' ? 13 : 11;
  art.push(style === 'machined' ? shape(path([[bx - b, by - b], [bx + b, by - b], [bx + b, by + b], [bx - b, by + b]]), dark, rim) : circle(bx, by, b, dark, rim));
  for (let i = -1; i <= 1; i++) art.push(circle(bx - 3, by + i * 5.5, 1.9, '#ffe9a8'));
  if (knows('shieldLattices') && role !== 'freighter') art.push(`<ellipse cx="${SHIP_W / 2}" cy="${mid}" rx="306" ry="${Math.min(144, wide * 1.42).toFixed(0)}" fill="none" stroke="#8fd3ff" stroke-width="2" stroke-dasharray="3 9" opacity="0.5"/>`);

  const size = 0.85 + house.next() * 0.35 + Math.min(0.5, emp.techLevel / 90);
  const guns = WEAPONS.filter(([id]) => knows(id) && TECHNOLOGIES[id]).map(([, name]) => name);
  const kit = DEFENCES.filter(([id]) => knows(id)).map(([, name]) => name);
  const fleets = g.fleets.filter((f) => f.empireId === emp.id);
  return {
    role,
    label: spec.label,
    className: `${words[SHIP_ROLES.indexOf(role)]} class`,
    job: spec.job,
    lengthM: Math.round((spec.length * size) / 5) * 5,
    crew: Math.max(3, Math.round((spec.crew * size * (knows('droneSwarms') || style === 'machined' ? 0.6 : 1)) / 2) * 2),
    inService: role === 'freighter' ? g.tradeFleets.filter((f) => f.fromEmpireId === emp.id).length : role === 'flagship' ? (fleets.length ? 1 : 0) : fleets.reduce((n, f) => n + (f.ships?.[role] ?? 0), 0),
    armament: role === 'freighter' ? ['none'] : [...(guns.length ? guns.slice(0, 1 + Math.ceil(spec.guns / 2)) : ['mass drivers']), ...kit.slice(0, 2)],
    art: art.join(''),
  };
}

export const shipSVG = (d: ShipDesign) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHIP_W} ${SHIP_H}" width="${SHIP_W * 2}" height="${SHIP_H * 2}">${d.art}</svg>`;
export const fleetNote = (g: GalaxyData, emp: Empire) => STYLE_NOTES[buildStyle(g.species.find((s) => s.id === emp.speciesId), emp)];
