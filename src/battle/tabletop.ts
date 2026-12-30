import { barriers, things, type Barrier } from './barriers';
import type { Lamp } from './light';
import type { Scene } from './scene';

/** Battle maps in the formats of virtual tabletops, with their walls, doors, and lights in place. */

const point = (x: number, y: number) => ({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
const channel = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
const hexOf = (l: Lamp) => { const top = Math.max(...l.color, 0.01); return l.color.map((v) => channel(v / top)).join(''); };

/** Lamps strong enough to matter, without the glimmer of every console: tabletops slow down with hundreds of lights. */
const lampsOf = (s: Scene) => s.lamps.filter((l) => l.x >= 0 && l.y >= 0 && l.x <= s.w && l.y <= s.h && (l.power >= 0.55 || l.r >= 5)).sort((a, b) => b.power * b.r - a.power * a.r).slice(0, 90);

/** The map as a Universal VTT file, which many tabletops read. `live` leaves the lighting to the tabletop. */
export function universalVTT(s: Scene, picture: string, px: number, live: boolean): string {
  const bars = barriers(s), lines = (...kinds: Barrier[]) => bars.filter((b) => kinds.includes(b.kind)).map(({ line: [a, b, c, d] }) => [point(a, b), point(c, d)]);
  return JSON.stringify({
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: s.w, y: s.h }, pixels_per_grid: px },
    line_of_sight: lines('wall', 'rock', 'secret'),
    objects_line_of_sight: things(s).map((t) => [...t, t[0]].map(([x, y]) => point(x, y))),
    portals: bars.filter((b) => b.kind === 'door' || b.kind === 'locked').map(({ line: [a, b, c, d] }) => ({ position: point((a + c) / 2, (b + d) / 2), bounds: [point(a, b), point(c, d)], rotation: a === c ? Math.PI / 2 : 0, closed: true, freestanding: false })),
    environment: { baked_lighting: !live, ambient_light: `ff${live ? channel(1 - s.air.dark * 0.85).repeat(3) : 'ffffff'}` },
    lights: lampsOf(s).map((l) => ({ position: point(l.x, l.y), range: l.r, intensity: live ? Math.min(1.5, 0.5 + l.power * 0.4) : 0.2, color: `ff${hexOf(l)}`, shadows: true })),
    image: picture,
  });
}

/** Foundry's restriction levels: nothing, one obstacle is seen into but not past, everything */
const NONE = 0, LIMITED = 10, NORMAL = 20;
const STOPS: Record<Barrier, { move: number; sight: number; light: number; sound: number }> = {
  wall: { move: NORMAL, sight: NORMAL, light: NORMAL, sound: NORMAL },
  rock: { move: NORMAL, sight: NORMAL, light: NORMAL, sound: NORMAL },
  door: { move: NORMAL, sight: NORMAL, light: NORMAL, sound: NORMAL },
  locked: { move: NORMAL, sight: NORMAL, light: NORMAL, sound: NORMAL },
  secret: { move: NORMAL, sight: NORMAL, light: NORMAL, sound: NORMAL },
  window: { move: NORMAL, sight: NONE, light: NONE, sound: NORMAL },
  rail: { move: NORMAL, sight: NONE, light: NONE, sound: NONE },
  crag: { move: NONE, sight: LIMITED, light: LIMITED, sound: NONE },
  thing: { move: NORMAL, sight: LIMITED, light: LIMITED, sound: NONE },
};
const DOOR_SOUNDS: Record<Scene['walls']['kind'], string> = { metal: 'futuristicFast', concrete: 'metal', stone: 'stoneBasic', ancient: 'stoneRocky', wood: 'woodBasic', flesh: 'slidingWood' };
const FLAMES = new Set(['fire', 'campfire', 'brazier', 'lantern', 'wreckengine', 'vent']), PULSES = new Set(['reactor', 'enginecore', 'holotable', 'obelisk', 'altar']);

export interface Measure { distance: number; units: string }

/**
 * A scene for Foundry VTT, versions 12 to 14, for "Import Data" on any scene. Foundry keeps pictures in files of
 * their own, so the scene only names the path at which it expects the picture.
 */
export function foundryScene(s: Scene, picture: string, px: number, live: boolean, { distance, units }: Measure): string {
  const at = (v: number) => Math.round(v * px), id = (kind: string, i: number) => `${kind}${String(i).padStart(16 - kind.length, '0')}`;
  const walls = barriers(s).map(({ kind, line }) => ({ kind, c: line.map(at) })).filter(({ c }) => c[0] !== c[2] || c[1] !== c[3]);
  return JSON.stringify({
    name: s.title,
    navigation: true,
    navName: '',
    background: { src: picture },
    // Version 14 keeps the picture on a level; earlier ones ignore this
    levels: [{ _id: 'defaultLevel0000', name: 'Ground', background: { src: picture, color: '#05070d' } }],
    width: s.w * px,
    height: s.h * px,
    padding: 0,
    backgroundColor: '#05070d',
    grid: { type: 1, size: px, color: '#000000', alpha: 0.3, distance, units },
    tokenVision: true,
    environment: {
      darknessLevel: live ? s.air.dark : 0,
      darknessLock: false,
      // Daylight reaches everywhere until dusk is well under way; inside ships and caves only lamps do
      globalLight: { enabled: !live || !!s.air.open, bright: false, darkness: { min: 0, max: 0.5 } },
    },
    walls: walls.map(({ kind, c }, i) => ({ _id: id('wall', i), c, ...STOPS[kind], dir: 0, door: kind === 'secret' ? 2 : kind === 'door' || kind === 'locked' ? 1 : 0, ds: kind === 'locked' ? 2 : 0, ...(kind === 'door' || kind === 'locked' || kind === 'secret' ? { doorSound: DOOR_SOUNDS[s.walls.kind] } : {}) })),
    lights: lampsOf(s).map((l, i) => ({
      _id: id('light', i), x: at(l.x), y: at(l.y), rotation: 0, walls: true, vision: false,
      // Painted light needs no second helping, but the lamps are there for whoever turns off the sun
      hidden: !live,
      config: {
        dim: Math.round(l.r * distance * 100) / 100, bright: Math.round(l.r * distance * 45) / 100, angle: 360, color: `#${hexOf(l)}`, alpha: Math.round(Math.min(0.5, 0.16 + l.power * 0.12) * 100) / 100, attenuation: 0.6, luminosity: 0.5,
        animation: FLAMES.has(l.kind ?? '') ? { type: 'torch', speed: 3, intensity: 3 } : PULSES.has(l.kind ?? '') ? { type: 'pulse', speed: 2, intensity: 2 } : { type: null, speed: 5, intensity: 5 },
      },
    })),
    notes: s.spots.map((p, i) => ({ _id: id('note', i), entryId: null, x: at(p.x), y: at(p.y), texture: { src: 'icons/svg/book.svg' }, iconSize: Math.max(32, Math.round(px * 0.45)), text: `${i + 1}. ${p.name}${p.note ? `\n${p.note}` : ''}`, fontSize: 24, textAnchor: 1, textColor: '#ffffff', global: true })),
  });
}

/** Where the picture is expected inside Foundry's user data */
export const FOUNDRY_FOLDER = 'aether-maps';
export const foundryHelp = (title: string, picture: string) => `${title}

How to add this map to Foundry VTT (versions 12 to 14)

1. Unpack this zip.
2. In Foundry, open the Scenes tab and create a scene with any name.
3. In its settings, open the file browser beside Background Image. In User Data, create a folder named "${FOUNDRY_FOLDER}" and upload ${picture} into it. Close both windows.
4. Right-click the scene in the Scenes tab, choose Import Data, and pick scene.json. This replaces the new scene.

The scene then has its picture, grid, walls, windows, doors, lights, and numbered notes in place.

If the background stays empty, your host keeps files under another address. Open the scene's settings and pick ${picture} as the background image. Everything else stays where it is.
`;
