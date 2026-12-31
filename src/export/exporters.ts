import { COMPANY_KINDS } from '../sim/companies';
import { PLOTS } from '../sim/diplomacy';
import { TROOPS } from '../sim/troops';
import { WARSHIPS } from '../sim/navy';
import { readShip } from '../battle/ownPlan';
import { borderFrame, exitsOf, frameOf } from '../sim/focus';
import { buildEmblemInnerSVG, resolveEmpireEmblem } from '../render/emblem';
import { layoutLabels, type LabelInput } from '../render/labelLayout';
import { computeEmpireBorders } from '../render/empireBorders';
import { svgFontStyle } from '../render/font';
import { escapeXml } from '../render/svgText';
import { tierIn } from '../sim/roads';
import { drawRegionBase, drawRegionTop } from '../render/drawRegions';
import { buildRegions } from '../render/regions';
import { SvgCanvas } from '../render/svgCanvas';
import { buildLens, isLens } from '../render/lenses';
import { wildAreas, wildSVG } from '../render/drawWilds';
import { WILD_KINDS, wildSystems } from '../sim/wilds';
import { MARKER_ICONS, markerSVG } from '../render/markers';
import { isLight, resolveStyle } from '../render/mapStyle';
import { galaxyInYear } from '../sim/administration';
import { getSnapshotForYear } from '../sim/generator';
import { getSystemBorderShares, getSystemEmpires } from '../sim/ownership';
import { SPECTRAL_META } from '../sim/systems';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type LayerVisibility, type MapMode, type Vec2 } from '../types/galaxy';

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(text: string, filename: string, type: string) {
  // The mark at the front makes spreadsheets read accented names correctly
  downloadBlob(new Blob(['\uFEFF', text], { type }), filename);
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function exportGalaxyJSON(galaxy: GalaxyData) {
  // Strip raw Float32Array formationFrames to keep JSON clean & lightweight
  const serializable = {
    ...galaxy,
    formationFrames: [],
  };
  const blob = new Blob([JSON.stringify(serializable, null, 2)], {
    type: 'application/json',
  });
  const slug = galaxy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  downloadBlob(blob, `${slug}-${galaxy.config.seed}.json`);
}

const isTier = (t: unknown) => t === 1 || t === 2 || t === 3 || t === 4;

export function parseGalaxyJSON(text: string): GalaxyData {
  const parsed = JSON.parse(text) as GalaxyData;
  if (
    !parsed ||
    !Array.isArray(parsed.quadrants) ||
    !Array.isArray(parsed.systems) ||
    !parsed.config
  ) {
    throw new Error('The file is not a galaxy map.');
  }
  return {
    ...parsed,
    config: {
      ...DEFAULT_GALAXY_CONFIG,
      // Maps from before wild space existed keep simulating without it
      wildSpace: undefined,
      earthCultures: undefined,
      humans: undefined,
      ...parsed.config,
    },
    party: Array.isArray(parsed.party?.journey) && Array.isArray(parsed.party.charted) && Array.isArray(parsed.party.log) && parsed.systems.some((s) => s.id === parsed.party!.systemId) ? { ...parsed.party, ship: readShip(parsed.party.ship) } : undefined,
    hooks: Array.isArray(parsed.hooks) ? parsed.hooks.filter((h) => h?.id && typeof h.text === 'string') : undefined,
    cast: parsed.cast && typeof parsed.cast === 'object' ? parsed.cast : undefined,
    markers: (Array.isArray(parsed.markers) ? parsed.markers : []).filter(
      (m) => m?.id && m.icon in MARKER_ICONS && Number.isFinite(m.x) && Number.isFinite(m.y) && /^#[0-9a-f]{6}$/i.test(m.color)
    ),
    hyperlanes: (Array.isArray(parsed.hyperlanes) ? parsed.hyperlanes : []).map((l) =>
      l.tier === undefined && !l.tierHistory
        ? l
        : {
            ...l,
            tier: isTier(l.tier) ? l.tier : 1,
            tierHistory: (Array.isArray(l.tierHistory) ? l.tierHistory : []).filter((t) => Array.isArray(t) && Number.isFinite(t[0]) && isTier(t[1])),
          }
    ),
    houses: (Array.isArray(parsed.houses) ? parsed.houses : []).filter((h) => h?.id && Array.isArray(h.people) && Array.isArray(h.feuds) && parsed.empires?.some((e) => e.id === h.empireId)),
    figures: (Array.isArray(parsed.figures) ? parsed.figures : []).filter((f) => f?.id && f.name && Array.isArray(f.deeds)),
    languages: (Array.isArray(parsed.languages) ? parsed.languages : []).filter((l) => l?.id && l.tongue && l.ways && l.era && Array.isArray(l.loans)),
    crops: (Array.isArray(parsed.crops) ? parsed.crops : []).filter((c) => c?.id && c.name),
    wilds: (Array.isArray(parsed.wilds) ? parsed.wilds : []).filter((w) => w?.id && w.kind in WILD_KINDS && Array.isArray(w.systemIds) && w.until && typeof w.until === 'object'),
    majorRoutes: (Array.isArray(parsed.majorRoutes) ? parsed.majorRoutes : []).filter((r) => r?.id && Array.isArray(r.systemIds)),
    federations: Array.isArray(parsed.federations) ? parsed.federations : [],
    tradeRoutes: Array.isArray(parsed.tradeRoutes) ? parsed.tradeRoutes : [],
    fleets: Array.isArray(parsed.fleets) ? parsed.fleets : [],
    ...(Array.isArray(parsed.armies) && { armies: parsed.armies.filter((a) => a?.id && a.name && a.kind in TROOPS && Array.isArray(a.honors)) }),
    ...(Array.isArray(parsed.warships) && { warships: parsed.warships.filter((w) => w?.id && w.name && w.role in WARSHIPS && Array.isArray(w.log)) }),
    ...(Array.isArray(parsed.dealings) && { dealings: parsed.dealings.filter((d) => d?.id && Array.isArray(d.sides) && [d.pacts, d.disputes, d.hostages].every(Array.isArray)) }),
    ...(Array.isArray(parsed.companies) && { companies: parsed.companies.filter((c) => c?.id && c.kind in COMPANY_KINDS && c.first && Array.isArray(c.offices) && Array.isArray(c.log)) }),
    ...(Array.isArray(parsed.bands) && { bands: parsed.bands.filter((b) => b?.id && b.name && b.regionId && Array.isArray(b.log)) }),
    ...(Array.isArray(parsed.communities) && { communities: parsed.communities.filter((c) => c?.id && c.planetId && c.from && Array.isArray(c.log)) }),
    ...(Array.isArray(parsed.plots) && { plots: parsed.plots.filter((p) => p?.id && p.kind in PLOTS && typeof p.text === 'string') }),
    tradeFleets: Array.isArray(parsed.tradeFleets) ? parsed.tradeFleets : [],
    cores:
      Array.isArray(parsed.cores)
        ? parsed.cores
        : [
            {
              id: 'core-0',
              name: `${parsed.name} A*`,
              galaxyName: parsed.name,
              x: 0,
              y: 0,
              z: 0,
              massMillionsSolar: 4.3,
              radiusScale: 1.0,
              clearanceRadius: 290,
              isPrimary: true,
              lore: `Central supermassive black hole anchoring ${parsed.name}.`,
            },
          ],
    formationFrames: Array.isArray(parsed.formationFrames) ? parsed.formationFrames : [],
    dustClouds: Array.isArray(parsed.dustClouds) ? parsed.dustClouds : [],
    gravityField: Array.isArray(parsed.gravityField) ? parsed.gravityField : [],
  };
}

function polyToPoints(poly: Vec2[]): string {
  return poly.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function buildGalaxySVG(
  galaxy: GalaxyData,
  layers: LayerVisibility,
  displayYear: number,
  mapMode: MapMode | 'custom' = 'political'
): string {
  const look = resolveStyle(galaxy.style);
  const frame = frameOf(galaxy);
  const r = galaxy.focus ? frame.r * 1.08 + 20 : frame.r + 120;
  const [left, top] = [frame.x - r, frame.y - r];
  /** Keeps writing and lines the same size on the page when it shows only a region */
  const u = galaxy.focus ? r / (galaxy.radius + 120) : 1;
  const snap = getSnapshotForYear(galaxy, displayYear);
  const past = mapMode === 'divisions' && snap && displayYear < galaxy.currentYear;
  const lens = isLens(mapMode) ? buildLens(past ? galaxyInYear(galaxy, snap.year, snap) : galaxy, mapMode, isLight(look)) : null;
  const isLive = displayYear >= galaxy.currentYear;
  const empireMap = new Map(galaxy.empires.map((e) => [e.id, e]));
  const systemMap = new Map(galaxy.systems.map((s) => [s.id, s]));

  const getOwner = (sysId: string, liveOwner: string | null) =>
    isLive ? liveOwner : snap?.systemOwners[sysId] ?? null;

  const territories = () =>
    computeEmpireBorders(
      galaxy.systems,
      (sys) => getOwner(sys.id, sys.empireId),
      (sys, ownerId) => (isLive ? sys.isCapital : snap?.empireCapitals[ownerId] === sys.id),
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
      wildSystems(galaxy, isLive ? null : snap),
      borderFrame(galaxy)
    );

  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${r * 2} ${r * 2}" width="2048" height="2048" font-family="${escapeXml(look.font)}">`
  );
  lines.push(
    `<defs>${svgFontStyle(look.font)}
      <radialGradient id="galactic-core-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fffcf0" stop-opacity="0.88" />
        <stop offset="14%" stop-color="#ffe8bc" stop-opacity="0.45" />
        <stop offset="38%" stop-color="#b4a8e6" stop-opacity="0.14" />
        <stop offset="100%" stop-color="#040711" stop-opacity="0" />
      </radialGradient>
    ${galaxy.focus ? '<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="38" /></filter>' : ''}</defs>`
  );
  // Drawn rather than set as a CSS background, which most vector editors ignore
  lines.push(`<rect x="${left}" y="${top}" width="${r * 2}" height="${r * 2}" fill="${look.sky ? look.backgroundEdge : look.background}" />`);
  if (look.texture === 'grid') {
    const step = (r * 2) / 24;
    const d = Array.from({ length: 25 }, (_, i) => {
      const [x, y] = [(left + i * step).toFixed(1), (top + i * step).toFixed(1)];
      return `M ${x} ${top} V ${top + r * 2} M ${left} ${y} H ${left + r * 2}`;
    }).join(' ');
    lines.push(`<path d="${d}" stroke="${look.ink}" stroke-opacity="0.16" stroke-width="${1.5 * u}" fill="none" />`);
  }
  const svgCores = galaxy.cores ?? [{ x: 0, y: 0, radiusScale: 1 }];
  for (const core of svgCores) {
    if (!look.sky) {
      lines.push(
        `<circle cx="${core.x.toFixed(1)}" cy="${core.y.toFixed(1)}" r="26" fill="none" stroke="${look.ink}" stroke-width="3" />`,
        `<circle cx="${core.x.toFixed(1)}" cy="${core.y.toFixed(1)}" r="10" fill="${look.ink}" />`
      );
      continue;
    }
    lines.push(
      `<circle cx="${core.x.toFixed(1)}" cy="${core.y.toFixed(1)}" r="${(
        galaxy.radius *
        0.38 *
        core.radiusScale
      ).toFixed(1)}" fill="url(#galactic-core-glow)" />`
    );
  }

  const soft = galaxy.focus ? ' filter="url(#soft)"' : '';
  // Gravity-simulated galactic dust clouds
  if (look.sky && layers.galacticDust && galaxy.dustClouds && galaxy.dustClouds.length > 0) {
    const dustToneHex = ['#ffe0ae', '#9cc6ff', '#8894ec', '#ec8ac4', '#060a18'];
    // Seen from close by, clouds need soft edges
    lines.push(`<g id="galactic-dust"${soft}>`);
    for (let i = 0; i < galaxy.dustClouds.length; i += 2) {
      const d = galaxy.dustClouds[i];
      const deg = ((d.angle * 180) / Math.PI).toFixed(1);
      const rx = (d.radius * d.stretch * 0.54).toFixed(1);
      const ry = (d.radius * 0.44).toFixed(1);
      lines.push(
        `  <ellipse cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" rx="${rx}" ry="${ry}" transform="rotate(${deg} ${d.x.toFixed(1)} ${d.y.toFixed(1)})" fill="${dustToneHex[d.tone] ?? '#9cc6ff'}" fill-opacity="${(d.opacity * 0.45).toFixed(2)}" />`
      );
    }
    lines.push('</g>');
  }

  // Nebulae
  if (layers.nebulae) {
    lines.push(`<g id="nebulae"${soft}>`);
    for (const neb of galaxy.nebulae) {
      lines.push(
        `  <circle cx="${neb.x.toFixed(1)}" cy="${neb.y.toFixed(1)}" r="${neb.radius.toFixed(
          1
        )}" fill="${neb.color}" fill-opacity="0.14" />`
      );
    }
    lines.push('</g>');
  }

  // Continuous organic empire territories, cross-hatched shared zones, and auto-fitted emblems + names
  if (layers.empires && lens) {
    lines.push('<g id="data-view">');
    const labels: LabelInput[] = [];
    for (const b of lens.borders) {
      const entry = lens.legend.find((l) => l.key === b.empireId);
      if (!entry) continue;
      const d = b.loops
        .filter((loop) => loop.length >= 3)
        .map((loop) => `M ${loop.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')} Z`)
        .join(' ');
      if (!d) continue;
      lines.push(
        `  <path d="${d}" fill="${entry.color}" fill-opacity="${Math.min(1, 0.42 * look.fill).toFixed(2)}" fill-rule="evenodd" stroke="${entry.color}" stroke-width="${(1.8 * look.border).toFixed(1)}" />`
      );
      const lp = b.labelPlacement;
      if (lens.named && lp && entry.key !== 'other') {
        labels.push({ id: entry.key, name: entry.label, systemCount: b.systemCount, x: lp.x, y: lp.y, radius: lp.inscribedRadius, width: lp.innerWidth });
      }
    }
    lines.push('</g>');
    lines.push('<g id="legend">');
    // Divisions are named on the map, and there are too many of them to list
    (mapMode === 'divisions' ? [] : lens.legend).forEach((l, i) => {
      const y = top + r * 2 - (40 + (lens.legend.length - i) * 46) * u;
      lines.push(
        `  <rect x="${left + 40 * u}" y="${y - 24 * u}" width="${30 * u}" height="${30 * u}" rx="${5 * u}" fill="${l.color}" />`,
        `  <text x="${left + 84 * u}" y="${y}" fill="${look.labelColor}" font-size="${28 * u}">${escapeXml(l.label)}</text>`
      );
    });
    lines.push('</g>');
    if (layers.regionLabels) {
      for (const pl of layoutLabels(labels, {
        unitFont: frame.r * 0.07 * look.labelScale,
        unitSystems: galaxy.systems.length,
        minFont: 24 * u * look.labelScale,
        maxFont: 84 * u * look.labelScale,
        measure: (t) => t.length * 0.6,
      })) {
        pl.lines.forEach((ln, i) =>
          lines.push(
            `  <text text-anchor="middle" dominant-baseline="middle" x="${pl.x.toFixed(1)}" y="${(pl.firstLineY + i * pl.lineHeight).toFixed(1)}" fill="${look.labelColor}" stroke="${look.labelHalo}" stroke-width="${(pl.fontSize * 0.11).toFixed(1)}" paint-order="stroke" font-size="${pl.fontSize.toFixed(1)}" font-weight="500">${escapeXml(ln)}</text>`
          )
        );
      }
    }
  } else if (layers.empires && mapMode !== 'regions') {
    const borders = territories();
    lines.push('<g id="empires">');
    const labelInputs: LabelInput[] = [];
    let hatchIdx = 0;
    for (const border of borders) {
      const emp = empireMap.get(border.empireId);
      if (!emp) continue;
      const d = border.loops
        .filter((loop) => loop.length >= 3)
        .map(
          (loop) =>
            `M ${loop[0].x.toFixed(1)} ${loop[0].y.toFixed(1)} ` +
            loop
              .slice(1)
              .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
              .join(' ') +
            ' Z'
        )
        .join(' ');
      if (!d) continue;

      const isShared = !!border.coEmpireIds && border.coEmpireIds.length >= 2;
      if (isShared) {
        const coColors = border
          .coEmpireIds!.map((id) => empireMap.get(id)?.color)
          .filter((c): c is string => !!c);
        if (coColors.length === 0) continue;
        const patId = `hatch-${hatchIdx++}`;
        const c0 = coColors[0];
        const c1 = coColors[1] ?? coColors[0];
        lines.push(
          `  <defs><pattern id="${patId}" width="24" height="24" patternUnits="userSpaceOnUse">
            <rect width="24" height="24" fill="${look.background}" fill-opacity="0.35" />
            <path d="M -6 6 L 6 -6 M 0 24 L 24 0 M 18 30 L 30 18" stroke="${c0}" stroke-opacity="0.72" stroke-width="5" />
            <path d="M -6 18 L 6 30 M 0 0 L 24 24 M 18 -6 L 30 6" stroke="${c1}" stroke-opacity="0.72" stroke-width="5" />
          </pattern></defs>`
        );
        lines.push(
          `  <path d="${d}" fill="url(#${patId})" fill-rule="evenodd" stroke="${c0}" stroke-opacity="0.88" stroke-width="3.2" stroke-dasharray="14 10" stroke-linejoin="round" />`
        );
        continue;
      }

      const clipId = `clip-${border.empireId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      lines.push(`  <defs><clipPath id="${clipId}"><path d="${d}" clip-rule="evenodd" /></clipPath></defs>`);
      lines.push(
        `  <path d="${d}" fill="${emp.color}" fill-opacity="${Math.min(1, 0.16 * look.fill).toFixed(2)}" fill-rule="evenodd" stroke="${emp.color}" stroke-opacity="0.85" stroke-width="${(1.9 * look.border).toFixed(1)}"${look.borderDash.length ? ` stroke-dasharray="${look.borderDash.map((n) => n * 2.2).join(' ')}"` : ''} stroke-linejoin="round" />`
      );
      if (border.labelPlacement) {
        const lp = border.labelPlacement;
        labelInputs.push({
          id: emp.id,
          name: look.uppercase ? emp.name.toUpperCase() : emp.name,
          systemCount: border.systemCount,
          x: lp.x,
          y: lp.y,
          radius: lp.inscribedRadius,
          width: lp.innerWidth,
        });
      }
    }
    if (layers.regionLabels) {
      const placed = layoutLabels(labelInputs, {
        unitFont: frame.r * 0.07 * look.labelScale,
        unitSystems: galaxy.systems.length,
        minFont: 24 * u * look.labelScale,
        maxFont: 84 * u * look.labelScale,
        // No canvas to measure with here; 0.6 em is a safe average for bold sans-serif
        measure: (t) => t.length * 0.6,
      });
      for (const pl of placed) {
        const emp = empireMap.get(pl.id)!;
        if (pl.leader) {
          const ex = Math.max(pl.box.x0, Math.min(pl.box.x1, pl.leader.x));
          const ey = Math.max(pl.box.y0, Math.min(pl.box.y1, pl.leader.y));
          lines.push(
            `  <line x1="${ex.toFixed(1)}" y1="${ey.toFixed(1)}" x2="${pl.leader.x.toFixed(1)}" y2="${pl.leader.y.toFixed(1)}" stroke="${emp.color}" stroke-width="3" />`
          );
        }
        if (pl.emblemY !== null && look.emblems) {
          const sp = galaxy.species.find((s) => s.id === emp.speciesId);
          const embClip = `svg-emb-${emp.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
          const half = pl.emblemSize * 0.5;
          lines.push(
            `  <g transform="translate(${(pl.x - half).toFixed(1)}, ${(pl.emblemY - half).toFixed(1)}) scale(${(pl.emblemSize / 100).toFixed(2)})" opacity="0.92">${buildEmblemInnerSVG(resolveEmpireEmblem(emp, sp), emp.color, embClip)}</g>`
          );
        }
        const tspans = pl.lines
          .map(
            (ln, i) =>
              `<tspan x="${pl.x.toFixed(1)}" y="${(pl.firstLineY + i * pl.lineHeight).toFixed(1)}">${escapeXml(ln)}</tspan>`
          )
          .join(' ');
        lines.push(
          `  <text text-anchor="middle" dominant-baseline="middle" fill="${look.labelColor}" fill-opacity="0.94" stroke="${look.labelHalo}" stroke-width="${Math.max(2, pl.fontSize * 0.11).toFixed(1)}" paint-order="stroke" font-size="${pl.fontSize.toFixed(1)}" font-weight="500">${tspans}</text>`
        );
      }
    }
    lines.push('</g>');
  }

  if (layers.wilds && mapMode !== 'regions' && (!lens || mapMode === 'divisions' || mapMode === 'danger')) {
    const then = isLive ? null : snap;
    lines.push(wildSVG(wildAreas(galaxy, wildSystems(galaxy, then), then), look, layers.regionLabels, escapeXml, u));
  }

  // Hierarchy polygons
  if (layers.subSectors) {
    lines.push('<g id="sub-sectors" fill="none" stroke="#94b3e8" stroke-opacity="0.22" stroke-width="0.9" stroke-dasharray="5 5">');
    for (const sub of galaxy.subSectors) {
      if (sub.polygon.length >= 3) {
        lines.push(`  <polygon points="${polyToPoints(sub.polygon)}" />`);
      }
    }
    lines.push('</g>');
  }

  if (layers.sectors) {
    lines.push('<g id="sectors" fill="none" stroke="#7dafff" stroke-opacity="0.38" stroke-width="1.4">');
    for (const sec of galaxy.sectors) {
      if (sec.polygon.length >= 3) {
        lines.push(`  <polygon points="${polyToPoints(sec.polygon)}" />`);
      }
    }
    lines.push('</g>');
  }

  if (layers.superSectors) {
    lines.push('<g id="super-sectors" fill="none" stroke="#93c5fd" stroke-opacity="0.55" stroke-width="2.4">');
    for (const ss of galaxy.superSectors) {
      if (ss.polygon.length >= 3) {
        lines.push(`  <polygon points="${polyToPoints(ss.polygon)}" />`);
      }
    }
    lines.push('</g>');
  }

  if (layers.quadrants) {
    lines.push('<g id="quadrants" fill="none" stroke-width="3.6">');
    for (const q of galaxy.quadrants) {
      if (q.polygon.length >= 3) {
        lines.push(
          `  <polygon points="${polyToPoints(q.polygon)}" stroke="${q.color}" stroke-opacity="0.7" />`
        );
      }
    }
    lines.push('</g>');
  }

  if (mapMode === 'regions') {
    const map = buildRegions(galaxy, isLive ? galaxy.currentYear : snap?.year ?? displayYear, snap, territories());
    const pen = new SvgCanvas();
    const ctx = pen as unknown as CanvasRenderingContext2D;
    // Drawn on a page the size of a large window, so that names keep a readable size next to the map
    const page = 1500;
    const k = page / (r * 2);
    const to = (p: Vec2) => ({ x: (p.x - left) * k, y: (p.y - top) * k });
    drawRegionBase(ctx, galaxy, map, layers, look, to, 1.6);
    drawRegionTop(ctx, galaxy, map, layers, look, to, { w: page, h: page, zoom: 1.6, flat: true, topInset: 0, showKey: true, selectedId: null, hoveredId: null });
    lines.push(`<g id="atlas" transform="translate(${left} ${top}) scale(${(1 / k).toFixed(5)})">`, ...pen.out, '</g>');
  }

  // Hyperlanes
  if (layers.hyperlanes && mapMode !== 'regions') {
    lines.push('<g id="hyperlanes" stroke-linecap="round">');
    for (const lane of galaxy.hyperlanes) {
      const a = systemMap.get(lane.from);
      const b = systemMap.get(lane.to);
      if (!a || !b) continue;
      const tier = tierIn(lane, displayYear) - 1;
      const opacity = Math.min(1, [0.18, 0.28, 0.45, 0.75][tier] * (look.sky ? 1 : 1.5)).toFixed(2);
      lines.push(
        `  <line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${look.ink}" stroke-opacity="${opacity}" stroke-width="${[1.1, 1.7, 2.8, 4.6][tier] * Math.max(0.5, u)}" />`
      );
    }
    lines.push('</g>');
  }

  // Star Systems
  if (layers.stars && mapMode !== 'regions') {
    lines.push('<g id="stars">');
    for (const sys of galaxy.systems) {
      const meta = SPECTRAL_META[sys.spectralClass];
      const owner = getOwner(sys.id, sys.empireId);
      const emp = owner ? empireMap.get(owner) : null;
      lines.push(
        `  <circle cx="${sys.x.toFixed(1)}" cy="${sys.y.toFixed(1)}" r="${sys.radius.toFixed(
          1
        )}" fill="${look.starColor ?? meta.color}" />`
      );
      const coOwners = isLive ? getSystemEmpires(sys) : snap?.systemCoOwners?.[sys.id] ?? [];
      if (coOwners.length >= 2 && layers.empires) {
        const rr = sys.radius + 4.5;
        lines.push(
          `  <circle cx="${sys.x.toFixed(1)}" cy="${sys.y.toFixed(1)}" r="${rr.toFixed(
            1
          )}" fill="none" stroke="#f8fafc" stroke-width="1.5" stroke-dasharray="4 3" />`
        );
      } else if (emp && layers.starNationHalos) {
        lines.push(
          `  <circle cx="${sys.x.toFixed(1)}" cy="${sys.y.toFixed(1)}" r="${(
            sys.radius + 4
          ).toFixed(1)}" fill="none" stroke="${emp.color}" stroke-width="1.6" />`
        );
      }
    }
    lines.push('</g>');
  }

  // Labels
  if (layers.regionLabels) {
    lines.push('<g id="labels" text-anchor="middle">');
    for (const q of layers.quadrants ? galaxy.quadrants : []) {
      lines.push(
        `  <text x="${q.centroid.x.toFixed(1)}" y="${q.centroid.y.toFixed(1)}" fill="${
          q.color
        }" font-size="${36 * u}" font-weight="700" opacity="0.85">${escapeXml(q.name.toUpperCase())}</text>`
      );
    }
    for (const ss of layers.superSectors ? galaxy.superSectors : []) {
      lines.push(
        `  <text x="${ss.centroid.x.toFixed(1)}" y="${(ss.centroid.y + 26 * u).toFixed(
          1
        )}" fill="${look.labelColor}" font-size="${18 * u}" font-weight="600" opacity="0.72">${escapeXml(
          ss.name
        )}</text>`
      );
    }
    lines.push('</g>');
  }

  // A page that shows one region has room for the name of every star, and tells where its roads lead
  if (galaxy.focus && mapMode !== 'regions') {
    const size = (galaxy.systems.length <= 40 ? 34 : 22) * u;
    const halo = `stroke="${look.labelHalo}" paint-order="stroke"`;
    lines.push(`<g id="star-names" text-anchor="middle" font-size="${size.toFixed(2)}" fill="${look.labelColor}" ${halo} stroke-width="${(3 * u).toFixed(2)}">`);
    for (const s of layers.stars && galaxy.systems.length <= 160 ? galaxy.systems : []) {
      lines.push(`  <text x="${s.x.toFixed(1)}" y="${(s.y + s.radius * Math.max(u, 0.35) + size * 1.05).toFixed(1)}">${escapeXml(s.name)}</text>`);
    }
    lines.push('</g>');
  }
  const exits = exitsOf(galaxy);
  if (exits.length && mapMode !== 'regions') {
    lines.push(`<g id="ways-out" font-size="${((galaxy.focus ? 26 : 34) * u).toFixed(2)}" font-style="italic" fill="${look.labelColor}" stroke="${look.labelHalo}" stroke-width="${(3 * u).toFixed(2)}" paint-order="stroke">`);
    for (const { from, x, y, name } of exits) {
      const angle = Math.atan2(y - from.y, x - from.x);
      const reach = Math.min(Math.hypot(x - from.x, y - from.y), 110 * Math.max(0.4, u));
      const [ex, ey] = [from.x + Math.cos(angle) * reach, from.y + Math.sin(angle) * reach];
      lines.push(
        `  <line x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${look.ink}" stroke-opacity="0.6" stroke-width="${(2.4 * u).toFixed(2)}" stroke-dasharray="${8 * u} ${6 * u}" />`
      );
      if (name) lines.push(`  <text x="${ex.toFixed(1)}" y="${(ey + (ey < from.y ? -8 : 20) * u).toFixed(1)}" text-anchor="middle">${escapeXml(`To ${name}`)}</text>`);
    }
    lines.push('</g>');
  }

  if (layers.markers && galaxy.markers?.length) {
    lines.push('<g id="markers">', ...galaxy.markers.map((m) => `  ${markerSVG(m, look, escapeXml, u)}`), '</g>');
  }

  lines.push('</svg>');
  return lines.join('\n');
}

export function exportGalaxySVG(
  galaxy: GalaxyData,
  layers: LayerVisibility,
  displayYear: number,
  mapMode: MapMode | 'custom'
) {
  const svg = buildGalaxySVG(galaxy, layers, displayYear, mapMode);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const slug = galaxy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  downloadBlob(blob, `${slug}-yr${displayYear}.svg`);
}
