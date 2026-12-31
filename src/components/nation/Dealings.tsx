import React from 'react';
import { claimsOn, dealingsWith, disputeText, hostageText, inForce, PACTS, pactText, PLOTS, plotsOf, plotText } from '../../sim/diplomacy';
import { BattleButton } from '../BattleButton';
import type { Empire, GalaxyData, StarSystem } from '../../types/galaxy';

/** What two nations have between them at the moment, as chips. */
export const PactChips: React.FC<{ galaxy: GalaxyData; a: string; b: string }> = ({ galaxy, a, b }) => {
  const d = dealingsWith(galaxy, a).find((x) => x.sides.includes(b));
  if (!d) return null;
  const open = d.embassy && d.embassy.until === undefined, pacts = d.pacts.filter(inForce), disputed = d.disputes.some((x) => x.until === undefined);
  if (!d.embassy && !pacts.length && !disputed) return null;
  return (
    <div className="life-chips" style={{ marginTop: 0 }}>
      {d.embassy && <span className="chip" title={open ? `Embassies open since Year ${d.embassy.since}` : `Embassies closed in Year ${d.embassy.until}`}>{open ? 'Embassy' : 'Embassy closed'}</span>}
      {pacts.map((p) => <span key={p.kind + p.since} className={`chip ${p.kind === 'secret' && p.exposed === undefined ? 'gm-only' : ''}`} title={pactText(galaxy, p)}>{PACTS[p.kind].label}</span>)}
      {disputed && <span className="chip chip-danger">Disputed border</span>}
    </div>
  );
};

const Line: React.FC<{ title: string; children: React.ReactNode; dim?: React.ReactNode; maps?: React.ComponentProps<typeof BattleButton>['maps'] }> = ({ title, children, dim, maps }) => (
  <div className="event-row" style={{ display: 'block' }}>
    <strong>{title}</strong> <span className="life-dim">{children}</span>
    {dim && <div className="life-dim">{dim}</div>}
    {maps && <div className="row-tools"><BattleButton maps={maps} label={`Battle maps: ${title}`}>Map</BattleButton></div>}
  </div>
);

/** Quarrels over single stars and people held as surety, open ones first. */
export const QuarrelsCard: React.FC<{ galaxy: GalaxyData; empire: Empire }> = ({ galaxy, empire }) => {
  const all = dealingsWith(galaxy, empire.id);
  const disputes = all.flatMap((d) => d.disputes).sort((a, b) => Number(a.until !== undefined) - Number(b.until !== undefined) || b.since - a.since).slice(0, 8);
  const hostages = all.flatMap((d) => d.hostages).sort((a, b) => Number(a.until !== undefined) - Number(b.until !== undefined) || b.since - a.since).slice(0, 6);
  if (!disputes.length && !hostages.length) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Disputes & Hostages</span></div>
      {disputes.map((x) => <Line key={x.systemId + x.since} title={galaxy.systems.find((s) => s.id === x.systemId)?.name ?? 'A distant star'} dim={disputeText(galaxy, x).end} maps={x.until === undefined ? (b) => [{ title: 'Disputed border', maps: b.disputeMaps(galaxy, x) }] : undefined}>{disputeText(galaxy, x).what}</Line>)}
      {hostages.map((h) => <Line key={h.name + h.since} title={h.name} maps={h.until === undefined ? (b) => { const m = b.hostageMap(galaxy, h); return m ? [{ title: h.name, maps: [m] }] : []; } : undefined}>{hostageText(galaxy, h)}</Line>)}
    </div>
  );
};

/** Secret operations by and against a nation. Those still unknown appear only to the game master. */
export const IntelligenceCard: React.FC<{ galaxy: GalaxyData; empire: Empire }> = ({ galaxy, empire }) => {
  const plots = plotsOf(galaxy, empire.id).slice(0, 12);
  if (!plots.length) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Secret Operations</span></div>
      {plots.map((p) => (
        <div key={p.id} className={p.exposed === undefined ? 'gm-only' : undefined}>
          <Line title={`${PLOTS[p.kind]}, Year ${p.year}`} dim={p.exposed === undefined ? 'GM only: nobody has proved who was behind it.' : `Made public in Year ${p.exposed}.`} maps={(b) => [{ title: PLOTS[p.kind], maps: b.plotMaps(galaxy, p) }]}>{plotText(galaxy, p)}</Line>
        </div>
      ))}
    </div>
  );
};

/** Who else calls a star their own. */
export const ClaimNote: React.FC<{ galaxy: GalaxyData; system: StarSystem }> = ({ galaxy, system }) => {
  const claims = claimsOn(galaxy, system.id);
  if (!claims.length) return null;
  return (
    <div className="section-card" style={{ gap: 7 }}>
      <div className="section-title"><span>Disputed System</span></div>
      {claims.map((x) => <div key={x.since}>{disputeText(galaxy, x).what}</div>)}
    </div>
  );
};
