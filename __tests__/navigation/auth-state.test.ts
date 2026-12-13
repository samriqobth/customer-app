import { Customer } from '@fleetbase/storefront';
import { authReducer, type AuthState } from '../../src/contexts/auth-state';

const customer = new Customer({ id: 'customer_fixture', token: 'fixture_token' });
const state: AuthState = { customer, phone: '+15550190301', isSendingCode: false, isVerifyingCode: false, isSigningOut: false };

test('verification progress and failures never erase the signed-in customer', () => {
    const verifying = authReducer(state, { type: 'VERIFY', isVerifyingCode: true });
    expect(verifying).toMatchObject({ customer, isVerifyingCode: true });
    const finished = authReducer(verifying, { type: 'VERIFY', isVerifyingCode: false });
    expect(finished).toMatchObject({ customer, isVerifyingCode: false });
});

test('verification can establish a new session and explicit null clears it', () => {
    const signedOut = authReducer(state, { type: 'LOGOUT', isSigningOut: true });
    expect(signedOut).toMatchObject({ customer: null, phone: null, isSendingCode: false, isVerifyingCode: false, isSigningOut: true });
    const signedIn = authReducer(signedOut, { type: 'VERIFY', customer });
    expect(signedIn.customer).toBe(customer);
    expect(authReducer(signedIn, { type: 'UPDATE', customer: null }).customer).toBeNull();
});
