import { ShapePainter } from './ShapePainter';
import { tierNames } from '../sim/focus';
import type { MapScope } from '../types/galaxy';
import { MESSAGE_RULES, SHIP_SPEEDS } from '../sim/distance';
import React, { useMemo, useState } from 'react';
import { count, pressable } from './format';
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Dice5,
  GitBranch,
  Info,
  Layers,
  MapPin,
  Move,
  RotateCcw,
  Route,
  Star,
  Trash2,
  MousePointer2,
  Paintbrush,
  Plus,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { partitionEmpires } from '../sim/chronicle';
import { nationLimit } from '../sim/history';
import { MAX_WILD } from '../sim/wilds';
import { generateRandomSeed } from '../sim/prng';
import { NationEmblem } from './NationEmblem';
import { SpeciesCard } from './SpeciesDesigner';
import { StylePanel } from './StylePanel';
import { MarkerList, NamesCard, RegenerateCard, type Remake } from './EditorPanels';
import type { NameOptions } from '../edit/names';
import { DEFAULT_GALAXY_CONFIG } from '../types/galaxy';
import type {
  EditorTool,
  GalaxyConfig,
  GalaxyData,
  GalaxyPreset,
  LayerVisibility,
  MapStyleSettings,
  SelectionTarget,
} from '../types/galaxy';

interface LeftSidebarProps {
  galaxy: GalaxyData;
  config: GalaxyConfig;
  isPlayerView: boolean;
  layers: LayerVisibility;
  tool: EditorTool;
  paintEmpireId: string | null;
  selection: SelectionTarget;
  onConfigChange: (next: GalaxyConfig) => void;
  onGenerate: (cfg: GalaxyConfig) => void;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onResetLayers: () => void;
  onStyleChange: (style: MapStyleSettings) => void;
  onSelectTool: (tool: EditorTool) => void;
  onSelectPaintEmpire: (empireId: string | null) => void;
  brushSize: number;
  onBrushSize: (size: number) => void;
  onRegenerate: (what: Remake) => void;
  onRenameStars: (options: Omit<NameOptions, 'seed'>) => void;
  onCreateCustomEmpire: () => void;
  onSelectAndFocus: (target: SelectionTarget) => void;
}

type Tab = 'generate' | 'layers' | 'editor' | 'atlas';

const TOOLS: { id: EditorTool; label: string; Icon: typeof Star }[] = [
  { id: 'select', label: 'Select', Icon: MousePointer2 },
  { id: 'paint-empire', label: 'Territory', Icon: Paintbrush },
  { id: 'move', label: 'Move', Icon: Move },
  { id: 'add-system', label: 'Add star', Icon: Star },
  { id: 'hyperlane', label: 'Hyperlanes', Icon: GitBranch },
  { id: 'marker', label: 'Marker', Icon: MapPin },
  { id: 'measure', label: 'Travel times', Icon: Route },
  { id: 'delete', label: 'Delete', Icon: Trash2 },
];

const PRESETS: { id: GalaxyPreset; label: string }[] = [
  { id: 'spiral', label: 'Grand Spiral' },
  { id: 'barred-spiral', label: 'Barred Spiral' },
  { id: 'ring', label: 'Ring Galaxy' },
  { id: 'elliptical', label: 'Elliptical Halo' },
  { id: 'colliding', label: 'Colliding Galaxies' },
  { id: 'satellites', label: 'Satellite Galaxies' },
  { id: 'twin-cores', label: 'Twin Cores' },
  { id: 'tidal-tail', label: 'Tidal Tail' },
  { id: 'irregular', label: 'Irregular' },
  { id: 'shattered', label: 'Shattered Islands' },
  { id: 'custom', label: 'Draw Your Own' },
];

const CONTROL_HELP: Record<string, string> = {
  seed: 'Deterministic seed controlling star placement, species, ethics, governments, and galactic history.',
  preset: 'Galaxy shape, controlling chokepoints and frontier layout. Satellites and shattered islands link by narrow corridors; twin cores create two rival hubs; tidal tail forms one long frontier.',
  scope: 'Generate a full galaxy, or zoom in on one quadrant or sector. Regional maps include edge gateways connecting to external trade, refugees, and raiders.',
  coreMass: 'Gravitational pull of the central supermassive black hole and core. Higher values wind inner spiral arms tighter.',
  darkMatterHalo: 'Outer dark matter gravity well keeping outer orbital velocities cohesive.',
  armCount: 'Number of spiral arms (Spiral presets only).',
  armStrength: 'Share of stars concentrated in spiral arms versus the background disk.',
  clumpingGravity: 'Strength of local gravity between nearby stars, forming clusters and star bridges.',
  hyperlaneDensity: 'Controls how many hyperlanes link neighboring systems. Low values create narrow chokepoints; high values form an open web.',
  superSectors: 'Number of second-tier regions inside each of the 4 top-level regions.',
  sectors: 'Number of third-tier regions inside each second-tier region.',
  subSectors: 'Number of fourth-tier regions inside each third-tier region.',
  systemsPerSub: 'Average number of star systems per lowest-tier region. Scales total system count.',
  nationTarget: 'Target number of active nations at the end of generation. Set to Automatic to let the simulation decide.',
  historyYears: 'Years simulated after the first FTL flight (Year 0). Earlier eras appear on the Prehistory tab in History.',
  lifeProbability: 'Share of habitable worlds where life arises, and how often sapient species evolve.',
  aggressionFactor: 'Scales border tension, war frequency, rebellions, and pre-FTL nuclear wars.',
  consolidationFactor: 'Controls whether empires consolidate into large superpowers or stay fragmented.',
  powerImbalance: 'Controls the size gap between Galactic Conquerors, Regional Powers, and Minor Powers.',
  crisisFactor: 'Frequency of galaxy-wide crises (plagues, machine revolts, extragalactic invasions). Set to 0% to disable.',
  earthCultures: 'Share of species using historical Earth cultural templates (e.g., Roman, Greek, Russian) for names, titles, customs, and cities without affecting ethics or strength. Set to 0% for procedural cultures only.',
  humans: 'Makes one of the early species human, usually with an Earth-inspired culture. Turn off for a galaxy without humans, unless one is designed under Custom Species.',
  wildSpace: 'Target share of the galaxy left untamed (nebulae, dead zones, nests, precursor guardians, pirate havens). Set to 0% to disable.',
  ships: 'Base FTL travel speed. Slower ships limit empire reach, weaken distant supply lines, and increase regional price spreads.',
  messages: 'Interstellar communication model. Courier ships introduce delays that increase local autonomy; relay stations are 12× faster than freight; instant comms eliminate delay.',
};

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  galaxy,
  config,
  isPlayerView,
  layers,
  tool,
  paintEmpireId,
  selection,
  onConfigChange,
  onGenerate,
  onToggleLayer,
  onResetLayers,
  onStyleChange,
  onSelectTool,
  onSelectPaintEmpire,
  brushSize,
  onBrushSize,
  onRegenerate,
  onRenameStars,
  onCreateCustomEmpire,
  onSelectAndFocus,
}) => {
  const { living, fallen } = useMemo(() => partitionEmpires(galaxy), [galaxy]);
  const [chosenTab, setTab] = useState<Tab>('generate');
  // Players look at the map; they do not generate or edit it
  const tab: Tab = isPlayerView && (chosenTab === 'generate' || chosenTab === 'editor') ? 'layers' : chosenTab;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ 'quad-0': true });
  const [openInfoKey, setOpenInfoKey] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleInfo = (key: string) => {
    setOpenInfoKey((prev) => (prev === key ? null : key));
  };

  const renderInfoBtn = (key: string, label: string) => (
    <button
      type="button"
      className={`info-btn ${openInfoKey === key ? 'active' : ''}`}
      title={CONTROL_HELP[key]}
      aria-label={`Explain ${label}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleInfo(key);
      }}
    >
      <Info size={10} />
    </button>
  );

  const renderInfoBox = (key: string) =>
    openInfoKey === key ? <div className="info-help-box">{CONTROL_HELP[key]}</div> : null;

  const estimatedSystems =
    4 *
    config.superSectorsPerQuadrant *
    config.sectorsPerSuperSector *
    config.subSectorsPerSector *
    config.systemsPerSubSector;

  // The seed says which galaxy this is, not how it is made, so a reset leaves it alone
  const defaults: GalaxyConfig = { ...DEFAULT_GALAXY_CONFIG, seed: config.seed };
  const isDefault = (Object.keys(defaults) as (keyof GalaxyConfig)[]).every(
    (key) => (config[key] ?? defaults[key]) === defaults[key]
  ) && !config.scope && !config.customSpecies?.length;
  /** What the levels are called on the map to be made, and on the one being shown */
  const tiers = tierNames(config);
  const shown = tierNames(galaxy.config);
  const nationTarget = config.nationTarget ?? 0;
  const mostNations = Math.min(30, nationLimit(estimatedSystems, config.wildSpace));

  const densityVal = config.hyperlaneDensity ?? 0.45;
  const densityTag =
    densityVal <= 0.15
      ? 'Chokepoints'
      : densityVal <= 0.35
      ? 'Sparse'
      : densityVal <= 0.65
      ? 'Balanced'
      : densityVal <= 0.85
      ? 'Dense'
      : 'Open Web';

  return (
    <aside className="sidebar-left" aria-label="Controls">
      <div className="sidebar-tabs" role="tablist">
        <button
          className={`sidebar-tab gm-only ${tab === 'generate' ? 'active' : ''}`}
          role="tab"
          aria-selected={tab === 'generate'}
          onClick={() => setTab('generate')}
        >
          <Sliders size={13} /> Create
        </button>
        <button
          className={`sidebar-tab ${tab === 'layers' ? 'active' : ''}`}
          role="tab"
          aria-selected={tab === 'layers'}
          onClick={() => setTab('layers')}
        >
          <Layers size={13} /> Layers
        </button>
        <button
          className={`sidebar-tab gm-only ${tab === 'editor' ? 'active' : ''}`}
          role="tab"
          aria-selected={tab === 'editor'}
          onClick={() => setTab('editor')}
        >
          <Paintbrush size={13} /> Edit
        </button>
        <button
          className={`sidebar-tab ${tab === 'atlas' ? 'active' : ''}`}
          role="tab"
          aria-selected={tab === 'atlas'}
          onClick={() => setTab('atlas')}
        >
          <Compass size={13} /> Atlas
        </button>
      </div>

      <div className="sidebar-body">
        {tab === 'generate' && (
          <>
            <div className="section-card">
              <div className="section-title">
                <span>Seed & Shape</span>
                <button
                  className="btn btn-sm"
                  disabled={isDefault}
                  title="Reset all settings on this tab to defaults (keeps current seed)"
                  onClick={() => onConfigChange(defaults)}
                >
                  <RotateCcw size={12} /> Reset to defaults
                </button>
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Galaxy Seed</span>
                    {renderInfoBtn('seed', 'Galaxy Seed')}
                  </span>
                </div>
                {renderInfoBox('seed')}
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    aria-label="Galaxy Seed"
                    className="input input-mono"
                    style={{ flex: 1 }}
                    value={config.seed}
                    onChange={(e) => onConfigChange({ ...config, seed: e.target.value })}
                  />
                  <button
                    className="btn btn-icon"
                    title="Random Seed"
                    onClick={() => {
                      const next = { ...config, seed: generateRandomSeed() };
                      onConfigChange(next);
                      onGenerate(next);
                    }}
                  >
                    <Dice5 size={14} />
                  </button>
                </div>
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Galaxy Preset</span>
                    {renderInfoBtn('preset', 'Galaxy Preset')}
                  </span>
                </div>
                {renderInfoBox('preset')}
                <select
                  aria-label="Galaxy Preset"
                  className="select"
                  value={config.preset}
                  onChange={(e) =>
                    onConfigChange({ ...config, preset: e.target.value as GalaxyPreset })
                  }
                >
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              {config.preset === 'custom' && (
                <ShapePainter shape={config.shape} onChange={(shape) => onConfigChange({ ...config, shape })} />
              )}
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Scope</span>
                    {renderInfoBtn('scope', 'Scope')}
                  </span>
                </div>
                {renderInfoBox('scope')}
                <select
                  aria-label="Scope"
                  className="select"
                  value={config.scope ?? 'galaxy'}
                  onChange={(e) => {
                    const scope = e.target.value as MapScope;
                    onConfigChange({ ...config, scope: scope === 'galaxy' ? undefined : scope });
                  }}
                >
                  <option value="galaxy">Whole galaxy</option>
                  <option value="quadrant">One quadrant</option>
                  <option value="sector">One sector</option>
                </select>
              </div>
            </div>

            <div className="section-card">
              <div className="section-title">Gravity & Hyperlane Network</div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Core Mass (SMBH)</span>
                    {renderInfoBtn('coreMass', 'Core Mass (SMBH)')}
                  </span>
                  <span className="field-val">{config.coreMass.toFixed(2)}</span>
                </div>
                {renderInfoBox('coreMass')}
                <input
                  aria-label="Core Mass (SMBH)"
                  type="range"
                  className="range-slider"
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  value={config.coreMass}
                  onChange={(e) =>
                    onConfigChange({ ...config, coreMass: Number(e.target.value) })
                  }
                />
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Dark Matter Halo</span>
                    {renderInfoBtn('darkMatterHalo', 'Dark Matter Halo')}
                  </span>
                  <span className="field-val">{config.darkMatterHalo.toFixed(2)}</span>
                </div>
                {renderInfoBox('darkMatterHalo')}
                <input
                  aria-label="Dark Matter Halo"
                  type="range"
                  className="range-slider"
                  min={0.2}
                  max={1.8}
                  step={0.05}
                  value={config.darkMatterHalo}
                  onChange={(e) =>
                    onConfigChange({ ...config, darkMatterHalo: Number(e.target.value) })
                  }
                />
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Spiral Arms</span>
                    {renderInfoBtn('armCount', 'Spiral Arms')}
                  </span>
                  <span className="field-val">{config.armCount}</span>
                </div>
                {renderInfoBox('armCount')}
                <input
                  aria-label="Spiral Arms"
                  type="range"
                  className="range-slider"
                  min={2}
                  max={6}
                  step={1}
                  value={config.armCount}
                  onChange={(e) =>
                    onConfigChange({ ...config, armCount: Number(e.target.value) })
                  }
                />
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Spiral Arm Strength</span>
                    {renderInfoBtn('armStrength', 'Spiral Arm Strength')}
                  </span>
                  <span className="field-val">{config.armStrength.toFixed(2)}</span>
                </div>
                {renderInfoBox('armStrength')}
                <input
                  aria-label="Spiral Arm Strength"
                  type="range"
                  className="range-slider"
                  min={0}
                  max={1.0}
                  step={0.05}
                  value={config.armStrength}
                  onChange={(e) =>
                    onConfigChange({ ...config, armStrength: Number(e.target.value) })
                  }
                />
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Star Clumping</span>
                    {renderInfoBtn('clumpingGravity', 'Star Clumping')}
                  </span>
                  <span className="field-val">{config.clumpingGravity.toFixed(2)}</span>
                </div>
                {renderInfoBox('clumpingGravity')}
                <input
                  aria-label="Star Clumping"
                  type="range"
                  className="range-slider"
                  min={0}
                  max={1.2}
                  step={0.05}
                  value={config.clumpingGravity}
                  onChange={(e) =>
                    onConfigChange({ ...config, clumpingGravity: Number(e.target.value) })
                  }
                />
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Hyperlane Density</span>
                    {renderInfoBtn('hyperlaneDensity', 'Hyperlane Density')}
                  </span>
                  <span className="field-val">
                    {Math.round(densityVal * 100)}% · {densityTag}
                  </span>
                </div>
                {renderInfoBox('hyperlaneDensity')}
                <input
                  aria-label="Hyperlane Density"
                  type="range"
                  className="range-slider"
                  min={0}
                  max={1.0}
                  step={0.05}
                  value={densityVal}
                  onChange={(e) =>
                    onConfigChange({ ...config, hyperlaneDensity: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <div className="section-card">
              <div className="section-title">
                <span>Regions</span>
                <span className="field-val">~{estimatedSystems} stars</span>
              </div>
              <div className="life-dim">
                {config.scope && config.scope !== 'galaxy' ? `This map has 4 ${tiers.quadrant.toLowerCase()}s` : 'Every galaxy has 4 quadrants'}
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>{`${tiers.superSector}s / ${tiers.quadrant}`}</span>
                    {renderInfoBtn('superSectors', `${tiers.superSector}s / ${tiers.quadrant}`)}
                  </span>
                  <span className="field-val">{config.superSectorsPerQuadrant}</span>
                </div>
                {renderInfoBox('superSectors')}
                <input
                  aria-label={`${tiers.superSector}s / ${tiers.quadrant}`}
                  type="range"
                  className="range-slider"
                  min={2}
                  max={5}
                  step={1}
                  value={config.superSectorsPerQuadrant}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      superSectorsPerQuadrant: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>{`${tiers.sector}s / ${tiers.superSector}`}</span>
                    {renderInfoBtn('sectors', `${tiers.sector}s / ${tiers.superSector}`)}
                  </span>
                  <span className="field-val">{config.sectorsPerSuperSector}</span>
                </div>
                {renderInfoBox('sectors')}
                <input
                  aria-label={`${tiers.sector}s / ${tiers.superSector}`}
                  type="range"
                  className="range-slider"
                  min={2}
                  max={4}
                  step={1}
                  value={config.sectorsPerSuperSector}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      sectorsPerSuperSector: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>{`${tiers.subSector}s / ${tiers.sector}`}</span>
                    {renderInfoBtn('subSectors', `${tiers.subSector}s / ${tiers.sector}`)}
                  </span>
                  <span className="field-val">{config.subSectorsPerSector}</span>
                </div>
                {renderInfoBox('subSectors')}
                <input
                  aria-label={`${tiers.subSector}s / ${tiers.sector}`}
                  type="range"
                  className="range-slider"
                  min={2}
                  max={4}
                  step={1}
                  value={config.subSectorsPerSector}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      subSectorsPerSector: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>{`Avg Systems / ${tiers.subSector}`}</span>
                    {renderInfoBtn('systemsPerSub', `Avg Systems / ${tiers.subSector}`)}
                  </span>
                  <span className="field-val">{config.systemsPerSubSector}</span>
                </div>
                {renderInfoBox('systemsPerSub')}
                <input
                  aria-label={`Avg Systems / ${tiers.subSector}`}
                  type="range"
                  className="range-slider"
                  min={2}
                  max={8}
                  step={1}
                  value={config.systemsPerSubSector}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      systemsPerSubSector: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>

            <SpeciesCard
              galaxy={galaxy} selection={selection} list={config.customSpecies ?? []}
              onChange={(list) => onConfigChange({ ...config, customSpecies: list.length ? list : undefined })}
            />

            <div className="section-card">
              <div className="section-title">Historical Simulation</div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Number of Nations</span>
                    {renderInfoBtn('nationTarget', 'Number of Nations')}
                  </span>
                  <span className="field-val">{nationTarget || 'Automatic'}</span>
                </div>
                {renderInfoBox('nationTarget')}
                <input
                  aria-label="Number of Nations"
                  aria-valuetext={nationTarget ? String(nationTarget) : 'Automatic'}
                  type="range"
                  className="range-slider"
                  min={0}
                  max={30}
                  step={1}
                  value={nationTarget}
                  onChange={(e) =>
                    onConfigChange({ ...config, nationTarget: Number(e.target.value) })
                  }
                />
                {nationTarget > mostNations && (
                  <div className="text-warn" style={{ fontSize: 11 }}>
                    This galaxy can support about {mostNations} nations. Add more stars or reduce wild space to fit {nationTarget}.
                  </div>
                )}
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>History Span (Years)</span>
                    {renderInfoBtn('historyYears', 'History Span (Years)')}
                  </span>
                  <span className="field-val">{config.historyYears} yr</span>
                </div>
                {renderInfoBox('historyYears')}
                <input
                  aria-label="History Span (Years)"
                  type="range"
                  className="range-slider"
                  min={500}
                  max={10000}
                  step={250}
                  value={config.historyYears}
                  onChange={(e) =>
                    onConfigChange({ ...config, historyYears: Number(e.target.value) })
                  }
                />
                {config.historyYears > 4000 && (
                  <div className="life-dim">Longer histories take more time to generate (up to ~1 minute on large galaxies) and produce larger save files.</div>
                )}
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Abundance of Life</span>
                    {renderInfoBtn('lifeProbability', 'Abundance of Life')}
                  </span>
                  <span className="field-val">{Math.round(config.lifeProbability * 100)}%</span>
                </div>
                {renderInfoBox('lifeProbability')}
                <input
                  aria-label="Abundance of Life"
                  type="range"
                  className="range-slider"
                  min={0.15}
                  max={1.0}
                  step={0.05}
                  value={config.lifeProbability}
                  onChange={(e) =>
                    onConfigChange({ ...config, lifeProbability: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Galactic Conflict / Schisms</span>
                    {renderInfoBtn('aggressionFactor', 'Galactic Conflict / Schisms')}
                  </span>
                  <span className="field-val">{Math.round(config.aggressionFactor * 100)}%</span>
                </div>
                {renderInfoBox('aggressionFactor')}
                <input
                  aria-label="Galactic Conflict / Schisms"
                  type="range"
                  className="range-slider"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={config.aggressionFactor}
                  onChange={(e) =>
                    onConfigChange({ ...config, aggressionFactor: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Empire Consolidation</span>
                    {renderInfoBtn('consolidationFactor', 'Empire Consolidation')}
                  </span>
                  <span className="field-val">
                    {Math.round((config.consolidationFactor ?? 0.65) * 100)}%
                  </span>
                </div>
                {renderInfoBox('consolidationFactor')}
                <input
                  aria-label="Empire Consolidation"
                  type="range"
                  className="range-slider"
                  min={0.0}
                  max={1.0}
                  step={0.05}
                  value={config.consolidationFactor ?? 0.65}
                  onChange={(e) =>
                    onConfigChange({ ...config, consolidationFactor: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Power Imbalance</span>
                    {renderInfoBtn('powerImbalance', 'Power Imbalance')}
                  </span>
                  <span className="field-val">
                    {Math.round((config.powerImbalance ?? 0.7) * 100)}%
                  </span>
                </div>
                {renderInfoBox('powerImbalance')}
                <input
                  aria-label="Power Imbalance"
                  type="range"
                  className="range-slider"
                  min={0.0}
                  max={1.0}
                  step={0.05}
                  value={config.powerImbalance ?? 0.7}
                  onChange={(e) =>
                    onConfigChange({ ...config, powerImbalance: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Galactic Crises</span>
                    {renderInfoBtn('crisisFactor', 'Galactic Crises')}
                  </span>
                  <span className="field-val">{Math.round((config.crisisFactor ?? 0.5) * 100)}%</span>
                </div>
                {renderInfoBox('crisisFactor')}
                <input
                  aria-label="Galactic Crises"
                  type="range"
                  className="range-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.crisisFactor ?? 0.5}
                  onChange={(e) =>
                    onConfigChange({ ...config, crisisFactor: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Wild Space</span>
                    {renderInfoBtn('wildSpace', 'Wild Space')}
                  </span>
                  <span className="field-val">{Math.round((config.wildSpace ?? 0) * 100)}%</span>
                </div>
                {renderInfoBox('wildSpace')}
                <input
                  aria-label="Wild Space"
                  type="range"
                  className="range-slider"
                  min={0}
                  max={MAX_WILD}
                  step={0.05}
                  value={config.wildSpace ?? 0}
                  onChange={(e) =>
                    onConfigChange({ ...config, wildSpace: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Earth-Inspired Cultures</span>
                    {renderInfoBtn('earthCultures', 'Earth-Inspired Cultures')}
                  </span>
                  <span className="field-val">{Math.round((config.earthCultures ?? 0) * 100)}%</span>
                </div>
                {renderInfoBox('earthCultures')}
                <input
                  aria-label="Earth-Inspired Cultures"
                  type="range"
                  className="range-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.earthCultures ?? 0}
                  onChange={(e) =>
                    onConfigChange({ ...config, earthCultures: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <label className="toggle-row">
                  <span className="field-label-left">
                    <span>Humans</span>
                    {renderInfoBtn('humans', 'Humans')}
                  </span>
                  <input type="checkbox" aria-label="Humans" checked={!!config.humans} onChange={() => onConfigChange({ ...config, humans: !config.humans })} />
                </label>
                {renderInfoBox('humans')}
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Ship Speed</span>
                    {renderInfoBtn('ships', 'Ship Speed')}
                  </span>
                </div>
                {renderInfoBox('ships')}
                <select className="input" aria-label="Ship Speed" value={config.ships ?? 'standard'} onChange={(e) => onConfigChange({ ...config, ships: e.target.value as GalaxyConfig['ships'] })}>
                  {Object.entries(SHIP_SPEEDS).map(([id, o]) => <option key={id} value={id}>{o.label}</option>)}
                </select>
              </div>
              <div className="field-row">
                <div className="field-label">
                  <span className="field-label-left">
                    <span>Messages</span>
                    {renderInfoBtn('messages', 'Messages')}
                  </span>
                </div>
                {renderInfoBox('messages')}
                <select className="input" aria-label="Messages" value={config.messages ?? 'courier'} onChange={(e) => onConfigChange({ ...config, messages: e.target.value as GalaxyConfig['messages'] })}>
                  {Object.entries(MESSAGE_RULES).map(([id, o]) => <option key={id} value={id}>{o.label}</option>)}
                </select>
              </div>
            </div>

            <button className="btn btn-primary" style={{ height: 36, flexShrink: 0 }} onClick={() => onGenerate(config)}>
              <Sparkles size={14} /> Generate Galaxy
            </button>
          </>
        )}

        {tab === 'layers' && (
          <>
            <StylePanel settings={galaxy.style} onChange={onStyleChange} />
            <div className="section-card">
              <div className="section-title">
                <span>Hierarchy Boundaries</span>
                <button
                  className="btn btn-sm"
                  title="Reset layers to defaults for the active map mode"
                  onClick={onResetLayers}
                >
                  <RotateCcw size={12} /> Reset layers
                </button>
              </div>
              <label className="toggle-row">
                <span>4 {shown.quadrant}s</span>
                <input
                  type="checkbox"
                  checked={layers.quadrants}
                  onChange={() => onToggleLayer('quadrants')}
                />
              </label>
              <label className="toggle-row">
                <span>{shown.superSector}s ({galaxy.superSectors.length})</span>
                <input
                  type="checkbox"
                  checked={layers.superSectors}
                  onChange={() => onToggleLayer('superSectors')}
                />
              </label>
              <label className="toggle-row">
                <span>{shown.sector}s ({galaxy.sectors.length})</span>
                <input
                  type="checkbox"
                  checked={layers.sectors}
                  onChange={() => onToggleLayer('sectors')}
                />
              </label>
              <label className="toggle-row">
                <span>{shown.subSector}s ({galaxy.subSectors.length})</span>
                <input
                  type="checkbox"
                  checked={layers.subSectors}
                  onChange={() => onToggleLayer('subSectors')}
                />
              </label>
            </div>

            <div className="section-card">
              <div className="section-title">Astrophysics & Politics</div>
              <label className="toggle-row">
                <span>Empire Territories</span>
                <input
                  type="checkbox"
                  checked={layers.empires}
                  onChange={() => onToggleLayer('empires')}
                />
              </label>
              <label className="toggle-row">
                <span>Individual Nation Halos</span>
                <input
                  type="checkbox"
                  checked={layers.starNationHalos}
                  onChange={() => onToggleLayer('starNationHalos')}
                />
              </label>
              <label className="toggle-row">
                <span>Hyperlanes ({galaxy.hyperlanes.length})</span>
                <input
                  type="checkbox"
                  checked={layers.hyperlanes}
                  onChange={() => onToggleLayer('hyperlanes')}
                />
              </label>
              <label className="toggle-row">
                <span>Trade Routes ({galaxy.tradeRoutes.length})</span>
                <input
                  type="checkbox"
                  checked={layers.tradeRoutes}
                  onChange={() => onToggleLayer('tradeRoutes')}
                />
              </label>
              <label className="toggle-row">
                <span>Fleets and Armies ({(galaxy.fleets ?? []).length + (galaxy.armies ?? []).length})</span>
                <input
                  type="checkbox"
                  checked={layers.militaryFleets}
                  onChange={() => onToggleLayer('militaryFleets')}
                />
              </label>
              <label className="toggle-row">
                <span>Trade Convoys ({(galaxy.tradeFleets ?? []).length})</span>
                <input
                  type="checkbox"
                  checked={layers.tradeFleets}
                  onChange={() => onToggleLayer('tradeFleets')}
                />
              </label>
              <label className="toggle-row">
                <span>Star Systems ({galaxy.systems.length})</span>
                <input
                  type="checkbox"
                  checked={layers.stars}
                  onChange={() => onToggleLayer('stars')}
                />
              </label>
              <label className="toggle-row">
                <span>Galactic Dust</span>
                <input
                  type="checkbox"
                  checked={layers.galacticDust}
                  onChange={() => onToggleLayer('galacticDust')}
                />
              </label>
              <label className="toggle-row">
                <span>Nebulae Clouds</span>
                <input
                  type="checkbox"
                  checked={layers.nebulae}
                  onChange={() => onToggleLayer('nebulae')}
                />
              </label>
              <label className="toggle-row">
                <span>Wild Space</span>
                <input type="checkbox" checked={layers.wilds} onChange={() => onToggleLayer('wilds')} />
              </label>
              <label className="toggle-row">
                <span>Gravity Vector Field</span>
                <input
                  type="checkbox"
                  checked={layers.gravityVectors}
                  onChange={() => onToggleLayer('gravityVectors')}
                />
              </label>
              <label className="toggle-row">
                <span>Your Markers ({galaxy.markers?.length ?? 0})</span>
                <input type="checkbox" checked={layers.markers} onChange={() => onToggleLayer('markers')} />
              </label>
              <label className="toggle-row">
                <span>Battle Markers</span>
                <input
                  type="checkbox"
                  checked={layers.battles}
                  onChange={() => onToggleLayer('battles')}
                />
              </label>
            </div>

            <div className="section-card">
              <div className="section-title">Labels</div>
              <label className="toggle-row">
                <span>Region & Empire Labels</span>
                <input
                  type="checkbox"
                  checked={layers.regionLabels}
                  onChange={() => onToggleLayer('regionLabels')}
                />
              </label>
              <label className="toggle-row">
                <span>Star System Names</span>
                <input
                  type="checkbox"
                  checked={layers.starLabels}
                  onChange={() => onToggleLayer('starLabels')}
                />
              </label>
            </div>
          </>
        )}

        {tab === 'editor' && (
          <>
            <div className="section-card">
              <div className="section-title">Map Tools</div>
              <div className="tool-grid">
                {TOOLS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    className={`btn ${tool === id ? 'btn-active' : ''}`}
                    aria-pressed={tool === id}
                    onClick={() => onSelectTool(id)}
                  >
                    <Icon size={13} /> {label}
                  </button>
                ))}
              </div>
              {tool === 'paint-empire' && (
                <label className="style-row">
                  <span>Brush: {brushSize === 0 ? '1 star' : brushSize < 120 ? 'small' : brushSize < 260 ? 'medium' : 'large'}</span>
                  <input
                    aria-label="Brush size"
                    className="range-slider"
                    type="range"
                    min={0}
                    max={400}
                    step={20}
                    value={brushSize}
                    onChange={(e) => onBrushSize(Number(e.target.value))}
                  />
                </label>
              )}
            </div>

            <div className="section-card">
              <div className="section-title">
                <span>Empires ({living.length})</span>
                <button className="btn btn-sm" onClick={onCreateCustomEmpire}>
                  <Plus size={11} /> New
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <button
                  className={`btn btn-sm ${tool === 'paint-empire' && paintEmpireId === null ? 'btn-active' : ''}`}
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    onSelectTool('paint-empire');
                    onSelectPaintEmpire(null);
                  }}
                >
                  <span className="color-dot" style={{ background: '#475569' }} />
                  Unclaimed / Erase Ownership
                </button>

                {[...living, ...fallen].map((emp, idx) => {
                  const sp = galaxy.species.find((s) => s.id === emp.speciesId);
                  return (
                    <React.Fragment key={emp.id}>
                    {idx === living.length && (
                      <div className="list-divider">Fallen Empires ({fallen.length})</div>
                    )}
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        className={`btn btn-sm ${
                          tool === 'paint-empire' && paintEmpireId === emp.id ? 'btn-active' : ''
                        }`}
                        style={{ flex: 1, justifyContent: 'flex-start', overflow: 'hidden' }}
                        onClick={() => {
                          onSelectTool('paint-empire');
                          onSelectPaintEmpire(emp.id);
                        }}
                      >
                        <NationEmblem empire={emp} species={sp} size={18} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {emp.name}
                        </span>
                      </button>
                      <button
                        className="btn btn-sm"
                        title="Inspect Empire"
                        onClick={() => onSelectAndFocus({ type: 'empire', id: emp.id })}
                      >
                        Info
                      </button>
                    </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {tab === 'editor' && (
          <>
            <MarkerList markers={galaxy.markers ?? []} onSelect={onSelectAndFocus} />
            <NamesCard onRename={onRenameStars} />
            <RegenerateCard galaxy={galaxy} onRegenerate={onRegenerate} />
          </>
        )}

        {tab === 'atlas' && (
          <div className="section-card" style={{ padding: '8px 6px' }}>
            <div className="section-title" style={{ padding: '0 6px' }}>
              <span>Atlas</span>
            </div>
            {galaxy.quadrants.map((quad) => {
              const qOpen = !!expanded[quad.id];
              const quadSS = galaxy.superSectors.filter((ss) => ss.quadrantId === quad.id);
              return (
                <div key={quad.id} className="tree-node">
                  <div {...pressable}
                    className={`tree-row ${
                      selection?.type === 'quadrant' && selection.id === quad.id ? 'selected' : ''
                    }`}
                    onClick={() => onSelectAndFocus({ type: 'quadrant', id: quad.id })}
                  >
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(quad.id);
                      }}
                    >
                      {qOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </span>
                    <span className="color-dot" style={{ background: quad.color }} />
                    <strong style={{ flex: 1 }}>{quad.name}</strong>
                    <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                      {count(quadSS.length, 'super sector')}
                    </span>
                  </div>

                  {qOpen && (
                    <div className="tree-children">
                      {quadSS.map((ss) => {
                        const ssOpen = !!expanded[ss.id];
                        const ssSectors = galaxy.sectors.filter((sec) => sec.superSectorId === ss.id);
                        return (
                          <div key={ss.id} className="tree-node">
                            <div {...pressable}
                              className={`tree-row ${
                                selection?.type === 'superSector' && selection.id === ss.id
                                  ? 'selected'
                                  : ''
                              }`}
                              onClick={() => onSelectAndFocus({ type: 'superSector', id: ss.id })}
                            >
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpand(ss.id);
                                }}
                              >
                                {ssOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                              </span>
                              <span style={{ flex: 1 }}>{ss.name}</span>
                            </div>

                            {ssOpen && (
                              <div className="tree-children">
                                {ssSectors.map((sec) => {
                                  const secOpen = !!expanded[sec.id];
                                  const secSubs = galaxy.subSectors.filter(
                                    (sub) => sub.sectorId === sec.id
                                  );
                                  return (
                                    <div key={sec.id} className="tree-node">
                                      <div {...pressable}
                                        className={`tree-row ${
                                          selection?.type === 'sector' && selection.id === sec.id
                                            ? 'selected'
                                            : ''
                                        }`}
                                        onClick={() =>
                                          onSelectAndFocus({ type: 'sector', id: sec.id })
                                        }
                                      >
                                        <span
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleExpand(sec.id);
                                          }}
                                        >
                                          {secOpen ? (
                                            <ChevronDown size={11} />
                                          ) : (
                                            <ChevronRight size={11} />
                                          )}
                                        </span>
                                        <span style={{ flex: 1 }}>{sec.name}</span>
                                      </div>

                                      {secOpen && (
                                        <div className="tree-children">
                                          {secSubs.map((sub) => {
                                            const subOpen = !!expanded[sub.id];
                                            const subSystems = galaxy.systems.filter(
                                              (sy) => sy.subSectorId === sub.id
                                            );
                                            return (
                                              <div key={sub.id} className="tree-node">
                                                <div {...pressable}
                                                  className={`tree-row ${
                                                    selection?.type === 'subSector' &&
                                                    selection.id === sub.id
                                                      ? 'selected'
                                                      : ''
                                                  }`}
                                                  onClick={() =>
                                                    onSelectAndFocus({
                                                      type: 'subSector',
                                                      id: sub.id,
                                                    })
                                                  }
                                                >
                                                  <span
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      toggleExpand(sub.id);
                                                    }}
                                                  >
                                                    {subOpen ? (
                                                      <ChevronDown size={11} />
                                                    ) : (
                                                      <ChevronRight size={11} />
                                                    )}
                                                  </span>
                                                  <span style={{ flex: 1 }}>{sub.name}</span>
                                                  <span
                                                    style={{
                                                      color: 'var(--text-muted)',
                                                      fontSize: 11,
                                                    }}
                                                  >
                                                    {subSystems.length}
                                                  </span>
                                                </div>

                                                {subOpen && (
                                                  <div className="tree-children">
                                                    {subSystems.map((sys) => (
                                                      <div {...pressable}
                                                        key={sys.id}
                                                        className={`tree-row ${
                                                          selection?.type === 'system' &&
                                                          selection.id === sys.id
                                                            ? 'selected'
                                                            : ''
                                                        }`}
                                                        onClick={() =>
                                                          onSelectAndFocus({
                                                            type: 'system',
                                                            id: sys.id,
                                                          })
                                                        }
                                                      >
                                                        <span
                                                          style={{
                                                            color: 'var(--accent)',
                                                            fontSize: 11,
                                                          }}
                                                        >
                                                          ★
                                                        </span>
                                                        <span>{sys.name}</span>
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
