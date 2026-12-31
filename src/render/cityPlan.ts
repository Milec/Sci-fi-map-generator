import { communitiesOn, communityText } from '../sim/migrants';
import { companiesAt, COMPANY_KINDS } from '../sim/companies';
import { dealingsWith } from '../sim/diplomacy';
import { cultureOf } from '../sim/cultures';
import { cityStory, inRuins } from '../sim/cities';
import { POWERS } from '../sim/features';
import { hashString, PRNG } from '../sim/prng';
import { speak } from '../sim/tongue';
import { headcount, shortNationName } from '../sim/narrative';
import { currentRuler } from '../sim/leaders';
import { SURFACE_H, SURFACE_W, TERRAIN_KEYS, type Place, type Surface } from '../sim/surface';
import type { GalaxyData, Planet } from '../types/galaxy';
import { area, buildStyle, centroid, circle, clip, hex, inset, line, mix, namer, path, shape, smoothPath, STYLE_NOTES, type BuildStyle, type Plan, type Point, type Spot } from './plan';

/** The streets of one city, laid out from what is known about its world, its people, and its nation. */

const SIZE = 1000;
const MID = SIZE / 2;

type Quarter =
  | 'government' | 'market' | 'old' | 'homes' | 'poor' | 'rich' | 'industry' | 'port' | 'temple' | 'academy' | 'garrison' | 'park' | 'spaceport' | 'aliens' | 'turf' | 'farms' | 'ruin' | 'new';

const QUARTERS: Record<Quarter, { roof: string; block: number; label: string }> = {
  government: { roof: '#c9b06a', block: 2600, label: 'Government' },
  market: { roof: '#c98a5a', block: 900, label: 'Market' },
  old: { roof: '#a8796a', block: 750, label: 'Old town' },
  homes: { roof: '#8f97ad', block: 1300, label: 'Homes' },
  rich: { roof: '#b9c3d6', block: 2400, label: 'Villas' },
  poor: { roof: '#6f6a6c', block: 480, label: 'Tenements' },
  industry: { roof: '#6f7f95', block: 3600, label: 'Works' },
  port: { roof: '#7391a6', block: 1700, label: 'Harbor' },
  temple: { roof: '#d2c7a0', block: 2000, label: 'Temple quarter' },
  academy: { roof: '#86a8c9', block: 2100, label: 'Schools' },
  garrison: { roof: '#7b8a6c', block: 2500, label: 'Garrison' },
  park: { roof: '#5b8a5e', block: 90000, label: 'Gardens' },
  spaceport: { roof: '#7d8794', block: 5200, label: 'Spaceport' },
  aliens: { roof: '#a68fc4', block: 900, label: 'Foreign quarter' },
  turf: { roof: '#8a6f80', block: 700, label: 'Contested streets' },
  ruin: { roof: '#4a4144', block: 620, label: 'Ruins' },
  new: { roof: '#a9b6b0', block: 1700, label: 'Rebuilt sector' },
  farms: { roof: '#8d8a4a', block: 5200, label: 'Farms' },
};

const LIQUID = new Set(['deep', 'sea', 'seaIce', 'acid', 'lava', 'frost'].map((k) => TERRAIN_KEYS.indexOf(k as never)));

/** Which way the open sea lies from a city, if it is close enough to matter. */
function shoreOf(surface: Surface, place: Pick<Place, 'lat' | 'lon'>): number | null {
  let x = 0, y = 0, wet = 0;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    for (const far of [2, 3.5, 5]) {
      const lat = place.lat - Math.sin(a) * far;
      if (Math.abs(lat) >= 89) continue;
      const lon = place.lon + (Math.cos(a) * far) / Math.max(0.2, Math.cos((place.lat * Math.PI) / 180));
      const cx = Math.floor((((lon + 180) % 360 + 360) % 360) / 360 * SURFACE_W) % SURFACE_W;
      const cy = Math.min(SURFACE_H - 1, Math.floor(((90 - lat) / 180) * SURFACE_H));
      if (!LIQUID.has(surface.terrain[cy * SURFACE_W + cx])) continue;
      x += Math.cos(a);
      y += Math.sin(a);
      wet++;
    }
  }
  return wet >= 8 && Math.hypot(x, y) > 3 ? Math.atan2(y, x) : null;
}

/** Cuts a district into blocks. `angle` keeps streets parallel; without it each cut follows the longest side. */
function subdivide(rng: PRNG, p: Point[], size: number, street: number, angle: number | null, out: Point[][], depth = 0) {
  const a = Math.abs(area(p));
  if (a < 60) return;
  if (a < size * (0.8 + rng.next() * 0.7) || depth > 11) {
    const b = inset(p, street);
    if (b.length > 2 && Math.abs(area(b)) > 25) out.push(b);
    return;
  }
  let along = 0;
  if (angle === null) {
    let best = 0;
    p.forEach((q, i) => {
      const r = p[(i + 1) % p.length];
      const d = Math.hypot(r[0] - q[0], r[1] - q[1]);
      if (d > best) [best, along] = [d, Math.atan2(r[1] - q[1], r[0] - q[0])];
    });
    along += rng.range(-0.12, 0.12);
  } else {
    // Cut across whichever way the piece is longer
    const span = (t: number) => {
      const v = p.map(([x, y]) => x * Math.cos(t) + y * Math.sin(t));
      return Math.max(...v) - Math.min(...v);
    };
    along = span(angle) >= span(angle + Math.PI / 2) ? angle : angle + Math.PI / 2;
  }
  const v = p.map(([x, y]) => x * Math.cos(along) + y * Math.sin(along));
  const [lo, hi] = [Math.min(...v), Math.max(...v)];
  const cut = lo + (hi - lo) * rng.range(0.4, 0.6);
  const at: Point = [Math.cos(along) * cut, Math.sin(along) * cut];
  const nrm: Point = [Math.cos(along), Math.sin(along)];
  for (const half of [clip(p, at, nrm), clip(p, at, [-nrm[0], -nrm[1]])]) if (half.length > 2) subdivide(rng, half, size, street, angle, out, depth + 1);
}

function voronoi(sites: Point[], hull: Point[]): Point[][] {
  return sites.map((s, i) => {
    let cell = hull;
    sites.forEach((t, j) => {
      if (i === j || cell.length < 3) return;
      cell = clip(cell, [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2], [t[0] - s[0], t[1] - s[1]]);
    });
    return cell;
  });
}

const FIRST = ['Salt', 'Lantern', 'Copper', 'Glass', 'Long', 'Broken', 'Silver', 'Amber', 'Low', 'High', 'Bell', 'Ash', 'Green', 'Iron', 'North', 'Old', 'Red', 'Star', 'Tide', 'Quiet', 'Crooked', 'Winter'];

export function cityPlan(g: GalaxyData, planet: Planet, surface: Surface, place: Place): Plan {
  const rng = new PRNG(hashString(`${planet.id}|${place.id}|streets`));
  const nation = g.empires.find((e) => e.id === planet.colonyEmpireId) ?? null;
  const people = Object.entries(planet.demographics ?? {}).sort((a, b) => b[1] - a[1]);
  const species = g.species.find((s) => s.id === people[0]?.[0]) ?? g.species.find((s) => s.id === (nation?.speciesId ?? planet.nativeSpeciesId)) ?? null;
  const style: BuildStyle = buildStyle(species, nation);
  const system = g.systems.find((s) => s.id === planet.systemId);
  const soc = planet.society;
  const pop = place.people ?? 0;
  const dev = surface.development;
  const once = namer();
  const word = () => rng.pick(FIRST);
  // What is on record about this city: its age, its masters, and what was done to it
  const past = place.city === undefined ? undefined : planet.cities?.[place.city];
  const age = past ? g.currentYear - past.since : 0;
  const wound = past && inRuins(past);
  const healed = past?.marks?.filter((m) => m.kind === 'rebuilt').at(-1);
  const founder = past?.by ? g.empires.find((e) => e.id === past.by) : undefined;
  const capital = place.kind === 'capital' && nation?.capitalSystemId === planet.systemId;

  // Where nobody can breathe outside, or there is no ground, the city lives under domes
  const domed = planet.atmosphere === 'None' || planet.atmosphere === 'Toxic' || planet.biome === 'Molten' || /Gas|IceGiant/.test(planet.biome);
  const shore = domed ? null : shoreOf(surface, place);

  const spread = Math.min(1, Math.max(0.12, Math.log10(1 + pop * 1000) / 3.6));
  const count = Math.round(7 + spread * 24);
  const radius = 175 + spread * 245;
  const center: Point = [MID, MID];

  // Districts: smaller near the middle, so the center is the busiest
  let sites: Point[] = [center];
  for (let i = 1; i < count; i++) {
    const r = radius * Math.sqrt(i / count) * rng.range(0.86, 1.08), a = i * 2.39996 + rng.range(-0.25, 0.25);
    sites.push([center[0] + Math.cos(a) * r, center[1] + Math.sin(a) * r]);
  }
  const rim: Point[] = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    const r = radius * 1.12 + (i % 3) * 5 + rng.range(-14, 14);
    return [center[0] + Math.cos(a) * r, center[1] + Math.sin(a) * r];
  });
  const hull: Point[] = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    return [center[0] + Math.cos(a) * radius * 1.14, center[1] + Math.sin(a) * radius * 1.14];
  });
  const coastAt: Point | null = shore === null ? null : [center[0] + Math.cos(shore) * radius * 0.72, center[1] + Math.sin(shore) * radius * 0.72];
  const land = (p: Point[]) => (coastAt ? clip(p, coastAt, [Math.cos(shore!), Math.sin(shore!)]) : p);
  let cells = voronoi(sites, hull).map(land);
  sites = sites.map((s, i) => (cells[i].length > 2 ? centroid(cells[i]) : s));
  cells = voronoi(sites, hull).map(land);
  const districts = cells
    .map((cell, i) => ({ cell, at: cell.length > 2 ? centroid(cell) : sites[i], from: 0, use: 'homes' as Quarter }))
    .filter((d) => d.cell.length > 2 && Math.abs(area(d.cell)) > 900);
  for (const d of districts) d.from = Math.hypot(d.at[0] - center[0], d.at[1] - center[1]) / radius;
  districts.sort((a, b) => a.from - b.from);

  // What goes where. Each request takes the free district that suits it best.
  const free = new Set(districts);
  const take = (use: Quarter, score: (d: (typeof districts)[number]) => number) => {
    let best: (typeof districts)[number] | null = null, top = -Infinity;
    for (const d of free) {
      const s = score(d);
      if (s > top) [best, top] = [d, s];
    }
    if (best) {
      best.use = use;
      free.delete(best);
    }
    return best;
  };
  const near = (d: { from: number }) => -d.from;
  const shoreward = (d: { at: Point }) => (coastAt ? (d.at[0] - center[0]) * Math.cos(shore!) + (d.at[1] - center[1]) * Math.sin(shore!) : 0);
  const spots: Spot[] = [];
  const spot = (d: { at: Point } | null, id: string, name: string, note: string, main = false) => {
    if (d) spots.push({ id: `${place.id}/${id}`, name: planet.placeNames?.[`${place.id}/${id}`] ?? name, note, x: Math.round(d.at[0]), y: Math.round(d.at[1]), main });
  };

  const room = districts.length, own = cultureOf(planet.tongue?.culture);
  const ruler = nation && currentRuler(nation);
  const seat = take('government', near);
  spot(seat, 'seat', capital ? `${own?.places.palace ?? 'Palace'} of ${shortNationName(nation!.name)}` : once(() => own ? `${place.name} ${own.places.hall}` : rng.pick([`${place.name} Hall`, `The ${word()} Court`, 'The Prefecture'])),
    capital ? `Seat of ${ruler ? `${ruler.title} ${ruler.name}` : nation!.name}` : 'Municipal administration and civil offices', true);
  spot(take('market', near), 'market', once(() => own ? `The ${word()} ${own.places.market}` : rng.pick([`The ${word()} Market`, `${speak(rng, planet.tongue, 'family')} Exchange`])), dev > 0.4 ? 'Wholesale exchange for off-world cargo and local goods' : 'Local provisions, hardware stalls, and labor hiring');
  const core = room > 9 ? take('old', near) : null;
  spot(core, 'old', once(() => `${word()} Gate`), past ? `Original urban core established ${past.since < 0 ? `${Math.abs(past.since)} years pre-FTL` : `in Year ${past.since}`}${founder ? ` by ${shortNationName(founder.name)}` : ''}${past.was?.length ? ` (formerly ${past.was[0].name})` : ''}` : 'Original settlement core and narrow street grid');
  // Old cities keep more of their crooked middle
  if (age > 700 && room > 14) take('old', near);
  if (age > 1500 && room > 20) take('old', near);
  if (wound) {
    const cause = wound.kind === 'sacked' ? `Razed${wound.by ? ` by ${shortNationName(g.empires.find((e) => e.id === wound.by)?.name ?? 'hostile forces')}` : ''}` : `Devastated by the ${(wound.what ?? 'catastrophe').toLowerCase().replace(/^the /, '')}`;
    spot(take('ruin', (d) => -Math.abs(d.from - 0.45)), 'ruin', once(() => rng.pick([`${word()} Exclusion Zone`, 'Scorched Sector', 'Condemned District'])), `${cause} in Year ${wound.year}; not yet rebuilt`);
    for (let i = 0; i < room * 0.14; i++) take('ruin', (d) => -Math.abs(d.from - 0.45) + rng.next() * 0.2);
  } else if (healed && g.currentYear - healed.year < 900 && room > 8) {
    const before = past!.marks!.filter((m) => m.year <= healed.year && (m.kind === 'sacked' || m.kind === 'struck')).at(-1);
    spot(take('new', (d) => -Math.abs(d.from - 0.45)), 'new', once(() => rng.pick([`${word()} New Grid`, 'Reconstruction Sector', 'Annex District'])), `Reconstructed in Year ${healed.year}${before ? ` following the ${before.kind === 'sacked' ? 'orbital raid' : 'disaster'} of Year ${before.year}` : ''}`);
    for (let i = 0; i < room * 0.1; i++) take('new', (d) => -Math.abs(d.from - 0.45) + rng.next() * 0.2);
  }
  if (coastAt) spot(take('port', shoreward), 'port', once(() => `${word()} Harbor`), 'Cargo piers, shuttle ferries, and bulk loading cranes');

  const faith = g.faiths?.find((f) => f.id === (planet.faithId ?? nation?.stateFaithId));
  if (faith) spot(take('temple', (d) => -Math.abs(d.from - 0.4)), 'temple', once(() => rng.pick([`Temple of ${faith.name.replace(/^The /, 'the ')}`, `${faith.name.replace(/^The /, '')} Sanctuary`])), `Primary temple of ${faith.name.replace(/^The /, 'the ')}`);
  const powers = planet.character?.powers ?? [];
  for (const [i, power] of powers.slice(0, room > 16 ? 3 : room > 9 ? 2 : 1).entries()) {
    const d = take('turf', (x) => -Math.abs(x.from - rng.range(0.4, 0.8)));
    spot(d, `power${i}`, power.name, `${POWERS[power.kind].label}, led by ${power.chief}. ${power.strength >= 75 ? 'Dominates local politics' : power.strength >= 40 ? 'Major regional influence' : 'Controls its own district'}`);
  }
  if (dev > 0.25) spot(take('spaceport', (d) => d.from - (coastAt ? shoreward(d) / radius : 0)), 'space', once(() => `${word()} Field`), 'Spaceport');
  if ((soc?.education ?? 0) > 0.4 && room > 8) spot(take('academy', (d) => -Math.abs(d.from - 0.5)), 'academy', once(() => rng.pick([`${speak(rng, planet.tongue, 'family')} Academy`, `University of ${place.name}`])), (soc?.jobs.research ?? 0) > 0.12 ? 'Major regional research institution' : 'Technical college and public schools');
  if (nation && room > 10) spot(take('garrison', (d) => -Math.abs(d.from - 0.75)), 'garrison', once(() => own ? `${speak(rng, planet.tongue, 'place')} ${own.places.fort}` : `Fort ${speak(rng, planet.tongue, 'family')}`), `Garrison of ${shortNationName(nation.name)}`);
  // The largest city on a world has the head offices, and a capital has the embassies
  const main = place.id === surface.places.find((p) => p.kind === place.kind)?.id;
  const firm = main && nation ? companiesAt(g, planet.systemId)[0] : undefined;
  if (firm && room > 7) spot(take('market', (d) => -Math.abs(d.from - 0.3)), 'firm', once(() => `${firm.name} ${firm.seatId === planet.systemId ? 'House' : 'Office'}`), `${firm.seatId === planet.systemId ? 'Head office' : 'Branch office'} of ${firm.name}. ${COMPANY_KINDS[firm.kind].what}`);
  const envoys = capital && nation ? dealingsWith(g, nation.id).filter((d) => d.embassy && d.embassy.until === undefined).map((d) => g.empires.find((e) => e.id !== nation.id && d.sides.includes(e.id))).filter((e) => !!e) : [];
  if (envoys.length && room > 9) spot(take('rich', (d) => -Math.abs(d.from - 0.35)), 'envoys', once(() => rng.pick(['Embassy Row', 'Legation Hill', 'The Envoys’ Mile'])), `Embassies of ${envoys.slice(0, 3).map((e) => shortNationName(e.name)).join(', ')}${envoys.length > 3 ? `, and ${envoys.length - 3} more` : ''}`);
  const minority = people.slice(1).find(([, share]) => share > 0.05);
  const other = minority && g.species.find((s) => s.id === minority[0]);
  // One people from abroad has given this district its name, in the city where most newcomers land
  const abroad = main ? communitiesOn(g, planet.id)[0] : undefined;
  if (abroad && room > 9) spot(take('aliens', (d) => -Math.abs(d.from - 0.7)), 'aliens', once(() => abroad.name), communityText(g, abroad));
  else if (other && room > 9) spot(take('aliens', (d) => -Math.abs(d.from - 0.7)), 'aliens', once(() => `Little ${speak(rng, other.tongue, 'place')}`), `Primary district of the city’s ${other.name} population`);
  const works = Math.max(1, Math.round(((soc?.jobs.industry ?? 0.2) + (soc?.jobs.extraction ?? 0.1)) * room * 0.4));
  for (let i = 0; i < works && free.size > room * 0.3; i++) {
    const d = take('industry', (x) => x.from + rng.next() * 0.4);
    if (i === 0) spot(d, 'works', once(() => `${word()} Works`), planet.minerals >= 7 ? 'Heavy smelters running round-the-clock shifts' : 'Fabrication yards and machine shops');
  }
  if (room > 8) spot(take('park', (d) => -Math.abs(d.from - 0.55) + rng.next() * 0.3), 'park', once(() => `${speak(rng, planet.tongue, 'family')} ${own?.sight[0] ?? 'Gardens'}`), planet.character?.life?.state === 'worshipped' ? `Shrine dedicated to the ${planet.character.life.name}` : own?.sight[1] ?? 'Public green belt and filtration park');
  const poor = Math.round((1 - (soc?.prosperity ?? 0.5)) * free.size * 0.5), rich = Math.round((soc?.prosperity ?? 0.4) * free.size * 0.3);
  for (let i = 0; i < poor; i++) take('poor', (d) => d.from + rng.next() * 0.3);
  for (let i = 0; i < rich; i++) take('rich', (d) => -Math.abs(d.from - 0.6) + rng.next() * 0.3);
  if (poor > 1) spot(districts.find((d) => d.use === 'poor') ?? null, 'poor', once(() => rng.pick([`The ${word()} Rows`, 'The Stacks', 'Lower Ward', 'Tin Town'])), 'Dense high-rise tenements with frequent power cuts');
  // Something that happened here, and is not forgotten
  const marked = past?.marks?.map((m) => g.events.find((e) => e.id === m.event)).filter((e) => !!e) ?? [];
  const recalled = marked.length ? marked : g.events.filter((e) => e.systemId === planet.systemId && ['war', 'crisis', 'catastrophe', 'wonder', 'dynasty', 'politics'].includes(e.category));
  const told = recalled.length ? recalled[Math.floor(rng.next() * recalled.length)] : null;
  if (told && room > 11) spot([...free][0] ?? null, 'monument', once(() => rng.pick(['Memorial Plaza', 'Remembrance Square', 'Civic Obelisk'])), `Commemorates “${told.title}”, Year ${told.year}`);
  if (room > 13) {
    const inn = [...free][2] ?? null;
    spot(inn, 'inn', once(() => `The ${rng.pick(['Rusty', 'Dead', 'Dry', 'Broken', 'Cold', 'Low-G'])} ${rng.pick(['Thruster', 'Airlock', 'Gantry', 'Bulkhead', 'Beacon', 'Spanner'])}`), 'Dockside bar where freelance crews and fixers negotiate contracts');
  }

  // ---- drawing
  const night = '#0d1322';
  const tint = hex(nation?.color, '#7c9cc9');
  const endless = planet.biome === 'Ecumenopolis';
  const ground = endless ? '#2b303c' : domed ? '#3a3a41' : surface.cover[0] && /forest|grass|jungle/.test(surface.cover[0].terrain) ? '#33422f' : /ice|frost|snow|tundra/i.test(surface.cover[0]?.terrain ?? '') ? '#59646f' : '#4a4334';
  const art: string[] = [`<rect width="${SIZE}" height="${SIZE}" fill="${ground}"/>`];
  for (let i = 0; i < 90; i++) art.push(circle(rng.range(0, SIZE), rng.range(0, SIZE), rng.range(20, 90), mix(ground, rng.chance(0.5) ? '#000000' : '#ffffff', 0.05), 'opacity="0.5"'));

  // On a world that is all city, the streets never end
  if (endless && !domed) {
    const around: Point[][] = [];
    subdivide(new PRNG(hashString(`${planet.id}|beyond`)), [[0, 0], [SIZE, 0], [SIZE, SIZE], [0, SIZE]], 2600, 3, null, around);
    art.push(shape(around.map(path).join(''), '#444b5c'));
  }

  if (coastAt) {
    const [cx, cy] = [Math.cos(shore!), Math.sin(shore!)];
    const wave = (off: number): Point[] => {
      const pts: Point[] = [];
      for (let t = -900; t <= 900; t += 45) {
        const k = off + Math.sin(t / 97 + pop) * 7 + (Math.abs(t) > radius ? Math.sin(t / 140 + 1) * 45 : 0);
        pts.push([coastAt[0] + cx * k - cy * t, coastAt[1] + cy * k + cx * t]);
      }
      pts.push([coastAt[0] + cx * 1500 - cy * 900, coastAt[1] + cy * 1500 + cx * 900], [coastAt[0] + cx * 1500 + cy * 900, coastAt[1] + cy * 1500 - cx * 900]);
      return pts;
    };
    const sea = planet.biome === 'Toxic' ? '#5d6b2c' : '#1f4a68';
    art.push(shape(path(wave(4)), mix(sea, '#cfe6ee', 0.28)), shape(path(wave(12)), sea), shape(path(wave(46)), mix(sea, '#04101c', 0.28)));
  }

  // Roads out of town
  const exits = Array.from({ length: 4 + rng.int(0, 2) }, (_, i) => (i / 5) * Math.PI * 2 + rng.range(-0.4, 0.4)).filter((a) => shore === null || Math.cos(a - shore) < 0.35);
  if (!domed) {
    for (const a of exits) {
      const bend = rng.range(-60, 60);
      const pts: Point[] = [center, [center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius], [center[0] + Math.cos(a) * 1500 - Math.sin(a) * bend * 4, center[1] + Math.sin(a) * 1500 + Math.cos(a) * bend * 4]];
      art.push(`<path d="${line(pts)}" fill="none" stroke="${mix(ground, '#d9c7a0', 0.4)}" stroke-width="7" stroke-linejoin="round"/>`);
    }
    // Fields and the last houses
    for (let i = 0; !endless && i < 26 * (0.4 + surface.farming); i++) {
      const a = rng.range(0, Math.PI * 2), r = radius * rng.range(1.18, 1.6);
      if (shore !== null && Math.cos(a - shore) * r > radius * 0.5) continue;
      const [x, y] = [center[0] + Math.cos(a) * r, center[1] + Math.sin(a) * r];
      const [w, h, t] = [rng.range(28, 62), rng.range(18, 40), rng.range(0, 3)];
      const box: Point[] = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => [x + u * Math.cos(t) - v * Math.sin(t), y + u * Math.sin(t) + v * Math.cos(t)]);
      art.push(shape(path(box), mix(rng.pick(['#8d8a4a', '#6c8443', '#a08f55']), ground, 0.45)));
    }
  }

  const street = 2.2;
  const roofs = new Map<string, string[]>();
  const roof = (color: string, d: string) => {
    const at = roofs.get(color);
    if (at) at.push(d);
    else roofs.set(color, [d]);
  };
  const lay = (cell: Point[], use: Quarter, at: Point) => {
    const q = QUARTERS[use];
    if (use === 'park') {
      roof('#47734b', smoothPath(inset(cell, 5)));
      for (let i = 0; i < 26; i++) {
        const [x, y] = [at[0] + rng.gaussian() * 22, at[1] + rng.gaussian() * 22];
        roof(rng.chance(0.5) ? '#5f9463' : '#3b6340', `M${Math.round(x)} ${Math.round(y)}m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0`);
      }
      return;
    }
    const blocks: Point[][] = [];
    const angle =
      use === 'new' ? 0.35
      : style === 'machined' ? 0
      : style === 'winged' ? Math.atan2(at[1] - center[1], at[0] - center[0])
      : style === 'plated' ? Math.PI / 4
      : use === 'poor' || use === 'old' || use === 'turf' ? null
      : dev > 0.45 ? rng.pick([0.2, 0.75, 1.2]) : null;
    const base = inset(cell, 4.5);
    if (base.length < 3) return;
    subdivide(rng, base, q.block, street, angle, blocks);
    for (const b of blocks) {
      // Most of what burned is gone, and the rest has no roof
      if (use === 'ruin') {
        if (rng.chance(0.45)) continue;
        roof(rng.chance(0.5) ? '#4a4144' : '#38343a', path(b));
        const open = inset(b, Math.sqrt(Math.abs(area(b))) * 0.2);
        if (open.length > 2) roof(ground, path(open));
        continue;
      }
      const shade = mix(q.roof, rng.chance(0.5) ? '#ffffff' : '#101624', Math.round(rng.next() * 3) * 0.06);
      if (style === 'grown') roof(shade, smoothPath(b));
      else if (style === 'carved') {
        roof(shade, path(b));
        const c = centroid(b);
        roof(mix(q.roof, '#ffffff', 0.24), path([c, b[0], b[1]]));
      } else roof(shade, path(b));
      // Courtyards and towers
      const a = Math.abs(area(b));
      if (a > 700 && rng.chance(0.5)) {
        const yard = inset(b, Math.sqrt(a) * 0.24);
        if (yard.length > 2) roof(use === 'industry' ? '#39424f' : mix(q.roof, '#1a2130', 0.55), style === 'grown' ? smoothPath(yard) : path(yard));
      }
    }
  };

  if (domed) {
    const order = [...districts];
    const size = (d: (typeof districts)[number]) => Math.min(86, Math.sqrt(Math.abs(area(d.cell)) / Math.PI) * 0.86);
    order.forEach((d, i) => {
      if (i === 0) return;
      const link = order.slice(0, i).sort((a, b) => Math.hypot(a.at[0] - d.at[0], a.at[1] - d.at[1]) - Math.hypot(b.at[0] - d.at[0], b.at[1] - d.at[1])).slice(0, rng.chance(0.35) ? 2 : 1);
      for (const l of link) art.push(`<path d="${line([d.at, l.at])}" stroke="#171d2b" stroke-width="17"/><path d="${line([d.at, l.at])}" stroke="#8fa3bf" stroke-width="10"/>`);
    });
    for (const d of order) {
      const r = size(d);
      art.push(circle(d.at[0] + 6, d.at[1] + 8, r + 4, '#000000', 'opacity="0.3"'), circle(d.at[0], d.at[1], r + 3, '#9fb2cd'), circle(d.at[0], d.at[1], r, '#232b3a'));
      const ring: Point[] = Array.from({ length: 22 }, (_, i) => [d.at[0] + Math.cos((i / 22) * Math.PI * 2) * (r - 4), d.at[1] + Math.sin((i / 22) * Math.PI * 2) * (r - 4)]);
      roofs.clear();
      lay(ring, d.use, d.at);
      for (const [color, ds] of roofs) art.push(shape(ds.join(''), color));
      art.push(`<path d="M${d.at[0] - r * 0.7} ${d.at[1] - r * 0.4}A${r * 0.85} ${r * 0.85} 0 0 1 ${d.at[0] - r * 0.1} ${d.at[1] - r * 0.82}" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.4"/>`);
    }
    roofs.clear();
  } else {
    art.push(shape(smoothPath(land(rim)), mix('#4b5161', ground, 0.35)));
    for (const d of districts) lay(d.cell, d.use, d.at);
    for (const [color, ds] of roofs) art.push(shape(ds.join(''), color, 'stroke="#141a28" stroke-width="0.8" stroke-opacity="0.55"'));
    // The line of the first walls, long since built over
    if (core && age > 500 && !endless) {
      const r = Math.max(70, Math.hypot(core.at[0] - center[0], core.at[1] - center[1]) + Math.sqrt(Math.abs(area(core.cell))) * 0.55);
      const ring = land(Array.from({ length: 24 }, (_, i): Point => { const a = (i / 24) * Math.PI * 2, k = r * (1 + Math.sin(i * 2.1 + pop) * 0.05); return [center[0] + Math.cos(a) * k, center[1] + Math.sin(a) * k]; }));
      art.push(`<path d="${path(ring)}" fill="none" stroke="#cdbb93" stroke-width="5" stroke-dasharray="16 11" stroke-linejoin="round" opacity="0.85"/>`);
    }
    // Older or more fearful nations wall themselves in
    const walled = dev < 0.45 || nation?.ethics.includes('Militarist') || nation?.ethics.includes('Xenophobe') || style === 'plated';
    if (walled) {
      const ring = land(hull.map(([x, y]) => [center[0] + (x - center[0]) * 0.985, center[1] + (y - center[1]) * 0.985]));
      art.push(`<path d="${path(ring)}" fill="none" stroke="#161c2a" stroke-width="13" stroke-linejoin="round"/><path d="${path(ring)}" fill="none" stroke="#a7a294" stroke-width="7" stroke-linejoin="round"/>`);
      ring.filter((_, i) => i % 3 === 0).forEach(([x, y]) => art.push(circle(x, y, 9, '#c4bfae', 'stroke="#161c2a" stroke-width="2.5"')));
    }
  }

  // The seat of power stands out, in the colors of the nation
  if (seat) {
    const [x, y] = seat.at;
    const sides = style === 'machined' ? 4 : style === 'grown' ? 9 : style === 'winged' ? 3 : style === 'plated' ? 8 : 6;
    const star = (r: number, dent: number): Point[] => Array.from({ length: sides * 2 }, (_, i) => {
      const a = (i / (sides * 2)) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * dent : r;
      return [x + Math.cos(a) * q, y + Math.sin(a) * q];
    });
    const big = capital ? 40 : 26;
    art.push(circle(x, y, big + 9, '#2a3142', 'opacity="0.85"'), shape(style === 'grown' ? smoothPath(star(big, 0.72)) : path(star(big, 0.72)), tint, `stroke="${night}" stroke-width="2"`), circle(x, y, big * 0.42, mix(tint, '#ffffff', 0.55)));
  }
  const field = districts.find((d) => d.use === 'spaceport');
  if (field && !domed) {
    for (const [dx, dy] of [[-22, -12], [20, -16], [2, 20]]) {
      const [x, y] = [field.at[0] + dx, field.at[1] + dy];
      art.push(circle(x, y, 13, '#b7c0cc', `stroke="${night}" stroke-width="2"`), circle(x, y, 7, '#5b6573'));
    }
  }
  const docks = districts.find((d) => d.use === 'port');
  if (docks && coastAt) {
    const [cx, cy] = [Math.cos(shore!), Math.sin(shore!)];
    for (const k of [-54, -18, 18, 54]) {
      const along = (docks.at[0] - coastAt[0]) * -cy + (docks.at[1] - coastAt[1]) * cx + k;
      const from: Point = [coastAt[0] - cy * along - cx * 6, coastAt[1] + cx * along - cy * 6];
      art.push(`<path d="${line([from, [from[0] + cx * 52, from[1] + cy * 52]])}" stroke="#a99b80" stroke-width="7"/>`);
    }
  }

  const share = (v?: number) => (v === undefined ? 'unknown' : `${Math.round(v * 100)}%`);
  return {
    title: place.name,
    subtitle: `${capital ? 'Capital' : 'City'} on ${planet.name}${system ? `, ${system.name} system` : ''}`,
    width: SIZE,
    height: SIZE,
    art: art.join(''),
    spots,
    facts: [
      ['People', pop > 0 ? headcount(pop) : 'Few'],
      ['Nation', nation?.name ?? 'None'],
      ...(past ? cityStory(g, past).slice(-7).map((l, i): [string, string] => [i ? '' : 'History', l.text]) : []),
      ['Mostly', species?.name ?? 'Unknown'],
      ['Living standard', share(soc?.prosperity)],
      ['Out of work', share(soc?.unemployment)],
      ['Architecture', STYLE_NOTES[style]],
      ...(domed ? [['Setting', 'Pressurized dome complex; unbreathable exterior atmosphere'] as [string, string]] : []),
    ],
  };
}

export const QUARTER_KEY = Object.values(QUARTERS).map((q) => ({ label: q.label, color: q.roof }));
