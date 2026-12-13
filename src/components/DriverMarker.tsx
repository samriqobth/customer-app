import React from 'react';
import ResourceTrackingMarker from './ResourceTrackingMarker';
import type { TrackedResource, MarkerCallbacks } from './tracking-marker-contract';

interface DriverMarkerProps extends MarkerCallbacks {
    driver: TrackedResource & { latitude?: unknown; longitude?: unknown };
}

export default function DriverMarker({ driver, ...props }: DriverMarkerProps) {
    const channel = typeof driver.id === 'string' && driver.id ? `driver.${driver.id}` : null;
    return <ResourceTrackingMarker key={channel} resource={driver} channel={channel} latitude={driver.latitude} longitude={driver.longitude} {...props} />;
}
