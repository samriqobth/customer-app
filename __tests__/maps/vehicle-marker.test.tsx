import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: () => {} }));
jest.mock('react-native-maps', () => ({}));
jest.mock('../../src/components/TrackingMarker', () => ({ __esModule: true, default: 'TrackingMarker' }));
jest.mock('../../src/hooks/use-socket-cluster-client', () => ({ __esModule: true, default: () => ({ listen: jest.fn() }) }));
let mockEventHandler: (data: unknown) => void;
jest.mock('../../src/hooks/use-event-buffer', () => ({ __esModule: true, default: (handler) => { mockEventHandler = handler; return { addEvent: jest.fn(), clearEvents: jest.fn() }; } }));
jest.mock('../../src/utils/location', () => ({ makeCoordinatesFloat: ({ latitude, longitude }) => ({ latitude: Number(latitude), longitude: Number(longitude) }) }));
jest.mock('../../src/utils/math', () => ({ haversine: () => 0 }));
import VehicleMarker from '../../src/components/VehicleMarker';
import DriverMarker from '../../src/components/DriverMarker';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function vehicle(latitude: number | null, longitude: number | null) {
    return { id: 'vehicle-1', latitude, longitude, getAttribute: (key: string) => ({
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

test('driver coordinates may arrive after the initial render', async () => {
    let renderer: TestRenderer.ReactTestRenderer;
    await act(async () => {
        renderer = TestRenderer.create(<DriverMarker driver={vehicle(null, null)} />);
    });
    try {
        expect(renderer!.toJSON()).toBeNull();
        await act(async () => renderer!.update(<DriverMarker driver={vehicle(0, 0)} />));
        expect(renderer!.root.findByType('TrackingMarker' as any).props.coordinate).toEqual({latitude:0,longitude:0});
        await act(async () => renderer!.update(<DriverMarker driver={vehicle(100, 181)} />));
        expect(renderer!.toJSON()).toBeNull();
    } finally {
        await act(async () => renderer!.unmount());
    }
});

test('ignores invalid socket coordinates and forwards valid movement', async () => {
    const onMovement = jest.fn();
    const onPositionChange = jest.fn();
    let renderer: TestRenderer.ReactTestRenderer;
    await act(async () => {
        renderer = TestRenderer.create(<VehicleMarker vehicle={vehicle(15,44)} onMovement={onMovement} onPositionChange={onPositionChange} />);
    });
    try {
        mockEventHandler({location:{coordinates:[181,91]}, heading:90});
        expect(onPositionChange).not.toHaveBeenCalled();
        expect(onMovement).toHaveBeenLastCalledWith(expect.objectContaining({heading:90}));
        mockEventHandler({location:{coordinates:[44,15]}, heading:45});
        expect(onPositionChange).toHaveBeenLastCalledWith({latitude:15,longitude:44});
        expect(onMovement).toHaveBeenLastCalledWith(expect.objectContaining({coordinates:{latitude:15,longitude:44},heading:45}));
    } finally {
        await act(async () => renderer!.unmount());
    }
});
