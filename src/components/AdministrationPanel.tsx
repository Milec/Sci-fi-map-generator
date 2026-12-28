import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Crown, Landmark, MapPin, Pencil } from 'lucide-react';
import { nameOffice } from '../edit/operations';
import { personNote, rulerNote } from '../sim/etymology';
import { currentRuler } from '../sim/leaders';
import { DISLOYAL, OFFICIAL_TRAIT_NOTES, tiesOf } from '../sim/officials';
import { administrationOf, chainOfCommand, holderText, localOffice, styleOf, SUCCESSIONS, titlesOf, type SuccessionLaw, type ChainLink, type Division, type Holder } from '../sim/administration';
import { rulerRank } from '../sim/cultures';
import { FACTION_KINDS } from '../sim/factions';
import type { Empire, GalaxyData, StarSystem } from '../types/galaxy';
import { officialPortrait, rulerPortrait } from '../render/likeness';
import { count, formatPeople } from './format';
import { NameNote } from './NameNote';
import { Portrait } from './Portrait';

type Edit = (label: string, update: (g: GalaxyData) => GalaxyData, key?: string) => void;

interface RowProps {
  galaxy: GalaxyData;
  id: string;
  name: string;
  holder: Holder;
  detail: string;
  duty: string;
  law: SuccessionLaw;
  /** The nation, when the holder has the power to act against it */
  power?: Empire;
  edit?: Edit;
  onGo?: () => void;
  children?: () => React.ReactNode;
}

/** One office: its territory, who holds it, and, once opened, everyone below. */
const OfficeRow: React.FC<RowProps> = ({ galaxy, id, name, holder, detail, duty, law, power, edit, onGo, children }) => {
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const canEdit = edit && !galaxy.playerCopy;
  const own = galaxy.offices?.[id];
  const key = power ? id.slice(power.id.length + 1) : '';
  // Edits to the map can put someone in office whom history knows nothing about
  const loyalty = holder.crown ? undefined : power?.officials?.[key]?.loyalty;
  const party = holder.crown ? undefined : power?.factions?.find((f) => f.id === power.officials?.[key]?.faction);
  const ties = power && !holder.crown ? tiesOf(power, key) : [];
  const field = (key: 'name' | 'holder', label: string, shown: string) => (
    <label className="style-row">
      <span>{label}</span>
      <input
        className="input"
        value={own?.[key] ?? ''}
        placeholder={shown || 'No name'}
        onChange={(e) => edit!('Name an office', (g) => nameOffice(g, id, { [key]: e.target.value }), `office-${id}-${key}`)}
      />
    </label>
  );
  // Land held by the ruler shows the ruler's own face
  const crowned = holder.crown && power ? currentRuler(power) : null;
  return (
    <li className="office">
      <div className="office-row">
        <button className="office-open" disabled={!children} aria-expanded={children ? open : undefined} title={`${duty}. ${SUCCESSIONS[law].how}`} onClick={() => setOpen(!open)}>
          {power && <Portrait spec={crowned ? rulerPortrait(galaxy, power, crowned) : officialPortrait(galaxy, power, holder.name, holder.trait, holder.nameIn)} size={38} />}
          {children ? open ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : <span style={{ width: 13 }} />}
          <span>
            <strong>{name}</strong>
            <span className="office-holder">
              {holder.crown && <Crown size={10} color="#fbbf24" />} {holder.crown ? `${holder.crown}, held by ` : ''}
              {holderText(holder)}{holder.rank && <span className="life-dim"> ({holder.rank})</span>}
            </span>
            <NameNote note={personNote(galaxy, holder.name, holder.nameIn, holder.familyIn)} />
            <span className="life-dim">{detail}</span>
            {(holder.trait || loyalty !== undefined) && (
              <span className="life-chips">
                {holder.trait && <span className="chip" title={OFFICIAL_TRAIT_NOTES[holder.trait]}>{holder.trait}</span>}
                {loyalty !== undefined && (
                  <span className={`chip ${loyalty < DISLOYAL ? 'chip-danger' : ''}`} title={`Below ${DISLOYAL}, this official may rebel or defect during war`}>
                    Loyalty {loyalty}
                  </span>
                )}
                {party && <span className="chip" title={`${FACTION_KINDS[party.kind].label}. Member loyalty shifts with faction approval.`}>{party.name}</span>}
              </span>
            )}
          </span>
        </button>
        {canEdit && (
          <button className="btn btn-sm btn-icon gm-only" aria-label={`Rename ${name}`} aria-pressed={naming} title="Rename" onClick={() => setNaming(!naming)}>
            <Pencil size={11} />
          </button>
        )}
        {onGo && (
          <button className="btn btn-sm btn-icon" aria-label={`Show ${name} on the map`} title="Show on the map" onClick={onGo}>
            <MapPin size={11} />
          </button>
        )}
      </div>
      {naming && canEdit && (
        <div className="office-names">
          {field('name', 'Territory', name)}
          {field('holder', holder.title, holder.name)}
        </div>
      )}
      {open && ties.length > 0 && (
        <ul className="office-ties">
          {ties.map((t) => {
            const other = t.offices[0] === key ? 1 : 0;
            return (
              <li key={t.offices[other]}>
                <strong>{t.kind === 'Kin' ? 'Related to' : t.kind === 'Friend' ? 'Friend of' : 'Rival of'}</strong> {t.names[other]}{' '}
                <span className="life-dim">since {t.since}, {t.cause}</span>
              </li>
            );
          })}
        </ul>
      )}
      {open && children && <ul className="office-list">{children()}</ul>}
    </li>
  );
};

interface PanelProps {
  galaxy: GalaxyData;
  empire: Empire;
  /** Year on the timeline, when it is not the present */
  displayYear?: number;
  edit?: Edit;
  onGoTo: (systemId: string) => void;
}

/** How a nation divides its territory, and everyone who runs a part of it. */
export const AdministrationPanel: React.FC<PanelProps> = ({ galaxy, empire, displayYear = galaxy.currentYear, edit, onGoTo }) => {
  const [all, setAll] = useState(false);
  const admin = administrationOf(galaxy, empire.id);
  if (!admin) return null;
  const { style, tiers, divisions } = admin;
  const ruler = currentRuler(empire);
  const byId = new Map(galaxy.systems.map((s) => [s.id, s]));

  const systemRow = (sid: string) => {
    const s = byId.get(sid)!;
    const o = localOffice(galaxy, empire, s);
    const worlds = s.planets.filter((p) => p.colonyEmpireId === empire.id);
    return (
      <OfficeRow
        key={o.id} galaxy={galaxy} id={o.id} name={o.place} holder={o.holder} duty={o.duty} law={o.succession} edit={edit}
        detail={`${o.unit}, ${count(worlds.length, 'settled world')}`}
        onGo={() => onGoTo(sid)}
        children={
          worlds.length === 0
            ? undefined
            : () =>
                worlds.map((p) => {
                  const w = localOffice(galaxy, empire, s, p);
                  return (
                    <OfficeRow
                      key={w.id} galaxy={galaxy} id={w.id} name={w.place} holder={w.holder} duty={w.duty} law={w.succession} edit={edit}
                      detail={`${w.unit}, ${formatPeople(p.populationBillions)} people`}
                    />
                  );
                })
        }
      />
    );
  };
  const divisionRow = (d: Division, top: boolean): React.ReactNode => (
    <OfficeRow
      key={d.id} galaxy={galaxy} id={d.id} name={d.name} holder={d.holder} duty={d.tier.duty} law={d.tier.succession} power={top ? empire : undefined} edit={edit}
      detail={`${count(d.systemIds.length, 'system')}, ${formatPeople(d.people)} people`}
      onGo={() => onGoTo(d.seatId)}
      children={() => (d.children.length > 0 ? d.children.map((c) => divisionRow(c, false)) : d.systemIds.map(systemRow))}
    />
  );

  const loose = divisions.length === 0 ? galaxy.systems.filter((s) => s.empireId === empire.id || s.planets.some((p) => p.colonyEmpireId === empire.id)) : [];
  const rows = divisions.length > 0 ? divisions.map((d) => divisionRow(d, true)) : loose.map((s) => systemRow(s.id));
  const LIMIT = 8;

  return (
    <div className="section-card">
      <div className="section-title">
        <span><Landmark size={12} /> Administration</span>
        {divisions.length > 0 && <span className="chip">{count(divisions.length, tiers[0].unit, tiers[0].units)}</span>}
      </div>
      <p className="life-note">{style.land} {style.offices}</p>
      {displayYear < galaxy.currentYear && <p className="life-dim">Showing current officials (Year {galaxy.currentYear}). Switch to the Divisions map view for Year {displayYear} borders.</p>}
      <ol className="office-ladder">
        <li><strong>{ruler?.title ?? 'Ruler'}</strong> <span className="life-dim">{ruler && rulerRank(ruler.title) ? `${rulerRank(ruler.title)}, ` : ''}entire nation</span></li>
        {[...style.tiers, style.system, style.world].map((o) => {
          const unused = style.tiers.some((t) => t === o) && !tiers.some((t) => t === o);
          const { titles, rank } = titlesOf(galaxy, empire, o);
          return (
            <li key={o.unit + o.titles[0]} className={unused ? 'is-unused' : ''} title={o.duty}>
              <strong>{titles.join(' or ')}</strong> <span className="life-dim">{rank ? `${rank}, ` : ''}{o === style.world ? 'one world' : o === style.system ? 'one star system' : o.unit}</span>
              <span className="office-law">{SUCCESSIONS[o.succession].how}</span>
            </li>
          );
        })}
      </ol>
      {tiers.length < style.tiers.length && <p className="life-dim">Faded tiers are inactive while the nation remains small.</p>}
      <ul className="office-list is-top">{all ? rows : rows.slice(0, LIMIT)}</ul>
      {rows.length > LIMIT && (
        <button className="btn btn-sm" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
};

/** Who answers for one star system, from the ruler down to each world. */
export const ChainOfCommand: React.FC<{ galaxy: GalaxyData; system: StarSystem; onGoTo: (systemId: string) => void }> = ({ galaxy, system, onGoTo }) => {
  const empire = galaxy.empires.find((e) => e.id === system.empireId);
  const chain = empire ? chainOfCommand(galaxy, empire.id, system) : [];
  if (!empire || chain.length === 0) return null;
  const ruler = currentRuler(empire);
  const worlds = system.planets.filter((p) => p.colonyEmpireId === empire.id).map((p) => localOffice(galaxy, empire, system, p));
  const row = (c: ChainLink, depth: number) => (
    <li key={c.id} style={{ paddingLeft: depth * 12 }} title={c.duty}>
      {c.seatId === system.id ? <strong>{c.place}</strong> : <button className="link-button" onClick={() => onGoTo(c.seatId)}>{c.place}</button>}
      <span className="office-holder">{holderText(c.holder)}{c.holder.rank ? ` (${c.holder.rank})` : ''}{c.holder.trait ? `, ${c.holder.trait.toLowerCase()}` : ''}</span>
      <NameNote note={personNote(galaxy, c.holder.name, c.holder.nameIn, c.holder.familyIn)} />
    </li>
  );
  return (
    <div className="section-card">
      <div className="section-title"><span><Landmark size={12} /> Chain of Command</span></div>
      <ul className="command-chain">
        <li>
          <strong>{empire.name}</strong>
          {ruler && <span className="office-holder">{ruler.title} {ruler.name}{rulerRank(ruler.title) ? ` (${rulerRank(ruler.title)})` : ''}</span>}
          {ruler && <NameNote note={rulerNote(galaxy, empire, ruler)} />}
        </li>
        {chain.map((c, i) => row(c, i + 1))}
        {worlds.map((w) => row(w, chain.length + 1))}
      </ul>
      <p className="life-dim">{styleOf(empire).offices}</p>
    </div>
  );
};
