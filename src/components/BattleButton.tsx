import React, { Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { Swords } from 'lucide-react';
import type { Group } from '../battle/subjects';

type Subjects = typeof import('../battle/subjects');
interface Asked { maps: (subjects: Subjects) => Group[]; start?: string }

/** The generator is large and only some people need it, so it is fetched with the first map. */
const Window = React.lazy(async () => {
  const [subjects, { BattleDialog }] = await Promise.all([import('../battle/subjects'), import('./BattleDialog')]);
  const Opened: React.FC<Asked & { onClose: () => void }> = ({ maps, start, onClose }) => {
    const [groups] = useState(() => maps(subjects).filter((g) => g.maps.length));
    return groups.length ? <BattleDialog groups={groups} start={start} onClose={onClose} /> : null;
  };
  return { default: Opened };
});

export const BattleWindow: React.FC<Asked & { onClose: () => void }> = (props) => createPortal(<Suspense fallback={null}><Window {...props} /></Suspense>, document.body);

interface BattleButtonProps extends Asked {
  children?: React.ReactNode;
  className?: string;
  label?: string;
}

/** Opens the battle maps of whatever it stands beside. */
export const BattleButton: React.FC<BattleButtonProps> = ({ maps, start, children = 'Battle map', className = 'btn btn-sm', label }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} aria-label={label} onClick={() => setOpen(true)}><Swords size={12} /> {children}</button>
      {open && <BattleWindow maps={maps} start={start} onClose={() => setOpen(false)} />}
    </>
  );
};
