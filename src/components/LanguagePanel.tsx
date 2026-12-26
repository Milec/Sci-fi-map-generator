import React from 'react';
import { nationCulture } from '../sim/culture';
import { cultureOf } from '../sim/cultures';
import { languageNote, noteText, starNote } from '../sim/etymology';
import { lineage, reckon, waysOf } from '../sim/language';
import type { Empire, GalaxyData, Language, Planet, StarSystem } from '../types/galaxy';
import { Shares } from './Shares';

const COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#94a3b8'];

const Ways: React.FC<{ language: Language; year: number }> = ({ language, year }) => (
  <dl className="fact-list ways-list">
    {waysOf(language).map((w) => {
      const change = language.changes?.filter((c) => c.key === w.key).at(-1);
      return <div key={w.key}><dt>{w.label}</dt><dd>{w.text}{change && <span className="life-dim"> (since Year {change.year})</span>}</dd></div>;
    })}
    <div><dt>Date</dt><dd>{reckon(language, year)}</dd></div>
  </dl>
);

const descent = (l: Language, all: Language[]) => {
  const line = lineage(l, all);
  return line.length > 1 ? `${line.slice(0, -1).map((x) => x.name).join(' › ')} › ${l.name}` : null;
};

/** What is spoken on a world, how it got there, and how its people live. */
export const LanguagePanel: React.FC<{ galaxy: GalaxyData; system: StarSystem; planet: Planet }> = ({ galaxy, system, planet }) => {
  const all = galaxy.languages ?? [];
  const find = (id?: string) => all.find((l) => l.id === id);
  const s = planet.speech, l = find(s?.id);
  if (!s || !l) return null;
  const nation = galaxy.empires.find((e) => e.id === planet.colonyEmpireId);
  const official = find(nation?.speech?.id), second = find(s.second), before = find(s.before), line = descent(l, all);
  return (
    <div className="section-card">
      <div className="section-title"><span>Language &amp; Customs</span></div>
      <p className="sky-line">
        <strong>{l.name}</strong>{languageNote(galaxy, l) && ` (“${languageNote(galaxy, l)}”)`}{line && <span className="life-dim"> ({line})</span>} is the first language of most people here.
        {cultureOf(l.tongue.culture) && ` Its culture resembles the ${cultureOf(l.tongue.culture)!.label} one of Earth.`}
        {second && ` Many also speak ${second.name}${second.trade && !second.trade.until ? ', the trade tongue' : ''}.`}
        {before && ` It replaced ${before.name} in Year ${s.since}.`}
        {official && official !== l && ` ${nation!.name} is governed in ${official.name}${nation!.speech!.ban?.id === l.id ? `, and has banned ${l.name}` : ''}.`}
      </p>
      {system.formerNames?.length ? (
        <p className="sky-line">The star was called {system.formerNames.map((f) => { const n = starNote(galaxy, f); return `${f.name}${n ? ` (${noteText(n)})` : ''} until Year ${f.until}`; }).join(', then ')}.</p>
      ) : null}
      <details>
        <summary>Laws and customs</summary>
        <Ways language={l} year={galaxy.currentYear} />
      </details>
    </div>
  );
};

/** The languages of a nation, and the laws and customs of the people who run it. */
export const NationLanguages: React.FC<{ galaxy: GalaxyData; empire: Empire; onRead?: (key: string) => void }> = ({ galaxy, empire, onRead }) => {
  const all = galaxy.languages ?? [];
  const official = all.find((l) => l.id === empire.speech?.id);
  const spoken = React.useMemo(() => {
    const { languages, total } = nationCulture(galaxy.systems, empire.id);
    return [...languages].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, share: n / Math.max(0.01, total) }));
  }, [galaxy.systems, empire.id]);
  if (!official) return null;
  const line = descent(official, all), ban = all.find((l) => l.id === empire.speech!.ban?.id);
  const rest = spoken.slice(5).reduce((n, x) => n + x.share, 0);
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Language &amp; Customs</span>
        {onRead && <button type="button" className="btn btn-sm" onClick={() => onRead(`language:${official.id}`)}>About {official.name}</button>}
      </div>
      <p className="sky-line">
        Governed in <strong>{official.name}</strong>{languageNote(galaxy, official) && ` (“${languageNote(galaxy, official)}”)`}{line && <span className="life-dim"> ({line})</span>}.
        {cultureOf(official.tongue.culture) && ` Its culture resembles the ${cultureOf(official.tongue.culture)!.label} one of Earth.`}
        {ban && ` Speaking ${ban.name} is banned until Year ${empire.speech!.ban!.until}.`}
      </p>
      {spoken.length > 0 && (
        <Shares title="First languages" parts={[
          ...spoken.slice(0, 5).map((x, i) => ({ label: all.find((l) => l.id === x.id)?.name ?? 'Unknown', color: COLORS[i], share: x.share })),
          ...(rest > 0 ? [{ label: `${spoken.length - 5} others`, color: COLORS[5], share: rest }] : []),
        ]} />
      )}
      <Ways language={official} year={galaxy.currentYear} />
    </div>
  );
};
