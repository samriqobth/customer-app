import type { LatLng } from 'react-native-maps';
import type { TrackingMarkerProps } from './TrackingMarker';

export interface TrackedResource {
    id: unknown;
    getAttribute: (key: string) => unknown;
}

export interface TrackingEventData {
    location?: { coordinates?: [number, number] };
    heading?: number;
    speed?: number;
    [key: string]: unknown;
}

export interface MarkerMovement {
    data: TrackingEventData;
    coordinates?: LatLng;
    duration?: number;
    heading?: number;
}

export interface MarkerCallbacks extends Omit<TrackingMarkerProps, 'coordinate' | 'imageSource'> {
    onPositionChange?: (position: LatLng) => void;
    onHeadingChange?: (heading: number) => void;
    onMovement?: (movement: MarkerMovement) => void;
}

export function parseMarkerCoordinate(value: unknown): number {
    return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
}

export function validMarkerCoordinates(latitude: number, longitude: number): boolean {
    return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}
