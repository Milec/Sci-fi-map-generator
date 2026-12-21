import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { RESOURCE_META } from '../sim/economy';
import { getSnapshotForYear } from '../sim/generator';
import { pointInPolygon } from '../sim/hierarchy';
import { getSystemBorderShares, getSystemEmpires } from '../sim/ownership';
import { SPECTRAL_META } from '../sim/systems';
import { computeEmpireBorders } from './empireBorders';
import type {
  EditorTool,
  GalaxyData,
  LayerVisibility,
  MapMode,
  SelectionTarget,
  StarSystem,
  Vec2,
} from '../types/galaxy';

export interface GalaxyCanvasHandle {
  focusPoint: (x: number, y: number, targetZoom?: number) => void;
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
  onSelectMapMode: (mode: MapMode) => void;
  onSelect: (target: SelectionTarget) => void;
  onOpenSystem: (systemId: string) => void;
  onPaintSystem: (systemId: string, empireId: string | null) => void;
  onToggleHyperlane: (fromId: string, toId: string) => void;
}

interface HoverInfo {
  screenX: number;
  screenY: number;
  title: string;
  subtitle: string;
  extra?: string;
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

const FOCAL = 2300;
const DEFAULT_PITCH = 0.74; // ~42° dramatic 3D perspective
const DEFAULT_YAW = -0.35;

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
      onPaintSystem,
      onToggleHyperlane,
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
      mode: 'none' | 'pan' | 'pinch';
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

    const [laneStartId, setLaneStartId] = useState<string | null>(null);
    const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
    const [hoveredSystemId, setHoveredSystemId] = useState<string | null>(null);
    const [size, setSize] = useState({ width: 900, height: 640 });
    const [orbitModeToggle, setOrbitModeToggle] = useState(false);

    // Memoize Stellaris-style continuous organic empire borders for current timeline year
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
        }
      );
    }, [galaxy.systems, galaxy.snapshots, galaxy.currentYear, displayYear]);

    // Background deep-space starfield
    const bgStarsRef = useRef<{ x: number; y: number; r: number; a: number }[]>([]);
    if (bgStarsRef.current.length === 0) {
      const stars: { x: number; y: number; r: number; a: number }[] = [];
      let s = 1337;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 360; i++) {
        stars.push({
          x: rand(),
          y: rand(),
          r: rand() * 1.4 + 0.3,
          a: rand() * 0.55 + 0.15,
        });
      }
      bgStarsRef.current = stars;
    }

    useImperativeHandle(ref, () => ({
      focusPoint(x: number, y: number, targetZoom?: number) {
        setCamera((prev) => ({
          ...prev,
          x,
          y,
          zoom: targetZoom ?? Math.max(prev.zoom, 1.15),
        }));
      },
      resetView() {
        const minDim = Math.min(size.width, size.height);
        const fitZoom = Math.max(0.24, (minDim * 0.48) / galaxy.radius);
        setCamera({
          x: 0,
          y: 0,
          zoom: fitZoom,
          yaw: DEFAULT_YAW,
          pitch: DEFAULT_PITCH,
        });
      },
      zoomBy(factor: number) {
        setCamera((prev) => ({
          ...prev,
          zoom: Math.max(0.16, Math.min(8, prev.zoom * factor)),
        }));
      },
      exportPNG() {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        return canvas.toDataURL('image/png');
      },
    }));

    // Observe container resize
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            setSize({ width: Math.floor(width), height: Math.floor(height) });
          }
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    // Fit galaxy on first mount or new galaxy seed
    useEffect(() => {
      if (size.width > 0 && size.height > 0) {
        const minDim = Math.min(size.width, size.height);
        const fitZoom = Math.max(0.24, (minDim * 0.48) / galaxy.radius);
        setCamera((prev) => ({ ...prev, x: 0, y: 0, zoom: fitZoom }));
      }
      setLaneStartId(null);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [galaxy.config.seed, galaxy.radius]);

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

    // Main 3D Render Effect
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(size.width * dpr);
      canvas.height = Math.floor(size.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const W = size.width;
      const H = size.height;
      const proj = (wx: number, wy: number, wz = 0) => projectPoint3D(wx, wy, wz, camera, W, H);

      // 1. Deep space backdrop
      ctx.fillStyle = '#040711';
      ctx.fillRect(0, 0, W, H);

      // Parallax background stars shifting with yaw & pan
      for (const st of bgStarsRef.current) {
        const px =
          ((st.x * W - camera.x * 0.025 + camera.yaw * 140) % W + W) % W;
        const py =
          ((st.y * H - camera.y * 0.025 + camera.pitch * 90) % H + H) % H;
        ctx.fillStyle = `rgba(198, 220, 255, ${st.a})`;
        ctx.beginPath();
        ctx.arc(px, py, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Projected 3D Galactic Core Glow & Equatorial Disk Halo
      const coreP = proj(0, 0, 0);
      const diskRx = galaxy.radius * 1.06 * coreP.scale;
      const diskRy = Math.max(12, diskRx * Math.cos(camera.pitch));
      ctx.save();
      ctx.translate(coreP.sx, coreP.sy);
      ctx.scale(1, Math.max(0.22, Math.cos(camera.pitch)));
      const coreGrad = ctx.createRadialGradient(0, 0, 8 * coreP.scale, 0, 0, diskRx);
      coreGrad.addColorStop(0, 'rgba(255, 240, 200, 0.36)');
      coreGrad.addColorStop(0.15, 'rgba(130, 178, 255, 0.16)');
      coreGrad.addColorStop(0.55, 'rgba(56, 84, 168, 0.07)');
      coreGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, diskRx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Subtle concentric galactic plane rings when in 3D tilted view
      if (camera.pitch > 0.15) {
        ctx.strokeStyle = 'rgba(110, 148, 224, 0.045)';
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
        const stride = frame.positions.length === galaxy.systems.length * 3 ? 3 : 2;

        // Gravity field vectors
        ctx.strokeStyle = 'rgba(76, 201, 240, 0.24)';
        ctx.lineWidth = 1.2;
        for (const gf of galaxy.gravityField) {
          const mag = Math.hypot(gf.ax, gf.ay);
          if (mag < 1e-4) continue;
          const len = Math.min(55, Math.log1p(mag * 45) * 18);
          const p0 = proj(gf.x, gf.y, 0);
          const p1 = proj(gf.x + (gf.ax / mag) * len, gf.y + (gf.ay / mag) * len, 0);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.stroke();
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

          ctx.strokeStyle = 'rgba(120, 195, 255, 0.4)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(pPrev.sx, pPrev.sy);
          ctx.lineTo(pCur.sx, pCur.sy);
          ctx.stroke();

          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(pCur.sx, pCur.sy, Math.max(1.8, 2.8 * Math.sqrt(pCur.scale)), 0, Math.PI * 2);
          ctx.fill();
        }

        // Core SMBH
        ctx.fillStyle = '#000';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(coreP.sx, coreP.sy, Math.max(5, 11 * coreP.scale), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        return;
      }

      // Resolve timeline snapshot
      const snapshot = getSnapshotForYear(galaxy, displayYear);
      const isLiveYear = displayYear >= galaxy.currentYear;
      const getSystemOwner = (sys: StarSystem): string | null =>
        isLiveYear ? sys.empireId : snapshot?.systemOwners[sys.id] ?? null;

      const empireMap = new Map(galaxy.empires.map((e) => [e.id, e]));
      const systemMap = new Map(galaxy.systems.map((s) => [s.id, s]));

      // 3. Nebulae (soft atmospheric clouds)
      if (layers.nebulae) {
        for (const neb of galaxy.nebulae) {
          const np = proj(neb.x, neb.y, 0);
          const r = neb.radius * np.scale;
          if (r < 2) continue;
          const g = ctx.createRadialGradient(np.sx, np.sy, r * 0.1, np.sx, np.sy, r);
          g.addColorStop(0, `${neb.color}22`);
          g.addColorStop(0.55, `${neb.color}0d`);
          g.addColorStop(1, `${neb.color}00`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(np.sx, np.sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4. Stellaris-Style Continuous Organic Empire Borders (propagated from each claimed star, pushing naturally!)
      if (layers.empires && empireBorders.length > 0) {
        for (const border of empireBorders) {
          const emp = empireMap.get(border.empireId);
          if (!emp) continue;

          // Project all contour loops and find the largest contiguous loop in WORLD space
          // (so the label layout is 100% static relative to the borders, independent of camera angle!)
          const projectedLoops: ProjectedPoint[][] = [];
          let bestWorldLoop: Vec2[] | null = null;
          let bestWorldArea = -1;

          for (const loop of border.loops) {
            if (loop.length < 3) continue;
            projectedLoops.push(loop.map((pt) => proj(pt.x, pt.y, 0)));

            let area = 0;
            for (let i = 0; i < loop.length; i++) {
              const a = loop[i];
              const b = loop[(i + 1) % loop.length];
              area += a.x * b.y - b.x * a.y;
            }
            const absArea = Math.abs(area) * 0.5;
            if (absArea > bestWorldArea) {
              bestWorldArea = absArea;
              bestWorldLoop = loop;
            }
          }

          if (projectedLoops.length === 0) continue;

          ctx.beginPath();
          for (const pLoop of projectedLoops) {
            ctx.moveTo(pLoop[0].sx, pLoop[0].sy);
            for (let i = 1; i < pLoop.length; i++) {
              ctx.lineTo(pLoop[i].sx, pLoop[i].sy);
            }
            ctx.closePath();
          }

          // Translucent continuous territory fill
          ctx.fillStyle = `${emp.color}22`;
          ctx.fill('evenodd');

          // Nation Name painted statically onto the 3D galactic plane inside its borders
          if (layers.regionLabels && bestWorldLoop && bestWorldArea > 4500) {
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            let sumX = 0;
            let sumY = 0;
            for (const pt of bestWorldLoop) {
              if (pt.x < minX) minX = pt.x;
              if (pt.x > maxX) maxX = pt.x;
              if (pt.y < minY) minY = pt.y;
              if (pt.y > maxY) maxY = pt.y;
              sumX += pt.x;
              sumY += pt.y;
            }
            const worldW = maxX - minX;
            const worldH = maxY - minY;
            const worldCx = sumX / bestWorldLoop.length;
            const worldCy = sumY / bestWorldLoop.length;

            if (worldW > 75 && worldH > 45) {
              const upper = emp.name.toUpperCase();
              const words = upper.split(/\s+/);
              let lines: string[] = [upper];
              if (words.length >= 2 && worldH > worldW * 0.36) {
                const mid = Math.ceil(words.length / 2);
                lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
              }

              // Compute local tangent basis on the z=0 galactic plane so text stays baked onto the borders!
              const oP = proj(worldCx, worldCy, 0);
              const xP = proj(worldCx + 100, worldCy, 0);
              const yP = proj(worldCx, worldCy + 100, 0);

              ctx.save();
              ctx.clip('evenodd');
              ctx.transform(
                (xP.sx - oP.sx) / 100,
                (xP.sy - oP.sy) / 100,
                (yP.sx - oP.sx) / 100,
                (yP.sy - oP.sy) / 100,
                oP.sx,
                oP.sy
              );

              ctx.font = '800 100px Inter, sans-serif';
              const maxLineW100 = Math.max(...lines.map((ln) => ctx.measureText(ln).width), 1);
              const sizeByW = ((worldW * 0.78) / maxLineW100) * 100;
              const sizeByH = (worldH * 0.58) / (lines.length * 1.12);
              const worldFontSize = Math.max(18, Math.min(120, Math.min(sizeByW, sizeByH)));

              ctx.font = `800 ${worldFontSize.toFixed(1)}px Inter, sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              const lineHeight = worldFontSize * 1.1;
              const startY = -((lines.length - 1) * lineHeight) * 0.5;

              // High-contrast readable off-white with crisp dark outline against any nation color
              ctx.strokeStyle = 'rgba(4, 7, 17, 0.88)';
              ctx.lineWidth = Math.max(3, worldFontSize * 0.14);
              ctx.lineJoin = 'round';
              ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';

              for (let li = 0; li < lines.length; li++) {
                const ly = startY + li * lineHeight;
                ctx.strokeText(lines[li], 0, ly);
                ctx.fillText(lines[li], 0, ly);
              }
              ctx.restore();
            }
          }

          // Re-trace border for crisp outer glow + frontier stroke
          ctx.beginPath();
          for (const pLoop of projectedLoops) {
            ctx.moveTo(pLoop[0].sx, pLoop[0].sy);
            for (let i = 1; i < pLoop.length; i++) {
              ctx.lineTo(pLoop[i].sx, pLoop[i].sy);
            }
            ctx.closePath();
          }

          // Soft outer border glow
          ctx.strokeStyle = `${emp.color}28`;
          ctx.lineWidth = 4.2;
          ctx.lineJoin = 'round';
          ctx.stroke();

          // Crisp continuous Stellaris frontier line
          ctx.strokeStyle = `${emp.color}cc`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      // 5. Strict Zoom-LOD Hierarchy Borders (never stack all 4 tiers loudly at once!)
      if (layers.subSectors && camera.zoom >= 1.05) {
        const alpha = Math.min(0.42, (camera.zoom - 1.05) * 0.6 + 0.16);
        ctx.strokeStyle = `rgba(148, 179, 232, ${alpha})`;
        ctx.lineWidth = 0.9;
        ctx.setLineDash([4, 5]);
        for (const sub of galaxy.subSectors) {
          traceSmoothProjectedPolygon(ctx, sub.polygon, camera, W, H);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      if (layers.sectors && camera.zoom >= 0.52 && camera.zoom < 1.65) {
        const alpha = camera.zoom < 1.15 ? 0.42 : 0.22;
        ctx.strokeStyle = `rgba(125, 175, 255, ${alpha})`;
        ctx.lineWidth = 1.1;
        for (const sec of galaxy.sectors) {
          traceSmoothProjectedPolygon(ctx, sec.polygon, camera, W, H);
          ctx.stroke();
        }
      }

      if (layers.superSectors && camera.zoom < 1.1) {
        const alpha = camera.zoom < 0.62 ? 0.42 : 0.2;
        ctx.strokeStyle = `rgba(147, 197, 253, ${alpha})`;
        ctx.lineWidth = 1.35;
        for (const ss of galaxy.superSectors) {
          traceSmoothProjectedPolygon(ctx, ss.polygon, camera, W, H);
          ctx.stroke();
        }
      }

      if (layers.quadrants && camera.zoom < 0.78) {
        const qAlpha = camera.zoom < 0.5 ? '75' : '30';
        ctx.lineWidth = 1.8;
        for (const q of galaxy.quadrants) {
          traceSmoothProjectedPolygon(ctx, q.polygon, camera, W, H);
          ctx.strokeStyle = `${q.color}${qAlpha}`;
          ctx.stroke();
        }
      }

      // Highlight selected region polygon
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
          const len = Math.min(58, Math.log1p(mag * 45) * 20);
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

      // 7. 3D Hyperlanes connecting star systems in 3D space
      if (layers.hyperlanes) {
        for (const lane of galaxy.hyperlanes) {
          const a = projById.get(lane.from);
          const b = projById.get(lane.to);
          if (!a || !b) continue;
          const oa = getSystemOwner(a.sys);
          const ob = getSystemOwner(b.sys);
          const sharedEmp = oa && oa === ob ? empireMap.get(oa) : null;

          if (sharedEmp && layers.empires) {
            ctx.strokeStyle = `${sharedEmp.color}55`;
            ctx.lineWidth = lane.isMajor ? 1.25 : 0.85;
          } else {
            ctx.strokeStyle = lane.isMajor
              ? 'rgba(130, 176, 245, 0.2)'
              : 'rgba(110, 145, 205, 0.11)';
            ctx.lineWidth = lane.isMajor ? 0.95 : 0.65;
          }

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

      // 8. Depth-Sorted 3D Star Systems (back-to-front painter's order!)
      if (layers.stars) {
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

          const r = Math.max(1.8, sys.radius * Math.pow(p3.scale, 0.62) * 1.45);

          // Subtle tactical 3D elevation stem connecting elevated stars to galactic equatorial plane
          if (showStems && Math.abs(p3.sy - pPlane.sy) > 5) {
            ctx.strokeStyle = ownerEmp
              ? `${ownerEmp.color}2e`
              : 'rgba(148, 179, 232, 0.13)';
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.moveTo(pPlane.sx, pPlane.sy);
            ctx.lineTo(p3.sx, p3.sy);
            ctx.stroke();
          }

          // Star outer glow
          const glowR = r * 3.1;
          const glow = ctx.createRadialGradient(p3.sx, p3.sy, r * 0.2, p3.sx, p3.sy, glowR);
          glow.addColorStop(0, `${meta.glow}cc`);
          glow.addColorStop(1, `${meta.glow}00`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p3.sx, p3.sy, glowR, 0, Math.PI * 2);
          ctx.fill();

          // Star core
          ctx.fillStyle = sys.spectralClass === 'BlackHole' ? '#090514' : meta.color;
          ctx.beginPath();
          ctx.arc(p3.sx, p3.sy, r, 0, Math.PI * 2);
          ctx.fill();

          if (sys.spectralClass === 'BlackHole') {
            ctx.strokeStyle = '#c084fc';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }

          // Segmented multi-color ring on shared / contested multi-nation star systems
          const coOwnerIds = isLiveYear
            ? getSystemEmpires(sys)
            : snapshot?.systemCoOwners?.[sys.id] ?? (ownerId ? [ownerId] : []);
          if (layers.empires && coOwnerIds.length >= 2) {
            const segR = r + 4.4;
            const step = (Math.PI * 2) / coOwnerIds.length;
            coOwnerIds.forEach((cid, idx) => {
              const cEmp = empireMap.get(cid);
              if (!cEmp) return;
              ctx.strokeStyle = cEmp.color;
              ctx.lineWidth = 2.0;
              ctx.beginPath();
              ctx.arc(p3.sx, p3.sy, segR, idx * step + 0.14, (idx + 1) * step - 0.14);
              ctx.stroke();
            });
          } else if (ownerEmp && layers.starNationHalos) {
            // Individual nation halo ring around single-owner stars (toggleable, off by default)
            ctx.strokeStyle = ownerEmp.color;
            ctx.lineWidth = isCapital ? 2.2 : 1.2;
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r + (isCapital ? 5.2 : 2.8), 0, Math.PI * 2);
            ctx.stroke();
          }

          // Selection / Hover / Lane start reticle
          if (isSelected || isHovered || isLaneStart) {
            ctx.strokeStyle = isLaneStart ? '#f59e0b' : '#4cc9f0';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(p3.sx, p3.sy, r + 7.5, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Star label at close zoom (or capitals at mid zoom)
          if (
            layers.starLabels &&
            (camera.zoom >= 1.1 || (isCapital && camera.zoom >= 0.5) || isSelected)
          ) {
            ctx.font = `${isCapital ? '600 ' : ''}11px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = isCapital ? '#fef08a' : '#dbeafe';
            ctx.fillText(sys.name, p3.sx, p3.sy + r + 5);
          }
        }
      }

      // 9. Battle markers in the current epoch
      if (layers.battles && snapshot && snapshot.battleSystemIds.length > 0) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        for (const bsid of snapshot.battleSystemIds) {
          const item = projById.get(bsid);
          if (!item) continue;
          const br = 12;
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

      // 10. Region & Empire Labels (Zoom-dependent LOD)
      if (layers.regionLabels) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        if (layers.quadrants && camera.zoom < 0.72) {
          ctx.font = '700 13px Inter, sans-serif';
          for (const q of galaxy.quadrants) {
            const qp = proj(q.centroid.x, q.centroid.y, 0);
            ctx.fillStyle = `${q.color}cc`;
            ctx.fillText(q.name.toUpperCase(), qp.sx, qp.sy);
          }
        }

        if (layers.superSectors && camera.zoom >= 0.42 && camera.zoom < 1.15) {
          ctx.font = '600 11px Inter, sans-serif';
          ctx.fillStyle = 'rgba(191, 219, 254, 0.72)';
          for (const ss of galaxy.superSectors) {
            const ssp = proj(ss.centroid.x, ss.centroid.y, 0);
            ctx.fillText(ss.name, ssp.sx, ssp.sy);
          }
        }

        if (layers.sectors && camera.zoom >= 0.75 && camera.zoom < 1.8) {
          ctx.font = '600 11px Inter, sans-serif';
          ctx.fillStyle = 'rgba(148, 197, 255, 0.72)';
          for (const sec of galaxy.sectors) {
            const sp = proj(sec.centroid.x, sec.centroid.y, 0);
            ctx.fillText(sec.name, sp.sx, sp.sy);
          }
        }

        if (layers.subSectors && camera.zoom >= 1.35) {
          ctx.font = '500 10px Inter, sans-serif';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
          for (const sub of galaxy.subSectors) {
            const sp = proj(sub.centroid.x, sub.centroid.y, 0);
            ctx.fillText(sub.name, sp.sx, sp.sy);
          }
        }
      }

      // Galactic Core SMBH visual
      ctx.fillStyle = '#03050b';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.82)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, Math.max(4.5, 9 * Math.sqrt(coreP.scale)), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Suppress unused warning for diskRy
      void diskRy;
      void systemMap;
    }, [
      galaxy,
      displayYear,
      layers,
      selection,
      camera,
      size,
      hoveredSystemId,
      laneStartId,
      formationFrameIndex,
      empireBorders,
    ]);

    // Mouse / Wheel Handlers
    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = cameraRef.current;
      const worldBefore = unprojectToGalacticPlane(sx, sy, cam, size.width, size.height);

      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nextZoom = Math.max(0.16, Math.min(8, cam.zoom * factor));
      const nextCam: Camera3D = { ...cam, zoom: nextZoom };
      const worldAfter = unprojectToGalacticPlane(sx, sy, nextCam, size.width, size.height);

      setCamera({
        ...nextCam,
        x: cam.x + (worldBefore.x - worldAfter.x),
        y: cam.y + (worldBefore.y - worldAfter.y),
      });
    };

    const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      // Right-click or Shift+Left-click or Orbit toggle => 3D Orbit & Tilt!
      const isOrbit = e.button === 2 || e.shiftKey || orbitModeToggle;
      if (!isOrbit && e.button !== 0) return;

      if (!isOrbit && tool === 'paint-empire') {
        const sys = findSystemAtScreen(sx, sy, false);
        if (sys) {
          onPaintSystem(sys.id, paintEmpireId);
          return;
        }
      }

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

      const sys = findSystemAtScreen(sx, sy, false);
      if (sys) {
        setHoveredSystemId(sys.id);
        const holderIds = getSystemEmpires(sys);
        const holderNames = holderIds
          .map((id) => galaxy.empires.find((em) => em.id === id)?.name)
          .filter((n): n is string => !!n);
        const habCount = sys.planets.filter((p) => p.habitability >= 50).length;
        setHoverInfo({
          screenX: sx + 14,
          screenY: sy + 14,
          title: sys.name,
          subtitle: `${SPECTRAL_META[sys.spectralClass].label} · ${sys.planets.length} planets (${habCount} hab)`,
          extra:
            holderNames.length >= 2
              ? `Shared System: ${holderNames.join(' · ')}`
              : holderNames.length === 1
              ? `Controlled by ${holderNames[0]}`
              : 'Unclaimed Frontier',
        });
      } else {
        setHoveredSystemId(null);
        setHoverInfo(null);
      }
    };

    const handlePointAction = (sx: number, sy: number, isTouch: boolean) => {
      const sys = findSystemAtScreen(sx, sy, isTouch);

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

      if (tool === 'paint-empire') {
        if (sys) onPaintSystem(sys.id, paintEmpireId);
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

      // Region hit test on galactic plane
      const w = unprojectToGalacticPlane(sx, sy, cameraRef.current, size.width, size.height);
      const z = cameraRef.current.zoom;
      if (z >= 1.25) {
        const sub = galaxy.subSectors.find((s) => pointInPolygon(w, s.polygon));
        if (sub) {
          onSelect({ type: 'subSector', id: sub.id });
          return;
        }
      }
      if (z >= 0.65) {
        const sec = galaxy.sectors.find((s) => pointInPolygon(w, s.polygon));
        if (sec) {
          onSelect({ type: 'sector', id: sec.id });
          return;
        }
      }
      if (z >= 0.38) {
        const ss = galaxy.superSectors.find((s) => pointInPolygon(w, s.polygon));
        if (ss) {
          onSelect({ type: 'superSector', id: ss.id });
          return;
        }
      }
      const quad = galaxy.quadrants.find((q) => pointInPolygon(w, q.polygon));
      if (quad) {
        onSelect({ type: 'quadrant', id: quad.id });
      } else {
        onSelect(null);
      }
    };

    const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const wasMoved = dragRef.current.moved;
      const wasOrbit = dragRef.current.mode === 'orbit';
      dragRef.current.active = false;
      if (wasMoved || wasOrbit) return;

      const rect = e.currentTarget.getBoundingClientRect();
      handlePointAction(e.clientX - rect.left, e.clientY - rect.top, false);
    };

    const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const cam = cameraRef.current;
      if (e.touches.length === 1) {
        const t = e.touches[0];
        const sx = t.clientX - rect.left;
        const sy = t.clientY - rect.top;
        if (!orbitModeToggle && tool === 'paint-empire') {
          const sys = findSystemAtScreen(sx, sy, true);
          if (sys) onPaintSystem(sys.id, paintEmpireId);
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
      if (touchRef.current.mode === 'pan' && e.touches.length === 1) {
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
        if (tool === 'paint-empire') {
          const sys = findSystemAtScreen(t.clientX - rect.left, t.clientY - rect.top, true);
          if (sys) onPaintSystem(sys.id, paintEmpireId);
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
        const nextZoom = Math.max(0.16, Math.min(8, touchRef.current.pinchStartZoom * scale));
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
      const rect = e.currentTarget.getBoundingClientRect();
      const sys = findSystemAtScreen(e.clientX - rect.left, e.clientY - rect.top, false);
      if (sys) {
        onOpenSystem(sys.id);
      }
    };

    const zoomPercent = Math.round(camera.zoom * 100);
    const is3D = camera.pitch > 0.1;
    const lodLabel =
      camera.zoom < 0.45
        ? 'Quadrant / Super Sector'
        : camera.zoom < 0.95
        ? 'Sector / Empire'
        : 'Sub-Sector / Systems';

    return (
      <div ref={containerRef} className="canvas-stage">
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => e.preventDefault()}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            dragRef.current.active = false;
            setHoverInfo(null);
          }}
          onDoubleClick={handleDoubleClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={() => {
            touchRef.current.mode = 'none';
          }}
          style={{
            touchAction: 'none',
            cursor: orbitModeToggle
              ? 'move'
              : tool === 'paint-empire'
              ? 'crosshair'
              : tool === 'hyperlane'
              ? 'cell'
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
            title="Toggle Drag-to-Orbit 3D (or Right-Click / Shift+Drag)"
            onClick={() => setOrbitModeToggle((v) => !v)}
          >
            ⟳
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
              setCamera((prev) => ({ ...prev, zoom: Math.max(0.16, prev.zoom / 1.35) }))
            }
          >
            −
          </button>
        </div>

        {/* Top-left HUD: Galaxy Name + 1-click Map Mode Switcher */}
        <div className="hud-top-left">
          <div className="hud-pill" style={{ gap: 6 }}>
            <strong style={{ color: '#e6eefc' }}>{galaxy.name}</strong>
            <span style={{ color: 'var(--border-strong)' }}>|</span>
            <button
              className={`btn btn-sm ${mapMode === 'political' ? 'btn-active' : ''}`}
              style={{ height: 22, padding: '0 7px', fontSize: 10 }}
              onClick={() => onSelectMapMode('political')}
            >
              Political
            </button>
            <button
              className={`btn btn-sm ${mapMode === 'hierarchy' ? 'btn-active' : ''}`}
              style={{ height: 22, padding: '0 7px', fontSize: 10 }}
              onClick={() => onSelectMapMode('hierarchy')}
            >
              Hierarchy
            </button>
            <button
              className={`btn btn-sm ${mapMode === 'space' ? 'btn-active' : ''}`}
              style={{ height: 22, padding: '0 7px', fontSize: 10 }}
              onClick={() => onSelectMapMode('space')}
            >
              Space
            </button>
            <span className="hide-mobile" style={{ color: 'var(--text-muted)', fontSize: 10 }}>
              {zoomPercent}%
            </span>
          </div>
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
          {tool === 'paint-empire' && (
            <div className="hud-pill" style={{ borderColor: '#4cc9f0', color: '#bae6fd' }}>
              Territory Brush: Tap star systems to assign ownership
            </div>
          )}
          {formationFrameIndex !== null && (
            <div className="hud-pill" style={{ borderColor: '#a78bfa', color: '#ddd6fe' }}>
              3D Gravity Formation · Step{' '}
              {galaxy.formationFrames[formationFrameIndex]?.step ?? 0} / {galaxy.config.simSteps}
            </div>
          )}
        </div>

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
              <div style={{ color: '#4cc9f0', marginTop: 2, fontSize: 10 }}>{hoverInfo.extra}</div>
            )}
            <div style={{ color: '#62779b', marginTop: 3, fontSize: 10 }}>
              Double-click to open System View
            </div>
          </div>
        )}
      </div>
    );
  }
);
