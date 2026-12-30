import { hashString, PRNG } from '../sim/prng';
import { TECHNOLOGIES } from '../sim/technology';
import type { Empire, GalaxyData, TechnologyId } from '../types/galaxy';
import { buildStyle, hex, STYLE_NOTES, type BuildStyle } from './plan';
import { shipArt, SHIP_H, SHIP_W } from './shipArt';
import { shipForm, type ShipRole } from './shipForm';

/** Warships and merchantmen of a nation. Ships of one nation share a look; its enemies' do not. */

export { SHIP_H, SHIP_W, type ShipRole };

const ROLES: Record<ShipRole, { label: string; length: number; crew: number; guns: number; job: string }> = {
  flagship: { label: 'Flagship', length: 1400, crew: 9000, guns: 7, job: 'Fleet command ship and admiralty headquarters' },
  battleships: { label: 'Battleship', length: 820, crew: 3800, guns: 5, job: 'Heavy capital combatant built for line engagements and orbital sieges' },
  cruisers: { label: 'Cruiser', length: 430, crew: 1100, guns: 4, job: 'Long-range independent warship for raiding and sector patrol' },
  destroyers: { label: 'Destroyer', length: 210, crew: 260, guns: 3, job: 'Escort warship providing point defense and fleet screening' },
  corvettes: { label: 'Corvette', length: 85, crew: 34, guns: 2, job: 'Fast patrol craft for boarding, customs inspection, and courier duty' },
  freighter: { label: 'Freighter', length: 520, crew: 28, guns: 0, job: 'Bulk commercial transport hauling raw materials and colony cargo' },
};

export const SHIP_ROLES = Object.keys(ROLES) as ShipRole[];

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
  readonly art: string;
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

/** What a nation's shipyards go by, so that its ships look alike wherever they are drawn. */
export const yardOf = (emp: Pick<Empire, 'id' | 'name'>) => `${emp.id}|${emp.name}`;

export function shipDesign(g: GalaxyData, emp: Empire, role: ShipRole): ShipDesign {
  const species = g.species.find((s) => s.id === emp.speciesId);
  const style = buildStyle(species, emp);
  const spec = ROLES[role];
  const house = new PRNG(hashString(`${emp.id}|${emp.name}|yard`));
  const words = house.shuffle([...CLASS_WORDS[style]]);
  const knows = (id: TechnologyId) => (emp.technologies ?? []).some((t) => t.id === id);
  const tint = hex(emp.color), yard = yardOf(emp);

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
    // Drawn when someone looks: most ships are only mentioned
    get art() { return shipArt(shipForm(style, role, yard), style, role, tint, `${yard}|${role}`, { shields: knows('shieldLattices'), drones: knows('droneSwarms'), lance: knows('phasedLances') && spec.guns >= 4 }); },
  };
}

export const shipSVG = (d: ShipDesign) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHIP_W} ${SHIP_H}" width="${SHIP_W * 2}" height="${SHIP_H * 2}">${d.art}</svg>`;
export const fleetNote = (g: GalaxyData, emp: Empire) => STYLE_NOTES[buildStyle(g.species.find((s) => s.id === emp.speciesId), emp)];
