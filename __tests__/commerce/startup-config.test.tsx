import React, { lazy } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import Fleetbase from '@fleetbase/sdk';
import Storefront from '@fleetbase/storefront';
import StartupGate from '../../src/ui/StartupGate';
import { invalidStartupConfig } from '../../src/commerce/startup-config';

jest.mock('react-native', () => ({
    View: 'View', Text: 'Text', StyleSheet: {create: (styles: unknown) => styles},
}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const valid = {
    FLEETBASE_HOST: 'http://127.0.0.1:18000',
    FLEETBASE_KEY: 'fixture-public-key',
    STOREFRONT_KEY: 'store_' + 'x'.repeat(36),
};

test('the accepted configuration is compatible with the installed SDKs', () => {
    for (const key of [valid.STOREFRONT_KEY, 'network_' + 'x'.repeat(36)]) {
        expect(invalidStartupConfig({...valid, STOREFRONT_KEY:key})).toEqual([]);
        expect(() => new Fleetbase(valid.FLEETBASE_KEY, {host:valid.FLEETBASE_HOST})).not.toThrow();
        expect(() => new Storefront(key, {host:valid.FLEETBASE_HOST})).not.toThrow();
    }
});

test('missing, malformed and secret configuration fails closed', () => {
    expect(invalidStartupConfig({})).toEqual(['FLEETBASE_HOST','FLEETBASE_KEY','STOREFRONT_KEY']);
    expect(invalidStartupConfig({...valid,FLEETBASE_KEY:'$secret-fixture'})).toEqual(['FLEETBASE_KEY']);
    expect(invalidStartupConfig({...valid,FLEETBASE_KEY:'ci-placeholder'})).toEqual(['FLEETBASE_KEY']);
    expect(invalidStartupConfig({...valid,STOREFRONT_KEY:'store_short'})).toEqual(['STOREFRONT_KEY']);
    for (const host of ['ftp://example.test','https://user:password@example.test','https://example.test?token=fixture','https://example.test#fragment']) {
        expect(invalidStartupConfig({...valid,FLEETBASE_HOST:host})).toEqual(['FLEETBASE_HOST']);
    }
});

test('an unconfigured app renders a diagnostic and never evaluates the SDK-dependent app module', async () => {
    const load = jest.fn(async () => ({default: () => null}));
    const Application = lazy(load);
    const onBlocked = jest.fn();
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => { tree = TestRenderer.create(<StartupGate config={{}} Application={Application} onBlocked={onBlocked} diagnostics />); });
    expect(load).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(tree.toJSON())).toContain('FLEETBASE_KEY');
    await act(async () => { tree.update(<StartupGate config={valid} Application={Application} />); });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
});

test('production error screen does not disclose values or configuration field names', async () => {
    const Application = () => null;
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => { tree = TestRenderer.create(<StartupGate config={{FLEETBASE_KEY:'$secret-fixture'}} Application={Application} />); });
    const output = JSON.stringify(tree.toJSON());
    expect(output).toContain('Store unavailable');
    expect(output).not.toContain('secret-fixture');
    expect(output).not.toContain('FLEETBASE_KEY');
    await act(async () => tree.unmount());
});
