import { describe, expect, it } from 'vitest';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import { buildCodex } from './codex';
import { generateGalaxy } from './generator';
import { advanceHistory } from './history';
import { isLiving, lineage, WAY_KEYS, waysOf } from './language';
import { PRNG } from './prng';
import { driftTongue, vocabulary } from './tongue';

const g = generateGalaxy({ ...DEFAULT_GALAXY_CONFIG, seed: 'E2', historyYears: 3000 });
const all = g.languages!;
const settled = g.systems.flatMap((s) => s.planets.map((p) => ({ s, p }))).filter(({ p }) => p.speech && p.populationBillions > 0);

describe('sound changes', () => {
  it('keep the words of related languages alike', () => {
    const parent = { style: 'resonant' as const, seed: 'abc' };
    const { tongue, change } = driftTongue(new PRNG('x'), parent);
    const old = vocabulary(parent), now = vocabulary(tongue);
    expect(change.length).toBeGreaterThan(5);
    expect(now.filter(([, w], i) => w !== old[i][1]).length).toBeGreaterThan(1);
    // A changed word still has the bones of the old one
    for (const [i, [, w]] of now.entries()) expect(Math.abs(w.length - old[i][1].length)).toBeLessThan(5);
    expect(vocabulary(parent)).toEqual(old);
  });
});

describe('languages', () => {
  it('splits, and traces every language to one first ancestor', () => {
    const ids = new Set(all.map((l) => l.id));
    expect(all.filter((l) => l.parent && !l.mixed).length).toBeGreaterThan(3);
    for (const l of all) {
      expect(ids.has(l.root)).toBe(true);
      const line = lineage(l, all);
      expect(line[0].id).toBe(l.root);
      for (let i = 1; i < line.length; i++) expect(line[i].since).toBeGreaterThan(line[i - 1].since);
      expect(waysOf(l).every((w) => w.text)).toBe(true);
      expect(waysOf(l)).toHaveLength(WAY_KEYS.length);
    }
    expect(new Set(all.map((l) => l.name)).size).toBe(all.length);
  });

  it('knows what every world speaks, and calls only unspoken languages dead', () => {
    const spoken = new Set(settled.map(({ p }) => p.speech!.id));
    for (const id of spoken) expect(isLiving(all.find((l) => l.id === id)!), id).toBe(true);
    for (const l of all) if (!isLiving(l)) expect(spoken.has(l.id)).toBe(false);
    for (const { p } of settled) for (const v of Object.values(p.speech!.fx)) expect(Number.isFinite(v)).toBe(true);
  });

  it('remembers what renamed stars were called', () => {
    const renamed = g.systems.filter((s) => s.formerNames?.length);
    expect(renamed.length).toBeGreaterThan(0);
    expect(new Set(g.systems.map((s) => s.name)).size).toBe(g.systems.length);
    const codex = buildCodex(g);
    for (const s of renamed) {
      for (const p of s.planets) expect(p.name.startsWith(s.formerNames!.at(-1)!.name + ' ')).toBe(false);
      expect(codex.page(`system:${s.id}`)!.facts.some(([k, v]) => k === 'Once called' && v.startsWith(s.formerNames![0].name))).toBe(true);
    }
    for (const l of all) expect(JSON.stringify(codex.page(`language:${l.id}`))).not.toMatch(/undefined|\bNaN\b/);
  });

  it('gives older saves languages as history goes on, and keeps the ones there are', () => {
    const old = { ...g, languages: undefined, empires: g.empires.map((e) => ({ ...e, speech: undefined })), systems: g.systems.map((s) => ({ ...s, planets: s.planets.map((p) => ({ ...p, speech: undefined })) })) };
    expect(advanceHistory(old, 25).languages!.length).toBeGreaterThan(3);
    const on = advanceHistory(g, 25).languages!;
    expect(on.slice(0, all.length).map((l) => l.id)).toEqual(all.map((l) => l.id));
  });
});
