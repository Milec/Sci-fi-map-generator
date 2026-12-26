import React from 'react';
import { noteText, type NameNote as Note } from '../sim/etymology';

/** The language a name comes from and what it means, when the name has a known meaning. */
export const NameNote: React.FC<{ note?: Note; label?: string }> = ({ note, label }) =>
  note ? <span className="name-note">{label && `${label}: `}{noteText(note)}</span> : null;
