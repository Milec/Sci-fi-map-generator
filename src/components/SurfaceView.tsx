import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Group } from '../battle/subjects';
import { BattleButton } from './BattleButton';
import { ArrowLeft, Download, Globe2, Map as MapIcon } from 'lucide-react';
import { downloadDataUrl } from '../export/exporters';
import {
  drawFlat, drawGlobe, flatScale, globeRadius, HEAT_STOPS, heatRange, holdFlat, paintSurface, placeNote, surfacePicture, terrainColor,
  type DrawnPlace, type SurfaceLayer, type SurfaceView as View,
} from '../render/surfacePaint';
import { drawOrbiters, type BallView } from '../render/planetLook';
import { surfaceOf, TERRAINS, type Place, type Surface, type Terrain } from '../sim/surface';
import { cityStory } from '../sim/cities';
import { cityNote, placeNote as nameOfPlace } from '../sim/etymology';
import type { GalaxyData, Planet } from '../types/galaxy';
import { NameNote } from './NameNote';

interface SurfaceMapProps {
  planet: Planet;
  surface: Surface;
  picked: string | null;
  onPick: (placeId: string | null) => void;
  /** Back up to the star system */
  onLeave: () => void;
}

const MAX_ZOOM = 8;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rings and cables around the globe; the far side shows only past its edge. */
function orbiters(ctx: CanvasRenderingContext2D, planet: Planet, v: View, { width, height }: { width: number; height: number }) {
  const radius = globeRadius(width, height, v.zoom);
  const ball: BallView = { x: width / 2, y: height / 2, radius, sun: [-0.46, -0.4, 0.79], tilt: (v.lat * Math.PI) / 180, turn: v.lon / 360 + 0.5, lean: 0 };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.arc(ball.x, ball.y, radius, 0, Math.PI * 2, true);
  ctx.clip('evenodd');
  drawOrbiters(ctx, planet, ball, false);
  ctx.restore();
  drawOrbiters(ctx, planet, ball, true);
}

/** The surface of one world, as a globe to turn or a flat map to slide. */
export const SurfaceMap: React.FC<SurfaceMapProps> = ({ planet, surface, picked, onPick, onLeave }) => {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [flat, setFlat] = useState(false);
  const [layer, setLayer] = useState<SurfaceLayer>('terrain');
  const range = useMemo(() => heatRange(surface), [surface]);
  const texture = useMemo(() => paintSurface(surface, layer, planet.biome), [surface, layer, planet.biome]);
  const view = useRef<View>({ lat: 12, lon: 0, zoom: 1 });
  const drawn = useRef<DrawnPlace[]>([]);
  const spinning = useRef(!still());
  const goal = useRef<View | null>(null);
  const dirty = useRef(true);
  dirty.current = true;

  // Start with the largest city, or else the largest land, in sight
  useEffect(() => {
    const first = [...surface.places].sort((a, b) => b.weight - a.weight)[0];
    view.current = { lat: first ? first.lat * 0.5 : 10, lon: first?.lon ?? 0, zoom: 1 };
    spinning.current = !still();
  }, [planet.id]);

  useEffect(() => {
    const p = surface.places.find((x) => x.id === picked);
    if (!p) return;
    spinning.current = false;
    goal.current = { lat: p.lat, lon: p.lon, zoom: Math.max(view.current.zoom, p.reach ? 3 : 1.5) };
  }, [picked]);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.floor(e.contentRect.width), height: Math.floor(e.contentRect.height) }));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.width || !size.height) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(size.width * dpr);
    c.height = Math.round(size.height * dpr);
    const ctx = c.getContext('2d')!;
    const glow = planet.atmosphere === 'None' ? null : planet.atmosphere === 'Toxic' ? '#b7c94a' : planet.biome === 'Molten' ? '#ff7a3c' : '#7cc4ff';
    let frame = 0;
    let odd = false;
    let before = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - before) / 1000);
      before = now;
      const v = view.current;
      if (goal.current) {
        const g = goal.current;
        const k = still() ? 1 : 1 - Math.exp(-dt * 6);
        const turn = ((g.lon - v.lon + 540) % 360) - 180;
        view.current = { lat: v.lat + (g.lat - v.lat) * k, lon: v.lon + turn * k, zoom: v.zoom + (g.zoom - v.zoom) * k };
        if (Math.abs(turn) < 0.1 && Math.abs(g.lat - v.lat) < 0.1 && Math.abs(g.zoom - v.zoom) < 0.01) goal.current = null;
        dirty.current = true;
      } else if (spinning.current && !flat) {
        view.current = { ...v, lon: v.lon + dt * 4 };
        // Half the frames are enough for so slow a turn, and spare the battery
        dirty.current ||= (odd = !odd);
      }
      if (dirty.current) {
        dirty.current = false;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (flat) view.current = holdFlat(view.current, size.width, size.height);
        drawn.current = flat
          ? drawFlat(ctx, texture, surface.places, view.current, size.width, size.height, picked)
          : drawGlobe(ctx, texture, surface.places, view.current, size.width, size.height, picked, glow);
        if (!flat && surface.appearance.orbit.length) orbiters(ctx, planet, view.current, size);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [size, flat, texture, surface, picked, planet.atmosphere, planet.biome]);

  const move = (change: Partial<View>) => {
    const v = { ...view.current, ...change };
    view.current = { zoom: Math.max(1, Math.min(MAX_ZOOM, v.zoom)), lon: ((v.lon + 540) % 360) - 180, lat: Math.max(-85, Math.min(85, v.lat)) };
    goal.current = null;
    dirty.current = true;
  };

  const leave = useRef(onLeave);
  leave.current = onLeave;
  const zoomBy = useCallback((f: number) => {
    spinning.current = false;
    move({ zoom: view.current.zoom * f });
  }, []);
  // React listens to the wheel passively, which would let the page scroll behind the map
  const outward = useRef(0);
  useEffect(() => {
    const c = canvas.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Scrolling out past the whole world goes back up to orbit
      outward.current = e.deltaY > 0 && view.current.zoom <= 1 ? outward.current + e.deltaY : 0;
      if (outward.current > 500) leave.current();
      else zoomBy(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016));
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) moved.current = 0;
    spinning.current = false;
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const was = pointers.current.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    const others = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    pointers.current.set(e.pointerId, now);
    moved.current += Math.hypot(now.x - was.x, now.y - was.y);
    if (others[0]) {
      const spread = (p: { x: number; y: number }) => Math.max(10, Math.hypot(p.x - others[0].x, p.y - others[0].y));
      return move({ zoom: (view.current.zoom * spread(now)) / spread(was) });
    }
    if (moved.current < 5) return;
    const v = view.current;
    const degrees = flat ? 1 / (flatScale(size.width, size.height) * v.zoom) : 180 / Math.PI / globeRadius(size.width, size.height, v.zoom);
    move({ lon: v.lon - (now.x - was.x) * degrees, lat: v.lat + (now.y - was.y) * degrees });
  };
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const tap = pointers.current.delete(e.pointerId) && e.type === 'pointerup' && moved.current < 5;
    if (!tap) return;
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const near = drawn.current.map((d) => ({ d, far: Math.hypot(d.x - x, d.y - y) })).sort((a, b) => a.far - b.far)[0];
    onPick(near && near.far < 30 ? near.d.place.id : null);
  };

  const place = surface.places.find((p) => p.id === picked);
  const turnOver = () => {
    // The flat map opens large enough to fill the view from top to bottom
    if (!flat) move({ zoom: Math.max(1, size.height / 180 / flatScale(size.width, size.height)) });
    else move({ zoom: 1 });
    setFlat(!flat);
  };
  return (
    <div ref={box} className="system-canvas-wrap surface-wrap">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${flat ? 'Map' : 'Globe'} of ${planet.name}. ${surface.climate}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <div className="surface-tools">
        <button className="btn btn-sm" onClick={onLeave}><ArrowLeft size={13} /> Orbit</button>
        <button className="btn btn-sm" onClick={turnOver}>
          {flat ? <Globe2 size={13} /> : <MapIcon size={13} />} {flat ? 'Globe' : 'Flat map'}
        </button>
        <select className="select" aria-label="Surface map layer" value={layer} onChange={(e) => setLayer(e.target.value as SurfaceLayer)}>
          <option value="terrain">Terrain</option>
          <option value="heat">Temperature</option>
          <option value="height">Elevation</option>
          {(surface.development > 0.05 || surface.places.some((p) => p.look) || Object.keys(surface.appearance.shine).length > 0) && <option value="lights">Night lights</option>}
        </select>
      </div>
      <div className="canvas-zoom-controls" style={{ top: 8, right: 8 }}>
        <button className="btn btn-icon" aria-label="Zoom in" onClick={() => zoomBy(1.4)}>+</button>
        <button className="btn btn-icon" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.4)}>−</button>
        <button
          className="btn btn-icon" aria-label="Export PNG" title="Export flat map as PNG"
          onClick={() => downloadDataUrl(surfacePicture(texture, surface, planet.name), `${planet.name.replace(/[^\w-]+/g, '-')}-map.png`)}
        >
          <Download size={14} />
        </button>
      </div>
      {layer === 'heat' && (
        <div className="surface-key" style={{ background: `linear-gradient(90deg, ${HEAT_STOPS.map(([, c]) => c).join(', ')})` }}>
          <span>{range[0]} °C</span><span>{range[1]} °C</span>
        </div>
      )}
      {place && layer !== 'heat' && <div className="surface-caption"><strong>{place.name}</strong> {placeNote(place)}</div>}
    </div>
  );
};

const GROUPS: [string, Place['kind'][]][] = [
  ['Wonders', ['wonder']],
  ['Active Events', ['event']],
  ['War Damage', ['scar']],
  ['Mysteries', ['mystery']],
  ['Outposts', ['outpost']],
  ['Cities', ['capital', 'city']],
  ['Local Powers', ['stronghold']],
  ['Infrastructure', ['foundry', 'plant', 'dock', 'depot', 'prison', 'market', 'archive', 'ward', 'core', 'temple', 'resort', 'graves', 'nest', 'silo']],
  ['Sites', ['spaceport', 'mine', 'power', 'lab', 'base']],
  ['Geography', ['continent', 'island', 'region', 'mountain']],
  ['Seas', ['ocean', 'sea']],
  ['Wildlife', ['life']],
  ['Ruins', ['ruin']],
  ['Storms', ['storm']],
];

/** The climate and named places of a world, beside its map. */
export const SurfacePanel: React.FC<{
  galaxy: GalaxyData;
  planet: Planet;
  surface: Surface;
  picked: string | null;
  onPick: (placeId: string | null) => void;
  onRename: (placeId: string, name: string) => void;
  /** Places with a closer map of their own */
  canEnter: (place: Place) => boolean;
  onEnter: (place: Place) => void;
  battle: (subjects: typeof import('../battle/subjects'), place: Place) => Group[];
}> = ({ galaxy, planet, surface, picked, onPick, onRename, canEnter, onEnter, battle }) => {
  const tint = (t: Terrain) => `rgb(${terrainColor(surface, t).map(Math.round).join()})`;
  return (
  <>
    <div className="section-card">
      <div className="section-title"><span>Climate</span></div>
      <p className="surface-climate">{surface.climate}</p>
      <div className="surface-cover" aria-hidden="true">
        {surface.cover.map((c) => <span key={c.terrain} style={{ flexGrow: c.share, background: tint(c.terrain) }} />)}
      </div>
      <ul className="surface-legend">
        {surface.cover.slice(0, 8).map((c) => (
          <li key={c.terrain}><i style={{ background: tint(c.terrain) }} /> {TERRAINS[c.terrain].label} {Math.max(1, Math.round(c.share * 100))}%</li>
        ))}
      </ul>
    </div>
    <div className="section-card">
      <div className="section-title"><span>Places</span></div>
      {GROUPS.map(([title, kinds]) => {
        const list = surface.places.filter((p) => kinds.includes(p.kind)).sort((a, b) => b.weight - a.weight);
        if (!list.length) return null;
        return (
          <section key={title} className="surface-group">
            <h3>{title}</h3>
            {list.map((p) =>
              p.id === picked ? (
                <div key={p.id} className="surface-place surface-place-on surface-place-tall">
                  <input className="input" aria-label={`Name of ${p.name}`} defaultValue={p.name} onChange={(e) => onRename(p.id, e.target.value)} />
                  <span>{placeNote(p)}</span>
                  <NameNote note={p.city !== undefined && planet.cities?.[p.city]?.name === p.name ? cityNote(galaxy, planet.cities[p.city]) : nameOfPlace(galaxy, planet, p.name)} />
                  {p.city !== undefined && planet.cities?.[p.city] && <ul className="plain-list life-dim">{cityStory(galaxy, planet.cities[p.city]).slice(-7).map((l, i) => <li key={i}>{l.text}</li>)}</ul>}
                  {canEnter(p) && <button className="btn btn-sm btn-primary" onClick={() => onEnter(p)}>{p.kind === 'outpost' ? 'Floor plan' : 'City map'}</button>}
                  {p.kind !== 'storm' && <BattleButton maps={(b) => battle(b, p)} label={`Battle maps of ${p.name}`} />}
                </div>
              ) : (
                <button key={p.id} className={`surface-place ${p.look || p.kind === 'wonder' ? 'surface-place-tall' : ''}`} onClick={() => onPick(p.id)}><strong>{p.name}</strong><span>{placeNote(p)}</span></button>
              )
            )}
          </section>
        );
      })}
    </div>
  </>
  );
};

/** Works out a surface after the screen has had a chance to say so, since it takes a moment. */
export function useSurface(planet: Planet | undefined, wanted: boolean): Surface | null {
  const [made, setMade] = useState<{ planet: Planet; surface: Surface } | null>(null);
  useEffect(() => {
    if (!planet || !wanted) return;
    const timer = window.setTimeout(() => setMade({ planet, surface: surfaceOf(planet) }), 40);
    return () => window.clearTimeout(timer);
  }, [planet, wanted]);
  // While a rename is worked in, the old map stays up
  return wanted && planet && made?.planet.id === planet.id ? made.surface : null;
}
