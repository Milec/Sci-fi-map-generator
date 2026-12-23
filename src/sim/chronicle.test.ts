import { describe, expect, it } from 'vitest';
import { layoutLabels, type LabelInput } from '../render/labelLayout';
import { DEFAULT_GALAXY_CONFIG, type HistoryEvent } from '../types/galaxy';
import { buildEras, buildWars, describeFallen, liveSystemCounts, partitionEmpires } from './chronicle';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { biomeLabel, lifeCradle, ordinalName, shortNationName } from './narrative';

const galaxy = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG });
const wars = buildWars(galaxy);

describe('event wording', () => {
  it('never repeats a title and numbers repeated battles in date order', () => {
    const titles = galaxy.events.map((e) => e.title);
    expect(new Set(titles).size).toBe(titles.length);

    const used = new Set<string>();
    expect([1, 2, 3].map(() => ordinalName('Battle of Iorin', used))).toEqual([
      'Battle of Iorin',
      'Second Battle of Iorin',
      'Third Battle of Iorin',
    ]);
  });

  it('keeps numbering when the simulation continues', () => {
    const titles = advanceHistory(galaxy, 100).events.map((e) => e.title);
    expect(titles.length).toBeGreaterThan(galaxy.events.length);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('writes biome names as words and puts life somewhere plausible', () => {
    expect(biomeLabel('GasGiant')).toBe('Gas Giant');
    expect(lifeCradle('Desert')).not.toMatch(/seas/);
    for (const e of galaxy.events) {
      expect(e.description).not.toMatch(/GasGiant|IceGiant|BarrenCold|desert seas|undefined|NaN/);
    }
  });

  it('shortens nation names to their distinctive part', () => {
    expect(shortNationName('Assembly of Nyxumun')).toBe('Nyxumun');
    expect(shortNationName('Allied Ralulaxians Republic')).toBe('Ralulaxians');
    expect(shortNationName('Zorulen Republic')).toBe('Zorulen');
  });
});

describe('wars', () => {
  it('places every war event in exactly one uniquely named war, between opposite sides', () => {
    const warEvents = galaxy.events.filter((e) => e.category === 'war');
    const grouped = wars.flatMap((w) => w.events).filter((e) => e.category === 'war');
    expect(grouped.map((e) => e.id).sort()).toEqual(warEvents.map((e) => e.id).sort());
    expect(new Set(wars.map((w) => w.name)).size).toBe(wars.length);
    expect(wars.length).toBeLessThan(warEvents.length / 2);
    for (const w of wars) {
      const aggressors = [w.aggressorId, ...w.aggressorAllyIds];
      const defenders = [w.defenderId, ...w.defenderAllyIds];
      for (const e of w.events) {
        const [x, y] = [e.empireId!, e.secondaryEmpireId!];
        expect(
          (aggressors.includes(x) && defenders.includes(y)) || (aggressors.includes(y) && defenders.includes(x))
        ).toBe(true);
      }
      expect(w.aggressorWins + w.defenderWins).toBe(w.battles);
    }
  });

  it('keeps war names fixed as the timeline moves', () => {
    const finalNames = new Map(wars.map((w) => [w.id, w.name]));
    for (const year of [900, 1200, 1500]) {
      for (const w of buildWars(galaxy, year)) expect(finalNames.get(w.id)).toBe(w.name);
    }
  });

  it('reads saves made before battles were tracked', () => {
    const event = (id: string, year: number, description: string): HistoryEvent => ({
      id,
      year,
      category: 'war',
      title: 'The First Battle of Iorin',
      description,
      empireId: galaxy.empires[0].id,
      secondaryEmpireId: galaxy.empires[1].id,
    });
    const [war] = buildWars({
      ...galaxy,
      events: [
        event('a', 100, 'Fleets of A heroically repelled an invasion by B in the skies of Iorin.'),
        event('b', 125, "Overwhelming armadas of A crushed B's defenses, sweeping 4 systems including Iorin."),
      ],
    });
    expect(war.aggressorId).toBe(galaxy.empires[1].id);
    expect(war.defenderSystemsTaken).toBe(4);
  });
});

describe('eras', () => {
  it('covers all of history without gaps in a page-sized list', () => {
    const eras = buildEras(galaxy, wars);
    expect(eras.length).toBeGreaterThanOrEqual(3);
    expect(eras.length).toBeLessThanOrEqual(10);
    expect(eras[0].startYear).toBe(0);
    expect(eras[eras.length - 1].endYear).toBe(galaxy.currentYear);
    for (let i = 1; i < eras.length; i++) expect(eras[i].startYear).toBe(eras[i - 1].endYear);
    expect(new Set(eras.map((e) => e.title)).size).toBe(eras.length);
    for (const e of eras) expect(e.summary).not.toMatch(/undefined|NaN/);
  });

  it('keeps the dates of closed eras when history is viewed at an earlier year', () => {
    const all = buildEras(galaxy, wars).map((e) => e.startYear);
    const early = buildEras(galaxy, buildWars(galaxy, 1500), 1500).map((e) => e.startYear);
    expect(early).toEqual(all.filter((y) => y <= 1500));
  });
});

describe('fallen empires', () => {
  it('separates nations with no systems from living ones and gives each an epitaph', () => {
    const { living, fallen } = partitionEmpires(galaxy);
    const counts = liveSystemCounts(galaxy);
    expect(living.length + fallen.length).toBe(galaxy.empires.length);
    expect(fallen.length).toBeGreaterThan(0);
    for (const e of living) expect(counts.get(e.id)).toBeGreaterThan(0);
    for (const e of fallen) {
      expect(counts.get(e.id) ?? 0).toBe(0);
      expect(describeFallen(galaxy, e).epitaph).not.toMatch(/undefined|NaN/);
    }
  });

  it('treats a nation just created in the editor as living', () => {
    const custom = { ...galaxy.empires[0], id: 'emp-custom-1', status: 'Active' as const };
    const { living } = partitionEmpires({ ...galaxy, empires: [...galaxy.empires, custom] });
    expect(living.map((e) => e.id)).toContain('emp-custom-1');
  });
});

describe('map label layout', () => {
  // Hive of Orix once outranked Brood Collective of Helilar because its territory was wider
  const inputs: LabelInput[] = [
    { id: 'orix', name: 'Hive of Orix', systemCount: 135, x: 200, y: 200, radius: 90, width: 400 },
    { id: 'helilar', name: 'Brood Collective of Helilar', systemCount: 278, x: 500, y: 220, radius: 25, width: 60 },
    { id: 'minor', name: 'Allied Ulethri Union', systemCount: 3, x: 505, y: 240, radius: 8, width: 16 },
    { id: 'edge', name: 'Corilinani Neural Net', systemCount: 9, x: 790, y: 400, radius: 20, width: 40 },
  ];

  it.each([4, 20, 200])('ranks by systems, stays legible, and never overlaps (unit font %i)', (unitFont) => {
    const placed = layoutLabels(inputs, {
      unitFont,
      unitSystems: 540,
      minFont: 11,
      maxFont: 34,
      viewWidth: 800,
      measure: (t) => t.length * 0.55,
    });
    expect(placed).toHaveLength(inputs.length);
    const font = (id: string) => placed.find((p) => p.id === id)!.fontSize;
    expect(font('helilar')).toBeGreaterThanOrEqual(font('orix'));
    expect(font('orix')).toBeGreaterThanOrEqual(font('minor'));
    if (unitFont > 4) expect(font('helilar')).toBeGreaterThan(font('orix'));
    for (const p of placed) {
      expect(p.fontSize).toBeGreaterThanOrEqual(11);
      expect(p.box.x1).toBeLessThanOrEqual(800.001);
    }
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const [a, b] = [placed[i].box, placed[j].box];
        expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
      }
    }
  });
});
