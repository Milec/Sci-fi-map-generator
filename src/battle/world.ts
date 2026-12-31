import { hashString, PRNG } from '../sim/prng';
import { appearanceOf, FEATURES, LIFE, LIFE_STATE, MYSTERIES, PHENOMENA, type RGB as Bytes, type ScarKind } from '../sim/features';
import type { LifeKind, MysteryKind, PhenomenonKind, Planet, WorldFeatureId } from '../types/galaxy';
import type { Mood } from './setting';
import { blend, rgb, scale, type RGB } from './tile';
import type { Form, Who, Wonder } from './wonders';

/** What the simulation knows about one world, told in the terms battle maps are built from. */

type Time = 'day' | 'dusk' | 'night';
interface Known { form: Form | Form[]; who: Who[]; hue?: string; time?: Time }
const is = (form: Known['form'], who: Who[], hue?: string, time?: Time): Known => ({ form, who, hue, time });

/** How each thing a world can be known for looks from the ground. */
const KNOWN: Record<WorldFeatureId, Known> = {
  tidalLock: is('twilight', ['survey', 'works', 'none'], '#c08060', 'dusk'), worldRidge: is('wall', ['guard', 'none', 'shrine']), greatCanyon: is('rift', ['none', 'guard', 'survey']), worldCrater: is('bowl', ['works', 'survey']), skyMountain: is('peak', ['works', 'shrine']),
  floatingLands: is('isles', ['shrine', 'survey', 'works']), hollowWorld: is('cavern', ['survey', 'shrine']), bottomlessSink: is('pit', ['survey', 'shrine', 'lost']), basaltColumns: is('columns', ['shrine', 'none', 'survey']), mirrorFlats: is('mirror', ['works', 'none']),
  singingDunes: is('dunes', ['survey', 'shrine', 'none'], '#d8a868'), petrifiedForest: is('stonewood', ['survey', 'none', 'works']), thousandFalls: is('falls', ['shrine', 'works', 'none']), geyserFields: is('geysers', ['survey', 'works', 'none']), iceCanopy: is('underice', ['survey', 'works']),
  fireRivers: is('firerivers', ['works', 'survey']), diamondBeds: is('crystals', ['works', 'guard']), metalPlains: is('iron', ['works']), glassSea: is('glass', ['survey', 'guard', 'none']), acidGardens: is('terraces', ['survey', 'works']),
  worldTree: is('worldtree', ['shrine', 'survey']), violetFlora: is('grove', ['none', 'survey', 'shrine']), crimsonFlora: is('grove', ['none', 'survey', 'lost']), blackFlora: is('grove', ['none', 'lost', 'survey']), goldenFlora: is('grove', ['works', 'none']), glowForests: is('grove', ['shrine', 'none', 'survey'], undefined, 'night'),
  glowSeas: is('shore', ['survey', 'none', 'shrine'], '#4fc8e8', 'night'), bloodSeas: is('shore', ['survey', 'lost', 'works']), milkSeas: is('shore', ['works', 'none']), emeraldSeas: is('shore', ['works', 'survey']),
  fungalMind: is('mold', ['survey', 'shrine', 'lost']), coralLabyrinth: is('reef', ['survey', 'works', 'none']), medicineJungle: is('grove', ['works', 'survey']), dreamPollen: is('pollen', ['shrine', 'lost', 'survey']), titanBones: is('bones', ['survey', 'shrine', 'none']), spiceSands: is('dunes', ['works']),
  eternalStorm: is('storm', ['survey', 'works']), polarCrowns: is('whispers', ['survey', 'shrine'], '#4fe0a0', 'night'), mistWorld: is('whispers', ['lost', 'survey', 'guard'], '#b8c4c8'), rustSkies: is('iron', ['works', 'none']), moonShards: is('shards', ['survey', 'works', 'none']),
  polarHexagon: is('storm', ['survey']), heliumSeas: is('storm', ['works']), diamondRain: is('crystals', ['works']), cloudReefs: is('cloudreef', ['survey', 'none']), thunderBelt: is('cracks', ['works']),
  orbitalRing: is('ringfall', ['survey', 'guard'], '#8a929a'), skyElevator: is('tether', ['works', 'guard'], '#60c0ff'), sunMirrors: is('mirrors', ['survey', 'none']), wreckField: is('ringfall', ['works', 'lost'], '#7d6656'), blackMonolith: is('monolith', ['guard', 'survey', 'shrine']),
  sleepingGate: is('gate', ['guard', 'survey'], '#9a7af0'), buriedMachine: is('machine', ['guard', 'survey']), faceMountains: is('faces', ['shrine', 'survey']), skyGlyphs: is('glyphs', ['survey', 'shrine', 'none']), stoneMaze: is('maze', ['survey', 'lost', 'none']), tombCity: is('necropolis', ['survey', 'shrine', 'lost']),
  frozenArchive: is('underice', ['survey', 'guard']), crystalSong: is('crystals', ['survey', 'works']), crystalLife: is('crystals', ['survey', 'guard', 'none']), slowTime: is('slowtime', ['survey', 'guard']), whisperWinds: is('whispers', ['survey', 'lost']), fallingUp: is('isles', ['works', 'survey']), zeroPoint: is('cracks', ['works', 'guard']), coldFire: is('coldfire', ['guard', 'survey']),
};
const HAPPENING: Record<PhenomenonKind, Known> = {
  supervolcano: is('volcano', ['relief', 'lost']), iceAge: is('frozen', ['relief'], '#cfe4f0'), greatDrought: is('parched', ['relief', 'works'], '#b58f62'), greatFlood: is('drowned', ['relief'], '#4a8090'), sporeBloom: is('mold', ['guard', 'relief', 'lost']), centuryStorm: is('storm', ['relief', 'survey']), desertStorm: is('dunes', ['lost', 'relief']),
  meteorRain: is('shards', ['relief', 'survey']), quakes: is(['cracks', 'rift'], ['relief']), roguePlanet: is('cracks', ['relief', 'survey']), fieldFlip: is('whispers', ['survey', 'guard'], '#4fe0a0', 'night'), redTide: is('shore', ['guard', 'relief', 'lost']), crystalPlague: is('crystals', ['guard', 'relief']), goldenSummer: is('pollen', ['works', 'none'], '#f0c860'),
  singingSky: is('whispers', ['shrine', 'survey'], '#9a82f6', 'night'), vaultFever: is('necropolis', ['relief', 'guard'], '#96aa46'), oldMachines: is('machine', ['guard', 'lost']),
};
type Ruined = Exclude<ScarKind, 'front'>;
const LEFT: Record<Ruined, Known & { name: string; note: string }> = {
  crater: { ...is('bowl', ['survey', 'works', 'none'], '#8c7566'), name: 'Impact crater', note: 'Everything inside the rim is younger than the rim' }, ash: { ...is('buried', ['lost', 'survey', 'none'], '#5a5653'), name: 'Buried town', note: 'Only the roofs were still showing when they gave up' },
  glass: { ...is('glass', ['guard', 'survey', 'none'], '#6fc4c0'), name: 'Glass waste', note: 'Shadows of people are burned into it' }, drowned: { ...is('drowned', ['lost', 'survey', 'none'], '#4a8090'), name: 'Drowned town', note: 'The bells still ring when the current is strong' },
};
/** Animals that change the land they live on. The others keep to nests. */
const HAUNTS: Partial<Record<LifeKind, Known>> = { herds: is('pollen', ['none'], '#d8c070'), forest: is('grove', ['none']), leviathans: is('shore', ['none'], '#4f7f98'), burrowers: is('dunes', ['none'], '#c89a60'), icebeasts: is('frozen', ['none'], '#cfe4f0'), mimics: is('grove', ['lost']), flyers: is('peak', ['none']) };
const RIDDLES: Partial<Record<MysteryKind, Known>> = { signal: is('whispers', ['survey', 'guard']), map: is('glyphs', ['survey'], '#e0d8c0'), door: is('gate', ['survey', 'guard']), garden: is('grove', ['survey', 'shrine']) };

const unit = (c: readonly number[]): RGB => [c[0] / 255, c[1] / 255, c[2] / 255];
type Look = { hue?: Bytes; flora?: Bytes; sea?: Bytes; haze?: readonly number[] };
export interface Site { id: string; label: string; title: string; about: string; of: Wonder; time: Time }
function site(p: Planet, id: string, k: Known, look: Look, name: string, note: string, owned: boolean): Site {
  const rng = new PRNG(hashString(`${p.id}|${id}`)), hue = k.hue ? rgb(k.hue) : unit(look.hue ?? look.flora ?? look.sea ?? look.haze ?? [176, 168, 152]);
  // Where nobody lives, whoever came did not stay
  const who = owned || p.populationBillions > 0 ? rng.pick(k.who) : rng.pick<Who>(['none', 'none', 'lost', k.who.includes('survey') ? 'survey' : 'none']);
  return { id, label: name, title: `${name}, ${p.name}`, about: note, time: k.time ?? 'day', of: { form: Array.isArray(k.form) ? rng.pick(k.form) : k.form, hue, name, note, who } };
}
export const featureSite = (p: Planet, id: WorldFeatureId, owned: boolean): Site => { const d = FEATURES[id]; return site(p, `wonder-${id}`, KNOWN[id], d.look, d.name, d.note, owned); };
export const phenomenonSite = (p: Planet, kind: PhenomenonKind, owned: boolean): Site => { const d = PHENOMENA[kind]; return site(p, `event-${kind}`, HAPPENING[kind], d.look, d.name, d.what, owned); };
/** An old front line has a battlefield of its own. See `scarMaps`. */
export const scarSite = (p: Planet, kind: Ruined, owned: boolean): Site => site(p, `scar-${kind}`, LEFT[kind], {}, LEFT[kind].name, LEFT[kind].note, owned);
export function lifeSite(p: Planet, owned: boolean): Site | null {
  const l = p.character?.life, k = l && l.state !== 'extinct' ? HAUNTS[l.kind] : undefined;
  if (!l || !k) return null;
  const name = l.name.replace(/(^|\s)\S/g, (x) => x.toUpperCase()), who: Who[] = l.state === 'worshipped' ? ['shrine'] : l.state === 'tamed' ? ['works'] : l.state === 'protected' ? ['survey'] : k.who;
  return site(p, 'life', { ...k, who }, { flora: appearanceOf(p).flora }, `Range of the ${name}`, l.state === 'wild' ? LIFE[l.kind].what : LIFE_STATE[l.state], owned);
}
export function mysterySite(p: Planet, owned: boolean): Site | null {
  const m = p.character?.mystery, k = m && RIDDLES[m.kind];
  if (!m || !k) return null;
  const d = MYSTERIES[m.kind];
  return site(p, `mystery-${m.kind}`, k, { hue: d.hue }, d.name, m.answer ?? d.steps[Math.min(2, m.step)], owned);
}

type Scatter = NonNullable<Mood['scatter']>;
/** What lies about everywhere on a world that is known for something, not only where it is thickest. */
const STREWN: Partial<Record<WorldFeatureId, (hue: RGB) => Scatter>> = {
  basaltColumns: (h) => [['column', 0.5, h, 0.9]], petrifiedForest: (h) => [['stonetrunk', 0.6, h, 1], ['stonestump', 0.5, h, 1]], diamondBeds: (h) => [['crystals', 0.35, h, 0.6]], glassSea: (h) => [['crystals', 0.3, h, 0.6]], acidGardens: (h) => [['polyp', 0.8, h, 0.7]], geyserFields: () => [['geyser', 0.3, undefined, 0.8], ['vent', 0.2, undefined, 0.8]],
  fungalMind: (h) => [['fungus', 1.4, h, 0.7]], coralLabyrinth: (h) => [['coral', 0.8, h, 0.9]], medicineJungle: () => [['flowers', 1.6, undefined, 1.1]], dreamPollen: (h) => [['flowers', 2.6, h, 1.1]], titanBones: (h) => [['bones', 0.6, h, 1], ['vertebra', 0.15, h, 0.8]],
  moonShards: () => [['boulder', 0.5, undefined, 0.8], ['orepile', 0.3, undefined, 0.7]], orbitalRing: () => [['hullplate', 0.35, undefined, 0.8]], sunMirrors: () => [['mirrorshard', 0.15, undefined, 0.6]], wreckField: () => [['hullplate', 0.8, undefined, 0.9], ['scrap', 0.9, undefined, 0.8]],
  faceMountains: () => [['brokenpillar', 0.2, undefined, 0.8]], stoneMaze: () => [['brokenpillar', 0.4, undefined, 0.8]], tombCity: () => [['grave', 0.4, undefined, 1]], crystalSong: (h) => [['crystals', 0.7, h, 0.7]], crystalLife: (h) => [['crystals', 1.6, h, 0.7]], buriedMachine: () => [['pipes', 0.15, undefined, 0.8]], fallingUp: () => [['boulder', 0.3, undefined, 1]],
};
const GLOWS: Partial<Record<WorldFeatureId, number>> = { fireRivers: 0.9, zeroPoint: 0.5, thunderBelt: 0.4, iceCanopy: 0.15 };

/** Everything about a world that shows wherever one stands on it. */
export function moodOf(p: Planet): Mood | undefined {
  const a = appearanceOf(p), c = p.character, m: Mood = {}, scatter: Scatter = [], covers: NonNullable<Mood['covers']> = [];
  if (a.sea) m.sea = unit(a.sea);
  if (a.shine.sea) m.seaGlow = [0.35, 0.85, 1];
  if (a.shine.flora) m.floraGlow = blend(unit(a.flora ?? [80, 200, 190]), [0.45, 1, 0.9], 0.6);
  if (a.shine.poles || a.shine.sky) m.aurora = c?.phenomenon?.kind === 'singingSky' ? [0.6, 0.45, 1] : [0.3, 1, 0.62];
  if (a.haze) m.haze = { color: unit(a.haze), a: a.haze[3] * 0.62 };
  else if (a.misty) m.haze = { color: [0.8, 0.84, 0.86], a: 0.14 };
  if (a.locked) m.dusk = true;
  for (const id of c?.features ?? []) {
    const hue = unit(FEATURES[id]?.look.hue ?? [180, 180, 180]);
    scatter.push(...(STREWN[id]?.(hue) ?? []));
    if (GLOWS[id]) m.cracks = { color: hue, glow: GLOWS[id]! };
    if (id === 'metalPlains') covers.push({ lay: 'cracked', color: hue, share: 0.4 });
    if (id === 'mirrorFlats') covers.push({ lay: 'mirror', color: rgb('#a4c0d4'), share: 0.18 });
  }
  const now = c?.phenomenon?.kind;
  if (a.chill >= 10) covers.push({ lay: 'snow', color: rgb('#e4edf3'), share: 0.75 });
  if (now === 'supervolcano') covers.push({ lay: 'ash', color: rgb('#6a6562'), share: 0.85 });
  else if (c?.scars?.some((s) => s.kind === 'ash')) covers.push({ lay: 'ash', color: rgb('#5a5653'), share: 0.22 });
  if (c?.scars?.some((s) => s.kind === 'glass')) covers.push({ lay: 'glass', color: rgb('#5f9f98'), share: 0.15 });
  if (now === 'greatDrought') covers.push({ lay: 'cracked', color: rgb('#a98a5e'), share: 0.7 });
  if (now === 'desertStorm') covers.push({ lay: 'dunes', color: rgb('#c89a62'), share: 0.6 });
  if (now === 'quakes' || now === 'roguePlanet') m.cracks = { color: rgb('#ff7a34'), glow: 0.35 };
  if (now === 'sporeBloom') scatter.push(['fungus', 1.6, unit(PHENOMENA.sporeBloom.look.hue!), 0.6]);
  if (now === 'crystalPlague') scatter.push(['crystals', 1.6, unit(PHENOMENA.crystalPlague.look.hue!), 0.7]);
  if (now === 'goldenSummer') scatter.push(['flowers', 2.4, rgb('#f0c860'), 1.1]);
  if (now === 'centuryStorm') scatter.push(['log', 0.7, undefined, 0.9]);
  if (now === 'meteorRain') scatter.push(['orepile', 0.4, scale(rgb('#6a5a50'), 1), 0.7]);
  if (scatter.length) m.scatter = scatter;
  if (covers.length) m.covers = covers;
  return Object.keys(m).length ? m : undefined;
}
