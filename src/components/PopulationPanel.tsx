import React, { useMemo } from 'react';
import { formatPeople, percent } from './format';
import { LineHistory, type HistoryPoint } from './LineHistory';
import { Shares } from './Shares';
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

export type PopulationPoint = HistoryPoint;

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
      value: Math.abs(growth) < 0.005 ? 'Steady' : `${growth > 0 ? '+' : ''}${growth.toFixed(2)}%/yr`,
      title: `Last 25 years: ${formatPeople(s.births)} born, ${formatPeople(s.deaths)} died, ${s.migration >= 0 ? '+' : '−'}${formatPeople(Math.abs(s.migration))} net migration`,
    },
    { label: 'Prosperity', value: percent(s.prosperity), title: 'Low prosperity increases unrest and drives emigration' },
    { label: 'Education', value: percent(s.education), title: 'Improves worker output, research speed, and fleet crew quality' },
    { label: 'Unemployed', value: percent(s.unemployment), title: 'Share of working-age adults without jobs. High unemployment increases unrest' },
  ];
  if (nation) {
    facts.push(
      { label: 'In service', value: formatPeople(nation.inService), title: `${percent(nation.mobilization)} of working-age adults are mobilized, reducing the civilian workforce` },
      { label: 'Reserves', value: percent(nation.reserves), title: 'Available manpower pool. Low reserves shrink fleet capacity and weaken crews' }
    );
    if (!compact) facts.push({ label: 'War dead', value: nation.warDead < 0.05 ? 'None' : formatPeople(nation.warDead), title: 'Total military casualties since founding' });
  }
  return (
    <>
      {history && history.length >= 3 && <LineHistory points={history} label="Population" format={formatPeople} />}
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
        title="Workforce (% of working-age adults)"
        parts={[
          ...JOBS.map((j) => ({ ...j, share: s.jobs[j.key] })),
          { label: 'Unemployed', color: '#64748b', share: s.unemployment },
        ].filter((j) => j.share > 0)}
      />
    </>
  );
};
