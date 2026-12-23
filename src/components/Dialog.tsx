import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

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
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, []);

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
          <strong style={{ fontSize: 15 }}>{title}</strong>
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
