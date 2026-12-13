import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: () => {} }));
jest.mock('react-native-maps', () => ({}));
jest.mock('../../src/components/TrackingMarker', () => ({ __esModule: true, default: 'TrackingMarker' }));
jest.mock('../../src/hooks/use-socket-cluster-client', () => ({ __esModule: true, default: () => ({ listen: jest.fn() }) }));
jest.mock('../../src/hooks/use-event-buffer', () => ({ __esModule: true, default: () => ({ addEvent: jest.fn(), clearEvents: jest.fn() }) }));
jest.mock('../../src/utils/location', () => ({ makeCoordinatesFloat: ({ latitude, longitude }) => ({ latitude: Number(latitude), longitude: Number(longitude) }) }));
jest.mock('../../src/utils/math', () => ({ haversine: () => 0 }));
import VehicleMarker from '../../src/components/VehicleMarker';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function vehicle(latitude: number | null, longitude: number | null) {
    return { id: 'vehicle-1', getAttribute: (key: string) => ({
        'location.coordinates.0': longitude,
        'location.coordinates.1': latitude,
        'avatar_url': 'https://example.invalid/vehicle.png',
    })[key] };
}

test('accepts coordinate changes from missing to valid and back without changing hooks', async () => {
    let renderer: TestRenderer.ReactTestRenderer;
    await act(async () => {
        renderer = TestRenderer.create(<VehicleMarker vehicle={vehicle(null, null)} />);
    });
    try {
        expect(renderer!.toJSON()).toBeNull();
        await act(async () => renderer!.update(<VehicleMarker vehicle={vehicle(15, 44)} />));
        expect(renderer!.root.findByType('TrackingMarker' as any).props.coordinate).toEqual({latitude:15,longitude:44});
        await act(async () => renderer!.update(<VehicleMarker vehicle={vehicle(null, null)} />));
        expect(renderer!.toJSON()).toBeNull();
    } finally {
        await act(async () => renderer!.unmount());
    }
});

test('zero latitude and longitude are valid coordinates', async () => {
    let renderer: TestRenderer.ReactTestRenderer;
    await act(async () => {
        renderer = TestRenderer.create(<VehicleMarker vehicle={vehicle(0, 0)} />);
    });
    try {
        expect(renderer!.root.findByType('TrackingMarker' as any).props.coordinate).toEqual({latitude:0,longitude:0});
    } finally {
        await act(async () => renderer!.unmount());
    }
});
