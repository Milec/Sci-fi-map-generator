import { buildEmblemInnerSVG, resolveEmpireEmblem } from '../render/emblem';
import { computeEmpireBorders } from '../render/empireBorders';
import { getSnapshotForYear } from '../sim/generator';
import { getSystemBorderShares, getSystemEmpires } from '../sim/ownership';
import { SPECTRAL_META } from '../sim/systems';
import { DEFAULT_GALAXY_CONFIG, type GalaxyData, type LayerVisibility, type Vec2 } from '../types/galaxy';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  triggerDownload(blob, `${slug}-${galaxy.config.seed}.json`);
}

export function parseGalaxyJSON(text: string): GalaxyData {
  const parsed = JSON.parse(text) as GalaxyData;
  if (
    !parsed ||
    !Array.isArray(parsed.quadrants) ||
    !Array.isArray(parsed.systems) ||
    !parsed.config
  ) {
    throw new Error('Invalid galaxy JSON format');
  }
  return {
    ...parsed,
    config: {
      ...DEFAULT_GALAXY_CONFIG,
      ...parsed.config,
    },
    tradeRoutes: Array.isArray(parsed.tradeRoutes) ? parsed.tradeRoutes : [],
    formationFrames: Array.isArray(parsed.formationFrames) ? parsed.formationFrames : [],
    gravityField: Array.isArray(parsed.gravityField) ? parsed.gravityField : [],
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function polyToPoints(poly: Vec2[]): string {
  return poly.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function buildGalaxySVG(
  galaxy: GalaxyData,
  layers: LayerVisibility,
  displayYear: number
): string {
  const pad = 120;
  const r = galaxy.radius + pad;
  const snap = getSnapshotForYear(galaxy, displayYear);
  const isLive = displayYear >= galaxy.currentYear;
  const empireMap = new Map(galaxy.empires.map((e) => [e.id, e]));
  const systemMap = new Map(galaxy.systems.map((s) => [s.id, s]));

  const getOwner = (sysId: string, liveOwner: string | null) =>
    isLive ? liveOwner : snap?.systemOwners[sysId] ?? null;

  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-r} ${-r} ${r * 2} ${r * 2}" width="2048" height="2048" style="background:#050812;font-family:Inter,sans-serif">`
  );

  // Nebulae
  if (layers.nebulae) {
    lines.push('<g id="nebulae">');
    for (const neb of galaxy.nebulae) {
      lines.push(
        `  <circle cx="${neb.x.toFixed(1)}" cy="${neb.y.toFixed(1)}" r="${neb.radius.toFixed(
          1
        )}" fill="${neb.color}" fill-opacity="0.14" />`
      );
    }
    lines.push('</g>');
  }

  // Continuous organic empire territories & pushing borders
  if (layers.empires) {
    const borders = computeEmpireBorders(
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
      }
    );
    lines.push('<g id="empires">');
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
      if (d) {
        const clipId = `clip-${border.empireId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        lines.push(`  <defs><clipPath id="${clipId}"><path d="${d}" clip-rule="evenodd" /></clipPath></defs>`);
        lines.push(
          `  <path d="${d}" fill="${emp.color}" fill-opacity="0.16" fill-rule="evenodd" stroke="${emp.color}" stroke-opacity="0.85" stroke-width="3.2" stroke-linejoin="round" />`
        );
        if (layers.regionLabels && border.loops[0] && border.loops[0].length >= 3) {
          let bestLoop = border.loops[0];
          let bestBoxArea = 0;
          let bx0 = 0, bx1 = 0, by0 = 0, by1 = 0;
          for (const lp of border.loops) {
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (const p of lp) {
              if (p.x < minX) minX = p.x;
              if (p.x > maxX) maxX = p.x;
              if (p.y < minY) minY = p.y;
              if (p.y > maxY) maxY = p.y;
            }
            const area = (maxX - minX) * (maxY - minY);
            if (area > bestBoxArea) {
              bestBoxArea = area;
              bestLoop = lp;
              bx0 = minX; bx1 = maxX; by0 = minY; by1 = maxY;
            }
          }
          const cx = bestLoop.reduce((s, p) => s + p.x, 0) / bestLoop.length;
          const cy = bestLoop.reduce((s, p) => s + p.y, 0) / bestLoop.length;
          const fontSize = Math.max(16, Math.min(68, (bx1 - bx0) / Math.max(4, emp.name.length * 0.72), (by1 - by0) * 0.45));
          const sp = galaxy.species.find((s) => s.id === emp.speciesId);
          const emb = resolveEmpireEmblem(emp, sp);
          const embScale = Math.max(0.32, Math.min(0.85, fontSize / 48));
          const embClip = `svg-emb-${emp.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
          lines.push(
            `  <g transform="translate(${(cx - 50 * embScale).toFixed(1)}, ${(cy - fontSize * 0.65 - 95 * embScale).toFixed(1)}) scale(${embScale.toFixed(2)})" opacity="0.88">${buildEmblemInnerSVG(emb, emp.color, embClip)}</g>`
          );
          lines.push(
            `  <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" clip-path="url(#${clipId})" text-anchor="middle" dominant-baseline="middle" fill="#f8fafc" fill-opacity="0.92" stroke="#040711" stroke-width="${Math.max(2, fontSize * 0.12).toFixed(1)}" paint-order="stroke" font-size="${fontSize.toFixed(1)}" font-weight="800">${escapeXml(emp.name.toUpperCase())}</text>`
          );
        }
      }
    }
    lines.push('</g>');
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

  // Hyperlanes
  if (layers.hyperlanes) {
    lines.push('<g id="hyperlanes" stroke-linecap="round">');
    for (const lane of galaxy.hyperlanes) {
      const a = systemMap.get(lane.from);
      const b = systemMap.get(lane.to);
      if (!a || !b) continue;
      lines.push(
        `  <line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(
          1
        )}" stroke="#82b0f5" stroke-opacity="${lane.isMajor ? '0.4' : '0.22'}" stroke-width="${
          lane.isMajor ? '1.8' : '1.1'
        }" />`
      );
    }
    lines.push('</g>');
  }

  // Star Systems
  if (layers.stars) {
    lines.push('<g id="stars">');
    for (const sys of galaxy.systems) {
      const meta = SPECTRAL_META[sys.spectralClass];
      const owner = getOwner(sys.id, sys.empireId);
      const emp = owner ? empireMap.get(owner) : null;
      lines.push(
        `  <circle cx="${sys.x.toFixed(1)}" cy="${sys.y.toFixed(1)}" r="${sys.radius.toFixed(
          1
        )}" fill="${meta.color}" />`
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
    for (const q of galaxy.quadrants) {
      lines.push(
        `  <text x="${q.centroid.x.toFixed(1)}" y="${q.centroid.y.toFixed(1)}" fill="${
          q.color
        }" font-size="36" font-weight="700" opacity="0.85">${escapeXml(q.name.toUpperCase())}</text>`
      );
    }
    for (const ss of galaxy.superSectors) {
      lines.push(
        `  <text x="${ss.centroid.x.toFixed(1)}" y="${(ss.centroid.y + 26).toFixed(
          1
        )}" fill="#bfdbfe" font-size="18" font-weight="600" opacity="0.72">${escapeXml(
          ss.name
        )}</text>`
      );
    }
    lines.push('</g>');
  }

  lines.push('</svg>');
  return lines.join('\n');
}

export function exportGalaxySVG(
  galaxy: GalaxyData,
  layers: LayerVisibility,
  displayYear: number
) {
  const svg = buildGalaxySVG(galaxy, layers, displayYear);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const slug = galaxy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerDownload(blob, `${slug}-yr${displayYear}.svg`);
}
