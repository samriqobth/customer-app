import React, { useRef, useCallback, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import TrackingMarker, { type TrackingMarkerHandle } from './TrackingMarker';
import { parseMarkerCoordinate, validMarkerCoordinates, type TrackedResource, type MarkerCallbacks, type MarkerMovement, type TrackingEventData } from './tracking-marker-contract';
import useSocketClusterClient from '../hooks/use-socket-cluster-client';
import useEventBuffer from '../hooks/use-event-buffer';
import { haversine } from '../utils/math';

interface VehicleMarkerProps extends MarkerCallbacks {
    vehicle: TrackedResource;
}

const VehicleMarker = ({ vehicle, onPositionChange, onHeadingChange, onMovement, ...props }: VehicleMarkerProps) => {
    const markerRef = useRef<TrackingMarkerHandle | null>(null);
    const listenerRef = useRef<Awaited<ReturnType<ReturnType<typeof useSocketClusterClient>['listen']>>>(null);
    const lastCoordinatesRef = useRef<[number, number] | null>(null);

    const handleEvent = useCallback(
        (data: TrackingEventData) => {
            let movementData: MarkerMovement = { data };

            const location = data.location?.coordinates;
            if (Array.isArray(location) && validMarkerCoordinates(location[1], location[0])) {
                const [longitude, latitude] = location;
                let duration = 1000; // Default duration

                // Calculate dynamic duration based on distance and speed
                if (lastCoordinatesRef.current) {
                    const [prevLng, prevLat] = lastCoordinatesRef.current;

                    // Haversine distance in meters
                    const distance = haversine([latitude, longitude], [prevLat, prevLng], 'meters');
                    const speed = data.speed; // Speed is assumed to be in meters per second (m/s)

                    if (speed && speed > 0) {
                        // Time = Distance / Speed (in seconds)
                        const timeInSeconds = distance / speed;
                        duration = Math.max(100, Math.min(timeInSeconds * 1000, 5000)); // Clamp between 100ms and 5000ms
                    } else if (distance > 0) {
                        // If no speed, use a fixed speed (e.g., 10 m/s) to estimate duration
                        const fixedSpeed = 10; // 10 m/s is 36 km/h
                        const timeInSeconds = distance / fixedSpeed;
                        duration = Math.max(100, Math.min(timeInSeconds * 1000, 5000));
                    }
                }

                // Update last coordinates for the next event's calculation
                lastCoordinatesRef.current = [longitude, latitude];

                if (markerRef.current) {
                    // TrackingMarker's move function expects (latitude, longitude, duration)
                    markerRef.current.move(latitude, longitude, duration);
                }

                if (typeof onPositionChange === 'function') {
                    onPositionChange({ latitude, longitude });
                }

                movementData = { ...movementData, coordinates: { latitude, longitude }, duration };
            }

            if (typeof data.heading === 'number' && Number.isFinite(data.heading)) {
                if (markerRef.current) {
                    markerRef.current.rotate(data.heading);
                }

                if (typeof onHeadingChange === 'function') {
                    onHeadingChange(data.heading);
                }

                movementData = { ...movementData, heading: data.heading };
            }

            if (typeof onMovement === 'function') {
                onMovement(movementData);
            }
        },
        [onPositionChange, onHeadingChange, onMovement]
    );

    const { listen } = useSocketClusterClient();
    const { addEvent, clearEvents } = useEventBuffer(handleEvent);

    const addEventRef = useRef(addEvent);
    const clearEventsRef = useRef(clearEvents);

    useFocusEffect(
        useCallback(() => {
            const trackVehicleMovement = async () => {
                const listener = await listen(`vehicle.${vehicle.id}`, (event) => {
                    addEventRef.current(event);
                });
                if (listener) {
                    listenerRef.current = listener;
                }
            };

            trackVehicleMovement();

            return () => {
                if (listenerRef.current) {
                    listenerRef.current.stop();
                }
                clearEventsRef.current();
                lastCoordinatesRef.current = null; // Reset on unmount
            };
        }, [listen, vehicle.id])
    );

    const heading = parseMarkerCoordinate(vehicle.getAttribute('heading'));
    const latitude = parseMarkerCoordinate(vehicle.getAttribute('location.coordinates.1'));
    const longitude = parseMarkerCoordinate(vehicle.getAttribute('location.coordinates.0'));
    const validCoordinates = validMarkerCoordinates(latitude, longitude);

    // Initialize last coordinates with the vehicle's initial position.
    // All hooks must run even while no location is available.
    useEffect(() => {
        if (validCoordinates && !lastCoordinatesRef.current) {
            lastCoordinatesRef.current = [longitude, latitude];
        }
    }, [latitude, longitude, validCoordinates]);

    // Event buffer method refs
    useEffect(() => {
        addEventRef.current = addEvent;
        clearEventsRef.current = clearEvents;
    }, [addEvent, clearEvents]);

    if (!validCoordinates) return null;

    const avatarUrl = vehicle.getAttribute('avatar_url');
    const avatarSource = typeof avatarUrl === 'string' && avatarUrl ? { uri: avatarUrl } : require('../../assets/images/vehicles/light_commercial_van.png');

    return <TrackingMarker ref={markerRef} coordinate={{ latitude, longitude }} initialRotation={Number.isFinite(heading) ? heading : 0} imageSource={avatarSource} size={{ width: 50, height: 50 }} {...props} />;
};

export default VehicleMarker;
