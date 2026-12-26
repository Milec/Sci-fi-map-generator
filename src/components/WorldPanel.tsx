import React from 'react';
import { CloudLightning, Eye, Landmark, PawPrint, Sparkles } from 'lucide-react';
import { describeEffects, FEATURES, LIFE, LIFE_STATE, lifeEffects, MYSTERIES, PHENOMENA, POWERS } from '../sim/features';
import { SpecialtyRow } from './SpecialtiesPanel';
import { customsOf } from '../sim/worlds';
import type { House, Planet, WorldCharacter } from '../types/galaxy';

const Row: React.FC<{ icon: React.ReactNode; title: React.ReactNode; note?: string; children?: React.ReactNode }> = ({ icon, title, note, children }) => (
  <div className="life-row">
    {icon}
    <div className="world-row">
      <strong>{title}</strong>
      {note && <div className="life-dim">{note}</div>}
      {children}
    </div>
  </div>
);

/** What makes a world unlike any other, and what has happened there. */
export const WorldPanel: React.FC<{ planet: Planet; houses?: House[] }> = ({ planet, houses }) => {
  const c = planet.character ?? (planet.specialty ? { features: [], annals: [] } : undefined) as WorldCharacter | undefined;
  if (!c) return null;
  const ousted = (id?: string) => { const h = id ? houses?.find((x) => x.id === id) : undefined; return h?.status === 'Out of power' ? h.outSince : undefined; };
  const local = customsOf(planet);
  const { phenomenon: now, mystery, life } = c;
  if (!planet.specialty && !c.features.length && !now && !mystery && !life && !c.powers?.length && !c.annals.length && !local) return null;
  return (
    <div className="section-card world-card">
      <div className="section-title"><span>World Details</span></div>
      {c.renown && <div className="world-renown" title={c.renown.why}>“{c.renown.title}”</div>}
      <SpecialtyRow planet={planet} />
      {now && (
        <Row icon={<CloudLightning size={14} color="#fb923c" />} title={`${PHENOMENA[now.kind].name}, since Year ${now.since}`} note={PHENOMENA[now.kind].what}>
          <div className="world-effect">{describeEffects(PHENOMENA[now.kind].fx)}</div>
        </Row>
      )}
      {c.features.map((id) => (
        <Row key={id} icon={<Sparkles size={14} color="#c4b5fd" />} title={FEATURES[id].name} note={FEATURES[id].note}>
          <div className="world-effect">{describeEffects(FEATURES[id].fx)}</div>
        </Row>
      ))}
      {mystery && (
        <Row icon={<Eye size={14} color="#a5b4fc" />} title={MYSTERIES[mystery.kind].name} note={mystery.answer ?? MYSTERIES[mystery.kind].steps[Math.min(2, mystery.step)]}>
          <div className="world-effect">{mystery.answer ? `Solved in Year ${mystery.year}` : `Unsolved (${['initial survey', 'partial progress', 'near breakthrough'][Math.min(2, mystery.step)]})`}</div>
        </Row>
      )}
      {life && (
        <Row icon={<PawPrint size={14} color="#86efac" />} title={life.name.charAt(0).toUpperCase() + life.name.slice(1)} note={LIFE[life.kind].what}>
          <div className="world-effect">{LIFE_STATE[life.state]}{life.year !== undefined && `, Year ${life.year}`}: {describeEffects(lifeEffects(life.kind, life.state))}</div>
        </Row>
      )}
      {!!c.powers?.length && (
        <Row icon={<Landmark size={14} color="#fcd34d" />} title="Local Powers">
          {[...c.powers].sort((a, b) => b.strength - a.strength).map((w) => (
            <div key={w.name} className="world-power" title={POWERS[w.kind].what}>
              <div><span>{w.name}</span> <span className="life-dim">{w.strength >= 75 ? 'Dominant' : w.strength >= 45 ? 'Strong' : 'Minor'}</span></div>
              <div className="life-dim">{POWERS[w.kind].label} led by {w.chief}, since Year {w.since}. {describeEffects(POWERS[w.kind].fx, w.strength / 100).replace(/^./, (x) => x.toUpperCase())}.</div>
              {ousted(w.houseId) && <div className="life-dim">The family held power until Year {ousted(w.houseId)}, and has not given up its claim.</div>}
              <div className="world-meter" role="img" aria-label={`Strength ${w.strength} of 100`}><i style={{ width: `${w.strength}%`, background: `rgb(${POWERS[w.kind].hue.join()})` }} /></div>
            </div>
          ))}
        </Row>
      )}
      {local && <div className="life-note"><span className="life-dim">Custom</span> {local.custom}<br /><span className="life-dim">Known for</span> {local.exported}</div>}
      {c.annals.length > 0 && (
        <details>
          <summary>World History ({c.annals.length})</summary>
          <ol className="world-annals">
            {c.annals.map((a, i) => <li key={i}><span>{a.year}</span> {a.text}</li>)}
          </ol>
        </details>
      )}
    </div>
  );
};
