import { shortNationName } from '../sim/narrative';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown } from 'lucide-react';
import { personPortrait, standing } from '../render/likeness';
import { layOut, TALL, WIDE } from '../render/familyTree';
import { RULER_TRAIT_NOTES } from '../sim/leaders';
import { plural } from '../sim/narrative';
import type { GalaxyData, House } from '../types/galaxy';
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
  const general = galaxy.figures?.find((f) => f.kin?.houseId === house.id && f.kin.personId === focus.id);
  const claimed = focus.returned !== undefined;

  return (
    <div className="family">
      {rulers.length > 0 && (
        <div className="hook-tools">
          <label className="life-dim" htmlFor={`line-${house.id}`}>Rulers</label>
          <select id={`line-${house.id}`} className="input" value={at < 0 ? '' : focus.id} onChange={(e) => e.target.value && setPicked(e.target.value)}>
            {at < 0 && <option value="">Select a ruler</option>}
            {rulers.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.born}–{p.died ?? 'now'})</option>)}
          </select>
        </div>
      )}
      <div className="family-scroll" ref={box} tabIndex={0} role="group" aria-label={`Family tree centered on ${focus.name}`}>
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
          <div className="life-dim">{standing(house, focus)}. Born Year {focus.born}{focus.died !== null ? `, died Year ${focus.died} (age ${focus.died - focus.born})` : ''}.{focus.fate ? ` ${focus.fate}.` : ''}</div>
          <div><span className="chip" title={RULER_TRAIT_NOTES[focus.trait]}>{focus.trait}</span></div>
          {spouses.length > 0 && <div>Married {spouses.map((s) => `${s.name}${s.wedYear !== undefined ? ` (Year ${s.wedYear})` : ''}`).join(', ')}.{focus.childless || spouses.some((s) => s.childless) ? ' Interspecies marriage (childless).' : ''}</div>}
          {general && <div>Fleet commander: {general.record?.[0] ?? 0} wins in {plural((general.record?.[0] ?? 0) + (general.record?.[1] ?? 0), 'battle')}.</div>}
          {focus.lost !== undefined && <div>Disappeared Year {focus.lost}.{focus.claimant !== undefined ? ` A claimant appeared in Year ${focus.claimant}${claimed ? ' and was recognized by the house' : ' and was executed'}.` : ''}</div>}
          {focus.hostage && <div>Lived in {shortNationName(galaxy.empires.find((e) => e.id === focus.hostage!.at)?.name ?? 'another nation')} as a hostage from Year {focus.hostage.since}{focus.hostage.until !== undefined ? ` to Year ${focus.hostage.until}` : ''}.</div>}
          {focus.secret && !galaxy.playerCopy && <div className="gm-only"><b>GM only:</b> {focus.secret}</div>}
          <div className="hook-tools">
            {focus.rulerId && <button type="button" className="btn btn-sm" onClick={() => onOpenRuler(focus.rulerId!)}>View reign</button>}
            {other && <button type="button" className="btn btn-sm" onClick={() => onOpenHouse(other.id, link!.personId)}>View {focus.kin && !focus.origin ? 'birth house' : `House ${other.name}`}</button>}
          </div>
        </div>
      </div>
    </div>
  );
};
