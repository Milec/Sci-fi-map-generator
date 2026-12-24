import React from 'react';

export interface Work {
  title: string;
  done: number;
  text: string;
}

export const ProgressCard: React.FC<{ work: Work; onCancel?: () => void }> = ({ work, onCancel }) => {
  const percent = Math.round(work.done * 100);
  return (
    <div className="progress-card">
      <strong role="status">{work.title}</strong>
      <div className="progress-track" role="progressbar" aria-label={work.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <div className="progress-foot">
        <span>{work.text}</span>
        {onCancel && <button className="btn btn-sm" autoFocus onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
};
