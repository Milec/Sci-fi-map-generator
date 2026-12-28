import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dices, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  ARCHETYPES, describeLook, designLook, ETHIC_PAIRS, eyeCountsFor, HEAD_FEATURES, HOME_CLIMATES, MOST_CUSTOM, NICHES, nichesFor, PATTERNS, patternsFor, randomSpecies, STARTS, TRAITS, describeOrigin,
} from '../sim/species';
import { biomeLabel } from '../sim/narrative';
import { generateRandomSeed, PRNG } from '../sim/prng';
import { CULTURE_IDS, CULTURES } from '../sim/cultures';
import { meaningOf, speak, tongueOf, TONGUE_STYLES } from '../sim/tongue';
import type { Archetype, CultureId, CustomSpecies, Ethic, GalaxyData, Niche, SelectionTarget, SkinPattern, SpeciesLook, SpeciesStart, SpeciesTrait, Tongue, TongueStyle } from '../types/galaxy';
import { Dialog } from './Dialog';
import { Portrait } from './Portrait';

interface CardProps {
  galaxy: GalaxyData;
  selection: SelectionTarget;
  list: CustomSpecies[];
  onChange: (list: CustomSpecies[]) => void;
}

/** The species that will exist in the next galaxy because somebody designed them. */
export const SpeciesCard: React.FC<CardProps> = ({ galaxy, selection, list, onChange }) => {
  const [editing, setEditing] = useState<number | null>(null);
  const place = (s: CustomSpecies) => (s.home && galaxy.systems.find((x) => x.id === s.home)?.name) || null;
  const update = (i: number, s: CustomSpecies) => onChange(list.map((x, j) => (j === i ? s : x)));
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Custom Species</span>
        <span className="field-val">{list.length} of {MOST_CUSTOM}</span>
      </div>
      <p className="life-dim">Design and place custom species before Year 0. They spawn during generation alongside procedural species.</p>
      {list.map((s, i) => (
        <div key={i} className="species-row">
          <Portrait spec={{ archetype: s.archetype, look: s.look }} keep size={40} />
          <span>
            <strong>{s.name || 'Unnamed'}</strong>
            <span className="life-dim">{s.archetype}, {place(s) ? `from ${place(s)}` : 'auto-assigned'}</span>
          </span>
          <button className="btn btn-sm btn-icon" aria-label={`Edit ${s.name}`} title="Edit" onClick={() => setEditing(i)}><Pencil size={12} /></button>
          <button className="btn btn-sm btn-icon" aria-label={`Remove ${s.name}`} title="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 size={12} /></button>
        </div>
      ))}
      <button className="btn btn-sm" disabled={list.length >= MOST_CUSTOM} onClick={() => { onChange([...list, randomSpecies(generateRandomSeed())]); setEditing(list.length); }}>
        <Plus size={12} /> Design species
      </button>
      {/* Drawn on the page itself, since the sidebar would clip it */}
      {editing !== null && list[editing] && createPortal(
        <Designer galaxy={galaxy} selection={selection} species={list[editing]} onChange={(s) => update(editing, s)} onClose={() => {
          // A species needs a name to be told apart from the others
          if (!list[editing].name.trim()) update(editing, { ...list[editing], name: randomSpecies(generateRandomSeed()).name });
          setEditing(null);
        }} />,
        document.body
      )}
    </div>
  );
};

interface DesignerProps {
  galaxy: GalaxyData;
  selection: SelectionTarget;
  species: CustomSpecies;
  onChange: (s: CustomSpecies) => void;
  onClose: () => void;
}

const speechOf = (choice: string, seed: string): Tongue =>
  CULTURE_IDS.includes(choice as CultureId) ? tongueOf(choice as CultureId, seed) : { style: choice as TongueStyle, seed, lexicon: true };

const Designer: React.FC<DesignerProps> = ({ galaxy, selection, species: s, onChange, onClose }) => {
  const set = (part: Partial<CustomSpecies>) => onChange({ ...s, ...part });
  const setLook = (part: Partial<SpeciesLook>) => set({ look: { ...s.look, ...part } });
  const samples = useMemo(() => {
    const tongue = { ...s.tongue, lexicon: true as const };
    const rng = new PRNG(`${s.tongue.culture ?? s.tongue.style}:${s.tongue.seed}:samples`);
    return {
      people: Array.from({ length: 3 }, () => { const a = speak(rng, tongue, 'given'), b = speak(rng, tongue, 'family'); return `${a} ${b} (${meaningOf(tongue, a, 'given')}; ${meaningOf(tongue, b, 'family')})`; }),
      places: Array.from({ length: 4 }, () => { const a = speak(rng, tongue, 'place'); return `${a} (${meaningOf(tongue, a, 'place')})`; }),
    };
  }, [s.tongue]);
  const picked = selection?.type === 'system' ? galaxy.systems.find((x) => x.id === selection.id) : undefined;
  const home = s.home ? galaxy.systems.find((x) => x.id === s.home) : undefined;

  const changeBody = (archetype: Archetype) => {
    const niches = nichesFor(archetype), counts = eyeCountsFor(archetype), patterns = patternsFor(archetype);
    // Human coloring and height are their own, so they replace whatever an alien had, and the other way around
    const colors = (archetype === 'Human') !== (s.archetype === 'Human') ? designLook(new PRNG(`${s.name}:${archetype}`), archetype) : s.look;
    set({
      archetype, niche: niches.includes(s.niche) ? s.niche : niches[0],
      look: { ...s.look, skin: colors.skin, accent: colors.accent, eyes: colors.eyes, heightM: colors.heightM, pattern: patterns.includes(s.look.pattern) ? s.look.pattern : patterns[0], feature: Math.min(s.look.feature, HEAD_FEATURES[archetype].length - 1), eyeCount: counts.includes(s.look.eyeCount) ? s.look.eyeCount : counts[0] },
    });
  };
  const select = <T extends string>(label: string, value: T, options: [T, string][], pick: (v: T) => void, note?: string) => (
    <label className="design-field">
      <span>{label}</span>
      <select className="input" value={value} onChange={(e) => pick(e.target.value as T)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>
      {note && <small>{note}</small>}
    </label>
  );
  const color = (label: string, key: 'skin' | 'accent' | 'eyes') => (
    <label className="design-color"><input type="color" value={s.look[key]} onChange={(e) => setLook({ [key]: e.target.value })} /> {label}</label>
  );
  const range = (label: string, value: number, shown: string, min: number, max: number, step: number, change: (n: number) => void) => (
    <label className="design-field"><span>{label} <em>{shown}</em></span><input type="range" className="range-slider" min={min} max={max} step={step} value={value} onChange={(e) => change(Number(e.target.value))} /></label>
  );
  const toggleTrait = (t: SpeciesTrait) => set({ traits: s.traits.includes(t) ? s.traits.filter((x) => x !== t) : s.traits.length >= 2 ? [s.traits[1], t] : [...s.traits, t] });
  const toggleEthic = (e: Ethic, opposite: Ethic) => {
    const rest = s.ethics.filter((x) => x !== e && x !== opposite);
    set({ ethics: s.ethics.includes(e) ? rest : rest.length >= 2 ? [rest[1], e] : [...rest, e] });
  };

  return (
    <Dialog
      title="Species Designer" className="designer" onClose={onClose}
      tools={<button className="btn btn-sm" onClick={() => onChange({ ...randomSpecies(generateRandomSeed()), home: s.home, start: s.start })}><Dices size={13} /> Randomize</button>}
    >
      <div className="dialog-body design-grid">
        <div className="design-preview">
          <Portrait spec={{ archetype: s.archetype, look: s.look }} keep name={s.name || 'the species'} size={220} />
          <div className="design-people" aria-hidden="true">
            {['one', 'two', 'three', 'four'].map((n, i) => <Portrait key={n} spec={{ archetype: s.archetype, look: s.look, seed: n, garb: (['crown', 'uniform', 'civic', 'plain'] as const)[i], age: [0.6, 0.4, 0.3, 0.1][i], child: i === 3 }} size={50} />)}
          </div>
          <p>{describeLook(s.archetype, s.look)}</p>
          <p className="life-dim">{describeOrigin({ name: s.name || 'species', niche: s.niche, climate: s.climate })}</p>
        </div>

        <div className="design-form">
          <fieldset>
            <legend>Identity</legend>
            <label className="design-field"><span>Name</span><input className="input" value={s.name} maxLength={24} onChange={(e) => set({ name: e.target.value.replace(/[^\p{L}\p{N}' -]/gu, '') })} /></label>
            <div className="design-pair">
              {select('Body type', s.archetype, ARCHETYPES.map((a) => [a, a]), changeBody)}
              {select<Niche>('Ecological niche', s.niche, nichesFor(s.archetype).map((n) => [n, NICHES[n].label]), (niche) => set({ niche }))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Appearance</legend>
            <div className="design-colors">{color('Skin', 'skin')}{color(s.archetype === 'Human' ? 'Hair' : 'Accent', 'accent')}{color('Eyes', 'eyes')}</div>
            <div className="design-pair">
              {select('Head', String(s.look.feature), HEAD_FEATURES[s.archetype].map((f, i) => [String(i), f]), (v) => setLook({ feature: Number(v) }))}
              {patternsFor(s.archetype).length > 1 && select<SkinPattern>('Markings', s.look.pattern, patternsFor(s.archetype).map((p) => [p, PATTERNS[p]]), (pattern) => setLook({ pattern }))}
              {eyeCountsFor(s.archetype).length > 1 && select(s.archetype === 'Machine' ? 'Sensors' : 'Eyes', String(s.look.eyeCount), eyeCountsFor(s.archetype).map((n) => [String(n), String(n)]), (v) => setLook({ eyeCount: Number(v) }))}
              {range('Build', s.look.build, s.look.build < 0.3 ? 'Slender' : s.look.build > 0.7 ? 'Heavy' : 'Medium', 0, 1, 0.05, (build) => setLook({ build }))}
              {range('Height', s.look.heightM, `${s.look.heightM.toFixed(1)} m`, 0.4, 4, 0.1, (heightM) => setLook({ heightM }))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Traits <span className="life-dim">up to 2</span></legend>
            <div className="design-chips">{TRAITS.map((t) => <button key={t} type="button" className={`btn btn-sm ${s.traits.includes(t) ? 'btn-active' : ''}`} aria-pressed={s.traits.includes(t)} onClick={() => toggleTrait(t)}>{t}</button>)}</div>
          </fieldset>
          <fieldset>
            <legend>Ethics <span className="life-dim">up to 2; shapes government types</span></legend>
            <div className="design-chips">{ETHIC_PAIRS.flatMap(([a, b]) => [[a, b], [b, a]] as [Ethic, Ethic][]).map(([e, opposite]) => <button key={e} type="button" className={`btn btn-sm ${s.ethics.includes(e) ? 'btn-active' : ''}`} aria-pressed={s.ethics.includes(e)} onClick={() => toggleEthic(e, opposite)}>{e}</button>)}</div>
          </fieldset>

          <fieldset>
            <legend>Language and Culture</legend>
            <div className="design-line">
              <label className="design-field">
                <span>Culture</span>
                <select className="input" value={s.tongue.culture ?? s.tongue.style} onChange={(e) => set({ tongue: speechOf(e.target.value, s.tongue.seed) })}>
                  <optgroup label="Earth Templates">{CULTURE_IDS.map((id) => <option key={id} value={id}>{CULTURES[id].label}</option>)}</optgroup>
                  <optgroup label="Procedural">{(Object.keys(TONGUE_STYLES) as TongueStyle[]).map((k) => <option key={k} value={k}>{TONGUE_STYLES[k].label}</option>)}</optgroup>
                </select>
                <small>{s.tongue.culture ? 'Shapes names, titles, customs, and cities, not ethics' : TONGUE_STYLES[s.tongue.style].note}</small>
              </label>
              <button type="button" className="btn btn-sm" onClick={() => set({ tongue: { ...s.tongue, seed: generateRandomSeed() } })}><Dices size={12} /> Reroll lexicon</button>
            </div>
            <p className="life-dim">People: {samples.people.join(', ')}. Places: {samples.places.join(', ')}.</p>
          </fieldset>

          <fieldset>
            <legend>Origin</legend>
            <div className="design-pair">
              {select<string>('Homeworld climate', s.climate ?? '', [['', 'Any'], ...HOME_CLIMATES.map((c): [string, string] => [c, biomeLabel(c)])], (c) => set({ climate: (c || undefined) as CustomSpecies['climate'] }))}
              {select<SpeciesStart>('FTL era', s.start, Object.entries(STARTS) as [SpeciesStart, string][], (start) => set({ start }), s.start === 'late' ? 'Other nations may conquer them first.' : undefined)}
            </div>
            <div className="design-line">
              <span>Home star: <strong>{home ? home.name : 'auto-assigned'}</strong></span>
              {picked && picked.id !== s.home && <button type="button" className="btn btn-sm" onClick={() => set({ home: picked.id })}><MapPin size={12} /> Use {picked.name}</button>}
              {s.home && <button type="button" className="btn btn-sm" onClick={() => set({ home: undefined })}>Clear</button>}
            </div>
            <p className="life-dim">{home
              ? 'Keeps the star position and renames it in the species language. Changing the seed or galaxy preset clears this assignment.'
              : picked ? 'Generate with the same seed to preserve star positions.' : 'To assign a home star, close this dialog, select a star on the map, and reopen.'}</p>
          </fieldset>
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Dialog>
  );
};
