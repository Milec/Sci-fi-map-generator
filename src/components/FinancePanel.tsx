import React, { useMemo, useState } from 'react';
import { mapChart, newsDays, remotenessOf } from '../sim/distance';
import { classesOf, gapOn } from '../sim/finance';
import { GOOD_IDS, GOODS } from '../sim/goods';
import { describeEffects } from '../sim/technology';
import { count } from './format';
import { percent, Shares } from './Shares';
import { LineHistory } from './LineHistory';
import type { Empire, GalaxyData, Planet, ResourceBundle, ResourceType, StarSystem } from '../types/galaxy';

const LABEL: Record<ResourceType, string> = { food: 'Food', ore: 'Ore', energy: 'Energy', alloys: 'Alloys', munitions: 'Munitions', consumerGoods: 'Consumer goods' };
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

/** What goods cost, against a normal price of 100. */
const Prices: React.FC<{ prices: ResourceBundle }> = ({ prices }) => (
  <div>
    <div className="life-dim">Prices (100 is normal)</div>
    <dl className="price-list">
      {(Object.keys(LABEL) as ResourceType[]).map((r) => (
        <div key={r}>
          <dt>{LABEL[r]}</dt>
          <dd>{prices[r]}{prices[r] >= 160 ? <span className="price-dear"> scarce</span> : prices[r] <= 75 ? <span className="life-dim"> cheap</span> : null}</dd>
        </div>
      ))}
    </dl>
  </div>
);

const MEASURES = {
  output: { label: 'Yearly output', format: money },
  debt: { label: 'State debt', format: (n: number) => (n < 0 ? `${percent(-n)} saved` : `${percent(n)} of output`) },
  food: { label: 'Price of food', format: (n: number) => String(Math.round(n)) },
};

/** A nation's money, what it trades in, and how far its capital can reach. */
export const FinancePanel: React.FC<{ galaxy: GalaxyData; empire: Empire; displayYear: number; compact?: boolean }> = ({ galaxy, empire, displayYear, compact }) => {
  const [measure, setMeasure] = useState<keyof typeof MEASURES>('output');
  const far = useMemo(() => {
    const owned = galaxy.systems.filter((s) => s.empireId === empire.id);
    return owned.length > 1 && owned.some((s) => s.id === empire.capitalSystemId) ? remotenessOf(mapChart(galaxy), empire, owned) : null;
  }, [galaxy, empire]);
  const f = empire.finance;
  const prices = empire.economy?.prices;
  if (empire.status !== 'Active' || (!f && !empire.goods)) return null;

  const market = f?.marketId && galaxy.systems.flatMap((s) => s.planets).find((p) => p.id === f.marketId)?.name;
  const name = (id: string) => galaxy.empires.find((e) => e.id === id)?.name ?? 'another nation';
  const have = GOOD_IDS.filter((id) => empire.goods?.[id]);
  const lack = GOOD_IDS.filter((id) => !empire.goods?.[id]);
  const points = (f?.log ?? []).filter(([y]) => y <= displayYear).map(([year, gdp, debt, food]) => ({ year, value: { output: gdp, debt, food }[measure] }));
  const state = !f ? null : f.shutOutUntil ? 'Bankrupt' : f.slumpUntil ? 'In a slump' : f.credit >= 0.5 ? 'Credit boom' : null;
  const facts: [string, string, string][] = f ? [
    ['Yearly output', money(f.gdp), 'Value of everything its people make and do in a year, in credits. T is a trillion and Q a quadrillion'],
    ['Per person', `${(f.gdp / Math.max(0.1, empire.population?.total ?? 1)).toFixed(1)}k`, 'Yearly output per person, in thousands of credits'],
    ['Taxes', percent(f.tax), `Of which ${percent(Math.min(1, f.revenue / Math.max(0.01, f.tax)))} reaches the capital. Distant provinces and corrupt officials keep the rest`],
    ['Spending', percent(f.spending), 'State spending as a share of yearly output, without interest'],
    [f.debt < 0 ? 'Savings' : 'State debt', percent(Math.abs(f.debt)), `Share of a year's output. Lenders ask ${(f.rate * 100).toFixed(1)}% a year`],
    ['Inflation', `${(f.inflation * 100).toFixed(1)}%/yr`, 'How fast prices rise. States that cannot borrow print money instead'],
    ['Inequality', percent(f.inequality), 'Gini coefficient of income: 0% if everyone earned the same, 100% if one person earned everything'],
  ] : [];

  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>{f ? 'Money & Trade' : 'Supply'}</span>
        {displayYear < galaxy.currentYear ? <span className="chip">As of Year {galaxy.currentYear}</span> : state && <span className={`chip ${state === 'Credit boom' ? '' : 'chip-danger'}`}>{state}</span>}
      </div>
      {f && points.length >= 3 && !compact && (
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
      {prices && <Prices prices={prices} />}
      {empire.goods && (
        <div>
          <div className="life-dim">Regional goods</div>
          <ul className="goods-list">
            {have.map((id) => {
              const g = empire.goods![id]!;
              return (
                <li key={id} title={`${GOODS[id].about}. ${describeEffects(GOODS[id].effects)}${g.own ? '' : ' (imports give 60% of this)'}`}>
                  <strong>{GOODS[id].name}</strong> <span className="life-dim">{g.own ? `from ${count(g.own, 'world')}` : `bought from ${name(g.from!)} at ${(g.price / 100).toFixed(1)} times the usual price`}</span>
                </li>
              );
            })}
          </ul>
          {lack.length > 0 && <div className="life-dim">No supply of {lack.map((id) => GOODS[id].name.toLowerCase()).join(', ')}</div>}
        </div>
      )}
      {market && <div className="life-note">Most of its freight passes through <strong>{market}</strong>. {f!.currency ? `Accounts are kept in the ${f!.currency}.` : ''}</div>}
      {far && far.farId && far.far >= 1 && (
        <div className="life-note">
          News from its farthest system, <strong>{galaxy.systems.find((s) => s.id === far.farId)?.name}</strong>, takes {day(far.far)} to reach the capital. Local officials make about {percent(far.selfRule)} of decisions without waiting for it.
        </div>
      )}
    </div>
  );
};

/** What life costs on one world, who can afford it, and how far away the government is. */
export const WorldMarket: React.FC<{ galaxy: GalaxyData; system: StarSystem; planet: Planet }> = ({ galaxy, system, planet }) => {
  const owner = galaxy.empires.find((e) => e.id === planet.colonyEmpireId);
  const good = planet.deposit ? GOODS[planet.deposit] : null;
  const lived = !!owner && planet.populationBillions > 0;
  const days = useMemo(() => (owner && system.id !== owner.capitalSystemId ? newsDays(mapChart(galaxy), owner, system.id) : 0), [galaxy, owner, system.id]);
  if (!good && !(lived && planet.economy.prices)) return null;
  return (
    <div className="section-card" style={{ gap: 8 }}>
      <div className="section-title"><span>Trade & Cost of Living</span></div>
      {good && (
        <div className="life-note"><strong>{good.name}</strong> found here. {good.about}. {owner || system.stations.some((st) => st.targetPlanetId === planet.id && st.empireId) ? '' : 'Nobody extracts it yet.'}</div>
      )}
      {lived && planet.economy.prices && <Prices prices={planet.economy.prices} />}
      {lived && owner.finance && <Wealth gap={gapOn(planet, owner)} prosperity={planet.society?.prosperity ?? 0.5} />}
      {lived && days >= 1 && <div className="life-note">Orders from the capital of {owner.name} take {day(days)} to arrive.</div>}
    </div>
  );
};
