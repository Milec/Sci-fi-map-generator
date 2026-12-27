import React from 'react';
import { ALL_RESOURCES, RESOURCE_META } from '../sim/economy';
import type { GalaxyData, ResourceBundle, TradeRoute } from '../types/galaxy';
import { count, pressable } from './format';

interface LedgerProps {
  production: ResourceBundle;
  consumption: ResourceBundle;
  tradeNet: ResourceBundle;
  /** Most the land could yield, for a single world */
  capacity?: ResourceBundle;
  net?: ResourceBundle;
  /** What each costs, where 100 is normal */
  prices?: ResourceBundle;
}

const num = (n: number) => (Math.abs(n) < 0.05 ? '—' : n >= 100 ? n.toFixed(0) : n.toFixed(1));
const signed = (n: number) => (n > 0.05 ? `+${num(n)}` : n < -0.05 ? `−${num(-n)}` : '—');

/** What a nation or a world makes, uses, ships and pays for each resource. */
export const ResourceLedger: React.FC<LedgerProps> = ({ production, consumption, tradeNet, capacity, net, prices }) => (
  <table className="ledger">
    <thead>
      <tr>
        <th scope="col">Resource</th>
        {capacity && <th scope="col" title="Maximum planetary capacity">Potential</th>}
        <th scope="col">Produced</th>
        <th scope="col">Consumed</th>
        <th scope="col" title="Net imports (negative = net exports)">Trade</th>
        {net && <th scope="col">Balance</th>}
        {prices && <th scope="col" title="Index price (100 = baseline)">Price</th>}
      </tr>
    </thead>
    <tbody>
      {ALL_RESOURCES.map((r) => (
        <tr key={r}>
          <th scope="row"><span className="color-dot" style={{ background: RESOURCE_META[r].color }} /> {RESOURCE_META[r].label}</th>
          {capacity && <td className="is-dim">{num(capacity[r])}</td>}
          <td>{num(production[r])}</td>
          <td>{num(consumption[r])}</td>
          <td>{signed(tradeNet[r])}</td>
          {net && <td className={net[r] < -0.5 ? 'is-short' : ''}>{signed(net[r])}</td>}
          {prices && (
            <td className={prices[r] >= 160 ? 'is-dear' : prices[r] <= 75 ? 'is-dim' : ''} title={prices[r] >= 160 ? 'Scarce' : prices[r] <= 75 ? 'Cheap' : undefined}>
              {prices[r]}
            </td>
          )}
        </tr>
      ))}
    </tbody>
  </table>
);

/** What something uses up each step of history. A cost below zero is income. */
export const Costs: React.FC<{ bundle: ResourceBundle }> = ({ bundle }) => (
  <span className="costs">
    {ALL_RESOURCES.filter((r) => Math.abs(bundle[r]) >= 0.05).map((r) => (
      <span key={r}><span className="color-dot" style={{ background: RESOURCE_META[r].color }} /> {bundle[r] < 0 ? 'gains ' : ''}{Math.abs(bundle[r]).toFixed(1)} {RESOURCE_META[r].label.toLowerCase()}</span>
    ))}
  </span>
);

interface ShipmentsProps {
  galaxy: GalaxyData;
  routes: TradeRoute[];
  /** Whether a route brings goods here */
  incoming: (r: TradeRoute) => boolean;
  most: number;
  onGoTo?: (systemId: string) => void;
}

/** The freight that comes and goes, largest first. */
export const Shipments: React.FC<ShipmentsProps> = ({ galaxy, routes, incoming, most, onGoTo }) => {
  if (routes.length === 0) return null;
  const name = (id: string) => galaxy.systems.find((s) => s.id === id)?.name ?? id;
  return (
    <div>
      <div className="life-dim">{routes.length > most ? `Largest ${most} of ${count(routes.length, 'shipment')}` : count(routes.length, 'shipment')}</div>
      {[...routes].sort((a, b) => b.amount - a.amount).slice(0, most).map((r) => {
        const into = incoming(r);
        const goTo = onGoTo && (() => onGoTo(into ? r.fromSystemId : r.toSystemId));
        const meta = RESOURCE_META[r.resource];
        return (
          <div key={r.id} {...(goTo ? { ...pressable, onClick: goTo, className: 'shipment event-row' } : { className: 'shipment' })}>
            <span style={{ color: meta.color }}>{into ? '←' : '→'} {r.amount.toFixed(1)} {meta.label}</span>
            <span>{name(r.fromSystemId)} to {name(r.toSystemId)}</span>
            <span className="life-dim">{count(Math.max(1, (r.path?.length ?? 2) - 1), 'jump')}{r.isInterEmpire ? ', foreign' : ''}</span>
          </div>
        );
      })}
    </div>
  );
};
