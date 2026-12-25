import { useEffect, useRef } from 'react';

const REACHABLE = 'button:not(:disabled), select, textarea, input:not([type=hidden]):not(:disabled), a[href], summary, [tabindex="0"]';

/**
 * Keyboard behavior shared by every window: Escape acts on the top one only, Tab stays inside it, and
 * focus returns to where it was once the window closes. Put the returned ref on the window itself.
 */
export function useModal(onEscape: () => void) {
  const box = useRef<HTMLDivElement>(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      const open = document.querySelectorAll('.modal-backdrop');
      // A window may close between two listeners of one key press, so the event itself records that it was used
      if (e.defaultPrevented || !box.current || !open[open.length - 1]?.contains(box.current)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        escape.current();
      } else if (e.key === 'Tab') {
        const stops = [...box.current.querySelectorAll<HTMLElement>(REACHABLE)].filter((el) => el.offsetParent !== null);
        const [first, last] = [stops[0], stops[stops.length - 1]];
        const at = document.activeElement;
        const leaving = !box.current.contains(at) || at === (e.shiftKey ? first : last) || (e.shiftKey && at === box.current);
        if (!first || !leaving) return;
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, []);

  return box;
}
