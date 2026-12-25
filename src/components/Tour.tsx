import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** A short walk through the screen, shown once and whenever someone asks for it again. */

const SEEN = 'aether-tour-seen';

export const isFirstVisit = (): boolean => {
  try {
    return localStorage.getItem(SEEN) === null;
  } catch {
    // Without storage the tour would come back on every visit
    return false;
  }
};

interface Stop {
  title: string;
  text: string;
  /** What to point at: on a wide screen, and on a phone */
  at?: [wide: string, phone: string];
}

const STOPS: Stop[] = [
  { title: 'Welcome to Aether', text: 'This galaxy was generated from a gravity simulation and evolved over thousands of years of simulated history. Here is a quick overview of the interface.' },
  { title: 'Galaxy Map', text: 'Drag to pan and scroll or pinch to zoom. Select a star system to inspect it, then open its orbital view to explore planets, surface maps, and cities.', at: ['.map-column', '.map-column'] },
  { title: 'Map Modes', text: 'Color the map by nations, regions, species, wealth, danger, and other data layers.', at: ['.hud-top-left .hud-pill', '.hud-top-left .hud-pill'] },
  { title: 'Timeline', text: 'Scrub through past eras or simulate further into the future. Use “Change” to trigger an alternate-history event and compare outcomes.', at: ['.timeline-bar', '.timeline-bar'] },
  { title: 'Create & Edit', text: 'Configure galaxy shape, size, and simulation parameters here. Switch to the Edit tab to modify territory, systems, and hyperlanes directly.', at: ['.drawer-left', '.mobile-bottom-nav .mobile-nav-btn:nth-child(2)'] },
  { title: 'History & Reference', text: 'Story plays a guided recap of key events on the map. Nations and History hold detailed records, and the Codex cross-links everything.', at: ['.top-bar [data-tour="story"]', '.top-bar [data-tour="story"]'] },
  { title: 'Game Master Tools', text: 'Adventure hooks, d20 encounter tables, NPC profiles, and a party tracker generated from current galactic events.', at: ['.top-bar [data-tour="gm"]', '.mobile-bottom-nav .mobile-nav-btn:last-child'] },
  { title: 'Save & Export', text: 'Changes autosave locally in your browser. Open Maps to manage saved galaxies, share links, or export PNG, SVG, and JSON files. Click the ? icon (or Maps on mobile) to replay this tour.', at: ['.top-bar [data-tour="maps"]', '.mobile-bottom-nav .mobile-nav-btn:last-child'] },
];

type Box = { x: number; y: number; w: number; h: number };

export const Tour: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [step, setStep] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [place, setPlace] = useState<React.CSSProperties>({});
  const card = useRef<HTMLDivElement>(null);
  const stop = STOPS[step];
  const last = step === STOPS.length - 1;
  const end = useRef(() => {});
  end.current = () => {
    try {
      localStorage.setItem(SEEN, '1');
    } catch {
      // Nothing to remember it with
    }
    onClose();
  };

  useLayoutEffect(() => {
    const measure = () => {
      const phone = window.innerWidth <= 900;
      const r = stop.at && document.querySelector(stop.at[phone ? 1 : 0])?.getBoundingClientRect();
      const b = r && r.width > 0 ? { x: Math.max(4, r.x - 4), y: Math.max(4, r.y - 4), w: Math.min(window.innerWidth - 8, r.width + 8), h: Math.min(window.innerHeight - 8, r.height + 8) } : null;
      setBox(b);
      const c = card.current!.getBoundingClientRect();
      const [W, H] = [window.innerWidth, window.innerHeight];
      const fit = (x: number, y: number) => ({ left: Math.max(12, Math.min(W - c.width - 12, x)), top: Math.max(12, Math.min(H - c.height - 12, y)) });
      const middle = b ? b.x + b.w / 2 - c.width / 2 : 0;
      // Below, above, or beside what it describes; on top of it only when it fills the screen
      if (!b || (b.w > W * 0.45 && b.h > H * 0.5)) setPlace(fit(b ? middle : (W - c.width) / 2, (H - c.height) / 2));
      else if (b.y + b.h + c.height + 24 < H) setPlace(fit(middle, b.y + b.h + 12));
      else if (b.y - c.height - 24 > 0) setPlace(fit(middle, b.y - c.height - 12));
      else setPlace(fit(b.x + b.w + 14, H / 2 - c.height / 2));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [stop]);

  useEffect(() => {
    card.current?.querySelector<HTMLButtonElement>('.btn-primary')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        end.current();
      }
      if (e.key === 'ArrowRight') setStep((s) => Math.min(STOPS.length - 1, s + 1));
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    // The class also keeps the app's own keyboard shortcuts quiet while the tour is open
    <div className="tour modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {box ? <div className="tour-hole" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} /> : <div className="tour-dim" />}
      <div ref={card} className="tour-card" style={place}>
        <span className="life-dim">{step + 1} of {STOPS.length}</span>
        <strong id="tour-title">{stop.title}</strong>
        <p aria-live="polite">{stop.text}</p>
        <div className="tour-tools">
          {!last && <button className="btn btn-sm" onClick={() => end.current()}>Skip</button>}
          <span style={{ flex: 1 }} />
          {step > 0 && <button className="btn btn-sm" onClick={() => setStep(step - 1)}>Back</button>}
          <button className="btn btn-sm btn-primary" onClick={() => (last ? end.current() : setStep(step + 1))}>{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
};
