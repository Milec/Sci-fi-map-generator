import type { Empire, GoodId, GoodSupply, Planet, PlanetBiome, StarSystem } from '../types/galaxy';
import { isNation, type HistoryContext } from './context';
import { pairKey } from './util';
import { hashString } from './prng';
import type { TechEffects } from './technology';
import { dealerIn } from './companies';
import { has } from './diplomacy';

/**
 * Goods that come from a few regions only. A nation without a source has to buy from one that has,
 * at a price that grows with the distance, or do without, or take a source by force.
 */

export interface GoodDef {
  name: string;
  /** Name for a war fought over it */
  war: string;
  /** What it is and what it is for */
  about: string;
  on: PlanetBiome[];
  /** Found around dead stars, whatever the world is like */
  deadStars?: true;
  /** What a full supply does for a nation; imports do a little over half of it */
  effects: Partial<TechEffects>;
}

export const GOODS: Record<GoodId, GoodDef> = {
  helium3: { name: 'Helium-3', war: 'Helium', about: 'Reactor fuel skimmed from the upper atmospheres of giant planets', on: ['GasGiant', 'IceGiant'], effects: { energy: 0.06, fleetUpkeep: 0.04 } },
  superheavies: { name: 'Superheavy metals', war: 'Metals', about: 'Dense ores from exposed planetary cores, used in armor and pressure hulls', on: ['Molten', 'Barren', 'Shattered'], effects: { naval: 0.05, industry: 0.03 } },
  rareEarths: { name: 'Rare earths', war: 'Rare Earths', about: 'Lanthanide ores that motors, sensors, and drive coils cannot be built without', on: ['BarrenCold', 'Arid', 'Desert'], effects: { industry: 0.05, freight: 0.05 } },
  catalysts: { name: 'Vent catalysts', war: 'Catalyst', about: 'Metal sulfides and chlorides drawn from corrosive atmospheres for the chemical industry', on: ['Toxic'], effects: { ore: 0.04, industry: 0.03 } },
  pressureCrystals: { name: 'Pressure crystals', war: 'Crystal', about: 'Optical crystals grown under kilometers of ice, used in processors and long-range transmitters', on: ['Frozen', 'Arctic'], effects: { research: 0.02, signals: 0.06 } },
  neutronMatter: { name: 'Collapsed matter', war: 'Isotope', about: 'Isotopes that form only near dead stars, used in warheads and shielding', on: [], deadStars: true, effects: { combat: 0.05, defense: 0.03 } },
  medicinals: { name: 'Medicinal flora', war: 'Medicine', about: 'Plant compounds that remain cheaper to harvest than to synthesize', on: ['Tropical', 'Gaia'], effects: { medicine: 0.1, care: 0.03 } },
  spices: { name: 'Spices', war: 'Spice', about: 'Dryland aromatics and stimulants that carry high prices for their weight', on: ['Savanna', 'Arid', 'Desert'], effects: { prosperity: 0.02, diplomacy: 1 } },
  hardwoods: { name: 'Dense hardwoods', war: 'Timber', about: 'Slow-grown timber that seasons without cracking in dry station air', on: ['Alpine', 'Continental'], effects: { housing: 0.03, prosperity: 0.01 } },
  reefProtein: { name: 'Reef protein', war: 'Reef', about: 'Dried protein from ocean shelves, the standard ration of long voyages', on: ['Ocean'], effects: { food: 0.05, expansion: 0.03 } },
  furs: { name: 'Cold-weather fiber', war: 'Fur', about: 'Insulating fur and fiber from tundra herds, used in suits and settlements', on: ['Tundra', 'Arctic'], effects: { expansion: 0.03, prosperity: 0.01 } },
  relics: { name: 'Precursor alloys', war: 'Salvage', about: 'Worked metal salvaged from ruins, still beyond the reach of any foundry', on: ['Relic', 'Tomb'], effects: { research: 0.02, defense: 0.03 } },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];

/** Share of the benefit that reaches a nation that has to import. */
export const IMPORTED = 0.6;

const unit = (key: string) => (hashString(key) % 10000) / 10000;

/** Decides once, from the seed alone, which worlds hold which of these goods. Each keeps to its own few sectors. */
export function layDeposits(systems: StarSystem[], seed: string) {
  for (const s of systems) {
    const dead = s.spectralClass === 'Neutron' || s.spectralClass === 'BlackHole';
    for (const p of s.planets) {
      if (p.deposit !== undefined) continue;
      const found = GOOD_IDS.filter((id) => {
        const { on, deadStars } = GOODS[id];
        if (deadStars) return dead && unit(`${seed}:${p.id}:${id}`) < 0.5;
        // Ruins are where they are; everything else depends on what the region was made of
        return on.includes(p.biome) && (id === 'relics' || unit(`${seed}:${s.sectorId}:${id}`) < 0.24) && unit(`${seed}:${p.id}:${id}`) < 0.42;
      });
      p.deposit = found.sort((a, b) => unit(`${p.id}:${a}`) - unit(`${p.id}:${b}`))[0] ?? null;
    }
  }
}

/** The good a world produces for whoever holds it: a colony, or a station over a world nobody can live on. */
const producerOf = (s: StarSystem, p: Planet): string | null =>
  !p.deposit ? null : p.colonyEmpireId ?? s.stations.find((st) => st.targetPlanetId === p.id)?.empireId ?? null;

/** Where every nation gets each good from this epoch, and what it pays. */
export function supplyGoods(ctx: HistoryContext, days: (a: Empire, b: Empire) => number): Map<string, GoodId[]> {
  const own = new Map<string, Map<GoodId, number>>();
  for (const s of ctx.systems) {
    for (const p of s.planets) {
      const by = producerOf(s, p);
      if (!by) continue;
      const mine = own.get(by) ?? new Map<GoodId, number>();
      own.set(by, mine.set(p.deposit!, (mine.get(p.deposit!) ?? 0) + 1));
    }
  }
  const lost = new Map<string, GoodId[]>();
  const nations = ctx.empires.filter(isNation);
  for (const e of ctx.empires) {
    if (!nations.includes(e)) {
      e.goods = undefined;
      continue;
    }
    const goods: Partial<Record<GoodId, GoodSupply>> = {};
    for (const id of GOOD_IDS) {
      const mine = own.get(e.id)?.get(id) ?? 0;
      if (mine > 0) {
        goods[id] = { own: mine, price: Math.round(100 / (1 + Math.min(0.5, mine * 0.06))) };
        continue;
      }
      let best: { from: string; price: number } | null = null;
      for (const o of nations) {
        const theirs = own.get(o.id)?.get(id) ?? 0;
        if (o === e || theirs === 0 || !ctx.contactedPairs.has(pairKey(e.id, o.id)) || e.rivals.includes(o.id) || o.rivals.includes(e.id)) continue;
        // One seller can charge what it likes, and every day of freight is paid for by the buyer
        // A pact lowers the duty, a dealer with an office in both ports knows the back roads, and pirates raise the insurance
        const terms = (has(ctx.dealings.get(pairKey(e.id, o.id)), 'trade') ? 0.9 : 1) * (dealerIn(ctx, e.id, id) ? 0.85 : 1) * (1 + (e.raided ?? 0) * 2);
        const price = Math.round((130 + days(e, o) * 0.9 + 60 / theirs) * terms);
        if (price < 420 && (!best || price < best.price)) best = { from: o.id, price };
      }
      if (best) goods[id] = { own: 0, ...best };
      else if (e.goods?.[id]) lost.set(e.id, [...(lost.get(e.id) ?? []), id]);
    }
    e.goods = goods;
  }
  return lost;
}

/** Goods that `d` produces and `a` has no way to get. */
export const coveted = (a: Empire, d: Empire): GoodId[] => GOOD_IDS.filter((id) => (d.goods?.[id]?.own ?? 0) > 0 && !a.goods?.[id]?.own && (!a.goods?.[id] || a.goods[id]!.price >= 260));
