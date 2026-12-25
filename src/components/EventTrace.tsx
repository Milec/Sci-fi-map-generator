import React, { useState } from 'react';
import { rootOf, tracerOf } from '../sim/causes';
import type { GalaxyData, HistoryEvent } from '../types/galaxy';

/** Whether anything is on record about why an event happened or what came of it. */
export const isTraced = (galaxy: GalaxyData, event: HistoryEvent) => {
  const t = tracerOf(galaxy);
  return t.why(event).length > 0 || t.ledTo(event).length > 0;
};

const Step: React.FC<{ event: HistoryEvent; onOpen: (e: HistoryEvent) => void }> = ({ event, onOpen }) => (
  <button type="button" className="trace-event" title={event.description} onClick={() => onOpen(event)}>
    <span className="war-years">Yr {event.year}</span> {event.title}
  </button>
);

/** Why an event happened, back as far as the record goes, and what followed from it. */
export const EventTrace: React.FC<{ galaxy: GalaxyData; event: HistoryEvent }> = ({ galaxy, event }) => {
  const [at, setAt] = useState(event);
  const tracer = tracerOf(galaxy);
  const why = tracer.why(at);
  const line = rootOf(tracer, at);
  const after = tracer.ledTo(at);
  return (
    <div className="trace">
      {at !== event && (
        <div className="trace-now">
          <strong>Yr {at.year}: {at.title}.</strong> {at.description}{' '}
          <button type="button" className="link-button" onClick={() => setAt(event)}>Back to {event.title}</button>
        </div>
      )}
      {why.length > 0 && (
        <div>
          <h4>Why it happened</h4>
          <ul>
            {why.map((c) => (
              <li key={c.text}>{c.text}{c.event && <> <Step event={c.event} onOpen={setAt} /></>}</li>
            ))}
          </ul>
        </div>
      )}
      {line.length > 1 && (
        <div>
          <h4>How far back it goes</h4>
          <ol className="trace-line">
            {line.map(({ event: e }) => <li key={e.id}><Step event={e} onOpen={setAt} /></li>)}
          </ol>
        </div>
      )}
      {after.length > 0 && (
        <div>
          <h4>What it led to</h4>
          <ul>
            {after.slice(0, 6).map((e) => <li key={e.id}><Step event={e} onOpen={setAt} /></li>)}
            {after.length > 6 && <li className="life-dim">and {after.length - 6} more</li>}
          </ul>
        </div>
      )}
    </div>
  );
};
