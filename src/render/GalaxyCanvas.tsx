import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { getSnapshotForYear } from '../sim/generator';
import { pointInPolygon } from '../sim/hierarchy';
import { SPECTRAL_META } from '../sim/systems';
import type {
  EditorTool,
  GalaxyData,
  LayerVisibility,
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
  selection: SelectionTarget;
  tool: EditorTool;
  paintEmpireId: string | null;
  formationFrameIndex: number | null;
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

function drawPolygonPath(ctx: CanvasRenderingContext2D, poly: Vec2[]) {
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i].x, poly[i].y);
  }
  ctx.closePath();
}

export const GalaxyCanvas = React.forwardRef<GalaxyCanvasHandle, GalaxyCanvasProps>(
  function GalaxyCanvas(
    {
      galaxy,
      displayYear,
      layers,
      selection,
      tool,
      paintEmpireId,
      formationFrameIndex,
      onSelect,
      onOpenSystem,
      onPaintSystem,
      onToggleHyperlane,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);

    const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 0.34 });
    const cameraRef = useRef(camera);
    cameraRef.current = camera;

    const dragRef = useRef<{
      active: boolean;
      moved: boolean;
      startX: number;
      startY: number;
      camX: number;
      camY: number;
    }>({ active: false, moved: false, startX: 0, startY: 0, camX: 0, camY: 0 });

    const touchRef = useRef<{
      mode: 'none' | 'pan' | 'pinch';
      moved: boolean;
      startX: number;
      startY: number;
      camX: number;
      camY: number;
      pinchStartDist: number;
      pinchStartZoom: number;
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
      pinchStartZoom: 0.34,
      pinchWorldX: 0,
      pinchWorldY: 0,
      lastTapTime: 0,
      lastTapSystemId: null,
    });

    const [laneStartId, setLaneStartId] = useState<string | null>(null);
    const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
    const [hoveredSystemId, setHoveredSystemId] = useState<string | null>(null);
    const [size, setSize] = useState({ width: 900, height: 640 });

    // Background static decorative stars
    const bgStarsRef = useRef<{ x: number; y: number; r: number; a: number }[]>([]);
    if (bgStarsRef.current.length === 0) {
      const stars: { x: number; y: number; r: number; a: number }[] = [];
      let s = 1337;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 320; i++) {
        stars.push({
          x: rand(),
          y: rand(),
          r: rand() * 1.3 + 0.3,
          a: rand() * 0.55 + 0.15,
        });
      }
      bgStarsRef.current = stars;
    }

    useImperativeHandle(ref, () => ({
      focusPoint(x: number, y: number, targetZoom?: number) {
        setCamera((prev) => ({
          x,
          y,
          zoom: targetZoom ?? Math.max(prev.zoom, 1.15),
        }));
      },
      resetView() {
        const minDim = Math.min(size.width, size.height);
        const fitZoom = Math.max(0.22, (minDim * 0.44) / galaxy.radius);
        setCamera({ x: 0, y: 0, zoom: fitZoom });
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

    // Fit galaxy nicely on first mount or galaxy change
    useEffect(() => {
      if (size.width > 0 && size.height > 0) {
        const minDim = Math.min(size.width, size.height);
        const fitZoom = Math.max(0.22, (minDim * 0.44) / galaxy.radius);
        setCamera({ x: 0, y: 0, zoom: fitZoom });
      }
      setLaneStartId(null);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [galaxy.config.seed, galaxy.radius]);

    // Coordinate transforms
    const screenToWorld = (sx: number, sy: number): Vec2 => {
      const cam = cameraRef.current;
      return {
        x: (sx - size.width / 2) / cam.zoom + cam.x,
        y: (sy - size.height / 2) / cam.zoom + cam.y,
      };
    };

    const findSystemAt = (wx: number, wy: number, isTouch = false): StarSystem | null => {
      const screenRadius = isTouch ? 24 : 14;
      const hitRadius = Math.max(10, screenRadius / cameraRef.current.zoom);
      let best: StarSystem | null = null;
      let bestD2 = hitRadius * hitRadius;
      for (const sys of galaxy.systems) {
        const d2 = (sys.x - wx) ** 2 + (sys.y - wy) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = sys;
        }
      }
      return best;
    };

    // Main Render Effect
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(size.width * dpr);
      canvas.height = Math.floor(size.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Deep space backdrop
      ctx.fillStyle = '#050812';
      ctx.fillRect(0, 0, size.width, size.height);

      // Distant background stars (parallax)
      for (const st of bgStarsRef.current) {
        const px = ((st.x * size.width - camera.x * 0.03) % size.width + size.width) % size.width;
        const py = ((st.y * size.height - camera.y * 0.03) % size.height + size.height) % size.height;
        ctx.fillStyle = `rgba(195, 218, 255, ${st.a})`;
        ctx.beginPath();
        ctx.arc(px, py, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(size.width / 2, size.height / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);

      // 2. Galactic Core Glow & Disk Aura
      const coreGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, galaxy.radius * 1.05);
      coreGrad.addColorStop(0, 'rgba(255, 240, 200, 0.36)');
      coreGrad.addColorStop(0.14, 'rgba(130, 175, 255, 0.16)');
      coreGrad.addColorStop(0.55, 'rgba(56, 84, 168, 0.06)');
      coreGrad.addColorStop(1, 'rgba(5, 8, 18, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, galaxy.radius * 1.05, 0, Math.PI * 2);
      ctx.fill();

      // === GRAVITY FORMATION REPLAY MODE ===
      if (formationFrameIndex !== null && galaxy.formationFrames.length > 0) {
        const clamped = Math.max(0, Math.min(galaxy.formationFrames.length - 1, formationFrameIndex));
        const frame = galaxy.formationFrames[clamped];
        const prevFrame = galaxy.formationFrames[Math.max(0, clamped - 1)];

        // Draw gravity field vectors softly underneath
        ctx.strokeStyle = 'rgba(76, 201, 240, 0.22)';
        ctx.lineWidth = 1.4 / camera.zoom;
        for (const gf of galaxy.gravityField) {
          const mag = Math.hypot(gf.ax, gf.ay);
          if (mag < 1e-4) continue;
          const len = Math.min(55, Math.log1p(mag * 45) * 18);
          const dx = (gf.ax / mag) * len;
          const dy = (gf.ay / mag) * len;
          ctx.beginPath();
          ctx.moveTo(gf.x, gf.y);
          ctx.lineTo(gf.x + dx, gf.y + dy);
          ctx.stroke();
        }

        // Draw proto-stars & velocity trails
        for (let i = 0; i < frame.positions.length; i += 2) {
          const x = frame.positions[i];
          const y = frame.positions[i + 1];
          const px = prevFrame.positions[i];
          const py = prevFrame.positions[i + 1];

          ctx.strokeStyle = 'rgba(120, 195, 255, 0.35)';
          ctx.lineWidth = 1.5 / camera.zoom;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
          ctx.stroke();

          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(x, y, Math.max(2.2, 2.8 / Math.sqrt(camera.zoom)), 0, Math.PI * 2);
          ctx.fill();
        }

        // Supermassive Black Hole core marker
        ctx.fillStyle = '#000';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5 / camera.zoom;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.restore();
        return;
      }

      // Resolve timeline snapshot
      const snapshot = getSnapshotForYear(galaxy, displayYear);
      const isLiveYear = displayYear >= galaxy.currentYear;
      const getSystemOwner = (sys: StarSystem): string | null =>
        isLiveYear ? sys.empireId : snapshot?.systemOwners[sys.id] ?? null;

      const empireMap = new Map(galaxy.empires.map((e) => [e.id, e]));
      const systemMap = new Map(galaxy.systems.map((s) => [s.id, s]));

      // 3. Nebulae
      if (layers.nebulae) {
        for (const neb of galaxy.nebulae) {
          const g = ctx.createRadialGradient(neb.x, neb.y, neb.radius * 0.08, neb.x, neb.y, neb.radius);
          g.addColorStop(0, `${neb.color}40`);
          g.addColorStop(0.55, `${neb.color}18`);
          g.addColorStop(1, `${neb.color}00`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(neb.x, neb.y, neb.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4. Empire Territories (Sub-sector fill for majority-owned sub-sectors + system territory auras)
      if (layers.empires) {
        // Soft aura around each owned star system
        for (const sys of galaxy.systems) {
          const ownerId = getSystemOwner(sys);
          if (!ownerId) continue;
          const emp = empireMap.get(ownerId);
          if (!emp) continue;
          const r = 56;
          const g = ctx.createRadialGradient(sys.x, sys.y, 4, sys.x, sys.y, r);
          g.addColorStop(0, `${emp.color}44`);
          g.addColorStop(0.65, `${emp.color}22`);
          g.addColorStop(1, `${emp.color}00`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sys.x, sys.y, r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Sub-sector political tint where an empire controls >= 50% of systems
        for (const sub of galaxy.subSectors) {
          if (sub.polygon.length < 3 || sub.systemIds.length === 0) continue;
          const counts = new Map<string, number>();
          for (const sid of sub.systemIds) {
            const s = systemMap.get(sid);
            if (!s) continue;
            const owner = getSystemOwner(s);
            if (owner) counts.set(owner, (counts.get(owner) ?? 0) + 1);
          }
          let topEmp: string | null = null;
          let topCount = 0;
          for (const [eid, cnt] of counts) {
            if (cnt > topCount) {
              topCount = cnt;
              topEmp = eid;
            }
          }
          if (topEmp && topCount >= Math.ceil(sub.systemIds.length * 0.5)) {
            const emp = empireMap.get(topEmp);
            if (emp) {
              drawPolygonPath(ctx, sub.polygon);
              ctx.fillStyle = `${emp.color}1e`;
              ctx.fill();
              ctx.strokeStyle = `${emp.color}55`;
              ctx.lineWidth = 1.2 / camera.zoom;
              ctx.stroke();
            }
          }
        }
      }

      // 5. Hierarchy Borders (Sub-Sectors -> Sectors -> Super Sectors -> Quadrants)
      if (layers.subSectors && camera.zoom >= 0.45) {
        const alpha = Math.min(0.45, (camera.zoom - 0.45) * 0.55);
        ctx.strokeStyle = `rgba(148, 179, 232, ${alpha})`;
        ctx.lineWidth = 0.85 / camera.zoom;
        ctx.setLineDash([4 / camera.zoom, 4 / camera.zoom]);
        for (const sub of galaxy.subSectors) {
          drawPolygonPath(ctx, sub.polygon);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      if (layers.sectors && camera.zoom >= 0.25) {
        const alpha = Math.min(0.55, 0.2 + camera.zoom * 0.28);
        ctx.strokeStyle = `rgba(125, 175, 255, ${alpha})`;
        ctx.lineWidth = 1.15 / camera.zoom;
        for (const sec of galaxy.sectors) {
          drawPolygonPath(ctx, sec.polygon);
          ctx.stroke();
        }
      }

      if (layers.superSectors) {
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.52)';
        ctx.lineWidth = 1.8 / camera.zoom;
        for (const ss of galaxy.superSectors) {
          drawPolygonPath(ctx, ss.polygon);
          ctx.stroke();
        }
      }

      if (layers.quadrants) {
        ctx.lineWidth = 2.6 / camera.zoom;
        for (const q of galaxy.quadrants) {
          drawPolygonPath(ctx, q.polygon);
          ctx.strokeStyle = `${q.color}99`;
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
          drawPolygonPath(ctx, poly);
          ctx.fillStyle = 'rgba(76, 201, 240, 0.12)';
          ctx.fill();
          ctx.strokeStyle = '#4cc9f0';
          ctx.lineWidth = 3 / camera.zoom;
          ctx.stroke();
        }
      }

      // 6. Gravity Vector Field Overlay
      if (layers.gravityVectors) {
        ctx.strokeStyle = 'rgba(76, 201, 240, 0.55)';
        ctx.fillStyle = 'rgba(76, 201, 240, 0.75)';
        ctx.lineWidth = 1.3 / camera.zoom;
        for (const gf of galaxy.gravityField) {
          const mag = Math.hypot(gf.ax, gf.ay);
          if (mag < 1e-4) continue;
          const len = Math.min(58, Math.log1p(mag * 45) * 20);
          const ux = gf.ax / mag;
          const uy = gf.ay / mag;
          const ex = gf.x + ux * len;
          const ey = gf.y + uy * len;

          ctx.beginPath();
          ctx.moveTo(gf.x, gf.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          // Arrowhead
          const head = 5 / Math.sqrt(camera.zoom);
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - ux * head - uy * head * 0.5, ey - uy * head + ux * head * 0.5);
          ctx.lineTo(ex - ux * head + uy * head * 0.5, ey - uy * head - ux * head * 0.5);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 7. Hyperlanes
      if (layers.hyperlanes) {
        for (const lane of galaxy.hyperlanes) {
          const a = systemMap.get(lane.from);
          const b = systemMap.get(lane.to);
          if (!a || !b) continue;
          const oa = getSystemOwner(a);
          const ob = getSystemOwner(b);
          const sharedEmp = oa && oa === ob ? empireMap.get(oa) : null;

          if (sharedEmp && layers.empires) {
            ctx.strokeStyle = `${sharedEmp.color}88`;
            ctx.lineWidth = (lane.isMajor ? 1.8 : 1.15) / camera.zoom;
          } else {
            ctx.strokeStyle = lane.isMajor
              ? 'rgba(130, 176, 245, 0.34)'
              : 'rgba(110, 145, 205, 0.2)';
            ctx.lineWidth = (lane.isMajor ? 1.35 : 0.85) / camera.zoom;
          }

          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // 8. Star Systems
      if (layers.stars) {
        for (const sys of galaxy.systems) {
          const meta = SPECTRAL_META[sys.spectralClass];
          const ownerId = getSystemOwner(sys);
          const ownerEmp = ownerId ? empireMap.get(ownerId) : null;
          const isCapital = ownerEmp
            ? (isLiveYear ? sys.isCapital : snapshot?.empireCapitals[ownerEmp.id] === sys.id)
            : false;
          const isSelected = selection?.type === 'system' && selection.id === sys.id;
          const isHovered = hoveredSystemId === sys.id;
          const isLaneStart = laneStartId === sys.id;
          const r = Math.max(2.1, sys.radius / Math.pow(camera.zoom, 0.35));

          // Star outer glow
          const glowR = r * 3.1;
          const glow = ctx.createRadialGradient(sys.x, sys.y, r * 0.2, sys.x, sys.y, glowR);
          glow.addColorStop(0, `${meta.glow}cc`);
          glow.addColorStop(1, `${meta.glow}00`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(sys.x, sys.y, glowR, 0, Math.PI * 2);
          ctx.fill();

          // Star core
          ctx.fillStyle = sys.spectralClass === 'BlackHole' ? '#090514' : meta.color;
          ctx.beginPath();
          ctx.arc(sys.x, sys.y, r, 0, Math.PI * 2);
          ctx.fill();

          if (sys.spectralClass === 'BlackHole') {
            ctx.strokeStyle = '#c084fc';
            ctx.lineWidth = 1.4 / camera.zoom;
            ctx.stroke();
          }

          // Empire ring around owned stars
          if (ownerEmp && layers.empires) {
            ctx.strokeStyle = ownerEmp.color;
            ctx.lineWidth = (isCapital ? 2.4 : 1.25) / camera.zoom;
            ctx.beginPath();
            ctx.arc(sys.x, sys.y, r + (isCapital ? 5.5 : 3) / camera.zoom, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Selection / Hover / Lane start reticle
          if (isSelected || isHovered || isLaneStart) {
            ctx.strokeStyle = isLaneStart ? '#f59e0b' : '#4cc9f0';
            ctx.lineWidth = 2 / camera.zoom;
            ctx.beginPath();
            ctx.arc(sys.x, sys.y, r + 8 / camera.zoom, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Star label at close zoom (or capitals at mid zoom)
          if (layers.starLabels && (camera.zoom >= 1.15 || (isCapital && camera.zoom >= 0.55) || isSelected)) {
            ctx.font = `${isCapital ? '600 ' : ''}${Math.max(9, 11) / camera.zoom}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = isCapital ? '#fef08a' : '#dbeafe';
            ctx.fillText(sys.name, sys.x, sys.y + r + 5 / camera.zoom);
          }
        }
      }

      // 9. Battle markers in the current epoch
      if (layers.battles && snapshot && snapshot.battleSystemIds.length > 0) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.2 / camera.zoom;
        for (const bsid of snapshot.battleSystemIds) {
          const s = systemMap.get(bsid);
          if (!s) continue;
          const br = 13 / camera.zoom;
          ctx.beginPath();
          ctx.arc(s.x, s.y, br, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(s.x - br * 0.7, s.y - br * 0.7);
          ctx.lineTo(s.x + br * 0.7, s.y + br * 0.7);
          ctx.moveTo(s.x + br * 0.7, s.y - br * 0.7);
          ctx.lineTo(s.x - br * 0.7, s.y + br * 0.7);
          ctx.stroke();
        }
      }

      // 10. Region & Empire Labels (Zoom-dependent LOD)
      if (layers.regionLabels) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Quadrant labels (far zoom)
        if (layers.quadrants && camera.zoom < 0.75) {
          ctx.font = `700 ${16 / camera.zoom}px Inter, sans-serif`;
          for (const q of galaxy.quadrants) {
            ctx.fillStyle = `${q.color}d8`;
            ctx.fillText(q.name.toUpperCase(), q.centroid.x, q.centroid.y);
          }
        }

        // Super Sector labels (mid-far zoom)
        if (layers.superSectors && camera.zoom >= 0.38 && camera.zoom < 1.15) {
          ctx.font = `600 ${12 / camera.zoom}px Inter, sans-serif`;
          ctx.fillStyle = 'rgba(191, 219, 254, 0.72)';
          for (const ss of galaxy.superSectors) {
            ctx.fillText(ss.name, ss.centroid.x, ss.centroid.y);
          }
        }

        // Sector labels (mid zoom)
        if (layers.sectors && camera.zoom >= 0.72 && camera.zoom < 1.8) {
          ctx.font = `600 ${11 / camera.zoom}px Inter, sans-serif`;
          ctx.fillStyle = 'rgba(148, 197, 255, 0.72)';
          for (const sec of galaxy.sectors) {
            ctx.fillText(sec.name, sec.centroid.x, sec.centroid.y);
          }
        }

        // Sub-Sector labels (close zoom)
        if (layers.subSectors && camera.zoom >= 1.35) {
          ctx.font = `500 ${10 / camera.zoom}px Inter, sans-serif`;
          ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
          for (const sub of galaxy.subSectors) {
            ctx.fillText(sub.name, sub.centroid.x, sub.centroid.y);
          }
        }

        // Empire names at their territory centroid
        if (layers.empires && camera.zoom >= 0.28 && camera.zoom < 1.55) {
          const empCoords = new Map<string, { sx: number; sy: number; n: number }>();
          for (const sys of galaxy.systems) {
            const owner = getSystemOwner(sys);
            if (!owner) continue;
            const cur = empCoords.get(owner) ?? { sx: 0, sy: 0, n: 0 };
            cur.sx += sys.x;
            cur.sy += sys.y;
            cur.n++;
            empCoords.set(owner, cur);
          }
          ctx.font = `700 ${13 / camera.zoom}px Inter, sans-serif`;
          for (const [eid, acc] of empCoords) {
            if (acc.n < 2) continue;
            const emp = empireMap.get(eid);
            if (!emp) continue;
            const cx = acc.sx / acc.n;
            const cy = acc.sy / acc.n;
            ctx.strokeStyle = 'rgba(5, 8, 18, 0.85)';
            ctx.lineWidth = 3.5 / camera.zoom;
            ctx.strokeText(emp.name, cx, cy);
            ctx.fillStyle = emp.color;
            ctx.fillText(emp.name, cx, cy);
          }
        }
      }

      // Galactic Core SMBH visual
      ctx.fillStyle = '#03050b';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
      ctx.lineWidth = 2 / camera.zoom;
      ctx.beginPath();
      ctx.arc(0, 0, 9 / Math.pow(camera.zoom, 0.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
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
    ]);

    // Mouse / Wheel Handlers
    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const worldBefore = screenToWorld(sx, sy);

      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      const nextZoom = Math.max(0.16, Math.min(8, cameraRef.current.zoom * factor));

      const nextCamX = worldBefore.x - (sx - size.width / 2) / nextZoom;
      const nextCamY = worldBefore.y - (sy - size.height / 2) / nextZoom;
      setCamera({ x: nextCamX, y: nextCamY, zoom: nextZoom });
    };

    const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (tool === 'paint-empire') {
        const w = screenToWorld(sx, sy);
        const sys = findSystemAt(w.x, w.y);
        if (sys) {
          onPaintSystem(sys.id, paintEmpireId);
          return;
        }
      }

      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        camX: cameraRef.current.x,
        camY: cameraRef.current.y,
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
        setCamera((prev) => ({
          ...prev,
          x: dragRef.current.camX - dx / prev.zoom,
          y: dragRef.current.camY - dy / prev.zoom,
        }));
        setHoverInfo(null);
        return;
      }

      const w = screenToWorld(sx, sy);
      const sys = findSystemAt(w.x, w.y);
      if (sys) {
        setHoveredSystemId(sys.id);
        const emp = sys.empireId ? galaxy.empires.find((em) => em.id === sys.empireId) : null;
        const habCount = sys.planets.filter((p) => p.habitability >= 50).length;
        setHoverInfo({
          screenX: sx + 14,
          screenY: sy + 14,
          title: sys.name,
          subtitle: `${SPECTRAL_META[sys.spectralClass].label} · ${sys.planets.length} planets (${habCount} hab)`,
          extra: emp ? `Controlled by ${emp.name}` : 'Unclaimed Frontier',
        });
      } else {
        setHoveredSystemId(null);
        setHoverInfo(null);
      }
    };

    const handlePointAction = (sx: number, sy: number, isTouch: boolean) => {
      const w = screenToWorld(sx, sy);
      const sys = findSystemAt(w.x, w.y, isTouch);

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

      // Select tool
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

      // Pick region according to current zoom LOD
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
      dragRef.current.active = false;
      if (wasMoved) return;

      const rect = e.currentTarget.getBoundingClientRect();
      handlePointAction(e.clientX - rect.left, e.clientY - rect.top, false);
    };

    const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.touches.length === 1) {
        const t = e.touches[0];
        const sx = t.clientX - rect.left;
        const sy = t.clientY - rect.top;
        if (tool === 'paint-empire') {
          const w = screenToWorld(sx, sy);
          const sys = findSystemAt(w.x, w.y, true);
          if (sys) {
            onPaintSystem(sys.id, paintEmpireId);
          }
        }
        touchRef.current.mode = 'pan';
        touchRef.current.moved = false;
        touchRef.current.startX = t.clientX;
        touchRef.current.startY = t.clientY;
        touchRef.current.camX = cameraRef.current.x;
        touchRef.current.camY = cameraRef.current.y;
      } else if (e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const midX = (t1.clientX + t2.clientX) * 0.5 - rect.left;
        const midY = (t1.clientY + t2.clientY) * 0.5 - rect.top;
        const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const worldMid = screenToWorld(midX, midY);

        touchRef.current.mode = 'pinch';
        touchRef.current.moved = true;
        touchRef.current.pinchStartDist = dist;
        touchRef.current.pinchStartZoom = cameraRef.current.zoom;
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
        if (tool === 'paint-empire') {
          const w = screenToWorld(t.clientX - rect.left, t.clientY - rect.top);
          const sys = findSystemAt(w.x, w.y, true);
          if (sys) onPaintSystem(sys.id, paintEmpireId);
          return;
        }
        setCamera((prev) => ({
          ...prev,
          x: touchRef.current.camX - dx / prev.zoom,
          y: touchRef.current.camY - dy / prev.zoom,
        }));
      } else if (touchRef.current.mode === 'pinch' && e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const midX = (t1.clientX + t2.clientX) * 0.5 - rect.left;
        const midY = (t1.clientY + t2.clientY) * 0.5 - rect.top;
        const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const scale = dist / touchRef.current.pinchStartDist;
        const nextZoom = Math.max(0.16, Math.min(8, touchRef.current.pinchStartZoom * scale));
        const nextCamX = touchRef.current.pinchWorldX - (midX - size.width / 2) / nextZoom;
        const nextCamY = touchRef.current.pinchWorldY - (midY - size.height / 2) / nextZoom;
        setCamera({ x: nextCamX, y: nextCamY, zoom: nextZoom });
      }
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
      if (e.touches.length === 0) {
        if (touchRef.current.mode === 'pan' && !touchRef.current.moved && e.changedTouches[0]) {
          const rect = e.currentTarget.getBoundingClientRect();
          const t = e.changedTouches[0];
          handlePointAction(t.clientX - rect.left, t.clientY - rect.top, true);
        }
        touchRef.current.mode = 'none';
      } else if (e.touches.length === 1 && touchRef.current.mode === 'pinch') {
        const t = e.touches[0];
        touchRef.current.mode = 'pan';
        touchRef.current.moved = true;
        touchRef.current.startX = t.clientX;
        touchRef.current.startY = t.clientY;
        touchRef.current.camX = cameraRef.current.x;
        touchRef.current.camY = cameraRef.current.y;
      }
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const sys = findSystemAt(w.x, w.y);
      if (sys) {
        onOpenSystem(sys.id);
      }
    };

    const zoomPercent = Math.round(camera.zoom * 100);
    const lodLabel =
      camera.zoom < 0.45
        ? 'Quadrant / Super Sector'
        : camera.zoom < 0.95
        ? 'Sector / Empire'
        : 'Sub-Sector / Star Systems';

    return (
      <div ref={containerRef} className="canvas-stage">
        <canvas
          ref={canvasRef}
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
            cursor:
              tool === 'paint-empire'
                ? 'crosshair'
                : tool === 'hyperlane'
                ? 'cell'
                : dragRef.current.active
                ? 'grabbing'
                : 'grab',
          }}
        />

        {/* Floating Zoom Controls (especially handy on touch devices) */}
        <div className="canvas-zoom-controls">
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

        {/* Top-left HUD */}
        <div className="hud-top-left">
          <div className="hud-pill">
            <strong style={{ color: '#e6eefc' }}>{galaxy.name}</strong>
            <span>·</span>
            <span>Zoom {zoomPercent}%</span>
            <span>·</span>
            <span style={{ color: '#4cc9f0' }}>LOD: {lodLabel}</span>
          </div>
          {tool === 'hyperlane' && (
            <div className="hud-pill" style={{ borderColor: '#f59e0b', color: '#fde68a' }}>
              {laneStartId
                ? 'Click a second star system to add/remove hyperlane'
                : 'Hyperlane Tool: Click first star system'}
            </div>
          )}
          {tool === 'paint-empire' && (
            <div className="hud-pill" style={{ borderColor: '#4cc9f0', color: '#bae6fd' }}>
              Territory Brush: Click star systems to assign ownership
            </div>
          )}
          {formationFrameIndex !== null && (
            <div className="hud-pill" style={{ borderColor: '#a78bfa', color: '#ddd6fe' }}>
              Gravity Formation Replay · Step{' '}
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
