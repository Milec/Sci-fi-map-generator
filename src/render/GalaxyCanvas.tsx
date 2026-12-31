import { armyRank, whereIs } from '../sim/armies';
import { TROOPS } from '../sim/troops';
import { formatPeople } from '../sim/util';
import { borderFrame, exitsOf, frameOf } from '../sim/focus';
import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Eye, Pause, Play, RotateCw, X } from 'lucide-react';
import { RESOURCE_META } from '../sim/economy';
import { buildTradeFleetsFromRoutes } from '../sim/fleets';
import { getSnapshotForYear } from '../sim/generator';
import { GALACTIC_CORE_CLEARANCE } from '../sim/gravity';
import { getSystemBorderShares, getSystemEmpires } from '../sim/ownership';
import { SPECTRAL_META } from '../sim/systems';
import { drawEmpireEmblemOnCanvas, resolveEmpireEmblem } from './emblem';
import { computeEmpireBorders, resolveSpaceClickTarget } from './empireBorders';
import { layoutLabels, type LabelInput } from './labelLayout';
import { tierIn } from '../sim/roads';
import { drawRegionBase, drawRegionTop } from './drawRegions';
import { BANDS, buildRegions, gridRef } from './regions';
import { galaxyInYear } from '../sim/administration';
import { buildLens, isLens, lensReadout, LENS_GROUPS, LENSES } from './lenses';
import { drawMarker, MARKER_ICONS } from './markers';
import { drawWildAreas, drawWildNames, wildAreas } from './drawWilds';
import { WILD_KINDS, wildSystems } from '../sim/wilds';
import type { Box } from './labelLayout';
import { DEEP_SPACE, drawTexture, fade, isLight, resolveStyle } from './mapStyle';
import type {
  EditorTool, Empire, GalacticCore, GalaxyData, LayerVisibility, MapMode, MilitaryFleet, SelectionTarget, StarSystem,
  TradeFleet, Vec2,
} from '../types/galaxy';

export interface GalaxyCanvasHandle {
  focusPoint: (x: number, y: number, targetZoom?: number) => void;
  /** Glides to a point, or back out to the whole galaxy; `lift` keeps it that many pixels above the middle */
  flyTo: (at: { x: number; y: number; zoom: number } | null, lift?: number) => void;
  resetView: () => void;
  zoomBy: (factor: number) => void;
  exportPNG: () => string | null;
}

interface GalaxyCanvasProps {
  galaxy: GalaxyData;
  displayYear: number;
  layers: LayerVisibility;
  mapMode: MapMode | 'custom';
  selection: SelectionTarget;
  tool: EditorTool;
  paintEmpireId: string | null;
  formationFrameIndex: number | null;
  /** The map mode, or the last one used if layers were customised since */
  onSelectMapMode: (mode: MapMode) => void;
  onSelect: (target: SelectionTarget) => void;
  onOpenSystem: (systemId: string) => void;
  onOpenCoreModal: (coreId: string) => void;
  /** Brush radius in map units; 0 paints one star at a time */
  brushSize: number;
  /** Stars along the route being measured */
  route: string[] | null;
  /** Called once per brush stroke, with every star it touched */
  onPaintSystems: (systemIds: string[], empireId: string | null) => void;
  onToggleHyperlane: (fromId: string, toId: string) => void;
  onMoveItem: (item: MapItem, to: Vec2) => void;
  onDeleteItem: (item: MapItem) => void;
  onAddSystem: (at: Vec2) => void;
  onAddMarker: (at: Vec2, systemId: string | null) => void;
  onMeasure: (systemId: string) => void;
  /** Draws faint stars around a focused region */
  showSurroundings: boolean;
  /** Extra controls under the map views */
  children?: React.ReactNode;
}

export type MapItem = { type: 'system' | 'marker'; id: string };

/** What the current brush stroke or drag looks like, drawn over the map until it is committed */
interface Gesture {
  brush?: { sx: number; sy: number };
  stroke?: string[];
  ghost?: { sx: number; sy: number; label: string };
}

interface HoverInfo {
  screenX: number;
  screenY: number;
  title: string;
  subtitle: string;
  extra?: string;
  detail?: string;
  hint?: string;
}

interface Camera3D {
  x: number;
  y: number;
  zoom: number;
  yaw: number; // rotation around galactic Z axis (radians)
  pitch: number; // tilt from top-down 0 (2D) to ~1.22 rad (~70° 3D)
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  scale: number;
  depth: number;
}

const FOCAL = 3100;
const DEFAULT_PITCH = 0.72; // ~41° dramatic 3D perspective
const DEFAULT_YAW = -0.35;
/** Below this normalized zoom the whole galaxy is in view, so only the main fleets and marks are drawn */
const OVERVIEW_ZOOM = 0.55;
const OVERVIEW_FLEETS_PER_EMPIRE = 2;

const TOOL_HINTS: Partial<Record<EditorTool, string>> = {
  'paint-empire': 'Territory brush: drag over stars to hand them over',
  move: 'Move: drag a star or a marker',
  'add-system': 'New star: choose where it should go',
  marker: 'Marker: choose a star or an empty spot',
  delete: 'Delete: choose a star or a marker',
  measure: 'Travel times: choose two stars',
};

/** Zoom that shows the full tilted disk, whose near edge reaches further down than its far edge does up. */
/** How long the view must rest before its still parts are kept as pictures */
const SETTLED_MS = 160;

const VIEWS: { id: MapMode; label: string; title: string }[] = [
  { id: 'political', label: 'Political', title: 'Nations and their borders' },
  { id: 'unions', label: 'Unions', title: 'Federations, overlords, and their subjects' },
  { id: 'divisions', label: 'Divisions', title: 'How each nation divides its territory' },
  { id: 'hierarchy', label: 'Hierarchy', title: 'Quadrants, sectors, and sub-sectors' },
  { id: 'regions', label: 'Regions', title: 'Regions and main trade routes, drawn like an atlas' },
  { id: 'space', label: 'Space', title: 'Stars, dust, and nebulae' },
];

function fitZoomFor(size: { width: number; height: number }, radius: number): number {
  return Math.max(0.11, Math.min(size.width * 0.43, size.height * 0.41) / radius);
}

function projectPoint3D(
  wx: number,
  wy: number,
  wz: number,
  cam: Camera3D,
  width: number,
  height: number
): ProjectedPoint {
  const dx = wx - cam.x;
  const dy = wy - cam.y;
  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);
  const rx = dx * cosY - dy * sinY;
  const ry = dx * sinY + dy * cosY;

  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);
  const ty = ry * cosP - wz * sinP;
  const tz = ry * sinP + wz * cosP;

  const persp = FOCAL / Math.max(260, FOCAL - tz);
  return {
    sx: width * 0.5 + rx * cam.zoom * persp,
    sy: height * 0.5 + ty * cam.zoom * persp,
    scale: cam.zoom * persp,
    depth: tz,
  };
}

function unprojectToGalacticPlane(
  sx: number,
  sy: number,
  cam: Camera3D,
  width: number,
  height: number
): Vec2 {
  const u = (sx - width * 0.5) / cam.zoom;
  const v = (sy - height * 0.5) / cam.zoom;
  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);
  const denom = Math.max(80, cosP * FOCAL + v * sinP);
  const ry = (v * FOCAL) / denom;
  const persp = FOCAL / Math.max(260, FOCAL - ry * sinP);
  const rx = u / persp;

  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);
  return {
    x: cam.x + rx * cosY + ry * sinY,
    y: cam.y - rx * sinY + ry * cosY,
  };
}

/**
 * Traces a smooth organic spline path in 3D screen space using midpoint quadratic curves.
 */
function traceSmoothProjectedPolygon(
  ctx: CanvasRenderingContext2D,
  poly: Vec2[],
  cam: Camera3D,
  width: number,
  height: number
) {
  if (poly.length < 3) return;
  const pts = poly.map((p) => projectPoint3D(p.x, p.y, 0, cam, width, height));
  const last = pts[pts.length - 1];
  const first = pts[0];
  ctx.beginPath();
  ctx.moveTo((last.sx + first.sx) * 0.5, (last.sy + first.sy) * 0.5);
  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(curr.sx, curr.sy, (curr.sx + next.sx) * 0.5, (curr.sy + next.sy) * 0.5);
  }
  ctx.closePath();
}

export const GalaxyCanvas = React.forwardRef<GalaxyCanvasHandle, GalaxyCanvasProps>(
  function GalaxyCanvas(
    {
      galaxy,
      displayYear,
      layers,
      mapMode,
      selection,
      tool,
      paintEmpireId,
      formationFrameIndex,
      onSelectMapMode,
      onSelect,
      onOpenSystem,
      onOpenCoreModal,
      brushSize,
      route,
      onPaintSystems,
      onToggleHyperlane,
      onMoveItem,
      onDeleteItem,
      onAddSystem,
      onAddMarker,
      onMeasure,
      showSurroundings,
      children,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);

    const [camera, setCamera] = useState<Camera3D>({
      x: 0,
      y: 0,
      zoom: 0.36,
      yaw: DEFAULT_YAW,
      pitch: DEFAULT_PITCH,
    });
    const cameraRef = useRef(camera);
    /** The camera move in progress, stopped when the map is dragged */
    /** The view that was drawn last, and when it began */
    const lastViewRef = useRef<{ camera: unknown; at: number }>({ camera: null, at: 0 });
    /** Layers of the map that stand still between frames */
    const stillRef = useRef<CanvasRenderingContext2D[] | null>(null);
    const flight = useRef(0);
    useEffect(() => () => cancelAnimationFrame(flight.current), []);
    cameraRef.current = camera;

    const dragRef = useRef<{
      active: boolean;
      mode: 'pan' | 'orbit';
      moved: boolean;
      startX: number;
      startY: number;
      camX: number;
      camY: number;
      startYaw: number;
      startPitch: number;
      startWorld: Vec2;
    }>({
      active: false,
      mode: 'pan',
      moved: false,
      startX: 0,
      startY: 0,
      camX: 0,
      camY: 0,
      startYaw: DEFAULT_YAW,
      startPitch: DEFAULT_PITCH,
      startWorld: { x: 0, y: 0 },
    });

    const touchRef = useRef<{
      mode: 'none' | 'pan' | 'pinch' | 'tool';
      moved: boolean;
      startX: number;
      startY: number;
      camX: number;
      camY: number;
      pinchStartDist: number;
      pinchStartZoom: number;
      pinchStartAngle: number;
      pinchStartYaw: number;
      pinchStartMidY: number;
      pinchStartPitch: number;
      pinchWorldX: number;
      pinchWorldY: number;
      lastTapTime: number;
      lastTapSystemId: string | null;
    }>({
      mode: 'none',
      moved: false,
      startX: 0,
      startY: 0,
      camX: 0,
      camY: 0,
      pinchStartDist: 1,
      pinchStartZoom: 0.36,
      pinchStartAngle: 0,
      pinchStartYaw: DEFAULT_YAW,
      pinchStartMidY: 0,
      pinchStartPitch: DEFAULT_PITCH,
      pinchWorldX: 0,
      pinchWorldY: 0,
      lastTapTime: 0,
      lastTapSystemId: null,
    });

    const [gesture, setGesture] = useState<Gesture>({});
    const strokeRef = useRef<Set<string> | null>(null);
    const moveRef = useRef<{ item: MapItem; label: string; start: Vec2; origin: Vec2 } | null>(null);
    const markerHitTargetsRef = useRef<{ id: string; sx: number; sy: number; r: number }[]>([]);
    const [laneStartId, setLaneStartId] = useState<string | null>(null);
    const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
    const [hoveredSystemId, setHoveredSystemId] = useState<string | null>(null);
    const [hoveredCoreId, setHoveredCoreId] = useState<string | null>(null);
    const [isFleetsPaused, setIsFleetsPaused] = useState(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    /** Only matters on phones, where the key would cover much of the map */
    const [showKey, setShowKey] = useState(false);
    const animElapsedRef = useRef(0);
    const [size, setSize] = useState({ width: 900, height: 640 });
    const [measured, setMeasured] = useState(false);
    const [orbitModeToggle, setOrbitModeToggle] = useState(false);

    // Memoize Stellaris-style continuous organic empire borders for current timeline year
    const wildEpoch = displayYear >= galaxy.currentYear ? null : getSnapshotForYear(galaxy, displayYear);
    const wildAt = useMemo(() => wildSystems(galaxy, wildEpoch), [galaxy, wildEpoch]);
    const empireBorders = useMemo(() => {
      const snap = getSnapshotForYear(galaxy, displayYear);
      const isLive = displayYear >= galaxy.currentYear;
      return computeEmpireBorders(
        galaxy.systems,
        (sys) => (isLive ? sys.empireId : snap?.systemOwners[sys.id] ?? null),
        (sys, ownerId) =>
          isLive ? sys.isCapital : snap?.empireCapitals[ownerId] === sys.id,
        (sys) => {
          if (isLive) return getSystemBorderShares(sys);
          const co = snap?.systemCoOwners?.[sys.id];
          if (co && co.length >= 2) {
            return co.map((id, i) => ({
              empireId: id,
              share: i === 0 ? 0.55 : 0.45 / (co.length - 1),
            }));
          }
          const single = snap?.systemOwners[sys.id];
          return single ? [{ empireId: single, share: 1 }] : [];
        },
        wildAt,
        borderFrame(galaxy)
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [galaxy.systems, galaxy.snapshots, galaxy.currentYear, displayYear, wildAt]);

    // Memoize Unions Map Mode bloc borders (Federations + Overlord/Vassal spheres + subdued independents)
    const unionData = useMemo(() => {
      const snap = getSnapshotForYear(galaxy, displayYear);
      const isLive = displayYear >= galaxy.currentYear;
      const empById = new Map(galaxy.empires.map((e) => [e.id, e]));
      const activeFeds = isLive ? galaxy.federations ?? [] : snap?.federations ?? [];
      const fedById = new Map(activeFeds.map((f) => [f.id, f]));

      const getEmpFed = (eid: string): string | null =>
        isLive ? empById.get(eid)?.federationId ?? null : snap?.empireFederations?.[eid] ?? null;
      const getEmpOverlord = (eid: string): string | null =>
        isLive ? empById.get(eid)?.overlordId ?? null : snap?.empireOverlords?.[eid] ?? null;

      // Count vassals per overlord so overlords with subjects form distinct Overlord Spheres
      const vassalCountByOverlord = new Map<string, number>();
      for (const e of galaxy.empires) {
        const ovId = getEmpOverlord(e.id);
        if (ovId) {
          vassalCountByOverlord.set(ovId, (vassalCountByOverlord.get(ovId) ?? 0) + 1);
        }
      }

      const resolveBlocKey = (eid: string): string => {
        const ovId = getEmpOverlord(eid);
        const topId = ovId ?? eid;
        const fedId = getEmpFed(topId) ?? getEmpFed(eid);
        if (fedId && fedById.has(fedId)) return `fed:${fedId}`;
        if (ovId) return `ov:${ovId}`;
        if ((vassalCountByOverlord.get(eid) ?? 0) > 0) return `ov:${eid}`;
        return `ind:${eid}`;
      };

      const metaMap = new Map<
        string,
        {
          kind: 'federation' | 'overlord' | 'independent';
          id: string;
          name: string;
          subtitle?: string;
          color: string;
          emblemEmpireId: string;
          isAligned: boolean;
        }
      >();

      for (const fed of activeFeds) {
        metaMap.set(`fed:${fed.id}`, {
          kind: 'federation',
          id: fed.id,
          name: fed.name,
          subtitle: `${fed.type} · ${fed.memberEmpireIds.length} Members`,
          color: fed.color,
          emblemEmpireId: fed.leaderEmpireId,
          isAligned: true,
        });
      }
      for (const e of galaxy.empires) {
        const vCount = vassalCountByOverlord.get(e.id) ?? 0;
        if (vCount > 0 && !getEmpFed(e.id)) {
          metaMap.set(`ov:${e.id}`, {
            kind: 'overlord',
            id: e.id,
            name: e.name,
            subtitle: `Overlord Sphere · ${vCount} ${vCount === 1 ? 'Vassal' : 'Vassals'}`,
            color: e.color,
            emblemEmpireId: e.id,
            isAligned: true,
          });
        }
        metaMap.set(`ind:${e.id}`, {
          kind: 'independent',
          id: e.id,
          name: e.name,
          subtitle: 'Independent',
          color: '#64748b',
          emblemEmpireId: e.id,
          isAligned: false,
        });
      }

      const borders = computeEmpireBorders(
        galaxy.systems,
        (sys) => {
          const owner = isLive ? sys.empireId : snap?.systemOwners[sys.id] ?? null;
          return owner ? resolveBlocKey(owner) : null;
        },
        (sys, blocKey) => {
          const meta = metaMap.get(blocKey);
          if (!meta) return false;
          const capId = isLive
            ? empById.get(meta.emblemEmpireId)?.capitalSystemId
            : snap?.empireCapitals[meta.emblemEmpireId];
          return capId === sys.id;
        },
        (sys) => {
          const rawShares = isLive
            ? getSystemBorderShares(sys)
            : (() => {
                const co = snap?.systemCoOwners?.[sys.id];
                if (co && co.length >= 2) {
                  return co.map((id, i) => ({
                    empireId: id,
                    share: i === 0 ? 0.55 : 0.45 / (co.length - 1),
                  }));
                }
                const single = snap?.systemOwners[sys.id];
                return single ? [{ empireId: single, share: 1 }] : [];
              })();
          // Merge co-owners that belong to the SAME union bloc into one share!
          const merged = new Map<string, number>();
          for (const sh of rawShares) {
            const bk = resolveBlocKey(sh.empireId);
            merged.set(bk, (merged.get(bk) ?? 0) + sh.share);
          }
          return Array.from(merged.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([empireId, share]) => ({ empireId, share }));
        },
        wildAt,
        borderFrame(galaxy)
      );

      return { borders, metaMap };
    }, [galaxy.systems, galaxy.empires, galaxy.federations, galaxy.snapshots, galaxy.currentYear, displayYear, wildAt]);

    const lens = isLens(mapMode) ? mapMode : null;
    const isAtlas = mapMode === 'regions' && formationFrameIndex === null;
    const epoch = getSnapshotForYear(galaxy, displayYear);
    const isLatest = displayYear >= galaxy.currentYear;
    const regionMap = useMemo(
      () => (isAtlas ? buildRegions(galaxy, isLatest ? galaxy.currentYear : epoch?.year ?? displayYear, epoch, empireBorders) : null),
      // Years between two snapshots look the same, so the map is only worked out once for each
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [isAtlas, galaxy, epoch, isLatest]
    );
    // The atlas is a flat, north-up page; other views get their tilt back afterwards
    const wasAtlas = useRef(false);
    useEffect(() => {
      if (isAtlas === wasAtlas.current) return;
      wasAtlas.current = isAtlas;
      setCamera((c) => ({ ...c, yaw: isAtlas ? 0 : DEFAULT_YAW, pitch: isAtlas ? 0 : DEFAULT_PITCH }));
    }, [isAtlas]);
    const style = useMemo(() => resolveStyle(galaxy.style), [galaxy.style]);
    const onLight = isLight(style);
    // Divisions follow the borders of the year on show; the other views only know the present
    const pastEpoch = lens === 'divisions' && !isLatest ? epoch : null;
    const lensGalaxy = useMemo(() => (pastEpoch ? galaxyInYear(galaxy, pastEpoch.year, pastEpoch) : galaxy), [galaxy, pastEpoch]);
    const lensMap = useMemo(() => (lens ? buildLens(lensGalaxy, lens, onLight) : null), [lensGalaxy, lens, onLight]);

    // Other data views colour every system, wild or not, so an outline there would only confuse
    const wildShown = layers.wilds && !isAtlas && formationFrameIndex === null && (!lens || lens === 'divisions' || lens === 'danger');
    const wildLand = useMemo(() => (wildShown ? wildAreas(galaxy, wildAt, wildEpoch) : []), [wildShown, galaxy, wildAt, wildEpoch]);

    // Listing every division of every nation would fill the screen, so only the selected nation's are shown
    const divided =
      lens === 'divisions' && selection
        ? galaxy.empires.find(
            (e) => e.id === (selection.type === 'empire' ? selection.id : selection.type === 'system' ? lensGalaxy.systems.find((s) => s.id === selection.id)?.empireId : null)
          )
        : undefined;
    const legendRows = (lensMap?.legend ?? []).filter(
      (l) => lens !== 'divisions' || (divided && (l.key === divided.id || l.key.startsWith(`${divided.id}/`)))
    );

    // Rich multi-layer parallax skybox (deep cosmic dust, tinted stars, beacon glints, distant galaxies)
    const skyboxRef = useRef<{
      stars: { x: number; y: number; r: number; a: number; tint: string; depth: number; glint: boolean }[];
      clouds: { x: number; y: number; rx: number; ry: number; rot: number; color: string; a: number; depth: number }[];
      distantGalaxies: { x: number; y: number; rx: number; ry: number; rot: number; tint: string; a: number }[];
      coreDust: { r: number; angle: number; z: number; size: number; alpha: number; warm: boolean }[];
    } | null>(null);
    if (!skyboxRef.current) {
      let s = 1337;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      const starTints = [
        '214, 228, 255',
        '235, 240, 255',
        '252, 244, 228',
        '248, 224, 205',
        '196, 218, 250',
        '232, 216, 252',
      ];
      const stars: {
        x: number;
        y: number;
        r: number;
        a: number;
        tint: string;
        depth: number;
        glint: boolean;
      }[] = [];
      for (let i = 0; i < 620; i++) {
        const layerRoll = rand();
        const depth = layerRoll < 0.55 ? 0.35 : layerRoll < 0.88 ? 0.72 : 1.15;
        const isBright = depth > 1.0 && rand() < 0.16;
        stars.push({
          x: rand(),
          y: rand(),
          r: isBright ? rand() * 1.15 + 1.1 : rand() * 1.15 * depth + 0.25,
          a: isBright ? rand() * 0.3 + 0.55 : rand() * 0.42 * depth + 0.1,
          tint: starTints[Math.floor(rand() * starTints.length)],
          depth,
          glint: isBright,
        });
      }

      const cloudColors = [
        '54, 78, 158',
        '76, 52, 138',
        '28, 86, 118',
        '112, 54, 96',
        '92, 74, 138',
        '118, 86, 62',
      ];
      const clouds: {
        x: number;
        y: number;
        rx: number;
        ry: number;
        rot: number;
        color: string;
        a: number;
        depth: number;
      }[] = [];
      for (let i = 0; i < 16; i++) {
        clouds.push({
          x: rand(),
          y: rand(),
          rx: 0.16 + rand() * 0.26,
          ry: 0.08 + rand() * 0.16,
          rot: rand() * Math.PI,
          color: cloudColors[i % cloudColors.length],
          a: 0.035 + rand() * 0.055,
          depth: 0.18 + rand() * 0.22,
        });
      }

      const distantGalaxies: {
        x: number;
        y: number;
        rx: number;
        ry: number;
        rot: number;
        tint: string;
        a: number;
      }[] = [];
      for (let i = 0; i < 7; i++) {
        distantGalaxies.push({
          x: rand(),
          y: rand(),
          rx: 5 + rand() * 9,
          ry: 1.8 + rand() * 3.5,
          rot: rand() * Math.PI,
          tint: i % 2 === 0 ? '210, 224, 255' : '248, 232, 208',
          a: 0.14 + rand() * 0.14,
        });
      }

      // Luminous core bulge star-dust specks concentrated inside & around the galactic core
      const coreDust: {
        r: number;
        angle: number;
        z: number;
        size: number;
        alpha: number;
        warm: boolean;
      }[] = [];
      for (let i = 0; i < 220; i++) {
        const u = Math.pow(rand(), 1.35);
        const r = 18 + u * (GALACTIC_CORE_CLEARANCE * 1.12);
        const angle = rand() * Math.PI * 2;
        const z = (rand() - 0.5) * 90 * Math.exp(-r / 150);
        coreDust.push({
          r,
          angle,
          z,
          size: 0.7 + rand() * 1.5,
          alpha: (1 - u * 0.78) * (0.25 + rand() * 0.42),
          warm: rand() < 0.72,
        });
      }

      skyboxRef.current = { stars, clouds, distantGalaxies, coreDust };
    }

    // Pre-baked 64x64 radial dust cloud sprites for silky 60 FPS galactic dust rendering
    const dustSpritesRef = useRef<HTMLCanvasElement[] | null>(null);
    if (!dustSpritesRef.current && typeof document !== 'undefined') {
      const palettes: [string, string, string][] = [
        ['rgba(255, 228, 178, 0.92)', 'rgba(242, 196, 146, 0.42)', 'rgba(242, 196, 146, 0)'], // 0: warm core/bar gold
        ['rgba(156, 202, 255, 0.88)', 'rgba(112, 162, 245, 0.36)', 'rgba(112, 162, 245, 0)'], // 1: luminous spiral sapphire
        ['rgba(138, 152, 240, 0.82)', 'rgba(92, 110, 212, 0.32)', 'rgba(92, 110, 212, 0)'], // 2: outer halo indigo
        ['rgba(244, 144, 206, 0.86)', 'rgba(196, 108, 224, 0.34)', 'rgba(196, 108, 224, 0)'], // 3: H-II star-forming rose
        ['rgba(4, 6, 16, 0.92)', 'rgba(6, 10, 24, 0.46)', 'rgba(6, 10, 24, 0)'], // 4: dark silhouette dust lane
      ];
      dustSpritesRef.current = palettes.map(([c0, c1, c2]) => {
        const sp = document.createElement('canvas');
        sp.width = 64;
        sp.height = 64;
        const sctx = sp.getContext('2d');
        if (sctx) {
          const g = sctx.createRadialGradient(32, 32, 1, 32, 32, 31);
          g.addColorStop(0, c0);
          g.addColorStop(0.45, c1);
          g.addColorStop(1, c2);
          sctx.fillStyle = g;
          sctx.fillRect(0, 0, 64, 64);
        }
        return sp;
      });
    }

    useImperativeHandle(ref, () => ({
      focusPoint(x: number, y: number, targetZoom?: number) {
        cancelAnimationFrame(flight.current);
        setCamera((prev) => ({
          ...prev,
          x,
          y,
          zoom: targetZoom ?? Math.max(prev.zoom, 0.95),
        }));
      },
      flyTo(at, lift = 0) {
        const frame = frameOf(galaxy);
        const fit = fitZoomFor(size, frame.r);
        const from = cameraRef.current;
        const to = { ...from, x: at?.x ?? frame.x, y: at?.y ?? frame.y, zoom: at?.zoom ?? fit * 0.85 };
        // Looking at a spot below the target puts the target itself above the middle
        const below = unprojectToGalacticPlane(size.width / 2, size.height / 2 + lift, to, size.width, size.height);
        [to.x, to.y] = [below.x, below.y];
        cancelAnimationFrame(flight.current);
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setCamera(to);
        const began = performance.now();
        const move = (now: number) => {
          const t = Math.min(1, Math.max(0, (now - began) / 1500));
          const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
          const mix = (a: number, b: number) => a + (b - a) * k;
          // Pulls back a little on the way, so that long trips do not blur past
          const zoom = Math.exp(mix(Math.log(from.zoom), Math.log(to.zoom))) * (1 - 0.25 * Math.sin(Math.PI * k));
          setCamera((prev) => ({ ...prev, x: mix(from.x, to.x), y: mix(from.y, to.y), zoom }));
          if (t < 1) flight.current = requestAnimationFrame(move);
        };
        flight.current = requestAnimationFrame(move);
      },
      resetView() {
        cancelAnimationFrame(flight.current);
        const frame = frameOf(galaxy);
        setCamera({
          x: frame.x,
          y: frame.y,
          zoom: fitZoomFor(size, frame.r),
          yaw: mapMode === 'regions' ? 0 : DEFAULT_YAW,
          pitch: mapMode === 'regions' ? 0 : DEFAULT_PITCH,
        });
      },
      zoomBy(factor: number) {
        setCamera((prev) => ({
          ...prev,
          zoom: Math.max(0.11, Math.min(8, prev.zoom * factor)),
        }));
      },
      exportPNG() {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        return canvas.toDataURL('image/png');
      },
    }));

    useEffect(() => {
      strokeRef.current = null;
      moveRef.current = null;
      setGesture({});
      setLaneStartId(null);
    }, [tool]);

    // Observe container resize
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            setSize({ width: Math.floor(width), height: Math.floor(height) });
            setMeasured(true);
          }
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    // Fit galaxy once the canvas has been measured, and again for each new galaxy
    useEffect(() => {
      if (measured) {
        const frame = frameOf(galaxy);
        cancelAnimationFrame(flight.current);
        setCamera((prev) => ({ ...prev, x: frame.x, y: frame.y, zoom: fitZoomFor(size, frame.r) }));
      }
      setLaneStartId(null);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [measured, galaxy.config.seed, galaxy.radius, galaxy.focus?.id]);

    /** Armies on worlds, the best known first. Only the present is on record */
    const groundArmies = useMemo(() => (displayYear >= galaxy.currentYear ? (galaxy.armies ?? []).filter((a) => a.planetId).sort(armyRank) : []), [galaxy, displayYear]);
    const activeFleets: MilitaryFleet[] = useMemo(() => {
      const isLive = displayYear >= galaxy.currentYear;
      if (isLive) return galaxy.fleets ?? [];
      const snap = getSnapshotForYear(galaxy, displayYear);
      return snap?.fleets ?? [];
    }, [galaxy, displayYear]);

    const activeTradeFleets: TradeFleet[] = useMemo(() => {
      const isLive = displayYear >= galaxy.currentYear;
      if (isLive) {
        if (galaxy.tradeFleets && galaxy.tradeFleets.length > 0) return galaxy.tradeFleets;
        return buildTradeFleetsFromRoutes(galaxy.tradeRoutes ?? [], galaxy.empires);
      }
      const snap = getSnapshotForYear(galaxy, displayYear);
      return buildTradeFleetsFromRoutes(snap?.tradeRoutes ?? [], galaxy.empires);
    }, [galaxy, displayYear]);

    const galaxyCores: GalacticCore[] = useMemo(() => {
      // Some shapes have no center, and only the oldest maps say nothing about it
      if (galaxy.cores) return galaxy.cores;
      return [
        {
          id: 'core-0',
          name: `${galaxy.name} A*`,
          galaxyName: galaxy.name,
          x: 0,
          y: 0,
          z: 0,
          massMillionsSolar: 4.2,
          radiusScale: 1,
          clearanceRadius: GALACTIC_CORE_CLEARANCE,
          isPrimary: true,
          lore: `Supermassive black hole anchoring the core of ${galaxy.name}.`,
        },
      ];
    }, [galaxy.cores, galaxy.name]);

    const coreHitTargetsRef = useRef<{ id: string; sx: number; sy: number; r: number }[]>([]);

    const findCoreAtScreen = (sx: number, sy: number, isTouch = false): GalacticCore | null => {
      const pad = isTouch ? 14 : 6;
      let best: { id: string; d2: number } | null = null;
      for (const item of coreHitTargetsRef.current) {
        const rr = item.r + pad;
        const d2 = (item.sx - sx) ** 2 + (item.sy - sy) ** 2;
        if (d2 > rr * rr) continue;
        if (!best || d2 < best.d2) {
          best = { id: item.id, d2 };
        }
      }
      if (!best) return null;
      return galaxyCores.find((c) => c.id === best!.id) ?? null;
    };

    const fleetHitTargetsRef = useRef<
      { type: 'fleet' | 'tradeFleet' | 'army'; id: string; sx: number; sy: number; r: number }[]
    >([]);

    const findFleetAtScreen = (
      sx: number,
      sy: number,
      isTouch = false
    ): { type: 'fleet' | 'tradeFleet' | 'army'; id: string } | null => {
      const pad = isTouch ? 12 : 6;
      let best: { type: 'fleet' | 'tradeFleet' | 'army'; id: string; prio: number; d2: number } | null = null;
      for (const item of fleetHitTargetsRef.current) {
        const rr = item.r + pad;
        const d2 = (item.sx - sx) ** 2 + (item.sy - sy) ** 2;
        if (d2 > rr * rr) continue;
        const prio = item.type === 'tradeFleet' ? 1 : 2;
        if (!best || prio > best.prio || (prio === best.prio && d2 < best.d2)) {
          best = { type: item.type, id: item.id, prio, d2 };
        }
      }
      return best ? { type: best.type, id: best.id } : null;
    };

    const findSystemAtScreen = (sx: number, sy: number, isTouch = false): StarSystem | null => {
      const hitRadius = isTouch ? 26 : 15;
      const cam = cameraRef.current;
      let best: StarSystem | null = null;
      let bestD2 = hitRadius * hitRadius;
      for (const sys of galaxy.systems) {
        const p = projectPoint3D(sys.x, sys.y, sys.z ?? 0, cam, size.width, size.height);
        const d2 = (p.sx - sx) ** 2 + (p.sy - sy) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = sys;
        }
      }
      return best;
    };

    const findMarkerAtScreen = (sx: number, sy: number, isTouch = false) => {
      const hit = markerHitTargetsRef.current
        .filter((m) => Math.hypot(m.sx - sx, m.sy - sy) <= m.r + (isTouch ? 12 : 3))
        .sort((a, b) => Math.hypot(a.sx - sx, a.sy - sy) - Math.hypot(b.sx - sx, b.sy - sy))[0];
      return hit ? galaxy.markers?.find((m) => m.id === hit.id) ?? null : null;
    };

    const toWorld = (sx: number, sy: number) => unprojectToGalacticPlane(sx, sy, cameraRef.current, size.width, size.height);

    /** The brush as it looks on the tilted disc. */
    const brushEllipse = (sx: number, sy: number) => {
      const cam = cameraRef.current;
      const w = toWorld(sx, sy);
      const rx = brushSize * projectPoint3D(w.x, w.y, 0, cam, size.width, size.height).scale;
      return { rx, ry: rx * Math.max(0.2, Math.cos(cam.pitch)) };
    };

    const systemsUnderBrush = (sx: number, sy: number, isTouch: boolean): string[] => {
      if (brushSize === 0) {
        const sys = findSystemAtScreen(sx, sy, isTouch);
        return sys ? [sys.id] : [];
      }
      const { rx, ry } = brushEllipse(sx, sy);
      return galaxy.systems
        .filter((s) => {
          const p = projectPoint3D(s.x, s.y, s.z ?? 0, cameraRef.current, size.width, size.height);
          return ((p.sx - sx) / rx) ** 2 + ((p.sy - sy) / ry) ** 2 <= 1;
        })
        .map((s) => s.id);
    };

    /** Starts a brush stroke or a drag. False when there is nothing here for the tool to grab. */
    const startGesture = (sx: number, sy: number, isTouch: boolean): boolean => {
      if (tool === 'paint-empire') {
        const ids = systemsUnderBrush(sx, sy, isTouch);
        if (!ids.length && brushSize === 0 && !isTouch) return false;
        strokeRef.current = new Set(ids);
        setGesture({ brush: { sx, sy }, stroke: ids });
        return true;
      }
      if (tool === 'move') {
        const marker = findMarkerAtScreen(sx, sy, isTouch);
        const found = marker ?? findSystemAtScreen(sx, sy, isTouch);
        if (!found) return false;
        moveRef.current = {
          item: { type: marker ? 'marker' : 'system', id: found.id },
          label: found.name,
          start: toWorld(sx, sy),
          origin: { x: found.x, y: found.y },
        };
        setHoverInfo(null);
        setGesture({ ghost: { sx, sy, label: found.name } });
        return true;
      }
      return false;
    };

    const continueGesture = (sx: number, sy: number, isTouch: boolean) => {
      if (strokeRef.current) {
        for (const id of systemsUnderBrush(sx, sy, isTouch)) strokeRef.current.add(id);
        setGesture({ brush: { sx, sy }, stroke: [...strokeRef.current] });
      } else if (moveRef.current) {
        setGesture({ ghost: { sx, sy, label: moveRef.current.label } });
      }
    };

    const cancelGesture = () => {
      strokeRef.current = null;
      moveRef.current = null;
      setGesture({});
    };

    const finishGesture = (sx: number, sy: number) => {
      const stroke = strokeRef.current;
      const move = moveRef.current;
      cancelGesture();
      if (stroke?.size) onPaintSystems([...stroke], paintEmpireId);
      if (move) {
        const to = toWorld(sx, sy);
        const dx = to.x - move.start.x;
        const dy = to.y - move.start.y;
        if (Math.hypot(dx, dy) * cameraRef.current.zoom > 3) {
          onMoveItem(move.item, { x: move.origin.x + dx, y: move.origin.y + dy });
        }
      }
    };

    // Main 3D Render Effect (animates live military fleets & trade convoys via rAF when visible)
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const screen = canvas.getContext('2d');
      if (!screen) return;
      /** Where drawing goes: straight to the screen, or into one of the layers kept between frames */
      let ctx = screen;

      // Beyond twice the resolution nobody can see the difference, but a phone's battery can feel it
      const sharp = Math.min(2, window.devicePixelRatio || 1);
      const touch = window.matchMedia('(pointer: coarse)').matches;
      // While a finger moves the map, a coarser picture that keeps up beats a sharp one that lags
      const now = performance.now();
      const moving = touch && lastViewRef.current.camera !== camera && now - lastViewRef.current.at < 250;
      if (lastViewRef.current.camera !== camera) lastViewRef.current = { camera, at: now };
      let dpr = moving ? Math.min(1.25, sharp) : sharp;
      const fitCanvas = () => {
        canvas.width = Math.floor(size.width * dpr);
        canvas.height = Math.floor(size.height * dpr);
      };
      fitCanvas();

      const W = size.width;
      const H = size.height;
      const proj = (wx: number, wy: number, wz = 0) => projectPoint3D(wx, wy, wz, camera, W, H);
      // Normalized zoom (~0.35 at full galaxy overview regardless of galaxy radius)
      const normZoom = camera.zoom * (galaxy.radius / 1000);
      const sky = skyboxRef.current!;
      // The formation replay is always shown against open space
      const look = formationFrameIndex === null ? style : DEEP_SPACE;

      /**
       * Draws the map. With `still`, everything that stands still goes into those canvases instead, and the
       * function that is returned draws what moves, between and on top of them.
       */
      const renderScene = (animTime: number, still?: CanvasRenderingContext2D[]): ((time: number) => void) => {
        const drawOn = (layer: number) => {
          if (!still) return;
          ctx = still[layer];
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        ctx = screen;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawOn(0);
        let nextHitTargets: {
          type: 'fleet' | 'tradeFleet' | 'army';
          id: string;
          sx: number;
          sy: number;
          r: number;
        }[] = [];
        const nextCoreHitTargets: { id: string; sx: number; sy: number; r: number }[] = [];

      // 1. Rich Multi-Layer Cosmic Skybox Backdrop
      const bgShiftX = Math.sin(camera.yaw) * W * 0.14;
      const bgShiftY = (camera.pitch - DEFAULT_PITCH) * H * 0.12;
      const backdropGrad = ctx.createRadialGradient(
        W * 0.5 + bgShiftX,
        H * 0.48 + bgShiftY,
        Math.min(W, H) * 0.08,
        W * 0.5,
        H * 0.5,
        Math.hypot(W, H) * 0.68
      );
      backdropGrad.addColorStop(0, look.background);
      if (look.sky && look.background === DEEP_SPACE.background) backdropGrad.addColorStop(0.45, '#050814');
      backdropGrad.addColorStop(1, look.backgroundEdge);
      ctx.fillStyle = backdropGrad;
      ctx.fillRect(0, 0, W, H);
      if (look.texture !== 'none') drawTexture(ctx, look, W, H);

      // Subtle distant cosmic dust & deep-space nebulosity clouds (slow parallax)
      for (const cl of look.sky ? sky.clouds : []) {
        const cx =
          ((cl.x * W - camera.x * 0.012 * cl.depth + camera.yaw * 75 * cl.depth) % (W + 400) +
            (W + 400)) %
            (W + 400) -
          200;
        const cy =
          ((cl.y * H - camera.y * 0.012 * cl.depth + camera.pitch * 55 * cl.depth) % (H + 300) +
            (H + 300)) %
            (H + 300) -
          150;
        const rx = cl.rx * W;
        const ry = cl.ry * H;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(cl.rot + camera.yaw * 0.08);
        ctx.scale(1, Math.max(0.25, ry / Math.max(1, rx)));
        const cg = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
        cg.addColorStop(0, `rgba(${cl.color}, ${cl.a})`);
        cg.addColorStop(0.55, `rgba(${cl.color}, ${(cl.a * 0.42).toFixed(4)})`);
        cg.addColorStop(1, `rgba(${cl.color}, 0)`);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Tiny distant background galaxies
      for (const dg of look.sky ? sky.distantGalaxies : []) {
        const gx = ((dg.x * W - camera.x * 0.008 + camera.yaw * 52) % W + W) % W;
        const gy = ((dg.y * H - camera.y * 0.008 + camera.pitch * 36) % H + H) % H;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(dg.rot);
        ctx.scale(1, dg.ry / dg.rx);
        const gg = ctx.createRadialGradient(0, 0, 0.5, 0, 0, dg.rx);
        gg.addColorStop(0, `rgba(${dg.tint}, ${(dg.a * 1.35).toFixed(3)})`);
        gg.addColorStop(0.45, `rgba(${dg.tint}, ${(dg.a * 0.5).toFixed(3)})`);
        gg.addColorStop(1, `rgba(${dg.tint}, 0)`);
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, 0, dg.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Multi-depth parallax background starfield with delicate spectral tints & soft glints
      for (const st of look.sky ? sky.stars : []) {
        const px =
          ((st.x * W - camera.x * 0.022 * st.depth + camera.yaw * 135 * st.depth) % W + W) % W;
        const py =
          ((st.y * H - camera.y * 0.022 * st.depth + camera.pitch * 88 * st.depth) % H + H) % H;
        if (st.glint) {
          const haloR = st.r * 4.2;
          const sg = ctx.createRadialGradient(px, py, 0, px, py, haloR);
          sg.addColorStop(0, `rgba(${st.tint}, ${(st.a * 0.55).toFixed(3)})`);
          sg.addColorStop(1, `rgba(${st.tint}, 0)`);
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(px, py, haloR, 0, Math.PI * 2);
          ctx.fill();

          // Delicate 4-point starlight cross glint
          ctx.strokeStyle = `rgba(${st.tint}, ${(st.a * 0.32).toFixed(3)})`;
          ctx.lineWidth = 0.65;
          const arm = st.r * 3.4;
          ctx.beginPath();
          ctx.moveTo(px - arm, py);
          ctx.lineTo(px + arm, py);
          ctx.moveTo(px, py - arm);
          ctx.lineTo(px, py + arm);
          ctx.stroke();
        }
        ctx.fillStyle = `rgba(${st.tint}, ${st.a})`;
        ctx.beginPath();
        ctx.arc(px, py, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Projected 3D Luminous Galactic Core Bulge(s) & Equatorial Disk Halo
      const tiltSquash = Math.max(0.22, Math.cos(camera.pitch));
      const replayFrame =
        formationFrameIndex !== null && galaxy.formationFrames.length > 0
          ? galaxy.formationFrames[
              Math.max(0, Math.min(galaxy.formationFrames.length - 1, formationFrameIndex))
            ]
          : null;

      interface RenderCoreSpec {
        id?: string;
        x: number;
        y: number;
        z: number;
        radiusScale: number;
        clearanceRadius: number;
        isPrimary: boolean;
      }

      const activeRenderCores: RenderCoreSpec[] =
        replayFrame && replayFrame.cores
          ? replayFrame.cores.map((rc, idx) => ({
              id: galaxyCores[idx]?.id,
              x: rc.x,
              y: rc.y,
              z: rc.z,
              radiusScale: rc.radiusScale,
              clearanceRadius:
                galaxyCores[idx]?.clearanceRadius ?? GALACTIC_CORE_CLEARANCE * rc.radiusScale,
              isPrimary: idx === 0,
            }))
          : galaxyCores.map((c) => ({
              id: c.id,
              x: c.x,
              y: c.y,
              z: c.z,
              radiusScale: c.radiusScale,
              clearanceRadius: c.clearanceRadius,
              isPrimary: c.isPrimary,
            }));

      const isMultiCore = activeRenderCores.length >= 2;

      // Outer merged galactic disk glow when colliding galaxies share an extended halo
      if (isMultiCore && look.sky) {
        const originP = proj(0, 0, 0);
        const outerDiskRx = galaxy.radius * 1.12 * originP.scale;
        ctx.save();
        ctx.translate(originP.sx, originP.sy);
        ctx.scale(1, tiltSquash);
        const outerGrad = ctx.createRadialGradient(0, 0, outerDiskRx * 0.08, 0, 0, outerDiskRx);
        outerGrad.addColorStop(0, 'rgba(186, 198, 248, 0.16)');
        outerGrad.addColorStop(0.45, 'rgba(118, 142, 224, 0.09)');
        outerGrad.addColorStop(0.75, 'rgba(56, 82, 158, 0.04)');
        outerGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.arc(0, 0, outerDiskRx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Per-core equatorial disk luminescence, swirling bulge wisps & incandescent halo
      for (let cIdx = 0; look.sky && cIdx < activeRenderCores.length; cIdx++) {
        const coreSpec = activeRenderCores[cIdx];
        const cP = proj(coreSpec.x, coreSpec.y, coreSpec.z);
        const cZoneR = Math.max(20, coreSpec.clearanceRadius * cP.scale);
        const cDiskRx =
          galaxy.radius * (isMultiCore ? 0.62 * coreSpec.radiusScale : 1.08) * cP.scale;

        ctx.save();
        ctx.translate(cP.sx, cP.sy);
        ctx.scale(1, tiltSquash);
        const diskGrad = ctx.createRadialGradient(0, 0, cZoneR * 0.12, 0, 0, cDiskRx);
        diskGrad.addColorStop(
          0,
          coreSpec.isPrimary ? 'rgba(255, 244, 218, 0.34)' : 'rgba(224, 236, 255, 0.3)'
        );
        diskGrad.addColorStop(
          0.16,
          coreSpec.isPrimary ? 'rgba(232, 206, 178, 0.2)' : 'rgba(186, 204, 255, 0.18)'
        );
        diskGrad.addColorStop(0.36, 'rgba(148, 166, 232, 0.11)');
        diskGrad.addColorStop(0.68, 'rgba(56, 82, 158, 0.05)');
        diskGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
        ctx.fillStyle = diskGrad;
        ctx.beginPath();
        ctx.arc(0, 0, cDiskRx, 0, Math.PI * 2);
        ctx.fill();

        // Swirling golden-lavender galactic bulge dust wisps (rotated with yaw)
        ctx.rotate(camera.yaw + cIdx * 0.9);
        for (let w = 0; w < 4; w++) {
          ctx.save();
          ctx.rotate((w * Math.PI) / 2);
          const wispGrad = ctx.createRadialGradient(
            cZoneR * 0.32,
            0,
            cZoneR * 0.04,
            cZoneR * 0.32,
            0,
            cZoneR * 1.15
          );
          wispGrad.addColorStop(
            0,
            w % 2 === 0
              ? coreSpec.isPrimary
                ? 'rgba(255, 234, 194, 0.15)'
                : 'rgba(208, 224, 255, 0.15)'
              : 'rgba(186, 198, 255, 0.11)'
          );
          wispGrad.addColorStop(0.55, 'rgba(165, 148, 224, 0.05)');
          wispGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
          ctx.fillStyle = wispGrad;
          ctx.beginPath();
          ctx.ellipse(cZoneR * 0.35, 0, cZoneR * 1.05, cZoneR * 0.42, 0.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Soft warm incandescent galactic core halo
        const bulgeGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, cZoneR * 1.05);
        bulgeGrad.addColorStop(0, 'rgba(255, 252, 240, 0.72)');
        bulgeGrad.addColorStop(
          0.24,
          coreSpec.isPrimary ? 'rgba(255, 232, 188, 0.42)' : 'rgba(220, 234, 255, 0.4)'
        );
        bulgeGrad.addColorStop(0.52, 'rgba(196, 178, 238, 0.16)');
        bulgeGrad.addColorStop(0.82, 'rgba(104, 134, 212, 0.05)');
        bulgeGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
        ctx.fillStyle = bulgeGrad;
        ctx.beginPath();
        ctx.arc(0, 0, cZoneR * 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 3D micro-starlight dust specks swirling inside each luminous galactic core bulge
      for (let dIdx = 0; look.sky && activeRenderCores.length > 0 && dIdx < sky.coreDust.length; dIdx++) {
        const cd = sky.coreDust[dIdx];
        const host = activeRenderCores[dIdx % activeRenderCores.length];
        const rScale = host.clearanceRadius / GALACTIC_CORE_CLEARANCE;
        const dp = proj(
          host.x + Math.cos(cd.angle) * cd.r * rScale,
          host.y + Math.sin(cd.angle) * cd.r * rScale,
          host.z + cd.z * rScale
        );
        const dr = Math.max(0.45, cd.size * Math.sqrt(Math.max(0.2, dp.scale)));
        ctx.fillStyle = cd.warm
          ? `rgba(255, 240, 212, ${cd.alpha.toFixed(3)})`
          : `rgba(208, 224, 255, ${(cd.alpha * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(dp.sx, dp.sy, dr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Helper to paint all supermassive black hole nuclei & ethereal luminous bulges
      const drawGalacticNuclei = (recordHits: boolean) => {
        // Subtle luminous gravitational tidal bridge between colliding cores
        if (activeRenderCores.length >= 2 && look.sky) {
          const pA = proj(activeRenderCores[0].x, activeRenderCores[0].y, activeRenderCores[0].z);
          const pB = proj(activeRenderCores[1].x, activeRenderCores[1].y, activeRenderCores[1].z);
          const bridgeGrad = ctx.createLinearGradient(pA.sx, pA.sy, pB.sx, pB.sy);
          bridgeGrad.addColorStop(0, 'rgba(255, 232, 188, 0.22)');
          bridgeGrad.addColorStop(0.5, 'rgba(186, 206, 255, 0.14)');
          bridgeGrad.addColorStop(1, 'rgba(210, 228, 255, 0.22)');
          ctx.save();
          ctx.strokeStyle = bridgeGrad;
          ctx.lineWidth = Math.max(2, 18 * Math.min(pA.scale, pB.scale));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pA.sx, pA.sy);
          ctx.lineTo(pB.sx, pB.sy);
          ctx.stroke();
          ctx.restore();
        }

        for (const coreSpec of activeRenderCores) {
          const cP = proj(coreSpec.x, coreSpec.y, coreSpec.z);
          const cZoneR = Math.max(20, coreSpec.clearanceRadius * cP.scale);
          const nucleusR = Math.max(15, cZoneR * 0.44);
          const isSelectedCore =
            recordHits && selection?.type === 'core' && selection.id === coreSpec.id;
          const isHoveredCore = recordHits && hoveredCoreId === coreSpec.id;

          if (!look.sky) {
            // On a chart the core is a drawn symbol: a ringed dot with eight rays
            const r = Math.max(6, Math.min(16, nucleusR * 0.4));
            ctx.strokeStyle = isSelectedCore || isHoveredCore ? look.capitalColor : fade(look.ink, 0.85);
            ctx.fillStyle = ctx.strokeStyle;
            ctx.lineWidth = isSelectedCore ? 2 : 1.2;
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
              const a = (i * Math.PI) / 4;
              const far = i % 2 ? r * 1.7 : r * 2.4;
              ctx.moveTo(cP.sx + Math.cos(a) * r * 1.2, cP.sy + Math.sin(a) * r * 1.2);
              ctx.lineTo(cP.sx + Math.cos(a) * far, cP.sy + Math.sin(a) * far);
            }
            ctx.moveTo(cP.sx + r, cP.sy);
            ctx.arc(cP.sx, cP.sy, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(cP.sx, cP.sy, r * 0.4, 0, Math.PI * 2);
            ctx.fill();
            if (recordHits && coreSpec.id) {
              nextCoreHitTargets.push({ id: coreSpec.id, sx: cP.sx, sy: cP.sy, r: r * 1.6 });
            }
            continue;
          }

          // Soft luminous spherical bulge bloom (un-squashed so the 3D core bulge has real height!)
          const sphereGrad = ctx.createRadialGradient(
            cP.sx,
            cP.sy,
            0,
            cP.sx,
            cP.sy,
            nucleusR * 2.35
          );
          sphereGrad.addColorStop(0, 'rgba(255, 253, 246, 0.96)');
          sphereGrad.addColorStop(
            0.18,
            coreSpec.isPrimary ? 'rgba(255, 240, 206, 0.68)' : 'rgba(220, 236, 255, 0.66)'
          );
          sphereGrad.addColorStop(0.42, 'rgba(232, 198, 248, 0.24)');
          sphereGrad.addColorStop(0.72, 'rgba(128, 152, 232, 0.08)');
          sphereGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
          ctx.fillStyle = sphereGrad;
          ctx.beginPath();
          ctx.arc(cP.sx, cP.sy, nucleusR * 2.35, 0, Math.PI * 2);
          ctx.fill();

          // Delicate tilted accretion rings & inner coronal glow around the galactic nucleus
          ctx.save();
          ctx.translate(cP.sx, cP.sy);
          ctx.scale(1, Math.max(0.28, tiltSquash));
          ctx.rotate(camera.yaw * 0.45 + (coreSpec.isPrimary ? 0 : 0.7));
          ctx.strokeStyle = coreSpec.isPrimary
            ? 'rgba(255, 236, 192, 0.34)'
            : 'rgba(196, 224, 255, 0.34)';
          ctx.lineWidth = Math.max(1, nucleusR * 0.075);
          ctx.beginPath();
          ctx.arc(0, 0, nucleusR * 0.78, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(218, 226, 255, 0.18)';
          ctx.lineWidth = Math.max(0.8, nucleusR * 0.04);
          ctx.beginPath();
          ctx.arc(0, 0, nucleusR * 1.38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // Subtle ethereal cross starlight flare from the bright galactic core
          ctx.save();
          ctx.translate(cP.sx, cP.sy);
          const flareLen = nucleusR * 1.75;
          for (const angle of [0, Math.PI / 2]) {
            ctx.save();
            ctx.rotate(angle);
            const fg = ctx.createLinearGradient(-flareLen, 0, flareLen, 0);
            fg.addColorStop(0, 'rgba(255, 244, 218, 0)');
            fg.addColorStop(0.5, 'rgba(255, 250, 236, 0.28)');
            fg.addColorStop(1, 'rgba(255, 244, 218, 0)');
            ctx.fillStyle = fg;
            ctx.beginPath();
            ctx.ellipse(0, 0, flareLen, Math.max(1.2, nucleusR * 0.065), 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.restore();

          // Refined central singularity pinhole with warm golden / blue-white photon ring
          const bhR = Math.max(
            2.6,
            Math.min(8.2, 5.8 * Math.sqrt(cP.scale) * Math.max(0.78, coreSpec.radiusScale))
          );
          const photonGrad = ctx.createRadialGradient(
            cP.sx,
            cP.sy,
            bhR * 0.4,
            cP.sx,
            cP.sy,
            bhR * 3.2
          );
          photonGrad.addColorStop(0, 'rgba(255, 252, 238, 0.96)');
          photonGrad.addColorStop(
            0.35,
            coreSpec.isPrimary ? 'rgba(255, 224, 162, 0.56)' : 'rgba(180, 220, 255, 0.54)'
          );
          photonGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
          ctx.fillStyle = photonGrad;
          ctx.beginPath();
          ctx.arc(cP.sx, cP.sy, bhR * 3.2, 0, Math.PI * 2);
          ctx.fill();

          const coreVoidGrad = ctx.createRadialGradient(cP.sx, cP.sy, 0, cP.sx, cP.sy, bhR);
          coreVoidGrad.addColorStop(0, 'rgba(10, 8, 20, 0.96)');
          coreVoidGrad.addColorStop(0.7, 'rgba(38, 28, 48, 0.78)');
          coreVoidGrad.addColorStop(1, 'rgba(255, 238, 198, 0.9)');
          ctx.fillStyle = coreVoidGrad;
          ctx.beginPath();
          ctx.arc(cP.sx, cP.sy, bhR, 0, Math.PI * 2);
          ctx.fill();

          // Selection / Hover targeting reticle around clickable black hole
          if (isSelectedCore || isHoveredCore) {
            const retR = Math.max(18, bhR * 3.1);
            ctx.save();
            ctx.strokeStyle = isSelectedCore ? '#fbbf24' : 'rgba(125, 211, 252, 0.85)';
            ctx.lineWidth = isSelectedCore ? 2.0 : 1.4;
            ctx.setLineDash(isSelectedCore ? [6, 4] : [4, 4]);
            ctx.beginPath();
            ctx.arc(cP.sx, cP.sy, retR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            if (isSelectedCore) {
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(cP.sx, cP.sy, retR + 5, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }

          if (recordHits && coreSpec.id) {
            nextCoreHitTargets.push({
              id: coreSpec.id,
              sx: cP.sx,
              sy: cP.sy,
              r: Math.max(20, Math.min(42, nucleusR * 0.9)),
            });
          }
        }
      };

      // Subtle concentric galactic plane rings when in 3D tilted view
      if (camera.pitch > 0.15) {
        ctx.strokeStyle = fade(look.ink, look.sky ? 0.04 : 0.22);
        ctx.lineWidth = 1;
        for (const frac of [0.5, 1.0]) {
          ctx.beginPath();
          const steps = 48;
          for (let i = 0; i <= steps; i++) {
            const a = (i / steps) * Math.PI * 2;
            const rp = proj(Math.cos(a) * galaxy.radius * frac, Math.sin(a) * galaxy.radius * frac, 0);
            if (i === 0) ctx.moveTo(rp.sx, rp.sy);
            else ctx.lineTo(rp.sx, rp.sy);
          }
          ctx.stroke();
        }
      }

      // === 3D GRAVITY FORMATION REPLAY MODE ===
      if (formationFrameIndex !== null && galaxy.formationFrames.length > 0) {
        const clamped = Math.max(0, Math.min(galaxy.formationFrames.length - 1, formationFrameIndex));
        const frame = galaxy.formationFrames[clamped];
        const prevFrame = galaxy.formationFrames[Math.max(0, clamped - 1)];
        // Stars may have been added or removed since the replay was recorded, so it only counts its own
        const stride = 3;

        // Proto-galactic dust clouds coalescing under gravity in 3D
        const sprites = dustSpritesRef.current;
        if (layers.galacticDust && sprites && frame.dustPositions && frame.dustPositions.length >= 3) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const dustPos = frame.dustPositions;
          for (let i = 0; i < dustPos.length; i += 3) {
            const dx = dustPos[i];
            const dy = dustPos[i + 1];
            const dz = dustPos[i + 2];
            const dp = proj(dx, dy, dz);
            const rScreen = Math.max(8, 118 * dp.scale);
            const rDist = Math.hypot(dx, dy);
            const sprite = rDist < galaxy.radius * 0.34 ? sprites[0] : sprites[1];
            ctx.globalAlpha = 0.14;
            ctx.drawImage(
              sprite,
              dp.sx - rScreen,
              dp.sy - rScreen * Math.max(0.32, tiltSquash),
              rScreen * 2,
              rScreen * 2 * Math.max(0.32, tiltSquash)
            );
          }
          ctx.restore();
        }

        // Gravity field vectors
        ctx.strokeStyle = 'rgba(76, 201, 240, 0.24)';
        ctx.lineWidth = 1.2;
        for (const gf of galaxy.gravityField) {
          const mag = Math.hypot(gf.ax, gf.ay);
          if (mag < 1e-4) continue;
          const len = Math.min(72, Math.log1p(mag * 45) * 24);
          const p0 = proj(gf.x, gf.y, 0);
          const p1 = proj(gf.x + (gf.ax / mag) * len, gf.y + (gf.ay / mag) * len, 0);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.stroke();
        }

        // Core orbital trajectory trails during colliding-galaxy formation replay
        if (frame.cores && frame.cores.length >= 2) {
          ctx.save();
          for (let cIdx = 0; cIdx < frame.cores.length; cIdx++) {
            ctx.strokeStyle =
              cIdx === 0 ? 'rgba(251, 191, 36, 0.45)' : 'rgba(125, 211, 252, 0.45)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            let started = false;
            for (let fIdx = 0; fIdx <= clamped; fIdx++) {
              const fc = galaxy.formationFrames[fIdx].cores?.[cIdx];
              if (!fc) continue;
              const fp = proj(fc.x, fc.y, fc.z);
              if (!started) {
                ctx.moveTo(fp.sx, fp.sy);
                started = true;
              } else {
                ctx.lineTo(fp.sx, fp.sy);
              }
            }
            if (started) ctx.stroke();
          }
          ctx.restore();
        }

        // Proto-stars in 3D
        for (let i = 0; i < frame.positions.length; i += stride) {
          const x = frame.positions[i];
          const y = frame.positions[i + 1];
          const z = stride === 3 ? frame.positions[i + 2] : 0;
          const px = prevFrame.positions[i];
          const py = prevFrame.positions[i + 1];
          const pz = stride === 3 ? prevFrame.positions[i + 2] : 0;

          const pCur = proj(x, y, z);
          const pPrev = proj(px, py, pz);

          ctx.strokeStyle = 'rgba(120, 195, 255, 0.36)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(pPrev.sx, pPrev.sy);
          ctx.lineTo(pCur.sx, pCur.sy);
          ctx.stroke();

          ctx.fillStyle = '#e8f4ff';
          ctx.beginPath();
          ctx.arc(pCur.sx, pCur.sy, Math.max(1.5, 2.4 * Math.sqrt(pCur.scale)), 0, Math.PI * 2);
          ctx.fill();
        }

        drawGalacticNuclei(false);
        coreHitTargetsRef.current = [];
        fleetHitTargetsRef.current = [];
        return () => {};
      }

      // Resolve timeline snapshot
      const snapshot = getSnapshotForYear(galaxy, displayYear);
      const isLiveYear = displayYear >= galaxy.currentYear;
      const getSystemOwner = (sys: StarSystem): string | null =>
        isLiveYear ? sys.empireId : snapshot?.systemOwners[sys.id] ?? null;

      const empireMap = new Map(galaxy.empires.map((e) => [e.id, e]));
      const speciesMap = new Map(galaxy.species.map((sp) => [sp.id, sp]));

      // 2b. Gravity-Simulated Galactic Dust Clouds & Spiral/Tidal Filaments
      const dustSprites = dustSpritesRef.current;
      if (look.sky && layers.galacticDust && dustSprites && galaxy.dustClouds && galaxy.dustClouds.length > 0) {
        const cosY = Math.cos(camera.yaw);
        const sinY = Math.sin(camera.yaw);
        const lumBoost = layers.empires ? 0.78 : 1.08;
        const darkBoost = layers.empires ? 0.58 : 0.88;
        const padCull = 260;

        // Pass 1: Luminous unresolved starlight haze, warm bulge dust & H-II star-forming knots
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const d of galaxy.dustClouds) {
          if (d.kind === 'dark') continue;
          const p = proj(d.x, d.y, d.z);
          if (p.sx < -padCull || p.sx > W + padCull || p.sy < -padCull || p.sy > H + padCull) {
            continue;
          }
          const rScreen = d.radius * p.scale;
          if (rScreen < 2.5) continue;

          const tx = Math.cos(d.angle);
          const ty = Math.sin(d.angle);
          const rx = tx * cosY - ty * sinY;
          const ry = tx * sinY + ty * cosY;
          const screenAngle = Math.atan2(ry * tiltSquash, rx);
          const tangFactor = Math.max(0.32, Math.hypot(rx, ry * tiltSquash));
          const perpFactor = Math.max(0.28, Math.hypot(-ry, rx * tiltSquash));

          const halfW = rScreen * d.stretch * tangFactor;
          const halfH = rScreen * 0.74 * perpFactor;
          const sprite = dustSprites[d.tone] ?? dustSprites[1];

          ctx.save();
          ctx.globalAlpha = Math.min(0.65, d.opacity * lumBoost);
          ctx.translate(p.sx, p.sy);
          ctx.rotate(screenAngle);
          ctx.drawImage(sprite, -halfW, -halfH, halfW * 2, halfH * 2);
          ctx.restore();
        }
        ctx.restore();

        // Pass 2: Subtle dark interstellar silhouette dust lanes along spiral/tidal ridges
        ctx.save();
        const darkSprite = dustSprites[4];
        for (const d of galaxy.dustClouds) {
          if (d.kind !== 'dark') continue;
          const p = proj(d.x, d.y, d.z);
          if (p.sx < -padCull || p.sx > W + padCull || p.sy < -padCull || p.sy > H + padCull) {
            continue;
          }
          const rScreen = d.radius * p.scale;
          if (rScreen < 2.5) continue;

          const tx = Math.cos(d.angle);
          const ty = Math.sin(d.angle);
          const rx = tx * cosY - ty * sinY;
          const ry = tx * sinY + ty * cosY;
          const screenAngle = Math.atan2(ry * tiltSquash, rx);
          const tangFactor = Math.max(0.32, Math.hypot(rx, ry * tiltSquash));
          const perpFactor = Math.max(0.28, Math.hypot(-ry, rx * tiltSquash));

          const halfW = rScreen * d.stretch * tangFactor;
          const halfH = rScreen * 0.62 * perpFactor;

          ctx.save();
          ctx.globalAlpha = Math.min(0.55, d.opacity * darkBoost);
          ctx.translate(p.sx, p.sy);
          ctx.rotate(screenAngle);
          ctx.drawImage(darkSprite, -halfW, -halfH, halfW * 2, halfH * 2);
          ctx.restore();
        }
        ctx.restore();
      }

      // 3. Nebulae (soft atmospheric clouds)
      if (layers.nebulae) {
        for (const neb of galaxy.nebulae) {
          const np = proj(neb.x, neb.y, 0);
          const r = neb.radius * np.scale;
          if (r < 2) continue;
          const g = ctx.createRadialGradient(np.sx, np.sy, r * 0.1, np.sx, np.sy, r);
          const thick = look.sky ? 1 : 1.6;
          g.addColorStop(0, fade(neb.color, 0.125 * thick));
          g.addColorStop(0.55, fade(neb.color, 0.047 * thick));
          g.addColorStop(1, `${neb.color}00`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(np.sx, np.sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4. Stellaris-Style Continuous Organic Empire Borders (or Unified Federation/Overlord Blocs in Unions Mode)
      const isUnionsMode = mapMode === 'unions';
      const activeBorders = lensMap ? lensMap.borders : isUnionsMode ? unionData.borders : empireBorders;

      const flat = (p: Vec2) => {
        const q = proj(p.x, p.y, 0);
        return { x: q.sx, y: q.sy };
      };
      if (regionMap) drawRegionBase(ctx, galaxy, regionMap, layers, look, flat, normZoom / 0.42);
      if (layers.empires && !regionMap && activeBorders.length > 0) {
        const traceProjectedLoops = (pLoops: ProjectedPoint[][]) => {
          ctx.beginPath();
          for (const pLoop of pLoops) {
            ctx.moveTo(pLoop[0].sx, pLoop[0].sy);
            for (let i = 1; i < pLoop.length; i++) {
              ctx.lineTo(pLoop[i].sx, pLoop[i].sy);
            }
            ctx.closePath();
          }
        };

        const resolveBorderColor = (key: string): string | null => {
          if (lensMap) return lensMap.colors.get(key) ?? null;
          if (isUnionsMode) return unionData.metaMap.get(key)?.color ?? null;
          return empireMap.get(key)?.color ?? null;
        };

        const isKeySelected = (key: string): boolean => {
          if (!selection) return false;
          if (isUnionsMode) {
            const meta = unionData.metaMap.get(key);
            if (!meta) return false;
            if (meta.kind === 'federation') {
              return (
                (selection.type === 'federation' && selection.id === meta.id) ||
                (selection.type === 'empire' &&
                  empireMap.get(selection.id)?.federationId === meta.id)
              );
            }
            return selection.type === 'empire' && selection.id === meta.id;
          }
          return selection.type === 'empire' && selection.id === key;
        };

        for (const border of activeBorders) {
          const primaryColor = resolveBorderColor(border.empireId);
          if (!primaryColor) continue;

          const projectedLoops: ProjectedPoint[][] = [];
          for (const loop of border.loops) {
            if (loop.length < 3) continue;
            projectedLoops.push(loop.map((pt) => proj(pt.x, pt.y, 0)));
          }
          if (projectedLoops.length === 0) continue;

          const isSharedZone = !!border.coEmpireIds && border.coEmpireIds.length >= 2;
          const isSelectedBloc = isSharedZone
            ? border.coEmpireIds!.some((k) => isKeySelected(k))
            : isKeySelected(border.empireId);
          const isSubduedIndep =
            isUnionsMode && !isSharedZone && !unionData.metaMap.get(border.empireId)?.isAligned;

          if (isSharedZone) {
            // === CROSS-HATCHED MULTI-NATION / MULTI-BLOC TERRITORY ZONE ===
            const coColors = border
              .coEmpireIds!.map((id) => resolveBorderColor(id))
              .filter((c): c is string => !!c);
            if (coColors.length === 0) continue;

            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const pLoop of projectedLoops) {
              for (const pt of pLoop) {
                if (pt.sx < minX) minX = pt.sx;
                if (pt.sx > maxX) maxX = pt.sx;
                if (pt.sy < minY) minY = pt.sy;
                if (pt.sy > maxY) maxY = pt.sy;
              }
            }
            const boxW = maxX - minX;
            const boxH = maxY - minY;
            const boxCx = (minX + maxX) * 0.5;
            const boxCy = (minY + maxY) * 0.5;
            const diag = Math.hypot(boxW, boxH) * 0.65 + 16;

            ctx.save();
            traceProjectedLoops(projectedLoops);
            ctx.clip('evenodd');

            ctx.fillStyle = fade(look.background, isSelectedBloc ? 0.44 : 0.34);
            ctx.fillRect(minX - 2, minY - 2, boxW + 4, boxH + 4);

            const hatchStep = Math.max(8, Math.min(14, 10.5 * Math.sqrt(Math.max(0.4, normZoom * 1.4))));
            // Lighter hatching in the overview keeps small contested zones from becoming solid knots
            const overview = normZoom < OVERVIEW_ZOOM;
            const lineW = overview ? 0.8 : Math.max(1.3, hatchStep * 0.16);
            const hatchAlpha = isSelectedBloc ? 'cc' : overview ? '78' : '96';
            const angleCount = coColors.length;
            coColors.forEach((col, idx) => {
              const angle =
                angleCount === 2
                  ? idx === 0
                    ? Math.PI / 4
                    : -Math.PI / 4
                  : (idx * Math.PI) / angleCount + Math.PI / 4;
              ctx.save();
              ctx.translate(boxCx, boxCy);
              ctx.rotate(angle);
              ctx.strokeStyle = `${col}${hatchAlpha}`;
              ctx.lineWidth = lineW;
              ctx.beginPath();
              for (let x = -diag; x <= diag; x += hatchStep) {
                ctx.moveTo(x, -diag);
                ctx.lineTo(x, diag);
              }
              ctx.stroke();
              ctx.restore();
            });
            ctx.restore();

            traceProjectedLoops(projectedLoops);
            ctx.strokeStyle = fade(look.labelHalo, 0.65);
            ctx.lineWidth = look.border * (isSelectedBloc ? 2.8 : 1.9);
            ctx.lineJoin = 'round';
            ctx.stroke();

            const dashLen = 8;
            const gapLen = dashLen * Math.max(1, coColors.length - 1);
            coColors.forEach((col, idx) => {
              traceProjectedLoops(projectedLoops);
              ctx.setLineDash([dashLen, gapLen]);
              ctx.lineDashOffset = -idx * dashLen;
              ctx.strokeStyle = isSelectedBloc ? look.labelColor : `${col}e0`;
              ctx.lineWidth = look.border * (isSelectedBloc ? 1.5 : 1);
              ctx.stroke();
            });
            ctx.setLineDash([]);
            ctx.lineDashOffset = 0;
          } else {
            // === SINGLE-NATION OR UNIFIED POWER-BLOC TERRITORY ===
            traceProjectedLoops(projectedLoops);
            ctx.fillStyle = fade(
              primaryColor,
              look.fill * (lensMap ? 0.42 : isSelectedBloc ? 0.235 : isSubduedIndep ? 0.08 : isUnionsMode ? 0.18 : 0.14)
            );
            ctx.fill('evenodd');

            ctx.strokeStyle = isSelectedBloc
              ? `${primaryColor}78`
              : isSubduedIndep
              ? `${primaryColor}1c`
              : `${primaryColor}32`;
            ctx.lineWidth = look.border * (isSelectedBloc ? 4.6 : isUnionsMode && !isSubduedIndep ? 3.2 : 2.6);
            ctx.lineJoin = 'round';
            ctx.stroke();

            ctx.setLineDash(look.borderDash);
            ctx.strokeStyle = isSelectedBloc
              ? look.labelColor
              : isSubduedIndep
              ? `${primaryColor}66`
              : `${primaryColor}d4`;
            ctx.lineWidth = look.border * (isSelectedBloc ? 1.6 : isUnionsMode && !isSubduedIndep ? 1.2 : 0.9);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        if (lensMap?.inner && normZoom >= 0.8) {
          ctx.save();
          ctx.strokeStyle = fade(look.labelColor, Math.min(0.34, (normZoom - 0.8) * 0.5 + 0.1));
          ctx.lineWidth = 0.7;
          for (const b of lensMap.inner) {
            traceProjectedLoops(b.loops.filter((l) => l.length >= 3).map((l) => l.map((p) => proj(p.x, p.y, 0))));
            ctx.stroke();
          }
          ctx.restore();
        }

        // In Unions mode, draw subtle dashed internal borders so member states & vassals remain discernible inside blocs
        if ((isUnionsMode || lensMap) && empireBorders.length > 0) {
          ctx.save();
          ctx.setLineDash([4, 5]);
          ctx.strokeStyle = fade(look.labelColor, lensMap ? 0.5 : 0.22);
          ctx.lineWidth = 0.85;
          if (lens === 'divisions') {
            // The border of the nation has to outrank the lines inside it
            ctx.setLineDash([]);
            ctx.strokeStyle = fade(look.labelColor, 0.75);
            ctx.lineWidth = 1.5 * look.border;
          }
          for (const mb of empireBorders) {
            for (const loop of mb.loops) {
              if (loop.length < 3) continue;
              const pLoop = loop.map((pt) => proj(pt.x, pt.y, 0));
              ctx.beginPath();
              ctx.moveTo(pLoop[0].sx, pLoop[0].sy);
              for (let i = 1; i < pLoop.length; i++) {
                ctx.lineTo(pLoop[i].sx, pLoop[i].sy);
              }
              ctx.closePath();
              ctx.stroke();
            }
          }
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      drawWildAreas(ctx, wildLand, look, flat);

      // 5. Strict Zoom-LOD Hierarchy Borders (synchronized with normZoom!)
      if (layers.subSectors && normZoom >= 1.05) {
        const alpha = Math.min(0.42, (normZoom - 1.05) * 0.6 + 0.16);
        ctx.strokeStyle = fade(look.ink, alpha);
        ctx.lineWidth = 0.9;
        ctx.setLineDash([4, 5]);
        for (const sub of galaxy.subSectors) {
          traceSmoothProjectedPolygon(ctx, sub.polygon, camera, W, H);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      if (layers.sectors && normZoom >= 0.52 && normZoom < 1.65) {
        const alpha = normZoom < 1.15 ? 0.42 : 0.22;
        ctx.strokeStyle = fade(look.ink, alpha);
        ctx.lineWidth = 1.1;
        for (const sec of galaxy.sectors) {
          traceSmoothProjectedPolygon(ctx, sec.polygon, camera, W, H);
          ctx.stroke();
        }
      }

      if (layers.superSectors && normZoom < 1.1) {
        const alpha = normZoom < 0.62 ? 0.42 : 0.2;
        ctx.strokeStyle = fade(look.ink, alpha);
        ctx.lineWidth = 1.35;
        for (const ss of galaxy.superSectors) {
          traceSmoothProjectedPolygon(ctx, ss.polygon, camera, W, H);
          ctx.stroke();
        }
      }

      if (layers.quadrants && normZoom < 0.78) {
        const qAlpha = normZoom < 0.5 ? '75' : '30';
        ctx.lineWidth = 1.8;
        for (const q of galaxy.quadrants) {
          traceSmoothProjectedPolygon(ctx, q.polygon, camera, W, H);
          ctx.strokeStyle = `${q.color}${qAlpha}`;
          ctx.stroke();
        }
      }

      // Highlight selected hierarchy region polygon
      if (selection && selection.type !== 'system' && selection.type !== 'empire') {
        let poly: Vec2[] | null = null;
        if (selection.type === 'quadrant') {
          poly = galaxy.quadrants.find((x) => x.id === selection.id)?.polygon ?? null;
        } else if (selection.type === 'superSector') {
          poly = galaxy.superSectors.find((x) => x.id === selection.id)?.polygon ?? null;
        } else if (selection.type === 'sector') {
          poly = galaxy.sectors.find((x) => x.id === selection.id)?.polygon ?? null;
        } else if (selection.type === 'subSector') {
          poly = galaxy.subSectors.find((x) => x.id === selection.id)?.polygon ?? null;
        }
        if (poly && poly.length >= 3) {
          traceSmoothProjectedPolygon(ctx, poly, camera, W, H);
          ctx.fillStyle = 'rgba(76, 201, 240, 0.13)';
          ctx.fill();
          ctx.strokeStyle = '#4cc9f0';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
      }

      // 6. Gravity Vector Field Overlay
      if (layers.gravityVectors) {
        ctx.strokeStyle = 'rgba(76, 201, 240, 0.55)';
        ctx.fillStyle = 'rgba(76, 201, 240, 0.78)';
        ctx.lineWidth = 1.25;
        for (const gf of galaxy.gravityField) {
          const mag = Math.hypot(gf.ax, gf.ay);
          if (mag < 1e-4) continue;
          const len = Math.min(72, Math.log1p(mag * 45) * 24);
          const ux = gf.ax / mag;
          const uy = gf.ay / mag;
          const p0 = proj(gf.x, gf.y, 0);
          const p1 = proj(gf.x + ux * len, gf.y + uy * len, 0);

          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.stroke();

          const dx = p1.sx - p0.sx;
          const dy = p1.sy - p0.sy;
          const slen = Math.hypot(dx, dy);
          if (slen > 4) {
            const sux = dx / slen;
            const suy = dy / slen;
            const head = 5;
            ctx.beginPath();
            ctx.moveTo(p1.sx, p1.sy);
            ctx.lineTo(p1.sx - sux * head - suy * head * 0.5, p1.sy - suy * head + sux * head * 0.5);
            ctx.lineTo(p1.sx - sux * head + suy * head * 0.5, p1.sy - suy * head - sux * head * 0.5);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      // Pre-project all stars in 3D (and their plane shadow) for lanes + depth-sorted rendering
      const projectedStars = galaxy.systems.map((sys) => ({
        sys,
        p3: proj(sys.x, sys.y, sys.z ?? 0),
        pPlane: proj(sys.x, sys.y, 0),
      }));
      const projById = new Map(projectedStars.map((item) => [item.sys.id, item]));

      // Neighboring stars, so that a focused region keeps its place in the galaxy
      if (galaxy.focus && showSurroundings && !regionMap && layers.stars) {
        ctx.fillStyle = fade(look.ink, look.sky ? 0.55 : 0.5);
        for (const s of galaxy.focus.outside) {
          const p = proj(s.x, s.y, s.z);
          if (p.sx < 0 || p.sy < 0 || p.sx > W || p.sy > H) continue;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, Math.min(2.8, 1.1 + normZoom * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const exits = regionMap || formationFrameIndex !== null ? [] : exitsOf(galaxy);
      if (layers.hyperlanes && exits.length) {
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = fade(look.ink, 0.5);
        ctx.beginPath();
        for (const e of exits) {
          const a = proj(e.from.x, e.from.y, e.from.z ?? 0);
          const b = proj(e.x, e.y, 0);
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 7. 3D Hyperlanes connecting star systems in 3D space
      if (layers.hyperlanes && !regionMap) {
        for (const lane of galaxy.hyperlanes) {
          const a = projById.get(lane.from);
          const b = projById.get(lane.to);
          if (!a || !b) continue;
          const oa = getSystemOwner(a.sys);
          const ob = getSystemOwner(b.sys);
          const tier = tierIn(lane, displayYear);
          const sharedEmp = oa && oa === ob ? empireMap.get(oa) : null;

          if (sharedEmp && layers.empires && !lensMap) {
            ctx.strokeStyle = fade(sharedEmp.color, [0.2, 0.3, 0.5, 0.85][tier - 1] * look.laneOpacity);
          } else {
            ctx.strokeStyle = fade(look.ink, [0.09, 0.15, 0.27, 0.5][tier - 1] * look.laneOpacity);
          }
          ctx.lineWidth = [0.7, 0.95, 1.4, 2.2][tier - 1];

          ctx.beginPath();
          ctx.moveTo(a.p3.sx, a.p3.sy);
          ctx.lineTo(b.p3.sx, b.p3.sy);
          ctx.stroke();
        }
      }

      // 7b. Active Trade Routes following actual hyperlane paths (respects timeline scrubber!)
      const activeTradeRoutes = isLiveYear
        ? galaxy.tradeRoutes
        : snapshot?.tradeRoutes ?? [];
      if (layers.tradeRoutes && activeTradeRoutes.length > 0) {
        ctx.save();
        ctx.setLineDash([6, 5]);
        for (const tr of activeTradeRoutes) {
          const hops =
            tr.path && tr.path.length >= 2 ? tr.path : [tr.fromSystemId, tr.toSystemId];
          const color = RESOURCE_META[tr.resource]?.color ?? '#fbbf24';
          ctx.strokeStyle = tr.isInterEmpire ? `${color}d8` : `${color}88`;
          ctx.lineWidth = tr.isInterEmpire ? 2.1 : 1.3;
          ctx.beginPath();
          let started = false;
          for (const sid of hops) {
            const node = projById.get(sid);
            if (!node) continue;
            if (!started) {
              ctx.moveTo(node.p3.sx, node.p3.sy);
              started = true;
            } else {
              ctx.lineTo(node.p3.sx, node.p3.sy);
            }
          }
          if (started) ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
      }

      const drawConvoys = (animTime: number) => {
      // 7c. Physicalized Trade Convoys gliding smoothly along 3D hyperlane shipping lanes
      if (layers.tradeFleets && activeTradeFleets.length > 0) {
        const samplePath3D = (pathIds: string[], t01: number) => {
          const pts: { sx: number; sy: number }[] = [];
          for (const sid of pathIds) {
            const node = projById.get(sid);
            if (node) pts.push({ sx: node.p3.sx, sy: node.p3.sy });
          }
          if (pts.length === 0) return null;
          if (pts.length === 1) return { sx: pts[0].sx, sy: pts[0].sy, angle: 0 };
          let totalLen = 0;
          const segLens: number[] = [];
          for (let i = 0; i < pts.length - 1; i++) {
            const d = Math.hypot(pts[i + 1].sx - pts[i].sx, pts[i + 1].sy - pts[i].sy);
            segLens.push(d);
            totalLen += d;
          }
          if (totalLen < 1) return { sx: pts[0].sx, sy: pts[0].sy, angle: 0 };
          let targetDist = Math.max(0, Math.min(1, t01)) * totalLen;
          for (let i = 0; i < segLens.length; i++) {
            if (targetDist <= segLens[i] || i === segLens.length - 1) {
              const frac = segLens[i] > 0.001 ? targetDist / segLens[i] : 0;
              const a = pts[i];
              const b = pts[i + 1];
              return {
                sx: a.sx + (b.sx - a.sx) * frac,
                sy: a.sy + (b.sy - a.sy) * frac,
                angle: Math.atan2(b.sy - a.sy, b.sx - a.sx),
              };
            }
            targetDist -= segLens[i];
          }
          const last = pts[pts.length - 1];
          const prev = pts[pts.length - 2];
          return { sx: last.sx, sy: last.sy, angle: Math.atan2(last.sy - prev.sy, last.sx - prev.sx) };
        };

        ctx.save();
        for (const tf of activeTradeFleets) {
          const isSelectedConvoy = selection?.type === 'tradeFleet' && selection.id === tf.id;
          const isEmpSelected =
            selection?.type === 'empire' &&
            (tf.fromEmpireId === selection.id || tf.toEmpireId === selection.id);
          const resColor = RESOURCE_META[tf.resource]?.color ?? '#fbbf24';

          // Highlight full shipping lane when this convoy is selected
          if (isSelectedConvoy && tf.path.length >= 2) {
            ctx.save();
            ctx.setLineDash([7, 4]);
            ctx.lineDashOffset = -animTime * 22;
            ctx.strokeStyle = resColor;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            let started = false;
            for (const sid of tf.path) {
              const node = projById.get(sid);
              if (!node) continue;
              if (!started) {
                ctx.moveTo(node.p3.sx, node.p3.sy);
                started = true;
              } else {
                ctx.lineTo(node.p3.sx, node.p3.sy);
              }
            }
            if (started) ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }

          const speed = 0.038 + (1 / Math.max(1, tf.hops)) * 0.025;
          const t = (tf.phase + animTime * speed) % 1;
          const pos = samplePath3D(tf.path, t);
          if (!pos) continue;

          // Subtle cargo ion wake behind freighter
          const trailT = Math.max(0, t - 0.055);
          const trailPos = samplePath3D(tf.path, trailT);
          if (trailPos && Math.hypot(pos.sx - trailPos.sx, pos.sy - trailPos.sy) < 60) {
            const wake = ctx.createLinearGradient(trailPos.sx, trailPos.sy, pos.sx, pos.sy);
            wake.addColorStop(0, `${resColor}00`);
            wake.addColorStop(1, isSelectedConvoy ? `${resColor}dd` : `${resColor}78`);
            ctx.strokeStyle = wake;
            ctx.lineWidth = isSelectedConvoy ? 2.2 : 1.3;
            ctx.beginPath();
            ctx.moveTo(trailPos.sx, trailPos.sy);
            ctx.lineTo(pos.sx, pos.sy);
            ctx.stroke();
          }

          // Freighter convoy icon (sleek resource-tinted cargo diamond hull)
          const hullSize = Math.max(
            2.6,
            Math.min(6.4, (2.6 + Math.sqrt(tf.freighters) * 0.55) * Math.sqrt(Math.max(0.45, normZoom * 1.4)))
          );
          ctx.save();
          ctx.translate(pos.sx, pos.sy);
          ctx.rotate(pos.angle);

          ctx.fillStyle = isSelectedConvoy ? '#ffffff' : resColor;
          ctx.strokeStyle = isSelectedConvoy || isEmpSelected ? '#ffffff' : 'rgba(4, 7, 17, 0.9)';
          ctx.lineWidth = isSelectedConvoy ? 1.6 : 0.95;

          ctx.beginPath();
          ctx.moveTo(hullSize * 1.35, 0);
          ctx.lineTo(0, hullSize * 0.68);
          ctx.lineTo(-hullSize * 1.15, 0);
          ctx.lineTo(0, -hullSize * 0.68);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Escort barge pip for large bulk convoys
          if (tf.freighters >= 4) {
            ctx.fillStyle = `${resColor}cc`;
            ctx.beginPath();
            ctx.arc(-hullSize * 1.65, 0, hullSize * 0.34, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();

          if (isSelectedConvoy) {
            ctx.strokeStyle = resColor;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(pos.sx, pos.sy, hullSize + 5.5, 0, Math.PI * 2);
            ctx.stroke();
          }

          nextHitTargets.push({
            type: 'tradeFleet',
            id: tf.id,
            sx: pos.sx,
            sy: pos.sy,
            r: Math.max(5.5, hullSize + 3),
          });
        }
        ctx.restore();
      }
      };
      if (!still) drawConvoys(animTime);
      drawOn(1);

      // 8. Depth-Sorted 3D Star Systems (back-to-front painter's order, subtle refined star colors!)
      if (layers.stars && !regionMap) {
        projectedStars.sort((a, b) => a.p3.depth - b.p3.depth);
        const showStems = camera.pitch > 0.14;

        for (const { sys, p3, pPlane } of projectedStars) {
          const meta = SPECTRAL_META[sys.spectralClass];
          const ownerId = getSystemOwner(sys);
          const ownerEmp = ownerId ? empireMap.get(ownerId) : null;
          const isCapital = ownerEmp
            ? isLiveYear
              ? sys.isCapital
              : snapshot?.empireCapitals[ownerEmp.id] === sys.id
            : false;
          const isSelected = selection?.type === 'system' && selection.id === sys.id;
          const isHovered = hoveredSystemId === sys.id;
          const isLaneStart = laneStartId === sys.id;

          const r = Math.max(1.45, sys.radius * Math.pow(p3.scale, 0.56) * 1.18);

          // Subtle tactical 3D elevation stem connecting elevated stars to galactic equatorial plane
          if (showStems && Math.abs(p3.sy - pPlane.sy) > 5) {
            ctx.strokeStyle = ownerEmp && !lensMap ? `${ownerEmp.color}28` : fade(look.ink, 0.11);
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(pPlane.sx, pPlane.sy);
            ctx.lineTo(p3.sx, p3.sy);
            ctx.stroke();
          }

          // Subtle soft spectral glow halo
          if (look.starColor) {
            // Drawn styles use a plain mark, with a ring around capitals
            ctx.fillStyle = look.starColor;
            ctx.strokeStyle = look.starColor;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r * 0.85, 0, Math.PI * 2);
            if (sys.spectralClass === 'BlackHole') ctx.stroke();
            else ctx.fill();
            if (isCapital) {
              ctx.strokeStyle = look.capitalColor;
              ctx.beginPath();
              ctx.arc(p3.sx, p3.sy, r + 2.5, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else {
          const glowR = r * 3.0;
          const glow = ctx.createRadialGradient(p3.sx, p3.sy, r * 0.15, p3.sx, p3.sy, glowR);
          glow.addColorStop(0, `${meta.glow}78`);
          glow.addColorStop(0.45, `${meta.glow}26`);
          glow.addColorStop(1, `${meta.glow}00`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p3.sx, p3.sy, glowR, 0, Math.PI * 2);
          ctx.fill();

          // Star core (incandescent near-white center with delicate spectral tint)
          if (sys.spectralClass === 'BlackHole') {
            ctx.fillStyle = '#090612';
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = meta.color;
            ctx.lineWidth = 1.25;
            ctx.stroke();
          } else {
            ctx.fillStyle = meta.color;
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r, 0, Math.PI * 2);
            ctx.fill();

            // Delicate bright incandescent pinpoint center
            ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r * 0.55, 0, Math.PI * 2);
            ctx.fill();
          }

          }

          // Segmented multi-color ring on shared / contested multi-nation star systems
          const coOwnerIds = isLiveYear
            ? getSystemEmpires(sys)
            : snapshot?.systemCoOwners?.[sys.id] ?? (ownerId ? [ownerId] : []);
          if (layers.empires && coOwnerIds.length >= 2 && (normZoom >= OVERVIEW_ZOOM || isSelected || isHovered)) {
            const segR = r + 4.2;
            const step = (Math.PI * 2) / coOwnerIds.length;
            coOwnerIds.forEach((cid, idx) => {
              const cEmp = empireMap.get(cid);
              if (!cEmp) return;
              ctx.strokeStyle = cEmp.color;
              ctx.lineWidth = 1.9;
              ctx.beginPath();
              ctx.arc(p3.sx, p3.sy, segR, idx * step + 0.14, (idx + 1) * step - 0.14);
              ctx.stroke();
            });
          } else if (ownerEmp && layers.starNationHalos && coOwnerIds.length < 2) {
            ctx.strokeStyle = ownerEmp.color;
            ctx.lineWidth = isCapital ? 2.0 : 1.1;
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r + (isCapital ? 4.8 : 2.6), 0, Math.PI * 2);
            ctx.stroke();
          }

          // Selection / Hover / Lane start reticle
          if (isSelected || isHovered || isLaneStart) {
            ctx.strokeStyle = isLaneStart ? '#f59e0b' : '#4cc9f0';
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r + 7, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Star label at close zoom (or capitals at mid zoom)
          if (
            layers.starLabels &&
            (normZoom >= 1.2 || (isCapital && normZoom >= 0.58) || isSelected)
          ) {
            ctx.font = `${isCapital ? '600 ' : ''}${(11 * look.labelScale).toFixed(1)}px ${look.font}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = fade(look.labelHalo, 0.7);
            ctx.strokeText(sys.name, p3.sx, p3.sy + r + 5);
            ctx.fillStyle = isCapital ? look.capitalColor : look.labelColor;
            ctx.fillText(sys.name, p3.sx, p3.sy + r + 5);
          }
        }
      }

      // 8b. Central Luminous Galactic Nuclei (sit cleanly inside each star-free core clearance)
      if (!regionMap) drawGalacticNuclei(true);
      else {
        for (const c of galaxyCores) {
          const p = proj(c.x, c.y, 0);
          nextCoreHitTargets.push({ id: c.id, sx: p.sx, sy: p.sy, r: galaxy.radius * 0.05 * p.scale });
        }
        drawRegionTop(ctx, galaxy, regionMap, layers, look, flat, {
          w: W,
          h: H,
          zoom: normZoom / 0.42,
          flat: camera.pitch < 0.02 && Math.abs(camera.yaw) < 0.02,
          // Keeps the grid letters out from under the toolbar
          topInset: W < 640 ? 50 : 44,
          showKey: W >= 640 || showKey,
          selectedId: selection?.type === 'system' ? selection.id : null,
          hoveredId: hoveredSystemId,
        });
      }

      const drawFleets = (animTime: number) => {
      // 8c. Physicalized Military Fleets patrolling, escorting, and engaging along 3D hyperlanes
      if (layers.militaryFleets && activeFleets.length > 0) {
        const sampleFleetPath = (routeIds: string[], t01: number) => {
          const pts: { sx: number; sy: number }[] = [];
          for (const sid of routeIds) {
            const node = projById.get(sid);
            if (node) pts.push({ sx: node.p3.sx, sy: node.p3.sy });
          }
          if (pts.length === 0) return null;
          if (pts.length === 1) return { sx: pts[0].sx, sy: pts[0].sy, angle: 0, single: true };
          let totalLen = 0;
          const segLens: number[] = [];
          for (let i = 0; i < pts.length - 1; i++) {
            const d = Math.hypot(pts[i + 1].sx - pts[i].sx, pts[i + 1].sy - pts[i].sy);
            segLens.push(d);
            totalLen += d;
          }
          if (totalLen < 1) return { sx: pts[0].sx, sy: pts[0].sy, angle: 0, single: true };
          // Smooth ping-pong patrol between route endpoints
          const cycle = ((t01 % 2) + 2) % 2;
          const forward = cycle <= 1;
          const u = forward ? cycle : 2 - cycle;
          let targetDist = u * totalLen;
          for (let i = 0; i < segLens.length; i++) {
            if (targetDist <= segLens[i] || i === segLens.length - 1) {
              const frac = segLens[i] > 0.001 ? targetDist / segLens[i] : 0;
              const a = pts[i];
              const b = pts[i + 1];
              const rawAngle = Math.atan2(b.sy - a.sy, b.sx - a.sx);
              return {
                sx: a.sx + (b.sx - a.sx) * frac,
                sy: a.sy + (b.sy - a.sy) * frac,
                angle: forward ? rawAngle : rawAngle + Math.PI,
                single: false,
              };
            }
            targetDist -= segLens[i];
          }
          return { sx: pts[0].sx, sy: pts[0].sy, angle: 0, single: false };
        };

        // In the overview, show each nation's strongest fleets; the rest appear on zooming in
        let shownFleets = activeFleets;
        if (normZoom < OVERVIEW_ZOOM) {
          const perEmpire = new Map<string, number>();
          shownFleets = [...activeFleets]
            .sort((a, b) => b.power - a.power)
            .filter((fl) => {
              const n = perEmpire.get(fl.empireId) ?? 0;
              perEmpire.set(fl.empireId, n + 1);
              return (
                n < OVERVIEW_FLEETS_PER_EMPIRE ||
                (selection?.type === 'fleet' && selection.id === fl.id) ||
                (selection?.type === 'empire' && selection.id === fl.empireId)
              );
            });
        }

        ctx.save();
        for (const fl of shownFleets) {
          const emp = empireMap.get(fl.empireId);
          if (!emp) continue;
          const isSelectedFleet = selection?.type === 'fleet' && selection.id === fl.id;
          const isEmpireSelected = selection?.type === 'empire' && selection.id === fl.empireId;
          const routeIds = fl.route && fl.route.length > 0 ? fl.route : [fl.systemId];

          // Draw tactical patrol/strike corridor when this fleet is selected
          if (isSelectedFleet && routeIds.length >= 2) {
            ctx.save();
            ctx.setLineDash([6, 4]);
            ctx.lineDashOffset = -animTime * 18;
            ctx.strokeStyle = emp.color;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            let started = false;
            for (const sid of routeIds) {
              const node = projById.get(sid);
              if (!node) continue;
              if (!started) {
                ctx.moveTo(node.p3.sx, node.p3.sy);
                started = true;
              } else {
                ctx.lineTo(node.p3.sx, node.p3.sy);
              }
            }
            if (started) ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }

          let sx = 0;
          let sy = 0;
          let angle = 0;

          if (routeIds.length <= 1 || fl.status === 'Docked') {
            const anchor = projById.get(fl.systemId);
            if (!anchor) continue;
            const orbitR = Math.max(8, 10.5 * Math.sqrt(Math.max(0.45, normZoom * 1.2)));
            const orbAngle = fl.phase * Math.PI * 2 + animTime * 0.45;
            sx = anchor.p3.sx + Math.cos(orbAngle) * orbitR;
            sy = anchor.p3.sy + Math.sin(orbAngle) * orbitR * Math.max(0.35, tiltSquash);
            angle = orbAngle + Math.PI / 2;
          } else {
            const speed =
              fl.status === 'Engaged'
                ? 0.08
                : fl.status === 'Mobilizing'
                ? 0.065
                : 0.042;
            const pos = sampleFleetPath(routeIds, fl.phase * 2 + animTime * speed);
            if (!pos) continue;
            sx = pos.sx;
            sy = pos.sy;
            angle = pos.angle;
          }

          const shipScale = Math.max(
            4.2,
            Math.min(9.5, (4.2 + Math.log1p(fl.navalUsage) * 0.85) * Math.sqrt(Math.max(0.45, normZoom * 1.25)))
          );

          // Pulsing tactical engagement ring for fleets actively fighting
          if (fl.status === 'Engaged') {
            const pulse = 0.55 + 0.45 * Math.sin(animTime * 5.2 + fl.phase * 6);
            ctx.strokeStyle = `rgba(248, 113, 113, ${(0.45 + pulse * 0.45).toFixed(2)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(sx, sy, shipScale + 4.5 + pulse * 3, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Selection / parent empire halo
          if (isSelectedFleet || isEmpireSelected) {
            ctx.strokeStyle = isSelectedFleet ? '#ffffff' : `${emp.color}cc`;
            ctx.lineWidth = isSelectedFleet ? 2.0 : 1.2;
            ctx.beginPath();
            ctx.arc(sx, sy, shipScale + (isSelectedFleet ? 5.5 : 3.5), 0, Math.PI * 2);
            ctx.stroke();
          }

          // Military warship delta chevron silhouette
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(angle);

          // Dark crisp contrast halo
          ctx.fillStyle = 'rgba(4, 7, 17, 0.92)';
          ctx.beginPath();
          ctx.moveTo(shipScale * 1.45, 0);
          ctx.lineTo(-shipScale * 1.05, shipScale * 0.96);
          ctx.lineTo(-shipScale * 0.45, 0);
          ctx.lineTo(-shipScale * 1.05, -shipScale * 0.96);
          ctx.closePath();
          ctx.fill();

          // Empire-colored warship hull
          ctx.fillStyle = fl.status === 'Refitting' ? '#94a3b8' : emp.color;
          ctx.strokeStyle = isSelectedFleet ? '#ffffff' : '#f8fafc';
          ctx.lineWidth = isSelectedFleet ? 1.45 : 0.9;
          ctx.beginPath();
          ctx.moveTo(shipScale * 1.25, 0);
          ctx.lineTo(-shipScale * 0.88, shipScale * 0.78);
          ctx.lineTo(-shipScale * 0.38, 0);
          ctx.lineTo(-shipScale * 0.88, -shipScale * 0.78);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Engine thruster glow pip
          ctx.fillStyle = fl.status === 'Engaged' ? '#fca5a5' : '#bae6fd';
          ctx.beginPath();
          ctx.arc(-shipScale * 0.52, 0, Math.max(1.1, shipScale * 0.22), 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();

          // Compact tactical power label when selected or zoomed in
          if (isSelectedFleet || normZoom >= 0.92) {
            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const tag =
              fl.power >= 1000 ? `${(fl.power / 1000).toFixed(1)}k` : `${fl.power}`;
            ctx.strokeStyle = 'rgba(3, 6, 15, 0.92)';
            ctx.lineWidth = 2.6;
            ctx.strokeText(tag, sx, sy - shipScale - 3);
            ctx.fillStyle = isSelectedFleet ? '#ffffff' : '#e2e8f0';
            ctx.fillText(tag, sx, sy - shipScale - 3);
          }

          nextHitTargets.push({
            type: 'fleet',
            id: fl.id,
            sx,
            sy,
            r: Math.max(7.5, shipScale + 3.5),
          });
        }
        ctx.restore();
      }
      };
      // Armies on the ground: a pennant beside the star, once there is room for one
      if (layers.militaryFleets && (normZoom >= 0.55 || selection?.type === 'army')) {
        const drawn = new Map<string, number>();
        for (const a of groundArmies) {
          const chosen = selection?.type === 'army' && selection.id === a.id;
          if (!chosen && normZoom < 0.55) continue;
          const at = projById.get(a.systemId)?.p3, color = empireMap.get(a.empireId)?.color;
          if (!at || !color) continue;
          const key = `${a.systemId}|${a.empireId}`, n = drawn.get(key) ?? 0;
          if (n && !chosen) continue;
          const side = [...drawn.keys()].filter((k) => k.startsWith(`${a.systemId}|`) && k !== key).length;
          drawn.set(key, n + 1);
          const k = Math.min(1.5, 0.75 + normZoom * 0.45), x = at.sx + (9 + side * 11) * k, y = at.sy - 5 * k, h = 14 * k, w = 9 * k;
          ctx.save();
          ctx.lineWidth = 3 * k;
          ctx.strokeStyle = 'rgba(4, 7, 17, 0.9)';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y - h);
          ctx.stroke();
          ctx.lineWidth = 1.1 * k;
          ctx.strokeStyle = chosen ? '#ffffff' : '#e2e8f0';
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x, y - h);
          ctx.lineTo(x + w, y - h + 1.2 * k);
          ctx.lineTo(x + w * 0.68, y - h * 0.72);
          ctx.lineTo(x + w, y - h * 0.5);
          ctx.lineTo(x, y - h * 0.44);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.strokeStyle = a.status === 'Occupying' ? '#f87171' : 'rgba(4, 7, 17, 0.9)';
          if (chosen) ctx.strokeStyle = '#ffffff';
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          nextHitTargets.push({ type: 'army', id: a.id, sx: x + w / 2, sy: y - h * 0.7, r: 6 * k });
        }
      }
      if (!still) drawFleets(animTime);
      drawOn(2);

      // 9. Battle markers in the current epoch
      if (layers.battles && snapshot && snapshot.battleSystemIds.length > 0) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        const br = normZoom < OVERVIEW_ZOOM ? 8 : 12;
        const marked: { sx: number; sy: number }[] = [];
        for (const bsid of snapshot.battleSystemIds) {
          const item = projById.get(bsid);
          if (!item) continue;
          // One mark stands for a cluster of battles too close together to tell apart
          if (marked.some((m) => Math.hypot(m.sx - item.p3.sx, m.sy - item.p3.sy) < br * 2)) continue;
          marked.push(item.p3);
          ctx.beginPath();
          ctx.arc(item.p3.sx, item.p3.sy, br, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(item.p3.sx - br * 0.65, item.p3.sy - br * 0.65);
          ctx.lineTo(item.p3.sx + br * 0.65, item.p3.sy + br * 0.65);
          ctx.moveTo(item.p3.sx + br * 0.65, item.p3.sy - br * 0.65);
          ctx.lineTo(item.p3.sx - br * 0.65, item.p3.sy + br * 0.65);
          ctx.stroke();
        }
      }

      // 10. Stellaris-Style Auto-Fitted Nation / Union Emblems & Names + Hierarchy Region Labels
      if (layers.regionLabels && !regionMap) {
        const written: Box[] = [];
        // 10a. Emblems & Auto-Fitted Names centered inside each empire or union bloc's borders
        if (layers.empires && activeBorders.length > 0) {
          const labelMeta = new Map<
            string,
            { subtitle?: string; accentColor: string; emblemEmp?: Empire; selected: boolean; dimmed: boolean }
          >();
          const labelInputs: LabelInput[] = [];
          // Named groups are labelled themselves; on a scale, the nations are what readers look for
          const labelled = lensMap && !lensMap.named ? empireBorders : activeBorders;
          for (const border of labelled) {
            if (border.coEmpireIds && border.coEmpireIds.length >= 2) continue;
            const lpData = border.labelPlacement;
            if (!lpData) continue;

            let name: string;
            if (lensMap?.named) {
              const entry = lensMap.legend.find((l) => l.key === border.empireId);
              if (!entry || entry.key === 'other') continue;
              name = entry.label;
              labelMeta.set(border.empireId, { accentColor: entry.color, selected: false, dimmed: false });
            } else if (isUnionsMode) {
              const uMeta = unionData.metaMap.get(border.empireId);
              const emblemEmp = uMeta && empireMap.get(uMeta.emblemEmpireId);
              if (!uMeta || !emblemEmp) continue;
              name = uMeta.name;
              labelMeta.set(border.empireId, {
                subtitle: uMeta.isAligned ? uMeta.subtitle : undefined,
                accentColor: uMeta.color,
                emblemEmp,
                selected:
                  selection?.type === (uMeta.kind === 'federation' ? 'federation' : 'empire') &&
                  selection.id === uMeta.id,
                dimmed: !uMeta.isAligned,
              });
            } else {
              const emblemEmp = empireMap.get(border.empireId);
              if (!emblemEmp) continue;
              name = emblemEmp.name;
              labelMeta.set(border.empireId, {
                accentColor: emblemEmp.color,
                emblemEmp,
                selected: selection?.type === 'empire' && selection.id === emblemEmp.id,
                dimmed: false,
              });
            }

            const centerP = proj(lpData.x, lpData.y, 0);
            labelInputs.push({
              id: border.empireId,
              name: look.uppercase ? name.toUpperCase() : name,
              systemCount: border.systemCount,
              x: centerP.sx,
              y: centerP.sy,
              radius: lpData.inscribedRadius * centerP.scale * Math.max(0.42, tiltSquash),
              width: lpData.innerWidth * centerP.scale,
              pinned: labelMeta.get(border.empireId)!.selected,
            });
          }

          ctx.font = `500 100px ${look.font}`;
          const placedLabels = layoutLabels(labelInputs, {
            // Sized from the camera zoom alone, so perspective never upsets the ranking
            unitFont: camera.zoom * galaxy.radius * 0.13 * look.labelScale,
            unitSystems: galaxy.systems.length,
            minFont: 11,
            maxFont: 34 * look.labelScale,
            viewWidth: W,
            measure: (t) => ctx.measureText(t).width / 100,
          });

          // Smallest first, so the most important label ends up on top
          for (const pl of placedLabels.reverse()) {
            written.push(pl.box);
            const { subtitle, accentColor, emblemEmp, selected, dimmed } = labelMeta.get(pl.id)!;
            const labelAlpha = dimmed ? 0.62 : 0.96;

            if (pl.leader) {
              const edgeX = Math.max(pl.box.x0, Math.min(pl.box.x1, pl.leader.x));
              const edgeY = Math.max(pl.box.y0, Math.min(pl.box.y1, pl.leader.y));
              ctx.save();
              ctx.globalAlpha = labelAlpha;
              ctx.strokeStyle = accentColor;
              ctx.fillStyle = accentColor;
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(edgeX, edgeY);
              ctx.lineTo(pl.leader.x, pl.leader.y);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(pl.leader.x, pl.leader.y, 2.6, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            if (pl.emblemY !== null && emblemEmp && look.emblems) {
              drawEmpireEmblemOnCanvas(
                ctx,
                resolveEmpireEmblem(emblemEmp, speciesMap.get(emblemEmp.speciesId) ?? null),
                accentColor,
                pl.x,
                pl.emblemY,
                pl.emblemSize,
                labelAlpha
              );
            }

            ctx.save();
            ctx.globalAlpha = labelAlpha;
            ctx.font = `500 ${pl.fontSize.toFixed(1)}px ${look.font}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = fade(look.labelHalo, 0.92);
            ctx.lineWidth = Math.max(2, pl.fontSize * 0.13);
            ctx.shadowColor = fade(look.labelHalo, 0.95);
            ctx.shadowBlur = Math.max(4, pl.fontSize * 0.35);
            ctx.fillStyle = selected && look.sky ? '#ffffff' : fade(look.labelColor, 0.95);
            pl.lines.forEach((line, li) => {
              const ly = pl.firstLineY + li * pl.lineHeight;
              ctx.strokeText(line, pl.x, ly);
              ctx.fillText(line, pl.x, ly);
            });

            if (subtitle && pl.fontSize >= 13) {
              const subFont = Math.max(10, pl.fontSize * 0.58);
              const subY = pl.firstLineY + (pl.lines.length - 0.5) * pl.lineHeight + subFont * 0.75;
              ctx.font = `500 ${subFont.toFixed(1)}px ${look.font}`;
              ctx.lineWidth = Math.max(2, subFont * 0.14);
              ctx.fillStyle = `${accentColor}ee`;
              ctx.strokeText(subtitle, pl.x, subY);
              ctx.fillText(subtitle, pl.x, subY);
            }
            ctx.restore();
          }
        }

        drawWildNames(ctx, wildLand, look, (p) => {
          const q = proj(p.x, p.y, 0);
          return { x: q.sx, y: q.sy, scale: q.scale };
        }, written, normZoom > 0.75);

        // Where the roads out of the map lead
        if (exits.length) {
          ctx.save();
          ctx.font = `italic 500 ${(11.5 * look.labelScale).toFixed(1)}px ${look.font}`;
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 3;
          ctx.strokeStyle = fade(look.labelHalo, 0.9);
          ctx.fillStyle = fade(look.labelColor, 0.8);
          for (const e of exits) {
            if (!e.name) continue;
            const a = proj(e.from.x, e.from.y, e.from.z ?? 0);
            const b = proj(e.x, e.y, 0);
            const text = `To ${e.name}`;
            const w = ctx.measureText(text).width;
            // Names stay on the screen even when the place they point to does not
            const x = Math.max(8, Math.min(W - w - 8, b.sx - (b.sx < a.sx ? w + 6 : -6)));
            const y = Math.max(12, Math.min(H - 12, b.sy));
            const box = { x0: x - 3, x1: x + w + 3, y0: y - 9, y1: y + 9 };
            if (written.some((t) => box.x0 < t.x1 && t.x0 < box.x1 && box.y0 < t.y1 && t.y0 < box.y1)) continue;
            written.push(box);
            ctx.textAlign = 'left';
            ctx.strokeText(text, x, y);
            ctx.fillText(text, x, y);
          }
          ctx.restore();
        }

        // 10b. Hierarchy Region Labels (Zoom-dependent LOD)
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        const outlined = (text: string, x: number, y: number) => {
          ctx.strokeStyle = fade(look.labelHalo, 0.85);
          ctx.lineWidth = 3;
          ctx.strokeText(text, x, y);
          ctx.fillText(text, x, y);
        };

        if (layers.quadrants && normZoom < 0.72) {
          ctx.font = `600 15px ${look.font}`;
          for (const q of galaxy.quadrants) {
            const qp = proj(q.centroid.x, q.centroid.y, 0);
            ctx.fillStyle = q.color;
            outlined(q.name.toUpperCase(), qp.sx, qp.sy);
          }
        }

        if (layers.superSectors && normZoom >= 0.42 && normZoom < 1.15) {
          ctx.font = `600 11px ${look.font}`;
          ctx.fillStyle = fade(look.labelColor, 0.72);
          for (const ss of galaxy.superSectors) {
            const ssp = proj(ss.centroid.x, ss.centroid.y, 0);
            outlined(ss.name, ssp.sx, ssp.sy);
          }
        }

        if (layers.sectors && normZoom >= 0.75 && normZoom < 1.8) {
          ctx.font = `600 11px ${look.font}`;
          ctx.fillStyle = fade(look.labelColor, 0.66);
          for (const sec of galaxy.sectors) {
            const sp = proj(sec.centroid.x, sec.centroid.y, 0);
            outlined(sec.name, sp.sx, sp.sy);
          }
        }

        if (layers.subSectors && normZoom >= 1.35) {
          ctx.font = `500 10px ${look.font}`;
          ctx.fillStyle = fade(look.labelColor, 0.55);
          for (const sub of galaxy.subSectors) {
            const sp = proj(sub.centroid.x, sub.centroid.y, 0);
            outlined(sub.name, sp.sx, sp.sy);
          }
        }
      }

      // 11. The measured route, and the user's own markers on top of everything else
      if (route && route.length > 1) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        const path = new Path2D();
        route.forEach((id, i) => {
          const s = galaxy.systems.find((x) => x.id === id);
          if (!s) return;
          const p = proj(s.x, s.y, s.z ?? 0);
          if (i === 0) path.moveTo(p.sx, p.sy);
          else path.lineTo(p.sx, p.sy);
        });
        ctx.strokeStyle = fade(look.labelHalo, 0.9);
        ctx.lineWidth = 6;
        ctx.stroke(path);
        ctx.strokeStyle = look.capitalColor;
        ctx.lineWidth = 2.6;
        ctx.stroke(path);
        ctx.restore();
      }
      // Where the players have been, and where they are
      const party = layers.markers && formationFrameIndex === null ? galaxy.party : undefined;
      const partyAt = party && galaxy.systems.find((s) => s.id === party.systemId);
      if (party) {
        const way = party.journey.flatMap((id) => projById.get(id)?.p3 ?? []);
        ctx.save();
        ctx.lineJoin = 'round';
        const trail = new Path2D();
        way.forEach((p, i) => (i ? trail.lineTo(p.sx, p.sy) : trail.moveTo(p.sx, p.sy)));
        ctx.strokeStyle = fade(look.labelHalo, 0.8);
        ctx.lineWidth = 4.5;
        ctx.stroke(trail);
        ctx.setLineDash([2, 6]);
        ctx.lineCap = 'round';
        ctx.strokeStyle = MARKER_ICONS.party.color;
        ctx.lineWidth = 2.4;
        ctx.stroke(trail);
        ctx.restore();
      }
      markerHitTargetsRef.current = [];
      if (party && partyAt) {
        const p = proj(partyAt.x, partyAt.y, partyAt.z ?? 0);
        drawMarker(ctx, { id: 'party', x: 0, y: 0, systemId: null, icon: 'party', name: party.name, notes: '', color: MARKER_ICONS.party.color }, p.sx, p.sy, look, false, true);
      }
      if (layers.markers) {
        const pins = (galaxy.markers ?? []).map((m) => {
          const s = m.systemId ? galaxy.systems.find((x) => x.id === m.systemId) : undefined;
          return { m, p: proj(m.x, m.y, s?.z ?? 0) };
        });
        for (const { m, p } of pins.sort((a, b) => a.p.sy - b.p.sy)) {
          const chosen = selection?.type === 'marker' && selection.id === m.id;
          markerHitTargetsRef.current.push({ id: m.id, ...drawMarker(ctx, m, p.sx, p.sy, look, chosen, true) });
        }
      }

        fleetHitTargetsRef.current = nextHitTargets;
        coreHitTargetsRef.current = nextCoreHitTargets;
        ctx = screen;

        return (time) => {
          nextHitTargets = [];
          const lay = (layer: number) => {
            screen.setTransform(1, 0, 0, 1, 0, 0);
            screen.drawImage(still![layer].canvas, 0, 0);
            screen.setTransform(dpr, 0, 0, dpr, 0, 0);
          };
          lay(0);
          drawConvoys(time);
          lay(1);
          drawFleets(time);
          lay(2);
          fleetHitTargetsRef.current = nextHitTargets;
        };
      };

      const shouldAnimate =
        !isFleetsPaused &&
        formationFrameIndex === null &&
        ((layers.militaryFleets && activeFleets.length > 0) ||
          (layers.tradeFleets && activeTradeFleets.length > 0));

      if (!shouldAnimate) {
        renderScene(animElapsedRef.current);
        if (!moving) return;
        const settle = window.setTimeout(() => {
          dpr = sharp;
          fitCanvas();
          renderScene(animElapsedRef.current);
        }, SETTLED_MS);
        return () => window.clearTimeout(settle);
      }

      let rafId = 0;
      let prevNow = performance.now();
      const began = prevNow;
      let drawMoving: ((time: number) => void) | null = null;
      // Touch screens run on batteries, and ships this slow look the same at half the rate
      const pace = touch ? 30 : 0;
      let drawn = false;
      const tick = (now: number) => {
        rafId = window.requestAnimationFrame(tick);
        if (drawn && now - prevNow < pace) return;
        const dt = Math.min(0.1, Math.max(0, (now - prevNow) * 0.001));
        prevNow = now;
        // Nobody watches the ships behind an open window
        if (drawn && document.querySelector('.modal-backdrop')) return;
        animElapsedRef.current += dt;
        if (!drawn) {
          renderScene(animElapsedRef.current);
          drawn = true;
        } else if (drawMoving) {
          drawMoving(animElapsedRef.current);
        } else if (now - began > SETTLED_MS) {
          // The view has come to rest, so it pays to keep what does not move
          dpr = sharp;
          fitCanvas();
          const still = (stillRef.current ??= [0, 1, 2].map(() => document.createElement('canvas').getContext('2d')!));
          for (const l of still) if (l.canvas.width !== canvas.width || l.canvas.height !== canvas.height) [l.canvas.width, l.canvas.height] = [canvas.width, canvas.height];
          drawMoving = renderScene(animElapsedRef.current, still);
          drawMoving(animElapsedRef.current);
        }
      };
      rafId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(rafId);
    }, [
      galaxy,
      displayYear,
      layers,
      mapMode,
      selection,
      camera,
      size,
      hoveredSystemId,
      hoveredCoreId,
      laneStartId,
      formationFrameIndex,
      empireBorders,
      unionData,
      lensMap,
      regionMap,
      wildLand,
      showKey,
      style,
      route,
      activeFleets,
      groundArmies,
      activeTradeFleets,
      galaxyCores,
      isFleetsPaused,
    ]);

    // Mouse / Wheel Handlers
    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      cancelAnimationFrame(flight.current);
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = cameraRef.current;
      const worldBefore = unprojectToGalacticPlane(sx, sy, cam, size.width, size.height);

      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nextZoom = Math.max(0.11, Math.min(8, cam.zoom * factor));
      const nextCam: Camera3D = { ...cam, zoom: nextZoom };
      const worldAfter = unprojectToGalacticPlane(sx, sy, nextCam, size.width, size.height);

      setCamera({
        ...nextCam,
        x: cam.x + (worldBefore.x - worldAfter.x),
        y: cam.y + (worldBefore.y - worldAfter.y),
      });
    };

    const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
      cancelAnimationFrame(flight.current);
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      // Right-click or Shift+Left-click or Orbit toggle => 3D Orbit & Tilt!
      const isOrbit = e.button === 2 || e.shiftKey || orbitModeToggle;
      if (!isOrbit && e.button !== 0) return;

      if (!isOrbit && startGesture(sx, sy, false)) return;

      const cam = cameraRef.current;
      dragRef.current = {
        active: true,
        mode: isOrbit ? 'orbit' : 'pan',
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        camX: cam.x,
        camY: cam.y,
        startYaw: cam.yaw,
        startPitch: cam.pitch,
        startWorld: unprojectToGalacticPlane(sx, sy, cam, size.width, size.height),
      };
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (strokeRef.current || moveRef.current) {
        continueGesture(sx, sy, false);
        return;
      }
      if (dragRef.current.active) {
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          dragRef.current.moved = true;
        }
        if (dragRef.current.mode === 'orbit') {
          setCamera((prev) => ({
            ...prev,
            yaw: dragRef.current.startYaw + dx * 0.006,
            pitch: Math.max(0, Math.min(1.22, dragRef.current.startPitch + dy * 0.0055)),
          }));
        } else {
          // Pan aligned to current 3D yaw & pitch
          const cam = cameraRef.current;
          const cosY = Math.cos(cam.yaw);
          const sinY = Math.sin(cam.yaw);
          const cosP = Math.max(0.28, Math.cos(cam.pitch));
          const vx = -dx / cam.zoom;
          const vy = -dy / (cam.zoom * cosP);
          setCamera((prev) => ({
            ...prev,
            x: dragRef.current.camX + vx * cosY + vy * sinY,
            y: dragRef.current.camY - vx * sinY + vy * cosY,
          }));
        }
        setHoverInfo(null);
        return;
      }

      if (tool === 'paint-empire' && brushSize > 0) setGesture({ brush: { sx, sy } });

      const pin = findMarkerAtScreen(sx, sy);
      if (pin) {
        setHoveredSystemId(null);
        setHoveredCoreId(null);
        setHoverInfo({
          screenX: sx + 14,
          screenY: sy + 14,
          title: pin.name || MARKER_ICONS[pin.icon].label,
          subtitle: pin.secret ? `${MARKER_ICONS[pin.icon].label} · Secret` : MARKER_ICONS[pin.icon].label,
          extra: pin.notes.length > 140 ? `${pin.notes.slice(0, 140)}…` : pin.notes || undefined,
        });
        return;
      }

      // Check hovered physical Military Fleet or Trade Convoy first (when in select mode)
      if (tool === 'select') {
        const hitFleet = findFleetAtScreen(sx, sy, false);
        if (hitFleet?.type === 'fleet') {
          const fl = activeFleets.find((f) => f.id === hitFleet.id);
          const emp = fl ? galaxy.empires.find((em) => em.id === fl.empireId) : null;
          if (fl) {
            setHoveredSystemId(null);
            setHoveredCoreId(null);
            setHoverInfo({
              screenX: sx + 14,
              screenY: sy + 14,
              title: fl.name,
              subtitle: `${emp?.name ?? 'Unknown'} · ${fl.shipCount} warships · Power ${fl.power}`,
              extra: `${fl.status} · Upkeep: -${fl.upkeep.alloys.toFixed(1)} Al, -${fl.upkeep.energy.toFixed(1)} En, -${fl.upkeep.munitions.toFixed(1)} Mun`,
              hint: 'Click for fleet details',
            });
            return;
          }
        } else if (hitFleet?.type === 'army') {
          const a = galaxy.armies?.find((x) => x.id === hitFleet.id);
          if (a) {
            setHoveredSystemId(null);
            setHoveredCoreId(null);
            setHoverInfo({
              screenX: sx + 14, screenY: sy + 14, title: a.name,
              subtitle: `${galaxy.empires.find((em) => em.id === a.empireId)?.name ?? 'Unknown'} · ${formatPeople(a.troops)} soldiers`,
              extra: `${TROOPS[a.kind].label}, ${whereIs(galaxy, a)}`, hint: 'Click for army details',
            });
            return;
          }
        } else if (hitFleet?.type === 'tradeFleet') {
          const tf = activeTradeFleets.find((f) => f.id === hitFleet.id);
          const resMeta = tf ? RESOURCE_META[tf.resource] : null;
          if (tf && resMeta) {
            setHoveredSystemId(null);
            setHoveredCoreId(null);
            const fromEmp = galaxy.empires.find((em) => em.id === tf.fromEmpireId)?.name ?? '';
            const toEmp = galaxy.empires.find((em) => em.id === tf.toEmpireId)?.name ?? '';
            setHoverInfo({
              screenX: sx + 14,
              screenY: sy + 14,
              title: tf.name,
              subtitle: `${tf.cargoAmount.toFixed(1)} ${resMeta.label} · ${tf.freighters} freighters (${tf.hops} hops)`,
              extra: tf.isInterEmpire
                ? `${fromEmp} → ${toEmp} · Fuel -${tf.upkeep.energy.toFixed(1)} En`
                : `Domestic (${fromEmp}) · Fuel -${tf.upkeep.energy.toFixed(1)} En`,
              hint: 'Click for convoy details',
            });
            return;
          }
        }
      }

      const sys = findSystemAtScreen(sx, sy, false);
      if (sys) {
        setHoveredSystemId(sys.id);
        setHoveredCoreId(null);
        const holderIds = getSystemEmpires(sys);
        const holderNames = holderIds
          .map((id) => galaxy.empires.find((em) => em.id === id)?.name)
          .filter((n): n is string => !!n);
        const habCount = sys.planets.filter((p) => p.habitability >= 50).length;
        setHoverInfo({
          screenX: sx + 14,
          screenY: sy + 14,
          title: sys.name,
          subtitle: `${SPECTRAL_META[sys.spectralClass].label} · ${sys.planets.length} planets, ${habCount} habitable`,
          extra:
            holderNames.length >= 2
              ? `Shared System: ${holderNames.join(' · ')}`
              : holderNames.length === 1
              ? `Controlled by ${holderNames[0]}`
              : wildAt.has(sys.id)
              ? `${wildAt.get(sys.id)!.name} · ${WILD_KINDS[wildAt.get(sys.id)!.kind].label}`
              : 'Unclaimed Frontier',
          detail: lens && lensMap ? lensReadout(lensGalaxy, lens, lensMap, lensGalaxy === galaxy ? sys : lensGalaxy.systems.find((s) => s.id === sys.id) ?? sys) : regionMap ? `${regionMap.bandOf.has(sys.id) ? BANDS[regionMap.bandOf.get(sys.id)!].label : 'Beyond the rim'}, square ${gridRef(galaxy, sys)}` : undefined,
          hint: 'Double-click to open the system',
        });
        return;
      }

      // Check hovered Supermassive Black Hole / Galactic Core
      if (tool === 'select') {
        const hitCore = findCoreAtScreen(sx, sy, false);
        if (hitCore) {
          setHoveredSystemId(null);
          setHoveredCoreId(hitCore.id);
          if (selection?.type === 'core' && selection.id === hitCore.id) {
            setHoverInfo(null);
            return;
          }
          const displayGalaxyName = hitCore.isPrimary ? galaxy.name : hitCore.galaxyName;
          setHoverInfo({
            screenX: sx + 14,
            screenY: sy + 14,
            title: displayGalaxyName,
            subtitle: `${hitCore.name} · ${hitCore.massMillionsSolar.toFixed(1)}M M☉ SMBH`,
            extra:
              galaxyCores.length >= 2
                ? hitCore.isPrimary
                  ? 'Primary Nucleus'
                  : 'Companion Nucleus'
                : 'Supermassive Galactic Nucleus',
            hint: 'Click to select · Double-click to inspect galaxy',
          });
          return;
        }
      }

      setHoveredSystemId(null);
      setHoveredCoreId(null);
      setHoverInfo(null);
    };

    const handlePointAction = (sx: number, sy: number, isTouch: boolean) => {
      const sys = findSystemAtScreen(sx, sy, isTouch);
      const marker = findMarkerAtScreen(sx, sy, isTouch);

      if (tool === 'add-system') {
        onAddSystem(toWorld(sx, sy));
        return;
      }
      if (tool === 'marker') {
        if (marker) onSelect({ type: 'marker', id: marker.id });
        else if (sys) onAddMarker({ x: sys.x, y: sys.y }, sys.id);
        else onAddMarker(toWorld(sx, sy), null);
        return;
      }
      if (tool === 'delete') {
        if (marker) onDeleteItem({ type: 'marker', id: marker.id });
        else if (sys) onDeleteItem({ type: 'system', id: sys.id });
        return;
      }
      if (tool === 'measure') {
        if (sys) onMeasure(sys.id);
        return;
      }
      if (tool === 'move' || tool === 'paint-empire') return;
      if (marker && tool === 'select') {
        onSelect({ type: 'marker', id: marker.id });
        return;
      }

      if (tool === 'hyperlane') {
        if (sys) {
          if (!laneStartId) {
            setLaneStartId(sys.id);
          } else if (laneStartId === sys.id) {
            setLaneStartId(null);
          } else {
            onToggleHyperlane(laneStartId, sys.id);
            setLaneStartId(null);
          }
        }
        return;
      }

      // Clicking a physical Military Fleet or Trade Convoy selects it (unless clicking directly on a star core)
      const hitFleet = findFleetAtScreen(sx, sy, isTouch);
      if (hitFleet && (!sys || (hitFleet.type === 'army' && !isTouch))) {
        onSelect(hitFleet);
        return;
      }

      if (sys) {
        if (isTouch) {
          const now = Date.now();
          if (
            touchRef.current.lastTapSystemId === sys.id &&
            now - touchRef.current.lastTapTime < 380
          ) {
            touchRef.current.lastTapTime = 0;
            touchRef.current.lastTapSystemId = null;
            onSelect({ type: 'system', id: sys.id });
            onOpenSystem(sys.id);
            return;
          }
          touchRef.current.lastTapTime = now;
          touchRef.current.lastTapSystemId = sys.id;
        }
        onSelect({ type: 'system', id: sys.id });
        return;
      }

      // Clicking a Supermassive Black Hole selects the galactic core & displays Galaxy Name + Inspect
      const hitCore = findCoreAtScreen(sx, sy, isTouch);
      if (hitCore) {
        setHoverInfo(null);
        onSelect({ type: 'core', id: hitCore.id });
        return;
      }

      // Map-mode-aware click/tap on space:
      // Political -> nation (or cycles co-owners on cross-hatched systems),
      // Hierarchy -> visible quadrant / super-sector / sector / sub-sector,
      // Space -> overview (null)
      const cam = cameraRef.current;
      const w = unprojectToGalacticPlane(sx, sy, cam, size.width, size.height);
      const normZoom = cam.zoom * (galaxy.radius / 1000);
      const target = resolveSpaceClickTarget({
        worldPoint: w,
        normZoom,
        mapMode,
        layers,
        empireBorders,
        unionBorders: unionData.borders,
        quadrants: galaxy.quadrants,
        superSectors: galaxy.superSectors,
        sectors: galaxy.sectors,
        subSectors: galaxy.subSectors,
        currentSelection: selection,
      });
      onSelect(target);
    };

    const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (strokeRef.current || moveRef.current) {
        const box = e.currentTarget.getBoundingClientRect();
        finishGesture(e.clientX - box.left, e.clientY - box.top);
        return;
      }
      if (!dragRef.current.active) return;
      const wasMoved = dragRef.current.moved;
      const wasOrbit = dragRef.current.mode === 'orbit';
      dragRef.current.active = false;
      if (wasMoved || wasOrbit) return;

      const rect = e.currentTarget.getBoundingClientRect();
      handlePointAction(e.clientX - rect.left, e.clientY - rect.top, false);
    };

    const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
      cancelAnimationFrame(flight.current);
      const rect = e.currentTarget.getBoundingClientRect();
      const cam = cameraRef.current;
      if (e.touches.length === 1) {
        const t = e.touches[0];
        const sx = t.clientX - rect.left;
        const sy = t.clientY - rect.top;
        if (!orbitModeToggle && startGesture(sx, sy, true)) {
          touchRef.current.mode = 'tool';
          return;
        }
        touchRef.current.mode = 'pan';
        touchRef.current.moved = false;
        touchRef.current.startX = t.clientX;
        touchRef.current.startY = t.clientY;
        touchRef.current.camX = cam.x;
        touchRef.current.camY = cam.y;
        touchRef.current.pinchStartYaw = cam.yaw;
        touchRef.current.pinchStartPitch = cam.pitch;
      } else if (e.touches.length >= 2) {
        // A second finger means the user wants to zoom, not paint
        cancelGesture();
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const midX = (t1.clientX + t2.clientX) * 0.5 - rect.left;
        const midY = (t1.clientY + t2.clientY) * 0.5 - rect.top;
        const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const angle = Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX);
        const worldMid = unprojectToGalacticPlane(midX, midY, cam, size.width, size.height);

        touchRef.current.mode = 'pinch';
        touchRef.current.moved = true;
        touchRef.current.pinchStartDist = dist;
        touchRef.current.pinchStartZoom = cam.zoom;
        touchRef.current.pinchStartAngle = angle;
        touchRef.current.pinchStartYaw = cam.yaw;
        touchRef.current.pinchStartMidY = midY;
        touchRef.current.pinchStartPitch = cam.pitch;
        touchRef.current.pinchWorldX = worldMid.x;
        touchRef.current.pinchWorldY = worldMid.y;
      }
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (touchRef.current.mode === 'tool' && e.touches.length === 1) {
        continueGesture(e.touches[0].clientX - rect.left, e.touches[0].clientY - rect.top, true);
      } else if (touchRef.current.mode === 'pan' && e.touches.length === 1) {
        const t = e.touches[0];
        const dx = t.clientX - touchRef.current.startX;
        const dy = t.clientY - touchRef.current.startY;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          touchRef.current.moved = true;
        }
        if (orbitModeToggle) {
          setCamera((prev) => ({
            ...prev,
            yaw: touchRef.current.pinchStartYaw + dx * 0.007,
            pitch: Math.max(0, Math.min(1.22, touchRef.current.pinchStartPitch + dy * 0.006)),
          }));
          return;
        }
        const cam = cameraRef.current;
        const cosY = Math.cos(cam.yaw);
        const sinY = Math.sin(cam.yaw);
        const cosP = Math.max(0.28, Math.cos(cam.pitch));
        const vx = -dx / cam.zoom;
        const vy = -dy / (cam.zoom * cosP);
        setCamera((prev) => ({
          ...prev,
          x: touchRef.current.camX + vx * cosY + vy * sinY,
          y: touchRef.current.camY - vx * sinY + vy * cosY,
        }));
      } else if (touchRef.current.mode === 'pinch' && e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const angle = Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX);
        const scale = dist / touchRef.current.pinchStartDist;
        const nextZoom = Math.max(0.11, Math.min(8, touchRef.current.pinchStartZoom * scale));
        const deltaAngle = angle - touchRef.current.pinchStartAngle;
        setCamera((prev) => ({
          ...prev,
          zoom: nextZoom,
          yaw: touchRef.current.pinchStartYaw + deltaAngle * 0.65,
        }));
      }
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
      if (e.touches.length === 0) {
        if (touchRef.current.mode === 'tool' && e.changedTouches[0]) {
          const box = e.currentTarget.getBoundingClientRect();
          finishGesture(e.changedTouches[0].clientX - box.left, e.changedTouches[0].clientY - box.top);
          // Stops the browser from replaying the touch as a mouse click
          if (e.cancelable) e.preventDefault();
        }
        if (
          touchRef.current.mode === 'pan' &&
          !touchRef.current.moved &&
          !orbitModeToggle &&
          e.changedTouches[0]
        ) {
          const rect = e.currentTarget.getBoundingClientRect();
          const t = e.changedTouches[0];
          handlePointAction(t.clientX - rect.left, t.clientY - rect.top, true);
        }
        touchRef.current.mode = 'none';
      } else if (e.touches.length === 1 && touchRef.current.mode === 'pinch') {
        const t = e.touches[0];
        const cam = cameraRef.current;
        touchRef.current.mode = 'pan';
        touchRef.current.moved = true;
        touchRef.current.startX = t.clientX;
        touchRef.current.startY = t.clientY;
        touchRef.current.camX = cam.x;
        touchRef.current.camY = cam.y;
      }
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (tool !== 'select') return;
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const sys = findSystemAtScreen(sx, sy, false);
      if (sys) {
        onOpenSystem(sys.id);
        return;
      }
      const hitCore = findCoreAtScreen(sx, sy, false);
      if (hitCore) {
        onSelect({ type: 'core', id: hitCore.id });
        onOpenCoreModal(hitCore.id);
      }
    };

    const brushColor = galaxy.empires.find((e) => e.id === paintEmpireId)?.color ?? '#cbd5e1';
    const zoomPercent = Math.round(camera.zoom * 100);
    const is3D = camera.pitch > 0.1;

    // Floating on-map card when a supermassive black hole / galactic core is selected
    const selectedCore =
      formationFrameIndex === null && selection?.type === 'core'
        ? galaxyCores.find((c) => c.id === selection.id) ?? null
        : null;
    const selectedCorePos = selectedCore
      ? projectPoint3D(selectedCore.x, selectedCore.y, selectedCore.z, camera, size.width, size.height)
      : null;

    return (
      <div ref={containerRef} className="canvas-stage">
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => e.preventDefault()}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={(e) => {
            if (strokeRef.current) {
              const box = e.currentTarget.getBoundingClientRect();
              finishGesture(e.clientX - box.left, e.clientY - box.top);
            } else cancelGesture();
            dragRef.current.active = false;
            setHoveredSystemId(null);
            setHoveredCoreId(null);
            setHoverInfo(null);
          }}
          onDoubleClick={handleDoubleClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={() => {
            cancelGesture();
            touchRef.current.mode = 'none';
          }}
          style={{
            touchAction: 'none',
            cursor: orbitModeToggle
              ? 'move'
              : tool === 'move'
              ? 'move'
              : tool === 'paint-empire' || tool === 'add-system' || tool === 'marker' || tool === 'measure'
              ? 'crosshair'
              : tool === 'delete'
              ? 'not-allowed'
              : tool === 'hyperlane'
              ? 'cell'
              : hoveredCoreId
              ? 'pointer'
              : dragRef.current.active
              ? 'grabbing'
              : 'grab',
          }}
        />

        {/* Floating 3D Orbit / Tilt / Zoom Controls */}
        <div className="canvas-zoom-controls">
          <button
            className={`btn btn-icon ${is3D ? 'btn-active' : ''}`}
            style={{ fontSize: 11, fontWeight: 700 }}
            title={is3D ? 'Switch to Top-Down 2D' : 'Switch to 3D Perspective'}
            onClick={() =>
              setCamera((prev) => ({
                ...prev,
                pitch: prev.pitch > 0.1 ? 0 : DEFAULT_PITCH,
              }))
            }
          >
            {is3D ? '3D' : '2D'}
          </button>
          <button
            className={`btn btn-icon ${orbitModeToggle ? 'btn-active' : ''}`}
            style={{ fontSize: 13 }}
            aria-label="Drag to rotate"
            aria-pressed={orbitModeToggle}
            title="Drag to rotate (or use the right mouse button, or hold Shift)"
            onClick={() => setOrbitModeToggle((v) => !v)}
          >
            <RotateCw size={15} />
          </button>
          <button
            className="btn btn-icon"
            title="Zoom In"
            aria-label="Zoom In"
            onClick={() =>
              setCamera((prev) => ({ ...prev, zoom: Math.min(8, prev.zoom * 1.35) }))
            }
          >
            +
          </button>
          <button
            className="btn btn-icon"
            title="Zoom Out"
            aria-label="Zoom Out"
            onClick={() =>
              setCamera((prev) => ({ ...prev, zoom: Math.max(0.11, prev.zoom / 1.35) }))
            }
          >
            −
          </button>
        </div>

        {/* Top-left HUD: Galaxy Name + 1-click Map Mode Switcher + Fleet Motion Pause */}
        <div className="hud-top-left">
          <div className="hud-pill map-views">
            <strong className="hide-mobile hide-mid" style={{ color: '#e6eefc' }}>{galaxy.name}</strong>
            <span className="hide-mobile hide-mid" style={{ color: 'var(--border-strong)' }}>|</span>
            {VIEWS.map((v) => (
              <button
                key={v.id}
                className={`btn btn-sm hide-mobile ${mapMode === v.id ? 'btn-active' : ''}`}
                aria-pressed={mapMode === v.id}
                title={v.title}
                onClick={() => onSelectMapMode(v.id)}
              >
                {v.label}
              </button>
            ))}
            <select
              className={`select hud-select hide-mobile ${lens && lens !== 'divisions' ? 'is-on' : ''}`}
              aria-label="Color the map by"
              value={lens && lens !== 'divisions' ? lens : ''}
              onChange={(e) => onSelectMapMode((e.target.value || 'political') as MapMode)}
            >
              <option value="">Color by…</option>
              {LENS_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.lenses.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </optgroup>
              ))}
            </select>
            {/* On phones one list holds every view, which leaves the space to the map */}
            <select
              className="select hud-select show-mobile-inline"
              aria-label="Map view"
              value={mapMode}
              onChange={(e) => onSelectMapMode(e.target.value as MapMode)}
            >
              {mapMode === 'custom' && <option value="custom">Custom layers</option>}
              <optgroup label="Map">
                {VIEWS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </optgroup>
              {LENS_GROUPS.map((g) => (
                <optgroup key={g.label} label={`Color by: ${g.label.toLowerCase()}`}>
                  {g.lenses.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </optgroup>
              ))}
            </select>
            {(regionMap || lensMap) && (
              <button
                className={`btn btn-sm mobile-inline-only ${showKey ? 'btn-active' : ''}`}
                aria-pressed={showKey}
                onClick={() => setShowKey((v) => !v)}
              >
                Key
              </button>
            )}
            <span className="hide-mobile" style={{ color: 'var(--border-strong)' }}>|</span>
            <button
              className={`btn btn-sm ${isFleetsPaused ? 'btn-active' : ''}`}
              style={{
                borderColor: isFleetsPaused ? '#fbbf24' : undefined,
                color: isFleetsPaused ? '#fde68a' : undefined,
              }}
              title={
                isFleetsPaused
                  ? 'Resume military fleet and trade convoy movement'
                  : 'Pause military fleet and trade convoy movement'
              }
              aria-label={isFleetsPaused ? 'Resume fleet movements' : 'Pause fleet movements'}
              aria-pressed={isFleetsPaused}
              onClick={() => setIsFleetsPaused((v) => !v)}
            >
              {isFleetsPaused ? <Play size={11} /> : <Pause size={11} />}
              <span className="hide-mobile">{isFleetsPaused ? 'Fleets paused' : 'Pause fleets'}</span>
            </button>
            <span className="hide-mobile" style={{ color: 'var(--text-muted)' }}>
              {zoomPercent}%
            </span>
          </div>
          {children}
          {orbitModeToggle && (
            <div className="hud-pill" style={{ borderColor: '#4cc9f0', color: '#bae6fd' }}>
              3D Orbit Mode: Drag to rotate & tilt galaxy
            </div>
          )}
          {tool === 'hyperlane' && (
            <div className="hud-pill" style={{ borderColor: '#f59e0b', color: '#fde68a' }}>
              {laneStartId
                ? 'Tap a second star system to add/remove hyperlane'
                : 'Hyperlane Tool: Tap first star system'}
            </div>
          )}
          {TOOL_HINTS[tool] && tool !== 'measure' && (
            <div className="hud-pill" style={{ borderColor: '#4cc9f0', color: '#bae6fd' }}>
              {TOOL_HINTS[tool]}
            </div>
          )}
          {formationFrameIndex !== null && (
            <div className="hud-pill" style={{ borderColor: '#a78bfa', color: '#ddd6fe' }}>
              3D Gravity Formation · Step{' '}
              {galaxy.formationFrames[formationFrameIndex]?.step ?? 0} / {galaxy.config.simSteps}
            </div>
          )}
        </div>

        {/* Selected Black Hole Floating Popover (Galaxy Name + Inspect Button) */}
        {selectedCore && selectedCorePos && (
          <div
            className="core-selection-popover"
            style={{
              position: 'absolute',
              left: Math.max(16, Math.min(size.width - 252, selectedCorePos.sx + 24)),
              top: Math.max(66, Math.min(size.height - 138, selectedCorePos.sy - 56)),
              width: 236,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(8, 13, 28, 0.92)',
              border: '1px solid rgba(251, 191, 36, 0.55)',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.6), 0 0 18px rgba(251, 191, 36, 0.16)',
              backdropFilter: 'blur(10px)',
              zIndex: 25,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 4,
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#fbbf24',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: selectedCore.isPrimary ? '#fbbf24' : '#7dd3fc',
                    boxShadow: selectedCore.isPrimary
                      ? '0 0 6px #fbbf24'
                      : '0 0 6px #7dd3fc',
                  }}
                />
                {galaxyCores.length >= 2
                  ? selectedCore.isPrimary
                    ? 'Primary Core'
                    : 'Companion Core'
                  : 'Galactic Core'}
              </span>
              <button
                className="btn btn-icon"
                style={{ width: 20, height: 20, padding: 0 }}
                aria-label="Close black hole card"
                onClick={() => onSelect(null)}
              >
                <X size={12} />
              </button>
            </div>
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: '#f8fafc',
                lineHeight: 1.25,
              }}
            >
              {selectedCore.isPrimary ? galaxy.name : selectedCore.galaxyName}
            </div>
            <div style={{ fontSize: 11, color: '#98aecf', marginTop: 2 }}>
              {selectedCore.name} · {selectedCore.massMillionsSolar.toFixed(1)}M M☉
            </div>
            <div style={{ marginTop: 9, display: 'flex', gap: 6 }}>
              <button
                className="btn btn-sm btn-primary"
                style={{
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
                onClick={() => onOpenCoreModal(selectedCore.id)}
              >
                <Eye size={12} /> Inspect
              </button>
            </div>
          </div>
        )}

        {(gesture.brush || gesture.ghost) && (
          <svg className="gesture-overlay" width={size.width} height={size.height}>
            {gesture.stroke?.map((id) => {
              const s = galaxy.systems.find((x) => x.id === id);
              if (!s) return null;
              const p = projectPoint3D(s.x, s.y, s.z ?? 0, camera, size.width, size.height);
              return <circle key={id} cx={p.sx} cy={p.sy} r={7} fill="none" stroke={brushColor} strokeWidth={2.5} />;
            })}
            {gesture.brush && brushSize > 0 && (
              <ellipse
                cx={gesture.brush.sx}
                cy={gesture.brush.sy}
                {...brushEllipse(gesture.brush.sx, gesture.brush.sy)}
                fill={brushColor}
                fillOpacity={0.12}
                stroke={brushColor}
                strokeWidth={1.5}
              />
            )}
            {gesture.ghost && (
              <>
                <circle cx={gesture.ghost.sx} cy={gesture.ghost.sy} r={9} fill="none" stroke="#fde68a" strokeWidth={2} strokeDasharray="4 3" />
                <text x={gesture.ghost.sx + 14} y={gesture.ghost.sy + 4} fill="#fde68a" fontSize={12} stroke="#03060f" strokeWidth={3} paintOrder="stroke">
                  {gesture.ghost.label}
                </text>
              </>
            )}
          </svg>
        )}

        {lens && lensMap && formationFrameIndex === null && (
          <div className={`lens-legend ${showKey ? '' : 'hide-mobile'}`}>
            <strong>{divided ? `Divisions of ${divided.name}` : lens === 'divisions' ? 'Largest divisions of each nation' : LENSES.find((l) => l.id === lens)!.describes}</strong>
            {lens === 'divisions' && !divided && <span className="life-dim">Select a nation to list its divisions. Zoom in to see the smaller ones.</span>}
            {lensMap.legend.length === 0 && <span className="life-dim">Nothing to show in this galaxy yet.</span>}
            <ul>
              {legendRows.map((l) => (
                <li key={l.key}>
                  <span className="color-dot" style={{ background: l.color }} />
                  <span>{l.label}</span>
                  <span className="life-dim">{l.systems}</span>
                </li>
              ))}
            </ul>
            <span className="life-dim">
              {legendRows.length > 0 ? 'Star systems in each group' : 'Hover over a star to see who runs it'}{lens !== 'divisions' && displayYear < galaxy.currentYear ? `. Shows Year ${galaxy.currentYear}, not the replay` : ''}
            </span>
          </div>
        )}

        {/* Hover Tooltip */}
        {hoverInfo && (
          <div
            className="map-tooltip"
            style={{
              left: Math.min(size.width - 250, hoverInfo.screenX),
              top: Math.min(size.height - 90, hoverInfo.screenY),
            }}
          >
            <div style={{ fontWeight: 700, color: '#fff' }}>{hoverInfo.title}</div>
            <div style={{ color: '#98aecf', marginTop: 2 }}>{hoverInfo.subtitle}</div>
            {hoverInfo.extra && (
              <div style={{ color: 'var(--accent)', marginTop: 2, fontSize: 11 }}>{hoverInfo.extra}</div>
            )}
            {hoverInfo.detail && <div style={{ marginTop: 2, fontSize: 11 }}>{hoverInfo.detail}</div>}
            {hoverInfo.hint && (
              <div style={{ color: 'var(--text-muted)', marginTop: 3, fontSize: 11 }}>{hoverInfo.hint}</div>
            )}
          </div>
        )}
      </div>
    );
  }
);
