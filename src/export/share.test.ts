import { describe, expect, it } from 'vitest';
import { buildTable, selectRows, TABLE_TABS, toCSV } from '../components/tables';
import { addMarker, patchSystem } from '../edit/operations';
import { playerView } from '../edit/playerView';
import { generateGalaxy } from '../sim/generator';
import { advanceHistory } from '../sim/history';
import { DEFAULT_TRAVEL, findRoute, formatDays, travelDays } from '../sim/routing';
import { editReducer, startHistory } from '../state/editHistory';
import { DEFAULT_GALAXY_CONFIG, DEFAULT_LAYERS } from '../types/galaxy';
import { buildGalaxySVG } from './exporters';
import { openShared, readShareHash, shareHash } from './share';

const config = { ...DEFAULT_GALAXY_CONFIG, seed: 'SHARE & 1', systemsPerSubSector: 2, historyYears: 1000, aggressionFactor: 0.8 };
const galaxy = generateGalaxy(config);

describe('share links', () => {
  it('recreates the same galaxy from the link', () => {
    const shared = readShareHash(`#${shareHash({ ...galaxy, style: { preset: 'parchment' } })}`)!;
    expect(shared.config).toEqual(config);
    const opened = openShared(shared);
    expect(opened.notice).toBeUndefined();
    expect(opened.galaxy.events).toEqual(galaxy.events);
    expect(opened.galaxy.style?.preset).toBe('parchment');
  });

  it('warns when the result differs, and refuses to link an edited map', () => {
    const shared = readShareHash(`#${shareHash(galaxy)}`)!;
    expect(openShared({ ...shared, check: 'other' }).notice).toMatch(/map file/);
    expect(shareHash({ ...galaxy, edited: true })).toBeNull();
    expect(shareHash(playerView(galaxy))).toBeNull();
    const styled = editReducer(startHistory(galaxy), { type: 'edit', label: 'Style', at: 1, cosmetic: true, update: (g) => ({ ...g, style: { preset: 'print' } }) });
    expect(shareHash(styled.present)).toContain('style=print');
  });

  it('keeps a crafted link within the limits of the sliders', () => {
    const { config: c, style } = readShareHash('#seed=x&systemsPerSubSector=9999&historyYears=1e9&armCount=abc&preset=evil&style=toString')!;
    expect([c.systemsPerSubSector, c.historyYears, c.armCount, c.preset, style]).toEqual([8, 10000, DEFAULT_GALAXY_CONFIG.armCount, 'spiral', undefined]);
    expect(readShareHash('#chapter-2')).toBeNull();
  });

  it('carries the number of nations, and leaves it out of maps saved before the setting existed', () => {
    const at = (nationTarget?: number) => shareHash({ ...galaxy, config: { ...galaxy.config, nationTarget } as typeof galaxy.config })!;
    expect(readShareHash(at(12))!.config.nationTarget).toBe(12);
    expect(readShareHash('seed=X&nationTarget=9999')!.config.nationTarget).toBe(30);
    expect(at(undefined)).not.toContain('nationTarget');
  });
});

describe('player view', () => {
  it('leaves no trace of secrets anywhere in the data', () => {
    const famous = galaxy.systems.find((s) => s.isCapital && galaxy.events.some((e) => e.systemId === s.id))!;
    const plain = galaxy.systems.find((s) => !s.isCapital)!;
    let g = patchSystem(galaxy, famous.id, { secret: true });
    g = patchSystem(g, plain.id, { lore: 'PRIVATE-NOTE', planets: plain.planets.map((p) => ({ ...p, notes: 'PRIVATE-NOTE' })) });
    const pin = { x: 0, y: 0, icon: 'flag' as const, notes: 'PRIVATE-PIN', color: '#ffffff' };
    g = addMarker(g, { ...pin, id: 'a', name: 'Hidden', systemId: null, secret: true });
    g = addMarker(g, { ...pin, id: 'b', name: 'At hidden star', systemId: famous.id });
    g = addMarker(g, { ...pin, id: 'c', name: 'Open', notes: 'seen', systemId: plain.id });
    const v = playerView(g);
    const text = JSON.stringify(v);
    expect(text).not.toMatch(/PRIVATE/);
    expect(text).not.toContain(galaxy.config.seed);
    expect(text).not.toContain(`"${famous.id}"`);
    expect(text).not.toMatch(new RegExp(`(?<![\\w])${famous.name}(?![\\w])`));
    expect(v.markers!.map((m) => m.id)).toEqual(['c']);
    expect(v.systems).toHaveLength(galaxy.systems.length - 1);
    for (const y of [0, 500, v.currentYear]) expect(buildGalaxySVG(v, DEFAULT_LAYERS, y)).not.toMatch(/NaN|undefined/);
    // The original is untouched, and a player can go on with their copy
    expect(g.systems.find((s) => s.id === famous.id)!.name).toBe(famous.name);
    advanceHistory(v, 50);
  });
});

describe('travel times', () => {
  it('finds the shortest way and counts the days', () => {
    const [a, b] = [galaxy.systems[0], galaxy.systems[galaxy.systems.length - 1]];
    const route = findRoute(galaxy, a.id, b.id)!;
    expect([route.systemIds[0], route.systemIds[route.systemIds.length - 1]]).toEqual([a.id, b.id]);
    const joined = new Set(galaxy.hyperlanes.flatMap((l) => [`${l.from}>${l.to}`, `${l.to}>${l.from}`]));
    for (let i = 1; i < route.systemIds.length; i++) expect(joined.has(`${route.systemIds[i - 1]}>${route.systemIds[i]}`)).toBe(true);
    const straight = (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / galaxy.radius) * DEFAULT_TRAVEL.radiusLy;
    expect(route.lightYears).toBeGreaterThanOrEqual(straight - 1);
    expect(findRoute(galaxy, b.id, a.id)!.lightYears).toBeCloseTo(route.lightYears, 3);
    expect(findRoute(galaxy, a.id, b.id, true)!.lightYears).toBeGreaterThanOrEqual(route.lightYears - 1e-6);
    expect(travelDays(route, DEFAULT_TRAVEL, 2)).toBeLessThan(travelDays(route, DEFAULT_TRAVEL, 1));
    expect(findRoute({ ...galaxy, hyperlanes: [] }, a.id, b.id)).toBeNull();
    expect([formatDays(0.5), formatDays(12), formatDays(400), formatDays(1095)]).toEqual(['12 hours', '12 days', '13 months', '3 years']);
  });
});

describe('tables', () => {
  it('has a cell for every column in every table', () => {
    for (const [id] of TABLE_TABS) {
      const t = buildTable(galaxy, id);
      for (const r of t.rows) {
        expect(r.cells).toHaveLength(t.columns.length);
        for (const c of r.cells) expect(c === undefined || Number.isNaN(c), `${id} ${t.columns[r.cells.indexOf(c)]}`).toBe(false);
      }
    }
    expect(buildTable(galaxy, 'systems').rows).toHaveLength(galaxy.systems.length);
  });

  it('sorts numbers as numbers, keeps blanks last, and searches every word', () => {
    const table = { id: 't', label: 'T', columns: ['Name', 'N'], rows: [['Beta', 10], ['', 3], ['Alpha One', 9]].map((cells, i) => ({ key: `${i}`, cells, target: null })) };
    const names = (by: number, down: boolean) => selectRows(table, '', by, down).map((r) => r.cells[0]);
    expect(names(1, true)).toEqual(['Beta', 'Alpha One', '']);
    expect(names(0, false)).toEqual(['Alpha One', 'Beta', '']);
    expect(names(0, true)).toEqual(['Beta', 'Alpha One', '']);
    expect(selectRows(table, 'one alpha', 0, false)).toHaveLength(1);
  });

  it('writes CSV that spreadsheets cannot mistake for formulas', () => {
    const rows = [{ key: 'a', target: null, cells: ['=HYPERLINK("x")', -4, 'a, b'] }];
    expect(toCSV({ id: 't', label: 'T', columns: ['A', 'B', 'C'], rows }, rows)).toBe(`A,B,C\r\n"'=HYPERLINK(""x"")",-4,"a, b"`);
  });
});
