import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Dices, MapPin, RefreshCw, Swords, Trash2 } from 'lucide-react';
import { addMarker, newId } from '../edit/operations';
import { figurePortrait, officialPortrait, rulerPortrait } from '../render/likeness';
import { BattleButton, BattleWindow } from './BattleButton';
import { Portrait } from './Portrait';
import { nationOf, peopleOf, personaOf, type Person } from '../gm/cast';
import { DANGER_WORDS, encounterTable, type Encounter, type EncounterPlace } from '../gm/encounters';
import { HOOK_KINDS, hooksOf, nearestHooks, type Hook, type HookKind } from '../gm/hooks';
import { chartedStars, jumpsFrom, moveParty, patchParty, startParty, tripTo, writeLog } from '../gm/party';
import { formatDays, SHIP_CLASSES } from '../sim/routing';
import { wildSystems } from '../sim/wilds';
import type { Draft } from '../state/shipPicture';
import type { GalaxyData, Party, PartyShip, Persona, SavedHook } from '../types/galaxy';
import { MARKER_ICONS } from '../render/markers';
import { Dialog } from './Dialog';
import { ShipDialog, ShipFile } from './ShipDialog';
import type { Edit } from './EditorPanels';
import { count } from './format';

export type GameMasterTab = 'adventures' | 'party' | 'encounters' | 'maps' | 'people';
const TABS: [GameMasterTab, string][] = [['adventures', 'Adventures'], ['party', 'Party'], ['encounters', 'Encounters'], ['maps', 'Battle Maps'], ['people', 'People']];

interface Props {
  galaxy: GalaxyData;
  start: { tab: GameMasterTab; systemId?: string };
  edit: Edit;
  onGoTo: (systemId: string) => void;
  onPlayerView: () => void;
  onClose: () => void;
}

/** The game master's notes change nothing about the galaxy itself, so its past can still be replayed and shared. */
const notes = (edit: Edit): Edit => (label, update, key) => edit(label, update, key, true);

const Danger: React.FC<{ level: number }> = ({ level }) => (
  <span className={`chip danger-${level}`} title={`Danger ${level} of 5`}>{DANGER_WORDS[level]}</span>
);

export const GameMasterDialog: React.FC<Props> = (props) => {
  const [tab, setTab] = useState(props.start.tab);
  const own = notes(props.edit);
  return (
    <Dialog title="Game Master" className="dialog-wide" onClose={props.onClose}>
      <div className="table-tools">
        <div className="tab-row" role="tablist">
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`btn btn-sm ${tab === id ? 'btn-active' : ''}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <span className="life-dim">Hidden from players in Player View and player exports</span>
      </div>
      <div className="dialog-body" key={tab}>
        {tab === 'adventures' && <Adventures {...props} edit={own} onMark={props.edit} />}
        {tab === 'party' && <PartyTab {...props} edit={own} />}
        {tab === 'encounters' && <Encounters {...props} />}
        {tab === 'maps' && <BattleMaps {...props} />}
        {tab === 'people' && <People {...props} edit={own} />}
      </div>
    </Dialog>
  );
};

const useStars = (g: GalaxyData) => useMemo(() => new Map(g.systems.map((s) => [s.id, s])), [g.systems]);

const Adventures: React.FC<Props & { onMark: Edit }> = ({ galaxy, start, edit, onMark, onGoTo }) => {
  const stars = useStars(galaxy);
  const [seed, setSeed] = useState(0);
  const [kind, setKind] = useState<HookKind | ''>('');
  const [shown, setShown] = useState(8);
  const from = [start.systemId, galaxy.party?.systemId].find((id) => id && stars.has(id));
  const far = useMemo(() => (from ? jumpsFrom(galaxy, from) : new Map<string, number>()), [galaxy, from]);
  const hooks = useMemo(() => nearestHooks(hooksOf(galaxy, seed).filter((h) => stars.has(h.systemId)), far), [galaxy, seed, far, stars]);
  const kept = galaxy.hooks ?? [];
  const list = hooks.filter((h) => (!kind || h.kind === kind) && !kept.some((k) => k.id === h.id));
  const change = (id: string, patch: Partial<SavedHook>) =>
    edit('Edit adventure', (g) => ({ ...g, hooks: g.hooks?.map((h) => (h.id === id ? { ...h, ...patch } : h)) }), `hook-${id}-${Object.keys(patch)[0]}`);
  const keep = (h: Hook) =>
    edit('Keep adventure', (g) => ({ ...g, hooks: [...(g.hooks ?? []), { id: h.id, title: h.title, text: h.text, twist: h.twist, reward: h.reward, systemId: h.systemId, state: 'open' }] }));
  const pin = (h: { title: string; text: string; systemId: string }) => {
    const s = stars.get(h.systemId);
    if (s) onMark('Mark adventure', (g) => addMarker(g, { id: newId('mark'), x: s.x, y: s.y, systemId: s.id, icon: 'quest', name: h.title, notes: h.text, color: MARKER_ICONS.quest.color, secret: true }));
  };
  const battle = (h: Hook | SavedHook) => stars.has(h.systemId) && <BattleButton maps={(b) => { const m = b.hookMap(galaxy, h); return m ? [{ title: h.title, maps: [m] }] : []; }} label={`Battle map for ${h.title}`} />;
  const place = (id: string) => (
    <button className="btn btn-sm" disabled={!stars.has(id)} onClick={() => onGoTo(id)}>
      <MapPin size={11} /> {stars.get(id)?.name ?? 'Star removed'}{from && far.has(id) ? `, ${far.get(id) === 0 ? 'here' : count(far.get(id)!, 'jump')}` : ''}
    </button>
  );
  return (
    <>
      {kept.length > 0 && (
        <section className="section-card">
          <div className="section-title"><span>Saved Adventures</span></div>
          {kept.map((h) => (
            <article key={h.id} className={`hook ${h.state === 'done' ? 'hook-done' : ''}`}>
              <input className="input" aria-label="Title" value={h.title} onChange={(e) => change(h.id, { title: e.target.value })} />
              <textarea className="input" aria-label={`Story of ${h.title}`} rows={3} value={h.text} onChange={(e) => change(h.id, { text: e.target.value })} />
              <label className="hook-line">Twist <input className="input" value={h.twist} onChange={(e) => change(h.id, { twist: e.target.value })} /></label>
              <label className="hook-line">Reward <input className="input" value={h.reward} onChange={(e) => change(h.id, { reward: e.target.value })} /></label>
              <div className="hook-tools">
                {place(h.systemId)}
                {battle(h)}
                <button className="btn btn-sm" onClick={() => pin(h)}>Add Map Marker</button>
                <button className="btn btn-sm" aria-pressed={h.state === 'done'} onClick={() => change(h.id, { state: h.state === 'done' ? 'open' : 'done' })}><Check size={11} /> {h.state === 'done' ? 'Reopen' : 'Done'}</button>
                <button className="btn btn-sm btn-icon" aria-label={`Remove ${h.title}`} onClick={() => edit('Remove adventure', (g) => ({ ...g, hooks: g.hooks?.filter((x) => x.id !== h.id) }))}><Trash2 size={11} /></button>
              </div>
            </article>
          ))}
        </section>
      )}
      <div className="hook-tools">
        <select className="input" aria-label="Kind of adventure" value={kind} onChange={(e) => setKind(e.target.value as HookKind | '')}>
          <option value="">All categories</option>
          {HOOK_KINDS.map((k) => <option key={k}>{k}</option>)}
        </select>
        <button className="btn btn-sm" onClick={() => setSeed((n) => n + 1)}><RefreshCw size={11} /> Refresh ideas</button>
        <span className="life-dim">{from ? `Sorted by distance from ${stars.get(from)!.name}` : 'Showing hooks across the galaxy. Place a party to sort by proximity.'}</span>
      </div>
      <div className="hook-grid">
        {list.slice(0, shown).map((h) => (
          <article key={h.id} className="section-card hook">
            <div className="section-title"><span>{h.kind}</span><Danger level={h.danger} /></div>
            <strong>{h.title}</strong>
            <p>{h.text}</p>
            <p className="life-dim">Twist: {h.twist}</p>
            <p className="life-dim">Reward: {h.reward}</p>
            <div className="hook-tools">
              {place(h.systemId)}
              {battle(h)}
              <button className="btn btn-sm btn-primary" onClick={() => keep(h)}>Save</button>
            </div>
          </article>
        ))}
      </div>
      {!list.length && <p className="life-dim">No active hooks in this category.</p>}
      {list.length > shown && <button className="btn" onClick={() => setShown((n) => n + 12)}>Show more</button>}
    </>
  );
};

/** A search box for stars, by name. */
const StarField: React.FC<{ galaxy: GalaxyData; label: string; value: string; onChange: (id: string) => void }> = ({ galaxy, label, value, onChange }) => {
  const byName = useMemo(() => new Map(galaxy.systems.map((s) => [s.name.toLowerCase(), s.id])), [galaxy.systems]);
  const name = galaxy.systems.find((s) => s.id === value)?.name ?? '';
  const [text, setText] = useState(name);
  const wrong = text !== '' && !byName.has(text.toLowerCase());
  return (
    <label className="style-row">
      <span>{label}</span>
      <input
        className="input" list="gm-stars" placeholder="Search star system" value={text} aria-invalid={wrong}
        onChange={(e) => {
          setText(e.target.value);
          onChange(byName.get(e.target.value.toLowerCase()) ?? '');
        }}
      />
      <datalist id="gm-stars">{galaxy.systems.map((s) => <option key={s.id} value={s.name} />)}</datalist>
    </label>
  );
};

/** The party's own ship, from a map that they already play on. */
const ShipCard: React.FC<Props & { party: Party }> = ({ galaxy, edit, party }) => {
  const [draft, setDraft] = useState<Draft | null>(null), [failed, setFailed] = useState(''), [crash, setCrash] = useState(false);
  const { ship } = party, system = galaxy.systems.find((s) => s.id === party.systemId), set = (next?: PartyShip, label = 'Edit the party’s ship', tag?: string) => edit(label, (g) => patchParty(g, { ship: next }), tag);
  const lines = ship && (['wall', 'door'] as const).map((k) => ship.walls.filter((w) => w.kind === k).length);
  return (
    <section className="section-card">
      <div className="section-title"><span>Ship Map</span>{ship && <span className="chip">{ship.w} × {ship.h} squares</span>}</div>
      {ship ? (
        <>
          <img className="ship-picture" src={ship.picture} alt={`Map of ${ship.name}`} />
          <label className="style-row"><span>Name</span><input className="input" value={ship.name} maxLength={80} onChange={(e) => set({ ...ship, name: e.target.value }, undefined, 'ship-name')} /></label>
          <p className="life-dim">{ship.walls.length ? `Has ${count(lines![0], 'wall')}, ${count(lines![1], 'door')}, and ${count(ship.lights.length, 'light')} of its own. ` : ''}Crash sites in the system the party is in show this ship. At any other crash site, choose it under Ship.</p>
          <div className="hook-tools">
            {system && system.planets.length > 0 && <button className="btn btn-sm btn-primary" onClick={() => setCrash(true)}><Swords size={11} /> Crash Here</button>}
            <ShipFile onOpen={setDraft} onError={setFailed}>Replace</ShipFile>
            <button className="btn btn-sm" onClick={() => set(undefined, 'Remove the party’s ship')}><Trash2 size={11} /> Remove Ship</button>
          </div>
        </>
      ) : (
        <>
          <p className="life-dim">Upload the battle map of the party’s ship, and crash sites will show it with its own rooms, torn open and lying in the landscape. Takes a PNG, JPEG, or WebP picture, or a Universal VTT file (.dd2vtt, .uvtt), which keeps its walls, doors, and lights. The map stays in this browser and in galaxy files you save.</p>
          <ShipFile className="btn btn-sm btn-primary" onOpen={setDraft} onError={setFailed}>Upload Ship Map</ShipFile>
        </>
      )}
      {failed && <p className="text-warn" role="alert">{failed}</p>}
      {draft && <ShipDialog draft={draft} name={ship?.name} onClose={() => setDraft(null)} onSave={(s) => { set(s, 'Add the party’s ship'); setDraft(null); }} />}
      {crash && system && <BattleWindow maps={(b) => b.crashMaps(galaxy, system)} onClose={() => setCrash(false)} />}
    </section>
  );
};

const PartyTab: React.FC<Props> = (props) => {
  const { galaxy, start, edit, onGoTo, onPlayerView } = props;
  const stars = useStars(galaxy);
  const party = galaxy.party;
  const [to, setTo] = useState(start.systemId && start.systemId !== party?.systemId ? start.systemId : '');
  const [safe, setSafe] = useState(false);
  const [note, setNote] = useState('');
  const trip = useMemo(() => (to && party ? tripTo(galaxy, to, safe) : null), [galaxy, party, to, safe]);
  const seen = useMemo(() => chartedStars(galaxy).size, [galaxy]);
  if (!party) {
    return (
      <section className="section-card">
        <div className="section-title"><span>Starting Location</span></div>
        <StarField galaxy={galaxy} label="Star" value={to} onChange={setTo} />
        <button className="btn btn-primary" disabled={!to} onClick={() => { edit('Place the party', (g) => startParty(g, to)); setTo(''); }}>Place Party</button>
        <p className="life-dim">You can also select a star on the map and click “Start party here”.</p>
      </section>
    );
  }
  const patch = (p: Parameters<typeof patchParty>[1], tag?: string) => edit('Edit party', (g) => patchParty(g, p), tag);
  return (
    <>
      <section className="section-card">
        <div className="section-title"><span>{party.name}</span><span className="chip">Day {party.day}</span></div>
        <label className="style-row"><span>Name</span><input className="input" value={party.name} onChange={(e) => patch({ name: e.target.value }, 'party-name')} /></label>
        <label className="style-row">
          <span>Speed</span>
          <select className="input" value={party.speed} onChange={(e) => patch({ speed: Number(e.target.value) })}>
            {SHIP_CLASSES.map((c) => <option key={c.label} value={c.speed}>{c.label}</option>)}
          </select>
        </label>
        <label className="style-row">
          <span>Day</span>
          <input className="input" type="number" min={1} value={party.day} onChange={(e) => Number(e.target.value) >= 1 && patch({ day: Math.floor(Number(e.target.value)) }, 'party-day')} />
        </label>
        <div className="hook-tools">
          <button className="btn btn-sm" onClick={() => onGoTo(party.systemId)}><MapPin size={11} /> At {stars.get(party.systemId)?.name ?? 'an unknown star'}</button>
          <button className="btn btn-sm" onClick={() => edit('Remove the party', (g) => ({ ...g, party: undefined }))}><Trash2 size={11} /> Remove Party</button>
        </div>
      </section>
      <section className="section-card">
        <div className="section-title"><span>Travel</span></div>
        <StarField key={party.systemId} galaxy={galaxy} label="To" value={to} onChange={setTo} />
        <label className="hook-tools"><input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} /> Avoid dangerous space</label>
        {to && to !== party.systemId && !trip && <p className="text-warn">No hyperlanes lead there.</p>}
        <button className="btn btn-primary" disabled={!trip} onClick={() => { edit('Move the party', (g) => moveParty(g, to, safe)); setTo(''); }}>
          {trip ? `Travel ${count(trip.route.systemIds.length - 1, 'jump')}, ${formatDays(trip.days)}` : 'Travel'}
        </button>
      </section>
      <ShipCard {...props} party={party} />
      <section className="section-card">
        <div className="section-title"><span>Fog of War</span></div>
        <label className="hook-tools">
          <input type="checkbox" checked={party.fog} onChange={(e) => patch({ fog: e.target.checked })} />
          Hide undiscovered systems
        </label>
        <p className="life-dim">
          Discovered {count(seen, 'system')} of {galaxy.systems.length}: visited systems, adjacent jumps, and any manually revealed in the Inspector. Uncharted systems are hidden in Player View and player exports.
        </p>
        <button className="btn btn-sm" onClick={onPlayerView}>Switch to Player View</button>
      </section>
      <section className="section-card">
        <div className="section-title"><span>Journal</span></div>
        <form className="hook-tools" onSubmit={(e) => { e.preventDefault(); if (note.trim()) edit('Write in the journal', (g) => writeLog(g, note.trim())); setNote(''); }}>
          <input className="input" style={{ flex: 1 }} aria-label="New journal entry" placeholder="Add session note..." value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn btn-sm btn-primary" disabled={!note.trim()}>Add</button>
        </form>
        <ol className="party-log">
          {[...party.log].reverse().map((l) => (
            <li key={l.id}>
              <b>Day {l.day}</b><span>{l.text}</span>
              <button className="btn btn-sm btn-icon" aria-label={`Delete the entry of day ${l.day}`} onClick={() => patch({ log: party.log.filter((x) => x.id !== l.id) })}><Trash2 size={11} /></button>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
};

const Encounters: React.FC<Props> = ({ galaxy, start }) => {
  const stars = useStars(galaxy);
  const [kind, setKind] = useState<EncounterPlace['kind']>('star');
  const [star, setStar] = useState(start.systemId ?? galaxy.party?.systemId ?? galaxy.systems[0].id);
  const [next, setNext] = useState('');
  const [chosen, setChosen] = useState('');
  const [seed, setSeed] = useState(0);
  const [rolled, setRolled] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const nations = galaxy.empires.filter((e) => e.status !== 'Extinct' && !e.crisisId);
  const wilds = useMemo(() => [...new Set(wildSystems(galaxy).values())], [galaxy]);
  const ends = useMemo(() => galaxy.hyperlanes.flatMap((l) => (l.from === star ? [l.to] : l.to === star ? [l.from] : [])).filter((id) => stars.has(id)), [galaxy.hyperlanes, star, stars]);
  const place = useMemo((): EncounterPlace | null => {
    if (kind === 'star') return star ? { kind, id: star } : null;
    if (kind === 'lane') return ends.length ? { kind, from: star, to: ends.includes(next) ? next : ends[0] } : null;
    const options = kind === 'nation' ? nations : wilds;
    const id = options.some((o) => o.id === chosen) ? chosen : options[0]?.id;
    return id ? { kind, id } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, star, next, chosen, ends, wilds, galaxy.empires]);
  const table = useMemo(() => (place ? encounterTable(galaxy, place, seed) : null), [galaxy, place, seed]);
  const [met, setMet] = useState<Encounter | null>(null);
  useEffect(() => { setRolled(null); setCopied(false); }, [table]);
  const range = (r: { from: number; to: number }) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`);
  return (
    <>
      <section className="section-card">
        <label className="style-row">
          <span>Table for</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as EncounterPlace['kind'])}>
            <option value="star">Star system</option>
            <option value="lane">Hyperlane</option>
            <option value="nation">Nation</option>
            {wilds.length > 0 && <option value="wild">Wild region</option>}
          </select>
        </label>
        {(kind === 'star' || kind === 'lane') && <StarField galaxy={galaxy} label={kind === 'lane' ? 'From' : 'Star'} value={star} onChange={setStar} />}
        {kind === 'lane' && ends.length > 0 && (
          <label className="style-row">
            <span>To</span>
            <select className="input" value={ends.includes(next) ? next : ends[0]} onChange={(e) => setNext(e.target.value)}>{ends.map((id) => <option key={id} value={id}>{stars.get(id)!.name}</option>)}</select>
          </label>
        )}
        {(kind === 'nation' || kind === 'wild') && place && 'id' in place && (
          <label className="style-row">
            <span>{kind === 'nation' ? 'Nation' : 'Region'}</span>
            <select className="input" value={place.id} onChange={(e) => setChosen(e.target.value)}>{(kind === 'nation' ? nations : wilds).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          </label>
        )}
      </section>
      {table && (
        <section className="section-card">
          <div className="section-title"><span>{table.title}</span></div>
          <p className="life-dim">{table.about}</p>
          <div className="hook-tools">
            <button className="btn btn-primary" onClick={() => setRolled(1 + Math.floor(Math.random() * 20))}><Dices size={13} /> Roll d20</button>
            <button className="btn btn-sm" onClick={() => setSeed((n) => n + 1)}><RefreshCw size={11} /> Reroll table</button>
            <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(`${table.title}\n${table.rows.map((r) => `${range(r)}\t${r.text} (${DANGER_WORDS[r.danger].toLowerCase()})`).join('\n')}`).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</button>
            <span role="status">{rolled !== null && <>Rolled <strong>{rolled}</strong></>}</span>
          </div>
          <table className="encounters">
            <tbody>
              {table.rows.map((r) => (
                <tr key={r.from} className={rolled !== null && rolled >= r.from && rolled <= r.to ? 'on' : ''}><th scope="row">{range(r)}</th><td>{r.text}.</td><td><Danger level={r.danger} /></td><td><button className="btn btn-sm btn-icon" aria-label={`Battle map for ${range(r)}`} title="Battle map" onClick={() => setMet(r)}><Swords size={12} /></button></td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {met && place && <BattleWindow key={met.from} maps={(b) => { const m = b.encounterMap(galaxy, place, met); return m ? [{ title: table!.title, maps: [m] }] : []; }} onClose={() => setMet(null)} />}
    </>
  );
};

/** Every battle map around one star, for when the players go somewhere nobody planned for. */
const BattleMaps: React.FC<Props> = ({ galaxy, start }) => {
  const [star, setStar] = useState(start.systemId ?? galaxy.party?.systemId ?? galaxy.systems[0].id), [open, setOpen] = useState<string | null>(null);
  const system = galaxy.systems.find((s) => s.id === star), [subjects, setSubjects] = useState<typeof import('../battle/subjects') | null>(null);
  useEffect(() => { let here = true; import('../battle/subjects').then((m) => here && setSubjects(m)); return () => { here = false; }; }, []);
  const groups = useMemo(() => (subjects && system ? subjects.starMaps(galaxy, system) : []), [subjects, galaxy, system]);
  return (
    <>
      <section className="section-card">
        <StarField galaxy={galaxy} label="Star" value={star} onChange={setStar} />
        <p className="life-dim">Maps on a square grid, drawn from what is known of each place. Every map can be redrawn, darkened, barricaded, printed, or saved for a virtual tabletop.</p>
      </section>
      <div className="hook-grid">
        {groups.map((g) => (
          <section key={g.title} className="section-card">
            <div className="section-title"><span>{g.title}</span></div>
            <div className="hook-tools">{g.maps.map((m) => <button key={m.id} className="btn btn-sm" onClick={() => setOpen(m.id)}>{m.label}</button>)}</div>
          </section>
        ))}
      </div>
      {open && <BattleWindow key={open} maps={() => groups} start={open} onClose={() => setOpen(null)} />}
    </>
  );
};

const KIND_LABELS: [Person['kind'] | '', string][] = [['', 'Everyone'], ['ruler', 'Rulers'], ['official', 'Officials'], ['power', 'Local leaders'], ['figure', 'Notable people']];

const People: React.FC<Props> = ({ galaxy, start, edit, onGoTo }) => {
  const stars = useStars(galaxy);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Person['kind'] | ''>('');
  const [shown, setShown] = useState(12);
  const search = useDeferredValue(query.trim().toLowerCase());
  const from = start.systemId ?? galaxy.party?.systemId;
  const far = useMemo(() => (from ? jumpsFrom(galaxy, from) : null), [galaxy, from]);
  const everyone = useMemo(() => {
    const people = [...peopleOf(galaxy)];
    return far ? people.sort((a, b) => (far.get(a.systemId) ?? 999) - (far.get(b.systemId) ?? 999)) : people;
  }, [galaxy, far]);
  const list = everyone.filter((p) => (!kind || p.kind === kind) && (!search || `${p.name} ${p.role} ${p.facts.join(' ')} ${stars.get(p.systemId)?.name}`.toLowerCase().includes(search)));
  return (
    <>
      <div className="hook-tools">
        <input className="input" style={{ flex: '1 1 200px' }} type="search" aria-label="Search people" placeholder="Search by name, role, or system" value={query} onChange={(e) => { setQuery(e.target.value); setShown(12); }} />
        <select className="input" aria-label="Kind of person" value={kind} onChange={(e) => setKind(e.target.value as Person['kind'] | '')}>{KIND_LABELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        <span className="life-dim">{count(list.length, 'person', 'people')}{from && stars.has(from) ? `, sorted by distance from ${stars.get(from)!.name}` : ''}</span>
      </div>
      <div className="hook-grid">
        {list.slice(0, shown).map((p) => <PersonCard key={p.key} galaxy={galaxy} person={p} place={stars.get(p.systemId)?.name ?? ''} edit={edit} onGoTo={onGoTo} />)}
      </div>
      {!list.length && <p className="life-dim">No matching characters.</p>}
      {list.length > shown && <button className="btn" onClick={() => setShown((n) => n + 24)}>Show more</button>}
    </>
  );
};

const PersonCard: React.FC<{ galaxy: GalaxyData; person: Person; place: string; edit: Edit; onGoTo: (id: string) => void }> = ({ galaxy, person: p, place, edit, onGoTo }) => {
  const persona = personaOf(galaxy, p);
  const nation = nationOf(galaxy, p.empireId) ?? undefined;
  const reign = nation?.rulers?.find((r) => r.id === p.rulerId);
  const figure = p.figureId ? galaxy.figures?.find((f) => f.id === p.figureId) : undefined;
  const likeness = figure ? figurePortrait(galaxy, figure) : nation && reign ? rulerPortrait(galaxy, nation, reign) : officialPortrait(galaxy, nation, p.name, p.trait, p.nameIn);
  const [open, setOpen] = useState(false);
  const first = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (open) first.current?.focus(); }, [open]);
  const rows: [keyof Persona, string][] = [['manner', 'Manner'], ['goal', 'Goal'], ['secret', 'Secret']];
  return (
    <article className="section-card hook">
      <div className="section-title">
        <span><span className="color-dot" style={{ background: nationOf(galaxy, p.empireId)?.color ?? '#94a3b8' }} /> {p.kind === 'power' ? 'Local leader' : p.kind === 'ruler' ? 'Ruler' : p.kind === 'figure' ? 'Notable person' : 'Official'}</span>
        <button className="btn btn-sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Done' : 'Edit'}</button>
      </div>
      <div className="person-head">
        <Portrait spec={likeness} size={80} />
        <div>
          <strong>{p.name}</strong>
          <p>{p.role}</p>
          <p className="life-dim">{p.facts.join('. ')}.</p>
        </div>
      </div>
      {rows.map(([key, label], i) => (
        <div key={key} className="hook-line">
          <b>{label}</b>
          {open ? (
            <textarea
              ref={i === 0 ? first : undefined} className="input" rows={2} aria-label={`${label} of ${p.name}`} value={persona[key]}
              onChange={(e) => {
                const value = e.target.value;
                edit('Edit character', (g) => ({ ...g, cast: { ...g.cast, [p.key]: { ...g.cast?.[p.key], [key]: value } } }), `cast-${p.key}-${key}`);
              }}
            />
          ) : <span>{persona[key]}</span>}
        </div>
      ))}
      <div className="hook-tools"><button className="btn btn-sm" onClick={() => onGoTo(p.systemId)}><MapPin size={11} /> {place}</button></div>
    </article>
  );
};

/** What the game master can do at the selected star. */
export const PartyCard: React.FC<{ galaxy: GalaxyData; systemId: string; edit: Edit; onOpen: (tab: GameMasterTab, systemId: string) => void }> = ({ galaxy, systemId, edit: editMap, onOpen }) => {
  const edit = notes(editMap);
  const trip = useMemo(() => tripTo(galaxy, systemId), [galaxy, systemId]);
  const known = useMemo(() => chartedStars(galaxy).has(systemId), [galaxy, systemId]);
  if (galaxy.playerCopy) return null;
  const party = galaxy.party;
  const shown = party?.charted.includes(systemId);
  return (
    <div className="section-card">
      <div className="section-title"><span>Game Master</span></div>
      <div className="hook-tools">
        {!party && <button className="btn btn-sm" onClick={() => edit('Place the party', (g) => startParty(g, systemId))}>Start party here</button>}
        {party && party.systemId === systemId && <span>{party.name} is currently here.</span>}
        {trip && <button className="btn btn-sm btn-primary" onClick={() => edit('Move the party', (g) => moveParty(g, systemId))}>Move party here ({formatDays(trip.days)})</button>}
        {party?.fog && (!known || shown) && (
          <button className="btn btn-sm" onClick={() => edit('Show star to players', (g) => patchParty(g, { charted: shown ? party.charted.filter((id) => id !== systemId) : [...party.charted, systemId] }))}>
            {shown ? 'Hide from players' : 'Show to players'}
          </button>
        )}
        <button className="btn btn-sm" onClick={() => onOpen('adventures', systemId)}>Nearby adventures</button>
        <button className="btn btn-sm" onClick={() => onOpen('encounters', systemId)}>Encounters</button>
        <button className="btn btn-sm" onClick={() => onOpen('people', systemId)}>People</button>
      </div>
    </div>
  );
};
