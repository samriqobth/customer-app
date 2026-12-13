import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Customer } from '@fleetbase/storefront';
import { AuthProvider, useAuth } from '../../src/contexts/AuthContext.shared';

const mockStoredCustomer = { id: 'customer_a', token: 'fixture-a', name: 'A' };
let mockStoredRecord: Record<string, unknown> = mockStoredCustomer;
const mockAdapter = { post: jest.fn() };
const mockStorefront = { customers: { verifyCode: jest.fn(), create: jest.fn(), login: jest.fn() } };
const mockLocale = jest.fn();
const mockSetSdkCustomerToken = jest.fn();
jest.mock('../../src/commerce/sdk-session', () => ({ setSdkCustomerToken: (token: string | null) => mockSetSdkCustomerToken(token) }));
jest.mock('../../src/hooks/use-storefront', () => ({ __esModule: true, default: () => ({ storefront: mockStorefront, adapter: mockAdapter }) }));
jest.mock('../../src/hooks/use-storage', () => {
    const React = require('react');
    return { __esModule: true, default: function useMockStorage(key: string, fallback: unknown) { return React.useState(key === 'customer' ? mockStoredRecord : key === '_customer_token' ? mockStoredCustomer.token : fallback); }, storage: { removeItem: jest.fn(), setMap: jest.fn() } };
}, { virtual: true });
jest.mock('../../src/contexts/LanguageContext', () => ({ useLanguage: () => ({ setLocale: mockLocale }) }));
jest.mock('../../src/contexts/NotificationContext', () => ({ useNotification: () => ({ deviceToken: null }) }));
jest.mock('../../src/utils', () => ({ later: (callback: () => void) => callback(), isArray: Array.isArray, storefrontConfig: (_key: string, fallback: string) => fallback }));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('react-native-event-listeners', () => ({ EventRegister: { emit: jest.fn() } }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let auth: ReturnType<typeof useAuth>;
function Probe() { auth = useAuth(); return null; }
let tree: TestRenderer.ReactTestRenderer;
beforeEach(async () => {
    jest.clearAllMocks();
    mockStoredRecord = mockStoredCustomer;
    await act(async () => { tree = TestRenderer.create(<AuthProvider><Probe /></AuthProvider>); });
});
afterEach(async () => { await act(async () => tree.unmount()); });

test('a late refresh cannot restore a customer after logout', async () => {
    expect(auth.customer?.id).toBe('customer_a');
    let complete!: (customer: Customer) => void;
    jest.spyOn(auth.customer!, 'reload').mockReturnValue(new Promise(resolve => { complete = resolve; }));
    const pending = auth.refreshCustomer();
    const outcome = pending.catch(error => error);
    await act(async () => auth.logout());
    expect(auth.customer).toBeNull();
    await act(async () => { complete(new Customer(mockStoredCustomer)); await outcome; });
    expect(await outcome).toEqual(expect.objectContaining({message:'Customer session changed'}));
    expect(auth.isAuthenticated).toBe(false);
});

test('verification failures preserve the current customer and stop loading', async () => {
    mockAdapter.post.mockRejectedValueOnce(new Error('bad code'));
    await act(async () => { await expect(auth.verifyPhoneNumber('123456')).rejects.toThrow('bad code'); });
    expect(auth.customer?.id).toBe('customer_a');
    expect(auth.isVerifyingCode).toBe(false);
});

test('a new customer cannot inherit the previous customer token', async () => {
    await act(async () => { expect(() => auth.setCustomer({id:'customer_b'})).toThrow('session token'); });
    expect(auth.customer?.id).toBe('customer_a');
    await act(async () => { await auth.createCustomerSession(new Customer({id:'customer_b',token:'fixture-b'})); });
    expect(auth.customer?.id).toBe('customer_b');
    expect(auth.customer?.token).toBe('fixture-b');
});

test('successful account closure clears the principal and verification state', async () => {
    mockAdapter.post.mockResolvedValueOnce({status:'ok'});
    await act(async () => { await auth.verifyAccountDeletion('123456'); });
    expect(auth.customer).toBeNull();
    expect(auth.isVerifyingCode).toBe(false);
});


test('default address updates require the server to confirm the selected public id', async () => {
    const update = jest.spyOn(auth.customer!, 'update');
    update.mockResolvedValueOnce(new Customer({...mockStoredCustomer,address_id:'place_other'}));
    await act(async()=>{await expect(auth.updateCustomerLocation({id:'place_requested'})).rejects.toThrow('Server did not confirm');});
    expect(auth.customer?.getAttribute('address_id')).not.toBe('place_other');
    update.mockResolvedValueOnce(new Customer({...mockStoredCustomer,address_id:'place_requested'}));
    await act(async()=>{await auth.updateCustomerLocation({id:'place_requested'});});
    expect(auth.customer?.getAttribute('address_id')).toBe('place_requested');
});


test('the principal is the sole source of SDK credentials, including logout', async () => {
    expect(mockSetSdkCustomerToken).toHaveBeenLastCalledWith('fixture-a');
    await act(async () => { await auth.createCustomerSession(new Customer({id:'customer_b',token:'fixture-b'})); });
    expect(mockSetSdkCustomerToken).toHaveBeenLastCalledWith('fixture-b');
    await act(async () => auth.logout());
    expect(mockSetSdkCustomerToken).toHaveBeenLastCalledWith(null);
});


test('a legacy unbound token cannot restore a different stored customer', async () => {
    await act(async () => tree.unmount());
    mockStoredRecord = { id: 'customer_b' };
    await act(async () => { tree = TestRenderer.create(<AuthProvider><Probe /></AuthProvider>); });
    expect(auth.customer).toBeNull();
    expect(auth.isAuthenticated).toBe(false);
    expect(mockSetSdkCustomerToken).toHaveBeenLastCalledWith(null);
});
