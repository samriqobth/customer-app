import React from 'react';
import ResourceTrackingMarker from './ResourceTrackingMarker';
import type { TrackedResource, MarkerCallbacks } from './tracking-marker-contract';

interface VehicleMarkerProps extends MarkerCallbacks {
    vehicle: TrackedResource;
}

export default function VehicleMarker({ vehicle, ...props }: VehicleMarkerProps) {
    const channel = typeof vehicle.id === 'string' && vehicle.id ? `vehicle.${vehicle.id}` : null;
    return <ResourceTrackingMarker key={channel} resource={vehicle} channel={channel} latitude={vehicle.getAttribute('location.coordinates.1')} longitude={vehicle.getAttribute('location.coordinates.0')} {...props} />;
}
