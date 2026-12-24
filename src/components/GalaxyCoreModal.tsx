import React, { useEffect, useRef } from 'react';
import { useModal } from './useModal';
import { formatPeople } from './format';
import { Orbit, Sparkles, X } from 'lucide-react';
import { GALACTIC_CORE_CLEARANCE } from '../sim/gravity';
import type { GalacticCore, GalaxyData } from '../types/galaxy';

interface GalaxyCoreModalProps {
  galaxy: GalaxyData;
  coreId: string;
  onSelectCore: (coreId: string) => void;
  onClose: () => void;
  onRenameGalaxy: (newName: string) => void;
  onRenameCore: (coreId: string, newName: string) => void;
  onRenameCoreGalaxy: (coreId: string, newGalaxyName: string) => void;
  onUpdateCoreLore: (coreId: string, lore: string) => void;
}

const PRESET_LABELS: Record<GalaxyData['config']['preset'], string> = {
  spiral: 'Grand Design Spiral',
  'barred-spiral': 'Barred Spiral',
  ring: 'Ring Galaxy',
  elliptical: 'Elliptical Halo',
  colliding: 'Colliding Twin Galaxies',
  satellites: 'Spiral with Satellites',
  irregular: 'Irregular Galaxy',
  shattered: 'Shattered Galaxy',
  'twin-cores': 'Twin-Core Galaxy',
  'tidal-tail': 'Galaxy with a Tidal Tail',
  custom: 'Hand-Drawn Galaxy',
};

const BlackHoleVisualizer: React.FC<{
  core: GalacticCore;
  allCores: GalacticCore[];
  galaxyName: string;
}> = ({ core, allCores, galaxyName }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = Math.max(320, wrap.clientWidth);
    let height = Math.max(300, wrap.clientHeight);

    const resize = () => {
      if (!wrap || !canvas) return;
      width = Math.max(320, wrap.clientWidth);
      height = Math.max(300, wrap.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // Deterministic dust & background stars
    const stars = Array.from({ length: 140 }, (_, i) => {
      const h1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      const h2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
      const h3 = Math.sin(i * 419.2 + 71.9) * 43758.5453;
      return {
        x: h1 - Math.floor(h1),
        y: h2 - Math.floor(h2),
        r: 0.5 + (h3 - Math.floor(h3)) * 1.4,
        a: 0.25 + ((i * 37) % 100) / 150,
      };
    });

    const diskParticles = Array.from({ length: 190 }, (_, i) => {
      const f = (i + 0.5) / 190;
      const h = Math.sin(i * 91.7 + 19.3) * 43758.5453;
      const frac = h - Math.floor(h);
      return {
        rNorm: 1.28 + Math.pow(f, 0.85) * 2.55,
        angle: frac * Math.PI * 2,
        speed: 0.52 / Math.pow(1.1 + f * 2.1, 1.1),
        size: 0.8 + (1 - f) * 1.5,
        warmth: frac,
      };
    });

    const isPrimary = core.isPrimary;
    const primaryHue = isPrimary ? [255, 212, 138] : [168, 216, 255];
    const outerHue = isPrimary ? [216, 132, 248] : [132, 168, 255];
    const companion = allCores.length >= 2 ? allCores.find((c) => c.id !== core.id) ?? null : null;

    const draw = (nowMs: number) => {
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = nowMs * 0.001;

      // Deep space background
      const bg = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        12,
        width * 0.5,
        height * 0.5,
        Math.hypot(width, height) * 0.65
      );
      bg.addColorStop(0, '#10142a');
      bg.addColorStop(0.45, '#070a18');
      bg.addColorStop(1, '#02040a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Background starfield (with subtle gravitational lensing deflection near center)
      const cx = width * 0.5;
      const cy = height * 0.5;
      const bhR = Math.min(width, height) * 0.145 * Math.max(0.88, Math.min(1.12, core.radiusScale));

      for (const st of stars) {
        let sx = st.x * width;
        let sy = st.y * height;
        const dx = sx - cx;
        const dy = sy - cy;
        const d = Math.hypot(dx, dy);
        if (d < bhR * 3.6 && d > 1) {
          const push = (bhR * bhR * 1.15) / Math.max(bhR * 0.8, d);
          sx += (dx / d) * push * 0.45;
          sy += (dy / d) * push * 0.45;
        }
        ctx.fillStyle = `rgba(218, 232, 255, ${st.a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Distant companion black hole & tidal plasma bridge in colliding galaxies
      if (companion) {
        const compX = cx + (isPrimary ? width * 0.28 : -width * 0.28);
        const compY = cy - height * 0.2;
        const compR = bhR * 0.28;

        const bridge = ctx.createLinearGradient(cx, cy, compX, compY);
        bridge.addColorStop(0, `rgba(${primaryHue.join(',')}, 0.24)`);
        bridge.addColorStop(0.5, 'rgba(186, 206, 255, 0.12)');
        bridge.addColorStop(1, 'rgba(168, 216, 255, 0.28)');
        ctx.save();
        ctx.strokeStyle = bridge;
        ctx.lineWidth = compR * 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(
          (cx + compX) * 0.5,
          (cy + compY) * 0.5 - 32 * Math.sin(t * 0.4),
          compX,
          compY
        );
        ctx.stroke();
        ctx.restore();

        const cg = ctx.createRadialGradient(compX, compY, compR * 0.4, compX, compY, compR * 4.4);
        cg.addColorStop(0, 'rgba(255, 252, 245, 0.9)');
        cg.addColorStop(0.35, isPrimary ? 'rgba(168, 216, 255, 0.45)' : 'rgba(255, 212, 138, 0.45)');
        cg.addColorStop(1, 'rgba(4, 7, 17, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(compX, compY, compR * 4.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#05040c';
        ctx.beginPath();
        ctx.arc(compX, compY, compR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ambient coronal bloom
      const bloom = ctx.createRadialGradient(cx, cy, bhR * 0.8, cx, cy, bhR * 4.2);
      bloom.addColorStop(0, `rgba(${primaryHue.join(',')}, 0.42)`);
      bloom.addColorStop(0.32, `rgba(${outerHue.join(',')}, 0.16)`);
      bloom.addColorStop(0.7, 'rgba(56, 82, 158, 0.05)');
      bloom.addColorStop(1, 'rgba(4, 7, 17, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(cx, cy, bhR * 4.2, 0, Math.PI * 2);
      ctx.fill();

      // Subtle polar relativistic plasma jets
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.22);
      for (const dir of [-1, 1]) {
        const jetLen = bhR * 3.1;
        const jg = ctx.createLinearGradient(0, 0, 0, dir * jetLen);
        jg.addColorStop(0, `rgba(${primaryHue.join(',')}, 0.22)`);
        jg.addColorStop(0.45, `rgba(${outerHue.join(',')}, 0.08)`);
        jg.addColorStop(1, 'rgba(4, 7, 17, 0)');
        ctx.fillStyle = jg;
        ctx.beginPath();
        ctx.moveTo(-bhR * 0.16, 0);
        ctx.lineTo(bhR * 0.16, 0);
        ctx.lineTo(bhR * 0.55, dir * jetLen);
        ctx.lineTo(-bhR * 0.55, dir * jetLen);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Gravitationally lensed upper & lower Einstein arches behind the shadow
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.22);
      const lensGrad = ctx.createRadialGradient(0, 0, bhR * 0.98, 0, 0, bhR * 2.15);
      lensGrad.addColorStop(0, 'rgba(255, 250, 236, 0.92)');
      lensGrad.addColorStop(0.25, `rgba(${primaryHue.join(',')}, 0.62)`);
      lensGrad.addColorStop(0.62, `rgba(${outerHue.join(',')}, 0.22)`);
      lensGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
      ctx.fillStyle = lensGrad;
      ctx.beginPath();
      ctx.ellipse(0, -bhR * 0.18, bhR * 1.95, bhR * 1.62, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, bhR * 0.14, bhR * 1.72, bhR * 1.28, 0, 0, Math.PI);
      ctx.fill();

      // Back half of swirling relativistic accretion disk
      const drawDiskHalf = (front: boolean) => {
        for (const p of diskParticles) {
          const ang = p.angle + t * p.speed;
          const sinA = Math.sin(ang);
          if (front ? sinA < 0 : sinA >= 0) continue;
          const cosA = Math.cos(ang);
          const px = cosA * p.rNorm * bhR;
          const py = sinA * p.rNorm * bhR * 0.29;
          // Relativistic Doppler beaming (left approaching side brighter & whiter)
          const doppler = 0.65 + 0.35 * (-cosA);
          const alpha = Math.max(0.12, Math.min(0.95, (1.15 - (p.rNorm - 1.28) / 3.1) * doppler));
          ctx.fillStyle =
            p.rNorm < 1.85
              ? `rgba(255, 248, 228, ${alpha.toFixed(2)})`
              : `rgba(${primaryHue.join(',')}, ${(alpha * 0.85).toFixed(2)})`;
          ctx.beginPath();
          ctx.ellipse(px, py, p.size * 2.4, p.size * 0.85, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      drawDiskHalf(false);

      // Event Horizon Shadow + Razor-sharp Photon Ring
      const shadowGrad = ctx.createRadialGradient(0, 0, bhR * 0.2, 0, 0, bhR * 1.04);
      shadowGrad.addColorStop(0, '#010104');
      shadowGrad.addColorStop(0.84, '#05040d');
      shadowGrad.addColorStop(0.96, `rgba(${primaryHue.join(',')}, 0.88)`);
      shadowGrad.addColorStop(1, 'rgba(255, 253, 245, 0.98)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(0, 0, bhR * 1.04, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#020206';
      ctx.beginPath();
      ctx.arc(0, 0, bhR * 0.95, 0, Math.PI * 2);
      ctx.fill();

      // Glowing equatorial ribbon passing in front of the event horizon
      const ribbonGrad = ctx.createLinearGradient(-bhR * 3.6, 0, bhR * 3.6, 0);
      ribbonGrad.addColorStop(0, 'rgba(4, 7, 17, 0)');
      ribbonGrad.addColorStop(0.24, `rgba(${primaryHue.join(',')}, 0.72)`);
      ribbonGrad.addColorStop(0.42, 'rgba(255, 252, 240, 0.94)');
      ribbonGrad.addColorStop(0.58, `rgba(${primaryHue.join(',')}, 0.65)`);
      ribbonGrad.addColorStop(0.78, `rgba(${outerHue.join(',')}, 0.35)`);
      ribbonGrad.addColorStop(1, 'rgba(4, 7, 17, 0)');
      ctx.strokeStyle = ribbonGrad;
      ctx.lineWidth = Math.max(3, bhR * 0.16);
      ctx.beginPath();
      ctx.ellipse(0, 0, bhR * 2.45, bhR * 0.56, 0, 0.08, Math.PI - 0.08);
      ctx.stroke();

      drawDiskHalf(true);
      ctx.restore();

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [core, allCores]);

  // Schwarzschild radius in AU: R_s = 2GM/c^2 ≈ 0.0197 AU per 10^6 M☉
  const schwarzschildAU = (core.massMillionsSolar * 0.0197).toFixed(2);

  return (
    <div
      ref={wrapRef}
      style={{
        flex: 1,
        position: 'relative',
        minHeight: 320,
        background: '#030612',
        overflow: 'hidden',
      }}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      <div
        style={{
          position: 'absolute',
          left: 14,
          bottom: 14,
          padding: '8px 12px',
          borderRadius: 8,
          background: 'rgba(6, 10, 22, 0.84)',
          border: '1px solid rgba(148, 179, 232, 0.22)',
          backdropFilter: 'blur(8px)',
          fontSize: 11,
          color: '#cbd5e1',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        <div style={{ fontWeight: 700, color: '#f8fafc' }}>
          {core.isPrimary ? galaxyName : core.galaxyName} · {core.name}
        </div>
        <div style={{ color: '#94a3b8' }}>
          Mass {core.massMillionsSolar.toFixed(1)}M M☉ · Horizon Rₛ ≈ {schwarzschildAU} AU · Pos (
          {Math.round(core.x)}, {Math.round(core.y)}, {Math.round(core.z)})
        </div>
      </div>
    </div>
  );
};

export const GalaxyCoreModal: React.FC<GalaxyCoreModalProps> = ({
  galaxy,
  coreId,
  onSelectCore,
  onClose,
  onRenameGalaxy,
  onRenameCore,
  onRenameCoreGalaxy,
  onUpdateCoreLore,
}) => {
  const allCores: GalacticCore[] =
    galaxy.cores && galaxy.cores.length > 0
      ? galaxy.cores
      : [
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

  const core = allCores.find((c) => c.id === coreId) ?? allCores[0];
  const box = useModal(onClose);
  if (!core) return null;

  const activeEmpires = galaxy.empires.filter((e) => e.status !== 'Extinct');
  const habWorlds = galaxy.systems.reduce(
    (sum, s) => sum + s.planets.filter((p) => p.habitability >= 50).length,
    0
  );
  const totalPop = galaxy.systems.reduce(
    (sum, s) => sum + s.planets.reduce((ps, p) => ps + p.populationBillions, 0),
    0
  );

  const companion = allCores.length >= 2 ? allCores.find((c) => c.id !== core.id) ?? null : null;
  const mergerSeparation = companion
    ? Math.round(
        Math.hypot(core.x - companion.x, core.y - companion.y, core.z - companion.z)
      )
    : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={box} className="modal-window" role="dialog" aria-modal="true" aria-label="Galactic core" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Orbit size={18} color={core.isPrimary ? '#fbbf24' : '#7dd3fc'} />
            <div>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span>{core.isPrimary ? galaxy.name : core.galaxyName}</span>
                <span
                  className="chip"
                  style={{
                    borderColor: core.isPrimary ? '#fbbf24' : '#38bdf8',
                    color: core.isPrimary ? '#fde68a' : '#bae6fd',
                    background: core.isPrimary
                      ? 'rgba(251, 191, 36, 0.14)'
                      : 'rgba(56, 189, 248, 0.14)',
                  }}
                >
                  {allCores.length >= 2
                    ? core.isPrimary
                      ? 'Primary Black Hole'
                      : 'Companion Black Hole'
                    : 'Supermassive Black Hole'}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                {core.name} · {PRESET_LABELS[galaxy.config.preset]} · Seed{' '}
                <span className="input-mono">{galaxy.config.seed}</span> · Year {galaxy.currentYear}
              </div>
            </div>
          </div>
          <button className="btn btn-icon" onClick={onClose} title="Close Galactic Core View">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Left: Live Relativistic Supermassive Black Hole Visualizer */}
          <BlackHoleVisualizer core={core} allCores={allCores} galaxyName={galaxy.name} />

          {/* Right: Galaxy & Singularity Inspection Pane */}
          <div className="system-details-pane">
            {allCores.length >= 2 && (
              <div className="section-card">
                <div className="section-title">
                  <span>Galactic Cores ({allCores.length})</span>
                  <Sparkles size={13} color="#fbbf24" />
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {allCores.map((c) => (
                    <button
                      key={c.id}
                      className={`btn btn-sm ${c.id === core.id ? 'btn-primary' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => onSelectCore(c.id)}
                    >
                      {c.isPrimary ? galaxy.name : c.galaxyName}
                    </button>
                  ))}
                </div>
                {mergerSeparation !== null && (
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>
                    Core-to-Core Separation: <strong style={{ color: '#fff' }}>{mergerSeparation} ly</strong> · Both
                    singularities actively warp stellar orbits and gravity vectors.
                  </div>
                )}
              </div>
            )}

            <div className="section-card">
              <div className="section-title">
                <span>Galaxy & Nucleus Identity</span>
              </div>
              <div className="field">
                <label className="field-label">
                  <span>{core.isPrimary ? 'Galaxy Name' : 'Progenitor Galaxy Name'}</span>
                </label>
                <input
                  aria-label="Galaxy name"
                  className="input"
                  value={core.isPrimary ? galaxy.name : core.galaxyName}
                  onChange={(e) => {
                    if (core.isPrimary) {
                      onRenameGalaxy(e.target.value);
                    } else {
                      onRenameCoreGalaxy(core.id, e.target.value);
                    }
                  }}
                />
              </div>
              <div className="field" style={{ marginTop: 8 }}>
                <label className="field-label">
                  <span>Black Hole Designation</span>
                </label>
                <input
                  aria-label="Name"
                  className="input"
                  value={core.name}
                  onChange={(e) => onRenameCore(core.id, e.target.value)}
                />
              </div>
              <div className="stat-grid" style={{ marginTop: 10 }}>
                <div className="stat-box">
                  <div className="stat-label">SMBH Mass</div>
                  <div className="stat-value">{core.massMillionsSolar.toFixed(1)}M M☉</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Core Clearance</div>
                  <div className="stat-value">{Math.round(core.clearanceRadius)} ly</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Core Gravity</div>
                  <div className="stat-value">{galaxy.config.coreMass.toFixed(1)}x</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Dark Matter Halo</div>
                  <div className="stat-value">{galaxy.config.darkMatterHalo.toFixed(1)}x</div>
                </div>
              </div>
            </div>

            <div className="section-card">
              <div className="section-title">
                <span>Galactic Overview</span>
              </div>
              <div className="stat-grid">
                <div className="stat-box">
                  <div className="stat-label">Star Systems</div>
                  <div className="stat-value">{galaxy.systems.length}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Hyperlanes</div>
                  <div className="stat-value">{galaxy.hyperlanes.length}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Active Empires</div>
                  <div className="stat-value">{activeEmpires.length}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Federations</div>
                  <div className="stat-value">{(galaxy.federations ?? []).length}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Military Fleets</div>
                  <div className="stat-value">{(galaxy.fleets ?? []).length}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Trade Convoys</div>
                  <div className="stat-value">{(galaxy.tradeFleets ?? []).length}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Habitable Worlds</div>
                  <div className="stat-value">{habWorlds}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Galactic Pop.</div>
                  <div className="stat-value">{formatPeople(totalPop)}</div>
                </div>
              </div>
            </div>

            <div className="section-card">
              <div className="section-title">
                <span>Galactic Core Chronicle & Lore</span>
              </div>
              <textarea
                aria-label="Description"
                className="textarea"
                rows={4}
                value={core.lore}
                onChange={(e) => onUpdateCoreLore(core.id, e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
