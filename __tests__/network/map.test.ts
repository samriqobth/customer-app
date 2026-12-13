import { distanceMeters, initialRegion, isValidCoordinate, readPlaceCoordinates } from '../../src/network/map';

const tampines = { latitude: 1.3524, longitude: 103.9447 };
const orchard = { latitude: 1.3048, longitude: 103.8318 };

describe('map helpers', () => {
    test('measures great-circle distance', () => {
        expect(Math.round(distanceMeters(tampines, orchard) / 100) * 100).toBe(13600);
        expect(distanceMeters(tampines, tampines)).toBe(0);
    });

    test('rejects missing, out-of-range and null-island coordinates', () => {
        expect(isValidCoordinate(tampines)).toBe(true);
        expect(isValidCoordinate({ latitude: 0, longitude: 0 })).toBe(false);
        expect(isValidCoordinate({ latitude: 91, longitude: 0 })).toBe(false);
        expect(isValidCoordinate({ latitude: Number.NaN, longitude: 1 })).toBe(false);
        expect(isValidCoordinate(null)).toBe(false);
    });

    test('centres on the customer with the nearest stores in view', () => {
        const region = initialRegion(tampines, [orchard, { latitude: 1.36, longitude: 103.95 }], { nearest: 1 })!;
        expect(region.latitude).toBe(tampines.latitude);
        expect(region.longitude).toBe(tampines.longitude);
        expect(region.latitudeDelta).toBeCloseTo(Math.max(0.02, (1.36 - 1.3524) * 2 * 1.4));
    });

    test('fits every store without a customer location, and returns null with nothing to show', () => {
        const region = initialRegion(null, [tampines, orchard, { latitude: 0, longitude: 0 }])!;
        expect(region.latitude).toBeCloseTo((1.3524 + 1.3048) / 2);
        expect(region.longitudeDelta).toBeCloseTo((103.9447 - 103.8318) * 1.4);
        expect(initialRegion(null, [])).toBeNull();
        expect(initialRegion({ latitude: 0, longitude: 0 }, [])).toBeNull();
        expect(initialRegion(tampines, [])!.latitudeDelta).toBe(0.02);
    });
});


describe('Fleetbase location contract', () => {
    const geoJson = { type: 'Point', coordinates: [44.2, 15.25] };
    const inputs: unknown[] = [
        geoJson, { location: geoJson }, { attributes: { location: geoJson } },
        { place: { location: geoJson } }, { vehicle: { location: geoJson } },
        { getAttribute: (key: string) => key === 'location' ? geoJson : undefined },
        [15.25, 44.2], {latitude: '15.25',longitude:'44.2'},
    ];
    test.each(inputs.map(value => [value]))('normalizes source coordinates: %j', (value) => {
        expect(readPlaceCoordinates(value)).toEqual([15.25, 44.2]);
    });
    test('does not invent positions or coerce invalid fields', () => {
        for (const value of [null, {}, {location: null}, [null,44], ['',44], [true,44], [91,44], {type:'Point',coordinates:[181,15]}, [0,0]]) {
            expect(readPlaceCoordinates(value)).toBeNull();
        }
        expect(readPlaceCoordinates([0,44])).toEqual([0,44]);
        expect(readPlaceCoordinates([15,0])).toEqual([15,0]);
        const circular: {place:unknown} = {place: null};
        circular.place = circular;
        expect(readPlaceCoordinates(circular)).toBeNull();
    });
});
