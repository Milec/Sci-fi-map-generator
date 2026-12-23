import React, { useMemo, useState } from 'react';
import type { NationPopulation, Society, WorkSector } from '../types/galaxy';

const AGES = [
  { key: 'children', label: 'Children', color: '#84b9f3' },
  { key: 'adults', label: 'Working age', color: '#338ced' },
  { key: 'elders', label: 'Elders', color: '#1757ac' },
] as const;

const JOBS: { key: WorkSector; label: string; color: string }[] = [
  { key: 'farming', label: 'Farming', color: '#338ced' },
  { key: 'extraction', label: 'Mining & power', color: '#e76624' },
  { key: 'industry', label: 'Industry', color: '#00a888' },
  { key: 'research', label: 'Research', color: '#d28e05' },
  { key: 'services', label: 'Services', color: '#e24d8b' },
  { key: 'military', label: 'Military', color: '#0aac23' },
];

const percent = (n: number) => (n > 0 && n < 0.01 ? '<1%' : `${Math.round(n * 100)}%`);
const people = (billions: number) =>
  billions >= 1000 ? `${(billions / 1000).toFixed(2)}T` : billions >= 10 ? `${Math.round(billions)}B` : `${billions.toFixed(1)}B`;

const Shares: React.FC<{ title: string; parts: { label: string; color: string; share: number }[] }> = ({ title, parts }) => (
  <div>
    <div className="life-dim">{title}</div>
    <div className="share-bar" aria-hidden="true">
      {parts.map((p) => (
        <span key={p.label} title={`${p.label}: ${percent(p.share)}`} style={{ flexGrow: p.share, background: p.color }} />
      ))}
    </div>
    <div className="life-chips">
      {parts.map((p) => (
        <span key={p.label} className="life-key">
          <span className="color-dot" style={{ background: p.color }} />
          {p.label} {percent(p.share)}
        </span>
      ))}
    </div>
  </div>
);

export interface PopulationPoint { year: number; total: number }

const W = 320;
const H = 54;

/** Population over time, read out by year on hover. */
const PopulationHistory: React.FC<{ points: PopulationPoint[] }> = ({ points }) => {
  const [at, setAt] = useState<number | null>(null);
  const first = points[0].year;
  const span = Math.max(1, points[points.length - 1].year - first);
  const peak = points.reduce((a, b) => (b.total > a.total ? b : a));
  const x = (p: PopulationPoint) => ((p.year - first) / span) * W;
  const y = (p: PopulationPoint) => H - 3 - (p.total / peak.total) * (H - 8);
  const shown = at === null ? null : points[Math.min(at, points.length - 1)];
  return (
    <div>
      <div className="life-dim">
        {shown ? `Year ${shown.year}: ${people(shown.total)}` : `Peak of ${people(peak.total)} in Year ${peak.year}`}
      </div>
      <svg
        className="pop-history"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Population from Year ${first} to Year ${first + span}, peaking at ${people(peak.total)} in Year ${peak.year}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const year = first + ((e.clientX - box.left) / box.width) * span;
          setAt(points.reduce((best, p, i) => (Math.abs(p.year - year) < Math.abs(points[best].year - year) ? i : best), 0));
        }}
        onPointerLeave={() => setAt(null)}
      >
        <line x1={0} x2={W} y1={H - 1} y2={H - 1} className="pop-axis" />
        <polyline points={points.map((p) => `${x(p).toFixed(1)},${y(p).toFixed(1)}`).join(' ')} className="pop-line" />
        {shown && <line x1={x(shown)} x2={x(shown)} y1={0} y2={H} className="pop-cursor" />}
      </svg>
      <div className="life-dim pop-range">
        <span>Yr {first}</span>
        <span>Yr {first + span}</span>
      </div>
    </div>
  );
};

interface PopulationPanelProps {
  society: Society | NationPopulation;
  total: number;
  history?: PopulationPoint[];
  compact?: boolean;
}

/** Age, work, living conditions, and the crews a population can raise. */
export const PopulationPanel: React.FC<PopulationPanelProps> = ({ society: s, total, history, compact }) => {
  const growth = useMemo(
    () => ((s.births - s.deaths + s.migration) / 25 / Math.max(0.1, total)) * 100,
    [s, total]
  );
  const nation = 'reserves' in s ? s : null;
  const facts: { label: string; value: string; title: string }[] = [
    {
      label: 'Growth',
      value: Math.abs(growth) < 0.005 ? 'Steady' : `${growth > 0 ? '+' : ''}${growth.toFixed(2)}% a year`,
      title: `Last 25 years: ${people(s.births)} born, ${people(s.deaths)} died, ${s.migration >= 0 ? '+' : '−'}${people(Math.abs(s.migration))} net migration`,
    },
    { label: 'Prosperity', value: percent(s.prosperity), title: 'Low prosperity causes unrest and drives people abroad' },
    { label: 'Education', value: percent(s.education), title: 'Raises output per worker, research, and crew quality' },
    { label: 'Unemployed', value: percent(s.unemployment), title: 'Share of adults without work. High unemployment causes unrest' },
  ];
  if (nation) {
    facts.push(
      { label: 'In service', value: people(nation.inService), title: `${percent(nation.mobilization)} of adults are called up. Every one is missing from the workforce` },
      { label: 'Reserves', value: percent(nation.reserves), title: 'Recruits not yet spent by war. Low reserves shrink the navy and weaken its crews' }
    );
    if (!compact) facts.push({ label: 'War dead', value: nation.warDead < 0.05 ? 'None' : people(nation.warDead), title: 'Citizens killed in battle since the founding' });
  }
  return (
    <>
      {history && history.length >= 3 && <PopulationHistory points={history} />}
      <dl className="pop-facts">
        {facts.map((f) => (
          <div key={f.label} title={f.title}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      <Shares title="Ages" parts={AGES.map((a) => ({ ...a, share: s[a.key] }))} />
      <Shares
        title="Work, as a share of adults"
        parts={[
          ...JOBS.map((j) => ({ ...j, share: s.jobs[j.key] })),
          { label: 'No work', color: '#64748b', share: s.unemployment },
        ].filter((j) => j.share > 0)}
      />
    </>
  );
};
