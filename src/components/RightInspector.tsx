import React from 'react';
import { ArmyInspector } from './inspector/ArmyInspector';
import { MarkerInspector } from './EditorPanels';
import { ConvoyInspector } from './inspector/ConvoyInspector';
import { CoreInspector } from './inspector/CoreInspector';
import { FederationInspector } from './inspector/FederationInspector';
import { FleetInspector } from './inspector/FleetInspector';
import { NationInspector } from './inspector/NationInspector';
import { OverviewInspector } from './inspector/OverviewInspector';
import { Pane, type InspectorProps } from './inspector/Pane';
import { RegionInspector } from './inspector/RegionInspector';
import { SystemInspector } from './inspector/SystemInspector';

/** Whatever is selected on the map, or the galaxy as a whole. */
export const RightInspector: React.FC<InspectorProps> = (props) => {
  const { selection } = props;
  if (!selection) return <OverviewInspector {...props} />;
  switch (selection.type) {
    case 'core':
      return <CoreInspector {...props} selection={selection} />;
    case 'marker': {
      const marker = props.galaxy.markers?.find((m) => m.id === selection.id);
      return marker ? (
        <Pane>
          <MarkerInspector galaxy={props.galaxy} marker={marker} edit={props.edit} onSelect={props.onSelect} onDelete={(id) => props.onDeleteItem({ type: 'marker', id })} />
        </Pane>
      ) : null;
    }
    case 'system':
      return <SystemInspector {...props} selection={selection} />;
    case 'fleet':
      return <FleetInspector {...props} selection={selection} />;
    case 'army':
      return <ArmyInspector {...props} selection={selection} />;
    case 'tradeFleet':
      return <ConvoyInspector {...props} selection={selection} />;
    case 'federation':
      return <FederationInspector {...props} selection={selection} />;
    case 'empire':
      return <NationInspector {...props} selection={selection} />;
    default:
      return <RegionInspector {...props} selection={selection} />;
  }
};
