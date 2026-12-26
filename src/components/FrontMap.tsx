import React, { useMemo, useState } from 'react';
import { campaignsOf } from '../sim/campaigns';
import type { GalacticWar } from '../sim/chronicle';
import { ATTACK, DEFEND, drawFront, frontOf, sideNames } from '../render/frontMap';
import type { GalaxyData } from '../types/galaxy';
import { count } from './format';

interface Props { galaxy: GalaxyData; war: GalacticWar; uptoYear?: number }

/** Who held what, and where they fought, year by year. */
export const FrontMap: React.FC<Props> = ({ galaxy, war, uptoYear = galaxy.currentYear }) => {
  const front = useMemo(() => frontOf(galaxy, war, uptoYear), [galaxy, war, uptoYear]);
  const [step, setStep] = useState<number | null>(null);
  const years = front?.years ?? [];
  const i = Math.min(step ?? years.length - 1, years.length - 1), year = years[i];
  const drawn = useMemo(() => front && drawFront(galaxy, front, year), [galaxy, front, year]);
  if (!front || !drawn) return null;
  const [attackers, defenders] = [sideNames(galaxy, front.attackers), sideNames(galaxy, front.defenders)];
  return (
    <figure className="front-map">
      <div role="img" aria-label={`Map of the front between ${attackers} and ${defenders} in Year ${year}`} dangerouslySetInnerHTML={{ __html: drawn.svg }} />
      <figcaption>
        <span className="front-key">
          <span><span className="color-dot" style={{ background: ATTACK }} />{attackers}</span>
          <span><span className="color-dot" style={{ background: DEFEND }} />{defenders}</span>
        </span>
        {years.length > 1 && <input type="range" min={0} max={years.length - 1} value={i} onChange={(e) => setStep(Number(e.target.value))} aria-label="Year shown on the map of the front" aria-valuetext={`Year ${year}`} />}
        <strong>{year < war.startYear ? `Year ${year}, before the war` : `Year ${year}`}</strong>
        <span className="life-dim">
          {drawn.battles.length ? `${drawn.battles.map((e) => e.title).join(', ')}. Arrows show attacks${drawn.failed ? ', dashed where they failed' : ''}.` : 'No battles recorded.'}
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
