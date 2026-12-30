import { describe, expect, it } from 'vitest';
import type { PartyShip, PlanetBiome } from '../types/galaxy';
import { generateGalaxy } from '../sim/generator';
import { startParty, patchParty } from '../gm/party';
import { playerView } from '../edit/playerView';
import { parseGalaxyJSON } from '../export/exporters';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { barriers } from './barriers';
import { sceneOf } from './maps';
import { FINE, keepPicture, packBits, planOf, shipAt, type Picture } from './own';
import { guessBow, guessColumns, readShip, readVtt, touchUp, traceShip, trim } from './ownPlan';
import { DAMAGES, type Damage } from './ownCrash';
import { painter } from './render';
import { reach } from './stage';
import { crashMaps, starMaps } from './subjects';
import { universalVTT } from './tabletop';

/** A picture of a ship 24 squares long and 8 wide with its bow to the right, among stars. */
const W = 30, H = 14, PX = 12;
const shipHere = (x: number, y: number) => x > 3 && x < 27 && Math.abs(y - 7) < (x > 19 ? 4 - (x - 19) * 0.42 : 4);
function drawn(empty: [number, number, number, number] = [6, 8, 18, 255]): Picture {
  const w = W * PX, h = H * PX, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(shipHere((x + 0.5) / PX, (y + 0.5) / PX) ? [150, 60, 50, 255] : empty[3] && (x * 7 + y * 13) % 401 === 0 ? [250, 250, 255, 255] : empty, (y * w + x) * 4);
  return { w, h, data };
}
const text = (more: object = {}) => JSON.stringify({
  format: 0.3, resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: W, y: H }, pixels_per_grid: PX }, image: 'iVBORw0KGgo=',
  line_of_sight: [[{ x: 4, y: 4 }, { x: 24, y: 4 }, { x: 24, y: 10 }, { x: 4, y: 10 }, { x: 4, y: 4 }], [{ x: 12, y: 4 }, { x: 12, y: 6 }], [{ x: 12, y: 7 }, { x: 12, y: 10 }]],
  portals: [{ position: { x: 12, y: 6.5 }, bounds: [{ x: 12, y: 6 }, { x: 12, y: 7 }], rotation: 1.57, closed: true }],
  lights: [{ position: { x: 8, y: 7 }, range: 6, intensity: 1, color: 'ff88ccff', shadows: true }], ...more,
});
function shipOf(walls: boolean, id = 'one'): PartyShip {
  const vtt = readVtt(text()), part = trim(traceShip(drawn(), W, H, 'picture', 0.07, []), W, H)!;
  return { id: `${id}${walls}`, name: 'Wayward Star', w: part.w, h: part.h, bow: guessBow(part), picture: 'data:image/png;base64,iVBORw0KGgo=', outline: packBits(part.outline), plate: '#96403a', walls: walls ? vtt.walls.map((q) => ({ ...q, line: q.line.map((v, i) => v - (i % 2 ? part.y : part.x)) as typeof q.line })) : [], lights: walls ? [{ x: 8 - part.x, y: 7 - part.y, r: 6, power: 1, color: '#88ccff' }] : [] };
}
const set = (seed: string, biome: PlanetBiome) => ({ seed, title: 'Down', about: '', facts: [], style: 'built' as const, tint: '#3f7fd0', wear: 0.9, time: 'day' as const, land: { biome, wet: 1, airless: biome === 'Barren' } });

describe('ships from uploaded maps', () => {
  it('finds the ship in its picture, its size in squares, and its bow', () => {
    for (const empty of [[6, 8, 18, 255], [0, 0, 0, 0]] as const) {
      const part = trim(traceShip(drawn([...empty]), W, H, 'picture', empty[3] ? 0.07 : 0, []), W, H)!;
      expect([part.x, part.y, part.w, part.h]).toEqual([3, 3, 24, 8]);
      expect(guessBow(part)).toBe(1);
      let right = 0;
      for (let y = 0; y < part.h * FINE; y++) for (let x = 0; x < part.w * FINE; x++) if (!!part.outline[y * part.w * FINE + x] === shipHere(part.x + (x + 0.5) / FINE, part.y + (y + 0.5) / FINE)) right++;
      expect(right / part.outline.length).toBeGreaterThan(0.98);
    }
    // A planet beside it can be painted out by hand, and a part that was missed painted in
    const bits = traceShip(drawn(), W, H, 'picture', 0.07, []);
    expect(trim(touchUp(bits, W, H, [{ x: 3, y: 7, r: 5, add: false }]), W, H)!.x).toBe(6);
    expect(trim(touchUp(bits, W, H, [{ x: 1.5, y: 7, r: 1.5, add: true }]), W, H)).toMatchObject({ x: 0, w: 27 });
    // An empty picture holds no ship
    expect(trim(traceShip({ w: 40, h: 40, data: new Uint8ClampedArray(6400) }, 10, 10, 'picture', 0, []), 10, 10)).toBeNull();
    expect([guessColumns('Rocinante 24x12', 2400, 1200), guessColumns('ship', 2800, 1400), guessColumns('map 99x3', 3000, 1000)]).toEqual([24, 20, 30]);
  });

  it('tells a ship from planets, plants, and tiles behind it, and takes the fire off its engines', () => {
    const w = W * PX, h = H * PX, wave = (x: number, y: number) => Math.sin(x * 0.31 + Math.sin(y * 0.23) * 2) * Math.cos(y * 0.27);
    const seam = (x: number, y: number) => (x % 24 < 2 || y % 18 < 2 ? 0.6 : 1);
    const behind: Record<string, (x: number, y: number) => number[]> = {
      planet: (x, y) => (Math.hypot(x - w * 0.85, y - h * 1.05) < h * 0.5 ? [190 + 30 * wave(x, y), 130, 80] : [8, 10, 24]),
      plants: (x, y) => [60 + 25 * wave(x, y), 100 + 40 * wave(y, x), 45],
      tiles: (x, y) => (x % 36 < 2 || y % 36 < 2 ? [50, 52, 56] : [96, 102, 110]),
    };
    for (const [name, back] of Object.entries(behind)) for (const dark of [false, true]) for (const clear of [false, true]) {
      const data = new Uint8ClampedArray(w * h * 4), fire = (x: number, y: number) => { const u = (3 - x) / 2.4, v = Math.abs(y - 7) / (0.9 * (1 - u * 0.7)); return u > 0 && u < 1 ? Math.max(0, 1 - v * v) * (1 - u * u) : 0; };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const at: [number, number] = [(x + 0.5) / PX, (y + 0.5) / PX], hull = shipHere(...at), k = Math.min(1, fire(...at) * 1.6), b = back(x, y), c = hull ? (dark ? [52, 40, 62] : [170, 60, 50]).map((v) => v * seam(x, y)) : b.map((v, i) => v * (1 - k) + [160, 225, 255][i] * k);
        data.set([...c, clear && !hull && k < 0.2 ? 0 : 255], (y * w + x) * 4);
      }
      const bits = traceShip({ w, h, data }, W, H, 'picture', clear ? 0 : 0.07, []);
      let both = 0, any = 0, lit = 0;
      for (let y = 0; y < H * FINE; y++) for (let x = 0; x < W * FINE; x++) { const at: [number, number] = [(x + 0.5) / FINE, (y + 0.5) / FINE], a = shipHere(...at), b = !!bits[y * W * FINE + x]; if (a && b) both++; if (a || b) any++; if (b && fire(...at) > 0.5) lit++; }
      expect([name, dark, clear, both / any > 0.94, lit]).toEqual([name, dark, clear, true, 0]);
    }
  });

  it('reads walls, doors, and lights from a Universal VTT file and turns away what is not one', () => {
    const v = readVtt(text());
    expect([v.w, v.h, v.walls.filter((q) => q.kind === 'wall').length, v.walls.filter((q) => q.kind === 'door').length]).toEqual([30, 14, 6, 1]);
    expect(v.lights).toEqual([{ x: 8, y: 7, r: 6, power: 1, color: '#88ccff' }]);
    expect(trim(traceShip(drawn(), W, H, 'walls', 0, v.walls), W, H)).toMatchObject({ x: 3, y: 3, w: 22, h: 8 });
    for (const bad of ['nothing', '[]', '{}', 'null', text({ image: 'PHN2Zz4=' }), text({ resolution: { map_size: { x: 'a', y: 4 } } })]) expect(() => readVtt(bad)).toThrow(/^This file/);
    expect(readVtt(text({ line_of_sight: [[{ x: null }, 3], 'x', null], portals: 7, lights: [null, { position: { x: 1, y: 1 }, color: '"><script>' }] }))).toMatchObject({ walls: [], lights: [{ color: '#ffe2b0' }] });
    // The files this app writes come back with everything in them
    const own = sceneOf({ set: { ...set('v', 'Desert'), land: undefined, planet: '#a86f4a' }, make: { kind: 'ship', role: 'corvettes', deck: 'whole' } }), back = readVtt(universalVTT(own, 'iVBOR', 70, true));
    expect([back.w, back.h]).toEqual([own.w, own.h]);
    expect(back.walls.filter((q) => q.kind === 'door').length).toBe(barriers(own).filter((b) => b.kind === 'door' || b.kind === 'locked').length);
  });

  it('lays the ship out whole or broken, on the grid it came with, with a way in', () => {
    const biomes: PlanetBiome[] = ['Continental', 'Desert', 'Barren', 'Ecumenopolis', 'GasGiant', 'Ocean'];
    biomes.forEach((biome, i) => {
      for (const damage of Object.keys(DAMAGES) as Damage[]) for (const walls of [true, false]) {
        const ship = { ...shipOf(walls, damage), bow: (i % 4) as PartyShip['bow'], id: `${biome}${walls}` }, s = sceneOf({ set: set(`c${i}`, biome), make: { kind: 'crash', role: 'corvettes', own: planOf(ship), damage } }), { lost, whole } = reach(s);
        expect(lost).toEqual([]);
        expect(whole).toBeGreaterThan(0.6);
        expect(s.own!.pieces.length).toBe(damage === 'broken' && biome !== 'GasGiant' ? 2 : 1);
        expect(s.spots.map((p) => p.name)).toEqual(expect.arrayContaining(['Wayward Star', 'Breach']));
        const bars = barriers(s);
        expect(bars.every((b) => b.line.every(Number.isFinite))).toBe(true);
        expect(bars.filter((b) => b.kind === 'wall').length).toBeGreaterThan(3);
        // Straight walls on the lines of the old grid are on lines of the new one
        if (walls) for (const { line: [a, b, c, d] } of s.own!.lines) expect(Math.min(Math.abs(a - Math.round(a)) + Math.abs(c - Math.round(c)), Math.abs(b - Math.round(b)) + Math.abs(d - Math.round(d)))).toBeLessThan(1e-6);
        // No wall is left standing in the air where the hull is gone
        for (const { kind, line: [a, b, c, d] } of s.own!.lines) if (kind === 'wall') expect(shipAt(s.own!, (a + c) / 2, (b + d) / 2).torn).toBeLessThan(0.35);
      }
    });
  });

  it('paints the ship in the colors of its own picture', () => {
    const ship = shipOf(false, 'paint'), s = sceneOf({ set: set('p', 'Arctic'), make: { kind: 'crash', role: 'corvettes', own: planOf(ship), damage: 'light' } });
    const redness = () => { const t = painter(s).paint(0, 0, s.w, s.h, 5); let red = 0; for (let i = 0; i < t.data.length; i += 4) if (t.data[i] > t.data[i + 1] * 1.5) red++; return red / (t.width * t.height); };
    const plain = redness();
    const all = drawn(), w = ship.w * PX, h = ship.h * PX, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([40, 60, 200, 255], (y * w + x) * 4);
    expect(all.w).toBe(W * PX);
    keepPicture(ship.id, { w, h, data });
    expect(plain).toBeGreaterThan(0.05);
    expect(redness()).toBeLessThan(plain / 3);
  });

  it('puts the party’s ship at crash sites where the party is, keeps it with the galaxy, and hides it from players', () => {
    const g0 = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'own-ship', systemsPerSubSector: 3, historyYears: 300 }), system = g0.systems.find((q) => q.planets.some((p) => p.biome !== 'GasGiant'))!, other = g0.systems.find((q) => q.id !== system.id && q.planets.length)!;
    const alone = startParty(g0, system.id), g = patchParty(alone, { ship: shipOf(true) }), sites = (x: typeof g, at: typeof system) => starMaps(x, at).flatMap((q) => q.maps).filter((m) => m.label === 'Crash site');
    expect(sites(g, system).every((m) => m.ship?.first && m.ship.of.name === 'Wayward Star')).toBe(true);
    expect(sites(g, other).every((m) => m.ship && !m.ship.first)).toBe(true);
    expect(sites(alone, system).every((m) => m.ship === null)).toBe(true);
    expect(crashMaps(g, system)[0].maps.map((m) => m.label)).toEqual(system.planets.map((p) => p.name));
    const saved = parseGalaxyJSON(JSON.stringify(g));
    expect(saved.party!.ship).toEqual(g.party!.ship);
    expect(playerView(g).party!.ship).toBeUndefined();
    for (const bad of [{ picture: 'https://example.com/a.png' }, { picture: 'data:image/svg+xml;base64,AAAA' }, { w: 4000 }, { w: 7.5 }, { bow: 9 }, { plate: 'red' }, { outline: '%%' }, { outline: 'AAAA' }, { name: 4 }]) expect(readShip({ ...shipOf(true), ...bad })).toBeUndefined();
  });
});
