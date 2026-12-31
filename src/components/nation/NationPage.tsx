import { CompaniesCard, MigrantsCard } from '../Companies';
import React, { useMemo, useRef, useState } from 'react';
import { BookOpen, BookText, Handshake, Hourglass, Landmark, MapPin, Orbit, Play } from 'lucide-react';
import { buildEras, buildWars, describeFallen } from '../../sim/chronicle';
import { formatYear } from '../../sim/narrative';
import { GOVERNMENT_CATALOG } from '../../sim/politics';
import type { GalaxyData, HistoryEvent, SelectionTarget } from '../../types/galaxy';
import { AdministrationPanel } from '../AdministrationPanel';
import type { Edit } from '../EditorPanels';
import { LawPanel } from '../LawPanel';
import { NationFaith } from '../FaithPanel';
import { NationHabits } from '../HabitsPanel';
import { PeoplePanel } from '../PeoplePanel';
import { FactionsPanel } from '../FactionsPanel';
import { NationLanguages } from '../LanguagePanel';
import { FinancePanel } from '../FinancePanel';
import { count, formatPeople, pressable } from '../format';
import { ShipsPanel } from '../ShipsPanel';
import { SpecialtiesPanel } from '../SpecialtiesPanel';
import { SuppliesCard } from './Economy';
import type { NationFigures } from './figures';
import { IntelligenceCard, QuarrelsCard } from './Dealings';
import { DiplomacyCard, FleetsCard, Unions } from './Foreign';
import { NationHeader, type NationEdits } from './NationHeader';
import { ArmiesCard, LandingsCard } from './Military';
import { NamedShipsCard } from '../ShipCards';
import { CurrentRuler, CurrentWars, PastRulers } from './Rulers';
import { PopulationCard, SocietyCard } from './Society';
import { TechnologyCard } from './Technology';

export interface NationPageProps extends NationEdits {
  galaxy: GalaxyData;
  nation: NationFigures;
  displayYear: number;
  edit: Edit;
  /** Selects something on the map and shows it there */
  onSelect: (target: NonNullable<SelectionTarget>) => void;
  /** Turns to another nation's page */
  onNation: (empireId: string) => void;
  onOpenSystem: (systemId: string) => void;
  onJumpToEvent: (event: HistoryEvent) => void;
  onPlayStory: (empireId: string) => void;
  onBook: (empireId: string) => void;
  /** Opens a codex page, such as "nation:e-3" */
  onRead: (key: string) => void;
}

const TABS = ['Overview', 'People', 'Economy', 'Government', 'Military', 'Foreign Affairs', 'Technology', 'History'] as const;
type Tab = (typeof TABS)[number];
const FIRST_EVENTS = 25;

/** Everything about one nation. This is the only full account of it; other screens show a summary and lead here. */
export const NationPage: React.FC<NationPageProps> = ({
  galaxy, nation, displayYear, edit, onSelect, onNation, onOpenSystem, onJumpToEvent, onPlayStory, onBook, onRead, ...edits
}) => {
  const e = nation.empire;
  const [tab, setTab] = useState<Tab>('Overview');
  const [allEvents, setAllEvents] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const crisis = galaxy.crises?.find((c) => c.id === e.crisisId);
  const fallen = useMemo(() => (e.status === 'Extinct' || nation.systems === 0 ? describeFallen(galaxy, e) : null), [galaxy, e, nation.systems]);
  const events = useMemo(() => galaxy.events.filter((ev) => ev.empireId === e.id || ev.secondaryEmpireId === e.id).reverse(), [galaxy.events, e.id]);
  const eras = useMemo(() => buildEras(galaxy, buildWars(galaxy)), [galaxy]);
  const era = [...eras].reverse().find((x) => x.startYear <= e.foundedYear)?.title ?? eras[0]?.title;
  const gov = e.governmentSubType && GOVERNMENT_CATALOG[e.governmentSubType];
  const federation = galaxy.federations?.find((f) => f.id === e.federationId);
  const goTo = (id: string) => onSelect({ type: 'system', id });

  const tabs = TABS.filter((t) =>
    fallen || crisis ? t === 'Overview' || t === 'History' || (!crisis && (t === 'Technology' || t === 'Government')) : true
  );
  const shown = tabs.includes(tab) ? tab : 'Overview';
  const stats: [string, React.ReactNode, string][] = [
    ['Population', formatPeople(nation.population), count(nation.worlds, 'world')],
    ['Systems', nation.systems, `${nation.share}% of claimed space${nation.shared ? `, ${nation.shared} shared` : ''}`],
    ['Stability', e.economy ? `${e.economy.stability}%` : '—', (e.unrest ?? 0) >= 1 ? `Unrest ${Math.round(e.unrest!)}` : 'No unrest'],
    ['Fleet power', e.fleetPower.toLocaleString('en-US'), count(nation.stations, 'station')],
    ...(e.forces ? [['Soldiers', formatPeople(e.forces.field + e.forces.garrisons), `${formatPeople(e.forces.field)} in field armies`] as [string, string, string]] : []),
    ['Tech level', e.techLevel, count((e.technologies ?? []).filter((t) => t.year <= displayYear).length, 'technology', 'technologies')],
    ['Age', `${nation.age} years`, `Founded Year ${e.foundedYear}${era ? `, ${era}` : ''}`],
  ];

  const body: Record<Tab, () => React.ReactNode> = {
    Overview: () => (
      <>
        {crisis && (
          <div className="section-card" style={{ gap: 5 }}>
            <div className="section-title">
              <span>{crisis.kind}</span>
              <span className="chip chip-danger">{crisis.endYear === null ? 'Active crisis' : 'Defeated'}</span>
            </div>
            <p className="life-note">
              {e.lore} {crisis.deathsBillions >= 1 ? `${Math.round(crisis.deathsBillions)} billion dead.` : ''}
              {crisis.returned && galaxy.deepTime ? ` This is what destroyed the ${galaxy.deepTime.precursor.name}.` : ''}
            </p>
          </div>
        )}
        {fallen ? (
          <div className="epitaph">
            <p>{fallen.epitaph}</p>
            {fallen.lastEvent && <button className="btn btn-sm" onClick={() => onJumpToEvent(fallen.lastEvent!)}>Jump to Year {fallen.lastEvent.year}</button>}
          </div>
        ) : (
          <div className="nation-stat-grid">
            {stats.map(([label, value, note]) => (
              <div key={label} className="stat-box">
                <div className="stat-label">{label}</div>
                <div className="stat-value">{value}</div>
                <div className="life-dim">{note}</div>
              </div>
            ))}
          </div>
        )}
        {!crisis && (
          <div className="section-card" style={{ gap: 9 }}>
            {!fallen && <CurrentRuler galaxy={galaxy} empire={e} displayYear={displayYear} onRead={onRead} />}
            {e.age && e.age.since <= displayYear && e.age.until > displayYear && (
              <div className="life-row">
                <Hourglass size={13} color={e.age.kind === 'Golden' ? '#fcd34d' : '#94a3b8'} />
                <div>
                  <strong>{e.age.kind === 'Golden' ? 'Golden Age' : 'Dark Age'}</strong> <span className="war-years">since {formatYear(e.age.since)}</span>
                  <div className="life-dim">
                    {e.age.kind === 'Golden' ? 'Faster research and lower unrest.' : 'Technologies can be lost, unrest rises, and provinces may secede.'}
                  </div>
                </div>
              </div>
            )}
            <CurrentWars galaxy={galaxy} empire={e} displayYear={displayYear} />
            {!fallen && <Unions galaxy={galaxy} empire={e} onNation={onNation} onFederation={(id) => onSelect({ type: 'federation', id })} />}
            <div className="life-chips" style={{ marginTop: 0 }}>
              {[...e.ethics, ...(e.doctrine ? [e.doctrine] : [])].map((x) => <span key={x} className="chip">{x}</span>)}
              {nation.cityWorlds > 0 && <span className="chip">{count(nation.cityWorlds, 'city world')}</span>}
            </div>
            {nation.quadrants.length > 0 && <div className="life-dim">Holds systems in {nation.quadrants.join(', ')}</div>}
          </div>
        )}
        {nation.capital !== 'Unknown' && (
          <div className="btn-row">
            <button className="btn btn-sm" onClick={() => goTo(e.capitalSystemId)}><MapPin size={12} /> {fallen ? 'Last capital' : 'Capital'}: {nation.capital}</button>
            <button className="btn btn-sm" onClick={() => onOpenSystem(e.capitalSystemId)}><Orbit size={12} /> Open orbital view</button>
          </div>
        )}
      </>
    ),
    People: () => (
      <>
        <PopulationCard galaxy={galaxy} empire={e} displayYear={displayYear} />
        <SocietyCard galaxy={galaxy} empire={e} />
        <NationFaith galaxy={galaxy} empire={e} onRead={onRead} />
        <PeoplePanel galaxy={galaxy} empireId={e.id} displayYear={displayYear} onRead={onRead} />
        <MigrantsCard galaxy={galaxy} empire={e} />
        <NationLanguages galaxy={galaxy} empire={e} onRead={onRead} />
        {!fallen && <NationHabits galaxy={galaxy} empire={e} onRead={onRead} />}
      </>
    ),
    Economy: () => (
      <>
        <SuppliesCard galaxy={galaxy} empire={e} onGoTo={goTo} />
        <FinancePanel galaxy={galaxy} empire={e} displayYear={displayYear} />
        <CompaniesCard galaxy={galaxy} empire={e} onRead={onRead} />
        <SpecialtiesPanel galaxy={galaxy} empire={e} displayYear={displayYear} />
      </>
    ),
    Government: () => (
      <>
        <div className="section-card" style={{ gap: 9 }}>
          <div className="section-title"><span>{e.governmentSubType ?? e.government}</span></div>
          {gov && <p className="life-note">{gov.description}</p>}
          <CurrentRuler galaxy={galaxy} empire={e} displayYear={displayYear} onRead={onRead} />
          <PastRulers galaxy={galaxy} empire={e} displayYear={displayYear} />
        </div>
        {!fallen && <LawPanel galaxy={galaxy} empire={e} displayYear={displayYear} edit={edit} onRead={onRead} />}
        <FactionsPanel galaxy={galaxy} empire={e} displayYear={displayYear} />
        {!fallen && <AdministrationPanel galaxy={galaxy} empire={e} displayYear={displayYear} edit={edit} onGoTo={goTo} />}
      </>
    ),
    'Foreign Affairs': () => (
      <>
        <DiplomacyCard galaxy={galaxy} empire={e} displayYear={displayYear} onNation={onNation} onFederation={(id) => onSelect({ type: 'federation', id })} />
        <QuarrelsCard galaxy={galaxy} empire={e} />
        <IntelligenceCard galaxy={galaxy} empire={e} />
      </>
    ),
    Military: () => (
      <>
        <ArmiesCard galaxy={galaxy} empire={e} onSelect={onSelect} />
        <FleetsCard galaxy={galaxy} empire={e} onSelect={onSelect} />
        <NamedShipsCard galaxy={galaxy} empire={e} onRead={onRead} />
        <LandingsCard galaxy={galaxy} empire={e} displayYear={displayYear} />
        <ShipsPanel galaxy={galaxy} empire={e} />
      </>
    ),
    Technology: () => <TechnologyCard galaxy={galaxy} empire={e} displayYear={displayYear} />,
    History: () => (
      <>
      {fallen && <PeoplePanel galaxy={galaxy} empireId={e.id} displayYear={displayYear} onRead={onRead} />}
      <div className="section-card" style={{ gap: 5 }}>
        <div className="section-title"><span>{count(events.length, 'event')}, latest first</span></div>
        {events.slice(0, allEvents ? undefined : FIRST_EVENTS).map((ev) => (
          <div key={ev.id} {...pressable} className="event-row" onClick={() => onJumpToEvent(ev)}>
            <span className="event-year">Yr {ev.year}</span>
            <div><strong>{ev.title}</strong> <span className="life-dim">{ev.description}</span></div>
          </div>
        ))}
        {events.length > FIRST_EVENTS && !allEvents && <button className="btn btn-sm" onClick={() => setAllEvents(true)}>Show all {events.length}</button>}
      </div>
      </>
    ),
  };

  return (
    <>
      <NationHeader galaxy={galaxy} empire={e} size={56} {...edits}>
        <div className="life-chips">
          <span className={`chip ${['Galactic Hegemon', 'Superpower'].includes(nation.rank) ? 'chip-danger' : ''}`}>{crisis ? 'Galactic crisis' : fallen ? 'Fallen Empire' : nation.rank}</span>
          {!crisis && <span className="chip"><Landmark size={10} /> {e.authority ? `${e.authority} · ` : ''}{e.governmentSubType ?? e.government}</span>}
          {federation && <span className="chip" style={{ borderColor: federation.color }}><Handshake size={10} /> {federation.name}</span>}
          {!crisis && (
            <>
              <button className="btn btn-sm" onClick={() => onPlayStory(e.id)}><Play size={12} /> Story</button>
              <button className="btn btn-sm" title="Export book for this nation" onClick={() => onBook(e.id)}><BookOpen size={12} /> Book</button>
              <button className="btn btn-sm" onClick={() => onRead(`nation:${e.id}`)}><BookText size={12} /> Codex</button>
            </>
          )}
        </div>
      </NationHeader>
      <div className="page-tabs" role="group" aria-label="Nation sections" ref={top}>
        {tabs.map((t) => (
          <button
            key={t}
            className={`btn btn-sm ${shown === t ? 'btn-active' : ''}`}
            aria-pressed={shown === t}
            onClick={() => {
              setTab(t);
              setAllEvents(false);
              // Start the new part at its top, if the tabs have been scrolled past
              const page = top.current?.parentElement;
              const box = page && page.scrollHeight > page.clientHeight ? page : page?.parentElement;
              if (box && top.current) box.scrollTop = Math.min(box.scrollTop, top.current.previousElementSibling!.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <React.Fragment key={e.id}>{body[shown]()}</React.Fragment>
    </>
  );
};
