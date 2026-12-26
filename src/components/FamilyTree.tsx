import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown } from 'lucide-react';
import { personPortrait, standing } from '../render/likeness';
import { childrenOf } from '../sim/dynasties';
import { RULER_TRAIT_NOTES } from '../sim/leaders';
import type { GalaxyData, House, Person } from '../types/galaxy';
import { memberNote } from '../sim/etymology';
import { NameNote } from './NameNote';
import { Portrait } from './Portrait';

interface Props {
  galaxy: GalaxyData;
  house: House;
  /** Person to begin with; the latest ruler when absent */
  start?: string;
  onOpenRuler: (rulerId: string) => void;
  onOpenHouse: (houseId: string, personId?: string) => void;
}

const WIDE = 104, TALL = 132, GAP = 10, ROW = 176;

interface Spot { person: Person; x: number; y: number; spouse?: boolean }

/** Lays out a person, their descendants, and everyone's spouses, with parents centered over their children. */
export function layOut(h: House, root: Person, depth: number): { spots: Spot[]; lines: string[]; width: number; height: number } {
  const spots: Spot[] = [], lines: string[] = [];
  let edge = 0, rows = 0;
  const visit = (p: Person, level: number): number => {
    rows = Math.max(rows, level + 1);
    const spouses = (p.spouseIds ?? []).flatMap((id) => h.people.find((q) => q.id === id) ?? []);
    const width = (1 + spouses.length) * (WIDE + GAP);
    const before = edge, made = spots.length;
    const kids = level < depth ? childrenOf(h, p.id).filter((c) => !c.origin) : [];
    const at = kids.map((c) => visit(c, level + 1));
    if (!kids.length) edge = before + width;
    // The couple stands over the middle of their children, but never over somebody else's
    let x = kids.length ? (at[0] + at[at.length - 1]) / 2 - width / 2 : before;
    if (x < before) {
      const by = before - x;
      for (const s of spots.slice(made)) s.x += by;
      edge += by;
      x = before;
    }
    edge = Math.max(edge, x + width);
    spots.push({ person: p, x, y: level * ROW });
    spouses.forEach((s, i) => spots.push({ person: s, x: x + (i + 1) * (WIDE + GAP), y: level * ROW, spouse: true }));
    return x + width / 2;
  };
  visit(root, 0);
  // Lines are drawn last, once nobody moves any more
  const where = new Map(spots.map((s) => [s.person.id, s]));
  for (const s of spots) {
    if (s.spouse) {
      lines.push(`M${s.x - GAP} ${s.y + TALL / 2}H${s.x}`);
      continue;
    }
    const family = new Map<string, Spot[]>();
    for (const c of spots) {
      if (c.spouse || c.person.parents?.[0] !== s.person.id) continue;
      family.set(c.person.parents[1], [...(family.get(c.person.parents[1]) ?? []), c]);
    }
    for (const [other, kids] of family) {
      const from = (where.get(other)?.x ?? s.x + WIDE + GAP) - GAP / 2, y = s.y + TALL / 2, bar = s.y + TALL + 20;
      lines.push(`M${from} ${y}V${bar}`);
      const xs = [from, ...kids.map((k) => k.x + WIDE / 2)];
      lines.push(`M${Math.min(...xs)} ${bar}H${Math.max(...xs)}`);
      for (const k of kids) lines.push(`M${k.x + WIDE / 2} ${bar}V${k.y}`);
    }
  }
  return { spots, lines, width: Math.max(edge, ...spots.map((s) => s.x + WIDE)), height: rows * ROW - (ROW - TALL) };
}

/** The people of one house around whoever is selected: two generations up, two down. */
export const FamilyTree: React.FC<Props> = ({ galaxy, house, start, onOpenRuler, onOpenHouse }) => {
  const rulers = useMemo(() => house.people.filter((p) => p.rulerId && !p.origin), [house]);
  const [picked, setPicked] = useState(start);
  useEffect(() => setPicked(start), [start, house.id]);
  const focus = house.people.find((p) => p.id === picked) ?? rulers[rulers.length - 1] ?? house.people[0];
  const box = useRef<HTMLDivElement>(null);

  const tree = useMemo(() => {
    if (!focus) return null;
    // Somebody who married in stands in the tree beside their spouse
    let root = focus.origin ? house.people.find((p) => p.id === focus.spouseIds?.[0]) ?? focus : focus;
    let up = 0;
    while (up < 2) {
      const parent = house.people.find((p) => p.id === root.parents?.[0]);
      if (!parent) break;
      root = parent;
      up++;
    }
    return layOut(house, root, up + 2);
  }, [house, focus]);

  useEffect(() => {
    const spot = tree?.spots.find((s) => s.person === focus);
    if (spot && box.current) box.current.scrollLeft = spot.x + WIDE / 2 - box.current.clientWidth / 2;
  }, [tree, focus]);

  if (!focus || !tree) return null;
  const at = rulers.indexOf(focus);
  const link = focus.moved ?? focus.kin;
  const other = galaxy.houses?.find((h) => h.id === link?.houseId);
  const spouses = (focus.spouseIds ?? []).flatMap((id) => house.people.find((p) => p.id === id) ?? []);
  const claimed = focus.returned !== undefined;

  return (
    <div className="family">
      {rulers.length > 0 && (
        <div className="hook-tools">
          <label className="life-dim" htmlFor={`line-${house.id}`}>Rulers of this family</label>
          <select id={`line-${house.id}`} className="input" value={at < 0 ? '' : focus.id} onChange={(e) => e.target.value && setPicked(e.target.value)}>
            {at < 0 && <option value="">Choose a ruler</option>}
            {rulers.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.born}–{p.died ?? 'now'})</option>)}
          </select>
        </div>
      )}
      <div className="family-scroll" ref={box} tabIndex={0} role="group" aria-label={`Family tree around ${focus.name}`}>
        <div style={{ position: 'relative', width: tree.width, height: tree.height, margin: '0 auto' }}>
          <svg width={tree.width} height={tree.height} aria-hidden="true">
            <path d={tree.lines.join('')} fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          {tree.spots.map(({ person: p, x, y }) => (
            <button
              key={p.id} type="button" aria-pressed={p === focus}
              className={`family-person ${p.origin ? 'is-spouse' : ''} ${p.lost !== undefined && p.returned === undefined ? 'is-lost' : ''}`}
              style={{ left: x, top: y, width: WIDE, height: TALL }} onClick={() => setPicked(p.id)}
            >
              <Portrait spec={personPortrait(galaxy, house, p)} size={64} />
              <strong>{p.rulerId && <Crown size={10} color="#fbbf24" aria-label="Ruler" />} {p.name}</strong>
              <span>{p.born}–{p.died ?? (p.lost !== undefined && p.returned === undefined ? '?' : 'now')}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="family-card" aria-live="polite">
        <Portrait spec={personPortrait(galaxy, house, focus)} name={focus.name} size={92} />
        <div>
          <strong>{focus.name}{focus.origin ? '' : ` ${house.name}`}</strong>
          <NameNote note={memberNote(galaxy, house, focus)} />
          <div className="life-dim">{standing(house, focus)}. Born in Year {focus.born}{focus.died !== null ? `, died in Year ${focus.died} aged ${focus.died - focus.born}` : ''}.{focus.fate ? ` ${focus.fate}.` : ''}</div>
          <div><span className="chip" title={RULER_TRAIT_NOTES[focus.trait]}>{focus.trait}</span></div>
          {spouses.length > 0 && <div>Married {spouses.map((s) => `${s.name}${s.wedYear !== undefined ? ` in Year ${s.wedYear}` : ''}`).join(', then ')}.{focus.childless || spouses.some((s) => s.childless) ? ' The marriage joined two species and was childless.' : ''}</div>}
          {focus.lost !== undefined && <div>Disappeared in Year {focus.lost}.{focus.claimant !== undefined ? ` Someone claiming the name came forward in Year ${focus.claimant}${claimed ? ' and was accepted by the family' : ' and was executed'}.` : ''}</div>}
          {focus.secret && !galaxy.playerCopy && <div className="gm-only"><b>Game master only:</b> {focus.secret}</div>}
          <div className="hook-tools">
            {focus.rulerId && <button type="button" className="btn btn-sm" onClick={() => onOpenRuler(focus.rulerId!)}>Read about their reign</button>}
            {other && <button type="button" className="btn btn-sm" onClick={() => onOpenHouse(other.id, link!.personId)}>Go to {focus.kin && !focus.origin ? 'their birth family' : `House ${other.name}`}</button>}
          </div>
        </div>
      </div>
    </div>
  );
};
