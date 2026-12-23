import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookText, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { Story, StoryBeat } from '../sim/story';

interface StoryPlayerProps {
  story: Story;
  /** Moves the map to a scene */
  onBeat: (beat: StoryBeat) => void;
  onReadMore: (beat: StoryBeat) => void;
  onClose: () => void;
  /** Stops the clock while something covers the map */
  held: boolean;
}

/** Long enough to fly there and read the text at an easy pace. */
const readingTime = (b: StoryBeat) => 3200 + (b.title.length + b.text.length + (b.aftermath?.length ?? 0)) * 48;

/** Tells a story scene by scene in a caption over the map. */
export const StoryPlayer: React.FC<StoryPlayerProps> = ({ story, onBeat, onReadMore, onClose, held }) => {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const beat = story.beats[Math.min(index, story.beats.length - 1)];
  const last = index >= story.beats.length - 1;
  const show = useRef(onBeat);
  show.current = onBeat;

  useEffect(() => {
    setIndex(0);
    setPlaying(true);
  }, [story]);

  useEffect(() => show.current(beat), [beat]);

  useEffect(() => {
    if (!playing || held) return;
    if (last) return setPlaying(false);
    const timer = window.setTimeout(() => setIndex((i) => i + 1), readingTime(beat));
    return () => window.clearTimeout(timer);
  }, [playing, held, last, beat]);

  /** Choosing a scene by hand stops the clock, so it does not run off again */
  const go = useCallback((to: number) => {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(story.beats.length - 1, to)));
  }, [story]);

  const press = () => {
    if (last && !playing) setIndex(0);
    setPlaying((p) => !p);
  };
  const keys = useRef({ go, press, index, held });
  keys.current = { go, press, index, held };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      if (k.held || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select'))) return;
      if (e.key === 'ArrowRight') k.go(k.index + 1);
      else if (e.key === 'ArrowLeft') k.go(k.index - 1);
      else if (e.key === ' ' && !(e.target instanceof HTMLElement && e.target.closest('button, [role=button]'))) k.press();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <section className="story-card" aria-label={story.title}>
      <div className="story-head">
        <span>{beat.chapter}</span>
        <button className="btn btn-icon btn-sm" aria-label="Close the story" onClick={onClose}><X size={14} /></button>
      </div>
      <div className="story-scene" key={beat.id} aria-live="polite">
        <h2><span>Year {beat.year}</span> {beat.title}</h2>
        <p>{beat.text}</p>
        {beat.aftermath && <p className="story-after">{beat.aftermath}</p>}
      </div>
      <div className="story-controls">
        <button className="btn btn-icon btn-sm" aria-label="Previous scene" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={15} /></button>
        <button className="btn btn-primary btn-icon btn-sm" aria-label={playing ? 'Pause' : last ? 'Play again' : 'Play'} onClick={press}>
          {playing ? <Pause size={14} /> : last ? <RotateCcw size={14} /> : <Play size={14} />}
        </button>
        <button className="btn btn-icon btn-sm" aria-label="Next scene" disabled={last} onClick={() => go(index + 1)}><ChevronRight size={15} /></button>
        <input
          type="range" className="range-slider" aria-label="Scene" aria-valuetext={`${index + 1} of ${story.beats.length}, ${beat.title}`}
          min={0} max={story.beats.length - 1} value={index} onChange={(e) => go(Number(e.target.value))}
        />
        <span className="story-count">{index + 1} / {story.beats.length}</span>
        <button className="btn btn-sm" onClick={() => { setPlaying(false); onReadMore(beat); }}><BookText size={13} /> Codex</button>
      </div>
    </section>
  );
};
