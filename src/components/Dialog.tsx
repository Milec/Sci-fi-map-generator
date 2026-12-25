import React from 'react';
import { X } from 'lucide-react';
import { useModal } from './useModal';

interface DialogProps {
  title: React.ReactNode;
  /** Controls shown beside the title */
  tools?: React.ReactNode;
  className?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Modal window that closes on Escape, on the close button, or on a click outside it. */
export const Dialog: React.FC<DialogProps> = ({ title, tools, className, onClose, children }) => {
  const box = useModal(onClose);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        className={`modal-window ${className ?? ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2 className="dialog-title">{title}</h2>
          <div className="dialog-tools">
            {tools}
            <button className="btn btn-icon" aria-label="Close" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
};
