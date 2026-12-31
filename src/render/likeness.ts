import { houseTitle, lifespan } from '../sim/dynasties';
import { isWoman } from '../sim/etymology';
import { lookOf } from '../sim/species';
import type { Empire, Figure, FigureRole, GalaxyData, House, NameSource, OfficialTrait, Person, Ruler, RulerTrait, Species } from '../types/galaxy';
import type { Garb, Mood, PortraitSpec } from './portrait/sitter';

/** Works out how the people of a galaxy look from what is known about them. */

const CLERGY = ['Theocratic Conclave', 'Divine Mandate'];

/** What those in office wear in this kind of state. */
function garbOf(e: Pick<Empire, 'authority' | 'governmentSubType'> | undefined, top: boolean): Garb {
  if (!e) return 'plain';
  if (e.authority === 'Gestalt') return 'gestalt';
  if (CLERGY.includes(e.governmentSubType ?? '')) return 'clergy';
  if (e.authority === 'Imperial') return top ? 'crown' : 'noble';
  if (e.authority === 'Dictatorial') return 'uniform';
  if (e.authority === 'Megacorp') return 'corporate';
  return 'civic';
}

const MOODS: Record<RulerTrait | OfficialTrait, Mood> = {
  Conqueror: 'stern', Tyrant: 'stern', Zealot: 'stern', Strategist: 'stern', Cruel: 'stern', Martial: 'stern', Ambitious: 'stern', Devout: 'calm',
  Peacemaker: 'warm', Reformer: 'warm', Beloved: 'warm', Loyal: 'warm', Merchant: 'warm', Inept: 'calm', Scholar: 'calm', Builder: 'calm', Able: 'calm', Corrupt: 'calm',
};

const speciesOf = (g: GalaxyData, id?: string) => g.species.find((s) => s.id === id) ?? g.species[0];
const base = (s: Species | undefined): Pick<PortraitSpec, 'archetype' | 'look'> | null => (s ? { archetype: s.archetype, look: lookOf(s) } : null);

export const speciesPortrait = (s: Species): PortraitSpec => ({ archetype: s.archetype, look: lookOf(s), color: '#5b7fb0' });

export function personPortrait(g: GalaxyData, h: House, p: Person, year = g.currentYear): PortraitSpec | null {
  const nation = g.empires.find((e) => e.id === h.empireId);
  // Someone who married in keeps the face, and the species, of the family they came from
  const born = p.kin && g.houses?.find((x) => x.id === p.kin!.houseId);
  const species = speciesOf(g, born ? born.speciesId : h.speciesId), known = base(species);
  if (!known) return null;
  const life = lifespan(species), at = Math.min(p.died ?? year, year), years = Math.max(0, at - p.born) / life;
  return {
    ...known, seed: p.kin?.personId ?? p.id, family: born?.id ?? (p.origin ? p.id : h.branchOf ?? h.id), color: nation?.color,
    age: years, child: years < 0.17, mood: MOODS[p.trait], woman: isWoman(g, p.name, p.nameIn),
    garb: years < 0.17 ? 'plain' : p.rulerId ? garbOf(nation, true) : h.kind === 'royal' && !(p.origin && !p.kin) ? 'noble' : 'plain',
  };
}

export function rulerPortrait(g: GalaxyData, e: Empire, r: Ruler, year = g.currentYear): PortraitSpec | null {
  const h = g.houses?.find((x) => x.id === r.houseId), p = h?.people.find((x) => x.id === r.personId);
  if (h && p) return personPortrait(g, h, p, Math.min(year, r.endedYear ?? year));
  const species = speciesOf(g, e.speciesId), known = base(species);
  if (!known) return null;
  return {
    ...known, seed: r.id, family: r.house ?? undefined, color: e.color, garb: garbOf(e, true), mood: MOODS[r.traits[0]], woman: isWoman(g, r.name, r.nameIn),
    age: Math.min(1, 0.35 + (Math.min(r.endedYear ?? year, year) - r.accededYear) / lifespan(species)),
  };
}

const FIGURE_LOOKS: Record<FigureRole, [Garb, Mood]> = {
  prophet: ['clergy', 'calm'], reformer: ['plain', 'warm'], scientist: ['civic', 'calm'], explorer: ['plain', 'warm'], general: ['uniform', 'stern'], artist: ['plain', 'calm'], rebel: ['plain', 'stern'], merchant: ['corporate', 'warm'], spy: ['civic', 'stern'], pirate: ['plain', 'stern'],
};
export function figurePortrait(g: GalaxyData, f: Figure): PortraitSpec | null {
  const species = speciesOf(g, f.speciesId), known = base(species), [garb, mood] = FIGURE_LOOKS[f.role];
  if (!known) return null;
  return { ...known, seed: f.id, family: f.name.split(' ')[1], color: g.empires.find((e) => e.id === f.empireId)?.color, garb, mood, woman: isWoman(g, f.name, f.nameIn), age: Math.min(1, ((f.deeds[0]?.year ?? f.born + 40) - f.born) / lifespan(species)) };
}

/** Somebody in office, or anybody else with a name and a nation. */
export function officialPortrait(g: GalaxyData, e: Empire | undefined, name: string, trait?: string, nameIn?: NameSource): PortraitSpec | null {
  const known = base(speciesOf(g, e?.speciesId));
  if (!known) return null;
  return {
    ...known, seed: `${e?.id}:${name}`, family: name.split(' ').slice(1).join(' ') || undefined, color: e?.color, garb: garbOf(e, false),
    mood: MOODS[trait as RulerTrait] ?? 'calm', age: 0.35, woman: isWoman(g, name, nameIn),
  };
}

/** A few words on where a person stands in their family. */
export function standing(h: House, p: Person): string {
  if (p.rulerId) return h.kind === 'royal' ? 'Ruled' : 'Held power';
  if (p.origin) return p.origin.charAt(0).toUpperCase() + p.origin.slice(1);
  if (p.moved) return 'Left for another house';
  if (p.returned !== undefined) return `Missing from ${p.lost}, claimed in ${p.returned}`;
  if (p.lost !== undefined) return `Missing since ${p.lost}`;
  return houseTitle(h).replace(/^the/, 'The');
}
