import { MOON_USES } from '../sim/features';
import { shortNationName } from '../sim/narrative';
import { generateSyllableName, hashString, PRNG } from '../sim/prng';
import type { GalaxyData, Moon, MoonUse, Planet, SpaceStation, SpaceStationType, StarSystem } from '../types/galaxy';
import { buildStyle, circle, hex, line, mix, path, shape, smoothPath, STYLE_NOTES, type BuildStyle, type Plan, type Point, type Spot } from './plan';

/** Deck plans of stations in orbit and of bases on moons. */

const SIZE = 1000;
const MID = SIZE / 2;

type Room = [name: string, note: string];

/** What people need to live anywhere without air, each with the rooms that serve as well. A place always has all of them. */
const NEEDS: [Room, RegExp][] = [
  [['Crew quarters', 'Hot-bunked berths across three watch shifts'], /quarters|barracks|bunk|dormitory/i], [['Washrooms', 'Showers, basins, and metered recycled water'], /washroom/i], [['Mess hall', 'Cafeteria and ration dispenser deck'], /mess/i],
  [['Galley', 'Protein vats, ovens, and a guarded spice locker'], /galley|kitchen/i], [['Infirmary', 'Two trauma bays and a surgical autodoc'], /infirmary/i], [['Life support', 'Primary air scrubbers and water recyclers'], /life support/i],
  [['Reactor', 'Shielded fusion core under restricted access'], /reactor|power room/i], [['Stores', 'Six-month consumable reserves and dry cargo'], /\bstores\b/i],
];
/** What most places have, and what each kind has besides. The first room of a kind is its heart. */
const COMMON: Room[] = [
  ['Security post', 'Armory locker and four holding cells'], ['Hydroponics', 'Algae vats and pressurized crop bays'], ['Workshop', 'Machine shop and hull repair fabrication bay'],
  ['Escape pods', 'Lifeboat hatches checked every watch'], ['Laundry', 'Steam presses and a permanent queue'],
];

interface Kind {
  label: string;
  rooms: Room[];
  layout: 'wheel' | 'spine';
  arms: number;
}

const STATIONS: Record<SpaceStationType, Kind> = {
  Starport: { label: 'Starport', layout: 'wheel', arms: 6, rooms: [['Traffic control', 'System-wide approach radar and docking clearance'], ['Main concourse', 'Commercial stalls, ticket kiosks, and transit gates'], ['Customs hall', 'Cargo inspection scanners and bonded holding cages'], ['Freight decks', 'Automated cargo cranes and stacked container bays'], ['Spacer bar', 'Cheap synth-liquor and job boards for freelance crews'], ['Shipyard cradle', 'External repair gantry with a refit hull in drydock'], ['Quarantine', 'Pressurized bio-isolation ward for incoming ships'], ['Diplomatic wing', 'Consulate offices and secured comms suites'], ['Transit hotel', 'Short-term sleep pods and crew berths']] },
  Citadel: { label: 'Fortress', layout: 'wheel', arms: 8, rooms: [['Command center', 'Tactical holotable and fleet fire-control consoles'], ['Armory', 'Heavy weapons vault under dual-officer lock'], ['Barracks', 'Garrison berths and rapid-response suit lockers'], ['Main battery', 'Heavy railgun turret mounts and magazine feeds'], ['Shield generator', 'Capacitor banks and field emitters'], ['Fighter bays', 'Launch tubes kept at ninety-second scramble readiness'], ['Brig', 'Reinforced detention cells for military prisoners'], ['Officers’ mess', 'Restricted dining hall and briefing lounge'], ['Drill deck', 'Zero-g boarding and combat training bay']] },
  ResearchArray: { label: 'Research station', layout: 'spine', arms: 3, rooms: [['Observatory core', 'Deep-space sensor array and telemetry processors'], ['Clean laboratory', 'Positive-pressure cleanroom requiring full hazard suits'], ['Specimen vault', 'Cryogenic and bio-containment storage units'], ['Data archive', 'Cold-storage server racks and survey backups'], ['Test chamber', 'Reinforced blast bay scarred from propulsion trials'], ['Briefing room', 'Peer review theater and project review terminals'], ['Isolation wing', 'Bulkhead-sealed module offline since a containment breach'], ['Signals room', 'Continuous-watch communications and decryption deck']] },
  MiningHub: { label: 'Mining station', layout: 'spine', arms: 4, rooms: [['Ore crusher', 'Heavy rock-grinding mill sending vibrations through the frame'], ['Smelter', 'High-temperature ore furnace and slag ejectors'], ['Tug hangar', 'Bays for battered ore haulers and mining pods'], ['Pay office', 'Armored teller window handling crew scrip and payroll'], ['Union hall', 'Labor steward offices and contract negotiation room'], ['Drill stores', 'Heavy boring heads and industrial spare parts'], ['Tether lift', 'Cable elevator descending to the surface mine'], ['Rec room', 'Off-shift lounge with crowded card tables']] },
  EnergyHarvester: { label: 'Energy station', layout: 'spine', arms: 6, rooms: [['Collector control', 'Tracking consoles aligning solar arrays toward the star'], ['Capacitor hall', 'High-voltage storage banks behind warning cages'], ['Beam emitter', 'Microwave transmission dish beaming power down-well'], ['Coolant plant', 'Cryogenic circulation pumps and frosted heat exchangers'], ['Sail loft', 'Storage bays holding folded reflector foil assemblies'], ['Storm shelter', 'Lead-lined refuge for solar flare events'], ['Monitoring deck', 'Grid load telemetry and thermal readout consoles']] },
  JumpGate: { label: 'Jump gate', layout: 'wheel', arms: 2, rooms: [['Aperture control', 'Gate synchronization consoles and transit locks'], ['Anchor engines', 'Station-keeping thrusters stabilizing the ring frame'], ['Queue office', 'Transit scheduling and toll assessment desks'], ['Transit chapel', 'Multi-denominational prayer alcove for outbound travelers'], ['Unclaimed freight', 'Storage locker for impounded or abandoned cargo'], ['Navigators’ office', 'Restricted plotting room for licensed jump pilots'], ['Arrivals hall', 'Decontamination gates and medical triage for jump sickness']] },
  DysonSwarm: { label: 'Swarm control', layout: 'spine', arms: 8, rooms: [['Swarm control', 'Orbital telemetry deck coordinating collector mirrors'], ['Mirror foundry', 'Automated fabrication line stamping collector panels'], ['Shade decks', 'Heavily shielded crew quarters facing away from the star'], ['Drone bay', 'Maintenance hangars servicing external repair drones'], ['Power exchange', 'Commercial grid routing terawatt-scale energy leases'], ['Heat sink', 'Primary radiator fins venting excess thermal load']] },
};

const BASES: Record<MoonUse, Room[]> = {
  mine: [['Pit head', 'Heavy cargo hoists dropping into subsurface galleries'], ['Ore depot', 'Stockpiled raw ore awaiting orbital shuttle pickup'], ['Shift office', 'Roster boards, air-tank logs, and casualty tallies'], ['Bunkhouse', 'Pressurized barracks packing six miners per bay'], ['Blasting magazine', 'Seismic charges stored behind triple blast doors']],
  shipyard: [['Dry dock', 'Floodlit gantry framing an exposed hull keel'], ['Plate mill', 'Stamping presses producing standardized hull plating'], ['Drafting vault', 'Secured blueprint terminals and structural schematics'], ['Engine test stand', 'Reinforced thruster mounts anchored to bedrock'], ['Launch control', 'Telemetry room managing slipway liftoffs']],
  prison: [['Control tower', 'Armored guard post overlooking all cellblock airlocks'], ['Cell block A', 'Minimum-security holding bays for short sentences'], ['Cell block B', 'Maximum-security cells for long-term convicts'], ['Solitary block', 'Windowless isolation cells with locked bulkhead doors'], ['Labor yard', 'Vacuum-suit quarry where inmates break regolith'], ['Visitors’ lock', 'Reinforced glass booths with monitored intercoms'], ['Service conduit', 'Unmonitored ventilation shaft used for contraband']],
  monastery: [['Sanctuary', 'Vaulted main hall kept under strict silence'], ['Scriptorium', 'Climate-controlled archive preserving pre-colonial records'], ['Cloister', 'Pressurized hydroponic courtyard lit by full-spectrum lamps'], ['Pilgrim hostel', 'Spartan dormitory bunks for visiting travelers'], ['Reliquary', 'Reinforced vault holding ceremonial artifacts'], ['Resonance chamber', 'Sub-floor acoustic chimes felt through the rock']],
  resort: [['Grand atrium', 'Pressurized botanical dome under low lunar gravity'], ['Casino floor', 'High-stakes gaming tables and private credit cages'], ['Thermal baths', 'Heated mineral pools and discreet meeting alcoves'], ['Private suites', 'Soundproofed VIP quarters booked under aliases'], ['Dome terrace', 'Observation lounge overlooking the primary planet'], ['Service tunnels', 'Sub-floor corridors for maintenance crews and supplies']],
  observatory: [['Main telescope', 'Optical and radio dish aimed at deep-space sectors'], ['Sensor archive', 'Vaulted data storage holding centuries of sky surveys'], ['Optics lab', 'Low-light calibration bay lit by red lamps'], ['Computing hall', 'Legacy mainframe arrays processing spectral data'], ['Dormitory', 'Blackout-shuttered quarters for night-shift astronomers']],
  freeport: [['Trading floor', 'Unregulated exchange for salvage and black-market cargo'], ['Dockmaster', 'Collects landing fees in cash and logs no manifests'], ['Bonded warehouse', 'Locked storage bays for unmanifested transit goods'], ['Currency exchange', 'Brokers swapping foreign scrip and bullion'], ['Fighting pit', 'Makeshift arena running unlicensed prize bouts'], ['Forger’s stall', 'Back-alley shop producing fake transponders and IDs']],
  hidden: [['Command bunker', 'Unlisted operations center shielded against orbital scans'], ['Listening post', 'Signals-intelligence array tapping nearby jump relays'], ['Weapons vault', 'Stockpile of heavy munitions and boarding gear'], ['Holding room', 'Soundproofed interrogation cell with stripped furnishings'], ['Scuttling rig', 'Wired demolition charges set to collapse the base'], ['Escape shuttle', 'Fueled courier boat kept on standby in a concealed bay']],
};

/** What sort of place a station is, and how its decks are joined. */
export const stationKind = (type: SpaceStationType): Pick<Kind, 'label' | 'layout'> => STATIONS[type] ?? STATIONS.Starport;

export function stationPlan(g: GalaxyData, system: StarSystem, station: SpaceStation): Plan {
  const kind = STATIONS[station.type] ?? STATIONS.Starport;
  const owner = g.empires.find((e) => e.id === station.empireId);
  const target = system.planets.find((p) => p.id === station.targetPlanetId);
  return draw(g, station.id, station.name, `${kind.label} in the ${system.name} system${target ? `, above ${target.name}` : ''}`, kind.rooms, kind.layout, kind.arms, station.empireId, station.type, [
    ['Held by', owner?.name ?? 'Independent'],
  ]);
}

export function moonBasePlan(g: GalaxyData, planet: Planet, moon: Moon): Plan | null {
  if (!moon.use) return null;
  const owner = g.empires.find((e) => e.id === planet.colonyEmpireId);
  return draw(g, moon.id, moon.useName ?? moon.name, `${MOON_USES[moon.use].label} on ${moon.name}, moon of ${planet.name}`, BASES[moon.use], 'spine', 2, planet.colonyEmpireId, 'base', [
    ['Held by', owner?.name ?? 'Independent'],
    ...(moon.useSince !== undefined ? [['Since', `Year ${moon.useSince}`] as [string, string]] : []),
  ]);
}

function draw(
  g: GalaxyData, id: string, title: string, subtitle: string, special: Room[], layout: 'wheel' | 'spine', arms: number,
  empireId: string | null, type: SpaceStationType | 'base', facts: [string, string][]
): Plan {
  const rng = new PRNG(hashString(`${id}|decks`));
  const nation = g.empires.find((e) => e.id === empireId) ?? null;
  const species = g.species.find((s) => s.id === nation?.speciesId) ?? null;
  const style = buildStyle(species, nation);
  const tint = hex(nation?.color, '#94a3b8');
  const big = type === 'base' ? 0 : Math.min(1, (nation?.techLevel ?? 6) / 30);
  // What the place is for, what its people cannot do without, and as much else as there is space for
  const vital = NEEDS.filter(([, as]) => !special.some(([name]) => as.test(name))).map(([room]) => room);
  const own = [...rng.shuffle(special.slice(1)), ...rng.shuffle([...COMMON])].slice(0, Math.max(4, 11 + Math.round(big * 4) - vital.length));
  if (nation && own.length > 3) own[own.length - 1] = [`${generateSyllableName(rng)} Memorial`, `Commemorates ${shortNationName(nation.name)} war dead`];
  const rooms: Room[] = [special[0], ...rng.shuffle([...vital, ...own])];

  const hull = '#38445c', wall = '#0c1220', floor = '#55657f';
  const lines = `stroke="${wall}" stroke-width="3" stroke-linejoin="round"`;
  const art: string[] = [`<rect width="${SIZE}" height="${SIZE}" fill="${type === 'base' ? '#3d3c42' : '#070b16'}"/>`];
  for (let i = 0; i < 130; i++) {
    if (type === 'base') art.push(circle(rng.range(0, SIZE), rng.range(0, SIZE), rng.range(4, 46), rng.chance(0.5) ? '#36353b' : '#47464d'));
    else art.push(circle(rng.range(0, SIZE), rng.range(0, SIZE), rng.range(0.6, 1.8), '#ffffff', `opacity="${(0.2 + rng.next() * 0.5).toFixed(2)}"`));
  }
  const spots: Spot[] = [];
  const put = (room: Room, x: number, y: number, main = false) =>
    spots.push({ id: `room${spots.length}`, name: room[0], note: room[1], x: Math.round(x), y: Math.round(y), main });
  const closed = (pts: Point[]) => (style === 'grown' ? smoothPath(pts) : path(pts));
  const shade = () => mix(floor, rng.chance(0.5) ? '#ffffff' : '#0c1220', rng.next() * 0.16);
  const polar = (r: number, a: number): Point => [MID + Math.cos(a) * r, MID + Math.sin(a) * r];
  /** Furniture, so that rooms read as rooms */
  const furnish = (x: number, y: number, a: number, size: number) => {
    for (const [u, v] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) {
      const [p, q] = [u * size * 0.7, v * size];
      const [cx, cy] = [x + p * Math.cos(a) - q * Math.sin(a), y + p * Math.sin(a) + q * Math.cos(a)];
      const [w, h] = [size * rng.range(0.14, 0.3), size * rng.range(0.1, 0.2)];
      art.push(shape(path([[-w, -h], [w, -h], [w, h], [-w, h]].map(([m, n]) => [cx + m * Math.cos(a) - n * Math.sin(a), cy + m * Math.sin(a) + n * Math.cos(a)])), '#8b9bb5', 'opacity="0.55"'));
    }
  };

  if (layout === 'wheel') {
    const inner = Math.max(3, Math.min(5, Math.floor((rooms.length - 1) * 0.35)));
    const outer = rooms.length - 1 - inner;
    const [r0, r1, r2, r3, r4] = [74, 96, 200, 236, 356];
    /** Sides of the rings: smooth for some builders, a polygon for others */
    const steps = style === 'machined' ? 8 : style === 'carved' ? 6 : style === 'plated' ? 8 : 48;
    const ringPath = (r: number) => path(Array.from({ length: steps }, (_, i) => polar(r, (i / steps) * Math.PI * 2 + Math.PI / steps)));
    // Docking arms
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI * 2 + (style === 'winged' ? 0.25 : 0);
      const long = type === 'JumpGate' ? 60 : 96;
      const across = (r: number, w: number, side: number): Point => {
        const [x, y] = polar(r, a);
        return [x - Math.sin(a) * w * side, y + Math.cos(a) * w * side];
      };
      const w = type === 'Citadel' ? 40 : 15;
      const tip = type === 'Citadel' ? 12 : style === 'winged' ? 5 : w;
      art.push(shape(closed([across(r4 - 25, w, 1), across(r4 + long, tip, 1), across(r4 + long, tip, -1), across(r4 - 25, w, -1)]), hull, lines));
      if (type === 'Citadel') art.push(`<path d="${line([polar(r4 + 30, a), polar(r4 + long + 30, a)])}" stroke="#aab8d0" stroke-width="8"/>`);
      else {
        // Ships at the dock
        for (const side of [-1, 1]) {
          if (rng.chance(0.3)) continue;
          const [x, y] = across(r4 + long * 0.55, 34, side);
          const ship: Point[] = [[26, 0], [6, 9], [-22, 9], [-26, 0], [-22, -9], [6, -9]];
          art.push(shape(closed(ship.map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)])), mix(tint, '#1a2233', 0.35), lines));
        }
      }
    }
    const sector = (from: number, to: number, a: number, b: number): Point[] => {
      const n = Math.max(3, Math.round((b - a) * 8));
      const pts: Point[] = [];
      for (let i = 0; i <= n; i++) pts.push(polar(to, a + ((b - a) * i) / n));
      for (let i = n; i >= 0; i--) pts.push(polar(from, a + ((b - a) * i) / n));
      return pts;
    };
    art.push(shape(ringPath(r4 + 12), hull, `stroke="${tint}" stroke-width="4"`), shape(ringPath(r3 - 6), '#0f1626', lines), shape(ringPath(r2 + 12), hull, lines));
    // Spokes join the rings
    const spokes = Math.max(3, inner);
    for (let i = 0; i < spokes; i++) {
      const a = ((i + 0.5) / spokes) * Math.PI * 2;
      art.push(`<path d="${line([polar(r1, a), polar(r3 + 8, a)])}" stroke="${wall}" stroke-width="26"/><path d="${line([polar(r1, a), polar(r3 + 8, a)])}" stroke="#7587a5" stroke-width="18"/>`);
    }
    const ring = (count: number, from: number, to: number, first: number) => {
      for (let i = 0; i < count; i++) {
        const [a, b] = [(i / count) * Math.PI * 2, ((i + 1) / count) * Math.PI * 2];
        const gap = 5 / to;
        art.push(shape(path(sector(from, to, a + gap, b - gap)), shade(), lines));
        const mid = polar((from + to) / 2, (a + b) / 2);
        furnish(mid[0], mid[1], (a + b) / 2, (to - from) * 0.36);
        // A door onto the inner corridor
        art.push(circle(...polar(from, (a + b) / 2), 5, '#fbbf24'));
        put(rooms[first + i], mid[0], mid[1]);
      }
    };
    put(rooms[0], MID, MID, true);
    ring(inner, r1, r2, 1);
    ring(outer, r3, r4, 1 + inner);
    art.push(circle(MID, MID, r1 - 3, '#7587a5', lines), circle(MID, MID, r0, mix(tint, '#1a2233', 0.45), lines));
    if (type === 'JumpGate') art.push(circle(MID, MID, 470, 'none', `stroke="${tint}" stroke-width="16" opacity="0.8"`), circle(MID, MID, 470, 'none', 'stroke="#dff1ff" stroke-width="3" stroke-dasharray="4 22"'));
  } else {
    // A long corridor with rooms on both sides
    const side = Math.ceil((rooms.length - 1) / 2);
    const step = Math.min(150, 700 / side);
    const long = side * step;
    const x0 = MID - long / 2 + 40;
    // What the station is for hangs off the outside
    for (let i = 0; i < arms; i++) {
      const up = i % 2 ? 1 : -1;
      const x = x0 + (Math.floor(i / 2) + 0.5) * (long / Math.ceil(arms / 2));
      art.push(`<path d="${line([[x, MID], [x, MID + up * 330]])}" stroke="#7587a5" stroke-width="10"/>`);
      if (type === 'ResearchArray') {
        art.push(circle(x, MID + up * 350, 74, '#9fb2cd', lines), circle(x, MID + up * 350, 56, '#c9d7ea'), circle(x, MID + up * 350, 9, wall));
      } else if (type === 'EnergyHarvester' || type === 'DysonSwarm') {
        for (const s of [-1, 1]) art.push(shape(path([[x + s * 8, MID + up * 235], [x + s * 72, MID + up * 235], [x + s * 72, MID + up * 440], [x + s * 8, MID + up * 440]]), '#24477e', `stroke="#7fb0ee" stroke-width="3"`), `<path d="${[0, 1, 2, 3].map((k) => line([[x + s * 8, MID + up * (270 + k * 42)], [x + s * 72, MID + up * (270 + k * 42)]])).join('')}" stroke="#7fb0ee" stroke-width="1.5"/>`);
      } else if (type === 'MiningHub') {
        art.push(shape(closed([[x - 58, MID + up * 270], [x + 58, MID + up * 270], [x + 38, MID + up * 400], [x - 38, MID + up * 400]]), '#6d5a45', lines), circle(x, MID + up * 330, 26, '#3c3127', lines));
      } else if (type === 'base') {
        art.push(circle(x, MID + up * 330, 62, '#7c8696', lines), circle(x, MID + up * 330, 44, '#4d5663'), `<path d="${line([[x - 24, MID + up * 330], [x + 24, MID + up * 330]])}${line([[x, MID + up * 330 - 24], [x, MID + up * 330 + 24]])}" stroke="#fbbf24" stroke-width="4"/>`);
      }
    }
    const box = (x: number, y: number, w: number, h: number): Point[] => {
      if (style === 'carved') return [[x + 14, y], [x + w - 14, y], [x + w, y + h / 2], [x + w - 14, y + h], [x + 14, y + h], [x, y + h / 2]];
      if (style === 'winged') return [[x + 16, y], [x + w + 8, y], [x + w - 8, y + h], [x, y + h]];
      if (style === 'grown') return [[x, y + h * 0.1], [x + w * 0.5, y - h * 0.08], [x + w, y + h * 0.1], [x + w * 1.04, y + h * 0.5], [x + w, y + h * 0.95], [x + w * 0.5, y + h * 1.08], [x, y + h * 0.95], [x - w * 0.04, y + h * 0.5]];
      return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    };
    rooms.slice(1).forEach((room, i) => {
      const up = i % 2 ? 1 : -1;
      const deep = rng.range(112, 158);
      const x = x0 + Math.floor(i / 2) * step, y = up < 0 ? MID - 26 - deep : MID + 26;
      art.push(shape(closed(box(x + 3, y, step - 6, deep)), hull, `stroke="${wall}" stroke-width="12" stroke-linejoin="round"`), shape(closed(box(x + 8, y + 5, step - 16, deep - 10)), shade()));
      furnish(x + step / 2, y + deep / 2, 0, Math.min(step, deep) * 0.42);
      art.push(circle(x + step / 2, MID + up * 26, 5, '#fbbf24'));
      put(room, x + step / 2, y + deep / 2);
    });
    const [head, tail] = [x0 - 110, x0 + long + 20];
    art.push(shape(closed([[x0 - 20, MID - 23], [tail, MID - 23], [tail + 18, MID], [tail, MID + 23], [x0 - 20, MID + 23]]), '#7587a5', lines));
    const nose: Point[] = style === 'plated' || style === 'winged'
      ? [[head - 60, MID], [head + 30, MID - 82], [x0 - 8, MID - 50], [x0 - 8, MID + 50], [head + 30, MID + 82]]
      : [[head - 30, MID - 44], [head + 20, MID - 84], [x0 - 14, MID - 60], [x0 - 14, MID + 60], [head + 20, MID + 84], [head - 30, MID + 44]];
    art.push(shape(closed(nose), mix(tint, '#1a2233', 0.45), `stroke="${tint}" stroke-width="4" stroke-linejoin="round"`));
    spots.unshift({ id: 'heart', name: rooms[0][0], note: rooms[0][1], x: Math.round(head + 30), y: MID, main: true });
  }

  return { title, subtitle, width: SIZE, height: SIZE, art: art.join(''), spots, facts: [...facts, ['Architecture', STYLE_NOTES[style as BuildStyle]]] };
}
