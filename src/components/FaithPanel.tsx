import React from 'react';
import { calendarOf, dateAt } from '../sim/astronomy';
import { faithsOn, holyWorlds, ISSUES, SHAPES, standsOf } from '../sim/religion';
import type { Calendar } from '../sim/astronomy';
import type { Empire, Faith, GalaxyData, Planet, StarSystem } from '../types/galaxy';
import { formatPeople } from './format';

type Read = ((key: string) => void) | undefined;

/** Opens a codex page where there is one to open. */
const Name: React.FC<{ to: string; onRead: Read; children: React.ReactNode }> = ({ to, onRead, children }) =>
  onRead ? <button className="text-link" onClick={() => onRead(to)}>{children}</button> : <strong>{children}</strong>;

const Teaching: React.FC<{ faith: Faith; calendar?: Calendar | null }> = ({ faith, calendar }) => {
  const d = faith.doctrine;
  if (!d) return null;
  return (
    <>
      <p className="sky-line">{d.creation}</p>
      <dl className="fact-list ways-list">
        <div><dt>{SHAPES[d.shape].figures}</dt><dd>{d.figures.map((x) => `${x.name} (${x.of.charAt(0).toLowerCase()}${x.of.slice(1)})`).join(', ')}</dd></div>
        <div><dt>Clergy</dt><dd>{d.clergy.title}. {d.clergy.how}.</dd></div>
        {standsOf(d).map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.text}</dd></div>)}
        {d.holyDays.map((h) => <div key={h.name}><dt>{h.name}</dt><dd>{calendar && dateAt(calendar, h.at) && <strong>{dateAt(calendar, h.at)}. </strong>}{h.what}.</dd></div>)}
      </dl>
    </>
  );
};

/** What the state faith of a nation teaches, and which of its holy worlds lie abroad. */
export const NationFaith: React.FC<{ galaxy: GalaxyData; empire: Empire; onRead?: (key: string) => void }> = ({ galaxy, empire, onRead }) => {
  const faith = galaxy.faiths?.find((f) => f.id === empire.stateFaithId);
  const holy = React.useMemo(() => (faith ? holyWorlds(galaxy.systems, faith.id) : []), [galaxy.systems, faith]);
  if (!faith?.doctrine) return null;
  const parent = galaxy.faiths?.find((f) => f.id === faith.parentFaithId);
  return (
    <div className="section-card">
      <div className="section-title"><span>State Faith</span><span className="chip">{SHAPES[faith.doctrine.shape].label}</span></div>
      <p className="sky-line">
        <Name to={`faith:${faith.id}`} onRead={onRead}>{faith.name}</Name>, taught since Year {faith.foundedYear}.
        {parent && ` It broke from ${parent.name.replace(/^The /, 'the ')}${faith.splitOver ? ` over ${ISSUES[faith.splitOver].ask}` : ''}.`}
      </p>
      {holy.length > 0 && (
        <ul className="plain-list">
          {holy.slice(0, 5).map(({ planet, holy: h }) => {
            const owner = planet.colonyEmpireId === empire.id ? null : galaxy.empires.find((e) => e.id === planet.colonyEmpireId);
            return (
              <li key={planet.id}>
                <Name to={`world:${planet.id}`} onRead={onRead}>{h.name}</Name>
                <span className="life-dim"> {h.pilgrims >= 0.1 && `${formatPeople(h.pilgrims / 1000)} pilgrims a year`}{owner && `, held by ${owner.name}`}</span>
              </li>
            );
          })}
        </ul>
      )}
      <details><summary>What it teaches</summary><Teaching faith={faith} /></details>
    </div>
  );
};

/** What the people of a world believe, and what is holy there. */
export const WorldFaith: React.FC<{ galaxy: GalaxyData; system: StarSystem; planet: Planet }> = ({ galaxy, system, planet }) => {
  const here = faithsOn(galaxy, planet);
  const main = galaxy.faiths?.find((f) => f.id === planet.faithId);
  const holy = planet.holy;
  if (!main && !holy) return null;
  const claims = holy?.faithIds.flatMap((id) => galaxy.faiths?.find((f) => f.id === id)?.name ?? []) ?? [];
  return (
    <div className="section-card">
      <div className="section-title"><span>Faith</span>{holy && <span className="chip">Holy world</span>}</div>
      {main && <p className="sky-line">Most people here follow <strong>{main.name.replace(/^The /, 'the ')}</strong>. “{main.tenet}”</p>}
      {holy && (
        <p className="sky-line">
          <strong>{holy.name}.</strong> {holy.why}
          {holy.pilgrims >= 0.1 && ` ${formatPeople(holy.pilgrims / 1000)} pilgrims come each year${holy.pilgrims >= 4 ? ', and the ports and inns live on them' : ''}.`}
          {claims.length > 1 && ` ${claims.join(' and ')} each claim it.`}
        </p>
      )}
      {(main ?? here[0])?.doctrine && <details><summary>What it teaches</summary><Teaching faith={main ?? here[0]} calendar={planet.populationBillions > 0 ? calendarOf(planet, system.spectralClass) : null} /></details>}
    </div>
  );
};
