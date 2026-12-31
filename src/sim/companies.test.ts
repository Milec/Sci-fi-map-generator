import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData } from '../types/galaxy';
import { deleteNation, deleteSystem } from '../edit/operations';
import { playerView } from '../edit/playerView';
import { hooksOf } from '../gm/hooks';
import { buildCodex } from './codex';
import { companiesIn, trading } from './companies';
import { buildFinder } from './finder';
import { focusOn } from './focus';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { abroadFrom, newcomersIn, present } from './migrants';
import { atLarge } from './pirates';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'A4', historyYears: 2500 });
const nations = new Map(g.empires.map((e) => [e.id, e])), systems = new Map(g.systems.map((s) => [s.id, s]));
const worlds = new Map(g.systems.flatMap((s) => s.planets.map((p) => [p.id, p])));

function check(x: GalaxyData) {
  const stars = new Map(x.systems.map((s) => [s.id, s])), planets = new Set(x.systems.flatMap((s) => s.planets.map((p) => p.id))), known = new Set(x.empires.map((e) => e.id));
  for (const c of x.companies ?? []) if (trading(c)) for (const id of c.offices) expect(stars.has(id), c.name).toBe(true);
  for (const c of x.communities ?? []) expect(planets.has(c.planetId) && known.has(c.from), c.name).toBe(true);
}

describe('companies, pirates, and migrants', () => {
  it('keeps companies where people live, and lets some outlast their first nation', () => {
    const all = g.companies!;
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    expect(all.filter(trading).length).toBeGreaterThan(3);
    for (const c of all) {
      expect(c.log.length).toBeGreaterThan(0);
      if (!trading(c)) { expect(c.how).toBeTruthy(); continue; }
      expect(c.offices).toContain(c.seatId);
      expect(systems.get(c.seatId)!.empireId).toBe(c.hostId);
      for (const id of c.offices) expect(systems.get(id)!.planets.some((p) => p.populationBillions > 0)).toBe(true);
    }
    const old = all.filter((c) => c.outlived !== undefined);
    expect(old.length).toBeGreaterThan(0);
    for (const c of old) expect(nations.get(c.first.empireId)!.status).toBe('Extinct');
    for (const e of g.empires) if (e.commerce) expect(companiesIn(g, e.id).length).toBeGreaterThan(0);
  });

  it('gives every open pirate haven one band, and stolen ships a place in it', () => {
    const open = g.wilds!.filter((w) => w.kind === 'Pirates' && w.endYear === null);
    for (const b of g.bands!) {
      const w = g.wilds!.find((x) => x.id === b.regionId)!;
      expect(atLarge(b)).toBe(w.endYear === null);
    }
    for (const w of open) expect(g.bands!.filter((b) => b.regionId === w.id && atLarge(b)).length).toBeLessThan(2);
    for (const s of g.warships!) if (s.bandId) {
      expect(s.ended!.how).toBe('mutinied');
      expect(g.bands!.some((b) => b.id === s.bandId)).toBe(true);
    }
  });

  it('remembers where migrants came from', () => {
    const here = g.communities!.filter(present);
    expect(here.length).toBeGreaterThan(5);
    for (const c of here) {
      const w = worlds.get(c.planetId)!;
      expect(w.colonyEmpireId).not.toBe(c.from);
      expect(c.people).toBeLessThanOrEqual(w.populationBillions * 0.75);
      if (c.exiled !== undefined) expect(nations.get(c.from)!.status).toBe('Extinct');
    }
    const e = g.empires.find((x) => newcomersIn(g, x.id).length)!;
    expect(newcomersIn(g, e.id).every((c) => worlds.get(c.planetId)!.colonyEmpireId === e.id)).toBe(true);
    expect(abroadFrom(g, here[0].from)).toContain(here[0]);
  });

  it('can be read, searched, and turned into adventures, without giving secrets away', () => {
    const codex = buildCodex(g), finder = buildFinder(g);
    for (const c of g.companies!) expect(codex.page(`company:${c.id}`)!.lead).toContain(c.name);
    for (const b of g.bands!) expect(codex.page(`band:${b.id}`)!.sections.length).toBeGreaterThan(0);
    const firm = g.companies!.find(trading)!;
    expect(finder.find(firm.name).found[0].key).toBe(`company:${firm.id}`);
    expect(hooksOf(g).some((h) => h.id.startsWith('firm:'))).toBe(true);
    expect(hooksOf(g).some((h) => h.id.startsWith('exiles:'))).toBe(true);
    const seen = playerView({ ...g, bands: g.bands!.map((b) => ({ ...b, patronId: g.empires[0].id, log: [...b.log, { year: 1, text: 'Began to take money from X to raid Y' }] })) });
    for (const b of seen.bands!) { expect(b.patronId).toBeUndefined(); expect(JSON.stringify(b.log)).not.toContain('money from'); }
  });

  it('survives edits, focus, and more years', () => {
    const firm = g.companies!.find((c) => trading(c) && c.offices.length > 1 && !systems.get(c.seatId)!.isCapital) ?? g.companies!.find(trading)!;
    check(deleteSystem(g, firm.seatId));
    check(deleteNation(g, g.communities!.find(present)!.from));
    check({ ...focusOn(g, { type: 'quadrant', id: g.quadrants[0].id })!, companies: [] });
    const { companies: _c, bands: _b, communities: _m, ...old } = g, later = advanceHistory(old as GalaxyData, 100);
    check({ ...old, ...later } as GalaxyData);
    expect(later.communities!.length + later.companies!.length).toBeGreaterThan(0);
    // Every haven beside a nation that still sends ships out has a crew, and every crew has a haven
    const havens = later.wilds!.filter((w) => w.kind === 'Pirates' && w.endYear === null), states = new Set(later.empires.filter((e) => e.status === 'Active').map((e) => e.id)), held = new Map(later.systems.map((s) => [s.id, !!s.empireId && states.has(s.empireId)])), crews = later.bands!.filter(atLarge);
    for (const w of havens) {
      const wild = new Set(w.systemIds.filter((id) => w.until[id] === undefined));
      const near = g.hyperlanes.some((h) => (wild.has(h.from) && held.get(h.to)) || (wild.has(h.to) && held.get(h.from)));
      if (near) expect(crews.some((b) => b.regionId === w.id), w.name).toBe(true);
    }
    for (const b of crews) expect(havens.some((w) => w.id === b.regionId), b.name).toBe(true);
  });
});
