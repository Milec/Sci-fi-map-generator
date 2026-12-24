import React, { useMemo, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { describeIntervention, foesIn, giftsFor, INTERVENTIONS, nationsIn } from '../sim/interventions';
import { rulerInYear } from '../sim/leaders';
import { TECHNOLOGIES } from '../sim/technology';
import type { GalaxyData, Intervention, InterventionKind, TechnologyId } from '../types/galaxy';
import { count } from './format';
import { Dialog } from './Dialog';

interface ChangeHistoryDialogProps {
  galaxy: GalaxyData;
  /** The year on the timeline, which is when the change happens */
  year: number;
  /** Nation chosen on the map, if any */
  nationId: string | null;
  onChange: (iv: Intervention, furtherYears: number) => void;
  onClose: () => void;
}

/** Makes something happen in the past or the present, and lets history run on from there. */
export const ChangeHistoryDialog: React.FC<ChangeHistoryDialogProps> = ({ galaxy, year, nationId, onChange, onClose }) => {
  const nations = useMemo(() => nationsIn(galaxy, year), [galaxy, year]);
  const present = year >= galaxy.currentYear;
  const [kind, setKind] = useState<InterventionKind>('ruler');
  const [chosen, setChosen] = useState(nationId);
  const [chosenTarget, setTarget] = useState<string | null>(null);
  const [further, setFurther] = useState(200);

  const { needs } = INTERVENTIONS[kind];
  const wars = useMemo(() => new Map(nations.map(({ nation }) => [nation.id, foesIn(galaxy, nation.id, year)])), [galaxy, nations, year]);
  const living = new Set(nations.map((n) => n.nation.id));
  const foes = (id: string) => (wars.get(id) ?? []).filter((x) => living.has(x));
  const choices = kind === 'peace' ? nations.filter((n) => foes(n.nation.id).length) : nations;
  const nation = needs.includes('nation') ? (choices.find((n) => n.nation.id === chosen) ?? choices[0])?.nation : undefined;

  const targets: { id: string; label: string }[] =
    !nation ? []
    : needs.includes('technology')
      ? giftsFor(nation, year).map((id) => ({ id, label: TECHNOLOGIES[id as TechnologyId].name })).sort((a, b) => a.label.localeCompare(b.label))
    : needs.includes('target')
      ? nations
          .filter((n) => n.nation !== nation && (kind === 'peace') === foes(nation.id).includes(n.nation.id))
          .map((n) => ({ id: n.nation.id, label: `${n.nation.name} (${count(n.systems, 'system')})` }))
    : [];
  const needsTarget = needs.includes('target') || needs.includes('technology');
  const target = targets.find((t) => t.id === chosenTarget) ?? targets[0];
  const ruler = nation && rulerInYear(nation, year);
  const lateChanges = (galaxy.config.interventions ?? []).filter((x) => x.year > year);

  const impossible =
    year < 25 ? 'Nothing has happened yet in Year 0. Move the timeline to a later year first.'
    : !present && galaxy.edited
      ? 'You have changed this map by hand, so its past can’t be replayed. Move the timeline to the last year to change what happens next.'
    : needs.includes('nation') && !nation
      ? kind === 'peace' ? `No two nations were at war in Year ${year}.` : `No nations existed in Year ${year}.`
    : needsTarget && !target ? 'There is nothing to choose for this nation.'
    : kind === 'invasion' && (galaxy.crises ?? []).some((c) => c.kind !== 'Plague' && c.startYear <= year && (c.endYear === null || c.endYear > year))
      ? `An invasion was already under way in Year ${year}.`
    : null;

  const iv: Intervention = { year, kind, nation: nation?.id, target: needsTarget ? target?.id : undefined };

  return (
    <Dialog title={`Change history in Year ${year}`} className="dialog-narrow" onClose={onClose}>
      <div className="dialog-body">
        <p className="life-dim">
          Make one thing happen in Year {year}, and everything after it plays out again. Your current map is saved first, so you can compare the two.
        </p>

        <div className="change-kinds" role="radiogroup" aria-label="What happens">
          {(Object.keys(INTERVENTIONS) as InterventionKind[]).map((k) => (
            <button key={k} role="radio" aria-checked={k === kind} className={`change-kind ${k === kind ? 'on' : ''}`} onClick={() => setKind(k)}>
              <strong>{INTERVENTIONS[k].label}</strong>
              <span>{INTERVENTIONS[k].about}</span>
            </button>
          ))}
        </div>

        {needs.includes('nation') && nation && (
          <label className="style-row">
            <span>{kind === 'war' ? 'Attacker' : 'Nation'}</span>
            <select className="input" value={nation.id} onChange={(e) => setChosen(e.target.value)}>
              {choices.map((n) => (
                <option key={n.nation.id} value={n.nation.id}>{n.nation.name} ({count(n.systems, 'system')})</option>
              ))}
            </select>
          </label>
        )}
        {needsTarget && target && (
          <label className="style-row">
            <span>{kind === 'technology' ? 'Technology' : kind === 'war' ? 'Defender' : 'Enemy'}</span>
            <select className="input" value={target.id} onChange={(e) => setTarget(e.target.value)}>
              {targets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
        )}
        {kind === 'ruler' && ruler && <p className="life-dim">{ruler.title} {ruler.name} ruled {nation!.name} at the time.</p>}
        {kind === 'technology' && target && <p className="life-dim">{TECHNOLOGIES[target.id as TechnologyId].story}</p>}
        {present && (
          <label className="style-row">
            <span>Then simulate</span>
            <select className="input" value={further} onChange={(e) => setFurther(Number(e.target.value))}>
              {[100, 200, 500, 1000].map((n) => <option key={n} value={n}>{n} years</option>)}
            </select>
          </label>
        )}

        {impossible ? (
          <p className="text-warn" role="status">{impossible}</p>
        ) : (
          <>
            <p>What if {describeIntervention(galaxy, iv)} in Year {year}?</p>
            {!present && lateChanges.length > 0 && (
              <p className="text-warn">{count(lateChanges.length, 'change')} you made after Year {year} will be undone in the new version.</p>
            )}
          </>
        )}
        <button className="btn btn-primary" disabled={!!impossible} onClick={() => onChange(iv, present ? further : 0)}>
          <GitBranch size={13} /> Make it happen
        </button>
      </div>
    </Dialog>
  );
};
