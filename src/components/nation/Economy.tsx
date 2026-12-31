import React from 'react';
import { ALL_RESOURCES } from '../../sim/economy';
import type { Empire, GalaxyData } from '../../types/galaxy';
import { SUPPLY_STYLE } from '../relations';
import { Costs, ResourceLedger, Shipments } from '../ResourceLedger';

/** What a nation makes, uses and ships, and what running the state costs. */
export const SuppliesCard: React.FC<{ galaxy: GalaxyData; empire: Empire; onGoTo: (systemId: string) => void }> = ({ galaxy, empire, onGoTo }) => {
  const eco = empire.economy;
  if (!eco) return null;
  const upkeep = eco.upkeep
    ? ([['Fleets', eco.upkeep.fleets], ...(eco.upkeep.armies ? [['Armies', eco.upkeep.armies] as const] : []), ['Convoys', eco.upkeep.trade], ['Stations', eco.upkeep.stations], ['Administration', eco.upkeep.administration], ['Tribute', eco.upkeep.tribute]] as const)
        .filter(([, b]) => ALL_RESOURCES.some((r) => Math.abs(b[r]) >= 0.05))
    : [];
  return (
    <div className="section-card" style={{ gap: 9 }}>
      <div className="section-title">
        <span>Resources</span>
        {eco.fiscalHealth && <span className="chip" style={SUPPLY_STYLE[eco.fiscalHealth]} title="Whether resource output covers state upkeep">{eco.fiscalHealth}</span>}
      </div>
      <ResourceLedger production={eco.production} consumption={eco.consumption} tradeNet={eco.tradeNet} net={eco.net} prices={eco.prices} />
      {upkeep.length > 0 && (
        <div>
          <div className="life-dim">State Upkeep</div>
          <dl className="upkeep">
            {upkeep.map(([label, b]) => <div key={label}><dt>{label}</dt><dd><Costs bundle={b} /></dd></div>)}
          </dl>
        </div>
      )}
      <Shipments
        galaxy={galaxy}
        routes={galaxy.tradeRoutes.filter((r) => r.fromEmpireId === empire.id || r.toEmpireId === empire.id)}
        incoming={(r) => r.fromEmpireId !== empire.id}
        most={5}
        onGoTo={onGoTo}
      />
    </div>
  );
};
