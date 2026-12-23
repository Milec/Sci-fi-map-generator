import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Download,
  FastForward,
  FileCode2,
  Flag,
  Image as ImageIcon,
  Info,
  Maximize2,
  Orbit,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { ChronicleDrawer } from './components/ChronicleDrawer';
import { GalaxyCoreModal } from './components/GalaxyCoreModal';
import { LeftSidebar } from './components/LeftSidebar';
import { NationsDrawer } from './components/NationsDrawer';
import { RightInspector } from './components/RightInspector';
import { SystemModal } from './components/SystemModal';
import {
  downloadDataUrl,
  exportGalaxyJSON,
  exportGalaxySVG,
  parseGalaxyJSON,
} from './export/exporters';
import { generateNationEmblem } from './render/emblem';
import { GalaxyCanvas, type GalaxyCanvasHandle } from './render/GalaxyCanvas';
import { recomputeLiveEconomy } from './sim/economy';
import { generateGalaxy, getSnapshotForYear } from './sim/generator';
import { advanceHistory } from './sim/history';
import { computePrimarySystemOwner } from './sim/ownership';
import { generateRandomSeed } from './sim/prng';
import {
  DEFAULT_GALAXY_CONFIG,
  DEFAULT_LAYERS,
  MAP_MODE_LAYERS,
  type EditorTool,
  type GalaxyConfig,
  type GalaxyData,
  type HistoryEvent,
  type LayerVisibility,
  type MapMode,
  type SelectionTarget,
} from './types/galaxy';

export function App() {
  const [config, setConfig] = useState<GalaxyConfig>(DEFAULT_GALAXY_CONFIG);
  const [galaxy, setGalaxy] = useState<GalaxyData>(() => generateGalaxy(DEFAULT_GALAXY_CONFIG));
  const [layers, setLayers] = useState<LayerVisibility>(DEFAULT_LAYERS);
  const [mapMode, setMapMode] = useState<MapMode | 'custom'>('political');
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [tool, setTool] = useState<EditorTool>('select');
  const [paintEmpireId, setPaintEmpireId] = useState<string | null>(null);
  const [openSystemId, setOpenSystemId] = useState<string | null>(null);
  const [openCoreId, setOpenCoreId] = useState<string | null>(null);

  // Timeline playback & live continue-simulation state
  const [displayYear, setDisplayYear] = useState<number>(galaxy.currentYear);
  const [isPlayingHistory, setIsPlayingHistory] = useState(false);
  const [isLiveSimulating, setIsLiveSimulating] = useState(false);
  const [showChronicle, setShowChronicle] = useState(false);
  const [showNations, setShowNations] = useState(false);

  // Gravity formation replay state
  const [formationFrameIndex, setFormationFrameIndex] = useState<number | null>(null);

  // Mobile sheet state ('map' | 'controls' | 'inspector' | 'export')
  const [mobileSheet, setMobileSheet] = useState<'map' | 'controls' | 'inspector' | 'export'>('map');

  const canvasRef = useRef<GalaxyCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleGenerate = (nextConfig: GalaxyConfig) => {
    const nextGalaxy = generateGalaxy(nextConfig);
    setGalaxy(nextGalaxy);
    setDisplayYear(nextGalaxy.currentYear);
    setIsPlayingHistory(false);
    setIsLiveSimulating(false);
    setFormationFrameIndex(null);
    setSelection(null);
    setOpenSystemId(null);
    setOpenCoreId(null);
    setPaintEmpireId(nextGalaxy.empires[0]?.id ?? null);
  };

  const handleContinueSimulation = (years: number) => {
    setIsPlayingHistory(false);
    setFormationFrameIndex(null);
    setGalaxy((prev) => {
      const next = advanceHistory(prev, years);
      setDisplayYear(next.currentYear);
      return next;
    });
  };

  // Live continuous forward simulation loop (+25 years per tick)
  useEffect(() => {
    if (!isLiveSimulating) return;
    const timer = window.setInterval(() => {
      setGalaxy((prev) => {
        const next = advanceHistory(prev, 25);
        setDisplayYear(next.currentYear);
        return next;
      });
    }, 600);
    return () => window.clearInterval(timer);
  }, [isLiveSimulating]);

  // History timeline playback loop
  useEffect(() => {
    if (!isPlayingHistory) return;
    const timer = window.setInterval(() => {
      setDisplayYear((prev) => {
        if (prev >= galaxy.currentYear) {
          setIsPlayingHistory(false);
          return galaxy.currentYear;
        }
        return Math.min(galaxy.currentYear, prev + 25);
      });
    }, 180);
    return () => window.clearInterval(timer);
  }, [isPlayingHistory, galaxy.currentYear]);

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
    () => getSnapshotForYear(galaxy, displayYear),
    [galaxy, displayYear]
  );

  const selectionSummary = useMemo(() => {
    if (!selection) return null;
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
    if (selection.type === 'tradeFleet') {
      const tf = (galaxy.tradeFleets ?? []).find((x) => x.id === selection.id);
      return tf
        ? { label: tf.name, badge: 'Trade Convoy', systemId: tf.path[0] ?? null, coreId: null }
        : null;
    }
    if (selection.type === 'quadrant') {
      const q = galaxy.quadrants.find((x) => x.id === selection.id);
      return q ? { label: q.name, badge: 'Quadrant', systemId: null, coreId: null } : null;
    }
    if (selection.type === 'superSector') {
      const ss = galaxy.superSectors.find((x) => x.id === selection.id);
      return ss ? { label: ss.name, badge: 'Super Sector', systemId: null, coreId: null } : null;
    }
    if (selection.type === 'sector') {
      const sec = galaxy.sectors.find((x) => x.id === selection.id);
      return sec ? { label: sec.name, badge: 'Sector', systemId: null, coreId: null } : null;
    }
    if (selection.type === 'subSector') {
      const sub = galaxy.subSectors.find((x) => x.id === selection.id);
      return sub ? { label: sub.name, badge: 'Sub-Sector', systemId: null, coreId: null } : null;
    }
    return null;
  }, [galaxy, selection]);

  const handleToggleLayer = (key: keyof LayerVisibility) => {
    setMapMode('custom');
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectMapMode = (mode: MapMode) => {
    setMapMode(mode);
    setLayers({ ...MAP_MODE_LAYERS[mode] });
  };

  const handleSelectAndFocus = (target: SelectionTarget) => {
    setSelection(target);
    setMobileSheet('map');
    if (!target) return;
    if (target.type === 'core') {
      const c = (galaxy.cores ?? []).find((x) => x.id === target.id);
      if (c) canvasRef.current?.focusPoint(c.x, c.y, 0.68);
    } else if (target.type === 'system') {
      const s = galaxy.systems.find((x) => x.id === target.id);
      if (s) canvasRef.current?.focusPoint(s.x, s.y, 1.35);
    } else if (target.type === 'subSector') {
      const sub = galaxy.subSectors.find((x) => x.id === target.id);
      if (sub) canvasRef.current?.focusPoint(sub.centroid.x, sub.centroid.y, 1.05);
    } else if (target.type === 'sector') {
      const sec = galaxy.sectors.find((x) => x.id === target.id);
      if (sec) canvasRef.current?.focusPoint(sec.centroid.x, sec.centroid.y, 0.72);
    } else if (target.type === 'superSector') {
      const ss = galaxy.superSectors.find((x) => x.id === target.id);
      if (ss) canvasRef.current?.focusPoint(ss.centroid.x, ss.centroid.y, 0.48);
    } else if (target.type === 'quadrant') {
      const q = galaxy.quadrants.find((x) => x.id === target.id);
      if (q) canvasRef.current?.focusPoint(q.centroid.x, q.centroid.y, 0.34);
    } else if (target.type === 'empire') {
      const emp = galaxy.empires.find((x) => x.id === target.id);
      const cap = emp ? galaxy.systems.find((s) => s.id === emp.capitalSystemId) : null;
      if (cap) canvasRef.current?.focusPoint(cap.x, cap.y, 0.65);
    } else if (target.type === 'federation') {
      const fed = (galaxy.federations ?? []).find((x) => x.id === target.id);
      const leader = fed ? galaxy.empires.find((e) => e.id === fed.leaderEmpireId) : null;
      const cap = leader ? galaxy.systems.find((s) => s.id === leader.capitalSystemId) : null;
      if (cap) canvasRef.current?.focusPoint(cap.x, cap.y, 0.45);
    } else if (target.type === 'fleet') {
      const fl = (galaxy.fleets ?? []).find((x) => x.id === target.id);
      const sys = fl ? galaxy.systems.find((s) => s.id === fl.systemId) : null;
      if (sys) canvasRef.current?.focusPoint(sys.x, sys.y, 0.95);
    } else if (target.type === 'tradeFleet') {
      const tf = (galaxy.tradeFleets ?? []).find((x) => x.id === target.id);
      const midId = tf ? tf.path[Math.floor(tf.path.length / 2)] ?? tf.path[0] : null;
      const sys = midId ? galaxy.systems.find((s) => s.id === midId) : null;
      if (sys) canvasRef.current?.focusPoint(sys.x, sys.y, 0.85);
    }
  };

  // === EDITING MUTATIONS (reactively re-wire economy & hyperlane trade routes!) ===
  const handlePaintSystem = (systemId: string, empireId: string | null) => {
    setDisplayYear(galaxy.currentYear);
    setGalaxy((prev) =>
      recomputeLiveEconomy({
        ...prev,
        systems: prev.systems.map((s) =>
          s.id === systemId
            ? {
                ...s,
                empireId,
                stations: s.stations.map((st) => ({ ...st, empireId })),
                planets: s.planets.map((p) =>
                  p.colonyEmpireId ||
                  (empireId &&
                    p.habitability >= 45 &&
                    p.populationBillions === 0 &&
                    p.orbitIndex === s.planets.find((hp) => hp.habitability >= 45)?.orbitIndex)
                    ? {
                        ...p,
                        colonyEmpireId: empireId,
                        populationBillions: empireId
                          ? Math.max(0.5, p.populationBillions)
                          : p.populationBillions,
                      }
                    : p
                ),
              }
            : s
        ),
      })
    );
  };

  const handleChangePlanetEmpire = (
    systemId: string,
    planetId: string,
    empireId: string | null
  ) => {
    setDisplayYear(galaxy.currentYear);
    setGalaxy((prev) =>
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
    setDisplayYear(galaxy.currentYear);
    setGalaxy((prev) =>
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
    setDisplayYear(galaxy.currentYear);
    setGalaxy((prev) =>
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
    setDisplayYear(galaxy.currentYear);
    setGalaxy((prev) =>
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
    setGalaxy((prev) => ({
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
    setGalaxy((prev) => {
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
    const id = `emp-custom-${Date.now()}`;
    const palette = ['#38bdf8', '#f43f5e', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];
    const color = palette[galaxy.empires.length % palette.length];
    const cap = galaxy.systems.find((s) => !s.empireId) ?? galaxy.systems[0];
    const baseEmp = {
      id,
      name: `New Star Republic ${galaxy.empires.length + 1}`,
      color,
      speciesId: galaxy.species[0]?.id ?? 'custom',
      capitalSystemId: cap?.id ?? '',
      government: 'Constitutional Republic',
      authority: 'Democratic' as const,
      governmentSubType: 'Constitutional Republic' as const,
      ethics: ['Materialist', 'Egalitarian'] as GalaxyData['empires'][number]['ethics'],
      foundedYear: galaxy.currentYear,
      collapsedYear: null,
      status: 'Active' as const,
      doctrine: 'Regional Power' as const,
      ambition: 1.1,
      techLevel: 5,
      fleetPower: 500,
      allies: [],
      rivals: [],
      relations: {},
      overlordId: null,
      vassalIds: [],
      subjectType: null,
      federationId: null,
      lore: 'Created in the Map Editor.',
    };
    const newEmp = {
      ...baseEmp,
      emblem: generateNationEmblem(baseEmp, galaxy.species[0] ?? null, 0),
    };
    setGalaxy((prev) => ({
      ...prev,
      empires: [...prev.empires, newEmp],
    }));
    setPaintEmpireId(id);
    setTool('paint-empire');
    setSelection({ type: 'empire', id });
  };

  const handleRenameEntity = (target: NonNullable<SelectionTarget>, newName: string) => {
    setGalaxy((prev) => {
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
    });
  };

  const handleRenameGalaxy = (newName: string) => {
    setGalaxy((prev) => ({
      ...prev,
      name: newName,
      cores: (prev.cores ?? []).map((c) => (c.isPrimary ? { ...c, galaxyName: newName } : c)),
    }));
  };

  const handleRenameCoreGalaxy = (coreId: string, newGalaxyName: string) => {
    setGalaxy((prev) => {
      const targetCore = (prev.cores ?? []).find((c) => c.id === coreId);
      return {
        ...prev,
        name: targetCore?.isPrimary ? newGalaxyName : prev.name,
        cores: (prev.cores ?? []).map((c) =>
          c.id === coreId ? { ...c, galaxyName: newGalaxyName } : c
        ),
      };
    });
  };

  const handleUpdateLore = (target: NonNullable<SelectionTarget>, lore: string) => {
    setGalaxy((prev) => {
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
    });
  };

  const handleChangeEmpireColor = (empireId: string, color: string) => {
    setGalaxy((prev) => ({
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
    }));
  };

  const handleRenamePlanet = (systemId: string, planetId: string, name: string) => {
    setGalaxy((prev) => ({
      ...prev,
      systems: prev.systems.map((s) =>
        s.id !== systemId
          ? s
          : { ...s, planets: s.planets.map((p) => (p.id === planetId ? { ...p, name } : p)) }
      ),
    }));
  };

  const handleUpdatePlanetNotes = (systemId: string, planetId: string, notes: string) => {
    setGalaxy((prev) => ({
      ...prev,
      systems: prev.systems.map((s) =>
        s.id !== systemId
          ? s
          : { ...s, planets: s.planets.map((p) => (p.id === planetId ? { ...p, notes } : p)) }
      ),
    }));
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

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const loaded = parseGalaxyJSON(String(reader.result));
        setGalaxy(loaded);
        setConfig(loaded.config);
        setDisplayYear(loaded.currentYear);
        setSelection(null);
        setOpenSystemId(null);
        setOpenCoreId(null);
      } catch (err) {
        alert(`Could not load galaxy JSON: ${(err as Error).message}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="app-shell">
      {/* Top Navigation & Export Bar */}
      <header className="top-bar">
        <div className="brand">
          <Orbit size={18} color="#4cc9f0" />
          <span>AETHER</span>
          <span className="brand-badge">Sci-Fi Galaxy Generator</span>
        </div>

        <div className="top-group">
          <button
            className="btn btn-primary"
            onClick={() => {
              const next = { ...config, seed: generateRandomSeed() };
              setConfig(next);
              handleGenerate(next);
            }}
          >
            <RefreshCw size={13} /> <span className="hide-xs">New Galaxy</span>
          </button>

          <button
            className={`btn ${formationFrameIndex !== null ? 'btn-active' : ''}`}
            disabled={galaxy.formationFrames.length === 0}
            title="Watch the gravity vector simulation coalesce the galaxy"
            onClick={() => {
              if (formationFrameIndex !== null) {
                setFormationFrameIndex(null);
              } else {
                setIsPlayingHistory(false);
                setMobileSheet('map');
                setShowChronicle(false);
                setFormationFrameIndex(0);
              }
            }}
          >
            <Sparkles size={13} />
            <span className="hide-mobile">
              {formationFrameIndex !== null ? 'Stop Replay' : 'Replay Gravity Formation'}
            </span>
            <span className="show-mobile-inline">
              {formationFrameIndex !== null ? 'Stop' : 'Replay'}
            </span>
          </button>

          <button
            className="btn"
            onClick={() => canvasRef.current?.resetView()}
            title="Fit Galaxy to View"
          >
            <Maximize2 size={13} /> <span className="hide-xs">Fit</span>
          </button>
        </div>

        <div className="top-group desktop-only">
          <button
            className={`btn ${showNations ? 'btn-active' : ''}`}
            onClick={() => {
              setShowChronicle(false);
              setShowNations((v) => !v);
            }}
          >
            <Flag size={13} /> Nations ({galaxy.empires.length})
          </button>

          <button
            className={`btn ${showChronicle ? 'btn-active' : ''}`}
            onClick={() => {
              setShowNations(false);
              setShowChronicle((v) => !v);
            }}
          >
            <BookOpen size={13} /> Chronicle ({galaxy.events.length})
          </button>

          <button
            className="btn"
            title="Export PNG Snapshot"
            onClick={() => {
              const url = canvasRef.current?.exportPNG();
              if (url) {
                const slug = galaxy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                downloadDataUrl(url, `${slug}-yr${displayYear}.png`);
              }
            }}
          >
            <ImageIcon size={13} /> PNG
          </button>

          <button
            className="btn"
            title="Export Layered Vector SVG"
            onClick={() => exportGalaxySVG(galaxy, layers, displayYear)}
          >
            <FileCode2 size={13} /> SVG
          </button>

          <button
            className="btn"
            title="Save Galaxy JSON"
            onClick={() => exportGalaxyJSON(galaxy)}
          >
            <Download size={13} /> JSON
          </button>

          <button
            className="btn"
            title="Load Galaxy JSON"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={13} /> Load
          </button>
        </div>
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
            <strong>Controls & Atlas</strong>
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
            onSelectTool={(nextTool) => {
              setTool(nextTool);
              if (nextTool !== 'select') setMobileSheet('map');
            }}
            onSelectPaintEmpire={setPaintEmpireId}
            onCreateCustomEmpire={handleCreateCustomEmpire}
            onSelectAndFocus={handleSelectAndFocus}
          />
        </div>

        <div className="map-column">
          <GalaxyCanvas
            ref={canvasRef}
            galaxy={galaxy}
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
            onPaintSystem={handlePaintSystem}
            onToggleHyperlane={handleToggleHyperlane}
          />

          {/* Mobile Quick Selection Pill */}
          {selectionSummary && mobileSheet === 'map' && !showChronicle && !showNations && (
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
              displayYear={displayYear}
              initialEmpireId={selection?.type === 'empire' ? selection.id : null}
              onFocusSystem={(sid) => handleSelectAndFocus({ type: 'system', id: sid })}
              onOpenSystem={(sid) => setOpenSystemId(sid)}
              onJumpToEvent={handleJumpToEvent}
              onRenameEmpire={(empId, name) =>
                handleRenameEntity({ type: 'empire', id: empId }, name)
              }
              onChangeEmpireColor={handleChangeEmpireColor}
              onRerollEmblem={handleRerollEmpireEmblem}
              onClose={() => setShowNations(false)}
            />
          )}

          {/* Chronicle Drawer */}
          {showChronicle && (
            <ChronicleDrawer
              galaxy={galaxy}
              displayYear={displayYear}
              onJumpToEvent={(ev) => {
                handleJumpToEvent(ev);
                setShowChronicle(false);
              }}
              onClose={() => setShowChronicle(false)}
            />
          )}

          {/* Bottom History Timeline Scrubber & Continue Simulation Controls */}
          <div className="hud-bottom-bar">
            <div className="timeline-bar">
              <button
                className="btn btn-sm btn-icon"
                title={isPlayingHistory ? 'Pause History Replay' : 'Replay History'}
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
                title="Jump to Year 0 (First Starflight)"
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
                value={displayYear}
                onChange={(e) => {
                  setIsPlayingHistory(false);
                  setIsLiveSimulating(false);
                  setDisplayYear(Number(e.target.value));
                }}
              />

              <div className="timeline-stats">
                {activeSnapshot?.activeEmpiresCount ?? 0} Emp ·{' '}
                {activeSnapshot?.colonizedSystemsCount ?? 0}/{galaxy.systems.length}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  className="btn btn-sm"
                  title="Continue simulation +100 years"
                  onClick={() => handleContinueSimulation(100)}
                >
                  +100y
                </button>
                <button
                  className="btn btn-sm hide-mobile"
                  title="Continue simulation +500 years"
                  onClick={() => handleContinueSimulation(500)}
                >
                  +500y
                </button>
                <button
                  className={`btn btn-sm ${isLiveSimulating ? 'btn-active' : 'btn-primary'}`}
                  title={isLiveSimulating ? 'Pause Live Simulation' : 'Continuously simulate forward in real time'}
                  onClick={() => {
                    setIsPlayingHistory(false);
                    setFormationFrameIndex(null);
                    setIsLiveSimulating((v) => !v);
                  }}
                >
                  {isLiveSimulating ? <Pause size={12} /> : <FastForward size={12} />}
                  <span className="hide-xs">{isLiveSimulating ? 'Stop' : 'Sim'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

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
            galaxy={galaxy}
            selection={selection}
            onSelect={handleSelectAndFocus}
            onOpenSystem={(sid) => {
              setMobileSheet('map');
              setOpenSystemId(sid);
            }}
            onOpenCoreModal={(cid) => {
              setMobileSheet('map');
              setOpenCoreId(cid);
            }}
            onRenameGalaxy={handleRenameGalaxy}
            onRenameCoreGalaxy={handleRenameCoreGalaxy}
            onRenameEntity={handleRenameEntity}
            onUpdateLore={handleUpdateLore}
            onChangeSystemEmpire={handlePaintSystem}
            onChangeEmpireColor={handleChangeEmpireColor}
            onRerollEmblem={handleRerollEmpireEmblem}
          />
        </div>

        {/* Mobile Export / Import Sheet */}
        {mobileSheet === 'export' && (
          <div className="mobile-export-sheet">
            <div className="mobile-sheet-bar">
              <strong>Export & Save Galaxy</strong>
              <button
                className="btn btn-sm btn-icon"
                onClick={() => setMobileSheet('map')}
                aria-label="Close Export"
              >
                <X size={14} />
              </button>
            </div>
            <div className="mobile-export-grid">
              <button
                className="btn"
                onClick={() => {
                  const url = canvasRef.current?.exportPNG();
                  if (url) {
                    const slug = galaxy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                    downloadDataUrl(url, `${slug}-yr${displayYear}.png`);
                  }
                  setMobileSheet('map');
                }}
              >
                <ImageIcon size={15} /> Export PNG Image
              </button>
              <button
                className="btn"
                onClick={() => {
                  exportGalaxySVG(galaxy, layers, displayYear);
                  setMobileSheet('map');
                }}
              >
                <FileCode2 size={15} /> Export Vector SVG
              </button>
              <button
                className="btn"
                onClick={() => {
                  exportGalaxyJSON(galaxy);
                  setMobileSheet('map');
                }}
              >
                <Download size={15} /> Save Galaxy JSON
              </button>
              <button
                className="btn"
                onClick={() => {
                  fileInputRef.current?.click();
                  setMobileSheet('map');
                }}
              >
                <Upload size={15} /> Load Galaxy JSON
              </button>
            </div>
          </div>
        )}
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
            setShowNations((v) => !v);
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
          <span>Chronicle</span>
        </button>
        <button
          className={`mobile-nav-btn ${mobileSheet === 'export' ? 'active' : ''}`}
          onClick={() => {
            setShowChronicle(false);
            setShowNations(false);
            setMobileSheet((prev) => (prev === 'export' ? 'map' : 'export'));
          }}
        >
          <Download size={16} />
          <span>Export</span>
        </button>
      </nav>

      {/* System Orbital Drill-Down Modal */}
      {openSystemId && (
        <SystemModal
          galaxy={galaxy}
          systemId={openSystemId}
          showNationHalos={layers.starNationHalos}
          onClose={() => setOpenSystemId(null)}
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

export default App;
