import { formatPeople } from '../sim/util';
import { mapChart } from '../sim/distance';
import { borderFrame } from '../sim/focus';
import { administrationOf, chainOfCommand, holderText } from '../sim/administration';
import { FACTION_KIND_IDS, FACTION_KINDS, worldBacking } from '../sim/factions';
import { SPECIALTIES, SPECIALTY_GROUPS, specialtyName, type SpecialtyGroup } from '../sim/specialties';
import { freedomOf } from '../sim/law';
import { getSystemEmpires } from '../sim/ownership';
import { WILD_KINDS, wildSystems } from '../sim/wilds';
import type { FactionKind, GalaxyData, MapLens, StarSystem } from '../types/galaxy';
import { computeEmpireBorders, type EmpireBorderGeometry } from './empireBorders';

/** Data views: the map coloured by what the simulation knows about each system. */

export const LENS_GROUPS: { label: string; lenses: { id: MapLens; label: string; describes: string }[] }[] = [
  { label: 'People', lenses: [
    { id: 'population', label: 'Population', describes: 'People living in each system' },
    { id: 'species', label: 'Species', describes: 'Most numerous species in each system' },
    { id: 'languages', label: 'Languages', describes: 'Primary language spoken in each system' },
    { id: 'faith', label: 'Faiths', describes: 'Faith followed by most people in each system' },
    { id: 'freedom', label: 'Freedom', describes: 'Civil liberties index (0–100) under controlling state law' },
    { id: 'factions', label: 'Factions', describes: 'Kind of faction with the most followers in each system' },
  ] },
  { label: 'Economy', lenses: [
    { id: 'wealth', label: 'Prosperity', describes: 'Average standard of living in each system' },
    { id: 'prices', label: 'Cost of living', describes: 'Consumer price index for food and goods (100 = baseline)' },
    { id: 'specialties', label: 'Specialties', describes: 'What the specialized worlds in each system are for' },
    { id: 'crops', label: 'Staple crops', describes: 'Primary agricultural crop sustaining each system' },
    { id: 'nature', label: 'Ecology', describes: 'Ecological health index (0–100) for biosphere worlds' },
    { id: 'resources', label: 'Resources', describes: 'Natural food, ore and energy in each system' },
  ] },
  { label: 'Power', lenses: [
    { id: 'technology', label: 'Technology', describes: 'Technology level of the controlling nation' },
    { id: 'distance', label: 'Distance', describes: 'Transit time in days from the controlling capital' },
    { id: 'troops', label: 'Troops', describes: 'Soldiers on the ground in each system, garrisons and armies together' },
    { id: 'danger', label: 'Danger', describes: 'Recent battles, crises, ongoing wars, deadly stars and wild space' },
  ] },
];
export const LENSES = LENS_GROUPS.flatMap((g) => g.lenses);

/** Drawn like a data view, but offered beside the political map because it shows territory. */
export const isLens = (mode: string): mode is MapLens => mode === 'divisions' || LENSES.some((l) => l.id === mode);

export interface LegendEntry {
  key: string;
  label: string;
  color: string;
  systems: number;
}

export interface LensMap {
  /** Regions of systems sharing a colour, keyed by legend key */
  borders: EmpireBorderGeometry[];
  legend: LegendEntry[];
  colors: Map<string, string>;
  keyBySystem: Map<string, string>;
  /** Borders of the next divisions down, drawn once the map is close enough to read them */
  inner?: EmpireBorderGeometry[];
  /** True when regions are named groups rather than steps on a scale */
  named: boolean;
}

const CATEGORICAL = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
/** Each kind of faction keeps its color in every nation and every galaxy */
export const FACTION_COLORS = Object.fromEntries(FACTION_KIND_IDS.map((k, i) => [k, CATEGORICAL[i]])) as Record<FactionKind, string>;
/** Food, digging, industry, trade, learning, war, spirit, people */
const SPECIALTY_COLORS = [5, 3, 1, 0, 6, 7, 4, 2].map((i) => CATEGORICAL[i]);
const OTHER = '#94a3b8';
/** Dark to light, so that "more" stands out against dark space */
const SCALE = ['#1757ac', '#2370cd', '#519ced', '#84b9f3', '#cce3fd'];
const DANGER_SCALE = ['#7a3a12', '#b04c14', '#e76624', '#f59a6b', '#fccfb5'];


function tally(sys: StarSystem, of: (p: StarSystem['planets'][number], add: (key: string, n: number) => void) => void) {
  const counts = new Map<string, number>();
  for (const p of sys.planets) {
    if (p.populationBillions > 0) of(p, (k, n) => counts.set(k, (counts.get(k) ?? 0) + n));
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/** 0 for a quiet, governed system; around 10 for the worst places in the galaxy. */
export function dangerOf(galaxy: GalaxyData): (sys: StarSystem) => number {
  const battles = new Map<string, number>();
  for (const s of galaxy.snapshots) {
    const age = galaxy.currentYear - s.year;
    if (age > 300) continue;
    for (const id of s.battleSystemIds) battles.set(id, (battles.get(id) ?? 0) + 1 - age / 400);
  }
  const crises = (galaxy.crises ?? []).filter((c) => c.endYear === null);
  const atWar = new Set<string>();
  for (const w of galaxy.wars ?? []) {
    if (w.endYear === null) for (const id of [w.aggressorId, w.defenderId, ...w.aggressorAllyIds, ...w.defenderAllyIds]) atWar.add(id);
  }
  const wild = wildSystems(galaxy);
  return (sys) => {
    const region = wild.get(sys.id);
    let d = Math.min(4, (battles.get(sys.id) ?? 0) * 1.6);
    if (crises.some((c) => c.systemIds.includes(sys.id))) d += 3;
    if (sys.empireId && crises.some((c) => c.empireId === sys.empireId)) d += 5;
    if (sys.empireId && atWar.has(sys.empireId)) d += 1;
    if (sys.spectralClass === 'BlackHole' || sys.spectralClass === 'Neutron') d += 2;
    if (!sys.empireId) d += 1.5;
    if (region) d += WILD_KINDS[region.kind].danger;
    return d;
  };
}

interface Scale {
  value: (sys: StarSystem) => number | null;
  format: (n: number) => string;
  colors: string[];
  /** Fixed lower bounds of steps 2 to 5; otherwise each step holds a similar number of systems */
  steps?: number[];
}

function scaleFor(galaxy: GalaxyData, lens: MapLens): Scale {
  const tech = new Map(galaxy.empires.map((e) => [e.id, e.techLevel]));
  switch (lens) {
    case 'population':
      return {
        value: (s) => s.planets.reduce((n, p) => n + p.populationBillions, 0) || null,
        format: formatPeople,
        colors: SCALE,
      };
    case 'wealth':
      return {
        value: (s) => {
          const lived = s.planets.filter((p) => p.society && p.populationBillions > 0);
          const total = lived.reduce((n, p) => n + p.populationBillions, 0);
          return total ? lived.reduce((n, p) => n + p.society!.prosperity * p.populationBillions, 0) / total : null;
        },
        format: (n) => `${Math.round(n * 100)}%`,
        colors: SCALE,
        steps: [0.3, 0.5, 0.65, 0.8],
      };
    case 'prices':
      return {
        value: (s) => {
          const lived = s.planets.filter((p) => p.economy.prices && p.populationBillions > 0);
          const total = lived.reduce((n, p) => n + p.populationBillions, 0);
          return total ? lived.reduce((n, p) => n + ((p.economy.prices!.food * 2 + p.economy.prices!.consumerGoods + p.economy.prices!.energy) / 4) * p.populationBillions, 0) / total : null;
        },
        format: (n) => String(Math.round(n)),
        colors: DANGER_SCALE,
        steps: [75, 85, 95, 115],
      };
    case 'troops': {
      const posted = new Map<string, number>();
      for (const a of galaxy.armies ?? []) if (a.planetId) posted.set(a.systemId, (posted.get(a.systemId) ?? 0) + a.troops);
      return { value: (s) => s.planets.reduce((n, p) => n + (p.garrison ?? 0), posted.get(s.id) ?? 0) || null, format: formatPeople, colors: SCALE };
    }
    case 'nature':
      return {
        value: (s) => {
          const alive = s.planets.filter((p) => p.ecology?.life);
          return alive.length ? alive.reduce((n, p) => n + p.ecology!.health, 0) / alive.length : null;
        },
        format: (n) => String(Math.round(n)),
        colors: SCALE,
        steps: [45, 60, 75, 90],
      };
    case 'distance': {
      const chart = mapChart(galaxy);
      const capital = new Map(galaxy.empires.map((e) => [e.id, e.capitalSystemId]));
      return {
        value: (s) => {
          const days = s.empireId ? chart.from(capital.get(s.empireId)!)[chart.at.get(s.id)!] : Infinity;
          return Number.isFinite(days) ? days : null;
        },
        format: (n) => `${Math.round(n)} days`,
        colors: SCALE,
      };
    }
    case 'freedom': {
      const free = new Map(galaxy.empires.flatMap((e) => (e.laws ? [[e.id, freedomOf(e.laws)] as const] : [])));
      return { value: (s) => (s.empireId ? free.get(s.empireId) ?? null : null), format: (n) => String(Math.round(n)), colors: SCALE, steps: [30, 50, 70, 90] };
    }
    case 'technology':
      return {
        value: (s) => (s.empireId ? tech.get(s.empireId) ?? null : null),
        format: (n) => `Level ${Math.round(n)}`,
        colors: SCALE,
      };
    case 'resources':
      return {
        value: (s) => s.planets.reduce((n, p) => n + p.economy.capacity.food + p.economy.capacity.ore + p.economy.capacity.energy, 0),
        format: (n) => String(Math.round(n)),
        colors: SCALE,
      };
    default:
      return { value: dangerOf(galaxy), format: (n) => n.toFixed(1), colors: DANGER_SCALE, steps: [1, 2.5, 4, 6] };
  }
}

/** Boundaries splitting the values into five steps of similar size, without repeated boundaries. */
export function evenSteps(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const cuts = [0.2, 0.4, 0.6, 0.8].map((q) => sorted[Math.floor(q * sorted.length)]);
  return cuts.filter((c, i) => c > sorted[0] && (i === 0 || c > cuts[i - 1]));
}

const DANGER_WORDS = ['Calm', 'Uneasy', 'Risky', 'Dangerous', 'Deadly'];

/** Shades of one color, so that a nation still reads as one nation. */
function shade(hex: string, step: number): string {
  const [to, amount] = [[0, 0], [255, 0.3], [0, 0.35], [255, 0.55], [0, 0.55], [255, 0.15]][step % 6];
  const n = parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255]
    .map((c) => Math.round(c + (to - c) * amount).toString(16).padStart(2, '0'))
    .join('')}`;
}

const bordersOf = (galaxy: GalaxyData, keyBySystem: Map<string, string>) =>
  computeEmpireBorders(
    galaxy.systems,
    (s) => keyBySystem.get(s.id) ?? null,
    () => false,
    (s) => {
      const k = keyBySystem.get(s.id);
      return k ? [{ empireId: k, share: 1 }] : [];
    },
    wildSystems(galaxy),
    borderFrame(galaxy)
  );

function buildDivisions(galaxy: GalaxyData): LensMap {
  const keyBySystem = new Map<string, string>();
  const innerKeys = new Map<string, string>();
  const legend: LegendEntry[] = [];
  const ownerOf = new Map(galaxy.systems.map((s) => [s.id, s.empireId]));
  const neighbors = new Map<string, string[]>();
  for (const l of galaxy.hyperlanes) {
    neighbors.set(l.from, [...(neighbors.get(l.from) ?? []), l.to]);
    neighbors.set(l.to, [...(neighbors.get(l.to) ?? []), l.from]);
  }
  const shadeOf = new Map<string, number>();
  for (const e of galaxy.empires) {
    // A shared system is drawn with the nation that holds most of it
    const mine = (id: string) => ownerOf.get(id) === e.id;
    if (![...ownerOf.values()].includes(e.id)) continue;
    const divisions = administrationOf(galaxy, e.id)?.divisions ?? [];
    if (divisions.length === 0) {
      // Too small to divide, or not a state at all
      for (const s of galaxy.systems) if (mine(s.id)) keyBySystem.set(s.id, e.id);
      legend.push({ key: e.id, label: e.name, color: e.color, systems: 0 });
      continue;
    }
    for (const d of divisions) {
      for (const id of d.systemIds) if (mine(id)) keyBySystem.set(id, d.id);
      for (const c of d.children) for (const id of c.systemIds) if (mine(id)) innerKeys.set(id, c.id);
    }
    for (const d of divisions) {
      const taken = new Set(d.systemIds.flatMap((id) => (neighbors.get(id) ?? []).map((n) => shadeOf.get(keyBySystem.get(n) ?? ''))));
      let step = 0;
      while (taken.has(step) && step < 5) step++;
      shadeOf.set(d.id, step);
      legend.push({ key: d.id, label: d.name, color: shade(e.color, step), systems: 0 });
    }
  }
  const counts = new Map<string, number>();
  for (const k of keyBySystem.values()) counts.set(k, (counts.get(k) ?? 0) + 1);
  const entries = legend.map((l) => ({ ...l, systems: counts.get(l.key) ?? 0 })).filter((l) => l.systems > 0);
  return {
    borders: bordersOf(galaxy, keyBySystem),
    inner: bordersOf(galaxy, innerKeys),
    legend: entries,
    colors: new Map(entries.map((l) => [l.key, l.color])),
    keyBySystem,
    named: true,
  };
}

/** On a light page the scale runs the other way, so that "more" is always the stronger mark. */
export function buildLens(galaxy: GalaxyData, lens: MapLens, onLight = false): LensMap {
  if (lens === 'divisions') return buildDivisions(galaxy);
  const keyBySystem = new Map<string, string>();
  let legend: Omit<LegendEntry, 'systems'>[];
  const named = lens === 'species' || lens === 'faith' || lens === 'factions' || lens === 'specialties' || lens === 'crops' || lens === 'languages';

  if (lens === 'factions') {
    const nations = new Map(galaxy.empires.map((e) => [e.id, e]));
    const stars = new Map(galaxy.systems.map((s) => [s.id, s]));
    for (const s of galaxy.systems) {
      const key = tally(s, (p, add) => {
        const emp = nations.get(p.colonyEmpireId ?? '');
        if (emp) for (const { faction, share } of worldBacking(emp, p, s, stars.get(emp.capitalSystemId))) add(faction.kind, share * p.populationBillions);
      });
      if (key) keyBySystem.set(s.id, key);
    }
    legend = FACTION_KIND_IDS.map((k) => ({ key: k, label: FACTION_KINDS[k].label, color: FACTION_COLORS[k] }));
  } else if (lens === 'specialties') {
    for (const s of galaxy.systems) {
      // The most settled trade speaks for its system, however few people it needs
      const key = tally(s, (p, add) => p.specialty && add(SPECIALTIES[p.specialty.kind].group, p.specialty.depth * 10 + Math.min(9, p.populationBillions / 5)));
      if (key) keyBySystem.set(s.id, key);
    }
    legend = (Object.keys(SPECIALTY_GROUPS) as SpecialtyGroup[]).map((k, i) => ({ key: k, label: SPECIALTY_GROUPS[k].label, color: SPECIALTY_COLORS[i] }));
  } else if (named) {
    const counts = new Map<string, number>();
    for (const s of galaxy.systems) {
      const key = tally(s, (p, add) => {
        if (lens === 'languages') return p.speech && add(p.speech.id, p.populationBillions);
        if (lens === 'crops') return p.ecology?.crop && add(p.ecology.crop, p.populationBillions);
        if (lens === 'faith') return p.faithId && add(p.faithId, p.populationBillions);
        for (const [id, share] of Object.entries(p.demographics ?? {})) add(id, share * p.populationBillions);
      });
      if (!key) continue;
      keyBySystem.set(s.id, key);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    // Colours follow list order among the shown groups, so they stay put while sizes shift
    const shown = new Set([...counts].sort((a, b) => b[1] - a[1]).slice(0, CATEGORICAL.length).map(([id]) => id));
    const list: { id: string; name: string }[] = lens === 'faith' ? galaxy.faiths ?? [] : lens === 'crops' ? galaxy.crops ?? [] : lens === 'languages' ? galaxy.languages ?? [] : galaxy.species;
    legend = list
      .filter((x) => shown.has(x.id))
      .map((x, i) => ({ key: x.id, label: x.name, color: CATEGORICAL[i] }));
    const known = new Set(legend.map((l) => l.key));
    let others = false;
    for (const [sid, key] of keyBySystem) {
      if (known.has(key)) continue;
      keyBySystem.set(sid, 'other');
      others = true;
    }
    if (others) legend.push({ key: 'other', label: 'Others', color: OTHER });
  } else {
    const scale = scaleFor(galaxy, lens);
    const values = new Map<string, number>();
    for (const s of galaxy.systems) {
      const v = scale.value(s);
      if (v !== null) values.set(s.id, v);
    }
    // Two boundaries that read the same would make a legend nobody can follow
    const steps = (scale.steps ?? evenSteps([...values.values()])).filter(
      (c, i, all) => i === 0 || scale.format(c) !== scale.format(all[i - 1])
    );
    const colors = onLight ? [...scale.colors].reverse() : scale.colors;
    for (const [sid, v] of values) keyBySystem.set(sid, `step-${steps.filter((c) => v >= c).length}`);
    const f = scale.format;
    legend = Array.from({ length: steps.length + 1 }, (_, i) => ({
      key: `step-${i}`,
      color: colors[Math.round((i / Math.max(1, steps.length)) * (colors.length - 1))],
      label:
        lens === 'danger'
          ? DANGER_WORDS[i]
          : steps.length === 0
            ? 'All'
            : i === 0
              ? `Under ${f(steps[0])}`
              : i === steps.length
                ? `${f(steps[i - 1])} or more`
                : `${f(steps[i - 1])} to ${f(steps[i])}`,
    }));
  }

  const counts = new Map<string, number>();
  for (const k of keyBySystem.values()) counts.set(k, (counts.get(k) ?? 0) + 1);
  const entries = legend.map((l) => ({ ...l, systems: counts.get(l.key) ?? 0 })).filter((l) => l.systems > 0);
  return {
    borders: bordersOf(galaxy, keyBySystem),
    legend: entries,
    colors: new Map(entries.map((l) => [l.key, l.color])),
    keyBySystem,
    named,
  };
}

/** One line describing a system in the terms of the current view, for its tooltip. */
export function lensReadout(galaxy: GalaxyData, lens: MapLens, map: LensMap, sys: StarSystem): string {
  if (lens === 'divisions') {
    const chain = sys.empireId ? chainOfCommand(galaxy, sys.empireId, sys) : [];
    return chain.map((c, i) => (i === chain.length - 1 ? holderText(c.holder) : `${c.place} (${holderText(c.holder)})`)).join(' › ') || 'No administration';
  }
  const key = map.keyBySystem.get(sys.id);
  const title = LENSES.find((l) => l.id === lens)!.label;
  if (!key && lens === 'nature') return `${title}: no native biosphere`;
  if (!key) return getSystemEmpires(sys).length ? `${title}: none` : `${title}: uninhabited`;
  if (lens === 'specialties') return `${title}: ${[...new Set(sys.planets.flatMap((p) => (p.specialty ? [specialtyName(p.specialty.kind, p.biome)] : [])))].join(', ')}`;
  if (map.named) return `${title}: ${map.legend.find((l) => l.key === key)?.label ?? 'Unknown'}`;
  const scale = scaleFor(galaxy, lens);
  const label = map.legend.find((l) => l.key === key)?.label;
  return lens === 'danger' ? `Danger: ${label}` : `${title}: ${scale.format(scale.value(sys) ?? 0)}`;
}
