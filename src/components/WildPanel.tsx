import React from 'react';
import { BattleButton } from './BattleButton';
import { Compass } from 'lucide-react';
import { WILD_KINDS, wildSystems } from '../sim/wilds';
import type { GalaxyData, WildRegion } from '../types/galaxy';
import type { Edit } from './EditorPanels';
import { BandNote } from './Companies';
import { count, pressable } from './format';

const change = (g: GalaxyData, id: string, update: (w: WildRegion) => WildRegion): GalaxyData => ({
  ...g, wilds: g.wilds?.map((w) => (w.id === id ? update(w) : w)),
});

/** What keeps settlers away from the selected star. */
export const WildCard: React.FC<{ galaxy: GalaxyData; systemId: string; edit: Edit; onSelect: (id: string) => void }> = ({ galaxy, systemId, edit, onSelect }) => {
  const at = React.useMemo(() => wildSystems(galaxy), [galaxy]);
  const w = at.get(systemId);
  if (!w) return null;
  const kind = WILD_KINDS[w.kind];
  const size = [...at.values()].filter((x) => x === w).length;
  const lair = galaxy.systems.find((s) => s.id === w.lairSystemId);
  const here = galaxy.systems.find((s) => s.id === systemId);
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Wild Space</span>
        <span className="chip" style={{ color: kind.color }}>{kind.label}</span>
      </div>
      {galaxy.playerCopy ? <strong>{w.name}</strong> : (
        <input
          className="input"
          aria-label="Wild region name"
          value={w.name}
          onChange={(e) => {
            const name = e.target.value;
            edit('Rename wild region', (g) => change(g, w.id, (x) => ({ ...x, name })), `wild-name-${w.id}`);
          }}
        />
      )}
      <p>{kind.about}</p>
      <BandNote galaxy={galaxy} region={w} />
      <table className="mini-table">
        <tbody>
          <tr><td>{w.kind === 'Dead Zone' || w.kind === 'Nebula' ? 'Cause' : 'Home to'}</td><td>{w.dweller}</td></tr>
          <tr><td>Size</td><td>{count(size, 'system')}</td></tr>
          <tr><td>Since</td><td>{w.sinceYear > 0 ? `Year ${w.sinceYear}` : 'Pre-FTL'}</td></tr>
          <tr><td>To settle</td><td>{kind.barrier} (approx. Tech {Math.round(w.difficulty)})</td></tr>
          <tr><td>Reward</td><td>{kind.reward}</td></tr>
          {w.lostExpeditions > 0 && <tr><td>Expeditions lost</td><td>{w.lostExpeditions}</td></tr>}
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <BattleButton maps={(b) => b.wildMaps(galaxy, w, here)}>Battle maps</BattleButton>
          {lair && lair.id !== systemId && at.get(lair.id) === w && (
            <button className="btn btn-sm" onClick={() => onSelect(lair.id)}>Jump to center ({lair.name})</button>
          )}
          {!galaxy.playerCopy && (
            <button
              className="btn btn-sm"
              title="Nations can settle this region during future simulation steps"
              onClick={() => edit('Open wild region', (g) => change(g, w.id, (x) => ({
                ...x,
                endYear: g.currentYear,
                until: { ...Object.fromEntries(x.systemIds.map((id) => [id, g.currentYear])), ...x.until },
              })))}
            >
              Open to settlers
            </button>
          )}
      </div>
    </div>
  );
};

/** Every region that is still wild, largest first. */
export const WildList: React.FC<{ galaxy: GalaxyData; onSelect: (id: string) => void }> = ({ galaxy, onSelect }) => {
  const land = React.useMemo(() => {
    const byRegion = new Map<WildRegion, string[]>();
    for (const [id, w] of wildSystems(galaxy)) byRegion.set(w, [...(byRegion.get(w) ?? []), id]);
    return [...byRegion].sort((a, b) => b[1].length - a[1].length);
  }, [galaxy]);
  if (land.length === 0) return null;
  const total = land.reduce((n, [, ids]) => n + ids.length, 0);
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Wild Space ({land.length})</span>
        <Compass size={13} color="#4fcf9f" />
      </div>
      <p className="life-dim">{count(total, 'system')}, {Math.round((total / galaxy.systems.length) * 100)}% of the galaxy</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {land.map(([w, ids]) => (
          <div {...pressable} key={w.id} className="event-row" style={{ alignItems: 'center' }} onClick={() => onSelect(ids.includes(w.lairSystemId) ? w.lairSystemId : ids[0])}>
            <span className="color-dot" style={{ background: WILD_KINDS[w.kind].color, width: 11, height: 11, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, color: '#fff' }}>{w.name}</div>
              <div className="life-dim">{WILD_KINDS[w.kind].label} · {count(ids.length, 'system')}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
