import { FEATURES, PHENOMENA } from '../sim/features';
import React, { useMemo, useState } from 'react';
import { duration, motionOf } from '../sim/astronomy';
import { DEPTHS, specialtyName } from '../sim/specialties';
import { Printer } from 'lucide-react';
import { chainOfCommand, holderText } from '../sim/administration';
import { noteText, personNote } from '../sim/etymology';
import { biomeLabel } from '../sim/narrative';
import { getSystemEmpires } from '../sim/ownership';
import { DEFAULT_TRAVEL, formatDays } from '../sim/routing';
import { LANE_TIERS, tierOf } from '../sim/roads';
import { gridRef } from '../render/regions';
import { SPECTRAL_META } from '../sim/systems';
import { MARKER_ICONS } from '../render/markers';
import { armiesOn, troopsOn } from '../sim/armies';
import { inRuins } from '../sim/cities';
import { ROLES } from '../sim/figures';
import type { GalaxyData, Planet } from '../types/galaxy';
import { formatPeople } from './format';
import { Dialog } from './Dialog';

const MAP = 260;

/** Its cities, and how the people there speak, eat, believe, and are governed. */
function lifeOn(g: GalaxyData, p: Planet): string {
  const towns = (p.cities ?? []).filter((c) => c.until === undefined).slice(0, 4).map((c) => `${c.name} (Year ${c.since}${inRuins(c) ? ', in ruins' : ''})`);
  const tongue = g.languages?.find((l) => l.id === p.speech?.id), crop = g.crops?.find((c) => c.id === p.ecology?.crop), faith = g.faiths?.find((f) => f.id === p.faithId);
  const holder = g.empires.find((e) => e.id === p.occupied?.from), armies = armiesOn(g.armies ?? [], p.id), garrison = troopsOn(g.armies ?? [], p);
  return [
    towns.length > 0 && `Cities: ${towns.join(', ')}.`,
    tongue && `Language: ${tongue.name}.`,
    crop && `Staple: ${crop.name}.`,
    faith && `Faith: ${faith.name}.`,
    p.holy && `Holy site: ${p.holy.name}. ${p.holy.why}`,
    garrison > 0 && `Garrison: ${formatPeople(garrison)}${armies.length ? `, with the ${armies.slice(0, 2).map((a) => a.name).join(' and the ')}` : ''}.`,
    p.occupied && `Under occupation since Year ${p.occupied.since}${holder ? `, taken from ${holder.name}` : ''}.`,
  ].filter(Boolean).join(' ');
}

/** One page about a star system, laid out for paper. */
export const SystemSheet: React.FC<{ galaxy: GalaxyData; systemId: string; onClose: () => void }> = ({ galaxy, systemId, onClose }) => {
  const [withNotes, setWithNotes] = useState(true);
  const sys = galaxy.systems.find((s) => s.id === systemId);
  const near = useMemo(() => {
    if (!sys) return [];
    const d = (s: typeof sys) => Math.hypot(s.x - sys.x, s.y - sys.y);
    return [...galaxy.systems].sort((a, b) => d(a) - d(b)).slice(0, 14);
  }, [galaxy.systems, sys]);
  if (!sys) return null;

  const travel = galaxy.travel ?? DEFAULT_TRAVEL;
  const name = (id: string | null) => galaxy.empires.find((e) => e.id === id)?.name;
  const owners = getSystemEmpires(sys).map(name).filter(Boolean).join(', ') || 'Unclaimed';
  const command = sys.empireId ? chainOfCommand(galaxy, sys.empireId, sys) : [];
  const regions = [
    galaxy.sectors.find((r) => r.id === sys.sectorId)?.name,
    galaxy.superSectors.find((r) => r.id === sys.superSectorId)?.name,
    galaxy.quadrants.find((r) => r.id === sys.quadrantId)?.name,
  ].filter(Boolean);
  const neighbours = galaxy.hyperlanes
    .filter((l) => l.from === sys.id || l.to === sys.id)
    .flatMap((l) => {
      const s = galaxy.systems.find((x) => x.id === (l.from === sys.id ? l.to : l.from));
      if (!s) return [];
      const lane = LANE_TIERS[tierOf(l)];
      const ly = (Math.hypot(s.x - sys.x, s.y - sys.y, s.z - sys.z) / galaxy.radius) * travel.radiusLy;
      return [{ s, lane: lane.label.toLowerCase(), days: ly / travel.lyPerDay / lane.speed }];
    })
    .sort((a, b) => a.days - b.days);
  const events = galaxy.events.filter((e) => e.systemId === sys.id).slice(-8);
  const notable = (galaxy.figures ?? []).filter((f) => f.systemId === sys.id).sort((a, b) => b.fame - a.fame || b.born - a.born).slice(0, 6);
  const markers = (galaxy.markers ?? []).filter((m) => m.systemId === sys.id && (withNotes || !m.secret));

  const reach = Math.max(1, ...near.map((s) => Math.max(Math.abs(s.x - sys.x), Math.abs(s.y - sys.y))));
  const at = (s: { x: number; y: number }) => ({
    x: MAP / 2 + ((s.x - sys.x) / reach) * (MAP / 2 - 34),
    y: MAP / 2 + ((s.y - sys.y) / reach) * (MAP / 2 - 22),
  });
  const shown = new Set(near.map((s) => s.id));

  return (
    <Dialog
      title={`${sys.name} sheet`}
      className="dialog-sheet"
      onClose={onClose}
      tools={
        <>
          {!galaxy.playerCopy && (
            <label className="toggle-row">
              <span>My notes and secrets</span>
              <input type="checkbox" checked={withNotes} onChange={(e) => setWithNotes(e.target.checked)} />
            </label>
          )}
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={13} /> Print
          </button>
        </>
      }
    >
      <article className="print-sheet">
        <header>
          <div>
            <h1>{sys.name}</h1>
            <p>{SPECTRAL_META[sys.spectralClass].label} · {regions.join(', ')} · Square {gridRef(galaxy, sys)}</p>
            <p>
              <strong>{owners}</strong>
              {sys.isCapital ? ' (capital)' : ''} · Year {galaxy.currentYear}
            </p>
            {command.length > 0 && <p>{command.map((c) => { const n = personNote(galaxy, c.holder.name, c.holder.nameIn, c.holder.familyIn); return `${c.place}: ${holderText(c.holder)}${n ? ` (${noteText(n)})` : ''}`; }).join(' · ')}</p>}
            {neighbours.length > 0 && (
              <>
                <h2>Hyperlanes</h2>
                <ul>
                  {neighbours.map(({ s, lane, days }) => (
                    <li key={s.id}>
                      {s.name}, {formatDays(days)} by {lane}
                      {s.empireId !== sys.empireId ? ` (${name(s.empireId) ?? 'unclaimed'})` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <svg viewBox={`0 0 ${MAP} ${MAP}`} width={MAP} height={MAP} role="img" aria-label={`Stars around ${sys.name}`}>
            <rect width={MAP} height={MAP} fill="none" stroke="#94a3b8" />
            {galaxy.hyperlanes
              .filter((l) => shown.has(l.from) && shown.has(l.to))
              .map((l) => {
                const a = at(near.find((s) => s.id === l.from)!);
                const b = at(near.find((s) => s.id === l.to)!);
                return <line key={l.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#94a3b8" strokeWidth={1.2} />;
              })}
            {near.map((s) => {
              const p = at(s);
              const here = s.id === sys.id;
              return (
                <g key={s.id}>
                  <circle cx={p.x} cy={p.y} r={here ? 5 : 3} fill={here ? '#b91c1c' : '#0f172a'} />
                  <text x={p.x} y={p.y + (here ? 15 : 12)} textAnchor="middle" fontSize={here ? 10 : 7.5} fontWeight={here ? 700 : 400} fill="#0f172a">
                    {s.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </header>

        <h2>Worlds</h2>
        <table>
          <thead>
            <tr><th>Name</th><th>Type</th><th>Habitability</th><th>Gravity</th><th>Temperature</th><th>Day</th><th>Year</th><th>Held by</th><th>People</th></tr>
          </thead>
          <tbody>
            {sys.planets.map((p) => (
              <React.Fragment key={p.id}>
                <tr>
                  <td>{p.name}{p.isHomeworld ? ' (homeworld)' : ''}</td>
                  <td>{biomeLabel(p.biome)}</td>
                  <td>{p.habitability}%</td>
                  <td>{p.gravityG} g</td>
                  <td>{p.temperatureK - 273} °C</td>
                  <td>{motionOf(p, sys.spectralClass).dayHours === null ? 'None' : duration(motionOf(p, sys.spectralClass).dayHours! / 24)}</td>
                  <td>{duration(motionOf(p, sys.spectralClass).yearDays)}</td>
                  <td>{name(p.colonyEmpireId) ?? ''}</td>
                  <td>{p.populationBillions > 0 ? formatPeople(p.populationBillions) : ''}</td>
                </tr>
                {p.populationBillions > 0 && <tr className="sheet-note"><td colSpan={9}>{lifeOn(galaxy, p)}</td></tr>}
                {(p.anomaly || p.specialty || !!p.character?.features.length || p.character?.phenomenon || (withNotes && p.notes)) && (
                  <tr className="sheet-note">
                    <td colSpan={9}>{[p.specialty && `${DEPTHS[p.specialty.depth].word} ${specialtyName(p.specialty.kind, p.biome).toLowerCase()}, since Year ${p.specialty.since}.`, p.character?.renown && `Known as “${p.character.renown.title}”.`, !!p.character?.features.length && `${p.character.features.map((x) => FEATURES[x].name).join(', ')}.`, p.character?.phenomenon && `Now: ${PHENOMENA[p.character.phenomenon.kind].name}.`, p.anomaly && `Anomaly: ${p.anomaly}.`, withNotes && p.notes].filter(Boolean).join(' ')}</td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        {sys.stations.length > 0 && (
          <>
            <h2>Stations</h2>
            <ul>
              {sys.stations.map((st) => (
                <li key={st.id}>
                  {st.name}{name(st.empireId) ? `, ${name(st.empireId)}` : ''}
                </li>
              ))}
            </ul>
          </>
        )}
        {notable.length > 0 && (
          <>
            <h2>Notable people</h2>
            <ul>
              {notable.map((f) => (
                <li key={f.id}>
                  <strong>{f.name}</strong>, {ROLES[f.role].label.toLowerCase()}, {f.died === null ? `born in Year ${f.born}` : `Years ${f.born}–${f.died}`}
                  {f.deeds.length > 0 && `. ${f.deeds.slice(-2).map((d) => d.text).join('. ')}`}.
                </li>
              ))}
            </ul>
          </>
        )}
        {markers.length > 0 && (
          <>
            <h2>Markers</h2>
            <ul>
              {markers.map((m) => (
                <li key={m.id}>
                  <strong>{m.name || MARKER_ICONS[m.icon].label}</strong>
                  {m.secret ? ' (secret)' : ''}
                  {m.notes && `: ${m.notes}`}
                </li>
              ))}
            </ul>
          </>
        )}
        {events.length > 0 && (
          <>
            <h2>History</h2>
            <ul>
              {events.map((e) => (
                <li key={e.id}>
                  <strong>Year {e.year}.</strong> {e.description}
                </li>
              ))}
            </ul>
          </>
        )}
        {withNotes && sys.lore && (
          <>
            <h2>Notes</h2>
            <p className="sheet-lore">{sys.lore}</p>
          </>
        )}
      </article>
    </Dialog>
  );
};
