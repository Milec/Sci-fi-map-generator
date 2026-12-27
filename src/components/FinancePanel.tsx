import React, { useMemo, useState } from 'react';
import { mapChart, newsDays, remotenessOf } from '../sim/distance';
import { classesOf, gapOn } from '../sim/finance';
import { GOOD_IDS, GOODS } from '../sim/goods';
import { describeEffects } from '../sim/technology';
import { count, formatPeople, percent } from './format';
import { ResourceLedger, Shipments } from './ResourceLedger';
import { Shares } from './Shares';
import { LineHistory } from './LineHistory';
import type { Empire, GalaxyData, Planet, StarSystem } from '../types/galaxy';

/** Trillions of credits, such as "840T" or "12.5Q" for quadrillions */
const money = (t: number) => (t >= 1000 ? `${(t / 1000).toFixed(1)}Q` : `${Math.round(t)}T`);
const day = (n: number) => (n < 1 ? 'under a day' : count(Math.round(n), 'day'));

const Wealth: React.FC<{ gap: number; prosperity: number }> = ({ gap, prosperity }) => {
  const { poor, middle, rich } = classesOf(gap, prosperity);
  return (
    <Shares title="Living standards" parts={[
      { label: 'Poor', color: '#e76624', share: poor }, { label: 'Middle', color: '#338ced', share: middle }, { label: 'Rich', color: '#d28e05', share: rich },
    ]} />
  );
};

const MEASURES = {
  output: { label: 'GDP', format: money },
  debt: { label: 'Public Debt', format: (n: number) => (n < 0 ? `${percent(-n)} surplus` : `${percent(n)} of GDP`) },
  food: { label: 'Food Price', format: (n: number) => String(Math.round(n)) },
};

/** A nation's money, what it trades in, and how far its capital can reach. */
export const FinancePanel: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number }> = ({ galaxy, empire, displayYear }) => {
  const [measure, setMeasure] = useState<keyof typeof MEASURES>('output');
  const far = useMemo(() => {
    const owned = galaxy.systems.filter((s) => s.empireId === empire.id);
    return owned.length > 1 && owned.some((s) => s.id === empire.capitalSystemId) ? remotenessOf(mapChart(galaxy), empire, owned) : null;
  }, [galaxy, empire]);
  const f = empire.finance;
  if (empire.status !== 'Active' || (!f && !empire.goods)) return null;

  const market = f?.marketId && galaxy.systems.flatMap((s) => s.planets).find((p) => p.id === f.marketId)?.name;
  const name = (id: string) => galaxy.empires.find((e) => e.id === id)?.name ?? 'another nation';
  const have = GOOD_IDS.filter((id) => empire.goods?.[id]);
  const lack = GOOD_IDS.filter((id) => !empire.goods?.[id]);
  const points = (f?.log ?? []).filter(([y]) => y <= displayYear).map(([year, gdp, debt, food]) => ({ year, value: { output: gdp, debt, food }[measure] }));
  const state = !f ? null : f.shutOutUntil ? 'Bankrupt' : f.slumpUntil ? 'Recession' : f.credit >= 0.5 ? 'Credit boom' : null;
  const facts: [string, string, string][] = f ? [
    ['GDP', money(f.gdp), 'Annual economic output in credits (T = trillion, Q = quadrillion)'],
    ['GDP per capita', `${(f.gdp / Math.max(0.1, empire.population?.total ?? 1)).toFixed(1)}k`, 'Annual GDP per capita, in thousands of credits'],
    ['Taxes', percent(f.tax), `Effective collection rate: ${percent(Math.min(1, f.revenue / Math.max(0.01, f.tax)))}; remainder lost to distance and corruption`],
    ['Spending', percent(f.spending), 'State spending as a share of GDP, excluding interest'],
    [f.debt < 0 ? 'Reserves' : 'Public debt', percent(Math.abs(f.debt)), `Share of annual GDP; interest rate ${(f.rate * 100).toFixed(1)}%/yr`],
    ['Inflation', `${(f.inflation * 100).toFixed(1)}%/yr`, 'Annual price inflation; states shut out of credit monetize deficits'],
    ['Inequality', percent(f.inequality), 'Income Gini coefficient (0% = equal, 100% = maximum concentration)'],
  ] : [];

  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>{f ? 'Finance & Trade' : 'Regional Goods'}</span>
        {displayYear < galaxy.currentYear ? <span className="chip">As of Year {galaxy.currentYear}</span> : state && <span className={`chip ${state === 'Credit boom' ? '' : 'chip-danger'}`}>{state}</span>}
      </div>
      {f && points.length >= 3 && (
        <div>
          <select className="input chart-pick" aria-label="Chart" value={measure} onChange={(e) => setMeasure(e.target.value as typeof measure)}>
            {Object.entries(MEASURES).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
          <LineHistory points={points} label={MEASURES[measure].label} format={MEASURES[measure].format} />
        </div>
      )}
      {f && (
        <dl className="pop-facts">
          {facts.map(([label, value, title]) => <div key={label} title={title}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      )}
      {f && <Wealth gap={f.inequality} prosperity={empire.population?.prosperity ?? 0.5} />}
      {empire.goods && (
        <div>
          <div className="life-dim">Regional goods</div>
          <ul className="goods-list">
            {have.map((id) => {
              const g = empire.goods![id]!;
              return (
                <li key={id} title={`${GOODS[id].about}. ${describeEffects(GOODS[id].effects)}${g.own ? '' : ' (imports provide 60% of this effect)'}`}>
                  <strong>{GOODS[id].name}</strong> <span className="life-dim">{g.own ? `from ${count(g.own, 'world')}` : `imported from ${name(g.from!)} at ${(g.price / 100).toFixed(1)}× base price`}</span>
                </li>
              );
            })}
          </ul>
          {lack.length > 0 && <div className="life-dim">No supply of {lack.map((id) => GOODS[id].name.toLowerCase()).join(', ')}</div>}
        </div>
      )}
      {market && <div className="life-note">Primary trade hub: <strong>{market}</strong>.{f!.currency ? ` Currency: ${f!.currency}.` : ''}</div>}
      {far && far.farId && far.far >= 1 && (
        <div className="life-note">
          Communication delay to farthest system (<strong>{galaxy.systems.find((s) => s.id === far.farId)?.name}</strong>): {day(far.far)}. Local autonomy: ~{percent(far.selfRule)}.
        </div>
      )}
    </div>
  );
};

/** What one world makes, uses, ships and pays, who can afford it, and how far away the government is. */
export const WorldEconomy: React.FC<{ galaxy: GalaxyData; system: StarSystem; planet: Planet }> = ({ galaxy, system, planet }) => {
  const owner = galaxy.empires.find((e) => e.id === planet.colonyEmpireId);
  const good = planet.deposit ? GOODS[planet.deposit] : null;
  const lived = !!owner && planet.populationBillions > 0;
  const days = useMemo(() => (owner && system.id !== owner.capitalSystemId ? newsDays(mapChart(galaxy), owner, system.id) : 0), [galaxy, owner, system.id]);
  const eco = planet.economy;
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Economy</span>
        <span className="chip" title="Population sustainable by local food production">Feeds {formatPeople(eco.foodSustainedPop)}</span>
      </div>
      <ResourceLedger capacity={eco.capacity} production={eco.production} consumption={eco.consumption} tradeNet={eco.tradeNet} prices={lived ? eco.prices : undefined} />
      {good && (
        <div className="life-note"><strong>{good.name}</strong> deposit. {good.about}. {owner || system.stations.some((st) => st.targetPlanetId === planet.id && st.empireId) ? '' : 'Unexploited.'}</div>
      )}
      {lived && owner.finance && <Wealth gap={gapOn(planet, owner)} prosperity={planet.society?.prosperity ?? 0.5} />}
      {lived && days >= 1 && <div className="life-note">Capital communication delay ({owner.name}): {day(days)}.</div>}
      <Shipments galaxy={galaxy} routes={galaxy.tradeRoutes.filter((r) => r.fromSystemId === system.id || r.toSystemId === system.id)} incoming={(r) => r.toSystemId === system.id} most={5} />
    </div>
  );
};
