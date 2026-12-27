import type { Moon, Planet, PlanetMotion, SpectralClass, StarSystem } from '../types/galaxy';
import type { WorldEffects } from './features';
import { PRNG } from './prng';
import { speak, wordFor } from './tongue';
import { clamp, upper } from './util';

/**
 * How worlds move: the length of their days and years, the lean of their axis, the pull of their
 * moons, and the seasons and calendars that follow. Everything comes from the star's mass, the size
 * of the orbit, and the world itself, so the same world always gets the same answer.
 */

const STAR_MASS: Record<SpectralClass, number> = { O: 20, B: 5, A: 2, F: 1.35, G: 1, K: 0.75, M: 0.35, WhiteDwarf: 0.6, Neutron: 1.4, BlackHole: 9 };
const YEAR = 365.25;
const isGiant = (p: Pick<Planet, 'biome'>) => p.biome === 'GasGiant' || p.biome === 'IceGiant';

/** In Earth radii. */
export const radiusOf = (p: Pick<Planet, 'size' | 'biome'>) => (isGiant(p) ? 3.5 + (Math.max(26, p.size) - 26) * 0.8 : p.size / 17);
/** In Earth masses. */
export const massOf = (p: Pick<Planet, 'size' | 'biome' | 'gravityG'>) => p.gravityG * radiusOf(p) ** 2;

/** In standard days, by Kepler's third law. */
export const yearDaysOf = (orbitAU: number, star: SpectralClass) => YEAR * Math.sqrt(Math.max(0.0005, orbitAU) ** 3 / STAR_MASS[star]);
/** Closer in than this, the star has long since braked a world's turning. */
export const lockRadius = (star: SpectralClass) => 0.48 * Math.cbrt(STAR_MASS[star]);

/** Rolls the motion of a world. Large moons steady the axis and slow the day; close stars brake it. */
export function rollMotion(p: Planet, star: SpectralClass): PlanetMotion {
  const rng = new PRNG(`${p.id}|${p.orbitRadiusAU}|motion`);
  const yearDays = yearDaysOf(p.orbitRadiusAU, star);
  const moon = Math.max(0, ...p.moons.map((m) => m.radiusKm));
  const spin = rng.next(), lean = rng.next(), stretch = rng.next(), hold = rng.next();
  const near = p.orbitRadiusAU < lockRadius(star) && !isGiant(p);
  const eccentricity = Math.round((near ? 0.06 : 0.34) * stretch ** 3.6 * 1000) / 1000;
  if (p.character?.features.includes('tidalLock') || (near && p.habitability <= 0 && hold < 0.7)) return { yearDays, dayHours: null, tilt: Math.round(lean * 3), eccentricity };
  // Three turns in two years, as Mercury does, which makes one day last two years
  if (near) return { yearDays, dayHours: Math.round(yearDays * 480) / 10, tilt: Math.round(lean * 4), eccentricity };
  const hours = isGiant(p) ? 9 + spin * 9 : spin > 0.95 ? 120 + (spin - 0.95) * 40000 : spin < 0.08 ? 7 + spin * 60 : 14 + ((spin - 0.08) / 0.87) ** 1.5 * (moon > 1500 ? 34 : 26);
  const tilt = moon > 1100 ? 8 + lean * 24 : isGiant(p) && lean > 0.93 ? 82 + (lean - 0.93) * 200 : lean ** 1.7 * 72;
  return { yearDays, dayHours: Math.round(hours * 10) / 10, tilt: Math.round(tilt), eccentricity };
}

/** Gives a motion to every world that has none, and keeps years true to the star. */
export function layMotions(systems: StarSystem[]) {
  for (const s of systems) for (const p of s.planets) p.motion ??= rollMotion(p, s.spectralClass);
}
/** The motion of a world, worked out on the spot for maps saved before worlds had one. */
export const motionOf = (p: Planet, star: SpectralClass): PlanetMotion => p.motion ?? rollMotion(p, star);
/** The same worlds around another star. */
export const underStar = (p: Planet, star: SpectralClass): Planet => ({ ...p, motion: rollMotion({ ...p, motion: undefined } as Planet, star) });

// ---------------------------------------------------------------- moons and tides

export interface MoonOrbit { moon: Moon; distanceKm: number; days: number; tide: number }

/** Where each moon goes round, how long it takes, and the tide it raises, in metres on an open coast. */
export function moonOrbits(p: Planet): MoonOrbit[] {
  const rng = new PRNG(`${p.id}|moons`);
  const R = radiusOf(p), M = massOf(p);
  let far = isGiant(p) ? rng.range(5, 11) : rng.range(26, 78);
  return p.moons.map((moon) => {
    const distanceKm = far * R * 6371;
    far *= rng.range(1.45, 2.1);
    return {
      moon, distanceKm,
      days: 27.32 * Math.sqrt((distanceKm / 384400) ** 3 / Math.max(0.01, M)),
      tide: 2 * (moon.radiusKm / 1737) ** 3 * (384400 / distanceKm) ** 3 * (R ** 4 / Math.max(0.05, M)),
    };
  });
}

export interface Sky {
  moons: MoonOrbit[];
  /** Metres between high and low water on an open coast, at most */
  tide: number;
  /** Degrees between the warmest and the coldest part of the year, away from the equator */
  swing: number;
  effects: Partial<WorldEffects>;
}

/** Kept with what they were worked out from, because seas and warmth change while the motion does not */
const skies = new WeakMap<PlanetMotion, { sky: Sky; water: number; heat: number; bearable: boolean; size: number; gravity: number; moons: Planet['moons']; biome: Planet['biome'] }>();
/** What the sky does to a world. */
export function skyOf(p: Planet, m: PlanetMotion): Sky {
  const k = skies.get(m);
  if (k && k.water === p.hydrospherePct && k.heat === p.temperatureK && k.bearable === p.habitability > 0 && k.size === p.size && k.gravity === p.gravityG && k.moons === p.moons && k.biome === p.biome) return k.sky;
  const moons = isGiant(p) || p.moons.length ? moonOrbits(p) : [];
  // The star pulls too, which only shows where the world turns under it
  const stellar = m.dayHours === null ? 0 : (m.dayHours > 200 ? 0.22 : 0.9) * (YEAR / m.yearDays) ** 2 * (radiusOf(p) ** 4 / Math.max(0.05, massOf(p)));
  const tide = p.hydrospherePct < 8 || isGiant(p) ? 0 : Math.round(Math.min(45, moons.reduce((n, x) => n + x.tide, 0) + stellar) * 10) / 10;
  // Short years are over before the ground has time to warm or cool, and seas even things out
  const time = (1 - Math.exp(-m.yearDays / 180)) * (1 - 0.45 * (p.hydrospherePct / 100));
  const swing = Math.round((95 * Math.sin((Math.min(90, m.tilt) * Math.PI) / 180) + p.temperatureK * m.eccentricity * 0.55) * time);
  const effects: Partial<WorldEffects> = {};
  const add = (k: keyof WorldEffects, by: number) => { effects[k] = Math.round(((effects[k] ?? 0) + by) * 1000) / 1000; };
  if (p.habitability > 0) {
    add('food', swing > 24 ? -Math.min(0.12, (swing - 24) * 0.003) : swing < 9 ? 0.04 : 0);
    if (m.dayHours !== null && m.dayHours > 90) { add('food', -0.06); add('housing', -0.04); }
    if (tide >= 6) { add('energy', Math.min(0.08, tide * 0.006)); add('housing', -Math.min(0.06, tide * 0.002)); }
    if (tide >= 3 && tide < 20 && p.hydrospherePct > 30) add('food', 0.03);
  }
  const sky = { moons, tide, swing, effects };
  skies.set(m, { sky, water: p.hydrospherePct, heat: p.temperatureK, bearable: p.habitability > 0, size: p.size, gravity: p.gravityG, moons: p.moons, biome: p.biome });
  return sky;
}

// ---------------------------------------------------------------- in words

export function duration(days: number): string {
  if (days < 2) return `${Math.round(days * 240) / 10} hours`;
  if (days < 700) return `${days < 20 ? Math.round(days * 10) / 10 : Math.round(days)} days`;
  const years = days / YEAR;
  return `${years < 20 ? Math.round(years * 10) / 10 : Math.round(years)} years`;
}
export const dayText = (m: PlanetMotion) => (m.dayHours === null ? 'None: one side always faces the star' : m.dayHours > 72 ? duration(m.dayHours / 24) : `${m.dayHours} hours`);

export function seasonText(p: Planet, m: PlanetMotion): string {
  const { swing } = skyOf(p, m);
  const quarter = duration(m.yearDays / 4);
  if (m.dayHours === null) return 'No seasons. The sun never moves in the sky.';
  if (m.dayHours > m.yearDays * 24) return `No seasons. Daylight lasts ${duration(m.dayHours / 48)}, and so does the night.`;
  const why = m.eccentricity > 0.14 && m.tilt < 20 ? 'They come from an uneven orbit, so the whole world has them at once.' : m.tilt > 50 ? 'Its poles see months of sun and months of dark.' : '';
  if (swing < 6) return m.tilt < 6 ? 'Hardly any seasons. The axis stands almost upright.' : `Seasons too short to matter, ${quarter} each.`;
  return `${swing < 18 ? 'Mild' : swing < 36 ? 'Marked' : swing < 60 ? 'Harsh' : 'Extreme'} seasons of ${quarter}, about ${swing}°C apart. ${why}`.trim();
}
export const tideText = (tide: number) => (tide <= 0 ? 'None' : tide < 0.5 ? 'Barely any' : `${tide < 10 ? tide.toFixed(1) : Math.round(tide)} m${tide >= 12 ? ', severe coastal surge' : tide >= 5 ? ', high' : ''}`);

// ---------------------------------------------------------------- calendars

export interface Month { name: string; meaning: string; days: number }
export interface Calendar {
  /** Local days in a year; null where the sun never sets */
  daysPerYear: number | null;
  months: Month[];
  /** What the months follow */
  basis: string;
  /** Galactic year in which local counting begins, and what it counts from */
  epoch: number;
  since: string;
  /** Standard years in one counted year */
  yearLength: number;
  /** What a counted year is when the world's own is too short to be of use */
  counted: string;
}

const SEASONS = {
  warm: [['First Rain', 'Sowing', 'Green Fields', 'Lambs', 'Blossom'], ['High Sun', 'Long Days', 'Heat', 'Storms', 'Bees'], ['Harvest', 'Gathering', 'Falling Leaves', 'Winds', 'Cider'], ['Short Days', 'Fires', 'Rest', 'Returning Light', 'Bare Trees']],
  cold: [['Thaw', 'Mud', 'Broken Ice', 'Swollen Rivers', 'Nests'], ['Open Water', 'White Nights', 'Hay', 'Fishing', 'Midges'], ['First Frost', 'Slaughter', 'Closing Ice', 'Smoke', 'Berries'], ['Deep Snow', 'Long Dark', 'Still Air', 'Lamps', 'Furs']],
  dry: [['Wells', 'Blossom', 'Cool Wind', 'Foals', 'Green Banks'], ['Dust', 'White Sky', 'Empty Roads', 'Mirage', 'Shade'], ['Clouds', 'Floods', 'Planting', 'Markets', 'Frogs'], ['Cold Nights', 'Stars', 'Weaving', 'Caravans', 'Embers']],
  sea: [['Calm', 'Spawning', 'First Boats', 'Clear Water', 'Eggs'], ['Long Swell', 'Warm Currents', 'Regatta', 'Haze', 'Glowing Water'], ['Storm Watch', 'High Water', 'Nets', 'Driftwood', 'Salt'], ['Grey Water', 'Mending', 'Lanterns', 'Whales', 'Fog']],
};

/** How the people of a world count time. */
/** The date that falls at a given share of the way through the year. */
export function dateAt(c: Calendar, at: number): string | null {
  let left = at * c.months.reduce((n, m) => n + m.days, 0);
  for (const m of c.months) {
    if (left < m.days) return `${Math.floor(left) + 1} ${m.name}`;
    left -= m.days;
  }
  return null;
}

export function calendarOf(p: Planet, star: SpectralClass): Calendar {
  const m = motionOf(p, star);
  const rng = new PRNG(`${p.id}|calendar`);
  const kind = p.hydrospherePct > 82 ? 'sea' : ['Arctic', 'Tundra', 'Alpine', 'Frozen', 'BarrenCold'].includes(p.biome) ? 'cold' : ['Desert', 'Arid', 'Savanna'].includes(p.biome) ? 'dry' : 'warm';
  const epoch = p.isHomeworld ? -rng.int(18, 96) * 100 - rng.int(0, 99) : p.settledYear ?? 0;
  const since = p.isHomeworld ? rng.pick(['the first city', 'the first written year', 'the first harvest ever counted', 'the first recorded dynasty']) : 'the landing';
  const turning = m.dayHours !== null && m.dayHours < m.yearDays * 24;
  const days = turning ? (m.yearDays * 24) / m.dayHours! : null;
  const short = m.yearDays < 120;
  // Where years fly past, people count bundles of them
  const bundle = short ? Math.max(2, Math.round(YEAR / m.yearDays)) : 1;
  const base = { epoch, since, daysPerYear: days && Math.round(days), yearLength: (m.yearDays * bundle) / YEAR, counted: bundle > 1 ? `${bundle} turns around the star` : 'one turn around the star' };
  if (!turning || days! < 30) {
    return { ...base, months: [], basis: m.dayHours === null ? 'With no sunrise to count, people keep shifts by the clock, one standard day at a time.' : days && days >= 2 ? `The year is only ${Math.round(days)} days long and is not subdivided into months.` : 'One day outlasts the year, so people keep shifts by the clock, one standard day at a time.' };
  }
  const moon = skyOf(p, m).moons.reduce<MoonOrbit | undefined>((a, b) => (b.moon.radiusKm > (a?.moon.radiusKm ?? 0) ? b : a), undefined);
  const cycle = moon && 1 / (1 / moon.days - 1 / m.yearDays);
  const moons = cycle && cycle > 0 ? Math.round(m.yearDays / cycle) : 0;
  const lunar = moons >= 4 && moons <= 20;
  const count = lunar ? moons : days! < 90 ? 4 : rng.pick([8, 10, 12, 12, 16]);
  const names = SEASONS[kind].map((list) => rng.shuffle([...list]));
  const used = new Map<string, number>();
  const months: Month[] = [];
  for (let i = 0, left = Math.round(days!); i < count; i++) {
    const n = Math.round(left / (count - i));
    left -= n;
    const season = Math.min(3, Math.floor((i / count) * 4));
    const nth = used.get(`${season}`) ?? 0;
    used.set(`${season}`, nth + 1);
    const word = names[season][nth % names[season].length];
    const again = nth >= names[season].length;
    const name = p.tongue?.lexicon ? upper(`${again ? wordFor(p.tongue, 'second') : ''}${wordFor(p.tongue, word)}`) : speak(rng, p.tongue, 'given');
    months.push({ name, meaning: again ? `Second ${word}` : word, days: n });
  }
  return { ...base, months, basis: lunar ? `The months follow ${moon!.moon.name}, which goes from full to full in ${duration(cycle!)}.` : `The year is split into ${count} parts of equal length.` };
}

/** The local year in a galactic year, counting the first as 1; null before counting began. */
export const localYear = (c: Calendar, year: number): number | null => (year < c.epoch ? null : Math.floor((year - c.epoch) / c.yearLength) + 1);
export const yearNote = (c: Calendar, year: number): string => {
  const n = localYear(c, year);
  return n === null ? 'Before local epoch' : `${upper(`year ${n.toLocaleString('en-US')}`)} since ${c.since}`;
};

/** Which disasters a world's motion makes more likely, as a factor on their usual chance. */
export function strain(p: Planet): { ice: number; quake: number } {
  if (!p.motion) return { ice: 1, quake: 1 };
  const sky = skyOf(p, p.motion);
  return { ice: clamp(0.5 + p.motion.tilt / 45 + p.motion.eccentricity * 5, 0.5, 2.6), quake: clamp(0.8 + sky.tide / 14, 0.8, 2.6) };
}
