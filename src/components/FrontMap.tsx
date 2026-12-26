import React, { useMemo, useState } from 'react';
import { campaignsOf } from '../sim/campaigns';
import type { GalacticWar } from '../sim/chronicle';
import { isBattle, shortNationName } from '../sim/narrative';
import type { GalaxyData, StarSystem } from '../types/galaxy';
import { count } from './format';

interface Props { galaxy: GalaxyData; war: GalacticWar; uptoYear?: number }
const W = 560, H = 320;
/** The two sides always look the same here, since the colors of two nations can be close to each other. */
const ATTACK = '#f59e0b', DEFEND = '#38bdf8', OTHER = '#94a3b8';

/** Who held what, and where they fought, year by year. */
export const FrontMap: React.FC<Props> = ({ galaxy, war, uptoYear = galaxy.currentYear }) => {
  const view = useMemo(() => {
    const at = new Map(galaxy.systems.map((s) => [s.id, s]));
    const fights = war.events.filter((e) => isBattle(e) && e.systemId && at.has(e.systemId));
    const record = galaxy.wars?.find((w) => w.id === war.id);
    const core = new Set([...fights.map((e) => e.systemId!), ...(record?.taken ?? []).map((t) => t.systemId)].filter((id) => at.has(id)));
    if (!core.size) return null;
    const spots = [...core].map((id) => at.get(id)!);
    let [x0, x1] = [Math.min(...spots.map((s) => s.x)), Math.max(...spots.map((s) => s.x))], [y0, y1] = [Math.min(...spots.map((s) => s.y)), Math.max(...spots.map((s) => s.y))];
    // Room around the front, for the country behind it, in the shape of the picture
    const pad = Math.max(60, (x1 - x0) * 0.25, (y1 - y0) * 0.25);
    x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
    const wide = Math.max(x1 - x0, ((y1 - y0) * W) / H), tall = (wide * H) / W;
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2], k = W / wide;
    const place = (s: StarSystem): [number, number] => [(s.x - (cx - wide / 2)) * k, (s.y - (cy - tall / 2)) * k];
    const shown = galaxy.systems.map((s) => ({ s, p: place(s) })).filter(({ p }) => p[0] > -20 && p[0] < W + 20 && p[1] > -20 && p[1] < H + 20);
    const inside = new Map(shown.map((x) => [x.s.id, x.p]));
    const lanes = galaxy.hyperlanes.filter((l) => inside.has(l.from) && inside.has(l.to));
    const years = galaxy.snapshots.map((s) => s.year).filter((y) => y >= war.startYear - 25 && y <= Math.min(uptoYear, war.endYear));
    return { shown, inside, lanes, years: years.length ? years : [war.startYear], fights, place, core };
  }, [galaxy, war, uptoYear]);
  const [step, setStep] = useState<number | null>(null);
  if (!view) return null;
  const { shown, inside, lanes, years, fights, core } = view;
  const i = Math.min(step ?? years.length - 1, years.length - 1), year = years[i];
  const owners = galaxy.snapshots.find((s) => s.year === year)?.systemOwners ?? {};
  const attackers = [war.aggressorId, ...war.aggressorAllyIds], defenders = [war.defenderId, ...war.defenderAllyIds], sides = new Set([...attackers, ...defenders]);
  const color = (id: string | null | undefined) => (!id ? undefined : attackers.includes(id) ? ATTACK : defenders.includes(id) ? DEFEND : OTHER);
  const now = fights.filter((e) => e.year === year);
  // An arrow starts at the nearest star the attacker held before the battle
  const before = galaxy.snapshots.filter((s) => s.year < year).at(-1)?.systemOwners ?? owners;
  const arrows = now.flatMap((e) => {
    const to = inside.get(e.systemId!), by = e.battle?.attackerId;
    if (!to || !by) return [];
    const from = shown.filter((x) => before[x.s.id] === by && x.s.id !== e.systemId).map((x) => ({ p: x.p, d: Math.hypot(x.p[0] - to[0], x.p[1] - to[1]) })).sort((a, b) => a.d - b.d)[0];
    return from && from.d > 8 ? [{ id: e.id, from: from.p, to, held: e.empireId !== by }] : [];
  });
  const held = (id: string) => shown.filter((x) => owners[x.s.id] === id).length;
  const name = (id: string) => galaxy.empires.find((e) => e.id === id)?.name ?? 'Unknown';
  const mark = `front-${war.id}`;
  return (
    <figure className="front-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`The front in Year ${year}: ${name(war.aggressorId)} holds ${count(held(war.aggressorId), 'system')} shown, ${name(war.defenderId)} holds ${held(war.defenderId)}`}>
        <defs>
          <marker id={mark} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="#f8fafc" /></marker>
        </defs>
        {shown.map(({ s, p }) => {
          const c = color(owners[s.id]);
          return c && <circle key={s.id} cx={p[0]} cy={p[1]} r={sides.has(owners[s.id]!) ? 17 : 13} fill={c} opacity={sides.has(owners[s.id]!) ? 0.3 : 0.1} />;
        })}
        {lanes.map((l) => {
          const [a, b] = [inside.get(l.from)!, inside.get(l.to)!];
          return <line key={l.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#64748b" strokeWidth={0.8} opacity={0.55} />;
        })}
        {shown.map(({ s, p }) => <circle key={s.id} cx={p[0]} cy={p[1]} r={core.has(s.id) ? 3.4 : 2.2} fill={sides.has(owners[s.id] ?? '') ? color(owners[s.id]) : '#94a3b8'} stroke="#0b1120" strokeWidth={0.8} />)}
        {arrows.map((a) => (
          <g key={a.id}>
            <line x1={a.from[0]} y1={a.from[1]} x2={a.to[0] - (a.to[0] - a.from[0]) * 0.12} y2={a.to[1] - (a.to[1] - a.from[1]) * 0.12} stroke="#f8fafc" strokeWidth={2} strokeDasharray={a.held ? '4 3' : undefined} markerEnd={`url(#${mark})`} />
          </g>
        ))}
        {now.map((e) => {
          const p = inside.get(e.systemId!)!, s = shown.find((x) => x.s.id === e.systemId)!.s;
          return <text key={e.id} x={Math.max(30, Math.min(W - 30, p[0]))} y={p[1] < 24 ? p[1] + 18 : p[1] - 9} textAnchor="middle" className="front-name">{s.name}</text>;
        })}
      </svg>
      <figcaption>
        <span className="front-key">
          {([[ATTACK, attackers], [DEFEND, defenders]] as const).map(([c, ids]) => <span key={c}><span className="color-dot" style={{ background: c }} />{ids.map((id) => shortNationName(name(id))).join(', ')}</span>)}
        </span>
        {years.length > 1 && <input type="range" min={0} max={years.length - 1} value={i} onChange={(e) => setStep(Number(e.target.value))} aria-label="Year shown on the map of the front" aria-valuetext={`Year ${year}`} />}
        <strong>{year < war.startYear ? `Year ${year}, before the war` : `Year ${year}`}</strong>
        <span className="life-dim">
          {now.length ? `${now.map((e) => e.title).join(', ')}. ` : ''}Arrows show attacks{arrows.some((a) => a.held) ? ', dashed where they failed' : ''}.
        </span>
      </figcaption>
    </figure>
  );
};

/** The offensives of a war and the peace that ended it. */
export const WarCourse: React.FC<Props> = ({ galaxy, war, uptoYear = galaxy.currentYear }) => {
  const campaigns = useMemo(() => campaignsOf(war.events, new Map((galaxy.figures ?? []).map((f) => [f.id, f])), new Map(galaxy.systems.map((s) => [s.id, s]))), [galaxy, war]);
  const record = galaxy.wars?.find((w) => w.id === war.id), treaty = record?.endYear != null && record.endYear <= uptoYear ? record.treaty : undefined;
  if (!campaigns.length && !treaty) return null;
  return (
    <div className="war-course">
      {campaigns.length > 0 && (
        <section>
          <h4>Campaigns</h4>
          <ul className="plain-list">
            {campaigns.map((c, i) => (
              <li key={i}>
                <strong>{c.name}</strong> <span className="war-years">{c.from === c.to ? c.from : `${c.from}–${c.to}`}</span>
                <span className="life-dim"> {galaxy.empires.find((e) => e.id === c.by)?.name}, {count(c.battles.length, 'battle')}, {c.taken ? `${count(c.taken, 'system')} taken` : 'no ground gained'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {treaty && treaty.length > 0 && (
        <section>
          <h4>Terms of peace</h4>
          <ol className="treaty">{treaty.map((c, i) => <li key={i}>{c.text}.</li>)}</ol>
        </section>
      )}
    </div>
  );
};
