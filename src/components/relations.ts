import type { CSSProperties } from 'react';
import type { DiplomaticStance, FiscalHealth, RelationFactors } from '../types/galaxy';

/** How opinions, stances and supplies are colored wherever they appear. */

export const formatSigned = (n: number): string => `${Math.round(n) > 0 ? '+' : ''}${Math.round(n)}`;

export const opinionColor = (score: number): string =>
  score >= 45 ? '#4ade80' : score >= 15 ? '#86efac' : score <= -45 ? '#f87171' : score <= -15 ? '#fbbf24' : '#cbd5e1';

const GREEN = { borderColor: '#34d399', color: '#6ee7b7', background: 'rgba(52, 211, 153, 0.14)' };
const BLUE = { borderColor: '#38bdf8', color: '#7dd3fc', background: 'rgba(56, 189, 248, 0.14)' };
const AMBER = { borderColor: '#fbbf24', color: '#fde68a', background: 'rgba(251, 191, 36, 0.13)' };
const RED = { borderColor: '#f87171', color: '#fca5a5', background: 'rgba(248, 113, 113, 0.15)' };
const PURPLE = { borderColor: '#c084fc', color: '#e9d5ff', background: 'rgba(192, 132, 252, 0.14)' };

export const STANCE_STYLE: Record<DiplomaticStance, CSSProperties | undefined> = {
  'Federation Ally': BLUE,
  Overlord: PURPLE,
  Vassal: PURPLE,
  Allied: GREEN,
  Friendly: GREEN,
  Cordial: { borderColor: '#60a5fa', color: '#bfdbfe' },
  Neutral: undefined,
  Tense: AMBER,
  Rival: RED,
  Hostile: RED,
};

export const SUPPLY_STYLE: Record<FiscalHealth, CSSProperties> = { Surplus: GREEN, Balanced: BLUE, Strained: AMBER, Deficit: RED };

/** What each opinion is made of, without the parts that hardly matter. */
export const opinionParts = (f: RelationFactors): { label: string; value: number }[] =>
  [
    { label: 'Border', value: f.borderTension },
    { label: 'Ideology', value: f.ideology },
    { label: 'Fear', value: f.expansionThreat },
    { label: 'Trade', value: f.trade },
    { label: 'Trust', value: f.trust },
    { label: 'War', value: f.warGrievances },
    { label: 'Union', value: f.unionBond },
    { label: 'Culture', value: f.culture ?? 0 },
    { label: 'Diplomacy', value: f.dealings ?? 0 },
  ].filter((e) => Math.abs(Math.round(e.value)) >= 1);
