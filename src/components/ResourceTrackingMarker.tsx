import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { LatLng } from 'react-native-maps';
import TrackingMarker, { type TrackingMarkerHandle } from './TrackingMarker';
import { parseMarkerCoordinate, validMarkerCoordinates, type TrackedResource, type MarkerCallbacks, type MarkerMovement, type TrackingEventData } from './tracking-marker-contract';
import useSocketClusterClient from '../hooks/use-socket-cluster-client';
import useEventBuffer from '../hooks/use-event-buffer';
import { haversine } from '../utils/math';

interface Props extends MarkerCallbacks {
    resource: TrackedResource;
    channel: string | null;
    latitude: unknown;
    longitude: unknown;
}

/** One lifecycle for driver and vehicle markers. Missing positions never become fake pins. */
export default function ResourceTrackingMarker({ resource, channel, latitude: rawLatitude, longitude: rawLongitude, onPositionChange, onHeadingChange, onMovement, ...props }: Props) {
    const latitude = parseMarkerCoordinate(rawLatitude);
    const longitude = parseMarkerCoordinate(rawLongitude);
    const initialHeading = parseMarkerCoordinate(resource.getAttribute('heading'));
    const validSnapshot = validMarkerCoordinates(latitude, longitude);
    const markerRef = useRef<TrackingMarkerHandle | null>(null);
    const last = useRef<LatLng | null>(null);
    const [live, setLive] = useState<LatLng | null>(null);
    const [liveHeading, setLiveHeading] = useState<number | null>(null);

    useEffect(() => {
        if (validSnapshot && !live) {
            last.current = { latitude, longitude };
            markerRef.current?.move(latitude, longitude);
        }
    }, [validSnapshot, latitude, longitude, live]);

    const handleEvent = useCallback((input: unknown) => {
        if (!input || typeof input !== 'object' || Array.isArray(input)) return;
        const data = input as TrackingEventData;
        let movement: MarkerMovement = { data };
        const point = data.location?.coordinates;
        if (Array.isArray(point) && validMarkerCoordinates(point[1], point[0])) {
            const next = { latitude: point[1], longitude: point[0] };
            let duration = 1000;
            if (last.current) {
                const distance = haversine([next.latitude, next.longitude], [last.current.latitude, last.current.longitude], 'meters');
                if (distance > 0) {
                    const speed = typeof data.speed === 'number' && Number.isFinite(data.speed) && data.speed > 0 ? data.speed : 10;
                    duration = Math.max(100, Math.min(distance / speed * 1000, 5000));
                }
            }
            last.current = next;
            markerRef.current?.move(next.latitude, next.longitude, duration);
            setLive(next);
            onPositionChange?.(next);
            movement = { ...movement, coordinates: next, duration };
        }
        if (typeof data.heading === 'number' && Number.isFinite(data.heading)) {
            markerRef.current?.rotate(data.heading);
            setLiveHeading(data.heading);
            onHeadingChange?.(data.heading);
            movement = { ...movement, heading: data.heading };
        }
        onMovement?.(movement);
    }, [onPositionChange, onHeadingChange, onMovement]);

    const { listen } = useSocketClusterClient();
    const { addEvent, clearEvents } = useEventBuffer(handleEvent);
    useFocusEffect(useCallback(() => {
        if (!channel) return;
        let disposed = false;
        let listener: Awaited<ReturnType<typeof listen>> = null;
        const stop = (subscription: typeof listener) => {
            if (subscription) Promise.resolve(subscription.stop()).catch(() => console.warn('Unable to stop tracking subscription'));
        };
        listen(channel, event => { if (!disposed) addEvent(event); }).then(subscription => {
            if (disposed) stop(subscription);
            else listener = subscription;
        }).catch(() => console.warn('Unable to subscribe to tracking events'));
        return () => {
            disposed = true;
            stop(listener);
            clearEvents();
            last.current = null;
        };
    }, [channel, listen, addEvent, clearEvents]));

    const coordinate = live ?? (validSnapshot ? { latitude, longitude } : null);
    if (!coordinate) return null;
    const avatarUrl = resource.getAttribute('avatar_url');
    const avatarSource = typeof avatarUrl === 'string' && avatarUrl ? { uri: avatarUrl } : require('../../assets/images/vehicles/light_commercial_van.png');
    return <TrackingMarker ref={markerRef} coordinate={coordinate} initialRotation={liveHeading ?? (Number.isFinite(initialHeading) ? initialHeading : 0)} imageSource={avatarSource} size={{ width: 50, height: 50 }} {...props} />;
}
