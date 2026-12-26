import React from 'react';
import { calendarOf, dayText, duration, motionOf, seasonText, skyOf, tideText, yearNote } from '../sim/astronomy';
import { climateEffects } from '../sim/climate';
import { describeEffects } from '../sim/features';
import type { Planet, SpectralClass } from '../types/galaxy';

/** A world on its axis, with the ground lit from the side of its star. */
const Axis: React.FC<{ tilt: number; locked: boolean }> = ({ tilt, locked }) => (
  <svg viewBox="0 0 64 64" width="64" height="64" role="img" aria-label={locked ? 'One side always faces the star' : `Axis tilted by ${tilt} degrees`} style={{ flexShrink: 0 }}>
    <circle cx="32" cy="32" r="18" fill="#1b2a4a" />
    <path d="M32 14 A18 18 0 0 0 32 50 Z" fill="#7fb2e8" />
    <circle cx="32" cy="32" r="18" fill="none" stroke="var(--border-strong)" />
    <line x1="4" y1="32" x2="10" y2="32" stroke="#fcd34d" strokeWidth="2" />
    {!locked && (
      <g transform={`rotate(${tilt} 32 32)`} stroke="#e2e8f0">
        <line x1="32" y1="5" x2="32" y2="59" strokeWidth="1.5" />
        <ellipse cx="32" cy="32" rx="18" ry="4" fill="none" strokeOpacity="0.55" strokeDasharray="2 2" />
      </g>
    )}
  </svg>
);

/** How a world turns, what its sky does to it, and how its people count time. */
export const SkyPanel: React.FC<{ planet: Planet; star: SpectralClass; year: number }> = ({ planet, star, year }) => {
  const m = motionOf(planet, star);
  const sky = skyOf(planet, m);
  const peopled = planet.populationBillions > 0;
  const calendar = peopled ? calendarOf(planet, star) : null;
  const warming = planet.climate?.warming ?? 0;
  const warm = climateEffects(planet);
  const giant = planet.biome === 'GasGiant' || planet.biome === 'IceGiant';
  const fx = describeEffects(sky.effects);
  return (
    <div className="section-card">
      <div className="section-title"><span>Days &amp; Seasons</span></div>
      <div className="sky-top">
        <Axis tilt={m.tilt} locked={m.dayHours === null} />
        <dl className="fact-list">
          <div><dt>Day</dt><dd>{dayText(m)}</dd></div>
          <div><dt>Year</dt><dd>{duration(m.yearDays)}</dd></div>
          <div><dt>Axis tilt</dt><dd>{m.tilt}°</dd></div>
          {!giant && planet.hydrospherePct >= 8 && <div><dt>Tides</dt><dd>{tideText(sky.tide)}</dd></div>}
        </dl>
      </div>
      {!giant && <p className="sky-line">{seasonText(planet, m)}</p>}
      {planet.habitability > 0 && fx !== 'no lasting effect' && <div className="world-effect">{fx}</div>}
      {warming >= 1 && (
        <p className="sky-line">
          Industry has warmed it by {warming.toFixed(1)}°C.{planet.climate?.care !== undefined && ` Its people agreed to limit the smoke in Year ${planet.climate.care}.`}
          {warm && <span className="world-effect"> {describeEffects(warm)}</span>}
        </p>
      )}
      {sky.moons.length > 0 && (
        <p className="life-dim">{sky.moons.map((o) => `${o.moon.name} circles it in ${duration(o.days)}`).join(', ')}.</p>
      )}
      {calendar && (
        <details>
          <summary>Calendar: {yearNote(calendar, year)}</summary>
          <p className="sky-line">
            {calendar.daysPerYear !== null && calendar.daysPerYear >= 2 && `${calendar.daysPerYear.toLocaleString('en-US')} local days make a year. `}
            {calendar.counted !== 'one turn around the star' && `People count ${calendar.counted} as one year. `}
            {calendar.basis}
          </p>
          {calendar.months.length > 0 && (
            <ol className="month-list">
              {calendar.months.map((x, i) => <li key={i}><strong>{x.name}</strong> <span className="life-dim">{x.meaning}, {x.days} days</span></li>)}
            </ol>
          )}
        </details>
      )}
    </div>
  );
};
