import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download } from 'lucide-react';
import { fleetNote, shipDesign, shipSVG, SHIP_H, SHIP_ROLES, SHIP_W, type ShipDesign } from '../render/shipDesign';
import type { Empire, GalaxyData } from '../types/galaxy';
import { BattleButton } from './BattleButton';
import { count } from './format';
import { Dialog } from './Dialog';
import { fileName, savePicture } from './PlanDialog';

const Ship: React.FC<{ design: ShipDesign }> = ({ design }) => {
  const art = useMemo(() => ({ __html: design.art }), [design.art]);
  return <svg viewBox={`0 0 ${SHIP_W} ${SHIP_H}`} role="img" aria-label={`${design.className} ${design.label.toLowerCase()}, from above`} dangerouslySetInnerHTML={art} />;
};

/** The ships a nation builds: a glimpse on its page, and the full designs on request. */
export const ShipsPanel: React.FC<{ galaxy: GalaxyData; empire: Empire }> = ({ galaxy, empire }) => {
  const [open, setOpen] = useState(false);
  const designs = useMemo(() => SHIP_ROLES.map((r) => shipDesign(galaxy, empire, r)), [galaxy, empire]);
  return (
    <div className="section-card">
      <div className="section-title">
        <span>Ships</span>
        <button className="btn btn-sm" onClick={() => setOpen(true)}>All designs</button>
      </div>
      <p className="life-dim">{fleetNote(galaxy, empire)}.</p>
      <div className="ship-row">{designs.slice(1, 4).map((d) => <figure key={d.role}><Ship design={d} /><figcaption>{d.label}</figcaption></figure>)}</div>
      {open && createPortal(
        <Dialog title={`Ships of ${empire.name}`} className="dialog-plan" onClose={() => setOpen(false)}>
          <div className="dialog-body ship-grid">
            {designs.map((d) => (
              <section key={d.role} className="section-card">
                <div className="section-title">
                  <span>{d.label}</span>
                  <button className="btn btn-sm btn-icon" aria-label={`Save the ${d.label.toLowerCase()} as an image`} onClick={() => savePicture(shipSVG(d), fileName(`${empire.name}-${d.label}`), () => {})}>
                    <Download size={12} />
                  </button>
                </div>
                <Ship design={d} />
                <strong>{d.className}</strong>
                <span className="life-dim">{d.job}</span>
                <span>{d.lengthM.toLocaleString('en-US')} m long, crew of {d.crew.toLocaleString('en-US')}</span>
                <span>{d.role === 'freighter' ? 'Unarmed' : `Carries ${d.armament.join(', ')}`}</span>
                <span className="life-dim">{d.inService ? `${count(d.inService, d.role === 'freighter' ? 'convoy' : 'ship')} in service` : 'None in service now'}</span>
                <BattleButton maps={(b) => b.shipMaps(galaxy, empire, d.role)} label={`Deck maps of the ${d.label.toLowerCase()}`}>Deck maps</BattleButton>
              </section>
            ))}
          </div>
        </Dialog>,
        document.body
      )}
    </div>
  );
};
