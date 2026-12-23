import React from 'react';
import { FONTS, MAP_STYLES, resolveStyle } from '../render/mapStyle';
import type { MapStyleId, MapStyleSettings } from '../types/galaxy';

interface StylePanelProps {
  settings?: MapStyleSettings;
  onChange: (next: MapStyleSettings) => void;
}

export const StylePanel: React.FC<StylePanelProps> = ({ settings, onChange }) => {
  const preset = settings?.preset ?? 'deep-space';
  const look = resolveStyle(settings);
  const set = (custom: MapStyleSettings['custom']) => onChange({ preset, custom: { ...settings?.custom, ...custom } });

  const color = (label: string, value: string, apply: (c: string) => MapStyleSettings['custom']) => (
    <label className="style-row">
      <span>{label}</span>
      <input type="color" value={value} onChange={(e) => set(apply(e.target.value))} />
    </label>
  );
  const slider = (label: string, value: number, max: number, apply: (n: number) => MapStyleSettings['custom']) => (
    <label className="style-row">
      <span>{label}</span>
      <input
        type="range"
        className="range-slider"
        min={label === 'Territory fill' ? 0 : 0.5}
        max={max}
        step={0.05}
        value={value}
        onChange={(e) => set(apply(Number(e.target.value)))}
      />
    </label>
  );

  return (
    <div className="section-card">
      <div className="section-title">
        <span>Map Style</span>
        {settings?.custom && (
          <button className="btn btn-sm" onClick={() => onChange({ preset })}>
            Reset
          </button>
        )}
      </div>
      <div className="style-presets">
        {(Object.keys(MAP_STYLES) as MapStyleId[]).map((id) => {
          const s = MAP_STYLES[id].style;
          return (
            <button
              key={id}
              className={preset === id ? 'is-on' : ''}
              aria-pressed={preset === id}
              style={{ background: s.background, color: s.labelColor, fontFamily: s.font }}
              onClick={() => onChange({ preset: id })}
            >
              {MAP_STYLES[id].label}
            </button>
          );
        })}
      </div>
      <details>
        <summary>Customize</summary>
        <div className="style-custom">
          <label className="style-row">
            <span>Font</span>
            <select className="select" aria-label="Map font" value={look.font} onChange={(e) => set({ font: e.target.value })}>
              {FONTS.map((f) => (
                <option key={f.label} value={f.stack}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          {slider('Label size', look.labelScale, 1.8, (n) => ({ labelScale: n }))}
          {color('Label color', look.labelColor, (c) => ({ labelColor: c }))}
          {color('Label outline', look.labelHalo, (c) => ({ labelHalo: c }))}
          {color('Background', look.background, (c) => ({ background: c, backgroundEdge: c }))}
          {color('Lanes and lines', look.ink, (c) => ({ ink: c }))}
          {slider('Border width', look.border, 3, (n) => ({ border: n }))}
          {slider('Territory fill', look.fill, 4, (n) => ({ fill: n }))}
          <label className="toggle-row">
            <span>Nation symbols</span>
            <input type="checkbox" checked={look.emblems} onChange={(e) => set({ emblems: e.target.checked })} />
          </label>
        </div>
      </details>
    </div>
  );
};
