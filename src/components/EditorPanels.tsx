import { clash, FEATURE_IDS, FEATURES, PHENOMENA, PHENOMENON_KINDS } from '../sim/features';
import { motionOf } from '../sim/astronomy';
import { canBe, SPECIALTY_KINDS, specialtyName } from '../sim/specialties';
import type { PhenomenonKind, SpecialtyKind, WorldCharacter, WorldFeatureId } from '../types/galaxy';
import { LANE_TIERS, tierOf } from '../sim/roads';
import { setLaneClass } from '../edit/operations';
import type { LaneTier } from '../types/galaxy';
import React, { useState } from 'react';
import { Lock, MapPin, Paintbrush, Shuffle, Trash2, Type } from 'lucide-react';
import { parseNameList, type NameOptions } from '../edit/names';
import {
  addPlanet, changeStar, deletePlanet, isProtected, newId, patchMarker, patchNation, patchSystem, updatePlanet, WORLD_PROFILES,
} from '../edit/operations';
import { MARKER_ICONS } from '../render/markers';
import { biomeLabel } from '../sim/narrative';
import { getSystemEmpires } from '../sim/ownership';
import { ALL_GOVERNMENT_SUBTYPES, GOVERNMENT_CATALOG } from '../sim/politics';
import { SPECTRAL_META } from '../sim/systems';
import type {
  Empire, Ethic, GalaxyData, GovernmentSubType, MapMarker, MarkerIcon, Planet, PlanetBiome, SelectionTarget, SpectralClass, StarSystem,
} from '../types/galaxy';

/** Applies a change to the galaxy as one undo step. Edits that share a key merge while typing. */
export type Edit = (label: string, update: (g: GalaxyData) => GalaxyData, key?: string, cosmetic?: boolean) => void;

const Toggle: React.FC<{ label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }> = ({
  label, hint, checked, onChange,
}) => (
  <label className="toggle-row" title={hint}>
    <span>{label}</span>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

const MarkerGlyph: React.FC<{ icon: MarkerIcon; color?: string; size?: number }> = ({ icon, color, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={MARKER_ICONS[icon].path} />
  </svg>
);

export const SystemEditCard: React.FC<{
  galaxy: GalaxyData;
  system: StarSystem;
  edit: Edit;
  onAddMarker: (system: StarSystem) => void;
  onDelete: (system: StarSystem) => void;
}> = ({ galaxy, system, edit, onAddMarker, onDelete }) => {
  const owner = galaxy.empires.find((e) => e.id === system.empireId);
  const guarded = isProtected(galaxy, system);
  return (
    <div className="section-card gm-only">
      <div className="section-title">Edit star</div>
      <label className="style-row">
        <span>Star type</span>
        <select
          className="select"
          value={system.spectralClass}
          onChange={(e) => edit('Change star type', (g) => changeStar(g, system.id, e.target.value as SpectralClass))}
        >
          {Object.entries(SPECTRAL_META).map(([id, m]) => (
            <option key={id} value={id}>{m.label}</option>
          ))}
        </select>
      </label>
      <Toggle
        label="Lock"
        hint="Locked stars keep their name, worlds, and owner during painting, deletion, or regeneration"
        checked={!!system.locked}
        onChange={(locked) => edit(locked ? 'Lock star' : 'Unlock star', (g) => patchSystem(g, system.id, { locked }))}
      />
      <Toggle
        label="Secret (hidden from players)"
        checked={!!system.secret}
        onChange={(secret) => edit('Change secrecy', (g) => patchSystem(g, system.id, { secret }))}
      />
      <div className="button-grid">
        <button className="btn btn-sm" onClick={() => onAddMarker(system)}>
          <MapPin size={12} /> Add marker
        </button>
        {owner && !system.isCapital && getSystemEmpires(system).includes(owner.id) && (
          <button
            className="btn btn-sm"
            onClick={() =>
              edit('Move capital', (g) =>
                patchNation(
                  { ...g, systems: g.systems.map((s) => (s.id === system.id ? { ...s, isCapital: true } : s.id === owner.capitalSystemId ? { ...s, isCapital: false } : s)) },
                  owner.id,
                  { capitalSystemId: system.id }
                )
              )
            }
          >
            Make capital
          </button>
        )}
        <button
          className="btn btn-sm btn-danger"
          disabled={guarded}
          title={guarded ? 'Star or nation is locked' : 'Can be undone with Ctrl+Z'}
          onClick={() => onDelete(system)}
        >
          <Trash2 size={12} /> Delete star
        </button>
      </div>
    </div>
  );
};

const ETHICS: Ethic[] = ['Militarist', 'Pacifist', 'Materialist', 'Spiritualist', 'Egalitarian', 'Authoritarian', 'Xenophile', 'Xenophobe'];
const OPPOSITE = (e: Ethic) => ETHICS[ETHICS.indexOf(e) ^ 1];

export const NationEditCard: React.FC<{
  galaxy: GalaxyData;
  empire: Empire;
  edit: Edit;
  onPaint: (id: string) => void;
  onDelete: (empire: Empire) => void;
}> = ({ galaxy, empire, edit, onPaint, onDelete }) => (
  <div className="section-card gm-only">
    <div className="section-title">Edit nation</div>
    <label className="style-row">
      <span>Government</span>
      <select
        className="select"
        value={empire.governmentSubType ?? ''}
        onChange={(e) => {
          const sub = e.target.value as GovernmentSubType;
          edit('Change government', (g) =>
            patchNation(g, empire.id, { governmentSubType: sub, government: sub, authority: GOVERNMENT_CATALOG[sub].authority })
          );
        }}
      >
        {!empire.governmentSubType && <option value="">{empire.government}</option>}
        {ALL_GOVERNMENT_SUBTYPES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
    <label className="style-row">
      <span>Species</span>
      <select
        className="select"
        value={empire.speciesId}
        onChange={(e) => edit('Change species', (g) => patchNation(g, empire.id, { speciesId: e.target.value }))}
      >
        {galaxy.species.map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>
    </label>
    <fieldset className="chip-picker">
      <legend>Ethics</legend>
      {ETHICS.map((e) => {
        const on = empire.ethics.includes(e);
        return (
          <button
            key={e}
            className={`chip ${on ? 'is-on' : ''}`}
            aria-pressed={on}
            onClick={() =>
              edit('Change ethics', (g) =>
                patchNation(g, empire.id, {
                  ethics: on ? empire.ethics.filter((x) => x !== e) : [...empire.ethics.filter((x) => x !== OPPOSITE(e)), e],
                })
              )
            }
          >
            {e}
          </button>
        );
      })}
    </fieldset>
    <Toggle
      label="Lock"
      hint="Locked nations keep their territory, population, and history during painting, deletion, or regeneration"
      checked={!!empire.locked}
      onChange={(locked) => edit(locked ? 'Lock nation' : 'Unlock nation', (g) => patchNation(g, empire.id, { locked }))}
    />
    <div className="button-grid">
      <button className="btn btn-sm" onClick={() => onPaint(empire.id)}>
        <Paintbrush size={12} /> Paint territory
      </button>
      <button
        className="btn btn-sm btn-danger"
        disabled={empire.locked}
        title={empire.locked ? 'Unlock this nation first' : 'Can be undone with Ctrl+Z'}
        onClick={() => onDelete(empire)}
      >
        <Trash2 size={12} /> Delete nation
      </button>
    </div>
  </div>
);

export const WorldEditCard: React.FC<{ system: StarSystem; planet: Planet | undefined; owner?: Empire; edit: Edit; year: number; onSelectPlanet: (id: string) => void }> = ({
  system, planet, owner, edit, year, onSelectPlanet,
}) => {
  const [kind, setKind] = useState<PlanetBiome>('Continental');
  const biomes = (Object.keys(WORLD_PROFILES) as PlanetBiome[]).map((b) => (
    <option key={b} value={b}>{biomeLabel(b)}</option>
  ));
  const change = (patch: Parameters<typeof updatePlanet>[3], key?: string) =>
    planet && edit('Edit world', (g) => updatePlanet(g, system.id, planet.id, patch), key && `${key}-${planet.id}`);
  const motion = planet && motionOf(planet, system.spectralClass);
  const own: WorldCharacter = planet?.character ?? { features: [], annals: [] };
  const setFeatures = (to: (list: WorldFeatureId[]) => WorldFeatureId[]) => change({ character: { ...own, features: to(own.features) } });
  return (
    <div className="section-card gm-only">
      <div className="section-title">Edit worlds</div>
      {planet && (
        <>
          <label className="style-row">
            <span>Type</span>
            <select className="select" aria-label="World type" value={planet.biome} onChange={(e) => change({ biome: e.target.value as PlanetBiome })}>
              {biomes}
            </select>
          </label>
          <label className="style-row">
            <span>Size</span>
            <input className="range-slider" type="range" min={6} max={36} value={planet.size} onChange={(e) => change({ size: Number(e.target.value) }, 'size')} />
          </label>
          <label className="style-row">
            <span>People (billions)</span>
            <input
              className="input"
              type="number"
              min={0}
              step={0.1}
              value={planet.populationBillions}
              onChange={(e) => change({ populationBillions: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) }, 'pop')}
            />
          </label>
          <label className="style-row">
            <span>Day (hours)</span>
            <input
              className="input" type="number" min={4} max={20000} step={0.1} disabled={motion!.dayHours === null}
              value={motion!.dayHours ?? ''} placeholder="One side faces the star"
              onChange={(e) => Number(e.target.value) >= 1 && change({ motion: { ...motion!, dayHours: Math.min(20000, Number(e.target.value)) } }, 'day')}
            />
          </label>
          <label className="style-row">
            <span>Axis tilt ({motion!.tilt}°)</span>
            <input className="range-slider" type="range" min={0} max={98} value={motion!.tilt} onChange={(e) => change({ motion: { ...motion!, tilt: Number(e.target.value) } }, 'tilt')} />
          </label>
          <Toggle
            label="One side always faces the star" checked={motion!.dayHours === null}
            onChange={(on) => change({ motion: { ...motion!, dayHours: on ? null : 24 }, character: { ...own, features: own.features.filter((x) => on || x !== 'tidalLock') } })}
          />
          {!!planet.ecology?.life && (
            <label className="style-row">
              <span>Health of nature ({planet.ecology.health})</span>
              <input className="range-slider" type="range" min={3} max={100} value={planet.ecology.health} onChange={(e) => change({ ecology: { ...planet.ecology!, health: Number(e.target.value), fallen: Number(e.target.value) > 58 ? undefined : planet.ecology!.fallen } }, 'nature')} />
            </label>
          )}
          <Toggle label="Rings" checked={planet.hasRings} onChange={(hasRings) => change({ hasRings })} />
          <div className="life-chips">
            {(planet.character?.features ?? []).map((id) => (
              <button key={id} className="chip is-on" title="Remove this feature" onClick={() => setFeatures((list) => list.filter((x) => x !== id))}>
                {FEATURES[id].name} ×
              </button>
            ))}
          </div>
          <select className="select" aria-label="Add a feature" value="" onChange={(e) => setFeatures((list) => [...list.filter((x) => !clash(x, e.target.value as WorldFeatureId)), e.target.value as WorldFeatureId])}>
            <option value="">Add a feature…</option>
            {FEATURE_IDS.filter((id) => FEATURES[id].on.includes(planet.biome) && !planet.character?.features.includes(id)).map((id) => <option key={id} value={id}>{FEATURES[id].name}</option>)}
          </select>
          {planet.colonyEmpireId && planet.populationBillions > 0 && (
            <label className="style-row">
              <span>Specialty</span>
              <select
                className="select" aria-label="Specialty" value={planet.specialty?.kind ?? ''}
                onChange={(e) => change({ specialty: e.target.value ? { kind: e.target.value as SpecialtyKind, since: year, depth: 2 } : undefined })}
              >
                <option value="">None</option>
                {SPECIALTY_KINDS.filter((k) => k === planet.specialty?.kind || canBe(k, planet.biome, owner)).map((k) => <option key={k} value={k}>{specialtyName(k, planet.biome)}</option>)}
              </select>
            </label>
          )}
          <label className="style-row">
            <span>Phenomenon</span>
            <select
              className="select" aria-label="Phenomenon" value={planet.character?.phenomenon?.kind ?? ''}
              onChange={(e) => change({ character: { ...own, phenomenon: e.target.value ? { kind: e.target.value as PhenomenonKind, since: year, until: year + 75, dead: 0 } : undefined } })}
            >
              <option value="">None</option>
              {PHENOMENON_KINDS.map((k) => <option key={k} value={k}>{PHENOMENA[k].name}</option>)}
            </select>
          </label>
          <label className="style-row">
            <span>Anomaly</span>
            <input className="input" value={planet.anomaly ?? ''} onChange={(e) => change({ anomaly: e.target.value || undefined }, 'anomaly')} />
          </label>
          <button className="btn btn-sm btn-danger" disabled={system.locked} onClick={() => edit('Delete world', (g) => deletePlanet(g, system.id, planet.id))}>
            <Trash2 size={12} /> Delete {planet.name}
          </button>
        </>
      )}
      <div className="inline-form">
        <select className="select" aria-label="Type of new world" value={kind} onChange={(e) => setKind(e.target.value as PlanetBiome)}>
          {biomes}
        </select>
        <button
          className="btn btn-sm"
          onClick={() => {
            const id = newId('world');
            edit('Add world', (g) => addPlanet(g, system.id, id, kind));
            onSelectPlanet(id);
          }}
        >
          Add world
        </button>
      </div>
    </div>
  );
};

export const MarkerInspector: React.FC<{
  galaxy: GalaxyData;
  marker: MapMarker;
  edit: Edit;
  onSelect: (t: SelectionTarget) => void;
  onDelete: (id: string) => void;
}> = ({ galaxy, marker, edit, onSelect, onDelete }) => {
  const at = galaxy.systems.find((s) => s.id === marker.systemId);
  const patch = (p: Partial<MapMarker>, key?: string) =>
    edit('Edit marker', (g) => patchMarker(g, marker.id, p), key && `${key}-${marker.id}`);
  return (
    <div className="section-card">
      <div className="section-title">Marker</div>
      <input className="input" aria-label="Marker name" value={marker.name} onChange={(e) => patch({ name: e.target.value }, 'name')} />
      <div className="icon-picker" role="group" aria-label="Icon">
        {(Object.keys(MARKER_ICONS) as MarkerIcon[]).map((icon) => (
          <button
            key={icon}
            className={`btn btn-icon ${marker.icon === icon ? 'btn-active' : ''}`}
            aria-label={MARKER_ICONS[icon].label}
            title={MARKER_ICONS[icon].label}
            aria-pressed={marker.icon === icon}
            onClick={() => patch({ icon, color: marker.color === MARKER_ICONS[marker.icon].color ? MARKER_ICONS[icon].color : marker.color })}
          >
            <MarkerGlyph icon={icon} />
          </button>
        ))}
      </div>
      <label className="style-row">
        <span>Color</span>
        <input type="color" value={marker.color} onChange={(e) => patch({ color: e.target.value }, 'color')} />
      </label>
      <div className="gm-only">
        <Toggle label="Secret (hidden from players)" checked={!!marker.secret} onChange={(secret) => patch({ secret })} />
      </div>
      <textarea
        className="textarea"
        rows={6}
        aria-label="Marker notes"
        placeholder="What is here?"
        value={marker.notes}
        onChange={(e) => patch({ notes: e.target.value }, 'notes')}
      />
      <div className="button-grid">
        {at && (
          <button className="btn btn-sm" onClick={() => onSelect({ type: 'system', id: at.id })}>
            Go to {at.name}
          </button>
        )}
        <button className="btn btn-sm btn-danger" onClick={() => onDelete(marker.id)}>
          <Trash2 size={12} /> Delete marker
        </button>
      </div>
    </div>
  );
};

export const MarkerList: React.FC<{ markers: MapMarker[]; onSelect: (t: SelectionTarget) => void }> = ({ markers, onSelect }) => (
  <div className="section-card">
    <div className="section-title">Markers ({markers.length})</div>
    {markers.length === 0 && <p className="life-dim">Select the Marker tool, then click a star or empty space.</p>}
    {markers.map((m) => (
      <button key={m.id} className="btn btn-sm row-button" onClick={() => onSelect({ type: 'marker', id: m.id })}>
        <MarkerGlyph icon={m.icon} color={m.color} size={14} />
        <span>{m.name || MARKER_ICONS[m.icon].label}</span>
        {m.secret && <span className="life-dim">secret</span>}
      </button>
    ))}
  </div>
);

export type Remake = 'history' | 'worlds';

export const RegenerateCard: React.FC<{ galaxy: GalaxyData; onRegenerate: (what: Remake) => void }> = ({ galaxy, onRegenerate }) => {
  const stars = galaxy.systems.filter((s) => s.locked).length;
  const nations = galaxy.empires.filter((e) => e.locked).length;
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Regenerate Unlocked</span>
        <Lock size={12} />
      </div>
      <p className="life-dim">
        Star positions, hyperlanes, markers, and star notes are preserved. Currently locked: {stars} {stars === 1 ? 'star' : 'stars'} and {nations}{' '}
        {nations === 1 ? 'nation' : 'nations'}.
      </p>
      <button className="btn" onClick={() => onRegenerate('history')}>
        <Shuffle size={13} /> Regenerate nations & history
      </button>
      <button className="btn" onClick={() => onRegenerate('worlds')}>
        <Shuffle size={13} /> Regenerate worlds, nations & history
      </button>
    </div>
  );
};

export const NamesCard: React.FC<{ onRename: (options: Omit<NameOptions, 'seed'>) => void }> = ({ onRename }) => {
  const [text, setText] = useState('');
  const [invent, setInvent] = useState(true);
  const list = parseNameList(text);
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Star names</span>
        <Type size={12} />
      </div>
      <button className="btn" onClick={() => onRename({})}>
        <Shuffle size={13} /> Randomize star names
      </button>
      <details>
        <summary>Use custom name list</summary>
        <div className="style-custom">
          <textarea
            className="textarea"
            rows={5}
            aria-label="Custom names"
            placeholder={'One name per line, or separated by commas'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <label className="btn btn-sm file-button">
            Load text file
            <input
              type="file"
              accept=".txt,.csv,text/plain"
              onChange={(e) => {
                void e.target.files?.[0]?.text().then(setText);
                e.target.value = '';
              }}
            />
          </label>
          <Toggle label="Generate similar names for remaining stars" checked={invent} onChange={setInvent} />
          <button className="btn btn-primary" disabled={list.length < (invent ? 5 : 1)} onClick={() => onRename({ list, invent })}>
            Rename stars with {list.length} {list.length === 1 ? 'name' : 'names'}
          </button>
          {invent && list.length < 5 && <p className="life-dim">Generating similar names requires at least 5 examples.</p>}
        </div>
      </details>
      <p className="life-dim">Capitals and major systems receive your names first. Event history updates to match; locked stars keep their names.</p>
    </div>
  );
};

/** The lanes leaving a star, with how wide and how busy each one is. */
export const LanesCard: React.FC<{ galaxy: GalaxyData; systemId: string; edit: Edit; onSelect: (id: string) => void }> = ({ galaxy, systemId, edit, onSelect }) => {
  const lanes = galaxy.hyperlanes
    .filter((l) => l.from === systemId || l.to === systemId)
    .map((l) => ({ l, other: galaxy.systems.find((s) => s.id === (l.from === systemId ? l.to : l.from)) }))
    .sort((a, b) => tierOf(b.l) - tierOf(a.l) || (b.l.traffic ?? 0) - (a.l.traffic ?? 0));
  const routes = (galaxy.majorRoutes ?? []).filter((r) => r.endedYear === null && r.systemIds.includes(systemId));
  return (
    <div className="section-card">
      <div className="section-title">Hyperlanes</div>
      {routes.length > 0 && <p className="life-dim">On the {routes.map((r) => r.name).join(' and the ')}</p>}
      {lanes.map(({ l, other }) => other && (
        <div key={l.id} className="lane-row">
          <button className="link-button" onClick={() => onSelect(other.id)}>{other.name}</button>
          <span className="life-dim" title="Relative traffic volume compared to other lanes">{l.traffic ? `traffic ${Math.round(l.traffic).toLocaleString()}` : ''}</span>
          {galaxy.playerCopy ? (
            <span>{LANE_TIERS[tierOf(l)].label}</span>
          ) : (
            <select
              className="select"
              aria-label={`Class of the lane to ${other.name}`}
              value={tierOf(l)}
              onChange={(e) => {
                const tier = Number(e.target.value) as LaneTier;
                edit('Change hyperlane class', (g) => setLaneClass(g, l.id, tier));
              }}
            >
              {([1, 2, 3, 4] as LaneTier[]).map((t) => (
                <option key={t} value={t}>{LANE_TIERS[t].label}</option>
              ))}
            </select>
          )}
        </div>
      ))}
      {lanes.length === 0 && <p className="life-dim">No hyperlanes connected to this system.</p>}
    </div>
  );
};
