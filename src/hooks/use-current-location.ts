import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Place } from '@fleetbase/sdk';
import { EventRegister } from 'react-native-event-listeners';
import { getCurrentLocation as fetchCurrentLocation, getLiveLocation, restoreFleetbasePlace, getLastKnownPosition } from '../utils/location';
import { readPlaceCoordinates } from '../network/map';
import { useAuth } from '../contexts/AuthContext';
import useStorage, { storage } from './use-storage';

const useCurrentLocation = () => {
    const { isAuthenticated, updateCustomerLocation, customer, getDefaultAddress } = useAuth();
    const [currentLocation, setCurrentLocation] = useStorage<Record<string, unknown> | null>('_current_location', null);
    const [liveLocation, setLiveLocation] = useStorage<Record<string, unknown> | null>('_live_location', null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const active = useRef(true);
    const initialization = useRef(0);
    useEffect(() => {
        active.current = true;
        return () => { active.current = false; initialization.current += 1; };
    }, []);

    // Validate before storing. Storage contains serialized resources, not SDK instances.
    const updateCurrentLocation = useCallback(async (location: unknown) => {
        const place = location instanceof Place ? location : restoreFleetbasePlace(location);
        if (!(place instanceof Place) || !readPlaceCoordinates(place)) throw new Error('A valid place is required');
        const serializedPlace = place.serialize();
        initialization.current += 1;
        if (JSON.stringify(storage.getMap('_current_location')) !== JSON.stringify(serializedPlace)) {
            await setCurrentLocation(serializedPlace);
            EventRegister.emit('current_location.updated', place);
        }
        return place;
    }, [setCurrentLocation]);

    const getCurrentLocationCoordinates = useCallback(
        () => readPlaceCoordinates(currentLocation) ?? readPlaceCoordinates(getLastKnownPosition()),
        [currentLocation]
    );

    // Memoized function to initialize the current location
    const initializeCurrentLocation = useCallback(async () => {
        const request = ++initialization.current;
        const stillCurrent = () => active.current && request === initialization.current;
        setLoading(true);
        setError(null);
        try {
            const defaultAddress = isAuthenticated && customer ? getDefaultAddress(customer) : null;
            const location = defaultAddress ?? await fetchCurrentLocation();
            // An address chosen during a pending GPS request must win over that request.
            if (stillCurrent() && location && !storage.getMap('_current_location')) {
                await updateCurrentLocation(location);
            }
        } catch (err) {
            if (stillCurrent()) setError(err);
        } finally {
            if (active.current) setLoading(false);
        }
    }, [isAuthenticated, customer, getDefaultAddress, updateCurrentLocation]);

    // Memoized function to initialize live location updates
    const initializeLiveLocation = useCallback(async () => {
        try {
            const location = await getLiveLocation();
            if (active.current && location instanceof Place && readPlaceCoordinates(location)) {
                await setLiveLocation(location.serialize());
            }
        } catch (err) {
            console.error('Error fetching live location:', err);
            setError(err);
        }
    }, [setLiveLocation]);

    const setCustomerDefaultLocation = useCallback(async (location: Place) => {
        if (!isAuthenticated) return;
        if (typeof location.id !== 'string' || !location.id) throw new Error('Save the address before setting it as default');
        await updateCustomerLocation({ id: location.id });
    }, [isAuthenticated, updateCustomerLocation]);

    // Commit local delivery state only after the authenticated server accepts the address.
    const updateDefaultLocation = useCallback(async (instance: unknown) => {
        const place = instance instanceof Place ? instance : restoreFleetbasePlace(instance);
        if (!(place instanceof Place) || !readPlaceCoordinates(place)) throw new Error('A valid place is required');
        await setCustomerDefaultLocation(place);
        return updateCurrentLocation(place);
    }, [updateCurrentLocation, setCustomerDefaultLocation]);
    const updateDefaultLocationPromise = updateDefaultLocation;

    // On mount (or when initializeLiveLocation changes), start live location updates.
    useEffect(() => {
        // Immediately call the live location initializer on mount
        initializeLiveLocation();

        // Then set an interval to update every 5 minutes (300,000ms)
        const intervalId = setInterval(
            () => {
                initializeLiveLocation();
            },
            1000 * 60 * 5
        );

        return () => {
            clearInterval(intervalId);
        };
    }, [initializeLiveLocation]);

    // On mount and when currentLocation changes, initialize the current location if not set.
    useEffect(() => {
        if (!currentLocation) initializeCurrentLocation();
        return () => { initialization.current += 1; };
    }, [currentLocation, initializeCurrentLocation]);

    const currentPlace = useMemo(() => currentLocation ? restoreFleetbasePlace(currentLocation) : null, [currentLocation]);
    const livePlace = useMemo(() => liveLocation ? restoreFleetbasePlace(liveLocation) : null, [liveLocation]);

    // Memoize the hook's return value to avoid unnecessary re-renders in consumers
    const value = useMemo(
        () => ({
            currentLocation: currentPlace,
            liveLocation: livePlace,
            updateCurrentLocation,
            setCurrentLocation,
            updateDefaultLocationPromise,
            updateDefaultLocation,
            getCurrentLocationCoordinates,
            setCustomerDefaultLocation,
            initializeCurrentLocation,
            initializeLiveLocation,
            isLoadingCurrentLocation: loading,
            currentLocationError: error,
        }),
        [
            currentPlace,
            livePlace,
            updateCurrentLocation,
            setCurrentLocation,
            updateDefaultLocationPromise,
            updateDefaultLocation,
            getCurrentLocationCoordinates,
            setCustomerDefaultLocation,
            initializeCurrentLocation,
            initializeLiveLocation,
            loading,
            error,
        ]
    );

    return value;
};

export default useCurrentLocation;
