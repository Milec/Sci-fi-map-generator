import { flushSync } from 'react-dom';
import { canShow, focusOn, isRegion, tierNames, type RegionRef } from './sim/focus';
import { FocusBar } from './components/FocusBar';
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  CircleHelp,
  Dices,
  BookOpen,
  BookText,
  Clapperboard,
  Compass,
  Eye,
  FastForward,
  Flag,
  GitBranch,
  FolderOpen,
  Info,
  Maximize2,
  Orbit,
  Pause,
  Play,
  Redo2,
  Search,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Table2,
  Undo2,
  X,
} from 'lucide-react';
import { rerollNames } from './edit/names';
import {
  addMarker, addSystem, createNation, deleteMarker, deleteNation, deleteSystem, isProtected, moveSystem, newId, paintSystems, patchMarker,
} from './edit/operations';
import { playerView } from './edit/playerView';
import { finishShared, readShareHash, type SharedMap } from './export/share';
import { ChronicleDrawer } from './components/ChronicleDrawer';
import type { Remake } from './components/EditorPanels';
import { GalaxyCoreModal } from './components/GalaxyCoreModal';
import { LeftSidebar } from './components/LeftSidebar';
import { SystemSheet } from './components/SystemSheet';
import { BookDialog } from './components/BookDialog';
import { TablesDialog } from './components/TablesDialog';
import { GameMasterDialog, type GameMasterTab } from './components/GameMasterDialog';
import { isFirstVisit, Tour } from './components/Tour';
import { MapsDialog } from './components/MapsDialog';
import { NationsDrawer } from './components/NationsDrawer';
import { ChangeHistoryDialog } from './components/ChangeHistoryDialog';
import { CompareDialog } from './components/CompareDialog';
import { RoutePanel } from './components/RoutePanel';
import { RightInspector } from './components/RightInspector';
import { SystemModal } from './components/SystemModal';
import {
  downloadDataUrl,
  exportGalaxyJSON,
  exportGalaxySVG,
  parseGalaxyJSON,
} from './export/exporters';
import { editReducer, isOwnWork, startHistory } from './state/editHistory';
import { newMapId, saveMap, switchWorkingCopy } from './state/mapStore';
import { useAutosave } from './state/useAutosave';
import { generateNationEmblem } from './render/emblem';
import { count } from './components/format';
import { isLens } from './render/lenses';
import { MARKER_ICONS } from './render/markers';
import { CodexWindow } from './components/Codex';
import { SearchDialog } from './components/SearchDialog';
import { StoryPlayer } from './components/StoryPlayer';
import { buildStory, type Story, type StoryBeat } from './sim/story';
import { GalaxyCanvas, type GalaxyCanvasHandle, type MapItem } from './render/GalaxyCanvas';
import { recomputeLiveEconomy } from './sim/economy';
import { getSnapshotForYear } from './sim/generator';
import { describeIntervention, samePast, withIntervention, withoutInterventions } from './sim/interventions';
import { layStars } from './sim/reshape';
import { sameStars, withoutHomes } from './sim/species';
import { advanceHistory } from './sim/history';
import { Cancelled, cancelSim, runSim } from './state/simClient';
import type { SimJob } from './state/simJobs';
import { ProgressCard, type Work } from './components/BusyVeil';
import { computePrimarySystemOwner } from './sim/ownership';
import { findRoute } from './sim/routing';
import { generateRandomSeed } from './sim/prng';
import {
  DEFAULT_LAYERS,
  DEFAULT_GALAXY_CONFIG,
  MAP_MODE_LAYERS,
  type EditorTool,
  type GalaxyConfig,
  type GalaxyData,
  type HistoryEvent,
  type Intervention,
  type LayerVisibility,
  type MapMode,
  type SelectionTarget,
  type Vec2,
} from './types/galaxy';

interface AppProps {
  initialGalaxy: GalaxyData;
  initialWorkingId: string;
  initialNotice?: string;
}

/** The page behind a scene: the war, the nation, or the star it happened at. */
const codexKeyOf = (b: StoryBeat, story: Story): string =>
  b.id.startsWith('w-') ? `war:${b.id}` : b.empireId ?? story.empireId ? `nation:${b.empireId ?? story.empireId}` : b.systemId ? `system:${b.systemId}` : '';

/** Maps from before these settings existed have none, but the next galaxy made from the controls should. */
const controlsFor = (c: GalaxyConfig): GalaxyConfig => ({ ...withoutInterventions(c), wildSpace: c.wildSpace ?? DEFAULT_GALAXY_CONFIG.wildSpace, earthCultures: c.earthCultures ?? DEFAULT_GALAXY_CONFIG.earthCultures, humans: c.humans ?? DEFAULT_GALAXY_CONFIG.humans });

export function App({ initialGalaxy, initialWorkingId, initialNotice }: AppProps) {
  const [config, setConfig] = useState<GalaxyConfig>(controlsFor(initialGalaxy.config));
  const [history, dispatch] = useReducer(editReducer, initialGalaxy, startHistory);
  const [isPlayerView, setIsPlayerView] = useState(false);
  const full = history.present;
  /** What is on screen: the whole map, or the version without secrets */
  const galaxy = useMemo(() => (isPlayerView ? playerView(full) : full), [full, isPlayerView]);
  const [focus, setFocusRef] = useState<RegionRef | null>(null);
  const [surroundings, setSurroundings] = useState(true);
  /** The part of it the map and its lists show; anything that changes the map still works on all of it */
  const view = useMemo(() => (focus ? focusOn(galaxy, focus) : galaxy), [galaxy, focus]);
  const [workingId, setWorkingId] = useState(initialWorkingId);
  const saveStatus = useAutosave(full, workingId);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const [showMaps, setShowMaps] = useState(false);
  const [showTables, setShowTables] = useState(false);
  /** Nation that a book is being made about, or "" for the whole galaxy */
  const [bookOf, setBookOf] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);

  /** Applies a change as one undo step; repeated edits with the same key merge into it */
  const edit = useCallback(
    (label: string, update: (g: GalaxyData) => GalaxyData, key?: string, cosmetic?: boolean) => {
      if (isPlayerView) setNotice('Exit Player View to make changes.');
      else dispatch({ type: 'edit', label, update, key, cosmetic, at: Date.now() });
    },
    [isPlayerView]
  );
  const [layers, setLayers] = useState<LayerVisibility>(DEFAULT_LAYERS);
  const [mapMode, setMapMode] = useState<MapMode | 'custom'>('political');
  const [picked, setSelection] = useState<SelectionTarget>(null);
  const [brushSize, setBrushSize] = useState(0);
  const [trip, setTrip] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const [avoidDanger, setAvoidDanger] = useState(false);
  const [tool, setTool] = useState<EditorTool>('select');
  const [paintEmpireId, setPaintEmpireId] = useState<string | null>(null);
  const [openSystemId, setOpenSystemId] = useState<string | null>(null);
  const [openCoreId, setOpenCoreId] = useState<string | null>(null);

  // Timeline playback & live continue-simulation state
  /** Year being replayed, or null to follow the present */
  const [replayYear, setReplayYear] = useState<number | null>(null);
  const displayYear = replayYear === null ? galaxy.currentYear : Math.min(replayYear, galaxy.currentYear);
  const setDisplayYear = (year: number) => setReplayYear(year >= galaxy.currentYear ? null : year);
  const [isPlayingHistory, setIsPlayingHistory] = useState(false);
  const [isLiveSimulating, setIsLiveSimulating] = useState(false);
  const [showChronicle, setShowChronicle] = useState(false);
  const [showNations, setShowNations] = useState(false);
  /** The nation whose page is open in the Nations window */
  const [nationAt, setNationAt] = useState<string | null>(null);

  // Gravity formation replay state
  const [formationFrameIndex, setFormationFrameIndex] = useState<number | null>(null);

  // Mobile sheet state
  const [mobileSheet, setMobileSheet] = useState<'map' | 'controls' | 'inspector'>('map');

  const canvasRef = useRef<GalaxyCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  /** Puts another galaxy on the map. Your own work is kept as a separate working copy first */
  const openGalaxy = (label: string, nextGalaxy: GalaxyData) => {
    if (isOwnWork(full)) {
      saveMap(workingId, 'auto', full.name, full).catch(() =>
        setNotice('Could not save the previous map in browser storage. Use Undo to restore it before closing this tab.')
      );
      setWorkingId(switchWorkingCopy());
    }
    setIsPlayerView(false);
    setFocusRef(null);
    dispatch({ type: 'replace', label, galaxy: nextGalaxy });
    setConfig(controlsFor(nextGalaxy.config));
    setReplayYear(null);
    setIsPlayingHistory(false);
    setIsLiveSimulating(false);
    setFormationFrameIndex(null);
    setSelection(null);
    setOpenSystemId(null);
    setOpenCoreId(null);
    setPaintEmpireId(nextGalaxy.empires[0]?.id ?? null);
  };

  const [work, setWork] = useState<Work | null>(null);
  /** Work in the background holds a copy of the map, so nothing may change until it is done */
  const working = useRef(false);
  /** Runs long work in the background and hands over the result, unless it is cancelled. */
  const simulate = async (title: string, job: SimJob, use: (made: GalaxyData) => void) => {
    if (working.current) return;
    working.current = true;
    setIsLiveSimulating(false);
    setWork({ title, done: 0, text: 'Starting' });
    try {
      use(await runSim(job, (done, text) => setWork({ title, done, text })));
    } catch (err) {
      if (!(err instanceof Cancelled)) setNotice((err as Error).message);
    } finally {
      working.current = false;
      setWork(null);
    }
  };

  const handleGenerate = (nextConfig: GalaxyConfig) =>
    simulate('Generating galaxy…', { kind: 'generate', config: sameStars(nextConfig, full.config) ? nextConfig : withoutHomes(nextConfig) }, (made) =>
      openGalaxy('New galaxy', { ...made, style: full.style, travel: full.travel })
    );

  const timeTravel = (type: 'undo' | 'redo') => {
    const target = type === 'undo' ? history.past[history.past.length - 1]?.galaxy : history.future[0]?.galaxy;
    if (!target || isPlayerView || working.current) return;
    setIsLiveSimulating(false);
    setIsPlayingHistory(false);
    setFormationFrameIndex(null);
    dispatch({ type });
    if (target.config !== full.config) setConfig(controlsFor(target.config));
  };
  const timeTravelRef = useRef(timeTravel);
  timeTravelRef.current = timeTravel;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.modal-backdrop')) {
        setTool('select');
        setShowNations(false);
        setShowChronicle(false);
        setStory(null);
        setMobileSheet('map');
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      // Text fields keep their own undo
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      e.preventDefault();
      timeTravelRef.current(key === 'y' || e.shiftKey ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openLink = (shared: SharedMap) =>
    simulate('Loading shared galaxy…', { kind: 'generate', config: shared.config, advances: shared.advances }, (made) => {
      const opened = finishShared(shared, made);
      openGalaxy('Open shared map', opened.galaxy);
      setNotice(opened.notice ?? null);
    });
  const openLinkRef = useRef(openLink);
  openLinkRef.current = openLink;
  // A share link pasted into a tab that already has Aether open only changes the part after the #
  useEffect(() => {
    const onHash = () => {
      const shared = readShareHash(window.location.hash);
      if (!shared) return;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      void openLinkRef.current(shared);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const handleContinueSimulation = (years: number) => {
    setIsPlayingHistory(false);
    setFormationFrameIndex(null);
    setReplayYear(null);
    if (isPlayerView) return setNotice('Exit Player View to make changes.');
    void simulate(`Simulating ${years} years…`, { kind: 'advance', galaxy: full, years }, (next) => edit(`Simulate ${years} years`, () => next, undefined, true));
  };

  const [touring, setTouring] = useState(isFirstVisit);
  const [gm, setGm] = useState<{ tab: GameMasterTab; systemId?: string } | null>(null);
  const openGM = (tab: GameMasterTab, systemId?: string) => {
    if (isPlayerView || full.playerCopy) return setNotice('GM tools are disabled in Player View.');
    setGm({ tab, systemId });
  };
  const [changing, setChanging] = useState(false);
  const [comparing, setComparing] = useState(false);
  /** The version the current one came from, as long as this tab still has it */
  const [original, setOriginal] = useState<{ id: string; galaxy: GalaxyData } | null>(null);

  const changeHistory = (iv: Intervention, furtherYears: number) => {
    const before = full;
    const config = withIntervention(before.config, iv);
    const present = iv.year >= before.currentYear;
    setChanging(false);
    void simulate(
      'Resimulating history…',
      present ? { kind: 'advance', galaxy: { ...before, config }, years: furtherYears } : { kind: 'generate', config, advances: before.advances },
      (made) => {
        if (!present && !samePast(before, made, iv.year)) {
          return setNotice('This map was created in an older version of Aether, so past years cannot be resimulated. Move the timeline to the final year to branch from the present.');
        }
        const told = (g: GalaxyData) => g.events.filter((e) => e.changed && e.year >= iv.year && e.year <= iv.year + 25).length;
        if (told(made) <= told(before)) return setNotice('That intervention had no effect. Try a different nation or year.');
        const mapId = original?.galaxy === before ? original.id : newMapId();
        const change = describeIntervention(before, iv);
        const name = before.branch ? `${before.name}, where ${before.branch.change} in Year ${before.branch.year}` : `${before.name}, original history`;
        if (original?.galaxy !== before) {
          saveMap(mapId, 'saved', name, before).catch(() => setNotice('Could not save the original map in browser storage. Use Undo to restore it before closing this tab.'));
        }
        const { edited: wasEdited, ...rest } = made;
        openGalaxy('Change history', {
          ...rest, ...(present && wasEdited && { edited: true }), style: before.style, travel: before.travel,
          party: before.party, hooks: before.hooks, cast: before.cast,
          branch: { mapId, name, year: iv.year, change },
        });
        setOriginal({ id: mapId, galaxy: before });
        setComparing(true);
      }
    );
  };

  // Live continuous forward simulation loop (+25 years per tick)
  useEffect(() => {
    if (!isLiveSimulating) return;
    setReplayYear(null);
    const run = `live-${Date.now()}`;
    const timer = window.setInterval(() => edit('Live simulation', (prev) => advanceHistory(prev, 25), run, true), 600);
    return () => window.clearInterval(timer);
  }, [isLiveSimulating, edit]);

  // History timeline playback loop
  useEffect(() => {
    if (!isPlayingHistory) return;
    const timer = window.setInterval(() => {
      setReplayYear((prev) => (prev === null || prev + 25 >= galaxy.currentYear ? null : prev + 25));
    }, 180);
    return () => window.clearInterval(timer);
  }, [isPlayingHistory, galaxy.currentYear]);

  useEffect(() => {
    if (replayYear === null) setIsPlayingHistory(false);
  }, [replayYear]);

  // Gravity formation animation loop
  useEffect(() => {
    if (formationFrameIndex === null) return;
    const maxIdx = galaxy.formationFrames.length - 1;
    if (maxIdx <= 0) {
      setFormationFrameIndex(null);
      return;
    }
    const timer = window.setTimeout(() => {
      if (formationFrameIndex >= maxIdx) {
        setFormationFrameIndex(null);
      } else {
        setFormationFrameIndex((i) => (i === null ? null : i + 1));
      }
    }, 75);
    return () => window.clearTimeout(timer);
  }, [formationFrameIndex, galaxy.formationFrames.length]);

  const activeSnapshot = useMemo(
    () => getSnapshotForYear(view, displayYear),
    [view, displayYear]
  );

  const selectionSummary = useMemo(() => {
    const selection = picked;
    if (!selection) return null;
    if (selection.type === 'marker') {
      const m = galaxy.markers?.find((x) => x.id === selection.id);
      return m ? { label: m.name || MARKER_ICONS[m.icon].label, badge: 'Marker', systemId: m.systemId, coreId: null } : null;
    }
    if (selection.type === 'core') {
      const c = (galaxy.cores ?? []).find((x) => x.id === selection.id);
      return c
        ? {
            label: c.isPrimary ? galaxy.name : c.galaxyName,
            badge: 'Galactic Core',
            systemId: null,
            coreId: c.id,
          }
        : null;
    }
    if (selection.type === 'system') {
      const s = galaxy.systems.find((x) => x.id === selection.id);
      return s ? { label: s.name, badge: 'System', systemId: s.id, coreId: null } : null;
    }
    if (selection.type === 'empire') {
      const e = galaxy.empires.find((x) => x.id === selection.id);
      return e ? { label: e.name, badge: 'Empire', systemId: null, coreId: null } : null;
    }
    if (selection.type === 'federation') {
      const f = (galaxy.federations ?? []).find((x) => x.id === selection.id);
      return f ? { label: f.name, badge: 'Federation', systemId: null, coreId: null } : null;
    }
    if (selection.type === 'fleet') {
      const fl = (galaxy.fleets ?? []).find((x) => x.id === selection.id);
      return fl ? { label: fl.name, badge: 'Military Fleet', systemId: fl.systemId, coreId: null } : null;
    }
    if (selection.type === 'army') {
      const a = galaxy.armies?.find((x) => x.id === selection.id);
      return a ? { label: a.name, badge: 'Army', systemId: a.systemId, coreId: null } : null;
    }
    if (selection.type === 'tradeFleet') {
      const tf = (galaxy.tradeFleets ?? []).find((x) => x.id === selection.id);
      return tf
        ? { label: tf.name, badge: 'Trade Convoy', systemId: tf.path[0] ?? null, coreId: null }
        : null;
    }
    if (selection.type === 'quadrant') {
      const q = galaxy.quadrants.find((x) => x.id === selection.id);
      return q ? { label: q.name, badge: tierNames(galaxy.config).quadrant, systemId: null, coreId: null } : null;
    }
    if (selection.type === 'superSector') {
      const ss = galaxy.superSectors.find((x) => x.id === selection.id);
      return ss ? { label: ss.name, badge: tierNames(galaxy.config).superSector, systemId: null, coreId: null } : null;
    }
    if (selection.type === 'sector') {
      const sec = galaxy.sectors.find((x) => x.id === selection.id);
      return sec ? { label: sec.name, badge: tierNames(galaxy.config).sector, systemId: null, coreId: null } : null;
    }
    if (selection.type === 'subSector') {
      const sub = galaxy.subSectors.find((x) => x.id === selection.id);
      return sub ? { label: sub.name, badge: tierNames(galaxy.config).subSector, systemId: null, coreId: null } : null;
    }
    return null;
  }, [galaxy, picked]);
  // An undo or a deletion can remove what was selected
  const selection = selectionSummary ? picked : null;

  const route = useMemo(
    () => (tool === 'measure' && trip.from && trip.to ? findRoute(galaxy, trip.from, trip.to, avoidDanger) : null),
    [galaxy, tool, trip, avoidDanger]
  );

  const handleToggleLayer = (key: keyof LayerVisibility) => {
    // A data view keeps its colors whichever layers are on
    if (!isLens(mapMode) && mapMode !== 'regions') setMapMode('custom');
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectMapMode = (mode: MapMode) => {
    setMapMode(mode);
    setLayers({ ...MAP_MODE_LAYERS[isLens(mode) ? 'political' : mode], ...(isLens(mode) && {
        // Anything that tints or covers the map would make its colors misleading
        militaryFleets: false,
        tradeFleets: false,
        nebulae: false,
        galacticDust: false,
      }) });
  };

  const focusRegion = (ref: RegionRef | null) => {
    setFocusRef(ref);
    setFormationFrameIndex(null);
    setMobileSheet('map');
    closeStory();
  };

  const openNation = (id: string | null) => {
    setNationAt(id);
    setShowChronicle(false);
    setMobileSheet('map');
    setShowNations(true);
  };
  const toggleNations = () => (showNations ? setShowNations(false) : openNation(selection?.type === 'empire' ? selection.id : null));

  const handleSelectAndFocus = (target: SelectionTarget) => {
    setSelection(target);
    setMobileSheet('map');
    if (!target) return;
    const shown = canShow(view, target);
    // The map has to show everything again before the camera can go there
    if (!shown) flushSync(() => setFocusRef(null));
    const edge = shown && view.focus ? 560 / view.focus.radius : 0;
    const goTo = (x: number, y: number, zoom: number) => canvasRef.current?.focusPoint(x, y, Math.max(zoom, edge));
    if (target.type === 'core') {
      const c = (galaxy.cores ?? []).find((x) => x.id === target.id);
      if (c) goTo(c.x, c.y, 0.68);
    } else if (target.type === 'marker') {
      const m = galaxy.markers?.find((x) => x.id === target.id);
      if (m) goTo(m.x, m.y, 0.95);
    } else if (target.type === 'system') {
      const s = galaxy.systems.find((x) => x.id === target.id);
      if (s) goTo(s.x, s.y, 1.35);
    } else if (target.type === 'subSector') {
      const sub = galaxy.subSectors.find((x) => x.id === target.id);
      if (sub) goTo(sub.centroid.x, sub.centroid.y, 1.05);
    } else if (target.type === 'sector') {
      const sec = galaxy.sectors.find((x) => x.id === target.id);
      if (sec) goTo(sec.centroid.x, sec.centroid.y, 0.72);
    } else if (target.type === 'superSector') {
      const ss = galaxy.superSectors.find((x) => x.id === target.id);
      if (ss) goTo(ss.centroid.x, ss.centroid.y, 0.48);
    } else if (target.type === 'quadrant') {
      const q = galaxy.quadrants.find((x) => x.id === target.id);
      if (q) goTo(q.centroid.x, q.centroid.y, 0.34);
    } else if (target.type === 'empire') {
      const emp = galaxy.empires.find((x) => x.id === target.id);
      const cap =
        emp && (view.systems.find((s) => s.id === emp.capitalSystemId) ?? (shown && view.focus ? view.systems.find((s) => s.empireId === emp.id) : galaxy.systems.find((s) => s.id === emp.capitalSystemId)));
      if (cap) goTo(cap.x, cap.y, 0.65);
    } else if (target.type === 'federation') {
      const fed = (galaxy.federations ?? []).find((x) => x.id === target.id);
      const leader = fed ? galaxy.empires.find((e) => e.id === fed.leaderEmpireId) : null;
      const cap = leader ? galaxy.systems.find((s) => s.id === leader.capitalSystemId) : null;
      if (cap) goTo(cap.x, cap.y, 0.45);
    } else if (target.type === 'fleet') {
      const fl = (galaxy.fleets ?? []).find((x) => x.id === target.id);
      const sys = fl ? galaxy.systems.find((s) => s.id === fl.systemId) : null;
      if (sys) goTo(sys.x, sys.y, 0.95);
    } else if (target.type === 'army') {
      const at = galaxy.armies?.find((x) => x.id === target.id)?.systemId, sys = galaxy.systems.find((s) => s.id === at);
      if (sys) goTo(sys.x, sys.y, 0.95);
    } else if (target.type === 'tradeFleet') {
      const tf = (galaxy.tradeFleets ?? []).find((x) => x.id === target.id);
      const midId = tf ? tf.path[Math.floor(tf.path.length / 2)] ?? tf.path[0] : null;
      const sys = midId ? galaxy.systems.find((s) => s.id === midId) : null;
      if (sys) goTo(sys.x, sys.y, 0.85);
    }
  };

  // === EDITING MUTATIONS (reactively re-wire economy & hyperlane trade routes!) ===
  const handlePaintSystems = (systemIds: string[], empireId: string | null) => {
    setReplayYear(null);
    if (paintSystems(galaxy, systemIds, empireId) === galaxy) {
      const locked = galaxy.systems.some((s) => systemIds.includes(s.id) && isProtected(galaxy, s, empireId));
      if (locked) setNotice('Territory is locked. Unlock the system or nation to edit.');
      return;
    }
    edit('Paint territory', (g) => paintSystems(g, systemIds, empireId));
  };

  const handleDeleteItem = (item: MapItem) => {
    if (item.type === 'marker') return edit('Delete marker', (g) => deleteMarker(g, item.id));
    if (deleteSystem(galaxy, item.id) === galaxy) {
      setNotice('System is locked. Unlock it or its nation to delete.');
      return;
    }
    setReplayYear(null);
    edit('Delete star', (g) => deleteSystem(g, item.id));
  };

  const handleMoveItem = (item: MapItem, to: Vec2) =>
    item.type === 'system'
      ? edit('Move star', (g) => moveSystem(g, item.id, to))
      : edit('Move marker', (g) => patchMarker(g, item.id, { ...to, systemId: null }));

  const handleAddSystem = (at: Vec2) => {
    const id = newId('sys');
    setReplayYear(null);
    edit('Add star', (g) => addSystem(g, id, at));
    setSelection({ type: 'system', id });
  };

  const handleAddMarker = (at: Vec2, systemId: string | null) => {
    const id = newId('mark');
    const icon = 'flag' as const;
    edit('Add marker', (g) =>
      addMarker(g, { id, ...at, systemId, icon, name: 'New marker', notes: '', color: MARKER_ICONS[icon].color })
    );
    setSelection({ type: 'marker', id });
  };

  const handleRegenerate = (what: Remake) =>
    simulate(what === 'worlds' ? 'Regenerating worlds…' : 'Regenerating history…', {
      kind: 'regenerate', galaxy, seed: generateRandomSeed(), newWorlds: what === 'worlds',
    }, (next) => {
      setReplayYear(null);
      setIsLiveSimulating(false);
      edit(what === 'worlds' ? 'Regenerate worlds' : 'Regenerate history', () => next);
    });

  const handleMeasure = (id: string) =>
    setTrip((t) => (!t.from || t.to ? { from: id, to: null } : t.from === id ? t : { from: t.from, to: id }));

  const handleChangePlanetEmpire = (
    systemId: string,
    planetId: string,
    empireId: string | null
  ) => {
    setReplayYear(null);
    edit('Change world owner', (prev) =>
      recomputeLiveEconomy({
        ...prev,
        systems: prev.systems.map((s) => {
          if (s.id !== systemId) return s;
          const nextPlanets = s.planets.map((p) =>
            p.id === planetId
              ? {
                  ...p,
                  colonyEmpireId: empireId,
                  biosphere: empireId ? ('Spacefaring' as const) : p.biosphere,
                  techAge: empireId ? ('FTL' as const) : p.techAge,
                  populationBillions: empireId ? Math.max(0.5, p.populationBillions) : p.populationBillions,
                }
              : p
          );
          const updated = { ...s, planets: nextPlanets };
          const primary = computePrimarySystemOwner(updated, false);
          return { ...updated, empireId: primary };
        }),
      })
    );
  };

  const handleChangeStationEmpire = (
    systemId: string,
    stationId: string,
    empireId: string | null
  ) => {
    setReplayYear(null);
    edit('Change station owner', (prev) =>
      recomputeLiveEconomy({
        ...prev,
        systems: prev.systems.map((s) => {
          if (s.id !== systemId) return s;
          const nextStations = s.stations.map((st) =>
            st.id === stationId ? { ...st, empireId } : st
          );
          const updated = { ...s, stations: nextStations };
          const primary = computePrimarySystemOwner(updated, false);
          return { ...updated, empireId: primary };
        }),
      })
    );
  };

  const handleAddStation = (systemId: string, empireId: string | null) => {
    setReplayYear(null);
    edit('Add station', (prev) =>
      recomputeLiveEconomy({
        ...prev,
        systems: prev.systems.map((s) => {
          if (s.id !== systemId) return s;
          const emp = empireId ? prev.empires.find((e) => e.id === empireId) : null;
          const types = ['Starport', 'MiningHub', 'ResearchArray', 'Citadel'] as const;
          const stType = types[s.stations.length % types.length];
          const newStation = {
            id: `st-custom-${Date.now()}-${s.stations.length}`,
            name: `${emp ? emp.name.split(' ')[0] : s.name} ${stType}`,
            type: stType,
            empireId,
            orbitRadiusAU: Number((1.2 + s.stations.length * 0.55).toFixed(2)),
            angle: (s.stations.length * 1.9) % (Math.PI * 2),
          };
          const updated = { ...s, stations: [...s.stations, newStation] };
          const primary = computePrimarySystemOwner(updated, true);
          return { ...updated, empireId: primary };
        }),
      })
    );
  };

  const handleBuildHarvester = (
    systemId: string,
    planetId: string,
    stationType: 'MiningHub' | 'EnergyHarvester',
    empireId: string | null
  ) => {
    setReplayYear(null);
    edit('Build harvester', (prev) =>
      recomputeLiveEconomy({
        ...prev,
        systems: prev.systems.map((s) => {
          if (s.id !== systemId) return s;
          const planet = s.planets.find((p) => p.id === planetId);
          if (!planet) return s;
          const label = stationType === 'EnergyHarvester' ? 'Energy Harvester' : 'Mining Hub';
          const newStation = {
            id: `st-harv-${Date.now()}-${s.stations.length}`,
            name: `${planet.name} ${label}`,
            type: stationType,
            empireId,
            targetPlanetId: planet.id,
            orbitRadiusAU: planet.orbitRadiusAU,
            angle: (s.stations.length * 1.7 + 0.5) % (Math.PI * 2),
          };
          const updated = { ...s, stations: [...s.stations, newStation] };
          const primary = computePrimarySystemOwner(updated, true);
          return { ...updated, empireId: primary };
        }),
      })
    );
  };

  const handleRerollEmpireEmblem = (empireId: string) => {
    edit('New emblem', (prev) => ({
      ...prev,
      empires: prev.empires.map((e) => {
        if (e.id !== empireId) return e;
        const sp = prev.species.find((s) => s.id === e.speciesId) ?? null;
        const nextSeed = (e.emblem?.variantSeed ?? 0) + 1;
        return { ...e, emblem: generateNationEmblem(e, sp, nextSeed) };
      }),
    }));
  };

  const handleToggleHyperlane = (fromId: string, toId: string) => {
    edit('Edit hyperlane', (prev) => {
      const exists = prev.hyperlanes.find(
        (l) => (l.from === fromId && l.to === toId) || (l.from === toId && l.to === fromId)
      );
      if (exists) {
        return recomputeLiveEconomy({
          ...prev,
          hyperlanes: prev.hyperlanes.filter((l) => l.id !== exists.id),
        });
      }
      const a = prev.systems.find((s) => s.id === fromId);
      const b = prev.systems.find((s) => s.id === toId);
      return recomputeLiveEconomy({
        ...prev,
        hyperlanes: [
          ...prev.hyperlanes,
          {
            id: `lane-custom-${Date.now()}`,
            from: fromId,
            to: toId,
            isMajor: a && b ? a.sectorId !== b.sectorId : false,
          },
        ],
      });
    });
  };

  const handleCreateCustomEmpire = () => {
    const id = newId('emp');
    edit('New nation', (g) => createNation(g, id));
    setPaintEmpireId(id);
    setTool('paint-empire');
    setSelection({ type: 'empire', id });
  };

  const handleRenameEntity = (target: NonNullable<SelectionTarget>, newName: string) => {
    edit('Rename', (prev) => {
      if (target.type === 'quadrant') {
        return {
          ...prev,
          quadrants: prev.quadrants.map((q) => (q.id === target.id ? { ...q, name: newName } : q)),
        };
      }
      if (target.type === 'superSector') {
        return {
          ...prev,
          superSectors: prev.superSectors.map((x) =>
            x.id === target.id ? { ...x, name: newName } : x
          ),
        };
      }
      if (target.type === 'sector') {
        return {
          ...prev,
          sectors: prev.sectors.map((x) => (x.id === target.id ? { ...x, name: newName } : x)),
        };
      }
      if (target.type === 'subSector') {
        return {
          ...prev,
          subSectors: prev.subSectors.map((x) =>
            x.id === target.id ? { ...x, name: newName } : x
          ),
        };
      }
      if (target.type === 'system') {
        return {
          ...prev,
          systems: prev.systems.map((x) => (x.id === target.id ? { ...x, name: newName } : x)),
        };
      }
      if (target.type === 'empire') {
        return {
          ...prev,
          empires: prev.empires.map((x) => (x.id === target.id ? { ...x, name: newName } : x)),
        };
      }
      if (target.type === 'federation') {
        return {
          ...prev,
          federations: (prev.federations ?? []).map((x) =>
            x.id === target.id ? { ...x, name: newName } : x
          ),
        };
      }
      if (target.type === 'army') return { ...prev, armies: prev.armies?.map((x) => (x.id === target.id ? { ...x, name: newName } : x)) };
      if (target.type === 'fleet') {
        return {
          ...prev,
          fleets: (prev.fleets ?? []).map((x) =>
            x.id === target.id ? { ...x, name: newName } : x
          ),
        };
      }
      if (target.type === 'core') {
        return {
          ...prev,
          cores: (prev.cores ?? []).map((x) =>
            x.id === target.id ? { ...x, name: newName } : x
          ),
        };
      }
      return prev;
    }, `name-${target.id}`);
  };

  const handleRenameGalaxy = (newName: string) => {
    edit('Rename galaxy', (prev) => ({
      ...prev,
      name: newName,
      cores: (prev.cores ?? []).map((c) => (c.isPrimary ? { ...c, galaxyName: newName } : c)),
    }), 'name-galaxy');
  };

  const handleRenameCoreGalaxy = (coreId: string, newGalaxyName: string) => {
    edit('Rename galaxy', (prev) => {
      const targetCore = (prev.cores ?? []).find((c) => c.id === coreId);
      return {
        ...prev,
        name: targetCore?.isPrimary ? newGalaxyName : prev.name,
        cores: (prev.cores ?? []).map((c) =>
          c.id === coreId ? { ...c, galaxyName: newGalaxyName } : c
        ),
      };
    }, `name-${coreId}`);
  };

  const handleUpdateLore = (target: NonNullable<SelectionTarget>, lore: string) => {
    edit('Edit notes', (prev) => {
      if (target.type === 'quadrant') {
        return {
          ...prev,
          quadrants: prev.quadrants.map((q) => (q.id === target.id ? { ...q, lore } : q)),
        };
      }
      if (target.type === 'superSector') {
        return {
          ...prev,
          superSectors: prev.superSectors.map((x) => (x.id === target.id ? { ...x, lore } : x)),
        };
      }
      if (target.type === 'sector') {
        return {
          ...prev,
          sectors: prev.sectors.map((x) => (x.id === target.id ? { ...x, lore } : x)),
        };
      }
      if (target.type === 'subSector') {
        return {
          ...prev,
          subSectors: prev.subSectors.map((x) => (x.id === target.id ? { ...x, lore } : x)),
        };
      }
      if (target.type === 'system') {
        return {
          ...prev,
          systems: prev.systems.map((x) => (x.id === target.id ? { ...x, lore } : x)),
        };
      }
      if (target.type === 'empire') {
        return {
          ...prev,
          empires: prev.empires.map((x) => (x.id === target.id ? { ...x, lore } : x)),
        };
      }
      if (target.type === 'federation') {
        return {
          ...prev,
          federations: (prev.federations ?? []).map((x) =>
            x.id === target.id ? { ...x, lore } : x
          ),
        };
      }
      if (target.type === 'core') {
        return {
          ...prev,
          cores: (prev.cores ?? []).map((x) => (x.id === target.id ? { ...x, lore } : x)),
        };
      }
      return prev;
    }, `lore-${target.id}`);
  };

  const handleChangeEmpireColor = (empireId: string, color: string) => {
    edit('Change color', (prev) => ({
      ...prev,
      empires: prev.empires.map((e) => {
        if (e.id !== empireId) return e;
        const sp = prev.species.find((s) => s.id === e.speciesId) ?? null;
        const updated = { ...e, color };
        return {
          ...updated,
          emblem: generateNationEmblem(updated, sp, e.emblem?.variantSeed ?? 0),
        };
      }),
    }), `color-${empireId}`);
  };

  const handleRenamePlanet = (systemId: string, planetId: string, name: string) => {
    edit('Rename world', (prev) => ({
      ...prev,
      systems: prev.systems.map((s) =>
        s.id !== systemId
          ? s
          : { ...s, planets: s.planets.map((p) => (p.id === planetId ? { ...p, name } : p)) }
      ),
    }), `name-${planetId}`);
  };

  const handleUpdatePlanetNotes = (systemId: string, planetId: string, notes: string) => {
    edit('Edit notes', (prev) => ({
      ...prev,
      systems: prev.systems.map((s) =>
        s.id !== systemId
          ? s
          : { ...s, planets: s.planets.map((p) => (p.id === planetId ? { ...p, notes } : p)) }
      ),
    }), `notes-${planetId}`);
  };

  const handleJumpToEvent = (ev: Pick<HistoryEvent, 'year' | 'systemId' | 'empireId'>) => {
    setIsPlayingHistory(false);
    // The map has nothing to show before the first starflight
    setDisplayYear(Math.max(0, ev.year));
    if (ev.systemId) {
      handleSelectAndFocus({ type: 'system', id: ev.systemId });
    } else if (ev.empireId) {
      handleSelectAndFocus({ type: 'empire', id: ev.empireId });
    }
  };

  const [story, setStory] = useState<Story | null>(null);
  /** The codex page to open first, or null while the codex is closed */
  const [codexAt, setCodexAt] = useState<string | null>(null);
  const yearTimer = useRef(0);
  const [searching, setSearching] = useState(false);
  /** Clears whatever lies over the map before going somewhere on it. */
  const leaveFor = (go: () => void) => {
    setSearching(false);
    setCodexAt(null);
    setShowNations(false);
    setShowChronicle(false);
    setMobileSheet('map');
    closeStory();
    go();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const quick = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
      if (!quick && !(e.key === '/' && !e.ctrlKey && !e.metaKey && !typing)) return;
      if (document.querySelector('.modal-backdrop, .busy-veil, .tour-card')) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const playStory = (empireId: string | null) => {
    setIsPlayingHistory(false);
    setIsLiveSimulating(false);
    setFormationFrameIndex(null);
    setTool('select');
    setShowChronicle(false);
    setShowNations(false);
    setShowTables(false);
    setCodexAt(null);
    setMobileSheet('map');
    // A nation is not confined to one region, and neither is its story
    if (empireId) setFocusRef(null);
    setStory(buildStory(empireId ? galaxy : view, empireId));
  };
  const closeStory = () => {
    window.clearInterval(yearTimer.current);
    setStory(null);
  };

  /** Runs the calendar to a scene while the camera glides there. */
  const showBeat = (beat: StoryBeat) => {
    window.clearInterval(yearTimer.current);
    const from = displayYear;
    const steps = Math.min(6, Math.abs(beat.year - from) / 25);
    let n = 0;
    const tick = () => {
      n++;
      setDisplayYear(n >= steps ? beat.year : from + Math.round(((beat.year - from) * n) / steps / 25) * 25);
      if (n >= steps) window.clearInterval(yearTimer.current);
    };
    if (steps > 1) yearTimer.current = window.setInterval(tick, 220);
    tick();
    const systemId = beat.systemId ?? galaxy.empires.find((e) => e.id === beat.empireId)?.capitalSystemId;
    const star = galaxy.systems.find((s) => s.id === systemId);
    setSelection(star ? { type: 'system', id: star.id } : null);
    canvasRef.current?.flyTo(star ? { x: star.x, y: star.y, zoom: 620 / Math.min(galaxy.radius, story?.empireId || !view.focus ? Infinity : view.focus.radius * 1.2) } : null, window.innerHeight * 0.14);
  };
  useEffect(() => () => window.clearInterval(yearTimer.current), []);
  // Scenes are chosen from one version of history, so a changed map ends the tour
  const storyOf = useRef(galaxy);
  useEffect(() => {
    if (storyOf.current !== galaxy) closeStory();
    storyOf.current = galaxy;
  }, [galaxy]);

  const togglePlayerView = () => {
    setIsPlayerView((v) => !v);
    setTool('select');
    setIsLiveSimulating(false);
    setFormationFrameIndex(null);
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        // A file may hold changes that its seed cannot recreate, so treat it as edited work
        openGalaxy('Open file', { ...parseGalaxyJSON(String(reader.result)), edited: true });
        setShowMaps(false);
      } catch (err) {
        setShowMaps(false);
        setNotice(err instanceof SyntaxError ? 'Invalid or corrupted map file.' : `Could not open map. ${(err as Error).message}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className={`app-shell ${isPlayerView ? 'is-player-view' : ''}`}>
      {/* Top Navigation & Export Bar */}
      <header className="top-bar">
        <div className="brand">
          <Orbit size={18} color="#4cc9f0" />
          <h1>AETHER</h1>
          <span className="brand-badge">Sci-Fi Galaxy Generator</span>
        </div>

        <div className="top-group">
          <button
            className="btn btn-icon"
            disabled={isPlayerView || history.past.length === 0}
            aria-label="Undo"
            title={history.past.length ? `Undo: ${history.past[history.past.length - 1].label} (Ctrl+Z)` : 'Nothing to undo'}
            onClick={() => timeTravel('undo')}
          >
            <Undo2 size={14} />
          </button>
          <button
            className="btn btn-icon"
            disabled={isPlayerView || history.future.length === 0}
            aria-label="Redo"
            title={history.future.length ? `Redo: ${history.future[0].label} (Ctrl+Shift+Z)` : 'Nothing to redo'}
            onClick={() => timeTravel('redo')}
          >
            <Redo2 size={14} />
          </button>
          <button
            className="btn btn-primary"
            aria-label="New galaxy"
            title="Generate a new galaxy with a random seed"
            onClick={() => {
              const next = { ...config, seed: generateRandomSeed() };
              setConfig(next);
              handleGenerate(next);
            }}
          >
            <RefreshCw size={13} /> <span className="hide-xs">New Galaxy</span>
          </button>

          <button
            className={`btn ${story ? 'btn-active' : ''}`}
            data-tour="story"
            title="Play a guided recap of galactic history"
            onClick={() => (story ? closeStory() : playStory(null))}
          >
            <Clapperboard size={13} /> Story
          </button>

          <button
            className={`btn ${formationFrameIndex !== null ? 'btn-active' : ''}`}
            disabled={!!galaxy.playerCopy}
            aria-label={formationFrameIndex !== null ? 'Stop replay' : 'Replay gravity formation'}
            title="Replay gravitational galaxy formation"
            onClick={() => {
              if (formationFrameIndex !== null) {
                setFormationFrameIndex(null);
              } else {
                setIsPlayingHistory(false);
                setFocusRef(null);
                setMobileSheet('map');
                setShowChronicle(false);
                // Stored maps leave the replay out, since the settings recreate it exactly
                if (galaxy.formationFrames.length === 0) {
                  const { formationFrames } = layStars(galaxy.config);
                  dispatch({ type: 'patch', update: (g) => ({ ...g, formationFrames }) });
                }
                setFormationFrameIndex(0);
              }
            }}
          >
            <Sparkles size={13} />
            <span className="hide-mobile hide-mid">
              {formationFrameIndex !== null ? 'Stop Replay' : 'Replay Gravity Formation'}
            </span>
          </button>

          <button
            className="btn"
            onClick={() => canvasRef.current?.resetView()}
            aria-label="Fit galaxy to view"
            title="Fit galaxy to view"
          >
            <Maximize2 size={13} /> <span className="hide-xs hide-mid">Fit</span>
          </button>
        </div>

        <button className="btn search-button" data-tour="search" aria-label="Search" title="Search for anything with a name (Ctrl+K or /)" onClick={() => setSearching(true)}>
          <Search size={13} /> <span className="hide-xs hide-mid">Search</span>
        </button>

        <div className="top-group desktop-only">
          <button
            className={`btn ${showNations ? 'btn-active' : ''}`}
            onClick={() => {
              setShowChronicle(false);
              toggleNations();
            }}
          >
            <Flag size={13} /> Nations ({view.focus ? view.focus.nations.length : galaxy.empires.filter((e) => e.status !== 'Extinct').length})
          </button>

          <button
            className={`btn ${showChronicle ? 'btn-active' : ''}`}
            onClick={() => {
              setShowNations(false);
              setShowChronicle((v) => !v);
            }}
          >
            <BookOpen size={13} /> History ({view.events.length})
          </button>

          <button className="btn" title="Browse entries for nations, rulers, wars, and systems" onClick={() => setCodexAt('')}>
            <BookText size={13} /> Codex
          </button>

          <button className="btn" onClick={() => setShowTables(true)}>
            <Table2 size={13} /> Tables
          </button>

          <button data-tour="gm" className={`btn ${gm ? 'btn-active' : ''}`} title="Adventures, encounter tables, NPCs, and party tracker" onClick={() => openGM('adventures')}>
            <Dices size={13} /> Game Master
          </button>

          <button
            className={`btn ${isPlayerView ? 'btn-active' : ''}`}
            aria-pressed={isPlayerView}
            title="Hide GM notes and secret systems"
            onClick={togglePlayerView}
          >
            <Eye size={13} /> Player View
          </button>

          <button
            className={`btn ${showMaps ? 'btn-active' : ''}`}
            data-tour="maps"
            title="Save, open, share, and export maps"
            onClick={() => setShowMaps(true)}
          >
            <FolderOpen size={13} /> Maps
          </button>
        </div>
        <button className="btn btn-icon desktop-only" aria-label="Show tour" title="Show tour" onClick={() => setTouring(true)}>
          <CircleHelp size={14} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleImportJSON}
        />
      </header>

      {/* Main 3-Pane Workspace (desktop) / Fullscreen Map + Slide-up Sheets (mobile) */}
      <div className="workspace">
        <div
          className={`drawer-slot drawer-left ${
            mobileSheet === 'controls' ? 'mobile-open' : ''
          }`}
        >
          <div className="mobile-sheet-bar">
            <strong>Controls</strong>
            <button
              className="btn btn-sm btn-icon"
              onClick={() => setMobileSheet('map')}
              aria-label="Close Controls"
            >
              <X size={14} />
            </button>
          </div>
          <LeftSidebar
            galaxy={galaxy}
            config={config}
            isPlayerView={isPlayerView}
            layers={layers}
            tool={tool}
            paintEmpireId={paintEmpireId}
            selection={selection}
            onConfigChange={setConfig}
            onGenerate={(cfg) => {
              handleGenerate(cfg);
              setMobileSheet('map');
            }}
            onToggleLayer={handleToggleLayer}
            onResetLayers={() => handleSelectMapMode(mapMode === 'custom' ? 'political' : mapMode)}
            onSelectTool={(nextTool) => {
              setTool(nextTool);
              if (nextTool !== 'select') setMobileSheet('map');
            }}
            onStyleChange={(style) => edit('Change map style', (g) => ({ ...g, style }), 'style', true)}
            onSelectPaintEmpire={setPaintEmpireId}
            brushSize={brushSize}
            onBrushSize={setBrushSize}
            onRegenerate={handleRegenerate}
            onRenameStars={(options) => {
              const seed = generateRandomSeed();
              const next = rerollNames(galaxy, { ...options, seed });
              const before = new Map(galaxy.systems.map((s) => [s.id, s.name]));
              const changed = next.systems.filter((s) => s.name !== before.get(s.id)).length;
              edit('Rename stars', () => next);
              setNotice(
                `Renamed ${changed} of ${galaxy.systems.length} stars.` +
                  (options.invent && changed < galaxy.systems.length * 0.9 ? ' Provide more example names to generate additional variants.' : '')
              );
            }}
            onCreateCustomEmpire={handleCreateCustomEmpire}
            onSelectAndFocus={handleSelectAndFocus}
          />
        </div>

        <main className="map-column" aria-label="Map">
          <GalaxyCanvas
            ref={canvasRef}
            galaxy={view}
            displayYear={displayYear}
            layers={layers}
            mapMode={mapMode}
            selection={selection}
            tool={tool}
            paintEmpireId={paintEmpireId}
            formationFrameIndex={formationFrameIndex}
            onSelectMapMode={handleSelectMapMode}
            onSelect={setSelection}
            onOpenSystem={(sid) => setOpenSystemId(sid)}
            onOpenCoreModal={(cid) => setOpenCoreId(cid)}
            brushSize={brushSize}
            route={route?.systemIds ?? null}
            onPaintSystems={handlePaintSystems}
            onToggleHyperlane={handleToggleHyperlane}
            onMoveItem={handleMoveItem}
            onDeleteItem={handleDeleteItem}
            onAddSystem={handleAddSystem}
            onAddMarker={handleAddMarker}
            onMeasure={handleMeasure}
            showSurroundings={surroundings}
          >
            {formationFrameIndex === null && !story && (
              <FocusBar galaxy={galaxy} focus={focus} surroundings={surroundings} onFocus={focusRegion} onSurroundings={setSurroundings} />
            )}
          </GalaxyCanvas>
          {tool === 'measure' && (
            <RoutePanel
              galaxy={galaxy}
              fromId={trip.from}
              toId={trip.to}
              route={route}
              avoidDanger={avoidDanger}
              onAvoidDanger={setAvoidDanger}
              onSettings={(travel) => edit('Change travel speed', (g) => ({ ...g, travel }), 'travel', true)}
              onClear={() => {
                if (trip.from) setTrip({ from: null, to: null });
                else setTool('select');
              }}
            />
          )}

          {story && (
            <StoryPlayer
              story={story}
              held={searching || codexAt !== null || openSystemId !== null || openCoreId !== null || showMaps || showTables || bookOf !== null || work !== null}
              onBeat={showBeat}
              onReadMore={(b) => setCodexAt(codexKeyOf(b, story))}
              onClose={closeStory}
            />
          )}

          {/* Mobile Quick Selection Pill */}
          {selectionSummary && !story && mobileSheet === 'map' && !showChronicle && !showNations && (
            <div className="mobile-selection-pill">
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: 10, color: 'var(--accent)', textTransform: 'uppercase' }}>
                  {selectionSummary.badge}
                </span>
                <strong
                  style={{
                    fontSize: 12,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {selectionSummary.label}
                </strong>
              </div>
              {selectionSummary.systemId && (
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => setOpenSystemId(selectionSummary.systemId)}
                >
                  <Orbit size={12} /> Orbit
                </button>
              )}
              {selectionSummary.coreId && (
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => setOpenCoreId(selectionSummary.coreId)}
                >
                  <Orbit size={12} /> Inspect Core
                </button>
              )}
              {isRegion(selection) && selection.id !== focus?.id && (
                <button className="btn btn-sm btn-primary" onClick={() => focusRegion(selection)}>
                  Focus
                </button>
              )}
              <button
                className="btn btn-sm"
                onClick={() => setMobileSheet('inspector')}
              >
                Inspect
              </button>
            </div>
          )}

          {/* Nations Drawer */}
          {showNations && (
            <NationsDrawer
              galaxy={galaxy}
              region={view.focus}
              displayYear={displayYear}
              selectedId={nationAt}
              onNation={setNationAt}
              onSelect={(target) => {
                setShowNations(false);
                handleSelectAndFocus(target);
              }}
              onOpenSystem={setOpenSystemId}
              onJumpToEvent={(ev) => {
                setShowNations(false);
                handleJumpToEvent(ev);
              }}
              onRenameEmpire={(id, name) => handleRenameEntity({ type: 'empire', id }, name)}
              onChangeEmpireColor={handleChangeEmpireColor}
              onRerollEmblem={handleRerollEmpireEmblem}
              edit={edit}
              onPlayStory={playStory}
              onBook={setBookOf}
              onRead={setCodexAt}
              onClose={() => setShowNations(false)}
            />
          )}

          {/* Chronicle Drawer */}
          {showChronicle && (
            <ChronicleDrawer
              galaxy={view}
              displayYear={displayYear}
              onJumpToEvent={(ev) => {
                handleJumpToEvent(ev);
                setShowChronicle(false);
              }}
              onPlayStory={() => playStory(null)}
              onOpenCodex={() => setCodexAt('')}
              onClose={() => setShowChronicle(false)}
            />
          )}

          {/* Bottom History Timeline Scrubber & Continue Simulation Controls */}
          <div className="hud-bottom-bar">
            <div className="timeline-bar">
              <button
                className="btn btn-sm btn-icon"
                aria-label={isPlayingHistory ? 'Pause history' : 'Play history'}
                title={isPlayingHistory ? 'Pause history' : 'Play history'}
                onClick={() => {
                  setIsLiveSimulating(false);
                  if (displayYear >= galaxy.currentYear) {
                    setDisplayYear(0);
                  }
                  setIsPlayingHistory((p) => !p);
                }}
              >
                {isPlayingHistory ? <Pause size={13} /> : <Play size={13} />}
              </button>

              <button
                className="btn btn-sm btn-icon"
                aria-label="Go to Year 0"
                title="Jump to Year 0 (first FTL)"
                onClick={() => {
                  setIsPlayingHistory(false);
                  setIsLiveSimulating(false);
                  setDisplayYear(0);
                }}
              >
                <RotateCcw size={12} />
              </button>

              <span className="year-readout">Yr {displayYear}</span>

              <input
                type="range"
                className="range-slider"
                min={0}
                max={galaxy.currentYear}
                step={25}
                aria-label="Year"
                value={displayYear}
                onChange={(e) => {
                  setIsPlayingHistory(false);
                  setIsLiveSimulating(false);
                  setDisplayYear(Number(e.target.value));
                }}
              />

              <div className="timeline-stats">
                {count(Object.values(activeSnapshot?.empireStatus ?? {}).filter((s) => s !== 'Extinct').length, 'nation')} · {activeSnapshot?.colonizedSystemsCount ?? 0} of{' '}
                {view.systems.length} systems
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  className="btn btn-sm"
                  aria-label="Change history"
                  title={`Trigger an alternate-history event in Year ${displayYear}`}
                  onClick={() => {
                    if (isPlayerView) return setNotice('Exit Player View to make changes.');
                    setIsPlayingHistory(false);
                    setIsLiveSimulating(false);
                    setChanging(true);
                  }}
                >
                  <GitBranch size={12} />
                  <span className="hide-mobile">Change</span>
                </button>
                {galaxy.branch && (
                  <button className="btn btn-sm hide-mobile" title="Compare with original timeline" onClick={() => setComparing(true)}>
                    Compare
                  </button>
                )}
                <button
                  className="btn btn-sm"
                  title="Simulate 100 more years"
                  onClick={() => handleContinueSimulation(100)}
                >
                  +100y
                </button>
                <button
                  className="btn btn-sm hide-mobile"
                  title="Simulate 500 more years"
                  onClick={() => handleContinueSimulation(500)}
                >
                  +500y
                </button>
                <button
                  className={`btn btn-sm ${isLiveSimulating ? 'btn-active' : 'btn-primary'}`}
                  aria-label={isLiveSimulating ? 'Stop simulation' : 'Run simulation'}
                  title={isLiveSimulating ? 'Stop continuous simulation' : 'Simulate continuously until stopped'}
                  onClick={() => {
                    setIsPlayingHistory(false);
                    setFormationFrameIndex(null);
                    setIsLiveSimulating((v) => !v);
                  }}
                >
                  {isLiveSimulating ? <Pause size={12} /> : <FastForward size={12} />}
                  <span className="hide-xs">{isLiveSimulating ? 'Stop' : 'Run'}</span>
                </button>
              </div>
            </div>
          </div>
        </main>

        <div
          className={`drawer-slot drawer-right ${
            mobileSheet === 'inspector' ? 'mobile-open' : ''
          }`}
        >
          <div className="mobile-sheet-bar">
            <strong>Inspector</strong>
            <button
              className="btn btn-sm btn-icon"
              onClick={() => setMobileSheet('map')}
              aria-label="Close Inspector"
            >
              <X size={14} />
            </button>
          </div>
          <RightInspector
            key={selection ? `${selection.type}:${selection.id}` : 'overview'}
            onFocusRegion={focusRegion}
            galaxy={galaxy}
            selection={selection}
            onSelect={handleSelectAndFocus}
            onOpenSystem={(sid) => {
              setMobileSheet('map');
              setOpenSystemId(sid);
            }}
            onReadCodex={setCodexAt}
            onOpenNation={openNation}
            onOpenCoreModal={(cid) => {
              setMobileSheet('map');
              setOpenCoreId(cid);
            }}
            onRenameGalaxy={handleRenameGalaxy}
            onRenameCoreGalaxy={handleRenameCoreGalaxy}
            onRenameEntity={handleRenameEntity}
            onUpdateLore={handleUpdateLore}
            onChangeSystemEmpire={(id, empireId) => handlePaintSystems([id], empireId)}
            edit={edit}
            onPrint={setSheetId}
            onGameMaster={openGM}
            onAddMarker={(s) => handleAddMarker({ x: s.x, y: s.y }, s.id)}
            onDeleteItem={handleDeleteItem}
            onDeleteNation={(id) => {
              setReplayYear(null);
              if (paintEmpireId === id) setPaintEmpireId(null);
              edit('Delete nation', (g) => deleteNation(g, id));
            }}
            onPaintFor={(id) => {
              setPaintEmpireId(id);
              setTool('paint-empire');
              setMobileSheet('map');
            }}
            onChangeEmpireColor={handleChangeEmpireColor}
            onRerollEmblem={handleRerollEmpireEmblem}
          />
        </div>

      </div>

      {/* Mobile Bottom Navigation Dock */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <button
          className={`mobile-nav-btn ${
            mobileSheet === 'map' && !showChronicle && !showNations ? 'active' : ''
          }`}
          onClick={() => {
            setMobileSheet('map');
            setShowChronicle(false);
            setShowNations(false);
          }}
        >
          <Compass size={16} />
          <span>Map</span>
        </button>
        <button
          className={`mobile-nav-btn ${mobileSheet === 'controls' ? 'active' : ''}`}
          onClick={() => {
            setShowChronicle(false);
            setShowNations(false);
            setMobileSheet((prev) => (prev === 'controls' ? 'map' : 'controls'));
          }}
        >
          <Sliders size={16} />
          <span>Controls</span>
        </button>
        <button
          className={`mobile-nav-btn ${showNations ? 'active' : ''}`}
          onClick={() => {
            setMobileSheet('map');
            setShowChronicle(false);
            toggleNations();
          }}
        >
          <Flag size={16} />
          <span>Nations</span>
        </button>
        <button
          className={`mobile-nav-btn ${mobileSheet === 'inspector' ? 'active' : ''}`}
          onClick={() => {
            setShowChronicle(false);
            setShowNations(false);
            setMobileSheet((prev) => (prev === 'inspector' ? 'map' : 'inspector'));
          }}
        >
          <Info size={16} />
          <span>Inspect</span>
          {selection && <span className="mobile-nav-dot" />}
        </button>
        <button
          className={`mobile-nav-btn ${showChronicle ? 'active' : ''}`}
          onClick={() => {
            setMobileSheet('map');
            setShowNations(false);
            setShowChronicle((v) => !v);
          }}
        >
          <BookOpen size={16} />
          <span>History</span>
        </button>
        <button
          className={`mobile-nav-btn ${showMaps ? 'active' : ''}`}
          onClick={() => setShowMaps(true)}
        >
          <FolderOpen size={16} />
          <span>Maps</span>
        </button>
      </nav>

      {codexAt !== null && (
        <CodexWindow
          key={codexAt}
          galaxy={galaxy}
          start={codexAt || null}
          onShowSystem={(id) => {
            setCodexAt(null);
            setShowNations(false);
            setShowChronicle(false);
            closeStory();
            handleSelectAndFocus({ type: 'system', id });
          }}
          onShowEvent={(ev) => {
            setCodexAt(null);
            setShowNations(false);
            setShowChronicle(false);
            closeStory();
            handleJumpToEvent(ev);
          }}
          onPlayStory={playStory}
          onClose={() => setCodexAt(null)}
        />
      )}

      {searching && (
        <SearchDialog
          galaxy={galaxy}
          onOpen={(f) => {
            setSearching(false);
            if (f.event) leaveFor(() => handleJumpToEvent(f.event!));
            else if (f.page) setCodexAt(f.page);
            else if (f.place) leaveFor(() => handleSelectAndFocus(f.place!));
          }}
          onShow={(f) => leaveFor(() => handleSelectAndFocus(f.place!))}
          onYear={(y) => leaveFor(() => { setIsPlayingHistory(false); setDisplayYear(y); })}
          onClose={() => setSearching(false)}
        />
      )}

      {work && (
        <div className="busy-veil">
          <ProgressCard work={work} onCancel={cancelSim} />
        </div>
      )}

      {notice && (
        <div className="app-notice" role="status">
          <span>{notice}</span>
          <button className="btn btn-sm btn-icon" aria-label="Dismiss" onClick={() => setNotice(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      {showMaps && (
        <MapsDialog
          galaxy={full}
          regionName={view.focus?.name}
          isPlayerView={isPlayerView}
          onPlayerView={() => {
            togglePlayerView();
            setShowMaps(false);
          }}
          onTables={() => {
            setShowMaps(false);
            setShowTables(true);
          }}
          onTour={() => {
            setShowMaps(false);
            setMobileSheet('map');
            setTouring(true);
          }}
          onGameMaster={() => {
            setShowMaps(false);
            openGM('adventures');
          }}
          onExportPlayerCopy={() => exportGalaxyJSON(playerView(full))}
          saveStatus={saveStatus}
          workingId={workingId}
          onOpen={(g, label) => {
            openGalaxy(label, g);
            setShowMaps(false);
          }}
          onCompare={() => {
            setShowMaps(false);
            setComparing(true);
          }}
          onOpenFile={() => fileInputRef.current?.click()}
          onBook={() => {
            setShowMaps(false);
            setBookOf('');
          }}
          onExportPNG={() => {
            const url = canvasRef.current?.exportPNG();
            const slug = view.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            if (url) downloadDataUrl(url, `${slug}-yr${displayYear}.png`);
          }}
          onExportSVG={() => exportGalaxySVG(view, layers, displayYear, mapMode)}
          onExportJSON={() => exportGalaxyJSON(full)}
          onClose={() => setShowMaps(false)}
        />
      )}

      {bookOf !== null && <BookDialog galaxy={view} start={bookOf || null} isPlayerView={isPlayerView} onClose={() => setBookOf(null)} />}
      {showTables && (
        <TablesDialog
          galaxy={view}
          onSelect={(target) => {
            setShowTables(false);
            handleSelectAndFocus(target);
          }}
          onClose={() => setShowTables(false)}
        />
      )}

      {touring && <Tour onClose={() => setTouring(false)} />}
      {gm && (
        <GameMasterDialog
          galaxy={full}
          start={gm}
          edit={edit}
          onGoTo={(id) => {
            setGm(null);
            setMobileSheet('map');
            handleSelectAndFocus({ type: 'system', id });
          }}
          onPlayerView={() => {
            setGm(null);
            togglePlayerView();
          }}
          onClose={() => setGm(null)}
        />
      )}
      {changing && (
        <ChangeHistoryDialog
          galaxy={full}
          year={displayYear}
          nationId={picked?.type === 'empire' ? picked.id : null}
          onChange={changeHistory}
          onClose={() => setChanging(false)}
        />
      )}
      {comparing && (
        <CompareDialog
          galaxy={full}
          original={original && original.id === full.branch?.mapId ? original.galaxy : null}
          onOpen={(g, label) => {
            setComparing(false);
            openGalaxy(label, g);
          }}
          onClose={() => setComparing(false)}
        />
      )}

      {sheetId && <SystemSheet galaxy={galaxy} systemId={sheetId} onClose={() => setSheetId(null)} />}

      {/* System Orbital Drill-Down Modal */}
      {openSystemId && (
        <SystemModal
          galaxy={galaxy}
          systemId={openSystemId}
          showNationHalos={layers.starNationHalos}
          onClose={() => setOpenSystemId(null)}
          edit={edit}
          onPrint={() => {
            setSheetId(openSystemId);
            setOpenSystemId(null);
          }}
          onRenamePlanet={handleRenamePlanet}
          onUpdatePlanetNotes={handleUpdatePlanetNotes}
          onChangePlanetEmpire={handleChangePlanetEmpire}
          onChangeStationEmpire={handleChangeStationEmpire}
          onAddStation={handleAddStation}
          onBuildHarvester={handleBuildHarvester}
        />
      )}

      {/* Galactic Core & Supermassive Black Hole Inspection Modal */}
      {openCoreId && (
        <GalaxyCoreModal
          galaxy={galaxy}
          coreId={openCoreId}
          onSelectCore={(cid) => {
            setOpenCoreId(cid);
            setSelection({ type: 'core', id: cid });
          }}
          onClose={() => setOpenCoreId(null)}
          onRenameGalaxy={handleRenameGalaxy}
          onRenameCore={(cid, name) => handleRenameEntity({ type: 'core', id: cid }, name)}
          onRenameCoreGalaxy={handleRenameCoreGalaxy}
          onUpdateCoreLore={(cid, lore) => handleUpdateLore({ type: 'core', id: cid }, lore)}
        />
      )}
    </div>
  );
}
