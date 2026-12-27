import React from 'react';
import { foodWeb, healthWord, isBlighted, kinshipText, wildEcology, LIVING } from '../sim/ecology';
import { describeEffects } from '../sim/features';
import { upper } from '../sim/util';
import type { GalaxyData, Planet } from '../types/galaxy';

/** What lives on a world, what its people eat, and how the two get along. */
export const EcologyPanel: React.FC<{ galaxy: GalaxyData; planet: Planet }> = ({ galaxy, planet }) => {
  const e = planet.ecology ?? (LIVING.has(planet.biome) ? wildEcology(planet) : undefined);
  if (!e || (!e.life && planet.populationBillions <= 0)) return null;
  const crop = galaxy.crops?.find((c) => c.id === e.crop);
  const from = crop && galaxy.species.find((s) => s.id === crop.speciesId);
  const web = foodWeb({ ...planet, ecology: e });
  const fx = describeEffects(e.fx);
  const word = healthWord(e);
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Ecology &amp; Agriculture</span>
        {e.life > 0 && <span className="life-dim">{word}</span>}
      </div>
      {e.life > 0 && (
        <div className="life-meter" role="img" aria-label={`Ecological health: ${e.health} out of 100`}>
          <span style={{ width: `${e.health}%`, background: e.health >= 65 ? '#34d399' : e.health >= 45 ? '#fbbf24' : '#f87171' }} />
        </div>
      )}
      <p className="sky-line">{kinshipText(planet, galaxy.species)}</p>
      {e.fallen !== undefined && <p className="sky-line">Ecosystem collapsed in Year {e.fallen}.</p>}
      {fx !== 'no lasting effect' && <div className="world-effect">{fx}</div>}
      {(crop || e.fever || e.invaders) && (
        <dl className="fact-list">
          {crop && <div><dt>Staple crop</dt><dd>{crop.name}{from && from.id !== planet.nativeSpeciesId ? `, from the ${from.name}` : ''}{isBlighted(crop, galaxy.currentYear) ? ' (blighted)' : ''}</dd></div>}
          {e.fever && <div><dt>Native disease</dt><dd>{upper(e.fever.name.replace(/^the /, ''))}, since Year {e.fever.year}</dd></div>}
          {e.invaders?.map((x) => <div key={x.name}><dt>Pest</dt><dd>{x.name}, since Year {x.since}</dd></div>)}
        </dl>
      )}
      {web.length > 0 && (
        <details>
          <summary>Food web</summary>
          <dl className="web-list">
            {web.map((r) => <div key={r.role}><dt>{r.role}</dt><dd><strong>{r.name}</strong> <span className="life-dim">{r.what}</span></dd></div>)}
          </dl>
        </details>
      )}
    </div>
  );
};
