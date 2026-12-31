import React, { useMemo, useState } from 'react';
import { atLarge, bandOf, bandState } from '../sim/pirates';
import { companiesAt, companiesIn, COMPANY_KINDS, companyRank, trading, worthText } from '../sim/companies';
import { abroadFrom, communitiesOn, communityText, newcomersIn, WHY_CAME } from '../sim/migrants';
import { BattleButton } from './BattleButton';
import { headcount, shortNationName } from '../sim/narrative';
import { upper } from '../sim/util';
import type { Community, Company, Empire, GalaxyData, Planet, StarSystem, WildRegion } from '../types/galaxy';

const starName = (g: GalaxyData, id: string) => g.systems.find((s) => s.id === id)?.name ?? 'a lost system';

const CompanyRow: React.FC<{ galaxy: GalaxyData; company: Company; note: string; onRead?: (key: string) => void }> = ({ company: c, note, onRead }) => {
  const body = <span><strong>{c.name}</strong> <span className="life-dim">{COMPANY_KINDS[c.kind].label}. {note}</span></span>;
  return onRead ? <button className="event-row ship-line" onClick={() => onRead(`company:${c.id}`)}>{body}</button> : <div className="event-row ship-line">{body}</div>;
};

/** Trading houses at work in a nation, whoever chartered them, and the ones that began there. */
export const CompaniesCard: React.FC<{ galaxy: GalaxyData; empire: Empire; onRead: (key: string) => void }> = ({ galaxy, empire, onRead }) => {
  const [all, setAll] = useState(false);
  const { here, past } = useMemo(() => {
    const open = companiesIn(galaxy, empire.id);
    return { here: open, past: (galaxy.companies ?? []).filter((c) => c.first.empireId === empire.id && !open.includes(c)).sort(companyRank) };
  }, [galaxy, empire.id]);
  if (!here.length && !past.length) return null;
  const mine = (id: string) => galaxy.systems.find((s) => s.id === id)?.empireId === empire.id;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Companies</span>{!!empire.commerce && <span className="life-dim">+{(empire.commerce * 100).toFixed(1)}% output</span>}</div>
      {here.map((c) => (
        <CompanyRow key={c.id} galaxy={galaxy} company={c} onRead={onRead}
          note={mine(c.seatId) ? `Head office at ${starName(galaxy, c.seatId)}. Worth ${worthText(c.worth)}.` : `Run from ${starName(galaxy, c.seatId)}, with ${c.offices.filter(mine).length} of its ${c.offices.length} offices here.`} />
      ))}
      {past.length > 0 && <strong className="life-dim">Chartered here, now gone or elsewhere</strong>}
      {(all ? past : past.slice(0, 3)).map((c) => <CompanyRow key={c.id} galaxy={galaxy} company={c} onRead={onRead} note={trading(c) ? `Since Year ${c.founded}. Now run from ${starName(galaxy, c.seatId)}.` : `${c.founded}–${c.until}. ${c.log.at(-1)?.text ?? ''}.`} />)}
      {past.length > 3 && <button className="btn btn-sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${past.length}`}</button>}
    </div>
  );
};

/** Companies with an office at a star. */
export const OfficesCard: React.FC<{ galaxy: GalaxyData; system: StarSystem }> = ({ galaxy, system }) => {
  const here = companiesAt(galaxy, system.id);
  if (!here.length) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Company Offices</span></div>
      {here.map((c) => (
        <div key={c.id}>
          <CompanyRow galaxy={galaxy} company={c} note={c.seatId === system.id ? 'Head office.' : 'Branch office.'} />
          <div className="row-tools"><BattleButton maps={(b) => { const m = b.officeMap(galaxy, c, system.id); return m ? [{ title: c.name, maps: [m] }] : []; }} label={`Battle map of the office of ${c.name}`}>Map</BattleButton></div>
        </div>
      ))}
    </div>
  );
};

/** Who sails from a pirate haven. */
export const BandNote: React.FC<{ galaxy: GalaxyData; region: WildRegion }> = ({ galaxy, region }) => {
  const b = bandOf(galaxy.bands, region);
  if (!b || !atLarge(b)) return null;
  const patron = galaxy.empires.find((e) => e.id === b.patronId);
  return (
    <div className="event-row" style={{ display: 'block' }}>
      <strong>{b.name}</strong> <span className="life-dim">{bandState(galaxy, b)}</span>
      {patron && <div className="life-dim gm-only">GM only: paid by {patron.name}.</div>}
    </div>
  );
};

const CommunityRow: React.FC<{ galaxy: GalaxyData; community: Community; note: string; last?: string }> = ({ galaxy, community: c, note, last }) => (
  <div className="event-row" style={{ display: 'block' }}>
    <strong>{c.name}</strong> <span className="life-dim">{note}</span>
    <div className="row-tools"><BattleButton maps={(b) => [{ title: c.name, maps: b.communityMaps(galaxy, c) }]} label={`Battle maps of ${c.name}`}>Map</BattleButton></div>
    {last && <div className="life-dim">{last}</div>}
  </div>
);
const latest = (c: Community) => (c.log.length > 1 ? `Year ${c.log.at(-1)!.year}: ${c.log.at(-1)!.text}.` : undefined);

/** Communities from other nations on one world. */
export const NewcomersCard: React.FC<{ galaxy: GalaxyData; planet: Planet }> = ({ galaxy, planet }) => {
  const here = communitiesOn(galaxy, planet.id);
  if (!here.length) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Communities from Abroad</span></div>
      {here.map((c) => <CommunityRow key={c.id} galaxy={galaxy} community={c} note={communityText(galaxy, c)} last={latest(c)} />)}
    </div>
  );
};

/** Where a nation's people have gone, and who has come to it. */
export const MigrantsCard: React.FC<{ galaxy: GalaxyData; empire: Empire }> = ({ galaxy, empire }) => {
  const { away, here } = useMemo(() => ({ away: abroadFrom(galaxy, empire.id), here: newcomersIn(galaxy, empire.id) }), [galaxy, empire.id]);
  if (!away.length && !here.length) return null;
  const sum = (list: Community[]) => list.reduce((n, c) => n + c.people, 0);
  const world = (c: Community) => galaxy.systems.find((s) => s.id === c.systemId)?.planets.find((p) => p.id === c.planetId);
  const short = (id?: string | null) => shortNationName(galaxy.empires.find((e) => e.id === id)?.name ?? 'an unclaimed world');
  const row = (c: Community, to: string) => <CommunityRow key={c.id} galaxy={galaxy} community={c} note={`${upper(headcount(c.people))} people on ${world(c)?.name ?? 'a lost world'}, ${to}, since Year ${c.since}. Came ${WHY_CAME[c.why]}.`} last={latest(c)} />;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Migrants</span>{!!empire.remittances && <span className="life-dim">{(empire.remittances * 100).toFixed(1)}% of output sent home</span>}</div>
      {here.length > 0 && <strong className="life-dim">{upper(headcount(sum(here)))} came from abroad</strong>}
      {here.slice(0, 5).map((c) => row(c, `from ${short(c.from)}`))}
      {away.length > 0 && <strong className="life-dim">{upper(headcount(sum(away)))} live abroad</strong>}
      {away.slice(0, 5).map((c) => row(c, `in ${short(world(c)?.colonyEmpireId)}`))}
    </div>
  );
};
