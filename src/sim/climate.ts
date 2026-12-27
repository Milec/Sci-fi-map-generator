import type { Cause, Empire, Planet, PhenomenonKind, PlanetBiome } from '../types/galaxy';
import { isNation, type HistoryContext } from './context';
import type { WorldEffects } from './features';
import { biomeLabel } from './narrative';
import { reasons } from './causes';
import { ruledBy } from './factions';
import { given, latest } from './motives';
import { motionOf, skyOf } from './astronomy';
import { societyOf } from './population';
import { hasTech } from './technology';
import { clamp } from './util';
import { note, tell } from './worlds';

/**
 * What industry does to the air of living worlds. Smoke warms them, slowly, and they cool again
 * just as slowly once it stops. Enough of it changes what kind of world they are.
 */

const LIVING = new Set<PlanetBiome>(['Desert', 'Arid', 'Savanna', 'Ocean', 'Continental', 'Tropical', 'Arctic', 'Alpine', 'Tundra', 'Gaia']);

/** What a world turns into when it has warmed by some degrees for good. */
function hotter(p: Planet): PlanetBiome | undefined {
  switch (p.biome) {
    case 'Arctic': return 'Tundra';
    case 'Tundra': case 'Alpine': return 'Continental';
    case 'Gaia': return 'Continental';
    case 'Continental': return p.hydrospherePct > 60 ? 'Tropical' : 'Savanna';
    case 'Tropical': return 'Savanna';
    case 'Savanna': return 'Arid';
    case 'Arid': return 'Desert';
    default: return undefined;
  }
}
const COLD = new Set<PlanetBiome>(['Arctic', 'Tundra', 'Alpine']);
const TURNS = 7;

/** How dirty a nation's industry is. */
const soot = (emp: Empire) => (hasTech(emp, 'vacuumWells') ? 0.3 : hasTech(emp, 'antimatterCells') ? 0.55 : hasTech(emp, 'fusionGrids') ? 0.8 : 1.25);

/** Changes the temperature by a number of degrees, and the seas with it where there is ice to melt. */
function heat(p: Planet, by: number) {
  const before = p.climate?.warming ?? 0;
  const after = clamp(Math.round((before + by) * 100) / 100, 0, 20);
  const whole = Math.round(after) - Math.round(before);
  const care = p.climate?.care;
  p.climate = after > 0.05 || care !== undefined ? { warming: after, ...(care !== undefined && { care }) } : undefined;
  if (!whole) return;
  p.temperatureK += whole;
  if (p.hydrospherePct > 5 && p.hydrospherePct < 96 && p.temperatureK < 303) p.hydrospherePct = clamp(p.hydrospherePct + whole * 0.5, 0, 96);
}

/** What the warming does to a world's fields, coasts, and tempers. */
export function climateEffects(p: Pick<Planet, 'climate' | 'biome'>): Partial<WorldEffects> | undefined {
  const c = p.climate;
  if (!c || c.warming < 1.5) return c?.care !== undefined ? { industry: -0.04 } : undefined;
  const w = c.warming;
  return {
    food: Math.round((COLD.has(p.biome) ? Math.min(0.1, w * 0.012) : -Math.min(0.2, (w - 1) * 0.018)) * 1000) / 1000,
    housing: -Math.round(Math.min(0.08, w * 0.007) * 1000) / 1000,
    calm: -Math.round(Math.min(0.5, w * 0.05) * 100) / 100,
    ...(c.care !== undefined && { industry: -0.04 }),
  };
}

export function stepClimate(ctx: HistoryContext, year: number) {
  for (const s of ctx.systems) {
    for (const p of s.planets) {
      if (!LIVING.has(p.biome) || (p.populationBillions < 1 && !p.climate)) continue;
      const emp = p.colonyEmpireId ? ctx.empireById.get(p.colonyEmpireId) : undefined;
      const nation = emp && isNation(emp) ? emp : undefined;
      const jobs = p.populationBillions > 0 && nation ? societyOf(p).jobs : undefined;
      const work = jobs ? p.populationBillions * (jobs.industry + jobs.extraction * 0.6 + 0.12) * (p.specialty?.kind === 'forge' || p.specialty?.kind === 'factory' ? 1.8 : 1) : 0;
      const air = 0.6 + (p.size / 17) ** 2;
      const smoke = nation ? (work / air) * 0.115 * soot(nation) * (p.climate?.care !== undefined ? 0.35 : 1) : 0;
      heat(p, smoke - (p.climate?.warming ?? 0) * 0.1);
      if (!nation || !p.climate) continue;
      const { warming, care } = p.climate;

      // People who can see what is happening, and are asked, sometimes stop it
      if (care === undefined && warming > 3 && !COLD.has(p.biome)) {
        const will = (societyOf(p).education - 0.35) * 0.14 + (nation.authority === 'Democratic' ? 0.03 : 0) + (ruledBy(nation, 'Populists') || ruledBy(nation, 'Technologists') ? 0.03 : ruledBy(nation, 'Traders') ? -0.03 : 0) - (nation.ethics.includes('Materialist') ? 0 : 0.01);
        if (ctx.worldRng.chance(Math.max(0.004, will))) {
          p.climate = { ...p.climate, care: year };
          note(p, year, 'Its people agreed to limit the smoke.');
          tell(ctx, year, p, `The ${p.name} Clean Air Accord`, /Clean Air Accord$/, 400, ctx.phrases.pick('clean-air', [
            `${p.name} had warmed by ${Math.round(warming)}°C since its industry began. Its assembly set binding limits on foundry exhaust, and ${nation.name} accepted a lower quota of alloys in return.`,
            `After three failed harvests in ten years, ${p.name} closed its oldest smelters and moved the rest into orbit at the expense of ${nation.name}.`,
            `Coastal districts of ${p.name} refused to pay taxes until the furnaces were filtered. ${nation.name} signed emission limits into the planetary charter.`,
          ]), nation, [{ text: `${Math.round(warming)}°C of warming` }, { text: 'Public scientific literacy regarding emissions' }]);
        }
      }

      const next = hotter(p);
      if (warming < TURNS || !next || p.isHomeworld || !ctx.worldRng.chance(0.2)) continue;
      const was = biomeLabel(p.biome).toLowerCase(), now = biomeLabel(next).toLowerCase();
      const kinder = COLD.has(p.biome);
      p.biome = next;
      p.habitability = clamp(p.habitability + (kinder ? 8 : -13), 30, 100);
      // What was unusual is normal from now on
      p.climate = { warming: 2, ...(care !== undefined && { care }) };
      note(p, year, `${Math.round(warming)}°C of warming turned the ${was} world ${now}.`);
      tell(ctx, year, p, `The Warming of ${p.name}`, /^The Warming of /, 300, ctx.phrases.pick(kinder ? 'warm-kind' : 'warm-harsh', kinder ? [
        `Waste heat and furnace gases raised the mean temperature of ${p.name} by ${Math.round(warming)}°C. Surveyors of ${nation.name} reclassified the ${was} world as ${now}, and farms followed the ice as it withdrew.`,
        `Unintended industrial emissions over ${year - (p.settledYear ?? nation.foundedYear)} years thawed large tracts of ${p.name}, opening permafrost basins to cultivation within a generation.`,
      ] : [
        `Furnace gases raised the mean temperature of ${p.name} by ${Math.round(warming)}°C. Rain belts moved, forests died back, and ${nation.name} reclassified the ${was} world as ${now}.`,
        `The last ${was} valleys of ${p.name} failed within one lifetime. ${nation.name} had tracked the warming for generations and shipped in food rather than close the foundries.`,
        `Historical survey imagery of ${p.name} no longer matches surface conditions. ${Math.round(warming)}°C of warming shifted the climate to ${now}, forcing the abandonment of early agricultural basins.`,
      ]), nation, warmed(ctx, p, year));
    }
  }
}

/** Where a world's warming comes from. */
const warmed = (ctx: HistoryContext, p: Planet, year: number): Cause[] => reasons(
  given('Smoke from its industry', latest(ctx, year, 1500, (e) => e.category === 'worlds' && e.systemId === p.systemId && /(Forge|Factory) World$/.test(e.title))),
  p.populationBillions > 20 && { text: `Industrial and transit demand from ${Math.round(p.populationBillions)} billion residents` },
);

/** How much likelier a disaster is on a world that has warmed. */
export function warmthFactor(p: Planet, kind: PhenomenonKind): number {
  const w = p.climate?.warming ?? 0;
  if (kind === 'greatFlood' || kind === 'greatDrought' || kind === 'centuryStorm' || kind === 'redTide') return 1 + w * 0.35;
  return kind === 'iceAge' ? Math.max(0.05, 1 - w * 0.25) : 1;
}

/** The physical reasons behind a disaster. */
export function whyStruck(ctx: HistoryContext, p: Planet, kind: PhenomenonKind, year: number): Cause[] {
  const star = ctx.systemById.get(p.systemId)!.spectralClass;
  const m = motionOf(p, star), sky = skyOf(p, m);
  const w = Math.round(p.climate?.warming ?? 0);
  const warm = w >= 2 && given(`${w}°C of warming from industry`, latest(ctx, year, 900, (e) => e.category === 'worlds' && e.systemId === p.systemId && /(Forge|Factory) World$|^The Warming of/.test(e.title)));
  const lean = m.tilt > 34 && { text: `An axis that leans by ${m.tilt}°` };
  const oval = m.eccentricity > 0.12 && { text: 'An uneven orbit that takes it far from its star' };
  const tides = sky.tide >= 8 && { text: `Tides of ${Math.round(sky.tide)} m, which flex the ground as well as the sea` };
  const mined = p.specialty?.kind === 'mining' && given('Mines dug deep into the crust', latest(ctx, year, 2000, (e) => e.category === 'worlds' && e.systemId === p.systemId && /Mining World$/.test(e.title)));
  const first = (...list: Parameters<typeof reasons>) => { const r = reasons(...list); return r.slice(0, 3); };
  const or = (list: Cause[], text: string) => (list.length ? list : [{ text }]);
  switch (kind) {
    case 'iceAge': return or(first(lean, oval), 'A slow wobble of its axis');
    case 'greatDrought': return or(first(warm, sky.swing > 40 && { text: `Seasons ${sky.swing}°C apart` }), 'Large-scale shifts in atmospheric circulation');
    case 'greatFlood': return or(first(warm, tides), 'Ice caps that melted on their own');
    case 'centuryStorm': return or(first(warm, m.dayHours !== null && m.dayHours < 15 && { text: `A day of only ${m.dayHours} hours, which whips up the winds` }), 'Warm seas under a cold sky');
    case 'desertStorm': return first(p.atmosphere === 'Trace' && { text: 'Air too thin to hold the dust down' }, { text: 'Dry ground with nothing growing on it' });
    case 'supervolcano': case 'quakes': return or(first(tides, mined), 'Pressure under old faults');
    case 'meteorRain': return [{ text: 'A comet that broke up near the star' }];
    case 'roguePlanet': return [{ text: 'A world without a star, passing through by chance' }];
    case 'fieldFlip': return or(first(m.dayHours !== null && m.dayHours > 60 && { text: 'A core that turns too slowly to hold a steady field' }), 'A core that turned over, as it does every few hundred thousand years');
    case 'redTide': return or(first(warm, p.populationBillions > 10 && { text: 'Runoff from farms and sewers' }), 'Warm, still water');
    case 'sporeBloom': return first(warm, { text: 'Settlers clearing forest that had never been touched' });
    case 'goldenSummer': return or(first(m.eccentricity > 0.05 && { text: 'Favorable orbital phase' }), 'A quiet star and steady rains');
    case 'crystalPlague': return [{ text: 'Deep-crust excavation into unstable formations' }];
    case 'singingSky': return [{ text: 'A restless star and a strong magnetic field' }];
    default: return [];
  }
}
