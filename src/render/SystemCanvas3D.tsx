import { Globe2, Pause, Play } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { drawBall, drawOrbiters, drawRings, lockedTurn, moonLook, quickLook, type BallView } from './planetLook';
import { readyLook, wantLooks } from '../state/planetLooks';
import { PRNG } from '../sim/prng';
import { surfaceKey } from '../sim/surface';
import { moonWorld } from '../sim/features';
import { isSharedSystem } from '../sim/ownership';
import { SPECTRAL_META } from '../sim/systems';
import { splitWords } from '../sim/narrative';
import type { GalaxyData, Planet, PlanetBiome, StarSystem } from '../types/galaxy';

export const PLANET_BIOME_PALETTE: Record<
  PlanetBiome,
  { fill: string; shade: string; stroke: string; label: string }
> = {
  // Dry Habitable
  Desert: { fill: '#f59e0b', shade: '#78350f', stroke: '#fde68a', label: 'Desert World' },
  Arid: { fill: '#d97706', shade: '#7c2d12', stroke: '#fed7aa', label: 'Arid World' },
  Savanna: { fill: '#eab308', shade: '#713f12', stroke: '#fef08a', label: 'Savanna World' },
  // Wet Habitable
  Ocean: { fill: '#0ea5e9', shade: '#0c4a6e', stroke: '#7dd3fc', label: 'Ocean World' },
  Continental: { fill: '#22c55e', shade: '#14532d', stroke: '#38bdf8', label: 'Continental World' },
  Tropical: { fill: '#10b981', shade: '#064e3b', stroke: '#6ee7b7', label: 'Tropical World' },
  // Cold Habitable
  Arctic: { fill: '#cbd5e1', shade: '#334155', stroke: '#f8fafc', label: 'Arctic World' },
  Alpine: { fill: '#78716c', shade: '#292524', stroke: '#e2e8f0', label: 'Alpine World' },
  Tundra: { fill: '#94a3b8', shade: '#1e293b', stroke: '#cbd5e1', label: 'Tundra World' },
  // Special / Rare / Constructed
  Gaia: { fill: '#14b8a6', shade: '#134e4a', stroke: '#a7f3d0', label: 'Gaia World' },
  Tomb: { fill: '#6b7280', shade: '#1f2937', stroke: '#a3e635', label: 'Tomb World' },
  Relic: { fill: '#8b5cf6', shade: '#3b0764', stroke: '#ddd6fe', label: 'Relic World' },
  Ecumenopolis: { fill: '#f59e0b', shade: '#451a03', stroke: '#fef08a', label: 'Ecumenopolis' },
  // Uninhabitable
  Molten: { fill: '#dc2626', shade: '#450a0a', stroke: '#facc15', label: 'Molten World' },
  Toxic: { fill: '#84cc16', shade: '#365314', stroke: '#bef264', label: 'Toxic World' },
  Barren: { fill: '#64748b', shade: '#1e293b', stroke: '#94a3b8', label: 'Barren World' },
  BarrenCold: { fill: '#475569', shade: '#0f172a', stroke: '#94a3b8', label: 'Barren World (Cold)' },
  Frozen: { fill: '#67e8f9', shade: '#164e63', stroke: '#cffafe', label: 'Frozen World' },
  GasGiant: { fill: '#d97706', shade: '#7c2d12', stroke: '#fed7aa', label: 'Gas Giant' },
  IceGiant: { fill: '#06b6d4', shade: '#164e63', stroke: '#a5f3fc', label: 'Ice Giant' },
  Shattered: { fill: '#991b1b', shade: '#450a0a', stroke: '#fb923c', label: 'Shattered World' },
};

interface SystemCanvas3DProps {
  galaxy: GalaxyData;
  system: StarSystem;
  selectedPlanetId: string | null;
  showNationHalos: boolean;
  onSelectPlanet: (planetId: string) => void;
  /** Goes down to the surface of the selected world */
  onLand: () => void;
}

interface Cam3D {
  yaw: number;
  pitch: number;
  zoom: number;
}

interface Proj3D {
  sx: number;
  sy: number;
  scale: number;
  depth: number;
}

const FOCAL = 920;
const DEFAULT_PITCH = 0.88; // ~50 deg 3D orrery angle
const DEFAULT_YAW = 0.35;
const MAX_ZOOM = 7;

/** Radius of a planet at a zoom of 1, somewhat smaller where the orbits are packed */
const bodyRadius = (p: Planet, maxOrbitR: number) =>
  (6.5 + Math.min(16.5, (p.size / 36) * 15.5)) * Math.max(0.72, Math.min(1, maxOrbitR / 220));

/** Which way the star lies. It leans toward the viewer, so that no planet turns its night side fully this way. */
function sunFrom(star: Proj3D, at: Proj3D, zoom: number): BallView['sun'] {
  const [x, y] = [star.sx - at.sx, star.sy - at.sy];
  const flat = Math.hypot(x, y);
  return [x, y, Math.max((star.depth - at.depth) * zoom, flat * -0.25) + flat * 0.78];
}

/** Pieces of a broken world, drifting around what is left of it. */
function drawDebris(ctx: CanvasRenderingContext2D, p: Planet, v: BallView) {
  const rng = new PRNG(`${p.id}|debris`);
  for (let k = 0; k < 26; k++) {
    const turn = rng.range(0, Math.PI * 2) + v.turn * 1.5, far = rng.range(1.12, 1.95) * v.radius;
    const size = rng.range(0.02, 0.1) * v.radius;
    const [x, y] = [v.x + Math.cos(turn) * far, v.y + Math.sin(turn) * far * 0.62];
    ctx.fillStyle = rng.pick(['#6b4a44', '#4a3431', '#8d6458']);
    ctx.beginPath();
    for (let c = 0; c < 6; c++) ctx.lineTo(x + Math.cos(c * 1.05 + k) * size * rng.range(0.6, 1.2), y + Math.sin(c * 1.05 + k) * size * rng.range(0.6, 1.2));
    ctx.fill();
  }
}

function projectSys3D(
  wx: number,
  wy: number,
  wz: number,
  cam: Cam3D,
  w: number,
  h: number
): Proj3D {
  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);
  const rx = wx * cosY - wy * sinY;
  const ry = wx * sinY + wy * cosY;

  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);
  const ty = ry * cosP - wz * sinP;
  const tz = ry * sinP + wz * cosP;

  const persp = FOCAL / Math.max(180, FOCAL - tz);
  return {
    sx: w * 0.5 + rx * cam.zoom * persp,
    sy: h * 0.5 + ty * cam.zoom * persp,
    scale: cam.zoom * persp,
    depth: tz,
  };
}

function getPlanetOrbitParams(planet: Planet, idx: number, total: number, maxOrbitR: number) {
  const orbitR = 64 + ((idx + 1) / (total + 0.35)) * (maxOrbitR - 64);
  // Subtle realistic 3D orbital inclination (radians) & ascending node angle
  const inclination = (((idx * 37) % 11) - 5) * 0.022;
  const ascNode = planet.angle * 0.7 + idx * 1.1;
  // Keplerian angular speed (inner orbits faster)
  const omega = 0.42 / Math.pow(orbitR / 72, 1.35);
  return { orbitR, inclination, ascNode, omega };
}

function orbitPos3D(orbitR: number, theta: number, inclination: number, ascNode: number) {
  const x0 = Math.cos(theta) * orbitR;
  const y0 = Math.sin(theta) * orbitR;
  // Tilt around ascending node line
  const cosN = Math.cos(ascNode);
  const sinN = Math.sin(ascNode);
  const u = x0 * cosN + y0 * sinN;
  const v = -x0 * sinN + y0 * cosN;
  const vt = v * Math.cos(inclination);
  const z = v * Math.sin(inclination);
  return {
    x: u * cosN - vt * sinN,
    y: u * sinN + vt * cosN,
    z,
  };
}

export const SystemCanvas3D: React.FC<SystemCanvas3DProps> = ({
  galaxy,
  system,
  selectedPlanetId,
  showNationHalos,
  onSelectPlanet,
  onLand,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [size, setSize] = useState({ width: 560, height: 520 });
  const [cam, setCam] = useState<Cam3D>({
    yaw: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    zoom: 1.0,
  });
  const [animateOrbits, setAnimateOrbits] = useState(true);

  const camRef = useRef(cam);
  camRef.current = cam;

  const simTimeRef = useRef(0);
  /** What the view turns around: the star, or the selected planet once zoomed in */
  const focusRef = useRef({ x: 0, y: 0, z: 0 });

  // Stand-ins at once, and true surfaces as they are worked out, the selected planet first
  const looks = useMemo(
    () => system.planets.map((p) => ({ key: surfaceKey(p), quick: quickLook(p, PLANET_BIOME_PALETTE[p.biome] ?? PLANET_BIOME_PALETTE.Barren) })),
    [system.planets]
  );
  const moonKeys = useMemo(() => {
    const p = system.planets.find((x) => x.id === selectedPlanetId);
    return new Map((p?.moons ?? []).map((m) => [m.id, surfaceKey(moonWorld(m, p!))]));
  }, [system.planets, selectedPlanetId]);
  const moonKeysRef = useRef(moonKeys);
  moonKeysRef.current = moonKeys;
  const looksRef = useRef(looks);
  looksRef.current = looks;
  useEffect(() => {
    const order = [...system.planets].sort((a, b) => Number(b.id === selectedPlanetId) - Number(a.id === selectedPlanetId) || b.populationBillions - a.populationBillions);
    // The moons of the planet in view are worth a closer look, once everything else is drawn
    const near = system.planets.find((p) => p.id === selectedPlanetId);
    wantLooks([...order, ...(near?.moons ?? []).map((m) => moonWorld(m, near!))]);
  }, [system.planets, selectedPlanetId]);
  useEffect(() => () => wantLooks([]), []);

  const hitTargetsRef = useRef<{ planetId: string; sx: number; sy: number; r: number }[]>([]);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startYaw: number;
    startPitch: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, startYaw: DEFAULT_YAW, startPitch: DEFAULT_PITCH });

  const pinchRef = useRef<{ active: boolean; startDist: number; startZoom: number }>({
    active: false,
    startDist: 1,
    startZoom: 1,
  });

  // Static decorative backdrop stars
  const bgStarsRef = useRef<{ x: number; y: number; r: number; a: number }[]>([]);
  if (bgStarsRef.current.length === 0) {
    let s = 9001;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const arr: { x: number; y: number; r: number; a: number }[] = [];
    for (let i = 0; i < 160; i++) {
      arr.push({ x: rand(), y: rand(), r: rand() * 1.2 + 0.3, a: rand() * 0.55 + 0.15 });
    }
    bgStarsRef.current = arr;
  }

  // Observe container size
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

  // Animation + 3D Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const renderFrame = (ts: number) => {
      const dtSec = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (animateOrbits) {
        simTimeRef.current += dtSec;
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const W = size.width;
          const H = size.height;
          if (canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) {
            canvas.width = Math.floor(W * dpr);
            canvas.height = Math.floor(H * dpr);
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const c = camRef.current;
          const t = simTimeRef.current;
          const maxOrbitR = Math.min(W, H) * 0.44;
          const meta = SPECTRAL_META[system.spectralClass];
          const focus = focusRef.current;
          const picked = system.planets.findIndex((p) => p.id === selectedPlanetId);
          const near = picked < 0 ? 0 : Math.max(0, Math.min(1, (c.zoom - 1.25) / 0.9));
          const goal = { x: 0, y: 0, z: 0 };
          if (near > 0) {
            const o = getPlanetOrbitParams(system.planets[picked], picked, system.planets.length, maxOrbitR);
            const at = orbitPos3D(o.orbitR, system.planets[picked].angle + t * o.omega, o.inclination, o.ascNode);
            goal.x = at.x * near;
            goal.y = at.y * near;
            goal.z = at.z * near;
          }
          const ease = 1 - Math.exp(-dtSec * 7);
          focus.x += (goal.x - focus.x) * ease;
          focus.y += (goal.y - focus.y) * ease;
          focus.z += (goal.z - focus.z) * ease;
          const proj = (x: number, y: number, z: number) => projectSys3D(x - focus.x, y - focus.y, z - focus.z, c, W, H);
          // Looking straight down shows the poles, and looking from the side shows the equator
          const tilt = Math.max(0.12, (Math.PI / 2 - c.pitch) * 0.62);

          // 1. Deep-space backdrop
          ctx.fillStyle = '#050814';
          ctx.fillRect(0, 0, W, H);

          for (const st of bgStarsRef.current) {
            const px = ((st.x * W + c.yaw * 110) % W + W) % W;
            const py = ((st.y * H + c.pitch * 80) % H + H) % H;
            ctx.fillStyle = `rgba(200, 222, 255, ${st.a})`;
            ctx.beginPath();
            ctx.arc(px, py, st.r, 0, Math.PI * 2);
            ctx.fill();
          }

          // 2. Soft 3D Habitable Zone Ring on ecliptic plane
          const habPlanets = system.planets
            .map((p, idx) => ({ p, idx }))
            .filter((x) => x.p.habitability >= 45);
          if (habPlanets.length > 0) {
            const firstR = getPlanetOrbitParams(
              habPlanets[0].p,
              habPlanets[0].idx,
              system.planets.length,
              maxOrbitR
            ).orbitR;
            const lastR = getPlanetOrbitParams(
              habPlanets[habPlanets.length - 1].p,
              habPlanets[habPlanets.length - 1].idx,
              system.planets.length,
              maxOrbitR
            ).orbitR;
            const midR = (firstR + lastR) * 0.5;
            const bandW = Math.max(24, lastR - firstR + 28);
            ctx.save();
            ctx.strokeStyle = `rgba(16, 185, 129, ${0.11 - near * 0.08})`;
            ctx.lineWidth = bandW * c.zoom * Math.max(0.35, Math.cos(c.pitch));
            ctx.beginPath();
            for (let i = 0; i <= 64; i++) {
              const a = (i / 64) * Math.PI * 2;
              const pt = proj(Math.cos(a) * midR, Math.sin(a) * midR, 0);
              if (i === 0) ctx.moveTo(pt.sx, pt.sy);
              else ctx.lineTo(pt.sx, pt.sy);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.restore();
          }

          // 3. 3D Inclined Orbital Paths
          const planetStates = system.planets.map((p, idx) => {
            const params = getPlanetOrbitParams(p, idx, system.planets.length, maxOrbitR);
            const theta = p.angle + t * params.omega;
            const pos3 = orbitPos3D(params.orbitR, theta, params.inclination, params.ascNode);
            const projP = proj(pos3.x, pos3.y, pos3.z);
            const isSel = selectedPlanetId === p.id;

            // Draw full 3D orbit ring
            ctx.strokeStyle = isSel
              ? 'rgba(76, 201, 240, 0.65)'
              : p.habitability >= 50
              ? 'rgba(52, 211, 153, 0.28)'
              : 'rgba(148, 179, 232, 0.18)';
            ctx.lineWidth = isSel ? 1.5 : 1;
            ctx.setLineDash(p.habitability >= 50 || isSel ? [] : [4, 5]);
            ctx.beginPath();
            const steps = near > 0 ? 180 : 60;
            for (let s = 0; s <= steps; s++) {
              const a = (s / steps) * Math.PI * 2;
              const op = orbitPos3D(params.orbitR, a, params.inclination, params.ascNode);
              const pp = proj(op.x, op.y, op.z);
              if (s === 0) ctx.moveTo(pp.sx, pp.sy);
              else ctx.lineTo(pp.sx, pp.sy);
            }
            ctx.closePath();
            ctx.stroke();
            ctx.setLineDash([]);

            return { planet: p, idx, params, pos3, projP, isSel };
          });

          // 4. Build depth-sorted 3D drawables (Central Star + Planets + Moons + Orbital Stations)
          type DrawItem = { depth: number; draw: () => void };
          const drawables: DrawItem[] = [];
          const starProj = proj(0, 0, 0);

          // Central Star
          drawables.push({
            depth: starProj.depth,
            draw: () => {
              const sr = Math.max(12, 22 * starProj.scale);
              // Outer corona glow
              const glow = ctx.createRadialGradient(
                starProj.sx,
                starProj.sy,
                sr * 0.25,
                starProj.sx,
                starProj.sy,
                sr * 3.0
              );
              glow.addColorStop(0, meta.color);
              glow.addColorStop(0.35, `${meta.glow}88`);
              glow.addColorStop(1, `${meta.glow}00`);
              ctx.fillStyle = glow;
              ctx.beginPath();
              ctx.arc(starProj.sx, starProj.sy, sr * 3.0, 0, Math.PI * 2);
              ctx.fill();

              if (system.spectralClass === 'BlackHole') {
                // Glowing 3D accretion disk
                ctx.save();
                ctx.translate(starProj.sx, starProj.sy);
                ctx.scale(1, Math.max(0.24, Math.cos(c.pitch)));
                ctx.strokeStyle = '#c084fc';
                ctx.lineWidth = 4.5 * starProj.scale;
                ctx.beginPath();
                ctx.arc(0, 0, sr * 1.45, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();

                ctx.fillStyle = '#03020a';
                ctx.strokeStyle = '#e9d5ff';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(starProj.sx, starProj.sy, sr * 0.85, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              } else {
                // Polar pulsar jets for Neutron Stars
                if (system.spectralClass === 'Neutron') {
                  const jTop = proj(0, 0, 68);
                  const jBot = proj(0, 0, -68);
                  ctx.strokeStyle = 'rgba(103, 232, 249, 0.7)';
                  ctx.lineWidth = 3 * starProj.scale;
                  ctx.beginPath();
                  ctx.moveTo(jBot.sx, jBot.sy);
                  ctx.lineTo(jTop.sx, jTop.sy);
                  ctx.stroke();
                }

                // Star photosphere with bright hot center
                const bodyGrad = ctx.createRadialGradient(
                  starProj.sx - sr * 0.25,
                  starProj.sy - sr * 0.25,
                  sr * 0.1,
                  starProj.sx,
                  starProj.sy,
                  sr
                );
                bodyGrad.addColorStop(0, '#ffffff');
                bodyGrad.addColorStop(0.45, meta.color);
                bodyGrad.addColorStop(1, meta.glow);
                ctx.fillStyle = bodyGrad;
                ctx.beginPath();
                ctx.arc(starProj.sx, starProj.sy, sr, 0, Math.PI * 2);
                ctx.fill();
              }
            },
          });

          const hits: { planetId: string; sx: number; sy: number; r: number }[] = [];
          const systemIsShared = isSharedSystem(system);

          // Planets & Moons
          for (const st of planetStates) {
            const { planet: p, pos3, projP, isSel } = st;
            // Up close the others draw back, so that they do not crowd out the selected planet
            const baseR = bodyRadius(p, maxOrbitR) * (isSel ? 1 : 1 - near * 0.6);
            const pr = Math.max(4, baseR * projP.scale);
            const ball: BallView = {
              x: projP.sx,
              y: projP.sy,
              radius: pr,
              sun: sunFrom(starProj, projP, c.zoom),
              tilt,
              turn: (t * 0.09 + p.angle + c.yaw) / (2 * Math.PI) + st.idx * 0.37,
              lean: (((st.idx * 53) % 17) / 17 - 0.5) * 0.7,
            };
            ball.turn = lockedTurn(p, ball);
            const colEmp = p.colonyEmpireId
              ? galaxy.empires.find((e) => e.id === p.colonyEmpireId)
              : null;

            hits.push({ planetId: p.id, sx: projP.sx, sy: projP.sy, r: Math.max(14, pr + 8) });

            // Add each moon as its own depth-sorted 3D body around the planet!
            p.moons.forEach((m, mi) => {
              const mDist = (baseR + 10 + mi * 5.5) * 1.05;
              const mTheta = t * (1.45 - mi * 0.18) + mi * 2.1 + p.angle;
              const mInc = 0.28 * (mi % 2 === 0 ? 1 : -1);
              const mx = pos3.x + Math.cos(mTheta) * mDist;
              const my = pos3.y + Math.sin(mTheta) * mDist * Math.cos(mInc);
              const mz = pos3.z + Math.sin(mTheta) * mDist * Math.sin(mInc);
              const mp = proj(mx, my, mz);
              drawables.push({
                depth: mp.depth,
                draw: () => {
                  const radius = Math.max(1.8, (1.9 + Math.min(1.6, m.radiusKm / 1600)) * mp.scale);
                  const key = moonKeysRef.current.get(m.id);
                  drawBall(ctx, (key && readyLook(key)?.look) || moonLook(m.biome), { x: mp.sx, y: mp.sy, radius, sun: sunFrom(starProj, mp, c.zoom), tilt, turn: mi * 0.3 + t * 0.03, lean: 0 }, dpr);
                },
              });
            });

            // Planet sphere + 3D back/front ring wrapping + star-facing lighting
            drawables.push({
              depth: projP.depth,
              draw: () => {
                // Subtle ecliptic drop-stem if inclined above/below plane
                const planeP = proj(pos3.x, pos3.y, 0);
                if (c.pitch > 0.2 && Math.abs(projP.sy - planeP.sy) > 3) {
                  ctx.strokeStyle = 'rgba(148, 179, 232, 0.2)';
                  ctx.lineWidth = 0.8;
                  ctx.beginPath();
                  ctx.moveTo(planeP.sx, planeP.sy);
                  ctx.lineTo(projP.sx, projP.sy);
                  ctx.stroke();
                }

                if (p.hasRings) drawRings(ctx, p, ball, false);
                drawOrbiters(ctx, p, ball, false);

                // Selection reticle & Nation Colony Halo (always shown in shared multi-nation systems!)
                if ((showNationHalos || systemIsShared) && colEmp) {
                  ctx.strokeStyle = colEmp.color;
                  ctx.lineWidth = systemIsShared ? 2.2 : 1.8;
                  ctx.beginPath();
                  ctx.arc(projP.sx, projP.sy, pr + 5, 0, Math.PI * 2);
                  ctx.stroke();
                }

                if (isSel) {
                  ctx.strokeStyle = '#4cc9f0';
                  ctx.lineWidth = 1.8;
                  ctx.setLineDash([3, 3]);
                  ctx.beginPath();
                  ctx.arc(projP.sx, projP.sy, pr + 8.5, 0, Math.PI * 2);
                  ctx.stroke();
                  ctx.setLineDash([]);
                }

                // The stand-in shows until the true surface is ready, then fades into it
                const ready = readyLook(looksRef.current[st.idx].key);
                const fade = ready ? Math.min(1, (ts - ready.since) / 700) : 0;
                if (fade < 1) drawBall(ctx, looksRef.current[st.idx].quick, ball, dpr);
                if (ready && fade > 0) drawBall(ctx, ready.look, { ...ball, alpha: fade }, dpr);
                if (p.biome === 'Shattered') drawDebris(ctx, p, ball);
                if (p.hasRings) drawRings(ctx, p, ball, true);
                drawOrbiters(ctx, p, ball, true);

                // Planet Name Label (+ owner indicator pip in shared systems)
                ctx.font = `${isSel ? '700 ' : '500 '}10px "Exo 2", sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.fillStyle = isSel ? '#ffffff' : '#cbd5e1';
                ctx.fillText(p.name, projP.sx, projP.sy + pr + 6);
                if (systemIsShared && colEmp) {
                  ctx.font = '600 9px "Exo 2", sans-serif';
                  ctx.fillStyle = colEmp.color;
                  ctx.fillText(colEmp.name.split(' ')[0], projP.sx, projP.sy + pr + 18);
                }
              },
            });
          }

          // Orbital Space Stations (orbiting their target uninhabitable planet when bound, or central star!)
          const planetStateById = new Map(planetStates.map((ps) => [ps.planet.id, ps]));
          const stationLabels: { x: number; y: number }[] = [];
          system.stations.forEach((st, si) => {
            const targetState = st.targetPlanetId ? planetStateById.get(st.targetPlanetId) : undefined;
            const stEmp = st.empireId ? galaxy.empires.find((e) => e.id === st.empireId) : null;
            const stColor = stEmp ? stEmp.color : '#f59e0b';

            let pos3: { x: number; y: number; z: number };
            let tetherTarget: Proj3D | null = null;

            if (targetState) {
              const pBaseR = bodyRadius(targetState.planet, maxOrbitR);
              const localDist = pBaseR + 14 + (si % 3) * 4.5;
              const localTheta = st.angle + t * 1.15;
              pos3 = {
                x: targetState.pos3.x + Math.cos(localTheta) * localDist,
                y: targetState.pos3.y + Math.sin(localTheta) * localDist,
                z: targetState.pos3.z + Math.sin(localTheta * 1.2) * 5,
              };
              tetherTarget = targetState.projP;
            } else {
              const sr = Math.min(maxOrbitR * 0.9, 82 + si * 34);
              const theta = st.angle + t * 0.25;
              pos3 = orbitPos3D(sr, theta, 0.18 * (si % 2 === 0 ? 1 : -1), si * 1.3);
            }

            const sp = proj(pos3.x, pos3.y, pos3.z);
            const shortLabel =
              st.type === 'EnergyHarvester'
                ? 'Harvester'
                : st.type === 'MiningHub'
                ? 'Mining'
                : splitWords(st.type);

            // Labels of stations that pass each other stack instead of overlapping
            const label = { x: sp.sx, y: sp.sy - 7 };
            while (stationLabels.some((o) => Math.abs(o.x - label.x) < 52 && Math.abs(o.y - label.y) < 10)) label.y -= 10;
            stationLabels.push(label);

            drawables.push({
              depth: sp.depth,
              draw: () => {
                // Harvesting beam tether from orbital station down to the uninhabitable body!
                if (tetherTarget) {
                  ctx.save();
                  ctx.strokeStyle = `${stColor}88`;
                  ctx.lineWidth = 1.2;
                  ctx.setLineDash([2, 2]);
                  ctx.beginPath();
                  ctx.moveTo(sp.sx, sp.sy);
                  ctx.lineTo(tetherTarget.sx, tetherTarget.sy);
                  ctx.stroke();
                  ctx.setLineDash([]);
                  ctx.restore();
                }

                ctx.save();
                ctx.translate(sp.sx, sp.sy);
                ctx.rotate(Math.PI / 4);
                ctx.fillStyle = stColor;
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 1;
                ctx.fillRect(-4, -4, 8, 8);
                ctx.strokeRect(-4, -4, 8, 8);
                ctx.restore();

                ctx.font = '600 8.5px "Exo 2", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillStyle = stEmp ? stEmp.color : '#fde68a';
                ctx.fillText(shortLabel, label.x, label.y);
              },
            });
          });

          // Painter's algorithm: draw farthest depth first, closest last!
          drawables.sort((a, b) => a.depth - b.depth);
          for (const d of drawables) d.draw();

          hitTargetsRef.current = hits;
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [galaxy, system, selectedPlanetId, showNationHalos, size, animateOrbits]);

  // Pointer / Touch Interactions
  const pickPlanetAt = (sx: number, sy: number) => {
    let best: { planetId: string; d2: number } | null = null;
    for (const h of hitTargetsRef.current) {
      const d2 = (h.sx - sx) ** 2 + (h.sy - sy) ** 2;
      if (d2 <= h.r * h.r && (!best || d2 < best.d2)) {
        best = { planetId: h.planetId, d2 };
      }
    }
    if (best) onSelectPlanet(best.planetId);
  };

  const inward = useRef(0);
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    // Zooming in past the closest view goes down to the selected world
    inward.current = e.deltaY < 0 && camRef.current.zoom >= MAX_ZOOM ? inward.current + 1 : 0;
    if (inward.current > 4) return onLand();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setCam((prev) => ({
      ...prev,
      zoom: Math.max(0.55, Math.min(MAX_ZOOM, prev.zoom * factor)),
    }));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startYaw: camRef.current.yaw,
      startPitch: camRef.current.pitch,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    setCam((prev) => ({
      ...prev,
      yaw: dragRef.current.startYaw + dx * 0.008,
      pitch: Math.max(0, Math.min(1.32, dragRef.current.startPitch + dy * 0.007)),
    }));
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!moved) {
      const rect = e.currentTarget.getBoundingClientRect();
      pickPlanetAt(e.clientX - rect.left, e.clientY - rect.top);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      pinchRef.current.active = false;
      dragRef.current = {
        active: true,
        moved: false,
        startX: t.clientX,
        startY: t.clientY,
        startYaw: camRef.current.yaw,
        startPitch: camRef.current.pitch,
      };
    } else if (e.touches.length >= 2) {
      dragRef.current.active = false;
      const dist = Math.max(
        10,
        Math.hypot(
          e.touches[1].clientX - e.touches[0].clientX,
          e.touches[1].clientY - e.touches[0].clientY
        )
      );
      pinchRef.current = { active: true, startDist: dist, startZoom: camRef.current.zoom };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active && e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - dragRef.current.startX;
      const dy = t.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) dragRef.current.moved = true;
      setCam((prev) => ({
        ...prev,
        yaw: dragRef.current.startYaw + dx * 0.009,
        pitch: Math.max(0, Math.min(1.32, dragRef.current.startPitch + dy * 0.008)),
      }));
    } else if (pinchRef.current.active && e.touches.length >= 2) {
      const dist = Math.max(
        10,
        Math.hypot(
          e.touches[1].clientX - e.touches[0].clientX,
          e.touches[1].clientY - e.touches[0].clientY
        )
      );
      const nextZoom = Math.max(
        0.55,
        Math.min(MAX_ZOOM, pinchRef.current.startZoom * (dist / pinchRef.current.startDist))
      );
      setCam((prev) => ({ ...prev, zoom: nextZoom }));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 0) {
      if (dragRef.current.active && !dragRef.current.moved && e.changedTouches[0]) {
        const rect = e.currentTarget.getBoundingClientRect();
        pickPlanetAt(
          e.changedTouches[0].clientX - rect.left,
          e.changedTouches[0].clientY - rect.top
        );
      }
      dragRef.current.active = false;
      pinchRef.current.active = false;
    }
  };

  const is3D = cam.pitch > 0.1;

  return (
    <div ref={containerRef} className="system-canvas-wrap">
      <canvas
        ref={canvasRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current.active = false;
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          touchAction: 'none',
          cursor: dragRef.current.active ? 'grabbing' : 'grab',
        }}
      />

      {/* Top-left 3D Hint Pill */}
      <div className="hud-top-left" style={{ top: 8, left: 8 }}>
        <div className="hud-pill" style={{ fontSize: 10, padding: '4px 8px' }}>
          <span>Drag to rotate · Zoom in on the selected planet</span>
        </div>
      </div>

      {selectedPlanetId && (
        <button className="btn btn-primary land-button" onClick={onLand}>
          <Globe2 size={14} /> Map of {system.planets.find((p) => p.id === selectedPlanetId)?.name}
        </button>
      )}

      {/* Floating 3D / Orbit Motion / Zoom Controls */}
      <div className="canvas-zoom-controls" style={{ top: 8, right: 8 }}>
        <button
          className={`btn btn-icon ${is3D ? 'btn-active' : ''}`}
          style={{ fontSize: 11, fontWeight: 700 }}
          title={is3D ? 'Switch to Top-Down 2D' : 'Switch to 3D Perspective'}
          onClick={() =>
            setCam((prev) => ({
              ...prev,
              pitch: prev.pitch > 0.1 ? 0 : DEFAULT_PITCH,
            }))
          }
        >
          {is3D ? '3D' : '2D'}
        </button>
        <button
          className={`btn btn-icon ${animateOrbits ? 'btn-active' : ''}`}
          style={{ fontSize: 11 }}
          aria-label={animateOrbits ? 'Pause orbits' : 'Resume orbits'}
          title={animateOrbits ? 'Pause orbits' : 'Resume orbits'}
          onClick={() => setAnimateOrbits((v) => !v)}
        >
          {animateOrbits ? <Pause size={14} /> : <Play size={14} />}
        </button>
        <button
          className="btn btn-icon"
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() => setCam((prev) => ({ ...prev, zoom: Math.min(MAX_ZOOM, prev.zoom * 1.25) }))}
        >
          +
        </button>
        <button
          className="btn btn-icon"
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => setCam((prev) => ({ ...prev, zoom: Math.max(0.55, prev.zoom / 1.25) }))}
        >
          −
        </button>
      </div>
    </div>
  );
};
