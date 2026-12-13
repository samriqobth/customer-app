import Fleetbase from '@fleetbase/sdk';
import Storefront from '@fleetbase/storefront';
import { replaceCustomerToken, withHeaders, adapterTarget } from '../../src/commerce/http';
import { getCustomerToken } from '../../src/utils/socket-auth';

jest.mock('../../src/hooks/use-storefront', () => ({ adapter: {} }));

describe('installed SDK session transport', () => {
    const originalFetch = globalThis.fetch;
    afterEach(() => { globalThis.fetch = originalFetch; });

    it('removes previous credentials from real SDK requests without losing public authorization', async () => {
        const fetcher = jest.fn(async (_url: string, _options: RequestInit) => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
        globalThis.fetch = fetcher as typeof fetch;
        const clients = [
            new Fleetbase('fixture-public-key', { host: 'https://example.test' }),
            new Storefront('store_' + 'x'.repeat(36), { host: 'https://example.test' }),
        ];
        for (const client of clients) {
            const adapter = client.getAdapter();
            const publicAuthorization = new Headers(adapterTarget(adapter).headers).get('Authorization');
            expect(publicAuthorization).toBeTruthy();
            withHeaders(adapter, { 'Customer-Token': 'fixture-a', 'Accept-Language': 'ar' });
            await adapter.get('fixture');
            expect(new Headers(fetcher.mock.calls.at(-1)?.[1]?.headers).get('Customer-Token')).toBe('fixture-a');
            replaceCustomerToken(adapter, 'fixture-b');
            await adapter.get('fixture');
            expect(new Headers(fetcher.mock.calls.at(-1)?.[1]?.headers).get('Customer-Token')).toBe('fixture-b');
            replaceCustomerToken(adapter, null);
            withHeaders(adapter, { 'Accept-Language': 'en' });
            await adapter.get('fixture');
            const guest = new Headers(fetcher.mock.calls.at(-1)?.[1]?.headers);
            expect(guest.get('Customer-Token')).toBeNull();
            expect(guest.get('Authorization')).toBe(publicAuthorization);
            expect(guest.get('Accept-Language')).toBe('en');
            expect(client.getAdapter()).toBe(adapter);
        }
    });

    it('never treats a missing principal as an authenticated socket session', () => {
        expect(getCustomerToken(null)).toBeNull();
        expect(getCustomerToken({ id: 'customer_b' })).toBeNull();
        expect(getCustomerToken({ id: 'customer_a', token: 'fixture-a' })).toBe('fixture-a');
    });
});
