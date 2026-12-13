export type LatLng = { latitude: number; longitude: number };
export type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };

const EARTH_RADIUS_METERS = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in meters. */
export function distanceMeters(from: LatLng, to: LatLng): number {
    const dLat = toRadians(to.latitude - from.latitude);
    const dLng = toRadians(to.longitude - from.longitude);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function isValidCoordinate(point: Partial<LatLng> | null | undefined): point is LatLng {
    return (
        !!point &&
        Number.isFinite(point.latitude) &&
        Number.isFinite(point.longitude) &&
        Math.abs(point.latitude as number) <= 90 &&
        Math.abs(point.longitude as number) <= 180 &&
        !(point.latitude === 0 && point.longitude === 0)
    );
}

/** Parse real coordinate values, never coercing null, booleans or blank strings to zero. */
export function parseCoordinatePair(latitudeValue: unknown, longitudeValue: unknown): [number, number] | null {
    const number = (value: unknown) => typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
    const latitude = number(latitudeValue);
    const longitude = number(longitudeValue);
    return isValidCoordinate({ latitude, longitude }) ? [latitude, longitude] : null;
}

/**
 * Read a Fleetbase place, SDK resource, GeoJSON Point or the app's [lat,lng] pair.
 * The platform's Point is [lng,lat]; ordinary app pairs are [lat,lng].
 * No location is invented when the input is absent or invalid.
 */
export function readPlaceCoordinates(value: unknown): [number, number] | null {
    const seen = new Set<object>();
    const read = (input: unknown): [number, number] | null => {
        if (Array.isArray(input)) return parseCoordinatePair(input[0], input[1]);
        if (!input || typeof input !== 'object' || seen.has(input)) return null;
        seen.add(input);
        const entry = Object.fromEntries(Object.entries(input));
        const getter = 'getAttribute' in input ? input.getAttribute : null;
        const getAttribute = (key: string): unknown => typeof getter === 'function' ? getter.call(input, key) : entry[key];
        if (entry.type === 'Point') {
            const coordinates = entry.coordinates;
            return Array.isArray(coordinates) ? parseCoordinatePair(coordinates[1], coordinates[0]) : null;
        }
        const location = getAttribute('location');
        return read(location) ?? read(getAttribute('place')) ?? read(getAttribute('vehicle'))
            ?? read(entry.attributes) ?? parseCoordinatePair(getAttribute('latitude'), getAttribute('longitude'));
    };
    return read(value);
}

/**
 * The first region to show: around the customer when their location is known (with the
 * nearest stores in view), otherwise fitted to every store, otherwise null.
 */
export function initialRegion(customer: LatLng | null, stores: LatLng[], { minimumDelta = 0.02, padding = 1.4, nearest = 5 } = {}): Region | null {
    const points = stores.filter(isValidCoordinate);
    if (customer && isValidCoordinate(customer)) {
        const closest = [...points].sort((a, b) => distanceMeters(customer, a) - distanceMeters(customer, b)).slice(0, nearest);
        const latitudeSpan = Math.max(minimumDelta, ...closest.map((point) => Math.abs(point.latitude - customer.latitude) * 2 * padding));
        const longitudeSpan = Math.max(minimumDelta, ...closest.map((point) => Math.abs(point.longitude - customer.longitude) * 2 * padding));
        return { latitude: customer.latitude, longitude: customer.longitude, latitudeDelta: latitudeSpan, longitudeDelta: longitudeSpan };
    }
    if (points.length === 0) return null;
    const latitudes = points.map((point) => point.latitude);
    const longitudes = points.map((point) => point.longitude);
    const [minLat, maxLat, minLng, maxLng] = [Math.min(...latitudes), Math.max(...latitudes), Math.min(...longitudes), Math.max(...longitudes)];
    return {
        latitude: (minLat + maxLat) / 2,
        longitude: (minLng + maxLng) / 2,
        latitudeDelta: Math.max(minimumDelta, (maxLat - minLat) * padding),
        longitudeDelta: Math.max(minimumDelta, (maxLng - minLng) * padding),
    };
}
